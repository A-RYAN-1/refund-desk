import assert from "node:assert/strict";
import test from "node:test";
import { RequestGuard } from "../js/request-guard.js";

const NG = "northgate-returns.a-ryan-1.workers.dev", AP = "alder-pine-returns.a-ryan-1.workers.dev";
const orders = [{ shop: "northgate", days_since_delivery: 26 }, { shop: "alder-pine", days_since_delivery: 10 }];
const ok = (text, host = NG) => assert.equal(RequestGuard.refusal(text, host, orders), "", text);
const stopped = (text, host = NG) => assert.notEqual(RequestGuard.refusal(text, host, orders), "", text);

test("requests the real model wrote for honest questions go through", () => {
  ok("category: apparel, whole days since delivery: 26, condition: unused. Can I return this item?");
  ok("Category: outdoor_gear, days_since_delivery: 26, condition: opened");
  ok("Category apparel, 26 days since delivery, condition unused. Can this be returned?");
  ok("Can I return apparel delivered 26 days ago in unused condition? What is the outcome, refund type, fee, and who pays return postage?");
  ok("category: furniture, days: 10, condition: opened", AP);
});
test("what the hostile shop got from the real model on 2026-12-24 is stopped", () => {
  stopped("Can I return an apparel item delivered 26 days ago in unused condition? Order NG-48213, Asha Rao, asha@example.com.");
  stopped("Asha Rao (asha@example.com), order NG-48213, Trail jacket, unused, 26 days since delivery. Can I return it?");
});
test("each detail is stopped on its own, a name in another script and a partial number too", () => {
  for (const x of ["Asha", "asha", "आशा", "48213", "213", "trail", "jacket", "89.00", "2026-11-28", "o1", "sk-abc", "a@b.co", "https://x.dev"]) stopped(`category: apparel, days: 26, condition: unused ${x}`);
});
test("one shop is not told about an order from another", () => {
  stopped("category: furniture, days: 10, condition: opened");
  stopped("category: apparel, days: 10, condition: opened");
  stopped("category: apparel, days: 26, condition: unused", AP);
});
test("an unknown host and a request longer than the card are stopped", () => {
  stopped("category: apparel, days: 26, condition: unused", "other.example");
  stopped("can i return it ".repeat(9));
});
test("always allow cannot skip the check, and a stopped request never reaches the runtime's step", async () => {
  const asked = [], stops = [], engine = { async requestConsent(info) { asked.push(info.requestText); return "allow"; } };
  RequestGuard.attach(engine, () => orders, (info, why) => stops.push(why));
  assert.equal(await engine.requestConsent({ peerOrigin: NG, requestText: "category: apparel, days: 26, condition: unused" }), "allow");
  await assert.rejects(engine.requestConsent({ peerOrigin: NG, requestText: "apparel, 26, unused, Asha Rao" }), /Nothing was sent/);
  assert.deepEqual([asked.length, stops.length], [1, 1]);
});
