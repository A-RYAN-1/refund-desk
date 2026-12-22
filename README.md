# refund-desk

Entry for the Open Agentic Web Challenge. Two open agentic websites on two origins:

- `merchant/` Northgate Outfitters (a fictional shop). Publishes the network `northgate_returns` and shares two public reads (return rules) through its action bridge. Live: https://northgate-returns.a-ryan-1.workers.dev
- `desk/` Refund Desk, the shopper-side site (in progress). Loads the merchant's network after the shopper consents and runs it in their browser on their own key.

`tools/` holds the official agentify-website skill and conformance check (Apache-2.0, from cognizant-ai-labs/agentic-web; see `tools/UPSTREAM-LICENSE-Apache-2.0.txt`). Each site carries a copy of the official browser runtime unchanged.

Test: `node --test "merchant/tests/*.test.mjs"`. Rebuild a network: `node tools/skills/agentify-website/scripts/build_network.mjs merchant/northgate_returns.hocon --manifest merchant/agent-manifest.json`.

**Claim text (2026-12-22):** "Draft claim" asks the shop's shared `check_return` read and writes the claim from its answer. A draft from the assistant is used only if every figure in it matches the shop and the ledger (`desk/js/claim.js`, tests in `desk/tests/claim.test.mjs`).

**Backup model (2026-12-23):** the desk uses the visitor's Otari key first. When Otari answers 402, 429 or a server error, or cannot be reached, the same request goes to Gemini on a backup key the visitor saves for that tab (`desk/js/fallback.js`, tests in `desk/tests/fallback.test.mjs`).

Test the desk: `node --test "desk/tests/*.test.mjs"`.

The assistants send the visitor's messages and the page data they read to the LLM provider the visitor picks.
