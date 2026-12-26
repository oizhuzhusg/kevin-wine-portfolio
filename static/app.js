const state = {
  wines: [],
  inventoryLoaded: false,
  lookups: { categories: [], colors: [] },
  portfolioTargets: [],
  tastingEvents: [],
  cellarLog: [],
  tastingNotes: []
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function money(value) {
  if (value === null || value === undefined || value === "") return "-";
  return `SGD ${Number(value).toFixed(0)}`;
}

function pct(value) {
  return `${Math.round((value || 0) * 100)}%`;
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed: ${res.status}`), { status: res.status });
  return data;
}

function renderTable(container, columns, rows) {
  if (!rows.length) {
    container.innerHTML = `<p class="hint">暂无数据</p>`;
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr>${columns.map(c => `<th>${c.label}</th>`).join("")}</tr></thead>
      <tbody>
        ${rows.map(row => `<tr>${columns.map(c => `<td data-label="${escapeHtml(c.label)}">${c.render ? c.render(row) : escapeHtml(row[c.key] ?? "-")}</td>`).join("")}</tr>`).join("")}
      </tbody>
    </table>
  `;
}

async function loadLookups() {
  state.lookups = await api("/api/lookups");
  for (const select of $$('select[name="color"], #filter-color')) {
    const first = select.id === "filter-color" ? '<option value="">全部颜色</option>' : "";
    select.innerHTML = first + state.lookups.colors.map(c => `<option value="${c}">${c}</option>`).join("");
  }
  $("#filter-category").innerHTML = '<option value="">全部用途</option>' + state.lookups.categories.map(c => `<option value="${c}">${c}</option>`).join("");
  const categoryCheckboxes = $("#category-checkboxes");
  if (categoryCheckboxes) {
    categoryCheckboxes.innerHTML = state.lookups.categories.map(c => `<label><input type="checkbox" name="category_tags" value="${c}" ${c === "Discovery" ? "checked" : ""}> ${c}</label>`).join("");
  }
}

async function loadWines() {
  state.inventoryLoaded = false;
  state.wines = await api("/api/wines", { cache: "no-store", signal: AbortSignal.timeout?.(15000) });
  state.inventoryLoaded = true;
  renderInventory();
  renderWineMap();
}

async function loadTastingEvents() {
  state.tastingEvents = await api("/api/tasting-events");
  const select = $("#filter-tasting-event");
  if (!select) return;
  const selected = select.value;
  const upcoming = upcomingEvents();
  select.innerHTML = '<option value="">全部酒局</option><option value="planned">已排入近期酒局</option>'
    + upcoming.map(event => `<option value="${event.id}">${escapeHtml(eventLabel(event))}</option>`).join("");
  select.value = [...select.options].some(option => option.value === selected) ? selected : "";
}

async function renderDashboard() {
  const data = await api("/api/dashboard", { cache: "no-store", signal: AbortSignal.timeout?.(15000) });
  const colorTargets = data.targets.color_targets;
  const catTargets = data.targets.category_targets;
  $("#dashboard-content").innerHTML = `
    <div class="metric-grid">
      <div class="metric">在库瓶数<strong>${data.total_bottles}</strong></div>
      <div class="metric">运输中<strong>${data.ordered_bottles}</strong></div>
      <div class="metric">库存估值<strong>${money(data.total_market_value)}</strong><span class="hint">按参考市场价计算</span></div>
      <div class="metric">平均单瓶估值<strong>${money(data.average_market_value)}</strong><span class="hint">已估值 ${data.valued_bottles} 瓶${data.unvalued_bottles ? `；${data.unvalued_bottles} 瓶待补市价` : ""}</span></div>
      <div class="metric">补货类别<strong>${data.replenish.map(r => r.category).join(", ") || "结构健康"}</strong></div>
    </div>
    <div class="bars">
      <div class="panel">
        <h3>红白比例</h3>
        ${Object.entries(colorTargets).map(([color, target]) => bar(color, data.color_percentages[color], target, data.color_counts[color])).join("")}
      </div>
      <div class="panel">
        <h3>用途分类</h3>
        ${Object.entries(catTargets).map(([cat, target]) => bar(cat, data.category_percentages[cat], target, data.category_counts[cat])).join("")}
      </div>
    </div>
    <div class="panel" style="margin-top:16px">
      <h3>优先开瓶</h3>
      <div class="table-wrap" id="window-table"></div>
    </div>
    <div class="panel" style="margin-top:16px">
      <h3>近期酒局</h3>
      <div id="tasting-events"></div>
    </div>
  `;
  renderTable($("#window-table"), [
    { label: "Producer", key: "producer" },
    { label: "Wine", key: "wine_name" },
    { label: "Vintage", key: "vintage" },
    { label: "Window", render: r => `${escapeHtml(r.drinking_window_start || "-")}-${escapeHtml(r.drinking_window_end || "-")}` },
    { label: "Status", key: "window_status" },
    { label: "Stock", render: r => inventoryStatus(r) }
  ], data.priority_to_open);
  renderTastingEvents();
}

function singaporeDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore", month: "2-digit", day: "2-digit", year: "numeric"
  }).format(new Date());
}

function upcomingEvents() {
  const today = singaporeDate();
  return state.tastingEvents.filter(event => event.event_date >= today);
}

function eventDateLabel(value) {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const [year, month, day] = value.split("-");
  return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
}

function eventLabel(event) {
  return `${eventDateLabel(event.event_date)} ${event.title}`;
}

function renderTastingEvents() {
  const upcoming = upcomingEvents();
  const container = $("#tasting-events");
  if (!upcoming.length) {
    container.innerHTML = '<p class="hint">暂无已安排酒局</p>';
    return;
  }
  container.innerHTML = upcoming.map(event => `
    <article class="tasting-event">
      <div class="tasting-event-head"><strong>${escapeHtml(eventLabel(event))}</strong><span>${event.wines.length} 支</span></div>
      <ol>${event.wines.map(wine => `<li><strong>${escapeHtml(wine.serving_order)}. ${escapeHtml(wine.producer)} · ${escapeHtml(wine.wine_name)} ${escapeHtml(wine.vintage || "")}</strong><span>${wine.bottle_code ? `瓶号 ${escapeHtml(wine.bottle_code)} · ` : ""}${escapeHtml(wine.service_note || "")}</span></li>`).join("")}</ol>
      ${event.notes ? `<p>${escapeHtml(event.notes)}</p>` : ""}
    </article>
  `).join("");
}

function bar(label, current, target, count) {
  return `
    <div class="bar-row">
      <div class="bar-label"><span>${label} (${count || 0})</span><span>${pct(current)} / target ${pct(target)}</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.round((current || 0) * 100))}%"></div></div>
    </div>
  `;
}

function renderInventory() {
  const q = normalize($("#inventory-search").value.replace(/\bB[ -]?(\d+)\b/i, "B-$1"));
  const selectedCabinet = $("#filter-cabinet").value;
  const color = $("#filter-color").value;
  const category = $("#filter-category").value;
  const tastingEvent = $("#filter-tasting-event").value;
  const sort = $("#inventory-sort").value;
  const plannedWineIds = new Set(upcomingEvents().flatMap(event => event.wines.map(wine => Number(wine.wine_id))));
  const rows = state.wines.filter(w => {
    const text = normalize([w.producer, w.wine_name, w.vintage, w.region, w.country, w.appellation,
      ...(w.bottles || []).filter(b => ["in_stock", "on_order"].includes(b.status)).map(b => b.bottle_code)].join(" "));
    const inStockBottles = (w.bottles || []).filter(bottle => bottle.status === "in_stock");
    const hasUnassignedBottle = inStockBottles.some(bottle => !bottle.location_text || /待输入|待记录/.test(bottle.location_text));
    const isInCabinet = cabinet => inStockBottles.some(bottle =>
      String(bottle.location_text || "").startsWith(cabinet)
    );
    return (Number(w.current_inventory || 0) > 0 || Number(w.on_order_inventory || 0) > 0)
      && (!q || text.includes(q))
      && (!selectedCabinet || (selectedCabinet === "unassigned"
        ? hasUnassignedBottle
        : isInCabinet(selectedCabinet)))
      && (!color || w.color === color)
      && (!category || w.category_tags.includes(category))
      && (!tastingEvent || (tastingEvent === "planned"
        ? plannedWineIds.has(Number(w.id))
        : state.tastingEvents.some(event => String(event.id) === tastingEvent && event.wines.some(wine => Number(wine.wine_id) === Number(w.id)))));
  });
  if (sort !== "default") {
    const direction = sort === "window-asc" ? 1 : -1;
    rows.sort((a, b) => {
      const aHasWindow = Boolean(a.drinking_window_start);
      const bHasWindow = Boolean(b.drinking_window_start);
      if (aHasWindow !== bHasWindow) return aHasWindow ? -1 : 1;
      const aStart = Number(a.drinking_window_start || 0);
      const bStart = Number(b.drinking_window_start || 0);
      const aEnd = Number(a.drinking_window_end || 0);
      const bEnd = Number(b.drinking_window_end || 0);
      return direction * (aStart - bStart || aEnd - bEnd || String(a.producer).localeCompare(String(b.producer)));
    });
  }
  renderTable($("#inventory-table"), [
    { label: "Producer", key: "producer" },
    { label: "Wine", render: r => `${escapeHtml(r.wine_name)}<br><span class="hint">${escapeHtml(r.appellation || r.region || "")}</span>` },
    { label: "Vintage", key: "vintage" },
    { label: "瓶号 / 位置 / 操作", render: r => storageLocation(r) },
    { label: "Color", key: "color" },
    { label: "Use", render: r => r.category_tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join("") },
    { label: "Profile", render: r => `<span class="hint">${escapeHtml(r.portfolio_role_reason || "")}<br>${escapeHtml(r.wine_introduction || "")}</span>${researchLabel(r)}` },
    { label: "Rating", render: r => scoreDisplay(r.personal_score) },
    { label: "Status", render: r => inventoryStatus(r) },
    { label: "Target", key: "target_inventory" },
    { label: "Best Window", render: r => `${escapeHtml(r.drinking_window_start || "-")}-${escapeHtml(r.drinking_window_end || "-")}` },
    { label: "酒局", render: r => tastingEventLabel(r.id) },
    { label: "Now / Decant", render: r => `<span class="hint">${escapeHtml(r.current_drinking_advice || "-")}<br>${escapeHtml(r.decanting_advice || "")}</span>` },
    { label: "当前市场价", render: r => money(r.current_market_price_sgd) },
    { label: "合理买入价", render: r => money(r.ideal_price_sgd) },
    { label: "最高建议价", render: r => money(r.max_price_sgd) }
  ], rows);
  renderMobileInventory(rows);
  renderCabinetVacancies();
}

let cabinet;

function renderCabinetVacancies() {
  const bottles = state.wines.flatMap(wine => wine.bottles || []);
  const { vacancies, issues } = cabinet.inspectCabinet(bottles);
  const warnings = issues.map(issue => issue.other
    ? `${issue.other} 与 ${issue.bottle_code} 位置重复`
    : `${issue.bottle_code} 位置待核对`);
  for (const wine of state.wines) {
    const records = wine.bottles || [];
    if (records.filter(b => b.status === "in_stock").length !== wine.current_inventory ||
        records.filter(b => b.status === "on_order").length !== wine.on_order_inventory ||
        records.some(b => !b.bottle_code)) {
      warnings.push(`${wine.producer} ${wine.wine_name} ${wine.vintage ?? ""} 瓶号与库存待核对`);
    }
  }
  const alert = $("#inventory-problems");
  alert.textContent = warnings.join("。");
  alert.hidden = !warnings.length;
  const container = $("#cabinet-vacancies");
  if (warnings.length || !state.inventoryLoaded) {
    container.replaceChildren();
    return;
  }
  const byUnit = ["EuroCave", "Kadeka"].map(unit => ({
    unit,
    slots: vacancies.filter(slot => slot.unit === unit)
  }));
  container.innerHTML = byUnit.map(({ unit, slots }) => `
    <section class="vacancy-group">
      <div class="vacancy-heading"><strong>${unit}</strong><span>${slots.length} 个空位</span></div>
      <div class="vacancy-slots">${slots.length
        ? slots.map(slot => `<code class="vacancy-slot">${escapeHtml(cabinet.slotLabel(slot))}</code>`).join("")
        : '<span class="hint">已满</span>'}</div>
    </section>
  `).join("");
}

function tastingEventLabel(wineId) {
  const matches = upcomingEvents().flatMap(event => event.wines
    .filter(wine => Number(wine.wine_id) === Number(wineId))
    .map(wine => ({ event, wine })));
  if (!matches.length) return '<span class="hint">-</span>';
  return matches.map(({ event, wine }) => `<span class="tasting-plan-tag">${eventDateLabel(event.event_date)} · 第 ${escapeHtml(wine.serving_order)} 支${wine.bottle_code ? ` · ${escapeHtml(wine.bottle_code)}` : ""}</span>`).join(" ");
}

function renderMobileInventory(rows) {
  const expanded = new Set($$(".inventory-mobile-card[open]").map(card => card.dataset.wine));
  const year = Number(singaporeDate().slice(0, 4));
  $("#inventory-mobile-list").innerHTML = rows.map(wine => {
    const window = `${escapeHtml(wine.drinking_window_start || "-")}-${escapeHtml(wine.drinking_window_end || "-")}`;
    const drinkingStatus = !wine.drinking_window_start || !wine.drinking_window_end
      ? "适饮期待补充"
      : wine.drinking_window_start > year
        ? `${wine.drinking_window_start} 起适饮`
        : wine.drinking_window_end < year
          ? "已过主要适饮期"
          : "现在适饮";
    return `
      <details class="inventory-mobile-card" data-wine="${escapeHtml(wine.id)}" ${expanded.has(String(wine.id)) ? "open" : ""}>
        <summary>
          <span class="mobile-wine-producer">${escapeHtml(wine.producer)}</span>
          <span class="mobile-wine-name">${escapeHtml(wine.wine_name)}</span>
          <span class="mobile-wine-meta">${escapeHtml(wine.vintage || "-")} · ${escapeHtml(wine.appellation || wine.region || "")}</span>
          <span class="mobile-wine-tags">${wine.category_tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</span>
          <span class="mobile-window-status">${drinkingStatus}</span>
        </summary>
        <div class="mobile-wine-details">
          <div class="mobile-detail-block">${storageLocation(wine)}</div>
          <div class="mobile-detail-row"><span>最佳适饮期</span><strong>${window}</strong></div>
          <div class="mobile-detail-row"><span>酒局计划</span><span>${tastingEventLabel(wine.id)}</span></div>
          <div class="mobile-detail-row"><span>状态 / 目标</span><span>${inventoryStatus(wine)} / ${escapeHtml(wine.target_inventory || 0)}</span></div>
          <div class="mobile-detail-row"><span>评分</span>${scoreDisplay(wine.personal_score)}</div>
          <div class="mobile-detail-block"><span>酒款定位</span><p>${escapeHtml(wine.portfolio_role_reason || "-")}</p></div>
          <div class="mobile-detail-block"><span>酒款介绍</span><p>${escapeHtml(wine.wine_introduction || "-")}</p>${researchLabel(wine)}</div>
          <div class="mobile-detail-block"><span>现在怎么喝</span><p>${escapeHtml(wine.current_drinking_advice || "-")}</p></div>
          <div class="mobile-detail-block"><span>醒酒建议</span><p>${escapeHtml(wine.decanting_advice || "-")}</p></div>
          <div class="mobile-detail-row"><span>当前市场价</span><strong>${money(wine.current_market_price_sgd)}</strong></div>
          <div class="mobile-detail-row"><span>合理买入价</span><strong>${money(wine.ideal_price_sgd)}</strong></div>
          <div class="mobile-detail-row"><span>最高建议价</span><strong>${money(wine.max_price_sgd)}</strong></div>
        </div>
      </details>
    `;
  }).join("");
}

function scoreDisplay(score) {
  if (score === null || score === undefined || score === "") return '<span class="hint">未评分</span>';
  return `<strong class="score">${Number(score).toFixed(1)} / 10</strong>`;
}

function inventoryStatus(wine) {
  const delivered = Number(wine.current_inventory || 0);
  const ordered = Number(wine.on_order_inventory || 0);
  const parts = [];
  if (delivered) parts.push(`<span class="stock-status stock-delivered">已到货 ${delivered}</span>`);
  if (ordered) parts.push(`<span class="stock-status stock-ordered">运输中 ${ordered}</span>`);
  return parts.join(" ") || '<span class="hint">无库存</span>';
}

function storageLocation(wine) {
  const bottles = (wine.bottles || []).filter(b => ["in_stock", "on_order"].includes(b.status));
  if (!bottles.length) return '<span class="hint">瓶号待核对</span>';
  return `<div class="bottle-location-list">${bottles.map(b => {
    const code = escapeHtml(b.bottle_code || "编号待核对");
    const stock = b.status === "in_stock";
    const location = stock ? (b.location_text || "位置待记录") : "运输中";
    return `<div class="bottle-location-item">
      <code>${code}</code><span>${escapeHtml(location)}</span>
      ${stock && b.bottle_code ? `<div class="bottle-actions" data-code="${code}">
        <button type="button" data-operation="move" aria-label="移位 ${code}">移位</button>
        <button type="button" data-operation="depart" aria-label="出库 ${code}">出库</button>
      </div>` : ""}
    </div>`;
  }).join("")}</div>`;
}

function wireBottleActions() {
  const dialog = $("#bottle-dialog");
  const form = $("#bottle-form");
  const confirm = $("#bottle-confirm");
  const cancel = $("#bottle-cancel");
  const fields = $("#move-fields");
  const unit = $("#move-unit");
  const row = $("#move-row");
  const quick = $("#free-slot");
  const preview = $("#move-preview");
  const error = $("#bottle-error");
  const date = $("#departure-date");
  const slots = cabinet.allCabinetSlots();
  const label = cabinet.slotLabel;
  const rowLabel = slot => label(slot).split(" · ").slice(1, -1).join(" · ");
  const findSlot = key => slots.find(s => cabinet.slotKey(s) === key);
  const wineName = w => [w.producer, w.wine_name, w.vintage].filter(Boolean).join(" · ");
  const findWine = code => state.wines.find(w => w.bottles.some(b => b.bottle_code === code));
  let bottle, moving, occupied, target, busy = false;

  function showRow(selected) {
    target = null;
    confirm.disabled = true;
    quick.value = "";
    preview.classList.remove("conflict");
    preview.textContent = "请选择位置，点已占位置可查看酒款。";
    const buttons = slots.filter(s => s.unit === unit.value && rowLabel(s) === row.value).map(s => {
      const key = cabinet.slotKey(s);
      const code = occupied.get(key);
      const current = code === bottle.bottle_code;
      const status = current ? "原位" : code ? "已占" : "空位";
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.state = current ? "current" : code ? "occupied" : "free";
      button.setAttribute("aria-pressed", String(selected === key));
      button.setAttribute("aria-label", `位置${s.position} ${status}`);
      button.innerHTML = `<b>${s.position}</b><small>${status}</small>`;
      button.onclick = () => {
        showRow(key);
        $("#move-positions [aria-pressed=true]").focus({ preventScroll: true });
      };
      if (key === selected) {
        if (code) {
          preview.classList.add("conflict");
          preview.textContent = current ? "这是本瓶原位，请选其他位置。" :
            `位置${s.position} 已由 ${code} · ${wineName(findWine(code))} 占用，请选其他位置。`;
        } else {
          const annotation = bottle.location_text?.match(/\s*·\s*留[给給]\s*[^·\r\n]+$/u)?.[0] || "";
          target = label(s) + annotation;
          quick.value = key;
          preview.textContent = `移至 ${target}。请在实际移动后确认。`;
          confirm.disabled = false;
        }
      }
      return button;
    });
    $("#move-positions").replaceChildren(...buttons);
  }

  function showUnit(slot) {
    if (slot) unit.value = slot.unit;
    const rows = new Set(slots.filter(s => s.unit === unit.value).map(rowLabel));
    row.replaceChildren(...Array.from(rows, name => new Option(name, name)));
    if (slot) row.value = rowLabel(slot);
    showRow();
  }

  function prepareMove() {
    const layout = cabinet.inspectCabinet(state.wines.flatMap(w => w.bottles));
    occupied = layout.occupied;
    quick.replaceChildren(new Option(layout.vacancies.length ? "选择空位，或按层查看" : "暂无空位", ""),
      ...layout.vacancies.map(s => new Option(label(s), cabinet.slotKey(s))));
    showUnit(cabinet.slotFromLocation(bottle.location_text));
  }

  unit.onchange = () => showUnit();
  row.onchange = () => showRow();
  quick.onchange = () => {
    const key = quick.value;
    if (key) showUnit(findSlot(key));
    showRow(key);
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };

  $("#inventory").addEventListener("click", event => {
    const action = event.target.closest("[data-operation]");
    if (!action || busy || dialog.open) return;
    if ($('[data-action="refresh"]').disabled) return toast("请等库存刷新完成后再操作。");
    if (!state.inventoryLoaded) return toast("库存未更新，请先刷新。");
    const code = action.closest("[data-code]").dataset.code;
    const wine = findWine(code);
    bottle = wine?.bottles.find(b => b.bottle_code === code);
    if (bottle?.status !== "in_stock") return toast("请刷新库存后再核对瓶号。");
    moving = action.dataset.operation === "move";
    form.reset();
    fields.hidden = !moving;
    $("#departure-fields").hidden = moving;
    date.disabled = moving;
    date.max = date.value = singaporeDate();
    const title = moving ? "移位" : "出库";
    $("#bottle-heading").textContent = `${title} · ${code}`;
    $("#bottle-wine").textContent = wineName(wine);
    $("#bottle-source").textContent = `当前位置 · ${bottle.location_text || "待记录"}`;
    const plans = upcomingEvents().filter(e => e.wines.some(w => w.bottle_code === code));
    $("#bottle-plan").textContent = plans.map(e => `已安排 ${e.event_date} · ${e.title}`).join(" / ");
    $("#departure-impact").textContent = `确认后本款库存从 ${wine.current_inventory} 瓶减至 ${wine.current_inventory - 1} 瓶。` +
      (cabinet.slotFromLocation(bottle.location_text) ? "原位将自动空出。" : "") + "瓶号和历史记录会保留。";
    error.textContent = "";
    confirm.textContent = `确认${title}`;
    confirm.disabled = false;
    if (moving) prepareMove();
    dialog.showModal();
  });

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || confirm.disabled || (moving && !target)) return;
    const code = bottle.bottle_code;
    const before = findWine(code);
    const payload = { expected_location: bottle.location_text, expected_wine_id: before.id };
    if (moving) Object.assign(payload, { location_text: target, event_date: singaporeDate() });
    else Object.assign(payload, { consumed_at: date.value, departure_reason: $("#departure-reason").value });
    busy = true;
    form.inert = true;
    confirm.disabled = true;
    error.textContent = "";
    const text = confirm.textContent;
    confirm.textContent = "核对中…";
    try {
      let failure;
      try {
        await api(`/api/bottles/${encodeURIComponent(code)}${moving ? "" : "/consume"}`, {
          method: moving ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload), signal: AbortSignal.timeout?.(15000)
        });
      } catch (err) { failure = err; }
      // A lost response may still mean a committed write. Never retry blindly.
      await loadWines();
      const after = findWine(code);
      const current = after?.bottles.find(b => b.bottle_code === code);
      const matches = after?.id === before.id && (moving
        ? current.status === "in_stock" && current.location_text === target
        : current.status === "consumed" && current.released_location_text === bottle.location_text &&
          current.consumed_at === payload.consumed_at &&
          current.location_text === payload.departure_reason + " · " + payload.consumed_at);
      const count = before.current_inventory - (moving ? 0 : 1);
      const layout = cabinet.inspectCabinet(state.wines.flatMap(w => w.bottles));
      const source = cabinet.slotFromLocation(bottle.location_text);
      const released = source && !layout.occupied.has(cabinet.slotKey(source));
      const key = moving && cabinet.slotKey(cabinet.slotFromLocation(target));
      const owner = key && layout.occupied.get(key);
      const accurate = matches && after.current_inventory === count &&
        (!moving || owner === code) &&
        after.bottles.filter(b => b.status === "in_stock").length === count;
      const updated = await Promise.allSettled([renderDashboard(), loadCellarLog()]);
      if (updated.some(r => r.status === "rejected")) {
        $("#refresh-error").textContent = "总览或流转记录未更新，请刷新。";
        $("#refresh-error").hidden = false;
      }
      if (!accurate || failure?.status) {
        if (owner && owner !== code && current?.status === "in_stock" && current.location_text === bottle.location_text) {
          prepareMove();
          showUnit(findSlot(key));
          showRow(key);
          return;
        }
        fields.hidden = $("#departure-fields").hidden = true;
        error.textContent = "库存或位置已变化，无法确认本次操作。请关闭后核对最新记录。";
        return;
      }
      dialog.close();
      const result = moving ? `${code} 已移至 ${target}` : `${code} 已出库，本款剩余 ${count} 瓶`;
      toast(result + (released ? "，原位已空出" : source ? "，原位已有其他酒" : ""));
    } catch {
      fields.hidden = $("#departure-fields").hidden = true;
      error.textContent = "无法核对操作结果，请关闭并刷新库存，勿重复提交。";
    } finally {
      busy = false;
      form.inert = false;
      confirm.textContent = text;
    }
  };
}

const cellarEventLabel = type => ({
  purchased: "购买 / 下单",
  received: "到货 / 入库",
  moved: "位置变更",
  consumed: "开瓶 / 出库",
  voided: "误建更正",
  special_storage: "特殊存放"
}[type] || type);

async function loadCellarLog() {
  state.cellarLog = await api("/api/cellar-log", { cache: "no-store", signal: AbortSignal.timeout?.(15000) });
  renderCellarLog();
}

function renderCellarLog() {
  const query = normalize($("#cellar-log-search").value);
  const type = $("#cellar-log-type").value;
  const rows = state.cellarLog.filter(record => {
    const text = normalize(`${record.producer} ${record.wine_name} ${record.vintage} ${record.bottle_code} ${record.details}`);
    return (!query || text.includes(query)) && (!type || record.event_type === type);
  });
  renderTable($("#cellar-log-table"), [
    { label: "Date", render: r => eventDateLabel(r.event_date) || "-" },
    { label: "Event", render: r => `<span class="log-event log-${escapeHtml(r.event_type)}">${escapeHtml(cellarEventLabel(r.event_type))}</span>` },
    { label: "Producer", key: "producer" },
    { label: "Wine", render: r => `${escapeHtml(r.wine_name || "-")}<br><span class="hint">${escapeHtml(r.vintage || "")}</span>` },
    { label: "Qty", render: r => r.quantity || 1 },
    { label: "Bottle", render: r => r.bottle_code ? `<span class="bottle-code">${escapeHtml(r.bottle_code)}</span>` : '<span class="hint">-</span>' },
    { label: "Details", render: r => `<span class="history-note">${escapeHtml(r.details || "-")}</span>` }
  ], rows);
}

const tastingSourceLabel = source => ({ home: "家里开瓶", external: "外出品饮" }[source] || source || "外出品饮");

async function loadTastingNotes() {
  state.tastingNotes = await api("/api/tasting-notes");
  renderTastingNotes();
  renderWineMap();
  if (state.portfolioTargets.length) renderPortfolioTargets();
}

function renderTastingNotes() {
  const query = normalize($("#tasting-note-search").value);
  const rows = state.tastingNotes.filter(note => {
    const text = normalize(`${note.producer} ${note.wine_name} ${note.vintage} ${note.region} ${note.venue} ${note.notes}`);
    return !query || text.includes(query);
  });
  renderTable($("#tasting-note-table"), [
    { label: "Date", render: r => eventDateLabel(r.tasting_date) || '<span class="hint">此前记录</span>' },
    { label: "Context", render: r => `<span class="log-event log-${escapeHtml(r.source || 'external')}">${escapeHtml(tastingSourceLabel(r.source))}</span>${r.venue ? `<br><span class="hint">${escapeHtml(r.venue)}</span>` : ""}` },
    { label: "Producer", key: "producer" },
    { label: "Wine", render: r => `${escapeHtml(r.wine_name)}<br><span class="hint">${escapeHtml(r.region || "")} ${escapeHtml(r.vintage || "")}</span>` },
    { label: "Rating", render: r => scoreDisplay(r.score) },
    { label: "Tasting Note", render: r => `<span class="history-note">${escapeHtml(r.notes || "-")}</span>` },
    { label: "Again", render: r => escapeHtml(r.would_drink_again || "") || '<span class="hint">-</span>' }
  ], rows);
}

async function loadPortfolioTargets() {
  state.portfolioTargets = await api("/api/portfolio-targets");
  const regionSelect = $("#recommendation-region");
  const selectedRegion = regionSelect.value;
  const regions = [...new Set(state.portfolioTargets.map(target => target.region).filter(Boolean))].sort();
  regionSelect.innerHTML = '<option value="">全部产区</option>' + regions.map(region => `<option value="${escapeHtml(region)}">${escapeHtml(region)}</option>`).join("");
  regionSelect.value = regions.includes(selectedRegion) ? selectedRegion : "";
  renderPortfolioTargets();
}

function targetStatusLabel(status) {
  return { Wishlist: "待尝试", Purchased: "已购买", Tasted: "已喝", Approved: "会回购", Archived: "不再关注" }[status] || status;
}

function tastingYears(target) {
  const producer = normalize(target.producer);
  const name = normalize(target.wine_name);
  const years = state.tastingNotes.filter(note => normalize(note.producer) === producer &&
    normalize(note.wine_name) === name && (!note.color || !target.color || note.color === target.color))
    .map(note => note.vintage || "年份未知");
  return [...new Set(years)].join("、");
}

function targetPriority(target) {
  const role = String(target.role || "");
  if (role.startsWith("High-fit Continuation")) return 0;
  if (role.startsWith("High-fit Discovery")) return 1;
  if (role.startsWith("Focused Discovery")) return 2;
  if (role.startsWith("Focused Benchmark")) return 3;
  return 4;
}

function renderPortfolioTargets() {
  const query = normalize($("#recommendation-search").value);
  const region = $("#recommendation-region").value;
  const color = $("#recommendation-color").value;
  const status = $("#recommendation-status").value;
  const activeTargets = state.portfolioTargets.filter(target => status === "active"
    ? ["Wishlist", "Approved"].includes(target.status) : !status || target.status === status);
  const rows = activeTargets.filter(target => {
    const text = normalize(`${target.producer} ${escapeHtml(target.wine_name)} ${target.region} ${target.country}`);
    return (!query || text.includes(query)) && (!region || target.region === region) && (!color || target.color === color);
  }).sort((a, b) => targetPriority(a) - targetPriority(b) || a.producer.localeCompare(b.producer));
  $("#recommendation-summary").textContent = `共 ${rows.length} 款 · ${new Set(rows.map(t => t.region).filter(Boolean)).size} 个产区`;
  renderTable($("#recommendation-table"), [
    { label: "Producer", key: "producer" },
    { label: "Wine", render: target => `${escapeHtml(target.wine_name)}<br><span class="hint">${escapeHtml(target.region || "")}</span>` },
    { label: "Region", key: "region" },
    { label: "Color", render: target => target.color === "red" ? "红" : target.color === "white" ? "白" : escapeHtml(target.color) },
    { label: "Recommended", render: target => escapeHtml(target.recommended_vintages || "-") },
    { label: "已品年份", render: target => escapeHtml(tastingYears(target) || "-") },
    { label: "建议买入价", render: target => `${money(target.ideal_price_sgd)}-${money(target.max_price_sgd)}` },
    { label: "Role", key: "role" },
    { label: "Status", render: target => `<select class="target-status" data-id="${target.id}">${["Wishlist", "Purchased", "Tasted", "Approved", "Archived"].map(value => `<option value="${value}" ${value === target.status ? "selected" : ""}>${targetStatusLabel(value)}</option>`).join("")}</select>` },
    { label: "Score", render: target => `<input class="target-score" data-id="${target.id}" type="number" min="0" max="10" step="0.5" value="${escapeHtml(target.personal_score ?? "")}" placeholder="-" />` },
    { label: "Notes", render: target => `<textarea class="target-notes" data-id="${target.id}" rows="2" placeholder="品饮笔记">${escapeHtml(target.notes || "")}</textarea>` }
  ], rows);
  $$(".target-status").forEach(input => input.addEventListener("change", () => updatePortfolioTarget(input.dataset.id, { status: input.value }, "状态已更新")));
  $$(".target-score").forEach(input => input.addEventListener("change", () => updatePortfolioTarget(input.dataset.id, { personal_score: input.value === "" ? null : Number.parseFloat(input.value) }, "评分已更新")));
  $$(".target-notes").forEach(input => input.addEventListener("change", () => updatePortfolioTarget(input.dataset.id, { notes: input.value }, "笔记已更新")));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}

async function updatePortfolioTarget(id, payload, message) {
  const target = state.portfolioTargets.find(item => String(item.id) === String(id));
  if (!target) return;
  if ("notes" in payload) payload.expected_notes = target.notes;
  try {
    const updated = await api(`/api/portfolio-targets/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    });
    for (const key of Object.keys(payload)) {
      if (key !== "expected_notes") target[key] = updated[key];
    }
    if ("status" in payload) renderPortfolioTargets();
    toast(message);
  } catch (error) {
    toast(error.message);
  }
}

function normalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
}

const atlasAssets = new Map();

function loadAtlasAsset(url) {
  if (!atlasAssets.has(url)) {
    const loading = new Promise((resolve, reject) => {
      const style = url.endsWith(".css");
      const asset = document.createElement(style ? "link" : "script");
      if (style) {
        asset.rel = "stylesheet";
        asset.href = url;
      } else {
        asset.src = url;
      }
      if (url.startsWith("https://")) {
        asset.crossOrigin = "anonymous";
        asset.integrity = style ? "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" :
          "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
      }
      asset.onload = resolve;
      asset.onerror = () => {
        asset.remove();
        atlasAssets.delete(url);
        reject(new Error("地图组件加载失败，请重试"));
      };
      document.head.append(asset);
    });
    atlasAssets.set(url, loading);
  }
  return atlasAssets.get(url);
}

async function renderWineMap() {
  const visible = () => $("#wine-map").classList.contains("active");
  if (!visible()) return;
  const summary = $("#wine-map-summary");
  const retry = $("#atlas-retry");
  if (typeof WineAtlas === "undefined") {
    summary.textContent = "正在加载地图…";
    retry.hidden = true;
    try {
      const leaflet = "https://unpkg.com/leaflet@1.9.4/dist/leaflet";
      await Promise.all([leaflet + ".css", leaflet + ".js", "/wine-atlas-knowledge.js",
        "/wine-atlas-catalogue.js", "/wine-atlas-research.js", "/wine-atlas-extended.js"].map(loadAtlasAsset));
      await loadAtlasAsset("/wine-atlas-data.js");
      await loadAtlasAsset("/wine-atlas.js");
    } catch (error) {
      summary.textContent = error.message;
      retry.hidden = false;
      retry.onclick = renderWineMap;
      return;
    }
  }
  if (visible()) WineAtlas.render();
}

async function refreshAll() {
  const refresh = $('[data-action="refresh"]');
  if (refresh.disabled) return;
  refresh.disabled = true;
  const error = $("#refresh-error");
  error.hidden = true;
  try {
    const results = await Promise.allSettled([loadLookups(), loadTastingEvents(), renderDashboard(),
      loadWines(), loadCellarLog(), loadTastingNotes(), loadPortfolioTargets()]);
    if ($("#tasting-events")) renderTastingEvents();
    renderInventory();
    const labels = ["筛选条件", "近期酒局", "总览", "库存", "流转", "品饮", "推荐"];
    const failed = labels.filter((_, i) => results[i].status === "rejected");
    if (failed.length) {
      error.textContent = failed.join("、") + "未能更新，请刷新后再核对。";
      error.hidden = false;
    }
  } finally {
    refresh.disabled = false;
  }
}

const activeResearch = new Set();

function researchLabel(wine) {
  const job = wine.research;
  if (!job) return "";
  if (job.status === "done") {
    const links = job.sources.filter(s => /^https:\/\//i.test(s)).map((s, i) =>
      `<a href="${escapeHtml(s)}" target="_blank" rel="noopener noreferrer">来源 ${i + 1}</a>`).join("");
    return `<span class="wine-research">AI 查证 · ${escapeHtml(job.checked_on)} ${links}<br>适饮和侍酒建议为估计。${escapeHtml(job.message || "")}</span>`;
  }
  if (job.status === "pending" || activeResearch.has(wine.id)) return '<span class="wine-research">正在查证酒款…</span>';
  return `<span class="wine-research">${escapeHtml(job.message || "酒款资料待补充")}
    <button type="button" data-research="${Number(wine.id)}">重新查证</button></span>`;
}

async function researchWine(id, message) {
  if (activeResearch.has(id)) return;
  activeResearch.add(id);
  if (message) message.textContent = "正在后台查证酒款，可以关闭此窗口。";
  let result;
  try {
    const reply = await api(`/api/ai/research/${id}`, { method: "POST", signal: AbortSignal.timeout?.(65000) });
    result = reply.status === "done" ? "已查证，详情及来源见库存。" : "已提交查证，请稍后刷新。";
  } catch (err) {
    result = (err.status ? err.message : "暂时无法完成查证。") + " 库存已保留，可稍后重试。";
  } finally {
    activeResearch.delete(id);
  }
  if (message) message.textContent = result;
  if (!message?.isConnected || !$("#intake-dialog").open) toast(result);
  await Promise.allSettled([loadWines(), renderDashboard()]);
}

function wireEvents() {
  $("#inventory").addEventListener("click", event => {
    const button = event.target.closest("[data-research]");
    if (!button) return;
    button.disabled = true;
    button.textContent = "正在查证…";
    void researchWine(Number(button.dataset.research));
  });
  wireBottleActions();
  const intake = $("#open-intake");
  let openIntake;
  intake.onclick = async () => {
    if ($('[data-action="refresh"]').disabled) return toast("请等库存刷新完成后再操作。");
    intake.disabled = true;
    try {
      const module = await import("/intake.mjs");
      openIntake ??= module.setupIntake({ state, api, loadWines, renderDashboard, loadCellarLog, singaporeDate, researchWine });
      await openIntake();
    } catch {
      toast("无法读取最新库存，请刷新后再试。");
    } finally {
      intake.disabled = false;
    }
  };
  $$(".tab").forEach(tab => tab.addEventListener("click", () => {
    $$(".tab").forEach(t => t.classList.remove("active"));
    $$(".view").forEach(v => v.classList.remove("active"));
    tab.classList.add("active");
    $(`#${tab.dataset.view}`).classList.add("active");
    if (tab.dataset.view === "wine-map") {
      setTimeout(() => {
        renderWineMap();
      }, 0);
    }
  }));
  $('[data-action="refresh"]').addEventListener("click", refreshAll);
  $("#inventory-search").addEventListener("input", renderInventory);
  $("#filter-cabinet").addEventListener("change", renderInventory);
  $("#filter-color").addEventListener("change", renderInventory);
  $("#filter-category").addEventListener("change", renderInventory);
  $("#filter-tasting-event").addEventListener("change", renderInventory);
  $("#inventory-sort").addEventListener("change", renderInventory);
  $("#cellar-log-search").addEventListener("input", renderCellarLog);
  $("#cellar-log-type").addEventListener("change", renderCellarLog);
  $("#tasting-note-search").addEventListener("input", renderTastingNotes);
  $("#recommendation-search").addEventListener("input", renderPortfolioTargets);
  $("#recommendation-status").addEventListener("change", renderPortfolioTargets);
  $("#recommendation-region").addEventListener("change", renderPortfolioTargets);
  $("#recommendation-color").addEventListener("change", renderPortfolioTargets);

}

async function boot() {
  try {
    cabinet = await import("/cabinet.mjs");
    wireEvents();
    await refreshAll();
  } catch (error) {
    $("#refresh-error").hidden = false;
    $("#refresh-error").textContent = "初始化失败，请重新加载页面。";
    console.error(error);
  }
}

boot();
