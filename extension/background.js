/* Chromium loads this as a service worker, Firefox as an event page script. */
if (typeof importScripts === "function" && !globalThis.PGP) importScripts("api.js");

(() => {
  const {api, settings, fp} = PGP;
  let active = 0;
  const native = request => {
    if (active >= 8) return Promise.resolve({ok: false, error: "busy"});
    return new Promise(resolve => {
      const port = api.runtime.connectNative("com.nanotank.gmailpgp");
      ++active;
      let done = false;
      const finish = result => {
        if (done) return;
        done = true;
        --active;
        clearTimeout(timer);
        port.disconnect();
        resolve(result);
      };
      const unavailable = () => finish({ok: false, error: "host_unavailable"});
      const timer = setTimeout(() => finish({ok: false, error: "timeout_or_limit"}), 100_000);
      port.onMessage.addListener(result => finish(result));
      port.onDisconnect.addListener(() => {
        void api.runtime.lastError;
        unavailable();
      });
      try {
        port.postMessage(request);
      } catch {
        unavailable();
      }
    });
  };
  const supported = new Set(["get_status", "list_secret_keys", "list_public_keys", "export_public_key"]);
  const gmail = sender => sender.frameId === 0 && sender.tab?.id >= 0 &&
    typeof sender.url === "string" && sender.url.startsWith("https://mail.google.com/mail/") &&
    (!sender.origin || sender.origin === "https://mail.google.com");
  async function handle(request, sender) {
    if (sender.id !== api.runtime.id || !request || typeof request !== "object") return {ok: false};
    if (sender.url === api.runtime.getURL("options.html") && supported.has(request.op)) {
      if (request.op === "export_public_key" && !fp(request.fingerprint)) return {ok: false};
      return native(request);
    }
    if (!gmail(sender)) return {ok: false};
    if (request.op === "open_options") {
      await PGP.call(api.runtime, "openOptionsPage");
      return {ok: true};
    }
    if (typeof request.text !== "string" || new TextEncoder().encode(request.text).length > 120_000) {
      return {ok: false, error: "timeout_or_limit"};
    }
    const prefs = await settings();
    if (!prefs.enabled) return {ok: false};
    if (request.op === "verify") return native({op: "verify", text: request.text});
    if (request.op === "sign") {
      const account = typeof request.account === "string" ? request.account : "";
      const signer = Object.hasOwn(prefs.accounts, account) ? prefs.accounts[account] : prefs.signer;
      if (!fp(signer)) return {ok: false, error: "unsuitable_key"};
      return native({op: "sign", text: request.text, signer}).then(result => ({...result, signer}));
    }
    return {ok: false};
  }
  api.runtime.onMessage.addListener((request, sender, respond) => {
    handle(request, sender).then(respond, () => respond({ok: false, error: "host_unavailable"}));
    return true;
  });
})();
