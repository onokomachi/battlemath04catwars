/**
 * 研究所（研究）の通しの確かめ（2026-12-15 段階3）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。単元アプリ（分数）の 答えを data-steps に出す VITE_E2E=1 の ビルドで）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4191 --host 127.0.0.1      （4190〜4199）
 *   3. CW_URL=http://127.0.0.1:4191 node scripts/e2e/research.mjs        （写真は docs/shots/research-*.png）
 * 結果画面（__cwEndBattle）は 開発のときだけなので、主の 勝ちは セーブに 旗を 入れて まねる。日づけは page.clock.setFixedTime でまねる。
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] 旗が 無い → 研究所は まだ（「まだ 建っていないよ」）／旗を 取ると 研究所が 建ち その区画の 研究が ひらく（○○○）
 *   [2] くんれんじょうの れんしゅうで まちがえずに 3問 → その日が ●○○・同じ日に もう3問 といても ●○○ のまま
 *   [3] 日を ずらして（2日め・3日め）→ ●●● かんせい（研究所の 画面・かんせいの しるし）
 *   [4] 陣地づくり：新しい施設（結晶の 採掘機）・ランチャー・改造の しるし
 *   [5] そのまま 戦いが はじまる（研究ぜんぶ かんせいの 入力で）
 *   [6] 通信 0件（記録・スタミナを 送らない）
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
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
// 日本時間 2026-12-DD 12:00 の ミリ秒
const day = (d) => Date.UTC(2026, 11, d, 3, 0, 0);

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}research-FAIL.png` }); } catch { /* */ }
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

async function newPage(contextOptions, seedStores = {}) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(([seen, stores]) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv }));
      for (const [k, v] of Object.entries(stores)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ state: v, version: 0 }));
    } catch { /* */ }
  }, [ALL_GUIDES, seedStores]);
  const page = await ctx.newPage();
  curPage = page;
  await page.clock.setFixedTime(day(1));
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await tid(page, 'home').waitFor({ timeout: 20000 });
  return { ctx, page };
}

/** 12px 未満の文字・44px 未満の押せる所（解答画面の白い紙・体験の帯は 数えない） */
async function uiRules(page, label) {
  await sleep(700);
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

const researchRow = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('catwars-research-v1') ?? 'null')?.state?.r?.[k] ?? null, key);

/** くんれんじょうで 分数の「分母が 同じ 大きさくらべ」を ひらく（研究の ボタンから 来たときは 単元が もう えらばれている） */
async function openItem(page) {
  await page.waitForSelector('[data-testid="training-unit-fraction"], [data-testid="training-item"]', { timeout: 10000 });
  if (await page.locator('[data-testid="training-unit-fraction"]').count()) await tid(page, 'training-unit-fraction').click({ force: true });
  await tid(page, 'training-item').first().waitFor();
  await page.getByText('分母が 同じ 大きさくらべ', { exact: true }).first().click({ force: true });
}
/** いま 出ている 1問を まちがえずに とく */
async function solveCurrent(page) {
  await tid(page, 'training-solve').waitFor();
  await page.waitForSelector('[data-testid="problem"][data-steps]');
  const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
  assert.ok(steps.every((s) => s.kind === 'choice'), 'えらぶ問題だけの項目');
  for (const st of steps) { await tid(page, `choice-${st.correct}`).first().click({ force: true }); await sleep(500); }
  await tid(page, 'training-result').waitFor({ timeout: 8000 });
}
/** n問 つづけて とく（ひらいた ところから） */
async function solvePerfect(page, n, { open = true } = {}) {
  if (open) await openItem(page);
  for (let i = 0; i < n; i++) {
    if (i > 0) await tid(page, 'training-next').click({ force: true });
    await solveCurrent(page);
  }
}
/** 研究の 画面まで もどる */
async function backToResearch(page) {
  for (let i = 0; i < 5 && !(await page.locator('[data-testid="research-screen"]').count()); i++) {
    if (await page.locator('[data-testid="training-done"]').count()) await tid(page, 'training-done').click({ force: true });
    else await tid(page, 'training-back').click({ force: true });
    await sleep(500);
  }
  await tid(page, 'research-screen').waitFor({ timeout: 8000 });
}

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}research-${tag}-${name}.png` });
  let ctx; let page;

  await step(`[${tag}] 旗が 無い：研究所は まだ 建っていない（月の ちずへ）`, async () => {
    ({ ctx, page } = await newPage(opts, { 'catwars-territory-v1': { open: ['fraction', 'bignum'], wins: { fraction: 3 }, flags: [], settledBattleId: null } }));
    await (await hubTid(page, 'research-card')).waitFor();
    await uiRules(page, `${tag} ホーム`);
    await (await hubTid(page, 'research-card')).dispatchEvent('click');
    await tid(page, 'research-screen').waitFor();
    assert.match(await text(page, 'research-summary'), /まだ 建っていない/);
    await tid(page, 'research-nolab').waitFor();
    await uiRules(page, `${tag} 研究所（まだ）`);
    await shot('nolab');
  });

  await step(`[${tag}] 主に 勝って 旗を 取ると 研究所が 建つ：その区画の 研究が ひらく（○○○）`, async () => {
    // 結果画面は 開発のときだけ。主の 勝ち（まちがえずに 1問 → 旗）は セーブで まねる
    await page.evaluate(() => {
      localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open: ['fraction', 'bignum'], wins: { fraction: 3 }, flags: ['b:fraction'], settledBattleId: null }, version: 0 }));
    });
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'research-card')).dispatchEvent('click');
    await tid(page, 'research-screen').waitFor();
    assert.equal(await page.locator('[data-testid="research-nolab"]').count(), 0, '研究所が 建った');
    assert.match(await text(page, 'research-summary'), /研究 0\/15 かんせい/);
    const card = tid(page, 'research-fraction');
    assert.equal(await card.getAttribute('data-state'), 'open');
    assert.match(await card.getByTestId('research-dots').innerText(), /○○○/);
    assert.equal(await tid(page, 'research-bignum').getAttribute('data-state'), 'closed', '旗が 無い区画の 研究は まだ');
    await uiRules(page, `${tag} 研究所`);
    await shot('open');
  });

  await step(`[${tag}] くんれんじょうの れんしゅうで まちがえずに 3問 → ●○○（同じ日に もう3問 といても ●○○）`, async () => {
    await tid(page, 'research-dojo-fraction').dispatchEvent('click');
    await tid(page, 'training-screen').waitFor({ timeout: 8000 });
    await solvePerfect(page, 2);
    assert.equal((await researchRow(page, 'fraction'))?.[0] ?? 0, 0, '2問では まだ 1日に ならない');
    await tid(page, 'training-next').click({ force: true });
    await solveCurrent(page);
    assert.equal((await researchRow(page, 'fraction'))[0], 1, '3問で 1日');
    for (let k = 0; k < 3; k++) { await tid(page, 'training-next').click({ force: true }); await solveCurrent(page); }
    assert.equal((await researchRow(page, 'fraction'))[0], 1, '同じ日に いくら といても 1日のまま');
    await backToResearch(page);
    assert.match(await tid(page, 'research-fraction').getByTestId('research-dots').innerText(), /●○○/);
    await uiRules(page, `${tag} 研究所（1日め）`);
    await shot('day1');
  });

  await step(`[${tag}] 2日め・3日め（日づけを ずらす）→ ●●● かんせい`, async () => {
    for (const d of [2, 3]) {
      await page.clock.setFixedTime(day(d));
      await tid(page, 'research-dojo-fraction').dispatchEvent('click');
      await tid(page, 'training-screen').waitFor({ timeout: 8000 });
      await solvePerfect(page, 3);
      await backToResearch(page);
      assert.equal((await researchRow(page, 'fraction'))[0], d, `${d}日め`);
    }
    assert.equal(await tid(page, 'research-fraction').getByTestId('research-done').count(), 1, '「かんせい」の しるし');
    assert.equal((await researchRow(page, 'fraction'))[0], 3, '3日 ＝ ●●●');
    assert.equal(await tid(page, 'research-fraction').getAttribute('data-state'), 'done');
    assert.match(await text(page, 'research-summary'), /研究 1\/15 かんせい/);
    await uiRules(page, `${tag} 研究所（かんせい）`);
    await shot('done');
  });

  await step(`[${tag}] 陣地づくり：新しい施設・ランチャー・改造の しるし`, async () => {
    // ランチャー（ratio）・チェンジ砲台（change）も かんせいした ことに して 反映を 見る
    await page.evaluate(() => {
      const k = 'catwars-research-v1'; const j = JSON.parse(localStorage.getItem(k));
      j.state.r.ratio = [3, 3, 3, 3]; j.state.r.change = [3, 3, 3, 3];
      localStorage.setItem(k, JSON.stringify(j));
      const t = JSON.parse(localStorage.getItem('catwars-territory-v1')); t.state.flags.push('b:ratio', 'b:change'); t.state.open.push('ratio', 'change');
      localStorage.setItem('catwars-territory-v1', JSON.stringify(t));
    });
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'research-fac-crystal').waitFor();
    assert.match(await text(page, 'research-fac-crystal'), /結晶の 採掘機/);
    assert.ok(await page.getByText('紙ふぶきランチャー').count() >= 1, 'ランチャーの カード');
    await tid(page, 'mod-change').first().waitFor();
    assert.match(await text(page, 'mod-change'), /改造 チェンジ砲台/);
    await uiRules(page, `${tag} 陣地づくり`);
    await shot('base');
  });

  await step(`[${tag}] 研究つきで 戦いが はじまる`, async () => {
    await tid(page, 'sortie-go').dispatchEvent('click');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(800);
    assert.equal(page.errors.length, 0, `画面の エラー ${page.errors.join('|')}`);
    await shot('battle');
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
