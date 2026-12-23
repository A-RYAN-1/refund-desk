import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Checks } from "../js/checks.js";

const BASE = "https://refund-desk.a-ryan-1.workers.dev";
const check = (id) => Checks.LIST.find((c) => c.id === id);
// Serves the desk's own files from disk. Anything else, such as the shop, is unreachable here;
// the four checks that need the live shop run in a browser.
globalThis.fetch = async (url) => {
  const { origin, pathname } = new URL(url);
  const file = new URL(`..${pathname}`, import.meta.url);
  if (origin !== BASE || !fs.existsSync(file)) return new Response("", { status: 404 });
  return new Response(fs.readFileSync(file));
};

for (const id of ["invalid", "cycle", "denied"]) {
  test(`${id}: passes on the real runtime`, async () => {
    const result = await Checks.check(check(id), BASE);
    assert.equal(result.pass, true, result.lines.join("\n"));
  });
}
test("a run that reaches a shop it should not is reported as failed", async () => {
  const facts = await Checks.run(check("denied").runs[0], BASE);
  facts.shop = [{ host: "x" }];
  assert.equal(check("denied").judge([facts]).pass, false);
});
test("a key sent to the shop, or a shop that was never reached, fails the key check", async () => {
  const router = new URL(Checks.ROUTER).host;
  const shop = new URL(Checks.SHOP).host;
  const good = { error: "", answer: "", keyInTrace: false, shopRouter: "api.otari.ai", shop: [{ hasKey: false }], requests: [{ host: router, hasKey: true }, { host: shop, hasKey: false }], events: [{ kind: "model_call", phase: "start", origin: shop, routerHost: router }] };
  const judge = (change) => check("key").judge([{ ...good, ...change }]).pass;
  assert.equal(judge({}), true);
  assert.equal(judge({ requests: [...good.requests, { host: shop, hasKey: true }] }), false);
  assert.equal(judge({ shop: [] }), false);
  assert.equal(judge({ keyInTrace: true }), false);
  assert.equal(judge({ requests: [...good.requests, { host: "api.otari.ai", hasKey: false }] }), false);
});
test("the page's fetch is put back after a run", async () => {
  const before = globalThis.fetch;
  await Checks.check(check("invalid"), BASE);
  assert.equal(globalThis.fetch, before);
});
