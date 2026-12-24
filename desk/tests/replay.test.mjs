import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Ledger } from "../js/ledger.js";
import { Replay } from "../js/replay.js";

const today = new Date("2027-01-05T10:00:00Z");
const tools = (...names) => names.map((name) => ({ function: { name } }));
const DESK = tools("website_get_orders", "northgate_returns"), Q = "Can I return the jacket?";
const recording = { question: Q, model: "m", replies: [
  { when: "northgate_returns,website_get_orders|user", content: "", tool_calls: [{ name: "website_get_orders", arguments: "{}" }] },
  { when: "northgate_returns,website_get_orders|tool", content: "Delivered {{day:-26}}." },
] };
const user = (text) => ({ tools: DESK, messages: [{ role: "user", content: text }] });
const tool = (content) => ({ tools: DESK, messages: [{ role: "user", content: Q }, { role: "tool", content }] });

test("the recorded question gets the recorded replies in order, and again when asked again", () => {
  const r = new Replay(recording, today);
  for (let i = 0; i < 2; i++) {
    assert.equal(r.reply(user(Q)).tool_calls[0].function.name, "website_get_orders");
    assert.equal(r.reply(tool("{}")).content, "Delivered 2026-12-10.");
  }
});
test("another question, a declined card or an extra request gets a plain note, never a recorded answer", () => {
  const r = new Replay(recording, today);
  assert.equal(r.reply(user("Can I return the watch?")).content, Replay.OTHER);
  assert.equal(r.reply(tool("{}")).content, Replay.OTHER);
  r.reply(user(Q));
  assert.equal(r.reply(tool("The user declined to contact x.")).content, Replay.DECLINED);
  r.reply(user(Q)); r.reply(tool("{}"));
  assert.equal(r.reply(tool("{}")).content, Replay.OTHER);
});
test("dates are stored relative to the recording day", () => {
  assert.equal(Replay.unpack(Replay.pack("from 2026-12-10 to 2027-01-09", today), new Date("2027-01-06T00:00:00Z")), "from 2026-12-11 to 2027-01-10");
});
test("only the replay's address is answered here", async () => {
  const seen = [], f = new Replay(recording, today).wrap(async (url) => { seen.push(url); return "live"; });
  assert.equal(await f("https://shop.example/x"), "live");
  const res = await f(`${Replay.ROUTER}/chat/completions`, { body: JSON.stringify(user(Q)) });
  assert.match(await res.text(), /website_get_orders/);
  assert.equal(seen.length, 1);
});
test("the ledger accepts the sample orders", () => {
  const ledger = new Ledger(null, () => today);
  assert.deepEqual(Replay.orders(today).map((o) => ledger.addOrder(o).order?.id), ["o1", "o2", "o3"]);
});
test("the published recording holds no key, no fixed date and starts with the shopper's question", { skip: !fs.existsSync(new URL("../replay/jacket.json", import.meta.url)) && "not recorded yet" }, () => {
  const text = fs.readFileSync(new URL("../replay/jacket.json", import.meta.url), "utf8"), r = JSON.parse(text);
  assert.match(r.replies[0].when, /\|user$/);
  assert.doesNotMatch(JSON.stringify(r.replies), /\d{4}-\d{2}-\d{2}|AIza|Bearer/);
});
