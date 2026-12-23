import { ActionBridgeClient } from "../runtime/action-transport.js";

/** All a shop is told about an order: category, days and condition. */
export function shopArgs(order) {
  return { category: order.category, days_since_delivery: order.days_since_delivery, condition: order.condition };
}

/** Ask the shop's own shared read, on the shop's origin. :param args: from shopArgs(). */
export async function askShop(shopPage, args) {
  const client = new ActionBridgeClient(new URL("bridge/action-bridge.html", shopPage).href, "Shop");
  try {
    await client.connect();
    return await client.request("execute", {
      name: "check_return", requestId: crypto.randomUUID(), slyData: {}, args,
    });
  } finally { client.dispose(); }
}
