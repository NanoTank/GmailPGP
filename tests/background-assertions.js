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
  check((await call({op: "open_editor", ticket: abc, recipients: ["peer@example.invalid"]})).ok, "open extension editor");
  const session = await call({op: "initialize"}, editor);
  check(session.ok && session.data.tab === 11 && !Object.hasOwn(session.data, "text"), "no Gmail text in editor initialization");
  check(!(await call({op: "initialize"}, editor)).ok, "one-shot initialization");
  check(!(await call({op: "seal", tab: 21, text: "cleartext", fingerprints: [fingerprint]}, editor)).ok,
    "reject invalid compose route");
  check((await call({op: "seal", tab: 11, text: "cleartext", fingerprints: [fingerprint]}, editor)).ok, "seal and relay");
  check(fixture.delivery.at(-1).message.text === armor, "only armor returned to Gmail");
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
