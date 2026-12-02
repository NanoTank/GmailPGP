/* Executed by the offline JSC harness. No Gmail state or native keys. */
const fixture = {native: [], writes: [], delivery: [], bindings: {}, listener: null, broken: false, handoff: [], insertionFails: false, activationFails: false, closeFails: false};
const fingerprint = "A".repeat(40);
const armor = "-----BEGIN PGP MESSAGE-----\n\nAA==\n-----END PGP MESSAGE-----";
const secondary = "B".repeat(40);
const browser = {
  sidePanel: {async open(options) {
    fixture.panelOpened = options.tabId;
    if (fixture.panelDenied) throw new Error("unavailable");
  }},
  action: {onClicked: {addListener() {}}},
  storage: {
    session: {
      get: async key => key === null ? {...fixture.bindings} : {[key]: fixture.bindings[key]},
      set: async values => Object.assign(fixture.bindings, values),
      remove: async keys => { for (const key of [keys].flat()) delete fixture.bindings[key]; },
    },
    local: {
      get: async defaults => ({...defaults, enabled: true, accounts: {"test@example.invalid": fingerprint},
        emailSignatures: {byAccount: {"test@example.invalid": "Grüße 🙂\n\nhttps://example.invalid"}, fallback: "Default",
          normal: true, signed: true, encrypted: true, replies: false}}),
      set: async item => fixture.writes.push(item),
    },
  },
  runtime: {
    id: "fixture-extension", getURL: name => "moz-extension://fixture/" + name,
    onMessage: {addListener(callback) { fixture.listener = callback; }},
    onConnect: {addListener(callback) { fixture.connect = callback; }},
    connectNative() {
      let receive, disconnect;
      return {
        onMessage: {addListener(callback) { receive = callback; }},
        onDisconnect: {addListener(callback) { disconnect = callback; }},
        disconnect() {},
        postMessage(input) {
          fixture.native.push(input);
          Promise.resolve().then(() => {
            if (fixture.broken) return disconnect();
            if (input.op === "get_status") return receive({ok: true, host: fixture.hostVersion ?? "0.1.2"});
            receive({ok: true, text: input.op === "decrypt" ? "isolated plaintext" : ["encrypt", "sign_and_encrypt"].includes(input.op) ? armor : "native result"});
          });
        },
      };
    },
  },
  windows: {async update(window, options) { fixture.handoff.push(["focus", window, options]); }},
  tabs: {
    onRemoved: {addListener() {}},
    async query() { return [{id: fixture.activeTab ?? 11, windowId: 7}]; },
    async create(value) { fixture.tab = value; return {id: 55}; },
    async update(tab, options) {
      fixture.handoff.push(["activate", tab, options]);
      if (fixture.activationFails) throw new Error();
      return {windowId: 7};
    },
    async remove(tab) {
      fixture.handoff.push(["close", tab]);
      if (fixture.closeFails) throw new Error();
      for (const [key, value] of Object.entries(fixture.bindings)) if (value.owner === tab) delete fixture.bindings[key];
    },
    async sendMessage(tab, message) {
      fixture.handoff.push([message.op, tab]);
      fixture.delivery.push({tab, message});
      if (tab !== 11) return {ok: false};
      if (message.op === "validate_editor") return {ok: true, recipients: ["peer@example.invalid"], sign: true, account: "test@example.invalid"};
      if (message.op === "sealed" && fixture.insertionFails) return {ok: false, phase: "insert", error: "armor_insertion_failed"};
      return {ok: true};
    },
  },
};
globalThis.browser = browser;
globalThis.TextEncoder = class { encode(value) { return Uint8Array.from(value, char => char.charCodeAt(0)); } };
globalThis.crypto = {randomUUID: () => "cccccccc-cccc-cccc-cccc-cccccccccccc", subtle: {digest: async (_algorithm, bytes) => bytes}};
globalThis.setTimeout = () => 1;
globalThis.clearTimeout = () => {};
