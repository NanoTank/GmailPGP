(async () => {
  const {text, error, uidEmail, usablePart} = PGP;
  const panelToken = location.hash.split(":")[1];
  const request = message => PGP.request(panelToken ? {...message, panelToken} : message);
  const $ = id => document.getElementById(id);
  const form = document.querySelector("form");
  const editor = document.body.dataset.mode === "editor";
  const set = (id, value) => { $(id).textContent = value; };
  const ready = await request({op: "initialize"}).catch(() => null);
  const language = ready?.data?.language ?? "auto";
  const t = (en, de) => text(language, en, de);
  const verify = !editor && ready?.data?.verify === true;
  document.documentElement.lang = t("en", "de");
  set("heading", editor ? t("GmailPGP protected editor", "GmailPGP geschützter Editor") :
    verify ? t("GmailPGP signature verification", "GmailPGP Signaturprüfung") :
      t("GmailPGP decrypted message", "GmailPGP entschlüsselte Nachricht"));
  if (!ready?.ok) {
    set("status", t("This session expired. Reopen it from Gmail.", "Diese Sitzung ist abgelaufen. Erneut aus Gmail öffnen."));
    return;
  }
  const session = ready.data;
  const choices = [];
  let completed = false;
  let claimed = false;
  let working = false;
  if (editor) {
    set("privacy", t("Only the encrypted body goes to Gmail. Subject, addressing and other metadata remain visible. Gmail attachments are unencrypted and blocked when detected.",
      "Nur der verschlüsselte Nachrichtentext geht an Gmail. Betreff, Adressen und weitere Metadaten bleiben sichtbar. Gmail-Anhänge sind unverschlüsselt und werden blockiert, wenn sie erkannt werden."));
    const body = $("body");
    const publicText = $("public-signature");
    body.value = session.initialText ?? "";
    publicText.value = session.publicSignature ?? "";
    body.setSelectionRange(0, 0);
    set("label", t("Private plain text", "Vertraulicher Klartext"));
    set("confirm-label", t("I checked each full fingerprint independently and confirmed that the Gmail draft has no attachments.",
      "Ich habe jeden vollständigen Fingerabdruck unabhängig geprüft und bestätigt, dass der Gmail-Entwurf keine Anhänge hat."));
    set("submit", t("Encrypt and transfer", "Verschlüsseln und übernehmen"));
    set("claim", t("Retry draft transfer", "Entwurfsübernahme wiederholen"));
    set("cancel", t("Discard and close", "Verwerfen und schließen"));
    if (session.publicAllowed) {
      $("public-controls").hidden = false;
      set("public-hint", t("Gmail and recipients can read the public signature. OpenPGP neither encrypts nor signs it. Review which text belongs in each field.",
        "Gmail und Empfänger können die öffentliche Signatur lesen. Sie ist weder verschlüsselt noch signiert. Prüfe, welcher Text in welches Feld gehört."));
      set("public-label", t("Public signature", "Öffentliche Signatur"));
      set("make-public", t("Move selected text to the public signature", "Markierten Text in die öffentliche Signatur verschieben"));
      set("make-private", t("Move the public signature back to the private text", "Öffentliche Signatur in den vertraulichen Text zurückverschieben"));
      $("make-public").addEventListener("click", event => {
        if (!event.isTrusted || working || completed) return;
        const {selectionStart, selectionEnd} = body;
        const selected = body.value.slice(selectionStart, selectionEnd);
        const replacement = publicText.value ? publicText.value + "\n" + selected : selected;
        if (!selected.trim() || !PGP.validPublicSignature(replacement)) return;
        if (!window.confirm(t("Publish the selected text outside the PGP block?", "Den markierten Text außerhalb des PGP-Blocks veröffentlichen?"))) return;
        publicText.value = replacement;
        body.setRangeText("", selectionStart, selectionEnd, "start");
      });
      $("make-private").addEventListener("click", event => {
        if (!event.isTrusted || working || completed || !publicText.value) return;
        body.value += (body.value ? "\n\n" : "") + publicText.value;
        publicText.value = "";
      });
    }
    const claim = async () => {
      $("claim").disabled = true;
      const response = await request({op: "claim_editor"}).catch(() => null);
      claimed = !!response?.ok;
      $("claim").hidden = claimed;
      $("claim").disabled = false;
      if (!claimed) set("status", PGP.encryptionDiagnostic(language, response?.phase ?? "claim",
        response?.error ?? "extension_connection_failed"));
      else set("status", "");
    };
    $("claim").addEventListener("click", event => {
      if (event.isTrusted) void claim().then(() => { $("submit").disabled = !claimed || choices.length === 0; });
    });
    $("cancel").addEventListener("click", async event => {
      if (!event.isTrusted || working || !window.confirm(t(
        "Discard the text in this protected editor and close it? It will not be restored to Gmail.",
        "Den Text in diesem geschützten Editor verwerfen und den Tab schließen? Der Text wird nicht in Gmail wiederhergestellt."))) return;
      const response = await request({op: "cancel_editor"}).catch(() => null);
      if (!response?.ok) set("status", PGP.encryptionDiagnostic(language, "close", response?.error ?? "editor_close_failed"));
    });
    // Show and populate the editor before authorizing removal from Gmail.
    form.hidden = false;
    if (session.ownKey) set("ownKey", t("Additional key for your copy", "Zusätzlicher Schlüssel für deine Kopie") + " · " + session.ownKey);
    const response = await request({op: "list_public_keys"}).catch(() => null);
    if (!response?.ok) {
      set("status", PGP.encryptionDiagnostic(language, "crypto", response?.error ?? "host_unavailable"));
      return;
    }
    const candidates = response.keys.flatMap(key => [key, ...key.subkeys]
      .filter(part => usablePart(key, part, "e")).map(part => ({key, part})));
    for (const address of session.recipients) {
      const label = document.createElement("label");
      label.textContent = address;
      const select = document.createElement("select");
      select.required = true;
      select.add(new Option(t("Select confirmed fingerprint", "Bestätigten Fingerabdruck auswählen"), ""));
      const ranked = candidates.map(({key, part}) => {
        const matching = key.uids.filter(uid => uidEmail(uid.value) === address);
        const trusted = (matching.length ? matching : key.uids).some(uid => ["f", "u"].includes(uid.validity));
        return {key, part, matching, trusted, rank: (matching.length ? 2 : 0) + Number(trusted)};
      }).sort((a, b) => b.rank - a.rank);
      for (const {key, part, matching, trusted} of ranked) {
        const trust = trusted ? t("local trust", "lokales Vertrauen") : t("unverified identity", "ungeprüfte Identität");
        const match = matching.length ? t("address match", "passende Adresse") + " · " : "";
        select.add(new Option(match + [part.fingerprint, trust, key.uids.map(uid => uid.value).join(", ")]
          .filter(Boolean).join(" · "), part.fingerprint));
      }
      label.append(select);
      $("recipients").append(label);
      choices.push(select);
    }
    await claim();
    $("submit").disabled = !claimed;
    for (const control of choices) control.addEventListener("change", () => { $("confirmed").checked = false; });
  } else {
    set("submit", verify ? t("Verify locally", "Lokal prüfen") : t("Decrypt locally", "Lokal entschlüsseln"));
  }
  form.hidden = false;
  async function operate() {
    if ($("submit").disabled || (editor && !completed && !$("confirmed").checked)) return;
    $("submit").disabled = true;
    working = true;
    if (editor) {
      $("body").readOnly = true;
      $("confirmed").disabled = true;
      for (const select of choices) select.disabled = true;
    }
    set("status", t("Working locally. Check Pinentry if prompted.", "Lokale Verarbeitung läuft. Bei einer Abfrage Pinentry beachten."));
    try {
      const response = await request(completed ? {op: "close_editor"} : editor
        ? {op: "seal", tab: session.tab, fingerprints: choices.map(select => select.value), text: $("body").value,
          publicSignature: $("public-signature").value}
        : {op: verify ? "verify" : "decrypt", text: session.text});
      if (!response?.ok) {
        if (response?.error === "editor_close_failed") {
          completed = true;
          set("submit", t("Close protected editor", "Geschützten Editor schließen"));
        }
        set("status", editor ? PGP.encryptionDiagnostic(language, response?.phase, response?.error) :
          error(language, response?.error));
        return;
      }
      form.hidden = true;
      if (editor) {
        $("body").value = "";
        set("status", t("Encryption complete. Return to the draft and click Send.", "Verschlüsselung abgeschlossen. Zum Entwurf zurückkehren und auf Senden klicken."));
      } else {
        const fullyVerified = verify && response.signatures.length &&
          response.signatures.every(signature => signature.state === "valid" && PGP.fp(signature.fingerprint)) && typeof response.covered === "string";
        set("body", verify ? (fullyVerified ? response.covered : session.text) : response.text);
        if (response.signatures.length) {
          const details = document.createElement("details");
          const summary = document.createElement("summary");
          summary.textContent = t("Original and signature details", "Original und Signaturdetails");
          details.append(summary);
          if (verify) {
            const original = document.createElement("pre");
            original.textContent = session.text;
            details.append(original);
          }
          for (const signature of response.signatures) {
            const metadata = document.createElement("pre");
            const address = session.address?.toLowerCase();
            const match = signature.uids?.some(uid => uidEmail(uid.value) === address);
            const identity = signature.state !== "valid" || !address ? t("Sender match unavailable.", "Absenderabgleich nicht verfügbar.") :
              match ? t("Sender address appears in the signing key.", "Die Absenderadresse steht im Signaturschlüssel.") :
                t("Sender address does not match the signing key.", "Die Absenderadresse stimmt nicht mit dem Signaturschlüssel überein.");
            metadata.textContent = PGP.signatureDetails(signature, t) + "\n" + identity;
            details.append(metadata);
          }
          $("body").after(details);
        }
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
            signature.fingerprint].filter(Boolean).join(" · ")).join(" / ")
          : t("Decrypted. No signature found.", "Entschlüsselt. Keine Signatur gefunden."));
      }
    } catch {
      set("status", editor ? PGP.encryptionDiagnostic(language, "validate", "extension_connection_failed") :
        error(language, "host_unavailable"));
    } finally {
      working = false;
      $("submit").disabled = editor && !claimed;
      if (editor && !completed) {
        $("body").readOnly = false;
        $("confirmed").disabled = false;
        for (const select of choices) select.disabled = false;
      }
    }
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (event.isTrusted) void operate();
  });
  if (panelToken && !editor && !verify) void operate();

  const clean = () => {
    if (editor) {
      $("body").value = "";
      $("public-signature").value = "";
    }
    else $("body").textContent = "";
    form.hidden = true;
  };
  window.addEventListener("pagehide", clean);
})().catch(() => {
  document.getElementById("status").textContent = "GmailPGP: browser connection unavailable.";
});
