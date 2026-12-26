/** The no-key demo. Only the AI model's replies are replayed, from one real run (lab/record.mjs).
 * The runtime, the permission card, the shop's site and rules, and the page's own checks run live. */
export class Replay {
  static HOST = "recorded-replies.invalid";
  static ROUTER = `https://${Replay.HOST}/v1`;
  static FILE = "replay/asha.json";
  static OTHER = "This is a replay, so it only knows the question on the button. To ask your own, open the desk with your own AI key.";
  static DECLINED = "You declined, so nothing was sent to the shop. The recording has no reply for that. Press the button to ask again.";

  static dayAgo(n, today = new Date()) { return new Date(today.getTime() - n * 864e5).toISOString().slice(0, 10); }

  /** Sample orders, the same for the recording and the replay, so the order ids match. */
  static orders(today) {
    return [
      { item: "Action camera", shop: "northgate", category: "electronics", price: 240, deliveredOn: Replay.dayAgo(12, today), condition: "unused" },
      { item: "Reading armchair", shop: "alder-pine", category: "furniture", price: 300, deliveredOn: Replay.dayAgo(35, today), condition: "defective" },
      { item: "Sale jacket", shop: "northgate", category: "sale_items", price: 89, deliveredOn: Replay.dayAgo(20, today), condition: "unused" },
    ];
  }

  /** What tells one request from another: the tools on offer and who spoke last. */
  static when(body) {
    return `${(body.tools || []).map((t) => t.function.name).sort().join(",")}|${body.messages.at(-1).role}`;
  }

  /** ISO dates become {{day:N}}, N days from the recording day, so the replay can say today's. */
  static pack(text, today) {
    const base = Date.parse(today.toISOString().slice(0, 10));
    return text.replace(/\d{4}-\d{2}-\d{2}/g, (d) => `{{day:${Math.round((Date.parse(d) - base) / 864e5)}}}`);
  }
  static unpack(text, today) { return text.replace(/\{\{day:(-?\d+)\}\}/g, (_, n) => Replay.dayAgo(-Number(n), today)); }

  /** :param recording: {question, model, replies: [{when, content, tool_calls: [{name, arguments}]}]}. */
  constructor(recording, today = new Date()) {
    this.recording = recording;
    this.today = today;
    this.next = 0;
  }

  /** The recorded reply to one request, or a plain note when the visitor left the recorded path. */
  reply(body) {
    const last = body.messages.at(-1), when = Replay.when(body), { replies, question } = this.recording;
    if (when === replies[0].when) this.next = JSON.stringify(last.content).includes(question) ? 0 : replies.length;
    if (last.role === "tool" && /^The user declined/.test(last.content)) return { content: Replay.DECLINED };
    const found = replies[this.next];
    if (found?.when !== when) return { content: Replay.OTHER };
    this.next += 1;
    const text = (t) => Replay.unpack(t, this.today);
    return { content: text(found.content || ""), tool_calls: (found.tool_calls || []).map((c, index) => ({ index, id: `replay-${this.next}-${index}`, type: "function", function: { name: c.name, arguments: text(c.arguments) } })) };
  }

  /** Wrap fetch: requests to the replay's address are answered here and never leave the page. */
  wrap(send) {
    return async (url, init) => {
      const target = new URL(url?.url || url, globalThis.location?.href);
      if (target.host !== Replay.HOST) return send(url, init);
      if (!target.pathname.endsWith("/chat/completions")) return new Response("", { status: 404 });
      const { content, tool_calls: calls } = this.reply(JSON.parse(init.body));
      const delta = { role: "assistant", content, ...(calls?.length ? { tool_calls: calls } : {}) };
      const chunk = { model: this.recording.model, choices: [{ index: 0, delta, finish_reason: calls?.length ? "tool_calls" : "stop" }] };
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    };
  }
}
