import { Claim } from "./js/claim.js";
import { Evidence } from "./js/evidence.js";
import { EvidenceView } from "./js/evidence-view.js";
import { Ledger } from "./js/ledger.js";
import { Replay } from "./js/replay.js";
import { Story } from "./js/story.js";
import { askShop, shopArgs } from "./js/shop.js";

/** The page object: the buttons, the form and the assistant all call these methods. */
class Page {
  constructor(storage) {
    this.ledger = new Ledger(storage);
    this.evidence = new Evidence(() => this.ledger.data.orders);
    this.listeners = [];
    /** Order id to the shop's newest answer: {kind: "asking" | "error" | "answer", ...}. For this visit only. */
    this.checks = new Map();
  }
  onChange(fn) { this.listeners.push(fn); }
  notify() { for (const fn of this.listeners) fn(); }
  getState() { return this.ledger.getState(); }
  addOrder(a) { const r = this.ledger.addOrder(a); if (r.ok) this.notify(); return r; }
  /** A new condition can change the shop's answer, so the old one goes. */
  setCondition(id, c) { const r = this.ledger.setCondition(id, c); if (r.ok) { this.checks.delete(id); this.notify(); } return r; }
  setCheck(id, check) { this.checks.set(id, check); this.notify(); }
  removeOrder(id) { const r = this.ledger.removeOrder(id); if (r.ok) this.notify(); return r; }
  checkFiling(id, v) { return this.ledger.checkFiling(id, v); }
  markFiled(id, v, note) { const r = this.ledger.markFiled(id, v, note); if (r.ok) this.notify(); return r; }

  /** Ask the shop, then build the claim. A draft from the assistant is used only if it passes the check. */
  async saveClaim(id, draft, show = App.showClaim) {
    const order = this.getState().orders.find((o) => o.id === id);
    if (!order) return { ok: false, reason: `No order ${id}.` };
    const { page } = Ledger.SHOPS[order.shop];
    const host = new URL(page).host;
    // The assistant may contact a shop only after the visitor agreed on its card.
    if (draft !== undefined && !this.evidence.allowed(host)) {
      return { ok: false, reason: "The shopper has not agreed to contact this shop yet. Ask the shop's assistant first, then save the claim." };
    }
    const args = shopArgs(order);
    const entry = this.evidence.direct(host, draft === undefined ? "You pressed Check" : "Claim check, after you allowed this shop on a card", args);
    let verdict;
    try {
      verdict = await askShop(page, args);
      this.evidence.finish(entry, verdict?.ok ? "answered" : "failed", verdict?.reason || "No answer.");
    } catch {
      this.evidence.finish(entry, "failed", "Could not reach the shop's rules.");
      return { ok: false, reason: "Could not reach the shop's rules, so no claim was written. Try again." };
    }
    if (!verdict?.ok) return { ok: false, reason: verdict?.reason || "The shop gave no answer." };
    const typed = [...(globalThis.document?.querySelectorAll?.("#ns-msgs .ns-msg.user") ?? [])].map((m) => m.textContent);
    const claim = Claim.build(order, verdict, draft, Claim.orderRefs(typed));
    this.setCheck(id, { kind: "answer", ...Claim.summary(order, verdict), verdict });
    show(order, verdict, claim);
    return { ok: true, used: claim.source === "assistant" ? "your draft" : "the shop's answer", rejected: claim.rejected, text: claim.text };
  }
}

export class App {
  /** The no-key demo. It keeps its orders in memory, so the shopper's own are never touched. */
  static demo = typeof location !== "undefined" && new URLSearchParams(location.search).has("try");
  static page = new Page(typeof localStorage !== "undefined" && !App.demo ? localStorage : null);

  static el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    e.append(...kids);
    return e;
  }

  /** The shop's reason. A no also says that it is only the shop's rule. */
  static reason(verdict) {
    return verdict.eligible ? verdict.reason : `${verdict.reason} This is the shop's own rule. The law where you live may give you longer, above all for a faulty item, so you can still ask the shop to review it.`;
  }

  /** The demo's boxes that need no AI: Check asks the shop's rules and the answer stays in the box. */
  static initBoxes() {
    for (const box of document.querySelectorAll("[data-box]")) {
      const id = box.dataset.box, button = box.querySelector("button"), answer = box.querySelector(".box-answer");
      const order = App.page.getState().orders.find((o) => o.id === id);
      App.page.onChange(() => {
        const check = App.page.checks.get(id);
        if (!check) return;
        const more = check.kind !== "answer" ? [] : [App.reason(check.verdict), ...Object.entries(Claim.terms(check.verdict)).map(([label, value]) => `${label}: ${value}.`)];
        answer.replaceChildren(App.orderState(order), ...more.map((text) => App.el("p", {}, text)));
      });
      button.addEventListener("click", async () => {
        button.disabled = true;
        App.page.setCheck(id, { kind: "asking" });
        const r = await App.page.saveClaim(id, undefined, () => {});
        if (!r.ok) App.page.setCheck(id, { kind: "error", reason: r.reason });
        button.disabled = false;
        button.focus({ preventScroll: true });
      });
    }
  }

  /** Show one claim with copy and email controls. */
  static showClaim(order, verdict, claim) {
    const section = document.querySelector("#claim");
    section.hidden = false;
    const s = Claim.summary(order, verdict), shop = Ledger.SHOPS[order.shop];
    section.className = s.can ? "claim can" : "claim cannot";
    document.querySelector("#claim-item").textContent = `${order.item}, ${shop.name}`;
    document.querySelector("#claim-h").textContent = s.headline;
    document.querySelector("#claim-verdict").textContent = App.reason(verdict);
    document.querySelector("#claim-span").replaceChildren(...(s.span ? [App.spanBar(order, verdict, s)] : []));
    document.querySelector("#claim-bill").replaceChildren(...s.bill.map(([label, value]) =>
      App.el("div", {}, App.el("dt", {}, label), App.el("dd", {}, value))));
    document.querySelector("#claim-page").href = shop.page;
    const sent = document.querySelector("#claim-sent");
    sent.disabled = order.claim === "filed";
    sent.onclick = () => App.recordSent(order, verdict);
    document.querySelector("#claim-terms").replaceChildren(...Object.entries(Claim.terms(verdict)).map(([label, value]) =>
      App.el("div", {}, App.el("dt", {}, label), App.el("dd", {}, value))));
    document.querySelector("#claim-source").textContent = claim.rejected
      ? `Rewritten from the shop's answer. ${claim.rejected}`
      : claim.source === "assistant" ? "Every figure here matches the shop's answer and your order." : "Written from the shop's answer.";
    document.querySelector("#claim-text").value = claim.text;
    document.querySelector("#claim-msg").textContent = "";
    section.scrollIntoView({ block: "start" });
  }

  /** Delivery day to last return day, filled up to today. */
  static spanBar(order, verdict, { span, left }) {
    const whole = order.days_since_delivery + verdict.days_left;
    const bar = App.el("progress", { max: whole || 1, value: whole ? order.days_since_delivery : 1, "aria-label": `${left}. Delivered ${span[0]}, last day ${span[1]}` });
    return App.el("div", {}, App.el("strong", {}, left), bar, App.el("div", { class: "span-ends muted" }, App.el("span", {}, `Delivered ${span[0]}`), App.el("span", {}, `Last day ${span[1]}`)));
  }

  static recordSent(order, verdict) {
    if (!confirm(`Record the request for ${order.item} as sent today? This cannot be undone here.`)) return;
    const r = App.page.markFiled(order.id, App.page.getState().version, verdict.reason);
    document.querySelector("#claim-msg").textContent = r.ok ? "Recorded as sent today." : r.reason;
    document.querySelector("#claim-sent").disabled = r.ok;
  }

  static initClaim() {
    const text = document.querySelector("#claim-text");
    document.querySelector("#claim-copy").addEventListener("click", async () => {
      const msg = document.querySelector("#claim-msg");
      try { await navigator.clipboard.writeText(text.value); msg.textContent = "Copied."; }
      catch { text.select(); msg.textContent = "Could not copy. The text is selected; copy it yourself."; }
    });
    document.querySelector("#claim-mail").addEventListener("click", () => {
      location.href = `mailto:?subject=${encodeURIComponent("Return request")}&body=${encodeURIComponent(text.value)}`;
    });
  }

  /** Only the shopper changes a condition: it decides the shop's answer. */
  static conditionMenu(order) {
    const select = App.el("select", { class: "chip", "aria-label": `Condition of ${order.item}`, onchange: () => {
      App.page.setCondition(order.id, select.value);
      document.querySelector(`[data-id="${order.id}"] select`).focus();
    } }, ...Ledger.CONDITIONS.map((c) => new Option(c, c, c === order.condition, c === order.condition)));
    return select;
  }

  /** What the shop said about an order, in large words, with the days used up under it. */
  static orderState(order) {
    const check = App.page.checks.get(order.id), shop = Ledger.SHOPS[order.shop].name;
    if (!check) return App.el("p", { class: "state muted" }, "Not checked yet");
    if (check.kind === "asking") return App.el("p", { class: "state asking" }, `Asking ${shop}...`);
    if (check.kind === "error") return App.el("p", { class: "state err" }, check.reason);
    return App.el("div", { class: `state ${check.can ? "ok" : "err"}` }, App.el("p", {}, check.headline), ...(check.span ? [App.spanBar(order, check.verdict, check)] : []));
  }

  /** Render the order cards from the ledger. */
  static render() {
    const list = document.querySelector("#orders");
    if (!list) return;
    const { orders } = App.page.getState();
    list.replaceChildren();
    document.querySelector("#empty").hidden = orders.length > 0;
    document.querySelector("#orders-note").hidden = orders.length === 0;
    for (const o of orders) {
      const left = o.days_since_delivery, kind = App.page.checks.get(o.id)?.kind;
      const button = App.el("button", { type: "button", class: "main", "aria-label": `Check ${o.item}`, onclick: () => App.draft(o.id) }, { asking: "Asking...", error: "Try again", answer: "Check again" }[kind] || "Check");
      button.disabled = kind === "asking";
      list.append(App.el("li", { class: "order", "data-id": o.id },
        App.el("div", { class: "order-top" },
          App.el("div", {}, App.el("strong", {}, o.item), App.el("span", { class: "muted" }, `${Ledger.SHOPS[o.shop].name}, ${Ledger.SHOPS[o.shop].categories[o.category].toLowerCase()}`)),
          App.el("span", { class: "price" }, o.price.toFixed(2))),
        App.orderState(o),
        App.el("div", { class: "order-meta" },
          App.el("span", { class: "chip" }, `${left} day${left === 1 ? "" : "s"} since delivery`),
          App.conditionMenu(o),
          o.claim === "filed" ? App.el("span", { class: "chip chip-filed" }, `claim filed ${o.filedOn}`) : ""),
        App.el("div", { class: "order-actions" }, button,
          App.el("button", { type: "button", class: "quiet", "aria-label": `Remove ${o.item}`, onclick: () => App.remove(o) }, "Remove"))));
    }
  }

  static remove(order) {
    App.page.removeOrder(order.id);
    document.querySelector("#orders-msg").textContent = `Removed ${order.item}.`;
    document.querySelector("#orders-h").focus();
  }

  static async draft(id) {
    const msg = document.querySelector("#orders-msg");
    App.page.setCheck(id, { kind: "asking" });
    msg.textContent = "Asking the shop's rules...";
    const r = await App.page.saveClaim(id);
    msg.textContent = r.ok ? "The shop answered." : r.reason;
    if (r.ok) { document.querySelector("#claim-h").focus(); return; }
    App.page.setCheck(id, { kind: "error", reason: r.reason });
    document.querySelector(`[data-id="${id}"] .main`)?.focus();
  }

  /** Fill the shop list, and the category list with the chosen shop's own categories. */
  static initShops(form) {
    const { shop, category } = form.elements;
    const fill = (select, labels) => select.replaceChildren(...Object.entries(labels).map(([value, label]) => App.el("option", { value }, label)));
    const showCategories = () => fill(category, Ledger.SHOPS[shop.value].categories);
    fill(shop, Object.fromEntries(Object.entries(Ledger.SHOPS).map(([id, s]) => [id, s.name])));
    shop.addEventListener("change", showCategories);
    showCategories();
  }

  static init() {
    App.initClaim();
    const form = document.querySelector("#order-form");
    if (form) App.initShops(form);
    const date = form?.elements.deliveredOn;
    if (date) { date.max = new Date().toISOString().slice(0, 10); date.value = date.max; }
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const r = App.page.addOrder(f);
      const msg = document.querySelector("#form-msg");
      msg.textContent = r.ok ? `Added ${r.order.item}.` : r.reason;
      msg.className = r.ok ? "ok" : "err";
      // elements.item is the collection's own method, not the field.
      const field = (name) => form.elements.namedItem(name);
      for (const name of Object.keys(f)) field(name).removeAttribute("aria-invalid");
      if (r.ok) for (const name of ["item", "price"]) field(name).value = "";
      else { field(r.field)?.setAttribute("aria-invalid", "true"); field(r.field)?.focus(); }
    });
    App.page.evidence.onChange = () => {
      EvidenceView.render(App.page.evidence.entries, App.el);
      if (App.demo) Story.render(App.page.evidence.entries, App.el);
    };
    if (App.demo) {
      for (const o of Replay.orders()) App.page.addOrder(o);
      App.initBoxes();
    }
    App.page.onChange(App.render);
    App.render();
  }
}
if (typeof document !== "undefined" && document.querySelector("#orders")) App.init();
