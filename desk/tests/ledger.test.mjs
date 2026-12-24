import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Ledger } from "../js/ledger.js";

const clock = () => new Date("2026-12-18T10:00:00Z");
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const good = { item: "Trail jacket", shop: "northgate", category: "apparel", price: 89, deliveredOn: "2026-12-06", condition: "unused" };

test("adds an order and computes days", () => {
  const l = new Ledger(mem(), clock);
  const r = l.addOrder(good);
  assert.equal(r.ok, true);
  assert.equal(l.getState().orders[0].days_since_delivery, 12);
  assert.equal(l.getState().shops[0].returnsPage.startsWith("https://"), true);
});
test("refuses bad input without changing anything", () => {
  const l = new Ledger(mem(), clock);
  for (const bad of [{ ...good, item: "" }, { ...good, shop: "x" }, { ...good, category: "boats" }, { ...good, deliveredOn: "2027-01-01" }, { ...good, deliveredOn: "nope" }, { ...good, price: -1 }, { ...good, condition: "shiny" }]) {
    assert.equal(l.addOrder(bad).ok, false);
  }
  assert.equal(l.getState().orders.length, 0);
  assert.equal(l.getState().version, 0);
});
test("each shop has its own categories and its own assistant", () => {
  const l = new Ledger(mem(), clock);
  assert.match(l.addOrder({ ...good, shop: "alder-pine" }).reason, /Alder & Pine must be one of: furniture/);
  assert.equal(l.addOrder({ ...good, category: "furniture" }).field, "category");
  l.addOrder(good);
  l.addOrder({ ...good, item: "Armchair", shop: "alder-pine", category: "furniture" });
  assert.deepEqual(l.getState().orders.map((o) => o.ask), ["northgate_returns", "alder_pine_returns"]);
});
test("the network, its card labels and the allowed list name exactly the ledger's shops", () => {
  const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url)));
  const network = read("refund_desk.network.json");
  const urls = Object.values(Ledger.SHOPS).map((s) => s.page + s.assistant);
  assert.deepEqual(network.tools[0].tools.filter((t) => t.startsWith("https:")), urls);
  assert.deepEqual(Object.keys(network.link_labels), urls);
  assert.deepEqual(read("agent-manifest.json").allowed_peers, Object.values(Ledger.SHOPS).map((s) => new URL(s.page).origin));
});
test("persists through storage", () => {
  const s = mem();
  new Ledger(s, clock).addOrder(good);
  assert.equal(new Ledger(s, clock).getState().orders.length, 1);
});
test("filing is checked, versioned and happens once", () => {
  const l = new Ledger(mem(), clock);
  const { order } = l.addOrder(good);
  const v = l.getState().version;
  assert.equal(l.markFiled(order.id, v - 1, "x").ok, false);
  assert.equal(l.markFiled("nope", v, "x").ok, false);
  const f = l.markFiled(order.id, v, "Full refund within 30 days");
  assert.equal(f.ok, true); assert.equal(f.receipt.filedOn, "2026-12-18");
  assert.equal(l.markFiled(order.id, l.getState().version, "x").ok, false);
});
test("the ledger stores no personal fields", () => {
  const l = new Ledger(mem(), clock);
  l.addOrder({ ...good, name: "A", email: "a@b.c" });
  assert.deepEqual(Object.keys(l.getState().orders[0]).sort(), ["ask", "category", "claim", "condition", "days_since_delivery", "deliveredOn", "id", "item", "price", "shop"]);
});
test("the assistant has no way to change a saved condition", async () => {
  const { registerActions } = await import("../site-actions.js");
  const names = [];
  registerActions({ register: (a) => names.push(a.name) });
  assert.deepEqual(names.sort(), ["add_order", "get_orders", "mark_claim_filed", "save_claim"]);
  for (const file of ["agent-manifest.json", "refund_desk.network.json"]) assert.doesNotMatch(fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), /set_condition/);
});
