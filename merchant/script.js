import { SiteData } from "./js/site-data.js";

/** Page logic for the Northgate Outfitters returns page. */
class Page {
  /** Return the policy as plain data. */
  getState() {
    return {
      shop: "Northgate Outfitters (a fictional shop for a demo)",
      categories: Object.entries(SiteData.CATEGORIES).map(([id, c]) => ({ id, label: c.label, windowDays: c.windowDays, note: c.note })),
      conditions: SiteData.CONDITIONS,
      defectWindowDays: SiteData.DEFECT_WINDOW_DAYS,
      restockPercent: SiteData.RESTOCK_PERCENT,
      refundNote: SiteData.REFUND_NOTE,
      postageNote: SiteData.POSTAGE_NOTE,
    };
  }

  /** Check one item against the rules. */
  checkReturn(category, days, condition) {
    return SiteData.check(category, days, condition);
  }
}

export class App {
  static page = new Page();

  /** Render the policy table and the quick checker. */
  static init() {
    const body = document.querySelector("#policy-rows");
    if (body) {
      for (const [id, c] of Object.entries(SiteData.CATEGORIES)) {
        const tr = document.createElement("tr");
        for (const text of [c.label, c.windowDays ? `${c.windowDays} days` : "none", c.note]) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.append(td);
        }
        tr.dataset.id = id;
        body.append(tr);
      }
    }
    const terms = document.querySelector("#refund-terms");
    if (terms) terms.textContent = `${SiteData.REFUND_NOTE} ${SiteData.POSTAGE_NOTE}`;
    const form = document.querySelector("#check-form");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const r = App.page.checkReturn(f.get("category"), Number(f.get("days")), f.get("condition"));
      document.querySelector("#check-result").textContent = r.ok
        ? `${r.eligible ? "Eligible" : "Not eligible"}: ${r.reason}${r.fee_percent ? ` Fee ${r.fee_percent} percent.` : ""}${r.refund_to ? ` Refund to: ${r.refund_to === "store_credit" ? "store credit" : "original payment method"}.` : ""}${r.postage_paid_by ? ` Return postage paid by: ${r.postage_paid_by === "shop" ? "us" : "you"}.` : ""}`
        : r.reason;
    });
  }
}
if (typeof document !== "undefined") App.init();
