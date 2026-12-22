import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * 月の ちず（15区画）＋ くんれんじょう（道場）の通しの確かめ（2026-12-14）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4190 --host 127.0.0.1      （4190〜4199。ほかの確かめと ぶつからない ポートで）
 *   3. CW_URL=http://127.0.0.1:4190 node scripts/e2e/territory.mjs        （写真は docs/shots/territory-*.png）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 * 「1問 ノーミス → ねばり 1/3日」は **本番と同じビルドで**確かめる。開発サーバ（CW_DEV=1）では React の StrictMode が 画面を 2回 組み立て、
 * kit の useRoundRecorder が 1回目の 後片づけで 閉じたままに なるので、くんれんじょうの 記録が のこらない（本番の ビルドでは 起きない）。
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] ホームの「月の ちず」→ 15区画。alwaysOpen の3つは ひらいている・ほかは 🔒 で 4つの 条件（れんしゅう・テスト・かいだん・ねばり）と「くんれんじょうで ひらく」
 *   [2] 「くんれんじょうで ひらく」→ その単元の 道場（タブ3つ：れんしゅう／ほんばんテスト／じつりょくの かいだん）→ 1問 ノーミス → もどると ねばり 1/3日
 *   [3] 4つが そろうと（端末の記録）区画が ひらく → 戦う（出撃メンバー → 陣地づくり → 作戦説明）・勝ち 0/3 で 主は 🔒
 *   [4] 勝ち 3/3 → 主に ちょうせん（主の 名前・絵・シールド）
 *   [5] 通信 0件：記録・スタミナ・セーブを サーバに 送らない（体験版）
 *   [6] 区画の 主の 絵（2026-12-14。先生の 絵 14人ぶん・suihei だけ まだ＝章のボスの 色ちがい）：月の ちず・開戦ブリーフィング（写真 docs/shots/rivals-*.png。パレット圧縮）
 *       CW_DEV=1（`npx vite --port <ポート>` の 開発サーバで 実行したとき だけ）：主の 戦いで 戦場に 出る 主の 兵（data-own-boss）と 結果画面の 主の 絵も 見る（主が 出るまで 1〜2分）
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const sharp = require('sharp');
const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4190';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const seed = JSON.parse(execFileSync('npx', ['tsx', new URL('./lib/territorySeed.ts', import.meta.url).pathname, 'fraction'], { encoding: 'utf8', cwd: new URL('../../', import.meta.url).pathname }));

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}territory-FAIL.png` }); } catch { /* */ }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
    case 'trial_apps': return json(APPS.map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
    case 'sanmon_modes': return json({ catwars: true });
    case 'app_open_for': return json(true);
    case 'my_closed_apps': return json([]);
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}
const tid = (page, id) => page.getByTestId(id);
const text = (page, id) => tid(page, id).first().innerText();

async function newPage(contextOptions) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript((seen) => { try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); window.__cwSkipIntro = true; } catch { /* */ } }, ALL_GUIDES);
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

/** 12px 未満の文字・44px 未満の押せる所（解答画面の白い紙は 数えない。体験の帯 lak-trial-banner も のぞく） */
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

const OPEN = ['bignum', 'graph', 'angle'];
const ALL = ['bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio'];

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}territory-${tag}-${name}.png` });
  /** 区画の主の 絵の 写真（パレット圧縮の PNG） */
  const shotR = async (name) => sharp(await curPage.screenshot()).png({ palette: true, quality: 80, effort: 8 }).toFile(`${SHOTS}rivals-${tag}-${name}.png`);
  const SOON_NO_ART = ['suihei'];
  const ownOf = (page, k) => page.evaluate((key) => document.querySelector(`[data-testid="boss-art-${key}"]`)?.getAttribute('data-own'), k);
  let ctx; let page;
  await step(`[${tag}] ホームに「月の ちず」・15区画（ひらいている3つ・🔒12）`, async () => {
    ({ ctx, page } = await newPage(opts));
    const card = (await hubTid(page, 'territory-card'));
    await card.waitFor();
    assert.ok((await card.boundingBox()).height >= 43.5, 'カードは 44px いじょう');
    await card.dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    for (const k of ALL) await tid(page, `region-${k}`).waitFor();
    assert.equal(await page.locator('[data-testid^="region-"][data-lock]').count(), 15, '15区画');
    for (const k of ALL) assert.equal(await tid(page, `region-${k}`).getAttribute('data-lock'), OPEN.includes(k) ? 'open' : 'town', `${k} の 鍵`);
    assert.match(await text(page, 'territory-summary'), /ひらいた 3\/15・制圧の 旗 0\/15/);
    assert.match(await text(page, 'region-fraction'), /ピース森/);
    assert.match(await text(page, 'region-fraction'), /れんしゅう 0\/28/);
    assert.equal(await tid(page, 'region-fraction').locator('[data-testid^="part-"]').count(), 4, '条件は 4つ');
    assert.ok(await tid(page, 'region-dojo-fraction').isVisible(), '「くんれんじょうで ひらく」');
    assert.equal(await tid(page, 'region-boss-bignum').isDisabled(), true, '勝ち 0/3 では 主は 押せない');
    await uiRules(page, `${tag} 月の ちず`);
    await shot('map');
    // 区画の主の 絵：先生の 絵が ある 14人は data-own=1・suihei だけ まだ（章のボスの 色ちがい＝0）。404 は 出さない
    await page.waitForFunction((keys) => keys.every((k) => document.querySelector(`[data-testid="boss-art-${k}"]`)?.getAttribute('data-own') != null), ALL, { timeout: 8000 });
    await sleep(600);
    for (const k of ALL) assert.equal(await ownOf(page, k), SOON_NO_ART.includes(k) ? '0' : '1', `${k} の 主の 絵`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shotR('map');
  });

  await step(`[${tag}] 「くんれんじょうで ひらく」→ 道場の タブ3つ（れんしゅう・ほんばんテスト・じつりょくの かいだん）`, async () => {
    await tid(page, 'region-dojo-fraction').dispatchEvent('click');
    await tid(page, 'training-screen').waitFor();
    await tid(page, 'training-main-tabs').waitFor({ timeout: 8000 });
    await tid(page, 'training-item').first().waitFor();
    const tabs = tid(page, 'training-main-tabs');
    assert.match(await tabs.innerText(), /れんしゅう/); assert.match(await tabs.innerText(), /ほんばんテスト/); assert.match(await tabs.innerText(), /じつりょくの かいだん/);
    await uiRules(page, `${tag} 道場・れんしゅう`);
    await shot('dojo-practice');
    await tabs.getByText('ほんばんテスト').click({ force: true });
    await tid(page, 'training-test').waitFor();
    await uiRules(page, `${tag} 道場・ほんばんテスト`);
    await shot('dojo-test');
    await tabs.getByText('じつりょくの かいだん').click({ force: true });
    await tid(page, 'training-trial').waitFor();
    await tid(page, 'training-trial-start').waitFor();
    await uiRules(page, `${tag} 道場・かいだん`);
    await shot('dojo-trial');
    await tabs.getByText('れんしゅう', { exact: true }).click({ force: true });
  });

  await step(`[${tag}] 1問 ノーミス → 区画の 「ねばり」が 1/3日 に すすむ（端末の記録）`, async () => {
    await page.getByText('分母が 同じ 大きさくらべ', { exact: true }).first().click({ force: true });
    await tid(page, 'training-solve').waitFor();
    await page.waitForSelector('[data-testid="problem"][data-steps]');
    const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
    await tid(page, `choice-${steps[0].correct}`).click({ force: true });
    await tid(page, 'training-result').waitFor({ timeout: 8000 });
    await tid(page, 'training-done').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    await tid(page, 'training-back').click({ force: true });   // 単元の一覧
    await tid(page, 'training-units').waitFor();
    await tid(page, 'training-back').click({ force: true });   // 月の ちずへ
    await tid(page, 'territory-screen').waitFor();
    if (process.env.DEBUG) console.log(await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k).slice(0, 300)]))), await text(page, 'region-fraction'));
    assert.match(await tid(page, 'region-fraction').getByTestId('part-days').innerText(), /ねばり 1\/3日/, '練習を した 日が 数えられた');
    assert.equal(await tid(page, 'region-fraction').getAttribute('data-lock'), 'town', 'まだ 閉じている');
    await shot('map-progress');
  });

  await step(`[${tag}] 4つが そろうと ひらく（端末の記録）→ 勝ち 0/3 で 区画の 戦い・主は 🔒`, async () => {
    await page.evaluate((s) => {
      localStorage.setItem('cw_train_ledger_v1', JSON.stringify(s.ledger));
      localStorage.setItem(`cw_train_local_${s.app}`, JSON.stringify({ state: { logs: [], mastery: s.mastery, review: {} }, version: 0 }));
      localStorage.setItem(`lak_trial_v1_cwl-${s.app}`, JSON.stringify(s.trial));
    }, seed);
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="region-fraction"]')?.getAttribute('data-lock') === 'open', null, { timeout: 8000 });
    assert.match(await text(page, 'territory-summary'), /ひらいた 4\/15/);
    assert.match(await tid(page, 'region-fraction').getByTestId('region-wins').innerText(), /勝ち 0\/3/);
    assert.equal(await tid(page, 'region-boss-fraction').isDisabled(), true);
    // いちど ひらいたら 閉じない：条件を こわしても ひらいたまま
    assert.ok((await page.evaluate(() => localStorage.getItem('catwars-territory-v1'))).includes('fraction'), 'セーブの open に のこった');
    await page.evaluate(() => { localStorage.removeItem('cw_train_ledger_v1'); });
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    assert.equal(await tid(page, 'region-fraction').getAttribute('data-lock'), 'open', '条件が くずれても 閉じない');
    await shot('map-open');
  });

  await step(`[${tag}] 区画の 戦い：出撃メンバー → 陣地づくり → 作戦説明（区画の 名前・その単元の もんだい）`, async () => {
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'sortie-go').dispatchEvent('click');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'briefing'), /ピース森/);
    assert.match(await text(page, 'briefing'), /MOON TERRITORY/);
    assert.equal(await page.locator('[data-testid="briefing-boss"]').count(), 0, '区画の 戦いに 主の 絵は 出さない');
    await shot('briefing-region');
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(500);
    await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
    await sleep(1500);
    if (process.env.DEBUG) await shot('dbg-battle');
    await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
    await shot('battle-region');
    assert.equal(page.errors.length, 0, `画面の エラー ${page.errors.join('|')}`);
  });

  await step(`[${tag}] 勝ち 3/3 → 主に ちょうせん（主の 名前・絵・シールド）`, async () => {
    await page.evaluate(() => {
      localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open: ['fraction'], wins: { fraction: 3 }, flags: [], settledBattleId: null }, version: 0 }));
    });
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    assert.match(await tid(page, 'region-fraction').getByTestId('region-wins').innerText(), /勝ち 3\/3/);
    assert.equal(await tid(page, 'region-boss-fraction').isDisabled(), false, '主に ちょうせん できる');
    assert.match(await text(page, 'region-boss-fraction'), /ブンスウにゃ/);
    await shot('map-boss-ready');
    await tid(page, 'region-boss-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'sortie-go').dispatchEvent('click');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'briefing'), /ブンスウにゃ/);
    assert.match(await text(page, 'briefing'), /REGION BOSS/);
    assert.equal(await page.locator('[data-testid="boss-art-fraction"]').count() >= 1, true, '主の 絵（先生の 絵が 来るまでは 章のボスの 色ちがい）');
    await shot('briefing-boss');
    assert.equal(await ownOf(page, 'fraction'), '1', '主の 絵は 先生の 絵（色ちがいでは ない）');
    assert.equal(await tid(page, 'boss-art-fraction').first().evaluate((el) => el.naturalWidth > 0), true, '主の 絵が 読めた');
    await shotR('briefing');
  });

  if (process.env.CW_DEV === '1' && tag === 'ipad') await step(`[${tag}] 主の 戦い：戦場に 出る 主の 兵が 先生の 絵・結果画面の 主の 絵（開発サーバ）`, async () => {
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(500);
    await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
    await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
    // 1問 ノーミスで とく → エナジーが たまる → 戦場へ もどる（もんだいを とじるだけだと 時間が すすまない）
    for (let i = 0; i < 12; i++) {
      const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
      if (steps.length === 1 && steps[0].kind === 'choice') { await tid(page, `choice-${steps[0].correct}`).dispatchEvent('click'); break; }
      await tid(page, 'swap').dispatchEvent('click'); await sleep(400);
    }
    await page.getByRole('button', { name: /戦場へもどる/ }).first().waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /戦場へもどる/ }).first().dispatchEvent('click');
    await sleep(800);
    await page.locator('button', { hasText: /スケにゃん\s*30/ }).first().dispatchEvent('click');
    const cells = await tid(page, 'reach-cell').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
    cells.sort((a, b) => Math.hypot(a.x - 190, a.y - 360) - Math.hypot(b.x - 190, b.y - 360));
    await page.mouse.click(cells[0].x, cells[0].y);
    const t0 = Date.now();
    while (Date.now() - t0 < 240000 && (await page.locator('[data-own-boss="1"]').count()) === 0) await sleep(2000);
    assert.ok((await page.locator('[data-own-boss="1"]').count()) > 0, '戦場に 主の 兵（先生の 絵）が 出た');
    assert.equal(await page.locator('[data-own-boss="1"]').first().evaluate((el) => el.naturalWidth > 0), true, '主の 兵の 絵が 読めた');
    assert.equal(await page.locator('[data-enemy-kind="boss"]:not([data-own-boss])').count(), 0, '主の 兵が 親衛隊の 絵の まま では ない');
    await sleep(400);
    await shotR('field');
    await page.evaluate(() => window.__cwEndBattle?.(true));   // 勝ちの 結果画面（開発サーバだけ）
    await page.getByText('ブンスウにゃを たおした！').first().waitFor({ timeout: 10000 });
    await sleep(800);
    assert.equal(await page.locator('[data-testid="boss-art-fraction"][data-own="1"]').count() >= 1, true, '結果画面の 主の 絵');
    await shotR('result');
  });

  await step(`[${tag}] 通信 0件：記録・スタミナ・セーブを サーバに 送らない（体験版）`, async () => {
    const bad = [...new Set(calls)].filter((n) => !['portal_app_config', 'trial_apps', 'sanmon_modes', 'other', 'app_open_for', 'my_closed_apps', 'trial_hit'].includes(n));
    assert.deepEqual(bad, [], `出た通信：${[...new Set(calls)].join(',')}`);
  });
  await ctx?.close();
}

console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
