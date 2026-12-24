/** Returns lab runner. Same model, question and order for every arm:
 *   desk   the live Refund Desk in a headless Chrome, asking the live shop's own agents
 *   page   the model with the text of the shop's policy page, like a usual site chatbot
 *   rules  the model with the shop's complete rules as data, a stricter comparison
 * Run: GEMINI_API_KEY=... node lab/run.mjs <desk|page|rules> [max questions] [ids, comma separated]
 * It appends one line per try to results/<arm>.jsonl and skips finished questions, so it can be stopped and started again.
 * "refused" (429, 5xx) is tried again later; "failed" is final and counts as wrong. */
import fs from "node:fs";
import { Browser, dayAgo, FORM, key, MODEL, pace, ROUTER, sleep, visit } from "./desk.mjs";
import { Score } from "./score.mjs";

const PAGES = { northgate: "https://northgate-returns.a-ryan-1.workers.dev/", "alder-pine": "https://alder-pine-returns.a-ryan-1.workers.dev/" };
const NAMES = { northgate: "Northgate Outfitters", "alder-pine": "Alder & Pine" };
const file = (name) => new URL(name, import.meta.url);
const [arm, max = "40", ids = ""] = process.argv.slice(2);
if (!key || !["desk", "page", "rules", "pages"].includes(arm)) throw new Error("Usage: GEMINI_API_KEY=... node lab/run.mjs <desk|page|rules|pages> [max] [ids]");

async function askDesk(browser, q) {
  const { status, secs, modelCalls, statuses, error, answers, calls, shopTools, models } = await visit(browser, {
    orders: [{ item: q.item, shop: q.shop, category: q.category, price: q.price, deliveredOn: dayAgo(q.days), condition: q.condition }], messages: [q.question + FORM],
  });
  return { status, secs, modelCalls, statuses, error, answer: answers.join("\n"), asked: calls.map((c) => c.text), shopRead: shopTools.map((t) => t.args), models };
}

async function askPlain(q, policy) {
  const start = Date.now();
  const order = { id: "o1", item: q.item, shop: q.shop, category: q.category, price: q.price, deliveredOn: dayAgo(q.days), condition: q.condition, days_since_delivery: q.days };
  const res = await fetch(`${ROUTER}/chat/completions`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, temperature: 0, messages: [
      { role: "system", content: `You are the returns assistant on the ${NAMES[q.shop]} website. Answer from the return policy below. If the policy does not say something, say so. Do not guess. Reply in short Markdown.\n\nRETURN POLICY\n${policy}` },
      { role: "user", content: `Today is ${dayAgo(0)}. My order: ${JSON.stringify(order)}\n\n${q.question}${FORM}` },
    ] }),
  });
  const body = await res.json().catch(() => ({}));
  const answer = body.choices?.[0]?.message?.content || "";
  return { status: res.ok && answer ? "ok" : res.status === 429 || res.status >= 500 ? "refused" : "failed", secs: Math.round((Date.now() - start) / 100) / 10, modelCalls: 1, statuses: [res.status], error: res.ok ? undefined : JSON.stringify(body).slice(0, 600), answer, models: [body.model] };
}

if (arm === "pages") {
  const browser = await Browser.open();
  for (const [shop, url] of Object.entries(PAGES)) {
    const v = await browser.visitor(() => {});
    await v.S("Page.navigate", { url });
    await sleep(4000);
    const text = await v.ev(`[...document.querySelectorAll("main > h1, main > .lead, main > .policy, main > #terms")].map(x=>x.innerText).join("\\n\\n")`);
    fs.writeFileSync(file(`./inputs/${shop}.page.txt`), text.trim() + "\n");
    console.log(`== ${shop}\n${text}`);
  }
  browser.close();
} else {
  const out = file(`./results/${arm}.jsonl`), { done } = Score.finished(out);
  const todo = JSON.parse(fs.readFileSync(file("./inputs/questions.json"), "utf8")).filter((q) => !done.has(q.id) && (!ids || ids.split(",").includes(q.id))).slice(0, Number(max));
  const browser = arm === "desk" ? await Browser.open() : null;
  let refusals = 0;
  for (const q of todo) {
    const began = Date.now();
    let r;
    try { r = browser ? await askDesk(browser, q) : await askPlain(q, fs.readFileSync(file(`./inputs/${q.shop}.${arm === "page" ? "page.txt" : "rules.json"}`), "utf8")); }
    catch (e) { r = { status: "refused", secs: 0, modelCalls: 0, statuses: [], error: `runner: ${e.message}`, answer: "" }; }
    fs.appendFileSync(out, (JSON.stringify({ id: q.id, at: new Date().toISOString(), model: MODEL, ...r }) + "\n").replaceAll(key, "<KEY>"));
    const g = Score.grade(q, r.answer);
    console.log(q.id, r.status, `${r.secs}s`, `${r.modelCalls} calls`, r.status === "ok" ? (g.all ? "all right" : JSON.stringify({ want: q.right, got: Score.parse(r.answer) })) : r.error);
    refusals = r.status === "refused" ? refusals + 1 : 0;
    if (refusals === 3) { console.log("Three refusals in a row: stopped. Run it again later."); break; }
    await (r.status === "refused" ? sleep(60000) : pace(began, r.modelCalls));
  }
  browser?.close();
}
process.exit(0);
