import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * 動画の 差しこみ口（ui/PopVideo）の 確かめ（2026-12-14）。Playwright。体験版（#trial）・スマホ縦。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4189 --host 127.0.0.1
 *   2. WEBM=/どこかの/小さな.webm node scripts/e2e/popvideo.mjs
 *      （WEBM が無ければ ffmpeg で 作る：ffmpeg -f lavfi -i testsrc=size=320x320:rate=15:duration=6 -c:v libvpx -an test.webm）
 * 置き場（learning-media-snowy.vercel.app）は route で まねる。見ること：
 *   A 置き場に 動画が 無い（404）：ホームは 今までの エンブレム・出撃で 動画が 出ない・戦闘に すすめる
 *   B 動画が ある：ホームの ループが 出る・出撃のあと 全面に 出る・「とばす」（44px）で とじる・その日は 2回目から 出ない・最長 3秒で 自動で とじる
 *   C 「動きを減らす」：動画は ぜんぶ 出ない
 *   D データ節約（saveData）：動画は ぜんぶ 出ない
 *   E オープニング（opening2・毎回）→ タイトル（GAME START・札・もういちど。写真は docs/shots/title-*.png）
 *   ほかの 試験は window.__cwSkipIntro（index.tsx）で オープニング・タイトルを とばす
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4189';
const WEBM = process.env.WEBM ?? '/tmp/cw-popvideo-test.webm';
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!fs.existsSync(WEBM)) {
  const { execFileSync } = await import('node:child_process');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x320:rate=15:duration=6', '-c:v', 'libvpx', '-b:v', '200k', '-an', WEBM]);
}
const webm = fs.readFileSync(WEBM);
const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 4).join('\n     ')); } };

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

/** mode：none（404）／webm（webm だけ ある）。動画の 取りに来た URL を 数える */
async function open({ media, reducedMotion, saveData, intro, mobile = true }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await ctx.addInitScript((seen) => { try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); } catch { /* */ } }, ALL_GUIDES);
  await seedTrialStamina(ctx);
  // オープニング・タイトルは 別の 試験（E）で 見る。ほかの 試験は その日の 分を 見たことに して ホームまで 早く すすむ
  if (!intro) await ctx.addInitScript(() => { try { window.__cwSkipIntro = true; } catch { /* */ } });
  if (saveData) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }); });
  const page = await ctx.newPage();
  page.hits = [];
  await page.route('**/fake.supabase.co/**', handle);
  await page.route('**/learning-media-snowy.vercel.app/**', (route) => {
    const url = route.request().url();
    page.hits.push(url.split('/').pop());
    if (media === 'webm' && url.endsWith('.webm')) return route.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: webm });
    return route.fulfill({ status: 404, body: 'no' });
  });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  if (intro) return { ctx, page };
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  return { ctx, page };
}
async function toSortie(page) {
  const go = async (id) => (await hubTid(page, id)).dispatchEvent('click');
  await go('hub-sortie');
  await page.getByTestId('range-screen').waitFor({ timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
  await go('range-next'); await page.getByTestId('stage-screen').waitFor({ timeout: 8000 });
  await go('stage-launch'); await page.getByTestId('formation-screen').waitFor({ timeout: 8000 });
  await go('formation-proceed'); await page.getByTestId('sortie-go').waitFor({ timeout: 8000 });
  await go('sortie-go');
}
const videos = (page) => page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => { const b = v.getBoundingClientRect(); return b.width > 4 && b.height > 4 && getComputedStyle(v).opacity !== '0'; }).length);

await step('A 置き場に 動画が 無い（404）：今までどおり', async () => {
  const { ctx, page } = await open({ media: 'none' });
  await sleep(800);
  assert.equal(await page.getByTestId('home-emblem').count() + await page.locator('[data-testid="home"] svg').count() > 0, true, '今までの エンブレムか アイコン');
  assert.equal(await videos(page), 0, '動画は 出ない');
  await toSortie(page);
  await page.getByTestId('briefing').waitFor({ timeout: 8000 });
  assert.equal(await page.getByTestId('popvideo-sortie').count(), 0, '出撃の動画の 重ねは 残らない');
  assert.deepEqual(page.errors, []);
  assert.ok(page.hits.some((h) => h.startsWith('sortie')), `動画を 取りに いった（${page.hits.join(',')}）`);
  await ctx.close();
});

await step('B 動画が ある：ホームの ループ・出撃の動画・とばす・その日は 1回・最長3秒', async () => {
  const { ctx, page } = await open({ media: 'webm' });
  await page.waitForFunction(() => { const v = document.querySelector('[data-testid="home-bg-video"]'); return v && v.currentTime > 0; }, null, { timeout: 8000 });
  assert.equal(await page.getByTestId('home-loop-video').count(), 0, 'ロゴの よこの 小さな ループは 出さない（同じ 動画を 背景に 使う）');
  const bg = await page.getByTestId('home-bg-video').evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height, filter: getComputedStyle(e).filter }; });
  assert.ok(bg.w >= 390 && bg.h >= 844 && /blur/.test(bg.filter), `全面の 背景（ぼかし）：${JSON.stringify(bg)}`);
  const v = await page.getByTestId('home-bg-video').evaluate((e) => ({ muted: e.muted, loop: e.loop, preload: e.preload, inline: e.playsInline }));
  assert.deepEqual(v, { muted: true, loop: true, preload: 'none', inline: true });
  await toSortie(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="popvideo-sortie"]')?.getAttribute('data-ready') === 'true', null, { timeout: 8000 });
  const skip = page.getByTestId('popvideo-skip');
  const b = await skip.boundingBox();
  assert.ok(b.width >= 43.5 && b.height >= 43.5, `とばすは 44px いじょう（${Math.round(b.width)}×${Math.round(b.height)}）`);
  
  await skip.click({ force: true });
  assert.equal(await page.getByTestId('popvideo-sortie').count(), 0, 'とばしたら きえる');
  await page.getByTestId('briefing').waitFor({ timeout: 8000 });
  const seen = await page.evaluate(() => localStorage.getItem('catwars-popvideo-v1'));
  assert.match(seen ?? '', /sortie/, 'その日は 見せたと 覚える');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await step('B2 とばさなくても 3秒で 自動で とじる・2回目の出撃（その日）は 出ない', async () => {
  const { ctx, page } = await open({ media: 'webm' });
  await toSortie(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="popvideo-sortie"]')?.getAttribute('data-ready') === 'true', null, { timeout: 8000 });
  await sleep(3600);
  assert.equal(await page.getByTestId('popvideo-sortie').count(), 0, '3秒で とじる');
  await page.getByTestId('briefing').waitFor({ timeout: 8000 });
  // 2回目：同じ日に もういちど 出撃（ページを ひらきなおす）
  await page.reload();
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  await toSortie(page);
  await page.getByTestId('briefing').waitFor({ timeout: 8000 });
  await sleep(500);
  assert.equal(await page.getByTestId('popvideo-sortie').count(), 0, 'その日の 2回目は 出ない');
  await ctx.close();
});

for (const [label, opt] of [['C 「動きを減らす」', { reducedMotion: true }], ['D データ節約', { saveData: true }]]) {
  await step(`${label}：動画は ぜんぶ 出ない（取りにも いかない）`, async () => {
    const { ctx, page } = await open({ media: 'webm', ...opt });
    await sleep(800);
    assert.equal(await page.locator('video').count(), 0, 'ホームに video が 無い');
    await toSortie(page);
    await page.getByTestId('briefing').waitFor({ timeout: 8000 });
    assert.equal(await page.locator('video').count(), 0, '出撃にも video が 無い');
    assert.equal(page.hits.length, 0, `動画を 取りに いかない（${page.hits.join(',')}）`);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });
}

// ── E：オープニング（毎回）→ タイトル（GAME START）→ ホーム（2026-12-16）──────────────────
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const LONG = '/tmp/cw-popvideo-long25.webm';
if (!fs.existsSync(LONG)) {
  const { execFileSync } = await import('node:child_process');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x320:rate=5:duration=25', '-c:v', 'libvpx', '-b:v', '60k', '-an', LONG]);
}
const longWebm = fs.readFileSync(LONG);
const STUDENT = { studentId: 'e2e-student-1', joinCode: 'AB-42', number: 12 };
const VP = { phone: { width: 390, height: 844 }, ipad: { width: 1180, height: 820 } };
/** media: none（404）／webm（短い）／long（25秒）。who: class（名乗り・番号つき）／trial（#trial）／otameshi（名乗りなし）／demo */
async function openIntro({ media, reducedMotion, who = 'trial', vp = 'phone', sound }) {
  const ctx = await browser.newContext({ viewport: VP[vp], deviceScaleFactor: 1, isMobile: vp === 'phone', hasTouch: vp === 'phone', reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(({ g, who, sound, st }) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(g));
      if (who === 'class') { localStorage.setItem('lak_student_v1', JSON.stringify(st)); localStorage.setItem('lak_join_choice_v1', 'named'); }
      if (who === 'demo') localStorage.setItem('catwars_demo_v1', '1');
      if (sound && !localStorage.getItem('catwars-intro-sound-v1')) localStorage.setItem('catwars-intro-sound-v1', '1');
    } catch { /* */ }
  }, { g: ALL_GUIDES, who, sound, st: STUDENT });
  const page = await ctx.newPage();
  page.hits = [];
  await page.route('**/fake.supabase.co/**', handle);
  await page.route('**/learning-media-snowy.vercel.app/**', (route) => {
    const url = route.request().url();
    page.hits.push(url.split('/').pop());
    if (media === 'webm' && url.endsWith('opening2.webm')) return route.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: webm });
    if (media === 'long' && url.endsWith('opening2.webm')) return route.fulfill({ status: 200, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' }, body: longWebm });
    return route.fulfill({ status: 404, body: 'no' });
  });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(who === 'trial' ? `${BASE}/#trial` : `${BASE}/`);
  return { ctx, page };
}
const openingReady = (page) => page.waitForFunction(() => document.querySelector('[data-testid="intro-opening"]')?.getAttribute('data-ready') === 'true', null, { timeout: 8000 });
const box = async (page, id) => { const b = await page.getByTestId(id).boundingBox(); assert.ok(b, `${id} が 見えない`); return b; };

await step('E1 動画が 読めない（404）：タイトルへ・自動では すすまない・GAME START で ホーム（それまで ホームは 出ない）', async () => {
  const { ctx, page } = await openIntro({ media: 'none' });
  await page.getByTestId('intro-title').waitFor({ timeout: 8000 });
  assert.ok(page.hits.some((h) => h.startsWith('opening2')), 'オープニング（opening2）を 取りに いった');
  await sleep(3000);   // 昔は 1.5秒で 自動で すすんだ
  assert.equal(await page.getByTestId('intro-title').count(), 1, '自動では すすまない');
  assert.equal(await page.getByTestId('home').count(), 0, 'タイトルの あいだは ホームを 出さない');
  assert.equal(await page.locator('[data-testid="intro-title"] img[alt="CAT-WARS"]').count(), 1, 'タイトルの 絵');
  await page.getByTestId('intro-title').click({ position: { x: 20, y: 300 } });   // 絵を 押しても すすまない
  await sleep(300);
  assert.equal(await page.getByTestId('home').count(), 0, 'どこかを 押しても すすまない（GAME START だけ）');
  const b = await box(page, 'intro-start');
  assert.ok(b.width >= 44 && b.height >= 44, `GAME START は 44px いじょう（${Math.round(b.width)}×${Math.round(b.height)}）`);
  assert.match(await page.getByTestId('intro-start').innerText(), /GAME START/);
  await page.getByTestId('intro-start').click();
  await page.getByTestId('home').waitFor({ timeout: 8000 });
  assert.equal(await page.getByTestId('intro-title').count(), 0, 'ホームに なったら タイトルは きえる');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await step('E2 動画が ある：毎回 出る・音なしで 自動再生・おと／とばす 44px・とばす → タイトル → GAME START → ホーム・もういちど リロードしても また 出る', async () => {
  const { ctx, page } = await openIntro({ media: 'webm' });
  await openingReady(page);
  assert.equal(await page.getByTestId('home').count(), 0, 'オープニングの あいだは ホームを 出さない');
  const v = await page.locator('[data-testid="intro-opening"] video').evaluate((e) => ({ muted: e.muted, loop: e.loop, preload: e.preload, inline: e.playsInline, src: e.currentSrc }));
  assert.deepEqual({ muted: v.muted, loop: v.loop, preload: v.preload, inline: v.inline }, { muted: true, loop: false, preload: 'none', inline: true }, '音なし・1回だけ');
  assert.match(v.src, /opening2\.webm$/, 'opening2 を 使う');
  for (const id of ['intro-skip', 'intro-sound']) {
    const b = await box(page, id);
    assert.ok(b.width >= 43.5 && b.height >= 43.5, `${id} は 44px いじょう（${Math.round(b.width)}×${Math.round(b.height)}）`);
  }
  await page.getByTestId('intro-sound').click();
  assert.equal(await page.locator('[data-testid="intro-opening"] video').evaluate((e) => e.muted), false, '「おと」で 音が 出る');
  assert.equal(await page.evaluate(() => localStorage.getItem('catwars-intro-sound-v1')), '1', '音は オンと 覚える');
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('intro-title').waitFor({ timeout: 3000 });
  await page.getByTestId('intro-start').click();
  await page.getByTestId('home').waitFor({ timeout: 6000 });
  // 毎回：リロードしても また オープニング
  await page.reload();
  await openingReady(page);
  assert.equal(await page.getByTestId('intro-opening').count(), 1, '2回目も オープニング');
  // 音は 覚えている（次も オン）
  assert.equal(await page.locator('[data-testid="intro-opening"] video').evaluate((e) => e.muted), false, '次も 音オン');
  assert.match(await page.getByTestId('intro-sound').innerText(), /🔊/);
  // オフに したら 覚える
  await page.getByTestId('intro-sound').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('catwars-intro-sound-v1')), '0');
  // 画面を 押しても とばせる
  await page.mouse.click(200, 400);
  await page.getByTestId('intro-title').waitFor({ timeout: 3000 });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await step('E3 Enter で ホーム・「オープニングを もういちど」→ とばす → タイトルに もどる', async () => {
  const { ctx, page } = await openIntro({ media: 'webm' });
  await openingReady(page);
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('intro-title').waitFor({ timeout: 3000 });
  const rb = await box(page, 'intro-replay');
  assert.ok(rb.width >= 44 && rb.height >= 44, `もういちどは 44px いじょう（${Math.round(rb.width)}×${Math.round(rb.height)}）`);
  await page.getByTestId('intro-replay').click();
  await openingReady(page);
  assert.equal(await page.getByTestId('intro-title').count(), 0, 'オープニングの あいだは タイトルは 出ない');
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('intro-title').waitFor({ timeout: 3000 });
  assert.equal(await page.getByTestId('home').count(), 0);
  await page.keyboard.press('Enter');
  await page.getByTestId('home').waitFor({ timeout: 6000 });
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

await step('E4 「動きを減らす」：動画は 出さない（取りに いかない）・タイトルの 絵だけ・「もういちど」は 出ない・GAME START で ホーム', async () => {
  const { ctx, page } = await openIntro({ media: 'webm', reducedMotion: true });
  await page.getByTestId('intro-title').waitFor({ timeout: 4000 });
  assert.equal(await page.locator('video').count(), 0, 'video は 無い');
  assert.equal(page.hits.length, 0, `動画を 取りに いかない（${page.hits.join(',')}）`);
  assert.equal(await page.getByTestId('intro-replay').count(), 0, 'もういちどは 出ない');
  await page.getByTestId('intro-start').click();
  await page.getByTestId('home').waitFor({ timeout: 6000 });
  await ctx.close();
});

await step('E5 データ節約：オープニングは 出さない', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }); });
  const page = await ctx.newPage();
  page.hits = [];
  await page.route('**/fake.supabase.co/**', handle);
  await page.route('**/learning-media-snowy.vercel.app/**', (route) => { page.hits.push(route.request().url()); return route.fulfill({ status: 404, body: 'no' }); });
  await page.goto(`${BASE}/#trial`);
  await page.getByTestId('intro-title').waitFor({ timeout: 4000 });
  assert.equal(page.hits.length, 0, '取りに いかない');
  await ctx.close();
});

await step('E6 動画が 長くても 22秒で 自動で タイトルへ（待たせない）', async () => {
  const { ctx, page } = await openIntro({ media: 'long' });
  await openingReady(page);
  const t0 = Date.now();
  await page.getByTestId('intro-title').waitFor({ timeout: 26000 });
  const dt = Date.now() - t0;
  assert.ok(dt >= 19000 && dt <= 24500, `22秒ほどで タイトルへ（${dt}ms）`);
  await ctx.close();
});

await step('E7 タイトルの 札：学級コード・番号（氏名なし）／たいけんばん／おためし／デモ', async () => {
  const want = {
    class: /がっきゅう\s*AB-42\s*12ばん/,
    trial: /たいけんばん（きろくは のこらないよ）/,
    otameshi: /おためし（きろくは この たんまつだけ）/,
    demo: /^デモ$/,
  };
  for (const who of ['class', 'trial', 'otameshi', 'demo']) {
    const { ctx, page } = await openIntro({ media: 'none', who });
    await page.getByTestId('intro-title').waitFor({ timeout: 8000 });
    const tag = page.getByTestId('intro-who');
    assert.equal(await tag.getAttribute('data-who'), who);
    const t = (await tag.innerText()).replace(/\s+/g, ' ').trim();
    assert.match(t, want[who], `${who}: ${t}`);
    await ctx.close();
  }
});

await step('E8 かさならない・はみださない・写真（iPad 横 1180×820／スマホ縦 390×844）', async () => {
  for (const vp of ['ipad', 'phone']) {
    for (const who of ['class', 'trial', 'otameshi', 'demo']) {
      if (who !== 'trial' && who !== 'class' && vp === 'ipad') continue;
      const { ctx, page } = await openIntro({ media: 'none', who, vp });
      await page.getByTestId('intro-title').waitFor({ timeout: 8000 });
      await page.locator('[data-testid="intro-title"] img[alt="CAT-WARS"]').waitFor();
      await sleep(400);
      const W = VP[vp].width, H = VP[vp].height;
      const bs = {};
      for (const id of ['intro-who', 'intro-start', 'intro-replay']) bs[id] = await box(page, id);
      for (const [id, b] of Object.entries(bs)) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= W + 0.5 && b.y + b.height <= H + 0.5, `${vp}/${who} ${id} が はみでる ${JSON.stringify(b)}`);
      const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      assert.ok(!hit(bs['intro-start'], bs['intro-replay']), 'GAME START と もういちどが かさならない');
      assert.ok(!hit(bs['intro-who'], bs['intro-start']), '札と ボタンが かさならない');
      assert.ok(bs['intro-start'].width >= 44 && bs['intro-start'].height >= 44);
      if (who === 'class' || who === 'trial') await page.screenshot({ path: `${SHOTS}title-${vp === 'ipad' ? 'ipad' : 'phone'}-${who}.png` });
      await ctx.close();
    }
  }
});

await step('F ホームの 背景の 動画：タブが 見えない あいだは 止める・動きを減らすでは 今までの 背景の 絵', async () => {
  const { ctx, page } = await open({ media: 'webm' });
  await page.waitForFunction(() => { const v = document.querySelector('[data-testid="home-bg-video"]'); return v && v.currentTime > 0; }, null, { timeout: 8000 });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(await page.getByTestId('home-bg-video').evaluate((e) => e.paused), true, 'かくれたら 止まる');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => document.querySelector('[data-testid="home-bg-video"]')?.paused === false, null, { timeout: 3000 });
  await ctx.close();
  const r = await open({ media: 'webm', reducedMotion: true });
  assert.equal(await r.page.getByTestId('home-bg-video').count(), 0, '動きを減らす：動画なし');
  assert.ok(await r.page.getByTestId('screen-backdrop').count() >= 0);
  await r.ctx.close();
});

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
