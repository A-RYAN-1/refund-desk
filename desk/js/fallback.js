// Otari first. When it refuses (no credit, rate limit, server error) or cannot be
// reached, the same request goes to Gemini on the visitor's own backup key.
export class Fallback {
  static OTARI = "https://api.otari.ai/api/v1/chat/completions";
  static GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  static MODEL = "gemini-3.5-flash-lite";

  /**
   * Wrap a fetch function.
   *
   * :param send: The fetch to wrap.
   * :param getKey: Returns the visitor's Gemini key, or "" when none is saved.
   * :param onSwitch: Told why, the first time a request moves to Gemini.
   * :return: A fetch that behaves like send for every other request.
   */
  static wrap(send, getKey, onSwitch) {
    // Stay on Gemini once switched: one answer's tool calls must come from one provider.
    // shortcut: if Otari fails halfway through an answer, Gemini may refuse Otari's tool
    // calls; sending the message again works.
    let switched = false;
    return async (url, init) => {
      const key = String(url) === Fallback.OTARI ? getKey() : "";
      if (!key) {
        return send(url, init);
      }
      if (!switched) {
        let reason;
        try {
          const response = await send(url, init);
          if (response.status !== 402 && response.status !== 429 && response.status < 500) {
            return response;
          }
          reason = `it answered ${response.status}`;
        } catch (error) {
          if (init.signal?.aborted) {
            throw error;
          }
          reason = "it could not be reached";
        }
        switched = true;
        onSwitch(reason);
      }
      return send(Fallback.GEMINI, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ ...JSON.parse(init.body), model: Fallback.MODEL }),
      });
    };
  }
}
