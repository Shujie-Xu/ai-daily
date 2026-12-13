# 页间 Verso

中文 AI 媒体阅读器和 AI Daily 历史归档。旧的日报生成、补跑和推送任务已停用。

[打开页间 Verso](https://shujie-xu.github.io/ai-daily/reader/) · [日报首页](https://shujie-xu.github.io/ai-daily/) · [RSS 全文](https://shujie-xu.github.io/ai-daily/feed.xml) · [JSON Feed](https://shujie-xu.github.io/ai-daily/feed.json)

## 阅读与订阅

默认订阅机器之心、量子位、新智元和雷峰网。四家媒体的全文订阅从 GitHub Pages 加载，阅读无需连接树莓派。已有自定义书架保持原样，可在「添加订阅」中补选。AI Daily 只在书架保留存档，按日期可翻阅往期。

页间支持 RSS、Atom、JSON Feed 及本地文件。首页按书架顺序展示各期刊最新一期和普通订阅最新一篇。进入订阅后，期刊可以翻期，普通订阅显示源内全部已加载的文章，按发布时间倒序排列。搜索覆盖已加载的文章。订阅、收藏和偏好保存在本机浏览器，可在书架导出 OPML 迁移订阅地址。用户另行添加的远程订阅由浏览器直接请求，需要 HTTPS 和跨域许可。不能直连时可以导入文件快照。

报道配图只取自当前订阅条目。支持 JSON Feed 的 `image` 与图片附件、RSS 和 Atom 的图片附件、Media RSS 原图与缩略图，以及 HTML 正文内的图片。正文保留图片和段落的先后顺序。没有图片或加载失败时直接排文字，不复用频道标志，也不请求原文页面补图。

## 树莓派同步到 GitHub Pages

树莓派每小时第 0、15、30、45 分钟读取机器之心的 Wechat2RSS 全文、量子位和新智元的公开 WordPress 正文，以及雷峰网官方 RSS。各源按原文链接去重，保留最近 60 篇。空响应或请求失败保留该源上次成功的内容。上游可能延迟发稿。

`gh-pages` 分支的 `docs/channels/<key>.json` 是公开的 JSON Feed，key 见 `src/channels.mjs`。订阅保留原文、图片顺序和原文链接，不调用模型。长期有效的图片使用原站地址。量子位文章内使用头条临时地址的图片在有效时保存原文件，单图上限 12 MiB。对应文章退出订阅后移除当前站点的图片副本，Git 历史仍会保留已发布内容。请勿在此目录加入私有订阅或个人数据。

每轮只提交有变化的订阅和关联图片。页间打开时读取当前版本，在每个整刻过两分钟检查更新，后台标签页回到前台时补查。实际可见时间还取决于 Pages 部署及缓存。

同步程序需要 Node.js 22 和 Git。用 `npx esbuild src/sync.mjs --bundle --platform=node --format=esm --target=node22 --outfile=tmp/publish.mjs` 构建。将构建产物放在树莓派专用的 `gh-pages` 克隆目录外，从该克隆根目录运行 `node ../publish.mjs`。发布账号需有推送该分支的权限。可用稀疏检出，只检出 `docs/channels`。

现有部署用 `systemctl --user list-timers verso-sync.timer` 查看下次运行时间，用 `journalctl --user -u verso-sync.service` 查看每轮日志。

## 给发布者

标准 JSON Feed 1.1 的条目可以用可选的 `_edition` 声明期刊结构。示例如下。

```json
{
  "version": "https://jsonfeed.org/version/1.1",
  "title": "山海周刊",
  "items": [{
    "id": "2026-01-01/coast",
    "title": "海岸线的冬天",
    "date_published": "2026-01-01T09:00:00+08:00",
    "content_text": "从北岸出发，沿着潮线往南走。",
    "_edition": { "version": 1, "date": "2026-01-01", "section": "旅行", "category": "随笔", "context": "冬季专栏第一篇。" }
  }]
}
```

同一源内，`date` 标识期次，连续同名的 `section` 组成板块，数组顺序决定阅读顺序。每期第一篇为头条。可选的 `headline` 与 `subhead` 只影响头版展示，详情页始终使用原始 `title`。`category` 是文章分类，`context` 是文末背景。图片和音视频使用标准 `image` 和 `attachments` 字段。

未写 `version` 时按第 1 版读取。遇到未知版本、缺少期次或日期无效时，文章仍可在该订阅的「未分期文章」或普通文章列表中找到。RSS 和 Atom 使用同一套动态与正文编排。

## 共享渲染内核

`src/core.mjs` 是统一入口。网页和原生客户端负责请求、存储与绘制。内核负责格式解析、相对地址、纯文本、媒体和版面结构，输入输出都能通过 JSON 传递。

```js
import { parseSubscription, layout, article } from './src/core.mjs';

const feed = parseSubscription(text, sourceId, responseUrl);
if (feed.format !== 'opml') {
  const plan = layout(feed.items, { mode: 'timeline' });
  const first = plan.sections[0]?.items[0];
  if (first) console.log(article(first));
}
```

- `parseSubscription(text, sourceId, responseUrl)` 接受原始文本。用稳定的来源标识生成文章 ID，用重定向后的 URL 解析相对链接。第三个参数默认是来源标识。RSS、Atom 和 JSON Feed 返回 `{ format, title, items }`，OPML 返回去重的 `{ format: 'opml', sources }`。用 `exportOPML(sources, title)` 导出订阅地址，文件标题可省略。
- `normalize(feed, sourceId)` 接受已解码的 JSON Feed 对象。日报发布脚本和往期阅读使用 `edition(archive, baseUrl)` 将旧归档转换为同一格式的条目。
- `latest(items)` 取单个订阅的最新一期或最新一篇，返回不带历史目录的首页内容。
- `layout(items, { mode, date, query })` 输出 `issues`、`date`、`leadId` 和有序的 `sections`。单源期刊使用 `edition`，混合动态使用 `timeline`，收藏顺序使用 `saved`。
- `article(item)` 输出标题和有序内容块，类型包括 `paragraph`、`context`、`source`、`image`、`audio` 和 `video`。

网页客户端使用 Svelte 5，由 esbuild 编译。点「速览」逐篇浏览摘要，横滑或用左右方向键翻篇，点底部进度条跳转。点「正文」切换全文，点配图查看原图。向下拖动顶部工具栏可关闭阅读页。最近 50 篇的阅读位置保存在本机。按 ⌘K 或 Ctrl+K 打开搜索。

安装依赖后执行 `npm test`。运行 `npm run core` 生成可嵌入 JavaScriptCore 等引擎的单文件 `tmp/folio.js`，加载后通过全局对象 `Folio` 调用上述函数。运行 `npm run feeds` 会生成网页使用的 ES 模块。

## 架构

```
src/channels.mjs             ← 内置订阅和同步快照
src/sync.mjs                 ← 同步原文和临时图片到 GitHub Pages
config/sources.yaml          ← 旧日报的数据源与搜索维度
config/prompts/daily-run.md  ← agent 日常运行入口提示词
src/fetch/                   ← 数据抓取脚本
src/pipeline/                ← 合并、去重、清理
src/render/                  ← HTML、RSS 和 JSON Feed 生成
src/core.mjs                 ← 跨平台内核入口与内容编排
src/formats.mjs              ← RSS、Atom、JSON Feed 与 OPML 的解析
src/edition.mjs              ← 日报归档到期刊条目的转换
src/reader/                  ← 页间网页客户端
state/                       ← 跨次去重状态（seen-urls.json, seen-events.json）
tmp/                         ← 中间产物（不提交）
docs/                        ← 静态站点输出（gh-pages 分支，不在 main）
```

## 旧日报目录结构

```
ai-daily/
├── config/
│   ├── sources.yaml          # 数据源 + 搜索维度（主配置）
│   ├── entities.yaml         # 实体追踪列表
│   └── prompts/
│       └── daily-run.md      # 日常 agent 运行提示词
├── src/
│   ├── fetch/
│   │   ├── tavily.js         # Tavily 搜索抓取
│   │   ├── rss.js            # RSS 批量抓取
│   │   ├── parallel.js       # 并行内容抓取
│   │   └── weak-signal.js    # 弱信号查询生成
│   ├── pipeline/
│   │   ├── merge.js          # 合并 + 去重 + 时间窗口过滤
│   │   ├── clean-events.js   # 清理过期 seen-events
│   │   └── clean-audio.js    # 清理过期音频文件
│   └── render/
│       └── generate.js       # HTML 渲染 + 推送 gh-pages
├── state/
│   ├── seen-urls.json        # 跨次去重 URL 集合
│   ├── seen-events.json      # 跨次去重事件集合
│   └── source-health.json    # RSS 源健康状态
├── .env.example              # 环境变量示例
├── .gitignore
└── package.json
```

## 旧日报配置

| 需要改什么 | 改哪个文件 |
|---|---|
| 添加/删除新闻源或 RSS | `config/sources.yaml` → `sites` |
| 调整搜索维度或关键词 | `config/sources.yaml` → `dimensions` |
| 追踪新实体（公司/人物） | `config/entities.yaml`（`entities[]` + `site_hints`） |
| 调整定向查询模板 / themes | `config/entities.yaml`（`search_templates`, `themes`） |
| 修改 agent 日常提示词 | `config/prompts/daily-run.md` |
| 修改搜索参数（深度、时间窗口） | `config/sources.yaml` → `search_api` |

## 本地运行旧日报

```bash
cp .env.example .env        # 填入 API keys
npm install

# 抓取
npm run fetch               # Tavily 搜索 → tmp/tavily-results.json
npm run fetch:rss           # RSS 批量 → tmp/rss.json
npm run fetch:weak          # 实体定向查询生成 → tmp/weak-signal-queries.json

# 合并去重（npm 脚本传参需要 -- 分隔）
npm run merge -- tmp/tavily-results.json tmp/rss.json
# 或直接：node src/pipeline/merge.js tmp/tavily-results.json tmp/rss.json

# 渲染（默认读 tmp/merged.json，写到 docs/）
npm run render
npm run render:push         # 渲染 + 通过 git worktree 推送到 gh-pages 分支
npm run feeds               # 用本地 docs/index.html 与 docs/data/ 重建订阅和阅读器
```

### 推送机制

发布时先合并归档再生成订阅。为兼容仍在使用旧脚本的日更任务，`gh-pages` 上也保留 `.github/workflows/feeds.yml`，在日报数据或首页更新后从 `main` 读取当前生成器，按需重建。修改此工作流时需同时更新两个分支。

`render:push` 在 `$TMPDIR` 下临时 checkout `gh-pages` 分支，把本地 `docs/` 复制进去，commit + push 后清理 worktree。main 分支永远不会被污染。

## 防熵规则

- **不要把 `tmp/` 或 `docs/` 提交到 main 分支** — `.gitignore` 已排除
- **`docs/` 只在 gh-pages 分支** — `generate.js --push` 自动处理
- **API keys 只放 `.env`，绝不进 git** — `.env` 已在 `.gitignore`
- **新数据源先加 `config/sources.yaml`，不要散落在脚本里**

## GitHub Pages

静态站点在 `gh-pages` 分支的 `docs/` 目录下。

- repo Settings → Pages → Source: `gh-pages` 分支，`/docs` 目录
- `npm run render:push` 自动提交并推送 gh-pages
- 音频文件由 GitHub Actions `clean-audio.yml` 定期清理（保留 45 天）
