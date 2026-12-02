#!/usr/bin/env python3
"""Single-request native messaging bridge. No diagnostic data on stderr."""
import base64
import binascii
import ctypes
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import stat
import struct
import subprocess
import sys
import time

NAME = "com.nanotank.gmailpgp"
VERSION = "0.1.3"
GECKO = "gmailpgp@nanotank.github.io"
LIMIT = 1_000_000
TEXT = 120_000
SYSTEM_QUERY_TIMEOUT = 30
FPR = re.compile(r"(?:[A-F0-9]{40}|[A-F0-9]{64})\Z")
SCHEMAS = {
    "get_status": (), "list_public_keys": (), "list_secret_keys": (),
    "sign": ("text", "signer"), "verify": ("text",),
    "encrypt": ("text", "recipients"), "sign_and_encrypt": ("text", "recipients", "signer"),
    "decrypt": ("text",), "export_public_key": ("fingerprint",),
    "preview_public_key": ("text",), "import_public_key": ("text",),
}


class Failure(Exception):
    def __init__(self, code, detail=None):
        super().__init__(code)
        self.detail = detail

    def __str__(self):
        code = super().__str__()
        return f"{code} ({self.detail})" if self.detail else code


def require(condition, code="invalid_request", detail=None):
    if not condition:
        raise Failure(code, detail)


def unique_pairs(items):
    result = dict(items)
    require(len(items) == len(result))
    return result


def validate(request):
    require(type(request) is dict and type(request.get("op")) is str)
    op = request["op"]
    require(op in SCHEMAS and set(request) == {"op", *SCHEMAS[op]})
    for key in SCHEMAS[op]:
        value = request[key]
        if key == "text":
            require(type(value) is str and 0 < len(value.encode("utf-8")) <= TEXT and "\0" not in value)
        elif key == "recipients":
            require(type(value) is list and 0 < len(value) <= 32)
            require(all(type(item) is str and FPR.fullmatch(item) for item in value))
            require(len(set(value)) == len(value))
        else:
            require(type(value) is str and FPR.fullmatch(value))
    return op


# CVE-2025-68973. These are distribution-specific source-package floors.
BACKPORTS = {
    ("ubuntu", "noble"): "2.4.4-2ubuntu17.4",
    ("ubuntu", "questing"): "2.4.8-2ubuntu2.1",
    ("ubuntu", "resolute"): "2.4.8-4ubuntu2",
    ("debian", "trixie"): "2.4.7-21+deb13u1",
    ("debian", "forky"): "2.4.8-5",
    ("debian", "sid"): "2.4.8-5",
}


def trusted_program(path):
    path = Path(path).resolve(strict=True)
    for entry in (path, *path.parents):
        info = entry.stat()
        require(info.st_uid == 0 and not info.st_mode & 0o022, "gpg_unverified", "unsafe_permissions")
    require(stat.S_ISREG(path.stat().st_mode), "gpg_unverified", "not_regular_file")
    return str(path)


def system_query(check, *args):
    try:
        return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                              timeout=SYSTEM_QUERY_TIMEOUT, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"})
    except subprocess.TimeoutExpired:
        raise Failure("gpg_unverified", f"{check}_timeout") from None
    except (OSError, ValueError, subprocess.SubprocessError):
        raise Failure("gpg_unverified", f"{check}_execution_error") from None


def distribution():
    values = {}
    for line in Path("/etc/os-release").read_text(encoding="utf-8").splitlines():
        key, _, value = line.partition("=")
        if key in {"ID", "VERSION_CODENAME"}:
            values[key] = value.strip("\"'")
    return values.get("ID"), values.get("VERSION_CODENAME")


def packaged_gpg_version(binary):
    require(binary == "/usr/bin/gpg", "gpg_unverified", "unexpected_package_path")
    query = "/usr/bin/dpkg-query"
    owner = system_query("package_owner", query, "--search", binary)
    match = re.fullmatch(rb"(gpg(?::[a-z0-9-]+)?): /usr/bin/gpg\n", owner.stdout)
    require(owner.returncode == 0 and match, "gpg_unverified", "package_owner_invalid")
    package = match[1].decode("ascii")
    info = system_query("package_metadata", query, "--show",
                        "--showformat=${db:Status-Status}\t${source:Package}\t${Version}", package)
    fields = info.stdout.split(b"\t")
    require(info.returncode == 0 and len(fields) == 3 and fields[:2] == [b"installed", b"gnupg2"]
            and fields[2] and fields[2].isascii(), "gpg_unverified", "package_metadata_invalid")
    checksums = system_query("package_checksum", query, "--control-show", package, "md5sums")
    expected = re.search(rb"(?m)^([a-f0-9]{32})[ \t]+usr/bin/gpg$", checksums.stdout)
    require(checksums.returncode == 0 and expected, "gpg_unverified", "package_checksum_missing")
    # dpkg's local package integrity metadata is MD5. This is not a network trust check.
    actual = hashlib.md5(Path(binary).read_bytes(), usedforsecurity=False).hexdigest().encode("ascii")
    require(actual == expected[1], "gpg_unverified", "package_checksum_mismatch")

    return fields[2].decode("ascii")


def checked_backport(binary, version=None):
    minimum = BACKPORTS.get(distribution())
    require(minimum, "gpg_unverified", "backport_distribution_unknown")
    if version is None:
        version = packaged_gpg_version(binary)
    comparison = system_query("package_version_comparison", "/usr/bin/dpkg", "--compare-versions",
                              version, "ge", minimum)
    require(comparison.returncode != 1, "gpg_security_update")
    require(comparison.returncode == 0, "gpg_unverified", "package_version_comparison_failed")

@lru_cache(maxsize=1)
def checked_binary(binary):
    package_version = packaged_gpg_version(binary) if binary == "/usr/bin/gpg" and distribution()[0] in {"debian", "ubuntu"} else None
    response = system_query("gpg_version", binary, "--no-options", "--version")
    first = response.stdout.splitlines()[:1]
    match = re.fullmatch(rb"gpg \(GnuPG\) (2)\.(\d+)\.(\d+)", first[0]) if first else None
    require(response.returncode == 0 and match, "gpg_unverified", "gpg_version_invalid")
    version = tuple(map(int, match.groups()))
    require(version >= (2, 4, 0), "gpg_version")
    if version[:2] == (2, 4) and version < (2, 4, 9):
        checked_backport(binary, package_version)
    if version[:2] == (2, 5):
        # 2.5.14 fixes the armor parser. 2.5.17 also fixes agent advisory T8044.
        require(version >= (2, 5, 17), "gpg_security_update")
    return binary, ".".join(map(str, version))


def checked_gpg():
    binary = shutil.which("gpg")
    require(binary, "gpg_missing")
    try:
        return checked_binary(trusted_program(binary))
    except (OSError, RuntimeError):
        raise Failure("gpg_unverified", "validation_io_error") from None
    except ValueError:
        raise Failure("gpg_unverified", "validation_data_error") from None


def run(args, data=b"", timeout=90):
    binary, _ = checked_gpg()
    status_read, status_write = os.pipe()
    parent = os.getpid()
    prctl = ctypes.CDLL(None, use_errno=True).prctl

    def stop_on_host_exit():
        # PR_SET_PDEATHSIG. Check for exit between fork and registration.
        if prctl(1, signal.SIGKILL, 0, 0, 0) != 0 or os.getppid() != parent:
            os._exit(1)

    command = [binary, "--no-options", "--display-charset", "utf-8", "--batch",
               "--no-tty", "--pinentry-mode", "ask", "--disable-dirmngr",
               "--no-auto-key-locate", "--no-auto-key-retrieve", "--no-auto-key-import",
               "--no-auto-check-trustdb", "--no-emit-version", "--max-output", str(TEXT),
               "--status-fd", str(status_write), *args]
    with os.fdopen(status_read, "rb") as status_pipe:
        try:
            proc = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, start_new_session=True,
                                    pass_fds=(status_write,), preexec_fn=stop_on_host_exit,
                                    env={**os.environ, "LC_ALL": "C"})
        finally:
            os.close(status_write)
        with proc:
            try:
                output, status = collect(proc, status_pipe, data, timeout)
                rc = proc.wait(timeout=1)
            except (Failure, subprocess.TimeoutExpired, OSError):
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                raise Failure("timeout_or_limit") from None
    records = [line[9:].decode("utf-8", "replace").split(" ", 1)
               for line in status.split(b"\n") if line.startswith(b"[GNUPG:] ")]
    return rc, output.decode("utf-8", "strict"), [(r[0], r[1] if len(r) == 2 else "") for r in records]


def collect(proc, status_pipe, data, timeout):
    deadline = time.monotonic() + timeout
    output = {proc.stdout: bytearray(), status_pipe: bytearray()}
    with selectors.DefaultSelector() as selector:
        for pipe in output:
            selector.register(pipe, selectors.EVENT_READ)
        if data:
            selector.register(proc.stdin, selectors.EVENT_WRITE)
        else:
            proc.stdin.close()
        offset = 0
        while selector.get_map():
            remaining = deadline - time.monotonic()
            require(remaining > 0, "timeout_or_limit")
            for key, event in selector.select(remaining):
                pipe = key.fileobj
                if event == selectors.EVENT_WRITE:
                    try:
                        offset += os.write(pipe.fileno(), data[offset:offset + 4096])
                    except BrokenPipeError:
                        offset = len(data)
                    if offset == len(data):
                        selector.unregister(pipe)
                        pipe.close()
                else:
                    chunk = os.read(pipe.fileno(), 16384)
                    if not chunk:
                        selector.unregister(pipe)
                        continue
                    output[pipe].extend(chunk)
                    require(len(output[pipe]) <= 400_000, "timeout_or_limit")
    return output[proc.stdout], output[status_pipe]


def keys(secret=False):
    rc, listing, _ = run(["--with-colons", "--fixed-list-mode", "--with-fingerprint",
                          "--with-subkey-fingerprint", "--list-secret-keys" if secret else "--list-keys"])
    require(rc == 0, "key_listing_failed")
    return parse_keys(listing, secret)


def parse_keys(listing, secret=False):
    result = []
    primary = current = None
    for line in listing.split("\n"):
        fields = line.split(":")
        kind = fields[0]
        if kind in {"pub", "sec", "sub", "ssb"} and len(fields) > 14:
            current = dict(validity=fields[1], algorithm=fields[3], created=fields[5],
                           expires=fields[6], usage=fields[11], curve=fields[16] if len(fields) > 16 else "",
                           available=not secret or fields[14] != "#", fingerprint="")
            if kind in {"pub", "sec"}:
                primary = {**current, "uids": [], "subkeys": []}
                result.append(primary)
                current = primary
            elif primary is not None:
                primary["subkeys"].append(current)
        elif kind == "fpr" and current is not None and len(fields) > 9 and FPR.fullmatch(fields[9]):
            current["fingerprint"] = fields[9]
        elif kind == "uid" and primary is not None and len(fields) > 9:
            raw = fields[9].encode("utf-8")
            uid = re.sub(rb"\\x([a-fA-F0-9]{2})", lambda match: bytes.fromhex(match[1].decode()), raw)
            primary["uids"].append({"value": uid.decode("utf-8", "replace"), "validity": fields[1]})
    return result


PUBLIC_ARMOR = re.compile(
    r"-----BEGIN PGP PUBLIC KEY BLOCK-----\n"
    r"(?:[A-Za-z][A-Za-z-]*: [^\n]*\n)*\n"
    r"([A-Za-z0-9+/=\n]+)\n-----END PGP PUBLIC KEY BLOCK-----"
)


def public_packets(message):
    match = PUBLIC_ARMOR.fullmatch(message.replace("\r\n", "\n").strip())
    require(match, "invalid_public_key")
    lines = match[1].split("\n")
    if len(lines[-1]) == 5 and lines[-1].startswith("="):
        lines.pop()
    try:
        packets = base64.b64decode("".join(lines), validate=True)
    except binascii.Error:
        raise Failure("invalid_public_key") from None
    cursor = 0
    count = 0
    while cursor < len(packets):
        header = packets[cursor]
        cursor += 1
        require(header & 128, "invalid_public_key")
        if header & 64:
            tag = header & 63
            require(cursor < len(packets), "invalid_public_key")
            length = packets[cursor]
            cursor += 1
            if 192 <= length < 224:
                require(cursor < len(packets), "invalid_public_key")
                length = ((length - 192) << 8) + packets[cursor] + 192
                cursor += 1
            elif length == 255:
                require(cursor + 4 <= len(packets), "invalid_public_key")
                length = int.from_bytes(packets[cursor:cursor + 4], "big")
                cursor += 4
            else:
                require(length < 192, "invalid_public_key")
        else:
            tag = (header >> 2) & 15
            lengths = (1, 2, 4)
            form = header & 3
            require(form < len(lengths), "invalid_public_key")
            end = cursor + lengths[form]
            require(end <= len(packets), "invalid_public_key")
            length = int.from_bytes(packets[cursor:end], "big")
            cursor = end
        require(tag in {2, 6, 13, 14, 17} and (count or tag == 6) and
                0 < length <= len(packets) - cursor, "invalid_public_key")
        count += tag == 6
        cursor += length
    require(count, "invalid_public_key")
    return count


def public_import(message, save):
    count = public_packets(message)
    armor = message.strip().encode("utf-8")
    rc, listing, _ = run(["--with-colons", "--with-fingerprint", "--with-subkey-fingerprint",
                          "--import-options", "show-only", "--dry-run", "--import", "-"], armor)
    preview = parse_keys(listing)
    require(rc == 0 and len(preview) == count and all(key["fingerprint"] for key in preview),
            "invalid_public_key")
    if save:
        rc, _, records = run(["--import", "-"], armor)
        require(rc == 0 and any(code == "IMPORT_OK" for code, _ in records), "import_failed")
    return {"keys": preview}


def valid_key(key):
    return key["validity"] not in {"r", "e", "d", "i"} and "D" not in key["usage"] and (
        not key["expires"] or int(key["expires"]) > time.time())


def usable(key):
    return key["available"] and valid_key(key)


def selected(fingerprints, usage, secret=False):
    available = {part["fingerprint"] for key in keys(secret) if valid_key(key)
                 for part in [key, *key["subkeys"]] if usable(part) and usage in part["usage"]}
    require(all(fingerprint in available for fingerprint in fingerprints), "unsuitable_key")


def signatures(records):
    groups = [[]]
    for code, content in records:
        if code == "NEWSIG" and groups[-1]:
            groups.append([])
        groups[-1].append((code, content))
    results = []
    priority = {"REVKEYSIG": "revoked_key", "EXPKEYSIG": "expired_key", "EXPSIG": "expired_signature",
                "BADSIG": "bad_signature", "NO_PUBKEY": "missing_key", "ERRSIG": "verify_error",
                "VALIDSIG": "valid"}
    valid_groups = any(code == "VALIDSIG" for code, _ in records)
    keyring = keys() if valid_groups else []
    for group in groups:
        tags = dict(group)
        state = next((state for code, state in priority.items() if code in tags), None)
        if state is None:
            continue
        fields = tags.get("VALIDSIG", "").split()
        result = {"state": state}
        if len(fields) >= 9 and FPR.fullmatch(fields[0]):
            primary = fields[9] if len(fields) > 9 else fields[0]
            key = next((key for key in keyring if key["fingerprint"] == primary), None)
            part = next((part for part in [key, *key["subkeys"]]
                         if part["fingerprint"] == fields[0]), None) if key else None
            result.update(fingerprint=fields[0], timestamp=fields[2], algorithm=fields[6],
                          curve=part["curve"] if part else "", uids=key["uids"] if key else [],
                          trust=next((code.removeprefix("TRUST_").lower() for code in tags
                                      if code.startswith("TRUST_")), "unknown"))
        results.append(result)
    return results


def default_signer():
    """Only suggest an explicitly configured complete fingerprint."""
    gpgconf = shutil.which("gpgconf")
    if not gpgconf:
        return ""
    try:
        proc = subprocess.run([gpgconf, "--list-options", "gpg"], stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=3, check=True,
                              env={**os.environ, "LC_ALL": "C"})
        for line in proc.stdout.split(b"\n"):
            if not line.startswith(b"default-key:"):
                continue
            fields = line.split(b":", 9)
            if len(fields) == 10 and fields[9].startswith(b'"'):
                value = fields[9][1:].decode("ascii").removesuffix("!").upper()
                if FPR.fullmatch(value):
                    return value
    except (OSError, UnicodeError, subprocess.SubprocessError):
        pass
    return ""


def dispatch(request):
    op = validate(request)
    if op == "get_status":
        _, version = checked_gpg()
        return {"host": VERSION, "gpg": version}
    if op.startswith("list_"):
        result = {"keys": keys(op == "list_secret_keys")}
        if op == "list_secret_keys":
            result["default_signer"] = default_signer()
        return result
    if op == "export_public_key":
        rc, output, _ = run(["--armor", "--export", request["fingerprint"]])
        require(rc == 0 and output.startswith("-----BEGIN PGP PUBLIC KEY BLOCK-----"), "missing_key")
        return {"text": output}

    message = request["text"]
    if op in {"preview_public_key", "import_public_key"}:
        return public_import(message, op == "import_public_key")
    if op in {"verify", "decrypt", "sign"}:
        message = message.replace("\r\n", "\n")
    data = message.encode("utf-8")
    if op == "verify":
        # Exclude form feeds from clearsign input and use only GnuPG's covered text.
        require("\f" not in message, "invalid_armor")
        markers = re.findall(r"(?m)^-----[A-Z ]+-----$", message)
        require(message.startswith("-----BEGIN PGP SIGNED MESSAGE-----\n") and
                message.rstrip("\n").endswith("\n-----END PGP SIGNATURE-----") and
                [marker for marker in markers if " PGP " in marker] ==
                ["-----BEGIN PGP SIGNED MESSAGE-----", "-----BEGIN PGP SIGNATURE-----",
                 "-----END PGP SIGNATURE-----"], "invalid_armor")
        rc, covered, records = run(["--output", "-", "--verify", "-"], data)
        results = signatures(records)
        if rc != 0:
            results = [result if result["state"] != "valid" else {"state": "verify_error"}
                       for result in results]
        return {"signatures": results or [{"state": "verify_error"}], "covered": covered}
    if op == "decrypt":
        require(message.count("-----BEGIN PGP MESSAGE-----") == 1 and
                message.count("-----END PGP MESSAGE-----") == 1 and
                message.startswith("-----BEGIN PGP MESSAGE-----\n") and
                message.rstrip("\r\n").endswith("-----END PGP MESSAGE-----"), "invalid_armor")
        rc, output, records = run(["--decrypt", "-"], data)
        tags = dict(records)
        require("BADMDC" not in tags and "ERRMDC" not in tags, "integrity_failed")
        sequence = [code for code, _ in records
                    if code in {"BEGIN_DECRYPTION", "DECRYPTION_INFO", "PLAINTEXT", "DECRYPTION_OKAY", "GOODMDC", "END_DECRYPTION"}]
        info = tags.get("DECRYPTION_INFO", "").split()
        mdc = info[:1] == ["2"] and (len(info) == 2 or (len(info) == 3 and info[2] == "0"))
        ocb = len(info) == 3 and info[0] == "0" and info[1] in {"7", "8", "9"} and info[2] == "2"
        require(sequence == ["BEGIN_DECRYPTION", "DECRYPTION_INFO", "PLAINTEXT",
                             "DECRYPTION_OKAY", "GOODMDC", "END_DECRYPTION"] and (mdc or ocb) and
                "DECRYPTION_FAILED" not in tags,
                "missing_secret_key" if "NO_SECKEY" in tags else "decryption_failed")
        require(rc == 0 or (rc == 1 and any(tag in tags for tag in ("NO_PUBKEY", "BADSIG", "ERRSIG"))),
                "decryption_failed")
        return {"text": output, "signatures": signatures(records)}

    args = ["--armor", "--output", "-"]
    if "signer" in request:
        selected([request["signer"]], "s", secret=True)
        args += ["--local-user", request["signer"] + "!"]
    if "recipients" in request:
        selected(request["recipients"], "e")
        args += ["--rfc4880", "--trust-model", "always", "--throw-keyids", "--compress-algo", "none"]
        for fingerprint in request["recipients"]:
            args += ["--recipient", fingerprint + "!"]
        args += ["--encrypt"]
        if "signer" in request:
            args += ["--sign"]
    else:
        require(not re.search(r"(?m)^-----BEGIN PGP ", message), "already_protected")
        args += ["--clearsign"]
    rc, output, records = run([*args, "-"], data)
    require(rc == 0 and output.startswith("-----BEGIN PGP "), "operation_failed")
    require(len(output.encode("utf-8")) <= TEXT, "timeout_or_limit")
    return {"text": output}


def authorized(args, chromium_id, firefox_manifest):
    origin = "chrome-extension://" + chromium_id + "/"
    return args in ([origin], [origin, "--parent-window=0"], [firefox_manifest, GECKO])


def read_exact(size, deadline):
    data = bytearray()
    fd = sys.stdin.fileno()
    with selectors.DefaultSelector() as selector:
        selector.register(fd, selectors.EVENT_READ)
        while len(data) < size:
            remaining = deadline - time.monotonic()
            require(remaining > 0 and selector.select(remaining), "timeout_or_limit")
            chunk = os.read(fd, min(size - len(data), 65536))
            require(chunk)
            data.extend(chunk)
    return data


def main():
    # The installer supplies fixed identifiers in a sibling file, never in the request.
    with open(os.path.join(os.path.dirname(os.path.realpath(__file__)), "registration.json"), encoding="utf-8") as file:
        config = json.load(file)
    if not authorized(sys.argv[1:], config["chromium"], config["firefox_manifest"]):
        return 1
    try:
        deadline = time.monotonic() + 10
        header = read_exact(4, deadline)
        size, = struct.unpack("=I", header)
        require(0 < size <= LIMIT)
        payload = read_exact(size, deadline)
        response = {"ok": True, **dispatch(json.loads(payload.decode("utf-8"), object_pairs_hook=unique_pairs))}
    except Failure as error:
        response = {"ok": False, "error": error.args[0]}
    except (ValueError, RecursionError, OSError, subprocess.SubprocessError):
        response = {"ok": False, "error": "invalid_or_unavailable"}
    encoded = json.dumps(response, ensure_ascii=False).encode("utf-8")
    if len(encoded) > LIMIT:
        encoded = b'{"ok":false,"error":"timeout_or_limit"}'
    sys.stdout.buffer.write(struct.pack("=I", len(encoded)) + encoded)
    sys.stdout.buffer.flush()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError):
        sys.exit(1)
