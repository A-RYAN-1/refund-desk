import assert from "node:assert/strict";
import { test } from "node:test";
import { Fallback } from "../js/fallback.js";

const init = () => ({ method: "POST", headers: { Authorization: "Bearer otari-key" }, body: '{"model":"m","messages":[]}' });

function fake(status) {
  const calls = [];
  const send = async (url, options) => {
    calls.push({ url, options });
    return { status: url === Fallback.OTARI ? status : 200 };
  };
  return { calls, send };
}

test("a 402 from Otari goes to Gemini, without the Otari key, and stays there", async () => {
  const { calls, send } = fake(402);
  const reasons = [];
  const fetcher = Fallback.wrap(send, () => "gem-key", (reason) => reasons.push(reason));
  assert.equal((await fetcher(Fallback.OTARI, init())).status, 200);
  await fetcher(Fallback.OTARI, init());
  assert.deepEqual(calls.map((c) => c.url), [Fallback.OTARI, Fallback.GEMINI, Fallback.GEMINI]);
  assert.equal(calls[1].options.headers.Authorization, "Bearer gem-key");
  assert.equal(JSON.parse(calls[1].options.body).model, Fallback.MODEL);
  assert.deepEqual(reasons, ["it answered 402"]);
});

test("Otari answers are kept, and a wrong key is not hidden", async () => {
  for (const status of [200, 401]) {
    const { calls, send } = fake(status);
    const response = await Fallback.wrap(send, () => "gem-key", assert.fail)(Fallback.OTARI, init());
    assert.equal(response.status, status);
    assert.equal(calls.length, 1);
  }
});

test("without a backup key, or for another address, nothing changes", async () => {
  const { calls, send } = fake(402);
  await Fallback.wrap(send, () => "", assert.fail)(Fallback.OTARI, init());
  await Fallback.wrap(send, () => "gem-key", assert.fail)("https://shop.example/links.json");
  assert.deepEqual(calls.map((c) => c.url), [Fallback.OTARI, "https://shop.example/links.json"]);
});

test("a stopped message is not retried", async () => {
  const send = async () => {
    throw new Error("aborted");
  };
  const fetcher = Fallback.wrap(send, () => "gem-key", assert.fail);
  await assert.rejects(fetcher(Fallback.OTARI, { ...init(), signal: { aborted: true } }));
});
