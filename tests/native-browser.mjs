import assert from "node:assert/strict";
import {once} from "node:events";
import {spawnSync} from "node:child_process";
import {mkdtemp, mkdir, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const project = fileURLToPath(new URL("../", import.meta.url));
const working = await mkdtemp(join(tmpdir(), "gmailpgp-native-"));
const keys = join(working, "keys");
const publicSource = join(working, "export-keys");
const config = join(working, "config");
const extensions = join(working, "extension");
const env = {...process.env, GNUPGHOME: keys, XDG_CONFIG_HOME: config,
  CHROME_CONFIG_HOME: config, XDG_DATA_HOME: join(working, "data")};

function command(program, args) {
  const result = spawnSync(program, args, {cwd: project, env, encoding: "utf8", timeout: 20_000});
  assert.equal(result.status, 0, program + " failed in the isolated native browser test");
  return result.stdout;
}

let context;
try {
  await mkdir(keys, {mode: 0o700});
  await mkdir(publicSource, {mode: 0o700});
  command("python3", ["scripts/build.py", extensions]);
  command("bash", ["scripts/install.sh", "--browser", "chromium"]);
  const generate = ["--homedir", publicSource, "--no-options", "--batch"];
  const uid = "fixture@example.invalid";
  command("gpg", [...generate, "--pinentry-mode", "loopback", "--passphrase", "",
    "--quick-generate-key", uid, "ed25519", "sign", "0"]);
  const armor = command("gpg", [...generate, "--armor", "--export", uid]);
  const extension = join(extensions, "chromium");
  context = await chromium.launchPersistentContext(join(config, "chromium"), {
    channel: "chromium", env, args: ["--lang=en-US",
      "--disable-extensions-except=" + extension, "--load-extension=" + extension],
  });
  const worker = context.serviceWorkers()[0] ??
    await context.waitForEvent("serviceworker", {timeout: 10_000});
  const page = await context.newPage();
  await page.goto(new URL("options.html", worker.url()).href);
  await page.getByText("GmailPGP Host 0.1.3", {exact: false}).waitFor({timeout: 10_000});
  await page.getByText("Import public keys", {exact: true}).click();
  await page.locator("#importFile").setInputFiles({
    name: "fixture.asc", mimeType: "application/pgp-keys", buffer: Buffer.from(armor),
  });
  await page.waitForFunction(() => document.getElementById("importText").value.startsWith(
    "-----BEGIN PGP PUBLIC KEY BLOCK-----"));
  await page.getByRole("button", {name: "Preview fingerprints"}).click();
  const preview = page.locator("#importKeys li");
  await preview.waitFor();
  assert.match(await preview.textContent(), /^[A-F0-9]{40} · /);
  await page.getByRole("button", {name: "Test connection and refresh keys"}).click();
  await page.waitForFunction(() => !document.getElementById("connect").disabled);
  assert.equal(await page.locator("#keys li").count(), 0);
  await page.getByRole("button", {name: "Confirm public key import"}).click();
  await page.getByText("Public keys imported.", {exact: true}).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("#keys li").length === 1);
  const localKeyring = ["--homedir", keys, "--no-options", "--batch"];
  const unattended = [...localKeyring, "--pinentry-mode", "loopback", "--passphrase", ""];
  command("gpg", [...unattended, "--quick-generate-key", "Protected fixture <protected@example.invalid>", "ed25519", "sign", "0"]);
  const fingerprints = () => command("gpg", [...localKeyring, "--with-colons", "--list-secret-keys", "protected@example.invalid"])
    .split("\n").filter(line => line.startsWith("fpr:")).map(line => line.split(":")[9]);
  const [signer] = fingerprints();
  command("gpg", [...unattended, "--quick-add-key", signer, "cv25519", "encr", "0"]);
  const [, fingerprint] = fingerprints();
  const signature = "Grüße 🙂\n\nhttps://example.invalid/";
  const settings = page.locator("#emailSignatures");
  const saveSignature = settings.getByRole("button", {name: "Save email signatures"});
  assert.equal(await settings.locator("#signature-encrypted").inputValue(), "none");
  await settings.locator("#signatureAddress").fill("fallback-test@example.invalid");
  await settings.locator("#signatureText").fill("Another account");
  await saveSignature.click();
  await settings.getByText("Email signatures saved.").waitFor();
  await settings.locator("#signatureAddress").fill("protected@example.invalid");
  await settings.locator("#signatureText").fill(signature);
  await settings.locator("#signature-encrypted").selectOption("encrypted");
  await settings.locator("#signature-signed").check();
  await saveSignature.click();
  await page.waitForFunction(() => document.getElementById("signatureAccount").value === "protected@example.invalid");
  await settings.locator("#signatureAccount").selectOption("fallback-test@example.invalid");
  assert.equal(await settings.locator("#signatureText").inputValue(), "Another account");
  await worker.evaluate(async signer => {
    await chrome.storage.local.set({enabled: true, sign: true, encrypt: false, presentation: "tab",
      accounts: {"protected@example.invalid": signer}});
  }, signer);

  const otherTabs = await worker.evaluate(async () => (await chrome.tabs.query({})).map(tab => tab.id));
  const gmail = await context.newPage();
  const gmailId = await worker.evaluate(async ids => (await chrome.tabs.query({})).find(tab => !ids.includes(tab.id)).id, otherTabs);
  const address = "https://mail.google.com/mail/u/0/";
  let nativeDraftId = "native-compose-fixture";
  let nativeDraftContent = "";
  await context.route(address, route => route.fulfill({contentType: "text/html; charset=utf-8", body: `
    <!doctype html>
    <a href="https://accounts.google.com/SignOutOptions" aria-label="protected@example.invalid">Account</a>
    <div role="dialog">
      <input type="hidden" name="draft" value="${nativeDraftId}">
      <span email="protected@example.invalid">Recipient</span>
      <div role="textbox" contenteditable="true">${nativeDraftContent}</div>
      <div role="toolbar"><button aria-label="Send">Send</button></div>
    </div>
    <script>
      window.inputs = [];
      window.sends = [];
      const dialog = document.querySelector('[role=dialog]');
      const currentBody = () => dialog.querySelector('[role=textbox]');
      dialog.addEventListener('input', event => {
        if (event.target !== currentBody()) return;
        const body = currentBody();
        inputs.push(body.innerText);
        if (!body.innerText.trim() && !window.rebuilt) {
          window.rebuilt = true;
          body.replaceWith(body.cloneNode(true));
          const send = dialog.querySelector('button');
          send.replaceWith(send.cloneNode(true));
          dialog.querySelector('[email]').setAttribute('data-hovercard-id', 'contacts-refreshed');
        }
        dialog.querySelector('button').disabled = !currentBody().innerText.trim();
        if (window.damageArmor) {
          window.damageArmor = false;
          body.append('changed');
        }
      });
      dialog.addEventListener('click', event => {
        if (event.target.matches('button')) sends.push(currentBody().innerText);
      });
    </script>`}));
  await gmail.goto(address);
  const gmailBody = gmail.getByRole("textbox");
  const gmailSend = gmail.getByRole("button", {name: "Send", exact: true});
  const openProtected = async (action = () => gmailSend.click()) => {
    const [editor] = await Promise.all([context.waitForEvent("page"), action()]);
    await editor.getByRole("textbox", {name: "Private plain text"}).waitFor();
    await editor.locator("#recipients select option").first().waitFor({state: "attached"});
    await gmail.waitForFunction(() => !document.querySelector('[role=textbox]').innerText.trim());
    return editor;
  };
  await gmailBody.getByText("Grüße", {exact: false}).waitFor();
  const encryptToggle = gmail.getByRole("checkbox", {name: "Encrypt", exact: true});
  const canceled = await openProtected(() => encryptToggle.check());
  assert.equal(await canceled.locator("#body").inputValue(), signature);
  await canceled.locator("#body").fill("Canceled private text");
  canceled.once("dialog", dialog => dialog.accept());
  await Promise.all([canceled.waitForEvent("close"), canceled.getByRole("button", {name: "Discard and close"}).click()]);
  assert.equal(await gmailBody.innerText(), "");
  assert.equal(await gmailSend.isDisabled(), true);
  gmail.once("dialog", dialog => dialog.accept());
  await encryptToggle.uncheck();
  const protectedTab = await openProtected(() => encryptToggle.check());
  const cleartext = "Private body\n\n" + signature + "\nEdited";
  await protectedTab.locator("#body").fill(cleartext);
  await protectedTab.locator("#recipients select").selectOption(fingerprint);
  await protectedTab.locator("#confirmed").check();
  await gmail.evaluate(() => { window.damageArmor = true; });
  const encrypt = protectedTab.getByRole("button", {name: "Encrypt and transfer"});
  await encrypt.click();
  await protectedTab.getByText("[verify/ciphertext_changed]", {exact: false}).waitFor();
  await gmail.getByText("[verify/ciphertext_changed]", {exact: false}).waitFor();
  assert.equal(await protectedTab.locator("#body").inputValue(), cleartext);
  assert.equal(await gmailBody.innerText(), "");
  await Promise.all([protectedTab.waitForEvent("close"), encrypt.click()]);
  assert.deepEqual(await worker.evaluate(async () => (await chrome.tabs.query({active: true})).map(tab => tab.id)), [gmailId]);
  const ciphertext = await gmailBody.innerText();
  assert.match(ciphertext, /^-----BEGIN PGP MESSAGE-----\n/);
  const decrypted = spawnSync("gpg", [...localKeyring, "--decrypt"], {cwd: project, env, input: ciphertext + "\n", encoding: "utf8"});
  assert.equal(decrypted.status, 0);
  assert.equal(decrypted.stdout, cleartext);
  assert.match(decrypted.stderr, /Good signature/);
  const exposure = await gmail.evaluate(() => ({inputs: window.inputs, sends: window.sends}));
  assert.deepEqual(exposure.sends, []);
  assert.ok(exposure.inputs[0].includes(signature));
  assert.ok(exposure.inputs.slice(1).every(input => !input || input.startsWith("-----BEGIN PGP MESSAGE-----")));
  assert.ok(exposure.inputs.every(input => !input.includes("Private body") && !input.includes("Canceled private text")));
  await gmail.locator("a").evaluate(node => node.setAttribute("aria-label", "other@example.invalid"));
  await gmailSend.click();
  assert.deepEqual(await gmail.evaluate(() => window.sends), []);
  await gmail.locator("a").evaluate(node => node.setAttribute("aria-label", "protected@example.invalid"));
  await gmailSend.click();
  assert.deepEqual(await gmail.evaluate(() => window.sends), [ciphertext]);
  await worker.evaluate(async () => {
    const {emailSignatures} = await chrome.storage.local.get("emailSignatures");
    await chrome.storage.local.set({sign: false, encrypt: true, emailSignatures: {...emailSignatures, encryptedMode: "none"}});
  });
  nativeDraftId = "native-unsigned-fixture";
  await gmail.reload();
  const unsignedEditor = await openProtected();
  assert.equal(await unsignedEditor.locator("#body").inputValue(), "");
  await unsignedEditor.locator("#body").fill("Unsigned private test");
  await unsignedEditor.locator("#recipients select").selectOption(fingerprint);
  await unsignedEditor.locator("#confirmed").check();
  await Promise.all([unsignedEditor.waitForEvent("close"),
    unsignedEditor.getByRole("button", {name: "Encrypt and transfer"}).click()]);
  const unsigned = spawnSync("gpg", [...localKeyring, "--decrypt"], {cwd: project, env,
    input: await gmailBody.innerText() + "\n", encoding: "utf8"});
  assert.equal(unsigned.status, 0);
  assert.equal(unsigned.stdout, "Unsigned private test");
  assert.doesNotMatch(unsigned.stderr, /Good signature/);
  assert.deepEqual(await gmail.evaluate(() => window.sends), []);
  await worker.evaluate(async () => {
    const {emailSignatures} = await chrome.storage.local.get("emailSignatures");
    await chrome.storage.local.set({sign: true, encrypt: false,
      emailSignatures: {...emailSignatures, normal: true, encryptedMode: "public"}});
  });
  // Finish the verified handoff before creating another draft.
  await gmailSend.click();
  nativeDraftId = "native-public-fixture";
  await gmail.reload();
  await gmail.getByRole("checkbox", {name: "Encrypt", exact: true}).waitFor();
  await gmailBody.evaluate((node, signature) => {
    node.replaceChildren(document.createTextNode("Written in Gmail first"), document.createElement("br"),
      ...signature.split("\n").flatMap((line, i) => i ? [document.createElement("br"), document.createTextNode(line)] : [document.createTextNode(line)]));
  }, signature);
  gmail.once("dialog", dialog => {
    assert.match(dialog.message(), /stored unencrypted by Google/);
    return dialog.accept();
  });
  const publicEditor = await openProtected(() => encryptToggle.check());
  assert.equal(await publicEditor.locator("#body").inputValue(), "Written in Gmail first");
  assert.equal(await publicEditor.locator("#public-signature").inputValue(), signature);
  await publicEditor.locator("#body").fill("Updated confidential text\nEdited public line");
  await publicEditor.locator("#body").evaluate(node => node.setSelectionRange(node.value.indexOf("\n") + 1, node.value.length));
  publicEditor.once("dialog", dialog => dialog.accept());
  await publicEditor.getByRole("button", {name: "Move selected text to the public signature"}).click();
  const expectedPublic = signature + "\nEdited public line";
  assert.equal(await publicEditor.locator("#public-signature").inputValue(), expectedPublic);
  assert.equal(await publicEditor.locator("#body").inputValue(), "Updated confidential text\n");
  await publicEditor.locator("#body").fill("Updated confidential text");
  await publicEditor.locator("#recipients select").selectOption(fingerprint);
  await publicEditor.locator("#confirmed").check();
  await Promise.all([publicEditor.waitForEvent("close"),
    publicEditor.getByRole("button", {name: "Encrypt and transfer"}).click()]);
  const outer = await gmailBody.innerText();
  assert.ok(outer.endsWith("\n\n" + expectedPublic));
  const privateResult = spawnSync("gpg", [...localKeyring, "--decrypt"], {cwd: project, env,
    input: outer.slice(0, -expectedPublic.length - 2) + "\n", encoding: "utf8"});
  assert.equal(privateResult.status, 0);
  assert.equal(privateResult.stdout, "Updated confidential text");
  assert.match(privateResult.stderr, /Good signature/);
  const transfers = await gmail.evaluate(() => window.inputs);
  assert.ok(transfers.every(value => !value.includes("Updated confidential text") && !value.includes("Written in Gmail first")));
  assert.deepEqual(await gmail.evaluate(() => window.sends), []);
  await gmailSend.click();
  await worker.evaluate(async () => chrome.storage.local.set({presentation: "sidebar"}));
  const sidebarSource = await context.newPage();
  const sidebarAddress = address + "?sidebar-fixture=1";
  await context.route(sidebarAddress, route => route.fulfill({contentType: "text/html; charset=utf-8", body: `
    <div class="adn"><span class="gD" email="protected@example.invalid">Sender</span><pre class="a3s">${ciphertext}</pre></div>
    <a href="https://accounts.google.com/SignOutOptions" aria-label="protected@example.invalid">Account</a>
    <div role="dialog">
      <input type="hidden" name="draft" value="native-sidebar-fixture">
      <span email="protected@example.invalid">Recipient</span>
      <div role="textbox" contenteditable="true">Sidebar private draft fixture</div>
      <div role="toolbar"><button aria-label="Send">Send</button></div>
    </div>`}));
  await sidebarSource.goto(sidebarAddress);
  const surfaceCount = mode => worker.evaluate(async mode =>
    (await chrome.runtime.getContexts({contextTypes: ["SIDE_PANEL"]}))
      .filter(context => context.documentUrl.includes("/" + mode + ".html")).length, mode);
  const awaitSurface = async (mode, count) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await surfaceCount(mode) === count) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(await surfaceCount(mode), count);
  };
  const existingPages = context.pages().length;
  await sidebarSource.getByRole("button", {name: "Decrypt", exact: true}).click();
  await awaitSurface("viewer", 1);
  assert.equal(context.pages().length, existingPages);
  assert.ok(!(await sidebarSource.locator("body").innerText()).includes(cleartext));
  await sidebarSource.evaluate(() => { location.hash = "other-fixture-message"; });
  await awaitSurface("viewer", 0);
  sidebarSource.once("dialog", dialog => dialog.accept());
  await sidebarSource.getByRole("checkbox", {name: "Encrypt", exact: true}).check();
  await awaitSurface("editor", 1);
  await sidebarSource.waitForFunction(() => !document.querySelector('[role=textbox]').innerText);
  assert.equal(context.pages().length, existingPages);
  assert.ok(!(await sidebarSource.locator("body").innerText()).includes("Sidebar private draft fixture"));
  await sidebarSource.close();
  await awaitSurface("editor", 0);
  const savedGuards = await worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
    .filter(([key]) => key.startsWith("encryptedDraft:")).map(([, value]) => value));
  assert.ok(savedGuards.some(guard => guard.id === "native-public-fixture"));
  assert.ok(savedGuards.every(guard => Object.keys(guard).sort().join(",") === "id,pending"));
  // The new Gmail document has no old content-script state or ticket.
  nativeDraftContent = "Restored confidential text";
  await gmail.reload();
  await gmail.getByRole("checkbox", {name: "Encrypt", exact: true}).waitFor();
  assert.equal(await encryptToggle.isChecked(), true);
  gmail.once("dialog", dialog => dialog.dismiss());
  await gmailSend.click();
  assert.deepEqual(await gmail.evaluate(() => window.sends), []);
  assert.equal(await gmailBody.innerText(), nativeDraftContent);
  gmail.once("dialog", dialog => dialog.dismiss());
  await encryptToggle.click();
  assert.equal(await encryptToggle.isChecked(), true);
  gmail.once("dialog", dialog => dialog.accept());
  await encryptToggle.uncheck();
  await gmail.waitForFunction(() => !document.querySelector(".gmailpgp-compose label:last-child input").disabled);
  assert.equal(await encryptToggle.isChecked(), false);
  assert.equal(await gmailBody.innerText(), nativeDraftContent);
  // Reload the extension with a Gmail draft still open.
  const workerClosed = once(worker, "close", {signal: AbortSignal.timeout(10000)});
  await worker.evaluate(() => { chrome.runtime.reload(); }).catch(() => {});
  await workerClosed;
  await gmailSend.click();
  await gmail.getByText("[send/extension_reloaded]", {exact: false}).waitFor();
  assert.deepEqual(await gmail.evaluate(() => window.sends), []);

  console.log("Chromium Native Messaging, public key import and protected handoff passed");
} finally {
  try {
    await context?.close();
  } finally {
    for (const keyring of [keys, publicSource]) {
      spawnSync("gpgconf", ["--homedir", keyring, "--kill", "all"], {env, stdio: "ignore", timeout: 5000});
    }
    await rm(working, {recursive: true, force: true});
  }
}
