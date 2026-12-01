# GmailPGP 0.1.0 · Entwicklungsstand

Experimenteller Entwicklungsstand auf `feature/initial-implementation`. Die praktische Abnahme und unabhängige Sicherheitsprüfung stehen aus.

## Etappe 1 · native Schnittstelle

Der Python-Host verarbeitet genau eine gerahmte JSON-Anfrage je Prozess. Der Linux-Installer erzeugt getrennte Chrome-, Chromium-, Brave- und Firefox-Registrierungen. Status, Schlüsselauflistung und öffentlicher Export sind angebunden. Signieren, Prüfen, Verschlüsseln und Entschlüsseln sind implementiert und durch eine isolierte GnuPG-Testsuite abgedeckt. Öffentlicher Import steht aus. Mindestversionen sind Python 3.9 und GnuPG 2.4.0.

`python3 -m unittest discover -s tests -v` startet die lokale Suite. In der Entwicklungsumgebung verbietet die Sandbox das Binden von Unix-Sockets. Mit `GMAILPGP_ALLOW_SOCKET_SKIP=1` läuft dort die native Protokoll- und Registrierungssuite. Ohne diesen expliziten Schalter führt ein defekter GPG-Agent zur fehlgeschlagenen Suite.

## Nächste Etappen

1. Hintergrundprozess und Signaturschlüsselauswahl mit Chrome-/Firefox-Manifesten verbinden.
2. Pro Compose-Editor fail-closed signieren, DOM-Rücklesen, unabhängige Prüfung und abgesicherte Sendeübergabe verifizieren.
3. Clearsign-Blöcke eingehender Nachrichten separat prüfen und Identität, Fingerabdruck und GnuPG-Status getrennt ausweisen.
4. Isolierten Verschlüsselungseditor und Entschlüsselungsviewer ergänzen. Empfängerzuordnung und Schutzmaßnahmen für BCC und Anhänge vor Gmail-Übergabe prüfen.
5. Native End-to-End-Browsertests, Gmail-Abnahme, unabhängige Sicherheitsprüfung und Paketierung abschließen.

Die Arbeitskopie wurde leer und mit schreibgeschütztem Git-Metadatenverzeichnis bereitgestellt. Etappen-Commits liegen in einem lokalen separaten Git-Verzeichnis. Der Remote-Abruf scheiterte in dieser Umgebung an der DNS-Auflösung.

## Etappe 2 · Signieren und Browser-Manifeste

`python3 scripts/build.py` erzeugt `build/chromium` und `build/firefox`. Die Optionen verbinden den Host, zeigen verfügbare Signaturschlüssel und speichern die Auswahl je Konto anhand des vollständigen Fingerabdrucks. Die Compose-Integration verarbeitet erkannte Gmail-Editoren auf Deutsch und Englisch. Sie blockiert bekannte alternative Versandwege, prüft das lokale Ergebnis erneut mit GnuPG und vergleicht den eingefügten Text vor der Sendeübergabe. Beim Fehler bleibt der Editor bestehen. Änderungen an Gmail-Selektoren und Versandereignissen können die Erkennung umgehen. Eine Bestätigung des tatsächlich empfangenen Textes ist Teil der offenen Abnahme.

Die JavaScript-Parserprüfung läuft offline mit `python3 tests/check-js.py` oder alternativ `node --check` je Datei. Die Chromium-/Firefox-DOM-Fixtures laufen mit Playwright über `node tests/browser.mjs`, sobald Playwright und dessen Browser installiert sind. In der Entwicklungsumgebung scheiterte schon ein Chrome-Start im Headless-Modus an Socketbeschränkungen. Browser- und Gmail-Abnahme bleiben offen.

## Etappe 3 · Eingehende Signaturen

Die Erkennung wertet mehrere vollständig extrahierbare Clearsign-Blöcke pro sichtbarer Nachricht getrennt aus. Die Anzeige nennt den konkreten erfassten Text, den GnuPG-Status und den Abgleich von Gmail-Absender und Schlüsselbenutzerkennung. Änderungen am Nachrichtentext oder Absender verwerfen veraltete Ergebnisse. Die Playwright-Fixtures enthalten zusätzliche Tests zum Identitätsabgleich und zur sicheren Textanzeige. In dieser Sandbox wurden Parser und native Protokolltests ausgeführt.

## Etappe 4 · Geschützte Tabs, Pakete und Sicherheitsprüfung

Verschlüsselung und Entschlüsselung verwenden separate Erweiterungs-Tabs. Die Übergabe von Chiffrat prüft Ticket, Empfänger und Entwurfszustand. Ein separater Bestätigungsschritt führt zum Versand. Sichtbare Empfänger werden im geschützten Editor einzeln einem vollen Fingerabdruck zugeordnet. GmailPGP verbirgt alle OpenPGP-Empfänger-IDs. Bei Empfängern außerhalb des erkannten DOM-Musters, nicht leeren Entwürfen und erkannten Anhängen lässt sich die Verschlüsselung nicht fortsetzen.

Bei der Durchsicht wurden GnuPG-Status und Diagnostik auf getrennte Dateideskriptoren gelegt, die Integritätsfolge gekapselter Nachrichten strenger geprüft und bei Clearsign die Textabdeckung direkt aus GnuPG übernommen. Reproduzierbare Archive werden mit `./scripts/package.sh` erzeugt. Die [Testanleitung](docs/TESTING.md) unterscheidet Protokollsimulation, Browser-Fixtures und echte Gmail-Abnahme.

## Offene Anforderungen

- Echte Gmail-Tests in allen drei verpflichtenden Browsern, unabhängige Sicherheitsprüfung und KDE-Abnahme. Kein Account und keine funktionsfähige Browser-/Agent-Sitzung im aktuellen Sandbox-Profil.
- Playwright-Fixtures sowie die isolierte GnuPG-Suite in einer Linux-Sitzung mit nutzbaren Unix-Sockets ausführen und konkrete Browserstände protokollieren.
- Gmail-Selektoren und Empfängerchips an den beobachteten Varianten abgleichen. Eine unbekannte Versandaktion oder eine neue DOM-Struktur kann die Blockierung umgehen.
- Geprüfter Import öffentlicher Schlüssel, weiterführende Realbrowser-Automatisierung und Firefox-Signierung. Ein geeigneter, als vollständiger Fingerabdruck konfigurierter GnuPG-Standardschlüssel kann als Vorauswahl erscheinen. Andere Aliasformate werden manuell gewählt.
- Flatpak-/Snap-Integration je Paket und Portal testen. Brave bleibt optional und unbestätigt.

## Git-Übergabe

Die Commits sind zusätzlich in `dist/GmailPGP-0.1.0-development.bundle` gesichert. Eine Folgesitzung kann daraus mit `git clone --branch feature/initial-implementation dist/GmailPGP-0.1.0-development.bundle <neuer-checkout>` einen regulären Checkout erstellen. Vor dem Verknüpfen mit GitHub muss der dortige Branch- und Historienstand geprüft werden. Der Entwicklungsstand wurde nicht gepusht.
