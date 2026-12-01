(() => {
  const {api, call, request, settings, error, text} = PGP;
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
  const own = element => element.closest(".gmailpgp-compose");
  const label = element => ["data-tooltip", "aria-label", "title"].map(name => element.getAttribute(name) ?? "");
  function isSend(element) {
    return label(element).some(value => /^(?:send|senden)(?:\s*\([^)]*\))?$/i.test(value.trim()));
  }
  function isAlternative(element) {
    return label(element).concat(element.textContent.trim()).some(value =>
      /^(?:schedule send|send options|senden planen|sendeoptionen)(?:\s*\([^)]*\))?$/i.test(value.trim()));
  }
  const enabled = state => state?.busy || state?.sent || (!!prefs?.enabled && state?.sign);
  const status = (state, message) => { if (state) state.status.textContent = message; };
  const make = (name, value) => {
    const element = document.createElement(name);
    if (value) element.textContent = value;
    return element;
  };
  function compose(root) {
    const local = selector => [...root.querySelectorAll(selector)].filter(element => element.closest(ROOT) === root);
    const buttons = local(CONTROL).filter(element => !own(element) && isSend(element));
    const bodies = local(BODY).filter(element => !own(element) && !element.closest(TOOLBAR) &&
      !element.closest('input, [name="subjectbox"]'));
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
  function synchronize(root) {
    const pair = compose(root);
    const previous = states.get(root);
    if (!pair || !prefs?.enabled) {
      if (previous?.ui.isConnected && !previous.busy && !previous.sent) previous.ui.remove();
      return;
    }
    if (previous?.ui.isConnected && previous.button === pair.button && previous.body === pair.body) return;
    previous?.ui.remove();
    const ui = make("span");
    ui.className = "gmailpgp-compose";
    const toggle = make("input");
    toggle.type = "checkbox";
    const labelNode = make("label");
    labelNode.title = t("Body only. Headers, subject and attachments remain unprotected.",
      "Nur Nachrichtentext. Header, Betreff und Anhänge bleiben ungeschützt.");
    labelNode.append(toggle, document.createTextNode(t(" Sign", " Signieren")));
    const hint = make("span");
    hint.className = "gmailpgp-status";
    hint.setAttribute("role", "status");
    if (prefs.remember && previous === undefined) toggle.checked = prefs.lastSign;
    else toggle.checked = previous?.sign ?? prefs.sign;
    const state = {...pair, ui, toggle, status: hint, sign: toggle.checked, busy: false,
      sent: previous?.sent ?? false, replaying: false};
    ui.append(labelNode, hint);
    states.set(root, state);
    tracked.add(root);
    toggle.addEventListener("change", () => {
      if (state.busy || state.sent) {
        toggle.checked = state.sign;
        return;
      }
      state.sign = toggle.checked;
      status(state, "");
      if (prefs.remember) {
        call(api.storage.local, "set", {lastSign: state.sign}).catch(() =>
          status(state, t("Could not save your selection.", "Die Auswahl konnte nicht gespeichert werden.")));
      }
    });
    pair.button.insertAdjacentElement("afterend", ui);
    if (state.sent) {
      toggle.disabled = true;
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
      for (const editor of tracked) if (!editor.isConnected) tracked.delete(editor);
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
    attributeFilter: ["contenteditable", "aria-label", "data-tooltip", "role"]});

  const normalized = value => value.replace(/\r\n/g, "\n");
  function plain(body) {
    return [...body.querySelectorAll("*")].every(child => ["DIV", "BR"].includes(child.tagName) &&
      [...child.attributes].every(attribute => ["dir"].includes(attribute.name)));
  }
  function insert(body, value) {
    body.focus();
    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(body);
    selection.removeAllRanges();
    selection.addRange(range);
    const result = document.execCommand("insertText", false, value);
    selection.removeAllRanges();
    return result;
  }
  function snapshot(root, body) {
    const addresses = [...root.querySelectorAll("[email], [data-hovercard-id], input, textarea, [name=from]")].filter(
      node => !body.contains(node) && !own(node)
    ).map(node => [node.getAttribute("email"), node.getAttribute("data-hovercard-id"), node.value, node.getAttribute("name")]);
    return JSON.stringify([account(), addresses]);
  }
  async function sign(root, state) {
    const {body, button, toggle} = state;
    if (state.busy || state.sent || !body.isContentEditable || !prefs?.enabled) return;
    if (!plain(body)) {
      status(state, t("Switch Gmail to plain text and review the draft before sending.",
        "Gmail auf Klartext umstellen und den Entwurf vor dem Versand prüfen."));
      return;
    }
    const original = normalized(body.innerText);
    if (!original.trim() || /(?:^|\n)-----BEGIN PGP /.test(original)) {
      status(state, t("Use a nonempty draft without existing OpenPGP armor.",
        "Einen nicht leeren Entwurf ohne vorhandene OpenPGP-Daten verwenden."));
      return;
    }
    const html = body.innerHTML;
    const headers = snapshot(root, body);
    const originalNodes = [...body.childNodes].map(node => node.cloneNode(true));
    let beforeInput = false;
    const changed = () => { beforeInput = true; };
    body.addEventListener("beforeinput", changed, true);
    body.addEventListener("input", changed, true);
    state.busy = true;
    toggle.disabled = true;
    status(state, t("Signing locally. Check Pinentry if prompted.", "Lokale Signatur läuft. Bei einer Abfrage Pinentry beachten."));
    let armour = null;
    let insertedHtml = null;
    let attemptedInsertion = false;
    const current = () => root.isConnected && body.isConnected && button.isConnected && isSend(button) &&
      states.get(root) === state && prefs?.enabled && snapshot(root, body) === headers && !beforeInput &&
      body.innerHTML === html && normalized(body.innerText) === original;
    try {
      const result = await request({op: "sign", text: original, account: account()});
      if (!result?.ok) throw new Error(result?.error);
      armour = result.text.replace(/\n$/, "");
      const verified = await request({op: "verify", text: armour});
      if (!verified?.ok || verified.signatures?.length !== 1 || verified.signatures[0].state !== "valid" ||
          verified.signatures[0].fingerprint !== result.signer) throw new Error("local_verify");
      if (!current()) throw new Error("changed");
      body.removeEventListener("beforeinput", changed, true);
      body.removeEventListener("input", changed, true);
      attemptedInsertion = true;
      const inserted = insert(body, armour);
      insertedHtml = body.innerHTML;
      if (!inserted || normalized(body.innerText) !== armour || snapshot(root, body) !== headers ||
          !button.isConnected || !body.isConnected || !isSend(button)) throw new Error("changed");
      state.sent = true;
      state.replaying = true;
      button.click();
      state.replaying = false;
      status(state, t("Send was handed to Gmail. Check Gmail's confirmation.", "Versand an Gmail übergeben. Gmail-Bestätigung prüfen."));
    } catch (failure) {
      if (!state.sent && attemptedInsertion && body.isConnected && body.innerHTML === insertedHtml) {
        body.replaceChildren(...originalNodes);
        body.dispatchEvent(new Event("input", {bubbles: true}));
      }
      const message = failure.message === "changed"
        ? t("The draft changed or Gmail modified the inserted text. Review and retry.", "Der Entwurf oder eingefügte Text hat sich geändert. Prüfen und erneut versuchen.")
        : error(prefs?.language ?? "auto", failure.message);
      status(state, message);
    } finally {
      state.busy = false;
      state.replaying = false;
      toggle.disabled = state.sent;
      body.removeEventListener("beforeinput", changed, true);
      body.removeEventListener("input", changed, true);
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
    const alternative = isAlternative(target) || (!!root && target.getAttribute("aria-haspopup") === "menu" &&
      target.closest(TOOLBAR)?.contains(states.get(root)?.button));
    if (!isSend(target) && !alternative) return;
    if (root && !states.get(root) && prefs?.enabled) synchronize(root);
    const state = root && states.get(root);
    if (state?.replaying && target === state.button) {
      state.replaying = false;
      return;
    }
    if (!prefs) {
      block(event);
      if (storageFailed) window.alert(t("GmailPGP could not read settings. Reload Gmail.", "GmailPGP konnte die Einstellungen nicht lesen. Gmail neu laden."));
      return;
    }
    const missingEditor = !state && root && prefs?.enabled && (prefs.sign || (prefs.remember && prefs.lastSign));
    const protectedOther = !root && (
      (prefs?.enabled && (prefs.sign || (prefs.remember && prefs.lastSign))) ||
      [...tracked].some(editor => editor.isConnected && enabled(states.get(editor))));
    if (!enabled(state) && !missingEditor && !protectedOther) return;
    block(event);
    if (alternative) {
      status(state, t("Scheduled send is unavailable for protected drafts.", "Terminversand ist für geschützte Entwürfe deaktiviert."));
      return;
    }
    if (state && target === state.button && event.isTrusted) void sign(root, state);
    else if (!state && event.isTrusted) window.alert(t("GmailPGP could not identify this editor safely.", "GmailPGP konnte diesen Editor nicht eindeutig erkennen."));
  }, true);
  window.addEventListener("keydown", event => {
    if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) return;
    const root = event.target instanceof Element ? event.target.closest(ROOT) : null;
    const state = root && states.get(root);
    const blocked = enabled(state) || (!state && (prefs?.enabled && (prefs.sign || (prefs.remember && prefs.lastSign)))) ||
      (!root && [...tracked].some(editor => editor.isConnected && enabled(states.get(editor)))) || !prefs;
    if (!blocked) return;
    block(event);
    status(state, t("Use the Gmail Send button to sign.", "Zum Signieren die Gmail-Schaltfläche Senden verwenden."));
  }, true);

  const refresh = () => settings().then(result => {
    prefs = result;
    for (const root of document.querySelectorAll(ROOT)) queue(root);
  }, () => { storageFailed = true; });
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.keys(changes).some(key => key in PGP.defaults)) void refresh();
  });
  void refresh();
})();
