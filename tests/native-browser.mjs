import assert from "node:assert/strict";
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
  const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
  await page.goto(new URL("options.html", worker.url()).href);
  await page.getByText("GmailPGP Host " + version, {exact: false}).waitFor({timeout: 10_000});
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
  console.log("Chromium Native Messaging and public key import passed");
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
