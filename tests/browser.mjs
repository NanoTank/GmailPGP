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
      const fixtureState = {calls: [], sent: [], failure: false, hold: null, holdNext: false, holdVerify: false, invalid: false, invalidIncoming: false};
      fixtureState.refreshes = [];
      fixtureState.refresh = (...args) => fixtureState.refreshes.forEach(listener => listener(...args));
      window.fixtureState = fixtureState;
      window.browser = {
        storage: {local: {
          get: async defaults => ({...defaults, enabled: true, ...fixtureState.prefs, ...fixtureState.stored}),
          set: async values => { fixtureState.stored = {...fixtureState.stored, ...values}; },
          remove: async keys => { for (const key of keys) delete fixtureState.stored[key]; },
        },
          onChanged: {addListener(listener) { fixtureState.refreshes.push(listener); }}},
        i18n: {getUILanguage: () => "en"},
        runtime: {id: "fixture", onMessage: {addListener(handler) { (fixtureState.listeners ??= []).push(handler);
          fixtureState.listener = (...args) => fixtureState.listeners.forEach(callback => callback(...args)); }}, async sendMessage(message) {
          fixtureState.calls.push(message);
          if (message.op === "open_editor" && fixtureState.editorError) return {ok: false, error: fixtureState.editorError};
          if (["open_editor", "open_viewer"].includes(message.op)) return {ok: true};
          if (message.op === "verify") {
            const inserted = document.querySelector('#compose [role="textbox"]').innerText.startsWith("-----BEGIN PGP SIGNED MESSAGE-----");
            if (fixtureState.holdVerify && inserted) {
              fixtureState.holdVerify = false;
              await new Promise(resolve => { fixtureState.hold = resolve; });
            }
            const second = message.text.includes("Second <b>literal</b>");
            const invalid = (fixtureState.invalid && inserted) || (fixtureState.invalidIncoming && second);
            return {ok: true, covered: fixtureState.signatureCoverage ?? (second ? "Second <b>literal</b>" : "Hello Grüße 🙂"),
              signatures: [{state: invalid ? "bad_signature" : "valid",
              fingerprint, timestamp: "1700000000", algorithm: "22", trust: "fully", uids: [{value: "Fixture <fixture@example.invalid>", validity: "f"}]}]};
          }
          if (fixtureState.holdNext) {
            fixtureState.holdNext = false;
            await new Promise(resolve => { fixtureState.hold = resolve; });
          }
          if (fixtureState.failure) return {ok: false, error: "operation_failed"};
          return {ok: true, text: signed.replace("Hello Grüße 🙂", () => fixtureState.signatureCoverage ?? "Hello Grüße 🙂") + "\n", signer: fingerprint};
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
    assert.equal(await editor.getByRole("textbox", {name: "Message Body", exact: true}).innerText(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("button", {name: "Schedule send"}).click();
    await page.getByText("Scheduled send is unavailable for protected drafts.").waitFor();
    await page.evaluate(() => { window.fixtureState.failure = false; window.fixtureState.holdNext = true; });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await button.click();
    await editor.getByRole("textbox", {name: "Message Body", exact: true}).fill("changed");
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("[body_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("textbox", {name: "Message Body", exact: true}).fill("Hello Grüße 🙂");
    await page.evaluate(() => { window.fixtureState.hold = null; window.fixtureState.holdNext = true; });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await editor.evaluate(root => {
      const recipient = document.createElement("span");
      recipient.setAttribute("email", "changed@example.invalid");
      root.prepend(recipient);
    });
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("[recipients_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.locator("[email]").evaluate(node => node.remove());

    await page.evaluate(() => {
      window.fixtureState.hold = null;
      window.fixtureState.holdVerify = true;
    });
    await button.click();
    await page.waitForFunction(() => window.fixtureState.hold !== null);
    await editor.getByRole("textbox", {name: "Message Body", exact: true}).fill("changed after insertion");
    await page.evaluate(() => window.fixtureState.hold());
    await page.getByText("[inserted_changed]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox", {name: "Message Body", exact: true}).innerText(), "changed after insertion");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);
    await editor.getByRole("textbox", {name: "Message Body", exact: true}).fill("Hello Grüße 🙂");

    await page.evaluate(() => { window.fixtureState.invalid = true; });
    await button.click();
    await page.getByText("[verify_invalid]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox", {name: "Message Body", exact: true}).innerText(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 0);

    await page.evaluate(() => {
      const state = window.fixtureState;
      state.invalid = false;
      state.execCommand = document.execCommand.bind(document);
      document.execCommand = (_command, _showUI, value) => {
          const body = document.activeElement;
          const lines = value.replace("Hello ", "Hello\u00a0").split("\n");
          body.replaceChildren(...lines.flatMap((line, index) =>
            index ? [document.createElement("br"), document.createTextNode(line)] : [document.createTextNode(line)]));
          return true;
        };
      state.corruptFallback = event => {
        if (event.inputType === "insertReplacementText") event.target.append("extra");
      };
      document.querySelector('#compose [role="textbox"]').addEventListener("input", state.corruptFallback);
    });
    await button.click();
    await page.getByText("[insert_mismatch]", {exact: false}).waitFor();
    assert.equal(await editor.getByRole("textbox", {name: "Message Body", exact: true}).innerText(), "Hello Grüße 🙂");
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
      const replacement = document.createElement("textarea");
      replacement.name = "subject";
      replacement.value = "Edited while signing";
      old.replaceWith(replacement);
      const body = root.querySelector('[role="textbox"]');
      const wrapper = document.createElement("div");
      wrapper.append(...body.childNodes);
      body.append(wrapper);
      body.dispatchEvent(new Event("input", {bubbles: true}));
    });
    await page.evaluate(() => window.fixtureState.hold());
    await page.waitForFunction(() => window.fixtureState.sent.length === 1);
    const sent = await page.evaluate(() => window.fixtureState.sent[0]);
    assert.ok(await editor.getByRole("textbox", {name: "Message Body", exact: true}).locator("br").count() > 0);
    await page.evaluate(() => { document.execCommand = window.fixtureState.execCommand; });
    assert.ok(sent === signed || sent === signed + "\n");
    assert.equal(await page.evaluate(() => window.fixtureState.calls.filter(call => call.op === "verify").at(-1).text), sent);
    await button.click();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 1);
    assert.equal(await editor.locator("[name=subject]").inputValue(), "Edited while signing");
    await page.evaluate(() => {
      const replacement = document.querySelector("#compose").cloneNode(true);
      replacement.id = "reply";
      replacement.querySelector('[name="draft_id"]').value = "fixture-reply";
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
    const display = page.locator(".gmailpgp-result");
    assert.equal(await display.locator(".gmailpgp-verified").textContent(), "Hello Grüße 🙂");
    assert.equal(await display.locator(".gmailpgp-original").textContent(), signed);
    assert.equal(await display.locator(".gmailpgp-unsigned pre").textContent(), "\nOutside block <img src=x>");
    await display.getByText("Original and signature details", {exact: false}).click();
    assert.equal(await display.locator(".gmailpgp-original").isVisible(), true);
    assert.ok(await display.getByText(fingerprint, {exact: false}).count());
    assert.equal(await page.locator(".gmailpgp-result img").count(), 0);
    await page.locator(".gD").evaluate(node => node.setAttribute("email", "different@example.invalid"));
    await page.getByText("sender address does not match the key", {exact: false}).waitFor();
    const secondSigned = signed.replace("Hello Grüße 🙂", "Second <b>literal</b>");
    const incoming = page.locator(".a3s");
    await incoming.evaluate((node, payload) => { node.textContent = payload; },
      signed + "\nBetween\n" + secondSigned);
    await page.waitForFunction(() => document.querySelector(".gmailpgp-compacted")?.querySelectorAll(".gmailpgp-verified").length === 2);
    assert.deepEqual(await display.locator(".gmailpgp-verified").allTextContents(), ["Hello Grüße 🙂", "Second <b>literal</b>"]);
    assert.equal(await display.locator(".gmailpgp-unsigned pre").textContent(), "\nBetween\n");
    await incoming.evaluate((node, payload) => {
      window.fixtureState.invalidIncoming = true;
      node.textContent = payload;
    }, signed + "\nChanged outside\n" + secondSigned);
    await display.getByText("Invalid signature").waitFor();
    assert.equal(await incoming.evaluate(node => node.inert), false);
    assert.equal(await display.locator(".gmailpgp-verified:visible").count(), 0);
    const isolated = await browser.newPage();
    await isolated.goto("file://" + fixture);
    await isolated.addInitScript(({ciphertext, fingerprint}) => {
      window.browser = {
        runtime: {async sendMessage(message) {
          if (message.op === "initialize") return {ok: true, data: {text: ciphertext, language: "en", address: "fixture@example.invalid"}};
          return {ok: true, text: '<img src=x onerror="globalThis.leaked=true">', signatures: [{state: "valid", fingerprint, uids: [{value: "Fixture <fixture@example.invalid>"}]}]};
        }},
        i18n: {getUILanguage: () => "en"},
      };
    }, {ciphertext, fingerprint});
    await isolated.goto("file://" + source("viewer.html"));
    await isolated.getByRole("button", {name: "Decrypt locally"}).click();
    assert.equal(await isolated.locator("#body").textContent(), '<img src=x onerror="globalThis.leaked=true">');
    assert.equal(await isolated.locator("img").count(), 0);
    await isolated.getByText("Valid cryptographic signature", {exact: false}).waitFor();
    await isolated.getByText("Original and signature details", {exact: true}).click();
    assert.match(await isolated.locator("details").innerText(), new RegExp(fingerprint));
    assert.match(await isolated.locator("details").innerText(), /Sender address appears in the signing key/);

    await reply.evaluate(root => {
      root.querySelector('[role=textbox]').textContent = "";
      const chip = document.createElement("span");
      chip.setAttribute("email", "fixture@example.invalid");
      chip.textContent = "Fixture recipient";
      root.prepend(chip);
    });
    const protect = reply.getByRole("checkbox", {name: "Encrypt", exact: true});
    await protect.check();
    await reply.getByText("Write the message in the protected editor.").waitFor();
    await reply.getByRole("textbox", {name: "Message Body", exact: true}).pressSequentially("secret");
    assert.equal(await reply.getByRole("textbox", {name: "Message Body", exact: true}).innerText(), "");
    const deliver = (op, text) => page.evaluate(({op, text}) => new Promise(resolve => {
      const session = window.fixtureState.calls.findLast(message => message.op === "open_editor");
      window.fixtureState.listener({op, ticket: session.ticket, text, publicSignature: op === "sealed" ? session.publicSignature : ""},
        {id: "fixture"}, reply => resolve({session, reply}));
    }), {op, text});
    assert.equal((await deliver("claim_editor")).reply.ok, true);
    await reply.evaluate(root => {
      const sender = root.querySelector("button[aria-label^=Send]");
      const replacement = sender.cloneNode(true);
      replacement.disabled = true;
      sender.replaceWith(replacement);
      const body = root.querySelector('[role=textbox]');
      body.replaceWith(body.cloneNode(true));
      const chip = root.querySelector("[email]");
      chip.setAttribute("data-hovercard-id", "contact-metadata");
      chip.hidden = true;
    });
    assert.equal((await deliver("validate_editor")).reply.ok, true);
    await reply.locator('[name=subject]').fill("Edited before encryption");
    assert.equal((await deliver("validate_editor")).reply.ok, true);
    await reply.locator('[name=subject]').evaluate(old => {
      const replacement = document.createElement("input");
      replacement.name = "subjectbox";
      replacement.value = "Restored by Gmail before ciphertext transfer";
      old.replaceWith(replacement);
    });
    const route = await deliver("sealed", ciphertext);
    assert.deepEqual(route.session.recipients, ["fixture@example.invalid"]);
    assert.equal(route.session.text, undefined);
    assert.equal(route.reply.ok, true);
    const replyBody = reply.getByRole("textbox", {name: "Message Body", exact: true});
    const replySend = reply.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true});
    assert.equal(await replyBody.innerText(), ciphertext);
    assert.equal(await reply.locator("[name=subjectbox]").inputValue(), "Restored by Gmail before ciphertext transfer");
    await reply.locator("[name=subjectbox]").evaluate(node => node.remove());
    await replyBody.evaluate(node => node.append("changed during tab switch"));
    assert.deepEqual((await deliver("editor_ready")).reply, {ok: false, phase: "verify", error: "ciphertext_changed"});
    await reply.getByText("[verify/ciphertext_changed]", {exact: false}).waitFor();
    await replyBody.evaluate(node => {
      node.lastChild.remove();
      node.replaceWith(node.cloneNode(true));
    });
    assert.equal((await deliver("editor_ready")).reply.ok, true);
    await replySend.evaluate(node => { node.disabled = false; });
    await replySend.click();
    await reply.getByText("[send/recipient_hidden]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 2);
    await reply.locator("[email]").evaluate(node => { node.hidden = false; });
    await reply.locator("[email]").evaluate(node => node.setAttribute("email", "changed@example.invalid"));
    await replySend.click();
    await reply.getByText("[send/recipients_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 2);
    await reply.locator("[email]").evaluate(node => node.setAttribute("email", "fixture@example.invalid"));
    await replyBody.evaluate(node => node.append("changed"));
    await replySend.click();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 2);
    await replyBody.evaluate(node => node.lastChild.remove());
    await reply.evaluate(root => {
      const subject = document.createElement("input");
      subject.name = "subjectbox";
      subject.value = "Edited after encryption";
      root.prepend(subject);
    });
    await replySend.click();
    await page.waitForFunction(() => window.fixtureState.sent.length === 3);
    assert.deepEqual(await page.evaluate(() => window.fixtureState.sent), [sent, "Reply", ciphertext]);
    assert.equal(await reply.locator("[name=subjectbox]").inputValue(), "Edited after encryption");
    await page.evaluate(() => {
      const replacement = document.querySelector("#compose").cloneNode(true);
      replacement.id = "rich";
      replacement.querySelector('[name="draft_id"]').value = "fixture-rich";
      replacement.querySelector(".gmailpgp-compose").remove();
      replacement.querySelector(".gmailpgp-status-row").remove();
      const body = replacement.querySelector("[role=textbox]");
      const bold = document.createElement("b");
      bold.textContent = "Hello Grüße 🙂";
      const link = document.createElement("a");
      link.href = "https://example.invalid/";
      link.textContent = "Information";
      body.replaceChildren(bold, document.createElement("br"), link);
      document.body.append(replacement);
    });
    const rich = page.locator("#rich");
    const richSend = rich.getByRole("button", {name: "Send (Ctrl-Enter)", exact: true});
    await rich.getByRole("checkbox", {name: "Sign", exact: true}).waitFor();
    await richSend.click();
    assert.equal(await rich.locator(".gmailpgp-conversion pre").textContent(), "Hello Grüße 🙂\nInformation <https://example.invalid/>");
    await rich.getByRole("button", {name: "Cancel", exact: true}).click();
    assert.equal(await rich.locator("[contenteditable] b").textContent(), "Hello Grüße 🙂");
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), 3);
    await rich.locator("[contenteditable]").evaluate(node => {
      node.replaceChildren(node.querySelector("b"));
    });
    await richSend.click();
    await rich.getByRole("button", {name: "Convert and send signed"}).click();
    await page.waitForFunction(() => window.fixtureState.sent.length === 4);
    const signature = "Grüße 🙂\n\nhttps://example.invalid/";
    await page.evaluate(signature => {
      const account = document.createElement("a");
      account.id = "gmail-account";
      account.href = "https://accounts.google.com/SignOutOptions";
      account.setAttribute("aria-label", "first@example.invalid");
      document.body.append(account);
      window.fixtureState.prefs = {sign: false, emailSignatures: {normal: true, signed: true, encrypted: true, replies: false,
        byAccount: {"first@example.invalid": signature}, fallback: "Default signature"}};
      window.fixtureState.refresh({emailSignatures: {}}, "local");
    }, signature);
    const draft = async (id, html = "", mode = "", draftId = "") => {
      await page.evaluate(({id, html, mode, draftId}) => {
        const node = document.createElement("div");
        node.id = id;
        node.setAttribute("role", "dialog");
        node.innerHTML = '<div contenteditable="true" role="textbox"></div><div role="toolbar"><button aria-label="Send">Send</button></div>';
        node.querySelector("[role=textbox]").innerHTML = html;
        if (mode) node.querySelector("[role=toolbar]").dataset.composeMode = mode;
        if (draftId) {
          const identifier = document.createElement("input");
          identifier.type = "hidden";
          identifier.name = "draft";
          identifier.value = draftId;
          node.prepend(identifier);
        }
        document.body.append(node);
      }, {id, html, mode, draftId});
      const root = page.locator("#" + id);
      await root.getByRole("checkbox", {name: "Sign", exact: true}).waitFor();
      return root;
    };
    const assigned = await draft("assigned", "", "", "assigned-draft");
    assert.equal((await assigned.getByRole("textbox").innerText()).trim(), signature);
    await assigned.evaluate(root => {
      root.querySelector('[role=textbox]').replaceChildren();
      root.remove();
    });
    const reopened = await draft("reopened", "", "", "assigned-draft");
    assert.equal(await reopened.getByRole("textbox").innerText(), "");
    const normal = await draft("normal", "Message text");
    const normalBody = normal.getByRole("textbox");
    assert.match(await normalBody.innerText(), /Grüße/);
    assert.ok((await normalBody.innerText()).trimEnd().endsWith(signature), JSON.stringify(await normalBody.innerText()));
    await normalBody.locator("div").evaluate(node => { node.textContent = "Edited signature"; });
    await normal.evaluate(node => node.prepend(document.createElement("span")));
    assert.match(await normalBody.innerText(), /Edited signature$/);
    await normalBody.locator("div").evaluate(node => node.remove());
    await normal.evaluate(node => node.prepend(document.createElement("span")));
    assert.equal(await normalBody.innerText(), "Message text");
    const duplicate = await draft("duplicate", "<div>Grüße 🙂<br><br>https://example.invalid/</div>");
    assert.equal(await duplicate.getByRole("textbox").locator("div").count(), 1);
    const ignoredReply = await draft("ignoredReply", "Reply<blockquote>Original</blockquote>", "reply");
    assert.match(await ignoredReply.getByRole("textbox").innerText(), /^Reply\s+Original$/);
    await page.evaluate(() => {
      window.fixtureState.prefs.emailSignatures.replies = true;
      window.fixtureState.refresh({emailSignatures: {}}, "local");
    });
    const forward = await draft("forward", "Forward<blockquote>Original</blockquote>", "forward");
    const forwarded = await forward.getByRole("textbox").innerText();
    assert.ok(forwarded.indexOf(signature) > 0 && forwarded.indexOf(signature) < forwarded.indexOf("Original"));
    await page.evaluate(() => {
      window.fixtureState.prefs.emailSignatures.normal = false;
      window.fixtureState.refresh({emailSignatures: {}}, "local");
    });
    const signedDraft = await draft("signedDraft", "Signed body");
    assert.equal(await signedDraft.getByRole("textbox").innerText(), "Signed body");
    await signedDraft.getByRole("checkbox", {name: "Sign", exact: true}).check();
    const covered = await signedDraft.getByRole("textbox").innerText();
    await page.evaluate(value => { window.fixtureState.signatureCoverage = value; }, covered);
    await signedDraft.getByRole("button", {name: "Send", exact: true}).click();
    await page.waitForFunction(() => window.fixtureState.sent.length === 5);
    assert.equal(await page.evaluate(() => window.fixtureState.calls.findLast(message => message.op === "sign").text), covered);
    assert.ok(covered.endsWith(signature));

    await page.evaluate(() => {
      window.fixtureState.prefs.emailSignatures.normal = true;
      window.fixtureState.refresh({emailSignatures: {}}, "local");
    });
    const switchDraft = await draft("switchDraft");
    const switchBody = switchDraft.getByRole("textbox");
    const encryptToggle = switchDraft.getByRole("checkbox", {name: "Encrypt", exact: true});
    const send = switchDraft.getByRole("button", {name: "Send", exact: true});
    await encryptToggle.check();
    await switchDraft.getByText("Show the Gmail recipient fields", {exact: false}).waitFor();
    await switchDraft.evaluate(root => {
      const input = document.createElement("input");
      input.name = "to";
      root.prepend(input);
    });
    await send.click();
    await switchDraft.getByText("Enter and confirm at least one recipient in Gmail.").waitFor();
    await switchDraft.locator("[name=to]").fill("peer@example.invalid");
    await send.click();
    await switchDraft.getByText("Confirm the typed recipient", {exact: false}).waitFor();
    await switchDraft.locator("[name=to]").evaluate(node => { node.value = ""; node.hidden = true; });
    await send.click();
    await switchDraft.getByText("Show the Gmail recipient fields", {exact: false}).waitFor();
    await switchDraft.evaluate(root => {
      const recipient = document.createElement("span");
      recipient.setAttribute("email", "peer@example.invalid");
      recipient.textContent = "Peer";
      root.prepend(recipient);
      const attachment = document.createElement("a");
      attachment.dataset.attachmentId = "fixture";
      root.prepend(attachment);
    });
    await send.click();
    await switchDraft.getByText("Remove all attachments", {exact: false}).waitFor();
    await switchDraft.locator("[data-attachment-id]").evaluate(node => node.remove());
    await switchBody.evaluate(body => {
      body.replaceWith(body.cloneNode(true));
    });
    await switchBody.evaluate(body => body.addEventListener("input", () => {
      const root = body.closest('[role=dialog]');
      body.replaceWith(body.cloneNode(true));
      const previous = root.querySelector("button");
      const replacement = previous.cloneNode(true);
      replacement.disabled = true;
      previous.replaceWith(replacement);
      root.querySelector("[email]").setAttribute("data-hovercard-id", "new-contact-metadata");
    }, {once: true}));
    await send.click();
    await switchDraft.getByText("Write the message in the protected editor.").waitFor();
    assert.ok((await switchBody.innerText()).endsWith(signature));
    const latestOpen = () => page.evaluate(() => window.fixtureState.calls.findLast(message => message.op === "open_editor"));
    assert.equal((await latestOpen()).initialText, signature);
    assert.equal((await latestOpen()).publicSignature, "");
    assert.equal((await deliver("claim_editor")).reply.ok, true);
    assert.equal(await switchBody.innerText(), "");
    assert.equal((await deliver("validate_editor")).reply.ok, true);
    assert.equal((await deliver("editor_canceled")).reply.ok, true);
    page.once("dialog", dialog => dialog.accept());
    await encryptToggle.uncheck();
    assert.equal(await switchBody.innerText(), "");

    await page.evaluate(() => {
      document.querySelector("#gmail-account").setAttribute("aria-label", "second@example.invalid");
      window.fixtureState.prefs.encrypt = true;
      window.fixtureState.refresh({emailSignatures: {}, encrypt: {}}, "local");
    });
    const encrypted = await draft("encrypted", "Existing text");
    const encryptedBody = encrypted.getByRole("textbox");
    const encryptedSend = encrypted.getByRole("button", {name: "Send", exact: true});
    await encrypted.evaluate(root => {
      const recipient = document.createElement("span");
      recipient.setAttribute("email", "peer@example.invalid");
      recipient.textContent = "Peer";
      root.prepend(recipient);
    });
    const accept = () => page.once("dialog", dialog => {
      assert.match(dialog.message(), /stored unencrypted by Google/);
      return dialog.accept();
    });
    page.once("dialog", dialog => dialog.dismiss());
    await encryptedSend.click();
    assert.equal(await encryptedBody.innerText(), "Existing text");
    await page.evaluate(() => { window.fixtureState.editorError = "browser_error"; });
    accept();
    await encryptedSend.click();
    await encrypted.getByText("Could not open the protected editor", {exact: false}).waitFor();
    assert.equal(await encryptedBody.innerText(), "Existing text");
    await page.evaluate(() => { window.fixtureState.editorError = "host_unavailable"; });
    accept();
    await encryptedSend.click();
    await encrypted.getByText("Could not connect to the Native Messaging Host", {exact: false}).waitFor();
    assert.equal((await latestOpen()).account, "second@example.invalid");
    assert.equal((await latestOpen()).initialText, "Existing text");
    await page.evaluate(() => {
      window.fixtureState.editorError = "";
      window.fixtureState.prefs.emailSignatures.encryptedMode = "public";
      window.fixtureState.refresh({emailSignatures: {}}, "local");
    });
    const publicDraft = await draft("publicDraft", "Existing body<div><br>Default signature</div>");
    await publicDraft.evaluate(root => {
      const recipient = document.createElement("span");
      recipient.setAttribute("email", "peer@example.invalid");
      recipient.textContent = "Peer";
      root.prepend(recipient);
    });
    accept();
    const publicSend = publicDraft.getByRole("button", {name: "Send", exact: true});
    await publicSend.click();
    assert.equal((await latestOpen()).initialText, "Existing body");
    assert.equal((await latestOpen()).publicSignature, "Default signature");
    assert.equal((await deliver("claim_editor")).reply.ok, true);
    assert.equal((await deliver("sealed", ciphertext)).reply.ok, true);
    assert.equal((await deliver("editor_ready")).reply.ok, true);
    const sentCount = await page.evaluate(() => window.fixtureState.sent.length);
    await publicDraft.getByRole("textbox").evaluate(node => node.append("Unexpected clear text"));
    await publicSend.click();
    await publicDraft.getByText("[send/public_signature_changed]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), sentCount);
    const savedDraft = async (id, value, draftId = id) => {
      const root = await draft(id, value, "", draftId);
      await root.evaluate(root => {
        const recipient = document.createElement("span");
        recipient.setAttribute("email", "peer@example.invalid");
        recipient.textContent = "Peer";
        root.prepend(recipient);
      });
      return root;
    };
    const edited = await savedDraft("edited", "Message<div><br>Edited personal signature</div>");
    accept();
    await edited.getByRole("button", {name: "Send", exact: true}).click();
    assert.match((await latestOpen()).initialText, /Edited personal signature$/);
    assert.equal((await latestOpen()).publicSignature, "");
    await edited.getByRole("textbox").evaluate(node => node.append(" Concurrent draft update"));
    assert.deepEqual((await deliver("claim_editor")).reply, {ok: false, phase: "claim", error: "body_changed"});
    assert.match(await edited.getByRole("textbox").innerText(), /Concurrent draft update$/);
    assert.equal((await deliver("editor_canceled")).reply.ok, true);
    const freshEncrypted = await savedDraft("freshEncrypted", "");
    await freshEncrypted.getByRole("button", {name: "Send", exact: true}).click();
    assert.equal((await latestOpen()).initialText, "");
    assert.equal((await latestOpen()).publicSignature, "Default signature");
    assert.equal((await deliver("claim_editor")).reply.ok, true);
    assert.equal((await deliver("editor_canceled")).reply.ok, true);
    await page.evaluate(() => {
      document.querySelector("#gmail-account").setAttribute("aria-label", "first@example.invalid");
    });
    const removed = await savedDraft("removed", "", "assigned-draft");
    await removed.getByRole("button", {name: "Send", exact: true}).click();
    assert.equal((await latestOpen()).initialText, "");
    assert.equal((await latestOpen()).publicSignature, "");
    assert.equal((await deliver("claim_editor")).reply.ok, true);
    assert.equal((await deliver("editor_canceled")).reply.ok, true);
    await page.evaluate(() => {
      browser.i18n.getUILanguage = () => { throw new Error("Extension context invalidated"); };
      browser.runtime.id = undefined;
    });
    await publicSend.click();
    await publicDraft.getByText("[send/extension_reloaded]", {exact: false}).waitFor();
    assert.equal(await page.evaluate(() => window.fixtureState.sent.length), sentCount);
    const shell = await browser.newPage({colorScheme: "dark"});
    await shell.addInitScript(() => {
      const sidebar = {};
      window.sidebar = sidebar;
      window.browser = {
        runtime: {getURL: file => new URL(file, location.href).href, connect: () => ({
          onMessage: {addListener(handler) { sidebar.receive = handler; }},
          onDisconnect: {addListener(handler) { sidebar.disconnect = handler; }},
          postMessage(value) { sidebar.subscription = value; },
        })},
        windows: {getCurrent: async () => ({id: 7})},
        tabs: {query: async () => [{id: 11}], onActivated: {addListener(handler) { sidebar.activate = handler; }},
          onRemoved: {addListener() {}}},
        storage: {local: {get: async defaults => defaults}},
        i18n: {getUILanguage: () => "en"},
      };
    });
    await shell.goto("file://" + source("panel.html"));
    await shell.waitForFunction(() => window.sidebar.subscription?.tab === 11);
    await shell.evaluate(() => {
      for (const [mode, ticket] of [["editor", "draft-1"], ["editor", "draft-2"], ["viewer", "message-1"]]) {
        window.sidebar.receive({op: "show", tab: 11, mode, ticket, token: "fixture"});
      }
    });
    await shell.locator('iframe[title="Protected message"]:visible').waitFor();
    assert.equal(await shell.locator('iframe[title="Protected editor"]').count(), 2);
    await shell.evaluate(() => window.sidebar.activate({windowId: 7, tabId: 12}));
    assert.equal(await shell.locator('iframe[title="Protected message"]').count(), 0);
    assert.equal(await shell.locator("iframe:visible").count(), 0);
    await shell.evaluate(() => window.sidebar.activate({windowId: 7, tabId: 11}));
    await shell.getByRole("button", {name: "Protected editor 1"}).click();
    assert.match(await shell.locator("iframe:visible").getAttribute("src"), /draft-1/);
    await shell.evaluate(() => window.sidebar.receive({op: "clear", ticket: "draft-1"}));
    assert.equal(await shell.locator("iframe").count(), 1);
    await shell.close();
    console.log(name + " DOM fixture passed");
  } finally {
    await browser.close();
  }
}
