# GmailPGP 0.1.1 · experimental

GmailPGP connects Gmail in a Linux browser to your local GnuPG keyring. It adds per-draft signing and encryption controls, verifies incoming Inline-PGP signatures and opens encrypted messages in a separate extension tab. These builds are experimental. The 0.1.0 signing path passed a live Gmail acceptance test in Chrome on Linux. See the separate test results for 0.1.1.

## Install on Linux

You need Python 3.9+, GnuPG 2.4+ (2.x), GPG-Agent, a graphical Pinentry and a desktop browser. The target browsers are Chrome and Chromium 120+, Firefox 140+ and optionally Brave with Chromium 120+. No root privileges are needed.

1. Extract `GmailPGP-0.1.1-linux.tar.gz` and keep the extracted directory in place. From a source checkout, generate the extensions with `python3 scripts/build.py`.
2. Run `./scripts/install.sh` from the extracted directory. Use repeatable options such as `--browser chrome --browser firefox` to select browsers explicitly.
3. For Chrome or Chromium, open `chrome://extensions/`, enable Developer mode and select **Load unpacked**. Choose `chromium/` in the Linux package or `build/chromium/` in a source checkout. Brave uses the same folder and `brave://extensions/`.
4. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `firefox/manifest.json` in the Linux package or `build/firefox/manifest.json` in a source checkout. Reload the temporary add-on after a Firefox restart. Regular permanent installation requires Mozilla signing.
5. Open GmailPGP’s extension settings. Test the connection, choose a signing key for your Gmail account by its complete fingerprint and enable GmailPGP. Reload Gmail, use its plain-text mode and send an experimental message to a test account.

Google Chrome and Chromium use the public manifest key for a stable extension ID, independent of the extraction path. The installer derives the same ID from `extension/chromium-key.txt`. Firefox uses the fixed add-on ID in its manifest. Each native registration authorizes just the corresponding ID. The Chromium manifest key is public material generated for local unpacked installation.

To remove GmailPGP, remove the extension in the browser and run `./scripts/uninstall.sh`. The uninstaller removes GmailPGP registrations and its host files. The browser manages its own extension settings. GnuPG data remains in place.

## Update an existing installation

1. Extract the new Linux archive separately. Run its `./scripts/install.sh` for the same browsers you already registered. This updates the installed Native Messaging Host in place. The 0.1.1 host is required for public-key import, additional signature metadata and authenticated AEAD decryption. Keep your existing GnuPG keyring and configuration.
2. Replace the unpacked Chromium extension files in the directory the browser already uses, then click **Reload** in the browser's extension manager. If using a new extraction path, load its `chromium/` directory and check the settings. In Firefox, reload the temporary add-on from the 0.1.1 manifest and check the settings.
3. Reopen or reload Gmail. In GmailPGP settings, confirm extension and host version 0.1.1, the connection and each account's signing fingerprint before testing with a disposable account.

## Using 0.1.1

Valid signed blocks can show only the text returned by GnuPG. Expand the details for the original block extracted from Gmail, signature metadata and a fresh verification in a separate extension tab. Text between blocks is marked as unsigned. Verify sender identity separately from cryptographic validity.

For supported formatted drafts, review the plain-text preview and confirm the signed send. The optional automatic conversion is off by default. Some structures require manual conversion. Confidential text for encryption belongs in the separate protected editor.

Import a local public key from armored text or an ASC file through the settings. Review full fingerprints and confirm the import. The recipient picker ranks address matches and local trust, and requires explicit fingerprint selection and confirmation.

## Documentation

- [Deutsche Benutzeranleitung](docs/USER-DE.md)
- [English user guide](docs/USER-EN.md)
- [Architecture and permissions](docs/ARCHITECTURE.md)
- [Threat model](SECURITY.md)
- [Linux acceptance tests and browser matrix](docs/TESTING.md)
- [Development status](DEVELOPMENT.md)

No Gmail API, OAuth, telemetry or extension-operated external services. Inline-PGP covers only the body. The browser and Gmail still process normal addressing, subject and headers. Rich text, attachments under encryption and alternate send actions have limitations. Review the guides before testing.
