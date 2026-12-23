// Registers the Refund Desk ledger's operations with the agent runtime.
import { App } from "./script.js";
import { Ledger } from "./js/ledger.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readOrders());
    actions.register(SiteActions.addOrder());
    actions.register(SiteActions.setCondition());
    actions.register(SiteActions.markFiled());
    actions.register(SiteActions.saveClaim());
  }

  static readOrders() {
    return {
      name: "get_orders",
      description: "Read the shopper's order ledger: each order with its id, item, shop, category, price, delivery date, condition, whole days since delivery, claim status and ask (the tool name of its own shop's returns assistant), plus the shops, the ledger version and today's date. Call it before answering about any order, and again each turn that needs it. It holds no name, email or order number, and there are none to ask for.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static addOrder() {
    return {
      name: "add_order",
      description: "Add one past order to the ledger when the visitor asks. All fields come from the visitor; ask for what is missing. The shopper can remove it on the page. Returns the order and the new version, or ok false with the reason.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false,
        required: ["item", "shop", "category", "price", "deliveredOn", "condition"],
        properties: {
          item: { type: "string", minLength: 1, maxLength: 80, description: "What was bought." },
          shop: { type: "string", enum: Object.keys(Ledger.SHOPS), description: "The shop id." },
          category: { type: "string", enum: Object.values(Ledger.SHOPS).flatMap((s) => Object.keys(s.categories)), description: `Category id, from the shop's own list. ${Object.entries(Ledger.SHOPS).map(([id, s]) => `${id}: ${Object.keys(s.categories).join(", ")}`).join(". ")}.` },
          price: { type: "number", minimum: 0, maximum: 1000000, description: "Price paid." },
          deliveredOn: { type: "string", minLength: 10, maxLength: 10, description: "Delivery date, YYYY-MM-DD, not in the future." },
          condition: { type: "string", enum: Ledger.CONDITIONS, description: "Current condition of the item." },
        },
      },
      execute: (a) => App.page.addOrder(a),
    };
  }

  static setCondition() {
    return {
      name: "set_condition",
      description: "Change the recorded condition of one order when the visitor says it changed. Use an order id from website_get_orders.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["id", "condition"],
        properties: {
          id: { type: "string", description: "Order id from website_get_orders." },
          condition: { type: "string", enum: Ledger.CONDITIONS, description: "The new condition." },
        },
      },
      execute: (a) => App.page.setCondition(a.id, a.condition),
    };
  }

  static saveClaim() {
    return {
      name: "save_claim",
      description: "Put the claim for one order on the page. Pass the order id and claim_writer's text. The page asks the shop's rules itself and uses the text only if every figure in it matches; otherwise it writes the claim from the shop's answer and returns why. Returns the text now on the page.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["id", "text"],
        properties: {
          id: { type: "string", description: "Order id from website_get_orders." },
          text: { type: "string", maxLength: 1500, description: "The draft from claim_writer." },
        },
      },
      execute: (a) => App.page.saveClaim(a.id, a.text),
    };
  }

  static markFiled() {
    return {
      name: "mark_claim_filed",
      description: "Record that the visitor has sent the return claim for one order to the shop. Only after the visitor says they sent it or asks you to record it. Cannot be undone. First call website_get_orders in the same turn and pass its version.",
      effect: "irreversible",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["id", "expectedVersion", "note"],
        properties: {
          id: { type: "string", description: "Order id from website_get_orders." },
          expectedVersion: { type: "integer", minimum: 0, description: "The ledger version from the latest website_get_orders." },
          note: { type: "string", maxLength: 400, description: "One short line: what the shop's policy outcome was." },
        },
      },
      execute: (a) => App.page.markFiled(a.id, a.expectedVersion, a.note),
    };
  }
}

export const registerActions = SiteActions.registerActions;
