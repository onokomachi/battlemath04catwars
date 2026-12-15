/**
 * 「読めないときは 閉じる」と 通信の間かくの 通しの確かめ（2026-12-10）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4173 --host 127.0.0.1
 *   3. node scripts/e2e/failclosed.mjs        （写真は docs/shots/failclosed-*.jpg）
 * サーバは Playwright の route でまねる（本物のサーバには つながない。fake.supabase.co への通信を 横取りする）。
 * kit は 本物を 動かす（openCache の 覚え・やりなおしの間も 本物）。playwright は グローバルにある前提（PW_PATH で差しかえ）。
 *
 * 確かめること（名乗っている子）：
 *   [1] 通信障害（サーバが ぜんぶ 落ちる）・覚えも 無い：出撃・くんれんじょうの 入口が 🔒「つうしんが うまく いかないよ」。
 *       押すと その文が 出る（スタミナを 使う通信は しない）→ サーバが 復帰すると 自動で やりなおして 開く（ページを 読みなおさない）
 *   [2] モードは 開いているが 単元の開け閉めだけ 読めない：出撃の 範囲の画面・くんれんじょうが「つうしんが うまく いかないよ」で 止まる
 *       （単元は 出さない・「つぎへ」は 押せない）→ 復帰すると 自動で 単元が 出る
 *   [3] 通信障害の あいだの 通信の数が 少ない（5秒 → 10秒 … と のばして やりなおす）
 *   画面の きまり：12px 未満の文字 0
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4173';
const SHOTS = new URL('../../docs/shots/', import.meta.url).pathname;
const STUDENT = { studentId: 'stu-e2e', joinCode: '4-2', number: 12 };
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
const MSG = 'つうしんが うまく いかないよ';

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 4).join('\n     ')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** サーバのまね。down＝ぜんぶ つながらない／closedDown＝my_closed_apps だけ つながらない */
function makeServer() {
  const S = { down: false, closedDown: false, calls: [], handle: null };
  S.handle = async (route) => {
    const req = route.request();
    const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const fn = req.url().split('/rpc/')[1]?.split('?')[0] ?? 'other';
    if (req.method() !== 'OPTIONS') S.calls.push({ fn, at: Date.now() });
    if (S.down || (S.closedDown && fn === 'my_closed_apps')) return route.abort('failed');
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
    const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
    switch (fn) {
      case 'sanmon_status': return json({ stamina: 30, earned_today: 0, apps: {}, towns: { fraction: 20 } });
      case 'sanmon_modes': return json({ catwars: true });
      case 'app_open_for': return json(true);
      case 'my_closed_apps': return json([]);
      case 'trial_apps': return json([]);
      case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
      case 'sanmon_dojo_today': return json({ earned: {}, mastered: [], cap: 5 });
      case 'sanmon_spend': return json({ ok: true, stamina: 25 });
      case 'sync_events': return route.fulfill({ status: 200, headers: hdr, contentType: 'application/json', body: '0' });
      case 'catwars_save_get': return json(null);
      default: return json(fn.startsWith('my_') ? [] : null);
    }
  };
  S.count = (...fns) => S.calls.filter((c) => fns.includes(c.fn)).length;
  return S;
}

/**
 * seedApp＝kit の「このアプリは ひらいている」の 覚え（きょう読めた。AppAccessGate が 使う）を 入れておく。
 * kit の AppAccessGate は 読めなくて 覚えも 無いと 画面ぜんたいを おおう（kit の しごと）ので、CAT-WARS 自身の 止めかたを 見るときは 覚えを 入れて おおいを 出さない。
 */
async function newPage(viewport, server, { seedApp = true } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(({ s, seen, seedApp }) => {
    try {
      if (!localStorage.getItem('catwars_init_done')) {
        localStorage.setItem('catwars_init_done', '1');
        if (seedApp) {
          const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
          localStorage.setItem(`lak_open_v1|app|${s.studentId}|${location.origin}`, JSON.stringify({ v: true, at: Date.now(), day }));
        }
        localStorage.setItem('lak_student_v1', JSON.stringify(s));
        localStorage.setItem('lak_join_choice_v1', 'named');
        localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv }));
      }
    } catch { /* */ }
  }, { s: STUDENT, seen: ALL_GUIDES, seedApp });
  const page = await ctx.newPage();
  await page.route('**/fake.supabase.co/**', server.handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(BASE);
  await page.getByTestId('home').waitFor({ timeout: 15000 });
  return { ctx, page };
}
const tid = (page, id) => page.getByTestId(id);
const shot = (page, name) => page.screenshot({ path: `${SHOTS}failclosed-${name}.jpg`, type: 'jpeg', quality: 78 });

async function smallText(page, label) {
  const small = await page.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('.app-paper') || el.closest('svg')) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 11.99) out.push(`${n.textContent.trim().slice(0, 16)}(${fs}px)`);
    }
    return out;
  });
  assert.equal(small.length, 0, `${label}: 12px 未満の文字 ${small.slice(0, 4).join(' / ')}`);
}

// ───────────────────────────────────── [0] kit の 単元の鍵（アプリぜんたい）も 読めない
await step('[0] 通信障害（このアプリが 開いているかも 読めない・覚えも 無い）：kit が 画面ぜんたいを おおう', async () => {
  const Z = makeServer();
  Z.down = true;
  const { ctx, page } = await newPage({ width: 1024, height: 768 }, Z, { seedApp: false });
  const dlg = page.getByRole('dialog', { name: 'つうしんが うまく いかない' });
  await dlg.waitFor({ timeout: 10000 });
  assert.match(await dlg.innerText(), new RegExp(MSG));
  await shot(page, 'ipad-kit-veil');
  Z.down = false;
  await dlg.waitFor({ state: 'detached', timeout: 60000 });
  await ctx.close();
});

for (const [tag, viewport] of [['ipad', { width: 1024, height: 768 }], ['phone', { width: 390, height: 844 }]]) {
  // ───────────────────────────────────── [1] ぜんぶ 落ちている・覚えも 無い
  const A = makeServer();
  A.down = true;
  let ctx; let page;
  await step(`[${tag}][1] 通信障害（覚えも 無い）：出撃・くんれんじょうの 入口が 🔒 になる`, async () => {
    ({ ctx, page } = await newPage(viewport, A));
    await page.waitForFunction(() => /つうしんが うまく いかないよ/.test(document.querySelector('[data-testid="hub-sortie"]')?.innerText ?? ''), null, { timeout: 12000 });
    assert.match(await (await hubTid(page, 'hub-sortie')).innerText(), new RegExp(MSG));
    assert.match(await (await hubTid(page, 'hub-training')).innerText(), new RegExp(MSG));
    await smallText(page, `${tag} 障害中のホーム`);
    await shot(page, `${tag}-home-down`);
  });
  await step(`[${tag}][1] 押すと「${MSG}」・スタミナの通信は しない`, async () => {
    const spendBefore = A.count('sanmon_spend');
    await (await hubTid(page, 'hub-sortie')).click({ force: true });
    await page.getByText(MSG).first().waitFor({ timeout: 3000 });
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await sleep(300);
    assert.equal(await page.locator('[data-testid="training-screen"]').count(), 0, 'くんれんじょうは ひらかない');
    assert.equal(A.count('sanmon_spend'), spendBefore, '出撃の スタミナを 使う通信は しない');
    await shot(page, `${tag}-home-down-notice`);
  });
  await step(`[${tag}][1] 復帰したら 自動で やりなおして 開く（ページは 読みなおさない）`, async () => {
    A.down = false;
    await page.waitForFunction(() => { const el = document.querySelector('[data-testid="hub-sortie"]'); return !!el && !/つうしんが うまく いかないよ/.test(el.innerText); }, null, { timeout: 60000 });
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-screen').waitFor({ timeout: 5000 });
    await tid(page, 'training-units').waitFor({ timeout: 10000 });
    await shot(page, `${tag}-recovered-training`);
    assert.deepEqual(page.errors, [], 'ページの エラーは 0');
  });
  await ctx.close();

  // ───────────────────────────────────── [2] モードは 開いている・単元の開け閉めだけ 読めない
  const B = makeServer();
  B.closedDown = true;
  await step(`[${tag}][2] 単元の開け閉めが 読めない：出撃の 範囲の画面が 止まる`, async () => {
    ({ ctx, page } = await newPage(viewport, B));
    await page.waitForFunction(() => /第/.test(document.querySelector('[data-testid="hub-sortie"]')?.innerText ?? ''), null, { timeout: 8000 });
    await (await hubTid(page, 'hub-sortie')).click({ force: true });
    await tid(page, 'range-screen').waitFor({ timeout: 8000 });
    await tid(page, 'range-unavailable').waitFor({ timeout: 8000 });
    assert.match(await tid(page, 'range-unavailable').innerText(), new RegExp(MSG));
    assert.equal(await page.locator('[data-testid="range-next"]').isDisabled(), true, '「つぎへ」は 押せない');
    await smallText(page, `${tag} 範囲の画面（読めない）`);
    await shot(page, `${tag}-range-down`);
  });
  await step(`[${tag}][2] 復帰すると 範囲の画面に 単元が 出る（自動）`, async () => {
    B.closedDown = false;
    await page.waitForFunction(() => !document.querySelector('[data-testid="range-unavailable"]') && document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 60000 });
    assert.equal(await page.locator('[data-testid="range-next"]').isDisabled(), false, '「つぎへ」が 押せる');
    await shot(page, `${tag}-range-recovered`);
  });
  await ctx.close();

  const C = makeServer();
  C.closedDown = true;
  await step(`[${tag}][2] 単元の開け閉めが 読めない：くんれんじょうが 止まる→ 復帰で 開く`, async () => {
    ({ ctx, page } = await newPage(viewport, C));
    await page.waitForFunction(() => /くんれんじょう/.test(document.querySelector('[data-testid="hub-training"]')?.innerText ?? ''), null, { timeout: 8000 });
    await sleep(800);
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-screen').waitFor({ timeout: 5000 });
    await tid(page, 'training-unavailable').waitFor({ timeout: 8000 });
    assert.match(await tid(page, 'training-unavailable').innerText(), new RegExp(MSG));
    assert.equal(await page.locator('[data-testid="training-units"]').count(), 0, '単元の一覧は 出さない（全部には しない）');
    await smallText(page, `${tag} くんれんじょう（読めない）`);
    await shot(page, `${tag}-training-down`);
    C.closedDown = false;
    await tid(page, 'training-units').waitFor({ timeout: 60000 });
    assert.equal(await page.locator('[data-testid="training-unavailable"]').count(), 0);
    await shot(page, `${tag}-training-recovered`);
  });
  await ctx.close();
}

// ───────────────────────────────────── [3] 障害の あいだの 通信の数
await step('[3] 通信障害の 25秒 の あいだの 通信の数（のばして やりなおす）', async () => {
  const D = makeServer();
  D.down = true;
  const { ctx } = await newPage({ width: 1024, height: 768 }, D);
  await sleep(25_000);
  const n = (f) => D.calls.filter((c) => c.fn === f).length;
  const counts = { modes: n('sanmon_modes'), status: n('sanmon_status'), save: n('catwars_save_get') + n('catwars_save_put'), closed: n('my_closed_apps') };
  console.log('     25秒の 通信：', JSON.stringify(counts), '合計', D.calls.length);
  assert.ok(counts.modes <= 6, `モード ${counts.modes} 回（5秒 → 10秒 … で のばす）`);
  assert.ok(counts.status <= 3, `スタミナ ${counts.status} 回`);
  assert.ok(D.calls.length <= 16, `ぜんぶで ${D.calls.length} 回`);
  await ctx.close();
});

await browser.close();
console.log(failed ? `\n${failed} こ 失敗` : '\nぜんぶ 合格');
process.exit(failed ? 1 : 0);
