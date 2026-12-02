import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createContext, runInContext} from "node:vm";

function execute(files) {
  const context = createContext({TextEncoder});
  for (const file of files) {
    const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    runInContext(source, context, {filename: file});
  }
  return context;
}

const background = execute(["tests/background-fixture.js", "extension/api.js",
  "extension/background.js", "tests/background-assertions.js"]);
await new Promise(resolve => setImmediate(resolve));
assert.equal(background.fixtureOutcome, "passed");
execute(["extension/compose-text.js", "tests/compose-text-assertions.js"]);
