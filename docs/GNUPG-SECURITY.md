# GnuPG security requirements for GmailPGP 1.0.1

Native Messaging Host 0.1.3 checks the GnuPG executable at installation and at runtime before passing OpenPGP data to it. It resolves the executable selected by `PATH` and uses that resolved path. The file and its parent directories must be root-owned and protected against modification by other users. On Debian and Ubuntu the standard `/usr/bin/gpg` must belong to the installed `gpg` package from source package `gnupg2`, and its bytes must match the local dpkg package metadata. For older supported GnuPG builds the host compares the distro package version with the security floor using `dpkg --compare-versions`. A package installed for a different executable does not satisfy the check.

Each GnuPG validation system query has a 30-second timeout. Timeouts and other validation failures block OpenPGP processing. Test diagnostics identify the failed check with a fixed code and omit raw process output. Native Messaging clients still receive the existing error codes.

GnuPG 2.4.9 and newer 2.4 releases include the fix for CVE-2025-68973. For the 2.5 series, GmailPGP requires at least 2.5.17. This also accounts for the GnuPG agent and TPM advisories in those releases. GnuPG 2.6 and later 2.x releases meet these upstream floors. The 2.4 series has reached upstream end of life. Use a maintained upstream or distribution package and keep GnuPG, GPG-Agent, Pinentry and their system libraries updated. The host checks these known floors and does not attest all components of the installation. [Armor parser fix](https://dev.gnupg.org/T7906.html), [GnuPG 2.5.17](https://dev.gnupg.org/T7996.html), [Ubuntu GnuPG advisories](https://ubuntu.com/security/cves?package=gnupg2), [Upstream support dates](https://gnupg.org/download/index.html)

| Distribution | Minimum verified `gpg` package for the older 2.4 backport |
| --- | --- |
| Ubuntu 26.04 LTS / Kubuntu 26.04 LTS (`resolute`) | `2.4.8-4ubuntu2` |
| Ubuntu 25.10 (`questing`) | `2.4.8-2ubuntu2.1` |
| Ubuntu 24.04 LTS (`noble`) | `2.4.4-2ubuntu17.4` |
| Debian 13 (`trixie`) | `2.4.7-21+deb13u1` |
| Debian `forky` / `sid` | `2.4.8-5` |

The Resolute package changelog records the CVE fix at `2.4.8-4ubuntu2` on 5 January 2026. The practically tested Kubuntu package `2.4.8-4ubuntu3.1` is above this floor. Package floors describe the fix for this advisory, independently of distribution support status. [Resolute source package](https://launchpad.net/ubuntu/+source/gnupg2/2.4.8-4ubuntu2), [Ubuntu USN-7946-1](https://ubuntu.com/security/notices/USN-7946-1), [Debian security tracker](https://security-tracker.debian.org/tracker/CVE-2025-68973)

Debian reports the import-related verification denial of service CVE-2025-30258 fixed in the supported stable Debian package listed above. Resolved GnuPG 2.5.17 issues also include CVE-2026-24883. The `gpgtar` and `gpgsm` paths are outside GmailPGP's command set. [Debian GnuPG tracker](https://security-tracker.debian.org/tracker/source-package/gnupg2)

Other vetted findings include GPGME T8557, which has no direct path here because the project calls the `gpg` executable, and Libgcrypt T8211, whose relevance depends on the system library and the GnuPG ECDH API it uses. Consult the security status for the installed library package. The host also rejects form-feed characters in cleartext signatures and displays the text GnuPG reports as covered. [GPGME advisory](https://lists.gnupg.org/pipermail/gnupg-announce/2026q4/000517.html), [Libgcrypt advisory](https://lists.gnupg.org/pipermail/gnupg-announce/2026q2/000503.html), [Cleartext-signature advisory discussion](https://ubuntu.com/security/CVE-2025-68972)

## Lokale Prüfung unter Debian, Ubuntu und Kubuntu

Die Versionszeile von `gpg --version` enthält den Sicherheitsstand eines Distributions-Backports in der Regel nicht. Vergleiche die Version des Pakets, dem das tatsächlich ausgewählte Programm gehört. Für Resolute gilt beispielsweise:

```sh
readlink -f "$(command -v gpg)"
dpkg-query -S /usr/bin/gpg
dpkg-query -W -f='${Version}\n' gpg
dpkg --compare-versions "$(dpkg-query -W -f='${Version}' gpg)" ge 2.4.8-4ubuntu2
```

Der letzte Befehl meldet ein erfolgreiches Ergebnis über Exit-Status 0. GmailPGP prüft zusätzlich die Paketmetadaten und den lokalen Dateiabgleich. Bei `gpg_security_update` oder `gpg_unverified` installiere ein gepflegtes Paket aus der vorgesehenen Paketquelle und wiederhole den Verbindungstest. Der Installer installiert keine GnuPG-Pakete.
