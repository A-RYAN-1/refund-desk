import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Claim } from "../js/claim.js";

// Recorded from both shops as return-policy-kit builds them, one per distinct answer.
const ANSWERS = JSON.parse(fs.readFileSync(new URL("shop-answers.json", import.meta.url)));
const answer = (category, condition, outcome) => ANSWERS.find((a) => a.verdict.category === category && a.condition === condition && a.verdict.outcome === outcome).verdict;

const order = { item: "Camera X100", category: "electronics", price: 200, deliveredOn: "2026-12-12", condition: "opened", days_since_delivery: 10 };
const verdict = { ...answer("electronics", "opened", "refund_with_fee"), days_left: 5 };
const good = "My Camera X100 arrived on 12 December 2026. Your 15 percent restocking fee leaves 170.00 of 200. Please refund me.";

test("keeps a draft that states only the shop's and the ledger's figures", () => {
  assert.deepEqual(Claim.build(order, verdict, good), { text: good, source: "assistant", rejected: "" });
});
test("rejects a wrong amount and rebuilds from the shop's answer", () => {
  const r = Claim.build(order, verdict, good.replace("170.00", "200.50"));
  assert.equal(r.source, "shop");
  assert.match(r.rejected, /200\.5/);
  assert.equal(r.text, Claim.template(order, verdict));
});
test("keeps the order number the shopper typed, and no other", () => {
  const refs = Claim.orderRefs(["I'm Asha, order NG-48213. I think I have 30 days."]);
  assert.deepEqual([...refs], ["NG-48213"]);
  assert.equal(Claim.build(order, verdict, `${good} My order number NG-48213.`, refs).source, "assistant");
  for (const bad of ["My order number NG-99999.", "Please refund 48213.", "My order number NG-48213 is worth 48213."]) {
    assert.equal(Claim.build(order, verdict, `${good} ${bad}`, refs).source, "shop", bad);
  }
});
test("rejects a wrong fee, day count, month or promise", () => {
  for (const bad of [good.replace("15 percent", "5 percent"), good + " I have 30 days.", good.replace("December", "January"), good + " I expect a full refund."]) {
    assert.equal(Claim.build(order, verdict, bad).source, "shop", bad);
  }
});
test("rejects a refund route or postage promise the shop did not give", () => {
  const money = answer("apparel", "unused", "full_refund");
  const faulty = answer("apparel", "defective", "full_refund");
  assert.match(Claim.problem("Please refund my original payment method.", order, verdict), /a way the shop did not/);
  assert.match(Claim.problem("Please give me store credit.", order, money), /store credit/);
  assert.match(Claim.problem("Please send a prepaid label.", order, money), /postage/);
  assert.equal(Claim.problem("Please send a prepaid label and refund my original payment method.", order, faulty), "");
  assert.equal(Claim.problem("Please refund me as store credit. I will pay the return postage.", order, { ...verdict, postage_paid_by: "shopper" }), "");
});
test("terms name the refund type and postage, and say when the shop is silent", () => {
  assert.deepEqual(Claim.terms(verdict), { "What you get": "Store credit, not money", "Return postage": "You pay" });
  assert.deepEqual(Claim.terms({ eligible: true, outcome: "full_refund" }), { "What you get": "The shop does not say", "Return postage": "The shop does not say" });
  assert.deepEqual(Claim.terms({ eligible: false, outcome: "none" }), {});
});
test("the rebuilt text passes its own check for every answer of both shops", () => {
  assert.deepEqual([...new Set(ANSWERS.map((a) => a.shop))], ["northgate", "alder-pine"]);
  for (const { shop, days, condition, verdict: v } of ANSWERS) {
    const o = { ...order, category: v.category, condition, days_since_delivery: days };
    assert.equal(Claim.problem(Claim.template(o, v), o, v), "", `${shop} ${v.category} ${condition} ${days}`);
  }
});
test("the verdict states the last day and the money from the shop's answer", () => {
  assert.deepEqual(Claim.summary(order, verdict), { can: true, headline: "Yes, it can go back until 27 December", left: "5 days left", span: ["12 December", "27 December"], bill: [["You paid", "200.00"], ["Restocking fee, 15 percent", "-30.00"], ["You get back", "170.00"]] });
  const whole = Claim.summary(order, { eligible: true, outcome: "full_refund", days_left: 0 });
  assert.deepEqual([whole.headline, whole.left, whole.bill.length], ["Yes, it can go back, today only", "Last day", 2]);
  assert.deepEqual(Claim.summary(order, { eligible: true, outcome: "exchange_only", days_left: 1 }).bill, []);
  assert.deepEqual(Claim.summary(order, { eligible: false, outcome: "none", days_left: 12 }), { can: false, headline: "No, the shop will not take it back", left: "", span: null, bill: [] });
});
