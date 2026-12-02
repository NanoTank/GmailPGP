# GmailPGP 1.0.1

GmailPGP verbindet Gmail im Linux-Browser mit deinem lokalen GnuPG-Schlüsselbund. Die Erweiterung kann Nachrichten signieren, verschlüsseln und entschlüsseln. Der geschützte Editor und der Nachrichtenbetrachter öffnen sich je nach Browser in der Seitenleiste oder in einem separaten Erweiterungs-Tab. Der Benutzer hat den Freigabestand 0.1.7 und die Sicherheitskorrekturen in echtem Gmail unter Chrome, Kubuntu 26.04, KDE Plasma und Wayland abgenommen. Version 1.0.1 behält dieses Gmail-Verhalten bei und verbessert die Zuverlässigkeit der GnuPG-Prüfung.

[English installation guide](README.md) · [Deutsche Benutzeranleitung](docs/USER-DE.md)

## 1. Voraussetzungen prüfen

- Linux mit einem Desktop-Browser. Unterstützt werden Google Chrome oder Chromium ab Version 120, Firefox ab Version 140 und optional Brave mit Chromium ab Version 120. Nutze eine Browser-Version, für die der Anbieter noch Sicherheitsupdates liefert. Die Zahlen geben die technische Untergrenze der Erweiterung an.
- Python 3 ab Version 3.9 und ein sicherheitsgeprüftes GnuPG-2.x-Paket aus einer gepflegten Paketquelle. Dazu gehören der GPG-Agent und ein grafisches Pinentry, das bei geschützten Schlüsseln nach der Passphrase fragt.
- Für die Registrierung des Native Messaging Host genügt dein normales Benutzerkonto. Der Installer benötigt kein `sudo`. Für die Installation fehlender Systempakete gelten die Regeln deiner Distribution.

Öffne ein Terminal und prüfe die Werkzeuge. Installiere fehlende Pakete mit der Paketverwaltung deiner Distribution. Die Paketnamen für grafisches Pinentry sind je nach Distribution verschieden. Unter KDE ist häufig `pinentry-qt` verfügbar.

```sh
python3 --version
gpg --version
gpgconf --list-components
```

Der Installer ist für reguläre Desktop-Browserpakete vorgesehen. Flatpak und Snap können den Zugriff auf einen lokal registrierten Host beschränken. Wenn der Verbindungstest scheitert, prüfe zuerst das Browserpaket und dessen Native-Messaging-Unterstützung. Die Paketversion des Systems und die Sicherheitsmeldungen des Distributors bestimmen den Patch-Stand. [GnuPG-Supportzeiträume](https://gnupg.org/download/index.html)

## 2. Linux-Paket entpacken und den Host registrieren

Lade **`GmailPGP-1.0.1-linux.tar.gz`** und **`SHA256SUMS.txt`** aus dem Eintrag für Version 1.0.1 auf der [GitHub-Release-Seite](https://github.com/NanoTank/GmailPGP/releases) in denselben Ordner. Prüfe das Archiv mit `sha256sum --ignore-missing -c SHA256SUMS.txt`. Die separaten Chromium- und Firefox-ZIPs enthalten nur die jeweilige Browser-Erweiterung. Falls du einen Quellcheckout hast, kannst du das vollständige Paket mit `bash scripts/package.sh` unter `dist/` erzeugen. Für den direkten Start aus dem Checkout erzeugt `python3 scripts/build.py` die Erweiterungsordner `build/chromium/` und `build/firefox/`.

Wechsle im Terminal in den Ordner mit dem Linux-Archiv, entpacke es und öffne das entpackte Verzeichnis.

```sh
tar -xzf GmailPGP-1.0.1-linux.tar.gz
cd GmailPGP-1.0.1
```

Registriere den Host für deinen Browser. Wähle einen der folgenden Befehle.

| Browser | Befehl |
| --- | --- |
| Google Chrome | `./scripts/install.sh --browser chrome` |
| Chromium | `./scripts/install.sh --browser chromium` |
| Firefox | `./scripts/install.sh --browser firefox` |
| Brave | `./scripts/install.sh --browser brave` |

Für mehrere Browser kannst du `--browser` wiederholen, etwa mit `./scripts/install.sh --browser chrome --browser firefox`. Beim direkten Start aus dem Quellcheckout führst du denselben Befehl im Checkout aus.

Der Native Messaging Host verbindet die Erweiterung mit GnuPG. Der Installer kopiert den Host in den benutzereigenen Datenordner und registriert pro Browser die zugelassene Erweiterungs-ID. Bewahre das entpackte Verzeichnis am gewählten Ort auf, da der Browser die Erweiterung von dort lädt.

## 3. Browser-Erweiterung laden

### Google Chrome, Chromium und Brave

1. Öffne `chrome://extensions/` in Chrome oder Chromium. In Brave verwende `brave://extensions/`.
2. Aktiviere **Entwicklermodus** und klicke **Entpackte Erweiterung laden**.
3. Wähle den Ordner `chromium/` aus dem Linux-Paket. Bei direkter Installation aus dem Quellcheckout wähle `build/chromium/`.
4. Bestätige die Berechtigungen für Gmail, Native Messaging, lokale Erweiterungseinstellungen und die Seitenleiste, wenn der Browser danach fragt.

Der öffentliche Manifest-Schlüssel hält die Chromium-Erweiterungs-ID unabhängig vom entpackten Pfad stabil.

### Firefox

1. Öffne `about:debugging#/runtime/this-firefox`.
2. Klicke **Temporäres Add-on laden**.
3. Wähle die Datei `firefox/manifest.json` aus dem Linux-Paket. Bei direkter Installation aus dem Quellcheckout wähle `build/firefox/manifest.json`.
4. Lade das Add-on nach einem Firefox-Neustart erneut auf diesem Weg. Für eine reguläre dauerhafte Installation ist eine Mozilla-Signierung erforderlich.

Der Native Messaging Host bleibt nach einem Browser-Neustart registriert.

## 4. Schlüssel und GmailPGP einrichten

Wenn du bereits einen GnuPG-Schlüssel auf einem anderen Rechner verwendest, stelle bei Bedarf ein vorhandenes, geschütztes GnuPG-Backup auf dem neuen Rechner wieder her. Ohne den passenden privaten Schlüssel lassen sich ältere verschlüsselte Nachrichten für diesen Schlüssel nicht entschlüsseln.

Für einen neuen Schlüssel kannst du den geführten Dialog starten. Wähle einen Schlüsseltyp, der Signieren und Verschlüsseln unterstützt, und sichere den Schlüssel geschützt. Mit dem zweiten Befehl kannst du die verfügbaren privaten Schlüssel und die vollständigen Fingerabdrücke anzeigen.

```sh
gpg --full-generate-key
gpg --list-secret-keys --with-fingerprint --with-subkey-fingerprint
```

1. Öffne die GmailPGP-Einstellungen über das Erweiterungssymbol. Stelle bei Bedarf **Sprache** auf **Deutsch**.
2. Klicke **Verbindung testen und Schlüssel aktualisieren**. Erwartet werden **Verbunden**, die GnuPG-Version und **GmailPGP Host 0.1.3**. Die Erweiterung zeigt **1.0.1**.
3. Wähle zum Signieren den vollständigen Fingerabdruck des passenden privaten Signaturschlüssels für dein Gmail-Konto oder einen Standardschlüssel. Aktiviere die gewünschten Optionen und speichere.
4. Zum Verschlüsseln benötigst du die öffentlichen Schlüssel der Empfänger. Unter **Öffentliche Schlüssel importieren** kannst du eine lokale ASC-Datei oder einen Schlüsselblock einfügen. Sieh dir die vollständigen Fingerabdrücke an, prüfe sie über einen unabhängigen Kanal und bestätige erst dann den Import.
5. Lade Gmail neu. Erstelle eine Testnachricht mit unvertraulichem Inhalt und verwende bei Bedarf den Gmail-Klartextmodus. Prüfe je nach ausgewählter Funktion den Signaturstatus oder ver- und entschlüssele eine Nachricht mit einem dafür vorgesehenen Testkonto.

## 5. Seitenleiste und persönliche Signaturen

Unter **Geschützten Editor und Nachrichtenbetrachter öffnen** ist die native Browser-Seitenleiste die bevorzugte Darstellung. Chrome und Chromium öffnen sie aus Gmail. In Firefox öffnest du die GmailPGP-Seitenleiste zunächst über das Browser-Menü. Brave nutzt die Chromium-Schnittstelle, wenn sie im Browser-Build verfügbar ist. GmailPGP verwendet andernfalls einen separaten Erweiterungs-Tab. Du kannst diese Alternative auch dauerhaft einstellen.

Unter **E-Mail-Signaturen** kannst du die persönliche Signatur pro Gmail-Konto und bei Bedarf eine Standardsignatur festlegen. Schalte die gewünschten Einsatzarten ausdrücklich ein. Für verschlüsselte Nachrichten kannst du die Signatur öffentlich anhängen, mitverschlüsseln oder weglassen. Deaktiviere die automatische Gmail-Signatur, wenn du doppelte Signaturen vermeiden möchtest.

Gmail kann vor der Übernahme eingegebenen Text bereits unverschlüsselt gespeichert haben. Schreibe neuen vertraulichen Text im geschützten Editor. Der Versand bleibt manuell. Inline-PGP schützt den Nachrichteninhalt des PGP-Blocks. Betreff, Adressen, Header, Anhänge und eine öffentlich angehängte Signatur bleiben außerhalb davon.

## Bestehende Installation aktualisieren

1. Entpacke das neue Linux-Archiv separat. Führe `./scripts/install.sh` aus dem neuen Paket für deinen Browser aus, um den **Native Messaging Host 0.1.3** zu installieren oder zu aktualisieren. Installer und Host prüfen GnuPG einschließlich unterstützter Distributions-Backports.
2. Aktualisiere die Erweiterungsdateien und lade die Erweiterung im bisherigen Browserprofil neu. Behalte dieselbe Erweiterungs-ID und dasselbe Browserprofil, wenn du die lokalen Einstellungen übernehmen möchtest. In Firefox lädst du das temporäre Add-on aus dem neuen Manifest.
3. Lade Gmail neu und prüfe die Verbindung sowie die angezeigten Versionen.

Der Verschlüsselungsschutz bleibt nach dem Neuladen von Gmail gespeichert. Bei unklarer Zuordnung kann GmailPGP den erkannten Versand blockieren. Hebe die Verschlüsselung über die Checkbox und die Bestätigung bewusst auf, wenn du den Schutz aufgeben willst. Die Prüfung setzt voraus, dass GmailPGP geladen ist und den Versandweg erkennt.

Die [GnuPG-Sicherheitsanforderungen und unterstützten Backports](docs/GNUPG-SECURITY.md) beschreiben die Paketprüfung. Kubuntu 26.04 mit `2.4.8-4ubuntu3.1` erfüllt die Resolute-Anforderung für CVE-2025-68973.

## Fehler beheben und deinstallieren

Wenn kein Host gefunden wird, prüfe, ob du das vollständige Linux-Paket verwendet und den Installer mit der zum Browser passenden Option ausgeführt hast. Lade danach die Erweiterung und Gmail neu und wiederhole den Verbindungstest. Wenn Pinentry nicht angezeigt wird, prüfe das grafische Pinentry-Paket und den GPG-Agent in deiner Desktop-Sitzung. Nutze für Fehlerberichte Diagnosecodes und Testdaten.

Zur Deinstallation entfernst du die Erweiterung im Browser und führst im Paketverzeichnis `./scripts/uninstall.sh` aus. Für einen einzelnen Browser verwende beispielsweise `./scripts/uninstall.sh --browser chrome`. Der Deinstaller entfernt die betreffenden Registrierungen und bei der letzten Registrierung die Host-Dateien. Der Browser verwaltet die Erweiterungseinstellungen. Der GnuPG-Schlüsselbund bleibt bestehen.

## Weitere Dokumentation

- [Deutsche Benutzeranleitung](docs/USER-DE.md)
- [Architektur und Berechtigungen](docs/ARCHITECTURE.md)
- [Bedrohungsmodell](SECURITY.md)
- [Sicherheitsbericht mit verbleibenden Befunden](docs/SECURITY-REVIEW-0.1.6-DE.md)
- [Tests und praktische Abnahme](docs/TESTING.md)
