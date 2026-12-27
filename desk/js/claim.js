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

  /** An order number written after the word "order", such as "order NG-48213". */
  static ORDER_REF = /(\border(?:\s+(?:number|no\.?|id))?\s*[:#]?\s*)((?:[A-Z]{1,5}-?)?\d{4,})\b/gi;

  /** The order numbers the shopper typed: theirs to state in their own claim. */
  static orderRefs(messages) {
    return new Set(messages.flatMap((m) => [...String(m).matchAll(Claim.ORDER_REF)].map((r) => r[2].toUpperCase())));
  }

  /** Why a draft must not be used, or "" when it states nothing the shop or ledger did not.
   * shortcut: figures spelled out as words ("thirty days") are not caught; add a word list if a model does it. */
  static problem(text, order, verdict, refs = new Set()) {
    const draft = String(text ?? "").trim();
    if (!draft || draft.length > 1500) return "The draft is empty or too long.";
    const allowed = Claim.allowedNumbers(order, verdict);
    const figures = draft.replace(Claim.ORDER_REF, (all, lead, ref) => (refs.has(ref.toUpperCase()) ? lead : all));
    const wrong = Claim.numbers(figures).find((n) => !allowed.has(n));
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
    if (verdict.refund_to !== "store_credit" && /store credit|voucher/i.test(draft.replaceAll(order.item, ""))) return "The draft mentions store credit, which the shop did not state.";
    if (verdict.refund_to !== "original_payment" && /original (?:form of )?payment|\b(?:my|the) (?:\w+ )?(?:card|bank account)\b/i.test(draft.replace(/gift card/gi, ""))) return "The draft asks for the money back a way the shop did not state.";
    if (verdict.postage_paid_by !== "shop" && /free returns?\b|prepaid|(?<!\bI(?: will| can|'ll)? )\b(?:cover|pay)(?: for)? (?:the |my )?(?:return )?(?:postage|shipping)/i.test(draft)) return "The draft says the shop pays return postage, which it did not state.";
    if (verdict.outcome !== "full_refund" && /full refund/i.test(draft)) return "The draft promises a full refund the shop did not.";
    return "";
  }

  /** The two facts shoppers miss most, as {label: value}. Says so when the shop is silent. */
  static terms(verdict) {
    if (!verdict.eligible) return {};
    const silent = "The shop does not say";
    const postage = { shop: "The shop pays", shopper: "You pay" }[verdict.postage_paid_by] || silent;
    if (verdict.outcome === "exchange_only") return { "What you get": "An exchange, no refund", "Return postage": postage };
    const refund = { original_payment: "Money, to your original payment method", store_credit: "Store credit, not money" }[verdict.refund_to] || silent;
    return { "What you get": refund, "Return postage": postage };
  }

  /** "28 December" for a YYYY-MM-DD date plus some days. */
  static day(isoDate, plus = 0) {
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + plus)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  }

  /** The verdict as the page shows it. Every figure comes from the shop's answer and the ledger, none from a model.
   * :return: {can, headline, left, span: [delivered, last day] or null, bill: [[label, amount]]}. */
  static summary(order, verdict) {
    const { eligible, outcome, days_left: left, fee_percent: fee = 0 } = verdict;
    const span = eligible && left !== null && left !== undefined ? [Claim.day(order.deliveredOn), Claim.day(order.deliveredOn, order.days_since_delivery + left)] : null;
    const until = span ? (left === 0 ? ", today only" : ` until ${span[1]}`) : "";
    const headline = !eligible ? "No, the shop will not take it back" : outcome === "exchange_only" ? `You can exchange it${until}` : `Yes, it can go back${until}`;
    const bill = [], amount = (n) => n.toFixed(2);
    if (eligible && outcome !== "exchange_only" && order.price > 0) {
      const off = Math.round(order.price * fee) / 100;
      bill.push(["You paid", amount(order.price)]);
      if (off) bill.push([`Restocking fee, ${fee} percent`, `-${amount(off)}`]);
      bill.push(["You get back", amount(order.price - off)]);
    }
    return { can: eligible, headline, left: span ? (left === 0 ? "Last day" : `${left} day${left === 1 ? "" : "s"} left`) : "", span, bill };
  }

  /** The claim written from the shop's answer alone. */
  static template(order, verdict) {
    const to = { original_payment: " to my original payment method", store_credit: " as store credit" }[verdict.refund_to] || "";
    const postage = verdict.eligible && verdict.postage_paid_by === "shop" ? " Please send me a prepaid return label." : "";
    const ask = !verdict.eligible
      ? "I understand your policy may not cover this, and I am asking you to review it."
      : verdict.outcome === "exchange_only" ? "Please arrange an exchange."
      : verdict.outcome === "refund_with_fee" ? `Please accept the return and refund me${to}, less your ${verdict.fee_percent} percent fee.`
      : `Please accept the return and refund me${to}.`;
    return [
      "Hello,",
      `I would like to return my ${order.item}, delivered on ${order.deliveredOn}. Its condition is: ${order.condition}.`,
      `Your returns policy says: ${verdict.reason}`,
      ask + postage,
      "Order number: [order number]",
      "Thank you,\n[your name]",
    ].join("\n\n");
  }

  /** Use the model's draft only if it passes, else rebuild it from the shop's answer. */
  static build(order, verdict, draft, refs) {
    const reason = draft === undefined ? "" : Claim.problem(draft, order, verdict, refs);
    const used = draft !== undefined && !reason;
    return { text: used ? String(draft).trim() : Claim.template(order, verdict), source: used ? "assistant" : "shop", rejected: reason };
  }
}
