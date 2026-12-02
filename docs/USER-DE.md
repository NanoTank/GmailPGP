# GmailPGP unter Linux

Die [Installation](../README.md) beschreibt die Registrierung des nativen Hosts und das Laden der Erweiterung. GmailPGP ist experimentell. Nutze für die ersten Versuche Testkonten und Testschlüssel.

## Signieren

Öffne die GmailPGP-Optionen, teste die Verbindung zu GnuPG und wähle je Gmail-Konto einen vollständigen Signaturschlüssel-Fingerabdruck. Der optionale Standardschlüssel gilt für Konten ohne Zuordnung. Aktiviere GmailPGP und lade Gmail neu. Wähle im Gmail-Entwurfsmenü den Klartextmodus und prüfe dabei den Text. Der Schalter **Signieren** gilt pro Entwurf. Mit **Senden** wird der Nachrichtentext lokal signiert und geprüft. Ein grafisches Pinentry kann die Passphrase abfragen. Die Gmail-Bestätigung und eine Prüfung der empfangenen Nachricht zeigen, ob die Übergabe erfolgreich war.

Signiert wird ausschließlich der Nachrichtentext einschließlich der sichtbaren Gmail-Textsignatur und der darin enthaltenen Zitate. Inline-PGP erfasst weder Anhänge noch Betreff, Absender, Empfänger und Header. OpenPGP normalisiert Zeilenenden und nachgestellte Leerzeichen. Gmail kann den Text bei Versand oder Anzeige verändern. Rich-Text-Formatierung wird bei unerwarteten DOM-Strukturen blockiert. Tastenkürzel und Terminversand werden bei erkannten geschützten Entwürfen blockiert. Die automatische Versandübergabe hängt von der jeweiligen Gmail-Oberfläche ab.

## Verschlüsseln und entschlüsseln

Lege einen leeren Gmail-Entwurf ohne Anhänge an. Trage die Empfänger ein, bestätige sie und halte die Empfängerfelder sichtbar. Entferne eine automatisch von Gmail eingefügte Signatur. Wähle **Verschlüsseln** oder klicke **Senden**, wenn Verschlüsselung bereits ausgewählt ist. Schreibe vertraulichen Text im geschützten Erweiterungs-Tab und prüfe jeden vollständigen Empfängerfingerabdruck unabhängig. Bestätige, dass der Entwurf keine Anhänge hat, und verschlüssele den Text. GmailPGP prüft das eingefügte Chiffrat und den Entwurf, wechselt zum ursprünglichen Gmail-Tab zurück und schließt den geschützten Editor. Verschicke die Nachricht in Gmail mit **Senden**. GmailPGP prüft den Entwurf direkt vor der Versandübergabe erneut.

Du kannst den Betreff auch nach der Verschlüsselung ändern. Er bleibt sichtbar und ist weder verschlüsselt noch signiert.

Bei einem Übernahmefehler bleibt der Text im geöffneten geschützten Editor erhalten. Zuvor in Gmail eingegebener Text wurde möglicherweise bereits bei Google gespeichert.

## E-Mail-Signaturen

Speichere unter **E-Mail-Signaturen** eine mehrzeilige Klartextsignatur pro Gmail-Konto und bei Bedarf eine gemeinsame Standardsignatur. Die Signaturen unterstützen Unicode, Leerzeilen und URLs. Der Browser speichert sie lokal. Aktiviere jeden gewünschten Nachrichtentyp ausdrücklich. Für Antworten und Weiterleitungen aktiviere zusätzlich die entsprechende Option. Deaktiviere die automatische Gmail-Signatur, um doppelte Signaturen zu vermeiden.

Bei normalen und signierten E-Mails kannst du die eingefügte Signatur vor dem Versand bearbeiten oder löschen. Gmail kann diese Entwürfe samt Signatur speichern. Bei verschlüsselten E-Mails steht die Signatur im geschützten Editor und wird mitverschlüsselt sowie bei Bedarf mitsigniert. Beim Wechsel zur Verschlüsselung kann GmailPGP seine unveränderte Signatur nach Bestätigung aus einem ansonsten leeren Entwurf übernehmen. Entferne sonstigen Text manuell. GmailPGP berücksichtigt Bearbeitungen und Löschungen der Signatur während der geöffneten Entwurfssitzung.

BCC verwendet dieselbe manuelle Schlüsselauswahl wie To und CC. GmailPGP verbirgt die Schlüssel-IDs aller Empfänger im OpenPGP-Block. Gmail verarbeitet weiterhin die Adressierung. In den Optionen kann ein eigener Verschlüsselungsfingerabdruck für eine entschlüsselbare Kopie angegeben werden.

Für eingehende OpenPGP-Blöcke öffnet **Entschlüsseln** einen Erweiterungs-Tab. Wähle dort **Lokal entschlüsseln**. Bei gültiger Integritätsprüfung erscheint Klartext in diesem Tab. Die automatische Anzeige für Clearsign-Signaturen nennt pro Block den geprüften Text und trennt kryptografische Gültigkeit von lokalem Vertrauen und Absenderabgleich.

Schlüssel werden im bestehenden GnuPG-Schlüsselbund gepflegt. In GmailPGP kann ein öffentlicher Schlüssel nach Fingerabdruck exportiert werden. Importiere öffentliche Schlüssel mit deinem üblichen GnuPG-Werkzeug.

## Entfernen

Entferne GmailPGP in den Browser-Erweiterungen und führe aus dem Installationsordner `./scripts/uninstall.sh` aus. Bei abweichenden Desktop-Konfigurationspfaden verwende dieselben Umgebungsvariablen wie bei der Installation.
