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
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
async function open({ media, reducedMotion, saveData }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await ctx.addInitScript((seen) => { try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); } catch { /* */ } }, ALL_GUIDES);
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
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  return { ctx, page };
}
async function toSortie(page) {
  const go = (id) => page.getByTestId(id).dispatchEvent('click');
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
  await page.waitForFunction(() => { const v = document.querySelector('[data-testid="home-loop-video"]'); return v && v.currentTime > 0; }, null, { timeout: 8000 });
  assert.equal(await page.getByTestId('home-emblem').count(), 0, '動画が 出たら 静止画は 消える');
  const v = await page.getByTestId('home-loop-video').evaluate((e) => ({ muted: e.muted, loop: e.loop, preload: e.preload, inline: e.playsInline }));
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

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
