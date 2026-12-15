/**
 * ネコの 個体と クセ（救出）の通しの確かめ（2026-12-14 段階2）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。結果画面を 出すため 開発サーバで。__cwEndBattle は 開発のときだけ）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4190 --host 127.0.0.1   （4190〜4199）
 *   2. CW_URL=http://127.0.0.1:4190 node scripts/e2e/individuals.mjs        （写真は docs/shots/indiv-*.png）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] 体験版で 区画の 戦い → 出撃の 枠で 個体を えらぶ（その系統の 個体だけ・えらばなくても よい）→ 作戦説明に「救出の チャンス 30％（あと n回で かならず）」
 *   [2] 1問 ノーミスで とく → 勝つ → 結果に 救出（天井を まねて かならず）→ 個体が 1匹 ふえる
 *   [3] ネコ部隊の「個体」タブ（ならびかえ・クセの 説明・にがす）・ずかんの「クセの 記録」
 *   [4] 30匹 いっぱい → 「にがす／入れかえる」
 *   [5] 通信 0件
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4190';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}indiv-FAIL.png` }); } catch { /* */ }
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
  await ctx.addInitScript((seen) => { try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv })); } catch { /* */ } }, ALL_GUIDES);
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
  await sleep(700);   // 出てくる 動き（cw-enter）が おわるのを まつ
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

// セーブの 短い形：[通し番号, 系統, クセ(0=なし 1〜6), Lv, 区画, 日]（系統 0=近接 1=遠距離 2=タンク 3=魔法 4=高速 5=飛行 6=回復 7=爆発／区画 11=fraction）
const SEED_INDIV = {
  l: [[1, 0, 2, 4, 11, 1], [2, 1, 1, 2, 11, 2], [3, 0, 0, 0, 3, 3], [4, 2, 5, 3, 2, 3]],
  n: 5, m: 4, p: null, k: {}, s: Array.from({ length: 24 }, (_, i) => (i === 7 ? 1 : i === 12 ? 2 : 0)),
};
const SEED_TERR = { open: ['fraction', 'bignum'], wins: {}, flags: [], settledBattleId: null };

async function seed(page, indiv) {
  await page.evaluate(([i, t]) => {
    localStorage.setItem('catwars-individuals-v1', JSON.stringify({ state: i, version: 0 }));
    localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: t, version: 0 }));
  }, [indiv, SEED_TERR]);
  await page.reload();
  await tid(page, 'home').waitFor({ timeout: 20000 });
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('catwars-individuals-v1') ?? 'null')?.state ?? null);

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}indiv-${tag}-${name}.png` });
  let ctx; let page;
  await step(`[${tag}] 区画の 戦い → 出撃メンバーの 枠で 個体を えらぶ（その系統の 個体だけ）`, async () => {
    ({ ctx, page } = await newPage(opts));
    await seed(page, SEED_INDIV);
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    assert.match(await text(page, 'rescue-chance'), /救出の チャンス 30％（この たたかいで かならず！）/);
    await uiRules(page, `${tag} 月の ちず`);
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    // 近接（個体 2匹）・遠距離（1匹）・タンク（1匹）に 個体の ボタン。魔法・爆発には 無い
    for (const f of ['barbarian', 'archer', 'giant']) await tid(page, `slot-indiv-${f}`).waitFor();
    assert.equal(await page.locator('[data-testid="slot-indiv-magic"]').count(), 0, '個体の いない 系統には ボタンが ない');
    await tid(page, 'slot-indiv-barbarian').dispatchEvent('click');
    await tid(page, 'indiv-picker').waitFor();
    assert.equal(await page.locator('[data-testid^="indiv-pick-"]:not([data-testid="indiv-pick-none"])').count(), 2, '近接の 個体 2匹だけ');
    await uiRules(page, `${tag} 個体の えらび`);
    await shot('picker');
    await tid(page, 'indiv-pick-1').dispatchEvent('click');
    assert.equal((await saved(page)).k.barbarian, 1, '近接は 個体 1 を えらんだ');
    assert.match(await text(page, 'slot-indiv-barbarian'), /Lv4/);
    await uiRules(page, `${tag} 出撃メンバー`);
    await shot('formation');
  });

  await step(`[${tag}] 作戦説明に「救出の チャンス 30％」→ 1問 ノーミス → 勝つ → 救出（天井）`, async () => {
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'sortie-go').dispatchEvent('click');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'rescue-chance'), /救出の チャンス 30％（この たたかいで かならず！）/);
    await shot('briefing');
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(500);
    await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
    await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
    // 1問を まちがえずに とく：えらぶ形（choice）の 問題が 出るまで「べつの もんだい」で 入れかえる（まちがいには ならない）
    let solved = false;
    for (let k = 0; k < 25 && !solved; k++) {
      await page.waitForSelector('[data-testid="problem"][data-steps]', { timeout: 8000 });
      const steps = JSON.parse(await page.getAttribute('[data-testid="problem"][data-steps]', 'data-steps'));
      if (steps.every((st) => st.kind === 'choice')) {
        // 入れかえた直後は 押しても 受けつけないことがある：「戦場へもどる」が 出るまで 正しい 答えを 押しなおす（正解の 押しなおしは まちがいに ならない）
        for (let t = 0; t < 6 && !(await page.getByText('戦場へもどる').count()); t++) {
          const cur = JSON.parse(await page.getAttribute('[data-testid="problem"][data-steps]', 'data-steps').catch(() => '[]'));
          if (!cur.every((st) => st.kind === 'choice') || !cur.length) break;
          for (const st of cur) { await tid(page, `choice-${st.correct}`).first().click({ force: true }).catch(() => {}); await sleep(700); }
          await sleep(800);
        }
        solved = (await page.getByText('戦場へもどる').count()) > 0;
      } else {
        await page.getByText('べつの もんだい').first().click({ force: true });
        await sleep(500);
      }
    }
    assert.ok(solved, '1問 とけた');
    if (process.env.DBG) console.log('DBG overlay', (await page.locator('[data-testid="quiz-overlay"]').innerText().catch(() => 'none')).slice(0, 300));
    await sleep(1500);
    if (await page.getByText('戦場へもどる').count()) await page.getByText('戦場へもどる').first().click({ force: true });
    await sleep(600);
    await page.evaluate(() => window.__cwEndBattle?.(true));
    await tid(page, 'rescue-got').waitFor({ timeout: 15000 });
    assert.equal(await tid(page, 'rescue-got').getAttribute('data-kind'), 'joined');
    const s = await saved(page);
    assert.equal(s.l.length, 5, '個体が 1匹 ふえた');
    assert.equal(s.m, 0, '天井の かぞえは 0 に もどる');
    await uiRules(page, `${tag} 結果`);
    await shot('result');
  });

  await step(`[${tag}] ネコ部隊の「個体」タブ：ならびかえ・クセの 説明・にがす（かくにん）・確率の 表`, async () => {
    await ctx?.close();
    ({ ctx, page } = await newPage(opts));
    await seed(page, SEED_INDIV);
    await (await hubTid(page, 'hub-army')).dispatchEvent('click');
    await tid(page, 'army-screen').waitFor();
    await page.locator('[data-tab="individual"]').dispatchEvent('click');
    await tid(page, 'indiv-tab').waitFor();
    assert.equal((await text(page, 'indiv-count')).trim(), '4/30');
    assert.match(await text(page, 'indiv-chance'), /30％/);
    await tid(page, 'indiv-odds').first().waitFor({ state: 'attached' });
    for (const sort of ['lv', 'family', 'new']) { await page.locator(`[data-sort="${sort}"]`).dispatchEvent('click'); await sleep(200); }
    await page.locator('[data-sort="lv"]').dispatchEvent('click');
    await sleep(200);
    const first = await page.locator('[data-testid="indiv-list"] > *').first().getAttribute('data-testid');
    assert.equal(first, 'indiv-1', 'クセの Lv の たかい じゅんで Lv4 が いちばん うえ');
    await uiRules(page, `${tag} 個体タブ`);
    await shot('tab');
    await tid(page, 'indiv-1').dispatchEvent('click');
    await tid(page, 'indiv-detail').waitFor();
    assert.match(await text(page, 'indiv-detail'), /Lv4|Lv 4/);
    assert.match(await text(page, 'indiv-detail'), /[%％]/, 'クセの 効きめの 数が 出る');
    await uiRules(page, `${tag} 個体の くわしく`);
    await shot('detail');
    await tid(page, 'indiv-close').dispatchEvent('click');
    await tid(page, 'indiv-3').dispatchEvent('click');
    await tid(page, 'indiv-release').dispatchEvent('click');
    await page.getByRole('button', { name: 'にがす', exact: true }).last().dispatchEvent('click');
    await sleep(400);
    assert.equal((await text(page, 'indiv-count')).trim(), '3/30');
    assert.equal((await saved(page)).l.length, 3);
    // ずかん「クセの 記録」
    await page.getByTestId('title-back').first().dispatchEvent('click');
    await (await hubTid(page, 'hub-collection')).dispatchEvent('click');
    await tid(page, 'collection-screen').waitFor();
    await page.locator('[data-tab="dex"]').dispatchEvent('click');
    await page.locator('[data-sub="quirks"]').dispatchEvent('click');
    await tid(page, 'quirk-record').waitFor();
    assert.match(await text(page, 'quirk-record-count'), /2\/24/);
    assert.equal(await tid(page, 'quirk-claw-4').getAttribute('data-have').catch(() => null) !== null, true);
    await uiRules(page, `${tag} クセの 記録`);
    await shot('record');
  });

  await step(`[${tag}] 30匹 いっぱいで 救出 → にがす／入れかえる（ばつなし）`, async () => {
    await ctx?.close();
    ({ ctx, page } = await newPage(opts));
    const full = { l: Array.from({ length: 30 }, (_, i) => [i + 1, i % 8, (i % 6) + 1, (i % 4) + 1, i % 15, 2]), n: 32, m: 0, p: [31, 3, 4, 4, 0, 5], k: {}, s: Array.from({ length: 24 }, () => 0) };
    await seed(page, full);
    await (await hubTid(page, 'hub-army')).dispatchEvent('click');
    await tid(page, 'army-screen').waitFor();
    await page.locator('[data-tab="individual"]').dispatchEvent('click');
    await tid(page, 'indiv-pending').waitFor();
    assert.equal((await text(page, 'indiv-count')).trim(), '30/30');
    await uiRules(page, `${tag} いっぱい`);
    await shot('full');
    await tid(page, 'indiv-5').dispatchEvent('click');
    await tid(page, 'indiv-swap').dispatchEvent('click');
    await page.getByRole('button', { name: '入れかえる', exact: true }).last().dispatchEvent('click');
    await sleep(400);
    let st = await saved(page);
    assert.equal(st.p, null, 'まよい中が なくなった');
    assert.equal(st.l.length, 30);
    assert.ok(st.l.some((r) => r[0] === 31) && !st.l.some((r) => r[0] === 5), '5番と 31番が 入れかわった');
    // もう1回：にがす
    await page.evaluate(() => { const k = 'catwars-individuals-v1'; const j = JSON.parse(localStorage.getItem(k)); j.state.p = [33, 2, 3, 2, 1, 5]; localStorage.setItem(k, JSON.stringify(j)); });
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'hub-army')).dispatchEvent('click');
    await page.locator('[data-tab="individual"]').dispatchEvent('click');
    await tid(page, 'indiv-pending-release').dispatchEvent('click');
    await sleep(300);
    st = await saved(page);
    assert.equal(st.p, null);
    assert.equal(st.l.length, 30);
    assert.equal(page.errors.length, 0, `ページの エラー ${page.errors.join(' / ')}`);
  });

  await ctx?.close();
}
const allowed = new Set(['portal_app_config', 'trial_apps', 'sanmon_modes', 'other', 'app_open_for', 'my_closed_apps', 'trial_hit']);
const bad = calls.filter((c) => !allowed.has(c));
if (bad.length) { failed++; console.log('FAIL 通信 0件（体験版）', [...new Set(bad)].join(',')); } else console.log('ok   通信は 開け閉めの 読みだけ（個体・救出の 通信 0件）', [...new Set(calls)].join(','));
await browser.close();
process.exit(failed === 0 ? 0 : 1);
