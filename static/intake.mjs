import { inspectCabinet, slotKey, slotLabel, slotFromLocation } from "./cabinet.mjs";

export function setupIntake({ state, api, loadWines, renderDashboard, loadCellarLog, singaporeDate }) {
  const el = name => document.getElementById("intake-" + name);
  const dialog = el("dialog");
  const form = el("form");
  const wineSelect = el("wine");
  const submit = el("submit");
  const error = el("error");
  const allow = el("allow");
  const list = el("slots");
  const wineTitle = wine => `${wine.producer} · ${wine.wine_name} · ${wine.vintage ?? "NV"}`;
  let busy = false;
  let step, batch, selected, key, before;

  function show(next) {
    step = next;
    for (const name of ["info", "place", "receipt"]) el(name).hidden = name !== next;
    el("title").textContent = { info: "酒款入库", place: "选择空位", receipt: "入库结果" }[next];
    el("back").hidden = next !== "place";
    el("cancel").textContent = next === "receipt" ? "完成" : "取消";
    submit.hidden = next === "receipt";
    submit.disabled = next !== "info";
    submit.textContent = next === "info" ? "下一步 · 选空位" : "确认入库";
    error.textContent = "";
    dialog.scrollTop = 0;
  }

  function listWines() {
    const current = wineSelect.value;
    wineSelect.replaceChildren(new Option("新增酒款", ""));
    const group = document.createElement("optgroup");
    group.label = "已有酒款补库";
    for (const w of state.wines) {
      group.append(new Option(`${wineTitle(w)} · 在库 ${w.current_inventory} 瓶`, w.id));
    }
    wineSelect.append(group);
    if (state.wines.some(w => String(w.id) === current)) wineSelect.value = current;
    wineSelect.onchange();
  }

  wineSelect.onchange = () => {
    error.textContent = "";
    el("new").hidden = !!wineSelect.value;
    for (const field of el("new").querySelectorAll("input, select, textarea")) field.disabled = !!wineSelect.value;
    el("nv").onchange();
  };
  el("nv").onchange = () => { el("vintage").disabled = !!wineSelect.value || el("nv").checked; };

  function readWine() {
    if (wineSelect.value) {
      const wine = state.wines.find(w => String(w.id) === wineSelect.value);
      if (!wine || wine.on_order_inventory) {
        error.textContent = "此酒款有在途订单，请先核对原订单，避免重复入库。";
        return;
      }
      return { wine_id: wine.id, producer: wine.producer, wine_name: wine.wine_name, vintage: wine.vintage,
        expected_inventory: wine.current_inventory };
    }
    const wine = { producer: el("producer").value.trim(), wine_name: el("name").value.trim(),
      vintage: el("nv").checked ? null : el("vintage").valueAsNumber, color: el("color").value,
      country: el("country").value.trim(), region: el("region").value.trim(), notes: el("notes").value.trim() };
    if (!wine.producer || !wine.wine_name) {
      error.textContent = "请填写生产者和酒款名称。";
      return;
    }
    const normal = text => text.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
    const match = state.wines.find(w => normal(wineTitle(w)) === normal(wineTitle(wine)));
    if (match) {
      wineSelect.value = String(match.id);
      wineSelect.onchange();
      error.textContent = "已有同款同年份记录，已选中该酒款。请核对后继续补库，原有资料不变。";
      return;
    }
    return wine;
  }

  function updateSelection() {
    const remaining = batch.quantity - selected.length;
    el("progress").textContent = `已选 ${selected.length} / ${batch.quantity} 个位置`;
    el("selected").replaceChildren(...selected.map((location, i) => {
      const line = document.createElement("li");
      line.textContent = `第 ${i + 1} 瓶 · ${location}`;
      return line;
    }));
    el("pending").hidden = !remaining;
    el("pending").querySelector("span").textContent = `剩余 ${remaining} 瓶先入库，位置待记录`;
    for (const button of list.querySelectorAll("button")) {
      const index = selected.indexOf(button.value);
      button.setAttribute("aria-pressed", String(index >= 0));
      button.disabled = index < 0 && !remaining;
      button.querySelector("b").textContent = index < 0 ? "＋" : `第 ${index + 1} 瓶`;
    }
    submit.disabled = remaining > 0 && !allow.checked;
    submit.textContent = `确认入库 ${batch.quantity} 瓶`;
  }

  function showPlaces() {
    const { vacancies, issues } = inspectCabinet(state.wines.flatMap(w => w.bottles));
    if (issues.length || !document.getElementById("inventory-problems").hidden) {
      show("info");
      error.textContent = "库存或位置有冲突，请核对后再入库。";
      submit.disabled = true;
      return;
    }
    show("place");
    el("summary").textContent = `${wineTitle(batch)} · ${batch.event_date} · ${batch.quantity} 瓶`;
    allow.checked = false;
    const free = vacancies.map(slotLabel);
    selected = selected.filter(location => free.includes(location)).slice(0, batch.quantity);
    list.replaceChildren();
    let lastUnit;
    for (const slot of vacancies) {
      if (lastUnit !== slot.unit) {
        lastUnit = slot.unit;
        const title = document.createElement("h3");
        title.textContent = slot.unit;
        list.append(title);
      }
      const button = document.createElement("button");
      button.type = "button";
      button.value = slotLabel(slot);
      button.textContent = button.value.slice(slot.unit.length + 3);
      button.append(document.createElement("b"));
      button.onclick = () => {
        const index = selected.indexOf(button.value);
        if (index < 0) selected.push(button.value);
        else selected.splice(index, 1);
        allow.checked = false;
        updateSelection();
      };
      list.append(button);
    }
    if (!vacancies.length) list.textContent = "暂无空位，可先登记库存，放好后再移位。";
    list.scrollTop = 0;
    updateSelection();
  }

  async function save() {
    const payload = { ...batch, locations: selected, allow_unassigned: allow.checked };
    let receipt, failure;
    try {
      receipt = await api("/api/intakes", { method: "POST", signal: AbortSignal.timeout?.(15000),
        headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(payload) });
    } catch (err) {
      failure = err;
      // Recover a committed receipt even when the response was lost. Never resubmit on timeout.
      receipt = await api("/api/intakes/" + key, { cache: "no-store", signal: AbortSignal.timeout?.(15000) })
        .catch(() => null);
    }
    await loadWines();
    const refreshed = await Promise.allSettled([renderDashboard(), loadCellarLog()]);
    if (refreshed.some(r => r.status === "rejected")) {
      const warning = document.getElementById("refresh-error");
      warning.textContent = "总览或流转记录未更新，请刷新。";
      warning.hidden = false;
    }
    if (!receipt && failure?.status === 409) {
      const layout = inspectCabinet(state.wines.flatMap(w => w.bottles));
      const taken = selected.find(location => layout.occupied.has(slotKey(slotFromLocation(location))));
      if (taken) {
        showPlaces();
        const code = layout.occupied.get(slotKey(slotFromLocation(taken)));
        error.textContent = `${taken} 已被 ${code} 占用。本批未入库，请重新选位。`;
      } else {
        show("info");
        listWines();
        error.textContent = "酒款或库存有变动，本批未入库。请重新核对后再继续。";
      }
      return;
    }
    if (!receipt && failure?.status === 400) {
      show("info");
      error.textContent = "未入库。请检查酒款、数量和日期。";
      return;
    }
    const wine = state.wines.find(w => w.id === receipt?.wine_id);
    const byCode = new Map(wine?.bottles.map(b => [b.bottle_code, b]));
    const bottles = receipt?.codes.map(code => byCode.get(code));
    if (!wine || wine.current_inventory !== before + batch.quantity || bottles.length !== batch.quantity ||
        new Set(receipt.codes).size !== batch.quantity ||
        bottles.some((b, i) => b?.status !== "in_stock" || b.location_text !== (selected[i] ?? null)) ||
        wine.bottles.filter(b => b.status === "in_stock").length !== wine.current_inventory) {
      throw new Error("Unverified intake");
    }
    show("receipt");
    el("title").textContent = `已入库 ${batch.quantity} 瓶`;
    const summary = document.createElement("strong");
    summary.textContent = `${wineTitle(wine)} · 现有 ${wine.current_inventory} 瓶`;
    el("receipt").replaceChildren(summary);
    for (const bottle of bottles) {
      const line = document.createElement("p");
      line.textContent = `${bottle.bottle_code} · ${bottle.location_text || "位置待记录"}`;
      el("receipt").append(line);
    }
  }

  allow.onchange = updateSelection;
  el("back").onclick = () => show("info");
  el("cancel").onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || submit.disabled) return;
    if (step === "info") {
      const wine = readWine();
      if (!wine) return;
      batch = { ...wine, quantity: el("quantity").valueAsNumber, event_date: el("date").value };
      before = wine.expected_inventory || 0;
      showPlaces();
      return;
    }
    if (step !== "place") return;
    busy = form.inert = true;
    submit.textContent = "核对中…";
    try { await save(); }
    catch {
      show("receipt");
      error.textContent = "未能核实入库结果，请刷新后查看库存和流转记录，勿重复提交。";
    } finally {
      busy = form.inert = false;
    }
  };

  return async () => {
    await loadWines();
    form.reset();
    key = crypto.randomUUID();
    selected = [];
    el("date").max = el("date").value = singaporeDate();
    el("vintage").max = el("date").value.slice(0, 4);
    el("new").querySelector("details").open = false;
    wineSelect.value = "";
    listWines();
    el("receipt").replaceChildren();
    show("info");
    dialog.showModal();
  };
}
