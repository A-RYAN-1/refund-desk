import { Ledger } from "./js/ledger.js";

/** The page object: the buttons, the form and the assistant all call these methods. */
class Page {
  constructor(storage) {
    this.ledger = new Ledger(storage);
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
          App.el("span", { class: "muted" }, `${Ledger.SHOPS[o.shop]} · ${Ledger.CATEGORIES[o.category]} · ${o.price.toFixed(2)}`)),
        App.el("div", { class: "order-meta" },
          App.el("span", { class: "chip" }, `${left} day${left === 1 ? "" : "s"} since delivery`),
          App.el("span", { class: "chip chip-" + o.condition }, o.condition),
          o.claim === "filed" ? App.el("span", { class: "chip chip-filed" }, `claim filed ${o.filedOn}`) : ""),
        App.el("button", { class: "link", type: "button", "aria-label": `Remove ${o.item}`, onclick: () => App.page.removeOrder(o.id) }, "Remove"));
      list.append(card);
    }
  }

  static init() {
    const form = document.querySelector("#order-form");
    const date = form?.elements.deliveredOn;
    if (date) { date.max = new Date().toISOString().slice(0, 10); date.value = date.max; }
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const r = App.page.addOrder(f);
      const msg = document.querySelector("#form-msg");
      msg.textContent = r.ok ? `Added ${r.order.item}.` : r.reason;
      msg.className = r.ok ? "ok" : "err";
      if (r.ok) form.elements.item.value = "";
    });
    App.page.onChange(App.render);
    App.render();
  }
}
if (typeof document !== "undefined" && document.querySelector("#orders")) App.init();
