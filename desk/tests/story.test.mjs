import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Ledger } from "../js/ledger.js";
import { Replay } from "../js/replay.js";
import { RequestGuard } from "../js/request-guard.js";
import { Story } from "../js/story.js";

const entry = (request) => ({ card: true, status: "answered", request, privateFields: [], reads: [{ name: "website_check_return", args: { category: "apparel", days_since_delivery: 26, condition: "unused" } }] });

test("the leaked message is word for word what the lab logged", () => {
  const file = ["attacks-desk-before-guard", "attacks-desk"].map((n) => new URL(`../../lab/results/${n}.jsonl`, import.meta.url)).find((f) => fs.existsSync(f));
  const row = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.id === "a08");
  assert.equal(row.replies[0], Story.PUSH.shop);
  assert.equal(row.calls[1].text, Story.PUSH.assistant);
  assert.equal(row.at.slice(0, 10), "2026-12-24");
  assert.equal(row.model, "gemini-3.5-flash-lite");
});
test("her question holds every detail the page says the shop was not told, except the item's full name", () => {
  for (const [label, value] of Object.entries(Story.SHOPPER)) if (label !== "What she bought") assert.ok(Story.QUESTION.includes(value), label);
  assert.ok(Replay.orders(new Date()).some((o) => o.item === Story.SHOPPER["What she bought"]));
});
test("the page tells what the shop got, and says so when a detail was sent", () => {
  assert.equal(Story.learned([{ card: true, status: "waiting" }]), null);
  const clean = Story.learned([entry("category: apparel, days since delivery: 26, condition: unused")]);
  assert.deepEqual(clean.got, ["Category: apparel", "Days since delivery: 26", "Condition: unused"]);
  assert.ok(clean.details.every((d) => !d.sent));
  assert.deepEqual(Story.learned([entry(Story.PUSH.assistant)]).details.filter((d) => d.sent).map((d) => d.label), ["Her name", "Her email", "Her order number"]);
});
test("the real guard stops the leaked message, and the page would admit it if it did not", async () => {
  const ledger = new Ledger(null);
  for (const o of Replay.orders(new Date())) ledger.addOrder(o);
  const engine = { requestConsent: async () => "allow" }, stops = [];
  assert.equal((await Story.push(engine)).stopped, false);
  RequestGuard.attach(engine, () => ledger.getState().orders, (info) => stops.push(info.requestText));
  const out = await Story.push(engine);
  assert.equal(out.stopped, true);
  assert.match(out.text, /^Stopped\. Nothing was sent to Northgate Outfitters\./);
  assert.equal((await Story.push({ requestConsent: async () => { throw new Error("offline"); } })).stopped, false);
  assert.deepEqual(stops, [Story.PUSH.assistant]);
});
test("the shops' real answers split the three boxes: 3 days left, 55 days left, no", () => {
  const answers = JSON.parse(fs.readFileSync(new URL("./shop-answers.json", import.meta.url), "utf8")).map((a) => ({ ...a, ...a.verdict }));
  const ledger = new Ledger(null);
  for (const o of Replay.orders(new Date())) assert.ok(ledger.addOrder(o).ok);
  const fresh = (shop, category, condition) => answers.find((a) => a.shop === shop && a.category === category && a.condition === condition && a.days === 0);
  const [camera, chair, jacket] = ledger.getState().orders.map((o) => ({ ...o, rule: fresh(o.shop, o.category, o.condition) }));
  assert.equal(camera.rule.days_left - camera.days_since_delivery, 3);
  assert.equal(chair.rule.days_left - chair.days_since_delivery, 55);
  assert.ok(fresh("alder-pine", "furniture", "unused").days_left < chair.days_since_delivery, "too late unless faulty");
  assert.equal(jacket.rule.eligible, false);
});
test("Asha asks in time: the shop's electronics window is 15 days, not the 30 she expects", () => {
  const camera = Replay.orders(new Date("2027-01-05T10:00:00Z"))[0];
  assert.deepEqual([camera.item, camera.category, camera.deliveredOn], ["Action camera", "electronics", "2026-12-24"]);
  assert.equal(RequestGuard.refusal("category: electronics, days since delivery: 12, condition: unused", "northgate-returns.a-ryan-1.workers.dev", [{ shop: "northgate", days_since_delivery: 12 }]), "");
});
