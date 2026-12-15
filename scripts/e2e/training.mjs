/**
 * くんれんじょう（訓練場）の通しの確かめ（2026-12-10）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド：開発サーバは StrictMode で kit の記録が残らない）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *      （VITE_E2E=1 は 単元アプリ（分数）が 答えを data-answer／data-steps に出す。本番のビルドには 入れない）
 *   2. npx vite preview --port 4173 --host 127.0.0.1
 *   3. node scripts/e2e/training.mjs        （写真は docs/shots/training-*.jpg）
 * サーバは Playwright の route でまねる（本物のサーバには つながない。fake.supabase.co への通信を 横取りする）。
 * playwright は グローバルにある前提（PW_PATH で差しかえ）。
 *
 * 確かめること：
 *   [1] 学級（iPad 横）：ホームの入口 → 単元 → 項目 → とく。1回目の まちがい → もう1問 ノーミス。
 *       記録が **単元アプリの app_id（bunsuu4）** で 名乗りの子として 送られる（catwars では 送られない）・skill_id は 解答画面の名前
 *       スタミナの表示：「きょう あと」が へる・町のスタミナが ふえる（解いた直後は「さっき」・サーバを 読みなおすと サーバの数）
 *       案内役スケにゃん（はじめて来たとき自動）
 *   [2] 学級（スマホ縦）：同じ流れ・写真
 *   [3] おためし（名乗っていない）：端末だけ。サーバに 記録を 送らない・読まない（通信 0件）。出す単元は 体験に出している単元だけ
 *   [4] デモ：つかえない（鍵つきの入口）
 *   [5] 出題の範囲：先生が 閉じた単元は 出ない・ぜんぶ 閉じても alwaysOpen の 3単元は のこる
 *   [6] スタミナが たりないとき 陣地づくりから くんれんじょうへ → もどる
 *   画面の きまり：12px 未満の文字 0・押せる所 44px いじょう（解答画面の白い紙は 数えない）
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4173';
const SHOTS = new URL('../../docs/shots/', import.meta.url).pathname;
const STUDENT = { studentId: 'stu-e2e', joinCode: '4-2', number: 12 };
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus'];
const ALL_APPS = ['hissan', 'suihei', 'syousu', 'gaisu', 'karakuri', 'menseki4', 'bunsuu4', 'kawari', 'rippoutai', 'bai'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 3).join('\n     ')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** サーバのまね。単元アプリの記録（sync_events）が 来たら、サーバが 数えたことにして スタミナ・きょうの分を ふやす */
function makeServer(o = {}) {
  const S = {
    common: o.common ?? 20, towns: { ...(o.towns ?? { fraction: 10 }) }, earned: {}, closed: o.closed ?? [],
    trialApps: o.trialApps ?? ['bunsuu4', 'gaisu'], calls: [], events: [], skillStates: [], down: false, seenEvents: new Set(),
  };
  const townOf = { bunsuu4: 'fraction' };
  S.handle = async (route) => {
    const req = route.request();
    const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
    const url = req.url();
    const fn = url.split('/rpc/')[1]?.split('?')[0] ?? 'other';
    let body = {};
    try { body = JSON.parse(req.postData() ?? '{}'); } catch { /* */ }
    S.calls.push({ fn, body, at: Date.now() });
    if (S.down) return route.abort('failed');
    const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
    switch (fn) {
      case 'sanmon_status': return json({ stamina: S.common, earned_today: 0, apps: {}, towns: S.towns });
      case 'sanmon_modes': return json({ catwars: true });
      case 'app_open_for': return json(true);   // kit 0.38〜：読めなければ 閉じる（boolean で こたえないと 画面ぜんたいを おおう）
      case 'my_closed_apps': return json(S.closed);
      case 'trial_apps': return json(S.trialApps.map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
      case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
      case 'sanmon_dojo_today': return json({ earned: S.earned, mastered: [], cap: 5 });
      case 'my_skill_state': return json([]);
      case 'sync_events': {
        const evs = body.p_events ?? [];
        S.events.push({ app: body.p_app_id, student: body.p_student_id, events: evs });
        for (const e of evs) {
          // サーバは event_id で 二重を はじく
          const dup = S.seenEvents.has(e.event_id);
          S.seenEvents.add(e.event_id);
          if (!dup && e.correct && !e.abandoned && townOf[body.p_app_id]) {
            S.towns[townOf[body.p_app_id]] = (S.towns[townOf[body.p_app_id]] ?? 0) + 1;
            const k = `${body.p_app_id}|${e.skill_id}`;
            S.earned[k] = (S.earned[k] ?? 0) + 1;
          }
        }
        return route.fulfill({ status: 200, headers: hdr, contentType: 'application/json', body: String(evs.length) });
      }
      case 'sync_skill_state': S.skillStates.push({ app: body.p_app_id, student: body.p_student_id, rows: body.p_rows }); return route.fulfill({ status: 200, headers: hdr, contentType: 'application/json', body: String((body.p_rows ?? []).length) });
      case 'sanmon_spend': return json({ ok: true, stamina: S.common });
      case 'catwars_save_get': return json(null);
      default: return json(fn.startsWith('my_') ? [] : null);
    }
  };
  return S;
}

async function newPage(viewport, { student = true, server, seen = [...ALL_GUIDES, 'training'], demo = false } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(({ s, seen, demo }) => {
    try {
      if (!localStorage.getItem('catwars_init_done')) {
        localStorage.setItem('catwars_init_done', '1');
        if (s) localStorage.setItem('lak_student_v1', JSON.stringify(s));
        localStorage.setItem('lak_join_choice_v1', s ? 'named' : 'anonymous');
        localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv }));
        if (demo) { localStorage.setItem('catwars_demo_v1', '1'); localStorage.setItem('catwars_active_profile', 'demo'); }
      }
    } catch { /* */ }
  }, { s: student ? STUDENT : null, seen, demo });
  const page = await ctx.newPage();
  await page.route('**/fake.supabase.co/**', server.handle);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.errors = errors;
  await page.goto(BASE);
  await page.getByTestId('home').waitFor({ timeout: 15000 });
  return { ctx, page };
}

const shot = (page, name) => page.screenshot({ path: `${SHOTS}training-${name}.jpg`, type: 'jpeg', quality: 78 });
const tid = (page, id) => page.getByTestId(id);
const text = (page, id) => tid(page, id).first().innerText();

/** 画面の きまり：12px 未満の文字 0・押せる所 44px いじょう（解答画面の白い紙は 数えない） */
async function uiRules(page, label) {
  const r = await page.evaluate(() => {
    const out = { small: [], tiny: [] };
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
    return out;
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せる所 ${r.tiny.slice(0, 5).join(' / ')}`);
}

/** 分数の「分母が 同じ 大きさくらべ」（えらぶ問題＝答えが data-steps から 分かる）を ひらく */
async function openChoiceItem(page) {
  await tid(page, 'training-unit-fraction').click({ force: true });
  await tid(page, 'training-item').first().waitFor();
  await page.getByText('分母が 同じ 大きさくらべ', { exact: true }).first().click({ force: true });
  await tid(page, 'training-solve').waitFor();
  await page.waitForSelector('[data-testid="problem"][data-steps]');
}
async function choiceAnswers(page) {
  const steps = JSON.parse(await page.getAttribute('[data-testid="problem"]', 'data-steps'));
  assert.ok(steps.every((s) => s.kind === 'choice'), 'えらぶ問題だけの項目');
  return steps.map((s) => ({ correct: s.correct, n: s.choices.length }));
}
async function solveChoice(page, { miss }) {
  const [a] = await choiceAnswers(page);
  if (miss) {
    const wrong = [...Array(a.n).keys()].find((i) => i !== a.correct);
    await tid(page, `choice-${wrong}`).click({ force: true });
    await sleep(300);
  }
  await tid(page, `choice-${a.correct}`).click({ force: true });
  await tid(page, 'training-result').waitFor({ timeout: 8000 });
}

// ───────────────────────────────────────────── [1][2] 学級
for (const [tag, viewport] of [['ipad', { width: 1024, height: 768 }], ['phone', { width: 390, height: 844 }]]) {
  const server = makeServer();
  let ctx; let page;
  await step(`[${tag}] ホームに「くんれんじょう」の入口（共通スタミナ つき）`, async () => {
    ({ ctx, page } = await newPage(viewport, { server, seen: tag === 'ipad' ? ALL_GUIDES : undefined }));
    const card = (await hubTid(page, 'hub-training'));
    await card.waitFor();
    assert.match(await card.innerText(), /くんれんじょう/);
    assert.match(await card.innerText(), /スタミナが たまる/);
    await page.waitForFunction(() => document.querySelector('[data-testid="hub-training"]')?.innerText.match(/20/), null, { timeout: 8000 });
    await shot(page, `${tag}-home`);
  });
  await step(`[${tag}] 単元の一覧（先生が ひらいた 単元・町のスタミナ）`, async () => {
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-screen').waitFor();
    if (tag === 'ipad') {
      // 案内役スケにゃん：はじめて来たとき 自動で 出る
      const dlg = page.getByRole('dialog');
      await dlg.waitFor({ timeout: 4000 });
      assert.match(await dlg.innerText(), /くんれんじょう/);
      await shot(page, `${tag}-guide`);
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'detached' });
    }
    await tid(page, 'training-units').waitFor();
    assert.equal(await page.locator('[data-testid^="training-unit-"]').count(), 15, '15単元');
    assert.equal((await text(page, 'training-stamina-n')).replace(/\s/g, ''), '20/100');
    assert.match(await text(page, 'training-unit-fraction'), /町 10\/50/);
    await uiRules(page, `${tag} 単元の一覧`);
    await shot(page, `${tag}-units`);
  });
  await step(`[${tag}] 項目の一覧（きょう あと 5）・町のスタミナ`, async () => {
    await tid(page, 'training-unit-fraction').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    assert.equal((await text(page, 'training-stamina-n')).replace(/\s/g, ''), '10/50');
    await page.waitForFunction(() => document.querySelector('[data-testid="training-item-left"]'), null, { timeout: 8000 });
    assert.match(await text(page, 'training-item-left'), /きょう あと 5/);
    await uiRules(page, `${tag} 項目の一覧`);
    await shot(page, `${tag}-items`);
  });
  await step(`[${tag}] とく：1回目は まちがえる → スタミナに ならない・記録は のこる`, async () => {
    await page.getByText('分母が 同じ 大きさくらべ', { exact: true }).first().click({ force: true });
    await tid(page, 'training-solve').waitFor();
    await page.waitForSelector('[data-testid="problem"][data-steps]');
    assert.match(await text(page, 'training-left'), /あと\s*5/);
    await uiRules(page, `${tag} とく`);
    await shot(page, `${tag}-solve`);
    await solveChoice(page, { miss: true });
    assert.match(await text(page, 'training-result'), /さいごまで とけたね/);
    assert.match(await text(page, 'training-gain'), /スタミナに ならない/);
  });
  const before = { town: 10 };
  await step(`[${tag}] もう1問：ノーミス → スタミナ +1（きょう あと 4・町 11）`, async () => {
    await tid(page, 'training-next').click({ force: true });
    await page.waitForSelector('[data-testid="problem"][data-steps]');
    await solveChoice(page, { miss: false });
    assert.match(await text(page, 'training-result'), /ノーミス/);
    assert.match(await text(page, 'training-gain'), /\+1/);
    assert.equal((await text(page, 'training-town-now')).replace(/\s/g, ''), `${before.town + 1}/50`, '解いた直後は「さっき」の分を 足して 見せる');
    await uiRules(page, `${tag} 結果`);
    await shot(page, `${tag}-result`);
  });
  await step(`[${tag}] 記録は 単元アプリの app_id（bunsuu4）・名乗りの子で 送られる（catwars では 送られない）`, async () => {
    await page.waitForFunction(() => true);
    for (let i = 0; i < 30 && server.events.length === 0; i++) await sleep(500);
    await sleep(500);
    assert.ok(server.events.length >= 1, 'sync_events が 送られた');
    assert.ok(server.events.every((e) => e.app === 'bunsuu4'), `app_id は bunsuu4（${[...new Set(server.events.map((e) => e.app))]}）`);
    assert.ok(server.events.every((e) => e.student === STUDENT.studentId), '名乗っている子の id');
    const all = server.events.flatMap((e) => e.events);
    const mine = all.filter((e) => e.skill_id === 'cmp-same');
    assert.ok(mine.length >= 2, `解答画面の skill_id（cmp-same）で 2問ぶん（${mine.length}）`);
    assert.ok(mine.some((e) => e.correct === false && e.mistakes >= 1), '1回目：まちがい あり');
    assert.ok(mine.some((e) => e.correct === true && !e.mistakes), '2回目：ノーミス');
    assert.ok(server.calls.every((c) => (c.body?.p_app_id ?? 'bunsuu4') !== 'catwars' || c.fn === 'sanmon_status'), 'catwars の app_id では 1件も 送らない');
    assert.ok(!server.events.some((e) => e.app === 'catwars'), '戦闘の道（catwars）に 流れていない');
    const st = server.skillStates.at(-1);
    assert.ok(st && st.app === 'bunsuu4' && st.student === STUDENT.studentId, 'skill_state も bunsuu4・名乗りの子');
    const row = st.rows.find((r) => r.skill_id === 'cmp-same');
    assert.ok(row && row.attempts === 2 && row.corrects === 1 && row.perfect_streak === 1, `つづけて正解 1・試行 2（${JSON.stringify(row)}）`);
  });
  await step(`[${tag}] スタミナの数を 読みなおして 見せる（サーバの数・「さっき」から のぞく）`, async () => {
    const before = server.calls.filter((c) => c.fn === 'sanmon_status').length;
    // 解いて 4.5秒＋(記録の送信 3秒) のあと 町のスタミナを 読みなおす。サーバは 11 を 返す
    for (let i = 0; i < 40 && server.calls.filter((c) => c.fn === 'sanmon_status').length === before; i++) await sleep(500);
    assert.ok(server.calls.filter((c) => c.fn === 'sanmon_status').length > before, 'sanmon_status を 読みなおした');
    assert.ok(server.calls.every((c) => c.fn !== 'sanmon_modes' || c.at < Date.now()), '');
    await sleep(600);
    assert.equal((await text(page, 'training-town-now')).replace(/\s/g, ''), '11/50', 'サーバが 11 を返す・「さっき」は のぞく（二重に 足さない）');
    // 戻る
    await tid(page, 'training-done').click({ force: true });
    await tid(page, 'training-item').first().waitFor();
    assert.equal((await text(page, 'training-stamina-n')).replace(/\s/g, ''), '11/50');
    await sleep(500);
    const left = (await tid(page, 'training-item-left').allInnerTexts()).filter((t) => /あと 4/.test(t));
    assert.ok(left.length >= 1, 'この項目は きょう あと 4（5 − 1）');
    assert.ok(page.errors.length === 0, `画面の エラー ${page.errors.join('|')}`);
  });
  await step(`[${tag}] 単元の一覧に もどる／ホームに もどる（共通スタミナ・町）`, async () => {
    await tid(page, 'training-back').click({ force: true });
    await tid(page, 'training-units').waitFor();
    assert.match(await text(page, 'training-unit-fraction'), /町 11\/50/);
    await tid(page, 'training-back').click({ force: true });
    await tid(page, 'home').waitFor();
  });
  await ctx?.close();
}

// ───────────────────────────────────────────── [3] おためし（名乗っていない）
{
  const server = makeServer({ trialApps: ['bunsuu4', 'gaisu'] });
  let ctx; let page;
  await step('[おためし] 端末だけ：出す単元は 体験に出している単元だけ・スタミナは 出ない', async () => {
    ({ ctx, page } = await newPage({ width: 1024, height: 768 }, { student: false, server }));
    await (await hubTid(page, 'hub-training')).waitFor();
    assert.match(await text(page, 'hub-training'), /おためしでは スタミナは たまらないよ/);
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-units').waitFor();
    assert.equal(await page.locator('[data-testid^="training-unit-"]').count(), 2, '体験に出している 2つの 単元（分数・がい数）だけ');
    assert.match(await text(page, 'training-local-note'), /おためし/);
    assert.equal(await page.locator('[data-testid="training-stamina-n"]').count(), 0);
    await shot(page, 'trial-units');
  });
  await step('[おためし] とく → 端末にだけ のこる・サーバに 何も 送らない・読まない（通信 0件）', async () => {
    await openChoiceItem(page);
    assert.equal(await page.locator('[data-testid="training-left"]').count(), 0, 'きょう あと いくつ は 出さない');
    await solveChoice(page, { miss: false });
    assert.match(await text(page, 'training-gain'), /おためしでは スタミナは たまらない/);
    await shot(page, 'trial-result');
    await sleep(6000);   // kit の送信の まち（3秒）より 長く
    const names = [...new Set(server.calls.map((c) => c.fn))];
    const allowed = new Set(['trial_apps', 'portal_app_config', 'sanmon_modes', 'other']);
    const bad = names.filter((n) => !allowed.has(n));
    assert.deepEqual(bad, [], `記録・スタミナ・きょうの分の通信は 0件（出た通信：${names.join(',')}）`);
    assert.equal(server.events.length, 0);
    assert.equal(server.skillStates.length, 0);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cw_train_')));
    assert.ok(keys.includes('cw_train_local_bunsuu4'), `端末の記録の鍵（${keys}）`);
    const st = JSON.parse(await page.evaluate(() => localStorage.getItem('cw_train_local_bunsuu4'))).state;
    assert.equal(st.mastery['cmp-same'].perfectStreak, 1);
  });
  await ctx?.close();
}

// ───────────────────────────────────────────── [4] デモ
{
  const server = makeServer();
  let ctx; let page;
  await step('[デモ] くんれんじょうは つかえない（鍵）', async () => {
    ({ ctx, page } = await newPage({ width: 1024, height: 768 }, { student: false, server, demo: true }));
    const card = (await hubTid(page, 'hub-training'));
    await card.waitFor();
    assert.match(await card.innerText(), /デモでは つかえないよ/);
    await card.click({ force: true });
    await sleep(500);
    assert.equal(await page.locator('[data-testid="training-screen"]').count(), 0, '画面には 入らない');
    assert.ok(server.calls.every((c) => !['sync_events', 'sync_skill_state', 'sanmon_dojo_today', 'my_skill_state'].includes(c.fn)));
  });
  await ctx?.close();
}

// ───────────────────────────────────────────── [5] 出題の範囲
{
  await step('[範囲] 先生が 閉じた単元（分数）は 出ない', async () => {
    const server = makeServer({ closed: ['bunsuu4'] });
    const { ctx, page } = await newPage({ width: 1024, height: 768 }, { server });
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-units').waitFor();
    assert.equal(await page.locator('[data-testid="training-unit-fraction"]').count(), 0);
    assert.equal(await page.locator('[data-testid^="training-unit-"]').count(), 14);
    await ctx.close();
  });
  await step('[範囲] ぜんぶ 閉じても alwaysOpen の 3単元（大きい数・折れ線グラフ・角）は のこる（先生が 閉じられない）', async () => {
    const server = makeServer({ closed: ALL_APPS });
    const { ctx, page } = await newPage({ width: 1024, height: 768 }, { server });
    await (await hubTid(page, 'hub-training')).click({ force: true });
    await tid(page, 'training-units').waitFor();
    assert.equal(await page.locator('[data-testid^="training-unit-"]').count(), 3);
    for (const k of ['bignum', 'graph', 'angle']) assert.equal(await page.locator(`[data-testid="training-unit-${k}"]`).count(), 1, k);
    await ctx.close();
  });
}

// ───────────────────────────────────────────── [6] スタミナが たりないとき
await step('[たりない] 陣地づくり：「くんれんじょうで スタミナを ためる」→ くんれんじょう → もどると 陣地づくり', async () => {
  const server = makeServer({ common: 0, towns: {} });
  const { ctx, page } = await newPage({ width: 1024, height: 768 }, { server });
  await (await hubTid(page, 'hub-sortie')).click({ force: true });
  await tid(page, 'range-screen').waitFor();
  await tid(page, 'range-next').click({ force: true });
  await tid(page, 'stage-screen').waitFor();
  await tid(page, 'stage-launch').click({ force: true });
  await tid(page, 'formation-screen').waitFor();
  await tid(page, 'formation-proceed').click({ force: true });
  await tid(page, 'sortie-stamina').waitFor({ timeout: 8000 });
  const go = tid(page, 'sortie-to-training');
  await go.waitFor({ timeout: 8000 });
  assert.ok((await go.boundingBox()).height >= 43.5);
  await shot(page, 'ipad-short');
  await go.click({ force: true });
  await tid(page, 'training-screen').waitFor();
  await tid(page, 'training-back').click({ force: true });
  await tid(page, 'sortie-stamina').waitFor();
  await ctx.close();
});

console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
