import seedTargets from "./seed-targets.json" with { type: "json" };
import burgundyInao from "./burgundy-inao.json" with { type: "json" };

import preferences from "./config/recommendation.json" with { type: "json" };
import { inspectCabinet, slotFromLocation, slotKey, slotLabel } from "./static/cabinet.mjs";
import { aiSchema, aiEndpoint, attachResearch } from "./wine-ai.mjs";

const CATEGORIES = ["Drink Now", "Cellar", "Business", "Discovery"];
const COLORS = ["red", "white", "sparkling", "sweet", "fortified"];
const FULFILLMENT_STATUSES = ["ordered", "delivered"];
const RETIRED_TARGETS = [
  ["Domaine Bruno Clair", "Gevrey-Chambertin 1er Cru Clos du Fonteny"],
  ["Domaine de Courcel", "Pommard 1er Cru Les Grands Epenots"]
];
let seedPromise;
let schemaPromise;

const SCHEMA_STATEMENTS = [
  ...aiSchema,
  `CREATE TABLE IF NOT EXISTS wine_merge_history (
    target_id INTEGER NOT NULL, original_id INTEGER NOT NULL, original_record TEXT NOT NULL,
    merged_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS portfolio_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, producer TEXT NOT NULL, wine_name TEXT NOT NULL,
    region TEXT, country TEXT, color TEXT NOT NULL, recommended_vintages TEXT, avoid_vintages TEXT,
    ideal_price_sgd REAL, max_price_sgd REAL, role TEXT NOT NULL DEFAULT 'Discovery',
    stage TEXT NOT NULL DEFAULT 'Ready', status TEXT NOT NULL DEFAULT 'Wishlist', personal_score REAL,
    would_buy_again TEXT, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (producer, wine_name))`,
  `CREATE TABLE IF NOT EXISTS wines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, producer TEXT NOT NULL, wine_name TEXT NOT NULL,
    region TEXT, country TEXT, appellation TEXT, vineyard_or_climat TEXT, classification TEXT,
    grape_variety TEXT, color TEXT NOT NULL DEFAULT 'red', vintage INTEGER, drinking_window_start INTEGER,
    drinking_window_end INTEGER, ideal_price_sgd REAL, max_price_sgd REAL, current_market_price_sgd REAL,
    current_inventory INTEGER NOT NULL DEFAULT 0, on_order_inventory INTEGER NOT NULL DEFAULT 0,
    target_inventory INTEGER NOT NULL DEFAULT 1,
    storage_unit TEXT, storage_shelf INTEGER, storage_row TEXT, storage_stack TEXT, storage_slot INTEGER, storage_positions TEXT,
    personal_score REAL, portfolio_role_reason TEXT, wine_introduction TEXT,
    current_drinking_advice TEXT, decanting_advice TEXT,
    category_tags TEXT NOT NULL DEFAULT '[]', style_tags TEXT NOT NULL DEFAULT '[]',
    notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT, wine_id INTEGER NOT NULL, purchase_date TEXT NOT NULL,
    merchant TEXT, price_sgd REAL NOT NULL, quantity INTEGER NOT NULL, delivery_fee REAL NOT NULL DEFAULT 0,
    total_cost REAL NOT NULL, fulfillment_status TEXT NOT NULL DEFAULT 'delivered',
    estimated_delivery_date TEXT, delivered_date TEXT, purchase_reason TEXT, source_file_or_link TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS bottles (
    id INTEGER PRIMARY KEY AUTOINCREMENT, bottle_code TEXT UNIQUE,
    wine_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'in_stock',
    location_text TEXT, released_location_text TEXT, consumed_at TEXT, tasting_score REAL, tasting_notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS tasting_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_date TEXT NOT NULL,
    title TEXT NOT NULL, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS tasting_event_wines (
    event_id INTEGER NOT NULL, wine_id INTEGER NOT NULL, serving_order INTEGER NOT NULL,
    bottle_code TEXT, service_note TEXT, PRIMARY KEY (event_id, wine_id),
    FOREIGN KEY (event_id) REFERENCES tasting_events(id) ON DELETE CASCADE,
    FOREIGN KEY (wine_id) REFERENCES wines(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS cellar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_date TEXT NOT NULL,
    event_type TEXT NOT NULL, wine_id INTEGER, bottle_code TEXT, quantity INTEGER NOT NULL DEFAULT 1,
    details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS tasting_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tasting_date TEXT,
    source TEXT NOT NULL DEFAULT 'external', venue TEXT, wine_id INTEGER,
    producer TEXT NOT NULL, wine_name TEXT NOT NULL, vintage INTEGER,
    region TEXT, color TEXT, score REAL, notes TEXT, would_drink_again TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`
];

const SCHEMA_UPDATES = [
  "ALTER TABLE wines ADD COLUMN portfolio_role_reason TEXT",
  "ALTER TABLE wines ADD COLUMN wine_introduction TEXT",
  "ALTER TABLE wines ADD COLUMN current_drinking_advice TEXT",
  "ALTER TABLE wines ADD COLUMN decanting_advice TEXT",
  "ALTER TABLE wines ADD COLUMN on_order_inventory INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE purchases ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'delivered'",
  "ALTER TABLE purchases ADD COLUMN estimated_delivery_date TEXT",
  "ALTER TABLE purchases ADD COLUMN delivered_date TEXT",
  "ALTER TABLE wines ADD COLUMN storage_unit TEXT",
  "ALTER TABLE wines ADD COLUMN storage_shelf INTEGER",
  "ALTER TABLE wines ADD COLUMN storage_row TEXT",
  "ALTER TABLE wines ADD COLUMN storage_stack TEXT",
  "ALTER TABLE wines ADD COLUMN storage_slot INTEGER",
  "ALTER TABLE wines ADD COLUMN current_market_price_sgd REAL",
  "ALTER TABLE wines ADD COLUMN storage_positions TEXT",
  "ALTER TABLE tasting_event_wines ADD COLUMN bottle_code TEXT",
  "ALTER TABLE bottles ADD COLUMN consumed_at TEXT",
  "ALTER TABLE bottles ADD COLUMN tasting_score REAL",
  "ALTER TABLE bottles ADD COLUMN tasting_notes TEXT",
  "ALTER TABLE bottles ADD COLUMN released_location_text TEXT",
  "ALTER TABLE bottles ADD COLUMN purchase_id INTEGER",
  "ALTER TABLE bottles ADD COLUMN slot_key TEXT",
  "ALTER TABLE wines ADD COLUMN operation_key TEXT",
  "ALTER TABLE purchases ADD COLUMN operation_key TEXT",
  "ALTER TABLE tasting_events ADD COLUMN operation_key TEXT",
  "ALTER TABLE tasting_notes ADD COLUMN operation_key TEXT",
  "ALTER TABLE cellar_events ADD COLUMN operation_key TEXT"
];

const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8" }
});

const WORLD_WINERY_CACHE_SECONDS = 60 * 60 * 24 * 7;

const PUBLIC_WINE_COUNTRY_CODES = new Set([
  "AR", "AT", "AU", "CL", "DE", "ES", "FR", "GR", "HU", "IT", "NZ", "PT", "RO", "US", "ZA"
]);

function validBbox(value) {
  const parts = String(value || "").split(",").map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isFinite(part))) return null;
  const [south, west, north, east] = parts;
  if (south < -90 || north > 90 || west < -180 || east > 180 || south >= north || west >= east) return null;
  // Keep public winery responses focused on a vineyard-scale map view.
  if (north - south > 5 || east - west > 5) return null;
  return parts;
}

function geometryCenter(geometry) {
  if (!geometry?.coordinates) return null;
  if (geometry.type === "Point") {
    const [lng, lat] = geometry.coordinates;
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  const points = [];
  const collect = value => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") points.push(value);
    else value.forEach(collect);
  };
  collect(geometry.coordinates);
  if (!points.length) return null;
  const [lng, lat] = points.reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0]);
  return { lat: lat / points.length, lng: lng / points.length };
}

function geometryBounds(geometry) {
  if (!geometry?.coordinates) return null;
  const points = [];
  const collect = value => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") points.push(value);
    else value.forEach(collect);
  };
  collect(geometry.coordinates);
  if (!points.length) return null;
  return points.reduce((bounds, [lng, lat]) => ({
    south: Math.min(bounds.south, lat), west: Math.min(bounds.west, lng),
    north: Math.max(bounds.north, lat), east: Math.max(bounds.east, lng)
  }), { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity });
}

function intersectsBounds(bounds, south, west, north, east) {
  return bounds && bounds.north >= south && bounds.south <= north && bounds.east >= west && bounds.west <= east;
}

async function countryWineryData(url, countryCode) {
  const cacheKey = new Request(`${url.origin}/api/world-wineries/cache/v4/${countryCode}`);
  const cached = await globalThis.caches?.default?.match(cacheKey);
  if (cached) return cached.json();

  const source = `https://raw.githubusercontent.com/openhistorymap/openwinemap/main/data/countries/${countryCode}.geojson`;
  const response = await fetch(source, { headers: { "Accept": "application/geo+json,application/json" } });
  if (!response.ok) throw new Error("Public winery source unavailable");
  const payload = await response.json();
  const wineries = (payload.features || [])
    .filter(feature => feature.properties?.category === "winery")
    .map(feature => {
      const point = geometryCenter(feature.geometry);
      const tags = feature.properties?.tags || {};
      return point && {
        id: `${feature.properties?.osm_type || "node"}/${feature.properties?.osm_id || feature.id || ""}`,
        name: feature.properties?.name || tags.name || tags.brand || "Unnamed winery",
        ...point,
        website: tags.website || null,
        wikidata: tags.wikidata || null
      };
    })
    .filter(Boolean);
  const vineyards = (payload.features || [])
    .filter(feature => feature.properties?.category === "vineyard" && ["Polygon", "MultiPolygon"].includes(feature.geometry?.type))
    .map(feature => {
      const tags = feature.properties?.tags || {};
      return {
        id: `${feature.properties?.osm_type || "way"}/${feature.properties?.osm_id || feature.id || ""}`,
        name: feature.properties?.name || tags.name || "Unnamed vineyard",
        geometry: feature.geometry,
        bounds: geometryBounds(feature.geometry),
        website: tags.website || null,
        wikidata: tags.wikidata || null
      };
    })
    .filter(vineyard => vineyard.bounds);
  if (countryCode === "FR") {
    for (const vineyard of burgundyInao.vineyards) {
      const {parcelIds, ...area} = vineyard;
      vineyards.push({...area, bounds: geometryBounds(area.geometry)});
    }
  }
  const result = { wineries, vineyards, source: "Open Wine Map / OpenStreetMap" + (countryCode === "FR" ? "; INAO / IGN (Burgundy)" : "") };
  const cachedResponse = json(result);
  cachedResponse.headers.set("Cache-Control", `public, max-age=${WORLD_WINERY_CACHE_SECONDS}`);
  if (globalThis.caches?.default) await caches.default.put(cacheKey, cachedResponse);
  return result;
}

async function publicWineries(request, url) {
  const query = String(url.searchParams.get("q") || "").trim();
  const bbox = validBbox(url.searchParams.get("bbox"));
  if (!bbox && query.length < 2) return json({ error: "Choose an area or enter at least two characters" }, 400);
  if (query.length > 100) return json({ error: "Search is too long" }, 400);
  const countryCode = String(url.searchParams.get("country") || "").toUpperCase();
  if (!PUBLIC_WINE_COUNTRY_CODES.has(countryCode)) return json({ error: "Choose a supported country before loading public wineries" }, 400);
  try {
    const countryData = await countryWineryData(url, countryCode);
    const normalizeName = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
    const words = normalizeName(query).split(" ").filter(Boolean);
    if (query && words.join("").length < 2) return json({ error: "Enter at least two letters or characters" }, 400);
    const matches = name => words.every(word => normalizeName(name).includes(word));
    const wineries = countryData.wineries.filter(w => matches(w.name) && (!bbox || (w.lat >= bbox[0] && w.lat <= bbox[2] && w.lng >= bbox[1] && w.lng <= bbox[3])));
    const vineyards = countryData.vineyards.filter(v => matches(v.name) && (!bbox || intersectsBounds(v.bounds, ...bbox)))
      .sort((a,b) => (b.source === "INAO / IGN") - (a.source === "INAO / IGN") || a.name.localeCompare(b.name));
    const wineryLimit = query ? 50 : 1000;
    const vineyardLimit = query ? 50 : 400;
    const result = json({
      wineries: wineries.slice(0, wineryLimit), vineyards: vineyards.slice(0, vineyardLimit),
      totals: { wineries: wineries.length, vineyards: vineyards.length },
      truncated: wineries.length > wineryLimit || vineyards.length > vineyardLimit,
      country: countryCode, source: countryData.source, cached_for_seconds: WORLD_WINERY_CACHE_SECONDS
    });
    result.headers.set("Cache-Control", `public, max-age=${WORLD_WINERY_CACHE_SECONDS}`);
    return result;
  } catch {
    return json({ error: "Public winery data is temporarily unavailable" }, 502);
  }
}

const parseTags = (value) => {
  try {
    const tags = JSON.parse(value || "[]");
    return Array.isArray(tags) ? tags : [];
  } catch {
    return [];
  }
};

function wineFromRow(row) {
  return { ...row, category_tags: parseTags(row.category_tags), style_tags: parseTags(row.style_tags) };
}

function wineLocationText(wine, position) {
  if (!wine.storage_unit || !wine.storage_shelf) return null;
  const row = { front: "前排", back: "后排" }[wine.storage_row] || wine.storage_row;
  const stack = { top: "上层", upper: "上层", bottom: "下层", lower: "下层" }[wine.storage_stack] || wine.storage_stack;
  const parts = [wine.storage_unit, `第${wine.storage_shelf}层`];
  if (stack) parts.push(stack);
  if (row) parts.push(row);
  if (position) parts.push(`位置${position}`);
  return parts.join(" · ");
}

function positionsForWine(wine, count) {
  const positions = String(wine.storage_positions || "").split("、").map(value => value.trim()).filter(Boolean);
  if (positions.length) return Array.from({ length: count }, (_, index) => positions[index] || null);
  if (wine.storage_slot && count === 1) return [wine.storage_slot];
  return Array.from({ length: count }, () => null);
}

function problem(status, message) {
  throw Object.assign(new Error(message), { status });
}

function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function dateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) problem(400, "Invalid calendar date");
  return value;
}

function count(value, minimum = 0) {
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(n) || n < minimum) {
    problem(400, "Expected a whole number of bottles");
  }
  return n;
}

function feedbackScore(value) {
  if (value == null || value === "") return null;
  const score = Number(value);
  if (!Number.isFinite(score) || score < 0 || score > 10) problem(400, "Score must be between 0 and 10");
  return score;
}

// The assertion and all dependent writes execute in one D1 batch. A failed
// condition violates the CHECK and rolls back the batch without leaving a row.
function requireState(db, condition, ...params) {
  return db.prepare(`INSERT INTO cellar_write_guard (invalid)
    SELECT 1 WHERE NOT COALESCE((${condition}), 0)`).bind(...params);
}

function consistentWine(db, wineId) {
  return requireState(db, `EXISTS (SELECT 1 FROM wines w WHERE id = ?
    AND current_inventory = (SELECT COUNT(*) FROM bottles WHERE wine_id = w.id AND status = 'in_stock')
    AND on_order_inventory = (SELECT COUNT(*) FROM bottles WHERE wine_id = w.id AND status = 'on_order'))`, wineId);
}

// Only a confirmed exception for this exact bottle and location qualifies.
// The public log endpoint cannot create special_storage events.
const specialStorage = `EXISTS (SELECT 1 FROM cellar_events e
  WHERE e.event_type = 'special_storage' AND e.bottle_code = bottles.bottle_code
  AND e.wine_id = bottles.wine_id AND e.details = bottles.location_text) AS special_storage`;

async function inventoryIssues(db) {
  const counts = (await db.prepare(`SELECT w.id AS wine_id, w.current_inventory, w.on_order_inventory,
    COUNT(CASE WHEN b.status = 'in_stock' THEN 1 END) AS stocked,
    COUNT(CASE WHEN b.status = 'on_order' THEN 1 END) AS ordered
    FROM wines w LEFT JOIN bottles b ON b.wine_id = w.id GROUP BY w.id
    HAVING stocked <> w.current_inventory OR ordered <> w.on_order_inventory`).all()).results;
  const bottles = (await db.prepare(`SELECT bottle_code, status, location_text, ${specialStorage} FROM bottles`).all()).results;
  return { counts, locations: inspectCabinet(bottles).issues,
    missing_codes: bottles.filter(b => !b.bottle_code).length };
}

function positionKey(location) {
  if (location != null && typeof location !== "string") problem(400, "Invalid location");
  if (!/^(EuroCave|Kadeka)/i.test(String(location || "").normalize("NFKC").trim())) return null;
  const slot = slotFromLocation(location);
  if (!slot) problem(400, "Invalid or incomplete cabinet position");
  return slotKey(slot);
}

// Include legacy text and indexed positions so the UI can name the occupant.
// The partial unique index still serializes simultaneous claims.
async function checkPositions(db, keys, exceptCode) {
  const wanted = new Set(keys.filter(Boolean));
  if (!wanted.size) return;
  if (wanted.size !== keys.filter(Boolean).length) problem(409, "Duplicate cabinet position");
  const existing = (await db.prepare(`SELECT bottle_code, location_text, slot_key FROM bottles
    WHERE status = 'in_stock' AND (slot_key IS NOT NULL OR location_text IS NOT NULL)`).all()).results;
  for (const bottle of existing) {
    if (exceptCode && bottle.bottle_code === exceptCode) continue;
    const slot = slotFromLocation(bottle.location_text);
    if (wanted.has(bottle.slot_key) || (slot && wanted.has(slotKey(slot)))) {
      problem(409, "Position occupied by " + bottle.bottle_code);
    }
  }
}

function operationKey(request) {
  const key = request.headers.get("Idempotency-Key") ?? crypto.randomUUID();
  if (!key.trim() || key.length > 128) problem(400, "Invalid Idempotency-Key");
  return key;
}

function checkBottleSnapshot(bottle, body) {
  if (("expected_location" in body && body.expected_location !== bottle.location_text) ||
      ("expected_wine_id" in body && body.expected_wine_id !== bottle.wine_id)) {
    problem(409, "Bottle changed. Refresh inventory");
  }
}

async function consumeBottle(db, code, body) {
  const read = () => db.prepare("SELECT * FROM bottles WHERE bottle_code = ?").bind(code).first();
  const bottle = await read();
  if (!bottle) problem(404, "Bottle not found");
  if (bottle.status === "consumed") return json(bottle);
  if (bottle.status !== "in_stock") problem(409, "Only in-stock bottles can leave the cellar");
  checkBottleSnapshot(bottle, body);
  const reason = body.departure_reason ?? "已饮用";
  if (!["已出库", "已饮用", "赠送", "带出", "酒塞污染"].includes(reason)) problem(400, "Invalid departure reason");
  const day = dateValue(body.consumed_at ?? today());
  const score = feedbackScore(body.tasting_score);
  const notes = String(body.tasting_notes ?? "").trim() ? body.tasting_notes : null;
  await db.batch([
    requireState(db, `EXISTS (SELECT 1 FROM bottles WHERE id = ? AND wine_id = ?
      AND (status = 'consumed' OR (status = 'in_stock' AND location_text IS ?)))`,
      bottle.id, bottle.wine_id, bottle.location_text),
    consistentWine(db, bottle.wine_id),
    db.prepare(`UPDATE wines SET current_inventory = current_inventory - 1,
        personal_score = COALESCE(?, personal_score), updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND EXISTS (SELECT 1 FROM bottles WHERE bottle_code = ?
        AND wine_id = wines.id AND status = 'in_stock')`).bind(score, bottle.wine_id, code),
    db.prepare(`UPDATE bottles SET status = 'consumed', released_location_text = location_text,
        location_text = ?, slot_key = NULL, consumed_at = ?, tasting_score = COALESCE(?, tasting_score),
        tasting_notes = COALESCE(?, tasting_notes), updated_at = CURRENT_TIMESTAMP
      WHERE bottle_code = ? AND wine_id = ? AND status = 'in_stock'`)
      .bind(reason + " · " + day, day, score, notes, code, bottle.wine_id)
  ]);
  const result = await read();
  if (result?.status !== "consumed") problem(409, "Bottle changed during departure");
  return json(result);
}

function intakeKey(key) {
  if (!key || !/^[A-Za-z0-9-]{1,64}$/.test(key)) problem(400, "Invalid intake key");
  return `intake:${key}:`;
}

async function intakeReceipt(db, prefix) {
  const rows = (await db.prepare(`SELECT wine_id, bottle_code FROM cellar_events
    WHERE event_type = 'received' AND operation_key GLOB ? ORDER BY id`).bind(prefix + "*").all()).results;
  if (!rows.length) problem(404, "Intake not found");
  return { wine_id: rows[0].wine_id, codes: rows.map(r => r.bottle_code) };
}

async function receiveStock(request, db, body) {
  if (typeof body.producer !== "string" || !body.producer.trim() || typeof body.wine_name !== "string" ||
      !body.wine_name.trim() || ["country", "region", "notes"].some(k => body[k] != null && typeof body[k] !== "string")) {
    problem(400, "Wine identity and text fields are required");
  }
  const prefix = intakeKey(request.headers.get("Idempotency-Key"));
  const quantity = count(body.quantity, 1);
  const day = dateValue(body.event_date || today());
  if (day > today() || quantity > 10000 || !Array.isArray(body.locations) || body.locations.length > quantity ||
      (body.locations.length < quantity && body.allow_unassigned !== true)) {
    problem(400, "Invalid intake date, quantity or placements");
  }
  const rows = body.locations.map(location => {
    const slot = typeof location === "string" && slotFromLocation(location);
    if (!slot || location !== slotLabel(slot)) problem(400, "Invalid cabinet slot");
    return { location, slot: slotKey(slot) };
  });
  await checkPositions(db, rows.map(r => r.slot));
  while (rows.length < quantity) rows.push({ location: null, slot: null });

  const statements = [requireState(db, "NOT EXISTS (SELECT 1 FROM cellar_events WHERE operation_key GLOB ?)", prefix + "*")];
  let findWine, reference;
  if (body.wine_id != null) {
    reference = count(body.wine_id, 1);
    findWine = "id = ?";
    const expected = count(body.expected_inventory);
    statements.push(consistentWine(db, reference),
      requireState(db, `EXISTS (SELECT 1 FROM wines WHERE id = ? AND current_inventory = ? AND on_order_inventory = 0
        AND producer = ? AND wine_name = ? AND vintage IS ?)`, reference, expected, body.producer, body.wine_name, body.vintage ?? null),
      db.prepare("UPDATE wines SET current_inventory = current_inventory + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(quantity, reference));
  } else {
    const producer = body.producer.trim();
    const name = body.wine_name.trim();
    const vintage = body.vintage === null ? null : count(body.vintage, 1000);
    if (!COLORS.includes(body.color) || vintage > Number(today().slice(0, 4))) problem(400, "Invalid color or vintage");
    reference = prefix;
    findWine = "operation_key = ?";
    statements.push(requireState(db, `NOT EXISTS (SELECT 1 FROM wines WHERE trim(producer) = ? COLLATE NOCASE
        AND trim(wine_name) = ? COLLATE NOCASE AND vintage IS ?)`, producer, name, vintage),
      db.prepare(`INSERT INTO wines (producer, wine_name, vintage, color, country, region, notes, current_inventory,
          target_inventory, category_tags, style_tags, operation_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, '[]', '[]', ?)`)
        .bind(producer, name, vintage, body.color, body.country?.trim() || null, body.region?.trim() || null,
          body.notes?.trim() || null, quantity, reference));
  }
  // The batch is atomic. The newest N bottles of this wine are exactly the rows
  // just inserted, including their trigger-issued codes. Keep a receipt per bottle.
  statements.push(
    db.prepare(`INSERT INTO bottles (wine_id, status, location_text, slot_key)
      SELECT w.id, 'in_stock', json_extract(j.value, '$.location'), json_extract(j.value, '$.slot')
      FROM wines w, json_each(?) j WHERE w.${findWine} ORDER BY j.key`)
      .bind(JSON.stringify(rows), reference),
    db.prepare(`INSERT INTO cellar_events (event_date, event_type, wine_id, bottle_code, quantity, details, operation_key)
      SELECT ?, 'received', wine_id, bottle_code, 1, COALESCE(location_text, '位置待记录'), ? || id
      FROM (SELECT id, wine_id, bottle_code, location_text FROM bottles
        WHERE wine_id = (SELECT id FROM wines WHERE ${findWine}) ORDER BY id DESC LIMIT ?) ORDER BY id`)
      .bind(day, prefix, reference, quantity)
  );
  if (!body.wine_id && body.auto_research === true) {
    const ml = body.volume_ml ?? null;
    if (ml !== null && (!Number.isInteger(ml) || ml < 1 || ml > 30000)) problem(400, "Invalid bottle volume");
    statements.push(db.prepare(`INSERT INTO wine_ai_research(wine_id,status,volume_ml)
      SELECT id,'queued',? FROM wines WHERE operation_key=?`).bind(ml, prefix));
  }
  await db.batch(statements);
  return json(await intakeReceipt(db, prefix), 201);
}

async function createPurchase(request, db, body) {
  const quantity = count(body.quantity ?? 1, 1);
  const wineId = count(body.wine_id, 1);
  const status = body.fulfillment_status ?? "ordered";
  if (!FULFILLMENT_STATUSES.includes(status)) problem(400, "Invalid purchase status");
  const delivered = status === "delivered";
  const purchaseDate = dateValue(body.purchase_date);
  const deliveredDate = body.delivered_date ? dateValue(body.delivered_date) : delivered ? purchaseDate : null;
  const estimated = body.estimated_delivery_date ? dateValue(body.estimated_delivery_date) : null;
  const price = Number(body.price_sgd);
  const fee = Number(body.delivery_fee ?? 0);
  const total = Number(body.total_cost ?? (price * quantity + fee));
  if (body.price_sgd == null || body.price_sgd === "" || ![price, fee, total].every(n => Number.isFinite(n) && n >= 0)) {
    problem(400, "Valid purchase amounts are required");
  }
  if (!await db.prepare("SELECT id FROM wines WHERE id = ?").bind(wineId).first()) problem(404, "Wine not found");
  const key = operationKey(request);
  const column = delivered ? "current_inventory" : "on_order_inventory";
  const results = await db.batch([
    consistentWine(db, wineId),
    db.prepare(`INSERT INTO purchases (wine_id, purchase_date, merchant, price_sgd, quantity, delivery_fee,
      total_cost, fulfillment_status, estimated_delivery_date, delivered_date, purchase_reason, source_file_or_link, operation_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(wineId, purchaseDate, body.merchant || null,
      price, quantity, fee, total, status, estimated, deliveredDate, body.purchase_reason || null, body.source_file_or_link || null, key),
    db.prepare(`INSERT INTO bottles (wine_id, purchase_id, status, location_text)
      SELECT p.wine_id, p.id, ?, ? FROM purchases p, json_each(?) WHERE p.operation_key = ?`)
      .bind(delivered ? "in_stock" : "on_order", delivered ? null : "运输中", bottleArray(quantity), key),
    db.prepare(`UPDATE wines SET ${column} = ${column} + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(quantity, wineId)
  ]);
  return json({ ok: true, id: results[1].meta.last_row_id }, 201);
}

function bottleArray(quantity) {
  if (quantity > 10000) problem(400, "Too many bottles for one operation");
  return JSON.stringify(Array(quantity).fill(null));
}

async function updatePurchase(db, id, body) {
  const existing = await db.prepare("SELECT * FROM purchases WHERE id = ?").bind(id).first();
  if (!existing) problem(404, "Purchase not found");
  const next = body.fulfillment_status ?? existing.fulfillment_status;
  if (!FULFILLMENT_STATUSES.includes(next)) problem(400, "Invalid purchase status");
  const fields = ["merchant", "estimated_delivery_date", "delivered_date", "purchase_reason", "source_file_or_link"];
  const entries = Object.entries(body).filter(([key]) => fields.includes(key));
  for (const [key, value] of entries) if (key.endsWith("_date") && value != null) dateValue(value);
  const statements = [];
  if (next !== existing.fulfillment_status) {
    const arriving = next === "delivered";
    const from = arriving ? "on_order" : "in_stock";
    const to = arriving ? "in_stock" : "on_order";
    const quantity = count(existing.quantity, 1);
    const wineId = existing.wine_id;
    const linked = (await db.prepare("SELECT id, status FROM bottles WHERE purchase_id = ?").bind(id).all()).results;
    let ids = linked.map(b => b.id);
    if (!ids.length && arriving) {
      // Only infer an old order when all unlinked identities are unambiguous.
      const legacy = (await db.prepare(`SELECT id FROM bottles WHERE wine_id = ? AND status = 'on_order'
        AND purchase_id IS NULL`).bind(wineId).all()).results;
      const pending = await db.prepare(`SELECT COUNT(*) AS n FROM purchases p WHERE wine_id = ?
        AND fulfillment_status = 'ordered' AND NOT EXISTS (SELECT 1 FROM bottles b WHERE b.purchase_id = p.id)`).bind(wineId).first();
      if (pending.n === 1) ids = legacy.map(b => b.id);
    }
    if (ids.length !== quantity || linked.some(b => b.status !== from)) {
      problem(409, "Confirm the exact bottle identities before changing this order");
    }
    const list = JSON.stringify(ids);
    statements.push(consistentWine(db, wineId),
      requireState(db, "EXISTS (SELECT 1 FROM purchases WHERE id = ? AND wine_id = ? AND fulfillment_status = ?)",
        id, wineId, existing.fulfillment_status),
      requireState(db, `(SELECT COUNT(*) FROM bottles WHERE id IN (SELECT value FROM json_each(?))
        AND wine_id = ? AND status = ? AND (purchase_id = ? OR purchase_id IS NULL)
        AND (status = 'on_order' OR location_text IS NULL)) = ?`, list, wineId, from, id, quantity),
      db.prepare(`UPDATE bottles SET status = ?, purchase_id = ?, location_text = ?, slot_key = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id IN (SELECT value FROM json_each(?))`).bind(to, id, arriving ? null : "运输中", list),
      db.prepare(`UPDATE wines SET current_inventory = current_inventory + ?, on_order_inventory = on_order_inventory - ?,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(arriving ? quantity : -quantity, arriving ? quantity : -quantity, wineId));
    entries.push(["fulfillment_status", next]);
    if (!body.delivered_date || !arriving) {
      const date = entries.findIndex(([field]) => field === "delivered_date");
      if (date >= 0) entries.splice(date, 1);
      entries.push(["delivered_date", arriving ? today() : null]);
    }
  }
  if (!entries.length && !body.fulfillment_status) problem(400, "No editable fields supplied");
  if (entries.length) {
    statements.push(db.prepare(`UPDATE purchases SET ${entries.map(([key]) => key + " = ?").join(", ")} WHERE id = ?`)
      .bind(...entries.map(([, value]) => value), id));
    await db.batch(statements);
  }
  return json(await db.prepare(`SELECT purchases.*, wines.producer, wines.wine_name, wines.vintage FROM purchases
    JOIN wines ON wines.id = purchases.wine_id WHERE purchases.id = ?`).bind(id).first());
}

async function winesWithBottles(env) {
  const wines = (await env.DB.prepare("SELECT * FROM wines ORDER BY producer, wine_name, vintage DESC").all()).results.map(wineFromRow);
  const bottles = (await env.DB.prepare(`SELECT wine_id, bottle_code, status, location_text, released_location_text, consumed_at, tasting_score, tasting_notes, ${specialStorage} FROM bottles ORDER BY id`).all()).results;
  const bottleMap = new Map();
  for (const bottle of bottles) {
    const list = bottleMap.get(bottle.wine_id) || [];
    list.push(bottle);
    bottleMap.set(bottle.wine_id, list);
  }
  return attachResearch(env.DB, wines.map(wine => ({ ...wine, bottles: bottleMap.get(wine.id) || [] })));
}

async function ensureSchema(env) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await env.DB.batch(SCHEMA_STATEMENTS.map(sql => env.DB.prepare(sql)));
      const columns = new Map();
      for (const sql of SCHEMA_UPDATES) {
        const [, table, column] = sql.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/);
        if (!columns.has(table)) {
          const info = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
          columns.set(table, new Set(info.results.map(row => row.name)));
        }
        if (columns.get(table).has(column)) continue;
        try { await env.DB.prepare(sql).run(); }
        catch (error) { if (!String(error.message).includes("duplicate column name")) throw error; }
      }
      const constraints = [
        "CREATE TABLE IF NOT EXISTS cellar_write_guard (invalid INTEGER CONSTRAINT stale_cellar_state CHECK (invalid = 0))",
        "CREATE INDEX IF NOT EXISTS bottles_by_wine_status ON bottles(wine_id, status)",
        "CREATE INDEX IF NOT EXISTS bottles_by_purchase ON bottles(purchase_id)",
        "CREATE UNIQUE INDEX IF NOT EXISTS occupied_position ON bottles(slot_key) WHERE status = 'in_stock' AND slot_key IS NOT NULL",
        ...["purchases", "wines", "tasting_events", "tasting_notes", "cellar_events"].map(table =>
          `CREATE UNIQUE INDEX IF NOT EXISTS ${table}_operation ON ${table}(operation_key)`),
        `CREATE TRIGGER IF NOT EXISTS issue_bottle_code AFTER INSERT ON bottles WHEN NEW.bottle_code IS NULL
          BEGIN UPDATE bottles SET bottle_code = printf('B-%04d', NEW.id) WHERE id = NEW.id; END`
      ];
      await env.DB.batch(constraints.map(sql => env.DB.prepare(sql)));
    })().catch(error => { schemaPromise = null; throw error; });
  }
  await schemaPromise;
}

async function ensureTargets(env) {
  if (!seedPromise) {
    seedPromise = (async () => {
      const row = await env.DB.prepare("SELECT 1 AS present FROM portfolio_targets LIMIT 1").first();
      if (row) return;
      const targets = seedTargets.filter(target => !RETIRED_TARGETS.some(([producer, wine]) =>
        target.producer === producer && target.wine_name === wine));
      const fields = ["producer", "wine_name", "region", "country", "color", "recommended_vintages",
        "avoid_vintages", "ideal_price_sgd", "max_price_sgd", "role", "stage", "status", "personal_score",
        "would_buy_again", "notes"];
      await env.DB.prepare(`INSERT OR IGNORE INTO portfolio_targets (${fields.join(", ")})
        SELECT ${fields.map(field => `json_extract(value, '$.${field}')`).join(", ")}
        FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM portfolio_targets)`).bind(JSON.stringify(targets)).run();
    })().catch(error => { seedPromise = null; throw error; });
  }
  await seedPromise;
}

async function requestBody(request) {
  if (request.body === null && request.url.endsWith("/consume")) return {};
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) problem(400, "Expected a JSON object");
  for (const field of ["category_tags", "style_tags"]) {
    if (body[field] != null && (!Array.isArray(body[field]) || body[field].some(tag => typeof tag !== "string"))) {
      problem(400, "Expected an array of tags");
    }
  }
  if ("personal_score" in body) body.personal_score = feedbackScore(body.personal_score);
  if ("target_inventory" in body && body.target_inventory != null) body.target_inventory = count(body.target_inventory);
  for (const field of ["producer", "wine_name"]) {
    if (field in body && !String(body[field] ?? "").trim()) problem(400, "Wine identity cannot be blank");
  }
  return body;
}

async function dashboard(env) {
  const wines = (await env.DB.prepare("SELECT * FROM wines ORDER BY producer, wine_name, vintage DESC").all()).results.map(wineFromRow);
  const referenceValuation = await env.DB.prepare(`SELECT
      COALESCE(SUM(w.current_market_price_sgd * w.current_inventory), 0) AS total,
      COALESCE(SUM(w.current_inventory), 0) AS qty
    FROM wines w
    WHERE w.current_inventory > 0
      AND w.current_market_price_sgd IS NOT NULL`).first();
  const totalBottles = wines.reduce((sum, wine) => sum + Number(wine.current_inventory || 0), 0);
  const orderedBottles = wines.reduce((sum, wine) => sum + Number(wine.on_order_inventory || 0), 0);
  const colorCounts = Object.fromEntries(COLORS.map(color => [color, 0]));
  const categoryCounts = Object.fromEntries(CATEGORIES.map(category => [category, 0]));
  for (const wine of wines) {
    colorCounts[wine.color] = (colorCounts[wine.color] || 0) + Number(wine.current_inventory || 0);
    wine.category_tags.forEach(category => categoryCounts[category] = (categoryCounts[category] || 0) + Number(wine.current_inventory || 0));
  }
  const categoryTargets = preferences.category_targets;
  const colorTargets = preferences.color_targets;
  const year = Number(today().slice(0, 4));
  return {
    total_bottles: totalBottles,
    ordered_bottles: orderedBottles,
    total_market_value: Number(referenceValuation.total || 0),
    valued_bottles: Number(referenceValuation.qty || 0),
    unvalued_bottles: Math.max(0, totalBottles - Number(referenceValuation.qty || 0)),
    average_market_value: Number(referenceValuation.qty || 0)
      ? Number(referenceValuation.total || 0) / Number(referenceValuation.qty || 0)
      : 0,
    color_counts: colorCounts,
    color_percentages: Object.fromEntries(COLORS.map(color => [color, totalBottles ? colorCounts[color] / totalBottles : 0])),
    category_counts: categoryCounts,
    category_percentages: Object.fromEntries(CATEGORIES.map(category => [category, totalBottles ? categoryCounts[category] / totalBottles : 0])),
    replenish: Object.entries(categoryTargets).filter(([category, target]) => totalBottles && (categoryCounts[category] / totalBottles) + 0.03 < target).map(([category, target]) => ({ category, target })),
    priority_to_open: wines
      .filter(wine => wine.current_inventory && wine.drinking_window_end && wine.drinking_window_end <= year + 3)
      .map(wine => ({
        ...wine,
        window_status: wine.drinking_window_end <= year
          ? "今年优先"
          : `${wine.drinking_window_end} 前优先`
      }))
      .sort((a, b) => Number(a.drinking_window_end) - Number(b.drinking_window_end)),
    targets: { color_targets: colorTargets, category_targets: categoryTargets }
  };
}

async function api(request, env, pathname) {
  if (pathname === "/api/intakes" && request.method === "POST") return receiveStock(request, env.DB, await requestBody(request));
  const receipt = pathname.match(/^\/api\/intakes\/([A-Za-z0-9-]+)$/);
  if (receipt && request.method === "GET") return json(await intakeReceipt(env.DB, intakeKey(receipt[1])));
  if (pathname === "/api/inventory-audit" && request.method === "GET") return json(await inventoryIssues(env.DB));
  if (pathname === "/api/lookups" && request.method === "GET") return json({ categories: CATEGORIES, colors: COLORS, watchlist: [] });
  if (pathname === "/api/dashboard" && request.method === "GET") return json(await dashboard(env));
  if (pathname === "/api/tasting-events" && request.method === "GET") {
    const events = (await env.DB.prepare("SELECT * FROM tasting_events ORDER BY event_date ASC, id ASC").all()).results;
    const items = (await env.DB.prepare(`SELECT tasting_event_wines.event_id, tasting_event_wines.wine_id,
      tasting_event_wines.serving_order, tasting_event_wines.bottle_code, tasting_event_wines.service_note,
      wines.producer, wines.wine_name, wines.vintage, wines.color
      FROM tasting_event_wines JOIN wines ON wines.id = tasting_event_wines.wine_id
      ORDER BY tasting_event_wines.serving_order ASC`).all()).results;
    return json(events.map(event => ({ ...event, wines: items.filter(item => item.event_id === event.id) })));
  }
  if (pathname === "/api/tasting-events" && request.method === "POST") {
    const body = await requestBody(request);
    const eventDate = String(body.event_date || "");
    const title = String(body.title || "").trim();
    const wines = Array.isArray(body.wines) ? body.wines : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !title || !wines.length) {
      return json({ error: "Event date, title and at least one wine are required" }, 400);
    }
    dateValue(eventDate);
    const key = operationKey(request);
    const seen = new Set();
    const items = wines.map((wine, index) => {
      const id = count(wine.wine_id, 1);
      if (seen.has(id)) problem(400, "A wine may only appear once per event");
      seen.add(id);
      return { wine_id: id, serving_order: count(wine.serving_order ?? index + 1, 1),
        bottle_code: wine.bottle_code || null, service_note: wine.service_note || null };
    });
    const rows = JSON.stringify(items);
    const [created] = await env.DB.batch([
      env.DB.prepare("INSERT INTO tasting_events (event_date, title, notes, operation_key) VALUES (?, ?, ?, ?)")
        .bind(eventDate, title, body.notes || null, key),
      requireState(env.DB, `NOT EXISTS (SELECT 1 FROM json_each(?) j
        LEFT JOIN wines w ON w.id = json_extract(j.value, '$.wine_id')
        LEFT JOIN bottles b ON b.wine_id = w.id AND b.bottle_code = json_extract(j.value, '$.bottle_code')
        WHERE w.id IS NULL OR (json_extract(j.value, '$.bottle_code') IS NOT NULL AND b.id IS NULL))`, rows),
      env.DB.prepare(`INSERT INTO tasting_event_wines (event_id, wine_id, serving_order, bottle_code, service_note)
        SELECT e.id, json_extract(j.value, '$.wine_id'), json_extract(j.value, '$.serving_order'),
          json_extract(j.value, '$.bottle_code'), json_extract(j.value, '$.service_note')
        FROM tasting_events e, json_each(?) j WHERE e.operation_key = ?`).bind(rows, key)
    ]);
    return json({ ok: true, id: created.meta.last_row_id }, 201);
  }
  const tastingEventMatch = pathname.match(/^\/api\/tasting-events\/(\d+)$/);
  if (tastingEventMatch && request.method === "PATCH") {
    const eventId = Number(tastingEventMatch[1]);
    const body = await requestBody(request);
    const title = String(body.title || "").trim();
    if (!title) return json({ error: "Event title is required" }, 400);
    await env.DB.prepare("UPDATE tasting_events SET title = ? WHERE id = ?").bind(title, eventId).run();
    return json(await env.DB.prepare("SELECT * FROM tasting_events WHERE id = ?").bind(eventId).first());
  }
  if (tastingEventMatch && request.method === "DELETE") {
    const eventId = Number(tastingEventMatch[1]);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM tasting_event_wines WHERE event_id = ?").bind(eventId),
      env.DB.prepare("DELETE FROM tasting_events WHERE id = ?").bind(eventId)
    ]);
    return json({ ok: true, id: eventId });
  }
  if (pathname === "/api/bottles" && request.method === "GET") {
    return json((await env.DB.prepare(`SELECT bottles.*, wines.producer, wines.wine_name, wines.vintage, ${specialStorage} FROM bottles JOIN wines ON wines.id = bottles.wine_id ORDER BY bottles.id`).all()).results);
  }
  if (pathname === "/api/cellar-log" && request.method === "GET") {
    return json((await env.DB.prepare(`
      SELECT * FROM (
        SELECT purchases.purchase_date AS event_date, 'purchased' AS event_type, purchases.wine_id,
          NULL AS bottle_code, purchases.quantity, purchases.merchant AS details, purchases.created_at,
          wines.producer, wines.wine_name, wines.vintage
        FROM purchases JOIN wines ON wines.id = purchases.wine_id
        UNION ALL
        SELECT COALESCE(purchases.delivered_date, purchases.purchase_date), 'received', purchases.wine_id,
          NULL, purchases.quantity, purchases.merchant, purchases.created_at,
          wines.producer, wines.wine_name, wines.vintage
        FROM purchases JOIN wines ON wines.id = purchases.wine_id
        WHERE purchases.fulfillment_status = 'delivered'
        UNION ALL
        SELECT bottles.consumed_at, 'consumed', bottles.wine_id, bottles.bottle_code, 1,
          CASE WHEN bottles.location_text LIKE '% · ' || bottles.consumed_at
            THEN substr(bottles.location_text, 1, instr(bottles.location_text, ' · ') - 1)
            ELSE '出库' END ||
          CASE WHEN bottles.released_location_text IS NOT NULL AND bottles.released_location_text NOT IN ('', '待输入', '待记录')
            THEN ' · 释放位置 · ' || bottles.released_location_text
            ELSE '' END,
          bottles.updated_at, wines.producer, wines.wine_name, wines.vintage
        FROM bottles JOIN wines ON wines.id = bottles.wine_id
        WHERE bottles.status = 'consumed'
        UNION ALL
        SELECT cellar_events.event_date, cellar_events.event_type, cellar_events.wine_id,
          cellar_events.bottle_code, cellar_events.quantity, cellar_events.details, cellar_events.created_at,
          wines.producer, wines.wine_name, wines.vintage
        FROM cellar_events LEFT JOIN wines ON wines.id = cellar_events.wine_id
      ) ORDER BY event_date DESC, created_at DESC
    `).all()).results);
  }
  if (pathname === "/api/cellar-events" && request.method === "POST") {
    const body = await requestBody(request);
    const eventType = String(body.event_type || "").trim();
    const wineId = Number(body.wine_id);
    const quantity = count(body.quantity ?? 1, 1);
    const eventDate = dateValue(body.event_date ?? today());
    if (!wineId || !["purchased", "received", "moved", "consumed"].includes(eventType) || quantity < 1) {
      return json({ error: "A valid wine_id, event_type and quantity are required" }, 400);
    }
    const wine = await env.DB.prepare("SELECT id FROM wines WHERE id = ?").bind(wineId).first();
    if (!wine) return json({ error: "Wine not found" }, 404);
    const result = await env.DB.prepare(`INSERT INTO cellar_events
      (event_date, event_type, wine_id, bottle_code, quantity, details, operation_key)
      SELECT ?, ?, id, ?, ?, ?, ? FROM wines WHERE id = ?
      AND (? IS NULL OR EXISTS (SELECT 1 FROM bottles WHERE bottle_code = ? AND wine_id = wines.id))`)
      .bind(eventDate, eventType, body.bottle_code || null, quantity, body.details || null, operationKey(request),
        wineId, body.bottle_code || null, body.bottle_code || null).run();
    if (!result.meta.changes) problem(409, "Wine and bottle do not match");
    return json(await env.DB.prepare("SELECT * FROM cellar_events WHERE id = ?").bind(result.meta.last_row_id).first(), 201);
  }
  if (pathname === "/api/tasting-notes" && request.method === "GET") {
    return json((await env.DB.prepare(`
      SELECT * FROM tasting_notes
      ORDER BY CASE WHEN tasting_date IS NULL THEN 1 ELSE 0 END, tasting_date DESC, created_at DESC
    `).all()).results);
  }
  if (pathname === "/api/tasting-notes" && request.method === "POST") {
    const body = await requestBody(request);
    const producer = String(body.producer || "").trim();
    const wineName = String(body.wine_name || "").trim();
    if (!producer || !wineName) return json({ error: "Producer and wine name are required" }, 400);
    const result = await env.DB.prepare(`INSERT INTO tasting_notes
      (tasting_date, source, venue, wine_id, producer, wine_name, vintage, region, color, score, notes, would_drink_again, operation_key)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE ? IS NULL OR EXISTS (SELECT 1 FROM wines WHERE id = ?)`)
      .bind(body.tasting_date ? dateValue(body.tasting_date) : null, body.source || 'external', body.venue || null, body.wine_id || null,
        producer, wineName, body.vintage || null, body.region || null, body.color || null,
        feedbackScore(body.score), body.notes || null, body.would_drink_again || null, operationKey(request),
        body.wine_id || null, body.wine_id || null).run();
    if (!result.meta.changes) problem(404, "Wine not found");
    return json(await env.DB.prepare("SELECT * FROM tasting_notes WHERE id = ?").bind(result.meta.last_row_id).first(), 201);
  }
  if (pathname === "/api/history" && request.method === "GET") {
    return json((await env.DB.prepare(`
      SELECT bottles.bottle_code, bottles.consumed_at, bottles.tasting_score, bottles.tasting_notes,
        wines.id AS wine_id, wines.producer, wines.wine_name, wines.vintage, wines.appellation,
        wines.color, wines.personal_score
      FROM bottles JOIN wines ON wines.id = bottles.wine_id
      WHERE bottles.status = 'consumed'
      ORDER BY bottles.consumed_at DESC, bottles.updated_at DESC, bottles.id DESC
    `).all()).results);
  }
  const consumeMatch = pathname.match(/^\/api\/bottles\/(B-\d+)\/consume$/);
  if (consumeMatch && request.method === "POST") {
    return consumeBottle(env.DB, consumeMatch[1], await requestBody(request));
  }
  const bottleMatch = pathname.match(/^\/api\/bottles\/(B-\d+)$/);
  if (bottleMatch && request.method === "DELETE") {
    const bottle = await env.DB.prepare(`
      SELECT bottles.*, wines.on_order_inventory
      FROM bottles JOIN wines ON wines.id = bottles.wine_id
      WHERE bottles.bottle_code = ?
    `).bind(bottleMatch[1]).first();
    if (!bottle) return json({ error: "Bottle not found" }, 404);
    if (bottle.status !== "on_order" || Number(bottle.on_order_inventory || 0) > 0) {
      return json({ error: "Only obsolete delivered-order placeholders can be removed" }, 400);
    }
    const deletion = await env.DB.prepare(`DELETE FROM bottles WHERE bottle_code = ? AND status = 'on_order'
      AND purchase_id IS NULL AND EXISTS (SELECT 1 FROM wines WHERE id = bottles.wine_id AND on_order_inventory = 0)
      AND NOT EXISTS (SELECT 1 FROM tasting_event_wines WHERE bottle_code = bottles.bottle_code)`)
      .bind(bottleMatch[1]).run();
    if (!deletion.meta.changes) problem(409, "Bottle is linked or changed");
    return json({ ok: true, bottle_code: bottleMatch[1] });
  }
  if (bottleMatch && request.method === "PATCH") {
    const existing = await env.DB.prepare("SELECT * FROM bottles WHERE bottle_code = ?").bind(bottleMatch[1]).first();
    if (!existing) return json({ error: "Bottle not found" }, 404);
    const body = await requestBody(request);
    if (existing.status === "voided") problem(409, "Voided records are read-only");
    checkBottleSnapshot(existing, body);
    if ("status" in body && body.status !== existing.status) problem(409, "Use the purchase or departure operation");
    const entries = Object.entries(body).filter(([key]) => ["location_text", "consumed_at", "tasting_score", "tasting_notes"].includes(key));
    if (!entries.length) {
      if (body.status === existing.status) return json(existing);
      problem(400, "No editable fields supplied");
    }
    const rating = entries.find(([key]) => key === "tasting_score");
    if (rating) rating[1] = feedbackScore(rating[1]);
    if ("consumed_at" in body) {
      if (existing.status !== "consumed") problem(409, "Use the departure operation");
      dateValue(body.consumed_at);
    }
    const moved = body.location_text !== undefined && body.location_text !== existing.location_text;
    const statements = [requireState(env.DB, `EXISTS (SELECT 1 FROM bottles
      WHERE id = ? AND wine_id = ? AND status = ? AND location_text IS ?)`,
      existing.id, existing.wine_id, existing.status, existing.location_text)];
    if (moved) {
      if (existing.status !== "in_stock") problem(409, "Only in-stock bottles may move");
      const key = positionKey(body.location_text);
      await checkPositions(env.DB, [key], existing.bottle_code);
      entries.push(["slot_key", key]);
      statements.push(env.DB.prepare(`INSERT INTO cellar_events (event_date, event_type, wine_id, bottle_code, details)
        VALUES (?, 'moved', ?, ?, ?)`).bind(dateValue(body.event_date ?? today()), existing.wine_id,
          existing.bottle_code, (existing.location_text || "待记录位置") + " → " + (body.location_text || "待记录位置")));
    }
    statements.push(env.DB.prepare(`UPDATE bottles SET ${entries.map(([key]) => key + " = ?").join(", ")},
      updated_at = CURRENT_TIMESTAMP WHERE bottle_code = ?`).bind(...entries.map(([, value]) => value), existing.bottle_code));
    await env.DB.batch(statements);
    return json(await env.DB.prepare("SELECT * FROM bottles WHERE bottle_code = ?").bind(bottleMatch[1]).first());
  }
  if (pathname === "/api/portfolio-targets" && request.method === "GET") {
    await ensureTargets(env);
    return json((await env.DB.prepare("SELECT * FROM portfolio_targets ORDER BY region, color, producer, wine_name").all()).results);
  }
  if (pathname === "/api/portfolio-targets" && request.method === "POST") {
    const body = await requestBody(request);
    const fields = ["producer", "wine_name", "region", "country", "color", "recommended_vintages", "avoid_vintages", "ideal_price_sgd", "max_price_sgd", "role", "stage", "status", "personal_score", "would_buy_again", "notes"];
    if (!body.producer || !body.wine_name) problem(400, "Producer and wine name are required");
    const defaults = { color: "red", role: "Discovery", stage: "Ready", status: "Wishlist" };
    const values = fields.map(field => body[field] ?? defaults[field] ?? null);
    const result = await env.DB.prepare(`INSERT INTO portfolio_targets (${fields.join(",")}) VALUES (${fields.map(() => "?").join(",")})`).bind(...values).run();
    return json(await env.DB.prepare("SELECT * FROM portfolio_targets WHERE id = ?").bind(result.meta.last_row_id).first(), 201);
  }
  const targetMatch = pathname.match(/^\/api\/portfolio-targets\/(\d+)$/);
  if (targetMatch && request.method === "PATCH") {
    const body = await requestBody(request);
    const allowed = ["producer", "wine_name", "region", "country", "color", "recommended_vintages", "avoid_vintages", "ideal_price_sgd", "max_price_sgd", "role", "stage", "status", "personal_score", "would_buy_again", "notes"];
    const entries = Object.entries(body).filter(([key]) => allowed.includes(key));
    if (!entries.length) return json({ error: "No editable fields supplied" }, 400);
    const assignments = entries.map(([key]) => `${key} = ?`).join(", ");
    const id = Number(targetMatch[1]);
    const values = [...entries.map(([, value]) => value), id];
    const guard = "expected_notes" in body;
    if (guard) values.push(body.expected_notes);
    const result = await env.DB.prepare(`UPDATE portfolio_targets SET ${assignments},
      updated_at = CURRENT_TIMESTAMP WHERE id = ?${guard ? " AND notes IS ?" : ""}`).bind(...values).run();
    if (!result.meta.changes) problem(guard ? 409 : 404, guard ? "笔记已更新，请刷新后核对" : "Target not found");
    return json(await env.DB.prepare("SELECT * FROM portfolio_targets WHERE id = ?").bind(id).first());
  }
  if (pathname === "/api/wines" && request.method === "GET") return json(await winesWithBottles(env));
  if (pathname === "/api/wines/merge" && request.method === "POST") {
    const body = await requestBody(request);
    const targetId = Number(body.target_id);
    if (!Array.isArray(body.source_ids)) problem(400, "Source wine IDs are required");
    const sourceIds = [...new Set(body.source_ids.map(id => count(id, 1)).filter(id => id !== targetId))];
    if (!targetId || !sourceIds.length) return json({ error: "Target and source wine IDs are required" }, 400);

    const target = await env.DB.prepare("SELECT * FROM wines WHERE id = ?").bind(targetId).first();
    const sources = (await env.DB.prepare(`SELECT * FROM wines WHERE id IN (${sourceIds.map(() => "?").join(", ")})`).bind(...sourceIds).all()).results;
    if (!target || sources.length !== sourceIds.length) return json({ error: "Wine record not found" }, 404);
    const identity = wine => [wine.producer, wine.wine_name, wine.vintage ?? "", wine.color].join("|");
    if (sources.some(source => identity(source) !== identity(target))) {
      return json({ error: "Only identical producer, wine, vintage and colour records can be merged" }, 400);
    }

    const ids = JSON.stringify([targetId, ...sourceIds]);
    const sourceList = JSON.stringify(sourceIds);
    const records = [target, ...sources];
    const notes = [...new Set(records.map(w => w.notes).filter(Boolean))].join("\n\n") || null;
    const statements = [
      requireState(env.DB, `NOT EXISTS (SELECT event_id FROM tasting_event_wines
        WHERE wine_id IN (SELECT value FROM json_each(?)) GROUP BY event_id HAVING COUNT(*) > 1)`, ids),
      env.DB.prepare(`INSERT INTO wine_merge_history (target_id, original_id, original_record)
        SELECT ?, json_extract(value, '$.id'), value FROM json_each(?)`).bind(targetId, JSON.stringify(records))
    ];
    for (const wine of records) {
      const fields = Object.keys(wine).filter(key => /^\w+$/.test(key));
      statements.push(requireState(env.DB,
        `EXISTS (SELECT 1 FROM wines WHERE ${fields.map(field => field + " IS ?").join(" AND ")})`,
        ...fields.map(field => wine[field])));
    }
    statements.push(env.DB.prepare(`UPDATE wines SET
      current_inventory = (SELECT SUM(current_inventory) FROM wines WHERE id IN (SELECT value FROM json_each(?))),
      on_order_inventory = (SELECT SUM(on_order_inventory) FROM wines WHERE id IN (SELECT value FROM json_each(?))),
      target_inventory = (SELECT SUM(target_inventory) FROM wines WHERE id IN (SELECT value FROM json_each(?))),
      notes = ?, storage_unit = NULL, storage_shelf = NULL, storage_row = NULL, storage_stack = NULL,
      storage_slot = NULL, storage_positions = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .bind(ids, ids, ids, notes, targetId));
    for (const table of ["bottles", "purchases", "tasting_notes", "cellar_events", "tasting_event_wines"]) {
      statements.push(env.DB.prepare(`UPDATE ${table} SET wine_id = ? WHERE wine_id IN (SELECT value FROM json_each(?))`)
        .bind(targetId, sourceList));
    }
    statements.push(env.DB.prepare("DELETE FROM wines WHERE id IN (SELECT value FROM json_each(?))").bind(sourceList));
    await env.DB.batch(statements);
    return json({ ok: true, target_id: targetId, merged_source_ids: sourceIds });
  }
  if (pathname === "/api/wines" && request.method === "POST") {
    const body = await requestBody(request);
    const fields = ["producer", "wine_name", "region", "country", "appellation", "vineyard_or_climat", "classification", "grape_variety", "color", "vintage", "drinking_window_start", "drinking_window_end", "ideal_price_sgd", "max_price_sgd", "current_market_price_sgd", "current_inventory", "on_order_inventory", "target_inventory", "storage_unit", "storage_shelf", "storage_row", "storage_stack", "storage_slot", "storage_positions", "personal_score", "portfolio_role_reason", "wine_introduction", "current_drinking_advice", "decanting_advice", "notes"];
    const currentInventory = count(body.current_inventory ?? 0);
    const onOrderInventory = count(body.on_order_inventory ?? 0);
    const target = count(body.target_inventory ?? 1);
    if (currentInventory + onOrderInventory > 10000) problem(400, "Too many bottles for one operation");
    const valuesByField = { ...body, current_inventory: currentInventory, on_order_inventory: onOrderInventory, target_inventory: target };
    const values = fields.map(field => valuesByField[field] ?? null);
    if (!String(body.producer || "").trim() || !String(body.wine_name || "").trim()) problem(400, "Producer and wine name are required");
    values[fields.indexOf("color")] ||= "red";
    const eventDate = dateValue(body.event_date ?? today());
    const key = operationKey(request);
    const positions = positionsForWine(body, currentInventory);
    const rows = positions.map(position => {
      const location = wineLocationText(body, position);
      return { status: "in_stock", location, slot: position ? positionKey(location) : null };
    });
    await checkPositions(env.DB, rows.map(row => row.slot));
    for (let i = 0; i < onOrderInventory; i++) rows.push({ status: "on_order", location: "运输中", slot: null });
    const statements = [
      env.DB.prepare(`INSERT INTO wines (${fields.join(",")}, category_tags, style_tags, operation_key)
          VALUES (${fields.map(() => "?").join(",")}, ?, ?, ?)`)
        .bind(...values, JSON.stringify(body.category_tags || ["Discovery"]), JSON.stringify(body.style_tags || []), key),
      env.DB.prepare(`INSERT INTO bottles (wine_id, status, location_text, slot_key)
        SELECT w.id, json_extract(j.value, '$.status'), json_extract(j.value, '$.location'), json_extract(j.value, '$.slot')
        FROM wines w, json_each(?) j WHERE w.operation_key = ?`).bind(JSON.stringify(rows), key)
    ];
    for (const [quantity, type, details] of [
      [onOrderInventory, "purchased", body.purchase_details || "下单 / 运输中"],
      [currentInventory, "received", body.received_details || "新酒入库"]
    ]) {
      if (quantity) statements.push(env.DB.prepare(`INSERT INTO cellar_events
        (event_date, event_type, wine_id, quantity, details) SELECT ?, ?, id, ?, ? FROM wines WHERE operation_key = ?`)
        .bind(eventDate, type, quantity, details, key));
    }
    const [created] = await env.DB.batch(statements);
    return json(wineFromRow(await env.DB.prepare("SELECT * FROM wines WHERE id = ?").bind(created.meta.last_row_id).first()), 201);
  }
  const wineMatch = pathname.match(/^\/api\/wines\/(\d+)$/);
  if (wineMatch && request.method === "PATCH") {
    const body = await requestBody(request);
    const existingWine = await env.DB.prepare("SELECT * FROM wines WHERE id = ?").bind(Number(wineMatch[1])).first();
    if (!existingWine) problem(404, "Wine not found");
    for (const field of ["current_inventory", "on_order_inventory"]) {
      if (field in body && Number(body[field]) !== existingWine[field]) problem(409, "Use bottle or order operations to change stock");
      delete body[field];
    }
    if ("target_inventory" in body && body.target_inventory == null) problem(400, "Target inventory is required");
    const allowed = ["producer", "wine_name", "region", "country", "appellation", "vineyard_or_climat", "classification", "grape_variety", "color", "vintage", "drinking_window_start", "drinking_window_end", "ideal_price_sgd", "max_price_sgd", "current_market_price_sgd", "current_inventory", "on_order_inventory", "target_inventory", "storage_unit", "storage_shelf", "storage_row", "storage_stack", "storage_slot", "storage_positions", "personal_score", "portfolio_role_reason", "wine_introduction", "current_drinking_advice", "decanting_advice", "notes"];
    const entries = Object.entries(body).filter(([key]) => allowed.includes(key));
    if (body.category_tags) entries.push(["category_tags", JSON.stringify(body.category_tags)]);
    if (body.style_tags) entries.push(["style_tags", JSON.stringify(body.style_tags)]);
    if (!entries.length) return json({ error: "No editable fields supplied" }, 400);
    const params = [...entries.map(([, value]) => value), existingWine.id];
    let condition = "id = ?";
    if ("expected_notes" in body || "notes" in body) {
      condition += " AND notes IS ?";
      params.push("expected_notes" in body ? body.expected_notes : existingWine.notes);
    }
    const result = await env.DB.prepare(`UPDATE wines SET ${entries.map(([key]) => key + " = ?").join(", ")},
      updated_at = CURRENT_TIMESTAMP WHERE ${condition}`).bind(...params).run();
    if (!result.meta.changes) problem(409, "Wine notes changed. Reload and merge the latest notes.");
    return json(wineFromRow(await env.DB.prepare("SELECT * FROM wines WHERE id = ?").bind(existingWine.id).first()));
  }
  if (pathname === "/api/purchases" && request.method === "GET") {
    return json((await env.DB.prepare("SELECT purchases.*, wines.producer, wines.wine_name, wines.vintage FROM purchases JOIN wines ON wines.id = purchases.wine_id ORDER BY purchase_date DESC, purchases.id DESC").all()).results);
  }
  if (pathname === "/api/purchases" && request.method === "POST") {
    return createPurchase(request, env.DB, await requestBody(request));
  }
  const purchaseMatch = pathname.match(/^\/api\/purchases\/(\d+)$/);
  if (purchaseMatch && request.method === "PATCH") {
    return updatePurchase(env.DB, Number(purchaseMatch[1]), await requestBody(request));
  }
  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/map-config" && request.method === "GET") {
        // This domain-restricted basemap key is intentionally used by the browser.
        const key = String(env.CARTO_BASEMAP_API_KEY || "").trim();
        const response = key ? json({ cartoBasemapKey: key }) : json({ error: "地图底图尚未配置" }, 503);
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
      if (url.pathname === "/api/world-wineries" && request.method === "GET") return publicWineries(request, url);
      if (url.pathname.startsWith("/api/")) {
        const origin = request.headers.get("Origin");
        if (request.method !== "GET" && (url.pathname.startsWith("/api/bottles/") || url.pathname.startsWith("/api/ai/") || url.pathname === "/api/intakes") &&
            ((origin && origin !== url.origin) || request.headers.get("Sec-Fetch-Site") === "cross-site")) {
          return json({ error: "Cross-site bottle updates are not allowed" }, 403);
        }
        if (!env.DB) return json({ error: "D1 database binding DB is not configured" }, 503);
        await ensureSchema(env);
        if (url.pathname.startsWith("/api/ai/")) return await aiEndpoint(request, env, url.pathname, preferences, context);
        return await api(request, env, url.pathname);
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      if (/stale_cellar_state|UNIQUE constraint failed|FOREIGN KEY constraint failed/i.test(error.message)) {
        return json({ error: "Conflicting records or stale inventory. Refresh and verify before retrying." }, 409);
      }
      console.error("Portfolio request failed", request.method, url.pathname, error.name);
      return json({ error: "Portfolio request failed" }, 500);
    }
  }
};
