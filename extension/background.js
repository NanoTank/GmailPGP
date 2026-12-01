/* Chromium loads this as a service worker, Firefox as an event page script. */
if (typeof importScripts === "function" && !globalThis.PGP) importScripts("api.js");

(() => {
  const {api, settings, fp} = PGP;
  let active = 0;
  const sessions = new Map();
  const ticketPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  const address = value => typeof value === "string" && value.length <= 254 && /^[^<>\s@,]+@[^<>\s@,]+$/.test(value);
  const bounded = value => typeof value === "string" && value.length > 0 &&
    new TextEncoder().encode(value).length <= 120_000 && !value.includes("\0");
  const validRecipients = values => Array.isArray(values) && values.length > 0 &&
    values.length <= 31 && values.every(address) && new Set(values).size === values.length;
  const signerFor = (prefs, account) => {
    if (!account && Object.keys(prefs.accounts).length) return "";
    return Object.hasOwn(prefs.accounts, account) ? prefs.accounts[account] : prefs.signer;
  };
  const modePage = mode => api.runtime.getURL(mode + ".html");
  function pageTicket(sender, mode) {
    if (typeof sender.url !== "string" || !sender.url.startsWith(modePage(mode) + "#")) return "";
    const ticket = sender.url.slice(modePage(mode).length + 1);
    return ticketPattern.test(ticket) ? ticket : "";
  }
  async function open(mode, ticket, data) {
    if (typeof ticket !== "string" || !ticketPattern.test(ticket) || sessions.has(ticket)) return {ok: false};
    for (const [id, session] of sessions) if (session.expires < Date.now()) sessions.delete(id);
    if (sessions.size >= 24) return {ok: false, error: "busy"};
    sessions.set(ticket, {mode, data, expires: Date.now() + 30_000});
    try {
      await PGP.call(api.tabs, "create", {url: modePage(mode) + "#" + ticket});
      return {ok: true};
    } catch {
      sessions.delete(ticket);
      return {ok: false, error: "browser_error"};
    }
  }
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
        try { port.disconnect(); } catch { /* The browser already closed the port. */ }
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
    const editor = pageTicket(sender, "editor");
    const viewer = pageTicket(sender, "viewer");
    if (editor || viewer) {
      const mode = editor ? "editor" : "viewer";
      const ticket = editor || viewer;
      const prefs = await settings();
      if (!prefs.enabled) return {ok: false};
      if (request.op === "initialize") {
        const session = sessions.get(ticket);
        if (!session || session.mode !== mode || session.expires < Date.now()) return {ok: false};
        sessions.delete(ticket);
        return {ok: true, data: session.data};
      }
      if (viewer && request.op === "decrypt" && bounded(request.text)) {
        return native({op: "decrypt", text: request.text});
      }
      if (editor && request.op === "list_public_keys") return native({op: "list_public_keys"});
      if (!editor || request.op !== "seal" || !bounded(request.text) ||
          !Number.isInteger(request.tab) || request.tab < 0 ||
          !Array.isArray(request.fingerprints) || request.fingerprints.length < 1 ||
          request.fingerprints.length > 31 || !request.fingerprints.every(fp)) return {ok: false};
      // Ask the original document whether the ticket and header snapshot are still valid.
      const options = {frameId: 0};
      const route = await PGP.call(api.tabs, "sendMessage", request.tab, {op: "validate_editor", ticket}, options);
      if (!route?.ok || !validRecipients(route.recipients) ||
          route.recipients.length !== request.fingerprints.length) return {ok: false, error: "compose_changed"};
      const recipients = [...new Set(request.fingerprints.concat(prefs.ownKey ? [prefs.ownKey] : []))];
      if (!recipients.every(fp)) return {ok: false, error: "unsuitable_key"};
      const signer = route.sign ? signerFor(prefs, route.account) : "";
      if (route.sign && !fp(signer)) return {ok: false, error: "unsuitable_key"};
      const operation = {op: route.sign ? "sign_and_encrypt" : "encrypt", text: request.text, recipients};
      if (route.sign) operation.signer = signer;
      const result = await native(operation);
      if (!result?.ok) return result;
      if (!bounded(result.text) || !/^-----BEGIN PGP MESSAGE-----\n[\s\S]+\n-----END PGP MESSAGE-----\n?$/.test(result.text)) {
        return {ok: false, error: "invalid_armor"};
      }
      // The content script receives only the completed armor.
      const delivered = await PGP.call(api.tabs, "sendMessage", request.tab,
        {op: "sealed", ticket, text: result.text}, options);
      return delivered?.ok ? {ok: true} : {ok: false, error: "compose_changed"};
    }
    if (!gmail(sender)) return {ok: false};
    if (request.op === "open_options") {
      await PGP.call(api.runtime, "openOptionsPage");
      return {ok: true};
    }
    const prefs = await settings();
    if (!prefs.enabled) return {ok: false};
    if (request.op === "open_viewer" && bounded(request.text) && /^-----BEGIN PGP MESSAGE-----\r?\n/.test(request.text)) {
      return open("viewer", request.ticket, {text: request.text, language: prefs.language});
    }
    if (request.op === "open_editor" && validRecipients(request.recipients)) {
      return open("editor", request.ticket, {tab: sender.tab.id, recipients: request.recipients,
        language: prefs.language, ownKey: prefs.ownKey});
    }
    if (!bounded(request.text)) return {ok: false, error: "timeout_or_limit"};
    if (request.op === "verify") return native({op: "verify", text: request.text});
    if (request.op === "sign") {
      const account = typeof request.account === "string" ? request.account : "";
      const signer = signerFor(prefs, account);
      if (!fp(signer)) return {ok: false, error: "unsuitable_key"};
      return native({op: "sign", text: request.text, signer}).then(result => ({...result, signer}));
    }
    return {ok: false};
  }
  api.action.onClicked.addListener(() => {
    PGP.call(api.runtime, "openOptionsPage").catch(() => {});
  });
  api.runtime.onMessage.addListener((request, sender, respond) => {
    handle(request, sender).then(respond, () => respond({ok: false, error: "host_unavailable"}));
    return true;
  });
})();
