# GmailPGP unter Linux

Die [Installation](../README.md) beschreibt die Registrierung des nativen Hosts und das Laden der Erweiterung. GmailPGP ist experimentell. Nutze für die ersten Versuche Testkonten und Testschlüssel.

## Signieren

Öffne die GmailPGP-Optionen, teste die Verbindung zu GnuPG und wähle je Gmail-Konto einen vollständigen Signaturschlüssel-Fingerabdruck. Der optionale Standardschlüssel gilt für Konten ohne Zuordnung. Aktiviere GmailPGP und lade Gmail neu. Wähle im Gmail-Entwurfsmenü den Klartextmodus und prüfe dabei den Text. Der Schalter **Signieren** gilt pro Entwurf. Mit **Senden** wird der Nachrichtentext lokal signiert und geprüft. Ein grafisches Pinentry kann die Passphrase abfragen. Die Gmail-Bestätigung und eine Prüfung der empfangenen Nachricht zeigen, ob die Übergabe erfolgreich war.

Signiert wird ausschließlich der Nachrichtentext einschließlich der sichtbaren Gmail-Textsignatur und der darin enthaltenen Zitate. Inline-PGP erfasst weder Anhänge noch Betreff, Absender, Empfänger und Header. OpenPGP normalisiert Zeilenenden und nachgestellte Leerzeichen. Gmail kann den Text bei Versand oder Anzeige verändern. Rich-Text-Formatierung wird bei unerwarteten DOM-Strukturen blockiert. Tastenkürzel und Terminversand werden bei erkannten geschützten Entwürfen blockiert. Die automatische Versandübergabe hängt von der jeweiligen Gmail-Oberfläche ab.

## Verschlüsseln und entschlüsseln

Lege einen leeren Gmail-Entwurf an. Trage Empfänger in Gmail ein und halte die Einträge sichtbar. Entferne Anhänge und einen eventuell automatisch eingefügten Text aus dem Entwurf. Wähle **Verschlüsseln** und schreibe den vertraulichen Text im geschützten Erweiterungs-Tab. Vergleiche jeden vollständigen Fingerabdruck unabhängig mit den Empfängern. Bestätige, dass der Entwurf keine Anhänge hat. Nach der lokalen Verschlüsselung kehrst du zu Gmail zurück und klickst **Senden**. Wenn du bereits Text in Gmail geschrieben hast, kann Google ihn als Entwurf gespeichert haben.

BCC verwendet dieselbe manuelle Schlüsselauswahl wie To und CC. GmailPGP verbirgt die Schlüssel-IDs aller Empfänger im OpenPGP-Block. Gmail verarbeitet weiterhin die Adressierung. In den Optionen kann ein eigener Verschlüsselungsfingerabdruck für eine entschlüsselbare Kopie angegeben werden.

Für eingehende OpenPGP-Blöcke öffnet **Entschlüsseln** einen Erweiterungs-Tab. Wähle dort **Lokal entschlüsseln**. Bei gültiger Integritätsprüfung erscheint Klartext in diesem Tab. Die automatische Anzeige für Clearsign-Signaturen nennt pro Block den geprüften Text und trennt kryptografische Gültigkeit von lokalem Vertrauen und Absenderabgleich.

Schlüssel werden im bestehenden GnuPG-Schlüsselbund gepflegt. In GmailPGP kann ein öffentlicher Schlüssel nach Fingerabdruck exportiert werden. Importiere öffentliche Schlüssel mit deinem üblichen GnuPG-Werkzeug.

## Entfernen

Entferne GmailPGP in den Browser-Erweiterungen und führe aus dem Installationsordner `./scripts/uninstall.sh` aus. Bei abweichenden Desktop-Konfigurationspfaden verwende dieselben Umgebungsvariablen wie bei der Installation.
