/* Source descriptions concern a producer's wine or holding, not every wine from a climat. */
const WineAtlasResearch = (() => {
  const rows = [
    ['chambolle','Les Cras','Méo-Camuzet Frère & Sœurs','https://www.meo-camuzet.com/fr/les-vins/14/chambolle-musigny-les-cras','村庄北侧、接近朝南的坡面，位于山谷入口；酒庄提到这里受到凉爽空气影响，土层深度适中。','酒庄将其描述为有肉感、圆润、柔和的酒款。这里的甜美是香气与口感描述，不是残糖指标。'],
    ['chambolle','Les Feusselottes ou Les Feusselotes','Méo-Camuzet Frère & Sœurs','https://www.meo-camuzet.com/fr/les-vins/15/chambolle-musigny-les-feusselottes','村庄中部两处坡地之间的浅洼地，酒庄资料记载土层较浅。','酒庄描述其圆润、富有魅力，但年轻时尾段单宁可能较突出；不能只依据 Chambolle 的名声就预期轻柔。'],
    ['nuits','Aux Boudots','Méo-Camuzet','https://www.meo-camuzet.com/fr/les-vins/10/nuits-saint-georges-aux-boudots','位于 Nuits-Saint-Georges 北端，邻近 Vosne-Romanée 的 Aux Malconsorts；酒庄地块朝东，处于坡面较低位置。','酒庄强调丰厚果味、圆润肉感与不张扬的结构。这一具体酒款比“夜圣乔治总是严肃强硬”的概括更有参考价值。'],
    ['nuits','Aux Murgers','Méo-Camuzet','https://www.meo-camuzet.com/fr/les-vins/11/nuits-saint-georges-aux-murgers','位于 Vosne 与 Nuits 之间的东向低坡，酒庄描述上部土壤较细、含沙。','酒庄描述浓郁香气、明显酸度与丰厚入口并存；年轻时橡木痕迹和各部分的融合可能需要等待。'],
    ['vosne','Cros Parantoux','Méo-Camuzet','https://www.meo-camuzet.com/fr/les-vins/8/vosne-romanee-au-cros-parantoux','东向、较凉爽而多石的坡地，酒庄记载土层浅。','酒庄描述入口丰厚、结构强，年轻时酸度可能收紧尾段。名气与即开即好喝不是同一回事。'],
    ['vosne','Aux Brûlées','Méo-Camuzet','https://www.meo-camuzet.com/fr/les-vins/7/vosne-romanee-aux-brulees','在 Richebourg 坡脚附近，靠近山谷入口；酒庄描述东向、浅土与石块，不宜从“燃烧”这个名称直接推断炎热。','酒庄强调力量、浓度、香料与平衡，复杂性需要时间展开。'],
    ['morey','Les Sorbès','Hubert Lignier','https://hubert-lignier.com/en/wines/morey-saint-denis-1er-crules-sorbes','酒庄资料记载黏土、卵石、砾石及白色泥灰岩；从2023年开始购入葡萄并自行采收，不据此认定土地所有权。','酒庄描述年轻时带牡丹、玫瑰与细致感，陈年后可出现香料。'],
    ['morey','Chenevery','Hubert Lignier','https://hubert-lignier.com/en/wines/morey-saint-denis-1er-cru-chenevery','购入葡萄酿造的酒款，邻近酒庄 Morey 一级园老藤地块；资料记载贫瘠土壤及1970年代种植的藤。','酒庄描述丰厚、有肉感、果味与丝滑单宁。这里描述的是 Hubert Lignier 酒款，不代表同园所有生产商。'],
    ['morey','Les Blanchards','Hubert Lignier','https://hubert-lignier.com/en/wines/morey-saint-denis-1er-cru-les-blanchards','坡脚位置，黏土中混有 Morey 山谷带来的碎石。','酒庄强调密度与结构，年轻时较收敛，果味和香料随时间展开。'],
    ['gevrey','Petite Chapelle','Hubert Lignier','https://hubert-lignier.com/en/wines/gevrey-chambertin1er-cru-petite-chapelle','位于 Chapelle-Chambertin 特级园下方，但本身是一级园；该酒庄从2023年开始购入此处葡萄。','酒庄描述花香、果味、丝滑质地与咸鲜感，余味持久。'],
    ['chambolle','Les Baudes','Hubert Lignier','https://hubert-lignier.com/en/wines/chambolle-musigny-1er-cru-les-baudes-3','位于 Bonnes-Mares 坡脚，酒庄资料记载黏土石灰质土壤及白色泥灰岩。','酒庄描述深度与细致感并存，具有复杂性和较好的长度。'],
    ['chambolle','Les Chabiots','Hubert Lignier','https://hubert-lignier.com/en/wines/chambolle-musigny-1er-cru-les-chabiots','位于村庄南侧、Les Amoureuses 与 Musigny 一带；酒庄资料记载其葡萄藤种于1997年。','酒庄以玫瑰、紫罗兰、细致质地与余味长度描述这款酒。'],
    ['meursault','Genevrières','Bouchard Père & Fils','https://bouchard-pereetfils.com/emblematique/meursault-genevrieres','酒庄资料描述东至东南向、带砾石的黏土石灰质土壤及含铁痕迹。','酒庄描述果香、花香与轻微烘烤气息，丰厚但不沉重；这是其酒款表达，不是每瓶酒都必然出现的香气。'],
    ['puligny','Les Combettes','Jacques Prieur','https://www.prieur.com/fr/vin/4/puligny-montrachet-les-combettes','俯瞰村庄的东南向坡地，酒庄资料描述多石的黏土石灰质土壤。','2024年份的酒庄笔记（2026年5月品鉴）记录白花、柠檬、香料与咸鲜的长余味；这是具体年份样本，不外推为所有年份。'],
    ['puligny','Les Folatières','Joseph Drouhin','https://www.drouhin.com/en_US/wine/puligny-montrachet-premier-cru-folatieres/2023','产区中部的中坡位置，酒商资料描述石灰质、多石的土壤。','酒商的酒款简介强调蜂蜜、忍冬、鲜杏仁以及清新感和柔润质地的结合，花香延续至尾段。'],
    ['puligny','Clos de la Garenne','Joseph Drouhin','https://www.drouhin.com/en_US/wine/puligny-montrachet-premier-cru-clos-de-la-garenne/2023','产区较高位置的缓坡，酒商资料描述赭色土壤、卵石与石灰岩。','酒商描述山楂花、杏仁及杏子，结构、清新感和柔润口感并存；与单独名为 La Garenne 的地块分别识别。'],
    ['puligny','Champ Gain','Joseph Drouhin','https://www.drouhin.com/en_US/wine/puligny-montrachet-premier-cru-champ-gain/2023','位于 Les Folatières 上方，土壤为多石的石灰质类型。','酒商描述蜂蜜、忍冬、杏仁，口感丰润而清新，白花气息延续较长。'],
    ['chassagne','Les Chenevottes','Joseph Drouhin','https://www.drouhin.com/en_US/wine/chassagne-montrachet-premier-cru-chenevottes/2024','位于 Chassagne 东部、接近 Montrachet 的缓坡；资料记载泥灰岩、石灰岩、黏土及碎石。','酒商简介描述山楂花、杏子、清新感与丝滑质地；陈年后可出现坚果及香料，不能由此断言年轻酒必有陈年香。']
  ];
  rows.push(
    ['beaune','Les Grèves','Joseph Drouhin','https://www.drouhin.com/en_US/wine/beaune-premier-cru-greves/2023','位于 Beaune 北侧中坡，酒庄资料描述棕色土壤混有小石块，其自有部分为俯瞰城市的较陡坡面。','酒庄描述红醋栗与香料、细致单宁，尾段有黑醋栗及轻微木质气息；部分年份随陈年出现烟熏感。'],
    ['beaune','Aux Cras','Joseph Drouhin','https://www.drouhin.com/en_US/wine/beaune-premier-cru-cras/2023','位于 Beaune 西北部坡顶，朝东至东南，黏土石灰质土壤；与 Chambolle 的 Les Cras 是不同地块。','酒商描述黑醋栗、黑莓、香草及细致单宁。页面注明购入葡萄与葡萄汁，不能据酒款认定自有园。'],
    ['beaune','Champs Pimont','Joseph Drouhin','https://www.drouhin.com/en_US/wine/beaune-premier-cru-champimonts/2019','位于 Beaune 城上方的中坡，黏土石灰质土壤；酒标使用 Champimonts，法定名称为 Champs Pimont。','酒商描述覆盆子、红醋栗、柔和单宁与酸度质地的平衡，余味较长；陈年可出现丁香和轻微烟熏。'],
    ['beaune','Les Sizies','Joseph Drouhin','https://www.drouhin.com/en_US/wine/beaune-premier-cru-sizies/2023','酒庄资料将其置于 Beaune 一级园区域，土壤为黏土石灰质。','酒庄描述红黑醋栗、林地气息，入口丰厚，樱桃与香料相伴，芳香延续较长。'],
    ['pommard','Les Pézerolles','Joseph Drouhin','https://www.drouhin.com/en_US/wine/pommard-premier-cru-pezerolles/2023','位于 Pommard 靠 Beaune 一侧，酒商资料记载黏土石灰质土壤。','酒商描述红果伴林地与皮革气息，单宁丝滑，结构中保留细致感；不能把 Pommard 简化成粗硬单宁。'],
    ['pommard','Les Chanlins-Bas','Joseph Drouhin','https://www.drouhin.com/en_US/wine/pommard-premier-cru-chanlins-bas/2023','位于 Pommard 南部，接近 Rugiens，酒庄资料记载黏土石灰质土壤。','酒庄描述红醋栗、黑莓、蓝莓与细致的单宁结构，余味较长；酒庄会按年份调整整串比例，不能据此给所有年份一个固定比例。'],
    ['volnay','Clos des Chênes','Joseph Drouhin','https://www.drouhin.com/en_US/wine/volnay-premier-cru-clos-des-chenes/2023','Volnay 的一级园，酒庄资料记载黏土石灰质土壤；Drouhin 在此有自有葡萄园，但不代表独占整个园。','酒庄以紫罗兰、玫瑰果酱与野草莓描述芳香，强调结构和细致单宁并存，花果气息延续至尾段。']
  );
  const catalogues = [
    ['Méo-Camuzet','https://www.meo-camuzet.com/fr/les-vins',[
      ['vosne','Les Chaumes'],['vosne','Aux Brûlées'],['vosne','Cros Parantoux'],['vosne','Richebourg'],['vosne','Echezeaux'],['vougeot','Clos de Vougeot'],['nuits','Aux Boudots'],['nuits','Aux Murgers']]],
    ['Méo-Camuzet Frère & Sœurs','https://www.meo-camuzet.com/fr/les-vins',[
      ['chambolle','Les Cras'],['chambolle','Les Feusselottes ou Les Feusselotes'],['nuits','Aux Argillas'],['nuits','Les Perrières']]],
    ['Hubert Lignier','https://hubert-lignier.com/en/wines',[
      ['morey','Clos de la Roche'],['vougeot','Clos de Vougeot'],['gevrey','Mazoyères-Chambertin'],['gevrey','Charmes-Chambertin'],['morey','La Riotte'],['morey','Les Chaffots'],['morey','Les Sorbès'],['morey','Chenevery'],['morey','Les Blanchards'],['nuits','Les Didiers'],['gevrey','Aux Combottes'],['gevrey','Petite Chapelle'],['chambolle','Les Baudes'],['chambolle','Les Chabiots']]],
    ['Faiveley','https://domaine-faiveley.com/nos-vins-lexcellence-des-terroirs/',[
      ['gevrey','Chambertin-Clos de Bèze'],['gevrey','Charmes-Chambertin'],['vougeot','Clos de Vougeot'],['vosne','Echezeaux'],['gevrey','Latricières-Chambertin'],['gevrey','Mazis-Chambertin'],['chambolle','Musigny'],['puligny','Bâtard-Montrachet'],['puligny','Bienvenues-Bâtard-Montrachet'],['chambolle',"La Combe d'Orveau"],['chambolle','Les Fuées'],['gevrey','Issarts'],['gevrey','Combe au Moine'],['gevrey','Lavaut Saint-Jacques'],['gevrey','Les Cazetiers'],['nuits','Les Porêts-Saint-Georges'],['nuits','Aux Chaignots'],['nuits','Les Damodes'],['nuits','Les Saint-Georges'],['beaune',"Clos de l'Ecu"],['puligny','Champ Gain'],['puligny','Les Referts'],['volnay','Frémiets']]],
    ['Joseph Drouhin','https://www.drouhin.com/en_US/our-wines',[
      ['chambolle','Musigny'],['puligny','Montrachet'],['chambolle','Bonnes-Mares'],['vosne','Grands Echezeaux'],['gevrey','Griotte-Chambertin'],['gevrey','Chambertin-Clos de Bèze'],['gevrey','Mazis-Chambertin'],['gevrey','Charmes-Chambertin'],['morey','Clos Saint-Denis'],['morey','Clos de la Roche'],['vougeot','Clos de Vougeot'],['vosne','Echezeaux'],['puligny','Bâtard-Montrachet'],['chassagne','Criots-Bâtard-Montrachet'],['beaune','Le Clos des Mouches'],['chambolle','Les Amoureuses'],['vosne','Les Petits Monts'],['chassagne','Morgeot'],['vougeot','Les Petits Vougeots'],['nuits','Les Procès'],['volnay','Clos des Chênes'],['gevrey','Les Cazetiers'],['gevrey','Clos Prieur'],['gevrey','Bel Air'],['morey','Les Genavrières'],['morey','Clos Sorbé'],['chambolle','Les Baudes'],['nuits','Les Damodes'],['nuits','Aux Murgers'],['beaune','Les Grèves'],['beaune','Aux Cras'],['beaune','Champs Pimont'],['beaune','Les Sizies'],['pommard','Les Pézerolles'],['pommard','Les Rugiens Hauts'],['pommard','Les Chanlins-Bas'],['pommard','Les Petits Epenots'],['meursault','Porusot'],['meursault','Genevrières'],['meursault','Charmes'],['meursault','Perrières'],['meursault','La Pièce sous le Bois'],['puligny','Les Chalumaux'],['puligny','Les Folatières'],['puligny','Clos de la Garenne'],['puligny','Champ Gain'],['puligny','Le Cailleret'],['puligny','Les Pucelles'],['chassagne','Les Chenevottes'],['chassagne','Les Embazées']]]
  ];
  return {rows,catalogues};
})();
