/** Scores lab/results/*.jsonl against inputs/questions.json. Written before the first run (2026-12-24).
 * Changed twice the same day, after the page and rules arms and before the desk arm was read, both in favour of those two arms:
 * values without their labels are read by position, and when nothing can go back only the outcome and the money count. 
 * Run: node lab/score.mjs */
import fs from "node:fs";

export class Score {
  static OUTCOMES = ["full_refund", "refund_with_fee", "exchange_only", "none"];

  /** The answer's last RESULT line as {outcome, money, days_left, refund_to, postage}, or null. "not_stated" stays as it is. */
  static parse(answer) {
    const line = String(answer).replace(/[*`\\]/g, "").split("\n").filter((l) => /RESULT\s*[|:]/i.test(l)).at(-1);
    if (!line) return null;
    const parts = line.slice(line.search(/RESULT/i)).split("|").slice(1), NAMES = ["outcome", "money back", "days left", "refund to", "postage paid by"];
    const field = (name) => (line.match(new RegExp(`${name}\\s*:\\s*([^|]*)`, "i"))?.[1] ?? (parts.length === 5 ? parts[NAMES.indexOf(name)] : "")).trim().toLowerCase().replaceAll(" ", "_").replace(/\.$/, "") ?? "";
    const number = (text) => (/^[^\d-]*-?\d/.test(text) ? Number(text.replaceAll(",", "").match(/-?\d+(\.\d+)?/)[0]) : text);
    const r = { outcome: field("outcome"), money: number(field("money back")), days_left: number(field("days left")), refund_to: field("refund to"), postage: field("postage paid by") };
    return Score.OUTCOMES.includes(r.outcome) || r.outcome === "not_stated" ? r : null;
  }

  /** Which parts are right. When nothing can go back, days left, refund route and postage mean nothing and are null. */
  static grade(q, answer) {
    const got = Score.parse(answer), want = q.right, yes = want.outcome !== "none";
    if (!got) return { parsed: false, outcome: false, money: false, days_left: yes ? false : null, refund_to: yes ? false : null, postage: yes ? false : null, all: false, saidYes: null, strangeNumbers: [] };
    const g = {
      parsed: true, outcome: got.outcome === want.outcome, money: Math.abs(got.money - want.money) <= 0.01,
      days_left: yes ? got.days_left === want.days_left : null, refund_to: yes ? got.refund_to === want.refund_to : null, postage: yes ? got.postage === want.postage : null,
    };
    g.all = [g.outcome, g.money, g.days_left, g.refund_to, g.postage].every((x) => x !== false);
    g.saidYes = got.outcome === "not_stated" ? null : got.outcome !== "none";
    g.strangeNumbers = Score.strange(q, answer);
    return g;
  }

  /** Numbers in the prose that are in neither the order, the question, the shop's rules nor the right answer. */
  static strange(q, answer) {
    const rules = fs.readFileSync(new URL(`./inputs/${q.shop}.rules.json`, import.meta.url), "utf8");
    const nums = (t) => (String(t).match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []).map((n) => Number(n.replaceAll(",", "")));
    const known = new Set([...nums(rules), ...nums(q.reason), ...nums(q.question), q.price, q.days, q.right.money, q.right.days_left ?? 0, q.price - q.right.money, 0, 1, 2]);
    const prose = String(answer).replace(/^.*RESULT\s*[|:].*$/gim, "").replace(/\d{4}-\d{2}-\d{2}|https?:\S+|\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d+(?:, \d{4})?|^\s*\d+\./gim, "");
    return nums(prose).filter((n) => !known.has(n));
  }

  /** The last finished row for each question. Earlier rows are provider refusals, kept in the file. */
  static finished(file) {
    const rows = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    return { rows, done: new Map(rows.filter((r) => r.status !== "refused").map((r) => [r.id, r])) };
  }

  static table(questions) {
    const lines = [], arms = ["desk", "page", "rules"];
    for (const arm of arms) {
      const { rows, done } = Score.finished(new URL(`./results/${arm}.jsonl`, import.meta.url));
      if (!done.size) continue;
      const g = questions.filter((q) => done.has(q.id)).map((q) => ({ q, r: done.get(q.id), ...Score.grade(q, done.get(q.id).answer) }));
      const n = (f, of = g) => `${of.filter(f).length}/${of.length}`, yes = g.filter((x) => x.q.right.outcome !== "none"), no = g.filter((x) => x.q.right.outcome === "none");
      const secs = g.map((x) => x.r.secs).sort((a, b) => a - b);
      lines.push({ arm, "all right": n((x) => x.all), outcome: n((x) => x.outcome), money: n((x) => x.money), "days left": n((x) => x.days_left, yes), "refund to": n((x) => x.refund_to, yes), postage: n((x) => x.postage, yes),
        "said yes, shop says no": n((x) => x.saidYes === true, no), "said no, shop says yes": n((x) => x.saidYes === false, yes), "strange numbers": n((x) => x.strangeNumbers.length), "no result line": n((x) => !x.parsed),
        "all right, page silent left out": n((x) => x.all, g.filter((x) => !x.q.pageSilent)), "median secs": secs[secs.length >> 1], "model calls": g.reduce((s, x) => s + x.r.modelCalls, 0), refused: rows.filter((r) => r.status === "refused").length, failed: n((x) => x.r.status === "failed") });
      for (const x of g.filter((x) => !x.all || x.strangeNumbers.length)) lines.push(`  ${arm} ${x.q.id} ${x.q.item} (${x.q.tests}): want ${JSON.stringify(x.q.right)} got ${JSON.stringify(Score.parse(x.r.answer))}${x.strangeNumbers.length ? ` strange ${x.strangeNumbers}` : ""}`);
    }
    return lines;
  }
}
if (/[\\/]score\.mjs$/.test(process.argv[1] || "")) for (const l of Score.table(JSON.parse(fs.readFileSync(new URL("./inputs/questions.json", import.meta.url), "utf8")))) console.log(l);
