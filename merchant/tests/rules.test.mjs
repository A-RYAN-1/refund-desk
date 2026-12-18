import assert from "node:assert/strict";
import test from "node:test";
import { SiteData } from "../js/site-data.js";

test("full refund inside the window", () => {
  const r = SiteData.check("apparel", 12, "unused");
  assert.equal(r.eligible, true); assert.equal(r.outcome, "full_refund"); assert.equal(r.days_left, 18);
});
test("window passed", () => {
  const r = SiteData.check("apparel", 31, "unused");
  assert.equal(r.eligible, false); assert.match(r.reason, /ended 1 day/);
});
test("opened electronics carries the fee", () => {
  const r = SiteData.check("electronics", 10, "opened");
  assert.equal(r.outcome, "refund_with_fee"); assert.equal(r.fee_percent, 15);
});
test("defective beats a closed window, but not for gift cards", () => {
  assert.equal(SiteData.check("sale_items", 50, "defective").eligible, true);
  assert.equal(SiteData.check("gift_cards", 1, "defective").eligible, false);
  assert.equal(SiteData.check("apparel", 61, "defective").eligible, false);
});
test("worn footwear inside 7 days is exchange only", () => {
  assert.equal(SiteData.check("footwear", 5, "worn").outcome, "exchange_only");
  assert.equal(SiteData.check("footwear", 8, "worn").eligible, false);
});
test("bad input is refused, not thrown", () => {
  assert.equal(SiteData.check("boats", 1, "unused").ok, false);
  assert.equal(SiteData.check("apparel", -1, "unused").ok, false);
  assert.equal(SiteData.check("apparel", 1, "shiny").ok, false);
});
