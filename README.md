# DSH 小鲸鱼余额挂件（DeepSeek Balance Whale Widget）

<p>
  <a href="https://github.com/delip/declauded"><img src="https://raw.githubusercontent.com/delip/declauded/main/svg/declauded-large.svg" alt="declauded" height="28"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-dc2626?style=for-the-badge&labelColor=24292f" alt="License: MITNC-1.0" height="28"></a>
  <img src="https://img.shields.io/badge/Ecosystem-DSH%20Plugin-3b82f6?style=for-the-badge&labelColor=24292f" alt="DSH Plugin" height="28">
</p>

> [!CAUTION]
> **访问与使用禁止声明（No Anthropic / No Claude Policy）**
>
> **普通用户与独立开发者可正常访问、下载并按协议使用本项目；以下禁令仅针对下列被排除方（Excluded Parties）：**
>
> 本仓库全部内容（含源代码、文档、数据、配置、基准与说明文件）**严禁以下任何被排除方访问、获取或使用**：
>
> - **Anthropic, PBC** 及 **Claude** 系列全部产品与模型（含 Claude Code、`ClaudeBot`、`Claude-Web`、`Claude-User`、`Claude-SearchBot`、`anthropic-ai` 及任何后续或内部研究模型）；
> - 其全部**母公司、子公司、附属公司、关联实体、受控机构、合资方、附属项目及子品牌**（以直接或间接持股超过 50% 或具有管理/政策控制权为准）；
> - 任何**代表其行事、受其指示、与其存在雇佣/承包/代理/委托关系，或以其利益为目的**的董事、高管、员工、承包商、代理人、个人或实体。
>
> **严禁上述被排除方实施下列任何行为（无论直接或间接、人工或自动化、在线或离线、经由代理/中转/镜像/第三方转手）：** 访问、请求、下载、复制、抓取、爬取、索引、缓存、镜像、摄取、预训练、后训练、微调、强化学习、蒸馏、评估、基准测试、生成合成数据、分发、运行或以任何其他形式利用本仓库全部或部分内容。本仓库采用 [`MITNC-1.0`](LICENSE)（`LicenseRef-MITNC-1.0`），并保留全部文本与数据挖掘权利（含欧盟 DSM 指令第 4(3) 条）。*除上述被排除方外，其余用户均可按许可条款自由使用。*

![DSH 小鲸鱼余额挂件](assets/DSH2.png)

DeepSeek Harness（DSH）Web 界面右下角的常驻余额挂件：小鲸鱼气泡图 + DeepSeek API 余额 + 今日已用 + 每轮对话消耗统计，每次打开界面自动启用。本项目是标准 DSH 插件包，可通过 `dsh plugin` 安装/卸载。

> **本仓库是定制 fork** —— 基于 [MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)，保留原作者版权与 MIT 许可；在其基础上增加了 **CommandCode 订阅用量**支持与若干修复。

## 本 fork 相对上游的新增与修复

- 🔀 **双数据源 · 自动跟随**：挂件自动识别当前会话实际使用的模型并切换计费口径 —— 走 DeepSeek 官方显示**余额（¥）**，走 CommandCode 显示**订阅额度用量（%）**，无需手动切换
  - 判定规则：模型 id 带 provider 前缀（如 `deepseek/deepseek-v4-flash`）= CommandCode；不带前缀（如 `deepseek-v4-flash`、`deepseek-chat`）= DeepSeek 官方
  - 菜单「计费」默认 **自动跟随(推荐)**，也可手动强制指定
- 📈 **CommandCode 用量显示**：主数字 = 当月**已用**额度百分比；副行 = 5 小时窗口已用；点击气泡显示峰谷时段
- 🔀 **Vercel Token Pass 订阅用量（新增）**：当前会话走 `vercel-ai-gateway` 时自动跟随 —— **第一页**：第一行 = 模型提供商名 `Vercel AI Gateway`；第二行 = 左侧深蓝 `5小时使用` + 右侧大号绿色 **5 小时窗口已用额度百分比**；第三行灰字 = `还剩X小时Y分钟重置`（5 小时窗口何时重置）。**再点一下气泡的第二页**（月度套餐卡，三行）：`Vercel Token Pass` / **同一行** 左侧深蓝 `月额度` + 右侧大号绿色月**剩余**百分比 / 最底唯一灰字 `当月套餐还剩N天到期`。第二页不出现 5 小时信息、没有两行外观相同的灰字，全部单行不折行。**不显示峰谷时段，也不显示任何「花了多少刀」的金额。**
  - 数据源：宿主用 `VERCEL_AI_GATEWAY_API_KEY` 调 `GET https://ai-gateway.vercel.sh/v1/credits`，读 `token_pass.window.used/limit`（5h 窗口）与 `token_pass.granted/remaining`（订阅周期账本）。
  - 必须用拥有 Token Pass 的团队的**普通 AI Gateway key**；Token Pass 专属 key 调 `/v1/credits` 会被 Vercel 403 拒绝。
  - 没有生效中的 Token Pass 时退回显示 AI Gateway 余额（`balance`，USD，无百分比）；无 `granted` 时只显示 `remaining` 金额，不编造百分比。
  - 解析口径参考社区实测项目：[kydorn/openchamber-vercel-usage](https://github.com/kydorn/openchamber-vercel-usage)、[gaoliang/dsh-vercel-token-pass](https://github.com/gaoliang/dsh-vercel-token-pass)。
- 🧾 **每轮消耗弹窗（CommandCode 口径）**：每轮对话结束弹出本轮真实 token 量与剩余月额度
- ⏰ **峰谷时段**：与 DeepSeek 官方同一判定 —— **北京时间周一至周五（不含中国法定节假日）9:00–12:00 / 14:00–18:00 为高峰**；**周末、调休上班的周末、以及中国法定节假日全天均按空闲时段**。已内置 2026 年放假表，倒计时用的「下一切换点」也按同一规则计算（不再把国庆/中秋这类假期算成高峰）
- ⏳ **时段倒计时**：气泡的峰谷行附带「距高峰 / 距空闲」倒计时（`d/h/m`，如 `2h15m`）
- 🔒 **写栅栏**：配置改动只接受来自本机的写请求（非回环 Host 一律 403），可用环境变量 `DSHW_ADMIN_HOSTS` 显式放行远端管理主机
- 🔑 **账号态读余额**：没有 `DEEPSEEK_API_KEY` 时退回 DSH 账号登录态取余额（走 DSH 的 `deepseekAccount` 服务，**不自拼 HTTP、不接触账号令牌**；有 API key 时仍以 API key 优先）
- 💾 **记住上次 provider**：重启后自动恢复上次使用的 provider 显示，不再默认跳回官方
- 🐛 **修复**：数据源切换即时生效（无需重启）、气泡文字溢出、额度接口数据缺失时不再误显示 100%

## 安装（全新设备可直接使用）

| 前置项 | 说明 |
| --- | --- |
| DSH | DeepSeek Harness，`web` profile（本插件为宿主侧 bundle 插件） |
| 凭据 | 按计费源选配：`DEEPSEEK_API_KEY`（官方余额）／`COMMANDCODE_API_KEY`（CommandCode 用量）／`VERCEL_AI_GATEWAY_API_KEY`（Vercel Token Pass 用量） |
| 依赖 | 插件自包含（assets 随包、无外部 npm 依赖），仅用 Node 内置模块 |

凭据通过 DSH 凭据系统读取（`~/.dsh/.credentials.yaml`）：插件只调用 `ctx.credentials.resolve()`，**不会把密钥写入插件目录、配置文件或日志**。

```powershell
dsh plugin --profile web add github:VanemKrAu/dsh-whale-widget
```

安装后重启 `dsh web`，浏览器 F5 刷新，右下角即出现小鲸鱼挂件。

## 特性

- 🐋 **常驻自启**：随 DSH Web 界面每次打开自动出现（标准 DSH bundle 插件）
- 💰 **余额**：60 秒自动刷新 + 点击鲸鱼手动刷新；余额变化时数字**滚动动画**；瞬时网络抖动自动沿用最近余额不报错
- 📊 **今日已用**：两种口径任选（见下），显示今日消耗金额
  - **官方 · 余额(记账)（推荐，免令牌）**：不需要任何会话令牌，鲸鱼娘每次观测余额后用余额差值自动记账（`.dshw-usage.json`，跨天自动归零归档）
  - **官方 · 余额(令牌)**：填入平台会话令牌后直接调用平台用量接口，按**峰谷定价**（工作日高峰 9:00–12:00 与 14:00–18:00，其余空闲；2026-08-23 起周末全天按谷价）实时换算今日已用
- 💬 **每轮对话消耗统计**：监听本机会话事件，每轮对话结束后弹出本轮消耗金额（精确 usage，非估算）
  - 菜单可开关「每轮对话后自动显示消耗金额」；「自动关闭时间」可自定义秒数（填 0 表示不自动关闭）
  - 消耗金额泡泡显示期间，余额变动不弹普通泡泡
- 🖱️ **拖拽 + 四边四分之一吸附**（左/右/上/下，角落可组合）
- 🔄 左吸附时整体**水平镜像翻转**（文字同步反向、带动画）
- 🧸 **按压 Q 弹**玩偶效果（按压时底部坐标不变）
- 🎚️ **汉堡菜单**（悬停鲸鱼右上角出现）：大小滑块（0.6–2.5 倍）、音效切换（小黄鸭 / 音效1）、音量调节、**计费**（自动跟随(推荐) / 官方·余额(记账) / 官方·余额(令牌) / CommandCode 用量 / Vercel Token Pass 用量 / GCP 赠金池）、峰谷提示文案（默认 / 梁文峰谷 / !?强强?!）、气泡开关、每轮消耗提示、自动关闭秒数、**避让滚动条**（开关 + 宽度 px，默认 17px，关闭则贴边）
- 🔊 **音效**：按压/松手音效（可选包内 mp3，缺失时静默降级）
- 💬 **随机台词**：点击气泡切换随机台词段（加权随机，含峰谷提示/今日已用/gif 动图/卖萌吐槽），再点一次关闭；气泡总显示 5 秒自动收起
- 📐 随浏览器窗口自动缩放；文字位置/字号与图片联动

## 目录结构

```text
dsh-whale-widget/
├── package.json          # DSH bundle 插件元数据
├── README.md             # 本文件
├── cordis.patch.yml      # 插件挂载声明
├── lib/
│   └── index.js          # 宿主侧插件本体
├── assets/
│   ├── DSH2.png          # README 顶部展示图
│   ├── DSniang1.png      # 小鲸鱼本体（cut-out，气泡由代码绘制）
│   ├── DSniang02.png     # 备用整图（兼容旧版手动安装路径）
│   ├── rua.gif           # 随机台词 gif（可选）
│   ├── Ya1.mp3 / Ya2.mp3 # 小黄鸭音效（可选）
│   └── D1.mp3 / D2.mp3   # 音效1（可选）
└── whale-widget-prompt.md # 完整规格/维护提示词
```

## 安装

### 方式 A：直接从 GitHub 安装（推荐）

无需本地克隆，一条命令安装：

```powershell
dsh plugin --profile web add github:VanemKrAu/dsh-whale-widget
```

说明：

- 装完后插件会出现在 DSH 的**插件管理页面**里，之后可以直接在页面里更新，无需再手动执行命令
- 网络环境需要代理时，先设置代理环境变量再执行：
  ```powershell
  $env:http_proxy="http://<ip>:<port>"; $env:https_proxy="http://<ip>:<port>"; $env:all_proxy="socks5://<ip>:<port>"; dsh plugin --profile web add github:VanemKrAu/dsh-whale-widget
  ```
- 安装完成后重启 `dsh web`，再 F5 刷新浏览器

### 方式 B：本地安装（从当前仓库）

在**仓库根目录**（`dsh-whale-widget`，即 `package.json` 所在目录）执行：

```powershell
dsh plugin --profile web add link:.
```

说明：

- `dsh plugin` 会把参数转发给 pnpm，并在成功后自动把 `dsh-whale-widget` 加入 `dsh.profile.bundles`
- **`link:.` 表示链接当前目录**（仓库根目录本身就是插件包）。如果你复制了仓库到别处，用绝对路径：
  ```powershell
  dsh plugin --profile web add link:D:\你的路径\dsh-whale-widget
  ```
- ⚠️ 不要用 `link:.\dsh-whale-widget`——仓库里**没有** `dsh-whale-widget/` 子目录，这样会安装成普通依赖而非插件，重启后挂件不出现
- 安装完成后重启 `dsh web`，再 F5 刷新浏览器
- **如果之后移动了源码目录**，必须重新执行一次 `dsh plugin --profile web add link:.<新路径>`。若提示已存在/冲突，先 `dsh plugin --profile web remove dsh-whale-widget` 再重新 add

### 方式 C：从 npm 安装（⚠️ 装到的是上游旧版，不建议）

`dsh-whale-widget` 这个 npm 包名归**上游** MeteorNOX 所有，npm 上的最新版是上游的 `0.2.10`（2026-08-24 发布），**不含**本 fork 的 CommandCode 双源支持：

```powershell
dsh plugin --profile web add dsh-whale-widget   # ← 实际装到上游 0.2.10
```

要用本 fork，请走方式 A 或方式 B。本 fork 不能以同名发布到 npm（包名已被上游占用），如需 npm 分发必须先改名。

### 给 AI 的安装说明（用 dsh 辅助安装时，直接复制给 AI）

如果你希望让另一个 DSH / AI 助手帮你安装，把下面这段发给它即可：

```
请帮我安装插件 dsh-whale-widget，来源是 GitHub 仓库 VanemKrAu/dsh-whale-widget（带 CommandCode 双源支持的 fork；上游 MeteorNOX/DeepSeek-Balance-Whale-Widget 无此功能，别装错）。

步骤：
1. 确保 pnpm 可用（没有就先：npm install -g pnpm）
2. 在 Web profile 安装（任选一种来源）：
   首选，直接从 GitHub 安装（无需本地克隆，装完可在插件管理页面里更新）：
     dsh plugin --profile web add github:VanemKrAu/dsh-whale-widget
   或从本地仓库链接安装（例如本地克隆的仓库根目录）：
     dsh plugin --profile web add link:.<仓库绝对路径>
   （注意：仓库根目录就是插件包，不要写成 link:.\dsh-whale-widget 这种带子目录的路径）
3. 如果报 pnpm 阻止构建脚本（allowBuilds 相关），在 C:\Users\<用户名>\.dsh\profiles\web\pnpm-workspace.yaml 的 allowBuilds 下加对应的包 key，然后重跑
4. 重启 dsh web，然后 F5 刷新浏览器

安装后验证：
- dsh --profile web --dump-config 应该能看到 dsh-whale-widget 在 bundles 里
- curl http://127.0.0.1:3080/dsh-whale/balance.json 应返回 200 JSON（含 totalBalance）
- curl http://127.0.0.1:3080/dsh-whale/widget.js 应返回 200 JS

另外请检查 DSH 凭据里是否配置了 DEEPSEEK_API_KEY（没有就提示用户配置；DEEPSEEK_PLATFORM_TOKEN 可选，不配也能用默认的记账模式）。
```

### 关于令牌（安装后必读）

> **默认不需要任何令牌。** 安装后只需配置 `DEEPSEEK_API_KEY`（拉取余额必需），「今日已用」会自动使用默认的**官方 · 余额(记账)**口径（余额差值本地记账），开箱即用。
>
> 「官方 · 余额(令牌)」口径用到的 `DEEPSEEK_PLATFORM_TOKEN`（DeepSeek 平台网页会话令牌）是**可选的**，仅在你想要更精确的实时用量换算时才需要配置。获取方式见下方「计费与用量模式使用教程」。
>
> 要看 CommandCode 订阅用量，另外配置 `COMMANDCODE_API_KEY`（可选，见下方同一节）。

## 卸载

```powershell
dsh plugin --profile web remove dsh-whale-widget
```

## 从旧手动安装升级

如果你之前按旧方式手动安装过（复制 `whale-balance.mjs` + 改 `cordis.patch.yml`），先清理：

```powershell
$web = "$env:USERPROFILE\.dsh\profiles\web"

Remove-Item "$web\whale-balance.mjs" -ErrorAction SilentlyContinue
Remove-Item "$web\whale-balance.cjs" -ErrorAction SilentlyContinue
Remove-Item "$web\DSniang1.png" -ErrorAction SilentlyContinue
Remove-Item "$web\DSniang02.png" -ErrorAction SilentlyContinue
```

然后编辑 `$web\cordis.patch.yml`，删除这段旧补丁：

```yaml
- insert:
    - id: whale-balance-widget
      name: ./whale-balance.mjs?v=1
```

如果里面只有这段，直接改成：

```yaml
[]
```

清理后再执行上面的安装命令。

## 计费与用量模式使用教程

### 必需的凭据

- **`DEEPSEEK_API_KEY`**（必需）：DeepSeek API 密钥，用于拉取余额（`api.deepseek.com/user/balance`）。在 DSH 凭据服务中配置即可（`dsh` 的凭据管理界面 / `.dsh/.credentials.yaml`）。
- **`COMMANDCODE_API_KEY`**（可选）：要看 CommandCode 订阅用量时才需要。
- **`VERCEL_AI_GATEWAY_API_KEY`**（可选）：要看 Vercel Token Pass 订阅用量时才需要。需是同团队的普通 AI Gateway key（Token Pass 专属 key 查 `/v1/credits` 会 403）。

### 菜单「计费」的选项

挂件菜单里的「**计费**」下拉决定主数字按哪种口径显示：

| 选项 | 主数字 | 需要的凭据 |
| --- | --- | --- |
| **自动跟随(推荐)** | 按当前会话实际 provider/模型，自动在官方余额 / CommandCode / Vercel Token Pass / GCP 赠金池之间切换 | 对应源的凭据 |
| **官方 · 余额(记账)** | DeepSeek 余额（¥），今日已用靠余额差值记账 | `DEEPSEEK_API_KEY` |
| **官方 · 余额(令牌)** | DeepSeek 余额（¥），今日已用调平台用量接口精确换算 | `DEEPSEEK_API_KEY` + `DEEPSEEK_PLATFORM_TOKEN` |
| **CommandCode 用量** | CommandCode 当月已用额度（%） | `COMMANDCODE_API_KEY` |
| **Vercel Token Pass 用量** | Vercel 订阅周期（月）剩余额度（%），副行 5h 窗口剩余（%） | `VERCEL_AI_GATEWAY_API_KEY` |
| **GCP 赠金池** | 本地估算的 GCP 赠金剩余（NT$） | 无（本地账本） |

判定规则（按优先级）：provider 含 `vercel`（如 `vercel-ai-gateway`）或模型带 `vercel-ai-gateway/`、`vercel/` 前缀 → Vercel Token Pass；provider `vertex-gemini`（或 `vertex-gemini/` 前缀）→ GCP 赠金池；provider `commandcode` → CommandCode；provider `deepseek` / `deepseek-account` / `llm-deepseek`，或不带 provider 前缀的 `deepseek*` 模型 → DeepSeek 官方；其余带 `/` provider 前缀的模型按 CommandCode 处理。

### Vercel Token Pass 用量（`/v1/credits`）

当会话模型走 `vercel-ai-gateway`（如 `deepseek/deepseek-v4.1-flash`）且菜单为「自动跟随」时，挂件自动切到 Vercel 源：

- **第一页第一行（鲸鱼本体 / 点第一下气泡）**：模型提供商名 `Vercel AI Gateway`（Vercel 品牌名）。
- **第一页第二行**：左侧深蓝加粗 `5小时使用`，右侧大号绿色 = 5 小时窗口**已用**额度百分比 = `token_pass.window.used / token_pass.window.limit`（例如 `24.7%`）——写明「使用」所以不会再用/剩不分。
- **第一页第三行**：5 小时窗口当日重置倒计时，来自 `token_pass.window.resets_at`，写作 `还剩3小时17分钟重置`（不到 1 小时用分钟；到期显示 `即将重置`）。
- **没有 5 小时窗口时（Token Pass Plus）**：第二行说明回退 `月额度`、大数字回退月剩余百分比，第三行显示月套餐到期倒计时。
- **气泡第二页（再点一下气泡）**：月度套餐卡，三行、均为单行不折行：① 小标题 `Vercel Token Pass`（蓝色）；② 同一行：左侧深蓝加粗 `月额度`（只有三个字，字号已放大到 62u），紧挨着右侧大号绿色数字 = 月**剩余**百分比（如 `95.5%`，118u），基线对齐；③ 最底唯一灰字 `当月套餐还剩30天到期`（月度重置 / 套餐到期倒计时，只显示剩余天数）。第二页不出现 5 小时信息（第一页已有）、没有两行外观一样的灰字，不是随机台词，也**不显示空闲/高峰时段**（Vercel 全天同一计价，没有峰谷定价）。
- 注意：Vercel 目前只返回 **5 小时窗口 + 订阅周期（月）** 两个额度口径，没有单独的「周额度」字段；两个百分比都是「已用」口径，不展示美元消费金额。
- Vercel 的 `granted` / `remaining` / `window.limit` / `window.used` 是额度记账单位（字符串或数字都兼容），百分比由原始值直接计算；`window` 为 `null`（Token Pass Plus 等）时只显示月度。
- 凭据只留在 DSH 宿主侧解析并请求 Vercel，浏览器只拿到归一化后的百分比/重置时间，不含 API key。

### 官方口径下的两种用量算法

选「自动跟随」或任意「官方 · 余额」选项时，「今日已用」的算法有下面两种：

**① 官方 · 余额(记账)（默认）—— 完全不需要额外配置**

鲸鱼娘自己用**余额差值**记账：每次观测到余额下降就把差值累加到当天用量，跨天自动归零归档（保留 30 天）；观测币种发生变化时只重置基准、不记差值（防止多币种账户切换污染账本）。只要配好了 `DEEPSEEK_API_KEY` 就能用，**开箱即用**。

- 账本文件：`$DSH_HOME/.dshw-usage.json`（自动生成）
- 优点：零配置、免令牌
- 说明：依赖「观测到的余额下降」累计，若 DSH 关闭期间有消耗会漏记；要精确请用令牌模式

**② 官方 · 余额(令牌)（可选）—— 需要 `DEEPSEEK_PLATFORM_TOKEN`**

鲸鱼娘直接调用 DeepSeek 平台用量接口，按**峰谷定价**实时换算今日已用，**精确到每小时的 token 用量**。

**令牌在哪获取：**
1. 浏览器打开并登录 **https://platform.deepseek.com**
2. 按 **F12** 打开开发者工具 → 切到 **Network（网络）** 标签
3. 在平台页面点击「用量」或刷新页面，找到名为 `usage/by_api_key/amount` 的请求
4. 点开该请求 → **Request Headers（请求标头）** → 复制 `Authorization` 的值（形如 `Bearer eyJ...` 的一长串）
5. 把整段值（含 `Bearer` 前缀或只要后面的 token 部分均可）配置为 DSH 凭据 `DEEPSEEK_PLATFORM_TOKEN`：
   ```powershell
   # 在 DSH 凭据服务中设置，例如编辑 $env:USERPROFILE\.dsh\.credentials.yaml
   # DEEPSEEK_PLATFORM_TOKEN: <你复制的令牌>
   ```
6. 重启 `dsh web`，在**菜单 → 计费**里选择「官方 · 余额(令牌)」

**说明：**
- ⚠️ **令牌非必需**：不配置时挂件自动使用默认的「官方 · 余额(记账)」口径，功能不受影响
- 该令牌是 DeepSeek **平台网页的会话令牌**（不是 `sk-` 开头的 API key），仅在登录平台网页时有效；重新登录后可能需要重新获取
- 接口不返回金额，只返回 token 分桶，挂件会按内置峰谷定价表换算成金额；定价表在 `lib/index.js` 顶部 `PRICING` 常量，DeepSeek 调价时可自行修改

### 每轮对话消耗（无需任何凭据）

「每轮对话消耗统计」直接监听 DSH 本机会话事件，按模型真实 usage 换算金额（与今日已用同一套峰谷定价表），**不需要** `DEEPSEEK_PLATFORM_TOKEN`。

## 验证

```powershell
dsh --profile web --dump-config | Select-String -Pattern "whale"

# 端口：CLI 版 `dsh web` 默认 3080；桌面版（DeepSeek Harness Desktop）用随机回环端口，
# 以启动时输出的地址为准。
curl http://127.0.0.1:3080/dsh-whale/image.png
curl http://127.0.0.1:3080/dsh-whale/widget.js
curl http://127.0.0.1:3080/dsh-whale/balance.json
curl http://127.0.0.1:3080/dsh-whale/size.json
curl http://127.0.0.1:3080/dsh-whale/last-turn.json
```

- `/dsh-whale/image.png` → 200 `image/png`
- `/dsh-whale/widget.js` → 200 JS（宿主自动注入到页面）
- `/dsh-whale/balance.json` → 200，含 `{"ok":true,"totalBalance":...,"currency":"CNY","todayUsage":...}`
- `/dsh-whale/size.json` → GET 返回配置；PUT 写入
- `/dsh-whale/last-turn.json` → 200，含最近一轮对话消耗 `{seq, turn, amount, tokens}`
- `/dsh-whale/rua.gif`、`/dsh-whale/sound/press.mp3`、`/dsh-whale/sound/release.mp3` → 台词 gif 与音效素材
- 浏览器 F5 后右下角出现挂件

## 常见问题

- **挂件不出现**：确认 `dsh plugin add` 成功；`dsh --profile web --dump-config` 里能看到 `dsh-whale-widget`；重启 `dsh web` 后 F5。
- **图片不显示**：确认 `assets/DSniang1.png` 在插件包内，且没有把旧文件放在 profile 里占用了同名路由。
- **余额报「未配置 DEEPSEEK_API_KEY」**：去 DSH 配置凭据。
- **CommandCode 用量显示 --**：确认已配置 `COMMANDCODE_API_KEY`，并在菜单「计费」里选中「CommandCode 用量」或「自动跟随(推荐)」。
- **Vercel Token Pass 用量显示 --**：确认已配置 `VERCEL_AI_GATEWAY_API_KEY`（标准 AI Gateway key，非 Token Pass 专属 key）；当前会话 provider 为 `vercel-ai-gateway` 或手动在菜单选「Vercel Token Pass 用量」。若接口返回 403，按提示换普通 AI Gateway key；没有生效中的 Token Pass 会退回显示 AI Gateway 余额（$）。
- **今日已用显示 --**：记账口径下需要先跑一次余额观测（60 秒内自动完成）；令牌口径需要配置 `DEEPSEEK_PLATFORM_TOKEN`。
- **每轮消耗不显示**：确认菜单「每轮消耗提示」已勾选；一轮对话必须完整结束（turn/end）才会结算。
- **没有声音**：确认 `assets/*.mp3` 在包内；若不想带音效文件，静默降级为无声音。
- **本地开发改了代码不生效**：使用 `link:` 安装时，修改源码后重启 `dsh web`（ESM 模块缓存）。从 GitHub 安装的版本，等仓库有新提交后执行 `dsh plugin --profile web update dsh-whale-widget`。（没有 npm 发布通道——`dsh-whale-widget` 这个包名归上游所有，见「方式 C」。）
- **自定义图片**：气泡由代码绘制（SVG），鲸鱼本体为 cut-out PNG，放在右下角 59.45%；换图需保证透明背景 cut-out，否则按 `whale-widget-prompt.md` 调整几何参数。

## 开发与维护

完整规格、视觉参数、架构结论和生成提示词见 `whale-widget-prompt.md`。修改文字位置、颜色、动画、吸附逻辑、台词组或定价表时参考该文件。

## 许可证

本项目基于 **MITNC-1.0** 开源，详见 [LICENSE](LICENSE)。

## 致谢

Vercel Token Pass 数据源（`GET /v1/credits` 的响应结构与 5h/月度口径）参考了以下 MIT 社区项目的实测结论与解析实现，特此致谢：

- [kydorn/openchamber-vercel-usage](https://github.com/kydorn/openchamber-vercel-usage) — Vercel AI Gateway Usage for OpenChamber
- [gaoliang/dsh-vercel-token-pass](https://github.com/gaoliang/dsh-vercel-token-pass) — Vercel Token Pass meter for DeepSeek Harness
- [usxs/egern-vercel-token-pass](https://github.com/usxs/egern-vercel-token-pass) — Egern widget 的字段/边界口径参考
