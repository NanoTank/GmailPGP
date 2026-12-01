(async () => {
  const {request, text, error, fp} = PGP;
  const $ = id => document.getElementById(id);
  const form = document.querySelector("form");
  const editor = document.body.dataset.mode === "editor";
  const set = (id, value) => { $(id).textContent = value; };
  const ready = await request({op: "initialize"}).catch(() => null);
  const language = ready?.data?.language ?? "auto";
  const t = (en, de) => text(language, en, de);
  document.documentElement.lang = t("en", "de");
  set("heading", editor ? t("GmailPGP protected editor", "GmailPGP geschützter Editor") :
    t("GmailPGP decrypted message", "GmailPGP entschlüsselte Nachricht"));
  if (!ready?.ok) {
    set("status", t("This session expired. Reopen it from Gmail.", "Diese Sitzung ist abgelaufen. Erneut aus Gmail öffnen."));
    return;
  }
  const session = ready.data;
  const choices = [];
  if (editor) {
    set("privacy", t("Only the encrypted body goes to Gmail. Subject, addressing and other metadata remain visible. Gmail attachments are unencrypted and blocked when detected.",
      "Nur der verschlüsselte Nachrichtentext geht an Gmail. Betreff, Adressen und weitere Metadaten bleiben sichtbar. Gmail-Anhänge sind unverschlüsselt und werden blockiert, wenn sie erkannt werden."));
    set("label", t("Private plain text", "Vertraulicher Klartext"));
    set("confirm-label", t("I checked each full fingerprint independently and confirmed that the Gmail draft has no attachments.",
      "Ich habe jeden vollständigen Fingerabdruck unabhängig geprüft und bestätigt, dass der Gmail-Entwurf keine Anhänge hat."));
    set("submit", t("Encrypt for this draft", "Für diesen Entwurf verschlüsseln"));
    if (session.ownKey) set("ownKey", t("Additional key for your copy", "Zusätzlicher Schlüssel für deine Kopie") + " · " + session.ownKey);
    const response = await request({op: "list_public_keys"}).catch(() => null);
    if (!response?.ok) {
      set("status", error(language, response?.error ?? "host_unavailable"));
      return;
    }
    for (const address of session.recipients) {
      const label = document.createElement("label");
      label.textContent = address;
      const select = document.createElement("select");
      select.required = true;
      select.add(new Option(t("Select confirmed fingerprint", "Bestätigten Fingerabdruck auswählen"), ""));
      for (const key of response.keys) {
        if (["r", "e", "d", "i"].includes(key.validity) || key.usage.includes("D")) continue;
        for (const part of [key, ...key.subkeys]) {
          if (!fp(part.fingerprint) || !part.usage.includes("e") || part.usage.includes("D") ||
              ["r", "e", "d", "i"].includes(part.validity) || (part.expires && Number(part.expires) <= Date.now() / 1000)) continue;
          select.add(new Option([part.fingerprint, key.uids.map(uid => uid.value).join(", ")].join(" · "), part.fingerprint));
        }
      }
      label.append(select);
      $("recipients").append(label);
      choices.push(select);
    }
    for (const control of choices) control.addEventListener("change", () => { $("confirmed").checked = false; });
  } else {
    set("submit", t("Decrypt locally", "Lokal entschlüsseln"));
  }
  form.hidden = false;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!event.isTrusted || $("submit").disabled) return;
    $("submit").disabled = true;
    set("status", t("Working locally. Check Pinentry if prompted.", "Lokale Verarbeitung läuft. Bei einer Abfrage Pinentry beachten."));
    try {
      const response = await request(editor
        ? {op: "seal", tab: session.tab, fingerprints: choices.map(select => select.value), text: $("body").value}
        : {op: "decrypt", text: session.text});
      if (!response?.ok) {
        set("status", response?.error === "compose_changed"
          ? t("Gmail draft changed. Reopen the protected editor from Gmail.", "Gmail-Entwurf geändert. Geschützten Editor erneut aus Gmail öffnen.")
          : error(language, response?.error));
        return;
      }
      form.hidden = true;
      if (editor) {
        $("body").value = "";
        set("status", t("Encryption complete. Return to the draft and click Send.", "Verschlüsselung abgeschlossen. Zum Entwurf zurückkehren und auf Senden klicken."));
      } else {
        set("body", response.text);
        const states = {
          valid: ["Valid cryptographic signature", "Kryptografisch gültige Signatur"],
          revoked_key: ["Signing key revoked", "Signaturschlüssel widerrufen"],
          expired_key: ["Signing key expired", "Signaturschlüssel abgelaufen"],
          expired_signature: ["Signature expired", "Signatur abgelaufen"],
          bad_signature: ["Invalid signature", "Ungültige Signatur"],
          missing_key: ["Public key missing", "Öffentlicher Schlüssel fehlt"],
          verify_error: ["Verification error", "Prüffehler"],
        };
        set("status", response.signatures.length
          ? response.signatures.map(signature => [t(...(states[signature.state] ?? states.verify_error)),
            signature.fingerprint].filter(Boolean).join(" · ")).join(" / ") +
            " · " + t("Sender identity was not checked.", "Absenderidentität wurde nicht geprüft.")
          : t("Decrypted. No signature found.", "Entschlüsselt. Keine Signatur gefunden."));
      }
    } catch {
      set("status", error(language, "host_unavailable"));
    } finally {
      $("submit").disabled = false;
    }
  });
  const clean = () => {
    if (editor) $("body").value = "";
    else $("body").textContent = "";
    form.hidden = true;
  };
  window.addEventListener("pagehide", clean);
})().catch(() => {
  document.getElementById("status").textContent = "GmailPGP: browser connection unavailable.";
});
