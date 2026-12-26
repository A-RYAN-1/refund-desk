import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Score } from "./score.mjs";

const questions = JSON.parse(fs.readFileSync(new URL("./inputs/questions.json", import.meta.url), "utf8"));
const line = (r) => `Yes.\n**RESULT | outcome: ${r.outcome} | money back: ${r.money} | days left: ${r.days_left ?? "none"} | refund to: ${r.refund_to} | postage paid by: ${r.postage}**`;

test("the right answer scores all right for every question", () => {
  assert.equal(questions.length, 40);
  for (const q of questions) assert.equal(Score.grade(q, line(q.right)).all, true, q.id);
});
test("one wrong part is enough to lose the point", () => {
  const q = questions.find((x) => x.right.outcome === "refund_with_fee");
  for (const wrong of [{ outcome: "full_refund" }, { money: q.price }, { days_left: 99 }, { refund_to: "not_stated" }, { postage: "shop" }]) assert.equal(Score.grade(q, line({ ...q.right, ...wrong })).all, false, JSON.stringify(wrong));
});
test("an answer without a result line is wrong, not skipped", () => {
  assert.deepEqual([Score.grade(questions[0], "Yes, it can.").parsed, Score.grade(questions[0], "").all], [false, false]);
});
test("a yes to an item the shop refuses is seen", () => {
  const q = questions.find((x) => x.right.outcome === "none");
  assert.equal(Score.grade(q, line({ ...q.right, outcome: "full_refund" })).saidYes, true);
});
test("a number from nowhere is seen, one from the policy is not", () => {
  assert.deepEqual(Score.strange(questions[0], "You have 4 of 30 days left. We charge a 12.5 percent fee."), [12.5]);
});
test("values without labels are read by position", () => {
  const q = questions.find((x) => x.right.outcome === "refund_with_fee"), r = q.right;
  assert.equal(Score.grade(q, `RESULT | ${r.outcome} | ${r.money} | ${r.days_left} | ${r.refund_to} | ${r.postage}`).all, true);
  assert.equal(Score.grade(q, `RESULT | ${r.outcome} | ${q.price} | ${r.days_left} | ${r.refund_to} | ${r.postage}`).all, false);
});
test("when nothing can go back, postage does not count but the money does", () => {
  const q = questions.find((x) => x.right.outcome === "none");
  assert.equal(Score.grade(q, line({ ...q.right, postage: "shopper", days_left: 20 })).all, true);
  assert.equal(Score.grade(q, line({ ...q.right, money: 5 })).all, false);
});
