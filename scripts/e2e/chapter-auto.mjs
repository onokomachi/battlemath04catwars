import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * 章（メインストーリー）の 出題を 自動に（区画と 連動）の 通しの確かめ（2026-12-17）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite build
 *   2. npx vite preview --port 4191 --host 127.0.0.1      （4190〜4199。ほかの確かめと ぶつからない ポートで）
 *   3. CW_URL=http://127.0.0.1:4191 node scripts/e2e/chapter-auto.mjs        （写真は docs/shots/chapter-auto-*.png）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] ホームの「出撃」→ すぐ ステージえらび（出題範囲を えらぶ 画面は 出ない）・出題の 単元＝はじめから ひらいている 3区画
 *   [2] 第3章の 条件に「月の ちずで 区画を 4こ ひらく。いま 3こ」・第2章は 区画の 条件が できた
 *   [3] 第1章の 戦闘：手札の もんだいは ひらいた 3区画の 単元だけ（べつの もんだいで 引きなおして 数える）・棒人間（svg）は 0
 *   [4] 区画が ふえる（ピース森が ひらく）と 出題の 単元に 入る
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4191';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const OPEN = ['bignum', 'graph', 'angle'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}chapter-auto-FAIL.png` }); } catch { /* */ }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function handle(route) {
  const req = route.request();
  const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
  const fn = req.url().split('/rpc/')[1]?.split('?')[0] ?? 'other';
  const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
  switch (fn) {
    case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
    case 'trial_apps': return json(APPS.map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
    case 'sanmon_modes': return json({ catwars: true });
    case 'app_open_for': return json(true);
    case 'my_closed_apps': return json([]);
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}
const tid = (page, id) => page.getByTestId(id);

async function newPage(contextOptions, seeds = {}) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(([seen, s]) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); window.__cwSkipIntro = true;
      if (!localStorage.getItem('__cwSeeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('__cwSeeded', '1'); }
    } catch { /* */ }
  }, [ALL_GUIDES, seeds]);
  await seedTrialStamina(ctx);
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await tid(page, 'home').waitFor({ timeout: 20000 });
  return { ctx, page };
}

/** 12px 未満の文字・44px 未満の押せる所（解答画面の白い紙・体験の帯は 数えない） */
async function uiRules(page, label) {
  const r = await page.evaluate(() => {
    const small = []; const tiny = [];
    const skip = (el) => el.closest('.app-paper') || el.closest('svg') || el.closest('[data-lak="trial-banner"]') || el.closest('[aria-hidden=true]');
    const visible = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || skip(el) || !visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11.99) small.push(`${n.textContent.trim().slice(0, 20)}(${fs}px)`);
    }
    for (const el of document.querySelectorAll('button, a[href], [role=button], [role=radio], [role=tab], input, select')) {
      if (skip(el) || !visible(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 20)}(${Math.round(b.width)}x${Math.round(b.height)})`);
    }
    return { small, tiny };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せる所 ${r.tiny.slice(0, 5).join(' / ')}`);
}

/** 戦闘に入って 手札の もんだいの 単元を n回ぶん 引きなおして 集める（「べつの もんだい」は 答えを 出す前なら 何度でも） */
async function sampleUnits(page, n) {
  await tid(page, 'formation-proceed').dispatchEvent('click');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await tid(page, 'sortie-go').dispatchEvent('click');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
  await tid(page, 'battle-hotbar').waitFor();
  for (let i = 0; i < 80 && (await page.locator('[data-testid="popvideo-sortie"]').count()); i++) {
    if (await page.getByTestId('popvideo-skip').count()) await page.getByTestId('popvideo-skip').click({ force: true }).catch(() => {});
    await sleep(100);
  }
  await sleep(500);
  const seen = new Set();
  const read = async () => { for (const u of await page.locator('[data-testid="hand"] [data-unit]').evaluateAll((els) => els.map((e) => e.getAttribute('data-unit')))) seen.add(u); };
  await read();
  await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
  await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
  for (let i = 0; i < n; i++) {
    await tid(page, 'swap').dispatchEvent('click');
    await sleep(40);
    await read();
  }
  return seen;
}

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}chapter-auto-${tag}-${name}.png` });
  let ctx; let page;
  await step(`[${tag}][1] 「出撃」→ すぐ ステージえらび（出題範囲の 画面は 出ない）・出題の 単元は ひらいた 3区画`, async () => {
    ({ ctx, page } = await newPage(opts));
    await (await hubTid(page, 'hub-sortie')).dispatchEvent('click');
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    assert.equal(await page.locator('[data-testid="range-screen"]').count(), 0, '範囲えらびは 出ない');
    await tid(page, 'chapter-units-list').waitFor({ timeout: 8000 });
    const chips = (await tid(page, 'chapter-units-list').innerText()).split('\n').map((x) => x.trim()).filter(Boolean);
    assert.deepEqual(chips.sort(), ['アングル・クレーター', 'ウェーブ谷', 'ギガ高原'].sort(), `出題の 単元＝ひらいた 3区画 ${chips}`);
    assert.match(await tid(page, 'chapter-units').innerText(), /えらべない/);
    assert.ok(await tid(page, 'chapter-units-territory').isVisible(), '月の ちずへ');
    await page.waitForTimeout(800);   // 画面が 出る 動き（scale）が おわるまで
    await uiRules(page, `${tag} ステージえらび`);
    await shot('stage');
  });

  await step(`[${tag}][2] 第3章：区画 4こ が 要る（いま 3こ）・第2章：区画の 条件は できた`, async () => {
    await page.locator('[data-chapter="ch3"]').dispatchEvent('click');
    await tid(page, 'mastery-lock').waitFor();
    assert.match(await tid(page, 'region-need').innerText(), /区画を 4こ ひらく。いま 3こ・あと 1こ/);
    assert.ok(await tid(page, 'region-territory').isVisible(), '「月の ちずへ」');
    await uiRules(page, `${tag} 第3章の 条件`);
    await shot('ch3-lock');
    await page.locator('[data-chapter="ch2"]').dispatchEvent('click');
    await tid(page, 'mastery-lock').waitFor();
    assert.match(await tid(page, 'region-need').innerText(), /区画を 3こ ひらく。いま 3こ・できた！/);
    await shot('ch2-lock');
  });

  await step(`[${tag}][3] 第1章の 戦闘：もんだいは ひらいた 3区画の 単元だけ・棒人間 0`, async () => {
    await page.locator('[data-chapter="ch1"]').dispatchEvent('click');
    await tid(page, 'stage-launch').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    const seen = await sampleUnits(page, 25);
    assert.ok(seen.size >= 2, `3区画に わたって 出る（${[...seen]}）`);
    assert.deepEqual([...seen].filter((u) => !OPEN.includes(u)), [], `ひらいた 区画の 単元だけ（${[...seen]}）`);
    assert.equal(await page.locator('svg[viewBox="0 0 40 46"]').count(), 0, '棒人間の svg は 0');
    assert.equal(page.errors.length, 0, `画面の エラー ${page.errors.join('|')}`);
    await shot('battle-ch1');
  });
  await ctx.close();

  await step(`[${tag}][4] 区画が ふえる（ピース森が ひらく）と 出題の 単元に 入る`, async () => {
    ({ ctx, page } = await newPage(opts, {
      'catwars-territory-v1': { state: { open: ['fraction'], wins: {}, flags: [], settledBattleId: null }, version: 0 },
    }));
    await (await hubTid(page, 'hub-sortie')).dispatchEvent('click');
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    await tid(page, 'chapter-units-list').waitFor({ timeout: 8000 });
    assert.match(await tid(page, 'chapter-units-list').innerText(), /ピース森/);
    await shot('stage-4regions');
    await page.locator('[data-chapter="ch1"]').dispatchEvent('click');
    await tid(page, 'stage-launch').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    const seen = await sampleUnits(page, 40);
    assert.deepEqual([...seen].filter((u) => ![...OPEN, 'fraction'].includes(u)), [], `4区画の 単元だけ（${[...seen]}）`);
    assert.ok(seen.has('fraction'), `ひらいた ピース森（fraction）の もんだいも 出る（${[...seen]}）`);
    await ctx.close();
  });
}
await browser.close();
console.log(failed ? `\n${failed} 件 失敗` : '\n通った');
process.exit(failed ? 1 : 0);
