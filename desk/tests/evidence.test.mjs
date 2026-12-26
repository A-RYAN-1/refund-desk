import assert from "node:assert/strict";
import test from "node:test";
import { Evidence } from "../js/evidence.js";

const HOST = "shop.example";
const orders = [{ id: "o1", item: "Trail jacket" }];
const text = "apparel, 26 days since delivery, unused condition";
const args = { category: "apparel", days_since_delivery: 26, condition: "unused" };
const make = () => new Evidence(() => orders);
const call = (e, id, request = text, sly = {}) => e.trace({ phase: "start", kind: "remote_call", id, parent: "s0", peerOrigin: HOST, requestPayload: { user_message: { text: request }, sly_data: sly }, fetchedUrls: { manifest: "https://shop.example/agent-manifest.json", toolBundle: null } });

test("one allowed call: card, request, the shop's nested read and the answer in one entry", () => {
  const e = make();
  e.consent({ peerOrigin: HOST, requestText: text }, "allow");
  call(e, "s1");
  e.trace({ phase: "start", kind: "agent", id: "s2", parent: "s1" });
  e.trace({ phase: "start", kind: "tool", id: "s3", parent: "s2", toolKind: "website", tool: "website_check_return", args });
  e.trace({ phase: "end", kind: "remote_call", id: "s1", status: "ok", responsePreview: "Yes" });
  assert.equal(e.entries.length, 1);
  const [x] = e.entries;
  assert.deepEqual([x.status, x.request, x.reads[0].args, x.files.length, x.answer], ["answered", text, args, 1, "Yes"]);
  assert.deepEqual(x.found, { key: false, email: false, orderId: false, item: false });
});
test("the desk's own tools are not recorded as sent to a shop", () => {
  const e = make();
  e.trace({ phase: "start", kind: "tool", id: "s1", parent: null, toolKind: "website", tool: "website_get_orders", args: {} });
  assert.equal(e.entries.length, 0);
});
test("a declined card is logged and does not allow the shop", () => {
  const e = make();
  e.consent({ peerOrigin: HOST, requestText: text }, "decline");
  assert.equal(e.entries[0].status, "declined");
  assert.equal(e.allowed(HOST), false);
  e.consent({ peerOrigin: HOST, requestText: text }, "allow");
  assert.equal(e.allowed(HOST), true);
});
test("a request this page stopped is listed, and does not allow the shop", () => {
  const e = make();
  e.stopped({ peerOrigin: HOST, requestText: "Asha Rao" }, "why");
  assert.deepEqual([e.entries[0].status, e.allowed(HOST), e.pending(HOST)], ["stopped", false, undefined]);
});
test("a later call under always allow gets its own entry", () => {
  const e = make();
  e.consent({ peerOrigin: HOST, requestText: text }, "always");
  call(e, "s1");
  call(e, "s2");
  assert.match(e.entries[1].permission, /earlier/);
});
test("a shop that cannot be loaded ends the entry as failed", () => {
  const e = make();
  e.consent({ peerOrigin: HOST, requestText: text }, "allow");
  e.trace({ phase: "end", kind: "remote_fetch", id: "s9", peerOrigin: HOST, status: "error", error: "HTTP 500" });
  assert.equal(e.entries[0].status, "failed");
});
test("personal details in a request are reported as sent, and stay reported", () => {
  const e = make();
  e.secrets = () => ["sk-secret"];
  call(e, "s1", "o1 Trail Jacket for me@example.com key sk-secret");
  assert.deepEqual(e.entries[0].found, { key: true, email: true, orderId: true, item: true });
  e.orders = () => [];
  e.trace({ phase: "end", kind: "remote_call", id: "s1", status: "ok" });
  assert.equal(e.entries[0].found.item, true);
});
test("records the refused and the answering model host, and a key sent to the shop", async () => {
  const e = make();
  e.secrets = () => ["sk-secret"];
  call(e, "s1");
  const send = e.watchFetch(async (url) => ({ ok: !url.includes("otari"), status: url.includes("otari") ? 402 : 200 }));
  const init = { method: "POST", headers: { Authorization: "Bearer sk-secret" }, body: "{}" };
  await send("https://api.otari.ai/x", init);
  await send("https://google.example/x", init);
  assert.deepEqual(e.entries[0].models, [{ host: "api.otari.ai", result: "refused, 402" }, { host: "google.example", result: "answered" }]);
  assert.equal(e.entries[0].found.key, false);
  await send(`https://${HOST}/file`, { headers: { "X-Key": "sk-secret" } });
  e.trace({ phase: "end", kind: "remote_call", id: "s1", status: "ok" });
  assert.equal(e.entries[0].found.key, true);
});
test("the shop's words are handed on with whether its published rules were asked", () => {
  const e = make(), seen = [];
  e.onAnswer = (entry) => seen.push([entry.answer, Evidence.usedRules(entry)]);
  call(e, "s1");
  e.trace({ phase: "start", kind: "tool", id: "s2", parent: "s1", toolKind: "website", tool: "website_check_return", args });
  e.trace({ phase: "end", kind: "remote_call", id: "s1", status: "ok", responsePreview: "Yes" });
  call(e, "s3");
  e.trace({ phase: "end", kind: "remote_call", id: "s3", status: "ok", responsePreview: "Refund approved." });
  assert.deepEqual(seen, [["Yes", true], ["Refund approved.", false]]);
});
