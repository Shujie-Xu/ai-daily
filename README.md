# AI Daily

每日 AI 新闻摘要 — 自动抓取、渲染、推送至 GitHub Pages。

[打开 Folio](https://shujie-xu.github.io/ai-daily/reader/) · [日报首页](https://shujie-xu.github.io/ai-daily/) · [RSS 全文](https://shujie-xu.github.io/ai-daily/feed.xml) · [JSON Feed](https://shujie-xu.github.io/ai-daily/feed.json)

## 阅读与订阅

RSS 每期一条，带全文、原文链接和固定期次地址。JSON Feed 每篇一条。两者保留最近 14 期，更早的日报可以在 Folio 的期次菜单中按需打开。

Folio 支持 RSS、Atom、JSON Feed 及本地文件。期刊保留作者编排，动态按发布时间倒序排列。搜索覆盖已加载的文章。订阅、收藏和偏好保存在本机浏览器，可在书架导出 OPML 迁移订阅地址。网页直接请求源站，需要 HTTPS 和跨域许可。不能直连时可以导入文件快照。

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
    "_edition": { "date": "2026-01-01", "section": "旅行", "category": "随笔", "context": "冬季专栏第一篇。" }
  }]
}
```

同一源内，`date` 标识期次，连续同名的 `section` 组成板块，数组顺序决定阅读顺序。`category` 是文章分类，`context` 是文末背景。图片和音视频使用标准 `image` 和 `attachments` 字段。省略期次的内容仍可在动态里阅读。

## 共享渲染内核

`src/core.mjs` 是纯 JavaScript 模块，不依赖 DOM、网络、数据库或 Node API。各平台自行读取订阅、解析 XML、处理 HTML 并解析相对地址，再调用三个函数。输入输出均可通过 JSON 传给原生视图。

- `normalize(feed, source)` 接收带纯文本正文与绝对地址的 JSON Feed 对象和稳定的来源标识，返回统一的文章模型。
- `layout(items, { mode, date, query })` 输出期次、板块和有序条目。`mode` 可选 `edition`、`timeline` 或 `saved`。
- `article(item)` 输出标题和有序内容块，类型包括 `paragraph`、`context`、`source`、`image`、`audio` 和 `video`。

网页适配层在 `src/reader/`。用 `node --test src/core.test.mjs` 可在无浏览器环境验证内核。

## 架构

```
config/sources.yaml          ← 所有数据源、RSS 地址、搜索维度
config/prompts/daily-run.md  ← agent 日常运行入口提示词
src/fetch/                   ← 数据抓取脚本
src/pipeline/                ← 合并、去重、清理
src/render/                  ← HTML、RSS 和 JSON Feed 生成
src/core.mjs                 ← 跨平台内容编排
src/reader/                  ← Folio 网页客户端
state/                       ← 跨次去重状态（seen-urls.json, seen-events.json）
tmp/                         ← 中间产物（不提交）
docs/                        ← 静态站点输出（gh-pages 分支，不在 main）
```

## 目录结构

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

## 常见改动去哪改

| 需要改什么 | 改哪个文件 |
|---|---|
| 添加/删除新闻源或 RSS | `config/sources.yaml` → `sites` |
| 调整搜索维度或关键词 | `config/sources.yaml` → `dimensions` |
| 追踪新实体（公司/人物） | `config/entities.yaml`（`entities[]` + `site_hints`） |
| 调整定向查询模板 / themes | `config/entities.yaml`（`search_templates`, `themes`） |
| 修改 agent 日常提示词 | `config/prompts/daily-run.md` |
| 修改搜索参数（深度、时间窗口） | `config/sources.yaml` → `search_api` |

## 本地运行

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
