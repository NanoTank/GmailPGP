# GmailPGP 1.0.1

**[Deutsche Installationsanleitung](README-DE.md)**

GmailPGP connects Gmail in a Linux browser to your local GnuPG keyring. It adds per-draft signing and encryption controls, verifies incoming Inline-PGP signatures and opens encrypted messages in a protected sidebar or extension tab. The user accepted the 0.1.7 release candidate and its security fixes in live Gmail on Chrome, Kubuntu 26.04, KDE Plasma and Wayland. Version 1.0.1 retains that Gmail behavior and improves the reliability of GnuPG validation. See [docs/TESTING.md](docs/TESTING.md).

## Install on Linux

Download the Linux archive from the 1.0.1 entry on the [GitHub releases page](https://github.com/NanoTank/GmailPGP/releases). Save it alongside `SHA256SUMS.txt` and check its digest with `sha256sum --ignore-missing -c SHA256SUMS.txt`. The two browser ZIPs contain extensions only. Use the Linux archive if you also need the host.

You need Python 3.9+, a security-checked GnuPG 2.x build, GPG-Agent, a graphical Pinentry and a desktop browser. The target browsers are Chrome and Chromium 120+, Firefox 140+ and optionally Brave with Chromium 120+. No root privileges are needed for GmailPGP registration. Use a browser and GnuPG package that still receive security updates. The version numbers give compatibility floors. The installer targets regular desktop browser packages. Flatpak and Snap may restrict Native Messaging.

1. Extract `GmailPGP-1.0.1-linux.tar.gz` and keep the extracted directory in place. From a source checkout, generate the extensions with `python3 scripts/build.py`.
2. Run `./scripts/install.sh` from the extracted directory. Use repeatable options such as `--browser chrome --browser firefox` to select browsers explicitly.
3. For Chrome or Chromium, open `chrome://extensions/`, enable Developer mode and select **Load unpacked**. Choose `chromium/` in the Linux package or `build/chromium/` in a source checkout. Brave uses the same folder and `brave://extensions/`.
4. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `firefox/manifest.json` in the Linux package or `build/firefox/manifest.json` in a source checkout. Reload the temporary add-on after a Firefox restart. Regular permanent installation requires Mozilla signing.
5. Open GmailPGP’s extension settings. Test the connection, choose a signing key for your Gmail account by its complete fingerprint and enable GmailPGP. Reload Gmail, use its plain-text mode and send a test message to a test account.

Google Chrome and Chromium use the public manifest key for a stable extension ID, independent of the extraction path. The installer derives the same ID from `extension/chromium-key.txt`. Firefox uses the fixed add-on ID in its manifest. Each native registration authorizes just the corresponding ID. The Chromium manifest key is public material generated for local unpacked installation.

To remove GmailPGP, remove the extension in the browser and run `./scripts/uninstall.sh`. The uninstaller removes the selected GmailPGP registrations and removes the host files when no registration remains. The browser manages its own extension settings. GnuPG data remains in place.

## Update an existing installation

1. Extract the new Linux archive separately. Run the archive's `./scripts/install.sh` for your browser to install or upgrade to Native Messaging Host 0.1.3. The installer and host check GnuPG's security fixes, including supported distro backports. Keep your existing GnuPG keyring and configuration.
2. Update the extension files and reload the extension in the browser's extension manager. Use the same extension ID and browser profile to keep local settings. In Firefox, reload the temporary add-on from the 1.0.1 manifest.
3. Reload Gmail and confirm that the settings show extension 1.0.1 and a working connection to host 0.1.3.

The Compose protection marker survives Gmail reloads. If a recovered draft cannot be confidently assigned while encryption is pending, GmailPGP blocks the recognized unprotected send path. Disable encryption deliberately using the Compose checkbox and confirmation if you intend to release that protection. This check depends on GmailPGP being loaded and recognizing the send path.

See the [GnuPG security requirements and supported backports](docs/GNUPG-SECURITY.md) for the version policy.

## Protected editor and viewer

GmailPGP prefers the native Side Panel in Chrome and Chromium and the extension sidebar in Firefox. Brave uses the Chromium interface when its build exposes it. If the browser declines to open the sidebar or the protected page cannot connect, GmailPGP opens a separate extension tab. Choose a permanent tab preference under **Open protected editor and viewer in**.

The sidebar uses the same protected extension pages as the tab mode. Closing an editor discards its in-memory copy, including when you close the browser sidebar itself. Closing or switching away from a message clears its decrypted view. On browsers that cannot close the sidebar programmatically, it returns to its empty view after a successful transfer.

## Using 1.0.1

In **Email signatures**, save plain-text signatures for individual Gmail accounts and optionally a shared default. Enable each message type you want and turn off Gmail's automatic signature to avoid duplicates. For encrypted mail, choose whether to append the signature in clear text, encrypt it with the message or omit it. Existing encrypted-signature settings retain their previous meaning. GmailPGP can move existing draft text into the protected editor with your approval. After encryption, GmailPGP verifies the inserted ciphertext, returns to Gmail and clears or closes the protected surface. Review the draft and click **Send** manually.

Valid signed blocks can show only the text returned by GnuPG. Expand the details for the original block extracted from Gmail, signature metadata and a fresh verification in a separate extension tab. Text between blocks is marked as unsigned. Verify sender identity separately from cryptographic validity.

For supported formatted drafts, review the plain-text preview and confirm the signed send. The optional automatic conversion is off by default. Some structures require manual conversion. Confidential text for encryption belongs in the separate protected editor.

Import a local public key from armored text or an ASC file through the settings. Review full fingerprints and confirm the import. The recipient picker ranks address matches and local trust, and requires explicit fingerprint selection and confirmation.

## Documentation

- [Deutsche Benutzeranleitung](docs/USER-DE.md)
- [English user guide](docs/USER-EN.md)
- [Architecture and permissions](docs/ARCHITECTURE.md)
- [Threat model](SECURITY.md)
- [Linux acceptance tests and browser matrix](docs/TESTING.md)
- [German security and acceptance report](docs/SECURITY-REVIEW-0.1.6-DE.md)
- [Development status](DEVELOPMENT.md)

No Gmail API, OAuth, telemetry or extension-operated external services. Inline-PGP covers only the body. The browser and Gmail still process normal addressing, subject and headers. Rich text, attachments under encryption and alternate send actions have limitations. Review the guides before testing.
