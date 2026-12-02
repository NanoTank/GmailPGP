# Linux test and acceptance guide

## Automated tests

1. Install Python 3.9+, a [supported GnuPG package](GNUPG-SECURITY.md), GPG-Agent and Node.js. Use a user session that allows local Unix sockets.
2. Run `python3 -m unittest discover -s tests -v`. The suite generates only temporary GnuPG keys in temporary keyrings and cleans up the isolated agent. No personal keys are read. It also checks native framing, caller arguments, parallel requests, limits, timeout behavior, installation ownership and archive reproducibility.
3. Run `npm install --no-save playwright@1.55.1` and `npx playwright install chromium firefox`, then `node tests/browser.mjs`. Run `node tests/check-js-node.mjs` for the scripted routing and compose-text checks. These DOM fixtures exercise shared browser-side code with a fake WebExtension API. They do not test Gmail or native browser registration.
4. Run `node tests/native-browser.mjs` to test the installed extension, Native Messaging connection and confirmed ASC import in a temporary Chromium profile with disposable GnuPG keyrings.
5. Generate the archives with `./scripts/package.sh`. Optional output directory can be passed as the first argument.

## 1.0.1 regression coverage

Native Messaging Host 0.1.3 adds regression coverage for system-query timeouts, execution failures, invalid GnuPG version responses and fail-closed behavior. CI reports the Ubuntu runner's GnuPG installation and package integrity and verifies the SHA-256 checkout, Python and JavaScript suites, Chromium and Firefox fixtures, and Chromium Native Messaging integration.

## 1.0.0 release acceptance

The user accepted the 0.1.7 release candidate on Google Chrome, Kubuntu 26.04 LTS, KDE Plasma and Wayland. Reloading Gmail retained the encryption requirement. An invalid draft session prevented ciphertext handoff. Canceling the release of encryption protection left the Gmail body locked. This is a user-reported live Gmail acceptance. The 1.0.0 release changes version metadata and documentation and uses the same functional code and Native Messaging Host 0.1.2. See the [security and acceptance report](SECURITY-REVIEW-0.1.6-DE.md) for the residual findings and limits of the review.

## 0.1.6 practical acceptance

The user accepted automatic signing, encryption and decryption, combined signing and encryption, personal signatures, editing transferred Gmail drafts, and both protected sidebar views in live Gmail on Google Chrome, Linux, KDE Plasma and Wayland. The acceptance applies to commit `53573b0`. See the [German security and acceptance report](SECURITY-REVIEW-0.1.6-DE.md) for the audited scope, dependencies, findings and proposed corrections.

## 0.1.6 sidebar regression coverage

The router tests exercise native sidebar launch, tab fallback, authenticated panel binding, rejection of mismatched tokens and tabs, revocation on source navigation, and the shared ciphertext handoff. Chromium and Firefox fixtures exercise multiple sidebar editors and clear the viewer on tab switches. The installed Chromium test opens both the native Side Panel and the tab fallback, checks message revocation and draft clearing in the panel, and retains real Native Messaging, GnuPG and extension reload coverage. Repeat desktop acceptance in Chrome, Firefox and Brave for browser-controlled sidebar placement and gesture availability.

## 0.1.5 regression coverage

The browser fixtures exercise consent, transactional draft claim, signature recognition across node replacement, saved drafts with edited or removed signatures, attachment and recipient guards, suffix tampering, and an invalidated browser extension context. The Chromium Native Messaging integration covers all three signature modes, cancellation and retry, and independent verification of the signed and encrypted result. The public signature stays outside the verified block. The test only uses disposable local keys and an intercepted Gmail page.

## 0.1.4 regression coverage

The Chromium and Firefox fixtures change or replace the subject field while signing and before ciphertext transfer, remove the field during transfer verification, and edit the subject again before manual send. They also check that recipient and body changes still block delivery.

## 0.1.3 regression coverage

The browser fixtures replace Gmail controls and alter contact metadata after signature removal and during the tab transition. They cover empty drafts with Send disabled, hidden recipients, actual subject or address changes, and ciphertext verification failures. The Chromium Native Messaging test also decrypts signed and unsigned ciphertext independently and checks that the original draft never receives the private editor text. Live Gmail acceptance remains separate.

## 0.1.2 regression coverage

The Chromium and Firefox fixtures cover automatic signatures, reply and forward placement, duplicate prevention, user edits and removal, conversion confirmation, recipient and draft diagnostics, and manual send after ciphertext verification. The Chromium Native Messaging integration exercises a failed insertion and retry, tab activation and closing, cancellation, local sign-and-encrypt and independent decryption. Gmail is simulated with a local fixture for these automated tests. Live Gmail acceptance for 0.1.2 remains separate.

## 0.1.1 automated results

The Linux native suite used GnuPG 2.4.8 and isolated keyrings. It covers signing, recipient and key constraints, multiple recipients, signed encryption, integrity gates, tampered AEAD, public-key preview and import rejection, native framing and reproducible packages. The Chromium and Firefox fixtures use simulated Gmail DOM and a mocked extension API; they do not represent live Gmail or actual browser-to-host registration.

| Check | Chrome | Chromium | Firefox | Brave |
| --- | --- | --- | --- | --- |
| Manifest and registration generation | Automated | Automated | Automated | Automated |
| 0.1.1 Playwright DOM fixture | Pending | Chromium 140 passed | Firefox 141 passed | Pending |
| 0.1.1 actual installation and Native Messaging | Pending | Passed with a temporary profile and isolated public-key import | Pending | Pending |
| 0.1.1 real Gmail signing, verification and encryption | Pending | Pending | Pending | Pending |
| 0.1.0 real Gmail signing and verification | Passed on KDE Wayland with four monitors | Pending | Pending | Pending |

## Practical Gmail acceptance

The 0.1.0 build passed the live Gmail signing check in Chrome on Linux with KDE Wayland, four monitors and GnuPG 2.4.8. The delivered message was downloaded and its MIME plain-text part extracted. GnuPG independently verified a valid Ed25519 signature on that part. GmailPGP automatically verified the incoming signature and displayed the expected warning when the sender identity differed.

Run the following on each mandatory browser using separate test accounts and disposable keys. Record browser and GnuPG versions, package type, desktop, Wayland/X11, Gmail language and expected and actual outcome for each case. Start with distribution packages or upstream releases that can use desktop Native Messaging. Use a dedicated test desktop user if you need to keep disposable keys entirely separate from your regular keyring.

1. Install the Linux package and load the browser extension as described in the README. Test the connection and record the displayed GnuPG and host versions.
2. Generate two local signing keys with the same test email address, one passphrase-protected, plus public encryption keys across the test accounts. Keep the second key available to detect accidental fallback.
3. Enable default signing and choose one exact signing fingerprint. Compose in Gmail plain-text mode. Include an umlaut, emoji, leading dash, blank line, URL, long line, trailing blanks and a Gmail text signature. Click the regular Send button. Check both Gmail confirmation and delivery.
4. From the recipient account download the original message. Decode MIME transfer encoding without editing the body, save the received plain-text part and run `gpg --no-auto-key-retrieve --verify received.txt` with the applicable public key locally. Record the full verified fingerprint and verify it is the selected key. Save the original only in a disposable local test directory.
5. Change the configured signing key and repeat. Check new mail, reply, reply-all, forward, minimized/maximized editors, concurrent editors, two Gmail tabs and multiple Gmail accounts.
6. In a fresh test agent session click Send, cancel Pinentry, and verify that no email arrives and that the draft remains intact. Retry, enter the passphrase in Pinentry and repeat to check existing cache behavior. If no dialog appears, examine the desktop session and agent separately from GmailPGP.
7. With the signing request pending, alter the text and headers, click Send repeatedly and look for multiple deliveries. Try Ctrl+Enter and Gmail Schedule send while protection is active. Check manual per-draft signing opt-out. Repeat with rich formatting, preview cancellation, links, automatic conversion and unsupported Gmail DOM variants. Record any path that sends without protection as an acceptance failure.
8. Encrypt in the isolated editor for To, CC and BCC with independently confirmed fingerprint selections. Confirm the standard editor remained blank before delivery and only armor reached Gmail. Export the received body and check recipient key IDs with `gpg --list-packets`. Test attachment rejection and verify that adding an attachment or changing addressing after sealing prevents delivery.
9. Decrypt the message in the recipient browser. Check both plain encryption and signed encryption. Inspect the DOM of the Gmail tab and browser storage for a generated sentinel from the protected text. Test missing keys, cancellation, modified payloads and multiple blocks in a conversation. Confirm decrypted markup-like text displays literally in the viewer.
10. Alter a signed message and check the invalid result. Compare real valid, sender mismatch, missing keys, expired keys and revoked keys. Add text before, between and after multiple armor blocks. Check the unsigned labels, original armor, reported fingerprint and isolated verifier.
11. Inspect installed extension permissions and browser network monitor. Verify that GmailPGP has no OAuth or extra destinations. Watch the local GnuPG process for unexpected network activity during a missing-key check. Keep browser and host diagnostics free of real email contents.
12. Run under KDE Plasma in Wayland and X11. Move the browser and Pinentry between differently scaled or rotated monitors, including layouts with gaps. Check light and dark themes. Suspend/restart the event page or service worker from browser diagnostics and repeat a fresh operation. Test concurrent browser tabs and multiple browser processes.
13. Import a disposable public key from paste and ASC file. Confirm that preview does not import it, cancelling leaves the keyring unchanged, and secret and mixed armor are rejected.
14. Remove GmailPGP and run the uninstaller. Check that the selected registrations are gone, and compare the test key fingerprints and GnuPG/Agent configuration before and after uninstall.

Record real results separately from fixture results before declaring acceptance. Independent review is a separate release requirement.
