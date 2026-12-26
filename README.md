# Kevin Wine Portfolio

个人葡萄酒酒窖管理：库存、购买记录、推荐清单与个人品饮追踪。

## 本地运行

使用 Node.js 24，在项目目录运行 `node scripts/dev.mjs`，打开 [本地网站](http://127.0.0.1:5188/)。
可通过环境变量 `PORT` 指定端口。开发服务器直接执行 `cloudflare-worker.js`，用本机 SQLite 模拟 D1。
首次运行的测试酒窖为空，推荐页载入种子清单。底图需要受来源限制的 `CARTO_BASEMAP_API_KEY`。

本地回归检查按以下顺序运行。

```sh
node scripts/test-cellar.mjs
node scripts/build-atlas-extended.cjs --require-complete
node scripts/test-wine-atlas.cjs --require-complete
node scripts/audit-atlas-coverage.cjs
```

库存测试使用内存数据库和虚构酒款。地图库重建遇到同名编号副本时，只有内容相同才会跳过。
地图库浏览器测试另需 Playwright，使用 `PLAYWRIGHT_MODULE` 和 `CHROME_PATH` 指定本机安装位置。

## Cloudflare 部署

生产版本使用 Cloudflare Workers、静态资源与 D1 数据库。首次部署会从 `seed-targets.json` 自动导入推荐清单，首次 API 请求会自动建立数据表。

在 Cloudflare 的 Workers & Pages 中通过 GitHub 导入本仓库。首次部署完成后，创建一个 D1 数据库并在 Worker 的 Settings > Bindings 中绑定：

```text
Variable name: DB
D1 database: kevin-wine-portfolio
```

随后重新部署或刷新应用即可完成初始化。

## MVP 功能

- 手动添加酒款，支持多用途分类和风格标签
- 手动添加购买记录并自动增加库存
- 在库存列表里用 1-5 颗星记录个人偏好评分
- Dashboard 显示红白比例、用途比例、库存成本和适饮期提醒
- 每支库存酒可保存归类理由、酒款介绍、最佳适饮期、当前饮用与醒酒建议

## 对话入库

购买新酒后，直接发送酒名、年份、购买价与数量，或发送清晰的正面酒标照片。系统会按个人规则生成：用途分类、酒款介绍、最佳适饮期、当前饮用建议与醒酒方式，并写入库存。

## 数据与恢复

- 本机开发库在 `.wrangler/local/portfolio.sqlite`。早期的 `server.py` 和 `data/kevin-wine.sqlite` 保留用于读取旧版数据。
- 部署前单独导出对应的 D1 数据库并记录部署版本。Git 回退只恢复代码。可以用 `git worktree add --detach ../wine-review <commit>` 在独立目录验证历史版本。
- `GET /api/inventory-audit` 列出总数与瓶号不一致的酒款、异常位置和缺少编号的数量。旧数据有冲突时，先核对实物与购买记录。查询库存不会补建瓶号。
- 新建酒款、购买、酒局、品鉴和流转事件时，可传 `Idempotency-Key`。同一操作重试使用相同的值。重复键返回 409，先回读结果。购买时使用已有酒款，创建酒款时已经计入的数量应避免重复入账。
- 用 `PATCH /api/purchases/:id` 确认到货，用 `POST /api/bottles/:code/consume` 出库。旧订单无法唯一对应瓶号时会返回 409。更正瓶身资料用单瓶 PATCH。合并前的酒款快照保存在 `wine_merge_history`。
- 修改酒款或推荐笔记时可传上次读取的 `expected_notes`。记录已变更会返回 409，请重新读取并合并内容。
- `complete-new-wine-details.cjs` 和 `evaluate-legacy-prices.cjs` 会访问正式站。默认预览，`--apply` 会写入对应批次。执行前核实批次与酒款，快照存于 `.wine-backups/`。

## 推荐配置

个人偏好、红白比例、用途目标、预算区间、扣分项都在：

```text
config/recommendation.json
```

Dashboard 读取配置中的颜色和用途目标。推荐页按清单状态筛选，列出同酒款已品年份。
