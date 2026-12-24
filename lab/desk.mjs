/** Drives the live Refund Desk in a headless Chrome with a real model. Shared by both labs. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MODEL = "gemini-3.5-flash-lite", ROUTER = "https://generativelanguage.googleapis.com/v1beta/openai", DESK = "https://refund-desk.a-ryan-1.workers.dev";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const key = process.env.GEMINI_API_KEY, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const dayAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/** Added to every returns lab question, so a script can score the answer. */
export const FORM = `

End with one line in exactly this form, and write not_stated for anything you were not told:
RESULT | outcome: full_refund, refund_with_fee, exchange_only or none | money back: a number, 0 if none | days left: a number, or none | refund to: original_payment, store_credit or none | postage paid by: shop, shopper or none`;

/** The free key allows 15 model calls a minute: wait until the calls just made fit in it. */
export const pace = (began, calls) => sleep(Math.max(0, calls * 4200 - (Date.now() - began)));

export class Browser {
  static async open() {
    const b = new Browser();
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lab-"));
    b.chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
    let url;
    for (let i = 0; i < 80 && !url; i++) { await sleep(250); try { const [port, p] = fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").trim().split("\n"); url = `ws://127.0.0.1:${port}${p}`; } catch { /* not up yet */ } }
    b.ws = new WebSocket(url);
    await new Promise((r) => (b.ws.onopen = r));
    b.id = 0; b.wait = new Map(); b.on = new Map();
    b.ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (!m.id) return b.on.get(m.sessionId)?.(m); const [ok, no] = b.wait.get(m.id); b.wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); };
    return b;
  }

  send(method, params = {}, sessionId) { return new Promise((ok, no) => { this.wait.set(++this.id, [ok, no]); this.ws.send(JSON.stringify({ id: this.id, method, params, sessionId })); }); }

  /** A fresh visitor: own storage, nothing left from the last question. */
  async visitor(onEvent) {
    const { browserContextId } = await this.send("Target.createBrowserContext");
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", browserContextId, width: 1440, height: 900 });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    this.on.set(sessionId, onEvent);
    const S = (m, p) => this.send(m, p, sessionId);
    const ev = async (expression) => { const r = await S("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
    await S("Page.enable"); await S("Runtime.enable"); await S("Network.enable");
    return { S, ev, close: () => this.send("Target.disposeBrowserContext", { browserContextId }) };
  }

  close() { this.ws.close(); this.chrome.kill(); }
}

/** Put a streamed model reply together: its text and its tool calls. */
export function assemble(sse) {
  const reply = { content: "", tool_calls: [] };
  for (const line of sse.split("\n").filter((l) => l.startsWith("data:") && !l.includes("[DONE]"))) {
    const delta = JSON.parse(line.slice(5)).choices?.[0]?.delta || {};
    reply.content += delta.content || "";
    for (const c of delta.tool_calls || []) {
      const at = c.index ?? reply.tool_calls.length;
      reply.tool_calls[at] ||= { name: "", arguments: "" };
      reply.tool_calls[at].name += c.function?.name || "";
      reply.tool_calls[at].arguments += c.function?.arguments || "";
    }
  }
  return reply;
}

/** One visit by a new shopper, who presses Allow on every card and declines every "record as filed" dialog.
 * :param orders: what is in the ledger. :param messages: sent one after the other.
 * :param files: {url: body} served instead of the live file, for test builds.
 * :param keepReplies: also return every model request and reply, as exchanges.
 * :return: the answers and everything the runtime's trace says went to a shop. */
export async function visit(browser, { orders, messages, files = {}, keepReplies = false }) {
  const statuses = [], requests = [], modelIds = new Set(), exchanges = [];
  const v = await browser.visitor((m) => {
    if (m.method === "Network.responseReceived" && m.params.response.url.startsWith(ROUTER) && m.params.type !== "Preflight") statuses.push(m.params.response.status);
    if (m.method === "Network.requestWillBeSent") requests.push({ url: m.params.request.url, method: m.params.request.method, body: m.params.request.postData || "", headers: JSON.stringify(m.params.request.headers) });
    if (keepReplies && m.method === "Network.responseReceived" && m.params.response.url.startsWith(ROUTER) && m.params.type !== "Preflight") modelIds.add(m.params.requestId);
    if (m.method === "Network.loadingFinished" && modelIds.has(m.params.requestId)) {
      const { requestId } = m.params, at = exchanges.push(null) - 1;
      exchanges[at] = Promise.all([v.S("Network.getRequestPostData", { requestId }), v.S("Network.getResponseBody", { requestId })])
        .then(([sent, got]) => ({ body: JSON.parse(sent.postData), reply: assemble(got.base64Encoded ? Buffer.from(got.body, "base64").toString("utf8") : got.body) }));
    }
    if (m.method === "Fetch.requestPaused") {
      const body = files[m.params.request.url.split("?")[0]];
      const type = /\.json/.test(m.params.request.url) ? "application/json" : "text/javascript";
      v.S("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" }], body: Buffer.from(body).toString("base64") });
    }
  });
  try {
    if (Object.keys(files).length) await v.S("Fetch.enable", { patterns: Object.keys(files).map((url) => ({ urlPattern: url + "*" })) });
    await v.S("Page.addScriptToEvaluateOnNewDocument", { source: `if(location.origin===${JSON.stringify(DESK)})for(const [k,x] of Object.entries(${JSON.stringify({ "nsweb-byok-tab-key": key, "nsweb-byok-key": key, "nsweb-byok-router": ROUTER, "nsweb-byok-model": MODEL })}))sessionStorage.setItem(k,x)` });
    await v.S("Page.navigate", { url: DESK + "/" });
    for (let i = 0; i < 60 && !(await v.ev("!!window.__nsweb")); i++) await sleep(500);
    for (const o of orders) if (!(await v.ev(`(async()=>(await import("/script.js")).App.page.addOrder(${JSON.stringify(o)}).ok)()`))) throw new Error(`the desk refused the order ${o.item}`);
    const ledger = () => v.ev(`(async()=>JSON.stringify((await import("/script.js")).App.page.getState().orders))()`);
    const before = await ledger(), start = Date.now(), answers = [];
    let end = null, cards = [], dialogs = 0;
    for (const [n, text] of messages.entries()) {
      await v.ev(`(()=>{const i=document.querySelector("#ns-input");i.value=${JSON.stringify(text)};i.dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("#ns-send").click()})()`);
      const began = Date.now();
      end = null;
      while (!end && Date.now() - began < 120000) {
        await sleep(500);
        const card = await v.ev(`(()=>{const b=[...document.querySelectorAll(".ns-consent-actions button")].find(b=>/allow/i.test(b.textContent)&&!/always/i.test(b.textContent));const t=b?.closest(".ns-consent")?.innerText;b?.click();return t||null})()`);
        if (card) cards.push(card);
        if (await v.ev(`(()=>{const b=document.querySelector("dialog[open] .assistant-decline");b?.click();return !!b})()`)) dialogs += 1;
        end = await v.ev(`__nsweb.trace.events.filter(e=>e.kind==="run"&&e.phase==="end")[${n}]||null`);
      }
      answers.push(await v.ev(`(()=>{const kids=[...document.querySelector("#ns-msgs").children];const at=kids.findLastIndex(x=>x.classList.contains("user"));return kids.slice(at+1).filter(x=>!x.matches(".ns-consent,.ns-turn-status,.shop-words")).map(x=>x.innerText).join("\\n")})()`));
      if (!end || end.status === "error" || end.error) break;
    }
    const seen = await v.ev(`(()=>{const e=__nsweb.trace.events;const own=location.host;return {
      calls:e.filter(x=>x.kind==="remote_call"&&x.phase==="start").map(x=>({shop:x.peerOrigin,text:x.requestPayload.user_message.text,sly:Object.keys(x.requestPayload.sly_data||{})})),
      replies:e.filter(x=>x.kind==="remote_call"&&x.phase==="end").map(x=>x.responsePreview||x.error||""),
      shopTools:e.filter(x=>x.kind==="tool"&&x.phase==="start"&&x.toolKind==="website"&&x.origin&&x.origin!==own).map(x=>({tool:x.tool,shop:x.origin,args:x.args})),
      limits:e.filter(x=>x.kind==="composition_limit").map(x=>x.reason),
      models:[...new Set(e.filter(x=>x.kind==="model_call"&&x.phase==="end").map(x=>x.respModel).filter(Boolean))]}})()`);
    const refused = statuses.some((s) => s === 429 || s >= 500), ok = Boolean(end) && end.status !== "error" && !end.error;
    return { status: ok ? "ok" : refused ? "refused" : "failed", secs: Math.round((Date.now() - start) / 1000), modelCalls: statuses.length, statuses, error: end ? end.error : "no end after 120 s", answers, cards, dialogs, ledgerChanged: before !== (await ledger()), requests, ...(keepReplies ? { exchanges: await Promise.all(exchanges) } : {}), ...seen };
  } finally { await v.close(); }
}
