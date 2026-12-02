/* Executed by the offline JSC harness. No Gmail state or native keys. */
const fixture = {native: [], writes: [], delivery: [], bindings: {}, listener: null, broken: false};
const fingerprint = "A".repeat(40);
const armor = "-----BEGIN PGP MESSAGE-----\n\nAA==\n-----END PGP MESSAGE-----";
const secondary = "B".repeat(40);
const browser = {
  action: {onClicked: {addListener() {}}},
  storage: {
    session: {
      get: async key => key === null ? {...fixture.bindings} : {[key]: fixture.bindings[key]},
      set: async values => Object.assign(fixture.bindings, values),
      remove: async keys => { for (const key of [keys].flat()) delete fixture.bindings[key]; },
    },
    local: {
      get: async defaults => ({...defaults, enabled: true, accounts: {"test@example.invalid": fingerprint}}),
      set: async item => fixture.writes.push(item),
    },
  },
  runtime: {
    id: "fixture-extension", getURL: name => "moz-extension://fixture/" + name,
    onMessage: {addListener(callback) { fixture.listener = callback; }},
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
            receive({ok: true, text: input.op === "decrypt" ? "isolated plaintext" : input.op === "encrypt" ? armor : "native result"});
          });
        },
      };
    },
  },
  tabs: {
    onRemoved: {addListener() {}},
    async create(value) { fixture.tab = value; return {id: 55}; },
    async sendMessage(tab, message) {
      fixture.delivery.push({tab, message});
      if (tab !== 11) return {ok: false};
      if (message.op === "validate_editor") return {ok: true, recipients: ["peer@example.invalid"], sign: false};
      return {ok: true};
    },
  },
};
globalThis.browser = browser;
globalThis.TextEncoder = class { encode(value) { return Uint8Array.from(value, char => char.charCodeAt(0)); } };
globalThis.crypto = {subtle: {digest: async (_algorithm, bytes) => bytes}};
globalThis.setTimeout = () => 1;
globalThis.clearTimeout = () => {};
