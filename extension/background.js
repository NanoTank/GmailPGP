/* Chromium loads this as a service worker, Firefox as an event page script. */
if (typeof importScripts === "function" && !globalThis.PGP) importScripts("api.js");

(() => {
  const {api, settings, fp, usablePart} = PGP;
  let active = 0;
  const sessions = new Map();
  const sealing = new Set();
  const sessionCall = (method, ...args) => PGP.call(api.storage.session, method, ...args);
  const bindingKey = ticket => "protected:" + ticket;
  const digest = async value => {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  };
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
    const bindings = Object.entries(await sessionCall("get", null))
      .filter(([key]) => key.startsWith("protected:"));
    const expired = bindings.filter(([, binding]) => binding.expires < Date.now()).map(([key]) => key);
    if (expired.length) await sessionCall("remove", expired);
    if (sessions.has(ticket) || bindings.some(([key]) => key === bindingKey(ticket)) ||
        sessions.size + bindings.length - expired.length >= 24) return {ok: false, error: "busy"};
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
  const supported = new Set(["get_status", "list_secret_keys", "list_public_keys", "export_public_key", "preview_public_key", "import_public_key"]);
  const gmail = sender => sender.frameId === 0 && sender.tab?.id >= 0 &&
    typeof sender.url === "string" && sender.url.startsWith("https://mail.google.com/mail/") &&
    (!sender.origin || sender.origin === "https://mail.google.com");
  const draftMessage = (tab, message) => PGP.call(api.tabs, "sendMessage", tab, message, {frameId: 0});
  async function sealFailure(tab, ticket, phase, error) {
    await draftMessage(tab, {op: "editor_failure", ticket, phase, error}).catch(() => {});
    return {ok: false, phase, error};
  }
  async function draftStep(tab, ticket, op, phase, payload = {}) {
    try {
      const result = await draftMessage(tab, {op, ticket, ...payload});
      return result ?? {ok: false, phase, error: "draft_unreachable"};
    } catch {
      return {ok: false, phase, error: "draft_unreachable"};
    }
  }
  async function seal(request, prefs, ticket, owner) {
    const fail = (phase, issue) => sealFailure(request.tab, ticket, phase, issue);
    const route = await draftStep(request.tab, ticket, "validate_editor", "validate");
    if (!route.ok) return route;
    if (!validRecipients(route.recipients)) return fail("validate", "recipient_invalid");
    if (route.recipients.length !== request.fingerprints.length) return fail("validate", "recipient_count_mismatch");
    if (prefs.ownKey) {
      const secret = await native({op: "list_secret_keys"}).catch(() => ({ok: false, error: "host_unavailable"}));
      if (!secret?.ok) return fail("crypto", secret?.error ?? "operation_failed");
      if (!secret.keys.some(key => [key, ...key.subkeys].some(part =>
        prefs.ownKey === part.fingerprint && usablePart(key, part, "e")))) {
        return fail("crypto", "unsuitable_key");
      }
    }
    const recipients = [...new Set(request.fingerprints.concat(prefs.ownKey ? [prefs.ownKey] : []))];
    if (!recipients.every(fp)) return fail("crypto", "unsuitable_key");
    const signer = route.sign ? signerFor(prefs, route.account) : "";
    if (route.sign && !fp(signer)) return fail("crypto", "unsuitable_key");
    const operation = {op: route.sign ? "sign_and_encrypt" : "encrypt", text: request.text, recipients};
    if (route.sign) operation.signer = signer;
    const result = await native(operation).catch(() => ({ok: false, error: "host_unavailable"}));
    if (!result?.ok) return fail("crypto", result?.error ?? "operation_failed");
    if (!bounded(result.text) || !/^-----BEGIN PGP MESSAGE-----\n[\s\S]+\n-----END PGP MESSAGE-----\n?$/.test(result.text)) {
      return fail("crypto", "invalid_armor");
    }
    // Send only completed armor to the original Gmail document.
    const delivered = await draftStep(request.tab, ticket, "sealed", "insert", {text: result.text, publicSignature: request.publicSignature ?? ""});
    if (!delivered.ok) return delivered;
    let tab;
    try {
      tab = await PGP.call(api.tabs, "update", request.tab, {active: true});
    } catch {
      return fail("return", "gmail_tab_activation_failed");
    }
    try {
      await PGP.call(api.windows, "update", tab.windowId, {focused: true});
    } catch {
      return fail("return", "gmail_window_focus_failed");
    }
    const ready = await draftStep(request.tab, ticket, "editor_ready", "verify");
    if (!ready.ok) return ready;
    const closed = await closeEditor(owner);
    return closed.ok ? closed : fail(closed.phase, closed.error);
  }
  async function closeEditor(owner) {
    try {
      await PGP.call(api.tabs, "remove", owner);
      return {ok: true};
    } catch {
      return {ok: false, phase: "close", error: "editor_close_failed"};
    }
  }
  async function handle(request, sender) {
    if (sender.id !== api.runtime.id || !request || typeof request !== "object") return {ok: false};
    if (sender.url === api.runtime.getURL("options.html") && supported.has(request.op)) {
      if (request.op === "export_public_key" && !fp(request.fingerprint)) return {ok: false};
      if (["preview_public_key", "import_public_key"].includes(request.op) && !bounded(request.text)) return {ok: false};
      return native(request);
    }
    const editor = pageTicket(sender, "editor");
    const viewer = pageTicket(sender, "viewer");
    if (editor || viewer) {
      const mode = editor ? "editor" : "viewer";
      const ticket = editor || viewer;
      const prefs = await settings();
      if (!prefs.enabled && (!editor || request.op === "initialize")) return {ok: false, phase: "validate", error: "protection_changed"};
      const owner = sender.tab?.id;
      if (!Number.isInteger(owner) || owner < 0) return {ok: false};
      const key = bindingKey(ticket);
      if (request.op === "initialize") {
        const session = sessions.get(ticket);
        if (!session || session.mode !== mode || session.expires < Date.now()) return {ok: false, error: "session_expired"};
        sessions.delete(ticket);
        // Keep only authorization metadata in session storage. Never store message bodies there.
        const binding = {owner, mode, expires: Date.now() + 30 * 60_000};
        if (editor) {
          binding.tab = session.data.tab;
          binding.publicAllowed = session.data.publicAllowed;
        }
        else {
          binding.operation = session.data.verify ? "verify" : "decrypt";
          binding.digest = await digest(session.data.text);
        }
        await sessionCall("set", {[key]: binding});
        return {ok: true, data: session.data};
      }
      const binding = (await sessionCall("get", key))[key];
      if (!binding || binding.owner !== owner || binding.mode !== mode || binding.expires < Date.now()) {
        return {ok: false, error: "session_expired"};
      }
      if (editor && request.op === "cancel_editor" && !sealing.has(ticket)) {
        const canceled = await draftStep(binding.tab, ticket, "editor_canceled", "claim");
        if (!canceled.ok && !["draft_ticket_missing", "draft_unreachable"].includes(canceled.error)) return canceled;
        return closeEditor(owner);
      }
      if (editor && !prefs.enabled) return sealFailure(binding.tab, ticket, "validate", "protection_changed");
      if (viewer && request.op === binding.operation && bounded(request.text) && binding.digest === await digest(request.text)) {
        return native({op: request.op, text: request.text});
      }
      if (editor && request.op === "list_public_keys") return native({op: "list_public_keys"});
      if (!editor) return {ok: false};
      if (request.op === "close_editor" && binding.completed) return closeEditor(owner);
      if (request.op === "claim_editor" && !binding.completed && !sealing.has(ticket)) {
        const result = await draftStep(binding.tab, ticket, "claim_editor", "claim");
        if (result.ok) await sessionCall("set", {[key]: {...binding, claimed: true}});
        return result;
      }
      if (binding.completed) return {ok: false, phase: "validate", error: "handoff_complete"};
      if (sealing.has(ticket)) return {ok: false, phase: "validate", error: "seal_in_progress"};
      if (!binding.claimed) return sealFailure(binding.tab, ticket, "validate", "draft_not_claimed");
      const signature = request.publicSignature ?? "";
      if (request.op !== "seal" || request.tab !== binding.tab || !bounded(request.text) ||
          !PGP.validPublicSignature(signature) || (signature && (!binding.publicAllowed ||
            PGP.encryptedSignatureMode(prefs.emailSignatures) !== "public")) ||
          !Array.isArray(request.fingerprints) || request.fingerprints.length < 1 || request.fingerprints.length > 31 ||
          !request.fingerprints.every(fp)) {
        return sealFailure(binding.tab, ticket, "validate", "seal_request_invalid");
      }
      sealing.add(ticket);
      try {
        const result = await seal(request, prefs, ticket, owner);
        if (result.error === "editor_close_failed") await sessionCall("set", {[key]: {...binding, completed: true}});
        return result;
      } finally {
        sealing.delete(ticket);
      }
    }
    if (!gmail(sender)) return {ok: false};
    if (request.op === "open_options") {
      await PGP.call(api.runtime, "openOptionsPage");
      return {ok: true};
    }
    const prefs = await settings();
    if (!prefs.enabled) return {ok: false};
    if (request.op === "open_verification" && bounded(request.text) &&
        /^-----BEGIN PGP SIGNED MESSAGE-----\r?\n/.test(request.text)) {
      return open("viewer", request.ticket, {text: request.text, language: prefs.language, verify: true});
    }
    if (request.op === "open_viewer" && bounded(request.text) && /^-----BEGIN PGP MESSAGE-----\r?\n/.test(request.text)) {
      return open("viewer", request.ticket, {text: request.text, language: prefs.language});
    }
    if (request.op === "open_editor" && validRecipients(request.recipients)) {
      const initialText = request.initialText ?? "";
      const publicSignature = request.publicSignature ?? "";
      const publicAllowed = request.publicAllowed === true && PGP.encryptedSignatureMode(prefs.emailSignatures) === "public";
      const configured = address(request.account) ? PGP.signatureValue(prefs, request.account, request.reply !== false) : "";
      if ((initialText !== "" && !bounded(initialText)) || !PGP.validPublicSignature(publicSignature) ||
          (publicSignature && (!publicAllowed || publicSignature !== configured))) {
        return {ok: false, error: "seal_request_invalid"};
      }
      return open("editor", request.ticket, {tab: sender.tab.id, recipients: request.recipients,
        language: prefs.language, ownKey: prefs.ownKey, initialText, publicSignature, publicAllowed});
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
  api.tabs.onRemoved.addListener(async tab => {
    try {
      const entries = Object.entries(await sessionCall("get", null));
      const closed = entries.filter(([key, binding]) => key.startsWith("protected:") &&
        (binding.owner === tab || binding.tab === tab));
      for (const [key, binding] of closed) {
        if (binding.mode === "editor" && binding.owner === tab && !binding.completed && !sealing.has(key.slice(10))) {
          await draftMessage(binding.tab, {op: "editor_canceled", ticket: key.slice(10)}).catch(() => {});
        }
      }
      if (closed.length) await sessionCall("remove", closed.map(([key]) => key));
    } catch { /* Expiration also removes stale bindings. */ }
  });
  api.action.onClicked.addListener(() => {
    PGP.call(api.runtime, "openOptionsPage").catch(() => {});
  });
  api.runtime.onMessage.addListener((request, sender, respond) => {
    handle(request, sender).then(respond, () => respond({ok: false, error: "host_unavailable"}));
    return true;
  });
})();
