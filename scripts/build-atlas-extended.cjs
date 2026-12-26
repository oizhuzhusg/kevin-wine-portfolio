const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const folder = path.join(root, 'data/atlas-research');
const legal = new Set(JSON.parse(fs.readFileSync(path.join(root,'burgundy-inao.json'),'utf8')).vineyards.flatMap(v=>v.appellations));
const articles = {};
for (const file of fs.readdirSync(folder).filter(n=>n.endsWith('.json')).sort()) {
  const content = fs.readFileSync(path.join(folder, file), 'utf8');
  const original = file.replace(/ \d+\.json$/, '.json');
  if (original !== file && fs.existsSync(path.join(folder, original))) {
    if (fs.readFileSync(path.join(folder, original), 'utf8') !== content) {
      throw new Error('Resolve conflicting atlas files: ' + original + ' and ' + file);
    }
    continue;
  }
  for (const row of JSON.parse(content)) {
    if(!legal.has(row.name)||articles[row.name])throw new Error('Unknown or duplicate legal name: '+row.name);
    for(const key of ['location','style','explore'])if(typeof row[key]!=='string'||!row[key].startsWith('['))throw new Error('Missing section '+key+': '+row.name);
    if(!row.sources?.length||row.sources.some(s=>!/^https:\/\//.test(s[1])))throw new Error('Missing source: '+row.name);
    for(const [label,url] of row.sources){
      if(!label||new URL(url).protocol!=='https:')throw new Error('Invalid source: '+row.name);
    }
    for(const producer of row.producers||[]){
      if(!producer.producer||!producer.type||!row.sources.some(s=>s[1]===producer.url))throw new Error('Unlinked producer evidence: '+row.name);
    }
    articles[row.name]=row;
  }
}
if(process.argv.includes('--require-complete')&&Object.keys(articles).length!==304)throw new Error('Expected all 304 new introductions; got '+Object.keys(articles).length);
fs.writeFileSync(path.join(root,'static/wine-atlas-extended.js'),'// Generated from data/atlas-research/*.json.\nconst WineAtlasExtended = '+JSON.stringify(articles,null,2)+';\n');
console.log(JSON.stringify({extendedArticles:Object.keys(articles).length}));
