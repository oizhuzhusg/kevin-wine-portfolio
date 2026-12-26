// Run against a private, in-memory Worker. Never forward a test request to the network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { localDatabase } from "./local-db.mjs";
import worker from "../cloudflare-worker.js";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://cellar.invalid";
const DB = localDatabase();
const request = (path, body, method = body ? "POST" : "GET") => worker.fetch(
  new Request(origin + "/api/" + path, { method, body: JSON.stringify(body) }), { DB });
const read = async path => (await request(path)).json();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  const wine = { producer: "Example", wine_name: "Reserve", vintage: 2018, current_inventory: 1 };
  for (const [i, name] of ["Reserve", "Neighbour"].entries()) {
    const result = await request("wines", { ...wine, wine_name: name, storage_unit: "Kadeka",
      storage_shelf: 1, storage_slot: i + 1, on_order_inventory: i });
    assert.ok(result.ok);
  }
  const [first, second, pending] = await read("bottles");
  const code = first.bottle_code;
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let loseResponse = false;
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) {
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!["index.html", "styles.css", "app.js", "cabinet.mjs"].includes(file)) return route.abort();
      return route.fulfill({ path: fileURLToPath(new URL("../static/" + file, import.meta.url)) });
    }
    const result = await request(url.pathname.slice(5), req.postData() ? req.postDataJSON() : undefined, req.method());
    if (loseResponse && req.method() === "POST") { loseResponse = false; return route.abort(); }
    await route.fulfill({ status: result.status, contentType: "application/json", body: await result.text() });
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  const click = selector => page.locator(selector).click();
  const action = (op, id = code) => page.getByRole("button", { name: op + " " + id, exact: true }).click();
  const confirm = page.locator("#bottle-confirm");
  const preview = page.locator("#move-preview");
  const closed = () => page.locator("#bottle-dialog").waitFor({ state: "hidden" });
  const vacancies = () => page.locator("#cabinet-vacancies").textContent();
  await click('[data-view="inventory"]');
  assert.equal(await page.locator('[data-code="' + pending.bottle_code + '"]').count(), 0);
  await action("移位");
  await click('[aria-label="位置2 已占"]');
  assert.ok(await confirm.isDisabled());
  assert.ok((await preview.textContent()).includes("Neighbour"));
  assert.ok((await preview.textContent()).includes(second.bottle_code));
  await click('[aria-label="位置3 空位"]');
  const dest = "Kadeka · 第1层 · 位置3";
  assert.ok((await preview.textContent()).includes(dest));
  // Another device takes the position after it was selected.
  assert.ok((await request("bottles/" + second.bottle_code, { location_text: dest }, "PATCH")).ok);
  await confirm.click();
  await preview.getByText(/Neighbour/).waitFor();
  assert.ok(await confirm.isDisabled());
  assert.equal((await read("bottles"))[0].location_text, first.location_text);
  await page.selectOption("#free-slot", { label: second.location_text });
  await confirm.click();
  await closed();
  assert.equal((await read("bottles"))[0].location_text, second.location_text);
  assert.ok((await vacancies()).includes(first.location_text));
  assert.ok(!(await vacancies()).includes(second.location_text));
  await page.setViewportSize({ width: 360, height: 760 });
  await page.fill("#inventory-search", code);
  await click(".inventory-mobile-card summary");
  await action("出库");
  await click("#bottle-cancel");
  assert.equal((await read("bottles"))[0].status, "in_stock");
  await action("移位");
  await page.selectOption("#move-unit", "EuroCave");
  await page.selectOption("#move-row", { label: "第4层 · 下层 · 后排" });
  assert.equal(await page.locator("#move-positions button").count(), 6);
  assert.ok(await page.locator("#bottle-dialog").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.keyboard.press("Escape");
  await action("出库");
  await page.selectOption("#departure-reason", "赠送");
  loseResponse = true;
  await confirm.click();
  await closed();
  const stored = (await read("bottles"))[0];
  assert.equal(stored.status, "consumed");
  assert.equal(stored.released_location_text, second.location_text);
  assert.ok((await vacancies()).includes(second.location_text));
  assert.equal((await read("dashboard")).total_bottles, 1);
  assert.equal((await read("cellar-log")).filter(e => e.bottle_code === code && e.event_type === "consumed").length, 1);
  assert.deepEqual(await read("inventory-audit"), { counts: [], locations: [], missing_codes: 0 });
  assert.deepEqual(errors, []);
  console.log("Passed desktop and mobile bottle actions, collision race, cancellation, release and lost response.");
} finally {
  await browser.close();
  DB.close();
}
