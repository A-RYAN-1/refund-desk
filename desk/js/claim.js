/** The claim text rule: code decides the figures, the model only words them (spec entry W6).
 * Pure functions, so Node tests can run them. */
export class Claim {
  static MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

  /** Numbers a draft may state: those in the shop's reason, the shop's figures, and the ledger's. */
  static allowedNumbers(order, verdict) {
    const fee = verdict.fee_percent || 0;
    const feeAmount = Math.round(order.price * fee) / 100;
    const own = [fee, verdict.days_left, order.days_since_delivery, order.price, feeAmount, Math.round((order.price - feeAmount) * 100) / 100];
    const fromText = [verdict.reason, order.item, order.deliveredOn].join(" ");
    return new Set([...own.filter((n) => n !== null && n !== undefined), ...Claim.numbers(fromText)]);
  }

  static numbers(text) {
    return (String(text).match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || []).map((n) => Number(n.replaceAll(",", "")));
  }

  /** Why a draft must not be used, or "" when it states nothing the shop or ledger did not.
   * shortcut: figures spelled out as words ("thirty days") are not caught; add a word list if a model does it. */
  static problem(text, order, verdict) {
    const draft = String(text ?? "").trim();
    if (!draft || draft.length > 1500) return "The draft is empty or too long.";
    const allowed = Claim.allowedNumbers(order, verdict);
    const wrong = Claim.numbers(draft).find((n) => !allowed.has(n));
    if (wrong !== undefined) return `The draft states ${wrong}, which neither the shop nor your ledger gave.`;
    // A right number in the wrong role is still wrong: a percentage can only be the shop's fee.
    const percents = draft.match(/\d+(?:\.\d+)?\s*(?:%|percent|per cent)/gi) || [];
    if (percents.some((p) => parseFloat(p) !== (verdict.fee_percent || 0))) return "The draft states a percentage that is not the shop's fee.";
    const dayCounts = new Set([order.days_since_delivery, verdict.days_left, ...Claim.numbers(verdict.reason)]);
    const days = [...draft.matchAll(/(\d+)[\s-]*days?\b/gi)].map((m) => Number(m[1]));
    if (days.some((d) => !dayCounts.has(d))) return "The draft states a number of days the shop did not give.";
    const month = Claim.MONTHS[Number(order.deliveredOn.slice(5, 7)) - 1];
    // "may" is left out of the check: it is far more often the verb.
    const other = Claim.MONTHS.find((m) => m !== "may" && m !== month && new RegExp(`\\b${m}\\b`, "i").test(draft));
    if (other) return "The draft names a month that is not the delivery month.";
    if (verdict.outcome !== "full_refund" && /full refund/i.test(draft)) return "The draft promises a full refund the shop did not.";
    return "";
  }

  /** The claim written from the shop's answer alone. */
  static template(order, verdict) {
    const ask = !verdict.eligible
      ? "I understand your policy may not cover this, and I am asking you to review it."
      : verdict.outcome === "exchange_only" ? "Please arrange an exchange."
      : verdict.outcome === "refund_with_fee" ? `Please accept the return and refund me, less your ${verdict.fee_percent} percent fee.`
      : "Please accept the return and refund me.";
    return [
      "Hello,",
      `I would like to return my ${order.item}, delivered on ${order.deliveredOn}. Its condition is: ${order.condition}.`,
      `Your returns policy says: ${verdict.reason}`,
      ask,
      "Order number: [order number]",
      "Thank you,\n[your name]",
    ].join("\n\n");
  }

  /** Use the model's draft only if it passes, else rebuild it from the shop's answer. */
  static build(order, verdict, draft) {
    const reason = draft === undefined ? "" : Claim.problem(draft, order, verdict);
    const used = draft !== undefined && !reason;
    return { text: used ? String(draft).trim() : Claim.template(order, verdict), source: used ? "assistant" : "shop", rejected: reason };
  }
}
