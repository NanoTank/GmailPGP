/* Mock browser senders drive the real background router. */
globalThis.fixtureOutcome = "pending";
(async () => {
  const check = (condition, name) => { if (!condition) throw new Error(name); };
  const id = browser.runtime.id;
  const gmail = {url: "https://mail.google.com/mail/u/0/", origin: "https://mail.google.com",
    id, frameId: 0, tab: {id: 11}};
  const call = (message, sender = gmail) => new Promise(resolve => fixture.listener(message, sender, resolve));
  const abc = "a".repeat(8) + "-aaaa-aaaa-aaaa-" + "a".repeat(12);
  for (const sender of [{...gmail, id: "other"}, {...gmail, origin: "https://other.invalid"},
    {...gmail, url: "https://mail.google.com.other.invalid/mail/"}, {...gmail, frameId: 1}]) {
    check(!(await call({op: "sign", text: "body"}, sender)).ok, "rejected sender");
  }
  check(!(await call({op: "decrypt", text: "armor"})).ok, "Gmail cannot decrypt");
  check(!(await call({op: "export_public_key", fingerprint})).ok, "Gmail cannot export");
  check(!(await call({op: "sign", text: "body"})).ok, "ambiguous account rejected");
  check(fixture.native.length === 0, "unauthorized requests never reach host");
  const sign = await call({op: "sign", text: "body", account: "test@example.invalid", signer: secondary});
  check(sign.ok && fixture.native.at(-1).signer === fingerprint, "mapped signer used exactly");
  fixture.broken = true;
  const failure = await call({op: "sign", text: "body", account: "test@example.invalid"});
  check(!failure.ok && failure.error === "host_unavailable", "closed native port fails");
  fixture.broken = false;
  check((await call({op: "verify", text: "body"})).ok, "fresh port on retry");

  const editor = {id, tab: {id: 55}, url: browser.runtime.getURL("editor.html#" + abc)};
  check((await call({op: "open_editor", ticket: abc, recipients: ["peer@example.invalid"],
    initialText: "Grüße 🙂\n\nhttps://example.invalid", account: "test@example.invalid", reply: false})).ok, "open extension editor");
  const session = await call({op: "initialize"}, editor);
  check(session.ok && session.data.tab === 11 && !Object.hasOwn(session.data, "text"), "no Gmail text in editor initialization");
  check(session.data.initialText === "Grüße 🙂\n\nhttps://example.invalid", "account-specific protected signature");
  check(PGP.emailSignature(await PGP.settings(), "other@example.invalid", "normal", false) === "Default", "fallback");
  check(!PGP.emailSignature(await PGP.settings(), "other@example.invalid", "signed", true), "reply opt-in");
  check(!PGP.emailSignature(PGP.defaults, "test@example.invalid", "normal", false), "opt-in defaults");
  check(!(await call({op: "initialize"}, editor)).ok, "one-shot initialization");
  check(!(await call({op: "seal", tab: 21, text: "cleartext", fingerprints: [fingerprint]}, editor)).ok,
    "reject invalid compose route");
  check((await call({op: "seal", tab: 11, text: "cleartext", fingerprints: [fingerprint]}, editor)).error === "draft_not_claimed", "claim before sealing");
  check((await call({op: "claim_editor"}, editor)).ok, "claim after editor received the draft");
  check(!(await call({op: "seal", tab: 11, text: "cleartext", publicSignature: "private signature", fingerprints: [fingerprint]}, editor)).ok,
    "legacy private signature cannot be published");
  check(PGP.encryptedSignatureMode({encrypted: true}) === "encrypted" && PGP.encryptedSignatureMode({encrypted: false}) === "none",
    "existing choices never migrate to public");
  const seal = () => call({op: "seal", tab: 11, text: "cleartext\n\n" + session.data.initialText, fingerprints: [fingerprint]}, editor);
  fixture.broken = true;
  const cryptoFailure = await seal();
  check(cryptoFailure.phase === "crypto" && cryptoFailure.error === "host_unavailable" &&
    fixture.delivery.at(-1).message.op === "editor_failure", "report local encryption failure in both tabs");
  fixture.broken = false;
  fixture.insertionFails = true;
  check((await seal()).error === "armor_insertion_failed" && fixture.handoff.at(-1)[0] === "sealed",
    "failed insertion keeps editor open");
  fixture.insertionFails = false;
  fixture.activationFails = true;
  check((await seal()).error === "gmail_tab_activation_failed" && fixture.handoff.slice(-2).map(action => action[0]).join(",") === "activate,editor_failure",
    "failed activation keeps editor open");
  fixture.activationFails = false;
  fixture.closeFails = true;
  check((await seal()).error === "editor_close_failed", "failed close preserves editor");
  check(fixture.handoff.slice(-6).map(action => action[0]).join(",") === "sealed,activate,focus,editor_ready,close,editor_failure",
    "verify insertion, activate Gmail, confirm route again and close editor in order");
  check(fixture.delivery.every(({message}) => message.op === "sealed" ? message.text === armor : !Object.hasOwn(message, "text")),
    "Gmail receives only ciphertext");
  check(fixture.native.at(-1).op === "sign_and_encrypt" && fixture.native.at(-1).text.endsWith(session.data.initialText),
    "sign and encrypt the full private body including the signature");
  fixture.closeFails = false;
  check((await call({op: "close_editor"}, editor)).ok, "retry closing after confirmed delivery");
  const viewer = {id, tab: {id: 55}, url: browser.runtime.getURL("viewer.html#" + abc)};
  check((await call({op: "open_viewer", text: armor, ticket: abc})).ok, "opens isolated viewer");
  check(!(await call({op: "decrypt", text: armor}, viewer)).ok, "must initialize viewer");
  check((await call({op: "initialize"}, viewer)).ok, "initializes viewer");
  check(!(await call({op: "decrypt", text: "other armor"}, viewer)).ok, "cannot change viewer payload");
  check(!(await call({op: "decrypt", text: armor}, {...viewer, tab: {id: 56}})).ok, "viewer tab is bound");
  check(Object.values(fixture.bindings).every(value => !Object.hasOwn(value, "text")), "only authorization metadata stored");
  check((await call({op: "decrypt", text: armor}, viewer)).text === "isolated plaintext", "only viewer can obtain plaintext");
  check(fixture.writes.length === 0, "no persistent message storage");
  globalThis.fixtureOutcome = "passed";
})().catch(error => { globalThis.fixtureOutcome = error.message; });
