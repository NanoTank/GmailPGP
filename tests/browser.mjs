import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {chromium, firefox} from "playwright";

const source = name => fileURLToPath(new URL("../extension/" + name, import.meta.url));
const fixture = fileURLToPath(new URL("fixture.html", import.meta.url));
const fingerprint = "A".repeat(40);
const signed = "-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nHello Grüße 🙂\n-----BEGIN PGP SIGNATURE-----\n\nAA==\n-----END PGP SIGNATURE-----";

for (const [name, engine] of Object.entries({chromium, firefox})) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage();
    await page.goto("file://" + fixture);
    await page.evaluate(({fingerprint, signed}) => {
      const fixtureState = {calls: [], sent: [], failure: false, hold: null, holdNext: false};
      window.fixtureState = fixtureState;
      window.browser = {
        storage: {local: {get: async defaults => ({...defaults, enabled: true}), set: async () => {}},
          onChanged: {addListener() {}}},
        i18n: {getUILanguage: () => "en"},
        runtime: {async sendMessage(message) {
          fixtureState.calls.push(message);
          if (message.op === "verify") return {ok: true, signatures: [{state: "valid", fingerprint,
            uids: [{value: "Fixture <fixture@example.invalid>", validity: "f"}]}]};
          if (fixtureState.holdNext) {
            fixtureState.holdNext = false;
            await new Promise(resolve => { fixtureState.hold = resolve; });
          }
          if (fixtureState.failure) return {ok: false, error: "operation_failed"};
          return {ok: true, text: signed + "\n", signer: fingerprint};
        }},
      };
      document.addEventListener("click", event => {
        if (event.target.matches("button[aria-label^=Send], button[aria-label^=Schedule]")) {
          fixtureState.sent.push(event.target.closest('[role="dialog"]').querySelector('[role="textbox"]').innerText);
        }
      });
    }, {fingerprint, signed});
    await page.addScriptTag({path: source("api.js")});
    await page.addScriptTag({path: source("compose.js")});
    await page.addScriptTag({path: source("incoming.js")});
    const editor = page.locator("#compose");
    const button = editor.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true});
    await editor.getByRole("checkbox").waitFor();
    await page.evaluate(() => { window.fixtureState.failure = true; });
    await button.click();
    await page.getByText("GnuPG failed or Pinentry was cancelled.").waitFor();
    assert.equal(await editor.getByRole("textbox").innerText(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("button", {name: "Schedule send"}).click();
    await page.getByText("Scheduled send is unavailable for protected drafts.").waitFor();
    await page.evaluate(() => { window.fixtureState.failure = false; window.fixtureState.holdNext = true; });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await button.click();
    await editor.getByRole("textbox").fill("changed");
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("The draft changed or Gmail modified the inserted text. Review and retry.").waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("textbox").fill("Hello Grüße 🙂");
    await button.click();
    await page.waitForFunction(() => window.fixtureState.sent.length === 1);
    assert.deepEqual(await page.evaluate(() => window.fixtureState.sent), [signed]);
    await button.click();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 1);
    assert.equal(await editor.locator("[name=subjectbox]").inputValue(), "Subject");
    await page.evaluate(() => {
      const replacement = document.querySelector("#compose").cloneNode(true);
      replacement.id = "reply";
      replacement.querySelector(".gmailpgp-compose").remove();
      replacement.querySelector("[role=textbox]").textContent = "Reply";
      document.body.append(replacement);
    });
    const reply = page.locator("#reply");
    await reply.getByRole("checkbox").uncheck();
    await reply.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true}).click();
    assert.deepEqual(await page.evaluate(() => window.fixtureState.sent), [signed, "Reply"]);
    await page.evaluate(armor => {
      const message = document.querySelector(".adn");
      const body = message.querySelector(".a3s");
      body.style.whiteSpace = "pre-wrap";
      body.textContent = armor + "\nOutside block <img src=x>";
      message.hidden = false;
    }, signed);
    await page.getByText("Valid signature and locally trusted sender identity", {exact: false}).waitFor();
    assert.equal(await page.locator(".gmailpgp-result pre").textContent(), "Hello Grüße 🙂");
    assert.equal(await page.locator(".gmailpgp-result img").count(), 0);
    await page.locator(".gD").evaluate(node => node.setAttribute("email", "different@example.invalid"));
    await page.getByText("sender address does not match the key", {exact: false}).waitFor();
    console.log(name + " DOM fixture passed");
  } finally {
    await browser.close();
  }
}
