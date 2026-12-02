# Security and threat model

GmailPGP 1.0.1 is based on the build accepted in live Gmail on Chrome, Kubuntu 26.04, KDE Plasma and Wayland. An independent external security review is pending. The security report records open medium findings for sender and key assignment, stale plaintext in the separate viewer tab, DOM-based send validation and loss of in-memory editor data. It also records a low finding about test supply-chain provenance and documentation. [Security and acceptance report](docs/SECURITY-REVIEW-0.1.6-DE.md) Report vulnerabilities privately through GitHub’s private vulnerability reporting facility when available. Use synthetic keys and messages in reports and omit confidential data.

## Boundaries

| Component | Trust and data |
| --- | --- |
| Gmail page | Controls its DOM, transport, metadata and draft persistence. It sees unsigned or signed drafts and final ciphertext. A compromised Gmail page can forge visible sender or recipient metadata, change a draft, remove GmailPGP controls or bypass event interception. |
| Content scripts | Run in the browser’s isolated script world. They read Gmail DOM text and addressing, intercept recognized events, render verification using text nodes and relay signed or encrypted armor. Their DOM output is visible to Gmail. |
| Extension background | Validates the browser-supplied extension ID and source URL and restricts operations by caller. Routes ciphertext to a specific top-level Gmail tab. The originating compose state checks a random single-use ticket and a fresh header snapshot. Protected tabs initialize once and are bound to their tab. Browser session memory stores authorization metadata and a digest of a viewer payload. Message bodies and fingerprints are kept out of this session metadata. |
| Protected extension pages in tabs and the sidebar | The isolated editor and viewer have extension origins and are not listed as web-accessible resources. The editor sends plaintext to the background to encrypt. The ciphertext and any explicitly public signature return to Gmail. The viewer receives decrypted plaintext or verified text from the background and inserts it as text. It can re-verify the exact armor supplied to it independently of the Gmail status display. |
| Native host | Accepts a single bounded stdio request with a fixed schema. Browser registration and matching launch arguments identify allowed extensions. Command and arguments are fixed except for validated fingerprints. GnuPG stdout and dedicated machine-readable status output are bounded and held in memory. |
| Local GnuPG, Agent and Pinentry | Handle keys and passphrases. The agent’s existing cache and program selection apply. Expired and revoked keys are excluded from new operations where GnuPG reports them. Old keys remain available to GnuPG for decrypting history. |

Browser allowlists and command-line validation are not a security boundary against an already compromised local user process. Such a process can imitate launch arguments, replace accessible executable or configuration files, inspect memory, or interact with the local GPG-Agent. A compromised extension or browser can also access data and initiate privileged operations. Installed extension files and the browser’s permission to load unpacked extensions must be protected.

## Browser permissions

- `nativeMessaging` connects the background process to the local GnuPG host.
- `storage` stores settings, account-to-fingerprint associations and minimal encryption-requirement metadata. Message bodies, encrypted draft payloads and viewer results are not written to extension storage.
- Chromium grants `sidePanel` for the native editor and viewer. Firefox declares a native sidebar.
- The content script match is restricted to `https://mail.google.com/mail/*`. It grants the extension access to those page contents. There is no Gmail API, OAuth, external messaging, telemetry, dynamic script download, broad tab permission or network endpoint.

Messages and keys are never logged by the host. Plaintext in extension tabs can still be exposed by browser features, local crash dumps, input methods, OS memory, swap, other privileged software or screenshots. Use a trustworthy browser and desktop session.

## Sending and identity

Event interception depends on Gmail's DOM and event handling. Protected drafts use recognized send controls and block known send shortcuts and scheduled-send actions. Site code, unfamiliar controls, compose reconstruction, unfamiliar Gmail UI languages and asynchronous Gmail changes can defeat DOM-based protection. GmailPGP validates local inserted text and cannot verify the MIME body Gmail subsequently transmits. Check Gmail's delivery confirmation and verify the received message independently. The stored encryption requirement applies when GmailPGP is loaded and recognizes the send path. Clearing the extension's storage can remove that requirement.

The signing option reads the existing Gmail draft, so Gmail may already have the complete text. The encrypted workflow uses a protected editor. After explicit confirmation, it can take over text already written in Gmail. Removing text typed into Gmail does not erase any draft copies already uploaded to Google. The compose guard blocks normal typing and paste in recognized protected bodies. It cannot stop site scripts or unrelated browser extensions writing into those bodies.

Inline-PGP excludes subject, addressing, headers, attachments and text outside each armor block. Clearsign canonicalizes trailing whitespace and line endings. On encrypted messages, the editor requires a confirmation that there are no attachments, and the compose adapter blocks detected attachments. Gmail DOM detection cannot guarantee that all attachment controls are recognized. BCC is handled by hiding every OpenPGP recipient key ID. The number of recipient packets and metadata carried by Gmail may still be observable.

Encryption bypasses GnuPG’s trust prompt for explicitly confirmed exact fingerprints. A Gmail address or a key UID alone does not establish key ownership. Validate fingerprints independently with each recipient. Verification separates signature validity, matching Gmail sender address and matching UID validity from GnuPG’s local trust data.

The host checks the executable and [known GnuPG security fixes and backports](docs/GNUPG-SECURITY.md). It starts GnuPG with its option file disabled and disables Dirmngr, automatic key lookup and automatic key import. It uses the existing keyring and local agent. Agent, smartcard, system or browser configuration remains part of the trust boundary. The host sets a 90-second limit per GnuPG subprocess and a parent-death signal for the GnuPG child. A detached agent or Pinentry may outlive that child and should be dismissed locally.


## Review for 0.1.1

- Native framing and exact request schemas reject surplus fields, invalid fingerprints and malformed or oversized input. GnuPG is invoked with fixed arguments and no shell. Public-key import checks packet boundaries and permits only public certificate packet types before GnuPG previews and imports the same submitted armor. Secret or mixed input is rejected. Import has no ownertrust operation and does not consult key servers.
- GnuPG plaintext stays in memory until a single complete decryption reaches the ordered success and integrity statuses. Integrity failures and unknown modes are rejected. AES/OCB AEAD and MDC are covered by isolated tests, including a corrupted AEAD authentication tag. Outbound encryption still uses MDC.
- Encrypted sending checks the original blank draft, account, headers, detected attachments and exact local ciphertext at the Send event. Gmail changes after local handoff and sending mechanisms the extension cannot recognize remain outside this check. Existing plaintext typed into Gmail before protection may already have been saved by Gmail.
- Incoming compact text comes from verified GnuPG output. Each status is scoped to one armor block. Invalid or incomplete verification leaves the Gmail body visible. Text outside the blocks is tagged as unsigned. Gmail can alter or imitate any DOM status or conceal the real extension UI. The isolated verification tab reports on the block it received and does not authenticate Gmail's sender metadata or prove that the block came from the delivered MIME part. For delivery evidence, independently verify the downloaded MIME plain-text part.
- Local trust reflects the installed keyring and GnuPG's trust database, which can be stale. GmailPGP does not retrieve certificates or refresh revocations over the network. The recipient picker requires explicit selections and confirmation even for matching addresses with local trust.
- The automated review covers installed-file ownership and browser registration generation, native framing, caller routing, replays in the compose fixture, edited drafts, invalid or cancelled signing responses, literal rendering, and ciphertext-only routing. Real Pinentry cancellation, concurrent installed browsers, real Gmail alternative actions and desktop/browser regressions still require manual testing. Independent security review remains outstanding.
