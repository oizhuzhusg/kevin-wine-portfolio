const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const context = vm.createContext({URL});
for (const file of ['knowledge', 'catalogue', 'research', 'extended', 'data']) {
  vm.runInContext(fs.readFileSync(path.join(root, `static/wine-atlas-${file}.js`), 'utf8'), context);
}
const D = vm.runInContext('WineAtlasData', context);
const rows = D.catalogue.map(p => ({
  name: p.name,
  boundaryGroups: p.featureIds.length,
  neighbours: p.nearby.length,
  article: Boolean(D.articleFor(p)),
  producers: D.relationsFor(D.profileFeature(p)).map(r => ({name:r.producer,source:r.url})),
  sources: D.articleFor(p)?.sources || [],
  gaps: D.articleFor(p) ? '详见正文的来源适用范围与未核实字段；不是完整土地持有人名册' : '缺少地块专属风格、土壤与坡向的核实资料'
}));
const result = {
  checked: '2026-09-17',
  names: rows.length,
  articles: rows.filter(r => r.article).length,
  withProducerSources: rows.filter(r => r.producers.length).length,
  caveat: 'An article is not a guarantee that all evidence fields are complete. Geometry coverage is separate from stylistic evidence.',
  rows
};
fs.writeFileSync(path.join(root, 'docs/wine-atlas-coverage.json'), JSON.stringify(result, null, 2)+'\n');
console.log(JSON.stringify({names:result.names,articles:result.articles,withProducerSources:result.withProducerSources}));
