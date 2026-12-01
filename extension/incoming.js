(() => {
  const {api, settings, request, text, error} = PGP;
  const BODY = ".a3s";
  const MESSAGE = ".adn";
  const BEGIN = "-----BEGIN PGP SIGNED MESSAGE-----";
  const SIGNATURE = "-----BEGIN PGP SIGNATURE-----";
  const END = "-----END PGP SIGNATURE-----";
  const ENCRYPTED = "-----BEGIN PGP MESSAGE-----";
  const END_ENCRYPTED = "-----END PGP MESSAGE-----";
  const runs = new WeakMap();
  const tracked = new Set();
  const pending = new Set();
  const jobs = [];
  let active = 0;
  let queued = false;
  let prefs = null;
  let initialScan = false;
  const t = (en, de) => text(prefs?.language ?? "auto", en, de);
  const el = (tag, value) => {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    return node;
  };
  function parse(value) {
    const lines = value.replace(/\r\n/g, "\n").split("\n");
    const result = [];
    let start = -1;
    let signature = -1;
    for (const [index, raw] of lines.entries()) {
      if (raw === BEGIN) {
        start = index;
        signature = -1;
      } else if (start >= 0 && raw === SIGNATURE) {
        if (signature < 0) signature = index;
        else start = -1;
      } else if (start >= 0 && signature >= 0 && raw === END) {
        const separator = lines.indexOf("", start + 1);
        if (separator > start && separator < signature) {
          result.push(lines.slice(start, index + 1).join("\n"));
        }
        start = -1;
      }
    }
    return result;
  }
  function encrypted(value) {
    const lines = value.replace(/\r\n/g, "\n").split("\n");
    const result = [];
    let start = -1;
    for (const [index, line] of lines.entries()) {
      if (line === ENCRYPTED) start = index;
      else if (line === END_ENCRYPTED && start >= 0) {
        result.push(lines.slice(start, index + 1).join("\n"));
        start = -1;
      }
    }
    return result;
  }
  function showEncrypted(panel, armor) {
    const button = el("button", t("Decrypt", "Entschlüsseln"));
    button.type = "button";
    const hint = el("span");
    hint.setAttribute("role", "status");
    button.addEventListener("click", async event => {
      if (!event.isTrusted || !panel.isConnected) return;
      button.disabled = true;
      try {
        const response = await request({op: "open_viewer", text: armor, ticket: crypto.randomUUID()});
        if (!response?.ok) hint.textContent = error(prefs.language, response?.error);
        else hint.textContent = "";
      } catch {
        hint.textContent = error(prefs.language, "host_unavailable");
      } finally {
        button.disabled = false;
      }
    });
    const row = el("p");
    row.append(button, hint);
    panel.append(row);
  }
  function sender(body) {
    const message = body.closest(MESSAGE);
    if (!message) return "";
    const senders = [...message.querySelectorAll(".gD[email], .gD[data-hovercard-id]")]
      .filter(node => node.closest(MESSAGE) === message && !node.closest(BODY));
    const addresses = new Set(senders.map(node => (
      node.getAttribute("email") || node.getAttribute("data-hovercard-id") || ""
    ).trim().toLowerCase()).filter(Boolean));
    return addresses.size === 1 ? [...addresses][0] : "";
  }
  function uidEmail(value) {
    const match = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value);
    return (match?.[1] ?? (/^[^<>\s]+@[^<>\s]+$/.test(value) ? value : "")).toLowerCase();
  }
  function verdict(signature, address) {
    const messages = {
      revoked_key: ["✕ Signing key revoked", "✕ Signaturschlüssel widerrufen"],
      expired_key: ["✕ Signing key expired", "✕ Signaturschlüssel abgelaufen"],
      expired_signature: ["✕ Signature expired", "✕ Signatur abgelaufen"],
      bad_signature: ["✕ Invalid signature", "✕ Ungültige Signatur"],
      missing_key: ["? Public key missing", "? Öffentlicher Schlüssel fehlt"],
      verify_error: ["? Signature verification failed", "? Signaturprüfung fehlgeschlagen"],
    };
    if (signature.state !== "valid") return t(...(messages[signature.state] ?? messages.verify_error));
    const matching = signature.uids?.filter(uid => address && uidEmail(uid.value) === address) ?? [];
    if (!address) return t("? Valid signature, sender address unavailable", "? Gültige Signatur, Absenderadresse nicht ermittelbar");
    if (!matching.length) return t("⚠ Valid signature, sender address does not match the key", "⚠ Gültige Signatur, Absenderadresse stimmt mit dem Schlüssel nicht überein");
    if (matching.some(uid => ["f", "u"].includes(uid.validity))) {
      return t("✓ Valid signature and locally trusted sender identity", "✓ Gültige Signatur und lokal vertrauenswürdige Absenderidentität");
    }
    return t("? Valid signature, key identity unverified", "? Gültige Signatur, Schlüsselidentität nicht verifiziert");
  }
  function describe(signature) {
    const item = el("li");
    const time = Number(signature.timestamp) * 1000;
    const date = Number.isFinite(time) && time >= 0 && time <= 8.64e15 ? new Date(time).toISOString() : "";
    const algorithm = ({1: "RSA", 22: "Ed25519", 27: "Ed25519"})[signature.algorithm] || signature.algorithm;
    item.textContent = [signature.fingerprint, algorithm, date,
      signature.uids?.map(uid => uid.value).join(", ")].filter(Boolean).join(" · ");
    return item;
  }
  function pump() {
    while (active < 2 && jobs.length) {
      const job = jobs.shift();
      if (!job.current()) continue;
      ++active;
      void job.run().finally(() => { --active; pump(); });
    }
  }
  function render(body) {
    if (!body.isConnected || body.closest('[contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    const previous = runs.get(body);
    if (!prefs?.enabled || !body.getClientRects().length) {
      if (previous) {
        previous.panel.remove();
        runs.delete(body);
      }
      return;
    }
    const value = body.innerText;
    const address = sender(body);
    const language = prefs.language;
    if (previous?.panel.isConnected && previous.value === value && previous.address === address &&
        previous.language === language && previous.verify === prefs.verify) return;
    previous?.panel.remove();
    const panel = el("aside");
    panel.className = "gmailpgp-result";
    const run = {value, address, language, panel, verify: prefs.verify};
    runs.set(body, run);
    tracked.add(body);
    body.insertAdjacentElement("afterend", panel);
    const oversized = value.length > 500_000;
    const cipherBlocks = oversized ? [] : encrypted(value);
    for (const armor of cipherBlocks.slice(0, 8)) showEncrypted(panel, armor);
    if (cipherBlocks.length > 8) panel.append(el("p", t("Additional encrypted blocks were skipped.", "Weitere verschlüsselte Blöcke wurden übersprungen.")));
    if (!prefs.verify) {
      if (!panel.childElementCount) panel.hidden = true;
      return;
    }
    const blocks = oversized ? [] : parse(value);
    if (!blocks.length) {
      const partial = value.includes(BEGIN);
      panel.append(el("p", oversized || partial
        ? t("? Signature block cannot be extracted safely", "? Signaturblock lässt sich nicht sicher extrahieren")
        : t("○ No inline OpenPGP signature", "○ Keine Inline-OpenPGP-Signatur")));
      return;
    }
    for (const [index, block] of blocks.slice(0, 8).entries()) {
      const card = el("section");
      const indicator = el("p", t("Checking signature…", "Signatur wird geprüft…"));
      indicator.setAttribute("role", "status");
      const details = el("details");
      details.append(el("summary", t("Covered text · block ", "Erfasster Text · Block ") + (index + 1)),
        el("p", t("The status applies only to this block. Trailing spaces and line endings are canonicalized by OpenPGP.",
          "Der Status gilt nur für diesen Block. OpenPGP normalisiert Zeilenenden und nachgestellte Leerzeichen.")));
      card.append(indicator, details);
      panel.append(card);
      if (jobs.length >= 100) {
        indicator.textContent = t("Verification queue full. Reopen this conversation to retry.", "Prüfwarteschlange voll. Unterhaltung erneut öffnen.");
        continue;
      }
      const current = () => body.isConnected && panel.isConnected && runs.get(body) === run &&
        prefs?.enabled && prefs.verify && body.innerText === value && sender(body) === address;
      jobs.push({current, async run() {
        let response;
        try {
          response = await request({op: "verify", text: block});
        } catch {
          response = {ok: false, error: "host_unavailable"};
        }
        if (!current()) return;
        if (!response?.ok || !response.signatures?.length) {
          indicator.textContent = "? " + error(language, response?.error);
          return;
        }
        indicator.textContent = response.signatures.map(signature => verdict(signature, address)).join(" · ");
        if (typeof response.covered === "string" && response.covered) details.append(el("pre", response.covered));
        const meta = response.signatures.map(describe).filter(item => item.textContent);
        if (meta.length) {
          const list = el("ul");
          list.append(...meta);
          details.append(list);
        }
      }});
    }
    if (blocks.length > 8) panel.append(el("p", t("Additional blocks were skipped.", "Weitere Blöcke wurden übersprungen.")));
    pump();
  }
  function queue(body) {
    if (!body) return;
    pending.add(body);
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      for (const candidate of pending) render(candidate);
      pending.clear();
      for (const candidate of tracked) {
        if (candidate.isConnected) continue;
        runs.get(candidate)?.panel.remove();
        tracked.delete(candidate);
      }
    });
  }
  function collect(node) {
    const element = node instanceof Element ? node : node.parentElement;
    if (!element || element.closest(".gmailpgp-result, .gmailpgp-compose")) return;
    queue(element.closest(BODY));
    if (element.childElementCount) for (const body of element.querySelectorAll(BODY)) queue(body);
  }
  new MutationObserver(records => {
    if (!prefs?.enabled) return;
    for (const change of records) {
      const target = change.target instanceof Element ? change.target : change.target.parentElement;
      if (!target || target.closest(".gmailpgp-result, .gmailpgp-compose")) continue;
      if (change.type === "attributes") {
        const message = target.closest(MESSAGE);
        if (message) collect(message);
        continue;
      }
      queue(target.closest(BODY));
      if (change.type === "childList") {
        const message = target.closest(MESSAGE);
        if (message && [...change.addedNodes, ...change.removedNodes].some(node =>
          node instanceof Element && (node.matches(".gD") || node.querySelector(".gD")))) collect(message);
        for (const node of change.addedNodes) collect(node);
        if (change.removedNodes.length && !queued) {
          const first = tracked.values().next().value;
          if (first) queue(first);
        }
      }
    }
  }).observe(document, {subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["email", "data-hovercard-id", "aria-expanded", "hidden"]});
  const refresh = () => settings().then(result => {
    prefs = result;
    if (!initialScan || prefs.enabled) {
      initialScan = true;
      for (const body of document.querySelectorAll(BODY)) queue(body);
    } else {
      for (const body of tracked) queue(body);
    }
  }).catch(() => {});
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ["language", "verify", "enabled"].some(key => key in changes)) void refresh();
  });
  void refresh();
})();
