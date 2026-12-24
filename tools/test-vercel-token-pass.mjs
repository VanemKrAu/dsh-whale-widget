// test-vercel-token-pass.mjs — Vercel Token Pass 数据源集成测试（mock ctx + 桩 fetch，隔离沙盒 DSH_HOME）
// 运行：node tools/test-vercel-token-pass.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dshw-vercel-'));
process.env.DSH_HOME = tmpHome;

const plugin = await import('../lib/index.js');

const listeners = new Map();
const routes = new Map();
const disposers = [];

// —— 可编程的 Vercel /v1/credits 桩 ——
let nextCredits = null;           // { status, body }
const creditCalls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === 'https://ai-gateway.vercel.sh/v1/credits') {
    creditCalls.push({ url: u, headers: init.headers || {} });
    const spec = nextCredits || { status: 500, body: { error: { message: 'no stub set' } } };
    return {
      ok: spec.status >= 200 && spec.status < 300,
      status: spec.status,
      async json() { return spec.body; },
      async text() { return JSON.stringify(spec.body); },
    };
  }
  throw new Error('unexpected fetch: ' + u);
};

function createMockCtx() {
  return {
    effect(fn) {
      const d = fn();
      if (typeof d === 'function') disposers.push(d);
    },
    on(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
      return () => {};
    },
    inject(_deps, cb) {
      cb({
        effect(fn) {
          const d = fn();
          if (typeof d === 'function') disposers.push(d);
        },
        on(evt, fn) {
          if (!listeners.has(evt)) listeners.set(evt, []);
          listeners.get(evt).push(fn);
          return () => {};
        },
        credentials: {
          async resolve(ref) {
            if (ref === 'VERCEL_AI_GATEWAY_API_KEY') return { value: 'vercel-test-key-123' };
            return null;
          },
        },
        webServer: {
          register(spec) {
            routes.set(spec.path, spec.handler);
            return () => routes.delete(spec.path);
          },
          tapIndex() { return () => {}; },
        },
      });
    },
  };
}

async function callRoute(routePath, method = 'GET', bodyObj = null) {
  const handler = routes.get(routePath);
  assert.ok(handler, '路由不存在: ' + routePath);
  const chunks = [];
  let statusCode = 0;
  let headersOut = {};
  const reqListeners = {};
  const req = {
    method,
    url: routePath,
    headers: { host: '127.0.0.1:53718' },
    on(ev, fn) { reqListeners[ev] = fn; },
    destroy() {},
  };
  let resolveRes;
  const done = new Promise((r) => { resolveRes = r; });
  const res = {
    writeHead(code, h) { statusCode = code; headersOut = h || {}; },
    end(b) { if (b) chunks.push(Buffer.isBuffer(b) ? b : Buffer.from(String(b))); resolveRes(); },
  };
  const p = handler(req, res);
  if (method === 'PUT' || method === 'POST') {
    queueMicrotask(() => {
      if (bodyObj !== null && reqListeners.data) reqListeners.data(Buffer.from(JSON.stringify(bodyObj)));
      if (reqListeners.end) reqListeners.end();
    });
  }
  await Promise.all([p, done]);
  const text = Buffer.concat(chunks).toString('utf8');
  return { status: statusCode, headers: headersOut, text, json: () => JSON.parse(text) };
}

function emitSessionEvent(session, event) {
  for (const fn of (listeners.get('session/event') || [])) fn(session, event);
}

async function selectChoice(choice) {
  const r = await callRoute('/dsh-whale/size.json', 'PUT', {
    scale: 1.2, sound: true, vol: 0.9, soundSet: 'duck',
    usageMode: 'ledger', usageChoice: choice,
    dataSource: choice === 'auto' ? 'commandcode' : choice,
  });
  return r.json();
}

const PASS_WITH_WINDOW = {
  balance: '95.50',
  total_used: '4.50',
  token_pass: {
    granted: '5',
    remaining: '3.75',
    resets_at: '2027-01-01T00:00:00.000Z',
    window: {
      limit: '1',
      used: '0.25',
      started_at: '2026-12-19T05:00:00.000Z',
      resets_at: '2026-12-19T10:00:00.000Z',
    },
  },
};

try {
  plugin.apply(createMockCtx());

  // 1) 客户端脚本能被解析，且包含 Vercel 菜单项 / 分支
  const wRes = await callRoute('/dsh-whale/widget.js');
  assert.equal(wRes.status, 200);
  new vm.Script(wRes.text, { filename: 'widget.js' });
  assert.match(wRes.text, /Vercel Token Pass 用量/);
  assert.match(wRes.text, /state\.source === 'vercel'/);
  assert.match(wRes.text, /state\.vc = ns === 'vercel'/);
  assert.match(wRes.text, /5小时使用/);
  assert.match(wRes.text, /Vercel AI Gateway/);
  assert.equal(/capText = has5h \? '5小时已用'/.test(wRes.text), false, '第一页说明文案应为「5小时使用」');
  assert.match(wRes.text, /function fiveHourResetText\(/);
  assert.match(wRes.text, /function paintMainAmount\(/);
  assert.match(wRes.text, /isVercelTokenPassMain/);
  assert.match(wRes.text, /月额度/);
  assert.equal(/当月套餐剩余额度/.test(wRes.text), false, '第二页说明缩短为「月额度」三个字');
  assert.match(wRes.text, /当月套餐还剩/);
  assert.match(wRes.text, /function applyVercelMonthlyCard\(/);
  assert.match(wRes.text, /__card: 'vercelMonthly'/);
  assert.match(wRes.text, /dshwv-card-row/);
  assert.equal(/extraEl/.test(wRes.text), false, '第二页不再使用第 4 行元素/两行相同灰字');
  assert.match(wRes.text, /monthExpiryText/);
  assert.match(wRes.text, /function buildVercelLines\(\)/);
  assert.match(wRes.text, /bubbleRandomLines = \(state\.source === 'vercel' && state\.vc\) \? buildVercelLines\(\) : pickRandomLines\(\)/);
  console.log('1. widget.js 语法校验 & Vercel 分支存在: PASS');

  // 2) request/header 报 provider=vercel-ai-gateway → 自动切到 vercel，且主数字/副行/明细正确
  nextCredits = { status: 200, body: PASS_WITH_WINDOW };
  const sess = { id: 'sess-vercel' };
  emitSessionEvent(sess, {
    type: 'request/header',
    data: { header: { config: { provider: 'vercel-ai-gateway', model: 'deepseek/deepseek-v4.1-flash' } } },
  });
  const b0 = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(b0.ok, true, JSON.stringify(b0));
  assert.equal(b0.source, 'vercel');
  assert.equal(b0.display, 'percent');
  assert.equal(b0.currency, 'USD');
  assert.equal(b0.totalBalance, 25, '第一页主数字应为 5h 已用额度% = 0.25/1=25');
  assert.equal(b0.todayUsage, 25, '副行应为 5h 已用% = 0.25/1=25');
  assert.equal(b0.vc.mode, 'token_pass');
  assert.equal(b0.vc.monthlyUsedPct, 25);
  assert.equal(b0.vc.monthlyRemainPct, 75);
  assert.equal(b0.vc.fiveHourUsedPct, 25);
  assert.equal(b0.vc.fiveHourRemainPct, 75);
  assert.equal(b0.vc.granted, 5);
  assert.equal(b0.vc.remaining, 3.75);
  assert.equal(b0.vc.resetsAt, '2027-01-01T00:00:00.000Z');
  assert.equal(b0.vc.fiveHourResetsAt, '2026-12-19T10:00:00.000Z');
  // 凭据由宿主解析、以 Bearer 发往正确端点
  assert.equal(creditCalls.length, 1);
  assert.equal(creditCalls[0].url, 'https://ai-gateway.vercel.sh/v1/credits');
  assert.equal(creditCalls[0].headers.Authorization, 'Bearer vercel-test-key-123');
  // 响应里不应出现凭据明文
  assert.equal(JSON.stringify(b0).includes('vercel-test-key-123'), false);
  console.log('2. vercel-ai-gateway 自动跟随 + 月度已用% / 5h已用% + 凭据不外泄: PASS');

  // 3) 手动切到 vercel（从 auto 出发，缓存需被清掉），并验证 GET 回读
  const putV = await selectChoice('vercel');
  assert.equal(putV.ok, true);
  assert.equal(putV.usageChoice, 'vercel');
  assert.equal(putV.dataSource, 'vercel');
  const gotCfg = (await callRoute('/dsh-whale/size.json')).json();
  assert.equal(gotCfg.usageChoice, 'vercel');
  console.log('3. size.json 持久化 usageChoice/dataSource=vercel: PASS');

  // 4) 403（Token Pass 专属 key）给出可行动错误
  await selectChoice('commandcode'); // 清缓存
  await selectChoice('vercel');
  nextCredits = { status: 403, body: { error: { message: 'Token Pass key is not allowed' } } };
  const b403 = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(b403.ok, false);
  assert.equal(b403.code, 'VERCEL_403');
  assert.match(b403.error, /Token Pass/);
  console.log('4. 403 提示使用普通 AI Gateway key: PASS');

  // 5) 无 Token Pass → 退回 AI Gateway 余额（无百分比）
  await selectChoice('commandcode');
  await selectChoice('vercel');
  nextCredits = { status: 200, body: { balance: '12.50', total_used: '7.25', token_pass: null } };
  const bCredits = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bCredits.ok, true);
  assert.equal(bCredits.source, 'vercel');
  assert.equal(bCredits.display, 'amount');
  assert.equal(bCredits.currency, 'USD');
  assert.equal(bCredits.totalBalance, 12.5);
  assert.equal(bCredits.vc.mode, 'credits');
  assert.equal(bCredits.vc.totalUsed, 7.25);
  console.log('5. 无 Token Pass 退回 AI Gateway 余额: PASS');

  // 6) Plus（window=null）只显示月度；granted 缺失时 monthlyRemainPct 为 null
  await selectChoice('commandcode');
  await selectChoice('vercel');
  nextCredits = { status: 200, body: { token_pass: { granted: '20', remaining: '5', resets_at: '2027-01-01T00:00:00.000Z', window: null } } };
  const bPlus = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bPlus.ok, true);
  assert.equal(bPlus.totalBalance, 25, '无 5h 窗口时第一页主数字回退为月剩余% = 5/20=25');
  assert.equal(bPlus.vc.monthlyRemainPct, 25);
  assert.equal(bPlus.vc.fiveHourRemainPct, null);
  assert.equal(bPlus.vc.hasWindow, false);
  await selectChoice('commandcode');
  await selectChoice('vercel');
  nextCredits = { status: 200, body: { token_pass: { remaining: '2.5', resets_at: '2027-01-01T00:00:00.000Z', window: null } } };
  const bOnlyRemain = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bOnlyRemain.ok, true);
  assert.equal(bOnlyRemain.display, 'amount');
  assert.equal(bOnlyRemain.totalBalance, 2.5, '无 granted 时退回显示剩余金额，不编造百分比');
  assert.equal(bOnlyRemain.vc.monthlyRemainPct, null);
  assert.equal(bOnlyRemain.vc.remaining, 2.5);
  console.log('6. Plus(window=null) 与 granted 缺失边界: PASS');

  // 7) 5h 窗口用尽 / 数据缺失不产生 NaN 假 100%
  await selectChoice('commandcode');
  await selectChoice('vercel');
  nextCredits = { status: 200, body: { token_pass: { granted: '5', remaining: '4', resets_at: '2027-01-01T00:00:00.000Z', window: { limit: '1', used: '1' } } } };
  const bUsed = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bUsed.vc.fiveHourRemainPct, 0);
  assert.equal(bUsed.vc.fiveHourUsedPct, 100);
  assert.equal(bUsed.vc.monthlyRemainPct, 80);
  assert.equal(bUsed.totalBalance, 100, '第一页主数字=5h 已用% = 1/1=100（已用尽）');
  await selectChoice('commandcode');
  await selectChoice('vercel');
  nextCredits = { status: 200, body: { token_pass: { granted: '5', remaining: '4', window: { limit: '0', used: '0' } } } };
  const bZero = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bZero.ok, true);
  assert.equal(bZero.vc.fiveHourRemainPct, null, 'limit=0 时 5h 百分比为 null 而不是 NaN/100');
  assert.equal(bZero.vc.monthlyRemainPct, 80);
  assert.equal(bZero.totalBalance, 80, '5h 无可用窗口时回退月剩余% = 80');
  console.log('7. 5h 用尽=0% 与 limit=0 边界: PASS');

  console.log('\n[ALL PASS] 全部 7 项 Vercel Token Pass 集成检查通过');
} finally {
  for (const d of disposers) { try { d(); } catch {} }
  fs.rmSync(tmpHome, { recursive: true, force: true });
}
