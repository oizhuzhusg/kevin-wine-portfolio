const WineAtlas = (() => {
  const D = WineAtlasData;
  const m = {map:null, groups:null, country:"", region:"", village:"", features:{wineries:[],vineyards:[]},
    request:0, controller:null, timer:null, searchRequest:0, searchController:null, searchTimer:null,
    queryKey:"", loading:false, error:false, results:[], selection:null, base:null, baseRequest:0,
    featureVersion:0, featureDrawKey:"", navigationKey:""};
  const el = id => document.getElementById(id);
  const h = value => escapeHtml(value ?? "");
  const label = {grand:"特级园",premier:"一级园",village:"村级",unknown:"等级未核实"};
  const colors = {grand:"#962f4b",premier:"#ba8726",village:"#668272",unknown:"#92989d"};
  const checked = id => el(id).checked;
  const link = (url,title) => D.safeUrl(url) ? `<a href="${h(D.safeUrl(url))}" target="_blank" rel="noopener noreferrer">${h(title)}</a>` : "";
  const osmLink = feature => /^(node|way|relation)\/\d+$/.test(feature.id || "") ? link(`https://www.openstreetmap.org/${feature.id}`,"OpenStreetMap 原始记录") : "";
  function icon(text,type) {
    return L.divIcon({className:"atlas-icon",html:`<span class="atlas-marker ${type}">${h(text)}</span>`,iconSize:[132,28],iconAnchor:[66,14]});
  }
  function personalRecords() {
    const records = new Map();
    for (const wine of state.wines) {
      const key = D.producerKey(wine.producer);
      if (!key) continue;
      if (!records.has(key)) records.set(key,{name:wine.producer,wines:[],notes:[]});
      records.get(key).wines.push(wine);
    }
    for (const note of state.tastingNotes) {
      const key = D.producerKey(note.producer);
      if (!key) continue;
      if (!records.has(key)) records.set(key,{name:note.producer,wines:[],notes:[]});
      records.get(key).notes.push(note);
    }
    return records;
  }
  function personalFor(name) { return personalRecords().get(D.producerKey(name)); }
  function producerGuide(name) { return D.producers.find(p => D.producerKey(p.name) === D.producerKey(name) || p.aliases.some(a => D.producerKey(a) === D.producerKey(name))); }
  function sources(guide) {
    return `<div class="atlas-sources">${guide.sources.map(([title,url]) => link(url,title)).join("")}<small>资料核对 ${D.date}</small></div>`;
  }
  function introduction(guide,fallback,profile) {
    const article=profile?D.articleFor(profile):guide&&WineAtlasKnowledge.articles[guide.name];
    if(!article)return `<p>${h(guide?.text||fallback)}</p>`;
    return `<section class="atlas-guide">${[['位置与邻园','location'],['风格参考','style'],['从哪里开始','explore']].map(([title,key])=>`<h4>${title}</h4><p>${h(article[key])}</p>`).join('')}${sources(article)}</section>`;
  }
  function selectedParcelId() { return m.selection?.kind==='vineyard'?m.selection.id:m.selection?.from?.id; }
  function catalogueIntroduction(item) {
    const profiles=D.catalogueFor(item);
    const p=profiles.find(p=>p.name===item.profileName)||profiles[0];
    if(!p)return '';
    const names=profiles.length>1?`<label for="atlas-legal-name">这一范围的法定名称</label><select id="atlas-legal-name">${profiles.map(q=>`<option value="${h(q.name)}" ${q.name===p.name?'selected':''}>${h(q.name)}</option>`).join('')}</select>`:'';
    const near=p.nearby.map(q=>`<li><button type="button" class="map-detail-link" data-atlas-neighbour="${h(q.name)}">${h(q.name)}</button><small>${q.distanceM<10?'边界接近（约10米精度）':`边界间距约 ${q.distanceM} 米`}</small></li>`).join('');
    const article=D.articleFor(p);
    return `${names}<section class="atlas-geography"><h4>地块档案</h4><p>[事实] ${h(p.name)}，${label[p.grade]}。${p.appellation?'所属法定产区：'+h(p.appellation)+'。':''}</p>${p.sharedNames.length?`<details><summary>共用部分划定范围的名称（${p.sharedNames.length}）</summary><p>${h(p.sharedNames.join('；'))}</p><p class="hint">[资料限制] 源数据存在共用或重叠范围；不是独立地块之间的持有界线。</p></details>`:''}<h4>附近的命名地块</h4>${near?`<ul class="atlas-neighbours">${near}</ul>`:'<p>[资料限制] 当前收录范围内，未找到符合距离与不重叠条件的邻近名称。</p>'}<p class="hint">[地图计算] 按公开边界间的最短距离估算，不是步行距离或坡向判断；排除共用及重叠名称，只展示最近三个。</p></section>${article?introduction(null,'',p):`<section class="atlas-guide"><h4>风格参考</h4><p>[资料限制] 尚无经过核对的地块专属风格资料；不把所属村庄的普遍印象当作这个园的结论。</p><h4>土壤与酿造</h4><p>[资料限制] 土壤、坡向及生产商具体做法仍待核实，公开边界本身不能说明这些内容。</p></section>`}`;
  }
  function bindCatalogue(box,item) {
    const select=box.querySelector('#atlas-legal-name');
    if(select)select.onchange=()=>showDetails({...item,profileName:select.value});
    box.querySelectorAll('[data-atlas-neighbour]').forEach(b=>b.onclick=()=>{
      const p=D.catalogue.find(p=>p.name===b.dataset.atlasNeighbour);
      if(p)selectResult(D.profileFeature(p));
    });
  }
  function refreshSelection() {
    m.groups?.vineyards.eachLayer(layer=>{
      const selected=layer.atlasId===selectedParcelId();
      layer.setStyle({...layer.atlasStyle,...(selected?{weight:3,fillOpacity:0.43}:{})});
      layer.eachLayer(path=>{
        const node=path.getElement?.();
        if(node)node.classList.toggle('atlas-parcel-selected',selected);
      });
    });
  }
  function personalHtml(record) {
    if (!record || !checked('atlas-personal-layer')) return "";
    const count = record.wines.reduce((n,w) => n + Number(w.current_inventory || 0),0);
    const scores = record.notes.filter(n => n.score != null);
    const held=record.wines.filter(w=>Number(w.current_inventory)>0||Number(w.on_order_inventory)>0);
    const wanted=record.wines.filter(w=>Number(w.target_inventory||0)>Number(w.current_inventory||0)+Number(w.on_order_inventory||0));
    return `<section class="atlas-personal"><h4>我的记录</h4><p>[事实] 在库 ${count} 瓶 · 品鉴 ${record.notes.length} 次${scores.length ? ` · 个人均分 ${(scores.reduce((n,s)=>n+Number(s.score),0)/scores.length).toFixed(1)}/10`:""}</p>${held.length?`<h5>在库与待到货</h5>${held.map(w=>`<div class="map-wine-row"><strong>${h(w.producer)} · ${h(w.wine_name)} ${h(w.vintage)}</strong><span>在库 ${Number(w.current_inventory||0)}${Number(w.on_order_inventory)>0?` · 待到货 ${Number(w.on_order_inventory)}`:''}</span></div>`).join("")}`:""}${wanted.length?`<h5>待补充</h5>${wanted.map(w=>`<div class="map-wine-row"><strong>${h(w.producer)} · ${h(w.wine_name)} ${h(w.vintage)}</strong><span>目标 ${Number(w.target_inventory||0)} · 尚差 ${Number(w.target_inventory||0)-Number(w.current_inventory||0)-Number(w.on_order_inventory||0)} 瓶</span></div>`).join("")}`:""}${[...record.notes].sort((a,b)=>String(b.tasting_date).localeCompare(String(a.tasting_date))).map(n=>`<details class="atlas-note"><summary>${h(n.tasting_date)} · ${h(n.producer)} · ${h(n.wine_name)} ${h(n.vintage)} <strong>${h(n.score??"未评分")}${n.score!=null?'/10':''}</strong></summary><p>${h(n.notes||'暂无文字记录')}</p></details>`).join("")}<div class="atlas-record-actions"><button type="button" id="atlas-inventory">查看库存</button><button type="button" id="atlas-tastings">查看品鉴</button>${wanted.length?'<button type="button" id="atlas-recommendations">查看待购</button>':''}</div></section>`;
  }
  function recordActions(query) {
    if(el('atlas-inventory'))el('atlas-inventory').onclick=()=>{el('inventory-search').value=query;document.querySelector('[data-view="inventory"]').click();};
    if(el('atlas-tastings'))el('atlas-tastings').onclick=()=>{el('tasting-note-search').value=query;document.querySelector('[data-view="tasting-notes"]').click();};
    if(el('atlas-recommendations'))el('atlas-recommendations').onclick=()=>{el('recommendation-search').value=query;document.querySelector('[data-view="recommendations"]').click();};
  }
  function regionRecords(region) {
    const profile=D.regionProfiles[region.id];
    const aliases=[region.name,region.zh,...(profile?.aliases||[])].map(D.normalize);
    const hasRegion=wine=>aliases.some(alias=>alias&&D.normalize([wine.region,wine.appellation,wine.vineyard_or_climat].filter(Boolean).join(' ')).includes(alias));
    const wines=state.wines.filter(hasRegion);
    const wineIds=new Set(wines.map(w=>String(w.id)));
    return {wines,notes:state.tastingNotes.filter(n=>wineIds.has(String(n.wine_id))||hasRegion(n))};
  }
  function regionCard(region) {
    if(!region)return '';
    const profile=D.regionProfiles[region.id];
    if(!profile)return '';
    const record=regionRecords(region);
    const held=record.wines.reduce((sum,w)=>sum+Number(w.current_inventory||0)+Number(w.on_order_inventory||0),0);
    const wanted=record.wines.filter(w=>Number(w.target_inventory||0)>Number(w.current_inventory||0)+Number(w.on_order_inventory||0)).length;
    return `<section class="atlas-region-card"><p class="atlas-eyebrow">产区导览</p><h3>${h(region.zh)}</h3><p class="map-subtitle">${h(region.name)}</p><dl class="atlas-facts"><dt>核心品种</dt><dd>${h(profile.grapes)}</dd><dt>可先关注</dt><dd>${h(profile.producers)}</dd></dl><p>${h(profile.fact)}</p><p>${h(profile.style)}</p><p>${h(profile.fit)}</p><div class="atlas-region-personal"><strong>与我的酒窖</strong><span>[事实] 相关在库/待到货 ${held} 瓶 · 品鉴 ${record.notes.length} 次${wanted?` · 待补充 ${wanted} 款`:''}</span></div><div class="atlas-record-actions"><button type="button" id="atlas-region-inventory">查看相关库存</button><button type="button" id="atlas-region-tastings">查看相关品鉴</button>${wanted?'<button type="button" id="atlas-region-recommendations">查看待购</button>':''}</div><div class="atlas-sources">${link(profile.source,'产区资料来源')}</div></section>`;
  }
  function regionActions(region) {
    const query=region.name;
    if(el('atlas-region-inventory'))el('atlas-region-inventory').onclick=()=>{el('inventory-search').value=query;document.querySelector('[data-view="inventory"]').click();};
    if(el('atlas-region-tastings'))el('atlas-region-tastings').onclick=()=>{el('tasting-note-search').value=query;document.querySelector('[data-view="tasting-notes"]').click();};
    if(el('atlas-region-recommendations'))el('atlas-region-recommendations').onclick=()=>{el('recommendation-search').value=query;document.querySelector('[data-view="recommendations"]').click();};
  }
  function areaDescription(item) {
    const places=(item.villages||[]).map(id=>D.villages.find(v=>v.id===id)?.name).filter(Boolean);
    const names=item.appellations||[item.name];
    return `[事实] ${places.length?places.join(' / ')+' 的':''}${label[D.gradeFor(item)]}公开划定范围。${names.length>1?'这一范围在源数据中列有多个合法名称，地图未推断其内部界线。':''}`;
  }
  function showDetails(item) {
    if(item?.kind==='vineyard'){
      const profiles=D.catalogueFor(item),p=profiles.find(p=>p.name===item.profileName)||profiles[0];
      if(p)item={...item,profileName:p.name,appellations:[p.name],displayName:p.shortName,villages:D.profileFeature(p).villages};
    }
    m.selection = item;
    refreshSelection();
    const box = el("wine-map-details");
    if (!item) {
      const country=D.countries.find(c=>c.id===m.country),region=D.regions.find(r=>r.id===m.region);
      const choices=m.region==="burgundy"?D.villages.map(v=>({...v,kind:"village"})):m.country?D.regions.filter(r=>r.country===m.country).map(r=>({...r,kind:"region"})):D.countries.map(c=>({...c,kind:"country"}));
      box.innerHTML = `${regionCard(region)||`<h3>${h(region?.zh||country?.zh||"世界葡萄酒地图")}</h3><p class="map-subtitle">${h(region?.name||country?.name||"公开酒庄与命名地块")}</p>`}<div class="atlas-village-list">${choices.map(v=>`<button type="button" data-atlas-place="${v.id}" data-kind="${v.kind}"><strong>${h(v.name)}</strong><span>${v.zh}</span></button>`).join("")}</div><p class="hint">[资料限制] 公开数据覆盖不完整；导航中心不是酒庄地址或产区边界。</p>`;
      box.querySelectorAll("[data-atlas-place]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.kind,b.dataset.atlasPlace)));
      if(region)regionActions(region);
      if(m.region==='burgundy'){
        const profiles=D.catalogue.filter(p=>!m.village||D.profileFeature(p).villages.includes(m.village));
        box.insertAdjacentHTML('beforeend',`<details class="atlas-directory"><summary>地块档案（${profiles.length}）</summary><div class="atlas-village-list">${profiles.map(p=>`<button type="button" data-atlas-profile="${h(p.name)}"><strong>${h(p.name)}</strong><span>${D.articleFor(p)?'有来源的详细介绍':'边界与邻近地块档案'}</span></button>`).join('')}</div></details>`);
        box.querySelectorAll('[data-atlas-profile]').forEach(b=>b.onclick=()=>selectResult(D.profileFeature(D.catalogue.find(p=>p.name===b.dataset.atlasProfile))));
      }
      return;
    }
    let record;
    if (item.kind === "vineyard") {
      const g = D.guideFor(item), grade = D.gradeFor(item);
      const relations = D.relationsFor(item);
      const official = item.source === "INAO / IGN";
      const boundaryNote = official ? "[资料限制] INAO 公开划定数据，经 IGN 发布，仅供信息参考，不是酒庄持有分界。斜线并列名称表示源数据允许的多个产区名称，不推断其内部划分。" : "[资料限制] 边界来自 Open Wine Map / OSM，不是法定地籍或酒庄持有分界。";
      record=D.personalForSite(item,state.wines,state.tastingNotes);
      box.innerHTML = `<p class="atlas-eyebrow">葡萄园地块 · ${label[grade]}</p><h3>${h(item.displayName||D.cleanName(item.name))}</h3>${introduction(g,official?areaDescription(item):"[事实] 这是公开地图收录的命名地块。土壤、坡向和生产商持有情况尚未核实。")}${official?`<dl class="atlas-facts"><dt>村庄</dt><dd>${h((item.villages||[]).map(id=>D.villages.find(v=>v.id===id)?.name).join(' / '))}</dd><dt>数据核对</dt><dd>${D.date}</dd></dl>`:''}${relations.length ? `<h4>有资料支持的酒款关联</h4>${relations.map((r,i)=>`<div class="atlas-producer-row"><button type="button" data-atlas-relation="${i}">${h(r.producer)}</button><small>${h(r.type)} · ${link(r.url,'来源')}</small></div>`).join("")}<p class="hint">部分已核实条目，不是土地持有人名册。</p>`:"<p class=\"hint\">酒款关联：待补充核实资料</p>"}${personalHtml(record)}${g&&!WineAtlasKnowledge.articles[g.name]?sources(g):""}<div class="atlas-sources">${official?link(item.sourceUrl,"INAO 公开边界数据"):osmLink(item)}</div><p class="hint">${h(boundaryNote)}</p>`;
      if(official&&D.catalogueFor(item).length){
        const old=box.querySelector('.atlas-guide');
        if(old)old.remove();
        else box.querySelector('h3 + p')?.remove();
        box.querySelector('h3').insertAdjacentHTML('afterend',catalogueIntroduction(item));
        bindCatalogue(box,item);
      }
      box.querySelectorAll('[data-atlas-relation]').forEach(b=>b.onclick=()=>showDetails({kind:'producer-guide',name:relations[Number(b.dataset.atlasRelation)].producer,from:item}));
      recordActions(D.cleanName((item.appellations||[item.name])[0]));
    } else if (item.kind === "guide") {
      const g = item.guide;
      box.innerHTML = `<p class="atlas-eyebrow">地块资料 · ${label[g.grade]}</p><h3>${h(g.name)}</h3>${introduction(g)}${!WineAtlasKnowledge.articles[g.name]?sources(g):''}<button type="button" id="atlas-find-boundary" class="map-detail-link">查找公开边界</button>`;
      el("atlas-find-boundary").onclick=()=>{navigate("village",g.village);el("wine-map-search").value=g.name;search();};
    } else {
      const name = item.name;
      record = personalFor(name);
      const guide = producerGuide(name);
      box.innerHTML = `${item.from?'<button type="button" id="atlas-back-parcel">返回地块</button>':''}<p class="atlas-eyebrow">${item.kind === "personal" ? "个人记录 · 未绑定地图坐标" : item.kind==='producer-guide'?'生产商资料 · 酒款关联':'酒庄 / 酿造地点 · OSM 点位'}</p><h3>${h(name)}</h3>${guide?`<p>${h(guide.text)}</p><div class="atlas-sources">${link(guide.source,"酒庄官方资料")}<small>资料核对 ${D.date}</small></div>`:"<p class=\"hint\">酒庄介绍：待核实</p>"}<p class="hint">[资料限制] 酒庄地址不代表其葡萄园位置或持有范围。</p><div class="atlas-sources">${osmLink(item)}${link(item.website,"公开记录中的官方网站")}</div>${personalHtml(record)}`;
      if(el('atlas-back-parcel'))el('atlas-back-parcel').onclick=()=>showDetails(item.from);
      recordActions(record?.name||name);
    }
  }
  function updateControls() {
    el("wine-map-country").value=m.country;
    const regions=D.regions.filter(r=>r.country===m.country);
    el("wine-map-region").innerHTML='<option value="">全部产区</option>'+regions.map(r=>`<option value="${r.id}">${r.zh} · ${h(r.name)}</option>`).join("");
    el("wine-map-region").value=m.region;
    el("wine-map-region").disabled=!regions.length;
    el("wine-map-village").disabled=m.region!=="burgundy";
    el("wine-map-village").value=m.village;
    const c=D.countries.find(c=>c.id===m.country),r=D.regions.find(r=>r.id===m.region),v=D.villages.find(v=>v.id===m.village);
    el("atlas-breadcrumb").textContent=["世界",c?.zh,r?.zh,v?.name].filter(Boolean).join(" / ");
  }
  function cancelArea(clear=false) {
    clearTimeout(m.timer);m.request++;m.controller?.abort();m.controller=null;m.loading=false;m.error=false;m.queryKey="";
    if(clear){m.features={wineries:[],vineyards:[]};m.featureVersion++;m.featureDrawKey="";drawFeatures();}
  }
  function clearSearch() {
    clearTimeout(m.searchTimer);m.searchRequest++;m.searchController?.abort();m.results=[];
    el("wine-map-search").value="";el("atlas-results").innerHTML="";
  }
  function navigate(kind,id) {
    clearSearch();cancelArea(true);
    let dest;
    if(kind==="country") { m.country=id;m.region="";m.village="";dest=D.countries.find(c=>c.id===id); }
    if(kind==="region") { dest=D.regions.find(r=>r.id===id);m.region=id;m.village="";if(dest)m.country=dest.country;else dest=D.countries.find(c=>c.id===m.country); }
    if(kind==="village") { dest=D.villages.find(v=>v.id===id);m.village=id;if(dest){m.country=dest.country;m.region=dest.region;} }
    updateControls();showDetails(null);
    m.map.stop();
    m.map.setView(dest?(dest.viewCenter||[dest.lat,dest.lng]):[25,8],dest?.zoom|| (dest?5:2),{animate:false});
    drawNavigation();schedule();
  }
  function drawNavigation(force=false) {
    const zoom=m.map.getZoom(),band=zoom<4?'world':zoom<10?'region':'village';
    const key=`${band}|${m.country}`;
    if(!force&&key===m.navigationKey)return;
    m.navigationKey=key;
    const group=m.groups.nav;group.clearLayers();
    if(zoom<4) for(const c of D.countries) L.marker([c.lat,c.lng],{icon:icon(c.zh,"country"),title:c.name}).on("click",()=>navigate("country",c.id)).addTo(group);
    if(zoom>=4 && zoom<10) for(const r of D.regions.filter(r=>!m.country||r.country===m.country)) L.marker([r.lat,r.lng],{icon:icon(r.zh,"region"),title:r.name}).on("click",()=>navigate("region",r.id)).addTo(group);
    if(zoom>=10 && (!m.country||m.country==="FR")) for(const v of D.villages) L.marker([v.lat,v.lng],{icon:icon(v.name,"village"),title:v.zh}).on("click",()=>navigate("village",v.id)).addTo(group);
  }
  function summary() {
    let text;
    if(m.loading) text="公开地图数据加载中…";
    else if(m.error) text="公开地图加载失败";
    else if(!m.country) text="15 个国家 · 公开数据覆盖不完整";
    else if(m.map.getZoom()<11) text="区域概览 · 酒庄层尚未加载";
    else {
      const personal=personalRecords();
      const w=checked("wine-map-all-wineries")?m.features.wineries.filter(w=>!checked("atlas-personal-only")||personal.has(D.producerKey(w.name))).length:0;
      const allBoundaries=m.map.getZoom()>=15;
      const v=m.map.getZoom()>=14&&checked("wine-map-vineyards")?m.features.vineyards.filter(site=>allBoundaries||D.gradeFor(site)==='grand'||site.id===selectedParcelId()).length:0;
      text=`当前视野 ${w} 家酒庄 · ${v} 块地块${m.map.getZoom()>=14&&!allBoundaries?'（特级园优先；继续放大查看全部）':''}${m.features.truncated?" · 结果已截断，请缩小范围":""}`;
    }
    el("wine-map-summary").textContent=text;
    el("atlas-retry").hidden=!m.error;
  }
  function featureDrawKey() {
    const zoom=m.map.getZoom();
    const boundaryBand=zoom<14?'none':zoom<15?'grand':'all';
    const stateVersion=`${state.wines.length}:${state.tastingNotes.length}:${state.wines.reduce((sum,w)=>sum+Number(w.current_inventory||0)+Number(w.on_order_inventory||0),0)}`;
    return [m.featureVersion,boundaryBand,zoom>=11,checked('wine-map-all-wineries'),checked('wine-map-vineyards'),checked('atlas-personal-only'),checked('atlas-labels'),checked('atlas-personal-layer'),stateVersion].join('|');
  }
  function drawFeatures(force=false) {
    if(!m.groups)return;
    const key=featureDrawKey();
    if(!force&&key===m.featureDrawKey){summary();return;}
    m.featureDrawKey=key;
    m.groups.wineries.clearLayers();m.groups.vineyards.clearLayers();m.groups.labels.clearLayers();
    const zoom=m.map.getZoom(),personal=personalRecords();
    if(zoom>=11 && checked("wine-map-all-wineries")) for(const w of m.features.wineries) {
      const mine=personal.has(D.producerKey(w.name));
      if(checked("atlas-personal-only")&&!mine)continue;
      const marker=L.circleMarker([w.lat,w.lng],{radius:mine?6:4,color:"#fff",weight:1.5,fillColor:mine?"#963c63":"#246e75",fillOpacity:1});
      const guide=producerGuide(w.name);
      marker.bindTooltip(`<strong>${h(w.name)}</strong>${guide?`<br>${h(guide.text)}`:""}`,{className:"atlas-tooltip",direction:"top"}).on("click",()=>showDetails({...w,kind:"winery"})).addTo(m.groups.wineries);
    }
    const candidates=[];
    const vineyards=[...m.features.vineyards].sort((a,b)=>(a.source==='INAO / IGN')-(b.source==='INAO / IGN')||(b.areaM2||0)-(a.areaM2||0));
    const showAllBoundaries=zoom>=15;
    if(zoom>=14 && checked("wine-map-vineyards")) for(const v of vineyards) {
      const grade=D.gradeFor(v),guide=D.guideFor(v),record=checked('atlas-personal-layer')?D.personalForSite(v,state.wines,state.tastingNotes):{wines:[],notes:[]};
      const stocked=record.wines.reduce((n,w)=>n+Number(w.current_inventory||0),0),tasted=record.notes.length;
      const mine=stocked>0||tasted>0;
      if(!showAllBoundaries&&grade!=="grand"&&!mine&&v.id!==selectedParcelId())continue;
      const style={color:colors[grade],weight:mine?2:1,fillColor:colors[grade],fillOpacity:mine?0.29:0.17};
      const polygon=L.geoJSON(v.geometry,{style,attribution:v.source==="INAO / IGN"?'<a href="https://www.inao.gouv.fr/donnees-geographiques">INAO</a> / IGN':'<a href="https://github.com/openhistorymap/openwinemap">Open Wine Map</a> / OpenStreetMap'});
      polygon.atlasId=v.id;polygon.atlasStyle=style;
      const profile=D.catalogueFor(v)[0],article=profile&&D.articleFor(profile);
      const preview=article?article.location:profile?`[事实] ${profile.name}。[地图计算] 附近：${profile.nearby.map(p=>D.cleanName(p.name)).join('、')||'暂无距离内记录'}。`:guide?.text||areaDescription(v);
      polygon.bindTooltip(`<strong>${h(v.displayName||D.cleanName(v.name))}</strong><br>${label[grade]}${mine?` · 我的在库 ${stocked} 瓶 · 品鉴 ${tasted} 次`:''}<br>${h(preview)}${D.catalogueFor(v).length>1?'<br>[资料限制] 共用范围；此处预览第一个法定名称。':''}`,{sticky:true,className:"atlas-tooltip"})
        .on("mouseover",()=>polygon.setStyle(v.id===selectedParcelId()?{weight:3,fillOpacity:0.43}:{weight:2,fillOpacity:0.32}))
        .on("mouseout",()=>refreshSelection())
        .on("click",()=>showDetails({...v,kind:"vineyard"})).addTo(m.groups.vineyards);
      if(checked('atlas-labels')&&v.labelPoint&&(zoom>=15||grade==='grand')) {
        const point=m.map.latLngToContainerPoint(v.labelPoint);
        const full=v.displayName||D.cleanName(v.name), short=full;
        const width=150,lines=[];let line='';
        const measure=el('wine-world-map')._atlasMeasure ||= document.createElement('canvas').getContext('2d');
        measure.font='600 11px sans-serif';
        for(const word of short.split(' ')){if(line&&measure.measureText(line+' '+word).width>width-8){lines.push(line);line=word;}else line+=(line?' ':'')+word;}
        if(line)lines.push(line);
        const badge=mine&&zoom>=16?`在库 ${stocked} · 品鉴 ${tasted}`:'';
        candidates.push({x:point.x,y:point.y,width,height:lines.length*14+(badge?14:0),lines,badge,feature:v,priority:(m.selection?.id===v.id?100:0)+(mine?20:0)+(grade==='grand'?10:0)});
      }
    }
    m.groups.wineries.eachLayer(layer=>layer.bringToFront());
    refreshSelection();
    const size=m.map.getSize(),root=el('wine-world-map').getBoundingClientRect();
    const reserved=[...el('wine-world-map').querySelectorAll('.atlas-icon,.leaflet-control')].map(e=>{const r=e.getBoundingClientRect();return{left:r.left-root.left,right:r.right-root.left,top:r.top-root.top,bottom:r.bottom-root.top};});
    candidates.sort((a,b)=>b.priority-a.priority||(b.feature.areaM2||0)-(a.feature.areaM2||0)||a.feature.id.localeCompare(b.feature.id));
    for(const c of D.placeLabels(candidates,size.x,size.y,reserved)){
      const name=c.feature.displayName||D.cleanName(c.feature.name);
      L.marker(c.feature.labelPoint,{interactive:false,keyboard:false,icon:L.divIcon({className:'atlas-label-icon',html:`<span class="atlas-climat-label" title="${h(name)}" style="width:${c.width}px;height:${c.height}px;color:${colors[D.gradeFor(c.feature)]}">${c.lines.map(h).join('<br>')}${c.badge?`<small>${h(c.badge)}</small>`:''}</span>`,iconSize:[c.width,c.height],iconAnchor:[c.width/2,c.height/2]})}).addTo(m.groups.labels);
    }
    summary();
  }
  function areaKey() {
    if(!m.country||m.map.getZoom()<11||(!checked("wine-map-all-wineries")&&!checked("wine-map-vineyards")))return null;
    const b=m.map.getBounds(),bounds=[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()];
    if(bounds[2]-bounds[0]>5||bounds[3]-bounds[1]>5)return null;
    return {key:`${m.country}|${bounds.map(v=>v.toFixed(4)).join(",")}`,bounds};
  }
  function schedule() {
    clearTimeout(m.timer);
    const area=areaKey();
    if(!area) {cancelArea(true);summary();return;}
    if(area.key===m.queryKey)return;
    // Invalidate in-flight work immediately, not after the debounce delay.
    // Keep the previous completed layer visible while the next viewport query settles.
    cancelArea(false);m.loading=true;summary();m.timer=setTimeout(loadArea,300);
  }
  async function loadArea() {
    const area=areaKey();if(!area)return;
    const token=++m.request, country=m.country;
    m.controller?.abort();m.controller=new AbortController();m.loading=true;m.error=false;summary();
    try {
      const data=await api(`/api/world-wineries?v=4&country=${country}&bbox=${encodeURIComponent(area.bounds.join(","))}`,{signal:m.controller.signal});
      if(token!==m.request||country!==m.country)return;
      m.features=data;m.queryKey=area.key;
      m.featureVersion++;m.featureDrawKey="";
      m.loading=false;drawFeatures();
    } catch(error) {
      if(token!==m.request||error.name==="AbortError")return;
      m.error=true;
    } finally { if(token===m.request){m.loading=false;summary();} }
  }
  function selectResult(item) {
    if(item.kind==="village"){navigate("village",item.id);return;}
    if(item.kind==="region"){navigate("region",item.id);return;}
    if(item.kind==="country"){navigate("country",item.id);return;}
    if(item.kind==='vineyard'&&item.profileName){
      m.country='FR';m.region='burgundy';m.village=item.villages?.[0]||'';
      updateControls();
    }
    showDetails(item);
    m.map.stop();
    if(item.kind==="winery")m.map.setView([item.lat,item.lng],16,{animate:false});
    if(item.kind==="vineyard"&&item.bounds){const b=item.bounds;m.map.fitBounds([[b.south,b.west],[b.north,b.east]],{padding:[35,35],maxZoom:17,animate:false});}
  }
  function renderResults(items,status="") {
    m.results=items;
    el("atlas-results").innerHTML=`${status?`<p class="hint" role="status">${h(status)}</p>`:""}${items.map((i,index)=>`<button type="button" class="atlas-result" data-index="${index}"><strong>${h(i.kind==="vineyard"?D.cleanName(i.name):i.name)}</strong><span>${h({winery:"公开酒庄点位",vineyard:"公开地块边界",personal:"我的记录 · 坐标未绑定",guide:"已核实地块资料",village:"勃艮第村庄",region:"产区",country:"国家"}[i.kind])}</span></button>`).join("")}`;
    el("atlas-results").querySelectorAll("[data-index]").forEach(b=>b.onclick=()=>selectResult(items[Number(b.dataset.index)]));
  }
  async function search() {
    m.searchController?.abort();const token=++m.searchRequest;
    const raw=el("wine-map-search").value.trim(),q=D.normalize(raw);
    if(!q){renderResults([]);return;}
    const matches=name=>q.split(" ").every(s=>D.normalize(name).includes(s));
    const local=[...D.countries.map(c=>({...c,kind:"country"})),...D.regions.map(r=>({...r,kind:"region"})),...D.villages.map(v=>({...v,kind:"village"}))]
      .filter(i=>matches(`${i.name} ${i.zh}`));
    local.push(...D.guides.filter(g=>matches(g.name)).map(g=>({kind:"guide",name:g.name,guide:g})));
    if(!m.country||m.country==='FR')local.push(...D.catalogue.filter(p=>matches(p.name)).map(p=>D.profileFeature(p)));
    const personal=[...personalRecords().values()].filter(r=>matches(r.name)&&(!m.country||[...r.wines,...r.notes].some(w=>D.countryFor(w)===m.country))).map(r=>({kind:"personal",name:r.name}));
    if(!m.country||raw.length<2){renderResults([...local,...personal],!m.country?"公开酒庄搜索：国家未指定":"搜索至少需要两个字符");return;}
    renderResults([...local,...personal],"正在搜索该国家的公开酒庄与地块…");
    m.searchController=new AbortController();
    try {
      const data=await api(`/api/world-wineries?v=4&country=${m.country}&q=${encodeURIComponent(raw)}`,{signal:m.searchController.signal});
      if(token!==m.searchRequest)return;
      const localIds=new Set(local.filter(i=>i.kind==='vineyard').map(i=>i.id));
      const publicItems=[...data.wineries.map(w=>({...w,kind:"winery"})),...data.vineyards.filter(v=>!localIds.has(v.id)).map(v=>({...v,kind:"vineyard"}))];
      const names=new Set(data.wineries.map(w=>D.producerKey(w.name)));
      const items=[...local,...publicItems,...personal.filter(p=>!names.has(D.producerKey(p.name)))];
      renderResults(items,data.truncated?"公开搜索结果较多，已截断；可输入更完整的名称。":items.length?`${items.length} 条结果 · 公开数据不代表完整名录`:"未找到匹配记录；公开数据可能尚未收录。");
    } catch(error){if(token===m.searchRequest&&error.name!=="AbortError")renderResults([...local,...personal],"公开搜索暂时不可用；个人记录和本地资料仍可查看。");}
  }
  async function loadBase() {
    const token=++m.baseRequest;
    try {
      const config=await api("/api/map-config");if(!config.cartoBasemapKey)throw new Error();
      if(token!==m.baseRequest)return;
      const mode=el("atlas-basemap").value;
      const style=mode==="quiet"?"light_nolabels":"light_all";
      const tiles=L.tileLayer(`https://{s}.basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(config.cartoBasemapKey)}`,{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'});
      if(m.base)m.base.remove();m.base=tiles;let warned=false;
      tiles.on("tileerror",()=>{if(!warned)toast("底图加载失败，请检查网络或网站限制");warned=true;});tiles.addTo(m.map);tiles.bringToBack();
    }catch{toast("地图底图配置暂时无法加载，请刷新重试");}
  }
  function init() {
    if(m.map)return;
    if(!window.L){el("wine-map-summary").textContent="地图组件未能加载，请刷新";return;}
    m.map=L.map("wine-world-map",{minZoom:2,maxZoom:18,worldCopyJump:true}).setView([25,8],2);
    m.groups={nav:L.layerGroup().addTo(m.map),vineyards:L.layerGroup().addTo(m.map),wineries:L.layerGroup().addTo(m.map),labels:L.layerGroup().addTo(m.map)};
    L.control.scale({imperial:false}).addTo(m.map);
    el("wine-map-country").innerHTML='<option value="">全部国家</option>'+D.countries.map(c=>`<option value="${c.id}">${c.zh} · ${c.name}</option>`).join("");
    el("wine-map-village").innerHTML='<option value="">全部村庄</option>'+D.villages.map(v=>`<option value="${v.id}">${h(v.name)}</option>`).join("");
    el("wine-map-country").onchange=()=>navigate("country",el("wine-map-country").value);
    el("wine-map-region").onchange=()=>navigate("region",el("wine-map-region").value);
    el("wine-map-village").onchange=()=>el("wine-map-village").value?navigate("village",el("wine-map-village").value):navigate("region","burgundy");
    el("wine-map-search").oninput=()=>{clearTimeout(m.searchTimer);m.searchRequest++;m.searchController?.abort();m.searchTimer=setTimeout(search,300);};
    el("atlas-basemap").onchange=loadBase;
    for(const id of ["wine-map-all-wineries","wine-map-vineyards","atlas-personal-only"])el(id).onchange=()=>{drawFeatures();schedule();};
    for(const id of ['atlas-labels','atlas-personal-layer'])el(id).onchange=()=>{drawFeatures();if(m.selection)showDetails(m.selection);};
    el("wine-map-reset").onclick=()=>navigate("country","");
    el("atlas-burgundy").onclick=()=>navigate("region","burgundy");
    el("atlas-retry").onclick=()=>{m.queryKey="";schedule();};
    m.map.on("zoomend",()=>{drawNavigation();drawFeatures();});
    m.map.on("moveend",()=>{drawNavigation();schedule();});
    updateControls();showDetails(null);drawNavigation(true);summary();loadBase();
  }
  function render() { init();if(m.map){m.map.invalidateSize();drawFeatures();schedule();} }
  return {render};
})();
