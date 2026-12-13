/* api.verifrax.net: what only this host can check about itself. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function check({ page, ok, at, root }) {
  const spec = JSON.parse(await readFile(join(root, "openapi.json"), "utf8"));
  const fixed = Object.keys(spec.paths).filter((p) => !p.includes("{"));
  const listed = await page.evaluate(() => [...document.querySelectorAll(".register-item b")].map((b) => b.textContent));
  ok(`${at}: every operation of the OpenAPI document that needs no id is listed`, listed.length === fixed.length && fixed.every((p) => listed.includes(`GET ${p}`)), listed.join(", "));
  await page.click("#call-all");
  await page.waitForFunction(() => { const r = window.verifrax.result(); return r && r.total > 1 && !document.getElementById("call-all").disabled; }, null, { timeout: 60000 });
  const all = await page.evaluate(() => ({ report: window.verifrax.result(), word: document.querySelector("#result .verdict-word").textContent, rows: document.querySelectorAll("#result .rows li").length }));
  ok(`${at}: calling every operation really calls this host, once each, and every one answers`, all.report.total === fixed.length && all.report.answering === fixed.length && all.rows === fixed.length && all.word === `${fixed.length} OF ${fixed.length} ANSWERING`, all.word);
  const health = all.report.operations.find((o) => o.path === "/healthz");
  const published = JSON.parse(await readFile(join(root, "healthz"), "utf8"));
  ok(`${at}: an answer shown is the body the host serves, unchanged`, JSON.stringify(health.body) === JSON.stringify(published) && health.status === 200);
  await page.fill("#record-id", "no-such-record");
  await page.click("#get-receipt");
  await page.waitForFunction(() => { const r = window.verifrax.result(); return r && r.total === 1 && r.operations[0].path === "/api/receipt/no-such-record"; }, null, { timeout: 20000 });
  const missing = await page.evaluate(() => ({ report: window.verifrax.result(), word: document.querySelector("#result .verdict-word").textContent, tone: document.querySelector("#result .verdict").dataset.tone }));
  ok(`${at}: an id the host does not serve is reported as not served, not dressed up as an answer`, missing.word === "HTTP 404" && missing.tone === "failed" && missing.report.answering === 0);
  await page.fill("#record-id", "../healthz");
  await page.click("#get-receipt");
  ok(`${at}: an id that is not an id is refused before any call is made`, await page.evaluate(() => /An id is letters/.test(document.getElementById("instrument-error").textContent) && window.verifrax.result().operations[0].path === "/api/receipt/no-such-record"));
}
