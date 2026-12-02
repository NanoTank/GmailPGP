# Changelog

## 1.0.1

- Native Messaging Host 0.1.3 gives GnuPG system queries up to 30 seconds and identifies failed validation steps with fixed diagnostic codes. GnuPG validation remains fail-closed. The minimum compatible host version is 0.1.2.
- CI reports GnuPG version, executable path, permissions, package version and integrity. Regression tests cover validation timeouts and failures.
- CI uses `actions/setup-node@v7` with Node.js 22 for project tests and retains SHA-256 checkout verification.

## 1.0.0

- First stable release based on the functionally accepted 0.1.7 build.
- The Chrome and Kubuntu 26.04 acceptance confirmed the recovered draft protection, rejection of an invalid draft session and continued body locking after canceling the release of encryption protection.
- Native Messaging Host remains at 0.1.2. The extension IDs and settings format stay compatible.
- The remaining security findings and the pending independent review are documented in the security report.

## 0.1.7 experimental

- Keep an encryption requirement for protected drafts across Gmail and extension reloads through minimal local draft identifiers and status markers.
- Require explicit confirmation before releasing saved encryption protection.
- Native Messaging Host 0.1.2 checks the actual GnuPG executable and the applicable security version or verified Debian/Ubuntu backport.
- Include the German installation guide in the Linux package.

## 0.1.6 experimental

- Prefer the native browser sidebar for the protected editor and message viewer. Keep separate extension tabs as a configurable fallback.
- Scope sidebar sessions to the original Gmail tab and browser window. Clear decrypted views when their message changes or their tab loses selection.
- Show signature metadata and sender address comparison in the shared protected viewer.

- Restore automatic personal signatures for new Gmail drafts that already have a draft ID. Remember handling within the open Gmail page so reopening a known draft respects a removed signature.

## 0.1.5 experimental

- Move existing Gmail draft text to the protected editor after approval. Clear the original body only after the editor has received its copy.
- Choose whether a personal signature is public, encrypted or omitted. Existing installations retain their previous choice until it is changed explicitly.
- Validate ciphertext and public signature separately before manual send. Show that text outside encrypted blocks is visible and outside their signatures.
- Handle invalidated extension contexts and block sending active protected drafts until Gmail is reloaded.

## 0.1.4 experimental

- Allow Gmail subject edits and subject field replacement during signing, encryption, ciphertext transfer, and before manual send. The subject remains outside Inline-PGP protection.

## 0.1.3 experimental

- Keep protected encryption bound to the original Gmail compose root across control replacement and collapsed recipient headers.
- Allow encryption preparation when Gmail disables Send for an empty draft. Require an enabled Send button for manual delivery.
- Report phase-specific diagnostic codes in the protected editor and original draft when available. Diagnostics exclude message and header values.
- The extension continues to use Native Messaging Host 0.1.1.

## 0.1.2 experimental

- Added local, opt-in email signatures for Gmail accounts and a shared default.
- Added specific diagnostics for blocked protected editor opens and failed ciphertext transfers.
- Verified ciphertext transfer now returns to the original Gmail tab and closes the protected editor. Sending remains manual and rechecks the original draft.
- The extension continues to use Native Messaging Host 0.1.1.

## 0.1.1 · experimental

- Compact per-block signature view sourced from GnuPG, with unsigned-text labels, original armor, signature metadata and isolated re-verification.
- Gmail surface-aware controls, original extension icon and grouped English and German settings.
- Explicit preview and confirmation for supported rich-text signing, with optional automatic conversion disabled by default.
- Shared text insertion for signed and encrypted drafts, with read-back and repeat checks at the regular Send control.
- Ranked recipient key suggestions, a private-key-backed selector for an optional sender copy and confirmed local public-key import.
- Authenticated AES/OCB AEAD decryption when GnuPG reports the expected integrity sequence. Outbound encryption stays on the interoperable MDC path.
- SHA-256 CI checkout, deterministic browser and Linux archives, and expanded native and simulated browser tests.

## 0.1.0 · experimental

- Shared Manifest V3 extension with separate Chromium and Firefox manifests and a single Linux GnuPG host.
- Signing from recognized Gmail compose editors, local re-verification before send and signer selection per account.
- Incoming Clearsign verification, exact covered text and separate local identity assessment.
- Isolated encryption and decryption tabs, manual recipient fingerprints and hidden recipient IDs in OpenPGP.
- User-level native registration, reversible installation and deterministic archives.
- Live Chrome signing and received MIME verification passed on Linux with KDE Wayland and four monitors. Independent security review pending.
