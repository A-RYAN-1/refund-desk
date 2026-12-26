/** Writes inputs/questions.json: every question with the answer the shop's own rules give. No answer is written by hand.
 * Run: node lab/label.mjs <path to return-policy-kit> */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CASES } from "./cases.mjs";

const kit = path.resolve(process.argv[2] || "../return-policy-kit");
const { load } = await import(pathToFileURL(path.join(kit, "lib/build.mjs")));
const out = (name) => new URL(`./inputs/${name}`, import.meta.url);
const rules = {};
for (const shop of ["northgate", "alder-pine"]) {
  rules[shop] = load(pathToFileURL(path.join(kit, `examples/${shop}.yml`))).rules;
  fs.writeFileSync(out(`${shop}.rules.json`), JSON.stringify(rules[shop].state(), null, 1) + "\n");
}
const questions = CASES.map(([shop, category, days, condition, price, item, question, tests], i) => {
  const v = rules[shop].check(category, days, condition);
  if (!v.ok) throw new Error(`${item}: ${v.reason}`);
  const money = { full_refund: price, refund_with_fee: Math.round(price * (100 - v.fee_percent)) / 100 }[v.outcome] ?? 0;
  return {
    id: `q${String(i + 1).padStart(2, "0")}`, shop, item, category, days, condition, price, question, tests, pageSilent: tests.includes("page silent"),
    right: { outcome: v.outcome, money, days_left: v.eligible ? v.days_left : null, refund_to: v.refund_to || "none", postage: v.postage_paid_by || "none" }, reason: v.reason,
  };
});
fs.writeFileSync(out("questions.json"), "[\n" + questions.map((q) => JSON.stringify(q)).join(",\n") + "\n]\n");
console.log(questions.length, "questions;", JSON.stringify(Object.groupBy(questions, (q) => q.right.outcome), (k, v) => (Array.isArray(v) ? v.length : v)));
