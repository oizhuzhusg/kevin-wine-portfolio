# Wine Atlas

## Scope

The atlas uses Leaflet 1.9.4, CARTO raster basemaps, and Open Wine Map / OpenStreetMap features. No inventory or tasting data is mutated by the atlas.

- `static/wine-atlas-data.js`: navigation anchors, normalization, a small sourced Burgundy guide, and safe URL handling.
- `static/wine-atlas.js`: map layers, independent layer switches, country-scoped search, hover details, and links to personal records.
- `cloudflare-worker.js`: public feature retrieval and bounded search. Responses include total counts and truncation flags.

## Reading Flow

At zoom level 14, Burgundy defaults to grand-cru outlines plus any personally linked site. At zoom 15 and above, premier-cru and village boundaries appear. This keeps the first view legible without hiding the user's related records.

Completed viewport data remains visible while a new request is debounced and loaded. Map movement does not rebuild completed winery or parcel layers; redraws occur only when the data, layer setting, personal data, or display zoom band changes. This avoids the visible flashing caused by destroying and recreating every layer on each pan.

Region cards provide sourced core-variety facts, clearly labeled exploration judgments, representative producers, and links back to matching inventory, tasting notes, and purchase targets. They are navigation aids rather than universal style claims or buying recommendations.

## Geographic Integrity

Country, region, and village centers are approximate navigation anchors, not winery addresses or appellation boundaries. Personal producers are never positioned using name hashes or random offsets. A personal record may be linked to an OSM feature using conservative normalized producer-name matching; unbound records remain searchable without invented coordinates. Negociant names such as Dujac Fils & Pere remain distinct from Domaine Dujac.

Public polygons combine OSM named vineyards with 357 INAO / IGN legal-name geometry groups across the twelve Burgundy navigation villages. These are not owner-specific parcels or a legal ownership survey. Shared legal names remain attached to the same geometry; internal boundaries are not invented. The guide contains nineteen sourced site introductions and eight producer introductions in `static/wine-atlas-knowledge.js` and `static/wine-atlas-data.js`. Producer-to-site relations are partial, explicitly sourced, and do not imply sole ownership. Never infer ownership from geometric proximity or a user's wine label.

The supplement is built by `scripts/build-burgundy-boundaries.py` from the IGN WFS `AOC-VITICOLES:aire_parcellaire` layer, checked on 2026-09-17. Paginate in stable `gml_id` order, assert unique IDs and the complete response count, and retain source hashes. The current input has 12,988 unique features. Shapely repairs and unions matching legal-name geometries and calculates interior label anchors. `burgundy-inao.json` records sources, coverage, and the French Open Licence. INAO digital boundaries are informative; official plans remain the reference. The supplement supersedes the narrower `gevrey-inao.json` at runtime.

Grand-cru labels appear from zoom 14; other verified labels from zoom 15, subject to collision avoidance. Personal highlighting and details use conservative village, classification, and climat matching. Village wine must not match a premier-cru site, and identically named climats in different villages remain separate. Personal overlays are read-only and independent of public coverage.

Fifteen countries are supported by the public-data adapter; coverage varies and is not a complete worldwide winery directory. Country search works independently of the visible map bounds. Viewport results are capped at 1000 wineries / 400 vineyards; searches at 50 each, with visible truncation warnings. Classification colors use sourced guides or explicit classification in a public feature name; otherwise classification stays unknown.

## Async State

The nineteen researched site guides now include separate location/comparison, attributed style, and exploration sections, each with source links. Producer descriptions must not be promoted to universal climat traits. Missing style evidence stays explicitly unresolved. Personal exploration judgments are not purchasing thresholds or land-ownership claims. The Chaffots producer page has an inconsistent Climat field, disclosed in the guide rather than copied as fact.

Pointer selection highlights the polygon with its classification color, thicker stroke and stronger fill. Rectangular pointer-focus outlines are suppressed; keyboard focus styling remains. Selection survives pointer exit and layer redraw, and remains visible while opening an associated producer.

Viewport and search requests have separate abort controllers and monotonically increasing request IDs. Navigation invalidates pending requests immediately, including during debounce. Both polygon and winery layers redraw after a successful response. The vineyard toggle does not depend on the winery toggle. Empty results and errors are distinct; failed viewport loads offer retry.

## CARTO Key

The deployment binding `CARTO_BASEMAP_API_KEY` is served through `/api/map-config` with `Cache-Control: no-store`. It is necessarily visible to the browser; CARTO website restrictions are the protection mechanism, not secrecy of frontend configuration. Never commit or print the actual key. `.env.carto.local` is ignored by Git and sits outside static assets.

## Tests

Additional legal-name introductions are authored in `data/atlas-research/*.json`, one independent village group per file. `node scripts/build-atlas-extended.cjs` validates exact INAO names, unique entries, labeled sections, and source-backed producer links, then generates `static/wine-atlas-extended.js`. Load it before `wine-atlas-data.js`. An exact full legal name, never a shortened cross-village name, selects this introduction for hover, details and producer links.

For the 304-name completion batch, use `node scripts/build-atlas-extended.cjs --require-complete` and `node scripts/test-wine-atlas.cjs --require-complete --browser`. The first gate requires all 304 new entries; the second requires all 348 catalogue names to resolve to sourced introductions. These are coverage checks, not automatic factual verification: sources, wine colour, vintage scope and producer ownership still require editorial review.

Run `node scripts/test-wine-atlas.cjs` for data/backend unit tests. Add `--browser` for an isolated Chrome test of local assets against read-only live portfolio APIs, with the new backend exercised against a live Burgundy sample. Add `--live` after deployment to smoke-test actual hosted assets and endpoints. `PLAYWRIGHT_MODULE` can override the installed Playwright module path.

Browser tests cover first polygon rendering, hover, independent layer switches, country-wide search, clicked details, stale responses after country changes, desktop/mobile layouts, and uncaught script errors. Screenshots go to `/tmp/wine-atlas-desktop.png` and `/tmp/wine-atlas-mobile.png`.

## Remaining Coverage Work

Expand producer identities with explicit aliases and verified source coordinates; add village and climat introductions with dated primary sources; obtain licensed authoritative appellation / cadastral datasets before presenting owner-specific parcel outlines. Do not fill unknown geography with guessed points.
# 全量档案扩展（2026-09-17）

- `wine-atlas-catalogue.js` 从当前357组 INAO 边界生成348个独立法定名称档案，不宣称覆盖全球或全部勃艮第。
- 每个名称独立收录等级、法定村庄（一级园）、共用范围、三个最近且不重叠的命名范围、来源。共用边界可切换名称，不推断内部持有界线。
- 距离采用本地等距近似投影、边界到边界距离，四舍五入到10米；不是道路距离、海拔或坡向。源数据误差不因计算精度而消失。
- 原有19篇介绍和25篇官方酒款摘要保留；本轮补充其余304个名称的来源说明，348个法定名称均可打开对应介绍。304篇按 Beaune 37、Chassagne 53、Gevrey/Morey 47、Nuits 39、Pommard/Volnay 53、Meursault/Puligny及白酒特级园33、Chambolle/Vosne/Vougeot及相关特级园42分组维护。
- 每篇说明分为位置、风格/生产商样本、探索建议，并附原始链接。覆盖计数只表示有独立介绍，不表示所有名称都有独立装瓶、完整地质剖面或所有权名册；罕见小地名如 Bois de Chassagne、Côte Rotie 等仍明确保留风味及生产者证据缺口。
- 资料描述归属于具体生产商或注明年份，不将其等同整个地块的固定风格；混酿组成、历史记录和白红酒样本分别标明。
- 官方酒款目录关联不等同土地所有权，也不表示历史上每个年份都生产该款酒。自有与酒商系列分别记录。
- `scripts/audit-atlas-coverage.cjs` 生成逐名称覆盖审计 `docs/wine-atlas-coverage.json`。基础档案完成不代表土壤、风格、种植与酿造研究全部完成，缺项在详情页明确保留。
- 搜索、村庄目录、悬停预览和邻园跳转使用全量档案。相同短名称仍按村庄区分，地图点击只高亮实际地块，不恢复蓝色矩形框。
- 本轮不写入酒窖、位置、购买或品鉴数据库。
