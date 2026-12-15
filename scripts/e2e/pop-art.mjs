/**
 * 新しい絵（ポップ調。直しA 2026-12-14）の 写真と 画面の 確かめ。Playwright。体験版（#trial）で 名乗らずに。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4188 --host 127.0.0.1
 *   2. TAG=after node scripts/e2e/pop-art.mjs        （写真は docs/shots/pop-art-<TAG>-*.png。SHOTS で 場所を かえる）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 撮るもの（iPad 横 1180×820・スマホ縦 390×844）：ホーム・ネコ部隊（全系統）・出撃メンバー・図鑑（ネコ33・てき）・戦闘（第1章）・案内役の 会話（はじめて来た状態）。
 * かくにんする こと：絵が ぜんぶ 読めている（404 なし）・ページの エラー 0・案内役の 顔が 会話の パネルの 中で 切れない。
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4188';
const TAG = process.env.TAG ?? 'after';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
const FAMS = ['barbarian', 'archer', 'giant', 'magic', 'speed', 'flying', 'healer', 'bomber', 'boss_titan', 'boss_artillery', 'boss_overlord'];
const ENEMY_KEYS = ['unit:grunt', 'unit:shooter', 'unit:runner', 'unit:brute', 'unit:guard', 'unit:medic', 'unit:kamikaze', 'unit:flyer', 'unit:boss',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `boss:ch${n}`)];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     ')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/** options.guide=true なら 案内を「まだ 見ていない」ままに する。options.dex=true なら 図鑑に ぜんぶ そろえた 状態から */
async function newPage(contextOptions, { guide = false, dex = false } = {}) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(({ seen, dex, fams, enemies }) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv }));
      if (dex) {
        const cats = fams.flatMap((f) => [1, 2, 3].map((s) => `${f}:${s}`));
        localStorage.setItem('catwars-collection-v1', JSON.stringify({ state: { cats, enemySeen: enemies }, version: 0 }));
      }
    } catch { /* */ }
  }, { seen: guide ? [] : ALL_GUIDES, dex, fams: FAMS, enemies: ENEMY_KEYS });
  const page = await ctx.newPage();
  curPage = page;
  page.errors = []; page.bad = [];
  await page.route('**/fake.supabase.co/**', handle);
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  page.on('response', (r) => { if (r.status() >= 400 && /\/assets\//.test(r.url())) page.bad.push(`${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/#trial`);
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  return { ctx, page };
}
const tid = (page, id) => page.getByTestId(id);
// 写真は 色を へらして 小さく しまう（リポジトリに 入れるので）
const shot = async (page, name, opts = {}) => {
  const buf = await page.screenshot({ type: 'png', ...opts });
  await sharp(buf).png({ palette: true, quality: 82, compressionLevel: 9, effort: 8 }).toFile(`${SHOTS}pop-art-${TAG}-${name}.png`);
};
const go = async (page, id) => (await hubTid(page, id)).dispatchEvent('click');

/** 絵が ぜんぶ 読めたか（読みこみ ずみで 幅が ある） */
async function imagesOk(page, label) {
  await sleep(500);
  const r = await page.evaluate(() => [...document.images].filter((i) => i.getBoundingClientRect().width > 0).map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0 })));
  const bad = r.filter((x) => !x.ok).map((x) => x.src);
  assert.equal(bad.length, 0, `${label}: 読めていない 絵 ${bad.slice(0, 4).join(' ')}`);
  return r.length;
}

const CASES = [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['phone', { ...devices['iPhone 13'] }],
];

for (const [tag, opts] of CASES) {
  let ctx; let page;
  await step(`[${tag}] ホーム`, async () => {
    ({ ctx, page } = await newPage(opts));
    await shot(page, `${tag}-1-home`);
  });
  if (!page) continue;
  await step(`[${tag}] ネコ部隊（全系統）`, async () => {
    await go(page, 'hub-army');
    await tid(page, 'army-screen').waitFor();
    await sleep(600);
    await shot(page, `${tag}-2-army-top`);
    const n = await imagesOk(page, 'ネコ部隊');
    console.log('      絵', n);
    // 下の ほうも（全系統が 見えるまで スクロール）
    const sc = page.locator('[data-testid="army-screen"] .cw-scroll, [data-testid="army-screen"] .overflow-y-auto').first();
    for (let i = 1; i <= 3; i++) {
      await sc.evaluate((el, k) => { el.scrollTop = (el.scrollHeight / 3) * k; }, i).catch(() => {});
      await sleep(250);
      await shot(page, `${tag}-2-army-${i}`);
    }
    await page.getByRole('button', { name: /もどる|ホーム/ }).first().click({ force: true }).catch(() => {});
    await tid(page, 'home').waitFor().catch(() => {});
  });
  await step(`[${tag}] 図鑑（ネコ33・てき）`, async () => {
    await ctx.close();
    ({ ctx, page } = await newPage(opts, { dex: true }));
    await go(page, 'hub-collection');
    await tid(page, 'collection-screen').waitFor();
    await tid(page, 'cat-dex').waitFor();
    await sleep(500);
    await shot(page, `${tag}-3-dex-cats`, { fullPage: false });
    const sc = page.locator('[data-testid="collection-screen"] .overflow-y-auto').first();
    await sc.evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await sleep(250);
    await shot(page, `${tag}-3-dex-cats-2`);
    await sc.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await sleep(250);
    await shot(page, `${tag}-3-dex-cats-3`);
    await imagesOk(page, '図鑑（ネコ）');
    await page.locator('[data-sub="enemies"]').click({ force: true });
    await tid(page, 'enemy-dex').waitFor();
    await sc.evaluate((el) => { el.scrollTop = 0; });
    await sleep(500);
    await shot(page, `${tag}-4-dex-enemies`);
    await sc.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await sleep(250);
    await shot(page, `${tag}-4-dex-enemies-2`);
    await imagesOk(page, '図鑑（てき）');
    await page.locator('[data-tab="album"]').click({ force: true });
    await sleep(500);
    await shot(page, `${tag}-5-album`);
    await imagesOk(page, 'アルバム');
  });
  await step(`[${tag}] 出撃メンバー → 戦闘（第1章）`, async () => {
    await ctx.close();
    ({ ctx, page } = await newPage(opts));
    await go(page, 'hub-sortie');
    await tid(page, 'range-screen').waitFor({ timeout: 8000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
    await go(page, 'range-next');
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    await sleep(400);
    await shot(page, `${tag}-6-stage`);
    await imagesOk(page, 'ステージえらび');
    await go(page, 'stage-launch');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await sleep(400);
    await shot(page, `${tag}-7-formation`);
    await imagesOk(page, '出撃メンバー');
    await go(page, 'formation-proceed');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await go(page, 'sortie-go');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    await sleep(300);
    await shot(page, `${tag}-8-briefing`);
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(600);
    // ネコを 2ひき 出す → 敵が 来るまで まつ
    for (let i = 0; i < 2; i++) {
      await page.locator('[data-troop]').first().click({ force: true });
      await page.locator('[data-testid="reach-cell"]').nth(i * 3).click({ force: true }).catch(() => {});
      await sleep(300);
    }
    await sleep(3500);
    await shot(page, `${tag}-9-battle`);
    await imagesOk(page, '戦闘');
  });
  await step(`[${tag}] 案内役の 会話（はじめて来た状態）`, async () => {
    await ctx.close();
    ({ ctx, page } = await newPage(opts, { guide: true }));
    await go(page, 'hub-army');
    await tid(page, 'guide-tour').waitFor({ timeout: 8000 });
    await sleep(500);
    await shot(page, `${tag}-10-guide-army`);
    const face = tid(page, 'guide-face');
    const fb = await face.boundingBox();
    const pb = await tid(page, 'guide-panel').boundingBox();
    assert.ok(fb && pb && fb.x >= pb.x && fb.y >= pb.y - 1 && fb.x + fb.width <= pb.x + pb.width && fb.y + fb.height <= pb.y + pb.height + 1, `顔が パネルの 中に ある ${JSON.stringify({ fb, pb })}`);
    assert.ok(await page.evaluate(() => { const i = document.querySelector('[data-testid="guide-face"]'); return i.complete && i.naturalWidth > 0 && /sukenyan-.*\.webp/.test(i.currentSrc); }), '新しい 顔（sukenyan-*.webp）が 読まれている');
    // 表情4つを 順に
    const faces = new Set();
    for (let i = 0; i < 6; i++) {
      if (!(await tid(page, 'guide-tour').count())) break;
      faces.add(await face.getAttribute('data-face'));
      await shot(page, `${tag}-10-guide-army-step${i + 1}`, { clip: { x: Math.max(0, pb.x - 4), y: Math.max(0, pb.y - 4), width: Math.min(pb.width + 8, 700), height: pb.height + 8 } });
      await tid(page, 'guide-next').dispatchEvent('click');
      await sleep(250);
    }
    console.log('      顔', [...faces].join(','));
  });
  await step(`[${tag}] ページの エラー 0・絵の 404 なし`, async () => {
    assert.deepEqual(page.errors, [], `ページの エラー ${page.errors.join(' | ')}`);
    assert.deepEqual(page.bad, [], `読めない 絵 ${page.bad.join(' ')}`);
  });
  await ctx.close();
}

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
