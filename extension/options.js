(async () => {
  const {api, call, fp, request, text, error, usablePart} = PGP;
  const $ = id => document.getElementById(id);
  const prefs = await PGP.settings();
  const labels = {
    general: ["General", "Allgemein"],
    compact: ["Show valid signed blocks in compact form", "Gültig signierte PGP-Blöcke kompakt darstellen"],
    autoPlain: ["Automatically convert supported rich-text drafts to plain text when signing",
      "Unterstützte formatierte Entwürfe beim Signieren automatisch in Klartext umwandeln"],
    emailSignatures: ["Email signatures", "E-Mail-Signaturen"],
    presentation: ["Open protected editor and viewer in", "Geschützten Editor und Nachrichtenbetrachter öffnen"],
    sidebar: ["Browser sidebar when supported", "In der Browser-Seitenleiste, sofern unterstützt"],
    separateTab: ["Separate browser tab", "In einem separaten Browser-Tab"],
    signatureHint: ["Signatures are stored locally in this browser. Turn off Gmail’s automatic signature to avoid duplicates.",
      "Signaturen werden lokal in diesem Browser gespeichert. Deaktiviere die automatische Gmail-Signatur, um doppelte Signaturen zu vermeiden."],
    signatureDefault: ["Default signature for accounts without their own", "Standardsignatur für Konten ohne eigene Signatur"],
    signatureAccount: ["Saved account signatures", "Gespeicherte Kontosignaturen"],
    signatureText: ["Personal signature for this account", "Persönliche Signatur für dieses Konto"],
    signatureDelete: ["Save with an empty personal signature to remove the account entry.", "Speichere mit leerer persönlicher Signatur, um den Kontoeintrag zu entfernen."],
    signatureNormal: ["Insert in emails without PGP", "In E-Mails ohne PGP einfügen"],
    signatureSigned: ["Insert in PGP-signed emails", "In PGP-signierten E-Mails einfügen"],
    signatureEncrypted: ["Personal signature for encrypted mail", "Persönliche Signatur bei verschlüsselten E-Mails"],
    signaturePublic: ["Append in clear text (unsigned)", "Signatur unverschlüsselt und unsigniert anhängen"],
    signaturePrivate: ["Encrypt the signature with the message", "Signatur mitverschlüsseln"],
    signatureNone: ["Do not insert a personal signature", "Keine persönliche Signatur einfügen"],
    signatureReplies: ["Also insert in replies and forwards", "Auch in Antworten und Weiterleitungen einfügen"],
    signatureSave: ["Save email signatures", "E-Mail-Signaturen speichern"],
    diagnosis: ["Connection and diagnostics", "Verbindung und Diagnose"],
    diagnosticsHint: ["Open Structural diagnostics in a draft when Gmail changes the inserted block. Share only the displayed categories and counts.",
      "Wenn Gmail den eingefügten Block ändert, öffne die Strukturdiagnose im Entwurf. Teile nur die angezeigten Kategorien und Zahlen."],
    publicImport: ["Import public keys", "Öffentliche Schlüssel importieren"],
    armor: ["Public key armor", "Öffentlicher Schlüsselblock"],
    file: ["Local ASC file", "Lokale ASC-Datei"],
    preview: ["Preview fingerprints", "Fingerabdrücke ansehen"],
    import: ["Confirm public key import", "Import öffentlicher Schlüssel bestätigen"],
    enabled: ["Enable GmailPGP", "GmailPGP aktivieren"],
    sign: ["Sign new outgoing messages by default", "Ausgehende Nachrichten standardmäßig signieren"],
    encrypt: ["Encrypt outgoing messages by default", "Ausgehende Nachrichten standardmäßig verschlüsseln"],
    ownKey: ["Own encryption key for an optional copy", "Eigener Verschlüsselungsschlüssel für eine optionale Kopie"],
    verify: ["Verify incoming signatures automatically", "Eingehende Signaturen automatisch prüfen"],
    remember: ["Remember the last protection selection", "Letzte Schutzauswahl merken"],
    language: ["Language", "Sprache"], auto: ["Automatic", "Automatisch"],
    key: ["Keys", "Schlüssel"],
    defaultKey: ["Default key for accounts without an assignment", "Standardschlüssel für Konten ohne Zuordnung"],
    account: ["Gmail account address", "Gmail-Kontoadresse"],
    accountKey: ["Key for this Gmail account", "Schlüssel für dieses Gmail-Konto"],
    publicExport: ["Export a public key", "Öffentlichen Schlüssel exportieren"],
    fingerprint: ["Full fingerprint", "Vollständiger Fingerabdruck"],
    export: ["Export", "Exportieren"],
    keyList: ["Public and private key metadata", "Metadaten öffentlicher und privater Schlüssel"],
    warning: ["Inline-PGP protects the body only. The subject, addresses, headers and attachments remain exposed. Enable signing only for the accounts and keys you intend to use.",
      "Inline-PGP schützt den Nachrichtentext. Betreff, Adressen, Header und Anhänge bleiben ungeschützt. Aktiviere das Signieren für die von dir vorgesehenen Konten und Schlüssel."],
    save: ["Save settings", "Einstellungen speichern"],
    connect: ["Test connection and refresh keys", "Verbindung testen und Schlüssel aktualisieren"],
  };
  const t = (en, de) => text($("language").value, en, de);
  const setStatus = value => { $("status").textContent = value; };
  const accounts = Object.assign(Object.create(null), prefs.accounts);
  let keys = [];
  let connected = false;
  function localize() {
    document.documentElement.lang = t("en", "de");
    $("extensionVersion").textContent = t("Extension", "Erweiterung") + " · " + api.runtime.getManifest().version;
    for (const element of document.querySelectorAll("[data-label]")) {
      element.textContent = t(...labels[element.dataset.label]);
    }
  }
  for (const name of ["enabled", "sign", "encrypt", "verify", "compact", "autoPlain", "remember"]) $(name).checked = prefs[name];
  $("language").value = prefs.language;
  $("presentation").value = prefs.presentation;
  localize();
  const algorithm = part => part.curve || ({1: "RSA", 22: "Ed25519"})[part.algorithm] || part.algorithm;
  const date = value => value ? new Date(Number(value) * 1000).toISOString().slice(0, 10) : "—";
  function add(select, value, label) {
    const option = new Option(label, value);
    select.add(option);
    return option;
  }
  let signatures = prefs.emailSignatures ?? PGP.defaults.emailSignatures;
  const signatureModes = ["normal", "signed", "replies"];
  const signatureAccount = $("signatureAccount");
  function listSignatureAccounts(selection = "") {
    signatureAccount.replaceChildren();
    add(signatureAccount, "", t("New account", "Neues Konto"));
    for (const address of Object.keys(signatures.byAccount).sort()) add(signatureAccount, address, address);
    signatureAccount.value = selection;
  }
  const signatureAddress = $("signatureAddress");
  const signatureText = $("signatureText");
  signatureAccount.addEventListener("change", () => {
    signatureAddress.value = signatureAccount.value;
    signatureText.value = signatures.byAccount[signatureAccount.value] ?? "";
  });
  signatureAddress.addEventListener("input", () => {
    const address = signatureAddress.value.trim().toLowerCase();
    signatureAccount.value = Object.hasOwn(signatures.byAccount, address) ? address : "";
    signatureText.value = signatures.byAccount[address] ?? "";
  });
  $("signatureDefault").value = signatures.fallback;
  for (const mode of signatureModes) $("signature-" + mode).checked = signatures[mode];
  $("signature-encrypted").value = PGP.encryptedSignatureMode(signatures);
  listSignatureAccounts();
  $("language").addEventListener("change", () => listSignatureAccounts(signatureAccount.value));
  $("emailSignatures").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("emailSignatures").querySelector("button");
    const address = signatureAddress.value.trim().toLowerCase();
    if (!address && signatureText.value.trim()) {
      $("signatureStatus").textContent = t("Enter the Gmail account address.", "Gib die Gmail-Kontoadresse ein.");
      return;
    }
    const byAccount = {...signatures.byAccount};
    if (address && signatureText.value.trim()) byAccount[address] = signatureText.value;
    else if (address) delete byAccount[address];
    const updated = {byAccount, fallback: $("signatureDefault").value, encryptedMode: $("signature-encrypted").value,
      ...Object.fromEntries(signatureModes.map(mode => [mode, $("signature-" + mode).checked]))};
    button.disabled = true;
    try {
      await call(api.storage.local, "set", {emailSignatures: updated});
      signatures = updated;
      listSignatureAccounts(address);
      $("signatureStatus").textContent = t("Email signatures saved.", "E-Mail-Signaturen gespeichert.");
    } catch {
      $("signatureStatus").textContent = error($("language").value);
    } finally {
      button.disabled = false;
    }
  });
  function fill(select, current, usage = "s") {
    const choices = new Set();
    select.replaceChildren();
    add(select, "", t("No assignment", "Keine Zuordnung"));
    for (const key of keys) {
      for (const part of [key, ...key.subkeys]) {
        if (usablePart(key, part, usage)) {
          choices.add(part.fingerprint);
          add(select, part.fingerprint, [key.uids[0]?.value, algorithm(part), part.fingerprint].filter(Boolean).join(" · "));
        }
      }
    }
    if (current && !choices.has(current)) add(select, current, t("Unavailable · ", "Nicht verfügbar · ") + current);
    select.value = current;
  }
  const account = () => $("account").value.trim().toLowerCase();
  const mappings = () => { $("mapping").textContent = Object.keys(accounts).sort().join(", "); };
  const refresh = async () => {
    $("connect").disabled = true;
    try {
      const status = await request({op: "get_status"});
      if (!status?.ok) throw new Error(status?.error ?? "host_unavailable");
      const [result, publicKeys] = await Promise.all([
        request({op: "list_secret_keys"}), request({op: "list_public_keys"}),
      ]);
      if (!result?.ok || !publicKeys?.ok) throw new Error(result?.error ?? publicKeys?.error);
      keys = result.keys;
      connected = true;
      fill($("signer"), $("signer").value);
      if (!$("signer").value && fp(result.default_signer) && [...$("signer").options].some(
        option => option.value === result.default_signer
      )) $("signer").value = result.default_signer;
      fill($("accountSigner"), $("accountSigner").value);
      fill($("ownKey"), $("ownKey").value, "e");
      const privateParts = new Set(keys.flatMap(key => [key, ...key.subkeys])
        .filter(part => part.available).map(part => part.fingerprint));
      $("keys").replaceChildren(...publicKeys.keys.flatMap(key => [key, ...key.subkeys].map(part => {
        const item = document.createElement("li");
        item.textContent = [key.uids.map(uid => uid.value).join(", "), part.fingerprint, algorithm(part),
          date(part.created), date(part.expires), part.usage, privateParts.has(part.fingerprint)
            ? t("private part available", "Privater Schlüsselteil verfügbar") : ""].filter(Boolean).join(" · ");
        return item;
      })));
      setStatus(t("Connected", "Verbunden") + " · GnuPG " + status.gpg + " · GmailPGP Host " + status.host);
    } catch (failure) {
      connected = false;
      setStatus(error($("language").value, failure.message));
    } finally {
      $("connect").disabled = false;
    }
  };
  $("account").addEventListener("input", () => { $("accountSigner").value = accounts[account()] ?? ""; });
  $("connect").addEventListener("click", refresh);
  $("language").addEventListener("change", localize);
  fill($("signer"), prefs.signer);
  fill($("accountSigner"), "");
  fill($("ownKey"), prefs.ownKey, "e");
  mappings();
  document.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    const update = Object.fromEntries(["enabled", "sign", "encrypt", "verify", "compact", "autoPlain", "remember"].map(name => [name, $(name).checked]));
    if (account()) {
      if ($("accountSigner").value) accounts[account()] = $("accountSigner").value;
      else delete accounts[account()];
    }
    update.language = $("language").value;
    update.presentation = $("presentation").value;
    if (update.remember && !prefs.remember) {
      update.lastSign = update.sign;
      update.lastEncrypt = update.encrypt;
    }
    update.ownKey = $("ownKey").value.trim().toUpperCase();
    if (update.ownKey && !fp(update.ownKey)) {
      setStatus(t("Enter a full encryption key fingerprint.", "Vollständigen Verschlüsselungsschlüssel-Fingerabdruck eingeben."));
      return;
    }
    update.signer = $("signer").value;
    update.accounts = {...accounts};
    if (update.enabled && update.sign && (!connected || (!update.signer && !Object.keys(accounts).length))) {
      setStatus(t("Connect to GnuPG and select a signing key first.", "Zuerst GnuPG verbinden und einen Signaturschlüssel auswählen."));
      return;
    }
    try {
      await call(api.storage.local, "set", update);
      mappings();
      setStatus(t("Settings saved.", "Einstellungen gespeichert."));
    } catch {
      setStatus(error(update.language));
    }
  });
  $("export").addEventListener("click", async event => {
    if (!event.isTrusted) return;
    $("publicKey").textContent = "";
    const fingerprint = $("publicFingerprint").value.trim().toUpperCase();
    if (!fp(fingerprint)) {
      setStatus(t("Enter a full fingerprint.", "Vollständigen Fingerabdruck eingeben."));
      return;
    }
    $("export").disabled = true;
    try {
      const result = await request({op: "export_public_key", fingerprint});
      if (!result?.ok) throw new Error(result?.error);
      $("publicKey").textContent = result.text;
    } catch (failure) {
      setStatus(error($("language").value, failure.message));
    } finally {
      $("export").disabled = false;
    }
  });
  let importText = null;
  let importRevision = 0;
  let importing = false;
  const importStatus = value => { $("importStatus").textContent = value; };
  const resetPreview = () => {
    importRevision++;
    importText = null;
    $("import").disabled = true;
    $("importKeys").replaceChildren();
    importStatus("");
  };
  $("importText").addEventListener("input", resetPreview);
  $("importFile").addEventListener("change", async () => {
    resetPreview();
    const revision = importRevision;
    const file = $("importFile").files[0];
    if (!file) return;
    if (file.size > 120_000) {
      importStatus(error($("language").value, "timeout_or_limit"));
      return;
    }
    try {
      const content = await file.text();
      if (revision === importRevision) $("importText").value = content;
    } catch {
      if (revision === importRevision) importStatus(error($("language").value, "invalid_public_key"));
    } finally {
      $("importFile").value = "";
    }
  });
  $("preview").addEventListener("click", async event => {
    if (!event.isTrusted || importing) return;
    resetPreview();
    const revision = importRevision;
    const input = $("importText").value;
    try {
      const result = await request({op: "preview_public_key", text: input});
      if (revision !== importRevision || input !== $("importText").value) return;
      if (!result?.ok || !result.keys?.length) throw new Error(result?.error);
      for (const key of result.keys) {
        const item = document.createElement("li");
        item.textContent = [key.fingerprint, ...key.uids.map(uid => uid.value),
          ...key.subkeys.map(part => part.fingerprint)].filter(Boolean).join(" · ");
        $("importKeys").append(item);
      }
      importText = input;
      $("import").disabled = false;
    } catch (failure) {
      if (revision === importRevision) importStatus(error($("language").value, failure.message));
    }
  });
  $("import").addEventListener("click", async event => {
    if (!event.isTrusted || importing || importText === null || importText !== $("importText").value) return;
    const input = importText;
    resetPreview();
    importing = true;
    $("importText").disabled = $("importFile").disabled = $("preview").disabled = true;
    try {
      const result = await request({op: "import_public_key", text: input});
      if (!result?.ok) throw new Error(result?.error);
      $("importText").value = "";
      importStatus(t("Public keys imported.", "Öffentliche Schlüssel importiert."));
      await refresh();
    } catch (failure) {
      importStatus(error($("language").value, failure.message));
    } finally {
      importing = false;
      $("importText").disabled = $("importFile").disabled = $("preview").disabled = false;
    }
  });
  await refresh();
})().catch(() => {
  document.getElementById("status").textContent = "GmailPGP: browser storage unavailable.";
});
