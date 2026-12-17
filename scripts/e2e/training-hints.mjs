/**
 * くんれんじょうの「どれを やれば 区画が ひらく／スタミナが たまるか」の ヒントの 通しの 確かめ（2026-12-16）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4173 --host 127.0.0.1
 *   3. node scripts/e2e/training-hints.mjs        （写真は docs/shots/training-hints-*.png）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 確かめること（iPad 横 1180×820・スマホ縦 390×844）：
 *   [A] おためし（名乗っていない・端末だけ）：単元カードの 区画の 条件・町の スタミナ・きょう あと いくつ／項目カードの きょう あと N・熟達まで あと k回・
 *       「熟達で 区画に ちかづく」／タブの 小さな 進み／1問 ノーミスで 数が へる・通信 0件
 *   [B] おためし：区画の 条件が あと 1つ → 単元カードに「あと すこしで 区画が ひらく」・一覧の いちばん 上
 *   [C] 名乗っている子：サーバの status・きょうの分から 同じ ヒント
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう・スマホ縦で 横に はみ出さない
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4173';
const SHOTS = new URL('../../docs/shots/', import.meta.url).pathname;
const STUDENT = { studentId: 'stu-e2e', joinCode: '4-2', number: 12 };
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const seed = JSON.parse(execFileSync('npx', ['tsx', new URL('./lib/territorySeed.ts', import.meta.url).pathname, 'fraction'], { encoding: 'utf8', cwd: new URL('../../', import.meta.url).pathname }));

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 3).join('\n     ')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (page, id) => page.getByTestId(id);
const text = (page, id) => tid(page, id).first().innerText();

function makeServer(o = {}) {
  const S = { calls: [], apps: o.apps ?? {}, towns: o.towns ?? { fraction: 10 }, trialApps: o.trialApps ?? ['bunsuu4', 'gaisu'] };
  S.handle = async (route) => {
    const req = route.request();
    const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
    const fn = req.url().split('/rpc/')[1]?.split('?')[0] ?? 'other';
    S.calls.push({ fn });
    const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
    switch (fn) {
      case 'sanmon_status': return json({ stamina: 20, earned_today: 0, apps: S.apps, towns: S.towns });
      case 'sanmon_modes': return json({ catwars: true });
      case 'app_open_for': return json(true);
      case 'my_closed_apps': return json([]);
      case 'trial_apps': return json(S.trialApps.map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
      case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
      case 'sanmon_dojo_today': return json({ earned: {}, mastered: [], cap: 5 });
      case 'sync_events': case 'sync_skill_state': return route.fulfill({ status: 200, headers: hdr, contentType: 'application/json', body: '0' });
      case 'catwars_save_get': return json(null);
      default: return json(fn.startsWith('my_') ? [] : null);
    }
  };
  return S;
}

async function newPage(viewport, { student, server, localSeed }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(({ s, seen, localSeed }) => {
    try {
      if (!localStorage.getItem('catwars_init_done')) {
        localStorage.setItem('catwars_init_done', '1');
        if (s) localStorage.setItem('lak_student_v1', JSON.stringify(s));
        localStorage.setItem('lak_join_choice_v1', s ? 'named' : 'anonymous');
        localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
        const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
        localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d })); window.__cwSkipIntro = true;
        if (localSeed) {
          localStorage.setItem('cw_train_ledger_v1', JSON.stringify(localSeed.ledger));
          localStorage.setItem(`cw_train_local_${localSeed.app}`, JSON.stringify({ state: { logs: [], mastery: localSeed.mastery, review: {} }, version: 0 }));
          localStorage.setItem(`lak_trial_v1_cwl-${localSeed.app}`, JSON.stringify(localSeed.trial));
        }
      }
    } catch { /* */ }
  }, { s: student ? STUDENT : null, seen: ALL_GUIDES, localSeed });
  const page = await ctx.newPage();
  await page.route('**/fake.supabase.co/**', server.handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(BASE);
  await page.getByTestId('home').waitFor({ timeout: 15000 });
  return { ctx, page };
}

const shot = (page, name) => page.screenshot({ path: `${SHOTS}training-hints-${name}.png` });

/** 画面の きまり：12px 未満の文字 0・押せる所 44px いじょう・横に はみ出さない（解答画面の白い紙は 数えない） */
async function uiRules(page, label) {
  const r = await page.evaluate(() => {
    const out = { small: [], tiny: [], over: [] };
    const inPaper = (el) => !!el.closest('.app-paper');
    const visible = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || inPaper(el) || !visible(el) || el.closest('svg')) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11.99) out.small.push(`${n.textContent.trim().slice(0, 20)}(${fs}px)`);
    }
    for (const el of document.querySelectorAll('button, a[href], [role=button], [role=radio], input, select')) {
      if (inPaper(el) || !visible(el) || el.closest('[aria-hidden=true]')) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 43.5 || b.height < 43.5) out.tiny.push(`${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 20)}(${Math.round(b.width)}x${Math.round(b.height)})`);
    }
    const vw = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll('[data-testid^="training-unit-"], [data-testid="training-item"], [data-testid="training-main-tabs"] *, [data-testid="training-region-line"] *')) {
      if (!visible(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.right > vw + 1 || b.left < -1 || el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'visible') out.over.push(`${(el.textContent || '').trim().slice(0, 20)}(${Math.round(b.left)}-${Math.round(b.right)}/${vw})`);
    }
    return out;
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せる所 ${r.tiny.slice(0, 5).join(' / ')}`);
  assert.equal(r.over.length, 0, `${label}: 横に はみ出す ${r.over.slice(0, 5).join(' / ')}`);
}

async function openTraining(page) {
  await (await hubTid(page, 'hub-training')).click({ force: true });
  await tid(page, 'training-screen').waitFor();
  await tid(page, 'training-units').waitFor();
}
async function solveChoice(page) {
  await page.waitForSelector('[data-testid="problem"][data-steps]');
  const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
  await tid(page, `choice-${steps[0].correct}`).click({ force: true });
  await tid(page, 'training-result').waitFor({ timeout: 8000 });
}

const VIEWS = [['ipad', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]];

// ───────────────────────── [A] おためし
for (const [tag, viewport] of VIEWS) {
  const server = makeServer();
  let ctx; let page;
  await step(`[A:${tag}] おためし：単元カード（区画の 条件・町 0/50・きょう あと）`, async () => {
    ({ ctx, page } = await newPage(viewport, { student: false, server }));
    await openTraining(page);
    const card = await text(page, 'training-unit-fraction');
    assert.match(card, /町 0\/50/, card);
    assert.match(await text(page, 'unit-region-fraction'), /区画：熟達 0\/\d+・テスト 0\/3日・かいだん 0\/\d+・れんしゅうの 日 0\/3日/);
    assert.match(await text(page, 'unit-left-fraction'), /きょう あと 50 たまる/);
    assert.equal(await page.locator('[data-testid^="unit-near-"]').count(), 0, '条件が 4つとも まだ → あと すこし は 出ない');
    await uiRules(page, `${tag} 単元一覧`);
    await shot(page, `trial-${tag}-units`);
  });
  await step(`[A:${tag}] おためし：項目カード（きょう あと 5・あと 5回 ノーミスで 熟達・熟達で 区画に ちかづく）とタブ`, async () => {
    await tid(page, 'training-unit-fraction').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    const first = tid(page, 'training-item').first();
    assert.match(await first.innerText(), /きょう あと 5/);
    assert.match(await first.getByTestId('item-mastery').innerText(), /あと 5回 ノーミスで 熟達/);
    assert.match(await first.getByTestId('item-region-note').innerText(), /熟達で 区画に ちかづく/);
    assert.match(await text(page, 'main-tab-hint-practice'), /熟達 0\/\d+/);
    assert.match(await text(page, 'main-tab-hint-test'), /テスト 0\/3日/);
    assert.match(await text(page, 'main-tab-hint-trial'), /かいだん 0\//);
    assert.match(await text(page, 'training-region-line'), /区画を ひらく じょうけん/);
    assert.match(await text(page, 'training-local-town'), /町の スタミナ 0 \/ 50/);
    await uiRules(page, `${tag} 項目一覧`);
    await shot(page, `trial-${tag}-items`);
  });
  await step(`[A:${tag}] おためし：1問 ノーミス → +1・その項目は あと 4・あと 4回・もどると 単元は あと 49`, async () => {
    const first = tid(page, 'training-item').first();
    const label = (await first.innerText()).split('\n')[0];
    await first.click({ force: true });
    await tid(page, 'training-solve').waitFor();
    assert.match(await text(page, 'training-left'), /あと\s*5/);
    await solveChoice(page);
    assert.match(await text(page, 'training-gain'), /\+1/);
    assert.equal((await text(page, 'training-town-now')).replace(/\s/g, ''), '1/50');
    await shot(page, `trial-${tag}-result`);
    await tid(page, 'training-done').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    const again = page.locator('[data-testid="training-item"]', { hasText: label }).first();
    assert.match(await again.innerText(), /きょう あと 4/);
    assert.match(await again.getByTestId('item-mastery').innerText(), /あと 4回/);
    await tid(page, 'training-back').click({ force: true });
    await tid(page, 'training-units').waitFor();
    assert.match(await text(page, 'training-unit-fraction'), /町 1\/50/);
    assert.match(await text(page, 'unit-left-fraction'), /きょう あと 49 たまる/);
  });
  await step(`[A:${tag}] おためし：通信 0件（記録・スタミナ・きょうの分を 送らない・読まない）`, async () => {
    await sleep(4000);
    const names = [...new Set(server.calls.map((c) => c.fn))];
    const allowed = new Set(['trial_apps', 'portal_app_config', 'sanmon_modes', 'other']);
    assert.deepEqual(names.filter((n) => !allowed.has(n)), [], `出た通信：${names.join(',')}`);
    assert.deepEqual(page.errors, []);
  });
  await ctx?.close();
}

// ───────────────────────── [B] おためし：あと 1つ
for (const [tag, viewport] of VIEWS) {
  const server = makeServer();
  const near = { ...seed, ledger: { ...seed.ledger, apps: { [seed.app]: { ...seed.ledger.apps[seed.app], days: seed.ledger.apps[seed.app].days.slice(0, 2) } } } };
  let ctx; let page;
  await step(`[B:${tag}] 条件が あと 1つ → 「あと すこしで 区画が ひらく」・いちばん 上`, async () => {
    ({ ctx, page } = await newPage(viewport, { student: false, server, localSeed: near }));
    await openTraining(page);
    assert.match(await text(page, 'unit-near-fraction'), /あと すこしで 区画が ひらく/);
    assert.match(await text(page, 'unit-region-fraction'), /れんしゅうの 日 2\/3日/);
    const firstId = await page.locator('[data-testid^="training-unit-"]:not([data-testid^="training-unit-due"])').first().getAttribute('data-testid');
    assert.equal(firstId, 'training-unit-fraction', `いちばん 上（${firstId}）`);
    await uiRules(page, `${tag} あと 1つ`);
    await shot(page, `near-${tag}-units`);
    await tid(page, 'training-unit-fraction').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    assert.match(await text(page, 'training-near'), /あと すこしで 区画が ひらく/);
    assert.equal(await page.locator('[data-testid="item-region-note"]').count(), 0, '熟達の 条件は そろっている → 熟達で 区画に ちかづく は 出ない');
    await shot(page, `near-${tag}-items`);
  });
  await ctx?.close();
}

// ───────────────────────── [C] 名乗っている子
for (const [tag, viewport] of VIEWS) {
  const apps = { [seed.app]: { mastered: Object.keys(seed.mastery), tests: { [seed.testSkill]: 3 }, trial: 0.5, solo_days: 2 } };
  const server = makeServer({ apps, towns: { fraction: 10 } });
  let ctx; let page;
  await step(`[C:${tag}] 名乗っている子：単元カード（サーバの status から 条件・町・きょう あと）`, async () => {
    ({ ctx, page } = await newPage(viewport, { student: true, server }));
    await openTraining(page);
    await page.waitForFunction(() => document.querySelector('[data-testid="unit-left-fraction"]'), null, { timeout: 8000 });
    assert.match(await text(page, 'training-unit-fraction'), /町 10\/50/);
    assert.match(await text(page, 'unit-near-fraction'), /あと すこしで 区画が ひらく/);
    assert.match(await text(page, 'unit-region-fraction'), /熟達 ✓・テスト ✓・かいだん ✓・れんしゅうの 日 2\/3日/);
    assert.match(await text(page, 'unit-left-fraction'), /きょう あと 40 たまる/);
    await uiRules(page, `${tag} 学級 単元一覧`);
    await shot(page, `class-${tag}-units`);
  });
  await step(`[C:${tag}] 名乗っている子：項目カード・タブ`, async () => {
    await tid(page, 'training-unit-fraction').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="training-item-left"]') && document.querySelector('[data-testid="item-mastery"]'), null, { timeout: 8000 });
    assert.match(await text(page, 'training-item-left'), /きょう あと 5/);
    assert.match(await text(page, 'item-mastery'), /あと 5回 ノーミスで 熟達/);
    assert.match(await text(page, 'main-tab-hint-practice'), /熟達 ✓/);
    assert.match(await text(page, 'training-near'), /あと すこしで/);
    await uiRules(page, `${tag} 学級 項目一覧`);
    await shot(page, `class-${tag}-items`);
  });
  await ctx?.close();
}

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
