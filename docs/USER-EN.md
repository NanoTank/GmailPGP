# Using GmailPGP on Linux

Follow the [installation instructions](../README.md) to register the native host and load the extension. Start with test accounts and disposable keys.

## Sign a draft

Open GmailPGP settings, test the GnuPG connection and choose a full signing-key fingerprint for each Gmail account. The optional default key applies to accounts without an assignment. Enable GmailPGP and reload Gmail. Select plain text mode in the Gmail compose menu and review the draft. The **Sign** checkbox applies to the current editor. Click Gmail's normal **Send** button. Pinentry may prompt for the signing key. Check Gmail's confirmation and independently verify the received message during acceptance testing.

Inline-PGP signs the body, including text signatures and quotes present in the editable body. It leaves the subject, addressing, headers and attachments unprotected. OpenPGP canonicalizes trailing whitespace and line endings. Gmail may transform text during delivery or display. The adapter blocks unexpected rich-text structures and recognized alternate send actions for protected drafts.

## Encrypt or decrypt

Create a blank Gmail draft with visible, confirmed recipients and no attachments. If Gmail automatically inserted a signature, remove it. Select **Encrypt** or click **Send** if encryption is already selected. Write confidential text in the protected extension tab and independently check each full recipient fingerprint. Confirm the draft has no attachments, then encrypt. GmailPGP verifies the inserted ciphertext and draft, returns to the original Gmail tab and closes the protected editor. Click **Send** in Gmail to deliver. GmailPGP checks the draft again immediately before handing it to Gmail.

You can edit the subject after encryption. Gmail still sees the subject in clear text, and Inline-PGP leaves it unsigned.

If the transfer fails, the protected editor retains your text while the tab remains open. Text previously entered in Gmail may already have been saved by Google.

## Email signatures

Save a multiline signature for each Gmail account and optionally a shared default under **Email signatures**. Signatures support Unicode, blank lines and URLs and are stored locally in the browser. Enable each message type explicitly. For replies and forwards, also enable the corresponding option. Turn off Gmail's automatic signature to avoid duplicates.

For normal and signed drafts, you can edit or remove the inserted signature before sending. Gmail may save those drafts, including the signature. For encrypted drafts, the signature appears in the protected editor and is included in encryption and in any PGP signature. When switching an otherwise blank draft to encryption, GmailPGP offers to move its own untouched signature after confirmation. Clear any other text manually. GmailPGP can track per-draft edits and removals while the compose session is open.

To, CC and BCC use the same manual selection. The encrypted body hides all OpenPGP recipient key IDs. Gmail still handles addressing and metadata. Specify an optional own encryption fingerprint to receive a copy you can decrypt.

For incoming ciphertext, use **Decrypt** beside the message and **Decrypt locally** in the extension tab. The viewer shows plaintext only after a successful integrity check. Automatic Clearsign verification reports the covered text and distinguishes signature validity, address matching and local key trust.

Keep your keys in your regular GnuPG keyring. GmailPGP can export a public key by fingerprint. Import public keys with your usual GnuPG tool.

## Uninstall

Remove GmailPGP from the browser and run `./scripts/uninstall.sh` in the installation folder. Reuse any XDG or Chrome path overrides from the installation.
