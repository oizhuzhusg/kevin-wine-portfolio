"""Build a reproducible INAO snapshot; requires Shapely 2.1.2."""
import hashlib
import json
import math
import sys
from pathlib import Path
from shapely.geometry import shape, mapping
from shapely.ops import unary_union, transform, polylabel
from shapely import make_valid

ROOT = Path(__file__).resolve().parents[1]
pages = [json.loads(Path(p).read_text()) for p in sys.argv[1:]]
features = [f for page in pages for f in page['features']]
assert len(features) == len({f['id'] for f in features}) == int(pages[0]['numberMatched']), 'Missing or repeated WFS pages'
villages = {'Gevrey-Chambertin':'gevrey', 'Morey-Saint-Denis':'morey', 'Chambolle-Musigny':'chambolle', 'Vougeot':'vougeot', 'Vosne-Romanée':'vosne', 'Nuits-Saint-Georges':'nuits', 'Beaune':'beaune', 'Pommard':'pommard', 'Volnay':'volnay', 'Meursault':'meursault', 'Puligny-Montrachet':'puligny', 'Chassagne-Montrachet':'chassagne'}
grand_villages = {
    **{n:['gevrey'] for n in ['Chambertin','Chambertin-Clos de Bèze','Chapelle-Chambertin','Charmes-Chambertin','Griotte-Chambertin','Latricières-Chambertin','Mazis-Chambertin','Mazoyères-Chambertin','Ruchottes-Chambertin']},
    **{n:['morey'] for n in ['Clos Saint-Denis','Clos de la Roche','Clos de Tart','Clos des Lambrays']},
    'Bonnes-Mares':['chambolle','morey'], 'Musigny':['chambolle'], 'Clos de Vougeot ou Clos Vougeot':['vougeot'],
    **{n:['vosne'] for n in ['Echezeaux','Grands-Echezeaux','La Grande Rue','La Romanée','La Tâche','Richebourg','Romanée-Conti','Romanée-Saint-Vivant']},
    'Montrachet':['puligny','chassagne'], 'Bâtard-Montrachet':['puligny','chassagne'], 'Chevalier-Montrachet':['puligny'], 'Bienvenues-Bâtard-Montrachet':['puligny'], 'Criots-Bâtard-Montrachet':['chassagne']}
groups = {}
for f in features:
    denominations = f['properties']['denom'].split(',')
    names = [n for n in denominations if n in grand_villages]
    grade = 'grand' if names else 'premier'
    if not names:
        names = [n for n in denominations if ' premier cru ' in n and n.split(' premier cru ')[0] in villages]
    if not names:
        continue
    # Preserve shared denominations as one group, without inventing internal borders.
    key = tuple(sorted(names))
    group = groups.setdefault(key, {'parts':[], 'ids':[], 'grade':grade})
    geometry = make_valid(shape(f['geometry']))
    assert geometry.geom_type in ('Polygon','MultiPolygon')
    group['parts'].append(geometry)
    group['ids'].append(f['id'])

out = []
sx, sy = 111320 * math.cos(math.radians(47.1)), 111320
for names, group in sorted(groups.items()):
    geometry = unary_union(group['parts'])
    assert geometry.is_valid
    polygons = list(geometry.geoms) if geometry.geom_type == 'MultiPolygon' else [geometry]
    largest = max(polygons, key=lambda p:p.area)
    projected = transform(lambda x,y:(x*sx,y*sy), largest)
    anchor = polylabel(projected, tolerance=1)
    lng, lat = anchor.x/sx, anchor.y/sy
    ids = sorted({v for n in names for v in (grand_villages[n] if n in grand_villages else [villages[n.split(' premier cru ')[0]]])})
    short = [n.split(' premier cru ')[-1].replace('Clos de Vougeot ou Clos Vougeot','Clos de Vougeot') for n in names]
    west,south,east,north = geometry.bounds
    out.append({'id':'inao/burgundy/'+hashlib.sha256('|'.join(names).encode()).hexdigest()[:16], 'name':' / '.join(names), 'displayName':' / '.join(short), 'appellations':list(names), 'villages':ids, 'grade':group['grade'], 'source':'INAO / IGN', 'sourceUrl':'https://www.data.gouv.fr/datasets/delimitation-parcellaire-des-aoc-viticoles-de-linao', 'geometry':mapping(geometry), 'bounds':{'south':south,'west':west,'north':north,'east':east}, 'labelPoint':[lat,lng], 'areaM2':round(geometry.area*sx*sy), 'parcelIds':group['ids']})
metadata = {'retrieved':'2026-09-17', 'license':'Licence Ouverte (fr-lo)', 'layer':'AOC-VITICOLES:aire_parcellaire', 'bbox':[4.72,46.90,5.01,47.245], 'sortBy':'gml_id', 'inputCount':len(features), 'inputHashes':[hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in sys.argv[1:]], 'vineyards':out}
assert all(any(v in f['villages'] for f in out) for v in villages.values())
(ROOT/'burgundy-inao.json').write_text(json.dumps(metadata,ensure_ascii=False,separators=(',',':'))+'\n')
print(json.dumps({'areas':len(out),'coverage':{v:sum(v in f['villages'] for f in out) for v in villages.values()}},ensure_ascii=False))
