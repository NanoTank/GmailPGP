/* Shared isolated-world compatibility layer. */
globalThis.PGP = (() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const call = async (object, method, ...args) => globalThis.browser
    ? object[method](...args)
    : new Promise((resolve, reject) => object[method](...args, value => {
      if (api.runtime.lastError) reject(new Error("browser_error"));
      else resolve(value);
    }));
  const defaults = Object.freeze({enabled: false, sign: true, encrypt: false, ownKey: "", verify: true, compact: true, autoPlain: false, remember: false,
    lastSign: true, lastEncrypt: false, language: "auto", presentation: "sidebar", signer: "", accounts: {},
    emailSignatures: {byAccount: {}, fallback: "", normal: false, signed: false, encrypted: false, replies: false}});
  function signatureValue(prefs, account, reply) {
    const config = prefs.emailSignatures;
    if (!account || !config || (reply && config.replies !== true)) return "";
    const value = Object.hasOwn(config.byAccount ?? {}, account) ? config.byAccount[account] : config.fallback;
    return typeof value === "string" && value.trim() ? value.replace(/\r\n?/g, "\n") : "";
  }
  const emailSignature = (prefs, account, mode, reply) =>
    prefs.emailSignatures?.[mode] === true ? signatureValue(prefs, account, reply) : "";
  const encryptedSignatureMode = config => ["public", "encrypted", "none"].includes(config?.encryptedMode)
    ? config.encryptedMode : config?.encrypted === true ? "encrypted" : "none";
  const validPublicSignature = value => typeof value === "string" && value.length <= 16000 &&
    !/[\r\0]/.test(value) && !/(?:^|\n)-----\s*(?:BEGIN|END) PGP /i.test(value);
  const settings = async () => call(api.storage.local, "get", defaults);
  const request = async message => call(api.runtime, "sendMessage", message);
  const fp = value => typeof value === "string" && /^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(value);
  function contextAvailable() {
    try { return !!api.runtime.id; } catch { return false; }
  }
  function isGerman(language) {
    if (language !== "auto") return language === "de";
    try {
      return api.i18n.getUILanguage().toLowerCase().startsWith("de");
    } catch {
      return (globalThis.navigator?.language ?? "").toLowerCase().startsWith("de");
    }
  }
  const text = (language, en, de) => isGerman(language) ? de : en;
  const errorLabels = {
    session_expired: ["Protected session expired. Reopen it from Gmail.", "Geschützte Sitzung abgelaufen. Erneut aus Gmail öffnen."],
    host_unavailable: ["Could not connect to the Native Messaging Host. Check installation.", "Verbindung zum Native Messaging Host fehlgeschlagen. Prüfe die Installation."],
    draft_protection_unavailable: ["The encryption requirement could not be saved or removed. Sending is blocked.", "Die Verschlüsselungspflicht konnte nicht gespeichert oder aufgehoben werden. Der Versand ist blockiert."],
    draft_protection_required: ["This draft still requires encryption. Open the protected editor or explicitly turn off encryption.", "Für diesen Entwurf ist weiterhin Verschlüsselung erforderlich. Öffne den geschützten Editor oder hebe die Verschlüsselung ausdrücklich auf."],
    draft_format: ["Review this draft in Gmail plain-text mode before moving it.", "Prüfe diesen Entwurf im Gmail-Klartextmodus, bevor du ihn übernimmst."],
    draft_clear_failed: ["GmailPGP could not clear the original draft. Your text remains in the protected editor.", "GmailPGP konnte den ursprünglichen Entwurf nicht leeren. Dein Text bleibt im geschützten Editor."],
    draft_not_claimed: ["Move the original draft into the protected editor before encrypting.", "Übernimm den ursprünglichen Entwurf vor der Verschlüsselung in den geschützten Editor."],
    body_changed: ["The original Gmail draft changed before it could be moved.", "Der ursprüngliche Gmail-Entwurf wurde vor der Übernahme geändert."],
    public_signature_not_allowed: ["Public signatures are no longer enabled for encryption.", "Öffentliche Signaturen sind für verschlüsselte E-Mails nicht mehr aktiviert."],
    public_signature_changed: ["The text outside the ciphertext differs from the approved public signature.", "Der Text außerhalb des Chiffrats weicht von der freigegebenen öffentlichen Signatur ab."],
    extension_reloaded: ["GmailPGP was updated or unloaded. Reload Gmail before sending.", "GmailPGP wurde aktualisiert oder entladen. Lade Gmail vor dem Versand neu."],
    armor_insertion_failed: ["The ciphertext could not be written into the original draft.", "Das Chiffrat konnte nicht in den ursprünglichen Entwurf geschrieben werden."],
    ciphertext_changed: ["The Gmail body differs from the expected ciphertext.", "Der Gmail-Nachrichtentext weicht vom erwarteten Chiffrat ab."],
    ciphertext_format: ["Gmail added formatting to the ciphertext.", "Gmail hat das Chiffrat formatiert."],
    ciphertext_missing: ["No verified ciphertext is available in this draft.", "In diesem Entwurf liegt kein geprüftes Chiffrat vor."],
    empty_body_structure: ["The empty-looking Gmail draft contains unsupported markup.", "Der leer wirkende Gmail-Entwurf enthält nicht unterstützte Formatierung."],
    draft_detached: ["Gmail closed or detached the original draft.", "Gmail hat den ursprünglichen Entwurf geschlossen oder entfernt."],
    draft_ticket_missing: ["The original draft session is no longer available.", "Die Sitzung des ursprünglichen Entwurfs ist nicht mehr verfügbar."],
    draft_sent: ["The draft was already handed to Gmail for sending.", "Der Entwurf wurde bereits an Gmail zum Versand übergeben."],
    body_ambiguous: ["The Gmail message body is missing or ambiguous.", "Das Gmail-Textfeld fehlt oder ist nicht eindeutig."],
    send_ambiguous: ["The Gmail Send button is missing or ambiguous.", "Die Gmail-Schaltfläche Senden fehlt oder ist nicht eindeutig."],
    send_disabled: ["Gmail disabled the Send button.", "Gmail hat die Schaltfläche Senden deaktiviert."],
    account_changed: ["The Gmail account changed.", "Das Gmail-Konto hat sich geändert."],
    draft_changed: ["The Gmail draft identifier changed.", "Die Gmail-Entwurfszuordnung hat sich geändert."],
    sender_changed: ["The Gmail From field changed.", "Das Gmail-Absenderfeld hat sich geändert."],
    recipients_changed: ["The confirmed addresses or recipient fields changed.", "Die bestätigten Adressen oder Empfängerfelder haben sich geändert."],
    keys_changed: ["The OpenPGP key assignment changed.", "Die OpenPGP-Schlüsselzuordnung hat sich geändert."],
    protection_changed: ["The protection settings for this draft changed.", "Die Schutzeinstellungen für diesen Entwurf haben sich geändert."],
    recipient_invalid: ["One or more recipient chips are invalid or the recipient limit was exceeded.", "Mindestens ein Empfängerchip ist ungültig oder das Empfängerlimit wurde überschritten."],
    recipient_hidden: ["Show all confirmed Gmail recipients.", "Blende alle bestätigten Gmail-Empfänger ein."],
    recipient_unrecognized: ["A recipient appears in Gmail without a confirmed address chip.", "Gmail zeigt einen Empfänger ohne bestätigten Adresschip."],
    protected_open_failed: ["Could not open the protected editor. Try opening it again.", "Der geschützte Editor konnte nicht geöffnet werden. Versuche es erneut."],
    recipient_count_mismatch: ["The confirmed key count differs from the recipient count.", "Die Zahl der bestätigten Schlüssel weicht von der Empfängerzahl ab."],
    draft_unreachable: ["The original Gmail tab could not be reached.", "Der ursprüngliche Gmail-Tab war nicht erreichbar."],
    handoff_pending: ["Complete the transfer in the protected editor before sending.", "Schließe die Übernahme im geschützten Editor ab, bevor du sendest."],
    handoff_complete: ["The editor already transferred and verified this ciphertext.", "Der Editor hat dieses Chiffrat bereits übernommen und geprüft."],
    seal_request_invalid: ["The body or key selection is missing or exceeds the supported limits.", "Der Nachrichtentext oder die Schlüsselauswahl fehlt oder überschreitet die erlaubten Grenzen."],
    seal_in_progress: ["Encryption for this session is already running.", "Die Verschlüsselung für diese Sitzung läuft bereits."],
    busy: ["The local operation limit has been reached. Try again.", "Das Limit für lokale Vorgänge ist erreicht. Versuche es erneut."],
    attachment: ["Remove all attachments before opening the protected editor.", "Entferne alle Anhänge, bevor du den geschützten Editor öffnest."],
    gmail_signature: ["The draft may contain an automatic Gmail signature. Remove it and use a blank draft.", "Der Entwurf enthält möglicherweise eine automatische Gmail-Signatur. Entferne sie und verwende einen leeren Entwurf."],
    body_not_empty: ["The Gmail message body must be empty. Remove the text before opening the protected editor.", "Der Gmail-Nachrichtentext muss leer sein. Entferne den Text, bevor du den geschützten Editor öffnest."],
    unconfirmed: ["Confirm the typed recipient in Gmail before opening the protected editor.", "Bestätige den eingegebenen Empfänger in Gmail, bevor du den geschützten Editor öffnest."],
    no_recipient: ["Enter and confirm at least one recipient in Gmail.", "Trage mindestens einen Empfänger in Gmail ein und bestätige ihn."],
    recipient_fields: ["Show the Gmail recipient fields and check that all recipients are clearly identified.", "Blende die Gmail-Empfängerfelder ein und prüfe, ob alle Empfänger eindeutig erkennbar sind."],
    extension_connection_failed: ["The protected editor could not reach the browser extension.", "Der geschützte Editor konnte die Browser-Erweiterung nicht erreichen."],
    gmail_window_focus_failed: ["The original Gmail window could not be focused.", "Das ursprüngliche Gmail-Fenster konnte nicht in den Vordergrund geholt werden."],
    gmail_tab_activation_failed: ["Could not switch to the original Gmail tab. Retry the transfer from this editor.",
      "Wechsel zum ursprünglichen Gmail-Tab fehlgeschlagen. Wiederhole die Übernahme aus diesem Editor."],
    editor_close_failed: ["The ciphertext is ready in Gmail. The protected tab could not be closed.",
      "Das Chiffrat ist in Gmail bereit. Der geschützte Tab konnte nicht geschlossen werden."],
    host_security_update: ["Install Native Messaging Host 0.1.2 or newer for security-checked OpenPGP processing.",
      "Installiere Native Messaging Host 0.1.2 oder neuer für die sicherheitsgeprüfte OpenPGP-Verarbeitung."],
    gpg_security_update: ["GnuPG needs a security update. Install a supported package with the required fixes.",
      "GnuPG benötigt ein Sicherheitsupdate. Installiere ein unterstütztes Paket mit den erforderlichen Korrekturen."],
    gpg_unverified: ["The GnuPG executable or its security patches could not be verified.",
      "Das GnuPG-Programm oder seine Sicherheitskorrekturen konnten nicht verifiziert werden."],
    gpg_missing: ["GnuPG unavailable.", "GnuPG nicht verfügbar."],
    gpg_version: ["GnuPG 2.4 or newer is required.", "GnuPG ab 2.4 ist erforderlich."],
    timeout_or_limit: ["Operation timed out or exceeded a size limit.", "Zeit- oder Größenlimit überschritten."],
    unsuitable_key: ["The selected key is unsuitable or unavailable.", "Der ausgewählte Schlüssel ist ungeeignet oder fehlt."],
    already_protected: ["This draft already contains OpenPGP armor.", "Der Entwurf enthält bereits OpenPGP-Daten."],
    missing_key: ["Public key not found.", "Öffentlicher Schlüssel fehlt."],
    missing_secret_key: ["No usable private key, or Pinentry was cancelled.", "Kein geeigneter privater Schlüssel oder Pinentry wurde abgebrochen."],
    integrity_failed: ["Message integrity failed. Plaintext discarded.", "Integritätsprüfung fehlgeschlagen. Klartext verworfen."],
    decryption_failed: ["Decryption failed. Check Pinentry, message integrity and available keys.", "Entschlüsselung fehlgeschlagen. Pinentry, Nachrichtenintegrität und verfügbare Schlüssel prüfen."],
    invalid_public_key: ["Use a complete OpenPGP public key block.", "Einen vollständigen öffentlichen OpenPGP-Schlüsselblock verwenden."],
    import_failed: ["GnuPG could not complete the key import.", "GnuPG konnte den Schlüsselimport nicht abschließen."],
    invalid_armor: ["Incomplete or invalid OpenPGP armor.", "Unvollständiger oder ungültiger OpenPGP-Block."],
    operation_failed: ["GnuPG failed or Pinentry was cancelled.", "GnuPG ist fehlgeschlagen oder Pinentry wurde abgebrochen."],
  };
  const error = (language, code) => text(language, ...(Object.hasOwn(errorLabels, code) ? errorLabels[code] :
    ["GmailPGP could not complete the operation.", "GmailPGP konnte den Vorgang nicht abschließen."]));
  function encryptionDiagnostic(language, phase, code) {
    const phases = {
      prepare: ["Open protected editor", "Geschützten Editor öffnen"],
      claim: ["Move Gmail draft", "Gmail-Entwurf übernehmen"],
      validate: ["Validate Gmail draft before encryption", "Gmail-Entwurf vor der Verschlüsselung prüfen"],
      crypto: ["Local GnuPG encryption", "Lokale Verschlüsselung mit GnuPG"],
      insert: ["Transfer ciphertext", "Chiffrat übernehmen"],
      verify: ["Verify transferred ciphertext", "Übernommenes Chiffrat prüfen"],
      return: ["Return to Gmail", "Zu Gmail zurückkehren"],
      send: ["Authorize manual send", "Manuellen Versand freigeben"],
      close: ["Close protected editor", "Geschützten Editor schließen"],
    };
    const knownPhase = Object.hasOwn(phases, phase) ? phase : "validate";
    const safeCode = typeof code === "string" && Object.hasOwn(errorLabels, code) ? code : "operation_failed";
    return text(language, ...phases[knownPhase]) + " [" + knownPhase + "/" + safeCode + "] " + error(language, safeCode);
  }
  const uidEmail = value => {
    const match = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value);
    return (match?.[1] ?? (/^[^<>\s]+@[^<>\s]+$/.test(value) ? value : "")).toLowerCase();
  };
  const usablePart = (key, part, usage) => [key, part].every(item =>
    !["r", "e", "d", "i"].includes(item.validity) && !item.usage.includes("D") &&
    (!item.expires || Number(item.expires) > Date.now() / 1000)) &&
    fp(part.fingerprint) && part.available && part.usage.includes(usage);
  function signatureDetails(signature, t) {
    const time = Number(signature.timestamp) * 1000;
    const date = Number.isFinite(time) && time >= 0 && time <= 8.64e15 ? new Date(time).toISOString() : "";
    const algorithm = ({ed25519: "Ed25519", ed448: "Ed448"})[signature.curve] || ({1: "RSA", 3: "RSA", 17: "DSA", 19: "ECDSA", 22: "EdDSA", 27: "Ed25519", 28: "Ed448"})[signature.algorithm] || signature.algorithm;
    const trust = {
      ultimate: ["Ultimate", "Uneingeschränkt"], fully: ["Full", "Vollständig"],
      marginal: ["Marginal", "Teilweise"], never: ["Never", "Niemals"],
      undefined: ["Undefined", "Undefiniert"], unknown: ["Unknown", "Unbekannt"],
    };
    return [
      [t("Fingerprint", "Fingerabdruck"), signature.fingerprint],
      [t("Signature time", "Signaturzeitpunkt"), date],
      [t("Algorithm", "Algorithmus"), algorithm],
      [t("Local GnuPG trust", "Lokales GnuPG-Vertrauen"), t(...(trust[signature.trust] ?? trust.unknown))],
    ].filter(([, value]) => value).map(([label, value]) => label + " · " + value).join("\n");
  }
  return {uidEmail, usablePart, signatureDetails, api, call, settings, request, fp, text, error, defaults, emailSignature, signatureValue, encryptedSignatureMode, validPublicSignature, contextAvailable, encryptionDiagnostic};
})();
