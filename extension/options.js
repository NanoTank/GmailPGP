(async () => {
  const {api, call, fp, request, text, error} = PGP;
  const $ = id => document.getElementById(id);
  const prefs = await PGP.settings();
  const labels = {
    enabled: ["Enable GmailPGP", "GmailPGP aktivieren"],
    sign: ["Sign new outgoing messages by default", "Ausgehende Nachrichten standardmäßig signieren"],
    encrypt: ["Encrypt outgoing messages by default", "Ausgehende Nachrichten standardmäßig verschlüsseln"],
    ownKey: ["Optional own encryption key fingerprint", "Optionaler Fingerabdruck des eigenen Verschlüsselungsschlüssels"],
    verify: ["Verify incoming signatures automatically", "Eingehende Signaturen automatisch prüfen"],
    remember: ["Remember the last protection selection", "Letzte Schutzauswahl merken"],
    language: ["Language", "Sprache"], auto: ["Automatic", "Automatisch"],
    key: ["Signing keys", "Signaturschlüssel"],
    defaultKey: ["Default key for accounts without an assignment", "Standardschlüssel für Konten ohne Zuordnung"],
    account: ["Gmail account address", "Gmail-Kontoadresse"],
    accountKey: ["Key for this Gmail account", "Schlüssel für dieses Gmail-Konto"],
    publicExport: ["Export a public key", "Öffentlichen Schlüssel exportieren"],
    fingerprint: ["Full fingerprint", "Vollständiger Fingerabdruck"],
    export: ["Export", "Exportieren"],
    keyList: ["Secret key metadata", "Metadaten privater Schlüssel"],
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
    for (const element of document.querySelectorAll("[data-label]")) {
      element.textContent = t(...labels[element.dataset.label]);
    }
  }
  for (const name of ["enabled", "sign", "encrypt", "verify", "remember"]) $(name).checked = prefs[name];
  $("language").value = prefs.language;
  $("ownKey").value = prefs.ownKey;
  localize();
  const algorithm = part => part.curve || ({1: "RSA", 22: "Ed25519"})[part.algorithm] || part.algorithm;
  const date = value => value ? new Date(Number(value) * 1000).toISOString().slice(0, 10) : "—";
  function add(select, value, label) {
    const option = new Option(label, value);
    select.add(option);
    return option;
  }
  function fill(select, current) {
    const choices = new Set();
    select.replaceChildren();
    add(select, "", t("No assignment", "Keine Zuordnung"));
    for (const key of keys) {
      for (const part of [key, ...key.subkeys]) {
        if (fp(part.fingerprint) && part.available && part.usage.includes("s") &&
            !part.usage.includes("D") && !["r", "e", "d", "i"].includes(key.validity) &&
            !["r", "e", "d", "i"].includes(part.validity) &&
            (!part.expires || Number(part.expires) > Date.now() / 1000)) {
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
      const result = await request({op: "list_secret_keys"});
      if (!result?.ok) throw new Error(result?.error);
      keys = result.keys;
      connected = true;
      fill($("signer"), $("signer").value);
      if (!$("signer").value && fp(result.default_signer) && [...$("signer").options].some(
        option => option.value === result.default_signer
      )) $("signer").value = result.default_signer;
      fill($("accountSigner"), $("accountSigner").value);
      $("keys").replaceChildren(...keys.flatMap(key => [key, ...key.subkeys].map(part => {
        const item = document.createElement("li");
        item.textContent = [key.uids.map(uid => uid.value).join(", "), part.fingerprint, algorithm(part),
          date(part.created), date(part.expires), part.usage].join(" · ");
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
  mappings();
  document.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    const update = Object.fromEntries(["enabled", "sign", "encrypt", "verify", "remember"].map(name => [name, $(name).checked]));
    if (account()) {
      if ($("accountSigner").value) accounts[account()] = $("accountSigner").value;
      else delete accounts[account()];
    }
    update.language = $("language").value;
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
  await refresh();
})().catch(() => {
  document.getElementById("status").textContent = "GmailPGP: browser storage unavailable.";
});
