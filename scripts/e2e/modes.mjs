/**
 * モードごとの 開け閉め（2026-12-23。先生が PRISM で 1つずつ 開け閉めする）の 通しの確かめ。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで。本番と同じビルド）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npm run build
 *   2. npx vite preview --port 4173 --host 127.0.0.1
 *   3. node scripts/e2e/modes.mjs        （CW_SHOTS=1 で 写真を docs/shots/modes-*.jpg に）
 * サーバは Playwright の route でまねる（本物のサーバには つながない）。kit は 本物。時間は page.clock で すすめる。
 *
 * 確かめること：
 *   [1] 名乗った子・同時対戦（cw_versus）だけ 閉じている：対戦だけ 🔒（押しても 入らない・へやの 通信 0件）・ほかは 開く・章は 出撃できる
 *       くんれんじょう・伝説・遠征なども その鍵だけ 🔒。授業の時間で 閉じているときは その鍵で sanmon_lock_hit
 *   [2] 遊んでいる とちゅうで 閉じる：月の ちず／区画の 戦い → ホーム。章で 遊んでいる子は もどさない。対戦の へや → ホーム（そのあと へやの 通信 0件）
 *   [3] 全体（catwars）が 閉じている：今までどおり ぜんぶ 🔒・出撃の 通信 0件
 *   [4] 名乗っていない子（おためし）：サーバが ぜんぶ 閉じていても 全部 開く・モードを 読まない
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
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const KEYS = ['cw_chapter', 'cw_territory', 'cw_expedition', 'cw_patrol', 'cw_legend', 'cw_friend', 'cw_versus', 'cw_training'];
const NOT_YET = '先生が まだ ひらいていないよ';

/** サーバの sanmon_modes の形（catwars と cw_* を かならず true/false） */
const modes = (closed = [], extra = {}) => {
  const all = !closed.includes('catwars');
  const m = { catwars: all };
  for (const k of KEYS) m[k] = all && !closed.includes(k);
  return { ...m, ...extra };
};

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     '));
    if (process.env.CW_DEBUG && lastPage) await lastPage.screenshot({ path: `${process.env.CW_DEBUG}/fail-${failed}.png` }).catch(() => {});
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastPage = null;

function makeServer(first) {
  const S = { modes: first, calls: [] };
  S.handle = async (route) => {
    const req = route.request();
    const hdr = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const fn = req.url().split('/rpc/')[1]?.split('?')[0] ?? 'other';
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: hdr });
    let body = {};
    try { body = req.postDataJSON() ?? {}; } catch { /* */ }
    S.calls.push({ fn, body });
    const json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: hdr, body: JSON.stringify(v) });
    const room = { code: '4821', channel: '0123456789abcdef0123', seed: 7, units: ['fraction', 'angle'] };
    switch (fn) {
      case 'sanmon_status': return json({ stamina: 30, earned_today: 0, apps: {}, towns: { fraction: 30, angle: 30 } });
      case 'sanmon_modes': return json(S.modes);
      case 'app_open_for': return json(true);
      case 'my_closed_apps': return json([]);
      // おためしは 体験に 出ている 単元だけ
      case 'trial_apps': return json(['bunsuu4', 'kakudo'].map((a) => ({ app_id: a, title: a, subject: '算数', grade: 4, url: `https://${a}.example` })));
      case 'portal_app_config': return json({ require_join: false, trial_listed: true, trial_features: {} });
      case 'sanmon_dojo_today': return json({ earned: {}, mastered: [], cap: 5 });
      case 'sanmon_spend': return json({ ok: true, stamina: 25 });
      case 'sanmon_lock_hit': return json(true);
      case 'sync_events': return json(0);
      case 'catwars_save_get': return json(null);
      case 'catwars_versus_create': return json(room);
      case 'catwars_versus_state': return json({ status: 'waiting', opp_here: false, me_ready: false, opp_ready: false });
      case 'catwars_versus_leave': return json(true);
      default: return json(fn.startsWith('my_') ? [] : null);
    }
  };
  S.count = (prefix) => S.calls.filter((c) => c.fn.startsWith(prefix)).length;
  return S;
}

async function newPage(server, { named = true, viewport = { width: 1180, height: 820 } } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(({ s, seen, named }) => {
    try {
      window.__cwSkipIntro = true;
      if (localStorage.getItem('catwars_init_done')) return;
      localStorage.setItem('catwars_init_done', '1');
      if (named) {
        const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
        localStorage.setItem(`lak_open_v1|app|${s.studentId}|${location.origin}`, JSON.stringify({ v: true, at: Date.now(), day }));
        localStorage.setItem('lak_student_v1', JSON.stringify(s));
        localStorage.setItem('lak_join_choice_v1', 'named');
      } else localStorage.setItem('lak_join_choice_v1', 'anonymous');
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
    } catch { /* */ }
  }, { s: STUDENT, seen: ALL_GUIDES, named });
  const page = await ctx.newPage();
  lastPage = page;
  await page.clock.install();
  await page.route('**/fake.supabase.co/**', server.handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(BASE);
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  // 分数の 区画を ひらいた ことに する（章の 出題・区画の 戦いに 出られる）。おためしは 端末の スタミナも まんタン
  await page.evaluate(() => {
    localStorage.setItem('catwars-territory-v1', JSON.stringify({ state: { open: ['fraction'], wins: {}, flags: [], settledBattleId: null }, version: 0 }));
    const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    localStorage.setItem('cw_train_stamina_v1', JSON.stringify({ v: 1, day: d, towns: { fraction: 50, angle: 50 }, earned: {} }));
  });
  await page.reload();
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  await sleep(800);
  return { ctx, page };
}
const tid = (page, id) => page.getByTestId(id);
const click = async (page, id) => (await hubTid(page, id)).click({ force: true });
const textOf = async (page, id) => (await hubTid(page, id)).innerText();
/** 大きな ボタンの 中の 画面から ホームに もどる */
const closeGroup = async (page) => {
  const g = page.locator('[data-testid^="group-"]');
  if (await g.count()) { await g.getByRole('button', { name: /もどる/ }).first().click({ force: true }); await g.waitFor({ state: 'detached', timeout: 5000 }); }
};
const shot = async (page, name) => { if (process.env.CW_SHOTS) await page.screenshot({ path: `${SHOTS}modes-${name}.jpg`, type: 'jpeg', quality: 78 }); };
/** モードの 読みなおし（2分ごと）を 時計を すすめて 起こす */
const passModesPoll = async (page, server) => {
  const before = server.count('sanmon_modes');
  await page.clock.fastForward('03:00');
  for (let i = 0; i < 50 && server.count('sanmon_modes') === before; i++) await sleep(100);
  assert.ok(server.count('sanmon_modes') > before, 'モードを 読みなおした');
};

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

/** ホーム → 出撃 → 章 → 出撃メンバー → 陣地づくり → 出撃（作戦説明まで） */
async function toChapterBattle(page) {
  await click(page, 'hub-sortie');
  await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
  await tid(page, 'stage-launch').click({ force: true });
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').click({ force: true });
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await tid(page, 'sortie-go').click({ force: true });
  await tid(page, 'briefing').waitFor({ timeout: 10000 });
}

// ───────────────────────────────────── [1] 1つだけ 閉じている
for (const [tag, viewport] of [['ipad', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]]) {
  await step(`[${tag}][1] 同時対戦だけ 閉じている：対戦の カードだけ 🔒・押しても 入らない・へやの 通信 0件`, async () => {
    const S = makeServer(modes(['cw_versus']));
    const { ctx, page } = await newPage(S, { viewport });
    assert.match(await textOf(page, 'versus-card'), new RegExp(NOT_YET));
    assert.ok(!(await textOf(page, 'friend-card')).includes(NOT_YET), 'なかまの 基地は 開いている');
    await smallText(page, `${tag} なかま（対戦が 閉じている）`);
    await shot(page, `${tag}-versus-locked`);
    await click(page, 'versus-card');
    await tid(page, 'home-notice').first().waitFor({ timeout: 3000 });
    assert.match(await tid(page, 'home-notice').first().innerText(), new RegExp(NOT_YET));
    assert.equal(await page.locator('[data-testid="versus-make"]').count(), 0, '対戦の 画面に 入らない');
    assert.equal(S.count('catwars_versus'), 0, 'へやの 通信は 0件');
    assert.equal(S.count('sanmon_lock_hit'), 0, '先生が 閉じたときは のこさない');
    await closeGroup(page);
    for (const id of ['hub-sortie', 'territory-card', 'patrol-card', 'expedition-card']) assert.ok(!(await textOf(page, id)).includes(NOT_YET), `${id} は 開いている`);
    await closeGroup(page);
    await toChapterBattle(page);
    assert.equal(S.count('sanmon_spend'), 1, '章は 出撃できる（スタミナを 1回 つかう）');
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });
}

await step('[1] くんれんじょう・遠征・月の ちず・章：閉じた鍵の 入口だけ 🔒（横道も）', async () => {
  const S = makeServer(modes(['cw_training', 'cw_expedition', 'cw_chapter', 'cw_legend']));
  const { ctx, page } = await newPage(S);
  assert.match(await textOf(page, 'hub-sortie'), new RegExp(NOT_YET));
  assert.match(await textOf(page, 'expedition-card'), new RegExp(NOT_YET));
  assert.ok(!(await textOf(page, 'territory-card')).includes(NOT_YET), '月の ちずは 開いている');
  await click(page, 'hub-sortie');
  await sleep(300);
  assert.equal(await page.locator('[data-testid="stage-screen"]').count(), 0, '章に 入らない');
  await click(page, 'expedition-card');
  await sleep(300);
  assert.equal(await page.locator('[data-testid="expedition-start"]').count(), 0, '遠征に 入らない');
  await closeGroup(page);
  assert.match(await textOf(page, 'hub-training'), new RegExp(NOT_YET));
  await click(page, 'hub-training');
  await sleep(300);
  assert.equal(await page.locator('[data-testid="training-screen"]').count(), 0, 'くんれんじょうに 入らない');
  await closeGroup(page);
  // 月の ちずの 中の「くんれんじょう」
  await click(page, 'territory-card');
  await tid(page, 'territory-screen').waitFor({ timeout: 8000 });
  // 「くんれんじょうで ひらく」は まだ ひらいていない 区画に 出る
  const dojo = page.locator('[data-testid^="region-dojo-"]').first();
  await dojo.waitFor({ timeout: 8000 });
  assert.match(await dojo.innerText(), new RegExp(NOT_YET));
  await dojo.click({ force: true });
  await sleep(300);
  assert.equal(await page.locator('[data-testid="training-screen"]').count(), 0, '区画の くんれんじょうにも 入らない');
  assert.equal(await tid(page, 'territory-screen').count(), 1, '月の ちずに のこる');
  assert.ok(!(await tid(page, 'region-fight-fraction').innerText()).includes(NOT_YET), '区画の 戦いは 開いている');
  assert.equal(S.count('sanmon_spend'), 0);
  await smallText(page, '月の ちず（くんれんじょうが 閉じている）');
  await shot(page, 'territory-dojo-locked');
  await ctx.close();
});

await step('[1] 授業の時間で 対戦が 閉じている：「15:30から」・押すと その鍵で sanmon_lock_hit', async () => {
  const S = makeServer(modes(['cw_versus'], { _catwars_hours: { enabled: true, active: true, start: '00:00', end: '23:59', modes: ['cw_versus'], base: modes() } }));
  const { ctx, page } = await newPage(S);
  assert.match(await textOf(page, 'versus-card'), /じゅぎょうの じかん。23:59から/);
  await click(page, 'versus-card');
  for (let i = 0; i < 30 && !S.count('sanmon_lock_hit'); i++) await sleep(100);
  assert.deepEqual(S.calls.filter((c) => c.fn === 'sanmon_lock_hit').map((c) => c.body.p_mode), ['cw_versus']);
  await ctx.close();
});

// ───────────────────────────────────── [2] とちゅうで 閉じる
await step('[2] 月の ちずを 見ている子：cw_territory が 閉じたら ホームへ・文が 出る', async () => {
  const S = makeServer(modes());
  const { ctx, page } = await newPage(S);
  await click(page, 'territory-card');
  await tid(page, 'territory-screen').waitFor({ timeout: 8000 });
  S.modes = modes(['cw_territory']);
  await passModesPoll(page, S);
  await tid(page, 'home-notice').first().waitFor({ timeout: 8000 });
  assert.match(await tid(page, 'home-notice').first().innerText(), /先生が 月の ちず を とじたよ/);
  assert.equal(await page.locator('[data-testid="territory-screen"]').count(), 0);
  await shot(page, 'kicked-territory');
  assert.match(await textOf(page, 'territory-card'), new RegExp(NOT_YET));
  await ctx.close();
});

await step('[2] 区画の 戦いの とちゅう：cw_territory が 閉じたら ホームへ', async () => {
  const S = makeServer(modes());
  const { ctx, page } = await newPage(S);
  await click(page, 'territory-card');
  await tid(page, 'territory-screen').waitFor({ timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="region-fraction"]')?.getAttribute('data-lock') === 'open', null, { timeout: 8000 });
  await tid(page, 'region-fight-fraction').dispatchEvent('click');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await tid(page, 'formation-proceed').click({ force: true });
  await tid(page, 'sortie-go').click({ force: true });
  await tid(page, 'briefing').waitFor({ timeout: 10000 });
  S.modes = modes(['cw_territory']);
  await passModesPoll(page, S);
  await tid(page, 'home-notice').first().waitFor({ timeout: 8000 });
  assert.equal(await page.locator('[data-testid="briefing"]').count(), 0, '戦闘の 画面は 消える');
  await ctx.close();
});

await step('[2] 章で 戦っている子：月の ちず・くんれんじょう・対戦が 閉じても もどさない → 章が 閉じたら ホームへ', async () => {
  const S = makeServer(modes());
  const { ctx, page } = await newPage(S);
  await toChapterBattle(page);
  S.modes = modes(['cw_territory', 'cw_training', 'cw_versus', 'cw_legend', 'cw_patrol']);
  await passModesPoll(page, S);
  await sleep(800);
  assert.equal(await page.locator('[data-testid="briefing"]').count(), 1, '章の 戦いは つづく');
  assert.equal(await page.locator('[data-testid="home-notice"]').count(), 0);
  S.modes = modes(['cw_chapter']);
  await passModesPoll(page, S);
  await tid(page, 'home-notice').first().waitFor({ timeout: 8000 });
  assert.match(await tid(page, 'home-notice').first().innerText(), /先生が 章の 出撃 を とじたよ/);
  await ctx.close();
});

await step('[2] 対戦の へやで 待っている子：cw_versus が 閉じたら ホームへ・そのあと へやの 通信は 0件', async () => {
  const S = makeServer(modes());
  const { ctx, page } = await newPage(S);
  await click(page, 'versus-card');
  await tid(page, 'versus-make').waitFor({ timeout: 10000 });
  await tid(page, 'versus-make').click({ force: true });
  await page.getByRole('button', { name: /この はんいで へやを つくる/ }).click({ force: true, timeout: 10000 });
  await tid(page, 'versus-lobby').waitFor({ timeout: 10000 });
  S.modes = modes(['cw_versus']);
  await passModesPoll(page, S);
  await tid(page, 'home-notice').first().waitFor({ timeout: 8000 });
  assert.match(await tid(page, 'home-notice').first().innerText(), /先生が たいせん を とじたよ/);
  const after = S.count('catwars_versus');
  await page.clock.fastForward('01:00');
  await sleep(1500);
  assert.equal(S.count('catwars_versus'), after, '閉じたあとの へやの 通信は 0件');
  assert.equal(S.calls.filter((c) => c.fn === 'catwars_versus_leave').length, 0, '「でる」も 送らない');
  await ctx.close();
});

// ───────────────────────────────────── [3] 全体が 閉じている
await step('[3] 全体（catwars）が 閉じている：どの 入口も 🔒・入らない・出撃の 通信 0件', async () => {
  const S = makeServer(modes(['catwars']));
  const { ctx, page } = await newPage(S);
  for (const id of ['hub-sortie', 'territory-card', 'patrol-card', 'expedition-card']) assert.match(await textOf(page, id), new RegExp(NOT_YET), id);
  await click(page, 'hub-sortie');
  await sleep(300);
  assert.equal(await page.locator('[data-testid="stage-screen"]').count(), 0);
  await closeGroup(page);
  for (const id of ['hub-training', 'research-card']) assert.match(await textOf(page, id), new RegExp(NOT_YET), id);
  await closeGroup(page);
  for (const id of ['friend-card', 'versus-card']) assert.match(await textOf(page, id), new RegExp(NOT_YET), id);
  await click(page, 'friend-card');
  await sleep(300);
  await tid(page, 'home-notice').first().waitFor({ timeout: 3000 });
  assert.equal(S.count('sanmon_spend') + S.count('catwars_versus') + S.count('catwars_base_offers'), 0);
  await shot(page, 'all-closed');
  await ctx.close();
});

// ───────────────────────────────────── [4] 名乗っていない子
await step('[4] 名乗っていない子（おためし）：サーバが ぜんぶ 閉じていても 全部 開く・モードを 読まない・章も 対戦も できる', async () => {
  const S = makeServer(modes(['catwars']));
  const { ctx, page } = await newPage(S, { named: false });
  for (const id of ['hub-sortie', 'territory-card', 'patrol-card', 'expedition-card', 'hub-training', 'research-card', 'friend-card', 'versus-card']) {
    const t = await textOf(page, id);
    assert.ok(!t.includes(NOT_YET) && !/じゅぎょうの じかん|せんせいと/.test(t), `${id} は 開いている（${t.slice(0, 30)}）`);
    await closeGroup(page);
  }
  await click(page, 'versus-card');
  await tid(page, 'versus-practice').waitFor({ timeout: 10000 });
  await tid(page, 'versus-topbar').getByRole('button', { name: /もどる/ }).first().click({ force: true });
  await tid(page, 'home').waitFor({ timeout: 5000 });
  await closeGroup(page);
  await toChapterBattle(page);
  assert.equal(S.count('sanmon_modes') + S.count('sanmon_spend') + S.count('sanmon_lock_hit') + S.count('catwars_versus'), 0);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await browser.close();
console.log(failed ? `\n${failed} こ 失敗` : '\nぜんぶ 合格');
process.exit(failed ? 1 : 0);
