#!/usr/bin/env python3
"""Build standalone WebExtension directories from the shared source."""
import json
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.0"


def build(browser, destination):
    destination.mkdir(parents=True, exist_ok=True)
    source = ROOT / "extension"
    for path in sorted(source.iterdir()):
        if path.suffix in {".js", ".css", ".html"}:
            shutil.copyfile(path, destination / path.name)
    manifest = {
        "manifest_version": 3,
        "name": "GmailPGP",
        "version": VERSION,
        "version_name": VERSION + " experimental",
        "description": "Experimental local OpenPGP for Gmail",
        "permissions": ["nativeMessaging", "storage"],
        "action": {"default_title": "GmailPGP"},
        "content_scripts": [{"matches": ["https://mail.google.com/mail/*"],
                             "js": ["api.js", "compose-text.js", "compose.js", "incoming.js"], "css": ["content.css"],
                             "run_at": "document_start"}],
        "options_ui": {"page": "options.html", "open_in_tab": True},
    }
    if browser == "firefox":
        manifest.pop("version_name")
        manifest["background"] = {"scripts": ["api.js", "background.js"]}
        manifest["browser_specific_settings"] = {"gecko": {
            "id": "gmailpgp@nanotank.github.io", "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]},
        }}
    elif browser == "chromium":
        manifest["background"] = {"service_worker": "background.js"}
        manifest["key"] = (source / "chromium-key.txt").read_text().strip()
        manifest["minimum_chrome_version"] = "120"
    else:
        raise ValueError("Unknown browser")
    (destination / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    for target in ("chromium", "firefox"):
        build(target, Path(sys.argv[1]) / target if len(sys.argv) > 1 else ROOT / "build" / target)
