// test-gcp-credit.mjs — 完整集成测试：mock ctx + 真实事件流 + 路由校验（隔离沙盒 DSH_HOME）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dshw-test-'));
process.env.DSH_HOME = tmpHome;

// 动态导入以读取覆盖后的 DSH_HOME
const plugin = await import('../lib/index.js');

// 组装最小 mock Cordis ctx
const listeners = new Map();
const routes = new Map();
const disposers = [];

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
          async resolve() { return null; },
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
  assert.ok(handler, `路由不存在: ${routePath}`);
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

try {
  plugin.apply(createMockCtx());

  // 1) 验证客户端 widget.js 语法完整无错
  const wRes = await callRoute('/dsh-whale/widget.js');
  assert.equal(wRes.status, 200);
  new vm.Script(wRes.text, { filename: 'widget.js' });
  assert.match(wRes.text, /GCP 赠金余额/);
  assert.match(wRes.text, /d\.gcp/);
  assert.match(wRes.text, /GCP 赠金池/);
  console.log('1. widget.js 客户端脚本文法校验 & 关键分支检查: PASS');

  // 2) 验证「发出 request/header（model 无斜杠、provider=vertex-gemini）」即刻切到 gcp
  const sess = { id: 'sess-1' };
  emitSessionEvent(sess, {
    type: 'request/header',
    data: { header: { config: { provider: 'vertex-gemini', model: 'gemini-4-hydrogen' } } },
  });
  const b0 = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(b0.ok, true);
  assert.equal(b0.source, 'gcp');
  assert.equal(b0.currency, 'TWD');
  assert.equal(b0.totalBalance, 9200);
  assert.equal(b0.todayUsage, 0);
  console.log(`2. request/header 自动切到 gcp（含无斜杠 model）: PASS  remain=NT$${b0.totalBalance}`);

  // 3) 验证一轮 assistant/message + turn/end 结算（模拟 1.101M 未缓存 + 18.123M 缓存 + 73K 输出 ≈ $3.5582）
  emitSessionEvent(sess, {
    type: 'assistant/message',
    data: {
      turn: 1,
      usage: { inputTokens: 1_101_000, cacheReadTokens: 18_123_000, outputTokens: 50_000, reasoningTokens: 23_000 },
      message: { source: { provider: 'vertex-gemini', model: 'gemini-4-hydrogen' } },
    },
  });
  emitSessionEvent(sess, { type: 'turn/end', data: {} });
  await new Promise((r) => setTimeout(r, 20));

  const lt = (await callRoute('/dsh-whale/last-turn.json')).json();
  assert.equal(lt.ok, true);
  assert.equal(lt.source, 'gcp');
  assert.ok(lt.gcp && lt.gcp.costUsd > 3.5 && lt.gcp.costUsd < 3.6, `costUsd 异常: ${lt.gcp?.costUsd}`);
  assert.ok(lt.gcp.costTwd > 110 && lt.gcp.costTwd < 120, `costTwd 异常: ${lt.gcp?.costTwd}`);

  // 4) 验证结算后 balanceCache 已失效，balance.json 立即返回扣减后的剩余额 & 今日已用
  const b1 = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(b1.source, 'gcp');
  assert.ok(b1.totalBalance < 9200 && b1.totalBalance > 9080, `扣除后余额异常: ${b1.totalBalance}`);
  assert.ok(b1.todayUsage > 110, `今日已用异常: ${b1.todayUsage}`);
  console.log(`3-4. 结算 + last-turn.json + 缓存失效 + 今日已用: PASS  cost=NT$${lt.gcp.costTwd}  remain=NT$${b1.totalBalance}  today=NT$${b1.todayUsage}`);

  // 5) 验证普通官方 google-vertex / google 路由不误算入 300 刀主池
  const sessOfficialGoogle = { id: 'sess-2' };
  emitSessionEvent(sessOfficialGoogle, {
    type: 'assistant/message',
    data: {
      turn: 1,
      usage: { inputTokens: 100_000, cacheReadTokens: 0, outputTokens: 10_000, reasoningTokens: 0 },
      message: { source: { provider: 'google-vertex', model: 'gemini-3.8-flash' } },
    },
  });
  emitSessionEvent(sessOfficialGoogle, { type: 'turn/end', data: {} });
  await new Promise((r) => setTimeout(r, 20));
  const bAfterGoogle = (await callRoute('/dsh-whale/balance.json')).json();
  assert.equal(bAfterGoogle.totalBalance, b1.totalBalance, '官方 google-vertex 不应扣减 GCP 主池！');
  console.log('5. 隔离保护（官方 google-vertex 不误扣主池）: PASS');

  // 6) 验证手动强制切换 size.json PUT/GET + 重启记忆 .dshw-provider.json
  const putGcp = (await callRoute('/dsh-whale/size.json', 'PUT', {
    scale: 1.2, sound: true, vol: 0.9, soundSet: 'duck',
    usageMode: 'ledger', usageChoice: 'gcp', dataSource: 'gcp',
  })).json();
  assert.equal(putGcp.ok, true);
  assert.equal(putGcp.usageChoice, 'gcp');
  assert.equal(putGcp.dataSource, 'gcp');

  const provRaw = JSON.parse(fs.readFileSync(path.join(tmpHome, '.dshw-provider.json'), 'utf8'));
  assert.equal(provRaw.source, 'gcp');
  console.log('6. 菜单持久化 usageChoice + dataSource + .dshw-provider.json 记住 gcp: PASS');

  console.log('\n[ALL PASS] 全部 6 项集成检查通过');
} finally {
  for (const d of disposers) { try { d(); } catch {} }
  fs.rmSync(tmpHome, { recursive: true, force: true });
}
