#!/usr/bin/env python3
"""Single-request native messaging bridge. No diagnostic data on stderr."""
import ctypes
import json
import os
import re
import selectors
import shutil
import signal
import struct
import subprocess
import sys
import time

NAME = "com.nanotank.gmailpgp"
VERSION = "0.1.0"
GECKO = "gmailpgp@nanotank.github.io"
LIMIT = 1_000_000
TEXT = 120_000
FPR = re.compile(r"(?:[A-F0-9]{40}|[A-F0-9]{64})\Z")
SCHEMAS = {
    "get_status": (), "list_public_keys": (), "list_secret_keys": (),
    "sign": ("text", "signer"), "verify": ("text",),
    "encrypt": ("text", "recipients"), "sign_and_encrypt": ("text", "recipients", "signer"),
    "decrypt": ("text",), "export_public_key": ("fingerprint",),
}


class Failure(Exception):
    pass


def require(condition, code="invalid_request"):
    if not condition:
        raise Failure(code)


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


def run(args, data=b"", timeout=90):
    binary = shutil.which("gpg")
    require(binary, "gpg_missing")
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


def usable(key):
    return key["available"] and key["validity"] not in {"r", "e", "d", "i"} and "D" not in key["usage"] and (
        not key["expires"] or int(key["expires"]) > time.time())


def selected(fingerprints, usage, secret=False):
    available = {part["fingerprint"] for key in keys(secret) if key["validity"] not in {"r", "e", "d", "i"}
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
            result.update(fingerprint=fields[0], timestamp=fields[2], algorithm=fields[6],
                          uids=key["uids"] if key else [])
        results.append(result)
    return results


def dispatch(request):
    op = validate(request)
    if op == "get_status":
        rc, output, _ = run(["--version"])
        version = re.match(r"gpg \(GnuPG\) (2)\.(\d+)\.(\d+)", output)
        require(rc == 0 and version and tuple(map(int, version.groups())) >= (2, 4, 0), "gpg_version")
        return {"host": VERSION, "gpg": ".".join(version.groups())}
    if op.startswith("list_"):
        return {"keys": keys(op == "list_secret_keys")}
    if op == "export_public_key":
        rc, output, _ = run(["--armor", "--export", request["fingerprint"]])
        require(rc == 0 and output.startswith("-----BEGIN PGP PUBLIC KEY BLOCK-----"), "missing_key")
        return {"text": output}

    message = request["text"]
    if op in {"verify", "decrypt", "sign"}:
        message = message.replace("\r\n", "\n")
    data = message.encode("utf-8")
    if op == "verify":
        require(message.startswith("-----BEGIN PGP SIGNED MESSAGE-----\n") and
                message.rstrip("\r\n").endswith("-----END PGP SIGNATURE-----"), "invalid_armor")
        rc, _, records = run(["--verify", "-"], data)
        results = signatures(records)
        return {"signatures": results or [{"state": "verify_error"}]}
    if op == "decrypt":
        require(message.count("-----BEGIN PGP MESSAGE-----") == 1 and
                message.count("-----END PGP MESSAGE-----") == 1 and
                message.startswith("-----BEGIN PGP MESSAGE-----\n") and
                message.rstrip("\r\n").endswith("-----END PGP MESSAGE-----"), "invalid_armor")
        rc, output, records = run(["--decrypt", "-"], data)
        tags = dict(records)
        require("BADMDC" not in tags and "ERRMDC" not in tags, "integrity_failed")
        require(all(sum(code == marker for code, _ in records) == 1
                    for marker in ("BEGIN_DECRYPTION", "END_DECRYPTION", "PLAINTEXT", "DECRYPTION_OKAY"))
                and tags.get("DECRYPTION_INFO", "").split()[:1] == ["2"]
                and "GOODMDC" in tags, "missing_secret_key" if "NO_SECKEY" in tags else "decryption_failed")
        require(rc == 0 or any(tag in tags for tag in ("NO_PUBKEY", "BADSIG", "ERRSIG")), "decryption_failed")
        return {"text": output, "signatures": signatures(records)}

    args = ["--armor", "--output", "-"]
    if "signer" in request:
        selected([request["signer"]], "s", secret=True)
        args += ["--local-user", request["signer"] + "!"]
    if "recipients" in request:
        selected(request["recipients"], "e")
        args += ["--trust-model", "always", "--throw-keyids", "--force-mdc", "--compress-algo", "none"]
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


def main():
    # The installer supplies fixed identifiers in a sibling file, never in the request.
    with open(os.path.join(os.path.dirname(os.path.realpath(__file__)), "registration.json"), encoding="utf-8") as file:
        config = json.load(file)
    if not authorized(sys.argv[1:], config["chromium"], config["firefox_manifest"]):
        return 1
    try:
        header = sys.stdin.buffer.read(4)
        require(len(header) == 4)
        size, = struct.unpack("=I", header)
        require(0 < size <= LIMIT)
        payload = sys.stdin.buffer.read(size)
        require(len(payload) == size)
        response = {"ok": True, **dispatch(json.loads(payload.decode("utf-8"), object_pairs_hook=unique_pairs))}
    except Failure as error:
        response = {"ok": False, "error": str(error)}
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
