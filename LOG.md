# LOG — dsh-whale-widget 变更日志

> 只追加，不改写历史条目。轻量索引见 `LOG-INDEX.md`。
> 检索方式：先读 `LOG-INDEX.md` 定位，再按 HASH / 行号精准读本文件的对应段落。

---

## 2026-09-30 — 修复 0.2.0 客户端入口格式，导致 DSH 启动崩溃

**现象**
- 官方版 DSH `0.2.0-rc.2`（安装于 `D:\DSH`，desktop profile）重启后弹窗：
  ```
  web boot: 1 entry did not activate
  dsh-whale-widget: import failed (see console for the import error)
  ```
- 渲染进程控制台报：`Uncaught SyntaxError: Unexpected token 'export'`
  （`dsh-app://app/plugins/??dsh-whale-widget/client.js&rev=…:22`）
- 用户点了「禁用第三方插件、备份 profile patch 并重启」，结果**所有**插件配置被清空。

**根因**
- 为适配 0.2.0 新写的 `client.js` 用了 ESM 语法（`export const inject = []`、
  `export function apply()`）。但 DSH 的客户端插件**不是 ESM**，而是交给
  `window.__ModuleLoader__.load({ id, factory })` 的工厂函数（参见
  `dsh-approval-gate/client.js` 同款外壳）。
- 各插件的 `client.js` 会被并进同一个 plugins 聚合包统一解析，因此这一个文件
  解析失败会连累**全部**客户端插件不加载 —— 这才是"插件好像全被禁用"的直接原因。

**改动**
- `client.js`：改写为 `window.__ModuleLoader__.load({ id: 'dsh-whale-widget', factory })`，
  在 `exports.default / exports.apply / exports.inject` 上导出插件对象；
  原有的 `/dsh-whale/widget.js` 注入逻辑逐字保留（`inject: []`、`apply` 即注入）。
- `$DSH_HOME\profiles\desktop\cordis.patch.yml`：用崩溃前的备份
  `cordis.patch.yml.bak-1790770881339`（内容最后修改于 19:10）整份恢复，
  找回模型 provider（commandcode / packapi）、默认模型、权限预设、
  mcp-manager 插入项、notify-win / image-gen / mimo-adapter / media-bridge /
  better-sidebar / session-title 等全部配置。

**验证**
- `node --check client.js` ✅、`node --check lib/index.js` ✅
- 重启 DSH：5 个进程稳定运行，`%APPDATA%\@deepseek-ai\dsh-desktop\logs\`
  **无新增 crash 日志**（仅剩 20:21 那份旧记录）。
- 恢复后的 patch 内容与备份经 `git diff --no-index` 比对**零内容差异**（仅行尾 CRLF/LF）。

**涉及文件**
- `E:\WorkSpace\dsh-whale-widget\client.js`（本次改写）
- `E:\WorkSpace\dsh-whale-widget\package.json`（0.2.0 适配：新增 `exports["./client"]`
  与 `dsh.client`，同一批改动，本次未再动）
- `E:\WorkSpace\dsh-whale-widget\lib\index.js`（widget.js 注入去掉 `defer`、加
  `?v=5` 版本参数，同一批改动，本次未再动）
- `C:\Users\Vanem\.dsh\profiles\desktop\cordis.patch.yml`（DSH 侧配置，不在本仓库内）

---

## 2026-10-10 — 修复气泡文字溢出（"鲸鱼娘"用量气泡折行撑破椭圆）

**现象**
- 点鲸鱼弹出气泡、再点一下切到随机台词里的用量段
  （`当前时间段为:` / `空闲时段 · 距高峰 1d9h` / `已用 29.0% · 剩 71.0%`）时，
  第三行整个掉到白色气泡下沿以外、第一行顶到气泡上方 —— 用户截图可复现。

**根因（两条叠加，只调字号治不好）**
1. `.dshwv-text` 是绝对定位（`left:44.25%`）却没给宽度，**可用宽度被压成
   `容器宽 - left ≈ 0.5575 × base`**，`.dshwv-wrap` 上写的 `max-width:560u` 实际只剩
   ~188px，长倒计时被逐字折成 3 行、提示行折成 2 行。实测文本块高 189px，
   而气泡椭圆内可用高只有 147px。
2. 字号与位置全是固定几何（气泡背景是固定 viewBox 1026×700 的 SVG），
   内容行数一浮动就必然越界；文本块中心还比椭圆中心低 19/700 单位。

**改动（`lib/index.js`，仅动注入脚本 `WIDGET_JS`，宿主侧逻辑未碰）**
- `.dshwv-text`：显式 `width:740u`；锚点改到椭圆中心（`left:44.25%` / `top:35.2857%`）；
  transform 追加 `scale(var(--dshwv-fit,1))`（左侧翻转分支同步追加）。
- 三行子元素 `width:fit-content` + `margin:auto` 水平居中：换行宽度可预测，
  同时能测到"内容自然宽"。行宽上限取 **620u** —— 实测折中值：
  椭圆四角约束下越宽越吃亏，700u 会**更早**触发缩放（同一段文案 fit 0.726 → 0.775），
  560u 及以下则把倒计时逼成 3 行。
- 新增 `fitBubbleText()`：实测三行内容宽高，按椭圆几何
  （`cx454 cy247 rx373 ry232`，描边 18 两侧各占 9）反算缩放系数，
  要求矩形四角落在椭圆内并留 6% 余量，只缩不放（写 `--dshwv-fit`）。
  调用点：`applyBubbleLines` / `setHint` / `showCostBubble` / `animateAmount`（数字滚动逐帧）/ `setScale`。

**验证**
- 诊断脚手架 `.agent_tmp/whale-diag/build-test.mjs`：从本文件提取 `WIDGET_JS`，
  注入探针生成离线复现页（`file://`），直接用 DOM 实测三行子元素并集矩形的四角
  是否落在椭圆内（测量前临时关掉 transform 过渡，避免读到过渡中间值）。
- 修复前：cc 用量段 `maxEllipseValue = 2.475`（严重越界）；修复后：`0.884`（`< 1`，余量 6%）。
- 回归矩阵：12 类内容 × 8 档缩放（0.6–2.5）= 96 组，消耗泡泡 5 类 × 5 档 = 25 组，
  **0 组越界**，最小 `fit = 0.656`（最坏情况字号缩到约 2/3，仍清晰可读）。
  另验证对字体族变化免疫（fit 基于实测尺寸，字体变了会自动重算）。
- `node --check lib/index.js` 通过。

**生效方式**
- 插件以 `link:E:/WorkSpace/dsh-whale-widget` 挂在 desktop profile；
  `WIDGET_JS` 是宿主模块加载时读进内存的常量 —— **改完必须重启 DSH**，刷新页面无效。

**涉及文件**
- `E:\WorkSpace\dsh-whale-widget\lib\index.js`（本次全部改动）
- `E:\WorkSpace\.agent_tmp\whale-diag\build-test.mjs`（本次新增的诊断脚手架，`.agent_tmp` 已 gitignore；
  以后改气泡排版可 `node build-test.mjs` 重建复现页再量）

## 2026-11-04 · fix: DeepSeek 官方余额源崩溃（createHash 未定义）

**现象**
- 切到 DeepSeek 官方服务后，右下角鲸鱼娘气泡显示 `DeepSeek 余额 / --`，第二行
  `余额服务异常: create`（气泡宽度把完整 message 裁掉了）。

**定位**
- 直接请求挂件接口 `GET /dsh-whale/balance.json`，返回：
  `{"ok":false,"code":"ERROR","error":"余额服务异常: createHash is not defined"}`
- 该文案来自 `getBalance()` 的 catch 分支（lib/index.js:2416），说明 `getBalancePayload()`
  整个 reject 了，而不是走 `{ok:false, code:'HTTP'|'NO_KEY'}` 这类正常失败分支。
- 崩溃点：`fetchBalance()`（2034）与 `fetchAccountBalance()`（1979）里的
  `accountTag: createHash('sha256')...` —— **文件从未 import `createHash`**
  （头部只有 fs / os / path / fileURLToPath）。
- 为什么以前不炸：`DEFAULT_DATA_SOURCE = 'commandcode'`，`.dshw-provider.json` 之前记忆的
  也是 commandcode，官方分支从未被走到；7eeea57 引入 createHash 时就带着这个洞。
  今天 `.dshw-provider.json` 被写成 `official`（2026-11-04T13:00:20Z），一进官方源立刻触发。

**修复**
- 头部补一行 `import { createHash } from 'node:crypto'`。

**验证**
- `node --check lib/index.js` → exit 0。
- 触发热重载后请求 `/dsh-whale/balance.json`：
  `{"ok":true,"totalBalance":7.43,"currency":"CNY","balanceSource":"apikey","source":"official",...}`
- 等过 25s 缓存 TTL 再请求一次（updatedAt 13:03:19Z），仍是 ok:true →
  真实请求路径成功，不是缓存假象。

**生效方式**
- link 包改动**不会**自动重载：HMR 只在「下一次 profile 重新组合」时替换已链接包的目标。
  本次做法：给 `profiles/desktop/cordis.patch.yml` 追加一行注释触起重组合，验证通过后
  已用备份原样还原（当前内容与改动前逐字节一致）。
- 日常等价操作：改完 whale-widget 后重启 DSH，或在插件管理里触发一次 profile 重组。

**涉及文件**
- `E:\WorkSpace\dsh-whale-widget\lib\index.js`（+1 行 import）
- `C:\Users\Vanem\.dsh\profiles\desktop\cordis.patch.yml`（临时触发行已还原；
  备份 `cordis.patch.yml.bak-before-whale-fix-20261104`）

## 2026-12-24 — feat: Vercel Token Pass 订阅用量数据源（+ 工作区此前未提交的 GCP 赠金池改动一并入库）

**背景**
- 用户当前模型走 `vercel-ai-gateway` 的 `deepseek/deepseek-v4.1-flash`（订阅版），要求鲸鱼娘读取剩余额度。

**调研**
- GitHub 找到直接相关的 DSH 插件 `gaoliang/dsh-vercel-token-pass`、OpenChamber 扩展 `kydorn/openchamber-vercel-usage`、Egern 小部件 `usxs/egern-vercel-token-pass` 等（均为 MIT）。
- 共同实测口径：`GET https://ai-gateway.vercel.sh/v1/credits`（Bearer 标准 AI Gateway key；Token Pass 专属 key 返回 403）→ `{ balance, total_used, token_pass:{ granted, remaining, resets_at, window:{ limit, used, started_at, resets_at } | null } }`。
- 真实响应核对（2026-12-24）：granted=5、remaining≈4.965、resets_at=2027-01-23；window.limit=1、used≈0.035、resets_at 为 5 小时后 → 主显示月剩 99.3%、5h 剩 96.5%。
- 结论：Vercel 只有 5h + 月度两个口径，没有周额度字段。

**改动**
- lib/index.js：新增 `fetchVercelTokenPass()` / `buildVercelPayload()`；`detectSource` 增加 provider 含 vercel 或 `vercel-*` 前缀 → `'vercel'`；`getBalancePayload` 加 vercel 分支；`normalizeDataSource` / `normalizeUsageChoice` / `readLastProvider` 支持 `'vercel'`；`settleTurn` 对 vercel 不弹每轮消耗。
- 客户端（WIDGET_JS）：菜单加「Vercel Token Pass 用量」；新增 source `vercel` 的 label / 主数字 / 副行 / 气泡（5h 剩% + 月剩% + 重置倒计时）；`state.vc` 明细；`widget.js?v=5` → `v=6`。
- 边界：`window=null` 仅显示月度；无 `granted` 退回剩余金额（不编造百分比）；`limit=0`/缺失不产生 NaN；`token_pass=null` 且有 `balance` 时退回 AI Gateway 余额；401/403/429/5xx 分类提示（403 专门提示换普通 key）。
- `tools/test-vercel-token-pass.mjs`（新增 7 项集成测试）；`tools/test-gcp-credit.mjs` 回归通过。

**验证**
- `node --check lib/index.js` 通过；两套测试全部 PASS。
- 触发 profile 重组（临时向 cordis.patch.yml 追加注释再还原，SHA256 与原始一致）后：`.dshw-provider.json` 记为 `vercel`；真实 DSH Web 页面（已登录）请求 `/dsh-whale/balance.json` 返回 `{"ok":true,"source":"vercel","totalBalance":99.3,"display":"percent","currency":"USD","todayUsage":96.5,...}`；DOM 显示 `Vercel Token Pass / 99.3% / 5h剩 96.5%`。

**涉及文件**
- lib/index.js、README.md、tools/test-vercel-token-pass.mjs、LOG.md、LOG-INDEX.md

## 2026-12-24 — fix: Vercel 源改「已用%」口径 + 重设计气泡第二页

**用户反馈**
- 鲸鱼娘上的大数字被误读成「今天用了 99 刀」；实际是百分比，不是美元金额（USD 只是 Vercel 额度记账单位的货币标签）。
- 要求：主数字改为已使用百分比；第二行改成「5小时已用百分之多少」；不要出现「用了多少刀」；Vercel 无峰谷定价，不要显示空闲/高峰时段；把点气泡后的第二页重新设计成有用的信息。

**改动（lib/index.js）**
- `buildVercelPayload`：主数字 `totalBalance` 改为月度已用% `monthlyUsedPct`（缺月度时退 `fiveHourUsedPct`）；`todayUsage` 改为 5h 已用% `fiveHourUsedPct`；Token Pass 模式下不下发 `isPeak` / `peakNextChangeAt`。
- 客户端标签：Token Pass 模式为「Vercel 月已用」（`display=amount` 的旧格式回退为「Vercel 剩余额度」）；第二行 hint 为 `5小时已用 X%`。
- 新增 `buildVercelLines()`：Token Pass 的气泡第二页固定显示 `Vercel Token Pass` / `月已用 X%` / `5小时已用 Y% · 重置倒计时`；无峰谷文案，无 USD 消费金额。credits 回退仅显示「Vercel AI Gateway 赠金 / 余额 / 当前可用余额」；缺 granted 的旧格式只报剩余金额不编百分比。
- 气泡点击：Vercel 源固定走 `buildVercelLines()`（不再随机台词/峰谷页），其它源保持原随机台词。
- `widget.js?v=6` → `v=7`；`tools/test-vercel-token-pass.mjs` 断言同步（主数字=月度已用%，hint=5h 已用%）。

**验证**
- `node --check lib/index.js` 通过；`tools/test-vercel-token-pass.mjs` 7/7、`tools/test-gcp-credit.mjs` 6/6 通过。
- 重载后真实页面：主界面 `Vercel 月已用 1.6%` / `5小时已用 8.1%`；点鲸鱼再点气泡 → `Vercel Token Pass | 月已用 1.6% | 5小时已用 8.1% · 重置 4h11m`；气泡 fit≈0.84，截图确认排版正常无溢出。

**同轮环境处理（不在本仓库）**
- DSH 0.3 后第三方 `dsh-mcp-manager` 0.6.0 报 `cannot get property "root" without inject`（之后还有 `e.tools.schemas is not a function`）。已将 `~/.dsh/mcp-servers.json` 的 9 个服务器迁移到官方 `@deepseek-ai/dsh-mcp-manager` 的 `config.servers`（profile `cordis.patch.yml`，移除第三方 insert 行），官方管理器已注册 116 个 `mcp__` 工具；`filmcraft` 的 `D:\Program Files\FilmCraft\filmcraft-cli.exe` 不存在，需重装/改路径；`rea` 仍为 disabled。

## 2026-12-24 — fix: Vercel 第二页重排为「月度套餐卡」（4 行单行版）

**用户反馈**
- 第二页 `5小时已用 8.1% · 重置 4h11m` 被折成两行，"重置"和倒计时断开，看不清；且第一页已经有 5 小时信息，第二页再放 5 小时是重复。
- 要求：去掉第二页的 5 小时；大数字显示月剩余；把"当月套餐剩余额度"放到原来 5 小时那一行的位置；最底灰字只显示"当月套餐还剩几天到期"；不要出现两行折断。

**改动（lib/index.js）**
- 气泡文字从 3 行扩到 4 行：新增 `extraEl`（默认隐藏，不影响其它源的三行布局）；`fitBubbleText()`、`applyBubbleLines()`、`restoreBubbleLines()`、`showCostBubble()` 同步处理第 4 行；新增样式 `S → dshwv-sub`（灰蓝说明文字）。
- `buildVercelLines()` 重写为月度套餐卡（Vercel 专用第二页）：
  1. `Vercel Token Pass`（小标题）
  2. `96.7%`（大数字 = `monthlyRemainPct`，月剩余百分比）
  3. `当月套餐剩余额度`（说明行，占原 5 小时那行位置）
  4. `当月套餐还剩30天到期`（最底灰字，只表示距月重置/套餐到期的剩余时间）
- `resetCountdownText` → `monthExpiryText`：按天输出（<1 天时用小时/分钟，≤0 为"当月套餐已到期"）；所有第二页文本均 nowrap，不折行。
- `widget.js?v=8` → `v=9`；`tools/test-vercel-token-pass.mjs` 断言更新（含 `extraEl`、`monthExpiryText`、`当月套餐剩余额度`、`当月套餐还剩`）。

**验证**
- `node --check lib/index.js` 通过；`tools/test-vercel-token-pass.mjs` 7/7、`tools/test-gcp-credit.mjs` 6/6 通过。
- 重载后真实页面：第一页仍为 `Vercel 月已用 3.3%` / `5小时已用 16.3%`；第二页实际四行 `Vercel Token Pass | 96.7% | 当月套餐剩余额度 | 当月套餐还剩30天到期`，fit≈0.87，四行均为单行（height 15/25/15/15px，nowrap），截图确认清晰无折行。

## 2026-12-24 — fix: Vercel 第二页改「说明在左 + 百分比在右」三行版，移除两行相同灰字

**用户反馈**
- 第二页下面两行（`当月套餐剩余额度` / `当月套餐还剩30天到期`）外观一模一样、分不清主次；要求把倒数第二行（`当月套餐剩余额度`）放到上面百分比的左边；第一页按原设计不要动。

**改动（lib/index.js）**
- 撤回上一版的第 4 行元素 `extraEl` 与 `.dshwv-sub` 样式，气泡恢复三行结构（第一页和其它数据源零影响）。
- 新增 `applyVercelMonthlyCard(card)`：Vercel 第二页专用渲染。
  - 第1行：蓝色小标题 `Vercel Token Pass`（`dshwv-label`）。
  - 第2行：`amountEl` 改为 flex 行（`dshwv-card-row`），内含左侧深蓝加粗 **`dshwv-card-cap`（说明「当月套餐剩余额度」，54u，#536ba9，600）** + 右侧大号 **`dshwv-card-val`（绿色剩余百分比，104u，800）**，基线对齐、间距 14u。
  - 第3行：唯一的灰色小字 `dshwv-hint` = `当月套餐还剩30天到期`（nowrap）。
- `buildVercelLines()` 月度百分比分支（以及缺 granted 的金额兜底分支）改为返回 `{ __card:'vercelMonthly', title, caption, value, valueColor, expiry }`；`applyBubbleLines` 识别 `__card` 转交 `applyVercelMonthlyCard`。`restoreBubbleLines` 的 `render()` 会用 `textContent` 清掉卡片内部 span，第一页显示路径完全未改。
- 第一页（鲸鱼旁 + 点第一下气泡）：仍为 `Vercel 月已用 X%` / `5小时已用 Y%`，未改任何文案、样式或逻辑。
- `widget.js?v=9` → `v=10`；测试断言同步（断言不再存在 `extraEl`，新增 `applyVercelMonthlyCard`、`__card:'vercelMonthly'`、`dshwv-card-row`）。

**验证**
- `node --check lib/index.js` 通过；Vercel 7/7、GCP 6/6 通过。
- 重载后真实页面（v10）：第一页 `Vercel 月已用 3.7%` / `5小时已用 18.7%`（与改动前一致）；第二页 DOM 三行：`Vercel Token Pass`、flex 行内左 `当月套餐剩余额度`(x=1016..1132, 深蓝 14.2px) 右 `96.3%`(x=1136..1222, 绿色 27.4px)、底部唯一灰字 `当月套餐还剩30天到期`(rgb(159,176,217), 14.8px)；fit≈0.78，截图确认说明在左、百分比在右、底部单行灰字清晰。

## 2026-12-24 — fix: 第一页回到 5 小时额度（大字）+ 重置倒计时；第二页说明缩为「月额度」并放大字号

**用户反馈**
- 第一页大字要显示「5小时额度」，小字显示 5 小时什么时候重置、写还剩多长时间；之前第一页被改成月已用是改错了，要恢复。
- 第二页说明 `当月套餐剩余额度` 太长把整块字挤得太小，只写 `月额度` 三个字；不要写一大堆没必要的。

**改动（lib/index.js）**
- 宿主 `buildVercelPayload`（token_pass 分支）：`totalBalance`（第一页大字）改为 `fiveHourRemainPct`，无 5h 窗口时回退 `monthlyRemainPct`；`vc` 字段保持不变（已含 `fiveHourResetsAt` / `monthlyRemainPct` / `resetsAt`）。`todayUsage` 仍为 5h 已用%（兼容旧字段）。
- 客户端第一页标签（syncSourceLabel / restoreBubbleLines）：Token Pass 常态 → `5小时额度`；无 5h 窗口（Plus）→ `月额度`；credits 回退 `Vercel 赠金余额`；无 granted 旧格式 `Vercel 剩余额度`。
- 新增 `fiveHourResetText(iso)`：`还剩X小时Y分钟重置`（不足 1 小时用分钟；≤0 `即将重置`）。`render()` 的 vercel 分支小字改用该倒计时（正常走 `fiveHourResetsAt`；无 5h 窗口时显示月到期）。
- 第二页 `buildVercelLines()` 卡片 `caption: '月额度'`；CSS：`.dshwv-card-cap` 54u→62u、`.dshwv-card-val` 104u→118u、gap 14u→12u。
- `widget.js?v=10` → `v=11`；测试断言同步（主数字=5h 剩余%；Plus/极限边界；`月额度`；不再含旧长文案）。

**验证**
- `node --check lib/index.js` 通过；Vercel 7/7、GCP 6/6 通过。
- 重载后真实页面（v11）：第一页 `5小时额度 | 78.0% | 还剩3小时27分钟重置`（点第一下气泡同样三行，截图确认）；第二页 `Vercel Token Pass | 月额度 95.5% | 当月套餐还剩30天到期`（flex 行：`月额度` 16.3px 深蓝在左、`95.5%` 31.1px 绿色在右；底部唯一灰字 14.8px），fit 0.78→0.93，截图确认字号明显变大、无折行。

## 2026-12-24 — fix: 第一页第一行改为提供商名 Vercel AI Gateway；第二行改「5小时使用」+ 已用%

**用户澄清**
- 第一行要显示模型提供商的名字（与第二页最上方 Vercel 品牌名对应），不是产品名 Token Pass。
- 第一页百分比左边写「5小时使用」、右边写**已使用**的百分比；第三行重置倒计时保持不变。

**改动（lib/index.js）**
- 第一页标题（syncSourceLabel / restoreBubbleLines）：Vercel Token Pass 常态标签改为 `Vercel AI Gateway`；第二页卡片标题仍由 `card.title` 写 `Vercel Token Pass`（未动）。
- 宿主 `buildVercelPayload.totalBalance` 改回 `fiveHourUsedPct`（无 5h 窗口回退 `monthlyRemainPct`）；`todayUsage= fiveHourUsedPct`、`vc` 字段不变。
- 新增 `isVercelTokenPassMain()` / `paintMainAmount(text)`：第一页主数字在 Vercel Token Pass 模式下用 flex 行渲染（左 `.dshwv-card-cap` = `5小时使用`，右 `.dshwv-card-val` = 已用%，≥80% 红色否则绿色）；`render()` 与 `animateAmount()` 的 4 处写数字统一走 `paintMainAmount`，滚动动画期间说明 span 不会丢；其它数据源仍走原纯数字 + `applyAmountScale`。
- `render()` vercel 分支：第三行 hint 用 `fiveHourResetText(fiveHourResetsAt)`（`还剩…重置`），无 5h 窗口回退月到期；说明文案 `5小时已用` → `5小时使用`。
- `widget.js?v=12` → `v=13`；测试断言同步（`5小时使用`、`Vercel AI Gateway`、`paintMainAmount`、主数字=5h 已用%）。

**验证**
- `node --check lib/index.js` 通过；Vercel 7/7、GCP 6/6 通过。
- 重载后真实页面（v13）：第一页 DOM `Vercel AI Gateway | 5小时使用 24.7% | 还剩3小时17分钟重置`，fit≈0.87，caption 16.3px/value 31.1px（视觉约 14/27px），截图确认提供商名在顶、「5小时使用」在百分比左、倒计时单行；第二页仍为 `Vercel Token Pass | 月额度 95.1% | 当月套餐还剩30天到期`，fit≈0.93，未受影响。
