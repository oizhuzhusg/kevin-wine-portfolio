import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, after } from "node:test";
import worker from "../cloudflare-worker.js";
import { localDatabase } from "./local-db.mjs";
import { inspectCabinet, slotLabel, slotFromLocation } from "../static/cabinet.mjs";

const DB = localDatabase();
after(() => DB.close());
for (const file of ["0001_initial", "0002_order_fulfillment", "0003_storage_locations"]) {
  const sql = readFileSync(new URL("../migrations/" + file + ".sql", import.meta.url), "utf8");
  for (const statement of sql.split(";").filter(text => text.trim())) DB.prepare(statement).run();
}
DB.prepare("INSERT INTO wines (producer, wine_name, notes) VALUES ('Legacy', 'Original', 'source')").run();
const sample = { producer: "Example", wine_name: "Sample", vintage: 2010 };
const purchase = { purchase_date: "2026-09-23", quantity: 1, price_sgd: 55 };
const plan = { title: "Dinner", event_date: "2026-10-21" };
const position = "EuroCave · 第5层 · 下层 · 位置3";
const scalar = sql => Object.values(DB.prepare(sql).first())[0];

async function call(path, body, method = body ? "POST" : "GET", expected, key) {
  const response = await worker.fetch(new Request("https://test.invalid/api/" + path, {
    method, body: JSON.stringify(body), headers: key ? { "Idempotency-Key": key } : {}
  }), { DB });
  const data = await response.json();
  assert.ok(expected ? response.status === expected : response.ok, path + " " + response.status + " " + JSON.stringify(data));
  return data;
}

const add = data => call("wines", { ...sample, ...data });
const stock = async id => (await call("wines")).find(row => row.id === id);

test("existing migration data survives parallel cold startup", async () => {
  const [wines, dashboard, targets] = await Promise.all(["wines", "dashboard", "portfolio-targets"].map(name => call(name)));
  assert.equal(wines[0].notes, "source");
  assert.equal(dashboard.total_bottles, 0);
  assert.ok(targets.length > 0);
  const again = await import("../cloudflare-worker.js?restart");
  const result = await again.default.fetch(new Request("https://test.invalid/api/wines"), { DB });
  assert.deepEqual(await result.json(), wines);
});

test("new wines have defaults and parallel reads never manufacture bottles", async () => {
  const first = await add();
  assert.equal(first.current_inventory, 0);
  assert.equal(first.target_inventory, 1);
  const wine = await add({ current_inventory: 1, on_order_inventory: 1 });
  await Promise.all(["wines", "cellar-log", "bottles", "dashboard"].map(path => call(path)));
  const row = await stock(wine.id);
  assert.deepEqual(row.bottles.map(b => b.status), ["in_stock", "on_order"]);
  assert.ok(row.bottles.every(b => /^B-\d+$/.test(b.bottle_code)));
  await call("wines/" + wine.id, { current_inventory: 4 }, "PATCH", 409);
  await call("wines", { ...sample, current_inventory: -1 }, "POST", 400);
  await call("purchases", { ...purchase, wine_id: wine.id, quantity: 0 }, "POST", 400);
});

test("departure releases the original slot once and retains previous feedback on retry", async () => {
  const wine = await add({ current_inventory: 2, on_order_inventory: 1, storage_unit: "EuroCave",
    storage_shelf: 5, storage_stack: "lower", storage_positions: "3、4" });
  const [first, second, pending] = (await stock(wine.id)).bottles;
  const path = "bottles/" + first.bottle_code + "/consume";
  const feedback = { consumed_at: "2026-09-24", tasting_score: 8.5, tasting_notes: "original" };
  await call("bottles/" + pending.bottle_code + "/consume", {}, "POST", 409);
  await call("bottles/" + second.bottle_code, { status: "consumed" }, "PATCH", 409);
  await call("bottles/" + second.bottle_code, { location_text: position.replace("位置3", "位置 03") }, "PATCH", 409);
  await Promise.all([call(path, feedback), call(path, feedback)]);
  const replay = await call(path, { consumed_at: "2026-09-25" });
  assert.equal(replay.tasting_score, 8.5);
  assert.equal(replay.tasting_notes, "original");
  assert.equal(replay.consumed_at, feedback.consumed_at);
  assert.equal(replay.released_location_text, position);
  assert.equal((await stock(wine.id)).current_inventory, 1);
  await call("bottles/" + second.bottle_code, { location_text: position }, "PATCH");
  assert.ok((await call("cellar-log")).some(row => row.event_type === "moved" && row.details.includes(position)));
});

test("stale bottle dialogs cannot move or remove a bottle after another edit", async () => {
  const wine = await add({ current_inventory: 1 });
  const [b] = (await stock(wine.id)).bottles;
  const path = "bottles/" + b.bottle_code;
  const original = { expected_wine_id: wine.id, expected_location: b.location_text };
  const location = "Kadeka · 第2层 · 位置2";
  await call(path, { ...original, location_text: location }, "PATCH");
  await call(path, { ...original, location_text: null }, "PATCH", 409);
  await call(path + "/consume", original, "POST", 409);
  await call(path + "/consume", { expected_wine_id: wine.id + 1 }, "POST", 409);
  assert.equal((await stock(wine.id)).current_inventory, 1);
  assert.equal((await stock(wine.id)).bottles[0].location_text, location);
  const result = await call(path + "/consume", { expected_location: location, departure_reason: "赠送" });
  assert.equal(result.released_location_text, location);
  assert.equal(result.tasting_notes, null);
  assert.equal((await stock(wine.id)).current_inventory, 0);
  const log = (await call("cellar-log")).find(e => e.event_type === "consumed" && e.bottle_code === b.bottle_code);
  assert.equal(log.details, "赠送 · 释放位置 · " + location);
});

test("simultaneous moves into the same position leave exactly one occupant", async () => {
  const wine = await add({ current_inventory: 2 });
  const pair = (await stock(wine.id)).bottles;
  const location = "Kadeka · 第2层 · 位置3";
  const responses = await Promise.all(pair.map(b => worker.fetch(new Request("https://test.invalid/api/bottles/" + b.bottle_code,
    { method: "PATCH", body: JSON.stringify({ location_text: location }) }), { DB })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const stored = (await stock(wine.id)).bottles;
  const occupant = stored.find(b => b.location_text === location);
  const other = stored.find(b => b.location_text !== location);
  const error = await call("bottles/" + other.bottle_code, { location_text: location }, "PATCH", 409);
  assert.ok(error.error.includes(occupant.bottle_code));
  assert.equal((await call("cellar-log")).filter(e => e.wine_id === wine.id && e.event_type === "moved").length, 1);
});

test("out-of-order delivery keeps purchase identity and simultaneous requests count only once", async () => {
  const wine = await add();
  const body = { ...purchase, wine_id: wine.id };
  const one = await call("purchases", body, "POST", 201, "purchase-1");
  await call("purchases", body, "POST", 409, "purchase-1");
  const two = await call("purchases", body);
  const before = (await stock(wine.id)).bottles;
  const delivery = { fulfillment_status: "delivered", delivered_date: "2026-09-28" };
  await call("purchases/" + two.id, delivery, "PATCH");
  assert.deepEqual((await stock(wine.id)).bottles.map(b => b.status), ["on_order", "in_stock"]);
  const arrive = () => worker.fetch(new Request("https://test.invalid/api/purchases/" + one.id,
    { method: "PATCH", body: JSON.stringify(delivery) }), { DB });
  const responses = await Promise.all([arrive(), arrive()]);
  assert.ok(responses.some(r => r.ok) && responses.every(r => r.ok || r.status === 409));
  await call("purchases/" + one.id, delivery, "PATCH");
  const row = await stock(wine.id);
  assert.equal(row.current_inventory, 2);
  assert.equal(row.on_order_inventory, 0);
  assert.deepEqual(row.bottles.map(b => b.bottle_code), before.map(b => b.bottle_code));
});

test("merge preserves source metadata, bottle, purchase, tasting, plan and cellar history", async () => {
  const target = await add({ notes: "target" });
  const source = await add({ notes: "gift", current_inventory: 1 });
  const wine_id = source.id;
  const code = (await stock(wine_id)).bottles[0].bottle_code;
  await call("purchases", { ...purchase, wine_id });
  await call("tasting-notes", { ...sample, wine_id, notes: "feedback" });
  await call("tasting-events", { ...plan, wines: [{ wine_id, bottle_code: code }] });
  await call("wines/merge", { target_id: target.id, source_ids: [wine_id] });
  const row = await stock(target.id);
  assert.equal(row.current_inventory, 1);
  assert.equal(row.on_order_inventory, 1);
  assert.equal(row.notes, "target\n\ngift");
  assert.ok(row.bottles.some(b => b.bottle_code === code));
  assert.equal(scalar("SELECT COUNT(*) FROM wine_merge_history"), 2);
  for (const table of ["tasting_notes", "tasting_event_wines", "cellar_events", "bottles", "purchases"]) {
    assert.equal(scalar("SELECT COUNT(*) FROM " + table + " WHERE wine_id = " + wine_id), 0);
    assert.ok(scalar("SELECT COUNT(*) FROM " + table + " WHERE wine_id = " + target.id) > 0);
  }
});

test("invalid event rolls back and conflicting merge keeps both planned entries", async () => {
  const a = await add();
  const b = await add();
  const n = scalar("SELECT COUNT(*) FROM tasting_events");
  await call("tasting-events", { ...plan, wines: [{ wine_id: a.id }, { wine_id: a.id }] }, "POST", 400);
  await call("tasting-events", { ...plan, wines: [{ wine_id: b.id, bottle_code: "B-9999" }] }, "POST", 409);
  assert.equal(scalar("SELECT COUNT(*) FROM tasting_events"), n);
  await call("tasting-events", { ...plan, wines: [{ wine_id: a.id }, { wine_id: b.id }] });
  await call("wines/merge", { target_id: a.id, source_ids: [b.id] }, "POST", 409);
  assert.ok(await stock(b.id));
});

test("all 90 positions round-trip, conflicts and malformed locations are reported", () => {
  const { vacancies } = inspectCabinet([]);
  assert.equal(vacancies.length, 90);
  for (const slot of vacancies) assert.deepEqual(slotFromLocation(slotLabel(slot)), slot);
  const record = { status: "in_stock", location_text: position };
  const { issues } = inspectCabinet([record, record, { ...record, location_text: "Kadeka · 第8层 · 位置8" }]);
  assert.deepEqual(issues.map(i => i.type), ["duplicate_slot", "invalid_location"]);
});

test("reservations keep their physical slot and reject a second occupant", async () => {
  const wine = await add({ current_inventory: 2 });
  const [reserved, other] = (await stock(wine.id)).bottles;
  const slot = "EuroCave · 第4层 · 上层 · 前排 · 位置1";
  const annotated = slot + " · 留给 Guest";
  const result = await call("bottles/" + reserved.bottle_code, { location_text: annotated }, "PATCH");
  assert.equal(result.location_text, annotated);
  assert.deepEqual(slotFromLocation(annotated), slotFromLocation(slot));
  assert.equal(slotFromLocation(annotated + " · 位置2"), null);
  await call("bottles/" + other.bottle_code, { location_text: slot }, "PATCH", 409);
  assert.equal((await stock(wine.id)).current_inventory, 2);
});

test("an occupied position rolls back the entire wine creation", async () => {
  await add({ current_inventory: 1, storage_unit: "Kadeka", storage_shelf: 6, storage_slot: 3 });
  const before = scalar("SELECT COUNT(*) FROM wines");
  const auditBefore = scalar("SELECT COUNT(*) FROM cellar_events");
  await call("wines", { ...sample, current_inventory: 1, storage_unit: "Kadeka", storage_shelf: 6,
    storage_slot: 3 }, "POST", 409);
  assert.equal(scalar("SELECT COUNT(*) FROM wines"), before);
  assert.equal(scalar("SELECT COUNT(*) FROM cellar_events"), auditBefore);
});

test("legacy deliveries require a unique assignment and preserve old codes", async () => {
  const wine = await add({ on_order_inventory: 1 });
  const before = (await stock(wine.id)).bottles[0].bottle_code;
  const insert = DB.prepare(`INSERT INTO purchases (wine_id, purchase_date, price_sgd, quantity, total_cost, fulfillment_status)
    VALUES (?, '2026-11-01', 10, 1, 10, 'ordered')`);
  const id = insert.bind(wine.id).run().meta.last_row_id;
  await call("purchases/" + id, { fulfillment_status: "delivered" }, "PATCH");
  const [arrived] = (await stock(wine.id)).bottles;
  assert.equal(arrived.bottle_code, before);
  assert.equal(arrived.status, "in_stock");
  const other = await add({ on_order_inventory: 2 });
  const ambiguous = insert.bind(other.id).run().meta.last_row_id;
  insert.bind(other.id).run();
  await call("purchases/" + ambiguous, { fulfillment_status: "delivered" }, "PATCH", 409);
  assert.equal((await stock(other.id)).on_order_inventory, 2);
});

test("a legacy text slot cannot be taken and moving it does not keep the old position occupied", async () => {
  const wine = await add({ current_inventory: 2 });
  const [first, second] = (await stock(wine.id)).bottles;
  const location = "Kadeka · 第1层 · 位置2";
  DB.prepare("UPDATE bottles SET location_text = ? WHERE bottle_code = ?").bind(location, first.bottle_code).run();
  await call("bottles/" + second.bottle_code, { location_text: location }, "PATCH", 409);
  await call("bottles/" + first.bottle_code, { location_text: null }, "PATCH");
  await call("bottles/" + second.bottle_code, { location_text: location }, "PATCH");
});

test("tasting and standalone log retries do not duplicate records or change quantities", async () => {
  const wine = await add({ current_inventory: 1 });
  const wine_id = wine.id;
  const record = { ...sample, wine_id, tasting_date: "2026-10-01", score: 8 };
  await call("tasting-notes", record, "POST", 201, "note-1");
  await call("tasting-notes", record, "POST", 409, "note-1");
  await call("tasting-notes", { ...record, score: 40 }, "POST", 400);
  await call("tasting-notes", { ...record, tasting_date: "2026-02-31" }, "POST", 400);
  const log = { event_type: "received", wine_id };
  await call("cellar-events", log, "POST", 201, "log-1");
  await call("cellar-events", log, "POST", 409, "log-1");
  assert.equal((await stock(wine_id)).current_inventory, 1);
});

test("stale edits cannot erase newer wine or recommendation notes", async () => {
  const wine = await add({ notes: "provenance" });
  const target = await call("portfolio-targets", { ...sample, wine_name: "Unique target", notes: "provenance" });
  for (const path of ["wines/" + wine.id, "portfolio-targets/" + target.id]) {
    const latest = await call(path, { expected_notes: "provenance", notes: "provenance and research" }, "PATCH");
    assert.equal(latest.notes, "provenance and research");
    await call(path, { expected_notes: "provenance", notes: "older change" }, "PATCH", 409);
  }
  assert.equal((await stock(wine.id)).notes, "provenance and research");
});

test("invalid arrivals, malformed data and unknown purchases never change stock", async () => {
  const wine = await add();
  await call("purchases", { ...purchase, wine_id: wine.id, quantity: 1.5 }, "POST", 400);
  await call("purchases", { ...purchase, wine_id: 9999999 }, "POST", 404);
  await call("wines/" + wine.id, { category_tags: "invalid" }, "PATCH", 400);
  await call("purchases", { ...purchase, wine_id: wine.id, fulfillment_status: "delivered", quantity: 2 });
  const row = await stock(wine.id);
  assert.equal(row.current_inventory, 2);
  assert.equal(row.bottles.length, 2);
  assert.ok(row.bottles.every(b => b.status === "in_stock"));
});

test("special storage is exclusive to the approved bottle and location", async () => {
  const wine = await add({ current_inventory: 2 });
  const [a, b] = (await stock(wine.id)).bottles;
  const special = "Kadeka · 第1层 · 位置4";
  const event = { wine_id: wine.id, bottle_code: a.bottle_code, event_type: "special_storage", details: special };
  await call("cellar-events", event, "POST", 400);
  DB.prepare("INSERT INTO cellar_events (event_date,event_type,wine_id,bottle_code,details) VALUES (date('now'),'special_storage',?,?,?)")
    .bind(wine.id, a.bottle_code, special).run();
  const locate = text => DB.prepare("UPDATE bottles SET location_text = ? WHERE wine_id = ?").bind(text, wine.id).run();
  locate(special);
  const records = (await stock(wine.id)).bottles;
  assert.equal(inspectCabinet(records).vacancies.length, 90);
  assert.deepEqual((await call("inventory-audit")).locations, [{ type: "invalid_location", bottle_code: b.bottle_code }]);
  locate(special + "0");
  assert.equal((await call("inventory-audit")).locations.length, 2);
  locate(null);
  await call("bottles/" + b.bottle_code, { location_text: special }, "PATCH", 400);
});

test("voided bottles keep their identity without counting as consumed or in stock", async () => {
  const wine = await add();
  DB.prepare("INSERT INTO bottles (wine_id,status) VALUES (?, 'voided')").bind(wine.id).run();
  const [record] = (await stock(wine.id)).bottles;
  await call("bottles/" + record.bottle_code, { tasting_notes: "changed" }, "PATCH", 409);
  await call("bottles/" + record.bottle_code + "/consume", {}, "POST", 409);
  assert.equal((await stock(wine.id)).bottles[0].status, "voided");
});

test("physical intake spans cabinets and retry never duplicates bottles or purchases", async () => {
  const intake = { ...sample, wine_name: "Mixed slots", color: "white", notes: "Gift", quantity: 2,
    locations: ["Kadeka · 第3层 · 位置1", "EuroCave · 第2层 · 前排 · 位置2"] };
  const purchases = scalar("SELECT COUNT(*) FROM purchases");
  const result = await call("intakes", intake, "POST", 201, "first-batch");
  assert.deepEqual(await call("intakes/first-batch"), result);
  const wine = await stock(result.wine_id);
  assert.equal(wine.current_inventory, 2);
  assert.deepEqual(wine.bottles.map(b => b.bottle_code), result.codes);
  assert.deepEqual(wine.bottles.map(b => b.location_text), intake.locations);
  assert.equal((await call("cellar-log")).filter(e => result.codes.includes(e.bottle_code)).length, 2);
  const extra = { ...intake, wine_id: wine.id, expected_inventory: 2, notes: "Do not replace", quantity: 1,
    locations: [], allow_unassigned: true };
  await call("intakes", extra, "POST", 409, "first-batch");
  await call("intakes", extra, "POST", 201, "next-batch");
  await call("intakes", extra, "POST", 409, "stale");
  const updated = await stock(wine.id);
  assert.equal(updated.notes, "Gift");
  assert.equal(updated.current_inventory, 3);
  assert.equal(updated.bottles[2].location_text, null);
  assert.equal(scalar("SELECT COUNT(*) FROM purchases"), purchases);
  await call("intakes", { ...intake, quantity: 1, locations: [], allow_unassigned: true }, "POST", 409, "duplicate-wine");
});

test("intake rejects occupied, duplicate, invalid and incomplete placements without partial writes", async () => {
  const base = { ...sample, wine_name: "Rejected", color: "red", quantity: 2 };
  const free = "Kadeka · 第3层 · 位置2";
  const before = (await call("bottles")).length;
  for (const [locations, status] of [[[free, free], 409], [[free, "Kadeka · 第3层 · 位置1"], 409],
    [[free, "EuroCave · 第4层 · 下层 · 后排 · 位置7"], 400], [[free], 400], [[free, null], 400]]) {
    await call("intakes", { ...base, locations }, "POST", status, "bad-batch");
  }
  assert.equal((await call("bottles")).length, before);
  assert.equal((await call("wines")).some(w => w.wine_name === base.wine_name), false);
});

test("legacy mismatch is reported without silent repair", async () => {
  assert.deepEqual(await call("inventory-audit"), { counts: [], locations: [], missing_codes: 0 });
  const wine = await add();
  DB.prepare("UPDATE wines SET current_inventory = 1 WHERE id = ?").bind(wine.id).run();
  assert.equal((await call("inventory-audit")).counts[0].wine_id, wine.id);
  assert.equal((await stock(wine.id)).bottles.length, 0);
  await call("purchases", { ...purchase, wine_id: wine.id }, "POST", 409);
});
