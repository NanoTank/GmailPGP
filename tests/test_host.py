import base64
import concurrent.futures
import importlib.util
import json
import os
from pathlib import Path
import struct
import socket
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("host", ROOT / "native-host/host.py")
host = importlib.util.module_from_spec(spec)
spec.loader.exec_module(host)


class HostTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        from unittest.mock import patch
        env = patch.dict(os.environ, {"GNUPGHOME": cls.temp.name})
        env.start()
        cls.addClassCleanup(env.stop)
        cls.addClassCleanup(subprocess.run, ["gpgconf", "--kill", "all"], capture_output=True)
        with socket.socket(socket.AF_UNIX) as probe:
            try:
                probe.bind(str(Path(cls.temp.name) / "probe.socket"))
            except PermissionError:
                if os.environ.get("GMAILPGP_ALLOW_SOCKET_SKIP") == "1":
                    raise unittest.SkipTest("The execution sandbox blocks UNIX socket binding.")
                raise
        cls.uid = "Fixture Unicode ü <fixture@example.invalid>"
        cls.gpg("--quick-generate-key", cls.uid, "rsa2048", "sign,encr", "0")
        cls.rsa = host.keys()[0]["fingerprint"]
        cls.gpg("--quick-generate-key", "Second <fixture@example.invalid>", "ed25519", "sign", "0",
                extra=["--yes"])
        cls.ed = next(k["fingerprint"] for k in host.keys() if k["fingerprint"] != cls.rsa)
        cls.gpg("--quick-add-key", cls.ed, "cv25519", "encr", "0")
        cls.cv = next(k["subkeys"][0]["fingerprint"] for k in host.keys() if k["fingerprint"] == cls.ed)
    @staticmethod
    def gpg(*args, extra=(), data=None):
        return subprocess.run(["gpg", "--no-options", "--batch", "--pinentry-mode", "loopback",
                               "--passphrase", "", *extra, *args], input=data, check=True, capture_output=True)

    def call(self, operation, **args):
        return host.dispatch({"op": operation, **args})

    def test_signing_and_verification(self):
        message = "Grüße 🙂\r\n\r\n- Bindestrich\r\nhttps://example.invalid/\r\n" + "L" * 8000 + "  \n"
        for fingerprint in (self.rsa, self.ed):
            signed = self.call("sign", text=message, signer=fingerprint)["text"]
            verified = self.call("verify", text=signed)["signatures"][0]
            self.assertEqual((verified["state"], verified["fingerprint"]), ("valid", fingerprint))
            altered = self.call("verify", text=signed.replace("Grüße", "Hallo"))
            self.assertEqual(altered["signatures"][0]["state"], "bad_signature")
            with self.assertRaisesRegex(host.Failure, "already_protected"):
                self.call("sign", text=signed, signer=fingerprint)

    def test_encryption_and_integrity(self):
        message = "Ü" * 30000 + "\n- 🙂"
        for recipients in ([self.rsa], [self.cv], [self.rsa, self.cv]):
            output = self.call("encrypt", recipients=recipients, text=message)["text"]
            self.assertEqual(self.call("decrypt", text=output)["text"], message)
            listing = subprocess.run(["gpg", "--no-options", "--batch", "--list-packets"],
                                     input=output.encode(), capture_output=True).stdout
            self.assertEqual(listing.count(b"keyid 0000000000000000"), len(recipients))
            with self.assertRaises(host.Failure):
                self.call("decrypt", text=output + output)
        signed = self.call("sign_and_encrypt", recipients=[self.cv], signer=self.ed, text=message)
        opened = self.call("decrypt", text=signed["text"])
        self.assertEqual(opened["text"], message)
        self.assertEqual(opened["signatures"][0]["fingerprint"], self.ed)

    def test_aead_integrity(self):
        message = b"AEAD fixture"
        args = ("--trust-model", "always", "--force-aead", "--recipient", self.cv + "!", "--encrypt")
        original = self.gpg("--armor", *args, data=message).stdout
        self.assertEqual(self.call("decrypt", text=original.decode())["text"], message.decode())
        packet = self.gpg("--dearmor", data=original).stdout
        altered = packet[:-1] + bytes([packet[-1] ^ 1])
        armor = self.gpg("--enarmor", data=altered).stdout.decode().replace("PGP ARMORED FILE", "PGP MESSAGE")
        with self.assertRaises(host.Failure):
            self.call("decrypt", text=armor)

    def test_public_import_preview_and_mixed_rejection(self):
        from unittest.mock import patch
        public = self.call("export_public_key", fingerprint=self.ed)["text"]
        secret = self.gpg("--armor", "--export-secret-keys", self.ed).stdout.decode()
        public_packets = self.gpg("--dearmor", data=public.encode()).stdout
        secret_packets = self.gpg("--dearmor", data=secret.encode()).stdout
        mixed_payload = base64.encodebytes(public_packets + secret_packets).decode().rstrip()
        mixed = "-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n" + mixed_payload + "\n-----END PGP PUBLIC KEY BLOCK-----"
        with tempfile.TemporaryDirectory() as isolated:
            with patch.dict(os.environ, {"GNUPGHOME": isolated}):
                try:
                    preview = self.call("preview_public_key", text=public)["keys"]
                    self.assertEqual(preview[0]["fingerprint"], self.ed)
                    self.assertEqual(preview[0]["subkeys"][0]["fingerprint"], self.cv)
                    self.assertEqual(host.keys(), [])
                    for rejection in (secret, mixed, public + public, public.replace("-----END", "-----BROKEN")):
                        for operation in ("preview_public_key", "import_public_key"):
                            with self.assertRaisesRegex(host.Failure, "invalid_public_key"):
                                self.call(operation, text=rejection)
                    self.assertEqual(host.keys(), [])
                    self.call("import_public_key", text=public)
                    self.assertEqual(host.keys()[0]["fingerprint"], self.ed)
                    self.assertEqual(host.keys(secret=True), [])
                    self.assertNotIn(host.keys()[0]["uids"][0]["validity"], {"f", "u"})
                finally:
                    subprocess.run(["gpgconf", "--kill", "all"], capture_output=True)

    def test_key_constraints(self):
        self.assertEqual(len([k for k in host.keys() if "fixture@example.invalid" in
                              str(k["uids"])]), 2)
        with self.assertRaisesRegex(host.Failure, "unsuitable_key"):
            self.call("encrypt", text="test", recipients=[self.ed])
        with self.assertRaisesRegex(host.Failure, "unsuitable_key"):
            self.call("sign", text="test", signer=self.cv)
        self.assertTrue(self.call("export_public_key", fingerprint=self.rsa)["text"].startswith(
            "-----BEGIN PGP PUBLIC KEY BLOCK-----"))
        self.assertFalse(host.usable(dict(available=True, validity="r", usage="s", expires="")))
        self.assertFalse(host.usable(dict(available=True, validity="u", usage="s", expires="1")))

    def test_expired_key(self):
        uid = "Expired fixture <expired@example.invalid>"
        self.gpg("--quick-generate-key", uid, "ed25519", "sign", "1d",
                 extra=["--faked-system-time", "20000101T000000!"])
        fingerprint = next(key["fingerprint"] for key in host.keys() if uid in str(key["uids"]))
        signed = self.gpg("--local-user", fingerprint + "!", "--clearsign",
                          extra=["--faked-system-time", "20000101T000100!"], data=b"old fixture").stdout
        result = self.call("verify", text=signed.decode())["signatures"]
        self.assertEqual(result[0]["state"], "expired_key")
        with self.assertRaisesRegex(host.Failure, "unsuitable_key"):
            self.call("sign", signer=fingerprint, text="old key")

    def test_revoked_key(self):
        uid = "Revoked fixture <revoked@example.invalid>"
        self.gpg("--quick-generate-key", uid, "ed25519", "sign", "0")
        fingerprint = next(key["fingerprint"] for key in host.keys() if uid in str(key["uids"]))
        signed = self.call("sign", signer=fingerprint, text="fixture")["text"]
        certificate = Path(os.environ["GNUPGHOME"]) / "openpgp-revocs.d" / (fingerprint + ".rev")
        source = certificate.read_bytes()
        public_revocation = source[source.index(b":-----BEGIN PGP PUBLIC KEY BLOCK-----") + 1:]
        self.gpg("--import", data=public_revocation)
        result = self.call("verify", text=signed)["signatures"]
        self.assertEqual(result[0]["state"], "revoked_key")
        with self.assertRaisesRegex(host.Failure, "unsuitable_key"):
            self.call("sign", signer=fingerprint, text="revoked key")

    def test_bad_armor_and_no_plaintext_files(self):
        with self.assertRaises(host.Failure):
            self.call("decrypt", text="-----BEGIN PGP MESSAGE-----\n\n!!!\n-----END PGP MESSAGE-----")
        sentinel = "isolated temporary plaintext marker 017f6a5500"
        sealed = self.call("encrypt", recipients=[self.cv], text=sentinel)
        self.assertEqual(self.call("decrypt", text=sealed["text"])["text"], sentinel)
        for file in Path(os.environ["GNUPGHOME"]).rglob("*"):
            if file.is_file():
                self.assertNotIn(sentinel.encode(), file.read_bytes())

    def test_missing_public_key(self):
        signed = self.call("sign", text="test", signer=self.ed)["text"]
        with tempfile.TemporaryDirectory() as isolated:
            old = os.environ["GNUPGHOME"]
            os.environ["GNUPGHOME"] = isolated
            try:
                self.assertEqual(self.call("verify", text=signed)["signatures"][0]["state"], "missing_key")
            finally:
                os.environ["GNUPGHOME"] = old

class GnuPGPolicyTest(unittest.TestCase):
    def test_resolute_backport_provenance_and_dpkg_order(self):
        from unittest.mock import patch

        binary = "/usr/bin/gpg"
        expected = host.hashlib.md5(Path(binary).read_bytes(), usedforsecurity=False).hexdigest().encode()
        def verify(version, owner=b"gpg: /usr/bin/gpg\n", checksum=expected):
            def query(check, *args):
                if args[:2] == ("/usr/bin/dpkg", "--compare-versions"):
                    return subprocess.run(args, capture_output=True, check=False)
                if args[1] == "--search":
                    output = owner
                elif args[1] == "--show":
                    output = b"installed\tgnupg2\t" + version.encode()
                else:
                    output = checksum + b"  usr/bin/gpg\n"
                return subprocess.CompletedProcess(args, 0, output, b"")
            with patch.object(host, "distribution", return_value=("ubuntu", "resolute")), \
                    patch.object(host, "system_query", side_effect=query):
                host.checked_backport(binary)

        verify("2.4.8-4ubuntu3.1")
        verify("2.4.8-4ubuntu2")
        with self.assertRaisesRegex(host.Failure, "gpg_security_update"):
            verify("2.4.8-4ubuntu2~test")
        with self.assertRaisesRegex(host.Failure, r"gpg_unverified \(package_owner_invalid\)"):
            verify("2.4.8-4ubuntu3.1", owner=b"other: /usr/bin/gpg\n")
        with self.assertRaisesRegex(host.Failure, r"gpg_unverified \(package_checksum_mismatch\)"):
            verify("2.4.8-4ubuntu3.1", checksum=b"0" * 32)
        with self.assertRaisesRegex(host.Failure, "gpg_unverified"):
            host.checked_backport("/usr/local/bin/gpg")

    def test_affected_upstream_and_no_processing_on_failure(self):
        from unittest.mock import patch

        for version in ("2.4.9", "2.5.17", "2.6.1"):
            with patch.object(host, "system_query", return_value=subprocess.CompletedProcess(
                    (), 0, f"gpg (GnuPG) {version}\n".encode(), b"")):
                self.assertEqual(host.checked_binary.__wrapped__("/opt/gnupg/bin/gpg")[1], version)
        with patch.object(host, "system_query", return_value=subprocess.CompletedProcess(
                (), 0, b"gpg (GnuPG) 2.5.16\n", b"")):
            with self.assertRaisesRegex(host.Failure, "gpg_security_update"):
                host.checked_binary.__wrapped__("/opt/gnupg/bin/gpg")
        with patch.object(host, "checked_gpg", side_effect=host.Failure("gpg_unverified")), \
                patch.object(host.subprocess, "Popen") as process:
            with self.assertRaisesRegex(host.Failure, "gpg_unverified"):
                host.dispatch({"op": "decrypt", "text": "-----BEGIN PGP MESSAGE-----\n\nAA==\n-----END PGP MESSAGE-----"})
            process.assert_not_called()

    def test_system_query_timeout_and_execution_error_fail_closed(self):
        from unittest.mock import patch

        binary = "/usr/bin/gpg"
        command = ("/usr/bin/dpkg-query", "--search", binary)
        errors = (
            (subprocess.TimeoutExpired(command, 30, output=b"private", stderr=b"private"), "timeout"),
            (OSError("private"), "execution_error"),
        )
        for error, detail in errors:
            with self.subTest(detail=detail), \
                    patch.object(host.shutil, "which", return_value=binary), \
                    patch.object(host, "trusted_program", return_value=binary), \
                    patch.object(host, "distribution", return_value=("ubuntu", "noble")), \
                    patch.object(host.subprocess, "run", side_effect=error) as query, \
                    patch.object(host.subprocess, "Popen") as process:
                host.checked_binary.cache_clear()
                with self.assertRaises(host.Failure) as failure:
                    host.keys()
                self.assertEqual(failure.exception.args, ("gpg_unverified",))
                self.assertEqual(str(failure.exception), f"gpg_unverified (package_owner_{detail})")
                self.assertTrue(failure.exception.__suppress_context__)
                self.assertEqual(host.checked_binary.cache_info().currsize, 0)
                query.assert_called_once_with(command, stdin=subprocess.DEVNULL, capture_output=True,
                                              timeout=30, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"})
                process.assert_not_called()

    def test_invalid_gpg_version_fails_closed(self):
        from unittest.mock import patch

        for status, output in ((0, b"private"), (1, b"gpg (GnuPG) 2.4.9\n")):
            with self.subTest(status=status), patch.object(host, "system_query", return_value=
                    subprocess.CompletedProcess((), status, output, b"private")):
                with self.assertRaisesRegex(host.Failure, r"^gpg_unverified \(gpg_version_invalid\)$"):
                    host.checked_binary.__wrapped__("/opt/gnupg/bin/gpg")


class ProtocolTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        subprocess.run(["bash", "scripts/install.sh", "--browser", "chromium", "--browser", "firefox"],
                       cwd=ROOT, env={**os.environ, "HOME": cls.temp.name, "XDG_DATA_HOME": cls.temp.name,
                                      "XDG_CONFIG_HOME": cls.temp.name}, check=True, capture_output=True)
        cls.installed = Path(cls.temp.name) / host.NAME / "host.py"
        cls.registration = json.loads(cls.installed.with_name("registration.json").read_text())
        cls.origin = "chrome-extension://" + cls.registration["chromium"] + "/"

    def frame(self, payload, *origin, size=None):
        data = struct.pack("=I", len(payload) if size is None else size) + payload
        return subprocess.run([sys.executable, self.installed, *origin], input=data, capture_output=True, timeout=10)

    def response(self, process):
        self.assertEqual(process.returncode, 0)
        self.assertEqual(process.stderr, b"")
        self.assertEqual(struct.unpack("=I", process.stdout[:4])[0], len(process.stdout) - 4)
        return json.loads(process.stdout[4:])

    def test_invalid_framing_and_schema(self):
        for invalid in (b"{", b'{"op":"unknown"}', b'{"op":"get_status","op":"verify"}',
                        b'{"op":"get_status","extra":true}', b'{"op":"export_secret_key"}',
                        b'{"op":"sign","text":"TEST","signer":"--output=/tmp/payload; echo fail"}',
                        b'{"op":"export_public_key","fingerprint":"../../private"}'):
            result = self.response(self.frame(invalid, self.origin))
            self.assertFalse(result["ok"])
            self.assertNotIn("TEST", str(result))
        for size in (0, 3, 0xffffffff, host.LIMIT + 1):
            self.assertFalse(self.response(self.frame(b"{}", self.origin, size=size))["ok"])
        self.assertFalse(self.response(self.frame(json.dumps({
            "op": "verify", "text": "x" * (host.TEXT + 1)
        }).encode(), self.origin))["ok"])

    def test_browser_id_and_parallel_calls(self):
        message = b'{"op":"get_status"}'
        unauthorized = self.frame(message, "chrome-extension://invalid/")
        self.assertEqual((unauthorized.returncode, unauthorized.stdout, unauthorized.stderr), (1, b"", b""))
        firefox = (self.registration["firefox_manifest"], host.GECKO)
        self.assertTrue(self.response(self.frame(message, *firefox))["ok"])
        self.assertEqual(self.frame(message, "/tmp/other.json", host.GECKO).returncode, 1)
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            outcomes = list(pool.map(lambda _: self.frame(message, self.origin, "--parent-window=0"), range(8)))
        self.assertTrue(all(self.response(outcome)["ok"] for outcome in outcomes))

    def test_timeout_and_network_flags(self):
        from unittest.mock import patch
        with patch.object(host, "checked_gpg", return_value=("/usr/bin/sleep", "2.4.9")):
            command = ["/usr/bin/sleep", "10"]
            original = subprocess.Popen
            def wrapped(arguments, **kwargs):
                for flag in ("--disable-dirmngr", "--no-auto-key-retrieve", "--no-auto-key-import",
                             "--no-auto-key-locate", "--no-options"):
                    self.assertIn(flag, arguments)
                return original(command, **kwargs)
            with patch.object(host.subprocess, "Popen", side_effect=wrapped):
                with self.assertRaisesRegex(host.Failure, "timeout_or_limit"):
                    host.run([], timeout=0.02)

    def test_integrity_gates_discard_decrypted_output(self):
        from unittest.mock import patch
        armor = "-----BEGIN PGP MESSAGE-----\n\nAA==\n-----END PGP MESSAGE-----"
        good = [("BEGIN_DECRYPTION", ""), ("DECRYPTION_INFO", "2 9 0"), ("PLAINTEXT", "62"),
                ("DECRYPTION_OKAY", ""), ("GOODMDC", ""), ("END_DECRYPTION", "")]
        unknown = [(code, "0 9 99" if code == "DECRYPTION_INFO" else value) for code, value in good]
        wrong_order = [*good[:3], good[4], good[3], good[5]]
        for records in (unknown, wrong_order, [*good, ("BADMDC", "")], [*good, ("PLAINTEXT", "62")],
                        [marker for marker in good if marker[0] != "GOODMDC"], good[1:]):
            with patch.object(host, "run", return_value=(0, "<not trusted>", records)):
                with self.assertRaises(host.Failure) as rejected:
                    host.dispatch({"op": "decrypt", "text": armor})
                self.assertNotIn("<not trusted>", str(rejected.exception))
        with patch.object(host, "run", return_value=(0, "text", good)):
            self.assertEqual(host.dispatch({"op": "decrypt", "text": armor})["text"], "text")

    def test_gpg_default_key_candidate_reads_isolated_configuration(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as isolated:
            fingerprint = "A" * 40
            configuration = Path(isolated) / "gpg.conf"
            configuration.write_text("default-key " + fingerprint + "!\n")
            with patch.dict(os.environ, {"GNUPGHOME": isolated}):
                self.assertEqual(host.default_signer(), fingerprint)
                configuration.write_text("default-key synthetic@example.invalid\n")
                self.assertEqual(host.default_signer(), "")

    def test_registration_lifecycle(self):
        with tempfile.TemporaryDirectory() as isolated:
            env = {**os.environ, "HOME": isolated, "XDG_DATA_HOME": isolated, "XDG_CONFIG_HOME": isolated}
            commands = ["--browser", "chrome", "--browser", "chromium", "--browser", "firefox", "--browser", "brave"]
            for _ in range(2):
                subprocess.run(["bash", "scripts/install.sh", *commands], cwd=ROOT, env=env,
                               check=True, capture_output=True)
            directory = Path(isolated) / "chromium/NativeMessagingHosts"
            foreign = directory / "other.json"
            foreign.write_text("{}")
            subprocess.run(["bash", "scripts/uninstall.sh", *commands], cwd=ROOT, env=env,
                           check=True, capture_output=True)
            self.assertEqual(foreign.read_text(), "{}")
            self.assertFalse((Path(isolated) / host.NAME / "host.py").exists())


if __name__ == "__main__":
    unittest.main()
