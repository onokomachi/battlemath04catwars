/**
 * 出撃までの 速さの 計測（2026-12-21）。Playwright。回線を しぼって、画面ごとの 時間・読んだ ファイルの 数と 量・おそい sanmon_spend を はかる。
 *
 * 使いかた（CAT-WARS の フォルダで。サーバは この 道具の 中の にせもの＝本番には 何も 送らない）:
 *   1. VITE_SUPABASE_URL=http://127.0.0.1:4201 VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4200 --host 127.0.0.1
 *   3. CW_URL=http://127.0.0.1:4200 node scripts/e2e/loadtime.mjs
 * 環境変数：
 *   PART=flow,menus,spend（はかる ものを しぼる）・THINK=2000（画面ごとに 子どもが ながめる ミリ秒）・
 *   NET=slow|fast（slow＝下り 1.5Mbps・遅れ 150ms）・RPC=150（にせサーバの 返事の 遅れ）・REGIONS=one|all（月の ちずで ひらいた 区画の 数）・
 *   SAVEDATA=1（データ節約）・JSON=ファイル名（結果を 書き出す）
 * 時間は 「ボタンを おしてから 次の 画面の 中身が 出るまで」。ホームの はじめの 読みこみは めやす（2秒）の 外。
 * 量は 通信で とどいた バイト（圧縮の あと。CDP の encodedDataLength）。
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4200';
const API_PORT = Number(process.env.API_PORT ?? 4201);
const RPC_MS = Number(process.env.RPC ?? 150);
/** 出る ときの 動き（0.3秒ほど）の あいだは おせないので、下は 400ms */
const THINK = Math.max(400, Number(process.env.THINK ?? 2000));
const NETMODE = process.env.NET ?? 'slow';
const REGIONS = process.env.REGIONS ?? 'one';
const PARTS = (process.env.PART ?? 'flow,menus,spend').split(',');
const SAVEDATA = process.env.SAVEDATA === '1';
const UNIT_KEYS = ['bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio'];
const GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const STUDENT = { studentId: 'stu-e2e', joinCode: '4-2', number: 12 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── にせの サーバ（127.0.0.1:4201） ── */
/** sanmon_spend の 返しかた：'ok'・数（ミリ秒 おくれる）・'fail'（500） */
let spendPlan = [];
const spendCalls = [];
const server = createServer((req, res) => {
  const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, hdr); res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    const fn = req.url.split('/rpc/')[1]?.split('?')[0] ?? '';
    const send = (status, v) => { if (res.destroyed) return; res.writeHead(status, { ...hdr, 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (fn === 'sanmon_spend') {
      const p = spendPlan.length ? spendPlan.shift() : 'ok';
      const eventId = (() => { try { return JSON.parse(body).p_event_id; } catch { return null; } })();
      spendCalls.push({ eventId, plan: p });
      await sleep(typeof p === 'number' ? p : RPC_MS);
      if (p === 'fail') return send(500, {});
      return send(200, { ok: true, stamina: 55 });
    }
    await sleep(RPC_MS);
    const units = Object.fromEntries(UNIT_KEYS.map((k) => [k, 30]));
    switch (fn) {
      case 'portal_app_config': return send(200, { require_join: false, trial_listed: true, trial_features: {} });
      case 'sanmon_modes': return send(200, { catwars: true });
      case 'app_open_for': return send(200, true);
      case 'my_closed_apps': return send(200, []);
      case 'sanmon_status': return send(200, { stamina: 60, earned_today: 0, apps: {}, towns: units });
      default: return send(200, fn.startsWith('my_') ? [] : null);
    }
  });
});
await new Promise((r) => server.listen(API_PORT, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
const results = { net: NETMODE, rpc: RPC_MS, think: THINK, regions: REGIONS, saveData: SAVEDATA };

async function open({ net = NETMODE } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.addInitScript(([seen, st, open, saveData]) => {
    localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
    window.__cwSkipIntro = true;
    localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ sortie: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) }));
    localStorage.setItem('lak_student_v1', JSON.stringify(st));
    localStorage.setItem('lak_join_choice_v1', 'named');
    localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open, wins: {}, flags: [], settledBattleId: null }, version: 0 }));
    if (saveData) Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true, addEventListener() {}, removeEventListener() {} }) });
  }, [GUIDES, STUDENT, REGIONS === 'all' ? UNIT_KEYS : ['fraction'], SAVEDATA]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['*learning-media*', '*fonts.googleapis*', '*fonts.gstatic*'] });
  if (net === 'slow') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.5e6 / 8, uploadThroughput: 0.75e6 / 8 });
  /** 読んだ ファイル（ビルドの /assets/ と 絵） */
  const files = [];
  const urls = new Map();
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => {
    const u = urls.get(e.requestId);
    if (!u || !u.startsWith(BASE)) return;
    files.push({ path: u.slice(BASE.length), bytes: e.encodedDataLength });
  });
  return { ctx, page, files, errors };
}

/** ここまでの 読みこみを しめる：JS の 本数と 量・ぜんぶの 量 */
function cut(files, from) {
  const part = files.slice(from);
  const js = part.filter((f) => f.path.endsWith('.js'));
  const sum = (a) => Math.round(a.reduce((x, f) => x + f.bytes, 0) / 1024);
  return { js: js.length, jsKB: sum(js), allKB: sum(part), next: files.length };
}
const tid = (page, id) => page.getByTestId(id);
async function timed(page, act, wait) {
  const t = Date.now();
  await act();
  await wait();
  return Date.now() - t;
}
/** ネットが しずかに なるまで（先読みが おわるのを まつ） */
async function settle(page, files, ms = 1500, max = 30000) {
  const end = Date.now() + max;
  let n = -1;
  while (files.length !== n && Date.now() < end) { n = files.length; await page.waitForTimeout(ms); }
}
const cardsReady = (page) => page.waitForFunction(() => {
  const h = document.querySelector('[data-testid=hand]');
  return !!h && !h.innerText.includes('よみこみ') && !!h.querySelector('button[data-band]');
}, null, { timeout: 60000 });

async function toHome(page) {
  await page.goto(BASE);
  await tid(page, 'home').waitFor({ timeout: 90000 });
}
async function toPrep(page, think, steps, files, mark) {
  const step = async (name, act, wait) => {
    const ms = await timed(page, act, wait);
    const c = cut(files, mark.n); mark.n = c.next;
    steps.push({ name, ms, js: c.js, jsKB: c.jsKB, allKB: c.allKB });
  };
  await sleep(think);
  await tid(page, 'hub-fight').dispatchEvent('click');
  await step('ホーム→章えらび', () => tid(page, 'hub-sortie').click({ force: true }), () => tid(page, 'stage-screen').waitFor({ timeout: 60000 }));
  await sleep(think);
  await step('章えらび→出撃メンバー', () => tid(page, 'stage-launch').click({ force: true }), () => tid(page, 'formation-screen').waitFor({ timeout: 60000 }));
  await sleep(think);
  await step('出撃メンバー→陣地づくり', () => tid(page, 'formation-proceed').click({ force: true }), () => tid(page, 'sortie-go').waitFor({ timeout: 60000 }));
  await sleep(think);
}

/* ── 1) 章の 出撃の 流れ ── */
if (PARTS.includes('flow')) {
  const { ctx, page, files, errors } = await open();
  const steps = [];
  const mark = { n: 0 };
  const homeMs = await timed(page, () => page.goto(BASE), () => tid(page, 'home').waitFor({ timeout: 90000 }));
  const h = cut(files, 0); mark.n = h.next;
  steps.push({ name: 'ホーム（はじめ）', ms: homeMs, js: h.js, jsKB: h.jsKB, allKB: h.allKB });
  await toPrep(page, THINK, steps, files, mark);
  const t0 = Date.now();
  await tid(page, 'sortie-go').click({ force: true });
  await tid(page, 'briefing').waitFor({ timeout: 60000 });
  const bms = Date.now() - t0;
  const b = cut(files, mark.n); mark.n = b.next;
  steps.push({ name: '出撃！→作戦せつめい', ms: bms, js: b.js, jsKB: b.jsKB, allKB: b.allKB });
  const c1 = await timed(page, () => page.locator('[data-testid=briefing] button').last().click({ force: true }), () => cardsReady(page));
  const c = cut(files, mark.n); mark.n = c.next;
  steps.push({ name: 'せつめいを とじる→問題カード', ms: c1, js: c.js, jsKB: c.jsKB, allKB: c.allKB });
  await settle(page, files);
  const total = cut(files, 0);
  results.flow = { steps, total: { js: total.js, jsKB: total.jsKB, allKB: total.allKB }, errors, jsFiles: files.filter((f) => f.path.endsWith('.js')).map((f) => `${f.path} ${(f.bytes / 1024).toFixed(1)}KB`) };
  await ctx.close();
}

/* ── 2) ネコ部隊・くんれんじょう ── */
if (PARTS.includes('menus')) {
  const rows = [];
  {
    const { ctx, page, files, errors } = await open();
    await toHome(page); await sleep(THINK);
    let n = files.length;
    await tid(page, 'hub-grow').dispatchEvent('click');
    const ms = await timed(page, () => tid(page, 'hub-army').click({ force: true }), () => tid(page, 'army-screen').waitFor({ timeout: 60000 }));
    await settle(page, files);
    const c = cut(files, n);
    rows.push({ name: 'ホーム→ネコ部隊（数えるだけ）', ms, js: c.js, jsKB: c.jsKB, allKB: c.allKB, errors });
    await ctx.close();
  }
  {
    const { ctx, page, files, errors } = await open();
    await toHome(page); await sleep(THINK);
    let n = files.length;
    await tid(page, 'hub-grow').dispatchEvent('click');
    const ms = await timed(page, () => tid(page, 'hub-training').click({ force: true }), () => tid(page, 'training-units').waitFor({ timeout: 60000 }));
    let c = cut(files, n); n = c.next;
    rows.push({ name: 'ホーム→くんれんじょう（単元の 一覧）', ms, js: c.js, jsKB: c.jsKB, allKB: c.allKB, errors });
    await sleep(THINK);
    const ms2 = await timed(page, () => tid(page, 'training-unit-fraction').click({ force: true }), () => page.getByTestId('training-main-tabs').waitFor({ timeout: 60000 }));
    c = cut(files, n);
    rows.push({ name: '単元を えらぶ→項目の 一覧', ms: ms2, js: c.js, jsKB: c.jsKB, allKB: c.allKB });
    await ctx.close();
  }
  results.menus = rows;
}

/* ── 3) おそい・失敗する sanmon_spend ── */
if (PARTS.includes('spend')) {
  const rows = [];
  for (const [name, plan] of [['spend 2秒', [2000]], ['spend 30秒（もういちど おす）', [30000]], ['spend 失敗（もういちど おす）', ['fail']]]) {
    const { ctx, page, files, errors } = await open({ net: 'fast' });
    await toHome(page);
    await toPrep(page, 300, [], files, { n: 0 });
    spendPlan = [...plan]; spendCalls.length = 0;
    const btn = tid(page, 'sortie-go');
    const t0 = Date.now();
    await btn.click({ force: true });
    const seen = [];
    let done = null;
    let firstMsg = null;
    while (Date.now() - t0 < 45000) {
      const s = await page.evaluate(() => ({
        btn: document.querySelector('[data-testid=sortie-go]')?.innerText ?? null,
        msg: document.querySelector('[data-testid=sortie-message]')?.innerText ?? null,
        brief: !!document.querySelector('[data-testid=briefing]'),
      }));
      const label = s.btn?.replace(/\s+/g, ' ').trim();
      if (label && !seen.some((x) => x.text === label)) seen.push({ at: Date.now() - t0, text: label });
      if (s.msg && !firstMsg) firstMsg = { at: Date.now() - t0, text: s.msg };
      if (s.brief || s.msg) { done = { at: Date.now() - t0, briefing: s.brief }; break; }
      await sleep(100);
    }
    const row = { name, result: done ? (done.briefing ? `出撃 ${done.at}ms` : `ことわり ${done.at}ms「${firstMsg?.text}」`) : '45秒 まっても 何も 出ない', button: seen };
    if (done && !done.briefing) {
      // もういちど おす（同じ eventId・二重に 引かれない）
      const t1 = Date.now();
      await btn.click({ force: true });
      await tid(page, 'briefing').waitFor({ timeout: 45000 }).then(() => { row.retry = `出撃 ${Date.now() - t1}ms`; }, () => { row.retry = '出撃できない'; });
    }
    row.eventIds = spendCalls.map((c) => c.eventId);
    row.sameEventId = new Set(row.eventIds).size <= 1;
    row.errors = errors;
    rows.push(row);
    await ctx.close();
  }
  results.spend = rows;
}

await browser.close();
server.closeAllConnections?.();
server.close();

const table = (rows) => rows.map((r) => `  ${r.name}\t${r.ms}ms\tJS ${r.js}本 ${r.jsKB}KB\tぜんぶ ${r.allKB}KB`).join('\n');
console.log(`# 回線 ${NETMODE}・RPC ${RPC_MS}ms・ながめる ${THINK}ms・区画 ${REGIONS}${SAVEDATA ? '・データ節約' : ''}`);
if (results.flow) {
  console.log('[出撃の 流れ]\n' + table(results.flow.steps));
  console.log(`  合計\tJS ${results.flow.total.js}本 ${results.flow.total.jsKB}KB\tぜんぶ ${results.flow.total.allKB}KB`);
  if (results.flow.errors.length) console.log('  errors', results.flow.errors);
}
if (results.menus) console.log('[ほかの 画面]\n' + table(results.menus));
if (results.spend) console.log('[出撃の 関門]\n' + JSON.stringify(results.spend, null, 1));
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(results, null, 1));
process.exit(0);
