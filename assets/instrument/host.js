/*
 * api.verifrax.net: what this host does.
 *
 * It answers calls. This page reads the host's own OpenAPI document, lists every operation in it, and
 * calls them from the visitor's device against this host, showing exactly what came back.
 * It is the API host boundary. What it serves are projections and examples. It is not governed execution
 * of record, and the page says so wherever the answers do.
 */
import { start } from "../system/system.js";

const TIMEOUT_MS = 12000;
const ID = /^[A-Za-z0-9._-]{1,80}$/;

async function call(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();
  try {
    const response = await fetch(path.replace(/^\//, ""), { cache: "no-store", signal: controller.signal });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { path, ok: response.ok, status: response.status, ms: Math.round(performance.now() - started), bytes: text.length, json, text: json ? null : text.slice(0, 2000) };
  } catch (error) {
    return { path, ok: false, status: 0, ms: Math.round(performance.now() - started), bytes: 0, json: null, text: null, error: error && error.name === "AbortError" ? "no answer in time" : "the call did not complete" };
  } finally {
    clearTimeout(timer);
  }
}
const kindOf = (answer) => (answer.json ? answer.json.kind || answer.json.status || answer.json.class || answer.json.openapi || "" : "");

start({
  name: "api.verifrax.net",
  role: "api",
  async instrument({ ui, controls }) {
    const { h } = ui;
    const spec = (await ui.readJson("openapi.json")).json;
    const operations = Object.entries(spec.paths || {}).filter(([, item]) => item.get).map(([path, item]) => ({ path, summary: item.get.summary || item.get.operationId || "", fixed: !path.includes("{") }));
    const fixed = operations.filter((op) => op.fixed);
    const byId = operations.filter((op) => !op.fixed);

    function showOne(answer, asked) {
      const boundary = answer.json && answer.json.not_governed_execution_of_record === true;
      ui.setResult([
        ui.verdict({
          kicker: `GET ${answer.path}`,
          word: answer.status ? `HTTP ${answer.status}` : "NO ANSWER",
          tone: answer.ok ? "proven" : "failed",
          line: answer.ok ? `Answered in ${answer.ms} ms with ${ui.fmtBytes(answer.bytes)}.${boundary ? " The answer itself says it is not governed execution of record." : ""}` : answer.error || "This host does not serve that address. It serves the published operations and their examples only."
        }),
        answer.json ? ui.code(answer.json) : answer.text ? ui.code(answer.text) : null,
        h("div", { class: "actions" }, ui.link("Open the address", answer.path.replace(/^\//, ""), { small: true, id: "open-address" }),
          answer.json ? ui.copyButton("Copy the body", () => JSON.stringify(answer.json, null, 2), "copy-body") : null)
      ], { called_at: new Date().toISOString(), operations: [{ path: answer.path, ok: answer.ok, status: answer.status, ms: answer.ms, body: answer.json }], answering: answer.ok ? 1 : 0, total: 1 }, { quiet: !asked });
    }
    async function callAll() {
      all.disabled = true;
      ui.showError("");
      const calledAt = new Date().toISOString();
      const answers = [];
      for (let i = 0; i < fixed.length; i += 1) {
        ui.progress(i / fixed.length);
        answers.push(await call(fixed[i].path));
      }
      ui.progress(null);
      const answering = answers.filter((a) => a.ok).length;
      const report = { called_at: calledAt, operations: answers.map((a) => ({ path: a.path, ok: a.ok, status: a.status, ms: a.ms, body: a.json })), answering, total: answers.length };
      ui.setResult([
        ui.verdict({ kicker: `Called ${ui.fmtTime(calledAt)} from this device`, word: `${answering} OF ${answers.length} ANSWERING`, tone: answering === answers.length ? "proven" : answering ? "self" : "failed",
          line: `Contract ${spec.info.title} ${spec.info.version}. Each row is one real call to this host.` }),
        ui.rows(answers.map((a) => ({ state: a.ok ? "proven" : "failed", name: `GET ${a.path}`, href: a.path.replace(/^\//, ""), value: a.status ? `${a.status} · ${a.ms} ms` : "NO ANSWER", text: String(kindOf(a)).replace(/_/g, " ") }))),
        h("div", { class: "actions" }, ui.copyButton("Copy as JSON", () => JSON.stringify(report, null, 2), "copy-calls")),
        ui.note("These are projections and examples served by the API host. Law stays in SYNTAGMARIUM, accepted state in ORBISTIUM, and execution of record in CORPIFORM.")
      ], report);
      all.disabled = false;
    }

    const all = ui.button("Call every operation", callAll, { primary: true, id: "call-all" });
    const list = ui.register({
      id: "lookup", label: "Search the operations", records: fixed, placeholder: "Search the operations", limit: 12,
      title: (op) => `GET ${op.path}`, summary: (op) => op.summary, text: (op) => `${op.path} ${op.summary}`,
      onOpen: async (op) => showOne(await call(op.path), true)
    });
    controls.append(ui.row(all), list.el);
    if (byId.length) {
      const id = ui.field({ id: "record-id", label: "Or ask for a record by id", placeholder: "example-0001", value: "example-0001" });
      const buttons = byId.map((op) => ui.button(`GET ${op.path.replace("{id}", "…")}`, async () => {
        const value = id.input.value.trim();
        if (!ID.test(value)) { ui.showError("An id is letters, digits, dots, dashes and underscores."); return; }
        ui.showError("");
        showOne(await call(op.path.replace("{id}", value)), true);
      }, { small: true, id: `get-${op.path.split("/")[2]}` }));
      controls.append(id.el, ui.row(...buttons));
    }
    controls.append(ui.note(`${spec.info.title} ${spec.info.version}, `, h("a", { href: "openapi.json" }, "OpenAPI document"), `. ${operations.length} operations.`));
  }
});
