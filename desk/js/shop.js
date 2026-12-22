import { ActionBridgeClient } from "../runtime/action-transport.js";

/** Ask the shop's own shared read, on the shop's origin. Sends category, days and condition only. */
export async function askShop(shopPage, order) {
  const client = new ActionBridgeClient(new URL("bridge/action-bridge.html", shopPage).href, "Shop");
  try {
    await client.connect();
    return await client.request("execute", {
      name: "check_return", requestId: crypto.randomUUID(), slyData: {},
      args: { category: order.category, days_since_delivery: order.days_since_delivery, condition: order.condition },
    });
  } finally { client.dispose(); }
}
