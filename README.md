# GmailPGP 0.1.0 · experimental

GmailPGP connects Gmail in a Linux browser to your local GnuPG keyring. It adds per-draft signing and encryption controls, verifies incoming Inline-PGP signatures and opens encrypted messages in a separate extension tab. These builds are for testing. Gmail delivery, browser compatibility and independent security review are pending.

## Install on Linux

You need Python 3.9+, GnuPG 2.4+ (2.x), GPG-Agent, a graphical Pinentry and a desktop browser. The target browsers are Chrome and Chromium 120+, Firefox 140+ and optionally Brave with Chromium 120+. No root privileges are needed.

1. Extract `GmailPGP-0.1.0-linux.tar.gz` and keep the extracted directory in place. From a source checkout, generate the extensions with `python3 scripts/build.py`.
2. Run `./scripts/install.sh` from the extracted directory. Use repeatable options such as `--browser chrome --browser firefox` to select browsers explicitly.
3. For Chrome or Chromium, open `chrome://extensions/`, enable Developer mode and select **Load unpacked**. Choose `chromium/` in the Linux package or `build/chromium/` in a source checkout. Brave uses the same folder and `brave://extensions/`.
4. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `firefox/manifest.json` in the Linux package or `build/firefox/manifest.json` in a source checkout. Reload the temporary add-on after a Firefox restart. Regular permanent installation requires Mozilla signing.
5. Open GmailPGP’s extension settings. Test the connection, choose a signing key for your Gmail account by its complete fingerprint and enable GmailPGP. Reload Gmail, use its plain-text mode and send an experimental message to a test account.

Google Chrome and Chromium use the public manifest key for a stable extension ID, independent of the extraction path. The installer derives the same ID from `extension/chromium-key.txt`. Firefox uses the fixed add-on ID in its manifest. Each native registration authorizes just the corresponding ID. The Chromium manifest key is public material generated for local unpacked installation.

To remove GmailPGP, remove the extension in the browser and run `./scripts/uninstall.sh`. The uninstaller removes GmailPGP registrations and its host files. The browser manages its own extension settings. GnuPG data remains in place.

## Documentation

- [Deutsche Benutzeranleitung](docs/USER-DE.md)
- [English user guide](docs/USER-EN.md)
- [Architecture and permissions](docs/ARCHITECTURE.md)
- [Threat model](SECURITY.md)
- [Linux acceptance tests and browser matrix](docs/TESTING.md)
- [Development status](DEVELOPMENT.md)

No Gmail API, OAuth, telemetry or extension-operated external services. Inline-PGP covers only the body. The browser and Gmail still process normal addressing, subject and headers. Rich text, attachments under encryption and alternate send actions have limitations. Review the guides before testing.
