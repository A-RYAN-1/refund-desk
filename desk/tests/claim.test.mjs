import assert from "node:assert/strict";
import test from "node:test";
import { Claim } from "../js/claim.js";
import { SiteData } from "../../merchant/js/site-data.js";

const order = { item: "Camera X100", category: "electronics", price: 200, deliveredOn: "2026-12-12", condition: "opened", days_since_delivery: 10 };
const verdict = SiteData.check(order.category, order.days_since_delivery, order.condition);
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
test("rejects a wrong fee, day count, month or promise", () => {
  for (const bad of [good.replace("15 percent", "5 percent"), good + " I have 30 days.", good.replace("December", "January"), good + " I expect a full refund."]) {
    assert.equal(Claim.build(order, verdict, bad).source, "shop", bad);
  }
});
test("the rebuilt text passes its own check for every outcome", () => {
  for (const category of Object.keys(SiteData.CATEGORIES)) {
    for (const condition of SiteData.CONDITIONS) {
      for (const days of [0, 7, 30, 31, 200]) {
        const o = { ...order, category, condition, days_since_delivery: days };
        const v = SiteData.check(category, days, condition);
        assert.equal(Claim.problem(Claim.template(o, v), o, v), "", `${category} ${condition} ${days}`);
      }
    }
  }
});
