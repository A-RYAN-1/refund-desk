# refund-desk

Entry for the Open Agentic Web Challenge. Two open agentic websites on two origins:

- `merchant/` Northgate Outfitters (a fictional shop). Publishes the network `northgate_returns` and shares two public reads (return rules) through its action bridge. Live: https://northgate-returns.a-ryan-1.workers.dev
- `desk/` Refund Desk, the shopper-side site (in progress). Loads the merchant's network after the shopper consents and runs it in their browser on their own key.

`tools/` holds the official agentify-website skill and conformance check (Apache-2.0, from cognizant-ai-labs/agentic-web; see `tools/UPSTREAM-LICENSE-Apache-2.0.txt`). Each site carries a copy of the official browser runtime unchanged.

Test: `node --test "merchant/tests/*.test.mjs"`. Rebuild a network: `node tools/agentify-skill/agentify-website/scripts/build_network.mjs merchant/northgate_returns.hocon --manifest merchant/agent-manifest.json`.

The assistants send the visitor's messages and the page data they read to the LLM provider the visitor picks.
