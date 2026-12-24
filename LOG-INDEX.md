# LOG-INDEX — dsh-whale-widget

> 轻量索引。排查问题时先读本文件定位，再按行号 / HASH 精准读 `LOG.md` 的对应段落，
> **不要全量读 LOG.md**。

格式：`日期 | 变更行为 | 所在 LOG 行号 | HASH`

| 日期 | 变更行为 | LOG 行号 | HASH |
|------|----------|----------|------|
| 2026-09-30 | 修复 client.js 客户端入口格式（ESM → `window.__ModuleLoader__.load`），并整份恢复 desktop profile 的 `cordis.patch.yml` | LOG.md:7 | `ec9cdb` |
| 2026-10-10 | 修复用量气泡文字溢出：文本块改锚椭圆形中心 + 显式宽度，新增 `fitBubbleText()` 按实测尺寸自缩，四角永不越出椭圆 | LOG.md:54 | `wip-bubble-fit` |
| 2026-11-04 | 修复官方余额源崩溃（`余额服务异常: createHash is not defined`）：补 `import { createHash } from 'node:crypto'`，官方分支首次被走到才暴露 | LOG.md:100 | `wip-createhash` |
| 2026-12-24 | 新增 Vercel Token Pass 订阅用量源（`/v1/credits`：月剩% + 5h剩% + 重置倒计时，自动跟随 `vercel-ai-gateway`）；工作区此前未提交的 GCP 赠金池与气泡自适应改动一并入库 | LOG.md:138 | `wip-vercel-token-pass` |
| 2026-12-24 | Vercel 源改「已用%」口径（主=月已用%，第二行=5小时已用%），气泡第二页改为专用用量明细（无峰谷/无美元消费金额） | LOG.md:163 | `wip-vercel-usedpct` |
| 2026-12-24 | Vercel 第二页重排为月度套餐卡：大数字=月剩余%，说明行=当月套餐剩余额度，底行灰字=当月套餐还剩N天到期；全单行不折行，去掉重复的 5 小时信息 | LOG.md:183 | `wip-vercel-monthly-card` |
| 2026-12-24 | Vercel 第二页三行版：当月套餐剩余额度移到百分比左侧同一行（深蓝说明+绿色大数字），底部只留唯一灰字到期倒计时；移除 extraEl，第一页保持原设计 | LOG.md:203 | `wip-vercel-card-inline` |
| 2026-12-24 | 第一页改回：大字=5小时额度剩余%、小字=还剩…重置；第二页说明缩短为「月额度」并放大字号（cap 62u / val 118u），fit 0.78→0.93 | LOG.md:222 | `wip-vercel-5h-main` |
| 2026-12-24 | 第一页第一行=模型提供商名 Vercel AI Gateway；第二行左「5小时使用」右已用%（paintMainAmount/动画同步）；第三行重置倒计时不变；第二页未动 | LOG.md:239 | `wip-vercel-provider-label` |
