/* Shared isolated-world compatibility layer. */
globalThis.PGP = (() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const call = (object, method, ...args) => globalThis.browser
    ? object[method](...args)
    : new Promise((resolve, reject) => object[method](...args, value => {
      if (api.runtime.lastError) reject(new Error("browser_error"));
      else resolve(value);
    }));
  const defaults = Object.freeze({enabled: false, sign: true, encrypt: false, ownKey: "", verify: true, remember: false,
    lastSign: true, lastEncrypt: false, language: "auto", signer: "", accounts: {}});
  const settings = () => call(api.storage.local, "get", defaults);
  const request = message => call(api.runtime, "sendMessage", message);
  const fp = value => typeof value === "string" && /^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(value);
  const isGerman = language => language === "de" ||
    (language === "auto" && api.i18n.getUILanguage().toLowerCase().startsWith("de"));
  const text = (language, en, de) => isGerman(language) ? de : en;
  const error = (language, code) => {
    const labels = {
      host_unavailable: ["Native host unavailable. Check installation.", "Native Host nicht erreichbar. Installation prüfen."],
      gpg_missing: ["GnuPG unavailable.", "GnuPG nicht verfügbar."],
      gpg_version: ["GnuPG 2.4 or newer is required.", "GnuPG ab 2.4 ist erforderlich."],
      timeout_or_limit: ["Operation timed out or exceeded a size limit.", "Zeit- oder Größenlimit überschritten."],
      unsuitable_key: ["The selected key is unsuitable or unavailable.", "Der ausgewählte Schlüssel ist ungeeignet oder fehlt."],
      already_protected: ["This draft already contains OpenPGP armor.", "Der Entwurf enthält bereits OpenPGP-Daten."],
      missing_key: ["Public key not found.", "Öffentlicher Schlüssel fehlt."],
      missing_secret_key: ["No usable private key, or Pinentry was cancelled.", "Kein geeigneter privater Schlüssel oder Pinentry wurde abgebrochen."],
      integrity_failed: ["Message integrity failed. Plaintext discarded.", "Integritätsprüfung fehlgeschlagen. Klartext verworfen."],
      decryption_failed: ["Decryption failed. Check Pinentry, message integrity and available keys.", "Entschlüsselung fehlgeschlagen. Pinentry, Nachrichtenintegrität und verfügbare Schlüssel prüfen."],
      invalid_armor: ["Incomplete or invalid OpenPGP armor.", "Unvollständiger oder ungültiger OpenPGP-Block."],
      operation_failed: ["GnuPG failed or Pinentry was cancelled.", "GnuPG ist fehlgeschlagen oder Pinentry wurde abgebrochen."],
    };
    return text(language, ...(labels[code] ?? ["GmailPGP could not complete the operation.", "GmailPGP konnte den Vorgang nicht abschließen."]));
  };
  return {api, call, settings, request, fp, text, error, defaults};
})();
