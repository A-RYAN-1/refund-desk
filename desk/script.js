import { Claim } from "./js/claim.js";
import { Evidence } from "./js/evidence.js";
import { EvidenceView } from "./js/evidence-view.js";
import { Ledger } from "./js/ledger.js";
import { askShop, shopArgs } from "./js/shop.js";

/** The page object: the buttons, the form and the assistant all call these methods. */
class Page {
  constructor(storage) {
    this.ledger = new Ledger(storage);
    this.evidence = new Evidence(() => this.ledger.data.orders);
    this.listeners = [];
  }
  onChange(fn) { this.listeners.push(fn); }
  notify() { for (const fn of this.listeners) fn(); }
  getState() { return this.ledger.getState(); }
  addOrder(a) { const r = this.ledger.addOrder(a); if (r.ok) this.notify(); return r; }
  setCondition(id, c) { const r = this.ledger.setCondition(id, c); if (r.ok) this.notify(); return r; }
  removeOrder(id) { const r = this.ledger.removeOrder(id); if (r.ok) this.notify(); return r; }
  checkFiling(id, v) { return this.ledger.checkFiling(id, v); }
  markFiled(id, v, note) { const r = this.ledger.markFiled(id, v, note); if (r.ok) this.notify(); return r; }

  /** Ask the shop, then build the claim. A draft from the assistant is used only if it passes the check. */
  async saveClaim(id, draft) {
    const order = this.getState().orders.find((o) => o.id === id);
    if (!order) return { ok: false, reason: `No order ${id}.` };
    const { page } = Ledger.SHOPS[order.shop];
    const host = new URL(page).host;
    // The assistant may contact a shop only after the visitor agreed on its card.
    if (draft !== undefined && !this.evidence.allowed(host)) {
      return { ok: false, reason: "The shopper has not agreed to contact this shop yet. Ask the shop's assistant first, then save the claim." };
    }
    const args = shopArgs(order);
    const entry = this.evidence.direct(host, draft === undefined ? "You pressed Draft claim" : "Claim check, after you allowed this shop on a card", args);
    let verdict;
    try {
      verdict = await askShop(page, args);
      this.evidence.finish(entry, verdict?.ok ? "answered" : "failed", verdict?.reason || "No answer.");
    } catch {
      this.evidence.finish(entry, "failed", "Could not reach the shop's rules.");
      return { ok: false, reason: "Could not reach the shop's rules, so no claim was written. Try again." };
    }
    if (!verdict?.ok) return { ok: false, reason: verdict?.reason || "The shop gave no answer." };
    const claim = Claim.build(order, verdict, draft);
    App.showClaim(order, verdict, claim);
    return { ok: true, used: claim.source === "assistant" ? "your draft" : "the shop's answer", rejected: claim.rejected, text: claim.text };
  }
}

export class App {
  static page = new Page(typeof localStorage !== "undefined" ? localStorage : null);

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

  /** Show one claim with copy and email controls. */
  static showClaim(order, verdict, claim) {
    const section = document.querySelector("#claim");
    section.hidden = false;
    document.querySelector("#claim-verdict").textContent = `${order.item}: ${verdict.reason}`;
    document.querySelector("#claim-terms").replaceChildren(...Object.entries(Claim.terms(verdict)).map(([label, value]) =>
      App.el("div", {}, App.el("dt", {}, label), App.el("dd", {}, value))));
    document.querySelector("#claim-source").textContent = claim.rejected
      ? `Rewritten from the shop's answer. ${claim.rejected}`
      : claim.source === "assistant" ? "Every figure here matches the shop's answer and your order." : "Written from the shop's answer.";
    document.querySelector("#claim-text").value = claim.text;
    document.querySelector("#claim-msg").textContent = "";
    section.scrollIntoView({ block: "nearest" });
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

  /** Render the order cards from the ledger. */
  static render() {
    const list = document.querySelector("#orders");
    if (!list) return;
    const { orders } = App.page.getState();
    list.replaceChildren();
    document.querySelector("#empty").hidden = orders.length > 0;
    for (const o of orders) {
      const left = o.days_since_delivery;
      const card = App.el("li", { class: "order", "data-id": o.id },
        App.el("div", { class: "order-main" },
          App.el("strong", {}, o.item),
          App.el("span", { class: "muted" }, `${Ledger.SHOPS[o.shop].name} · ${Ledger.SHOPS[o.shop].categories[o.category]} · ${o.price.toFixed(2)}`)),
        App.el("div", { class: "order-meta" },
          App.el("span", { class: "chip" }, `${left} day${left === 1 ? "" : "s"} since delivery`),
          App.conditionMenu(o),
          o.claim === "filed" ? App.el("span", { class: "chip chip-filed" }, `claim filed ${o.filedOn}`) : ""),
        App.el("div", { class: "order-actions" },
          App.el("button", { class: "link", type: "button", "aria-label": `Draft claim for ${o.item}`, onclick: (e) => App.draft(e.currentTarget, o.id) }, "Draft claim"),
          App.el("button", { class: "link", type: "button", "aria-label": `Remove ${o.item}`, onclick: () => App.page.removeOrder(o.id) }, "Remove")));
      list.append(card);
    }
  }

  static async draft(button, id) {
    const msg = document.querySelector("#orders-msg");
    button.disabled = true;
    msg.className = "ok";
    msg.textContent = "Asking the shop's rules...";
    const r = await App.page.saveClaim(id);
    button.disabled = false;
    msg.textContent = r.ok ? "Claim drafted." : r.reason;
    msg.className = r.ok ? "ok" : "err";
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
      if (r.ok) form.elements.namedItem("item").value = "";
    });
    App.page.evidence.onChange = () => EvidenceView.render(App.page.evidence.entries, App.el);
    App.page.onChange(App.render);
    App.render();
  }
}
if (typeof document !== "undefined" && document.querySelector("#orders")) App.init();
