# Gevrey boundary supplement

Retrieved 2026-09-17. Producer: INAO; service: IGN Geoplateforme.
License: Licence Ouverte (`fr-lo` in data.gouv metadata).

- Dataset: https://www.data.gouv.fr/datasets/delimitation-parcellaire-des-aoc-viticoles-de-linao
- Classification: https://www.inao.gouv.fr/en/node/307
- WFS: https://data.geopf.fr/wfs/ows
- Layer: `AOC-VITICOLES:aire_parcellaire`
- Request: WFS 2.0.0 GetFeature, GeoJSON, srsName EPSG:4326,
  bbox `4.94,47.20,4.99,47.24,urn:ogc:def:crs:OGC:1.3:CRS84`, count 2000.
- Full response: 1414 features. Transformation rejects truncated responses.

Run `node scripts/build-gevrey-boundaries.cjs INPUT.json` to regenerate
`gevrey-inao.json`. The output records the input hash and parcel IDs.
Coordinates are retained unchanged; same-name polygons are grouped as
MultiPolygons, not redrawn or interpreted as producer holdings.

34 display groups: 26 named premier cru groups and 8 grand cru denomination
groups. Shared denominations (Chambertin / Chambertin-Clos de Beze and
Charmes-Chambertin / Mazoyeres-Chambertin) are preserved together. These
are not claims about their internal climat dividing lines. Nine grand cru
names are represented, not nine disjoint polygons.

INAO warns that its public digital boundaries are informational; the official
plans are available at town halls or INAO offices. Not all French AOC areas
are digitized. Village lieux-dits continue to use Open Wine Map/OSM, with
their explicit Village labels now recognized. Other unidentified polygons
remain unknown. No ownership relationship is inferred from a boundary.
