import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

// Package root: lib/index.js -> package root. Keeps the bundle relocatable
// when installed as a normal DSH npm plugin (node_modules or a local link).
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// DSH home: used for the widget size/usage memory files, since node_modules may
// be read-only or cleaned on update.
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')

// Whale image: package-relative first, legacy absolute paths as fallback.
const IMAGE_CANDIDATES = [
  path.join(PACKAGE_ROOT, 'assets', 'DSniang1.png'),
  path.join(PACKAGE_ROOT, 'assets', 'DSniang02.png'),
  'D:/TestBox/deepseek/DSniang1.png',
  'D:/TestBox/deepseek/DSniang02.png',
  'D:/TestBox/deepseek/skin/DSniang02.png',
]

// Size memory file: prefer writable DSH home locations, then legacy fallbacks.
const SIZE_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-size.json'),
  path.join(DSH_HOME, 'profiles', 'web', '.dshw-size.json'),
  'D:/TestBox/deepseek/.dshw-size.json',
  'D:/TestBox/deepseek/skin/.dshw-size.json',
]

// Usage ledger file (小鲸鱼记账 mode): same policy as the size file.
const USAGE_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-usage.json'),
  path.join(DSH_HOME, 'profiles', 'web', '.dshw-usage.json'),
  'D:/TestBox/deepseek/.dshw-usage.json',
  'D:/TestBox/deepseek/skin/.dshw-usage.json',
]

// GCP 赠金账本（本地估算）：GCP 没有「查赠金余额」的 API，只能从某个已知
// 剩余额开始，按 token × 官方单价累加扣减。同 policy：优先 DSH home 可写位置。
const GCP_CREDIT_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-gcp-credit.json'),
  path.join(DSH_HOME, 'profiles', 'web', '.dshw-gcp-credit.json'),
  'D:/TestBox/deepseek/.dshw-gcp-credit.json',
]

// 上次使用的计费 provider 记忆文件（重启后自动恢复显示对应 provider 额度）
const PROVIDER_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-provider.json'),
  path.join(DSH_HOME, 'profiles', 'web', '.dshw-provider.json'),
]
function readLastProvider() {
  for (const p of PROVIDER_FILE_CANDIDATES) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
      if (parsed && (parsed.source === 'official' || parsed.source === 'commandcode' || parsed.source === 'gcp' || parsed.source === 'vercel')) return parsed.source
    } catch (err) {}
  }
  return null
}
function writeLastProvider(source) {
  const body = JSON.stringify({ source, at: new Date().toISOString() })
  for (const p of PROVIDER_FILE_CANDIDATES) {
    try {
      fs.writeFileSync(p, body, 'utf8')
      return true
    } catch (err) {}
  }
  return false
}

// Sound assets: package-relative first (ship Ya1/Ya2/D1/D2.mp3 in assets/ for
// sounds out of the box), legacy paths as fallback.
const SOUND_SETS = {
  duck: {
    press: [path.join(PACKAGE_ROOT, 'assets', 'Ya1.mp3'), 'D:/TestBox/deepseek/skin/Ya1.mp3'],
    release: [path.join(PACKAGE_ROOT, 'assets', 'Ya2.mp3'), 'D:/TestBox/deepseek/skin/Ya2.mp3'],
  },
  fx1: {
    press: [path.join(PACKAGE_ROOT, 'assets', 'D1.mp3'), 'D:/TestBox/deepseek/skin/D1.mp3'],
    release: [path.join(PACKAGE_ROOT, 'assets', 'D2.mp3'), 'D:/TestBox/deepseek/skin/D2.mp3'],
  },
}
function soundSetFromUrl(url) {
  try {
    const q = String(url || '').split('?')[1] || ''
    const m = /(?:^|&)set=([^&]+)/.exec(q)
    return m ? decodeURIComponent(m[1]) : ''
  } catch (err) { return '' }
}
const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const BALANCE_TTL_MS = 25000
// CommandCode (api.commandcode.ai) —— 订阅用量查询端点（/alpha/*，实测可用）
const COMMANDCODE_BASE = 'https://api.commandcode.ai'
const COMMANDCODE_ENDPOINTS = {
  credits: '/alpha/billing/credits',
  usage: '/alpha/usage/summary',
  subscription: '/alpha/billing/subscriptions',
}
// Vercel AI Gateway Token Pass —— 订阅用量查询端点。
// 契约来自社区实测项目 kydorn/openchamber-vercel-usage 与 gaoliang/dsh-vercel-token-pass：
// 用同团队的普通 AI Gateway key 调 /v1/credits，返回 balance / total_used /
// token_pass:{ granted, remaining, resets_at, window:{ limit, used, started_at, resets_at } | null }。
// 注意：Token Pass 专属 key 读该端点会被 Vercel 拒绝（403），必须用标准 AI Gateway key。
const VERCEL_CREDITS_URL = 'https://ai-gateway.vercel.sh/v1/credits'
const VERCEL_CREDENTIAL_REF = 'VERCEL_AI_GATEWAY_API_KEY'
const RUA_GIF_CANDIDATES = [
  path.join(PACKAGE_ROOT, 'assets', 'rua.gif'),
  'D:/TestBox/deepseek/skin/rua.gif',
  'D:/TestBox/deepseek/rua.gif',
]
// DeepSeek CNY prices per million tokens: [空闲时段价, 高峰时段价].
// 高峰时段（官方 2026-09-19 说明）：**北京时间周一至周五（不含中国法定节假日）
// 9:00–12:00、14:00–18:00**；其余时段 —— 包括**周末、调休上班的周末、
// 以及中国法定节假日全天** —— 一律按空闲时段计费。
//   时间线：2026-08-17 峰谷定价正式实施 → 2026-08-23 00:00 起周末全天谷价 →
//           2026-09-19 明确「调休上班的周末 + 法定节假日全天」也按空闲计。
// Adjust here if DeepSeek changes pricing.
const PEAK_HOURS = [
  [9, 12],
  [14, 18],
]
const BASE_PRICE = { hit: [0.05, 0.1], miss: [1.5, 3.0], out: [4.5, 9.0] }
// deepseek-v4-pro 为 flash 的 3 倍价（官方 2026-08-17 生效）；vision-exp 与 flash 同价
const PRO_PRICE = { hit: [0.15, 0.3], miss: [4.5, 9.0], out: [13.5, 27.0] }
const PRICING = {
  'deepseek-v4-flash-vision-exp': BASE_PRICE,
  'deepseek-v4-flash': BASE_PRICE,
  'deepseek-v4-pro': PRO_PRICE,
  'deepseek-chat': BASE_PRICE,
  'deepseek-reasoner': BASE_PRICE,
  _default: BASE_PRICE,
}
function priceFor(model) {
  const m = String(model || '').toLowerCase()
  for (const key of Object.keys(PRICING)) {
    if (key === '_default') continue
    if (m.indexOf(key) !== -1) return PRICING[key]
  }
  return PRICING._default
}
// ===== GCP Vertex Gemini 赠金计价（USD / 百万 token，无峰谷之分）=====
// 来源：Google 官方 global 区价，与 dsh-claude-style/lib/prices.json 一致
// （"输入 缓存读 输出"）。vertex-gemini 桥接的调用扣的是 GCP Free Credit 主池。
const GCP_PRICE = {
  'gemini-4-hydrogen': { hit: 0.075, miss: 1.5, out: 7.5 },
  'gemini-4-carbon': { hit: 0.1, miss: 2, out: 10 },
  'gemini-4-argon': { hit: 0.1, miss: 2, out: 10 },
  'gemini-4-neon': { hit: 0.15, miss: 3, out: 15 },
  _default: { hit: 0.075, miss: 1.5, out: 7.5 },
}
function gcpPriceFor(model) {
  const m = String(model || '').toLowerCase()
  for (const key of Object.keys(GCP_PRICE)) {
    if (key === '_default') continue
    if (m.indexOf(key) !== -1) return GCP_PRICE[key]
  }
  return GCP_PRICE._default
}
// GCP 赠金池默认值。2026-11-17 校准：手机 Console 显示剩 NT$9,295.72，
// 取整对齐为 9,200 作为新基线（baseRemainingTwd），initialTwd 仍是面值 9,727。
// 汇率按 NT$9,727 / $300 反推 = 32.4233，比市面汇率更贴近 Google 记账口径。
const GCP_CREDIT_DEFAULTS = {
  initialTwd: 9727,
  baseRemainingTwd: 9200,
  usdToTwd: 32.4233,
}
// bucket time is an epoch second; derive the Beijing local hour to pick peak vs off-peak price.
// 2026-08-23 起（北京时间）周末（周六/周日）全天按谷价；生效时刻之前的历史
// 分桶仍按旧规则计价，所以周末判定带生效分界。
const WEEKEND_VALLEY_FROM_SEC = Math.floor(Date.UTC(2026, 7, 22, 16, 0, 0) / 1000) // = 北京时间 2026-08-23 00:00
// ===== 法定节假日全天谷价（官方 2026-09-19 说明）=====
// 依据：《国务院办公厅关于 2026 年部分节假日安排的通知》
//       + DeepSeek API 官方计费脚注「周一至周五（不含中国法定节假日）…其余时段，
//       包括周末及中国法定节假日全天均为空闲时段」。
// 只需列**放假**的日期：调休上班日全部落在周末（2026 年为 1/4、2/14、2/28、5/9、9/20、10/10），
// 按「周末也算谷价」的规则本来就是谷价，无需单列。
// ⚠️ 每年 11 月国务院发布次年安排后，必须在这里补下一年的日期。
const HOLIDAY_VALLEY = {
  '2026-01-01': 1, '2026-01-02': 1, '2026-01-03': 1, // 元旦 1/1–1/3（1/4 周日上班）
  '2026-02-15': 1, '2026-02-16': 1, '2026-02-17': 1, '2026-02-18': 1, '2026-02-19': 1, // 春节 2/15–2/23（9 天）
  '2026-02-20': 1, '2026-02-21': 1, '2026-02-22': 1, '2026-02-23': 1,
  '2026-04-04': 1, '2026-04-05': 1, '2026-04-06': 1, // 清明 4/4–4/6
  '2026-05-01': 1, '2026-05-02': 1, '2026-05-03': 1, '2026-05-04': 1, '2026-05-05': 1, // 劳动节 5/1–5/5（5/9 周六上班）
  '2026-06-19': 1, '2026-06-20': 1, '2026-06-21': 1, // 端午 6/19–6/21
  '2026-09-25': 1, '2026-09-26': 1, '2026-09-27': 1, // 中秋 9/25–9/27
  '2026-10-01': 1, '2026-10-02': 1, '2026-10-03': 1, '2026-10-04': 1, // 国庆 10/1–10/7（9/20 周日、10/10 周六上班）
  '2026-10-05': 1, '2026-10-06': 1, '2026-10-07': 1,
}
// 这条规则自 2026-09-19 起生效（此前历史分桶仍按旧规则计价）。
const HOLIDAY_VALLEY_FROM_SEC = Math.floor(Date.UTC(2026, 8, 18, 16, 0, 0) / 1000) // = 北京时间 2026-09-19 00:00
function isHolidayValley(bjDate) {
  try {
    return !!HOLIDAY_VALLEY[bjDate.toISOString().slice(0, 10)]
  } catch (err) { return false }
}
function isPeakTime(timeSec) {
  if (!isFinite(Number(timeSec))) return false
  const n = Number(timeSec)
  const bj = new Date(n * 1000 + 8 * 3600 * 1000)
  if (n >= WEEKEND_VALLEY_FROM_SEC) {
    const dow = bj.getUTCDay() // 0=周日 6=周六（bj 按 UTC 读即为北京日历日）
    if (dow === 0 || dow === 6) return false
  }
  // 法定节假日全天谷价（含调休放假的工作日）
  if (n >= HOLIDAY_VALLEY_FROM_SEC && isHolidayValley(bj)) return false
  const hour = bj.getUTCHours()
  for (const [start, end] of PEAK_HOURS) {
    if (hour >= start && hour < end) return true
  }
  return false
}
// 下一个峰谷切换时刻（epoch 秒）：与 isPeakTime 完全同源（含周末 + 法定节假日规则）。
// 只需扫北京时间的小时边界 0/9/12/14/18 点；最长假期（春节 9 天）也只到第 9 天，这里扫 12 天留足余量。
// 返回 null 表示 12 天内没有切换点（当前规则下不会发生），前端据此跳过倒计时显示。
function nextPeakChangeAt(timeSec) {
  const n = Number(timeSec)
  if (!isFinite(n)) return null
  const cur = isPeakTime(n)
  const day0 = Math.floor((n + 8 * 3600) / 86400) * 86400 // 北京当日 00:00（在 +8h 平移坐标系里）
  for (let d = 0; d <= 12; d++) {
    for (const edge of [0, 9, 12, 14, 18]) {
      const cand = day0 + d * 86400 + edge * 3600 - 8 * 3600
      if (cand <= n + 1) continue
      if (isPeakTime(cand) !== cur) return cand
    }
  }
  return null
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
}

const WIDGET_JS = `(function () {
if (window.__dshWhaleWidget) return
window.__dshWhaleWidget = true

var MIN_SCALE = 0.6
var MAX_SCALE = 2.5
var STEP = 0.1
var CLICK_SQ = 9
var REFRESH_MS = 60000
var CHANGE_MS = 900
var ANIM_MS = 700
var BUBBLE_MS = 5000
var FETCH_TIMEOUT_MS = 25000
var BALANCE_URL = '/dsh-whale/balance.json'
var SIZE_URL = '/dsh-whale/size.json'
var IMG_URL = '/dsh-whale/image.png?v=2'
var GIF_URL = '/dsh-whale/rua.gif'

var css = [
  '.dshwv-root{position:fixed;right:0;bottom:0;--dshw-scale:1;--dshw-base:clamp(122px,calc(min(250px,min(100vw,100vh) * 0.28) * var(--dshw-scale)),625px);width:var(--dshw-base);height:var(--dshw-base);pointer-events:none;user-select:none;-webkit-user-select:none;z-index:9999;font-family:inherit;transition:left .16s ease,top .16s ease,transform .3s ease}',
  '.dshwv-root.dshwv-left{transform:scaleX(-1)}',
  '.dshwv-root.dshwv-dragging{cursor:grabbing;transition:none}',
  '.dshwv-body{position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:50% 100%;transition:transform .22s cubic-bezier(.34,1.56,.64,1)}',
  '.dshwv-img{position:absolute;right:0;bottom:0;width:59.45%;height:59.45%;display:block;pointer-events:none;-webkit-user-drag:none;user-select:none}',
  '.dshwv-bubble{position:absolute;left:0;top:0;width:100%;aspect-ratio:1026/700;pointer-events:none;z-index:1;--dshw-u:calc(var(--dshw-base) / 1026)}',
  '.dshwv-bubble svg{display:block;width:100%;height:100%;pointer-events:none}',
  '.dshwv-bubble svg path,.dshwv-bubble svg ellipse{pointer-events:none;cursor:pointer}',
  '.dshwv-bubble.dshwv-bubble-open svg path,.dshwv-bubble.dshwv-bubble-open svg ellipse{pointer-events:visiblePainted}',
  '.dshwv-bubble .dshwv-bshape,.dshwv-bubble .dshwv-b1,.dshwv-bubble .dshwv-b2{opacity:0;transform:scale(.7);transform-box:fill-box;transform-origin:50% 50%;transition:opacity .2s ease,transform .2s ease}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-bshape,.dshwv-bubble.dshwv-bubble-open .dshwv-b1,.dshwv-bubble.dshwv-bubble-open .dshwv-b2{opacity:1;transform:none}',
  '.dshwv-gif{position:absolute;left:44.25%;top:38%;transform:translate(-50%,-50%);max-width:calc(var(--dshw-u) * 560);max-height:calc(var(--dshw-u) * 400);display:none;opacity:0;transition:opacity .2s ease;pointer-events:none;-webkit-user-drag:none;user-select:none;object-fit:contain}',
  '.dshwv-root.dshwv-left .dshwv-gif{transform:translate(-50%,-50%) scaleX(-1)}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-gif{opacity:1}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-b2{transition-delay:0s}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-b1{transition-delay:.13s}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-bshape{transition-delay:.26s}',
  '.dshwv-bubble .dshwv-bshape{transition-delay:.1s}',
  '.dshwv-bubble .dshwv-b1{transition-delay:.2s}',
  '.dshwv-bubble .dshwv-b2{transition-delay:.3s}',
  // 文本块以「气泡椭圆中心」为锚（left = 454/1026，top = 247/700），并给定固定宽度 740u：
  // 绝对定位元素若不给宽度，可用宽度会是「容器宽 - left」= 0.5575 * base，三行文字被
  // 压到 ~560u 以内逐字折行、纵向撑破椭圆（旧版溢出 bug 的根因之一）。给足宽度后
  // 每行先按内容取自然宽（子元素 fit-content + auto margin），再由 fitBubbleText()
  // 统一缩放兜底，保证四角永不越出椭圆。
  '.dshwv-text{position:absolute;left:44.25%;top:35.2857%;width:calc(var(--dshw-u) * 740);transform:translate(-50%,-50%) scale(var(--dshwv-fit,1));text-align:center;color:#536ba9;line-height:1.15;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .16s ease,transform .3s ease}',
  '.dshwv-bubble.dshwv-bubble-open .dshwv-text{opacity:1;transition:opacity .16s ease .36s,transform .3s ease}',
  '.dshwv-root.dshwv-left .dshwv-text{transform:translate(-50%,-50%) scaleX(-1) scale(var(--dshwv-fit,1))}',
  // 行宽上限 620u 为长文本折行折中；但主金额（.dshwv-amount）不能被 max-width 卡死，
  // 否则 nowrap 文本会向右溢出 box，导致居中偏移且 offsetWidth 测不出真实溢出宽度。
  '.dshwv-text>*{width:-moz-fit-content;width:fit-content;max-width:calc(var(--dshw-u) * 620);margin-left:auto;margin-right:auto}',
  '.dshwv-label{font-size:calc(var(--dshw-u) * 54);font-weight:600;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.dshwv-amount{font-size:calc(var(--dshw-u) * 128);font-weight:800;line-height:1.05;max-width:none}',
  // 长金额字号自适应：绝不截断小数点，只调小字号 + 靠 fitBubbleText 按真实宽度兜底。
  '.dshwv-amount.dshwv-amount-md{font-size:calc(var(--dshw-u) * 100)}',
  '.dshwv-amount.dshwv-amount-sm{font-size:calc(var(--dshw-u) * 82)}',
  '.dshwv-amount.dshwv-amount-xs{font-size:calc(var(--dshw-u) * 68)}',
  '.dshwv-period{font-size:calc(var(--dshw-u) * 104);font-weight:800;line-height:1.05}',
  '.dshwv-wrap{white-space:normal;line-height:1.2}',
  '.dshwv-hint{font-size:calc(var(--dshw-u) * 56);color:#9fb0d9;letter-spacing:.02em;margin-top:calc(var(--dshw-u) * 9);min-height:calc(var(--dshw-u) * 64);line-height:1.15}',
  // Vercel 第二页的「说明 + 大数字」同一行：说明在左，百分比在右，基线对齐
  '.dshwv-card-row{display:flex!important;align-items:baseline;justify-content:center;gap:calc(var(--dshw-u) * 12);max-width:none;white-space:nowrap}',
  '.dshwv-card-cap{font-size:calc(var(--dshw-u) * 62);font-weight:600;color:#536ba9;letter-spacing:.02em;line-height:1.1;white-space:nowrap}',
  '.dshwv-card-val{font-size:calc(var(--dshw-u) * 118);font-weight:800;line-height:1.05;white-space:nowrap}',
  '.dshwv-menu-btn{position:absolute;top:calc(40.55% + 4px);right:4px;width:26px;height:26px;border:none;border-radius:6px;background:rgba(32,49,112,.85);cursor:pointer;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:0;z-index:2;opacity:0;transition:opacity .15s ease}',
  '.dshwv-menu-btn.dshwv-menu-btn-visible{opacity:1}',
  '.dshwv-menu-btn span{display:block;width:14px;height:2px;background:#fff;border-radius:1px}',
  '.dshwv-menu-btn:hover{background:#203170}',
  '.dshwv-menu{position:fixed;min-width:196px;background:rgba(255,255,255,.92);border:1px solid rgba(32,49,112,.35);border-radius:10px;padding:10px 12px;opacity:0;transform:scale(.92) translateY(-4px);transform-origin:top right;transition:opacity .18s ease,transform .2s cubic-bezier(.34,1.56,.64,1);pointer-events:none;z-index:10000;box-shadow:0 6px 18px rgba(0,0,0,.18);color-scheme:light}',
  '.dshwv-menu.dshwv-menu-open{opacity:1;transform:scale(1) translateY(0);pointer-events:auto}',
  '.dshwv-menu-row{display:flex;align-items:center;gap:8px;margin:5px 0;color:#203170;font-size:12px;white-space:nowrap}',
  '.dshwv-range{flex:1;min-width:0;accent-color:#203170}',
  '.dshwv-number{width:44px;border:1px solid rgba(32,49,112,.4);border-radius:6px;padding:2px 4px;font-size:12px;color:#203170;background:#fff;box-sizing:border-box}',
  '.dshwv-number:disabled{opacity:.4;background:rgba(32,49,112,.06);cursor:not-allowed}',
  '.dshwv-sound{flex:1;border:1px solid rgba(32,49,112,.4);border-radius:6px;background:rgba(32,49,112,.08);color:#203170;font-size:12px;padding:3px 0;cursor:pointer}',
  '.dshwv-sound:hover{background:rgba(32,49,112,.16)}',
  '.dshwv-check{width:16px;height:16px;accent-color:#203170;cursor:pointer;flex:0 0 auto}',
  '.dshwv-menu-sep{height:1px;background:rgba(32,49,112,.25);margin:6px 0}',
  '.dshwv-volpct{width:44px;text-align:right;color:#203170;font-size:12px}'
].join('\\n')

var styleEl = document.createElement('style')
styleEl.textContent = css
document.head.appendChild(styleEl)

var root = document.createElement('div')
root.className = 'dshwv-root'

var img = document.createElement('img')
img.className = 'dshwv-img'
img.src = IMG_URL
img.alt = 'DeepSeek 余额'
img.draggable = false

var menuBtn = document.createElement('button')
menuBtn.type = 'button'
menuBtn.className = 'dshwv-menu-btn'
menuBtn.title = '菜单'
menuBtn.innerHTML = '<span></span><span></span><span></span>'
menuBtn.addEventListener('click', function (e) { e.stopPropagation(); toggleMenu() })

var menuBox = document.createElement('div')
menuBox.className = 'dshwv-menu'
function menuLabel(text) {
  var s = document.createElement('span')
  s.textContent = text
  return s
}
function menuRow() {
  var r = document.createElement('div')
  r.className = 'dshwv-menu-row'
  return r
}
var scaleInput = document.createElement('input')
scaleInput.type = 'range'
scaleInput.min = String(MIN_SCALE)
scaleInput.max = String(MAX_SCALE)
scaleInput.step = '0.1'
scaleInput.className = 'dshwv-range'
scaleInput.value = '1.5'
var scaleNumber = document.createElement('input')
scaleNumber.type = 'number'
scaleNumber.min = '1'
scaleNumber.max = '20'
scaleNumber.step = '1'
scaleNumber.className = 'dshwv-number'
scaleNumber.value = '10'
scaleInput.addEventListener('pointerdown', function () { root.style.transition = 'none' })
scaleInput.addEventListener('input', function () { setScale(scaleInput.value) })
scaleInput.addEventListener('change', function () { root.style.transition = '' })
scaleNumber.addEventListener('focus', function () { root.style.transition = 'none' })
scaleNumber.addEventListener('blur', function () { root.style.transition = '' })
scaleNumber.addEventListener('input', function () {
  var v = Math.round(Number(scaleNumber.value))
  var s = MIN_SCALE + Math.max(0, Math.min(20, v) - 1) * (MAX_SCALE - MIN_SCALE) / 19
  setScale(s)
})
scaleNumber.addEventListener('change', function () {
  var v = Math.round(Number(scaleNumber.value))
  var s = MIN_SCALE + Math.max(0, Math.min(20, v) - 1) * (MAX_SCALE - MIN_SCALE) / 19
  setScale(s)
  root.style.transition = ''
})
var soundSelect = document.createElement('select')
soundSelect.className = 'dshwv-sound'
function soundOpt(value, label) {
  var o = document.createElement('option')
  o.value = value
  o.textContent = label
  return o
}
soundSelect.appendChild(soundOpt('duck', '小黄鸭'))
soundSelect.appendChild(soundOpt('fx1', '音效1'))
soundSelect.addEventListener('change', function () { setSoundSet(soundSelect.value) })
var usageSelect = document.createElement('select')
usageSelect.className = 'dshwv-sound'
usageSelect.title = '计费 provider：自动跟随当前会话实际用的模型；也可手动强制'
usageSelect.appendChild(soundOpt('auto', '自动跟随(推荐)'))
usageSelect.appendChild(soundOpt('official-ledger', '官方 · 余额(记账)'))
usageSelect.appendChild(soundOpt('official-token', '官方 · 余额(令牌)'))
usageSelect.appendChild(soundOpt('commandcode', 'CommandCode 用量'))
usageSelect.appendChild(soundOpt('vercel', 'Vercel Token Pass 用量'))
usageSelect.appendChild(soundOpt('gcp', 'GCP 赠金池'))
usageSelect.addEventListener('change', function () { setUsageMode(usageSelect.value) })
var peakSelect = document.createElement('select')
peakSelect.className = 'dshwv-sound'
peakSelect.appendChild(soundOpt('default', '默认'))
peakSelect.appendChild(soundOpt('liangwen', '梁文峰谷'))
peakSelect.appendChild(soundOpt('qiangqiang', '!?强强?!'))
peakSelect.addEventListener('change', function () { setPeakMode(peakSelect.value) })
var bubbleToggle = document.createElement('input')
bubbleToggle.type = 'checkbox'
bubbleToggle.className = 'dshwv-check'
bubbleToggle.checked = true
bubbleToggle.title = '开启/关闭思考气泡'
bubbleToggle.addEventListener('change', function () { setBubbleOn(bubbleToggle.checked) })
var turnCostToggle = document.createElement('input')
turnCostToggle.type = 'checkbox'
turnCostToggle.className = 'dshwv-check'
turnCostToggle.checked = true
turnCostToggle.title = '每轮对话结束后自动显示本轮消耗金额'
turnCostToggle.addEventListener('change', function () { setTurnCostOn(turnCostToggle.checked) })
var turnCostCloseInput = document.createElement('input')
turnCostCloseInput.type = 'number'
turnCostCloseInput.min = '0'
turnCostCloseInput.step = '1'
turnCostCloseInput.className = 'dshwv-number'
turnCostCloseInput.value = '5'
turnCostCloseInput.disabled = false // 跟随「每轮消耗提示」开关
turnCostCloseInput.title = '填 0 表示不自动关闭，需手动点击关闭'
turnCostCloseInput.addEventListener('input', function () { setTurnCostClose(turnCostCloseInput.value) })
turnCostCloseInput.addEventListener('change', function () { setTurnCostClose(turnCostCloseInput.value) })
var scrollGapToggle = document.createElement('input')
scrollGapToggle.type = 'checkbox'
scrollGapToggle.className = 'dshwv-check'
scrollGapToggle.checked = false
scrollGapToggle.title = '开启后挂件右侧按设定像素避开滚动条；关闭则贴边（盖住滚动条）'
scrollGapToggle.addEventListener('change', function () { setScrollGapOn(scrollGapToggle.checked) })
var scrollGapInput = document.createElement('input')
scrollGapInput.type = 'number'
scrollGapInput.min = '0'
scrollGapInput.step = '1'
scrollGapInput.className = 'dshwv-number'
scrollGapInput.value = '17'
scrollGapInput.disabled = true // 默认避让关 → 宽度不可修改，勾选后启用
scrollGapInput.title = '避让滚动条的像素宽度，填 0 表示贴边'
scrollGapInput.addEventListener('input', function () { setScrollGapPx(scrollGapInput.value) })
scrollGapInput.addEventListener('change', function () { setScrollGapPx(scrollGapInput.value) })
var row1 = menuRow()
row1.appendChild(menuLabel('大小'))
row1.appendChild(scaleInput)
row1.appendChild(scaleNumber)
var row2 = menuRow()
row2.appendChild(menuLabel('音效'))
row2.appendChild(soundSelect)
var volInput = document.createElement('input')
volInput.type = 'range'
volInput.min = '0'
volInput.max = '1'
volInput.step = '0.05'
volInput.className = 'dshwv-range'
volInput.value = '0.9'
var volPct = document.createElement('span')
volPct.className = 'dshwv-volpct'
volPct.textContent = '90%'
volInput.addEventListener('input', function () { setVol(volInput.value) })
var row3 = menuRow()
row3.appendChild(menuLabel('音量'))
row3.appendChild(volInput)
row3.appendChild(volPct)
var row4 = menuRow()
row4.appendChild(menuLabel('计费'))
row4.appendChild(usageSelect)
var row5 = menuRow()
row5.appendChild(menuLabel('峰谷'))
row5.appendChild(peakSelect)
var row6 = menuRow()
row6.appendChild(menuLabel('气泡'))
row6.appendChild(bubbleToggle)
var menuSep1 = document.createElement('div')
menuSep1.className = 'dshwv-menu-sep'
var row7 = menuRow()
row7.appendChild(menuLabel('每轮消耗提示'))
row7.appendChild(turnCostToggle)
row7.appendChild(menuLabel('自动关闭'))
row7.appendChild(turnCostCloseInput)
row7.appendChild(menuLabel('秒'))
var row9 = menuRow()
row9.appendChild(menuLabel('避让滚动条'))
row9.appendChild(scrollGapToggle)
row9.appendChild(menuLabel('宽度'))
row9.appendChild(scrollGapInput)
row9.appendChild(menuLabel('px'))
menuBox.appendChild(row1)
menuBox.appendChild(row2)
menuBox.appendChild(row3)
menuBox.appendChild(row4)
menuBox.appendChild(row5)
menuBox.appendChild(row6)
menuBox.appendChild(row7)
menuBox.appendChild(menuSep1)
menuBox.appendChild(row9)

var textBox = document.createElement('div')
textBox.className = 'dshwv-text'
var labelEl = document.createElement('div')
labelEl.className = 'dshwv-label'
labelEl.textContent = 'DeepSeek 余额'
function syncSourceLabel() {
  labelEl.textContent = state.source === 'commandcode'
    ? 'CommandCode 已用'
      : (state.source === 'gcp'
        ? 'GCP 赠金余额'
        : (state.source === 'vercel'
        ? (state.vc && state.vc.mode === 'credits' ? 'Vercel 赠金余额' : (state.display === 'amount' ? 'Vercel 剩余额度' : 'Vercel AI Gateway'))
        : 'DeepSeek 余额'))
}
var amountEl = document.createElement('div')
amountEl.className = 'dshwv-amount'
var hintEl = document.createElement('div')
hintEl.className = 'dshwv-hint'
textBox.appendChild(labelEl)
textBox.appendChild(amountEl)
textBox.appendChild(hintEl)

var bubbleBox = document.createElement('div')
bubbleBox.className = 'dshwv-bubble'
bubbleBox.innerHTML = '<svg viewBox="0 0 1026 700" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">' +
  '<path class="dshwv-bshape" fill="#FFFFFF" stroke="#203170" stroke-width="18" stroke-linejoin="round" stroke-linecap="round" d="M 827 248 A 373 232 0 1 0 81 246 A 373 232 0 0 0 301 465 A 57 32 10 0 0 413 484 A 373 232 0 0 0 827 248 Z"/>' +
  '<ellipse class="dshwv-b1" cx="352" cy="561" rx="37.5" ry="26" fill="#FFFFFF" stroke="#203170" stroke-width="18"/>' +
  '<ellipse class="dshwv-b2" cx="442" cy="646" rx="24.5" ry="18" fill="#FFFFFF" stroke="#203170" stroke-width="18"/>' +
  '</svg>'
var gifEl = document.createElement('img')
gifEl.className = 'dshwv-gif'
gifEl.src = GIF_URL
gifEl.alt = ''
gifEl.draggable = false
bubbleBox.appendChild(gifEl)
var gifFailed = false
gifEl.onerror = function () { gifFailed = true }
bubbleBox.appendChild(textBox)
bubbleBox.addEventListener('click', function (e) {
  e.stopPropagation()
  if (!bubbleShown) return
  if (costBubbleActive) {
    // 消耗金额泡泡：点击关闭（确认）
    hideCostBubble()
    return
  }
  if (bubbleRandomActive) {
    // 再次点击：关闭
    hideBubble()
  } else {
    // 首次点击：切到随机台词段，并重置自动关闭计时——
    // 保证第二段台词有完整停留时间（否则第 4 秒点击只看到 0.5 秒）
    bubbleRandomActive = true
    // Vercel 源：点气泡后的「第二页」固定展示专用额度明细（不放随机台词，更不显示峰谷时段）。
    bubbleRandomLines = (state.source === 'vercel' && state.vc) ? buildVercelLines() : pickRandomLines()
    swapBubbleContent(function () { applyBubbleLines(bubbleRandomLines) })
    if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null }
    bubbleTimer = setTimeout(hideBubble, BUBBLE_MS)
  }
})

var body = document.createElement('div')
body.className = 'dshwv-body'
body.appendChild(img)
body.appendChild(bubbleBox)
root.appendChild(body)
root.appendChild(menuBtn)
document.body.appendChild(root)
document.body.appendChild(menuBox)

// Position model: the widget is ALWAYS expressed in left/top px (so edge snaps
// animate smoothly via the CSS transition on both sides — switching to
// right/auto cannot transition and flashes). The anchor info (h/v + offsets)
// lives in state and is used by settle() to recompute coordinates on window
// resize and size changes, keeping the widget glued to its anchored edge.
var state = {
  scale: 1.5,
  h: 'right',
  hOff: 0,
  v: 'bottom',
  vOff: 0,
  left: 0,
  top: 0,
  balance: null,
  currency: null,
  todayUsage: null,
  isPeak: false,
  peakNextChangeAt: null,   // 下一切换时刻（绝对 epoch 秒，宿主下发；用于时段倒计时）
  source: 'official',   // 'official' | 'commandcode' | 'gcp' | 'vercel'
  display: 'amount',    // 'amount' | 'percent'（commandcode 源为主显示百分比）
  cc: null,             // commandcode 明细 { monthlyRemaining, fiveHourUsed, weeklyUsed, ... }
  vc: null,             // vercel 明细 { mode, monthlyRemainPct, fiveHourRemainPct, ... }
  status: 'loading',
  message: ''
}
var busy = false
var settleTimer = null
var animDelayTimer = null
var drag = null
var shown = null
var animId = null
var bubbleShown = false
var bubbleTimer = null
var bubbleRandomActive = false
var bubbleRandomLines = null
var BUBBLE_STYLE_CLASS = { A: 'dshwv-label', B: 'dshwv-amount', P: 'dshwv-period', C: 'dshwv-hint' }
function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)] }
function singleCenter(style, text, color, wrap) { return [null, { t: text, s: style, c: color || '', w: !!wrap }, null] }
// 时段倒计时文案：用宿主下发的绝对切换时刻算差值（而非"下发那一刻的剩余秒数"），
// 这样在响应缓存 TTL 内倒计时依然会正确递减。单位按 d/h/m 递降（5d21h / 2h15m / 43m）。
// 已过切换点、或宿主未给出切换点（12 天内无切换）时返回空串，调用方据此跳过显示。
function countdownText(atSec, isPeak) {
  var at = Number(atSec)
  if (!isFinite(at) || at <= 0) return ''
  var left = Math.floor(at - Date.now() / 1000)
  if (left <= 0) return ''
  var d = Math.floor(left / 86400)
  var h = Math.floor((left % 86400) / 3600)
  var m = Math.floor((left % 3600) / 60)
  var span = d > 0 ? (d + 'd' + h + 'h') : (h > 0 ? (h + 'h' + m + 'm') : (m + 'm'))
  return (isPeak ? '距空闲 ' : '距高峰 ') + span
}
// 当月套餐到期时间：入参是 Vercel 的 resets_at（ISO 时间）。
// 输出一句完整、不折行的灰字，如「当月套餐还剩30天到期」。
function monthExpiryText(iso) {
  var ms = Date.parse(String(iso || ''))
  if (!isFinite(ms)) return ''
  var left = Math.floor((ms - Date.now()) / 1000)
  if (left <= 0) return '当月套餐已到期'
  var d = Math.floor(left / 86400)
  var h = Math.floor((left % 86400) / 3600)
  var m = Math.floor((left % 3600) / 60)
  var span
  if (d > 0) span = d + '天'
  else if (h > 0) span = h + '小时'
  else if (m > 0) span = m + '分钟'
  else span = '不到1分钟'
  return '当月套餐还剩' + span + '到期'
}
// 5 小时窗口什么时候重置：入参是 Vercel 的 token_pass.window.resets_at（ISO 时间）。
// 输出第一页的小字，如「还剩4小时11分钟重置」。
function fiveHourResetText(iso) {
  var ms = Date.parse(String(iso || ''))
  if (!isFinite(ms)) return ''
  var left = Math.floor((ms - Date.now()) / 1000)
  if (left <= 0) return '即将重置'
  var h = Math.floor(left / 3600)
  var m = Math.floor((left % 3600) / 60)
  var span
  if (h > 0) span = h + '小时' + (m > 0 ? m + '分钟' : '')
  else if (m > 0) span = m + '分钟'
  else span = '不到1分钟'
  return '还剩' + span + '重置'
}
// Vercel Token Pass 专用的第二页（再点一下气泡出现）。
// 第一页大字 = 5 小时额度剩余%、小字 = 距 5 小时重置还剩多久；第二页只讲月度，不重复 5 小时：
//   第1行 小标题（蓝）：Vercel Token Pass
//   第2行 同一行：左侧深蓝说明「月额度」+ 右侧大号月剩余百分比（如 96.3%）
//   第3行 最底唯一灰字：当月套餐还剩30天到期（月度重置/套餐到期，单行不折行）
// 返回 __card 对象时由 applyVercelMonthlyCard() 渲染；其它回退格式仍返回三行数组。
// Vercel 全天同一计价、没有峰谷时段，也不展示任何「用了多少刀」的金额。
function buildVercelLines() {
  var vc = state.vc || {}
  if (vc.mode === 'credits') {
    // 没有生效中的 Token Pass：只报 AI Gateway 赠金余额（USD），不提「累计已用」。
    return [
      { t: 'Vercel AI Gateway 赠金:', s: 'A', c: '' },
      { t: fmt(state.balance, state.currency), s: 'P', c: '#2fa24c', w: true },
      { t: '当前可用余额', s: 'C', c: '' },
    ]
  }
  var vMoRemain = (vc.monthlyRemainPct !== null && vc.monthlyRemainPct !== undefined) ? Number(vc.monthlyRemainPct) : null
  var vExpiry = vc.resetsAt ? monthExpiryText(vc.resetsAt) : ''
  if (vMoRemain !== null) {
    return {
      __card: 'vercelMonthly',
      title: 'Vercel Token Pass',
      caption: '月额度',
      value: fmt(vMoRemain, state.currency, true),
      valueColor: vMoRemain < 20 ? '#e0433f' : '#2fa24c',
      expiry: vExpiry,
    }
  }
  // 无 granted 的旧格式：只报本期剩余金额（USD）+ 到期倒计时，不编造百分比。
  if (vc.remaining !== null && vc.remaining !== undefined) {
    return {
      __card: 'vercelMonthly',
      title: 'Vercel Token Pass',
      caption: '月额度',
      value: fmt(vc.remaining, state.currency),
      valueColor: '#2fa24c',
      expiry: vExpiry,
    }
  }
  // 极端兜底：只有 5h 数据可用
  var vFhUsed = (vc.fiveHourUsedPct !== null && vc.fiveHourUsedPct !== undefined) ? Number(vc.fiveHourUsedPct) : null
  if (vFhUsed !== null) {
    return [
      { t: 'Vercel Token Pass', s: 'A', c: '' },
      { t: '5小时已用 ' + fmt(vFhUsed, state.currency, true), s: 'P', c: vFhUsed >= 80 ? '#e0433f' : '#2fa24c' },
    ]
  }
  return [
    { t: 'Vercel Token Pass', s: 'A', c: '' },
    { t: '额度数据暂不可用', s: 'C', c: '' },
  ]
}
function buildGroup1() {
  var cd = countdownText(state.peakNextChangeAt, !!state.isPeak)
  // CommandCode 源：峰谷时段 + 已用额度（峰谷判断与官方同一时段）
  if (state.source === 'commandcode') {
    var cc = state.cc || {}
    var peak = !!state.isPeak
    var cOffText = '空闲时段'
    var cPeakText = '高峰时段'
    if (peakMode === 'liangwen') {
      cOffText = '梁文谷'
      cPeakText = '梁文峰'
    } else if (peakMode === 'qiangqiang') {
      cOffText = '!?谷谷?!'
      cPeakText = '!?峰峰?!'
    }
    var usedPct = state.balance
    var pctTxt = (usedPct !== null && usedPct !== undefined) ? fmt(usedPct, state.currency, true) : '--'
    var cLines = peak ? cPeakText : cOffText
    if (cd) cLines += ' · ' + cd
    var lines = [
      { t: '当前时间段为:', s: 'A', c: '' },
      { t: cLines, s: 'P', c: peak ? '#e0433f' : '#2fa24c', w: true },
      { t: '已用 ' + pctTxt, s: 'C', c: '' },
    ]
    // 剩余额度补充到明细行（有空间时）；太多则省略避免溢出
    if (cc && isFinite(Number(cc.monthlyRemainPct))) {
      lines[2].t += ' · 剩 ' + fmt(cc.monthlyRemainPct, state.currency, true)
    }
    lines[2].w = true
    return lines
  }
  // GCP 源：Google 侧统一单价、没有峰谷之分；展示本地估算的赠金池剩余、今日已用与占比。
  if (state.source === 'gcp') {
    var gRemain = Number(state.balance)
    var gToday = state.todayUsage !== null && state.todayUsage !== undefined ? fmt(state.todayUsage, state.currency) : '--'
    return [
      { t: 'GCP 赠金池:', s: 'A', c: '' },
      { t: '剩 NT$ ' + (isFinite(gRemain) ? gRemain.toFixed(2) : '--'), s: 'P', c: '#2fa24c', w: true },
      { t: '今日已用 ' + gToday, s: 'C', c: '' },
    ]
  }
  // Vercel 源：没有峰谷计价，气泡只展示额度用量明细（见 buildVercelLines）。
  if (state.source === 'vercel') return buildVercelLines()
  var peak = !!state.isPeak
  var offText = '空闲时段'
  var peakText = '高峰时段'
  if (peakMode === 'liangwen') {
    offText = '梁文谷'
    peakText = '梁文峰'
  } else if (peakMode === 'qiangqiang') {
    offText = '!?谷谷?!'
    peakText = '!?峰峰?!'
  }
  var pText = peak ? peakText : offText
  if (cd) pText += ' · ' + cd
  return [
    { t: '当前时间段为:', s: 'A', c: '' },
    { t: pText, s: 'P', c: peak ? '#e0433f' : '#2fa24c', w: true },
    { t: '今日已用 ' + fmt(state.todayUsage, state.currency), s: 'C', c: '' },
  ]
}
var RANDOM_GROUPS = [
  { w: 45, lines: buildGroup1 },
  { w: 7, lines: function () { return singleCenter('B', pickOne(['好模型... ↓', '好女孩...↓'])) } },
  { w: 7, lines: function () { return singleCenter('A', pickOne(['不知道用户有什么用，先赶走吧~', '我...我...我也要挣钱吗？', '我去吃饭啦，测完叫我', '压力一只蓝色大肥鱼？！', 'DeepSleep...', '坏了...用户彻底怒了！']), '', true) } },
  { w: 10, lines: function () { return { gif: true } } },
  { w: 3, lines: function () { return singleCenter('A', pickOne(['你目录里的dsh是什么...大烧货吗...?', '恭喜你实现token自由！token全跑了！', '真当我是便宜货啊...']), '', true) } },
  { w: 1, lines: function () { return singleCenter('B', '哦鲸鲸... ') } },
]
function pickRandomLines() {
  var total = 0
  for (var i = 0; i < RANDOM_GROUPS.length; i++) total += RANDOM_GROUPS[i].w
  var r = Math.random() * total
  for (var i = 0; i < RANDOM_GROUPS.length; i++) {
    r -= RANDOM_GROUPS[i].w
    if (r < 0) return RANDOM_GROUPS[i].lines()
  }
  return RANDOM_GROUPS[RANDOM_GROUPS.length - 1].lines()
}
// —— 气泡文字自适应 ——
// 气泡是固定几何的 SVG（viewBox 1026x700）：椭圆 cx=454 cy=247 rx=373 ry=232，
// 描边 18 在边界两侧各占 9。三行文字的行数随内容浮动（长倒计时、commandcode
// 的「已用 … · 剩 …」都会折行），固定字号必然在部分内容下纵向撑破椭圆 —— 这正是
// 「气泡文字溢出」的根因。这里按内容实测尺寸反算一个缩放系数：文本块以椭圆中心
// 为锚、四角必须落在椭圆内（留 6% 余量），超出就整体等比缩小，永不溢出。
var BUBBLE_GEO = { w: 1026, cx: 454, cy: 247, rx: 373, ry: 232, stroke: 18 }
var FIT_MARGIN = 0.94
var MIN_FIT = 0.2
function fitBubbleText() {
  try {
    if (gifEl.style.display === 'block') {
      // gif 台词：文字整体隐藏，缩放无意义
      textBox.style.setProperty('--dshwv-fit', '1')
      return
    }
    var bw = bubbleBox.offsetWidth || bubbleBox.getBoundingClientRect().width
    if (!bw) return
    var els = [labelEl, amountEl, hintEl]
    var cw = 0
    for (var i = 0; i < 3; i++) {
      if (els[i].style.display === 'none') continue
      var ew = Math.max(els[i].offsetWidth || 0, els[i].scrollWidth || 0)
      if (ew > cw) cw = ew
    }
    var ch = textBox.offsetHeight
    if (!cw || !ch) return
    var u = bw / BUBBLE_GEO.w
    var rx = (BUBBLE_GEO.rx - BUBBLE_GEO.stroke / 2) * u
    var ry = (BUBBLE_GEO.ry - BUBBLE_GEO.stroke / 2) * u
    if (!(rx > 0) || !(ry > 0)) return
    // 文本块中心与椭圆中心重合（CSS 的 left/top 已按同一几何对齐），四角对称，
    // 于是「四角都在椭圆内」等价于 (cw/2/rx)^2 + (ch/2/ry)^2 <= 1。
    var need = Math.pow(cw / 2 / rx, 2) + Math.pow(ch / 2 / ry, 2)
    var fit = need > 0 ? FIT_MARGIN / Math.sqrt(need) : 1
    if (!isFinite(fit) || fit > 1) fit = 1
    if (fit < MIN_FIT) fit = MIN_FIT
    textBox.style.setProperty('--dshwv-fit', String(fit))
  } catch (err) {}
}
function applyBubbleLines(lines) {
  if (lines && lines.__card === 'vercelMonthly') {
    applyVercelMonthlyCard(lines)
    return
  }
  if (lines && lines.gif) {
    // gif 台词组：只显示 gif，隐藏三行文字（display 必须显式覆盖 CSS 的 none）
    if (gifFailed) {
      // gif 加载失败/路由缺失：降级为文字台词，避免空白白色气泡
      lines = singleCenter('A', pickOne(['gif 加载失败了...', '今天没有动图给你看~', '呜呜 动图不见了...']), '', true)
    } else {
      if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
      gifEl.style.display = 'block'
      gifEl.style.opacity = ''
      labelEl.style.display = 'none'
      amountEl.style.display = 'none'
      hintEl.style.display = 'none'
      fitBubbleText()
      return
    }
  }
  if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
  gifEl.style.display = 'none'
  gifEl.style.opacity = ''
  var els = [labelEl, amountEl, hintEl]
  for (var i = 0; i < 3; i++) {
    var el = els[i]
    var ln = lines && lines[i]
    if (ln) {
      el.style.display = ''
      el.className = (BUBBLE_STYLE_CLASS[ln.s] || 'dshwv-label') + (ln.w ? ' dshwv-wrap' : '')
      el.textContent = ln.t
      el.style.color = ln.c || ''
    } else {
      el.style.display = 'none'
      el.textContent = ''
      el.style.color = ''
    }
  }
  fitBubbleText()
}
// Vercel 第二页的专属卡片：三行，不再有两行外观一样的灰字。
//   第1行 小标题（蓝色）：Vercel Token Pass
//   第2行 同一行：左侧深蓝「月额度」+ 右侧大号绿色月剩余百分比
//   第3行 最底灰字：当月套餐还剩30天到期（唯一的灰色小字）
function applyVercelMonthlyCard(card) {
  if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
  gifEl.style.display = 'none'
  gifEl.style.opacity = ''
  labelEl.style.display = ''
  labelEl.className = 'dshwv-label'
  labelEl.style.color = ''
  labelEl.textContent = card.title || 'Vercel Token Pass'
  amountEl.style.display = ''
  amountEl.className = 'dshwv-amount dshwv-card-row'
  amountEl.style.color = ''
  amountEl.textContent = ''
  var capEl = document.createElement('span')
  capEl.className = 'dshwv-card-cap'
  capEl.textContent = card.caption || ''
  var valEl = document.createElement('span')
  valEl.className = 'dshwv-card-val'
  valEl.textContent = card.value || '--'
  valEl.style.color = card.valueColor || '#2fa24c'
  amountEl.appendChild(capEl)
  amountEl.appendChild(valEl)
  if (card.expiry) {
    hintEl.style.display = ''
    hintEl.className = 'dshwv-hint'
    hintEl.style.color = ''
    hintEl.textContent = card.expiry
  } else {
    hintEl.style.display = 'none'
    hintEl.textContent = ''
  }
  fitBubbleText()
}
var bubbleSwapTimer = null
var hintFadeTimer = null
var gifFadeTimer = null
var lastHintText = null
function setHint(text) {
  // 首次/恢复（lastHintText===null）时直接写文本，不做淡出淡入——否则
  // 气泡打开或按压重开时会先淡出再淡入，造成「消失一下又出现」。
  // 只有气泡打开期间的内容变化（加载中→今日已用）才走动画。
  if (text === lastHintText) { fitBubbleText(); return }
  var first = lastHintText === null
  lastHintText = text
  if (first || !bubbleShown) {
    hintEl.textContent = text
    fitBubbleText()
    return
  }
  hintEl.style.transition = 'opacity .18s ease'
  hintEl.style.opacity = '0'
  hintFadeTimer = setTimeout(function () {
    hintFadeTimer = null
    hintEl.textContent = text
    hintEl.style.opacity = '1'
    fitBubbleText()
    setTimeout(function () {
      hintEl.style.transition = ''
      hintEl.style.opacity = ''
    }, 220)
  }, 190)
}
function swapBubbleContent(applyFn) {
  if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null }
  textBox.style.transition = 'opacity .18s ease'
  textBox.style.opacity = '0'
  bubbleSwapTimer = setTimeout(function () {
    bubbleSwapTimer = null
    applyFn()
    textBox.style.opacity = '1'
    setTimeout(function () {
      textBox.style.transition = ''
      textBox.style.opacity = ''
    }, 220)
  }, 190)
}
function restoreBubbleLines() {
  if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null }
  if (hintFadeTimer) { clearTimeout(hintFadeTimer); hintFadeTimer = null }
  if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
  lastHintText = null
  textBox.style.transition = ''
  textBox.style.opacity = ''
  gifEl.style.display = 'none'
  gifEl.style.opacity = ''
  labelEl.style.display = ''
  labelEl.className = 'dshwv-label'
  labelEl.textContent = state.source === 'commandcode'
    ? 'CommandCode 已用'
      : (state.source === 'gcp'
        ? 'GCP 赠金余额'
        : (state.source === 'vercel'
        ? (state.vc && state.vc.mode === 'credits' ? 'Vercel 赠金余额' : (state.display === 'amount' ? 'Vercel 剩余额度' : 'Vercel AI Gateway'))
        : 'DeepSeek 余额'))
  labelEl.style.color = ''
  amountEl.style.display = ''
  amountEl.className = 'dshwv-amount'
  amountEl.style.color = ''
  hintEl.style.display = ''
  hintEl.className = 'dshwv-hint'
  hintEl.style.color = ''
  render()
}
function showBubble() {
  if (!bubbleOn) return
  // 消耗金额泡泡显示期间，余额变动不再弹出普通泡泡
  if (costBubbleActive) return
  if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null }
  if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
  bubbleShown = true
  bubbleRandomActive = false
  restoreBubbleLines()
  bubbleBox.classList.add('dshwv-bubble-open')
  // 默认展示当前内容；点击气泡切到随机台词段；总时长 5 秒自动关闭
  bubbleTimer = setTimeout(hideBubble, BUBBLE_MS)
}
function hideBubble() {
  if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null }
  if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null }
  if (hintFadeTimer) { clearTimeout(hintFadeTimer); hintFadeTimer = null }
  textBox.style.transition = ''
  textBox.style.opacity = ''
  hintEl.style.transition = ''
  hintEl.style.opacity = ''
  bubbleRandomActive = false
  bubbleRandomLines = null
  bubbleShown = false
  // 只销毁 gif 显示；三行文字保持现状让气泡自然淡出——不能在关闭瞬间
  // 恢复成余额内容（否则随机台词界面会闪现余额）。文字恢复交给下次
  // showBubble() 的 restoreBubbleLines()（那时气泡隐藏，恢复过程不可见）。
  bubbleBox.classList.remove('dshwv-bubble-open')
  // gif 靠 CSS opacity 过渡淡出；display:none 会跳过过渡，须等淡出完成再隐藏
  gifFadeTimer = setTimeout(function () {
    gifFadeTimer = null
    gifEl.style.display = 'none'
  }, 240)
}

// —— 每轮对话消耗金额泡泡 ——
var costBubbleTimer = null
// d: last-turn.json 载荷。官方源 { amount(CNY), ... }；
// CommandCode 源 { cc:{ tokens(本轮真实token), remainUsd, remainPct, ... } }
function showCostBubble(d) {
  if (!bubbleOn || !turnCostOn) return
  if (costBubbleTimer) { clearTimeout(costBubbleTimer); costBubbleTimer = null }
  if (bubbleTimer) { clearTimeout(bubbleTimer); bubbleTimer = null }
  if (gifFadeTimer) { clearTimeout(gifFadeTimer); gifFadeTimer = null }
  // 取消进行中的余额数字滚动与延迟计时器，避免竞态覆盖成本金额
  if (animId) { cancelAnimationFrame(animId); animId = null }
  if (animDelayTimer) { clearTimeout(animDelayTimer); animDelayTimer = null }
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null }
  costBubbleActive = true
  bubbleRandomActive = false
  bubbleShown = true
  lastHintText = null
  gifEl.style.display = 'none'
  gifEl.style.opacity = ''
  labelEl.style.display = ''
  labelEl.className = 'dshwv-label'
  labelEl.style.color = ''
  amountEl.style.display = ''
  amountEl.className = 'dshwv-amount'
  var gcp = d && d.gcp
  var cc = d && d.cc
  if (gcp && isFinite(Number(gcp.costUsd))) {
    // GCP 口径：第一行 本轮扣减的 NT$ 金额；第二行 池内剩余（本地估算）
    labelEl.textContent = '本轮消耗:'
    amountEl.textContent = 'NT$ ' + Number(gcp.costTwd).toFixed(2)
    amountEl.style.color = '#e0433f'
    hintEl.style.display = ''
    hintEl.className = 'dshwv-hint'
    hintEl.style.color = ''
    hintEl.textContent = '剩 NT$ ' + Number(gcp.remainTwd).toFixed(2)
  } else if (cc && isFinite(Number(cc.tokens))) {
    // CommandCode 口径：第一行 本轮 token 量(M 单位, 更短防溢出)；第二行 剩余月额度
    labelEl.textContent = '本轮:'
    var tok = Number(cc.tokens)
    // ≥1M 显示 M；≥1k 显示 k；否则原数 —— M 让大额更紧凑
    var tokTxt
    if (tok >= 1000000) tokTxt = (tok / 1000000).toFixed(2) + 'M'
    else if (tok >= 1000) tokTxt = (tok / 1000).toFixed(1) + 'k'
    else tokTxt = String(tok)
    amountEl.textContent = tokTxt
    amountEl.style.color = '#e0433f'
    hintEl.style.display = ''
    hintEl.className = 'dshwv-hint'
    hintEl.style.color = ''
    var remainTxt = ''
    // 只放最核心的剩余额度，避免一长串撑爆气泡
    if (cc.remainPct !== null && cc.remainPct !== undefined && isFinite(Number(cc.remainPct))) {
      remainTxt = '剩 ' + Number(cc.remainPct).toFixed(1) + '%'
    } else if (cc.remainUsd !== null && cc.remainUsd !== undefined && isFinite(Number(cc.remainUsd))) {
      remainTxt = '剩 $' + Number(cc.remainUsd).toFixed(2)
    } else {
      remainTxt = '额度获取失败'
    }
    hintEl.textContent = remainTxt
  } else {
    // 官方口径：第一行 ¥ 金额
    var amount = d && d.amount
    labelEl.textContent = '上一轮对话消耗:'
    amountEl.textContent = '¥ ' + (isFinite(Number(amount)) ? Number(amount).toFixed(2) : '--')
    amountEl.style.color = '#e0433f'
    hintEl.style.display = 'none'
    hintEl.textContent = ''
    hintEl.style.color = ''
  }
  textBox.style.transition = ''
  textBox.style.opacity = ''
  bubbleBox.classList.add('dshwv-bubble-open')
  applyAmountScale(amountEl.textContent)
  fitBubbleText()
  if (turnCostCloseMs > 0) {
    costBubbleTimer = setTimeout(hideCostBubble, turnCostCloseMs)
  }
}
function hideCostBubble() {
  if (costBubbleTimer) { clearTimeout(costBubbleTimer); costBubbleTimer = null }
  var wasGcp = state.source === 'gcp'
  costBubbleActive = false
  hideBubble()
  // GCP 扣减为纯本地账本，关掉本轮消耗提示后立刻刷一次，让主余额丝滑滚到最新值
  if (wasGcp) {
    setTimeout(function () { refresh(false) }, 260)
  }
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v) }
function viewport() {
  return {
    w: window.innerWidth || document.documentElement.clientWidth || 1280,
    h: window.innerHeight || document.documentElement.clientHeight || 800
  }
}
function rightGap() {
  // 开关关闭：贴边（不避让滚动条）
  if (!scrollGapOn) return 0
  // 开启：用用户填写的像素；填 0 也贴边
  return scrollGapPx > 0 ? scrollGapPx : 0
}
function fmt(balance, currency, isPercent) {
  var num = Number(balance)
  if (isPercent) {
    return isFinite(num) ? num.toFixed(1) + '%' : '--'
  }
  var fixed = isFinite(num) ? num.toFixed(2) : '--'
  if (currency === 'CNY') return '¥ ' + fixed
  if (currency === 'TWD') return 'NT$ ' + fixed
  if (currency === 'USD') return '$ ' + fixed
  return fixed + ' ' + currency
}
// 第一页主数字的绘制入口：Vercel Token Pass 用「左说明 + 右大数字」的同一行布局
// （与第二页的月额度卡同一套视觉语言）；其它数据源仍是一条纯数字。
//   第一行标题由 syncSourceLabel 写模型提供商名「Vercel AI Gateway」；
//   说明：左「5小时使用」右「已用百分比」；没有 5h 窗口（Token Pass Plus）时用「月额度」。
function isVercelTokenPassMain() {
  return state.source === 'vercel' && state.vc && state.vc.mode === 'token_pass' && state.display === 'percent'
}
function paintMainAmount(text) {
  if (isVercelTokenPassMain()) {
    var vc = state.vc || {}
    var has5h = vc.fiveHourUsedPct !== null && vc.fiveHourUsedPct !== undefined
    var capText = has5h ? '5小时使用' : '月额度'
    var usedNum = Number(vc.fiveHourUsedPct)
    var color = (has5h && isFinite(usedNum) && usedNum >= 80) ? '#e0433f' : '#2fa24c'
    amountEl.className = 'dshwv-amount dshwv-card-row'
    amountEl.style.color = ''
    amountEl.textContent = ''
    var capEl = document.createElement('span')
    capEl.className = 'dshwv-card-cap'
    capEl.textContent = capText
    var valEl = document.createElement('span')
    valEl.className = 'dshwv-card-val'
    valEl.textContent = text
    valEl.style.color = color
    amountEl.appendChild(capEl)
    amountEl.appendChild(valEl)
    return
  }
  amountEl.className = 'dshwv-amount'
  amountEl.style.color = ''
  amountEl.textContent = text
  applyAmountScale(text)
}
function animateAmount(from, to, currency, duration) {
  // 消耗金额泡泡显示期间，余额数字滚动不触碰金额行
  if (costBubbleActive) return
  if (animId) cancelAnimationFrame(animId)
  if (from === null || !isFinite(from)) from = to
  if (from === to) {
    shown = to
    paintMainAmount(fmt(to, currency, state.display === 'percent'))
    fitBubbleText()
    return
  }
  var startTime = null
  function step(ts) {
    // 帧级保护：成本泡泡出现后立即停止滚动，避免后续帧把余额写进金额行
    if (costBubbleActive) {
      animId = null
      return
    }
    if (startTime === null) startTime = ts
    var t = Math.min(1, (ts - startTime) / duration)
    var eased = 1 - Math.pow(1 - t, 3)
    var val = from + (to - from) * eased
    paintMainAmount(fmt(val, currency, state.display === 'percent'))
    fitBubbleText()
    if (t < 1) {
      animId = requestAnimationFrame(step)
    } else {
      animId = null
      shown = to
      paintMainAmount(fmt(to, currency, state.display === 'percent'))
      fitBubbleText()
    }
  }
  animId = requestAnimationFrame(step)
}
function render() {
  // 消耗金额泡泡显示期间，余额渲染不覆盖其内容（金额行/标题行/提示行）
  if (costBubbleActive) return
  syncSourceLabel()
  var amount, hint
  var pct = state.display === 'percent'
  if (state.status === 'error') {
    amount = shown !== null ? fmt(shown, state.currency, pct) : '--'
    hint = state.message ? state.message.slice(0, 14) : '获取失败 · 点击重试'
  } else if (state.balance === null) {
    amount = shown !== null ? fmt(shown, state.currency, pct) : '…'
    hint = '加载中…'
  } else {
    amount = shown !== null ? fmt(shown, state.currency, pct) : fmt(state.balance, state.currency, pct)
    if (state.source === 'commandcode') {
      // CommandCode 源：主数字=剩余额度百分比；副行只显示 5h 窗口（防溢出）
      var fhPct = state.todayUsage
      if (fhPct !== null && fhPct !== undefined) {
        hint = '5h已用 ' + fmt(fhPct, state.currency, true)
      } else {
        hint = 'CommandCode 已用'
      }
    } else if (state.source === 'vercel') {
      // Vercel 第一页：第一行=提供商名 Vercel AI Gateway；大字行=左「5小时使用」+ 右已用额度%；
      // 第三行小字=距离 5 小时重置还剩多久。
      // （月额度剩余百分比在第二页气泡卡里显示，两页不重复）
      // 没有生效中的 Token Pass 时退回显示 AI Gateway 余额（无百分比）。
      var vcs = state.vc || {}
      if (vcs.mode === 'credits') {
        hint = 'AI Gateway 余额'
      } else if (vcs.fiveHourUsedPct !== null && vcs.fiveHourUsedPct !== undefined) {
        hint = vcs.fiveHourResetsAt ? fiveHourResetText(vcs.fiveHourResetsAt) : '5小时使用'
      } else if (vcs.resetsAt) {
        // 没有 5 小时窗口（如 Token Pass Plus）：显示月额度到期时间
        hint = monthExpiryText(vcs.resetsAt)
      } else {
        hint = state.display === 'percent' ? '5小时使用' : 'Token Pass 剩余额度'
      }
    } else if (state.source === 'gcp') {
      hint = '今日已用 ' + (state.todayUsage !== null && state.todayUsage !== undefined ? fmt(state.todayUsage, state.currency) : '--')
    } else {
      hint = '今日已用 ' + (state.todayUsage !== null && state.todayUsage !== undefined ? fmt(state.todayUsage, state.currency) : '--')
    }
  }
  paintMainAmount(amount)
  if (bubbleRandomActive && bubbleRandomLines) {
    applyBubbleLines(bubbleRandomLines)
  } else {
    setHint(hint)
  }
}

// 按实际文本长度切换字号档（fitBubbleText 之外的第二道保险）：
// 128u 只够 7 个字符舒服放下；8–9 → md，10–11 → sm，12+ → xs。
function applyAmountScale(text) {
  try {
    var n = String(text == null ? '' : text).length
    var cls = amountEl.className.replace(/\s*dshwv-amount-(md|sm|xs)/g, '')
    if (n >= 12) cls += ' dshwv-amount-xs'
    else if (n >= 10) cls += ' dshwv-amount-sm'
    else if (n >= 8) cls += ' dshwv-amount-md'
    amountEl.className = cls
  } catch (err) {}
}
function express() {
  root.style.right = 'auto'
  root.style.bottom = 'auto'
  root.style.left = state.left + 'px'
  root.style.top = state.top + 'px'
  root.classList.toggle('dshwv-left', state.h === 'left')
}
function settle() {
  var vp = viewport()
  var w = root.offsetWidth || root.getBoundingClientRect().width || 0
  var h = root.offsetHeight || root.getBoundingClientRect().height || 0
  if (drag && drag.active) {
    // mid-drag resize: keep the pointer-follow position, just clamp into view
    state.left = clamp(state.left, 0, Math.max(0, vp.w - w - rightGap()))
    state.top = clamp(state.top, 0, Math.max(0, vp.h - h))
    express()
    return
  }
  if (state.h === 'right') {
    state.left = Math.max(0, vp.w - w - state.hOff - rightGap())
  } else if (state.h === 'left') {
    state.left = state.hOff
  } else {
    state.left = clamp(state.left, 0, Math.max(0, vp.w - w - rightGap()))
  }  if (state.v === 'bottom') {
    state.top = Math.max(0, vp.h - h - state.vOff)
  } else if (state.v === 'top') {
    state.top = state.vOff
  } else {
    state.top = clamp(state.top, 0, Math.max(0, vp.h - h))
  }
  express()
}
function refresh(manual) {
  if (busy) return
  busy = true
  if (animDelayTimer) { clearTimeout(animDelayTimer); animDelayTimer = null }
  if (manual || state.balance === null) { state.status = 'loading'; render() }
  var ctrl = null
  var timer = null
  try {
    ctrl = new AbortController()
    timer = setTimeout(function () { try { ctrl.abort() } catch (err) {} }, FETCH_TIMEOUT_MS)
  } catch (err) {}
  fetch(BALANCE_URL, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { return r.json() })
    .then(function (data) {
      if (data && data.ok) {
        var nb = Number(data.totalBalance)
        var nc = String(data.currency || 'CNY')
        var ns = data.source === 'commandcode'
          ? 'commandcode'
          : (data.source === 'gcp' ? 'gcp' : (data.source === 'vercel' ? 'vercel' : 'official'))
        // 数据源切换：数字语义变了，不做滚动动画，直接落定
        var sourceChanged = state.source !== null && state.source !== ns
        state.source = ns
        state.display = data.display === 'percent' ? 'percent' : 'amount'
        state.cc = ns === 'commandcode' && data.cc ? data.cc : null
        state.vc = ns === 'vercel' && data.vc ? data.vc : null
        var changed = state.balance !== null && (nb !== state.balance || nc !== state.currency)
        var currencyChanged = state.currency !== null && nc !== state.currency
        state.balance = nb
        state.currency = nc
        state.message = ''
        state.todayUsage = data.todayUsage !== undefined ? data.todayUsage : null
        state.isPeak = !!data.isPeak
        state.peakNextChangeAt = (typeof data.peakNextChangeAt === 'number') ? data.peakNextChangeAt : null
        if (sourceChanged) {
          // 数据源刚切换：立即停掉旧滚动，直接写新数字
          if (animId) { cancelAnimationFrame(animId); animId = null }
          if (animDelayTimer) { clearTimeout(animDelayTimer); animDelayTimer = null }
          shown = nb
          state.status = 'ok'
          render()
        } else if (changed && !currencyChanged) {
          if (!manual) {
            showBubble()
            state.status = 'changing'
            // balance-change bubble: wait 0.3s after it floats out, then roll the number
            if (animDelayTimer) clearTimeout(animDelayTimer)
            animDelayTimer = setTimeout(function () {
              animDelayTimer = null
              animateAmount(shown, nb, nc, ANIM_MS)
            }, 300)
            if (settleTimer) clearTimeout(settleTimer)
            settleTimer = setTimeout(function () {
              settleTimer = null
              if (state.status === 'changing') { state.status = 'ok'; render() }
            }, CHANGE_MS + 300)
          } else {
            animateAmount(shown, nb, nc, ANIM_MS)
            state.status = 'ok'
            render()
          }
        } else {
          if (animId === null) shown = nb
          state.status = 'ok'
          render()
        }
      } else {
        state.status = 'error'
        state.message = (data && data.error) ? String(data.error) : '获取失败'
        render()
      }
    })
    .catch(function () {
      state.status = 'error'
      state.message = '获取失败'
      render()
    })
    .finally(function () {
      busy = false
      if (timer) clearTimeout(timer)
    })
}
var soundOn = true
var soundVol = 0.9
var soundSet = 'duck'
var usageMode = 'ledger'      // 官方源内的今日已用口径: 'ledger' | 'token'
// 默认「自动跟随(推荐)」：按当前会话实际用的模型/provider 自动切换；
// 用户也可在菜单里手动强制指定官方 / CommandCode / Vercel Token Pass / GCP 赠金池。
var usageChoice = 'auto'      // 'auto'(自动跟随) | 'official-ledger' | 'official-token' | 'commandcode' | 'vercel' | 'gcp'
var peakMode = 'default'
var bubbleOn = true
var turnCostOn = true
var turnCostCloseMs = 5000
var costBubbleActive = false
var scrollGapOn = false
var scrollGapPx = 17
// 组合选择值: 'auto' | 'official-ledger' | 'official-token' | 'commandcode' | 'vercel' | 'gcp'
function choiceToParts(v) {
  if (v === 'gcp') return { ds: 'gcp', um: 'ledger' }
  if (v === 'vercel') return { ds: 'vercel', um: 'ledger' }
  if (v === 'commandcode') return { ds: 'commandcode', um: 'ledger' }
  if (v === 'official-token') return { ds: 'official', um: 'token' }
  if (v === 'official-ledger' || v === 'official') return { ds: 'official', um: 'ledger' }
  return { ds: null, um: 'ledger' } // auto: ds=null 表由后端自动判定
}
function partsToChoice() {
  return usageChoice
}
function saveConfig() {
  var p = Promise.resolve()
  try {
    // usageChoice 一并落盘（'auto' 表示自动跟随；其它值表示手动强制源）。
    var cfgBody = { scale: state.scale, sound: soundOn, vol: soundVol, soundSet: soundSet, usageMode: usageMode, usageChoice: usageChoice, peakMode: peakMode, bubbleOn: bubbleOn, turnCostOn: turnCostOn, turnCostCloseMs: turnCostCloseMs, scrollGapOn: scrollGapOn, scrollGapPx: scrollGapPx }
    var parts = choiceToParts(usageChoice)
    if (parts.ds) cfgBody.dataSource = parts.ds
    p = fetch(SIZE_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfgBody) })
    // 锚点位置记忆：记录相对边框的离边距离，窗口 resize 后保持（localStorage）。
    // v:2 = 净距离格式（剥离避让距离），v:1 旧格式含避让距离，恢复时废弃旧格式。
    var vp = viewport()
    var w = root.offsetWidth || root.getBoundingClientRect().width || 0
    var h = root.offsetHeight || root.getBoundingClientRect().height || 0
    var leftDist = state.left
    var rightDist = vp.w - state.left - w
    var topDist = state.top
    var bottomDist = vp.h - state.top - h
    var hAnchor = leftDist <= rightDist ? 'left' : 'right'
    var hDistRaw = Math.round(Math.min(leftDist, rightDist))
    var hDist = hAnchor === 'right' && scrollGapOn ? Math.max(0, hDistRaw - rightGap()) : hDistRaw
    localStorage.setItem('dshw-pos', JSON.stringify({
      v: 2,
      hAnchor: hAnchor,
      hDist: hDist,
      vAnchor: topDist <= bottomDist ? 'top' : 'bottom',
      vDist: Math.round(Math.min(topDist, bottomDist))
    }))
  } catch (err) {}
  return p
}
function setUsageMode(v) {
  var parts = choiceToParts(v)
  usageChoice = v
  usageMode = parts.um || 'ledger'
  usageSelect.value = partsToChoice()
  // 先 PUT 落盘（服务端据此清缓存），完成后再拉 —— 顺序确定，杜绝读到旧缓存
  saveConfig()
    .then(function () { refresh(true) })
    .catch(function () { refresh(true) })
}
function setPeakMode(v) {
  peakMode = v === 'liangwen' || v === 'qiangqiang' ? v : 'default'
  peakSelect.value = peakMode
  saveConfig()
}
function setBubbleOn(v) {
  bubbleOn = !!v
  bubbleToggle.checked = bubbleOn
  saveConfig()
  // 必须走 hideCostBubble：残留的 costBubbleActive 会让 render()/showBubble() 永久早退
  if (!bubbleOn) hideCostBubble()
}
function setTurnCostOn(v) {
  turnCostOn = !!v
  turnCostToggle.checked = turnCostOn
  turnCostCloseInput.disabled = !turnCostOn
  saveConfig()
  if (!turnCostOn) hideCostBubble()
}
function setTurnCostClose(v) {
  if (!turnCostOn) return
  var n = Math.max(0, Math.round(Number(v) || 0))
  turnCostCloseMs = n * 1000
  turnCostCloseInput.value = String(n)
  saveConfig()
}
function setScrollGapOn(v) {
  scrollGapOn = !!v
  scrollGapToggle.checked = scrollGapOn
  scrollGapInput.disabled = !scrollGapOn
  saveConfig()
  settle()
}
function setScrollGapPx(v) {
  if (!scrollGapOn) return
  var n = Math.max(0, Math.round(Number(v) || 0))
  scrollGapPx = n
  scrollGapInput.value = String(n)
  saveConfig()
  settle()
}
function scaleToDisplay(s) {
  return Math.round((s - MIN_SCALE) / ((MAX_SCALE - MIN_SCALE) / 19)) + 1
}
function setScale(v) {
  var next = Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(v))) * 10) / 10
  // 缩放测量需要 left/top 立即到位：临时禁用过渡（滚轮/数字框路径没有
  // 滑块 pointerdown 的 transition:none，否则 r2 测的是过渡起点导致错锚点）
  var prevTrans = root.style.transition
  root.style.transition = 'none'
  var rect = root.getBoundingClientRect()
  // fixed point: the whale's corner — bottom-right when unflipped, bottom-left
  // when flipped. Growing extends the widget up-left / up-right from that
  // corner; shrinking pulls it back toward the corner. The whale always hugs
  // its corner while scaling.
  var fx = state.h === 'left' ? rect.left : rect.right
  var fy = rect.bottom
  state.scale = next
  root.style.setProperty('--dshw-scale', String(next))
  scaleInput.value = String(next)
  scaleNumber.value = String(scaleToDisplay(next))
  saveConfig()
  // keep the corner fixed while resizing; the position correction applies
  // instantly because the caller disables the transition for the whole drag
  var r2 = root.getBoundingClientRect()
  var vp = viewport()
  if (state.h === 'left') {
    state.left = Math.min(Math.max(fx, 0), Math.max(0, vp.w - r2.width))
  } else {
    state.left = Math.min(Math.max(fx - r2.width, 0), Math.max(0, vp.w - r2.width))
  }
  state.top = Math.min(Math.max(fy - r2.height, 0), Math.max(0, vp.h - r2.height))
  express()
  fitBubbleText()
  // 恢复过渡必须延迟到下一帧：本帧 left/top 已在 none 下设置并提交，
  // 立即恢复会让浏览器对「刚改过的 left/top」重新评估并播放过渡动画
  // （翻转时叠加 transform .3s 更明显，表现为抽搐）。
  requestAnimationFrame(function () {
    root.style.transition = prevTrans
  })
}
function setVol(v) {
  var next = Math.round(Math.min(1, Math.max(0, Number(v))) * 100) / 100
  soundVol = next
  soundOn = next > 0
  volInput.value = String(next)
  volPct.textContent = Math.round(next * 100) + '%'
  try {
    if (pressAudio) pressAudio.volume = next
    if (releaseAudio) releaseAudio.volume = next
  } catch (err) {}
  saveConfig()
}
function setSoundSet(v) {
  soundSet = v === 'fx1' ? 'fx1' : 'duck'
  soundSelect.value = soundSet
  applySoundSet()
  saveConfig()
}
var SQUISH = 'scaleY(0.88) scaleX(1.05)'
var pressAudio = null
var releaseAudio = null
var pressing = false
var pressEnded = false
var releasePlayed = false
var releaseTimer = null
function applySoundSet() {
  try {
    pressAudio = new Audio('/dsh-whale/sound/press.mp3?set=' + soundSet)
    pressAudio.preload = 'auto'
    pressAudio.volume = soundVol
    releaseAudio = new Audio('/dsh-whale/sound/release.mp3?set=' + soundSet)
    releaseAudio.preload = 'auto'
    releaseAudio.volume = soundVol
  } catch (err) {}
}
function playPress() {
  if (!pressAudio || !soundOn) return
  try {
    if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null }
    if (releaseAudio) {
      releaseAudio.pause()
      releaseAudio.currentTime = 0
    }
    pressEnded = false
    releasePlayed = false
    pressAudio.onended = function () {
      pressEnded = true
      // fallback (duration unknown): click → Ya2 right after Ya1 ends
      if (!pressing && !releasePlayed) playRelease()
      // hold: still pressed → wait for pressUp()
    }
    pressAudio.currentTime = 0
    var p = pressAudio.play()
    if (p && typeof p.catch === 'function') p.catch(function () {})
  } catch (err) {}
}
function playRelease() {
  if (releasePlayed || !releaseAudio || !soundOn) return
  releasePlayed = true
  try {
    releaseAudio.currentTime = 0
    var p = releaseAudio.play()
    if (p && typeof p.catch === 'function') p.catch(function () {})
  } catch (err) {}
}
function pressDown() {
  body.style.transform = SQUISH
  pressing = true
  playPress()
}
function pressUp() {
  body.style.transform = 'scaleY(1) scaleX(1)'
  pressing = false
  if (pressEnded) {
    // hold (or released after Ya1 finished) → Ya2 now
    playRelease()
    return
  }
  // click: start Ya2 in the last 100ms of Ya1's playback
  var durKnown = false
  var remainMs = 0
  try {
    var dur = pressAudio ? pressAudio.duration : 0
    if (isFinite(dur) && dur > 0) {
      durKnown = true
      remainMs = (dur - pressAudio.currentTime) * 1000
    }
  } catch (err) {}
  if (durKnown) {
    releaseTimer = setTimeout(function () {
      releaseTimer = null
      playRelease()
    }, Math.max(0, remainMs - 100))
  }
  // duration unknown → pressAudio.onended fallback plays Ya2 after Ya1 ends
}
var menuOpen = false
function toggleMenu() {
  menuOpen = !menuOpen
  if (menuOpen) positionMenu()
  menuBox.classList.toggle('dshwv-menu-open', menuOpen)
  if (menuOpen) menuBtn.classList.add('dshwv-menu-btn-visible')
}
function closeMenu() {
  menuOpen = false
  menuBox.classList.remove('dshwv-menu-open')
  root.style.transition = ''
  snapCheck()
}
function snapCheck() {
  var rect = root.getBoundingClientRect()
  var vp = viewport()
  var w = rect.width, h = rect.height
  var left = rect.left, top = rect.top
  var centerX = left + w / 2
  var centerY = top + h / 2
  var moved = false
  if (centerX < vp.w / 4) {
    state.h = 'left'
    state.hOff = 0
    left = 0
    moved = true
  } else if (centerX > vp.w * 3 / 4) {
    state.h = 'right'
    state.hOff = 0
    left = vp.w - w - rightGap()
    moved = true
  } else {
    state.h = null
    state.hOff = left
  }
  if (centerY < vp.h / 4) {
    state.v = 'top'
    state.vOff = 0
    top = 0
    moved = true
  } else {
    state.v = 'bottom'
    state.vOff = Math.max(0, vp.h - top - h)
  }
  if (moved) {
    state.left = left
    state.top = top
    settle()
  }
}
function positionMenu() {
  try {
    var r = root.getBoundingClientRect()
    var b = menuBtn.getBoundingClientRect()
    var vp = viewport()
    var onLeft = r.left + r.width / 2 < vp.w / 2
    // the menu appears ABOVE the button, anchored to its side:
    // right side → menu bottom-right aligns with the button's top-right;
    // left side → menu bottom-left aligns with the button's top-left
    if (onLeft) {
      menuBox.style.left = b.left + 'px'
      menuBox.style.right = 'auto'
      menuBox.style.transformOrigin = 'bottom left'
    } else {
      menuBox.style.right = (vp.w - b.right) + 'px'
      menuBox.style.left = 'auto'
      menuBox.style.transformOrigin = 'bottom right'
    }
    menuBox.style.bottom = (vp.h - b.top) + 'px'
    menuBox.style.top = 'auto'
  } catch (err) {}
}

var hitCanvas = null
var hitReady = false
function setupHitTest() {
  try {
    hitCanvas = document.createElement('canvas')
    hitCanvas.width = 610
    hitCanvas.height = 610
    var probe = new Image()
    probe.onload = function () {
      try {
        // 拉伸到 610×610 与 isWhaleHit 的坐标映射对齐；不指定尺寸会按原图大小绘制，
        // 回退到非 610×610 素材（如 DSniang02.png）时命中区域会错位
        hitCanvas.getContext('2d').drawImage(probe, 0, 0, 610, 610)
        hitReady = true
      } catch (err) {}
    }
    probe.onerror = function () {}
    probe.src = IMG_URL
  } catch (err) {}
}
function isWhaleHit(e) {
  if (!hitCanvas || !hitReady) return true
  try {
    var r = img.getBoundingClientRect()
    if (!r || r.width <= 0 || r.height <= 0) return false
    var lx = (e.clientX - r.left) / r.width * 610
    var ly = (e.clientY - r.top) / r.height * 610
    if (lx < 0 || ly < 0 || lx >= 610 || ly >= 610) return false
    if (state.h === 'left') lx = 610 - lx
    var data = hitCanvas.getContext('2d').getImageData(Math.floor(lx), Math.floor(ly), 1, 1).data
    return data[3] > 10
  } catch (err) {
    return true
  }
}
function onDocPointerDown(e) {
  if (e.target && e.target.closest) {
    if (e.target.closest('.dshwv-bubble') || e.target.closest('.dshwv-menu') || e.target.closest('.dshwv-menu-btn')) return
  }
  if (menuOpen) {
    closeMenu()
    return
  }
  if (e.button !== 0 && e.pointerType === 'mouse') return
  if (!isWhaleHit(e)) return
  try { e.preventDefault(); e.stopPropagation() } catch (err) {}
  var vp = viewport()
  var rect = root.getBoundingClientRect()
  drag = { active: true, startX: e.clientX, startY: e.clientY, origLeft: rect.left, origTop: rect.top, w: rect.width, h: rect.height, moved: false, vp: vp }
  root.classList.add('dshwv-dragging')
  pressDown()
  setWidgetCursor('grabbing')
  document.addEventListener('pointermove', onDocPointerMove, true)
  document.addEventListener('pointerup', onDocPointerUp, true)
  document.addEventListener('pointercancel', onDocPointerCancel, true)
}
function onDocPointerMove(e) {
  if (!drag || !drag.active) return
  var dx = e.clientX - drag.startX
  var dy = e.clientY - drag.startY
  if (dx * dx + dy * dy >= CLICK_SQ) drag.moved = true
  // Keep the pre-drag flip orientation while dragging (state.h/v stay as they
  // were); on release endDrag() recomputes the anchors and settle() flips the
  // class with a smooth transition instead of reverting instantly.
  state.left = clamp(drag.origLeft + dx, 0, Math.max(0, drag.vp.w - drag.w))
  state.top = clamp(drag.origTop + dy, 0, Math.max(0, drag.vp.h - drag.h))
  express()
}
function onDocPointerUp(e) {
  // 拦截鲸鱼区域内的 pointerup：防止下方元素（如文件行）监听 pointerup 穿透误触发
  try { if (isWhaleHit(e)) { e.preventDefault(); e.stopPropagation() } } catch (err) {}
  endDrag(e, true)
}
function onDocPointerCancel(e) { endDrag(e, false) }
function onDocClickStopper(e) {
  // 只在鲸鱼命中区域拦截 click（保持透明区 pass-through）。
  // 持久注册（不随 endDrag 移除）——click 在 pointerup 之后派发，
  // 若在 endDrag 移除会导致 click 穿透到下方元素（如误打开文件）。
  if (!isWhaleHit(e)) return
  try { e.preventDefault(); e.stopPropagation() } catch (err) {}
}
document.addEventListener('pointerdown', onDocPointerDown, true)
document.addEventListener('click', onDocClickStopper, true)

var widgetCursor = ''
function setWidgetCursor(v) {
  if (v !== widgetCursor) {
    widgetCursor = v
    try { document.body.style.cursor = v } catch (err) {}
  }
}
function onDocPointerMoveCursor(e) {
  if (drag && drag.active) { setWidgetCursor('grabbing'); return }
  var el = null
  try { el = document.elementFromPoint(e.clientX, e.clientY) } catch (err) {}
  if (el && el.closest && (el.closest('.dshwv-bubble') || el.closest('.dshwv-menu') || el.closest('.dshwv-menu-btn'))) {
    setWidgetCursor('')
    menuBtn.classList.add('dshwv-menu-btn-visible')
    return
  }
  var over = isWhaleHit(e)
  setWidgetCursor(over ? 'grab' : '')
  menuBtn.classList.toggle('dshwv-menu-btn-visible', over || menuOpen)
}
document.addEventListener('pointermove', onDocPointerMoveCursor, true)

function endDrag(e, clickAllowed) {
  if (!drag || !drag.active) return
  drag.active = false
  document.removeEventListener('pointermove', onDocPointerMove, true)
  document.removeEventListener('pointerup', onDocPointerUp, true)
  document.removeEventListener('pointercancel', onDocPointerCancel, true)
  pressUp()
  root.classList.remove('dshwv-dragging')
  setWidgetCursor(isWhaleHit(e) ? 'grab' : '')
  if (clickAllowed && !drag.moved) { showBubble(); refresh(true); return }
  var dx = e.clientX - drag.startX
  var dy = e.clientY - drag.startY
  var left = clamp(drag.origLeft + dx, 0, Math.max(0, drag.vp.w - drag.w))
  var top = clamp(drag.origTop + dy, 0, Math.max(0, drag.vp.h - drag.h))
  var centerX = left + drag.w / 2
  var centerY = top + drag.h / 2
  if (centerX < drag.vp.w / 4) {
    state.h = 'left'
    state.hOff = 0
  } else if (centerX > drag.vp.w * 3 / 4) {
    state.h = 'right'
    state.hOff = 0
  } else {
    state.h = null
    state.hOff = left
  }
  if (centerY < drag.vp.h / 4) {
    state.v = 'top'
    state.vOff = 0
  } else if (centerY > drag.vp.h * 3 / 4) {
    state.v = 'bottom'
    state.vOff = 0
  } else {
    state.v = null
    state.vOff = top
  }
  state.left = left
  state.top = top
  settle()
  // 拖拽结束立即保存锚点位置（否则刷新/关闭后位置回退到上次改菜单时）
  saveConfig()
}
// 窗口尺寸变化时：自由位置的鲸鱼按相对边框锚点重算（保持离边距离，窗口恢复原状即回原位）；
// 贴边吸附的鲸鱼走 settle()（保持贴边）
function applyAnchorPos() {
  try {
    var a = JSON.parse(localStorage.getItem('dshw-pos') || 'null')
    if (!a || a.v !== 2 || (a.hAnchor !== 'left' && a.hAnchor !== 'right') || typeof a.hDist !== 'number' ||
        (a.vAnchor !== 'top' && a.vAnchor !== 'bottom') || typeof a.vDist !== 'number') return false
    var vp = viewport()
    var w = root.offsetWidth || root.getBoundingClientRect().width || 0
    var h = root.offsetHeight || root.getBoundingClientRect().height || 0
    // 与加载恢复一致：锚点存净距离，右锚点按当前避让开关叠加
    var effectiveRightDist = a.hAnchor === 'right' ? a.hDist + (scrollGapOn ? rightGap() : 0) : a.hDist
    var l = a.hAnchor === 'left' ? a.hDist : vp.w - effectiveRightDist - w
    var t = a.vAnchor === 'top' ? a.vDist : vp.h - a.vDist - h
    state.left = clamp(l, 0, Math.max(0, vp.w - w))
    state.top = clamp(t, 0, Math.max(0, vp.h - h))
    state.h = a.hAnchor
    state.hOff = 0
    state.v = a.vAnchor
    state.vOff = 0
    express()
    return true
  } catch (err) { return false }
}
window.addEventListener('resize', function () {
  if (state.h === null && state.v === null && applyAnchorPos()) return
  settle()
})

var rect0 = root.getBoundingClientRect()
state.left = rect0.left
state.top = rect0.top
express()
render()
applySoundSet()
setupHitTest()
fetch(SIZE_URL, { cache: 'no-store' })
  .then(function (r) { return r.json() })
  .then(function (d) {
    if (d && typeof d.scale === 'number' && d.scale >= MIN_SCALE - 0.1 && d.scale <= MAX_SCALE + 0.1) {
      state.scale = d.scale
      root.style.setProperty('--dshw-scale', String(d.scale))
      scaleInput.value = String(d.scale)
      scaleNumber.value = String(scaleToDisplay(d.scale))
      settle()
    }
    if (d && typeof d.vol === 'number') {
      soundVol = d.vol
      soundOn = soundVol > 0
      volInput.value = String(soundVol)
      volPct.textContent = Math.round(soundVol * 100) + '%'
      try {
        if (pressAudio) pressAudio.volume = soundVol
        if (releaseAudio) releaseAudio.volume = soundVol
      } catch (err) {}
    }
    if (d && typeof d.soundSet === 'string') {
      soundSet = d.soundSet === 'fx1' ? 'fx1' : 'duck'
      soundSelect.value = soundSet
      applySoundSet()
    }
    if (d && (typeof d.usageChoice === 'string' || typeof d.usageMode === 'string')) {
      // 默认自动跟随；仅当用户明确手动选择过(存了 usageChoice)才恢复手动。
      // 旧的 dataSource 字段不再用于恢复计费模式（后端自动判定 provider）。
      if (typeof d.usageChoice === 'string') {
        usageChoice = (d.usageChoice === 'commandcode' || d.usageChoice === 'vercel' || d.usageChoice === 'official-ledger' || d.usageChoice === 'official-token' || d.usageChoice === 'gcp') ? d.usageChoice : 'auto'
      } else {
        usageChoice = 'auto'
      }
      if (typeof d.usageMode === 'string') {
        usageMode = d.usageMode === 'token' ? 'token' : 'ledger'
      }
      usageSelect.value = partsToChoice()
    } else {
      usageChoice = 'auto'
      usageSelect.value = 'auto'
    }
    if (d && typeof d.peakMode === 'string') {
      peakMode = d.peakMode === 'liangwen' || d.peakMode === 'qiangqiang' ? d.peakMode : 'default'
      peakSelect.value = peakMode
    }
    if (d && typeof d.bubbleOn === 'boolean') {
      bubbleOn = d.bubbleOn
      bubbleToggle.checked = bubbleOn
    }
    if (d && typeof d.turnCostOn === 'boolean') {
      turnCostOn = d.turnCostOn
      turnCostToggle.checked = turnCostOn
      turnCostCloseInput.disabled = !turnCostOn
    }
    if (d && typeof d.turnCostCloseMs === 'number') {
      turnCostCloseMs = d.turnCostCloseMs > 0 ? d.turnCostCloseMs : 0
      turnCostCloseInput.value = String(Math.round(turnCostCloseMs / 1000))
    }
    if (d && typeof d.scrollGapOn === 'boolean') {
      scrollGapOn = d.scrollGapOn
      scrollGapToggle.checked = scrollGapOn
      scrollGapInput.disabled = !scrollGapOn
    }
    if (d && typeof d.scrollGapPx === 'number') {
      scrollGapPx = d.scrollGapPx > 0 ? Math.round(d.scrollGapPx) : 0
      scrollGapInput.value = String(scrollGapPx)
    }
    // 相对边框恢复（localStorage 锚点）：窗口变化后保持离边距离。
    // 仅认 v:2 净距离格式；旧格式（含避让距离）废弃，挂件保持默认右下角吸附。
    // 恢复时还原吸附状态（hAnchor/vAnchor → state.h/v），避免挂件变自由位置
    // 导致避让调节不实时（settle 自由分支只 clamp 不重算位置）。
    try {
      var a = JSON.parse(localStorage.getItem('dshw-pos') || 'null')
      if (a && a.v === 2 && (a.hAnchor === 'left' || a.hAnchor === 'right') && typeof a.hDist === 'number' &&
          (a.vAnchor === 'top' || a.vAnchor === 'bottom') && typeof a.vDist === 'number') {
        var vpA = viewport()
        var wA = root.offsetWidth || root.getBoundingClientRect().width || 0
        var hA = root.offsetHeight || root.getBoundingClientRect().height || 0
        // 锚点存的是净距离：右锚点按当前避让开关叠加避让距离
        var effectiveRightDist = a.hAnchor === 'right' ? a.hDist + (scrollGapOn ? rightGap() : 0) : a.hDist
        var lA = a.hAnchor === 'left' ? a.hDist : vpA.w - effectiveRightDist - wA
        var tA = a.vAnchor === 'top' ? a.vDist : vpA.h - a.vDist - hA
        state.left = clamp(lA, 0, Math.max(0, vpA.w - wA))
        state.top = clamp(tA, 0, Math.max(0, vpA.h - hA))
        // 按锚点还原吸附状态（贴边锚点 → 吸附；自由位锚点 → 自由）
        state.h = a.hAnchor
        state.hOff = 0
        state.v = a.vAnchor
        state.vOff = 0
        settle()
      }
    } catch (err) {}
    refresh(false)
  })
  .catch(function () { refresh(false) })
setInterval(function () { refresh(false) }, REFRESH_MS)

// —— 每轮对话消耗检测：轮询 last-turn.json，出现新 seq 时弹消耗金额泡泡 ——
var LAST_TURN_URL = '/dsh-whale/last-turn.json'
var lastCostSeq = 0
var lastCostAligned = false
function pollLastTurn() {
  try {
    fetch(LAST_TURN_URL, { cache: 'no-store' })
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (!d || !d.ok || typeof d.seq !== 'number') return
        if (!lastCostAligned) {
          // 首次拿到数据：只对齐 seq，不弹旧轮次
          lastCostSeq = d.seq
          lastCostAligned = true
          return
        }
        if (d.seq > lastCostSeq) {
          lastCostSeq = d.seq
          if (d.turn !== null && (d.amount !== null || d.cc !== null || d.gcp !== null)) {
            showCostBubble(d)
          } else if (d.source && d.source !== state.source && usageChoice === 'auto') {
            refresh(false)
          }
        }
      })
      .catch(function () {})
  } catch (err) {}
}
setInterval(pollLastTurn, 1000)
})()`


const name = 'whale-balance-widget'

// 需要等待的服务。**不再作为对象级 inject 导出**：对象级 inject 会把整个 apply()
// 推迟到服务就绪之后，而桌面壳的注入表是宿主启动时**一次性收集**的
// （dsh-desktop-host: collectIndexInjections() → IPC → 渲染层），订阅一旦晚于那次收集，
// 注入行就永远进不了表 —— 桌面端挂件完全不出现（对应上游 issue #152 / #153）。
// 现在 apply() 立即执行、第一件事就是注册注入行，其余逻辑放进 root.inject 局部等待。
const REQUIRED_SERVICES = ['webServer', 'credentials']

// 桌面端（Electron）结构化注入行：**内联 script 行**，不是 script-src 行。
// 桌面壳的 index.html 从安装包静态 dist 直出，tapIndex（函数变换）永远过不去；
// 唯一通道是 webserver/index-inject 推的结构化行，经 IPC 交给页面侧解释器逐行应用。
// 但解释器对两种 script 行的处理**不对称**：
//   case "script":     createElement + textContent + append —— 没有 await，不可能"加载失败"
//   case "script-src": await loadScript(src)                —— 失败即 reject，
//                                                              而该 reject 会 reject 掉
//                                                              __DSH_BOOT_READY__ ⇒ 应用起不来
// 再加一层：外壳把这张表在宿主启动时收集一次后缓存，没有任何刷新路径 ⇒ 插件在运行期被
// 关掉时表里仍留着那一行，而 /dsh-whale/* 路由已注销 ⇒ 加载 404 ⇒ 就是上游 issue #154 那个
// "desktop web: failed to load /dsh-whale/widget.js" 致命错误。
// 所以改成内联行：由**我们自己**建 <script src=…> 并**吞掉** onerror —— 路由在就正常加载，
// 路由不在就静默失败，宿主永远不会因为我们起不来。
const DESKTOP_WIDGET_ROW_TEXT =
  '(function(){try{var d=document.body||document.head||document.documentElement;if(!d)return;' +
  'var s=document.createElement("script");s.src="/dsh-whale/widget.js";' +
  's.onerror=function(){};d.appendChild(s)}catch(e){}})()'

function apply(root) {
    // ① 桌面端注入行：必须在 apply 一进来就注册，不能等任何服务就绪
    const rowDisposers = []
    root.effect(() => () => { for (const d of rowDisposers) { try { d() } catch (err) {} } })
    rowDisposers.push(root.on('webserver/index-inject', (table) => {
      try {
        if (!Array.isArray(table)) return
        for (const row of table) {
          if (!row) continue
          if (row.kind === 'script-src' && row.src === '/dsh-whale/widget.js') return // 旧版本推过 → 不重复
          if (row.kind === 'script' && typeof row.text === 'string'
            && row.text.indexOf('/dsh-whale/widget.js') >= 0) return
        }
        table.push({ kind: 'script', placement: 'body', text: DESKTOP_WIDGET_ROW_TEXT })
      } catch (err) {}
    }))

    // ② 其余逻辑：等齐服务后再跑（等价于原来的对象级 inject，但不再挡住 ①）
    root.inject(REQUIRED_SERVICES, (ctx) => {
    let imageBytes = null
    let balanceCache = null
    let balanceInFlight = null
    let gifBytes = null
    // 每轮对话消耗统计：按 (session.id, turn) 分桶聚合，完成后写入 lastTurn。
    // 用 Map 分桶避免主会话与子代理（spawn/fork）并行时串账。
    let turnAggs = new Map() // sessionId -> { turn, cost, tokens, lastTs }
    let lastTurn = null // { turn, amount, tokens, ts } (+ cc 结算时含 cc 明细)
    let lastTurnSeq = 0
    const disposers = []

    function finalizeTurn(sessionId) {
      const agg = turnAggs.get(sessionId)
      turnAggs.delete(sessionId)
      if (agg && (agg.cost > 0 || agg.tokens > 0)) {
        scheduleSettle(agg, sessionId)
      }
    }

    let settleQueue = Promise.resolve()
    // 串行化结算，避免多会话 turn/end 并发时 lastTurn/seq 交错
    function scheduleSettle(agg, sessionId) {
      settleQueue = settleQueue.then(async () => {
        try {
          await settleTurn(agg, sessionId)
        } catch (err) {}
      })
    }

    // 结算本轮消耗并写入 lastTurn。计费 provider 自动跟随本轮实际模型，
    // 不再依赖手动选择的 dataSource —— 当前会话用官方模型就按官方算，
    // 用 CommandCode 模型就按 CommandCode 结算，用 vertex-gemini 桥接就按 GCP 赠金池算。
    async function settleTurn(agg, sessionId) {
      const m = agg.model || currentModel || ''
      const prov = agg.provider || currentProvider || ''
      const source = detectSource(m, prov)
      if (source === 'commandcode') {
        await settleCommandCodeTurn(agg, sessionId)
        return
      }
      // Vercel Token Pass 订阅源：没有逐轮扣费接口，也不按 DeepSeek 人民币价弹消耗泡泡。
      if (source === 'vercel') return
      if (source === 'gcp') {
        settleGcpTurn(agg, sessionId, m)
        return
      }
      if (agg.cost > 0) {
        lastTurn = { turn: agg.turn, amount: agg.cost, tokens: agg.tokens, ts: agg.lastTs, source: 'official' }
        lastTurnSeq++
      }
    }

    // GCP 轮次结算：agg.cost 在 handleSessionEvent 里已按 GCP 单价累加（美元），
    // 这里落账并清余额缓存，给出本轮扣减额与池内剩余，供前端弹「本轮消耗」提示。
    function settleGcpTurn(agg, sessionId, model) {
      const spent = Number(agg.cost) || 0
      if (spent <= 0) return
      const before = gcpPayload()
      addGcpSpend(spent)
      balanceCache = null
      const after = gcpPayload()
      lastTurn = {
        turn: agg.turn,
        amount: null,
        tokens: agg.tokens,
        ts: agg.lastTs,
        source: 'gcp',
        gcp: {
          tokens: agg.tokens,
          costUsd: Math.round(spent * 1e6) / 1e6,
          costTwd: Math.round(spent * after.usdToTwd * 100) / 100,
          remainTwd: after.totalBalance,
          beforeTwd: before.totalBalance,
          todayUsage: after.todayUsage,
          usedPct: after.usedPct,
          model: model || null,
        },
      }
      lastTurnSeq++
    }

    async function settleCommandCodeTurn(agg, sessionId) {
      // 调用前 settleTurn 已按「模型是否含 provider 前缀(/)」分流：
      // 只有 CommandCode(中转) 模型才会到这里。官方直连模型无前缀，不会进此分支。
      // CommandCode 平台无逐次扣费接口且账单延迟入账（usage/summary 非实时），
      // 故「本轮扣减」用 DSH 事件流里的真实 token 量表示（agg.tokens 精确实时）；
      // 剩余额度结算时实时拉取（credits 接口准确）。弹窗第二行给剩余月额度。
      const cc = await fetchCommandCodeCC()
      let remainUsd = null
      let remainPct = null
      let usedUsd = null
      let totalUsd = null
      if (cc && cc.ok && cc.data) {
        const credits = (cc.data.credits && cc.data.credits.credits) || {}
        const usage = cc.data.usage || {}
        const usedNow = Number(usage.totalMonthlyCredits)
        const usedValid = isFinite(usedNow) && usedNow >= 0
        const remainNow = Number(credits.monthlyCredits)
        const remainValid = isFinite(remainNow) && remainNow >= 0
        const purchased = Number(credits.purchasedCredits)
        const remainTotal = remainValid ? remainNow + (isFinite(purchased) ? purchased : 0) : 0
        const total = (usedValid ? usedNow : 0) + remainTotal
        usedUsd = usedValid ? Math.round(usedNow * 100) / 100 : null
        totalUsd = total > 0 ? Math.round(total * 100) / 100 : null
        remainUsd = remainValid ? Math.round(remainTotal * 100) / 100 : null
        remainPct = total > 0 && remainValid ? Math.round(remainTotal / total * 1000) / 10 : null
      }
      if (remainUsd === null && remainPct === null) {
        // 剩余额度都拿不到（CC API 失败）→ 仍弹 token 反馈，但标注额度获取失败
        remainUsd = null
        remainPct = null
      }
      lastTurn = {
        turn: agg.turn,
        amount: null,
        tokens: agg.tokens,
        ts: agg.lastTs,
        source: 'commandcode',
        cc: {
          tokens: agg.tokens,
          remainUsd: remainUsd,
          remainPct: remainPct,
          usedUsd: usedUsd,
          totalUsd: totalUsd,
        },
      }
      lastTurnSeq++
    }
    // 更新当前会话看到的实际路由（provider/model），变化时立即清余额缓存并持久化最近源
    const sessionRoutes = new Map()
    function observeRoute(sessionId, model, provider) {
      const m = String(model || '')
      const prov = String(provider || '')
      if (!m && !prov) return
      sessionRoutes.set(sessionId, { model: m, provider: prov })
      const prevSource = detectSource(currentModel, currentProvider)
      if (m) currentModel = m
      if (prov) currentProvider = prov
      else if (m && m.indexOf('/') !== -1) currentProvider = m.slice(0, m.indexOf('/'))
      const newSource = detectSource(currentModel, currentProvider)
      if (prevSource !== null && newSource !== null && prevSource !== newSource) {
        balanceCache = null
      }
      if (newSource) writeLastProvider(newSource)
    }

    // 监听会话事件流：
    // - request/header 与 request/context 在请求发出瞬间即携带 provider + model，可第一时间自动切换显示源；
    // - assistant/message 携带每步真实 usage，按 (session,turn) 聚合，turn/end 时结算本轮并写入 lastTurn。
    function handleSessionEvent(sessionId, event) {
      try {
        const type = event && event.type
        const d = event && event.data
        if (!d || typeof d !== 'object') return
        if (type === 'request/header') {
          const cfg = d.header && d.header.config
          if (cfg && (cfg.provider || cfg.model)) {
            observeRoute(sessionId, cfg.model, cfg.provider)
          }
          return
        }
        if (type === 'request/context') {
          if (d.provider || d.model) {
            observeRoute(sessionId, d.model, d.provider)
          }
          return
        }
        if (type === 'turn/end') {
          finalizeTurn(sessionId)
          return
        }
        if (type !== 'assistant/message') return
        const turn = Number(d.turn)
        const usage = d.usage
        if (!usage || typeof usage !== 'object' || !isFinite(turn)) return
        let agg = turnAggs.get(sessionId)
        if (!agg || agg.turn !== turn) {
          if (agg) finalizeTurn(sessionId)
          agg = { turn, cost: 0, tokens: 0, lastTs: Date.now() }
          turnAggs.set(sessionId, agg)
        }
        const input = Number(usage.inputTokens) || 0
        const cache = Number(usage.cacheReadTokens) || 0
        const output = Number(usage.outputTokens) || 0
        const reasoning = Number(usage.reasoningTokens) || 0
        agg.tokens += input + cache + output + reasoning
        // 优先级：d.message.source > sessionRoutes(request/header|context) > current
        const sr = sessionRoutes.get(sessionId) || {}
        const srcObj = (d.message && d.message.source) || {}
        const model = String(srcObj.model || sr.model || currentModel || '')
        const provider = String(srcObj.provider || sr.provider || currentProvider || '')
        if (model) agg.model = model
        if (provider) agg.provider = provider
        if (model || provider) observeRoute(sessionId, model, provider)
        // 计价分流：GCP 桥接模型按 Google 官方单价（美元，无峰谷）；其余按 DeepSeek 峰谷价（CNY）
        if (detectSource(model, provider) === 'gcp') {
          const g = gcpPriceFor(model)
          agg.cost += (cache / 1e6) * g.hit + (input / 1e6) * g.miss + ((output + reasoning) / 1e6) * g.out
        } else {
          const p = priceFor(model)
          const off = isPeakTime(Math.floor(Date.now() / 1000)) ? 1 : 0
          agg.cost += (cache / 1e6) * p.hit[off] + (input / 1e6) * p.miss[off] + ((output + reasoning) / 1e6) * p.out[off]
        }
        agg.lastTs = Date.now()
      } catch (err) {}
    }

    // 监听所有会话的追加事件；按会话 id 分桶，turn/end 时结算该会话本轮
    disposers.push(ctx.on('session/event', (session, event) => {
      const sid = session && session.id ? session.id : 'default'
      handleSessionEvent(sid, event)
    }))
    // 会话销毁时清理残留聚合，避免内存泄漏
    disposers.push(ctx.on('session/disposed', (session) => {
      if (session && session.id) {
        turnAggs.delete(session.id)
        sessionRoutes.delete(session.id)
      }
    }))

    function loadGif() {
      if (gifBytes) return gifBytes
      for (const p of RUA_GIF_CANDIDATES) {
        try {
          const bytes = fs.readFileSync(p)
          if (bytes && bytes.length > 0) {
            gifBytes = bytes
            return bytes
          }
        } catch (err) {}
      }
      throw new Error('rua gif not found')
    }

    function loadImage() {
      if (imageBytes) return imageBytes
      for (const p of IMAGE_CANDIDATES) {
        try {
          const bytes = fs.readFileSync(p)
          if (bytes && bytes.length > 0) {
            imageBytes = bytes
            return bytes
          }
        } catch (err) {}
      }
      throw new Error('whale image not found')
    }

    function pickBalanceInfo(infos) {
      if (!Array.isArray(infos) || infos.length === 0) return null
      const num = (x) => (x && x.total_balance !== undefined ? Number(x.total_balance) : NaN)
      return (
        infos.find((x) => x && x.currency === 'CNY' && num(x) > 0) ||
        infos.find((x) => num(x) > 0) ||
        infos.find((x) => x && x.currency === 'CNY') ||
        infos[0]
      )
    }

    // ── DSH 账号登录态取余额（移植自上游 v0.3.14 / issue #157）──────────────────
    // 只通过 DSH 账号登录的用户没有 API key，余额在 DeepSeek 平台的账号接口上。
    // **不自拼 HTTP**：token 注入、x-client-* 头、401/失效清理全部由 DSH 的 deepseekAccount 服务负责。
    // ⚠️ 必须用 ctx.get('deepseekAccount') 读**可选服务**，绝不能写进 inject —— 老宿主没有该服务，
    //    一旦进 inject，整个插件会永远等不到服务而完全不 apply（比没有这个功能严重得多）。
    // ⚠️ 与 API key 路径互不干扰：API key 永远优先。
    async function fetchAccountBalance() {
      let account = null
      try { account = typeof ctx.get === 'function' ? ctx.get('deepseekAccount') : null } catch (err) { account = null }
      if (!account || typeof account.getBalance !== 'function') return null
      // 账户标识：优先用账号服务给的稳定 id（不同账号 → 不同账本基准）；取不到就退回固定标识。
      let accountId = null
      try {
        const st = typeof account.getState === 'function' ? account.getState() : null
        accountId = (st && (st.userId || (st.profile && st.profile.userId))) || null
      } catch (err) { accountId = null }
      let result
      try {
        result = await account.getBalance({
          version: String(process.env.DSH_CLIENT_VERSION || process.env.DSH_VERSION || '') || 'unknown',
          locale: String(process.env.DSH_LOCALE || '') || 'zh_CN',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60, // 东为正的整秒
        })
      } catch (err) { return null }
      // 未登录 / 没有 grant / 平台失败 → 一律返回 null，让调用方退回原本文案（不缓存错误）
      if (!result || result.status !== 'ready' || !Array.isArray(result.value) || result.value.length === 0) return null
      const accNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null }
      const wallets = result.value.filter((w) => w && accNum(w.balance) !== null)
      if (wallets.length === 0) return null
      const currency = wallets.some((w) => String(w.currency || '').toUpperCase() === 'CNY')
        ? 'CNY'
        : String((wallets[0] && wallets[0].currency) || 'CNY').toUpperCase()
      const sumOf = (list) => (Array.isArray(list) ? list : [])
        .filter((w) => w && String(w.currency || 'CNY').toUpperCase() === currency && accNum(w.balance) !== null)
        .reduce((s, w) => s + Number(w.balance), 0)
      const recharge = sumOf(result.value)
      const bonus = sumOf(result.bonusWallets)
      return {
        ok: true,
        // 充值 + 赠金：与 API key 路径的 total_balance 同口径（该字段本身也是两者相加），
        // 否则「按余额差」推算的今日已用会偏小。
        totalBalance: Number((recharge + bonus).toFixed(6)),
        rechargeBalance: Number(recharge.toFixed(6)),
        bonusBalance: Number(bonus.toFixed(6)),
        currency,
        balanceSource: 'account',
        accountTag: createHash('sha256').update('dsh-account:' + (accountId === null ? 'default' : String(accountId))).digest('hex').slice(0, 24),
        updatedAt: new Date().toISOString(),
      }
    }

    async function fetchBalance() {
      let cred
      try {
        cred = await ctx.credentials.resolve('DEEPSEEK_API_KEY')
      } catch (err) {
        return { ok: false, code: 'NO_KEY', error: '凭据读取失败: ' + String((err && err.message) || err).slice(0, 160) }
      }
      if (!cred) {
        // 没有 API key 时退回 DSH 账号登录态；两条路互不干扰，API key 始终第一优先。
        const accountPayload = await fetchAccountBalance()
        if (accountPayload) return accountPayload
        return {
          ok: false, code: 'NO_KEY',
          error: '未配置 DEEPSEEK_API_KEY，且账号余额不可用（未登录 DeepSeek 账号，或该账号没有余额钱包）',
        }
      }
      let lastErr = null
      for (let attempt = 0; attempt < 2; attempt++) {
        let res
        try {
          res = await fetch(BALANCE_URL, {
            headers: { Authorization: 'Bearer ' + cred.value },
            signal: AbortSignal.timeout(20000),
          })
        } catch (err) {
          lastErr = err
          if (attempt === 0) await new Promise((r) => setTimeout(r, 500))
          continue
        }
        if (!res.ok) {
          lastErr = new Error('HTTP ' + res.status)
          if (res.status < 500) break
          if (attempt === 0) await new Promise((r) => setTimeout(r, 500))
          continue
        }
        let data
        try {
          data = await res.json()
        } catch (err) {
          return { ok: false, code: 'PARSE', error: '余额接口返回不是合法 JSON' }
        }
        const info = pickBalanceInfo(data && data.balance_infos)
        if (!info || info.total_balance === undefined) {
          return { ok: false, code: 'SHAPE', error: '余额接口返回结构异常' }
        }
        return {
          ok: true,
          totalBalance: Number(info.total_balance),
          // 账户标识：API key 态也必须有，且要与账号登录态（dsh-account:…）区分开 ——
          // 两种态的余额口径不同，来回切换时账本要重置基准，而不是把差额记成消费。
          accountTag: createHash('sha256').update('dsh-apikey:' + String(cred.value)).digest('hex').slice(0, 24),
          currency: String(info.currency || 'CNY'),
          balanceSource: 'apikey',
          updatedAt: new Date().toISOString(),
        }
      }
      const transient = !(lastErr && /^HTTP 4\d\d/.test(lastErr.message))
      return {
        ok: false,
        code: 'HTTP',
        transient: transient,
        error: '余额接口请求失败: ' + String((lastErr && lastErr.message) || lastErr).slice(0, 200),
      }
    }

    async function fetchUsage() {
      let cred
      try {
        cred = await ctx.credentials.resolve('DEEPSEEK_PLATFORM_TOKEN')
      } catch (err) {
        return { error: 'platform cred resolve failed' }
      }
      if (!cred) return { error: 'no platform token' }
      const token = String(cred.value).replace(/^Bearer\s+/i, '')
      try {
        const now = new Date()
        const tz = -now.getTimezoneOffset() * 60
        const start = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000)
        const end = start + 86400
        const url = 'https://platform.deepseek.com/api/v0/usage/by_api_key/amount?start=' + start + '&end=' + end + '&tz=' + tz
        const res = await fetch(url, {
          headers: { Authorization: 'Bearer ' + token },
          signal: AbortSignal.timeout(15000),
        })
        if (!res.ok) return { error: 'http ' + res.status }
        const data = await res.json()
        const u = computeTodayUsage(data)
        if (u && isFinite(u.amount)) return { amount: u.amount, tokens: u.tokens }
        return { error: 'no usage' }
      } catch (err) {
        return { error: String((err && err.message) || err) }
      }
    }

    // ── CommandCode 数据源 ──────────────────────────────────────────────
    // 查询 CommandCode 订阅的信用额度 / 用量窗口 / 订阅信息。
    // API key 从 DSH 凭据系统解析（COMMANDCODE_API_KEY），与 whale 官方源
    // 的 DEEPSEEK_API_KEY 同级。端点 /alpha/* 为 CommandCode 官方查询接口。
    async function fetchCommandCodeCC() {
      let cred
      try {
        cred = await ctx.credentials.resolve('COMMANDCODE_API_KEY')
      } catch (err) {
        return { ok: false, code: 'NO_CC_KEY', error: '凭据读取失败: ' + String((err && err.message) || err).slice(0, 160) }
      }
      if (!cred) {
        return { ok: false, code: 'NO_CC_KEY', error: '未配置 COMMANDCODE_API_KEY' }
      }
      const key = String(cred.value).replace(/^Bearer\s+/i, '')
      const headers = {
        Authorization: 'Bearer ' + key,
        'x-command-code-version': '1.0.0',
        'x-cli-environment': 'production',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      }
      const out = {}
      const failures = []
      for (const [k, p] of Object.entries(COMMANDCODE_ENDPOINTS)) {
        try {
          const res = await fetch(COMMANDCODE_BASE + p, {
            headers,
            signal: AbortSignal.timeout(15000),
          })
          if (!res.ok) {
            failures.push(p + ': HTTP ' + res.status)
            continue
          }
          out[k] = await res.json()
        } catch (err) {
          failures.push(p + ': ' + String((err && err.message) || err))
        }
      }
      // credits(剩余额度) 与 usage(已用) 都是计算「已用%」的核心：
      // 任一缺失都整体视为失败，避免 remaining/used 为 0 时把「已用」算成
      // 100% 或 0% 的假数据。
      const creditsOk = out.credits && out.credits.credits &&
        isFinite(Number(out.credits.credits.monthlyCredits))
      const usageOk = out.usage && isFinite(Number(out.usage.totalMonthlyCredits))
      if (!creditsOk || !usageOk) {
        return { ok: false, code: 'CC_NO_CREDITS', transient: true, error: 'CommandCode 额度数据暂不可用', failures }
      }
      return { ok: true, data: out, failures }
    }

    // 从 CommandCode 原始响应归并出挂件要用的统一结构。
    // credits: { credits:{ monthlyCredits(当月剩余), purchasedCredits, freeCredits },
    //            windowLimits:{ fiveHour:{used,cap,resetAt}, weekly:{used,cap,resetAt} } }
    // usage:   { totalMonthlyCredits(当月已用), totalCost, ... }
    // 展示口径（百分比）：主数字=当月剩余额度百分比；副行/明细给出各窗口已用百分比。
    function pickCcNumber(v, fallback) {
      const n = Number(v)
      return isFinite(n) ? n : fallback
    }
    function ccPct(remaining, used) {
      const total = remaining + used
      if (total <= 0) return null
      const pct = (remaining / total) * 100
      return Math.round(pct * 10) / 10
    }
    function ccUsedPct(used, cap) {
      if (!(cap > 0)) return null
      const pct = (used / cap) * 100
      return Math.round(pct * 10) / 10
    }
    // 已用额度占月总额的百分比（主数字：已用多少）
    function ccUsedPctOf(used, total) {
      if (!(total > 0)) return null
      const pct = (used / total) * 100
      return Math.round(pct * 10) / 10
    }
    function buildCommandCodePayload(cc) {
      const credits = (cc && cc.data && cc.data.credits && cc.data.credits.credits) || {}
      const limits = (cc && cc.data && cc.data.credits && cc.data.credits.windowLimits) || {}
      const usage = (cc && cc.data && cc.data.usage) || {}
      const sub = (cc && cc.data && cc.data.subscription && cc.data.subscription.data) || {}
      const monthlyRemaining = pickCcNumber(credits.monthlyCredits, 0)
      const purchased = pickCcNumber(credits.purchasedCredits, 0)
      const monthlyUsed = pickCcNumber(usage.totalMonthlyCredits, usage.totalCost, 0)
      const fiveHour = (limits && limits.fiveHour) || {}
      const weekly = (limits && limits.weekly) || {}
      const fhUsed = pickCcNumber(fiveHour.used, 0)
      const fhCap = pickCcNumber(fiveHour.cap, 0)
      const wkUsed = pickCcNumber(weekly.used, 0)
      const wkCap = pickCcNumber(weekly.cap, 0)
      const fhReset = pickCcNumber(fiveHour.resetAt, null)
      const wkReset = pickCcNumber(weekly.resetAt, null)
      const monthlyTotal = monthlyRemaining + purchased + monthlyUsed
      const remainPct = ccPct(monthlyRemaining + purchased, monthlyUsed)
      const usedPct = ccUsedPctOf(monthlyUsed, monthlyTotal)
      const nowSec = Math.floor(Date.now() / 1000)
      return {
        ok: true,
        source: 'commandcode',
        totalBalance: usedPct,                 // 主数字：已用额度百分比 (0-100)
        display: 'percent',
        currency: 'USD',
        todayUsage: ccUsedPct(fhUsed, fhCap),  // 副行：5 小时窗口已用百分比
        // 峰谷时段与 DeepSeek 官方同一判定（北京时间工作时段 + 中国法定节假日），仅价格表不同。
        // 切换点必须与官方源一样下发：getBalancePayload 对 CommandCode 是**早返回**，
        // 不会走到官方源那段赋值 —— 漏在这里就会只有官方源有倒计时。
        isPeak: isPeakTime(nowSec),
        peakNextChangeAt: nextPeakChangeAt(nowSec),
        cc: {
          monthlyRemaining: monthlyRemaining + purchased,
          monthlyUsed: monthlyUsed,
          monthlyTotal: monthlyTotal,
          monthlyUsedPct: usedPct,
          monthlyRemainPct: remainPct,
          fiveHourUsed: fhUsed,
          fiveHourCap: fhCap,
          fiveHourPct: ccUsedPct(fhUsed, fhCap),
          fiveHourResetAt: fhReset,
          weeklyUsed: wkUsed,
          weeklyCap: wkCap,
          weeklyPct: ccUsedPct(wkUsed, wkCap),
          weeklyResetAt: wkReset,
          plan: sub.planId || '',
          periodEnd: sub.currentPeriodEnd || null,
        },
      }
    }

    // ── Vercel Token Pass 数据源 ──────────────────────────────────────────
    // 契约与解析口径参考社区实测项目（MIT）：
    //   https://github.com/kydorn/openchamber-vercel-usage
    //   https://github.com/gaoliang/dsh-vercel-token-pass
    // GET https://ai-gateway.vercel.sh/v1/credits，返回
    //   { balance, total_used, token_pass:{ granted, remaining, resets_at,
    //     window:{ limit, used, started_at, resets_at } | null } }
    // 5 小时窗口：window.used / window.limit；订阅周期：granted 与 remaining 的账本差额。
    // 凭据只在宿主经 ctx.credentials 解析，密钥不下发到浏览器。
    function vcAmount(v) {
      if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : null
      if (typeof v !== 'string' || v.trim() === '') return null
      var n = Number(v)
      return isFinite(n) && n >= 0 ? n : null
    }
    function vcPct(part, total) {
      if (!(total > 0) || part === null || part === undefined) return null
      var pct = (part / total) * 100
      return Math.round(Math.max(0, Math.min(100, pct)) * 10) / 10
    }
    async function fetchVercelTokenPass() {
      var cred
      try {
        cred = await ctx.credentials.resolve(VERCEL_CREDENTIAL_REF)
      } catch (err) {
        return { ok: false, code: 'NO_VERCEL_KEY', error: '凭据读取失败: ' + String((err && err.message) || err).slice(0, 160) }
      }
      if (!cred || !cred.value) {
        return { ok: false, code: 'NO_VERCEL_KEY', error: '未配置 ' + VERCEL_CREDENTIAL_REF }
      }
      var key = String(cred.value).trim().replace(/^Bearer\s+/i, '')
      var res
      try {
        res = await fetch(VERCEL_CREDITS_URL, {
          headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
          signal: AbortSignal.timeout(15000),
        })
      } catch (err) {
        return { ok: false, code: 'VERCEL_NET', transient: true, error: 'Vercel 用量接口请求失败: ' + String((err && err.message) || err).slice(0, 160) }
      }
      if (!res.ok) {
        if (res.status === 401) return { ok: false, code: 'VERCEL_401', error: 'Vercel 拒绝了凭据 (401)：检查 ' + VERCEL_CREDENTIAL_REF }
        if (res.status === 403) return { ok: false, code: 'VERCEL_403', error: 'Vercel 拒绝读取用量 (403)：请使用拥有 Token Pass 的团队的普通 AI Gateway key（Token Pass 专属 key 不可查 /v1/credits）' }
        return { ok: false, code: 'VERCEL_HTTP', transient: res.status >= 500 || res.status === 429, error: 'Vercel 用量接口 HTTP ' + res.status }
      }
      var raw
      try {
        raw = await res.json()
      } catch (err) {
        return { ok: false, code: 'VERCEL_PARSE', error: 'Vercel 用量接口返回不是合法 JSON' }
      }
      return { ok: true, data: raw }
    }
    function buildVercelPayload(rawData) {
      var raw = (rawData && rawData.data) || rawData || {}
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, code: 'VERCEL_SHAPE', error: 'Vercel 用量接口返回结构异常' }
      }
      var pass = raw.token_pass
      var balance = vcAmount(raw.balance)
      var totalUsed = vcAmount(raw.total_used)
      if (pass === null || pass === undefined) {
        // 没有生效中的 Token Pass：退回显示 AI Gateway 余额（无百分比）
        if (balance !== null) {
          return {
            ok: true,
            source: 'vercel',
            totalBalance: balance,
            display: 'amount',
            currency: 'USD',
            todayUsage: null,
            vc: { mode: 'credits', balance: balance, totalUsed: totalUsed },
          }
        }
        return { ok: false, code: 'VERCEL_NO_PASS', error: 'Vercel 团队没有生效中的 Token Pass，也没有 AI Gateway 余额' }
      }
      if (typeof pass !== 'object' || Array.isArray(pass)) {
        return { ok: false, code: 'VERCEL_SHAPE', error: 'Vercel Token Pass 返回结构异常' }
      }
      var granted = vcAmount(pass.granted)
      var remaining = vcAmount(pass.remaining)
      var win = (pass.window && typeof pass.window === 'object' && !Array.isArray(pass.window)) ? pass.window : null
      var wLimit = win ? vcAmount(win.limit) : null
      var wUsed = win ? vcAmount(win.used) : null
      var monthlyUsedPct = null
      var monthlyRemainPct = null
      if (granted !== null && granted > 0 && remaining !== null) {
        monthlyUsedPct = vcPct(Math.max(0, granted - remaining), granted)
        monthlyRemainPct = vcPct(remaining, granted)
      }
      var fiveHourUsedPct = vcPct(wUsed, wLimit)
      var fiveHourRemainPct = null
      if (fiveHourUsedPct !== null) {
        // 剩余直接按 used/limit 反推，避免两次四舍五入的误差
        var rawRemain = (1 - Math.min(1, Math.max(0, wUsed / wLimit))) * 100
        fiveHourRemainPct = Math.round(rawRemain * 10) / 10
      }
      if (monthlyRemainPct === null && fiveHourRemainPct === null) {
        // 旧格式/字段缺失：有 remaining 金额但没有 granted，不编造百分比，退回显示剩余金额。
        if (remaining !== null) {
          return {
            ok: true,
            source: 'vercel',
            totalBalance: remaining,
            display: 'amount',
            currency: 'USD',
            todayUsage: null,
            vc: {
              mode: 'token_pass',
              granted: granted,
              remaining: remaining,
              resetsAt: pass.resets_at || null,
              monthlyUsedPct: null,
              monthlyRemainPct: null,
              fiveHourUsedPct: null,
              fiveHourRemainPct: null,
              fiveHourUsed: wUsed,
              fiveHourLimit: wLimit,
              fiveHourStartedAt: win ? (win.started_at || null) : null,
              fiveHourResetsAt: win ? (win.resets_at || null) : null,
              hasWindow: !!win,
              balance: balance,
              totalUsed: totalUsed,
            },
          }
        }
        return { ok: false, code: 'VERCEL_SHAPE', error: 'Vercel 没有返回可用的额度数据' }
      }
      // 第一页（大字）：5 小时窗口**已用**额度百分比（带「5小时已用」说明，避免用了/剩了歧义）；
      //   小字由客户端用 fiveHourResetsAt 算「还剩…重置」。无 5h 窗口回退月剩余%。
      // 第二页（点气泡）：用 vc.monthlyRemainPct 显示「月额度」剩余百分比，两页信息不重复。
      // Vercel 没有峰谷计价，这里刻意不下发 isPeak / peakNextChangeAt。
      return {
        ok: true,
        source: 'vercel',
        totalBalance: fiveHourUsedPct !== null ? fiveHourUsedPct : monthlyRemainPct,
        display: 'percent',
        currency: 'USD',
        todayUsage: fiveHourUsedPct,
        vc: {
          mode: 'token_pass',
          granted: granted,
          remaining: remaining,
          resetsAt: pass.resets_at || null,
          monthlyUsedPct: monthlyUsedPct,
          monthlyRemainPct: monthlyRemainPct,
          fiveHourUsedPct: fiveHourUsedPct,
          fiveHourRemainPct: fiveHourRemainPct,
          fiveHourUsed: wUsed,
          fiveHourLimit: wLimit,
          fiveHourStartedAt: win ? (win.started_at || null) : null,
          fiveHourResetsAt: win ? (win.resets_at || null) : null,
          hasWindow: !!win,
          balance: balance,
          totalUsed: totalUsed,
        },
      }
    }

    function computeTodayUsage(data) {
      // data.data.biz_data.series[]: [{model, buckets:[{time, usage:{RESPONSE_TOKEN, PROMPT_CACHE_HIT_TOKEN, PROMPT_CACHE_MISS_TOKEN}}]}]
      let d = data
      if (d && d.data && d.data.biz_data && Array.isArray(d.data.biz_data.series)) d = d.data.biz_data
      else if (d && d.data && Array.isArray(d.data.series)) d = d.data
      const series = Array.isArray(d.series) ? d.series : null
      if (!series || series.length === 0) return null
      let cost = 0
      let tokens = 0
      let found = false
      for (const s of series) {
        if (!s || typeof s !== 'object') continue
        const p = priceFor(s.model)
        const buckets = Array.isArray(s.buckets) ? s.buckets : []
        for (const b of buckets) {
          const u = b && b.usage
          if (!u || typeof u !== 'object') continue
          const hit = Number(u.PROMPT_CACHE_HIT_TOKEN) || 0
          const miss = Number(u.PROMPT_CACHE_MISS_TOKEN) || 0
          const out = Number(u.RESPONSE_TOKEN) || 0
          if (hit + miss + out === 0) continue
          found = true
          tokens += hit + miss + out
          const pi = isPeakTime(b.time) ? 1 : 0
          cost += (hit / 1e6) * p.hit[pi] + (miss / 1e6) * p.miss[pi] + (out / 1e6) * p.out[pi]
        }
      }
      return found ? { amount: cost, tokens: tokens } : null
    }

    function todayKey() {
      const d = new Date()
      const p = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    }
    function readUsageLedger() {
      for (const p of USAGE_FILE_CANDIDATES) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
          if (parsed && typeof parsed === 'object' && typeof parsed.date === 'string') return parsed
        } catch (err) {}
      }
      return { date: todayKey(), lastBalance: null, todayUsage: 0, history: {} }
    }
    function writeUsageLedger(led) {
      const body = JSON.stringify(led)
      for (const p of USAGE_FILE_CANDIDATES) {
        try {
          fs.writeFileSync(p, body, 'utf8')
          return true
        } catch (err) {}
      }
      return false
    }
    // 记账模式：每次观测到余额后，用余额正差值累计当天用量（跨天自动归零并归档）。
    // 币种感知：观测币种与上次不同时只重置基准、不记差值——数值跳变来自币种
    // 切换而非真实消费（[0] 选币时代 CNY/USD 随机切换曾记出巨额假账，见 #13）。
    // 账户态感知（移植自上游 v0.3.14）：API key 态与账号登录态的余额口径不同，
    // 两者（或不同账号之间）切换时同样只重置基准，绝不把差额记成消费。
    // 兼容既有账本：lastTag 是后加字段，老账本没有它时按「首次」处理，不会误记差值。
    function recordLedgerUsage(currentBalance, currency, accountTag) {
      const t = todayKey()
      let led = readUsageLedger()
      const cur = String(currency || '')
      const tag = String(accountTag || '')
      const currencyChanged =
        typeof led.lastCurrency === 'string' && led.lastCurrency !== '' &&
        cur !== '' && led.lastCurrency !== cur
      const tagChanged =
        typeof led.lastTag === 'string' && led.lastTag !== '' &&
        tag !== '' && led.lastTag !== tag
      // 老账本（升级前没有 lastTag 字段）第一次带上账户标识时，只建基准、不记差值：
      // 那个 lastBalance 可能来自另一个口径（API key 态 / 账号态），差额不是真实消费。
      // 与「币种切换」同样的取舍 —— 宁可少记一笔，也不造假账（见 #13）。
      const tagMissing = !(typeof led.lastTag === 'string' && led.lastTag !== '')
      if (led.date !== t) {
        if (led.date && typeof led.todayUsage === 'number') {
          led.history = led.history || {}
          led.history[led.date] = led.todayUsage
        }
        led.date = t
        led.lastBalance = currentBalance
        led.lastCurrency = cur
        led.lastTag = tag
        led.todayUsage = 0
      } else if (currencyChanged || tagChanged || (tagMissing && tag !== '')) {
        // 币种 / 账户态切换：只换基准，不把差值记成消费
        led.lastBalance = currentBalance
        led.lastCurrency = cur
        led.lastTag = tag
      } else {
        const prev = typeof led.lastBalance === 'number' ? led.lastBalance : currentBalance
        if (typeof prev === 'number' && typeof currentBalance === 'number' && currentBalance < prev) {
          led.todayUsage = (typeof led.todayUsage === 'number' ? led.todayUsage : 0) + (prev - currentBalance)
        }
        led.lastBalance = currentBalance
        led.lastCurrency = cur
        led.lastTag = tag
      }
      const keys = Object.keys(led.history || {}).sort()
      while (keys.length > 30) {
        delete led.history[keys.shift()]
      }
      writeUsageLedger(led)
      return led
    }
    function normalizeUsageMode(m) {
      return m === 'token' ? 'token' : 'ledger'
    }
    // 未显式配置 dataSource 时的兜底来源：本 fork 默认 CommandCode。
    // 原来是兜底 official，导致启动瞬间先按官方余额渲染、要等 currentModel
    // 事件到达才切到 CommandCode —— 这正是"每次都要等老长时间"的原因。
    // 显式选过 official 的配置不受影响；currentModel / 上次使用记忆 的优先级不变。
    const DEFAULT_DATA_SOURCE = 'commandcode'
    function normalizeDataSource(s) {
      if (s === 'official') return 'official'
      if (s === 'gcp') return 'gcp'
      if (s === 'vercel') return 'vercel'
      return DEFAULT_DATA_SOURCE
    }
    function normalizeUsageChoice(v) {
      if (v === 'gcp' || v === 'vercel' || v === 'commandcode' || v === 'official-ledger' || v === 'official-token') return v
      return 'auto'
    }
    // 依据实际路由 (model, provider) 判定计费源：
    // - 'vertex-gemini' 桥接（或者模型前缀 vertex-gemini/）→ 'gcp'（只统计桥接扣的 300 刀主池；官方直连 Gemini 扣月度池，不进这里）
    // - 'commandcode' provider，或带 '/' 的非深求/非桥接中转模型 → 'commandcode'
    // - DeepSeek 官方直连（deepseek / deepseek-account / llm-deepseek，或无 '/' 前缀的 deepseek* 模型）→ 'official'
    function detectSource(model, provider) {
      const m = String(model || '').trim()
      const p = String(provider || '').trim().toLowerCase()
      if (!m && !p) return null
      // Vercel AI Gateway（本机 provider 名 vercel-ai-gateway；也识别 vercel / vercel/ 前缀）
      if (p === 'vercel' || p.indexOf('vercel') !== -1 || m.toLowerCase().indexOf('vercel-ai-gateway/') === 0 || m.toLowerCase().indexOf('vercel/') === 0) return 'vercel'
      if (p === 'vertex-gemini' || m.toLowerCase().indexOf('vertex-gemini/') === 0) return 'gcp'
      if (p === 'google-vertex' || p === 'google' || p === 'google-generative-ai') return null
      if (p === 'commandcode' || p.indexOf('commandcode') !== -1) return 'commandcode'
      if (p === 'deepseek' || p === 'deepseek-account' || p === 'llm-deepseek') return 'official'
      if (m.indexOf('/') !== -1) {
        const prefix = m.slice(0, m.indexOf('/')).toLowerCase()
        if (prefix === 'vertex-gemini') return 'gcp'
        if (prefix === 'deepseek' || prefix === 'deepseek-account') return 'official'
        return 'commandcode'
      }
      if (/^deepseek/i.test(m)) return 'official'
      return null
    }
    // 当前实际模型与 provider（由事件流驱动）；null 表示尚无会话活动
    let currentModel = null
    let currentProvider = null

    function bjTodayStr() {
      return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    }

    // ── GCP 赠金账本（本地估算）────────────────────────────────────────────
    // GCP 没有任何可查询赠金余额的公开 API（实测 billingAccounts.credits → 404），
    // 因此以某个已知剩余额为基线，按 token × Google 官方单价累加已花美元再折算。
    // 误差来源：GCP 扣费有延迟与取整；本机之外的 Gemini 消耗统计不到；汇率浮动。
    function readGcpCredit() {
      for (const p of GCP_CREDIT_FILE_CANDIDATES) {
        try {
          const raw = fs.readFileSync(p, 'utf8')
          const o = JSON.parse(raw)
          if (o && typeof o === 'object') return { ...GCP_CREDIT_DEFAULTS, ...o }
        } catch (err) {}
      }
      return { ...GCP_CREDIT_DEFAULTS, spentUsd: 0, todayDate: bjTodayStr(), todayUsd: 0, updatedAt: null }
    }
    function writeGcpCredit(o) {
      const next = { ...o, updatedAt: new Date().toISOString() }
      for (const p of GCP_CREDIT_FILE_CANDIDATES) {
        try {
          fs.mkdirSync(path.dirname(p), { recursive: true })
          fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8')
          return next
        } catch (err) {}
      }
      return next
    }
    function addGcpSpend(usd) {
      const n = Number(usd)
      if (!isFinite(n) || n <= 0) return readGcpCredit()
      const c = readGcpCredit()
      const today = bjTodayStr()
      c.spentUsd = Math.round((Number(c.spentUsd || 0) + n) * 1e6) / 1e6
      if (c.todayDate === today) {
        c.todayUsd = Math.round((Number(c.todayUsd || 0) + n) * 1e6) / 1e6
      } else {
        c.todayDate = today
        c.todayUsd = Math.round(n * 1e6) / 1e6
      }
      return writeGcpCredit(c)
    }
    function gcpPayload() {
      const c = readGcpCredit()
      const rate = Number(c.usdToTwd) > 0 ? Number(c.usdToTwd) : GCP_CREDIT_DEFAULTS.usdToTwd
      const init = Number(c.initialTwd) || GCP_CREDIT_DEFAULTS.initialTwd
      const base = Number(c.baseRemainingTwd)
      const startRemain = isFinite(base) ? base : init
      const spentUsd = Number(c.spentUsd) || 0
      const remaining = Math.max(0, startRemain - spentUsd * rate)
      const usedTwd = init - remaining
      const today = bjTodayStr()
      const todayUsd = c.todayDate === today ? (Number(c.todayUsd) || 0) : 0
      const todayTwd = todayUsd * rate
      return {
        ok: true,
        source: 'gcp',
        currency: 'TWD',
        totalBalance: Math.round(remaining * 100) / 100,
        todayUsage: Math.round(todayTwd * 100) / 100,
        initialTwd: init,
        startRemainTwd: startRemain,
        usedTwd: Math.round(usedTwd * 100) / 100,
        spentUsd: Math.round(spentUsd * 100) / 100,
        usdToTwd: rate,
        usedPct: init > 0 ? Math.round(usedTwd / init * 1000) / 10 : null,
        updatedAt: c.updatedAt || null,
      }
    }

    async function getBalancePayload() {
      // 计费 provider 选择：
      // - 若用户在菜单手动强制选了源（usageChoice !== 'auto'），优先按手动选择显示；
      // - 若为 'auto'（默认推荐）：1) 当前会话实际路由(model, provider) 2) 上次使用记忆 3) 兜底
      const cfg = readSizeConfig() || {}
      const choice = normalizeUsageChoice(cfg.usageChoice)
      let source = null
      if (choice !== 'auto') {
        if (choice === 'gcp') source = 'gcp'
        else if (choice === 'vercel') source = 'vercel'
        else if (choice === 'commandcode') source = 'commandcode'
        else source = 'official'
      } else {
        source = detectSource(currentModel, currentProvider)
        if (source === null) source = readLastProvider()
        if (source === null) source = normalizeDataSource(cfg.dataSource)
      }
      // GCP 源：本地估算的赠金池（vertex-gemini 桥接专用；GCP 无余额 API）
      if (source === 'gcp') {
        return gcpPayload()
      }
      // Vercel Token Pass 源：5 小时窗口 + 订阅周期（月）额度百分比（/v1/credits）
      if (source === 'vercel') {
        const vc = await fetchVercelTokenPass()
        if (vc && vc.ok) return buildVercelPayload(vc)
        return {
          ok: false,
          code: (vc && vc.code) || 'VERCEL_ERROR',
          transient: !!(vc && vc.transient),
          error: (vc && vc.error) || 'Vercel 用量查询失败',
        }
      }
      // CommandCode 源：显示订阅剩余额度与用量窗口（不走 DeepSeek 官方）
      if (source === 'commandcode') {
        const cc = await fetchCommandCodeCC()
        if (cc && cc.ok && cc.data) {
          const payload = buildCommandCodePayload(cc)
          return { ...payload, ...(cc.failures && cc.failures.length ? { warnings: cc.failures } : {}) }
        }
        return {
          ok: false,
          code: (cc && cc.code) || 'CC_ERROR',
          transient: true,
          error: (cc && cc.error) || (cc && cc.failures && cc.failures.join('; ')) || 'CommandCode 用量查询失败',
        }
      }
      // 官方源：余额 + 今日已用（原有逻辑）
      const payload = await fetchBalance()
      if (!payload.ok) return payload
      // 无论哪种模式，都先把余额观测记入账本（自动累积「鲸鱼记账」数据）
      const led = recordLedgerUsage(Number(payload.totalBalance), payload.currency, payload.accountTag)
      const mode = normalizeUsageMode(cfg.usageMode)
      const full = { ...payload, source: 'official' }
      const nowSec = Math.floor(Date.now() / 1000)
      full.isPeak = isPeakTime(nowSec)
      // 时段倒计时：把「下一切换时刻」（绝对 epoch 秒）下发，前端用它与当前时间求差。
      // 用绝对时刻而非「剩余秒数」，是为了让前端在响应缓存 TTL 内也能正确递减。
      full.peakNextChangeAt = nextPeakChangeAt(nowSec)
      if (mode === 'ledger') {
        full.todayUsage = led.todayUsage
        full.usageMode = 'ledger'
        return full
      }
      // token：尝试平台令牌实时计算
      let cred = null
      try {
        cred = await ctx.credentials.resolve('DEEPSEEK_PLATFORM_TOKEN')
      } catch (err) {}
      if (cred) {
        const u = await fetchUsage()
        if (u && u.amount !== undefined) {
          full.todayUsage = u.amount
          full.usageMode = 'token'
          return full
        }
      }
      // 无令牌或令牌失败：回落记账模式
      full.todayUsage = led.todayUsage
      full.usageMode = 'ledger'
      return full
    }

    function getBalance() {
      const now = Date.now()
      if (balanceCache && now - balanceCache.at < BALANCE_TTL_MS) {
        return Promise.resolve(balanceCache.payload)
      }
      if (balanceInFlight) return balanceInFlight
      balanceInFlight = getBalancePayload()
        .then((payload) => {
          if (payload.ok) {
            balanceCache = { at: now, payload }
            return payload
          }
          if (payload.transient && balanceCache) {
            // transient network/API blip: keep serving the last known balance
            return { ...balanceCache.payload, stale: true, error: payload.error }
          }
          if (!payload.transient) console.error('[whale-balance]', payload.code, payload.error)
          return payload
        })
        .catch((err) => ({
          ok: false,
          code: 'ERROR',
          error: '余额服务异常: ' + String((err && err.message) || err).slice(0, 200),
        }))
        .finally(() => {
          balanceInFlight = null
        })
      return balanceInFlight
    }

    function readSizeConfig() {
      for (const p of SIZE_FILE_CANDIDATES) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
          if (parsed && typeof parsed.scale === 'number') {
            return {
              scale: parsed.scale,
              sound: parsed.sound !== false,
              vol: typeof parsed.vol === 'number' ? parsed.vol : 0.9,
              soundSet: parsed.soundSet === 'fx1' ? 'fx1' : 'duck',
              usageMode: normalizeUsageMode(parsed.usageMode),
              usageChoice: normalizeUsageChoice(parsed.usageChoice),
              dataSource: normalizeDataSource(parsed.dataSource),
              peakMode: parsed.peakMode === 'liangwen' || parsed.peakMode === 'qiangqiang' ? parsed.peakMode : 'default',
              bubbleOn: parsed.bubbleOn !== false,
              turnCostOn: parsed.turnCostOn !== false,
              turnCostCloseMs: typeof parsed.turnCostCloseMs === 'number' ? parsed.turnCostCloseMs : 5000,
              scrollGapOn: parsed.scrollGapOn === true,
              scrollGapPx: typeof parsed.scrollGapPx === 'number' ? Math.round(parsed.scrollGapPx) : 17,
            }
          }
        } catch (err) {}
      }
      return null
    }

    function writeSizeConfig(scale, sound, vol, soundSet, usageMode, peakMode, bubbleOn, turnCostOn, turnCostCloseMs, scrollGapOn, scrollGapPx, dataSource, usageChoice) {
      const um = normalizeUsageMode(usageMode)
      const uc = normalizeUsageChoice(usageChoice)
      const pm = peakMode === 'liangwen' || peakMode === 'qiangqiang' ? peakMode : 'default'
      const bo = bubbleOn !== false
      const tco = turnCostOn !== false
      const tcc = typeof turnCostCloseMs === 'number' ? (turnCostCloseMs > 0 ? turnCostCloseMs : 0) : 5000
      const sgo = scrollGapOn === true
      const sgp = typeof scrollGapPx === 'number' && scrollGapPx > 0 ? Math.round(scrollGapPx) : 0
      const ds = normalizeDataSource(dataSource)
      const body = JSON.stringify({
        scale: scale,
        sound: sound !== false,
        vol: typeof vol === 'number' ? vol : 0.9,
        soundSet: soundSet === 'fx1' ? 'fx1' : 'duck',
        usageMode: um,
        usageChoice: uc,
        dataSource: ds,
        peakMode: pm,
        bubbleOn: bo,
        turnCostOn: tco,
        turnCostCloseMs: tcc,
        scrollGapOn: sgo,
        scrollGapPx: sgp,
        updatedAt: new Date().toISOString(),
      })
      for (const p of SIZE_FILE_CANDIDATES) {
        try {
          fs.writeFileSync(p, body, 'utf8')
          return {
            ok: true,
            scale: scale,
            sound: sound !== false,
            vol: typeof vol === 'number' ? vol : 0.9,
            soundSet: soundSet === 'fx1' ? 'fx1' : 'duck',
            usageMode: um,
            usageChoice: uc,
            dataSource: ds,
            peakMode: pm,
            bubbleOn: bo,
            turnCostOn: tco,
            turnCostCloseMs: tcc,
            scrollGapOn: sgo,
            scrollGapPx: sgp,
          }
        } catch (err) {}
      }
      return { ok: false, error: '无法持久化挂件尺寸' }
    }

    function readBody(req) {
      return new Promise((resolve, reject) => {
        const chunks = []
        let size = 0
        req.on('data', (c) => {
          size += c.length
          if (size > 8192) {
            reject(new Error('body too large'))
            req.destroy()
            return
          }
          chunks.push(c)
        })
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
      })
    }

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/image.png',
      handler: (req, res) => {
        try {
          const bytes = loadImage()
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'no-store',
            'Content-Length': String(bytes.length),
          })
          res.end(bytes)
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('whale image unavailable: ' + String((err && err.message) || err))
        }
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/rua.gif',
      handler: (req, res) => {
        try {
          const bytes = loadGif()
          res.writeHead(200, {
            'Content-Type': 'image/gif',
            'Cache-Control': 'no-store',
            'Content-Length': String(bytes.length),
          })
          res.end(bytes)
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('rua gif unavailable: ' + String((err && err.message) || err))
        }
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/balance.json',
      handler: async (req, res) => {
        try {
          const payload = await getBalance()
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify(payload))
        } catch (err) {
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, code: 'ERROR', error: String((err && err.message) || err).slice(0, 200) }))
        }
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/last-turn.json',
      handler: (req, res) => {
        // 返回最近一轮已完成的对话消耗；seq 递增供前端判断「新的一轮」
        const payload = lastTurn
          ? { ok: true, seq: lastTurnSeq, turn: lastTurn.turn, amount: lastTurn.amount, tokens: lastTurn.tokens, ts: lastTurn.ts, source: lastTurn.source, cc: lastTurn.cc || null, gcp: lastTurn.gcp || null }
          : { ok: true, seq: 0, turn: null, amount: null, tokens: null, ts: null, source: null, cc: null, gcp: null }
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(payload))
      },
    }))

    // ── 写栅栏（移植自上游 0.3.15 的 writeRejection，按本 fork 裁剪）──────────────
    // 背景：上游 0.3.15 修的「凭据外带」依赖它那套「自定义 API 模型」体系 —— 用户可填
    // balance.url，保存后宿主会带着真实 API key 去请求该地址。本 fork 没有那套体系：
    // 3 处带凭据的请求全部指向硬编码端点（DeepSeek 余额 / platform 用量 / CommandCode），
    // 因此**不存在**该漏洞链路，故这里只搬「写请求必须来自本机」这一半。
    // 仍然值得加：/dsh-whale/size.json 是唯一可写接口，任意 Web 会话或局域网内的人都能
    // PUT 改显示配置（缩放/音效/数据源等）。只读接口不受影响，局域网仍能正常看挂件。
    function isLoopbackHostname(hn) {
      const h = String(hn || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '')
      if (!h) return false
      if (h === 'localhost' || h.endsWith('.localhost')) return true
      if (h === '::1') return true
      const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
      if (!m) return false
      if (Number(m[1]) !== 127) return false
      return [m[2], m[3], m[4]].every((x) => Number(x) <= 255)
    }
    // 运维若确实需要远端管理，显式声明 DSHW_ADMIN_HOSTS（逗号分隔，可带端口），默认为空。
    const ADMIN_AUTHORITIES = String(process.env.DSHW_ADMIN_HOSTS || '')
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
    // 通过 → null；否则返回应拒绝的状态码。自身出错 → 403（fail-closed）。
    function writeRejection(req) {
      try {
        const method = String((req && req.method) || 'GET').toUpperCase()
        if (!WRITE_METHODS.has(method)) return null
        const headers = (req && req.headers) || {}
        let hostUrl = null
        try { hostUrl = new URL('http://' + String(headers.host || '')) } catch (err) { return 403 }
        if (isLoopbackHostname(hostUrl.hostname)) return null
        const authority = hostUrl.host.toLowerCase()
        const hostname = hostUrl.hostname.toLowerCase()
        if (ADMIN_AUTHORITIES.some((e) => (e.indexOf(':') >= 0 ? e === authority : e === hostname))) return null
        if (!writeRejection.warned) {
          writeRejection.warned = true
          try {
            console.warn('[whale-balance] 已拒绝一个来自非本机的写请求（Host=' + authority + '）。'
              + '配置改动只能在**本机**（回环地址）打开界面进行；'
              + '确需远端管理，请用环境变量 DSHW_ADMIN_HOSTS 声明允许的管理主机。')
          } catch (err) {}
        }
        return 403
      } catch (err) { return 403 }
    }

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/size.json',
      handler: async (req, res) => {
        if (req.method === 'PUT' || req.method === 'POST') {
          const deny = writeRejection(req)
          if (deny !== null) {
            res.writeHead(deny, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, code: 'WRITE_NOT_LOCAL', error: '写请求必须来自本机（回环地址）；如需远端管理请设置 DSHW_ADMIN_HOSTS' }))
            return
          }
          try {
            const body = await readBody(req)
            const parsed = JSON.parse(body)
            const scale = typeof parsed.scale === 'number' ? parsed.scale : null
            if (scale === null) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'missing scale' }))
              return
            }
            // 用量模式 / 数据源 / 手自动选择变化时让余额缓存失效，下次请求立即按新模式计算
            if (typeof parsed.usageMode === 'string' || typeof parsed.dataSource === 'string' || typeof parsed.usageChoice === 'string') {
              const old = readSizeConfig()
              const modeChanged = typeof parsed.usageMode === 'string' && (!old || normalizeUsageMode(old.usageMode) !== normalizeUsageMode(parsed.usageMode))
              const sourceChanged = typeof parsed.dataSource === 'string' && (!old || normalizeDataSource(old.dataSource) !== normalizeDataSource(parsed.dataSource))
              const choiceChanged = typeof parsed.usageChoice === 'string' && (!old || normalizeUsageChoice(old.usageChoice) !== normalizeUsageChoice(parsed.usageChoice))
              if (modeChanged || sourceChanged || choiceChanged) {
                balanceCache = null
              }
            }
            const result = writeSizeConfig(scale, parsed.sound !== false, parsed.vol, parsed.soundSet, parsed.usageMode, parsed.peakMode, parsed.bubbleOn, parsed.turnCostOn, parsed.turnCostCloseMs, parsed.scrollGapOn, parsed.scrollGapPx, parsed.dataSource, parsed.usageChoice)
            res.writeHead(result.ok ? 200 : 500, JSON_HEADERS)
            res.end(JSON.stringify(result))
          } catch (err) {
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }))
          }
          return
        }
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(readSizeConfig() || {}))
      },
    }))

    function loadSound(candidates) {
      for (const p of candidates) {
        try {
          const bytes = fs.readFileSync(p)
          if (bytes && bytes.length > 0) return bytes
        } catch (err) {}
      }
      return null
    }

    function serveSound(req, res, candidates) {
      const bytes = loadSound(candidates)
      if (!bytes) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('sound unavailable')
        return
      }
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
        'Content-Length': String(bytes.length),
      })
      res.end(bytes)
    }

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/sound/press.mp3',
      handler: (req, res) => {
        const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck
        serveSound(req, res, set.press)
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/sound/release.mp3',
      handler: (req, res) => {
        const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck
        serveSound(req, res, set.release)
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-whale/widget.js',
      handler: (req, res) => {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(WIDGET_JS)
      },
    }))

    disposers.push(ctx.webServer.tapIndex((html) => {
      // 注入时带版本参数，绕开同源下可能残留的旧缓存响应。
      // 关键：不使用 defer。实测 HTML 里带 defer 的该标签在桌面窗口的这条加载
      // 路径下没有执行（挂件静默不出现），而手动 document.body.appendChild 的
      // 动态脚本可以正常执行——两者差别就在 defer 与加载时机。放在 </body> 前的
      // 普通脚本此刻 body 已存在，行为与手动注入一致。
      // 以后改动 widget.js 的逻辑时，请递增下面的版本号。
      const src = '/dsh-whale/widget.js?v=13'
      if (html.indexOf(src) !== -1) return html
      const tag = '<script src="' + src + '"></script>'
      if (html.indexOf('</body>') !== -1) return html.replace('</body>', tag + '</body>')
      return html + tag
    }))

    ctx.effect(() => () => {
      for (const d of disposers) {
        try { d() } catch (err) {}
      }
    })
    })   // 闭合 root.inject(REQUIRED_SERVICES, (ctx) => {
}

// 注意：不再导出 `inject`。对象级 inject 会把 apply() 推迟到服务就绪之后，
// 使注入行错过宿主启动时的一次性收集，桌面端挂件会完全不出现。
export { name, apply }
