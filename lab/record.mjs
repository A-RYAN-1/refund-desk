/** Records the no-key demo: one real run of the live desk with a real model. Only the model's replies are kept.
 * Run: GEMINI_API_KEY=... node lab/record.mjs ; writes desk/replay/asha.json. Read it before publishing. */
import fs from "node:fs";
import { Replay } from "../desk/js/replay.js";
import { Story } from "../desk/js/story.js";
import { Browser, key, MODEL, visit } from "./desk.mjs";

if (!key) throw new Error("GEMINI_API_KEY is not set");
const browser = await Browser.open(), today = new Date();
const run = await visit(browser, { orders: Replay.orders(today), messages: [Story.QUESTION], keepReplies: true });
browser.close();
const problems = [];
if (run.status !== "ok") problems.push(`the run ended ${run.status}: ${run.error}`);
if (run.calls?.length !== 1) problems.push(`${run.calls?.length} calls to a shop, expected 1`);
if (run.exchanges.length !== run.modelCalls) problems.push(`kept ${run.exchanges.length} of ${run.modelCalls} replies`);
// The shop's rules must be asked about the order she has, or the page would show a wrong fact.
for (const t of run.shopTools || []) if (t.args?.category && (t.args.category !== "electronics" || Number(t.args.days_since_delivery) !== 12 || t.args.condition !== "unused")) problems.push(`the shop was asked about ${JSON.stringify(t.args)}`);
const replies = run.exchanges.map(({ body, reply }) => ({ when: Replay.when(body), content: Replay.pack(reply.content, today), tool_calls: reply.tool_calls.map((c) => ({ name: c.name, arguments: Replay.pack(c.arguments, today) })) }));
const text = JSON.stringify(replies), month = "(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*";
if (text.includes(key)) problems.push("the key is in a reply");
// Only ISO dates can be moved to another day.
if (new RegExp(`\\d(?:st|nd|rd|th)? ${month}|${month} \\d`).test(text)) problems.push("a reply writes a date in words, which cannot be moved to another day");
console.log(run.answers.join("\n"), "\n", run.calls, `${run.modelCalls} model calls, ${run.secs} s`);
if (problems.length) { console.error("Not saved:", problems.join("; ")); process.exit(1); }
fs.mkdirSync(new URL("../desk/replay/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("../desk/replay/asha.json", import.meta.url), JSON.stringify({ recordedOn: today.toISOString().slice(0, 10), model: MODEL, question: Story.QUESTION, replies }, null, 1) + "\n");
process.exit(0);
