# Linux test and acceptance guide

## Automated tests

1. Install Python 3.9+, GnuPG 2.4+, GPG-Agent and Node.js. Use a user session that allows local Unix sockets.
2. Run `python3 -m unittest discover -s tests -v`. The suite generates only temporary GnuPG keys in temporary keyrings and cleans up the isolated agent. No personal keys are read. It also checks native framing, caller arguments, parallel requests, limits, timeout behavior, installation ownership and archive reproducibility.
3. Run `npm install --no-save playwright@1.55.1` and `npx playwright install chromium firefox`, then `node tests/browser.mjs`. These DOM fixtures exercise shared browser-side code with a fake WebExtension API. They do not test Gmail or native browser registration.
4. Generate the archives with `./scripts/package.sh`. Optional output directory can be passed as the first argument.

In the development sandbox, Unix socket binding used by GPG-Agent was denied. Chrome 158.0.8127.88 was present but its headless startup was denied at a socket operation. Firefox and Chromium launcher probes did not produce browser versions. Native framing, registration, timeout and package tests ran using GnuPG 2.4.8. The JavaScript sources passed the JavaScriptCore parser and background authorization fixture, including blocked unauthorized callers, port recovery, isolated decryption and ciphertext-only delivery. The practical Chrome signing result is recorded below.

| Check | Chrome | Chromium | Firefox | Brave |
| --- | --- | --- | --- | --- |
| Manifest and registration file generation | Automated | Automated | Automated | Automated |
| Chromium or Firefox DOM fixture | Pending | Defined, run pending | Defined, run pending | Pending |
| Actual extension installation and Native Messaging | Confirmed for signing | Pending | Pending | Pending |
| Real Gmail signing and verification | Passed | Pending | Pending | Pending |
| Real Gmail encryption and decryption | Pending | Pending | Pending | Pending |
| Pinentry, background restart and parallel use | Pending | Pending | Pending | Pending |
| KDE Wayland, X11, multiplatform displays and themes | Signing passed on KDE Wayland with four monitors. Other scenarios pending | Pending | Pending | Pending |

## Practical Gmail acceptance

Chrome on Linux with KDE Wayland and four monitors passed the live Gmail signing check. The delivered message was downloaded and its MIME plain-text part extracted. GnuPG independently verified a valid Ed25519 signature on that part. GmailPGP automatically verified the incoming signature and displayed the expected warning when the sender identity differed.

Run the following on each mandatory browser using separate test accounts and disposable keys. Record browser and GnuPG versions, package type, desktop, Wayland/X11, Gmail language and expected and actual outcome for each case. Start with distribution packages or upstream releases that can use desktop Native Messaging. Use a dedicated test desktop user if you need to keep disposable keys entirely separate from your regular keyring.

1. Install the Linux package and load the browser extension as described in the README. Test the connection and record the displayed GnuPG and host versions.
2. Generate two local signing keys with the same test email address, one passphrase-protected, plus public encryption keys across the test accounts. Keep the second key available to detect accidental fallback.
3. Enable default signing and choose one exact signing fingerprint. Compose in Gmail plain-text mode. Include an umlaut, emoji, leading dash, blank line, URL, long line, trailing blanks and a Gmail text signature. Click the regular Send button. Check both Gmail confirmation and delivery.
4. From the recipient account download the original message. Decode MIME transfer encoding without editing the body, save the received plain-text part and run `gpg --no-auto-key-retrieve --verify received.txt` with the applicable public key locally. Record the full verified fingerprint and verify it is the selected key. Save the original only in a disposable local test directory.
5. Change the configured signing key and repeat. Check new mail, reply, reply-all, forward, minimized/maximized editors, concurrent editors, two Gmail tabs and multiple Gmail accounts.
6. In a fresh test agent session click Send, cancel Pinentry, and verify that no email arrives and that the draft remains intact. Retry, enter the passphrase in Pinentry and repeat to check existing cache behavior. If no dialog appears, examine the desktop session and agent separately from GmailPGP.
7. With the signing request pending, alter the text and headers, click Send repeatedly and look for multiple deliveries. Try Ctrl+Enter and Gmail Schedule send while protection is active. Check manual per-draft signing opt-out. Repeat with rich formatting and unsupported Gmail DOM variants. Record any path that sends without protection as an acceptance failure.
8. Encrypt in the isolated editor for To, CC and BCC with independently confirmed fingerprint selections. Confirm the standard editor remained blank before delivery and only armor reached Gmail. Export the received body and check recipient key IDs with `gpg --list-packets`. Test attachment rejection and verify that adding an attachment or changing addressing after sealing prevents delivery.
9. Decrypt the message in the recipient browser. Check both plain encryption and signed encryption. Inspect the DOM of the Gmail tab and browser storage for a generated sentinel from the protected text. Test missing keys, cancellation, modified payloads and multiple blocks in a conversation. Confirm decrypted markup-like text displays literally in the viewer.
10. Alter a signed message and check the invalid result. Compare real valid, sender mismatch, missing keys, expired keys and revoked keys. Add text outside an armor block and confirm it is excluded from coverage.
11. Inspect installed extension permissions and browser network monitor. Verify that GmailPGP has no OAuth or extra destinations. Watch the local GnuPG process for unexpected network activity during a missing-key check. Keep browser and host diagnostics free of real email contents.
12. Run under KDE Plasma in Wayland and X11. Move the browser and Pinentry between differently scaled or rotated monitors, including layouts with gaps. Check light and dark themes. Suspend/restart the event page or service worker from browser diagnostics and repeat a fresh operation. Test concurrent browser tabs and multiple browser processes.
13. Remove GmailPGP and run the uninstaller. Check that the selected registrations are gone, and compare the test key fingerprints and GnuPG/Agent configuration before and after uninstall.

Record real results separately from fixture results before declaring acceptance. Independent review is a separate release requirement.
