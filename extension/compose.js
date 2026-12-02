(() => {
  const {api, call, request, settings, error, text} = PGP;
  const {normalized, canonical, comparableArmor, difference} = PGPComposeText;
  const ROOT = '[role="dialog"], .M9';
  const BODY = '[contenteditable="true"][role="textbox"], [contenteditable="plaintext-only"][role="textbox"]';
  const CONTROL = 'button, [role="button"], [role="menuitem"]';
  const TOOLBAR = '[role="toolbar"], .btC';
  const EMAIL = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  const states = new WeakMap();
  const tracked = new Set();
  const pending = new Set();
  let prefs = null;
  let storageFailed = false;
  let scheduled = false;
  const t = (en, de) => text(prefs?.language ?? "auto", en, de);
  const own = element => element.closest(".gmailpgp-compose, .gmailpgp-status-row, .gmailpgp-preview-source");
  const label = element => ["data-tooltip", "aria-label", "title"].map(name => element.getAttribute(name) ?? "");
  const controlLabel = value => value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  function isSend(element) {
    return label(element).some(value => /^(?:send|senden)(?:\s*\([^)]*\))?$/i.test(controlLabel(value)));
  }
  function isAlternative(element) {
    return label(element).concat(element.textContent.trim()).some(value =>
      /^(?:schedule send|(?:more )?send options|senden planen|(?:weitere )?sendeoptionen)(?:\s*\([^)]*\))?$/i.test(controlLabel(value)));
  }
  const defaultEncrypt = () => prefs?.remember ? prefs.lastEncrypt : prefs?.encrypt;
  const defaultSign = () => prefs?.remember ? prefs.lastSign : prefs?.sign;
  const defaultProtection = () => !!prefs?.enabled && (defaultEncrypt() || defaultSign());
  const enabled = state => state?.busy || state?.sent || state?.route || state?.sealed || (!!prefs?.enabled && (state?.sign || state?.encrypt));
  function status(state, message, reports = []) {
    if (!state) return;
    state.message = message;
    state.reports = reports;
    state.status.textContent = message;
    state.details.hidden = reports.length === 0;
    state.details.open = false;
    state.details.querySelector("pre").textContent = reports.length ? JSON.stringify(reports, null, 2) : "";
    state.statusRow.hidden = !message && !reports.length;
  }
  const make = (name, value) => {
    const element = document.createElement(name);
    if (value) element.textContent = value;
    return element;
  };
  function composeParts(root) {
    const local = selector => [...root.querySelectorAll(selector)].filter(element => element.closest(ROOT) === root);
    const buttons = local(CONTROL).filter(element => !own(element) && isSend(element));
    const bodies = local(BODY).filter(element => !own(element) && !element.closest(TOOLBAR) &&
      !element.closest('input, [name="subjectbox"]'));
    return {buttons, bodies};
  }
  function compose(root) {
    const {buttons, bodies} = composeParts(root);
    return buttons.length === 1 && bodies.length === 1 ? {button: buttons[0], body: bodies[0]} : null;
  }
  function account() {
    const addresses = new Set();
    for (const element of document.querySelectorAll('a[href^="https://accounts.google.com/SignOutOptions"]')) {
      for (const name of label(element)) {
        for (const address of name.match(EMAIL) ?? []) addresses.add(address.toLowerCase());
      }
    }
    return addresses.size === 1 ? [...addresses][0] : "";
  }
  const armourPattern = /^-----BEGIN PGP MESSAGE-----\n[\s\S]+\n-----END PGP MESSAGE-----$/;
  const gmailSignature = ".gmail_signature, [data-smartmail=gmail_signature]";
  const quoted = ".gmail_quote, .gmail_quote_container, [data-smartmail=gmail_quote], blockquote";
  const previousPlaintext = () => t("Text previously entered in Gmail may already have been saved by Google.",
    "Zuvor in Gmail eingegebener Text wurde möglicherweise bereits bei Google gespeichert.");
  const hasAttachment = root => root.querySelector(
    '[download], [data-attachment-id], .dL, [aria-label^="Remove attachment"], [aria-label^="Anhang entfernen"]'
  );
  function replyDraft(root, body) {
    return !!body.querySelector(quoted) || !!root.querySelector('[data-compose-mode="reply"], [data-compose-mode="forward"]') ||
      [...root.querySelectorAll(CONTROL)].some(control => !body.contains(control) &&
        label(control).some(value => /^(reply(?: all)?|forward|antworten|allen antworten|weiterleiten)$/i.test(controlLabel(value))));
  }
  function signatureFor(root, state, mode) {
    const owner = state.signature.account;
    return owner === account() ? PGP.emailSignature(prefs, owner, mode, replyDraft(root, state.body)) : "";
  }
  function insertSignature(root, state) {
    const {body, signature} = state;
    if (signature.attempted || state.encrypt || state.sent || state.busy || !body.isContentEditable) return;
    if (!signature.account) signature.account = account();
    const mode = state.sign ? "signed" : "normal";
    const value = signatureFor(root, state, mode);
    if (!value) return;
    const existing = normalized(body.innerText);
    if (/(?:^|\n)-----BEGIN PGP /.test(existing)) return;
    if (("\n" + existing + "\n").includes("\n" + value + "\n") || body.querySelector(gmailSignature)) {
      signature.attempted = true;
      return;
    }
    const node = make("div");
    node.append(make("br"));
    for (const [index, line] of value.split("\n").entries()) {
      if (index) node.append(make("br"));
      node.append(document.createTextNode(line));
    }
    let quote = body.querySelector(quoted);
    while (quote && quote.parentElement !== body) quote = quote.parentElement;
    signature.attempted = true;
    signature.inserted = {node, html: node.innerHTML, value, mode};
    body.insertBefore(node, quote);
    body.dispatchEvent(new Event("input", {bubbles: true}));
  }
  function transferable(root, state) {
    const entry = state.signature.inserted;
    if (!entry || entry.node.parentElement !== state.body || entry.node.outerHTML !== "<div>" + entry.html + "</div>" ||
        signatureFor(root, state, entry.mode) !== entry.value) return null;
    const remainder = [...state.body.childNodes].filter(node => node !== entry.node);
    return remainder.every(node => node.nodeType === Node.TEXT_NODE ? !node.data.trim() :
      node.nodeType === Node.ELEMENT_NODE && ["<br>", "<div><br></div>"].includes(node.outerHTML)) ? entry : null;
  }
  const visible = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility === "visible";
  const address = value => /^[^<>\s@,]+@[^<>\s@,]+$/.test(value ?? "") && value.length <= 254;
  const fromSelector = '[name="from" i], [aria-label="From" i], [aria-label="Von" i]';
  const recipientGroup = element => {
    const group = element.closest('[name="to" i], [name="cc" i], [name="bcc" i], [aria-label="To" i], [aria-label="Cc" i], [aria-label="Bcc" i], [aria-label="An" i]');
    const value = (group?.getAttribute("name") ?? group?.getAttribute("aria-label") ?? "").toLowerCase();
    return value === "an" ? "to" : value;
  };
  function encryptionCheck(root, body, expected = "", {ignored = false, requireVisible = true} = {}) {
    if (hasAttachment(root)) return {issue: "attachment"};
    if (!expected && body.querySelector(gmailSignature)) return {issue: "gmail_signature"};
    const content = normalized(body.innerText);
    if (expected && content !== expected) return {issue: "ciphertext_changed"};
    if (expected && !plain(body)) return {issue: "ciphertext_format"};
    if (!expected && !ignored && (content.trim() || body.textContent.trim())) return {issue: "body_not_empty"};
    if (!expected && !ignored && !plain(body)) return {issue: "empty_body_structure"};
    const localHeader = element => !body.contains(element) && !own(element) && element.closest(ROOT) === root &&
      !element.closest(fromSelector + ', [role="menu"], [role="listbox"]');
    const chips = [...root.querySelectorAll("[email]")].filter(localHeader);
    const entries = chips.map(element => [recipientGroup(element), element.getAttribute("email")?.trim().toLowerCase()]);
    const unrecognized = [...root.querySelectorAll("[data-hovercard-id]")].filter(localHeader).some(element => {
      const group = recipientGroup(element);
      const email = element.getAttribute("data-hovercard-id").trim().toLowerCase();
      return group && !element.closest("[email]") && address(email) &&
        !entries.some(([field, value]) => field === group && value === email);
    });
    if (unrecognized) return {issue: "recipient_unrecognized"};
    const fields = [...root.querySelectorAll('input:not([type="hidden"]):not([name="subjectbox" i]):not([name="subject" i]), textarea:not([name="subjectbox" i]):not([name="subject" i])')]
      .filter(field => !own(field) && !body.contains(field));
    if (fields.some(field => field.value.trim() && !field.closest(fromSelector))) return {issue: "unconfirmed"};
    if (entries.length > 31 || !entries.every(([, email]) => address(email))) return {issue: "recipient_invalid"};
    // Collapsing headers may hide the original chips, but cannot substitute an address
    // inferred from a display label. The route still compares the complete chip set.
    if (requireVisible && chips.some(chip => !visible(chip))) return {issue: "recipient_hidden"};
    if (!entries.length) return {issue: fields.some(field => localHeader(field) && visible(field)) ? "no_recipient" : "recipient_fields"};
    return {recipients: [...new Set(entries.map(([, email]) => email))].sort(),
      recipientHeaders: JSON.stringify(entries.map(entry => JSON.stringify(entry)).sort())};
  }
  function invalidate(state) {
    state.ticket = "";
    state.sealed = "";
    state.readyToSend = false;
    state.route = null;
  }
  function showEncryptionIssue(state, issue) {
    const warning = ["body_not_empty", "gmail_signature"].includes(issue) ? " " + previousPlaintext() : "";
    status(state, PGP.encryptionDiagnostic(prefs?.language ?? "auto", "prepare", issue) + warning);
  }
  function expireTicket(reference, ticket) {
    setTimeout(() => {
      const root = reference.deref();
      if (!root) return;
      const state = states.get(root);
      if (state?.ticket !== ticket) return;
      state.ticket = "";
      if (!root.isConnected) tracked.delete(root);
    }, 31 * 60_000);
  }
  async function openEditor(root, state) {
    if (state.opening || state.sealed) return;
    const pair = compose(root);
    if (!pair) {
      showEncryptionIssue(state, composeParts(root).bodies.length === 1 ? "send_ambiguous" : "body_ambiguous");
      return;
    }
    Object.assign(state, pair);
    const entry = transferable(root, state);
    const initial = encryptionCheck(root, state.body, "", {ignored: !!entry});
    if (initial.issue) {
      showEncryptionIssue(state, initial.issue);
      return;
    }
    const route = {...encryptionSnapshot(root, state.body), ...initial, sign: state.sign};
    if (entry) {
      const confirmed = window.confirm(t(
        "Move the GmailPGP signature from this draft into the protected editor?",
        "Die GmailPGP-Signatur aus diesem Entwurf in den geschützten Editor verschieben?") + "\n\n" + previousPlaintext());
      if (!confirmed) return;
      if (states.get(root) !== state || !state.encrypt || !prefs?.enabled || transferable(root, state) !== entry) return;
      entry.node.remove();
      state.signature.transfer = entry.mode;
      state.body.dispatchEvent(new Event("input", {bubbles: true}));
    }
    const ticket = crypto.randomUUID();
    state.route = route;
    const issue = routeIssue(root, state, "", "prepare");
    if (issue) {
      invalidate(state);
      showEncryptionIssue(state, issue);
      return;
    }
    state.opening = true;
    state.ticket = ticket;
    expireTicket(new WeakRef(root), ticket);
    const {recipients} = route;
    state.sealed = "";
    status(state, t("Opening the protected editor…", "Geschützter Editor wird geöffnet…"));
    try {
      const owner = state.signature.account && state.signature.account !== account() ? "" : account();
      const reply = replyDraft(root, state.body);
      const mode = state.signature.transfer || (state.signature.attempted ? "" : "encrypted");
      const result = await request({op: "open_editor", ticket, recipients, account: owner, reply, signatureMode: mode});
      if (!result?.ok) throw new Error(result?.error);
      if (state.ticket === ticket && !state.sealed) status(state, t("Write the message in the protected tab.", "Nachricht im geschützten Tab schreiben."));
    } catch (failure) {
      if (state.ticket !== ticket) return;
      invalidate(state);
      handoffFailure(state, "prepare", failure.message === "host_unavailable" ? "host_unavailable" : "protected_open_failed");
    } finally {
      state.opening = false;
    }
  }
  function routeIssue(root, state, expected, phase) {
    if (!root.isConnected || !root.matches(ROOT)) return "draft_detached";
    if (!prefs?.enabled || !state.encrypt || !state.route || state.route.sign !== state.sign) return "protection_changed";
    if (state.sent && phase !== "send") return "draft_sent";
    if (state.readyToSend && phase !== "send") return "handoff_complete";
    const {bodies, buttons} = composeParts(root);
    if (bodies.length !== 1 || !bodies[0].isContentEditable) return "body_ambiguous";
    if (buttons.length !== 1) return "send_ambiguous";
    const [body] = bodies;
    const [button] = buttons;
    const actual = encryptionSnapshot(root, body);
    for (const field of ["account", "subject", "sender", "keys"]) {
      if (actual[field] !== state.route[field]) return field + "_changed";
    }
    if (state.route.draft.length && JSON.stringify(actual.draft) !== JSON.stringify(state.route.draft)) return "draft_changed";
    if (actual.draft.length > 1) return "draft_changed";
    const checked = encryptionCheck(root, body, expected, {requireVisible: phase === "send"});
    if (checked.issue) return checked.issue;
    if (checked.recipientHeaders !== state.route.recipientHeaders) return "recipients_changed";
    if (phase === "send" && button.matches(":disabled, [aria-disabled=true]")) return "send_disabled";
    // Rebind only inside the same live compose root, after checking the route and body.
    state.route.draft = actual.draft;
    Object.assign(state, {body, button});
    return "";
  }
  function handoffFailure(state, phase, issue) {
    status(state, PGP.encryptionDiagnostic(prefs?.language ?? "auto", phase, issue));
    return {ok: false, phase, error: issue};
  }
  const editorPhases = {validate_editor: "validate", sealed: "insert", editor_ready: "verify", editor_failure: "validate"};
  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== api.runtime.id || sender.tab || !Object.hasOwn(editorPhases, message?.op) ||
        typeof message.ticket !== "string" || !message.ticket) return false;
    const phase = editorPhases[message.op];
    for (const root of tracked) {
      const state = states.get(root);
      if (state.ticket !== message.ticket) continue;
      if (message.op === "editor_failure") {
        respond(handoffFailure(state, message.phase, message.error));
        return false;
      }
      const issue = routeIssue(root, state, state.sealed, phase);
      if (issue) {
        respond(handoffFailure(state, phase, issue));
        return false;
      }
      if (message.op === "validate_editor") {
        respond({ok: true, account: state.route.owner, sign: state.sign, recipients: state.route.recipients});
        return false;
      }
      if (message.op === "sealed") {
        const armor = typeof message.text === "string" && message.text.length <= 120_000 ? message.text.replace(/\n$/, "") : "";
        respond(armourPattern.test(armor) ? stageArmor(root, state, armor) : handoffFailure(state, phase, "invalid_armor"));
        return false;
      }
      if (!state.sealed) {
        respond(handoffFailure(state, phase, "ciphertext_missing"));
        return false;
      }
      state.readyToSend = true;
      status(state, t("Encrypted draft ready. Click Send to deliver.", "Verschlüsselter Entwurf bereit. Zum Versenden auf Senden klicken."));
      respond({ok: true});
      return false;
    }
    respond({ok: false, phase, error: "draft_ticket_missing"});
    return false;
  });
  function sendAnchor(root, button) {
    const toolbar = button.closest(TOOLBAR + ", td");
    const boundary = toolbar && toolbar !== root ? toolbar : root;
    let anchor = button;
    while (anchor.parentElement && anchor.parentElement !== boundary) anchor = anchor.parentElement;
    // Some Gmail layouts put the dropdown in the next toolbar item.
    let next = anchor.nextElementSibling;
    if (own(next ?? anchor)) next = next?.nextElementSibling;
    if (next && (next.matches(CONTROL) && (isAlternative(next) || next.getAttribute("aria-haspopup") === "menu") ||
        [...next.querySelectorAll(CONTROL)].some(control => isAlternative(control) ||
          control.getAttribute("aria-haspopup") === "menu"))) return next;
    return anchor;
  }
  function placeStatus(state) {
    let line = state.button.closest(TOOLBAR);
    if (line) {
      // The status must be outside table rows and cells used by some Gmail layouts.
      const table = line.closest("table");
      if (table) line = table.contains(state.body) ? null : table;
    }
    if (line && !line.contains(state.body)) {
      if (line.previousElementSibling !== state.statusRow) line.before(state.statusRow);
    } else if (state.body.nextElementSibling !== state.statusRow) {
      state.body.after(state.statusRow);
    }
  }
  function synchronize(root) {
    const pair = compose(root);
    const previous = states.get(root);
    if (previous?.busy || previous?.inserting) return;
    if (previous?.route) {
      // Keep the ticket and its original snapshot across Gmail renders.
      if (pair) {
        const anchor = sendAnchor(root, pair.button);
        if (anchor.nextElementSibling !== previous.ui) anchor.after(previous.ui);
        placeStatus({...previous, ...pair});
      } else if (!previous.statusRow.isConnected) root.append(previous.statusRow);
      return;
    }
    if (!pair || !prefs?.enabled) {
      if (previous && !previous.sent) {
        previous.ui.remove();
        previous.statusRow.remove();
      }
      return;
    }
    const anchor = sendAnchor(root, pair.button);
    if (previous?.ui.isConnected && previous.button === pair.button && previous.body === pair.body &&
        (previous.language === prefs.language || previous.ticket || previous.sealed)) {
      if (anchor.nextElementSibling !== previous.ui) anchor.after(previous.ui);
      placeStatus(previous);
      insertSignature(root, previous);
      return;
    }
    previous?.ui.remove();
    previous?.statusRow.remove();
    const ui = make("span");
    ui.className = "gmailpgp-compose";
    const toggle = make("input");
    toggle.type = "checkbox";
    const labelNode = make("label");
    labelNode.title = t("Body only. Headers, subject and attachments remain unprotected.",
      "Nur Nachrichtentext. Header, Betreff und Anhänge bleiben ungeschützt.");
    labelNode.append(toggle, document.createTextNode(t(" Sign", " Signieren")));
    const encryptToggle = make("input");
    encryptToggle.type = "checkbox";
    encryptToggle.checked = previous?.encrypt ?? defaultEncrypt();
    const encryptLabel = make("label");
    encryptLabel.append(encryptToggle, document.createTextNode(t(" Encrypt", " Verschlüsseln")));
    const hint = make("span");
    hint.className = "gmailpgp-status";
    hint.setAttribute("role", "status");
    const statusRow = make("div");
    statusRow.className = "gmailpgp-status-row";
    statusRow.hidden = true;
    const details = make("details");
    details.hidden = true;
    details.append(make("summary", t("Structural diagnostics", "Strukturdiagnose")), make("pre"));
    statusRow.append(hint, details);
    toggle.checked = previous?.sign ?? defaultSign();
    const state = {...pair, ui, toggle, encryptToggle, language: prefs.language, status: hint, statusRow, details, sign: toggle.checked, encrypt: encryptToggle.checked,
      ticket: "", route: null, sealed: "", busy: false,
      sent: previous?.sent ?? false, replaying: false, opening: false,
      signature: previous?.signature ?? {account: account(), attempted: false}};
    ui.append(labelNode, encryptLabel);
    states.set(root, state);
    tracked.add(root);
    toggle.addEventListener("change", event => {
      if (!event.isTrusted || state.busy || state.sent || state.sealed) {
        toggle.checked = state.sign;
        return;
      }
      state.statusRow.querySelector(".gmailpgp-conversion")?.remove();
      state.sign = toggle.checked;
      invalidate(state);
      insertSignature(root, state);
      status(state, state.encrypt ? t("Click Send to open the protected editor for this draft.",
        "Mit Senden den geschützten Editor für diesen Entwurf öffnen.") : "");
      if (prefs.remember) {
        call(api.storage.local, "set", {lastSign: state.sign}).catch(() =>
          status(state, t("Could not save your selection.", "Die Auswahl konnte nicht gespeichert werden.")));
      }
    });
    encryptToggle.addEventListener("change", event => {
      if (!event.isTrusted || state.busy || state.sent || state.sealed) {
        encryptToggle.checked = state.encrypt;
        return;
      }
      state.statusRow.querySelector(".gmailpgp-conversion")?.remove();
      state.encrypt = encryptToggle.checked;
      invalidate(state);
      status(state, "");
      insertSignature(root, state);
      if (prefs.remember) {
        call(api.storage.local, "set", {lastEncrypt: state.encrypt}).catch(() =>
          status(state, t("Could not save your selection.", "Die Auswahl konnte nicht gespeichert werden.")));
      }
      if (event.isTrusted && state.encrypt) void openEditor(root, state);
    });
    anchor.after(ui);
    placeStatus(state);
    insertSignature(root, state);
    if (previous?.message && previous.language === prefs.language) status(state, previous.message, previous.reports);
    if (state.encrypt) status(state, t("Write encrypted mail in the protected editor. Click Send to open it.",
      "Verschlüsselte E-Mails im geschützten Editor schreiben. Mit Senden öffnen."));
    if (state.sent) {
      toggle.disabled = true;
      encryptToggle.disabled = true;
      status(state, t("Send was handed to Gmail.", "Versand wurde an Gmail übergeben."));
    }
  }
  function queue(root) {
    if (!root) return;
    pending.add(root);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const editor of pending) if (editor.isConnected) synchronize(editor);
      pending.clear();
      for (const editor of tracked) if (!editor.isConnected && !states.get(editor)?.ticket) tracked.delete(editor);
    });
  }
  function inspect(node) {
    if (!(node instanceof Element) || own(node)) return;
    queue(node.closest(ROOT));
    if (node.childElementCount) for (const root of node.querySelectorAll(ROOT)) queue(root);
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "attributes") queue(record.target.closest(ROOT));
      else {
        for (const node of record.addedNodes) inspect(node);
        if (record.removedNodes.length && !own(record.target)) queue(record.target.closest(ROOT));
      }
    }
  }).observe(document, {subtree: true, childList: true, attributes: true,
    attributeFilter: ["contenteditable", "aria-label", "aria-haspopup", "data-tooltip", "role"]});

  function plain(body) {
    return [...body.querySelectorAll("*")].every(child => ["DIV", "BR"].includes(child.tagName) &&
      [...child.attributes].every(attribute => ["dir"].includes(attribute.name)));
  }
  function insert(body, value, beforeInsert = () => {}) {
    body.focus();
    beforeInsert();
    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(body);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      return document.execCommand("insertText", false, value);
    } finally {
      selection.removeAllRanges();
    }
  }
  function insertPlainLines(body, value) {
    const fragment = document.createDocumentFragment();
    for (const [index, line] of value.split("\n").entries()) {
      if (index) fragment.append(document.createElement("br"));
      fragment.append(document.createTextNode(line));
    }
    body.replaceChildren(fragment);
    body.dispatchEvent(new InputEvent("input", {bubbles: true, inputType: "insertReplacementText"}));
  }
  function encryptionSnapshot(root, body) {
    const local = selector => [...root.querySelectorAll(selector)].filter(node =>
      !body.contains(node) && !own(node) && node.closest(ROOT) === root &&
      !node.closest('[role="menu"], [role="listbox"]'));
    const owner = account();
    const subjects = local('input[name="subjectbox" i], input[name="subject" i], textarea[name="subjectbox" i], textarea[name="subject" i]');
    const senders = local(fromSelector).flatMap(node => {
      const identities = [node.getAttribute("email"), node.value, ...[...node.querySelectorAll("[email]")].map(child => child.getAttribute("email"))]
        .filter(value => typeof value === "string" && value.trim()).map(value => value.trim());
      return identities.length ? identities : [(node.textContent.match(EMAIL) ?? []).join(",") || node.textContent.trim()];
    });
    const signKey = Object.hasOwn(prefs.accounts, owner) ? prefs.accounts[owner] : prefs.signer;
    return {
      owner,
      account: JSON.stringify([location.pathname, owner]),
      subject: JSON.stringify(subjects.map(node => node.value).filter(Boolean).sort()),
      sender: JSON.stringify([...new Set(senders.filter(Boolean))].sort()),
      draft: [...new Set(local('input[name="draft" i], input[name="draftid" i]').map(node => node.value).filter(Boolean))].sort(),
      keys: JSON.stringify([prefs.ownKey, signKey, !owner && Object.keys(prefs.accounts).length > 0]),
    };
  }
  function snapshot(root, body) {
    const names = '[name="subjectbox" i], [name="subject" i], [name="from" i], [name="to" i], [name="cc" i], [name="bcc" i]';
    const headers = {account: account(), subject: [], sender: [], recipients: []};
    for (const node of root.querySelectorAll(`[email], [data-hovercard-id], ${names}, input:not([type="hidden"]), textarea`)) {
      if (body.contains(node) || own(node) || node.closest(ROOT) !== root) continue;
      const name = node.getAttribute("name")?.toLowerCase();
      const email = node.getAttribute("email") ?? "";
      const hover = node.getAttribute("data-hovercard-id") ?? "";
      const value = typeof node.value === "string" ? node.value : "";
      const group = node.closest(`${names}, [aria-label="To" i], [aria-label="Cc" i],
        [aria-label="Bcc" i], [aria-label="An" i], [aria-label="From" i], [aria-label="Von" i]`);
      const groupLabel = group?.getAttribute("aria-label")?.toLowerCase();
      const field = group?.getAttribute("name")?.toLowerCase() ??
        ({an: "to", von: "from", to: "to", cc: "cc", bcc: "bcc", from: "from"})[groupLabel] ?? "";
      if (name === "subjectbox" || name === "subject") headers.subject.push(value);
      else if (field === "from") headers.sender.push([value, email, hover, node.textContent]);
      else if (email || hover || value) headers.recipients.push([field, name ?? "", email, hover, value]);
    }
    return Object.fromEntries(Object.entries(headers).map(([field, value]) => [field, JSON.stringify(value)]));
  }
  const diagnostics = {
    editor_detached: ["Gmail closed or detached the draft editor.", "Gmail hat den Entwurfseditor geschlossen oder entfernt."],
    body_replaced: ["Gmail replaced the message body editor.", "Gmail hat das Textfeld des Entwurfs ersetzt."],
    send_replaced: ["Gmail replaced or relabelled the Send button.", "Gmail hat die Senden-Schaltfläche ersetzt oder umbenannt."],
    send_disabled: ["Gmail disabled the Send button.", "Gmail hat die Senden-Schaltfläche deaktiviert."],
    compose_ambiguous: ["The draft controls are no longer uniquely identifiable.", "Die Entwurfsbedienelemente sind nicht mehr eindeutig erkennbar."],
    state_changed: ["The protected draft session changed.", "Die geschützte Entwurfssitzung hat sich geändert."],
    protection_changed: ["Signing settings changed during the operation.", "Die Signatureinstellungen wurden während des Vorgangs geändert."],
    account_changed: ["The Gmail account changed during signing.", "Das Gmail-Konto hat sich beim Signieren geändert."],
    subject_changed: ["The subject changed during signing.", "Der Betreff hat sich beim Signieren geändert."],
    sender_changed: ["The From field changed during signing.", "Das Absenderfeld hat sich beim Signieren geändert."],
    recipients_changed: ["Recipient fields changed during signing.", "Die Empfängerfelder haben sich beim Signieren geändert."],
    body_format_changed: ["Unsupported formatting appeared in the draft.", "Im Entwurf ist ein nicht unterstütztes Format aufgetreten."],
    body_changed: ["The draft text changed during signing.", "Der Entwurfstext hat sich beim Signieren geändert."],
    editor_focus: ["Gmail moved focus away from the message body.", "Gmail hat den Fokus aus dem Textfeld verschoben."],
    insert_failed: ["The browser could not insert the signed block.", "Der Browser konnte den signierten Block nicht einfügen."],
    insert_mismatch: ["The inserted block differs from the signed block.", "Der eingefügte Block weicht vom signierten Block ab."],
    inserted_changed: ["The inserted block changed during verification.", "Der eingefügte Block hat sich während der Prüfung geändert."],
    signature_response: ["GnuPG did not return a signed block.", "GnuPG hat keinen signierten Block zurückgegeben."],
    generated_verify_failed: ["GnuPG could not verify the generated signature.", "GnuPG konnte die erzeugte Signatur nicht prüfen."],
    generated_verify_invalid: ["GnuPG did not produce exactly one valid signature.", "GnuPG hat keine einzelne gültige Signatur erzeugt."],
    generated_verify_signer: ["The generated signature uses an unexpected key.", "Die erzeugte Signatur stammt von einem unerwarteten Schlüssel."],
    generated_verify_coverage: ["The generated signature covers different text.", "Die erzeugte Signatur deckt einen anderen Text ab."],
    verify_failed: ["GnuPG could not verify the inserted block.", "GnuPG konnte den eingefügten Block nicht prüfen."],
    verify_invalid: ["The inserted block does not have exactly one valid signature.", "Der eingefügte Block hat keine einzelne gültige Signatur."],
    verify_signer: ["The inserted signature uses an unexpected key.", "Die eingefügte Signatur stammt von einem unerwarteten Schlüssel."],
    verify_coverage: ["The verified text differs from the original draft.", "Der geprüfte Text weicht vom ursprünglichen Entwurf ab."],
  };
  function signingCheck(condition, code) {
    if (!condition) throw new Error(code);
  }
  const signerSettings = () => JSON.stringify([prefs?.enabled, prefs?.signer, prefs?.accounts]);
  function current(root, state, headers, selection) {
    const {body, button} = state;
    signingCheck(root.isConnected, "editor_detached");
    signingCheck(body.isConnected && root.contains(body) && body.isContentEditable, "body_replaced");
    signingCheck(button.isConnected && root.contains(button) && isSend(button), "send_replaced");
    signingCheck(!button.matches(":disabled, [aria-disabled=true]"), "send_disabled");
    const pair = compose(root);
    signingCheck(pair?.body === body && pair.button === button, "compose_ambiguous");
    signingCheck(states.get(root) === state && !state.encrypt && state.sign, "state_changed");
    signingCheck(prefs?.enabled && signerSettings() === selection, "protection_changed");
    const now = snapshot(root, body);
    for (const field of ["account", "subject", "sender", "recipients"]) {
      signingCheck(headers[field] === now[field], field + "_changed");
    }
  }
  function dispatchSend(state, replayCheck = null) {
    state.replayCheck = replayCheck;
    state.replayFailure = null;
    state.sent = true;
    state.replaying = true;
    try {
      state.button.click();
    } finally {
      state.replaying = false;
      state.replayCheck = null;
      state.toggle.disabled = state.sent;
      state.encryptToggle.disabled = state.sent;
    }
    if (state.replayFailure) throw state.replayFailure;
    status(state, t("Send was handed to Gmail. Check Gmail's confirmation.", "Versand an Gmail übergeben. Gmail-Bestätigung prüfen."));
  }
  function stageArmor(root, state, armor) {
    const {body} = state;
    const original = [...body.childNodes];
    let verified = false;
    state.inserting = true;
    try {
      try {
        insertPlainLines(body, armor);
      } catch {
        return handoffFailure(state, "insert", "armor_insertion_failed");
      }
      const issue = routeIssue(root, state, armor, "verify");
      if (issue) return handoffFailure(state, "verify", issue);
      verified = true;
      state.sealed = armor;
      state.toggle.disabled = true;
      state.encryptToggle.disabled = true;
      status(state, t("Ciphertext inserted. Confirming the transfer from the protected editor…",
        "Chiffrat eingefügt. Die Übernahme aus dem geschützten Editor wird geprüft…"));
      return {ok: true};
    } finally {
      if (!verified && body.isConnected && compose(root)?.body === body) {
        body.replaceChildren(...original);
        body.dispatchEvent(new Event("input", {bubbles: true}));
      }
      state.inserting = false;
    }
  }
  function sendSealed(root, state) {
    if (!state.readyToSend) {
      handoffFailure(state, "send", "handoff_pending");
      return;
    }
    const check = () => {
      const issue = routeIssue(root, state, state.sealed, "send");
      if (issue) throw new Error(issue);
    };
    try {
      check();
      const button = state.button;
      dispatchSend(state, () => {
        check();
        if (state.button !== button) throw new Error("send_ambiguous");
      });
    } catch (failure) {
      handoffFailure(state, "send", failure.message);
    }
  }
  async function verifyBlock(armor, signer, original, source, checkDraft) {
    const fail = code => source === "generated" ? "generated_" + code : code;
    let verified;
    try {
      verified = await request({op: "verify", text: armor});
    } catch {
      throw new Error(fail("verify_failed"));
    }
    checkDraft();
    signingCheck(verified?.ok, fail("verify_failed"));
    signingCheck(verified.signatures?.length === 1 && verified.signatures[0]?.state === "valid", fail("verify_invalid"));
    signingCheck(verified.signatures[0].fingerprint === signer, fail("verify_signer"));
    signingCheck(typeof verified.covered === "string" &&
      canonical(verified.covered) === canonical(original), fail("verify_coverage"));
  }
  function richText(body, state) {
    const allowed = new Set(["A", "B", "BLOCKQUOTE", "BR", "DIV", "EM", "FONT", "I", "P", "S",
      "SPAN", "STRIKE", "STRONG", "U", "WBR"]);
    const elements = [...body.querySelectorAll("*")];
    if (elements.some(node => !allowed.has(node.tagName) || node.hidden || !node.getClientRects().length || getComputedStyle(node).visibility !== "visible")) return null;
    const copy = make("div");
    copy.className = "gmailpgp-preview-source";
    const copyText = (source, target) => {
      for (const node of source.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) target.append(document.createTextNode(node.data));
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const child = make(node.tagName === "A" ? "span" : node.tagName.toLowerCase());
        if (node.tagName === "A") {
          const href = node.getAttribute("href");
          if (!href || !/^(?:https?:|mailto:)/i.test(href) || /[\r\n\t]/.test(href)) return false;
          if (!copyText(node, child)) return false;
          if (node.innerText.trim() !== href) child.append(document.createTextNode(" <" + href + ">"));
        } else if (!copyText(node, child)) return false;
        target.append(child);
      }
      return true;
    };
    if (!copyText(body, copy)) return null;
    state.statusRow.after(copy);
    try {
      return normalized(copy.innerText);
    } finally {
      copy.remove();
    }
  }
  function offerConversion(root, state, draft) {
    status(state, t("Inline OpenPGP protects plain text. Review the conversion before signing.",
      "Inline-OpenPGP schützt Klartext. Prüfe die Umwandlung vor dem Signieren."));
    const view = make("div");
    view.className = "gmailpgp-conversion";
    view.append(make("pre", draft.original));
    const action = (label, callback) => {
      const button = make("button", label);
      button.type = "button";
      button.addEventListener("click", event => {
        if (!event.isTrusted || !view.isConnected) return;
        view.remove();
        callback();
      });
      view.append(button);
    };
    action(t("Convert and send signed", "Umwandeln und signiert senden"), () => void sign(root, state, draft));
    action(t("Cancel", "Abbrechen"), () => status(state, ""));
    state.statusRow.append(view);
  }
  async function sign(root, state, conversion = null) {
    const {body, toggle} = state;
    if (state.busy || state.sent || !body.isContentEditable || !prefs?.enabled) return;
    state.statusRow.querySelector(".gmailpgp-conversion")?.remove();
    const headers = snapshot(root, body);
    const selection = signerSettings();
    if (!conversion && !plain(body)) {
      const html = body.innerHTML;
      const original = richText(body, state);
      if (original === null) {
        status(state, t("This draft contains content that needs manual conversion. Review it in Gmail plain-text mode.",
          "Dieser Entwurf enthält Inhalte, die manuell umgewandelt werden müssen. Prüfe ihn im Gmail-Klartextmodus."));
        return;
      }
      conversion = {html, original, headers, selection};
      if (!prefs.autoPlain) {
        offerConversion(root, state, conversion);
        return;
      }
    }
    const original = conversion?.original ?? normalized(body.innerText);
    if (!original.trim() || /(?:^|\n)-----BEGIN PGP /.test(original)) {
      status(state, t("Use a nonempty draft without existing OpenPGP armor.",
        "Einen nicht leeren Entwurf ohne vorhandene OpenPGP-Daten verwenden."));
      return;
    }
    const guard = () => current(root, state, headers, selection);
    const unchangedDraft = () => {
      guard();
      if (conversion) {
        current(root, state, conversion.headers, conversion.selection);
        signingCheck(body.innerHTML === conversion.html && richText(body, state) === original, "body_changed");
      } else {
        signingCheck(plain(body), "body_format_changed");
        signingCheck(normalized(body.innerText) === original, "body_changed");
      }
    };
    state.busy = true;
    toggle.disabled = true;
    state.encryptToggle.disabled = true;
    status(state, t("Signing locally. Check Pinentry if prompted.", "Lokale Signatur läuft. Bei einer Abfrage Pinentry beachten."));
    let originalNodes;
    let insertedHtml;
    const reports = [];
    let editedAfterInsertion = false;
    const edited = () => { editedAfterInsertion = true; };
    try {
      unchangedDraft();
      const result = await request({op: "sign", text: original, account: account()});
      if (!result?.ok) throw new Error(result?.error);
      signingCheck(typeof result.text === "string" && PGP.fp(result.signer), "signature_response");
      const armour = normalized(result.text).replace(/\n$/, "");
      signingCheck(armour.startsWith("-----BEGIN PGP SIGNED MESSAGE-----\n") &&
        armour.endsWith("\n-----END PGP SIGNATURE-----"), "signature_response");
      unchangedDraft();
      await verifyBlock(armour, result.signer, original, "generated", unchangedDraft);
      let accepted;
      try {
        accepted = insert(body, armour, () => {
          unchangedDraft();
          signingCheck(document.activeElement === body || body.contains(document.activeElement), "editor_focus");
          originalNodes = [...body.childNodes].map(node => node.cloneNode(true));
        });
      } catch (failure) {
        if (!originalNodes) throw failure;
      } finally {
        if (originalNodes) insertedHtml = body.innerHTML;
      }
      guard();
      const expected = comparableArmor(armour);
      let raw = body.innerText;
      const matches = () => plain(body) && comparableArmor(raw) === expected;
      if (!matches()) {
        reports.push({method: "execCommand", ...difference(armour, raw)});
        // Retry only within this synchronous insertion attempt, with the original
        // signed bytes and the same draft. No user text is re-signed.
        signingCheck(document.activeElement === body || body.contains(document.activeElement), "editor_focus");
        try {
          insertPlainLines(body, armour);
        } finally {
          insertedHtml = body.innerHTML;
        }
        guard();
        raw = body.innerText;
        if (!matches()) reports.push({method: "textNodesAndBr", ...difference(armour, raw)});
      }
      const inserted = normalized(raw);
      signingCheck(accepted || inserted !== original, "insert_failed");
      signingCheck(plain(body), "body_format_changed");
      signingCheck(matches(), "insert_mismatch");
      body.addEventListener("beforeinput", edited, true);
      body.addEventListener("input", edited, true);
      status(state, t("Verifying the inserted block locally…", "Der eingefügte Block wird lokal geprüft…"));
      const insertedUnchanged = () => {
        guard();
        signingCheck(plain(body), "body_format_changed");
        signingCheck(normalized(body.innerText) === inserted, "inserted_changed");
      };
      await verifyBlock(inserted, result.signer, original, "inserted", insertedUnchanged);
      insertedUnchanged();
      dispatchSend(state, insertedUnchanged);
    } catch (failure) {
      body.removeEventListener("beforeinput", edited, true);
      body.removeEventListener("input", edited, true);
      if (!state.sent && originalNodes && !editedAfterInsertion && body.isConnected && body.innerHTML === insertedHtml) {
        body.replaceChildren(...originalNodes);
        body.dispatchEvent(new Event("input", {bubbles: true}));
      }
      const diagnostic = Object.hasOwn(diagnostics, failure.message) ? diagnostics[failure.message] : null;
      status(state, diagnostic ? t(...diagnostic) + " [" + failure.message + "]" :
        error(prefs?.language ?? "auto", failure.message), reports);
    } finally {
      state.busy = false;
      state.replaying = false;
      toggle.disabled = state.sent;
      state.encryptToggle.disabled = state.sent;
      body.removeEventListener("beforeinput", edited, true);
      body.removeEventListener("input", edited, true);
      queue(root);
    }
  }

  function block(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  window.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest(CONTROL) : null;
    if (!target || own(target)) return;
    const root = target.closest(ROOT);
    const stateBeforeClick = root && states.get(root);
    const sendButton = stateBeforeClick?.route ? compose(root)?.button : stateBeforeClick?.button;
    const alternative = isAlternative(target) || (!!root && target.getAttribute("aria-haspopup") === "menu" &&
      target.closest(TOOLBAR)?.contains(sendButton));
    if (!isSend(target) && !alternative) return;
    if (root && !states.get(root) && prefs?.enabled) synchronize(root);
    const state = root && states.get(root);
    if (state?.replaying && target === state.button) {
      state.replaying = false;
      try {
        state.replayCheck?.();
      } catch (failure) {
        block(event);
        state.replayFailure = failure;
        state.sent = false;
      }
      return;
    }
    if (!prefs) {
      block(event);
      if (storageFailed) window.alert(t("GmailPGP could not read settings. Reload Gmail.", "GmailPGP konnte die Einstellungen nicht lesen. Gmail neu laden."));
      return;
    }
    const missingEditor = !state && root && defaultProtection();
    const protectedOther = !root && (
      defaultProtection() ||
      [...tracked].some(editor => editor.isConnected && enabled(states.get(editor))));
    if (!enabled(state) && !missingEditor && !protectedOther) return;
    block(event);
    if (alternative) {
      status(state, t("Scheduled send is unavailable for protected drafts.", "Terminversand ist für geschützte Entwürfe deaktiviert."));
      return;
    }
    if (state?.sealed && event.isTrusted && !state.sent && !state.inserting) {
      if (compose(root)?.button === target) sendSealed(root, state);
      else handoffFailure(state, "send", "send_ambiguous");
      return;
    }
    if (state && (state.button === target || (state.route && compose(root)?.button === target)) &&
        event.isTrusted && !state.busy && !state.sent && !state.inserting) {
      if (!state.encrypt) {
        insertSignature(root, state);
        void sign(root, state);
      }
      else void openEditor(root, state);
    }
    else if (!state && event.isTrusted) window.alert(t("GmailPGP could not identify the draft controls or recipient fields safely.", "GmailPGP konnte die Entwurfsbedienelemente oder Empfängerfelder nicht eindeutig erkennen."));
  }, true);
  for (const type of ["beforeinput", "paste", "drop"]) {
    window.addEventListener(type, event => {
      const target = event.target instanceof Element ? event.target : null;
      const root = target?.closest(ROOT);
      if (!root) return;
      const state = states.get(root);
      if ((!prefs?.enabled && !state?.route) ||
          (type === "beforeinput" && /^delete/.test(event.inputType) && !state?.sealed)) return;
      if (!state?.encrypt && (state || !defaultEncrypt())) return;
      const body = target.closest(BODY);
      if (!body || body.closest(ROOT) !== root) return;
      block(event);
      status(state, state?.sealed ? t("Leave the ciphertext unchanged before sending.", "Lass das Chiffrat vor dem Versand unverändert.") :
      t("Write confidential text in the protected editor.", "Vertraulichen Text im geschützten Editor schreiben."));
    }, true);
  }
  const guardShortcut = event => {
    if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) return;
    const root = event.target instanceof Element ? event.target.closest(ROOT) : null;
    const state = root && states.get(root);
    const blocked = enabled(state) || (!state && defaultProtection()) ||
      (!root && [...tracked].some(editor => editor.isConnected && enabled(states.get(editor)))) || !prefs;
    if (!blocked) return;
    block(event);
    status(state, t("Use the Gmail Send button for protected mail.", "Für geschützte E-Mails die Gmail-Schaltfläche Senden verwenden."));
  };
  window.addEventListener("keydown", guardShortcut, true);
  window.addEventListener("keyup", guardShortcut, true);

  const refresh = () => settings().then(result => {
    prefs = result;
    for (const root of document.querySelectorAll(ROOT)) queue(root);
  }, () => { storageFailed = true; });
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.keys(changes).some(key => key in PGP.defaults)) void refresh();
  });
  void refresh();
})();
