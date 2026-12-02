#!/usr/bin/env python3
"""Register GmailPGP for desktop browsers without modifying browser profiles."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
NAME = "com.nanotank.gmailpgp"
GECKO = "gmailpgp@nanotank.github.io"
HOME = Path.home()
CONFIG = Path(os.environ.get("CHROME_CONFIG_HOME") or os.environ.get("XDG_CONFIG_HOME") or HOME / ".config")
XDG_CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or HOME / ".config")
DATA = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local/share") / NAME
BROWSERS = {
    "chrome": (CONFIG / "google-chrome/NativeMessagingHosts", ("google-chrome", "google-chrome-stable")),
    "chromium": (XDG_CONFIG / "chromium/NativeMessagingHosts", ("chromium", "chromium-browser")),
    "brave": (XDG_CONFIG / "BraveSoftware/Brave-Browser/NativeMessagingHosts", ("brave", "brave-browser")),
    "firefox": (HOME / ".mozilla/native-messaging-hosts", ("firefox", "firefox-esr")),
}


def atomic_write(path, data, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            os.fchmod(stream.fileno(), mode)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def encode(value):
    return (json.dumps(value, indent=2) + "\n").encode()


def chromium_id():
    key = base64.b64decode((ROOT / "extension/chromium-key.txt").read_text().strip(), validate=True)
    return hashlib.sha256(key).hexdigest()[:32].translate(str.maketrans("0123456789abcdef", "abcdefghijklmnop"))


def existing(path):
    if path.is_symlink():
        raise ValueError()
    return json.loads(path.read_text()) if path.exists() else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["install", "uninstall"])
    parser.add_argument("--browser", choices=BROWSERS, action="append")
    args = parser.parse_args()
    chosen = args.browser or [name for name, (directory, commands) in BROWSERS.items()
                              if args.action == "uninstall" or directory.parent.exists()
                              or any(shutil.which(command) for command in commands)]
    if not chosen:
        parser.error("No desktop browser detected. Select a browser using --browser.")
    host = DATA / "host.py"
    if not host.is_absolute() or DATA.is_symlink():
        raise ValueError()
    registration = DATA / "registration.json"
    app_id = chromium_id()
    firefox = str(BROWSERS["firefox"][0] / (NAME + ".json"))
    config = {"chromium": app_id, "firefox_manifest": firefox}
    manifests = {}
    for browser in chosen:
        path = BROWSERS[browser][0] / (NAME + ".json")
        manifest = {"name": NAME, "description": "GmailPGP local GnuPG bridge",
                    "path": str(host), "type": "stdio"}
        if browser == "firefox":
            manifest["allowed_extensions"] = [GECKO]
        else:
            manifest["allowed_origins"] = ["chrome-extension://" + app_id + "/"]
        previous = existing(path)
        if previous is not None and previous != manifest:
            raise ValueError()
        manifests[path] = manifest

    previous_registration = existing(registration)
    if previous_registration is not None and previous_registration != config:
        raise ValueError()
    if host.is_symlink() or (host.exists() and previous_registration is None):
        raise ValueError()
    if args.action == "install":
        policy = runpy.run_path(str(ROOT / "native-host/host.py"))
        try:
            policy["checked_gpg"]()
        except policy["Failure"] as error:
            language = os.environ.get("LC_ALL") or os.environ.get("LC_MESSAGES") or os.environ.get("LANG", "")
            message = (
                "Installiere ein gepflegtes GnuPG-Paket mit nachgewiesenem Sicherheitsstand. "
                "Siehe docs/GNUPG-SECURITY.md."
                if language.lower().startswith("de") else
                "Install a maintained GnuPG package with verified security fixes. See docs/GNUPG-SECURITY.md."
            )
            parser.error(f"{message} [{error}]")
        atomic_write(registration, encode(config))
        atomic_write(host, (ROOT / "native-host/host.py").read_bytes(), 0o700)
        for path, manifest in manifests.items():
            atomic_write(path, encode(manifest))
        print("Registered GmailPGP for " + ", ".join(sorted(set(chosen))))
        print("Chromium extension ID: " + app_id)
        print("Load the generated extension using chrome://extensions/ or about:debugging.")
    else:
        for path in manifests:
            path.unlink(missing_ok=True)
        if previous_registration and not any((directory / (NAME + ".json")).exists()
                                             for directory, _ in BROWSERS.values()):
            host.unlink(missing_ok=True)
            registration.unlink(missing_ok=True)
        print("Removed selected GmailPGP registrations.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("GmailPGP registration failed. Check dependencies, permissions and existing registration.")
