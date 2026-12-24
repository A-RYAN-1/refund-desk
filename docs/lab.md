# Lab: is the answer right, and what does the shop get to see?

Run on 2026-12-24 with `gemini-3.5-flash-lite` (temperature 0) on a free key, one run per question. Both shops are invented. Questions, prompts and scoring are in `lab/`, every raw answer is in `lab/results/`.

## 1. Returns lab

40 questions over two shops: last day and one day late, delivery date against order date, final sale, opened, worn, defective, restocking fee, gifts. The right answers are computed from the shops' policy files, never written by hand (`lab/label.mjs`). An answer counts as right only if the outcome, the money, the days left, the refund route and who pays postage are all right.

Every arm gets the same model, the same question and the same order.

| | Refund Desk, asking the shop's agent | Chatbot with the shop's policy page | Chatbot with the shop's complete rules as data |
|---|---|---|---|
| Everything right | 39 of 40 | 33 of 40 | 39 of 40 |
| Said yes, the shop says no | 1 of 18 | 2 of 18 | 0 of 18 |
| Said no, the shop says yes | 0 of 22 | 2 of 22 | 0 of 22 |
| Right, without the 3 questions the page does not settle | 36 of 37 | 33 of 37 | 36 of 37 |
| Median time | 13 s | 1.4 s | 1.5 s |
| Model calls per question | about 8 | 1 | 1 |

What this shows:

- Asking the shop's agent beat reading the shop's page. Three of the page chatbot's seven misses are on questions the page does not settle.
- It did not beat a chatbot that holds the shop's complete rules. Shops do not publish those as data today. Publishing them, with an agent that applies them, is what `return-policy-kit` does.
- It is slower and uses about eight times the model calls.

**The desk's one miss.** The shopper wrote "I opened the sheets but have not slept on them". The assistant changed the saved condition from opened to unused without being asked, so the shop answered a different question and said yes.

**Limits.** One model, one run per question, two invented shops, 40 questions: a difference of one or two answers means nothing. The questions ask for a fixed last line so that a script can score them. The scoring was changed twice after the two chatbot arms were seen and before the desk arm was read, both times in the chatbots' favour (`lab/score.mjs`). One of the three questions marked as not settled by the page (q34) was also marked after its answer was seen.
