/* Navigation centers are viewport anchors, never winery coordinates or AOC boundaries. */
const WineAtlasData = (() => {
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
  const producerKey = value => normalize(value).replace(/^(domaine|chateau|maison)\s+/, "");
  const countries = [
    ["FR", "France", "法国", 46.68, 2.55], ["IT", "Italy", "意大利", 42.83, 12.83],
    ["ES", "Spain", "西班牙", 40.32, -3.72], ["US", "USA", "美国", 38.65, -98.32],
    ["NZ", "New Zealand", "新西兰", -41.18, 174.55], ["AU", "Australia", "澳大利亚", -25.27, 133.78],
    ["AR", "Argentina", "阿根廷", -38.42, -63.62], ["ZA", "South Africa", "南非", -30.56, 22.94],
    ["DE", "Germany", "德国", 51.17, 10.45], ["PT", "Portugal", "葡萄牙", 39.4, -8.22],
    ["RO", "Romania", "罗马尼亚", 45.94, 24.97], ["CL", "Chile", "智利", -35.68, -71.54],
    ["AT", "Austria", "奥地利", 47.52, 14.55], ["HU", "Hungary", "匈牙利", 47.16, 19.5],
    ["GR", "Greece", "希腊", 39.07, 21.82]
  ].map(([id,name,zh,lat,lng]) => ({id,name,zh,lat,lng}));
  const regions = [
    ["burgundy", "FR", "Bourgogne", "勃艮第", 47.05, 4.85, 9],
    ["bordeaux", "FR", "Bordeaux", "波尔多", 44.93, -0.4, 9],
    ["champagne", "FR", "Champagne", "香槟", 49.04, 4.03, 9],
    ["rhone", "FR", "Rhône", "罗讷河谷", 44.65, 4.8, 8],
    ["alsace", "FR", "Alsace", "阿尔萨斯", 48.1, 7.35, 9],
    ["tuscany", "IT", "Tuscany", "托斯卡纳", 43.39, 11.16, 9],
    ["piedmont", "IT", "Piedmont", "皮埃蒙特", 44.61, 7.97, 10],
    ["veneto", "IT", "Veneto", "威尼托", 45.5, 10.95, 10],
    ["rioja", "ES", "Rioja", "里奥哈", 42.46, -2.45, 10],
    ["ribera", "ES", "Ribera del Duero", "杜埃罗河岸", 41.63, -3.69, 10],
    ["napa", "US", "Napa Valley", "纳帕谷", 38.5, -122.27, 11],
    ["sonoma", "US", "Sonoma", "索诺玛", 38.44, -122.71, 10],
    ["waiheke", "NZ", "Waiheke", "怀赫科岛", -36.8, 175.1, 12],
    ["marlborough", "NZ", "Marlborough", "马尔堡", -41.51, 173.96, 11],
    ["barossa", "AU", "Barossa Valley", "巴罗萨谷", -34.5, 139.05, 11],
    ["margaret", "AU", "Margaret River", "玛格丽特河", -33.95, 115.07, 10],
    ["mendoza", "AR", "Mendoza", "门多萨", -33, -69.18, 10],
    ["mosel", "DE", "Mosel", "摩泽尔", 49.91, 6.94, 11],
    ["dao", "PT", "Dão", "杜奥", 40.42, -7.93, 10],
    ["stellenbosch", "ZA", "Stellenbosch", "斯泰伦博斯", -33.93, 18.86, 11]
  ].map(([id,country,name,zh,lat,lng,zoom]) => ({id,country,name,zh,lat,lng,zoom}));
  // These are concise navigation cards, not a substitute for a producer or site study.
  const regionProfiles = {
    burgundy: { grapes:"Pinot Noir · Chardonnay", fact:"[事实] 勃艮第以 Pinot Noir 和 Chardonnay 为核心；村庄与单一园名称是理解酒款的重要层级。", style:"[判断] 适合从生产商、村庄与具体地块并排比较，而不是把整个产区归为单一风格。", fit:"[判断] 你重视果味、中段与变化，优先看成熟度足够、能把结构融进果实的具体酒款。", producers:"Bruno Clair · Denis Mortet · Dujac", source:"https://www.bourgogne-wines.com/wine-and-terroir/our-grape-varietals-our-colors/pinot-noir-and-chardonnay-the-bourgogne-region-s-two-noble-grape-varietals,2475,9265.html", aliases:["bourgogne","burgundy","勃艮第"] },
    bordeaux: { grapes:"Cabernet Sauvignon · Merlot · Cabernet Franc", fact:"[事实] 波尔多红酒常以 Cabernet Sauvignon、Merlot 和 Cabernet Franc 进行混酿。", style:"[判断] 同是波尔多，左、右岸及具体酒庄的比例和培养方式会带来明显差异。", fit:"[判断] 你可优先留意果实完整、单宁细致且余味能展开的右岸与成熟年份左岸。", producers:"Château Figeac · Château Canon · Château Montrose", source:"https://www.bordeaux.com/en/grape-varieties/", aliases:["bordeaux","波尔多"] },
    champagne: { grapes:"Chardonnay · Pinot Noir · Meunier", fact:"[事实] Champagne 的主要法定品种包括 Chardonnay、Pinot Noir 与 Meunier。", style:"[判断] 产区表达需要区分混酿、年份酒、白中白和不同村庄来源。", fit:"[判断] 可把它作为餐前或长晚餐中的提神段落，不以甜熟果味为首要期待。", producers:"Charles Heidsieck · Egly-Ouriet · Louis Roederer", source:"https://www.champagne.fr/fr/decouvrir-le-champagne/un-grand-vin-d-assemblage/les-cepages-en-champagne", aliases:["champagne","香槟"] },
    rhone: { grapes:"Syrah · Grenache · Viognier", fact:"[事实] 罗讷河谷覆盖北、南两部分，主要品种与混酿规则因产区而不同。", style:"[判断] 北隆 Syrah 的结构与南隆 Grenache 主导的丰满感，不应混为一谈。", fit:"[判断] 若探索，先选果味清楚、单宁已开始融合的具体 Syrah，而不是只凭产区名购买。", producers:"Auguste Clape · Jamet · Château de Beaucastel", source:"https://www.vins-rhone.com/en/rhone-valley-vineyards/grape-varieties", aliases:["rhone","rhône","罗讷"] },
    alsace: { grapes:"Riesling · Gewürztraminer · Pinot Gris", fact:"[事实] 阿尔萨斯以多种芳香型白葡萄品种为特色。", style:"[判断] 干型、晚收与甜型之间的口感差异很大，不能只按品种判断。", fit:"[判断] 可以寻找酸度已融合、果味和质地并存的 Riesling 或 Pinot Gris。", producers:"Trimbach · Zind-Humbrecht · Weinbach", source:"https://www.laroutedesvins-alsace.com/en/guide/7-alsace-grape-varieties", aliases:["alsace","阿尔萨斯"] },
    tuscany: { grapes:"Sangiovese · Cabernet Sauvignon", fact:"[事实] 托斯卡纳以 Sangiovese 为重要品种，也生产国际品种参与的酒款。", style:"[判断] Chianti Classico、Brunello 与海岸产区的结构和果味取向并不相同。", fit:"[判断] 优先看果味饱满、酸度不单独站出来的成熟 Sangiovese 样本。", producers:"Fontodi · Montevertine · Le Macchiole", source:"https://www.chianticlassico.com/en/wine/characteristics/", aliases:["tuscany","toscana","托斯卡纳"] },
    piedmont: { grapes:"Nebbiolo · Barbera · Dolcetto", fact:"[事实] 皮埃蒙特的 Langhe 地区以 Nebbiolo、Barbera 与 Dolcetto 等品种闻名。", style:"[判断] Barolo、Barbaresco 和 Langhe Nebbiolo 需要分别看待，不把高单宁当作唯一品质标准。", fit:"[判断] 你近期喜欢 Roagna Pajè 的清晰红果与融入的结构，可继续寻找成熟度合适的 Nebbiolo。", producers:"Roagna · G.B. Burlotto · Giuseppe Rinaldi", source:"https://www.langhevini.it/en/vitigni/", aliases:["piedmont","piemonte","皮埃蒙特"] },
    veneto: { grapes:"Corvina · Garganega", fact:"[事实] 威尼托同时覆盖以 Corvina 为核心的红酒和以 Garganega 为核心的白酒产区。", style:"[判断] Amarone、Valpolicella 与 Soave 的浓度、甜熟感和饮用节奏差异很大。", fit:"[判断] 先以具有鲜活果味与清晰收尾的单一风格酒款探索，避免把威尼托当成统一浓郁风格。", producers:"Quintarelli · Dal Forno Romano · Pieropan", source:"https://www.consorziovalpolicella.it/en/", aliases:["veneto","威尼托"] },
    rioja: { grapes:"Tempranillo · Garnacha · Viura", fact:"[事实] Rioja 的红酒以 Tempranillo 为核心，白酒常见 Viura。", style:"[判断] 橡木、陈年分级与产区子区都会影响实际风格。", fit:"[判断] 可留意果味仍在、橡木已融合且有中段张力的 Reserva 或 Gran Reserva。", producers:"La Rioja Alta · López de Heredia · CVNE", source:"https://riojawine.com/en/wine/varieties/", aliases:["rioja","里奥哈"] },
    ribera: { grapes:"Tempranillo", fact:"[事实] Ribera del Duero 以 Tempranillo 为核心红葡萄品种。", style:"[判断] 成熟果味与橡木使用较常见，但不同酒庄的平衡度相差很大。", fit:"[判断] 适合寻找有果肉感、但不会只剩桶味和硬单宁的酒款。", producers:"Vega Sicilia · Dominio de Pingus · Aalto", source:"https://www.riberadelduero.es/en/", aliases:["ribera del duero","杜埃罗河岸"] },
    napa: { grapes:"Cabernet Sauvignon · Chardonnay · Merlot", fact:"[事实] Napa Valley 的代表性红葡萄品种是 Cabernet Sauvignon。", style:"[判断] 山地、谷底与不同酒庄的成熟度和橡木处理不应一概而论。", fit:"[判断] 这是你已证明能喜欢的方向；优先找果味浓、单宁顺滑且有余味的 Cabernet。", producers:"Ridge · Corison · Heitz", source:"https://napavintners.com/", aliases:["napa","napa valley","纳帕"] },
    sonoma: { grapes:"Pinot Noir · Chardonnay · Cabernet Sauvignon", fact:"[事实] Sonoma County 具有多样的气候和地形，Pinot Noir、Chardonnay 与 Cabernet Sauvignon 都有种植。", style:"[判断] 海岸与内陆子产区的风格差异很大。", fit:"[判断] 可作为比 Napa 更凉爽、但仍有果味表达的 California 探索方向。", producers:"Littorai · Kistler · Williams Selyem", source:"https://sonomawine.com/", aliases:["sonoma","索诺玛"] },
    waiheke: { grapes:"Cabernet Sauvignon · Merlot · Syrah", fact:"[事实] Waiheke Island 以 Bordeaux 品种混酿及 Syrah 为重要风格。", style:"[判断] 海岛气候与生产商选择会带来从细致到浓郁的不同表达。", fit:"[判断] 可优先找甜美果味和圆润中段兼备的 Cabernet-Merlot 混酿。", producers:"Stonyridge · Man O' War · Te Motu", source:"https://www.nzwine.com/en/regions/waiheke-island/", aliases:["waiheke","怀赫科"] },
    marlborough: { grapes:"Sauvignon Blanc · Pinot Noir · Chardonnay", fact:"[事实] Marlborough 以 Sauvignon Blanc 最具代表性，也种植 Pinot Noir 与 Chardonnay。", style:"[判断] 同一地区的山谷与子产区并非同一种成熟度或质地。", fit:"[判断] 可作为轻盈、清新白酒与冷凉 Pinot 的探索方向，而不是寻找厚重中段的首选。", producers:"Cloudy Bay · Dog Point · Pyramid Valley", source:"https://www.nzwine.com/en/regions/marlborough/", aliases:["marlborough","马尔堡"] },
    barossa: { grapes:"Shiraz · Grenache · Cabernet Sauvignon", fact:"[事实] Barossa 以 Shiraz 为代表品种之一。", style:"[判断] 酒款常见成熟果味与较充足酒体，但生产商取向会显著改变平衡感。", fit:"[判断] 可选果味丰满但有足够新鲜感的年份，避免把高酒精或甜熟感自动视为复杂度。", producers:"Henschke · Torbreck · Penfolds", source:"https://www.barossa.com/wine/varieties/", aliases:["barossa","巴罗萨"] },
    margaret: { grapes:"Cabernet Sauvignon · Chardonnay", fact:"[事实] Margaret River 以 Cabernet Sauvignon 和 Chardonnay 为重要品种。", style:"[判断] 海洋影响使其常被用来寻找成熟果味之外的线条与新鲜感。", fit:"[判断] 对你而言，适合优先找中段饱满、酸度融入而非尖锐的 Cabernet 或 Chardonnay。", producers:"Cullen · Moss Wood · Leeuwin Estate", source:"https://www.margaretriver.wine/", aliases:["margaret river","玛格丽特河"] },
    mendoza: { grapes:"Malbec · Cabernet Sauvignon", fact:"[事实] Mendoza 是阿根廷 Malbec 的重要产区。", style:"[判断] 海拔和子产区会影响果味、单宁和清新感。", fit:"[判断] 你喜欢甜美果味和顺滑口感，优先看能保留酸度支撑和长度的高海拔 Malbec。", producers:"Catena Zapata · Zuccardi · Achával-Ferrer", source:"https://winesofargentina.org/en/regions", aliases:["mendoza","门多萨"] },
    mosel: { grapes:"Riesling", fact:"[事实] Mosel 以 Riesling 为核心品种。", style:"[判断] 干型、半干与甜型，以及不同坡位带来的张力需要具体区分。", fit:"[判断] 适合探索轻盈却有长度的白酒；若只追求圆润饱满，则需挑选更成熟的风格。", producers:"Egon Müller · Clemens Busch · Dr. Loosen", source:"https://www.winesofgermany.com/our-regions/growing-area/66/mosel", aliases:["mosel","摩泽尔"] },
    dao: { grapes:"Touriga Nacional · Encruzado", fact:"[事实] Dão 的红、白酒使用多种本土品种，包括 Touriga Nacional 与 Encruzado。", style:"[判断] 花香、结构与清新度如何平衡，需要回到生产商与年份判断。", fit:"[判断] 可作为不以厚重为唯一方向的探索产区，先单瓶验证果味密度。", producers:"Casa de Mouraz · Quinta dos Roques · Álvaro Castro", source:"https://www.winesofportugal.com/en/wine-and-grapes/grape-varieties/", aliases:["dao","dão","杜奥"] },
    stellenbosch: { grapes:"Cabernet Sauvignon · Chenin Blanc · Syrah", fact:"[事实] Stellenbosch 种植 Cabernet Sauvignon、Chenin Blanc、Syrah 等多个品种。", style:"[判断] 酒庄间的成熟度、橡木与结构取向差异很大。", fit:"[判断] 可重点找保有果实活力、而不是被桶味或干涩感盖住的 Cabernet blends。", producers:"Kanonkop · Mullineux · Raats", source:"https://www.wosa.co.za/", aliases:["stellenbosch","斯泰伦博斯"] }
  };
  const villages = [
    ["gevrey", "Gevrey-Chambertin", "热夫雷-香贝丹", 47.228, 4.968],
    ["morey", "Morey-Saint-Denis", "莫雷-圣但尼", 47.197, 4.963],
    ["chambolle", "Chambolle-Musigny", "香波-慕西尼", 47.184, 4.953],
    ["vougeot", "Vougeot", "武若", 47.173, 4.958],
    ["vosne", "Vosne-Romanée", "沃恩-罗曼尼", 47.16, 4.95],
    ["nuits", "Nuits-Saint-Georges", "夜圣乔治", 47.137, 4.949],
    ["beaune", "Beaune", "博恩", 47.031, 4.831],
    ["pommard", "Pommard", "波玛", 47.01, 4.793],
    ["volnay", "Volnay", "沃尔奈", 46.998, 4.781],
    ["meursault", "Meursault", "默尔索", 46.976, 4.763],
    ["puligny", "Puligny-Montrachet", "普里尼-蒙哈榭", 46.948, 4.752],
    ["chassagne", "Chassagne-Montrachet", "夏莎妮-蒙哈榭", 46.936, 4.732]
  ].map(([id,name,zh,lat,lng]) => ({id,name,zh,lat,lng,country:"FR",region:"burgundy",zoom:id==="gevrey"?14:15,...(id==="gevrey"?{viewCenter:[47.220,4.968]}:{})}));
  const date = "2026-09-17";
  const guides = [
    ...WineAtlasKnowledge.guides,
    {name:"Clos Saint-Jacques", village:"gevrey", grade:"premier", aliases:["clos saint jacques"],
      text:"[事实] Gevrey-Chambertin 的一级园，而非特级园。Bruno Clair 的地块资料记载黏土石灰质土壤与多种石灰岩基底；这些资料描述其持有部分，不能等同整个园的统一土壤。",
      sources:[["INAO 产区资料","https://www.inao.gouv.fr/produit/gevrey-chambertin-premier-cru-clos-saint-jacques-8323"],["Bruno Clair 地块资料","https://www.brunoclair.com/fichiers/gevrey-chambertin-clossaintjacques-fr.pdf"]],
      producers:["Bruno Clair"]},
    {name:"Clos de la Roche", village:"morey", grade:"grand", aliases:["clos de la roche"],
      text:"[事实] 位于 Morey-Saint-Denis 北侧的特级园。Dujac 对其地块的研究记录了朝东坡面，以及坡上、坡下不同的石灰岩与碎石分布。地块内部也存在差异，不能只用一个风格词概括。",
      sources:[["Dujac 地块研究","https://www.dujac.com/en/pdf/29-clos-de-la-roche-grand-cru.pdf"]],producers:["Dujac"]},
    {name:"Clos Saint-Denis", village:"morey", grade:"grand", aliases:["clos saint denis"],
      text:"[事实] Clos Saint-Denis 是独立的特级园原产地名称，与村庄级 Morey-Saint-Denis 不同。地图上的命名地块边界不代表某一家酒庄的独占范围。",
      sources:[["INAO 产区资料","https://www.inao.gouv.fr/produit/clos-saint-denis-7705"]],producers:[]},
    {name:"Romanée-Saint-Vivant", village:"vosne", grade:"grand", aliases:["romanee saint vivant"],
      text:"[事实] 位于 Vosne-Romanée 的特级园。其名称与当地 Saint-Vivant 修道院的历史有关；应与旁边的 Romanée-Conti、Richebourg 分别识别。",
      sources:[["BIVB 产区介绍","https://www.bourgogne-wines.com/wine-and-terroir/bourgogne-and-its-appellations/gallery_files/site/321/402/57644/57709.pdf"]],producers:[]},
    {name:"Richebourg", village:"vosne", grade:"grand", aliases:["richebourg","les richebourg"],
      text:"[事实] Vosne-Romanée 的独立特级园原产地名称。这里展示的是公开地图的地块范围，不是各生产商之间的分割线。",
      sources:[["BIVB 产区介绍","https://www.bourgogne-wines.com/wine-and-terroir/bourgogne-and-its-appellations/gallery_files/site/321/402/57644/57709.pdf"]],producers:[]},
    {name:"Romanée-Conti", village:"vosne", grade:"grand", aliases:["romanee conti"],
      text:"[事实] Vosne-Romanée 的特级园名称。地块、以该地块命名的酒款与生产商 Domaine de la Romanée-Conti 是不同层级的概念，不能将酒庄全部酒款都归入这一个园。",
      sources:[["BIVB 产区介绍","https://www.bourgogne-wines.com/wine-and-terroir/bourgogne-and-its-appellations/gallery_files/site/321/402/57644/57709.pdf"]],producers:[]}
  ];
  const producers = [
    ...WineAtlasKnowledge.producers,
    {name:"Domaine Dujac", aliases:["Dujac"], text:"[事实] Jacques Seysses 于1968年在 Morey-Saint-Denis 创建 Dujac，后由 Jeremy、Diana 与 Alec 参与管理。酒庄依据年份采用少量去梗或不去梗，重视单宁的坚实与柔顺之间的平衡。",source:"https://www.dujac.com/en/our-wines/"},
    {name:"Domaine Bruno Clair", aliases:["Bruno Clair"], text:"[事实] Bruno Clair 于1979年创立同名酒庄，基地在 Marsannay-la-Côte，葡萄园分布于多个村庄。酒庄所在地与其 Gevrey-Chambertin 地块并不在同一处。",source:"https://www.brunoclair.com/domaine/"}
  ];
  function cleanName(name) { return String(name || "").replace(/^[^/]+? premier cru /i, "").replace(/^Climat de Bourgogne\s*[-–]\s*/i, "").replace(/^(?:grand cru|premier cru|1er cru|village)\s*[-–]\s*/i, "").replace('Clos de Vougeot ou Clos Vougeot','Clos de Vougeot'); }
  function guideFor(feature) {
    const names = (feature.appellations || [feature.name]).map(n=>siteKey(cleanName(n)));
    const b = feature.bounds;
    return guides.find(g => {
      const v = villages.find(v => v.id === g.village);
      return g.aliases.some(n=>names.includes(siteKey(n))) && (feature.villages ? feature.villages.includes(g.village) : b && Math.abs((b.south+b.north)/2-v.lat)<0.018 && Math.abs((b.west+b.east)/2-v.lng)<0.025);
    });
  }
  function gradeFor(feature) {
    if (feature.source === "INAO / IGN" && ["grand","premier"].includes(feature.grade)) return feature.grade;
    const guide = guideFor(feature);
    if (guide) return guide.grade;
    const n = normalize(feature.name);
    if (/\bgrand cru\b/.test(n)) return "grand";
    if (/\b(premier cru|1er cru)\b/.test(n)) return "premier";
    if (/^climat de bourgogne village(?: |$)/.test(n)) return "village";
    return "unknown";
  }
  function safeUrl(value) {
    try { const u = new URL(value); return ["https:","http:"].includes(u.protocol) ? u.href : null; } catch { return null; }
  }
  function countryFor(wine) {
    const raw = normalize(wine.country);
    return countries.find(c => [normalize(c.id),normalize(c.name),normalize(c.zh), ...(c.id === "US" ? ["united states","united states of america"] : [])].includes(raw))?.id || "";
  }
  function siteKey(value) {
    return normalize(value).replace(/\bst\b/g,'saint').replace(/^les? /,'').replace(/\blavaux saint jacques\b/,'lavaut saint jacques').replace(/^champonnets$/,'champonnet').replace(/^clavaillon$/,'clavoillon').replace(/^petis monts$/,'petits monts').replace(/^porets saint georges$/,'porrets saint georges').replace(/^saint georges$/,'saints georges');
  }
  const catalogue = WineAtlasCatalogue.profiles;
  const catalogueByName = new Map(catalogue.map(p=>[p.name,p]));
  function catalogueFor(feature) {
    // Only exact official names or a known official group can attach legal geometry.
    const names=WineAtlasCatalogue.groups[feature.id] || (feature.source==='INAO / IGN'?(feature.appellations||[feature.name]):[]);
    return names.map(n=>catalogueByName.get(n)).filter(Boolean);
  }
  function profileFeature(p) {
    const explicit=villages.find(v=>normalize(v.name)===normalize(p.appellation));
    return {id:p.featureIds[0],name:p.name,appellations:[p.name],villages:explicit?[explicit.id]:p.villages,bounds:p.bounds,grade:p.grade,source:'INAO / IGN',sourceUrl:WineAtlasCatalogue.sourceUrl,kind:'vineyard',profileName:p.name};
  }
  function researchFor(p) {
    const f=profileFeature(p);
    return WineAtlasResearch.rows.find(r=>f.villages.includes(r[0])&&siteKey(p.shortName)===siteKey(r[1]));
  }
  function articleFor(p) {
    if(WineAtlasExtended[p.name])return WineAtlasExtended[p.name];
    const row=researchFor(p);
    if(row)return {location:'[资料描述] '+row[4],style:'[资料描述] '+row[5],explore:'[判断] 可从 '+row[2]+' 的同名酒款了解这一表达，再比较不同年份与生产商；不是购买或适饮保证。',sources:[[row[2]+' 官方酒款资料',row[3]]]};
    const guide=guideFor(profileFeature(p));
    return guide?WineAtlasKnowledge.articles[guide.name]:null;
  }
  function identities(feature) {
    return (feature.appellations || [feature.name]).map(name=>{
      const parts=name.split(/ premier cru /i);
      const site=cleanName(name);
      const explicit=villages.find(v=>normalize(parts[0])===normalize(v.name));
      const nearby=feature.bounds ? villages.filter(v=>Math.abs((feature.bounds.south+feature.bounds.north)/2-v.lat)<0.012&&Math.abs((feature.bounds.west+feature.bounds.east)/2-v.lng)<0.025) : [];
      return {name,site,villages:explicit?[explicit.id]:(feature.villages||nearby.map(v=>v.id))};
    });
  }
  function relationsFor(feature) {
    const ids=identities(feature), guide=guideFor(feature);
    const rows=WineAtlasKnowledge.relations.filter(r=>ids.some(i=>i.villages.includes(r.village)&&siteKey(i.site)===siteKey(r.site)));
    for(const p of catalogueFor(feature).filter(p=>!feature.profileName||p.name===feature.profileName)){
      rows.push(...(WineAtlasExtended[p.name]?.producers||[]));
      const r=researchFor(p);
      if(r)rows.push({producer:r[2],url:r[3],type:'官方酒款资料（不等于土地所有权）'});
      const f=profileFeature(p);
      for(const [producer,url,sites] of WineAtlasResearch.catalogues){
        if(sites.some(([v,n])=>f.villages.includes(v)&&siteKey(cleanName(n))===siteKey(cleanName(p.name))))rows.push({producer,url,type:'官方酒款目录（不等于土地所有权）'});
      }
    }
    if(guide) for(const producer of guide.producers||[])rows.push({producer,url:guide.sources[0][1],type:'酒款 / 地块资料'});
    return rows.filter((r,i)=>rows.findIndex(other=>producerKey(other.producer)===producerKey(r.producer))===i);
  }
  function matchesSite(record,feature) {
    const grade=gradeFor(feature), name=normalize(record.wine_name), app=normalize(record.appellation);
    const text=normalize([record.wine_name,record.appellation,record.vineyard_or_climat].filter(Boolean).join(' '));
    const declared=normalize(record.classification||'');
    if(grade==='unknown')return false;
    if(grade==='premier' && (!/premier|1er/.test(name+' '+declared)||/village/.test(declared)))return false;
    if(grade==='village' && /grand cru|premier cru|1er cru/.test(name+' '+declared))return false;
    return identities(feature).some(i=>{
      if(grade==='grand') {
        const n=normalize(i.site);
        return app===n || name===n || name.startsWith(n+' grand cru') || name.startsWith(n+' cuvee ');
      }
      if(!i.villages.some(id=>{
        const v=villages.find(v=>v.id===id);return v && text.includes(normalize(v.name));
      }))return false;
      const key=siteKey(i.site);
      if(!key||['village','premier cru','grand cru'].includes(key))return false;
      const candidate=siteKey(text);
      // Whole token matching, plus longest names: Aux Cras must not match Les Cras.
      return siteKey(record.vineyard_or_climat)===key || (' '+candidate+' ').includes(' '+key+' ');
    });
  }
  function personalForSite(feature,wines,notes) {
    const wineMap=new Map(wines.map(w=>[String(w.id),w]));
    const matched=wines.filter(w=>matchesSite(w,feature));
    const tasting=notes.filter(n=>matchesSite({...wineMap.get(String(n.wine_id)),...n},feature));
    return {wines:matched,notes:tasting.sort((a,b)=>String(b.tasting_date).localeCompare(String(a.tasting_date)))};
  }
  function placeLabels(candidates,width,height,reserved=[]) {
    const accepted=[],boxes=[...reserved];
    for(const c of candidates) {
      const b={left:c.x-c.width/2,right:c.x+c.width/2,top:c.y-c.height/2,bottom:c.y+c.height/2};
      if(b.left<6||b.right>width-6||b.top<6||b.bottom>height-6)continue;
      if(boxes.some(a=>!(b.right+6<a.left||b.left-6>a.right||b.bottom+4<a.top||b.top-4>a.bottom)))continue;
      boxes.push(b);accepted.push(c);
    }
    return accepted;
  }
  return {normalize,producerKey,countries,regions,regionProfiles,villages,guides,producers,date,cleanName,guideFor,gradeFor,safeUrl,countryFor,siteKey,identities,relationsFor,matchesSite,personalForSite,placeLabels,catalogue,catalogueFor,profileFeature,articleFor,researchFor};
})();
