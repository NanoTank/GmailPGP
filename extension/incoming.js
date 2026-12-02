(() => {
  const {api, settings, request, text, error, uidEmail, signatureDetails} = PGP;
  const BODY = ".a3s";
  const MESSAGE = ".adn";
  const BEGIN = "-----BEGIN PGP SIGNED MESSAGE-----";
  const SIGNATURE = "-----BEGIN PGP SIGNATURE-----";
  const END = "-----END PGP SIGNATURE-----";
  const ENCRYPTED = "-----BEGIN PGP MESSAGE-----";
  const END_ENCRYPTED = "-----END PGP MESSAGE-----";
  const runs = new WeakMap();
  const tracked = new Set();
  const panels = new WeakMap();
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
    const result = [];
    let start = -1;
    let separator = false;
    let signature = false;
    for (const match of value.matchAll(/([^\r\n]*)(?:\r\n|\n|$)/g)) {
      const [, line] = match;
      if (line === BEGIN) {
        start = match.index;
        separator = false;
        signature = false;
      } else if (start >= 0 && !line && !signature) {
        separator = true;
      } else if (start >= 0 && line === SIGNATURE) {
        if (separator && !signature) signature = true;
        else start = -1;
      } else if (start >= 0 && signature && line === END) {
        const end = match.index + line.length;
        result.push({start, end, armor: value.slice(start, end)});
        start = -1;
      }
    }
    return result;
  }
  function encrypted(value) {
    const lines = value.replace(/\r\n/g, "\n").split("\n");
    const blocks = [];
    let start = -1;
    let previousEnd = 0;
    let outside = false;
    for (const [index, line] of lines.entries()) {
      if (line === ENCRYPTED) start = index;
      else if (line === END_ENCRYPTED && start >= 0) {
        outside ||= lines.slice(previousEnd, start).some(text => text.trim());
        blocks.push(lines.slice(start, index + 1).join("\n"));
        previousEnd = index + 1;
        start = -1;
      }
    }
    return {blocks, outside: outside || lines.slice(previousEnd).some(text => text.trim())};
  }
  const viewerTickets = new Map();
  function forgetViewer(ticket) {
    viewerTickets.delete(ticket);
    void request({op: "revoke_viewer", ticket}).catch(() => {});
  }
  async function openProtectedViewer(op, armor, body) {
    const run = runs.get(body);
    if (!run) return {ok: false};
    for (const ticket of viewerTickets.keys()) forgetViewer(ticket);
    const ticket = crypto.randomUUID();
    viewerTickets.set(ticket, {body, run, url: location.href});
    const result = await request({op, text: armor, ticket, address: run.address, presentation: prefs.presentation});
    if (!result?.ok) forgetViewer(ticket);
    return result;
  }
  function viewerCurrent(source) {
    return !!source && location.href === source.url && source.body.isConnected && !!source.body.getClientRects().length &&
      getComputedStyle(source.body).visibility === "visible" && runs.get(source.body) === source.run &&
      source.body.innerText === source.run.value && sender(source.body) === source.run.address;
  }
  api.runtime.onMessage?.addListener((message, sender, respond) => {
    if (message?.op !== "validate_viewer" || !PGP.contextAvailable() || sender.id !== api.runtime.id || sender.tab) return false;
    respond({ok: viewerCurrent(viewerTickets.get(message.ticket))});
    return false;
  });
  const forgetViewers = () => { for (const ticket of viewerTickets.keys()) forgetViewer(ticket); };
  window.addEventListener("hashchange", forgetViewers);
  window.addEventListener("popstate", forgetViewers);
  window.addEventListener("pagehide", forgetViewers);

  function showEncrypted(panel, armor, body) {
    const button = el("button", t("Decrypt", "Entschlüsseln"));
    button.type = "button";
    const hint = el("span");
    hint.setAttribute("role", "status");
    button.addEventListener("click", async event => {
      if (!event.isTrusted || !panel.isConnected) return;
      button.disabled = true;
      try {
        const response = await openProtectedViewer("open_viewer", armor, body);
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
    if (["fully", "ultimate"].includes(signature.trust) && matching.some(uid => ["f", "u"].includes(uid.validity))) {
      return t("✓ Valid signature and locally trusted sender identity", "✓ Gültige Signatur und lokal vertrauenswürdige Absenderidentität");
    }
    return t("? Valid signature, key identity unverified", "? Gültige Signatur, Schlüsselidentität nicht verifiziert");
  }
  function unsignedText(value) {
    if (!value.trim()) return null;
    const section = el("section");
    section.className = "gmailpgp-unsigned";
    section.append(el("strong", t("Unsigned text", "Nicht signierter Text")), el("pre", value));
    return section;
  }
  function verificationLink(armor, body) {
    const button = el("button", t("Verify in protected viewer", "Im geschützten Betrachter prüfen"));
    button.type = "button";
    button.addEventListener("click", async event => {
      if (!event.isTrusted || !button.isConnected) return;
      button.disabled = true;
      try {
        const result = await openProtectedViewer("open_verification", armor, body);
        if (!result?.ok) throw new Error();
      } catch {
        button.textContent = t("Could not open. Retry", "Öffnen fehlgeschlagen. Erneut versuchen");
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }
  function pump() {
    while (active < 2 && jobs.length) {
      const job = jobs.shift();
      if (!job.current()) continue;
      ++active;
      void job.run().finally(() => { --active; pump(); });
    }
  }
  function removeRun(body, run) {
    if (!run) return;
    for (const [ticket, source] of viewerTickets) if (source.run === run) forgetViewer(ticket);
    if (run.inertAdded) body.inert = false;
    run.panel.remove();
    runs.delete(body);
  }
  function render(body) {
    const previous = runs.get(body);
    if (!prefs?.enabled || !body.isConnected || !body.matches(BODY) || body.isContentEditable ||
        !body.getClientRects().length) {
      removeRun(body, previous);
      return;
    }
    const value = body.innerText;
    const address = sender(body);
    const language = prefs.language;
    if (previous?.panel === body.nextElementSibling && previous.value === value && previous.address === address &&
        previous.language === language && previous.verify === prefs.verify && previous.compact === prefs.compact) return;
    removeRun(body, previous);
    const panel = el("aside");
    panel.className = "gmailpgp-result";
    const run = {value, address, language, panel, verify: prefs.verify, compact: prefs.compact};
    runs.set(body, run);
    panels.set(panel, body);
    tracked.add(body);
    body.insertAdjacentElement("afterend", panel);
    const oversized = value.length > 500_000;
    const {blocks: cipherBlocks, outside: outsideCipher} = oversized ? {blocks: [], outside: false} : encrypted(value);
    for (const armor of cipherBlocks.slice(0, 8)) showEncrypted(panel, armor, body);
    if (cipherBlocks.length && outsideCipher) panel.append(el("p", t(
      "Text outside the encrypted blocks is unencrypted and has no protection from those blocks’ signatures.",
      "Text außerhalb der PGP-Blöcke ist unverschlüsselt und durch die Signaturen in diesen Blöcken nicht geschützt.")));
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
    const outside = [];
    let offset = 0;
    for (const block of blocks) {
      outside.push(unsignedText(value.slice(offset, block.start)));
      offset = block.end;
    }
    outside.push(unsignedText(value.slice(offset)));
    const signedTexts = [];
    for (const [index, {armor}] of blocks.slice(0, 8).entries()) {
      if (outside[index]) panel.append(outside[index]);
      const card = el("section");
      const indicator = el("p", t("Checking signature…", "Signatur wird geprüft…"));
      indicator.className = "gmailpgp-verdict";
      const verified = el("pre");
      verified.className = "gmailpgp-verified";
      verified.hidden = true;
      verified.dir = "auto";
      indicator.setAttribute("role", "status");
      const details = el("details");
      details.append(el("summary", t("Original and signature details · block ", "Original und Signaturdetails · Block ") + (index + 1)),
        el("p", t("The status applies only to this block. Trailing spaces and line endings are canonicalized by OpenPGP.",
          "Der Status gilt nur für diesen Block. OpenPGP normalisiert Zeilenenden und nachgestellte Leerzeichen.")));
      const original = el("pre", armor);
      original.className = "gmailpgp-original";
      details.append(verificationLink(armor, body), original);
      card.append(indicator, verified, details);
      panel.append(card);
      if (jobs.length >= 100) {
        indicator.textContent = t("Verification queue full. Reopen this conversation to retry.", "Prüfwarteschlange voll. Unterhaltung erneut öffnen.");
        continue;
      }
      const current = () => body.isConnected && body.nextElementSibling === panel && runs.get(body) === run &&
        prefs?.enabled && prefs.verify && body.matches(BODY) && !body.isContentEditable && body.innerText === value && sender(body) === address;
      jobs.push({current, async run() {
        let response;
        try {
          response = await request({op: "verify", text: armor});
        } catch {
          response = {ok: false, error: "host_unavailable"};
        }
        if (!current()) return;
        if (!response?.ok || !response.signatures?.length) {
          indicator.textContent = "? " + error(language, response?.error);
          return;
        }
        indicator.textContent = response.signatures.map(signature => verdict(signature, address)).join(" · ");
        for (const signature of response.signatures) {
          details.insertBefore(el("pre", signatureDetails(signature, t)), original);
        }
        if (typeof response.covered !== "string" ||
            !response.signatures.every(signature => signature.state === "valid" && PGP.fp(signature.fingerprint))) return;
        verified.textContent = response.covered;
        signedTexts[index] = verified;
        if (run.compact && !cipherBlocks.length && !body.querySelector("img, video, audio, iframe, svg, canvas, object, embed, input, button") &&
            blocks.length <= 8 &&
            signedTexts.filter(Boolean).length === blocks.length) {
          for (const view of signedTexts) view.hidden = false;
          panel.classList.add("gmailpgp-compacted");
          if (!body.inert) {
            body.inert = true;
            run.inertAdded = true;
          }
        }

      }});
    }
    if (blocks.length <= 8 && outside.at(-1)) panel.append(outside.at(-1));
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
        removeRun(candidate, runs.get(candidate));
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
    for (const [ticket, source] of viewerTickets) {
      if (!prefs?.enabled || !viewerCurrent(source)) forgetViewer(ticket);
    }
    if (!prefs?.enabled) return;
    for (const change of records) {
      const target = change.target instanceof Element ? change.target : change.target.parentElement;
      if (!target || target.closest(".gmailpgp-result, .gmailpgp-compose")) continue;
      if (change.type === "attributes") {
        if (runs.has(target)) queue(target);
        if (["style", "class", "contenteditable"].includes(change.attributeName)) {
          queue(target.closest(BODY));
          continue;
        }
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
        for (const node of change.removedNodes) queue(panels.get(node));
        if (change.removedNodes.length && !queued) {
          const first = tracked.values().next().value;
          if (first) queue(first);
        }
      }
    }
  }).observe(document, {subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["email", "data-hovercard-id", "aria-expanded", "hidden", "class", "style", "contenteditable"]});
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
    if (area === "local" && ["language", "verify", "enabled", "compact", "presentation"].some(key => key in changes)) void refresh();
  });
  void refresh();
})();
