#!/usr/bin/env python3
"""Build standalone WebExtension directories from the shared source."""
import json
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.7"
ICON_SIZES = (16, 32, 48, 128)


def build(browser, destination):
    destination.mkdir(parents=True, exist_ok=True)
    source = ROOT / "extension"
    for path in sorted(source.iterdir()):
        if path.suffix in {".js", ".css", ".html"}:
            shutil.copyfile(path, destination / path.name)
    icons = {str(size): f"icon-{size}.png" for size in ICON_SIZES}
    for icon in icons.values():
        shutil.copyfile(source / icon, destination / icon)
    manifest = {
        "manifest_version": 3,
        "name": "GmailPGP",
        "version": VERSION,
        "version_name": VERSION + " experimental",
        "description": "Experimental local OpenPGP for Gmail",
        "permissions": ["nativeMessaging", "storage"],
        "icons": icons,
        "action": {"default_title": "GmailPGP", "default_icon": icons},
        "content_scripts": [{"matches": ["https://mail.google.com/mail/*"],
                             "js": ["api.js", "compose-text.js", "compose.js", "incoming.js"], "css": ["content.css"],
                             "run_at": "document_start"}],
        "options_ui": {"page": "options.html", "open_in_tab": True},
    }
    if browser == "firefox":
        manifest.pop("version_name")
        manifest["sidebar_action"] = {
            "default_title": "GmailPGP",
            "default_panel": "panel.html",
            "open_at_install": False,
        }
        manifest["background"] = {"scripts": ["api.js", "background.js"]}
        manifest["browser_specific_settings"] = {"gecko": {
            "id": "gmailpgp@nanotank.github.io", "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]},
        }}
    elif browser == "chromium":
        manifest["permissions"].append("sidePanel")
        manifest["side_panel"] = {"default_path": "panel.html"}
        manifest["background"] = {"service_worker": "background.js"}
        manifest["key"] = (source / "chromium-key.txt").read_text().strip()
        manifest["minimum_chrome_version"] = "120"
    else:
        raise ValueError("Unknown browser")
    (destination / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    for target in ("chromium", "firefox"):
        build(target, Path(sys.argv[1]) / target if len(sys.argv) > 1 else ROOT / "build" / target)
