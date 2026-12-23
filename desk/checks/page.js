import { App } from "../script.js";
import { Checks } from "../js/checks.js";

/** Draws one card per check and runs them one at a time: each run watches the page's requests. */
class ChecksPage {
  static results = new Map();

  static card(check) {
    const status = App.el("p", { class: "check-status muted", role: "status" }, "Not run yet");
    const lines = App.el("ul", {});
    const log = App.el("pre", {});
    const details = App.el("details", {}, App.el("summary", {}, "Full log"), log);
    details.hidden = true;
    const button = App.el("button", { type: "button", "aria-label": `Run: ${check.title}`, onclick: () => ChecksPage.start([check]) }, "Run");
    const card = App.el("li", { class: "evidence-card check", id: check.id },
      App.el("div", { class: "check-head" }, App.el("h2", {}, check.title), button),
      App.el("p", {}, check.expect), status, lines, details);
    ChecksPage.results.set(check.id, { status, lines, log, details });
    return card;
  }

  static async start(checks) {
    const buttons = document.querySelectorAll("button");
    const summary = document.querySelector("#summary");
    for (const b of buttons) b.disabled = true;
    summary.textContent = "";
    let passed = 0;
    for (const check of checks) {
      const { status, lines, log, details } = ChecksPage.results.get(check.id);
      status.className = "check-status muted";
      status.textContent = "Running...";
      lines.replaceChildren();
      let result;
      try { result = await Checks.check(check, location.origin); }
      catch (error) { result = { pass: false, lines: [`The check itself broke: ${error.message}`], log: [] }; }
      if (result.pass) passed += 1;
      status.className = `check-status ${result.pass ? "ok" : "err"}`;
      status.textContent = result.pass ? "Passed" : "Failed";
      lines.replaceChildren(...result.lines.map((line) => App.el("li", {}, line)));
      log.textContent = JSON.stringify(result.log, null, 1);
      details.hidden = false;
    }
    if (checks.length > 1) summary.textContent = `${passed} of ${checks.length} passed`;
    for (const b of buttons) b.disabled = false;
  }

  static init() {
    document.querySelector("#checks").append(...Checks.LIST.map(ChecksPage.card));
    document.querySelector("#run-all").addEventListener("click", () => ChecksPage.start(Checks.LIST));
  }
}
ChecksPage.init();
