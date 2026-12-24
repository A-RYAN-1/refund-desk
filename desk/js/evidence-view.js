/** Draws the evidence entries. Everything is set as text, never as HTML. */
export class EvidenceView {
  static STATUS = { waiting: "Waiting for an answer", answered: "Answered", failed: "Did not finish", declined: "Nothing went to the shop", stopped: "Stopped by this page. Nothing went to the shop" };
  static CHECKS = { key: "Your AI key", email: "An email address", orderId: "Your order id here", item: "The item name" };
  static FIELDS = { category: "Category", days_since_delivery: "Days since delivery", condition: "Condition" };

  static render(entries, el) {
    document.querySelector("#evidence-empty").hidden = entries.length > 0;
    document.querySelector("#evidence-list").replaceChildren(...entries.toReversed().map((e) => EvidenceView.card(e, el)));
  }

  static card(entry, el) {
    const rows = [];
    const row = (label, ...value) => rows.push(el("div", {}, el("dt", {}, label), el("dd", {}, ...value)));
    row("Permission", `${entry.permission}, ${entry.at.toLocaleTimeString()}`);
    if (["declined", "stopped"].includes(entry.status)) {
      row("Not sent", entry.request);
    } else {
      if (entry.request) row("Request to the shop's agent", entry.request);
      for (const read of entry.reads) {
        row("Asked the shop's rules", Object.entries(read.args || {}).map(([k, v]) => `${EvidenceView.FIELDS[k] || k}: ${v}`).join(", ") || "no details");
      }
      row("Private fields passed", entry.privateFields.join(", ") || "none");
      row("Checked for", el("ul", {}, ...Object.entries(EvidenceView.CHECKS).map(([name, label]) =>
        el("li", { class: entry.found[name] ? "err" : "" }, `${label}: ${entry.found[name] ? "SENT" : "not sent"}`))));
      if (entry.files.length) row("Files read from the shop", entry.files.join(", "));
      if (entry.card || entry.span) row("AI model that ran the shop's agent", entry.models.map((m) => `${m.host} (${m.result})`).join(", ") || "none yet");
      if (entry.answer) row("Answer", entry.answer.replaceAll("**", "") + (entry.answer.length >= 300 ? "..." : ""));
    }
    return el("li", { class: "evidence-card" },
      el("h3", {}, entry.host), el("p", { class: "muted" }, EvidenceView.STATUS[entry.status]), el("dl", {}, ...rows));
  }
}
