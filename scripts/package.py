#!/usr/bin/env python3
"""Create deterministic archives without embedding local paths or timestamps."""
import gzip
import io
from pathlib import Path
import sys
import tarfile
import tempfile
import zipfile

from build import ROOT, VERSION, build

PREFIX = "GmailPGP-" + VERSION


def package(destination):
    destination.mkdir(parents=True, exist_ok=True)
    linux_files = {}
    with tempfile.TemporaryDirectory() as working:
        for browser in ("chromium", "firefox"):
            folder = Path(working) / browser
            build(browser, folder)
            with zipfile.ZipFile(destination / (PREFIX + "-" + browser + ".zip"), "w") as archive:
                for source in sorted(folder.iterdir()):
                    data = source.read_bytes()
                    linux_files[browser + "/" + source.name] = (data, 0o644)
                    info = zipfile.ZipInfo(source.name, date_time=(1980, 1, 1, 0, 0, 0))
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    for name in ("README.md", "README-DE.md", "LICENSE", "SECURITY.md", "CHANGELOG.md", "DEVELOPMENT.md",
                 "native-host/host.py", "extension/chromium-key.txt", "scripts/register.py",
                 "scripts/install.sh", "scripts/uninstall.sh"):
        mode = 0o755 if name.endswith(".sh") or name == "native-host/host.py" else 0o644
        linux_files[name] = ((ROOT / name).read_bytes(), mode)
    for source in sorted((ROOT / "docs").glob("*.md")):
        linux_files["docs/" + source.name] = (source.read_bytes(), 0o644)
    with (destination / (PREFIX + "-linux.tar.gz")).open("wb") as stream:
        with gzip.GzipFile(filename="", mode="wb", fileobj=stream, mtime=0, compresslevel=9) as zipped:
            with tarfile.open(fileobj=zipped, mode="w", format=tarfile.USTAR_FORMAT) as archive:
                for name, (data, mode) in sorted(linux_files.items()):
                    info = tarfile.TarInfo(PREFIX + "/" + name)
                    info.mode = mode
                    info.size = len(data)
                    archive.addfile(info, io.BytesIO(data))


if __name__ == "__main__":
    package(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist")
