import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {chromium, firefox} from "playwright";

const source = name => fileURLToPath(new URL("../extension/" + name, import.meta.url));
const fixture = fileURLToPath(new URL("fixture.html", import.meta.url));
const fingerprint = "A".repeat(40);
const ciphertext = "-----BEGIN PGP MESSAGE-----\n\nAA==\n-----END PGP MESSAGE-----";
const signed = "-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nHello Grüße 🙂\n-----BEGIN PGP SIGNATURE-----\n\nAA==\n-----END PGP SIGNATURE-----";

for (const [name, engine] of Object.entries({chromium, firefox})) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({colorScheme: "dark"});
    await page.goto("file://" + fixture);
    await page.evaluate(({fingerprint, signed}) => {
      const fixtureState = {calls: [], sent: [], failure: false, hold: null, holdNext: false, holdVerify: false, invalid: false};
      window.fixtureState = fixtureState;
      window.browser = {
        storage: {local: {get: async defaults => ({...defaults, enabled: true}), set: async () => {}},
          onChanged: {addListener() {}}},
        i18n: {getUILanguage: () => "en"},
        runtime: {id: "fixture", onMessage: {addListener(handler) { fixtureState.listener = handler; }}, async sendMessage(message) {
          fixtureState.calls.push(message);
          if (["open_editor", "open_viewer"].includes(message.op)) return {ok: true};
          if (message.op === "verify") {
            const inserted = document.querySelector('#compose [role="textbox"]').innerText.startsWith("-----BEGIN PGP SIGNED MESSAGE-----");
            if (fixtureState.holdVerify && inserted) {
              fixtureState.holdVerify = false;
              await new Promise(resolve => { fixtureState.hold = resolve; });
            }
            return {ok: true, covered: "Hello Grüße 🙂", signatures: [{state: fixtureState.invalid && inserted ? "bad_signature" : "valid",
              fingerprint, uids: [{value: "Fixture <fixture@example.invalid>", validity: "f"}]}]};
          }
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
    await page.addStyleTag({path: source("content.css")});
    await page.addScriptTag({path: source("compose-text.js")});
    await page.addScriptTag({path: source("compose.js")});
    await page.addScriptTag({path: source("incoming.js")});
    const editor = page.locator("#compose");
    const button = editor.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true});
    await editor.getByRole("checkbox", {name: "Sign", exact: true}).waitFor();
    assert.equal(await editor.locator("#send-group + .gmailpgp-compose").count(), 1);
    assert.deepEqual(await editor.locator(".gmailpgp-compose").evaluate(node => {
      const css = getComputedStyle(node);
      return [css.backgroundColor, css.color, css.colorScheme];
    }), ["rgba(0, 0, 0, 0)", "rgb(32, 33, 36)", "light"]);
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
    await page.getByText("[body_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("textbox").fill("Hello Grüße 🙂");
    await page.evaluate(() => { window.fixtureState.hold = null; window.fixtureState.holdNext = true; });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await editor.locator("[name=subjectbox]").fill("Changed subject");
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("[subject_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.locator("[name=subjectbox]").fill("Subject");

    await page.evaluate(() => {
      window.fixtureState.hold = null;
      window.fixtureState.holdVerify = true;
    });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await editor.getByRole("textbox").fill("changed after insertion");
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("[inserted_changed]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox").innerText(), "changed after insertion");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("textbox").fill("Hello Grüße 🙂");

    await page.evaluate(() => { window.fixtureState.invalid = true; });
    await button.click();
    await page.getByText("[verify_invalid]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox").innerText(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);

    await page.evaluate(() => {
      const state = window.fixtureState;
      state.invalid = false;
      state.execCommand = document.execCommand.bind(document);
      document.execCommand = (command, showUI, value) =>
        state.execCommand(command, showUI, value.replace("Hello ", "Hello\u00a0"));
      state.corruptFallback = event => {
        if (event.inputType === "insertReplacementText") event.target.append("extra");
      };
      document.querySelector('#compose [role="textbox"]').addEventListener("input", state.corruptFallback);
    });
    await button.click();
    await page.getByText("[insert_mismatch]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox").innerText(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    assert.equal(await editor.locator(".gmailpgp-status-row + [role=toolbar]").count(), 1);
    await editor.getByText("Structural diagnostics").click();
    const diagnostics = await editor.locator(".gmailpgp-status-row pre").textContent();
    const records = JSON.parse(diagnostics);
    assert.equal(records[0].method, "execCommand");
    assert.equal(records[0].firstDifference.actual, "NBSP");
    assert.equal(records[1].method, "textNodesAndBr");
    assert.ok(!diagnostics.includes("Hello") && !diagnostics.includes("extra"));

    await page.evaluate(() => {
      const state = window.fixtureState;
      document.querySelector('#compose [role="textbox"]').removeEventListener("input", state.corruptFallback);
      state.hold = null;
      state.holdNext = true;
    });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await editor.evaluate(root => {
      const hidden = document.createElement("input");
      hidden.type = "hidden";
      hidden.name = "draft_id";
      hidden.value = "fixture-draft";
      root.prepend(hidden);
      const old = root.querySelector('[name="subjectbox"]');
      old.replaceWith(old.cloneNode(true));
      const body = root.querySelector('[role="textbox"]');
      const wrapper = document.createElement("div");
      wrapper.append(...body.childNodes);
      body.append(wrapper);
      body.dispatchEvent(new Event("input", {bubbles: true}));
    });
    await page.evaluate(() => window.fixtureState.hold());
    await page.waitForFunction(() => window.fixtureState.sent.length === 1);
    const sent = await page.evaluate(() => window.fixtureState.sent[0]);
    assert.ok(await editor.getByRole("textbox").locator("br").count() > 0);
    await page.evaluate(() => { document.execCommand = window.fixtureState.execCommand; });
    assert.ok(sent === signed || sent === signed + "\n");
    assert.equal(await page.evaluate(() => window.fixtureState.calls.filter(call => call.op === "verify").at(-1).text), sent);
    await button.click();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 1);
    assert.equal(await editor.locator("[name=subjectbox]").inputValue(), "Subject");
    await page.evaluate(() => {
      const replacement = document.querySelector("#compose").cloneNode(true);
      replacement.id = "reply";
      replacement.querySelector(".gmailpgp-compose").remove();
      replacement.querySelector(".gmailpgp-status-row").remove();
      replacement.querySelector("[role=textbox]").textContent = "Reply";
      document.body.append(replacement);
    });
    const reply = page.locator("#reply");
    await reply.getByRole("checkbox", {name: "Sign", exact: true}).uncheck();
    await reply.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true}).click();
    assert.deepEqual(await page.evaluate(() => window.fixtureState.sent), [sent, "Reply"]);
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
    const isolated = await browser.newPage();
    await isolated.goto("file://" + fixture);
    await isolated.addInitScript(({ciphertext}) => {
      window.browser = {
        runtime: {async sendMessage(message) {
          if (message.op === "initialize") return {ok: true, data: {text: ciphertext, language: "en"}};
          return {ok: true, text: '<img src=x onerror="globalThis.leaked=true">', signatures: []};
        }},
        i18n: {getUILanguage: () => "en"},
      };
    }, {ciphertext});
    await isolated.goto("file://" + source("viewer.html"));
    await isolated.getByRole("button", {name: "Decrypt locally"}).click();
    assert.equal(await isolated.locator("pre").textContent(), '<img src=x onerror="globalThis.leaked=true">');
    assert.equal(await isolated.locator("img").count(), 0);

    await reply.evaluate(root => {
      root.querySelector('[role=textbox]').textContent = "";
      const chip = document.createElement("span");
      chip.setAttribute("email", "fixture@example.invalid");
      chip.textContent = "Fixture recipient";
      root.prepend(chip);
    });
    const protect = reply.getByRole("checkbox", {name: "Encrypt", exact: true});
    await protect.check();
    await reply.getByText("Write the message in the protected tab.").waitFor();
    await reply.getByRole("textbox").pressSequentially("secret");
    assert.equal(await reply.getByRole("textbox").innerText(), "");
    const route = await page.evaluate(ciphertext => {
      const session = window.fixtureState.calls.findLast(message => message.op === "open_editor");
      let reply;
      window.fixtureState.listener({op: "sealed", ticket: session.ticket, text: ciphertext},
        {id: "fixture"}, value => { reply = value; });
      return {session, reply};
    }, ciphertext);
    assert.deepEqual(route.session.recipients, ["fixture@example.invalid"]);
    assert.equal(route.session.text, undefined);
    assert.equal(route.reply.ok, true);
    await reply.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true}).click();
    await page.waitForFunction(() => window.fixtureState.sent.length === 3);
    assert.deepEqual(await page.evaluate(() => window.fixtureState.sent), [sent, "Reply", ciphertext]);
    console.log(name + " DOM fixture passed");
  } finally {
    await browser.close();
  }
}
