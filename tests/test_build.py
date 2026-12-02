import json
from pathlib import Path
import struct
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import VERSION
from register import GECKO, chromium_id


class PackageTest(unittest.TestCase):
    def test_build_reproducibility_and_permissions(self):
        prefix = "GmailPGP-" + VERSION
        packages = [prefix + "-" + suffix for suffix in ("chromium.zip", "firefox.zip", "linux.tar.gz")]
        with tempfile.TemporaryDirectory() as working:
            folder = Path(working)
            for name in ("first", "second"):
                subprocess.run([sys.executable, ROOT / "scripts/package.py", folder / name],
                               check=True, capture_output=True)
            for name in packages:
                self.assertEqual((folder / "first" / name).read_bytes(), (folder / "second" / name).read_bytes())
            with zipfile.ZipFile(folder / "first" / packages[0]) as chrome, \
                    zipfile.ZipFile(folder / "first" / packages[1]) as firefox:
                manifests = [json.loads(source.read("manifest.json")) for source in (chrome, firefox)]
                self.assertEqual(manifests[0]["background"], {"service_worker": "background.js"})
                self.assertEqual(manifests[1]["background"], {"scripts": ["api.js", "background.js"]})
                self.assertEqual(manifests[1]["browser_specific_settings"]["gecko"]["id"], GECKO)
                self.assertRegex(chromium_id(), r"^[a-p]{32}$")
                self.assertEqual(manifests[0]["side_panel"]["default_path"], "panel.html")
                self.assertEqual(manifests[1]["sidebar_action"]["default_panel"], "panel.html")
                for archive, manifest in zip((chrome, firefox), manifests):
                    self.assertEqual(manifest["permissions"],
                                     ["nativeMessaging", "storage"] + (["sidePanel"] if archive is chrome else []))
                    self.assertNotIn("web_accessible_resources", manifest)
                    self.assertNotIn("externally_connectable", manifest)
                    self.assertEqual(manifest["content_scripts"][0]["matches"], ["https://mail.google.com/mail/*"])
                    self.assertEqual(manifest["version"], VERSION)
                    self.assertEqual(set(manifest["icons"]), {"16", "32", "48", "128"})
                    self.assertEqual(manifest["action"]["default_icon"], manifest["icons"])
                    for pixels, icon in manifest["icons"].items():
                        data = archive.read(icon)
                        self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
                        self.assertEqual(struct.unpack(">II", data[16:24]), (int(pixels), int(pixels)))
                    names = archive.namelist()
                    for name in manifest["content_scripts"][0]["js"] + ["editor.html", "viewer.html", "panel.html", "panel.js"]:
                        self.assertIn(name, names)
                    self.assertNotIn("chromium-key.txt", names)
            with tarfile.open(folder / "first" / packages[2]) as linux:
                self.assertIn(prefix + "/README-DE.md", linux.getnames())
                for script in ("install.sh", "uninstall.sh"):
                    self.assertEqual(linux.getmember(prefix + "/scripts/" + script).mode, 0o755)
                for member in linux:
                    self.assertTrue(member.isfile())
                    self.assertTrue(member.name.startswith(prefix + "/"))
                    self.assertEqual(member.mtime, 0)
                    self.assertNotIn(b"PRIVATE KEY", linux.extractfile(member).read())


if __name__ == "__main__":
    unittest.main()
