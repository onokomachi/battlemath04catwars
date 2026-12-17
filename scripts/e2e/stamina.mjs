/**
 * スタミナの 町を 戦いの 単元に そろえる 通しの確かめ（2026-12-16）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4190 --host 127.0.0.1      （4190〜4194）
 *   3. CW_URL=http://127.0.0.1:4190 node scripts/e2e/stamina.mjs        （写真は docs/shots/stamina-*.png）
 * 体験に出す単元を 2つ（分数＝bunsuu4・角＝kakudo）に しぼって：
 *   [1] 章の 戦い：陣地づくりに「どの 単元の スタミナでも 出撃できるよ」・たりないと「くんれんじょうで ためる」→ 範囲の 2単元だけ ならぶ（範囲の 外の 町を 案内しない）
 *   [2] くんれんじょうで 1問 ノーミス → 分数の 町 +1。スタミナが ある（角だけ）と 章の 戦いに 出撃できる＝角の 町が へる・分数は そのまま
 *   [3] 区画の 戦い（分数）：「『分数』の 町の スタミナを 使うよ」・分数が 0 なら 角が 多くても 止まる・ボタンで その単元の くんれんじょうを じかに ひらく・ためると 分数だけ へる
 *   [4] 範囲に 単元が 1つも 無い：出題範囲の 画面で 止まる（陣地づくりの「せんせいに たいけんの 単元を ひらいて もらってね」は 試験 scripts/trialStaminaTest.ts／portalTest.ts）
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4190';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const STAMINA_KEY = 'cw_train_stamina_v1';

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}stamina-FAIL.png` }); } catch { /* */ }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (page, id) => page.getByTestId(id);
const text = (page, id) => tid(page, id).first().innerText();

let trialApps = ['bunsuu4', 'kakudo'];
const calls = [];
async function handle(route) {
  const req = route.request();
  const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
  const fn = req.url().split('/rpc/')[1]?.split('?')[0] ?? 'other';
  calls.push(fn);
  const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
  switch (fn) {
    case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
    case 'trial_apps': return json(trialApps.map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
    case 'sanmon_modes': return json({ catwars: true });
    case 'app_open_for': return json(true);
    case 'my_closed_apps': return json([]);
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}

async function newPage(contextOptions, seedStamina) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(([seen, st]) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
      const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      window.__cwSkipIntro = true;
      localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ sortie: d }));
      if (st && !localStorage.getItem('__seeded')) { localStorage.setItem('cw_train_stamina_v1', JSON.stringify({ v: 1, day: d, towns: st, earned: {} })); localStorage.setItem('__seeded', '1'); }
    } catch { /* */ }
  }, [ALL_GUIDES, seedStamina ?? null]);
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await tid(page, 'home').waitFor({ timeout: 20000 });
  return { ctx, page };
}
const towns = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{"towns":{}}').towns, STAMINA_KEY);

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

/** ホーム → 出撃 → 章（出題は 区画から 自動） → 出撃メンバー → 陣地づくり */
async function toChapterPrep(page) {
  // 章の 出題は「ひらいた 区画 ∩ 出題の範囲」。分数の 区画を ひらいた ことに して、範囲の 2単元（分数・角）を 出す
  await page.evaluate(() => localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open: ['fraction'], wins: {}, flags: [], settledBattleId: null }, version: 0 })));
  await page.reload();
  await tid(page, 'home').waitFor({ timeout: 20000 });
  await (await hubTid(page, 'hub-sortie')).click({ force: true });
  await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
  await tid(page, 'stage-launch').click({ force: true });
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').click({ force: true });
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
}
/** ホーム → 月の ちず → 分数の 区画の 戦い → 出撃メンバー → 陣地づくり（分数の 区画は セーブで ひらいた ことに する） */
async function toRegionPrep(page) {
  await page.evaluate(() => localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open: ['fraction'], wins: {}, flags: [], settledBattleId: null }, version: 0 })));
  await page.reload();
  await tid(page, 'home').waitFor({ timeout: 20000 });
  await (await hubTid(page, 'territory-card')).dispatchEvent('click');
  await tid(page, 'territory-screen').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="region-fraction"]')?.getAttribute('data-lock') === 'open', null, { timeout: 8000 });
  await tid(page, 'region-fight-fraction').dispatchEvent('click');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').dispatchEvent('click');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
}
const trainUnits = async (page) => (await page.locator('[data-testid^="training-unit-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('training-unit-', ''))));

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}stamina-${tag}-${name}.png` });
  let ctx; let page;
  trialApps = ['bunsuu4', 'kakudo'];

  await step(`[${tag}] 章の 戦い：スタミナ 0 →「どの 単元の スタミナでも」・止まる → くんれんじょうの 一覧は 範囲の 2単元だけ`, async () => {
    ({ ctx, page } = await newPage(opts));
    await toChapterPrep(page);
    assert.match(await text(page, 'sortie-rule'), /どの 単元の スタミナでも 出撃できるよ（いちばん 多い 町から 使う）/);
    await uiRules(page, `${tag} 陣地づくり`);
    await tid(page, 'sortie-go').click({ force: true });
    await tid(page, 'sortie-message').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'sortie-message'), /スタミナが あと すこし たりないよ/);
    assert.ok(!/『/.test(await text(page, 'sortie-message')), '1つの 町の 名前を 出さない（どの町でも）');
    await tid(page, 'sortie-to-training').waitFor();
    assert.ok((await tid(page, 'sortie-to-training').boundingBox()).height >= 43.5);
    await shot('chapter-short');
    await tid(page, 'sortie-to-training').click({ force: true });
    await tid(page, 'training-units').waitFor({ timeout: 8000 });
    const us = await trainUnits(page);
    assert.deepEqual(us.sort(), ['angle', 'fraction'], `くんれんじょうの 単元 ${us}`);
    await uiRules(page, `${tag} くんれんじょう（範囲の 2単元）`);
    await shot('training-units');
  });

  await step(`[${tag}] くんれんじょうで 1問 ノーミス → 分数の 町 +1（端末だけ・通信なし）`, async () => {
    await tid(page, `training-unit-fraction`).click({ force: true });
    await page.getByText('分母が 同じ 大きさくらべ', { exact: true }).first().click({ force: true });
    await tid(page, 'training-solve').waitFor();
    await page.waitForSelector('[data-testid="problem"][data-steps]');
    const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
    await tid(page, `choice-${steps[0].correct}`).click({ force: true });
    await tid(page, 'training-result').waitFor({ timeout: 8000 });
    assert.equal((await towns(page)).fraction, 1, '分数の 町 +1');
    await ctx.close();
  });

  await step(`[${tag}] 角だけに スタミナ → 章の 戦いに 出撃できる（角の 町が へる・分数は そのまま）`, async () => {
    ({ ctx, page } = await newPage(opts, { angle: 30, fraction: 3 }));
    await toChapterPrep(page);
    assert.match(await text(page, 'sortie-local-line'), /『角の大きさ』の 町 30\/50/, 'いちばん 多い 町（角）から');
    await shot('chapter-ready');
    await tid(page, 'sortie-go').click({ force: true });
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    const t = await towns(page);
    assert.ok(t.angle < 30 && t.angle >= 20, `角が へった（${t.angle}）`);
    assert.equal(t.fraction, 3, '分数は そのまま');
    assert.equal(page.errors.length, 0, `画面の エラー ${page.errors.join('|')}`);
  });

  await step(`[${tag}] 区画の 戦い（分数）：その町だけ。分数が 0 なら 角が 多くても 止まる → 「くんれんじょうで ためる」は 分数の 単元を じかに ひらく → ためると 分数だけ へる`, async () => {
    await ctx.close();
    ({ ctx, page } = await newPage(opts, { angle: 30 }));
    await toRegionPrep(page);
    assert.match(await text(page, 'sortie-rule'), /『分数』の 町の スタミナを 使うよ/);
    await tid(page, 'sortie-go').click({ force: true });
    await tid(page, 'sortie-message').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'sortie-message'), /『分数』の 単元アプリ/);
    assert.equal((await towns(page)).angle, 30, '角は へらない');
    await shot('region-short');
    await uiRules(page, `${tag} 区画の 陣地づくり`);
    await tid(page, 'sortie-to-training').click({ force: true });
    await tid(page, 'training-screen').waitFor({ timeout: 8000 });
    await tid(page, 'training-item').first().waitFor({ timeout: 8000 });
    assert.equal(await page.locator('[data-testid="training-units"]').count(), 0, '単元の 一覧を とばして 分数の 項目を じかに ひらく');
    await shot('region-training');
    for (let i = 0; i < 3 && !(await page.getByTestId('sortie-go').count()); i++) { await tid(page, 'training-back').click({ force: true }); await sleep(300); }
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    // 分数に ためた ことに する（くんれんじょうの 正解の 積みかさね）
    await page.evaluate((k) => { const l = JSON.parse(localStorage.getItem(k)); l.towns.fraction = 20; localStorage.setItem(k, JSON.stringify(l)); }, STAMINA_KEY);
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'sortie-go').click({ force: true });
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    const t = await towns(page);
    assert.ok(t.fraction < 20 && t.fraction >= 10, `分数が へった（${t.fraction}）`);
    assert.equal(t.angle, 30, '角は そのまま（区画は その町だけ）');
  });

  await step(`[${tag}] 体験に出す単元が 1つも 無い：出題範囲の 画面で 止まる（スタミナの 町を 案内しない）`, async () => {
    await ctx.close();
    trialApps = [];
    ({ ctx, page } = await newPage(opts, { fraction: 30 }));
    await (await hubTid(page, 'hub-sortie')).click({ force: true });
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    await page.getByText('せんせいが たんげんを ひらくまで まってね').first().waitFor({ timeout: 8000 });
    await shot('none-range');
    await ctx.close();
  });

  console.log('  通信：', [...new Set(calls)].join(','));
}

console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
