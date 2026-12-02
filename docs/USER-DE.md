# GmailPGP unter Linux

Die [Installation](../README.md) beschreibt die Registrierung des nativen Hosts und das Laden der Erweiterung. GmailPGP ist experimentell. Nutze für die ersten Versuche Testkonten und Testschlüssel.

## Signieren

Öffne die GmailPGP-Optionen, teste die Verbindung zu GnuPG und wähle je Gmail-Konto einen vollständigen Signaturschlüssel-Fingerabdruck. Der optionale Standardschlüssel gilt für Konten ohne Zuordnung. Aktiviere GmailPGP und lade Gmail neu. Wähle im Gmail-Entwurfsmenü den Klartextmodus und prüfe dabei den Text. Der Schalter **Signieren** gilt pro Entwurf. Mit **Senden** wird der Nachrichtentext lokal signiert und geprüft. Ein grafisches Pinentry kann die Passphrase abfragen. Die Gmail-Bestätigung und eine Prüfung der empfangenen Nachricht zeigen, ob die Übergabe erfolgreich war.

Signiert wird ausschließlich der Nachrichtentext einschließlich der sichtbaren Gmail-Textsignatur und der darin enthaltenen Zitate. Inline-PGP erfasst weder Anhänge noch Betreff, Absender, Empfänger und Header. OpenPGP normalisiert Zeilenenden und nachgestellte Leerzeichen. Gmail kann den Text bei Versand oder Anzeige verändern. Rich-Text-Formatierung wird bei unerwarteten DOM-Strukturen blockiert. Tastenkürzel und Terminversand werden bei erkannten geschützten Entwürfen blockiert. Die automatische Versandübergabe hängt von der jeweiligen Gmail-Oberfläche ab.

## Geschützte Darstellung

**Geschützten Editor und Nachrichtenbetrachter öffnen** verwendet standardmäßig die native Browser-Seitenleiste, sofern der Browser sie unterstützt. Wähle **In einem separaten Browser-Tab**, um Erweiterungs-Tabs zu verwenden. Lehnt der Browser das Öffnen der Seitenleiste ab, öffnet GmailPGP einen Tab. In Firefox kannst du die Seitenleiste vorab über das Browser-Menü öffnen, falls Firefox das automatische Öffnen aus Gmail ablehnt. Ohne automatisches Schließen bleibt nach erfolgreicher Übernahme die leere Seitenleiste sichtbar.

Beim Wechsel der Nachricht oder des Gmail-Tabs verschwindet die entschlüsselte Ansicht. Das Schließen der nativen Seitenleiste verwirft den Text ihrer Editoren. Lass sie während der Bearbeitung geöffnet. Der Betrachter zeigt die kryptografische Gültigkeit und die Schlüsselfingerabdrücke. Soweit möglich vergleicht er die in Gmail angezeigte Absenderadresse mit dem Signaturschlüssel. Eine passende Adresse allein bestätigt die Identität nicht.

## Verschlüsseln und entschlüsseln

Wähle im ursprünglichen Gmail-Entwurf **Verschlüsseln**. Wenn der Entwurf bereits Nachrichtentext enthält, bestätige den Hinweis. Google hat zuvor in Gmail eingegebenen Text möglicherweise unverschlüsselt gespeichert. GmailPGP übernimmt den Text in den geschützten Editor, bevor es den Gmail-Nachrichtentext leert. Die bestätigten Empfänger müssen sichtbar sein, und der Entwurf darf keine Anhänge enthalten. Prüfe den Text und jeden vollständigen Empfängerfingerabdruck unabhängig. Klicke **Verschlüsseln und übernehmen**. GmailPGP prüft das eingefügte Ergebnis, kehrt zu Gmail zurück und schließt den geschützten Editor. Verschicke die Nachricht in Gmail mit **Senden**.

Bei einem Übernahmefehler kannst du den Vorgang im geschützten Editor wiederholen. Dort bleibt der Text erhalten. **Verwerfen und schließen** verwirft den Text nach Bestätigung. GmailPGP kopiert ihn dabei nicht zurück nach Gmail. Du kannst den Betreff auch nach der Verschlüsselung ändern. Er bleibt sichtbar und ist weder verschlüsselt noch signiert.

## E-Mail-Signaturen

Speichere unter **E-Mail-Signaturen** eine mehrzeilige Klartextsignatur pro Gmail-Konto und bei Bedarf eine gemeinsame Standardsignatur. Die Signaturen unterstützen Unicode, Leerzeilen und URLs. Der Browser speichert sie lokal. Aktiviere jeden gewünschten Nachrichtentyp ausdrücklich. Für Antworten und Weiterleitungen aktiviere zusätzlich die entsprechende Option. Deaktiviere die automatische Gmail-Signatur, um doppelte Signaturen zu vermeiden.

Bei normalen und signierten E-Mails kannst du die eingefügte Signatur vor dem Versand bearbeiten oder löschen. Gmail kann diese Entwürfe samt Signatur speichern. Bei verschlüsselten E-Mails wählst du zwischen **Signatur unverschlüsselt und unsigniert anhängen**, **Signatur mitverschlüsseln** und **Keine persönliche Signatur einfügen**. Eine bisher mitverschlüsselte Signatur bleibt mitverschlüsselt, bis du die Einstellung änderst. Prüfe im öffentlichen Modus beide Textfelder. Eine bearbeitete oder mehrdeutige Signatur bleibt im vertraulichen Text, bis du sie markierst, in das öffentliche Feld verschiebst und die Veröffentlichung bestätigst. Gmail und Empfänger können die öffentliche Signatur lesen. Sie ist weder verschlüsselt noch Teil der PGP-Signatur.

## Entfernen

Entferne GmailPGP in den Browser-Erweiterungen und führe aus dem Installationsordner `./scripts/uninstall.sh` aus. Bei abweichenden Desktop-Konfigurationspfaden verwende dieselben Umgebungsvariablen wie bei der Installation.
