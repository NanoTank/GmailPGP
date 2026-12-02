# Using GmailPGP on Linux

Follow the [installation instructions](../README.md) to register the native host and load the extension. Start with test accounts and disposable keys.

## Sign a draft

Open GmailPGP settings, test the GnuPG connection and choose a full signing-key fingerprint for each Gmail account. The optional default key applies to accounts without an assignment. Enable GmailPGP and reload Gmail. Select plain text mode in the Gmail compose menu and review the draft. The **Sign** checkbox applies to the current editor. Click Gmail's normal **Send** button. Pinentry may prompt for the signing key. Check Gmail's confirmation and independently verify the received message during acceptance testing.

Inline-PGP signs the body, including text signatures and quotes present in the editable body. It leaves the subject, addressing, headers and attachments unprotected. OpenPGP canonicalizes trailing whitespace and line endings. Gmail may transform text during delivery or display. The adapter blocks unexpected rich-text structures and recognized alternate send actions for protected drafts.

## Protected display

**Open protected editor and viewer in** defaults to the browser’s native sidebar where supported. Select **Separate browser tab** to use extension tabs. A browser that declines the sidebar request uses a tab. Firefox can use the native sidebar when it is already open if the browser blocks opening it directly from Gmail. After transfer, browsers without automatic sidebar closing show the empty panel.

Opening another message or switching Gmail tabs clears decrypted views. Closing the native sidebar discards its editor text. Keep it open while you work on the draft. The protected viewer reports cryptographic validity and key fingerprints, and compares available Gmail sender addresses with the signing key. A matching address alone does not establish identity.

## Encrypt or decrypt

Select **Encrypt** in the original Gmail draft. Confirm the warning if the draft contains a message. Google may have saved text already entered in Gmail in clear text. GmailPGP copies the message to the protected editor before clearing the Gmail body. It requires visible, confirmed recipients and a draft without attachments. Review the text and check each recipient’s complete key fingerprint independently. Click **Encrypt and transfer**. GmailPGP checks the inserted result, returns to Gmail and closes the protected editor. Deliver the message using Gmail’s **Send** button.

If transfer fails, retry from the protected editor while it still holds your text. **Discard and close** discards the editor copy after confirmation. The extension never copies that text back into Gmail. You can edit the subject after encryption. Gmail still sees the subject in clear text, and Inline-PGP leaves it unsigned.

## Email signatures

Save a multiline signature for each Gmail account and optionally a shared default under **Email signatures**. Signatures support Unicode, blank lines and URLs and are stored locally in the browser. Enable each message type explicitly. For replies and forwards, also enable the corresponding option. Turn off Gmail's automatic signature to avoid duplicates.

For normal and signed drafts, you can edit or remove the inserted signature before sending. Gmail may save those drafts, including the signature. For encrypted mail, choose **Append in clear text**, **Encrypt the signature with the message**, or **Do not insert a personal signature**. A previously enabled encrypted signature stays encrypted unless you change the setting. When public mode is active, review the private and public fields. An edited or ambiguous signature remains in the private field until you explicitly move selected text to the public field and confirm. A public signature is readable by Gmail and recipients and falls outside both encryption and the PGP signature.

## Uninstall

Remove GmailPGP from the browser and run `./scripts/uninstall.sh` in the installation folder. Reuse any XDG or Chrome path overrides from the installation.
