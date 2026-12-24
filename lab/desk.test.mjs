import assert from "node:assert/strict";
import test from "node:test";
import { assemble } from "./desk.mjs";

test("a streamed reply is put together from its pieces", () => {
  const chunk = (delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}`;
  const sse = [chunk({ content: "Ye" }), chunk({ content: "s" }), chunk({ tool_calls: [{ index: 0, function: { name: "a", arguments: "{\"x\"" } }] }), chunk({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }), chunk({ tool_calls: [{ function: { name: "b", arguments: "{}" } }] }), "data: [DONE]"].join("\n\n");
  assert.deepEqual(assemble(sse), { content: "Yes", tool_calls: [{ name: "a", arguments: "{\"x\":1}" }, { name: "b", arguments: "{}" }] });
});
