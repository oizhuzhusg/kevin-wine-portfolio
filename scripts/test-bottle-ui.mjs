// Run against a private, in-memory Worker. Never forward a test request to the network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { localDatabase } from "./local-db.mjs";
import worker from "../cloudflare-worker.js";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://cellar.invalid";
const DB = localDatabase();
const env = { DB, OPENAI_API_KEY: "offline-test" };
let calls = 0;
globalThis.fetch = async (url, options) => {
  assert.equal(url, "https://api.openai.com/v1/responses");
  const data = JSON.parse(options.body);
  calls++;
  if (calls === 2) return Response.json({ error: {} }, { status: 429 });
  const source = "https://example.invalid/estate/2022";
  const result = data.tools ? { verified: true, source_url: source, wine_introduction: "Offline verified profile ([example.invalid](https://example.invalid/estate/2022)) ![label](https://example.invalid/img.jpg)" }
    : { producer: "New Estate", wine_name: "First release", vintage: 2022, color: "white", volume_ml: 750, country: "Different" };
  return Response.json({ status: "completed", output: [
    { type: "web_search_call", action: { sources: [{ url: source }] } },
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] }
  ] });
};
const request = (path, body, method = body ? "POST" : "GET", headers) => worker.fetch(
  new Request(origin + "/api/" + path, { method, headers, body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }), env);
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
      if (!["index.html", "styles.css", "app.js", "cabinet.mjs", "intake.mjs"].includes(file)) return route.abort();
      return route.fulfill({ path: fileURLToPath(new URL("../static/" + file, import.meta.url)) });
    }
    const photo = url.pathname === "/api/ai/label";
    const headers = req.headers();
    if (photo) headers["content-length"] = String(req.postDataBuffer().length);
    const result = await request(url.pathname.slice(5), photo ? req.postDataBuffer() :
      req.postData() ? req.postDataJSON() : undefined, req.method(), headers);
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
  await page.fill("#inventory-search", "");
  await click("#open-intake");
  await click("#intake-new summary");
  await page.fill("#intake-country", "Keep");
  const fixture = await page.locator("#intake-form").screenshot({ type: "jpeg" });
  await page.setInputFiles("#intake-camera", { name: "example.jpg", mimeType: "image/jpeg", buffer: fixture });
  await page.locator("#intake-scan-status").getByText(/已填入/).waitFor();
  assert.equal(await page.inputValue("#intake-producer"), "New Estate");
  assert.equal(await page.inputValue("#intake-country"), "Keep");
  assert.equal(await page.inputValue("#intake-volume"), "750");
  assert.equal((await read("wines")).length, 2);
  await page.fill("#intake-quantity", "2");
  await click("#intake-submit");
  const place = value => click('#intake-slots button[value="' + value + '"]');
  const nextSlot = "EuroCave · 第1层 · 前排 · 位置2";
  await place(first.location_text);
  assert.ok(await page.locator("#intake-submit").isDisabled());
  await place(nextSlot);
  assert.equal(await page.locator("#intake-selected li").count(), 2);
  assert.ok((await page.locator("#intake-selected").textContent()).includes(first.location_text));
  assert.ok(await page.locator("#intake-dialog").evaluate(el => el.scrollWidth <= el.clientWidth));
  await request("bottles/" + second.bottle_code, { location_text: nextSlot }, "PATCH");
  await click("#intake-submit");
  await page.locator("#intake-error").getByText(/占用/).waitFor();
  assert.equal((await read("wines")).length, 2);
  assert.ok(await page.locator("#intake-submit").isDisabled());
  await place("EuroCave · 第1层 · 前排 · 位置3");
  loseResponse = true;
  await click("#intake-submit");
  await page.locator("#intake-title").getByText("已入库 2 瓶").waitFor();
  await page.locator("#intake-receipt").getByText(/额度不足/).waitFor();
  assert.equal(await page.locator("#intake-receipt p").count(), 2);
  assert.equal((await read("dashboard")).total_bottles, 3);
  assert.ok(!(await vacancies()).includes(first.location_text));
  await click("#intake-cancel");
  await page.setViewportSize({ width: 1300, height: 900 });
  await click("#inventory-table [data-research]");
  await page.locator("#inventory-table").getByText(/Offline verified profile/).waitFor();
  assert.equal((await read("dashboard")).total_bottles, 3);
  for (const width of [360, 1300]) {
    await page.setViewportSize({ width, height: 820 });
    const mobile = width === 360;
    const root = page.locator(mobile ? "#inventory-mobile-list" : "#inventory-table");
    if (mobile) await root.locator("details.inventory-mobile-card").filter({ hasText: "Offline verified profile" }).locator("summary").click();
    assert.equal(await root.locator(".wine-research").count(), 0);
    const profile = await root.innerText();
    assert.ok(profile.includes("Offline verified profile"));
    assert.doesNotMatch(profile, /example\.invalid|https?:|资料来源|AI 查证|!\[/);
  }
  await click("#open-intake");
  const newWine = (await read("wines")).find(w => w.producer === "New Estate");
  await page.selectOption("#intake-wine", String(newWine.id));
  await click("#intake-submit");
  await page.check("#intake-allow");
  await click("#intake-submit");
  await page.locator("#intake-title").getByText("已入库 1 瓶").waitFor();
  assert.equal((await read("wines")).find(w => w.id === newWine.id).current_inventory, 3);
  assert.equal((await read("wines")).length, 3);
  await click("#intake-cancel");
  assert.deepEqual(await read("inventory-audit"), { counts: [], locations: [], missing_codes: 0 });
  assert.deepEqual(errors, []);
  assert.equal(calls, 3);
  console.log("Passed desktop and mobile intake, restock, movement, collision, cancellation, departure and lost response.");
} finally {
  await browser.close();
  DB.close();
}
