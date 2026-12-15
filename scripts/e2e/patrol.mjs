/**
 * パトロール（わすれかけ 3問の ミニ戦）の 通しの確かめ（2026-12-15 段階5）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで。__cwEndBattle は 開発のときだけ）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4191 --host 127.0.0.1 --strictPort   （4190〜4194）
 *   2. CW_URL=http://127.0.0.1:4191 node scripts/e2e/patrol.mjs        （写真は docs/shots/patrol-*.png）
 *
 * 確かめること（iPad 横・スマホ縦）：
 *   [1] 名乗っている子・わすれかけ 0：「きょうは パトロール なし」・はじめる ボタンが ない・くんれんじょうへ
 *   [2] 名乗っている子・わすれかけ あり：3項目 → 出撃 → のこり 3まい → 1問 ノーミス → 勝つ → ごほうび（きょう 1回）→ もういちど やっても ごほうびなし
 *   [3] 名乗っていない子（体験版）：ひらいている 単元から 3つ・通信は 開け閉めの 読みだけ（記録・わすれかけの 読みなし）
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
const STUDENT = { studentId: 'stu-e2e', joinCode: '4-2', number: 12 };
const DUE_ROWS = [
  { app_id: 'bunsuu4', skill_id: 'hyo-kind', attempts: 8, corrects: 8, perfect_streak: 6, next_due_ts: 1 },
  { app_id: 'bunsuu4', skill_id: 'hyo-unit', attempts: 3, corrects: 2, perfect_streak: 0, next_due_ts: 2 },
  { app_id: 'bunsuu4', skill_id: 'hyo-tape', attempts: 4, corrects: 3, perfect_streak: 1, next_due_ts: 3 },
];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let failN = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}patrol-FAIL-${++failN}.png` }); } catch { /* */ }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = [];
let dueRows = [];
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
    case 'my_skill_state': return json(dueRows);
    case 'sanmon_status': return json({ stamina: 60, earned_today: 0, apps: {}, towns: { fraction: 30, area: 30 } });
    case 'sanmon_spend': return json({ ok: true, stamina: 55 });
    case 'catwars_save_get': return json(null);
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}
const tid = (page, id) => page.getByTestId(id);
const text = (page, id) => tid(page, id).first().innerText();

async function newPage(contextOptions, { named }) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(({ seen, s }) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv }));
      if (s) { localStorage.setItem('lak_student_v1', JSON.stringify(s)); localStorage.setItem('lak_join_choice_v1', 'named'); }
    } catch { /* */ }
  }, { seen: ALL_GUIDES, s: named ? STUDENT : null });
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(named ? BASE : `${BASE}/#trial`);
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


async function skipSortieVideo(page) {
  for (let i = 0; i < 6; i++) {
    if (!(await page.locator('[data-testid="popvideo-sortie"]').count())) return;
    await page.locator('[data-testid="popvideo-skip"]').first().click({ force: true, timeout: 2000 }).catch(() => {});
    await sleep(300);
  }
}

/** パトロール画面 → はじめる → 出撃 → 作戦かいし → 1問 ノーミス → 勝つ → 結果 */
async function fightPatrol(page, shot) {
  await (await hubTid(page, 'patrol-card')).dispatchEvent('click');
  await tid(page, 'patrol-screen').waitFor({ timeout: 10000 });
  await tid(page, 'patrol-plan').waitFor({ timeout: 10000 });
  if (shot) await shot('plan');
  await tid(page, 'patrol-start').dispatchEvent('click');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').dispatchEvent('click');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await tid(page, 'sortie-go').dispatchEvent('click');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
  assert.match(await tid(page, 'briefing').innerText(), /パトロール/);
  if (shot) await shot('briefing');
  await page.getByRole('button', { name: /作戦かいし|はじめる|スタート/ }).first().dispatchEvent('click');
  await skipSortieVideo(page);
  await tid(page, 'battle-hotbar').waitFor();
  await sleep(500);
  assert.match(await text(page, 'cards-left'), /のこり 3 まい/, '問題カードは 3まい');
  await solveOne(page);
  assert.match(await text(page, 'cards-left'), /のこり 2 まい/, '1まい つかうと のこり 2');
  if (shot) await shot('battle');
  await page.evaluate(() => window.__cwEndBattle?.(true));
  await tid(page, 'patrol-result-note').waitFor({ timeout: 15000 });
}
const lootOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('catwars-patrol-v1') ?? 'null')?.state ?? null);

for (const [tag, opts] of [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  if (process.env.TAGS && !process.env.TAGS.split(',').includes(tag)) continue;
  const shot = (name) => curPage.screenshot({ path: `${SHOTS}patrol-${tag}-${name}.png` });
  let ctx; let page;
  await step(`[${tag}] 名乗っている子・わすれかけ 0：「きょうは パトロール なし」・戦えない`, async () => {
    calls = []; dueRows = [];
    ({ ctx, page } = await newPage(opts, { named: true }));
    await uiRules(page, `${tag} ホーム（パトロールの カード）`);
    assert.equal(await (await hubTid(page, 'patrol-card')).count(), 1, 'ホームに パトロールの カード');
    await (await hubTid(page, 'patrol-card')).dispatchEvent('click');
    await tid(page, 'patrol-screen').waitFor();
    await tid(page, 'patrol-none').waitFor({ timeout: 10000 });
    assert.equal(await tid(page, 'patrol-none').getAttribute('data-reason'), 'none');
    assert.match(await tid(page, 'patrol-none').innerText(), /きょうは パトロール なし/);
    assert.equal(await page.locator('[data-testid="patrol-start"]').count(), 0, '戦う ボタンが ない');
    assert.equal(await page.locator('[data-testid="patrol-to-dojo"]').count(), 1, 'くんれんじょうへ');
    await uiRules(page, `${tag} パトロール なし`);
    await shot('none');
    await ctx.close();
  });

  await step(`[${tag}] 名乗っている子・わすれかけ あり：3項目 → のこり 3まい → 勝つ → ごほうび → もういちど は なし`, async () => {
    calls = []; dueRows = DUE_ROWS;
    ({ ctx, page } = await newPage(opts, { named: true }));
    await fightPatrol(page, shot);
    assert.equal(await page.locator('[data-testid="patrol-rewarded"]').count(), 1, 'きょうの ごほうびが 出る');
    let s = await lootOf(page);
    assert.ok(s.l > 0, '日づけが のこる'); const lastL = s.l;
    await uiRules(page, `${tag} パトロール 結果`);
    await shot('result');
    // 同じ日に もういちど（きょう といた「わすれかけ」の 覚えは けして、解ける 項目を のこす）
    await page.evaluate(() => localStorage.removeItem('catwars-today-v1'));
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await fightPatrol(page, null);
    assert.equal(await page.locator('[data-testid="patrol-rewarded"]').count(), 0, '2回目は ごほうびが 出ない');
    s = await lootOf(page);
    assert.equal(s.l, lastL, '日づけは そのまま');
    assert.equal(page.errors.length, 0, `ページの エラー ${page.errors.join(' / ')}`);
    await sleep(1500); // 名乗っている子の セーブ送信が 終わるのを 待つ（つぎの 体験版の 数に まざらない）
    await ctx.close();
    await sleep(500);
  });

  await step(`[${tag}] 名乗っていない子（体験版）：ひらいている 単元から 3つ・通信は 読みだけ`, async () => {
    calls = []; dueRows = DUE_ROWS;
    ({ ctx, page } = await newPage(opts, { named: false }));
    calls = [];
    await (await hubTid(page, 'patrol-card')).dispatchEvent('click');
    await tid(page, 'patrol-screen').waitFor();
    await tid(page, 'patrol-plan').waitFor({ timeout: 10000 });
    assert.equal(await tid(page, 'patrol-plan').getAttribute('data-source'), 'units');
    assert.equal(await page.locator('[data-testid="patrol-item"]').count(), 3, '3つの 単元');
    await uiRules(page, `${tag} パトロール（体験）`);
    await shot('trial');
    // 日づけで かわる 単元だと 解答画面が 一定でないので、まちがえた 項目（ふくしゅう）を 入れて 分数に しぼる
    await page.evaluate(() => localStorage.setItem('catwars-review', JSON.stringify({ state: { misses: [{ unitKey: 'fraction', skillId: 'hyo-kind', n: 1 }, { unitKey: 'fraction', skillId: 'hyo-unit', n: 1 }, { unitKey: 'fraction', skillId: 'hyo-tape', n: 1 }] }, version: 0 })));
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await (await hubTid(page, 'patrol-card')).dispatchEvent('click');
    await tid(page, 'patrol-plan').waitFor({ timeout: 10000 });
    assert.equal(await tid(page, 'patrol-plan').getAttribute('data-source'), 'review', 'まちがえた 項目を まわる');
    await page.getByRole('button', { name: /もどる|ホーム/ }).first().dispatchEvent('click').catch(() => {});
    await page.reload();
    await tid(page, 'home').waitFor({ timeout: 20000 });
    await fightPatrol(page, null);
    assert.equal(page.errors.length, 0, `ページの エラー ${page.errors.join(' / ')}`);
    const allowed = new Set(['portal_app_config', 'trial_apps', 'sanmon_modes', 'other', 'app_open_for', 'my_closed_apps', 'trial_hit']);
    const bad = calls.filter((c) => !allowed.has(c));
    assert.equal(bad.length, 0, `体験版の 通信は 開け閉めの 読みだけ（${[...new Set(bad)].join(',')}）`);
    await ctx.close();
  });
}
await browser.close();
process.exit(failed === 0 ? 0 : 1);
