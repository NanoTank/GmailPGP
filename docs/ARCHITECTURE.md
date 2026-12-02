# Architecture and dependencies

The common JavaScript source is built with Python's standard library. The Chromium manifest uses a Manifest V3 service worker. Firefox's Manifest V3 manifest uses nonpersistent background scripts. Both run the same background logic and use a thin wrapper for callback and Promise APIs. The native sidebar and extension tabs use normal browser placement. The installed host is shared across browsers and uses independent requests so closing one port does not cancel requests in another tab.

```mermaid
flowchart LR
  G[Gmail DOM] --> C[Isolated content script]
  C --> B[Extension background]
  E[Protected editor] --> B
  B --> V[Protected viewer]
  B <-->|Native Messaging stdio| H[Python host]
  H <-->|pipes and status FD| P[GnuPG]
  P <--> A[GPG-Agent and Pinentry]
  B -->|sealed armor| C
  C -->|signed text or armor| G
```

The host reads a native-endian 32-bit length followed by strict UTF-8 JSON. Frames are capped at 1,000,000 bytes. Message text and GnuPG file output are capped at 120,000 bytes. Armor expansion reduces the practical maximum for encryption. One process handles one request with arguments constrained to known operations and exact fingerprints. Status records come from a dedicated descriptor and key listings use the GnuPG colon protocol. Verification returns the covered text extracted by GnuPG. Decryption withholds the text until it sees a complete MDC-protected decryption sequence. AEAD and messages without MDC are currently rejected.

The installer registers separate manifests. Chromium-based browsers accept an exact origin in `allowed_origins` and provide an origin argument. Firefox accepts a fixed `allowed_extensions` ID and passes its manifest path plus add-on ID. These values identify browser-launched calls. Local processes can spoof arguments.

Runtime dependencies are Linux, Python 3.9 or newer, GnuPG 2.4.0 or newer (2.x), GPG-Agent, a desktop graphical Pinentry for locked keys, and Chrome/Chromium 120+, Firefox 140+ or compatible Brave. The package builder uses Python's zip, gzip and tar implementations. Automated DOM tests use Node.js and Playwright as development dependencies. The optional offline syntax check uses the system JavaScriptCoreGTK library.

Flatpak and Snap browsers have independent filesystem confinement. Mozilla documents native-messaging support through an available XDG WebExtensions portal or native messaging proxy. Support depends on browser build and host portal/proxy availability. Confined Chromium and Brave are unverified, and generally require different host integration. This installer targets ordinary desktop packages and does not change sandbox settings.

- [Chromium Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
- [Firefox Native Messaging](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging)
- [Firefox Manifest V3 background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
- [Mozilla confined Firefox design](https://firefox-source-docs.mozilla.org/toolkit/components/extensions/webextensions/native-messaging-portal-design.html)
- [Chromium portal support tracker](https://issues.chromium.org/issues/40275910)
- [GnuPG command and option reference](https://gnupg.org/documentation/manuals/gnupg24/gpg.1.html)
- [Machine-readable GnuPG interface](https://github.com/gpg/gnupg/blob/master/doc/DETAILS)

Personal signatures are opt-in settings in local extension storage. The compose adapter recognizes a unique configured signature at the end of the draft, even when Gmail has replaced the element. In the public mode it separates that configured value from the private message. The protected editor can move explicitly selected and approved text into the public field. Messages with an unrecognized signature initially keep that text in the private field.

Opening a protected editor carries the approved draft text in a one-shot background session in memory. The editor populates its form before claiming the original draft. Claiming rechecks the original draft and clears its body. The browser’s session storage holds authorization metadata only. If a later stage fails, the editor keeps its copy. GmailPGP never restores it into Gmail.

After the native host returns ciphertext, the adapter inserts the armor and any approved public signature. It compares the armor and the outside text separately, checks again after focusing Gmail, and closes the editor. Manual send rechecks the route, account, recipients, attachments, ciphertext and exact public suffix.

The encrypted route remains bound to the same live compose root. Replacement controls inside that root qualify only after the account, headers, confirmed recipients and expected message body match. If Gmail hides recipient chips while the editor is open, the same chips must still be readable in the DOM. Manual send requires visible confirmed recipients and an enabled Send button. Encryption diagnostics expose only a phase and a fixed reason code.

The protected pages run either as separate extension tabs or as same-origin documents inside a native browser sidebar. Web pages cannot embed these resources. A sidebar port subscribes to the active tab in its own browser window. The background issues an in-memory authorization bound to this port, the originally requesting Gmail tab and the single-use ticket. The sidebar shell receives only routing metadata. The shared protected viewer checks its original Gmail message before and after decrypting. Navigation revokes the viewer authorization and removes its document. Sidebar editors remain in memory when switching tabs and are discarded when closing the sidebar. Sidebar authorizations do not survive browser or extension restart.

Chromium asks for the sidePanel permission in addition to the existing storage and Native Messaging permissions. Firefox declares sidebar_action. Chromium opens the panel directly during the initiating user event. Firefox permits automatic binding to an already open sidebar and uses the tab when the sidebar is closed. A denied API call or an unacknowledged sidebar launch falls back to the existing extension tab. On browsers without a programmatic close method available to the extension, a successful transfer removes the editor from the sidebar and leaves the empty shell open.
