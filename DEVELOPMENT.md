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
