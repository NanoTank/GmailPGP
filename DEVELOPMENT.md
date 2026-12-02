# GmailPGP · Entwicklungsstand

GmailPGP 1.0.1 basiert auf dem in echtem Gmail abgenommenen Entwicklungsstand 0.1.7. Die [Testdokumentation](docs/TESTING.md) nennt die Abnahmeumgebung. Die [Sicherheitsprüfung](docs/SECURITY-REVIEW-0.1.6-DE.md) dokumentiert verbleibende Befunde. Die unabhängige externe Prüfung steht aus. Die folgenden Etappen beschreiben frühere Entwicklungsstände.

## 0.1.1 experimental

Der Ausgangspunkt `34eba5c` sichert die unter Chrome praktisch abgenommene Signaturfassung. Die unten dokumentierte Gmail-Abnahme gilt für 0.1.0. Für 0.1.1 wurden lokale GnuPG-Tests und simulierte Browser-Fixtures ausgeführt.

- Eingehende Signaturen erhalten eine kompakte, pro Block zugeordnete Darstellung der GnuPG-Prüfausgabe. Originalblock und Metadaten bleiben in den Details zugänglich. Ein Erweiterungstab kann den übergebenen Block separat prüfen.
- Der normale Senden-Button und die beiden lokalen Prüfungen der Klartextsignatur bleiben erhalten. Unterstützte formatierte Entwürfe erhalten eine Klartextvorschau. Die optionale automatische Umwandlung ist standardmäßig aus.
- Verschlüsselter Versand nutzt dieselben browserseitigen Einfügemethoden und prüft das zurückgelesene Chiffrat sowie die Empfänger und den Entwurf bei der Sendeübergabe. Der Host akzeptiert AES/OCB-AEAD bei vollständiger GnuPG-Integritätsbestätigung.
- Die Einstellungen bieten Schlüsselauswahl, lokale öffentliche Importvorschau mit Bestätigung und getrennte Versions- und Verbindungsinformationen.
- GitHub Actions initialisiert den Checkout explizit mit SHA-256 und prüft das geladene Objekt gegen den Ereignis-Commit. Die Paketierung verwendet unveränderte Erweiterungs- und Host-IDs.

Die [Testanleitung](docs/TESTING.md) enthält die offenen praktischen Fälle. Die [Sicherheitsdokumentation](SECURITY.md) beschreibt die überprüften Grenzen. Eine unabhängige Prüfung und eine erneute Live-Gmail-Abnahme der 0.1.1 stehen aus.

## Etappe 1 · native Schnittstelle

Der Python-Host verarbeitet genau eine gerahmte JSON-Anfrage je Prozess. Der Linux-Installer erzeugt getrennte Chrome-, Chromium-, Brave- und Firefox-Registrierungen. Status, Schlüsselauflistung und öffentlicher Export sind angebunden. Signieren, Prüfen, Verschlüsseln und Entschlüsseln sind implementiert und durch eine isolierte GnuPG-Testsuite abgedeckt. Öffentlicher Import steht aus. Mindestversionen sind Python 3.9 und GnuPG 2.4.0.

`python3 -m unittest discover -s tests -v` startet die lokale Suite. In der Entwicklungsumgebung verbietet die Sandbox das Binden von Unix-Sockets. Mit `GMAILPGP_ALLOW_SOCKET_SKIP=1` läuft dort die native Protokoll- und Registrierungssuite. Ohne diesen expliziten Schalter führt ein defekter GPG-Agent zur fehlgeschlagenen Suite.

## Nächste Etappen

1. Hintergrundprozess und Signaturschlüsselauswahl mit Chrome-/Firefox-Manifesten verbinden.
2. Pro Compose-Editor fail-closed signieren, DOM-Rücklesen, unabhängige Prüfung und abgesicherte Sendeübergabe verifizieren.
3. Clearsign-Blöcke eingehender Nachrichten separat prüfen und Identität, Fingerabdruck und GnuPG-Status getrennt ausweisen.
4. Isolierten Verschlüsselungseditor und Entschlüsselungsviewer ergänzen. Empfängerzuordnung und Schutzmaßnahmen für BCC und Anhänge vor Gmail-Übergabe prüfen.
5. Native End-to-End-Browsertests, Gmail-Abnahme, unabhängige Sicherheitsprüfung und Paketierung abschließen.

## Etappe 2 · Signieren und Browser-Manifeste

`python3 scripts/build.py` erzeugt `build/chromium` und `build/firefox`. Die Optionen verbinden den Host, zeigen verfügbare Signaturschlüssel und speichern die Auswahl je Konto anhand des vollständigen Fingerabdrucks. Die Compose-Integration verarbeitet erkannte Gmail-Editoren auf Deutsch und Englisch. Sie blockiert bekannte alternative Versandwege, prüft das lokale Ergebnis erneut mit GnuPG und vergleicht den eingefügten Text vor der Sendeübergabe. Beim Fehler bleibt der Editor bestehen. Änderungen an Gmail-Selektoren und Versandereignissen können die Erkennung umgehen. Die Prüfung des tatsächlich empfangenen Textes ist im Abschnitt zur praktischen Signaturabnahme dokumentiert.

Die JavaScript-Parserprüfung läuft offline mit `python3 tests/check-js.py` oder alternativ `node --check` je Datei. Die Chromium-/Firefox-DOM-Fixtures laufen mit Playwright über `node tests/browser.mjs`, sobald Playwright und dessen Browser installiert sind. In der Entwicklungsumgebung scheiterte schon ein Chrome-Start im Headless-Modus an Socketbeschränkungen. Weitere Browser- und Gmail-Abnahmen bleiben offen.

## Etappe 3 · Eingehende Signaturen

Die Erkennung wertet mehrere vollständig extrahierbare Clearsign-Blöcke pro sichtbarer Nachricht getrennt aus. Die Anzeige nennt den konkreten erfassten Text, den GnuPG-Status und den Abgleich von Gmail-Absender und Schlüsselbenutzerkennung. Änderungen am Nachrichtentext oder Absender verwerfen veraltete Ergebnisse. Die Playwright-Fixtures enthalten zusätzliche Tests zum Identitätsabgleich und zur sicheren Textanzeige. In dieser Sandbox wurden Parser und native Protokolltests ausgeführt.

## Etappe 4 · Geschützte Tabs, Pakete und Sicherheitsprüfung

Verschlüsselung und Entschlüsselung verwenden separate Erweiterungs-Tabs. Die Übergabe von Chiffrat prüft Ticket, Empfänger und Entwurfszustand. Ein separater Bestätigungsschritt führt zum Versand. Sichtbare Empfänger werden im geschützten Editor einzeln einem vollen Fingerabdruck zugeordnet. GmailPGP verbirgt alle OpenPGP-Empfänger-IDs. Bei Empfängern außerhalb des erkannten DOM-Musters, nicht leeren Entwürfen und erkannten Anhängen lässt sich die Verschlüsselung nicht fortsetzen.

Bei der Durchsicht wurden GnuPG-Status und Diagnostik auf getrennte Dateideskriptoren gelegt, die Integritätsfolge gekapselter Nachrichten strenger geprüft und bei Clearsign die Textabdeckung direkt aus GnuPG übernommen. Reproduzierbare Archive werden mit `./scripts/package.sh` erzeugt. Die [Testanleitung](docs/TESTING.md) unterscheidet Protokollsimulation, Browser-Fixtures und echte Gmail-Abnahme.

## Offene Anforderungen

- Weitere Gmail-Tests zur Signaturfunktion in Chromium und Firefox, praktische Abnahme der Verschlüsselung, weitere KDE-Szenarien und unabhängige Sicherheitsprüfung.
- Gmail-Selektoren und Empfängerchips an den beobachteten Varianten abgleichen. Eine unbekannte Versandaktion oder eine neue DOM-Struktur kann die Blockierung umgehen.
- Weiterführende Realbrowser-Automatisierung und Mozilla-Signierung des Firefox-Add-ons. Ein geeigneter, als vollständiger Fingerabdruck konfigurierter GnuPG-Standardschlüssel kann als Vorauswahl erscheinen. Andere Aliasformate werden manuell gewählt.
- Flatpak-/Snap-Integration je Paket und Portal testen. Brave bleibt optional und unbestätigt.

## Gmail-Klartextversand unter Chrome, KDE und Wayland

Im ersten praktischen Test waren Installation, Host-Verbindung, GnuPG 2.4.8, Standardschlüssel und die beiden Compose-Optionen bestätigt. Der Klartextversand brach mit der bisherigen Sammelmeldung ab. Die Meldung ließ offen, ob sich die DOM-Struktur, die Header, der Editor oder die Einfügung geändert hatte. Reproduzierbare Fehlalarme im alten Code sind ein neu erzeugtes verstecktes Entwurfsfeld, rein strukturelle Text-Wrapper und ein zusätzlich ausgelöstes Input-Ereignis bei unverändertem Text.

Die neue Fassung zeigt im Entwurf getrennte Diagnosecodes ohne Nachrichten- oder Kontodaten. Sie prüft den zurückgelesenen PGP-Block nach der Einfügung mit GnuPG und vergleicht den Editorinhalt bis zur Sendeübergabe erneut. Das Fixture deckt harmlose DOM-Änderungen, Betreffänderungen, fehlgeschlagene oder abweichende Einfügung, ungültige Signatur und Texteingaben während der Prüfung ab. Bei einem Abbruch genügt es, den Diagnosecode in eckigen Klammern zu melden.

### Folgebuild für `[insert_mismatch]`

Der praktische Folgetest unter Chrome und KDE Wayland grenzt den Abbruch auf die Einfügung und das Rücklesen ein. Der [Chromium-Quellcode](https://chromium.googlesource.com/chromium/src/%2B/f63f90fb1fe4f149ddf07ecbe7c1c695a1240dbb/third_party/blink/renderer/core/editing/commands/insert_text_command.cc) zeigt die Neubalancierung von Leerraum bei der Texteingabe. Welche Änderung im getesteten Gmail-Entwurf auftrat, ist ohne den Strukturvergleich nicht belegt.

Unter der Fehlermeldung im Entwurf lässt sich **Strukturdiagnose** öffnen. Der Bericht enthält ausschließlich Zeichenzahlen (Unicode-Codepunkte), UTF-8-Bytes, Zeilenzahlen, Arten von Zeilenenden, abschließende Umbrüche, NBSP-Zahlen und die erste Abweichung als 1-basierte Position mit Zeichenkategorien. Die Diagnose wird weder protokolliert noch gespeichert oder weitergegeben.

Die Alternative zu `execCommand` besteht aus Textknoten und `br`-Elementen mit anschließender Eingabebenachrichtigung. Gmail kann die Einfügung oder Benachrichtigung anders verarbeiten als eine native Texteingabe. Deswegen werden Browser-Einfügung und versuchte Alternative lokal ausgelesen. Für den Vergleich werden CRLF/LF, Abschlussumbrüche nach der Signatur sowie ASCII-Leerzeichen und Tabs am Ende der signierten Klartextzeilen berücksichtigt. Eingebetteter Leerraum und NBSP bleiben unverändert. Signaturdaten und Armor-Header müssen übereinstimmen. GnuPG prüft den zurückgelesenen Block unabhängig vom Einfügeweg. Details zur Klartextsignatur stehen in [RFC 9580, Abschnitt 7](https://www.rfc-editor.org/rfc/rfc9580.html#section-7).

### Erfolgreiche praktische Signaturabnahme

Der Klartextversand mit Signatur wurde in echtem Gmail unter Chrome auf Linux mit KDE Wayland und vier Monitoren bestätigt. Die tatsächlich zugestellte E-Mail wurde heruntergeladen und ihr MIME-Klartextteil extrahiert. Eine unabhängige Prüfung dieses Teils mit GnuPG bestätigte eine gültige Ed25519-Signatur.

GmailPGP prüfte die eingehende Signatur automatisch. Bei abweichender Absenderidentität zeigte GmailPGP die erwartete Warnung an.

## Zweisprachige Installationsanleitungen

Bei jeder Versionsänderung `README.md` und `README-DE.md` im selben Änderungsstand aktualisieren. Vergleiche beide Anleitungen mit `scripts/build.py`, den erzeugten Archivnamen, den Mindestversionen und Installationsbefehlen sowie der tatsächlich erforderlichen Host-Version. Prüfe auch die Schritte für Neuinstallation, Aktualisierung und Deinstallation und die Hinweise zur Seitenleiste und zum separaten Tab. Die deutsche Anleitung soll für eine eigenständige Linux-Neuinstallation ausreichen.
