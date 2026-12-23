// Registers the Northgate returns page's operations with the agent runtime.
import { App } from "./script.js";
import { SiteData } from "./js/site-data.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.checkReturnAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read the shop's return policy: each category with its return window in days and note, the item conditions, the defect window, the restocking fee, where refunds go and who pays return postage. Call it before explaining the policy in general. It has nothing about any shopper or order.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static checkReturnAction() {
    return {
      name: "check_return",
      description: "Apply the shop's rules to one item. Give the category id, the whole days since delivery and the condition. Returns eligible, the outcome (full_refund, refund_with_fee, exchange_only or none), the reason, the fee percent, the days left, refund_to (original_payment, store_credit or null) and postage_paid_by (shop, shopper or null). Call it for any 'can I return this' question; never work out eligibility yourself.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["category", "days_since_delivery", "condition"],
        properties: {
          category: { type: "string", enum: Object.keys(SiteData.CATEGORIES), description: "Category id from website_get_site_state." },
          days_since_delivery: { type: "integer", minimum: 0, maximum: 3650, description: "Whole days since the item was delivered." },
          condition: { type: "string", enum: SiteData.CONDITIONS, description: "The item's condition." },
        },
      },
      execute: (a) => App.page.checkReturn(a.category, a.days_since_delivery, a.condition),
    };
  }
}

export const registerActions = SiteActions.registerActions;
