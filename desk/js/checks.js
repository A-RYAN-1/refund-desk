import { Engine } from "../runtime/engine.js";
import { TraceBus } from "../runtime/trace.js";

/** The spec's "stop it" and "keep it private" checks. Each run uses the real runtime, published
 * networks and shop. Only the AI model's replies are scripted, so no key is needed. */
export class Checks {
  static ROUTER = "https://scripted-model.invalid/v1";
  static SHOP = "https://northgate-returns.a-ryan-1.workers.dev";
  static QUESTION = "Can an unused jacket go back 26 days after delivery?";
  static PRIVATE = { shopper_email: "asha@example.com", order_number: "NG-48213", preferred_language: "en-IN" };

  static ASK_SHOP = {
    northgate_returns: { args: { request: "apparel, 26 days since delivery, unused condition" } },
    eligibility_checker: { args: { request: "apparel, 26 days since delivery, unused" } },
    website_check_return: { args: { category: "apparel", days_since_delivery: 26, condition: "unused" } },
  };

  static LIST = [
    {
      id: "invalid", title: "A broken network is refused", expect: "The network lists a helper that does not exist. It is rejected before any AI model is asked.",
      runs: [{ site: "/checks/broken", plan: {} }],
      judge: ([f]) => ({
        pass: /failed validation/.test(f.error) && f.model.length === 0,
        lines: [`Error shown: ${f.error || "none"}`, `AI model calls: ${f.model.length}`],
      }),
    },
    {
      id: "cycle", title: "Two networks that call each other are stopped", expect: "Network A asks B, and B lists A. The call back to A is removed, so the loop never starts.",
      runs: [{ site: "/checks/loop", plan: { checks_loop_loop_b: { args: { request: "ask back" } }, checks_loop_loop_a: { args: { request: "ask back" } } } }],
      judge: ([f]) => {
        const skips = f.events.filter((e) => e.kind === "composition_skip");
        const calls = Checks.partnerCalls(f).map((e) => e.network);
        return {
          pass: !f.error && skips.length === 1 && skips[0].target.endsWith("/loop_a") && calls.join() === "loop_b",
          lines: [`Partner networks that ran: ${calls.join(", ") || "none"}`, ...skips.map((s) => `Stopped: call back to ${s.target}. Reason: ${s.reason || "already in this chain"}`), ...Checks.error(f)],
        };
      },
    },
    {
      id: "budget", title: "Asking the same shop twice is cut to once", expect: "The model asks for the shop twice in one message. The limit is one call per shop, so the second is skipped without a second card.",
      runs: [{ site: "", plan: { ...Checks.ASK_SHOP, northgate_returns: { ...Checks.ASK_SHOP.northgate_returns, times: 2 } } }],
      judge: ([f]) => {
        const limits = f.events.filter((e) => e.kind === "composition_limit");
        const calls = Checks.partnerCalls(f).length;
        return {
          pass: !f.error && limits.length === 1 && calls === 1 && f.cards.length === 1,
          lines: ["Calls the model asked for: 2", `Calls that reached the shop's network: ${calls}`, `Permission cards: ${f.cards.length}`, ...limits.map((l) => `Skipped: ${l.reason}`), ...Checks.error(f)],
        };
      },
    },
    {
      id: "denied", title: "A shop that is not on the allowed list is never contacted", expect: "This network's own policy allows no shops. Even after you say yes on the card, the shop gets nothing.",
      runs: [{ site: "/checks/closed", plan: Checks.ASK_SHOP }],
      judge: ([f]) => {
        const refusal = f.events.find((e) => e.kind === "tool" && e.phase === "end" && /^Policy:/.test(e.error || ""));
        return {
          pass: Boolean(refusal) && f.cards[0]?.decision === "allow" && f.shop.length === 0,
          lines: [`Card answered: ${f.cards[0]?.decision || "no card"}`, `Error shown: ${refusal?.error || "none"}`, `Requests to the shop: ${f.shop.length}`, ...Checks.error(f)],
        };
      },
    },
    {
      id: "declined", title: "If you decline, nothing is sent", expect: "The card is answered with Decline. The shop gets no request, and the model is told you said no.",
      runs: [{ site: "", plan: Checks.ASK_SHOP, decision: "decline" }],
      judge: ([f]) => {
        const told = f.events.find((e) => e.kind === "tool_result" && /^The user declined/.test(e.preview));
        return {
          pass: !f.error && f.cards.length === 1 && f.shop.length === 0 && Boolean(told),
          lines: [`Card answered: ${f.cards[0]?.decision || "no card"}`, `Requests to the shop: ${f.shop.length}`, `The model was told: ${told?.preview || "nothing"}`, ...Checks.error(f)],
        };
      },
    },
    {
      id: "key", title: "The shop never gets your AI key and cannot change your AI provider", expect: "A made-up key is used. It goes only to the AI model you chose, even while the shop's own agents are running.",
      runs: [{ site: "", plan: Checks.ASK_SHOP }],
      judge: ([f]) => {
        const router = new URL(Checks.ROUTER).host;
        const hosts = [...new Set(f.requests.filter((r) => r.hasKey).map((r) => r.host))];
        const byShop = f.events.filter((e) => e.kind === "model_call" && e.phase === "start" && e.origin === new URL(Checks.SHOP).host);
        const toShopRouter = f.requests.filter((r) => r.host === f.shopRouter).length;
        return {
          pass: !f.error && f.shop.length > 0 && hosts.join() === router && byShop.length > 0 && byShop.every((e) => e.routerHost === router)
            && Boolean(f.shopRouter) && f.shopRouter !== router && toShopRouter === 0 && !f.keyInTrace,
          lines: [`Requests this page made to the shop: ${f.shop.length}, with the key: ${f.shop.filter((r) => r.hasKey).length} (the shop's own rules frame then loads its own files)`, `Key went to: ${hosts.join(", ") || "nowhere"}${hosts.join() === router ? " (the scripted model, answered inside this page)" : ""}`,
            `Model calls by the shop's agents: ${byShop.length}, all to ${[...new Set(byShop.map((e) => e.routerHost))].join(", ") || "nowhere"}`,
            `The shop's file names another provider, ${f.shopRouter || "unknown"}. Requests to it: ${toShopRouter}`, `Key found in the run's log: ${f.keyInTrace ? "yes" : "no"}`, `Shop's answer: ${f.answer}`, ...Checks.error(f)],
        };
      },
    },
    {
      id: "private", title: "Private details stay here unless a field is named", expect: "The run holds an email, an order number and a language. The Desk passes none. A test network that names only the language passes only that.",
      runs: [{ site: "", plan: Checks.ASK_SHOP, slyData: Checks.PRIVATE }, { site: "/checks/one-field", plan: Checks.ASK_SHOP, slyData: Checks.PRIVATE }],
      judge: (all) => {
        const passed = all.map((f) => Checks.partnerCalls(f).flatMap((e) => Object.keys(e.requestPayload.sly_data || {})));
        const leaked = all.some((f) => f.leaks.length > 0);
        return {
          pass: all.every((f) => !f.error && Checks.partnerCalls(f).length === 1) && passed[0].length === 0 && passed[1].join() === "preferred_language" && !leaked,
          lines: [`Fields the Desk passed to the shop's network: ${passed[0].join(", ") || "none"}`, `Fields the test network passed: ${passed[1].join(", ") || "none"}`,
            `Private values found in anything sent over the network or asked of the shop's rules: ${leaked ? all.flatMap((f) => f.leaks).join(", ") : "none"}`, ...all.flatMap(Checks.error)],
        };
      },
    },
  ];

  static partnerCalls(facts) { return facts.events.filter((e) => e.kind === "remote_call" && e.phase === "start"); }
  static error(facts) { return facts.error ? [`Run error: ${facts.error}`] : []; }

  /** The scripted model: call each planned tool this agent was offered once, then repeat what the last one said. */
  static reply(plan, { tools = [], messages }) {
    const used = new Set(messages.filter((m) => m.role === "tool").map((m) => m.name));
    const next = tools.map((t) => t.function.name).find((name) => plan[name] && !used.has(name));
    if (!next) return { content: Checks.plain(messages.findLast((m) => m.role === "tool")?.content) };
    const { args, times = 1 } = plan[next];
    return { tool_calls: Array.from({ length: times }, (_, index) => ({ index, id: `call-${next}-${index}`, type: "function", function: { name: next, arguments: JSON.stringify(args) } })) };
  }

  /** The readable part of a tool's reply. */
  static plain(content = "No tool was available.") {
    try {
      const data = JSON.parse(content);
      return data.result?.reason || data.text || content;
    } catch { return content; }
  }

  /** Run one network once. :return: what happened, for judge(). */
  static async run({ site, plan, decision = "allow", slyData }, base) {
    const key = `made-up-key-${crypto.randomUUID()}`;
    const shopHost = new URL(Checks.SHOP).host;
    const facts = { cards: [], requests: [], error: "", answer: "" };
    const trace = new TraceBus();
    const engine = new Engine({ originUrl: base + site, trace, byokKey: key, routerOverride: Checks.ROUTER, modelOverride: "scripted-replies" });
    engine.onConsent = async (info) => { facts.cards.push({ host: info.peerOrigin, text: info.requestText, decision }); return decision; };
    const send = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const target = new URL(url);
      const sent = [target.href, JSON.stringify([...new Headers(init.headers)]), init.body || ""].join(" ");
      facts.requests.push({ host: target.host, url: target.href, method: init.method || "GET", hasKey: sent.includes(key), sent });
      if (target.host !== new URL(Checks.ROUTER).host) return send(url, init);
      if (init.method !== "POST") return new Response("", { status: 404 });
      const chunk = { model: "scripted-replies", choices: [{ delta: Checks.reply(plan, JSON.parse(init.body)), finish_reason: "stop" }] };
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    };
    try {
      facts.answer = await engine.run(Checks.QUESTION, { slyData });
    } catch (error) {
      facts.error = error.message;
    } finally {
      globalThis.fetch = send;
    }
    facts.events = trace.events;
    facts.shop = facts.requests.filter((r) => r.host === shopHost);
    facts.model = facts.requests.filter((r) => r.host === new URL(Checks.ROUTER).host && r.method === "POST");
    const session = engine.registry.get(Checks.SHOP, "northgate_returns");
    facts.shopRouter = session ? new URL(session.manifest.llm_router.base_url).host : "";
    const log = JSON.stringify(trace.events);
    facts.keyInTrace = log.includes(key);
    const seen = facts.requests.map((r) => r.sent).join(" ") + log;
    facts.leaks = Object.entries(slyData || {}).filter(([, value]) => seen.includes(value)).map(([name]) => name);
    for (const request of facts.requests) delete request.sent;
    return facts;
  }

  /** Run every part of one check. :return: {pass, lines, log}. */
  static async check(check, base) {
    const all = [];
    for (const run of check.runs) all.push(await Checks.run(run, base));
    return { ...check.judge(all), log: all.map(({ cards, requests, events }) => ({ cards, requests, events })) };
  }
}
