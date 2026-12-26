const cabinetSlot = (unit, shelf, row, stack, position) => ({ unit, shelf, row, stack, position });

function allCabinetSlots() {
  const slots = [];
  for (let shelf = 1; shelf <= 3; shelf += 1) {
    for (const row of ["front", "back"]) {
      for (let position = 1; position <= 6; position += 1) slots.push(cabinetSlot("EuroCave", shelf, row, null, position));
    }
  }
  for (const stack of ["upper", "lower"]) {
    for (const row of ["front", "back"]) {
      for (let position = 1; position <= 6; position += 1) slots.push(cabinetSlot("EuroCave", 4, row, stack, position));
    }
  }
  for (const stack of ["upper", "lower"]) {
    for (let position = 1; position <= 6; position += 1) slots.push(cabinetSlot("EuroCave", 5, null, stack, position));
  }
  for (let shelf = 1; shelf <= 6; shelf += 1) {
    for (let position = 1; position <= 3; position += 1) slots.push(cabinetSlot("Kadeka", shelf, null, null, position));
  }
  return slots;
}

function slotKey(slot) {
  return [slot.unit, slot.shelf, slot.stack || "", slot.row || "", slot.position].join("|");
}

function slotLabel(slot) {
  const parts = [slot.unit, `第${slot.shelf}层`];
  if (slot.stack) parts.push(slot.stack === "upper" ? "上层" : "下层");
  if (slot.row) parts.push(slot.row === "front" ? "前排" : "后排");
  parts.push(`位置${slot.position}`);
  return parts.join(" · ");
}

const byKey = new Map(allCabinetSlots().map(slot => [slotKey(slot), slot]));

function slotFromLocation(value) {
  // A reservation annotates the physical slot. Keep the original bottle text intact.
  const text = String(value || "").normalize("NFKC")
    .replace(/·\s*留[给給]\s*[^·\r\n]+$/u, "")
    .replace(/\s/g, "");
  const unit = text.match(/^(EuroCave|Kadeka)·/i)?.[1];
  if (!unit) return null;
  const shelf = Number(text.match(/第(\d+)层/)?.[1]);
  const position = Number(text.match(/位置(\d+)(?!\d)/)?.[1]);
  const stack = text.includes("上层") ? "upper" : text.includes("下层") ? "lower" : null;
  const row = text.includes("前排") ? "front" : text.includes("后排") ? "back" : null;
  const slot = byKey.get(slotKey({
    unit: unit.toLowerCase() === "kadeka" ? "Kadeka" : "EuroCave", shelf, stack, row, position
  }));
  if (!slot) return null;
  const components = label => label.toLowerCase().replace(/\s/g, "").replace(/0+(\d+)/g, "$1").split("·").sort().join("|");
  return components(text) === components(slotLabel(slot)) ? slot : null;
}

function inspectCabinet(bottles) {
  const occupied = new Map();
  const issues = [];
  for (const bottle of bottles) {
    if (bottle.status !== "in_stock") continue;
    const slot = slotFromLocation(bottle.location_text);
    if (!slot) {
      if (bottle.special_storage === 1) continue;
      if (/^(EuroCave|Kadeka)/i.test(String(bottle.location_text || "").trim())) {
        issues.push({ type: "invalid_location", bottle_code: bottle.bottle_code });
      }
      continue;
    }
    const key = slotKey(slot);
    if (occupied.has(key)) {
      issues.push({ type: "duplicate_slot", bottle_code: bottle.bottle_code, other: occupied.get(key) });
    }
    occupied.set(key, bottle.bottle_code);
  }
  return { occupied, issues, vacancies: allCabinetSlots().filter(slot => !occupied.has(slotKey(slot))) };
}

export { allCabinetSlots, slotFromLocation, slotLabel, slotKey, inspectCabinet };
