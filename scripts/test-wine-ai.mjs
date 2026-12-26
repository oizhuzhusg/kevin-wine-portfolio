// Test only with local SQLite and an in-process Responses stub.
import { strict as assert } from "node:assert";
import worker from "../cloudflare-worker.js";
import { localDatabase } from "./local-db.mjs";

const DB = localDatabase();
const env = { DB, OPENAI_API_KEY: "fixture" };
const url = "https://example.invalid/vintage";
let calls = 0;
let mode = "ok";
const api = (path, body, headers = {}) => worker.fetch(new Request("https://cellar.invalid/api/" + path, {
  method: body ? "POST" : "GET", headers, body: Buffer.isBuffer(body) ? body : JSON.stringify(body)
}), env);
const read = async path => (await api(path)).json();
const photo = () => api("ai/label", Buffer.from([255,216,255,217]), { "Content-Type": "image/jpeg", "Content-Length": "4" });
const add = async key => {
  const res = await api("intakes", { producer: "Example", wine_name: key, vintage: 2019, color: "white", quantity: 1,
    locations: [], allow_unassigned: true, notes: "private provenance", auto_research: true, volume_ml: 750 },
    { "Idempotency-Key": key });
  assert.equal(res.status, 201);
  return (await res.json()).wine_id;
};
globalThis.fetch = async (endpoint, options) => {
  calls++;
  assert.equal(endpoint, "https://api.openai.com/v1/responses");
  const body = JSON.parse(options.body);
  assert.equal(body.store, false);
  assert.equal(options.body.includes("private provenance"), false);
  assert.equal(options.body.includes("B-000"), false);
  if (mode === "credit") return Response.json({}, { status: 429 });
  if (mode === "stale") DB.prepare("UPDATE wines SET notes='user edit' WHERE wine_name='stale'").run();
  const data = body.tools ? { source_url: mode === "fake" ? "https://fake.invalid/" : url,
    wine_introduction: "Verified facts", verified: true, drinking_window_start: 2026, drinking_window_end: 2031,
    current_drinking_advice: "Drink", decanting_advice: "Cool", price_url: url, price_sgd: 99,
    in_stock: true, price_evidence: "SGD 99 GST included", exact_vintage: true, gst_included: true,
    format_ml: mode === "mismatch" ? 1500 : 750, ideal_price_sgd: 80, max_price_sgd: 95, buying_reason: "Comparable" }
    : { producer: "Estate", vintage: null, nv: false, quantity: 10, location_text: "Wrong", color: "white" };
  return Response.json({ status: "completed", output: [
    { type: "web_search_call", action: { sources: [{ url }] } },
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(data) }] }
  ] });
};
try {
  assert.equal((await api("ai/label", {}, { Origin: "https://other.invalid" })).status, 403);
  assert.equal((await api("ai/label", {})).status, 400);
  assert.equal(calls, 0);
  const label = await (await photo()).json();
  assert.equal(label.producer, "Estate");
  for (const key of ["vintage", "nv", "quantity", "location_text"]) assert.equal(key in label, false);
  const id = await add("alpha");
  DB.prepare("UPDATE wines SET current_drinking_advice='mine' WHERE id=?").bind(id).run();
  const check = n => api("ai/research/" + n, {});
  await Promise.all([check(id), check(id)]);
  assert.equal(calls, 2);
  const wine = async n => (await read("wines")).find(w => w.id === n);
  const row = await wine(id);
  assert.equal(row.research.status, "done");
  assert.ok(row.notes.startsWith("private provenance"));
  assert.equal(row.current_drinking_advice, "mine");
  assert.equal(row.current_market_price_sgd, 99);
  assert.equal(row.drinking_window_end, 2031);
  assert.equal(row.max_price_sgd, 95);
  await check(id);
  assert.equal(calls, 2);
  for (mode of ["fake", "stale", "credit", "mismatch"]) {
    const n = await add(mode);
    await check(n);
    const w = await wine(n);
    assert.equal(w.research.status, mode === "mismatch" ? "done" : "failed");
    assert.equal(w.current_inventory, 1);
    assert.equal(w.current_market_price_sgd, null);
    if (mode === "stale") assert.equal(w.notes, "user edit");
    if (mode !== "mismatch") assert.equal(w.wine_introduction, null);
  }
  assert.deepEqual(await read("inventory-audit"), { counts: [], locations: [], missing_codes: 0 });
  DB.prepare("UPDATE wine_ai_usage SET calls=99").run();
  const last = await Promise.all([photo(), photo()]);
  assert.deepEqual(last.map(r => r.status).sort(), [200,429]);
  assert.equal((await read("ai/status")).remaining, 0);
  assert.equal(calls, 7);
  console.log("AI tests passed: guarded writes, missing vintage, citations, price format, concurrency, quota and manual overrides.");
} finally { DB.close(); }
