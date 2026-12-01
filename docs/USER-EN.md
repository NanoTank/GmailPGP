# Using GmailPGP on Linux

Follow the [installation instructions](../README.md) to register the native host and load the extension. Start with test accounts and disposable keys.

## Sign a draft

Open GmailPGP settings, test the GnuPG connection and choose a full signing-key fingerprint for each Gmail account. The optional default key applies to accounts without an assignment. Enable GmailPGP and reload Gmail. Select plain text mode in the Gmail compose menu and review the draft. The **Sign** checkbox applies to the current editor. Click Gmail's normal **Send** button. Pinentry may prompt for the signing key. Check Gmail's confirmation and independently verify the received message during acceptance testing.

Inline-PGP signs the body, including text signatures and quotes present in the editable body. It leaves the subject, addressing, headers and attachments unprotected. OpenPGP canonicalizes trailing whitespace and line endings. Gmail may transform text during delivery or display. The adapter blocks unexpected rich-text structures and recognized alternate send actions for protected drafts.

## Encrypt or decrypt

Create a blank Gmail draft with visible recipient chips and no attachments. If Gmail inserted a plain-text signature automatically, clear it from the draft and add it in the extension editor if desired. Choose **Encrypt**, then write confidential text in the protected extension tab. Confirm each complete recipient fingerprint independently and confirm that the Gmail draft contains no attachments. After encryption, return to Gmail and click **Send**. Gmail may have already saved text previously typed into a draft.

To, CC and BCC use the same manual selection. The encrypted body hides all OpenPGP recipient key IDs. Gmail still handles addressing and metadata. Specify an optional own encryption fingerprint to receive a copy you can decrypt.

For incoming ciphertext, use **Decrypt** beside the message and **Decrypt locally** in the extension tab. The viewer shows plaintext only after a successful integrity check. Automatic Clearsign verification reports the covered text and distinguishes signature validity, address matching and local key trust.

Keep your keys in your regular GnuPG keyring. GmailPGP can export a public key by fingerprint. Import public keys with your usual GnuPG tool.

## Uninstall

Remove GmailPGP from the browser and run `./scripts/uninstall.sh` in the installation folder. Reuse any XDG or Chrome path overrides from the installation.
