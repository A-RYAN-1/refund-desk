/** What each shop was sent, taken from the runtime trace, the consent cards and this page's
 * real requests. Pure logic, so Node tests can run it. Kept in memory for this visit only. */
export class Evidence {
  static EMAIL = /[^\s@"]+@[^\s@"]+\.[^\s@"]+/;

  /** :param orders: () => the ledger's orders. :param clock: () => Date. */
  constructor(orders, clock = () => new Date()) {
    this.orders = orders;
    this.clock = clock;
    this.entries = [];
    this.parents = new Map();
    this.keySentTo = new Set();
    this.secrets = () => [];
    this.onChange = () => {};
    this.onAnswer = () => {};
  }

  add(fields) {
    const entry = { at: this.clock(), host: "", permission: "", status: "waiting", request: "", reads: [], privateFields: [], files: [], models: [], answer: "", found: {}, ...fields };
    this.entries.push(entry);
    this.changed(entry);
    return entry;
  }

  /** A check that once found something stays found, even if the order is removed later. */
  changed(entry) {
    const payload = [entry.request, JSON.stringify(entry.reads), entry.privateFields.join(" ")].join(" ").toLowerCase();
    const has = (text) => Boolean(text) && payload.includes(String(text).toLowerCase());
    const orders = this.orders();
    const now = {
      key: this.keySentTo.has(entry.host) || this.secrets().some(has),
      email: Evidence.EMAIL.test(payload),
      orderId: orders.some((o) => new RegExp(`\\b${o.id}\\b`).test(payload)),
      item: orders.some((o) => has(o.item)),
    };
    for (const [name, value] of Object.entries(now)) entry.found[name] = entry.found[name] || value;
    this.onChange();
  }

  /** The visitor answered a consent card. */
  consent(info, decision) {
    const declined = decision === "decline";
    return this.add({
      host: info.peerOrigin, request: info.requestText || "", card: true,
      permission: declined ? "You declined on the card" : decision === "always" ? "You chose always allow on the card" : "You allowed it on the card",
      status: declined ? "declined" : "waiting",
    });
  }

  /** This page stopped a request before the card. */
  stopped(info, why) {
    return this.add({ host: info.peerOrigin, request: info.requestText || "", permission: `This page stopped it: ${why}`, status: "stopped" });
  }

  /** Whether the visitor has allowed this shop on a card in this visit. */
  allowed(host) {
    return this.entries.some((e) => e.card && e.host === host && e.status !== "declined");
  }

  /** The page asks a shop's shared read itself. Call finish() with the outcome. */
  direct(host, permission, args) {
    return this.add({ host, permission, reads: [{ name: "check_return", args: structuredClone(args) }] });
  }

  finish(entry, status, answer) {
    entry.status = status;
    entry.answer = answer;
    this.changed(entry);
  }

  /** The newest card for a host that no call has used yet. */
  pending(host, request) {
    return this.entries.findLast((e) => e.card && e.status === "waiting" && !e.span && e.host === host && (request === undefined || e.request === request));
  }

  /** The entry whose partner call contains this span. */
  owner(span) {
    for (let id = span; id; id = this.parents.get(id)) {
      const entry = this.entries.find((e) => e.span === id);
      if (entry) return entry;
    }
    return undefined;
  }

  /** One event from the runtime's trace bus. */
  trace(ev) {
    if (ev.phase === "start") this.parents.set(ev.id, ev.parent);
    if (ev.kind === "remote_call" && ev.phase === "start") {
      const request = ev.requestPayload.user_message.text;
      const entry = this.pending(ev.peerOrigin, request)
        || this.add({ host: ev.peerOrigin, request, permission: "Allowed earlier in this visit (always allow)" });
      entry.span = ev.id;
      entry.privateFields = Object.keys(ev.requestPayload.sly_data || {});
      entry.files = Object.values(ev.fetchedUrls || {}).filter(Boolean);
      this.changed(entry);
    } else if (ev.kind === "remote_call" && ev.phase === "end") {
      const entry = this.owner(ev.id);
      if (!entry) return;
      this.finish(entry, ev.status === "ok" ? "answered" : "failed", ev.responsePreview || ev.error || "");
      if (ev.status === "ok" && ev.responsePreview) this.onAnswer(entry);
    } else if (ev.kind === "remote_fetch" && ev.phase === "end" && ev.status === "error") {
      const entry = this.pending(ev.peerOrigin);
      if (entry) this.finish(entry, "failed", ev.error);
    } else if (ev.kind === "tool" && ev.phase === "start" && ev.toolKind === "website") {
      const entry = this.owner(ev.parent);
      if (!entry) return;
      entry.reads.push({ name: ev.tool, args: structuredClone(ev.args) });
      this.changed(entry);
    }
  }

  /** Whether the shop's agent read its own published rules for this answer, with no error on the way. */
  static usedRules(entry) { return entry.reads.some((r) => r.name === "website_check_return"); }

  /** Wrap fetch to note which model hosts answered during a call, and any host a key was sent to. */
  watchFetch(send) {
    return async (url, init) => {
      const target = new URL(url?.url || url, globalThis.location?.href);
      const method = (init?.method || url?.method || "GET").toUpperCase();
      const sent = [target.href, ...[...new Headers(init?.headers || url?.headers)].flat(), typeof init?.body === "string" ? init.body : ""].join(" ");
      if (this.secrets().some((s) => s && sent.includes(s))) this.keySentTo.add(target.host);
      const open = method === "POST" ? this.entries.filter((e) => e.span && e.status === "waiting" && e.host !== target.host) : [];
      const note = (result) => {
        for (const entry of open) {
          const model = entry.models.find((m) => m.host === target.host);
          if (model) model.result = result;
          else entry.models.push({ host: target.host, result });
          this.changed(entry);
        }
      };
      try {
        const response = await send(url, init);
        note(response.ok ? "answered" : `refused, ${response.status}`);
        return response;
      } catch (error) {
        note("not reached");
        throw error;
      }
    };
  }
}
