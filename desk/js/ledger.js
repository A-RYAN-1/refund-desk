/** The shopper's order ledger. Pure logic over a storage object, so Node tests can run it. */
export class Ledger {
  static KEY = "refund-desk.orders.v1";
  static CONDITIONS = ["unused", "opened", "worn", "defective"];
  /** Each shop the desk can ask. assistant is the tool name the runtime gives that shop's network. */
  static SHOPS = {
    northgate: {
      name: "Northgate Outfitters", page: "https://northgate-returns.a-ryan-1.workers.dev/", assistant: "northgate_returns",
      categories: { apparel: "Apparel", footwear: "Footwear", electronics: "Electronics", outdoor_gear: "Outdoor gear", sale_items: "Sale items", gift_cards: "Gift cards" },
    },
    "alder-pine": {
      name: "Alder & Pine", page: "https://alder-pine-returns.a-ryan-1.workers.dev/", assistant: "alder_pine_returns",
      categories: { furniture: "Furniture", bedding: "Bedding", kitchenware: "Kitchenware", lighting: "Lighting", clearance: "Clearance", made_to_order: "Made to order" },
    },
  };

  /** :param storage: an object with getItem/setItem (localStorage or a stand-in). :param clock: () => Date. */
  constructor(storage, clock = () => new Date()) {
    this.storage = storage;
    this.clock = clock;
    const raw = storage ? storage.getItem(Ledger.KEY) : null;
    const data = raw ? JSON.parse(raw) : { version: 0, next: 1, orders: [] };
    this.data = data;
  }

  save() {
    this.data.version += 1;
    if (this.storage) this.storage.setItem(Ledger.KEY, JSON.stringify(this.data));
  }

  /** Whole days from a YYYY-MM-DD date to today (UTC day). */
  daysSince(isoDate) {
    const t = this.clock();
    const today = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
    const [y, m, d] = isoDate.split("-").map(Number);
    return Math.round((today - Date.UTC(y, m - 1, d)) / 86400000);
  }

  /** Current state with computed days since delivery. No personal data is stored: no name, email or order number. */
  getState() {
    return {
      version: this.data.version,
      today: this.clock().toISOString().slice(0, 10),
      shops: Object.entries(Ledger.SHOPS).map(([id, s]) => ({ id, name: s.name, returnsPage: s.page, categories: Object.keys(s.categories) })),
      orders: this.data.orders.map((o) => ({ ...o, days_since_delivery: this.daysSince(o.deliveredOn), ask: Ledger.SHOPS[o.shop].assistant })),
    };
  }

  /** Validate and add one order. :return: {ok, order, version} or {ok:false, reason, field}. */
  addOrder(a) {
    const bad = (field, reason) => ({ ok: false, reason, field });
    const item = String(a.item ?? "").trim();
    if (!item || item.length > 80) return bad("item", "Item needs 1 to 80 characters.");
    if (!Object.hasOwn(Ledger.SHOPS, a.shop)) return bad("shop", `Shop must be one of: ${Object.keys(Ledger.SHOPS).join(", ")}.`);
    const { name, categories } = Ledger.SHOPS[a.shop];
    if (!Object.hasOwn(categories, a.category)) return bad("category", `Category for ${name} must be one of: ${Object.keys(categories).join(", ")}.`);
    if (!Ledger.CONDITIONS.includes(a.condition)) return bad("condition", `Condition must be one of: ${Ledger.CONDITIONS.join(", ")}.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.deliveredOn ?? "") || Number.isNaN(Date.parse(a.deliveredOn))) return bad("deliveredOn", "Delivery date must be YYYY-MM-DD.");
    if (this.daysSince(a.deliveredOn) < 0) return bad("deliveredOn", "Delivery date cannot be in the future.");
    const price = Number(a.price);
    if (!Number.isFinite(price) || price < 0 || price > 1000000) return bad("price", "Price must be a number from 0 to 1000000.");
    if (this.data.orders.length >= 50) return bad("item", "The ledger holds at most 50 orders.");
    const order = { id: `o${this.data.next++}`, item, shop: a.shop, category: a.category, price, deliveredOn: a.deliveredOn, condition: a.condition, claim: "none" };
    this.data.orders.push(order);
    this.save();
    return { ok: true, order, version: this.data.version };
  }

  setCondition(id, condition) {
    const o = this.data.orders.find((x) => x.id === id);
    if (!o) return { ok: false, reason: `No order ${id}.`, field: "id" };
    if (!Ledger.CONDITIONS.includes(condition)) return { ok: false, reason: `Condition must be one of: ${Ledger.CONDITIONS.join(", ")}.`, field: "condition" };
    o.condition = condition;
    this.save();
    return { ok: true, order: o, version: this.data.version };
  }

  removeOrder(id) {
    const n = this.data.orders.length;
    this.data.orders = this.data.orders.filter((x) => x.id !== id);
    if (this.data.orders.length === n) return { ok: false, reason: `No order ${id}.`, field: "id" };
    this.save();
    return { ok: true, version: this.data.version };
  }

  /** Read-only check used before the irreversible "mark filed" step. */
  checkFiling(id, expectedVersion) {
    const o = this.data.orders.find((x) => x.id === id);
    if (!o) return { ok: false, reason: `No order ${id}.` };
    if (o.claim === "filed") return { ok: false, reason: `The claim for ${o.item} is already marked as filed.` };
    if (expectedVersion !== this.data.version) return { ok: false, reason: "The ledger changed since it was read. Read the orders again." };
    return { ok: true, order: o };
  }

  /** Mark the claim as filed. Irreversible on the page, so callers confirm first. */
  markFiled(id, expectedVersion, note) {
    const c = this.checkFiling(id, expectedVersion);
    if (!c.ok) return c;
    c.order.claim = "filed";
    c.order.filedOn = this.clock().toISOString().slice(0, 10);
    c.order.note = String(note ?? "").slice(0, 400);
    this.save();
    return { ok: true, receipt: { order: c.order.id, item: c.order.item, filedOn: c.order.filedOn }, version: this.data.version };
  }
}
