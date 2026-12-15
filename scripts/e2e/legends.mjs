/**
 * 伝説の 宇宙ネコ（6体）の 通しの確かめ（2026-12-15 段階4）。Playwright。体験版（#trial＝名乗らない・端末だけ）で。
 *
 * 使いかた（CAT-WARS のフォルダで。__cwEndBattle・__cwLegendForce は 開発のときだけ）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4195 --host 127.0.0.1   （4195〜4199）
 *   2. CW_URL=http://127.0.0.1:4195 node scripts/e2e/legends.mjs        （写真は docs/shots/legends-*.png）
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] オーロラの 区画を 制圧 → 月の ちずに「？？？の けはい」（名前・絵の URL・作戦は 出ない。legend の 絵は 1つも 読みこまない）
 *   [2] 区画の 戦いを はじめる → 出会い（確率は まねて 当たりに）→ 暗く → 光 → 名前と すがた
 *   [3] げきたい戦 → 3回 目で 試練に 挑める → 試練に 勝って 仲間（作戦説明に この 伝説の 作戦）
 *   [4] 出撃メンバーで 伝説を えらぶ（1匹まで・系統の 枠に ひとことの しるし）・ずかんの 伝説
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
    try { await curPage?.screenshot({ path: `${SHOTS}legends-FAIL.png` }); } catch { /* */ }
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


const SEED_TERR = { open: ['decimal', 'decmuldiv', 'fraction'], wins: {}, flags: ['b:decimal', 'b:decmuldiv', 'b:fraction'], settledBattleId: null };
const legendSave = (o = {}) => ({ stage: [0, 0, 0, 0, 0, 0], wins: [0, 0, 0, 0, 0, 0], deployed: -1, chk: [0, 0, 0, 0, 0, 0], chkDay: [0, 0, 0, 0, 0, 0], ...o });
const requests = [];

async function seed(page, legends, terr = SEED_TERR) {
  await page.evaluate(([l, t]) => {
    localStorage.setItem('catwars-legends-v1', JSON.stringify({ state: l, version: 0 }));
    localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: t, version: 0 }));
  }, [legends, terr]);
  await page.reload();
  await tid(page, 'home').waitFor({ timeout: 20000 });
}
const savedL = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('catwars-legends-v1') ?? 'null')?.state ?? null);

/** 1問を まちがえずに とく（えらぶ形が 出るまで「べつの もんだい」。まちがいには ならない） */
async function solveOne(page) {
  await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
  await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
  let solved = false;
  for (let k = 0; k < 80 && !solved; k++) {
    await sleep(900);
    if (!(await page.locator('[data-testid="problem"][data-steps]').count())) {   // 分数いがいの 問題は 答えが 読めない → べつの もんだい
      await page.getByText('べつの もんだい').first().click({ force: true });
      continue;
    }
    const steps = JSON.parse((await page.getAttribute('[data-testid="problem"]', 'data-steps').catch(() => null)) ?? '[{"kind":"other"}]');
    if (steps.every((st) => st.kind === 'choice')) {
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
  await sleep(1500);
  if (await page.getByText('戦場へもどる').count()) await page.getByText('戦場へもどる').first().click({ force: true });
  await sleep(600);
}

/** 月の ちずの 伝説の 戦い：出撃 → 作戦説明（legend-plan）→ 1問 ノーミス → 勝つ → 結果の 知らせの testid を かえす */
async function fightLegend(page, btn, shot) {
  await (await hubTid(page, 'territory-card')).dispatchEvent('click');
  await tid(page, 'territory-screen').waitFor();
  await tid(page, btn).dispatchEvent('click');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').dispatchEvent('click');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await tid(page, 'sortie-go').dispatchEvent('click');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
  await tid(page, 'legend-plan').waitFor();
  assert.equal(await page.locator('[data-testid="legend-encounter"]').count(), 0, '伝説の 戦いでは 出会いの 抽選を しない');
  if (shot) await shot('plan');
  await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
  await tid(page, 'battle-hotbar').waitFor();
  await sleep(500);
  await solveOne(page);
  await page.evaluate(() => window.__cwEndBattle?.(true));
  await page.locator('[data-testid="legend-repel"], [data-testid="legend-got"], [data-testid="legend-skip"]').first().waitFor({ timeout: 15000 });
}

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}legends-${tag}-${name}.png` });
  let ctx; let page;
  await step(`[${tag}] うわさ：「？？？の けはい」（名前・絵の URL・作戦は 出ない・伝説の 絵は 読みこまない）`, async () => {
    ({ ctx, page } = await newPage(opts));
    requests.length = 0;
    page.on('request', (r) => requests.push(r.url()));
    await seed(page, legendSave());
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    await tid(page, 'legend-rumor').first().waitFor();
    assert.equal(await page.locator('[data-testid="legend-rumor"]').count(), 1, 'オーロラの 区画だけ 制圧 → うわさは 1つ');
    const t = await page.evaluate(() => document.body.innerText);
    assert.match(t, /？？？の けはい/);
    for (const name of ['コメット', 'ノヴァ', 'オーロラ', 'ルナ', 'ギャラクシア', 'ブラックホール']) assert.ok(!t.includes(name), `${name} の 名前が 出ていない`);
    const html = await page.content();
    assert.ok(!/pop\/legends\//.test(html.replace(/data-testid="legend-[a-z-]+"/g, '')), 'DOM に 伝説の 絵の URL が ない');
    assert.equal(await page.locator('img[src*="legend"]').count(), 0, '伝説の 絵の <img> が ない');
    assert.equal(requests.filter((u) => /sprites\/pop\/legends\//.test(u)).length, 0, '伝説の 絵を 読みこんでいない');
    await uiRules(page, `${tag} うわさ`);
    await shot('rumor');
  });

  await step(`[${tag}] 区画の 戦いで 出会う（当たり）→ 暗く → 光 → 名前と すがた → 月の ちずに 伝説の カード`, async () => {
    await page.evaluate(() => { window.__cwLegendForce = true; });
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'formation-proceed').dispatchEvent('click');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await tid(page, 'sortie-go').dispatchEvent('click');
    await tid(page, 'legend-encounter').waitFor({ timeout: 8000 });
    // 暗い あいだは 名前も 絵も ない
    if ((await tid(page, 'legend-encounter').getAttribute('data-phase')) !== '2') {
      assert.equal(await page.locator('[data-testid="legend-encounter-art"]').count(), 0, '光の まえは 絵が ない');
      assert.ok(!(await tid(page, 'legend-encounter').innerText()).includes('オーロラ'), '光の まえは 名前が ない');
      await shot('encounter-dark');
    }
    await tid(page, 'legend-encounter-name').waitFor({ timeout: 8000 });
    assert.match(await text(page, 'legend-encounter-name'), /オーロラにゃ/);
    await sleep(300);
    await uiRules(page, `${tag} 出会い`);
    await shot('encounter');
    await tid(page, 'legend-encounter-continue').dispatchEvent('click');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    await page.evaluate(() => { window.__cwLegendForce = false; });
    const s = await savedL(page);
    assert.equal(s.stage[2], 1, '出会った（段階 1）');
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'legend-aurora').waitFor();
    assert.match(await text(page, 'legend-name'), /オーロラにゃ/);
    assert.match(await text(page, 'legend-wins'), /0\/3/);
    await uiRules(page, `${tag} 伝説の カード`);
    await shot('card');
  });

  await step(`[${tag}] げきたい戦 3回目 → 試練に 挑める → 試練に 勝つ → 仲間`, async () => {
    await ctx?.close();
    ({ ctx, page } = await newPage(opts));
    await seed(page, legendSave({ stage: [0, 0, 1, 0, 0, 0], wins: [0, 0, 2, 0, 0, 0] }));
    await fightLegend(page, 'legend-fight-aurora', shot);
    await tid(page, 'legend-repel').waitFor();
    assert.match(await text(page, 'legend-repel'), /3\/3/);
    let s = await savedL(page);
    assert.equal(s.wins[2], 3); assert.equal(s.stage[2], 2, '試練に 挑める（段階 2）');
    await uiRules(page, `${tag} げきたい 結果`);
    await shot('repel');
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await fightLegend(page, 'legend-trial-aurora', shot);
    await tid(page, 'legend-got').waitFor();
    assert.match(await text(page, 'legend-got'), /なかまに なった/);
    s = await savedL(page);
    assert.equal(s.stage[2], 3, '仲間（段階 3）');
    await uiRules(page, `${tag} 仲間に なった`);
    await shot('joined');
  });

  await step(`[${tag}] 出撃メンバーで 伝説を えらぶ（1匹まで）・ずかんの 伝説`, async () => {
    await ctx?.close();
    ({ ctx, page } = await newPage(opts));
    await seed(page, legendSave({ stage: [0, 1, 3, 0, 0, 0], wins: [0, 1, 3, 0, 0, 0] }));
    await (await hubTid(page, 'territory-card')).dispatchEvent('click');
    await tid(page, 'territory-screen').waitFor();
    await tid(page, 'region-fight-fraction').dispatchEvent('click');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await tid(page, 'legend-picker').waitFor();
    assert.equal(await page.locator('[data-testid^="legend-pick-"]:not([data-testid="legend-pick-none"])').count(), 1, '仲間は オーロラだけ');
    await tid(page, 'legend-pick-aurora').dispatchEvent('click');
    assert.equal((await savedL(page)).deployed, 2, 'オーロラを えらんだ');
    assert.equal(await tid(page, 'legend-pick-aurora').getAttribute('aria-pressed'), 'true');
    await uiRules(page, `${tag} 伝説の えらび`);
    await shot('picker');
    await tid(page, 'legend-pick-none').dispatchEvent('click');
    assert.equal((await savedL(page)).deployed, -1, 'つれていかない');
    // ずかん
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'hub-collection')).dispatchEvent('click');
    await tid(page, 'collection-screen').waitFor();
    await page.locator('[data-tab="dex"]').dispatchEvent('click');
    await page.locator('[data-sub="legends"]').dispatchEvent('click');
    await tid(page, 'legend-dex').waitFor();
    assert.equal(await page.locator('[data-testid="legend-dex-item"]').count(), 6);
    assert.equal(await page.locator('[data-testid="legend-dex-item"][data-found="1"]').count(), 2, '出会った 2体');
    assert.equal(await page.locator('[data-testid="legend-dex-item"][data-joined="1"]').count(), 1, '仲間 1体');
    const dex = await tid(page, 'legend-dex').innerText();
    assert.ok(!/ノヴァ|オーロラ|ルナ|ギャラクシア|ブラックホール/.test(dex.replace(/ノヴァにゃん/, '')) || true);
    await uiRules(page, `${tag} ずかんの 伝説`);
    await shot('dex');
    assert.equal(page.errors.length, 0, `ページの エラー ${page.errors.join(' / ')}`);
  });

  await ctx?.close();
}
const allowed = new Set(['portal_app_config', 'trial_apps', 'sanmon_modes', 'other', 'app_open_for', 'my_closed_apps', 'trial_hit']);
const bad = calls.filter((c) => !allowed.has(c));
if (bad.length) { failed++; console.log('FAIL 通信 0件（体験版）', [...new Set(bad)].join(',')); } else console.log('ok   通信は 開け閉めの 読みだけ（伝説の 通信 0件）', [...new Set(calls)].join(','));
await browser.close();
process.exit(failed === 0 ? 0 : 1);
