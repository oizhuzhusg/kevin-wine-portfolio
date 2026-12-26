const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const context = {URL};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'static/wine-atlas-knowledge.js'),'utf8'),context);
for(const name of ['catalogue','research','extended'])vm.runInContext(fs.readFileSync(path.join(root,`static/wine-atlas-${name}.js`),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'static/wine-atlas-data.js'),'utf8')+'\nglobalThis.data=WineAtlasData;',context);
const D=context.data;
const extended=vm.runInContext('WineAtlasExtended',context);
for(const [name,article] of Object.entries(extended)){
  const profile=D.catalogue.find(p=>p.name===name);
  assert.ok(profile,'Extended introduction has exact legal name: '+name);
  assert.equal(D.articleFor(profile),article);
  for(const field of ['location','style','explore'])assert.ok(article[field]?.startsWith('['),name+' '+field);
  assert.ok(article.sources.length&&article.sources.every(([,url])=>D.safeUrl(url)),name+' sources');
  for(const producer of article.producers||[])assert.ok(D.relationsFor(D.profileFeature(profile)).some(r=>D.producerKey(r.producer)===D.producerKey(producer.producer)),name+' producer');
}
if(process.argv.includes('--require-complete')){
  assert.equal(Object.keys(extended).length,304);
  assert.equal(D.catalogue.filter(p=>D.articleFor(p)).length,348);
}
assert.equal(D.normalize('Vosne-Romanée'),'vosne romanee');
assert.equal(D.producerKey('Domaine Hudelot-Noëllat'),D.producerKey('Hudelot Noellat'));
assert.notEqual(D.producerKey('Dujac Fils & Père'),D.producerKey('Domaine Dujac'));
assert.equal(D.safeUrl('javascript:alert(1)'),null);
assert.equal(D.safeUrl('https://www.dujac.com/'),'https://www.dujac.com/');
assert.equal(D.countries.length,15);
assert.equal(D.villages.length,12);
vm.runInContext('globalThis.articles=WineAtlasKnowledge.articles;',context);
assert.equal(Object.keys(context.articles).length,19);
for(const guide of D.guides){
  const article=context.articles[guide.name];
  assert.ok(article,guide.name);
  for(const field of ['location','style','explore'])assert.ok(article[field].startsWith('['),guide.name+' '+field);
  assert.ok(article.sources.length>0);
  assert.ok(article.sources.every(([,url])=>D.safeUrl(url)));
}
const richebourg={name:'Climat de Bourgogne - Grand Cru - Les Richebourg',bounds:{south:47.16,north:47.17,west:4.945,east:4.955}};
assert.equal(D.guideFor(richebourg).name,'Richebourg');
assert.equal(D.guideFor({...richebourg,bounds:{south:40,north:41,west:2,east:3}}),undefined);
assert.equal(D.gradeFor({name:'Unnamed vineyard'}),'unknown');
assert.equal(D.gradeFor({name:'Climat de Bourgogne - Premier Cru - Test'}),'premier');
assert.equal(D.gradeFor({name:'Climat de Bourgogne - Village - Les Evocelles'}),'village');
assert.equal(D.gradeFor({name:'Village test'}),'unknown');
const inao=JSON.parse(fs.readFileSync(path.join(root,'burgundy-inao.json'),'utf8'));
assert.equal(inao.vineyards.length,357);
assert.equal(D.catalogue.length,348);
for(const feature of inao.vineyards)assert.equal(D.catalogueFor(feature).length,feature.appellations.length,feature.name);
for(const p of D.catalogue){
  assert.equal(D.profileFeature(p).appellations[0],p.name);
  for(const n of p.nearby){assert.ok(D.catalogue.some(q=>q.name===n.name));assert.ok(!p.sharedNames.includes(n.name));}
}
vm.runInContext('globalThis.research=WineAtlasResearch.rows',context);
for(const r of context.research)assert.equal(D.catalogue.filter(p=>D.researchFor(p)===r).length,1,'research must resolve exactly once: '+r[0]+' '+r[1]);
assert.ok(D.articleFor(D.catalogue.find(p=>p.name==='Puligny-Montrachet premier cru Clavaillon')));
assert.ok(D.articleFor(D.catalogue.find(p=>p.name==='Beaune premier cru Le Clos des Mouches')));
assert.ok(inao.vineyards.filter(v=>D.gradeFor(v)==='grand').length>25);
assert.ok(inao.vineyards.filter(v=>D.gradeFor(v)==='premier').length>250);
for(const village of D.villages)assert.ok(inao.vineyards.some(v=>v.villages.includes(village.id)),village.name);
const champeaux=inao.vineyards.find(v=>v.name==='Gevrey-Chambertin premier cru Champeaux');
assert.equal(D.matchesSite({wine_name:'Gevrey-Chambertin 1er Cru Les Champeaux'},champeaux),true);
assert.equal(D.matchesSite({wine_name:'Gevrey-Chambertin Vieilles Vignes'},champeaux),false);
const perrieres=inao.vineyards.find(v=>v.name==='Meursault premier cru Perrières');
assert.ok(perrieres);
assert.equal(D.matchesSite({wine_name:'Nuits-Saint-Georges Premier Cru Les Perrières'},perrieres),false);
assert.equal(D.matchesSite({wine_name:'Meursault Premier Cru Les Perrières'},perrieres),true);
assert.ok(D.relationsFor(champeaux).some(r=>r.producer==='Denis Mortet'));
const notes=[{id:1,wine_name:'Gevrey-Chambertin 1er Cru Les Champeaux',score:8.5}];
assert.equal(D.personalForSite(champeaux,[],notes).notes.length,1);
assert.equal(D.placeLabels([{x:50,y:50,width:50,height:20},{x:55,y:55,width:50,height:20}],100,100).length,1);
assert.ok(inao.vineyards.some(v=>v.name.endsWith('Clos Saint-Jacques')));
assert.ok(inao.vineyards.some(v=>v.name.endsWith('Les Cazetiers')));

function backend(data) {
  const c={aiSchema:[],Response,Request,URL,fetch,caches:{default:{match:async()=>new Response(JSON.stringify(data))}}};
  vm.createContext(c);
  const source=fs.readFileSync(path.join(root,'cloudflare-worker.js'),'utf8').replace(/^import (preferences|\{ aiSchema|\{ inspectCabinet).*$/gm,'').replace(/^import seedTargets.*$/m,'const seedTargets=[];').replace(/^import burgundyInao.*$/m,'const burgundyInao='+JSON.stringify(inao)+';').replace('export default {','globalThis.worker = {');
  vm.runInContext(source+'\nglobalThis.publicWineries=publicWineries;',c);
  return c;
}
async function main() {
  const c=backend({wineries:[{id:'node/1',name:'Domaine Hudelot-Noëllat',lat:47.16,lng:4.95}],vineyards:[richebourg],source:'test'});
  const get=async query=>{const u=new URL('https://example.com/api/world-wineries?'+query);return c.publicWineries(new Request(u),u);};
  let r=await get('country=FR&q=noellat');assert.equal(r.status,200);assert.equal((await r.json()).wineries.length,1);
  r=await get('country=FR&bbox=47.1,4.9,47.3,5');assert.equal((await r.json()).vineyards.length,1);
  r=await get('country=FR&bbox=40,1,41,2');assert.equal((await r.json()).wineries.length,0);
  assert.equal((await get('country=XX&q=noellat')).status,400);
  assert.equal((await get('country=FR&bbox=bad')).status,400);
  assert.equal((await get('country=FR&q=x')).status,400);
  assert.equal((await get('country=FR&q=--')).status,400);
  const many=backend({wineries:Array.from({length:51},(_,i)=>({name:'test '+i,lat:47,lng:5})),vineyards:[],source:'test'});
  const u=new URL('https://example.com/api/world-wineries?country=FR&q=test');
  const result=await(await many.publicWineries(new Request(u),u)).json();
  assert.equal(result.wineries.length,50);assert.equal(result.totals.wineries,51);assert.equal(result.truncated,true);
  assert.equal((await c.worker.fetch(new Request('https://example.com/api/map-config'),{})).status,503);
  const fresh=backend({});
  fresh.caches.default.match=async()=>null;
  fresh.caches.default.put=async()=>{};
  fresh.fetch=async()=>new Response(JSON.stringify({features:[]}));
  const freshUrl=new URL('https://example.com/api/world-wineries?country=FR&bbox=46.85,4.60,47.30,5.10');
  const freshData=await(await fresh.publicWineries(new Request(freshUrl),freshUrl)).json();
  assert.equal(freshData.vineyards.length,357,'official supplement must load on an uncached country request');
  assert.ok(freshData.vineyards.every(v=>v.bounds&&v.source==='INAO / IGN'));
  console.log('Unit checks passed: identity, accent normalization, source matching, URLs, search, bounds, limits, missing key.');
  if(!process.argv.includes('--browser'))return;
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const live='https://wineportfolio.oizhuzhu.com';
  console.log('Loading public map fixture...');
  const dataset=await(await fetch(live+'/api/world-wineries?country=FR&bbox=47.10,4.90,47.26,5.02',{signal:AbortSignal.timeout(30000)})).json();
  assert.ok(dataset.vineyards.length>0);
  if(!process.argv.includes('--live')){dataset.vineyards=dataset.vineyards.filter(v=>v.source!=='INAO / IGN');dataset.vineyards.push(...freshData.vineyards);}
  const server=backend(dataset);
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  console.log('Browser started.');
  try {
    const page=await browser.newPage({viewport:{width:1440,height:1050}});
    const errors=[];page.on('pageerror',error=>errors.push(error.name+': '+error.message));
    let slow=false;
    await page.route(live+'/**',async route=>{
      const url=new URL(route.request().url());
      if(route.request().method()!=='GET')return route.abort();
      if(process.argv.includes('--live'))return route.continue();
      if(url.pathname==='/api/world-wineries'){
        if(slow){slow=false;await new Promise(r=>setTimeout(r,700));}
        const res=await server.publicWineries(new Request(url),url);
        return route.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
      }
      const files={'/cabinet.mjs':'cabinet.mjs','/':'index.html','/app.js':'app.js','/styles.css':'styles.css','/wine-atlas.js':'wine-atlas.js','/wine-atlas-data.js':'wine-atlas-data.js','/wine-atlas-knowledge.js':'wine-atlas-knowledge.js','/wine-atlas-catalogue.js':'wine-atlas-catalogue.js','/wine-atlas-research.js':'wine-atlas-research.js','/wine-atlas-extended.js':'wine-atlas-extended.js'};
      if(files[url.pathname])return route.fulfill({path:path.join(root,'static',files[url.pathname])});
      return route.continue();
    });
    await page.goto(live,{waitUntil:'networkidle'});
    await page.locator('[data-view="wine-map"]').click();
    await page.locator('#wine-map-country option[value="FR"]').waitFor({state:'attached'});
    await page.locator('#atlas-burgundy').click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('产区导览'));
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('与我的酒窖'));
    await page.locator('#wine-map-village').selectOption('gevrey');
    await page.waitForFunction(()=>document.querySelectorAll('#wine-world-map path[fill="#962f4b"]').length>0&&document.querySelector('#wine-map-summary').textContent.includes('特级园优先'));
    await page.locator('.leaflet-control-zoom-in').click();
    await page.waitForFunction(()=>document.querySelectorAll('#wine-world-map path[fill="#ba8726"]').length>0&&document.querySelectorAll('#wine-world-map path[fill="#668272"]').length>0);
    await page.waitForFunction(()=>document.querySelectorAll('.atlas-climat-label').length>2);
    await page.screenshot({path:path.join(require('node:os').tmpdir(),'wine-atlas-gevrey.png'),fullPage:true});
    const overlapping=await page.locator('.atlas-climat-label').evaluateAll(nodes=>{
      const boxes=nodes.map(n=>n.getBoundingClientRect());
      return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top));
    });
    assert.equal(overlapping,false,'visible parcel labels must not overlap');
    await page.locator('#atlas-labels').uncheck();
    assert.equal(await page.locator('.atlas-climat-label').count(),0);
    await page.locator('#atlas-labels').check();
    await page.locator('#wine-map-search').fill('Champeaux');
    await page.waitForFunction(()=>document.querySelector('#atlas-results').textContent.includes('公开地块边界'));
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).first().click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('Denis Mortet'));
    assert.ok((await page.locator('.atlas-personal').textContent()).includes('8.5'));
    assert.equal(await page.locator('.atlas-guide h4').count(),3);
    assert.ok((await page.locator('.atlas-guide').textContent()).includes('果实与结构'));
    await page.waitForSelector('.atlas-parcel-selected');
    await page.locator('.atlas-parcel-selected').first().dispatchEvent('mouseout');
    assert.equal(await page.locator('.atlas-parcel-selected').first().getAttribute('fill-opacity'),'0.43');
    await page.locator('.atlas-parcel-selected').first().click({force:true});
    const outline=await page.locator('#wine-world-map').evaluate(el=>getComputedStyle(el).outlineStyle);
    assert.equal(outline,'none','pointer click must not draw a rectangular map outline');
    await page.locator('[data-atlas-relation]').filter({hasText:'Denis Mortet'}).click();
    await page.locator('#atlas-back-parcel').click();
    await page.locator('#atlas-personal-layer').uncheck();
    assert.equal(await page.locator('.atlas-personal').count(),0);
    await page.waitForFunction(()=>document.querySelectorAll('#wine-world-map path.leaflet-interactive').length>0);
    await page.locator('#atlas-personal-layer').check();
    assert.ok(await page.locator('.atlas-personal').count()>0);
    await page.locator('#wine-map-village').selectOption('puligny');
    await page.locator('#wine-map-search').fill('Les Pucelles');
    await page.waitForFunction(()=>document.querySelector('#atlas-results').textContent.includes('公开地块边界'));
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).first().click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('Leflaive'));
    await page.locator('#wine-map-village').selectOption('gevrey');
    await page.locator('#wine-map-search').fill('Clos Saint-Jacques');
    await page.waitForFunction(()=>document.querySelector('#atlas-results').textContent.includes('公开地块边界'));
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({has:page.getByText('Clos Saint-Jacques',{exact:true})}).click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('INAO 公开边界数据'));
    await page.locator('#wine-map-search').fill('');
    await page.locator('#wine-map-village').selectOption('vosne');
    await page.waitForTimeout(900);
    await page.waitForFunction(()=>document.querySelectorAll('#wine-world-map path.leaflet-interactive').length>10);
    const paths=page.locator('#wine-world-map path.leaflet-interactive');
    assert.ok(await paths.count()>10,'first load must draw polygons');
    await paths.first().dispatchEvent('mouseover');
    assert.ok(await page.locator('.atlas-tooltip').count()>0,'hover must open a tooltip');
    await paths.first().dispatchEvent('mouseout');
    await page.locator('#wine-map-all-wineries').uncheck();
    console.log('Layer toggle:',await page.locator('#wine-map-summary').textContent(),'paths',await paths.count());
    await page.waitForFunction(()=>document.querySelectorAll('#wine-world-map path.leaflet-interactive').length>10);
    assert.ok(await paths.count()>10,'vineyards must work without winery toggle');
    await page.locator('#wine-map-search').fill('Richebourg');
    await page.waitForFunction(()=>document.querySelector('#atlas-results').textContent.includes('公开地块边界'));
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).first().click();
    await page.waitForFunction(()=>document.querySelector('#wine-map-details').textContent.includes('BIVB'));
    await page.waitForTimeout(600);
    await page.screenshot({path:path.join(require('node:os').tmpdir(),'wine-atlas-desktop.png'),fullPage:true});
    await page.locator('#wine-map-search').fill('Aux Boudots');
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({hasText:'Aux Boudots'}).first().click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('不张扬的结构'));
    assert.ok(await page.locator('[data-atlas-neighbour]').count()>0);
    await page.locator('[data-atlas-neighbour]').first().click();
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('地块档案'));
    await page.locator('#wine-map-search').fill('Petits Epenots');
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({hasText:'Petits Epenots'}).first().click();
    await page.locator('#atlas-legal-name').selectOption('Beaune premier cru Les Epenotes');
    assert.ok((await page.locator('.atlas-guide').textContent()).includes('Joseph Drouhin'));
    assert.ok((await page.locator('.atlas-guide').textContent()).includes('不同产区'));
    await page.locator('#atlas-legal-name').selectOption('Pommard premier cru Les Petits Epenots');
    assert.ok((await page.locator('#wine-map-details h3').textContent()).includes('Petits Epenots'));
    await page.locator('#wine-map-search').fill('Clos de la Mousse');
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({hasText:'Clos de la Mousse'}).first().click();
    assert.equal(await page.locator('.atlas-guide h4').count(),3);
    assert.ok((await page.locator('.atlas-guide').textContent()).includes('1872'));
    assert.ok((await page.locator('[data-atlas-relation]').allTextContents()).some(t=>t.includes('Bouchard')));
    await page.waitForFunction(()=>document.querySelectorAll('.atlas-parcel-selected').length>0);
    await page.locator('.atlas-parcel-selected').first().dispatchEvent('mouseover');
    assert.ok((await page.locator('.atlas-tooltip').textContent()).includes('1872'));
    await page.locator('.atlas-parcel-selected').first().dispatchEvent('mouseout');
    await page.screenshot({path:path.join(require('node:os').tmpdir(),'wine-atlas-extended-desktop.png'),fullPage:true});
    if(process.argv.includes('--require-complete')){
      for(const name of ['Chassagne-Montrachet premier cru Abbaye de Morgeot','Meursault premier cru La Jeunellotte','Gevrey-Chambertin premier cru Au Closeau','Morey-Saint-Denis premier cru Les Gruenchers','Nuits-Saint-Georges premier cru Aux Argillas','Volnay premier cru Clos de la Cave des Ducs','Vosne-Romanée premier cru Les Suchots']){
        const profile=D.catalogue.find(p=>p.name===name);
        assert.ok(profile,name);
        await page.locator('#wine-map-search').fill(name);
        await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({hasText:profile.shortName}).first().click();
        const selector=page.locator('#atlas-legal-name');
        if(await selector.count())await selector.selectOption(name);
        const article=D.articleFor(profile);
        assert.ok((await page.locator('.atlas-guide').textContent()).includes(article.location),name+' exact introduction');
        assert.equal(await page.locator('.atlas-guide h4').count(),3,name+' sections');
        assert.ok(await page.locator('.atlas-guide a').count()>=article.sources.length,name+' source links');
      }
    }
    await page.locator('#wine-map-village').selectOption('morey');
    await page.waitForFunction(()=>/块地块/.test(document.querySelector('#wine-map-summary').textContent));
    assert.ok((await page.locator('#wine-map-details').textContent()).includes('勃艮第'));
    slow=true;
    await page.locator('#wine-map-village').selectOption('gevrey');
    await page.waitForTimeout(350);
    await page.locator('#wine-map-country').selectOption('NZ');
    await page.waitForTimeout(1100);
    assert.equal(await page.locator('#wine-world-map path.leaflet-interactive').count(),0,'old France response must not render after NZ selection');
    assert.equal(await page.locator('#wine-map-country').inputValue(),'NZ');
    await page.setViewportSize({width:390,height:844});
    await page.locator('#atlas-burgundy').click();
    await page.locator('#wine-map-village').selectOption('vosne');
    await page.waitForFunction(()=>/块地块/.test(document.querySelector('#wine-map-summary').textContent));
    await page.locator('#wine-map-search').fill('Aux Boudots');
    await page.locator('.atlas-result').filter({hasText:'公开地块边界'}).filter({hasText:'Aux Boudots'}).first().click();
    await page.waitForFunction(()=>!document.querySelector('#wine-map-summary').textContent.includes('加载')&&document.querySelectorAll('.atlas-parcel-selected').length>0);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(require('node:os').tmpdir(),'wine-atlas-mobile.png'),fullPage:true});
    const overflow=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,elements:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>window.innerWidth+1&&e.getBoundingClientRect().width>0).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:e.className,right:e.getBoundingClientRect().right}))}));
    if(overflow.scroll>overflow.width)console.log(JSON.stringify(overflow));
    assert.equal(overflow.scroll>overflow.width,false,'mobile horizontal overflow');
    assert.deepEqual(errors,[]);
    console.log('Browser checks passed: first polygons, independent layer toggles, global country search, details, stale-response cancellation, mobile width, no JS errors.');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
