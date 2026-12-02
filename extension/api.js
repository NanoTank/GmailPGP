/* Shared isolated-world compatibility layer. */
globalThis.PGP = (() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const call = (object, method, ...args) => globalThis.browser
    ? object[method](...args)
    : new Promise((resolve, reject) => object[method](...args, value => {
      if (api.runtime.lastError) reject(new Error("browser_error"));
      else resolve(value);
    }));
  const defaults = Object.freeze({enabled: false, sign: true, encrypt: false, ownKey: "", verify: true, compact: true, autoPlain: false, remember: false,
    lastSign: true, lastEncrypt: false, language: "auto", signer: "", accounts: {},
    emailSignatures: {byAccount: {}, fallback: "", normal: false, signed: false, encrypted: false, replies: false}});
  function emailSignature(prefs, account, mode, reply) {
    const config = prefs.emailSignatures;
    if (!account || !config || config[mode] !== true || (reply && config.replies !== true)) return "";
    const value = Object.hasOwn(config.byAccount ?? {}, account) ? config.byAccount[account] : config.fallback;
    return typeof value === "string" && value.trim() ? value.replace(/\r\n?/g, "\n") : "";
  }
  const settings = () => call(api.storage.local, "get", defaults);
  const request = message => call(api.runtime, "sendMessage", message);
  const fp = value => typeof value === "string" && /^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(value);
  const isGerman = language => language === "de" ||
    (language === "auto" && api.i18n.getUILanguage().toLowerCase().startsWith("de"));
  const text = (language, en, de) => isGerman(language) ? de : en;
  const error = (language, code) => {
    const labels = {
      session_expired: ["Protected session expired. Reopen it from Gmail.", "Geschützte Sitzung abgelaufen. Erneut aus Gmail öffnen."],
      host_unavailable: ["Could not connect to the Native Messaging Host. Check installation.", "Verbindung zum Native Messaging Host fehlgeschlagen. Prüfe die Installation."],
      compose_changed: ["The original Gmail draft changed or closed. Open a protected editor from the correct draft.",
        "Der ursprüngliche Gmail-Entwurf wurde geändert oder geschlossen. Öffne den geschützten Editor aus dem richtigen Entwurf."],
      armor_insertion_failed: ["GmailPGP could not insert and verify the ciphertext in the original Gmail draft.",
        "GmailPGP konnte das Chiffrat im ursprünglichen Gmail-Entwurf nicht einfügen und prüfen."],
      gmail_tab_activation_failed: ["Could not switch to the original Gmail tab. Retry the transfer from this editor.",
        "Wechsel zum ursprünglichen Gmail-Tab fehlgeschlagen. Wiederhole die Übernahme aus diesem Editor."],
      editor_close_failed: ["The ciphertext is ready in Gmail. The protected tab could not be closed.",
        "Das Chiffrat ist in Gmail bereit. Der geschützte Tab konnte nicht geschlossen werden."],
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
    return text(language, ...(labels[code] ?? ["GmailPGP could not complete the operation.", "GmailPGP konnte den Vorgang nicht abschließen."]));
  };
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
  return {uidEmail, usablePart, signatureDetails, api, call, settings, request, fp, text, error, defaults, emailSignature};
})();
