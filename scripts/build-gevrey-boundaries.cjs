// Transform the complete IGN/INAO WFS bounding-box response, never infer geometry.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const raw = fs.readFileSync(process.argv[2], 'utf8');
const input = JSON.parse(raw);
assert.equal(input.features.length, Number(input.numberMatched), 'Incomplete WFS response');
const grand = ['Chambertin', 'Chambertin-Clos de Bèze', 'Chapelle-Chambertin', 'Charmes-Chambertin', 'Griotte-Chambertin', 'Latricières-Chambertin', 'Mazis-Chambertin', 'Mazoyères-Chambertin', 'Ruchottes-Chambertin'];
const groups = new Map();
for (const feature of input.features) {
  const denominations = feature.properties.denom.split(',');
  const grands = grand.filter(name => denominations.includes(name));
  // Retain shared legal denominations; do not invent their internal dividing line.
  const specific = grands.length ? [grands.join(' / ')] : [];
  const names = specific.length ? specific : denominations.filter(name => name.startsWith('Gevrey-Chambertin premier cru '));
  if (!names.length) continue;
  assert.equal(names.length, 1, 'Ambiguous plot identity: '+names.join(','));
  const name = names[0];
  const group = groups.get(name) || {id:'inao/gevrey/'+name, name, grade:specific.length?'grand':'premier', source:'INAO / IGN', sourceUrl:'https://www.data.gouv.fr/datasets/delimitation-parcellaire-des-aoc-viticoles-de-linao', geometry:{type:'MultiPolygon',coordinates:[]}, parcelIds:[]};
  assert.ok(['Polygon','MultiPolygon'].includes(feature.geometry.type));
  group.geometry.coordinates.push(...(feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates));
  group.parcelIds.push(feature.id);
  groups.set(name,group);
}
assert.equal([...groups.values()].filter(v=>v.grade==='grand').length,8);
assert.equal([...groups.values()].filter(v=>v.grade==='premier').length,26);
const data = {retrieved:'2026-09-17', bbox:[4.94,47.20,4.99,47.24], source:'https://data.geopf.fr/wfs/ows', layer:'AOC-VITICOLES:aire_parcellaire', inputCount:input.features.length, sha256:require('node:crypto').createHash('sha256').update(raw).digest('hex'), classificationSource:'https://www.inao.gouv.fr/en/node/307', vineyards:[...groups.values()]};
fs.writeFileSync(path.join(__dirname,'../gevrey-inao.json'),JSON.stringify(data)+'\n');
console.log('Generated',data.vineyards.length,'named INAO areas');
