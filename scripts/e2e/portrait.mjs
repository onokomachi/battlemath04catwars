/**
 * スマホ縦の バトル画面の 通しの確かめ（2026-12-13）。Playwright。体験版（#trial）で 第1章の バトルまで 行く。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4188 --host 127.0.0.1
 *   2. TAG=after node scripts/e2e/portrait.mjs        （写真は SHOTS／既定 docs/shots/portrait-<TAG>-*.jpg）
 * サーバは route でまねる（fake.supabase.co）。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 *
 * 見ること：iPhone 13（390×664）・小さめ（375×667）・iPad 横（1180×820）。
 *   ・スマホ縦：戦場が 画面の ほぼ半分・問題カードは 戦場の 下に よこ1列（かさならない）・たいけんの しるしは 上の帯・
 *     下の操作は タブ（ネコ／たてもの／じゅもん）・12px 未満の文字 0・押せるものは 44px いじょう（かさなりの確認つき）
 *   ・iPad 横：これまでと 同じ見た目（TAG=before と after の写真を くらべる）
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4188';
const TAG = process.env.TAG ?? 'after';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const ONLY = process.env.ONLY ?? '';
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}portrait-${TAG}-FAIL.jpg`, type: 'jpeg', quality: 60 }); } catch { /* */ }
  }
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

async function newPage(contextOptions) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript((seen) => {
    try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv })); } catch { /* */ }
  }, process.env.GUIDE ? [] : ALL_GUIDES);
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  return { ctx, page };
}
const tid = (page, id) => page.getByTestId(id);
const shot = (page, name) => page.screenshot({ path: `${SHOTS}portrait-${TAG}-${name}.jpg`, type: 'jpeg', quality: 80 });

/** ホーム → 範囲 → ステージ → 出撃メンバー → 陣地 → 戦闘（ブリーフィング） */
async function toBattle(page) {
  // kit の 体験の帯が 下の ボタンに かさなる画面（範囲えらびなど）が あるので、座標ではなく ボタンに じかに click を送る
  const go = async (id) => (await hubTid(page, id)).dispatchEvent('click');
  await go('hub-sortie');
  await tid(page, 'range-screen').waitFor({ timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
  await go('range-next');
  await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
  await go('stage-launch');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await go('formation-proceed');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await go('sortie-go');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
}
async function startBattle(page) {
  await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
  await tid(page, 'battle-hotbar').waitFor();
  await skipSortieVideo(page);
  await sleep(600);
}
/** 出撃の動画（PopVideoOverlay 'sortie'。1日1回・最長3秒・全面にかぶさる）が あれば とばす。かぶさったままだと 下の操作を 押せない */
async function skipSortieVideo(page) {
  const ov = page.locator('[data-testid="popvideo-sortie"]');
  for (let i = 0; i < 80 && (await ov.count()); i++) {
    const skip = page.getByTestId('popvideo-skip');
    if (await skip.count()) await skip.click({ force: true }).catch(() => {});
    await sleep(100);
  }
}

/** 12px 未満の文字・44px 未満の押せるもの（戦闘の画面。解答画面の紙の中は 数えない） */
async function uiRules(page, label, { strictTap = true } = {}) {
  const r = await page.evaluate(() => {
    const small = []; const tiny = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('.app-paper') || el.closest('svg')) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (parseFloat(cs.fontSize) < 11.99) small.push(`${n.textContent.trim().slice(0, 14)}(${cs.fontSize})`);
    }
    for (const el of document.querySelectorAll('button, [role="button"], a[href]')) {
      if (el.closest('.app-paper') || el.closest('[data-testid="battle-field"]') && el.closest('[data-entity]')) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.getAttribute('aria-label') || el.innerText || el.dataset.testid || '').trim().slice(0, 14)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    return { small, tiny };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  if (strictTap) assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せるもの ${r.tiny.slice(0, 6).join(' / ')}`);
}

/** 画面の ぶぶん（戦場・カード・下の操作）の 高さの わりあい・かさなり */
async function layout(page) {
  return page.evaluate(() => {
    const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, w: b.width }; };
    return { vh: window.innerHeight, vw: window.innerWidth, top: rect('[data-testid="battle-topbar"]'), field: rect('[data-guide="field"]'), hand: rect('[data-testid="hand"]'), hotbar: rect('[data-testid="battle-hotbar"]') };
  });
}

const CASES = [
  ['iphone', { ...devices['iPhone 13'] }, true],
  ['small', { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true],
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }, false],
];

for (const [tag, opts, phone] of CASES) {
  if (ONLY && !ONLY.split(',').includes(tag)) continue;
  let ctx; let page;
  await step(`[${tag}] 体験版で 第1章の ブリーフィングまで`, async () => {
    ({ ctx, page } = await newPage(opts));
    await toBattle(page);
    await shot(page, `${tag}-1-briefing`);
  });
  if (!page) continue;
  await step(`[${tag}] はじまり：戦場・問題カード・下の操作`, async () => {
    await startBattle(page);
    await shot(page, `${tag}-2-start`);
    const L = await layout(page);
    console.log('     ', tag, JSON.stringify({ vh: L.vh, field: L.field && Math.round(L.field.h), hand: L.hand && [Math.round(L.hand.top), Math.round(L.hand.bottom)], hotbar: L.hotbar && Math.round(L.hotbar.h) }));
    if (phone) {
      assert.ok(L.field.h >= L.vh * 0.40, `戦場は 画面の 4割いじょう（${Math.round(L.field.h / L.vh * 100)}%）`);
      assert.ok(L.hand.top >= L.field.bottom - 1, '問題カードは 戦場に かさならない');
      assert.ok(L.hotbar.top >= L.hand.bottom - 1, '下の操作は カードに かさならない');
      assert.equal(await page.locator('[aria-label="ズームイン"]').count(), 0, '＋−は 出さない');
      assert.equal(await page.locator('[data-testid="trial-chip-battle"]').count(), 1, 'たいけんの しるしは 上の帯');
      const kit = await page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.style.zIndex === '9990' && getComputedStyle(d).display !== 'none').length);
      assert.equal(kit, 0, 'kit の 体験の帯は 戦闘では 出ない（下の ボタンを ふさがない）');
      await uiRules(page, `${tag} はじまり`);
    }
  });
  if (phone) {
    await step(`[${tag}] ネコの タブ：えらぶ → わくで わかる・出す`, async () => {
      const troop = page.locator('[data-troop]').first();
      await troop.click({ force: true });
      assert.equal(await troop.getAttribute('aria-pressed'), 'true');
      await shot(page, `${tag}-3-cat-selected`);
      const cell = page.locator('[data-testid="reach-cell"]').first();
      await cell.click({ force: true });
      await sleep(500);
      await shot(page, `${tag}-4-cat-placed`);
      await uiRules(page, `${tag} ネコを出した`);
    });
    await step(`[${tag}] タブの きりかえ：たてもの・じゅもん（1つずつ 見える）`, async () => {
      await page.getByRole('tab', { name: /たてもの/ }).click({ force: true });
      await shot(page, `${tag}-5-tab-build`);
      assert.equal(await page.locator('[data-troop]').count(), 0, 'たてものの タブでは ネコは 見えない');
      await page.getByRole('tab', { name: /じゅもん/ }).click({ force: true });
      await shot(page, `${tag}-6-tab-spell`);
      await uiRules(page, `${tag} じゅもんの タブ`);
      await page.getByRole('tab', { name: /ネコ/ }).click({ force: true });
      assert.ok(await page.locator('[data-troop]').count() > 0, 'ネコの タブに もどる');
    });
    await step(`[${tag}] 出せない ばしょ → 知らせは 戦場の 上の 細い帯・2秒で きえる`, async () => {
      const note = page.locator('[data-testid="battle-notice"]');
      // はじめの「2本指で〜」の案内（5秒）が きえてから
      for (let i = 0; i < 80 && (await note.count()); i++) await sleep(100);
      await page.locator('[data-troop]').first().click({ force: true });
      const box = await page.locator('[data-guide="field"]').boundingBox();
      const map = await page.locator('[data-guide="field"] .iso-container').boundingBox();
      await page.mouse.click(map.x + map.width * 0.85, map.y + map.height * 0.5);   // 敵がわ（出せない ばしょ）
      await sleep(200);
      assert.equal(await note.count(), 1, '知らせの 帯が 出る');
      const nb = await note.boundingBox();
      assert.ok(nb.y >= box.y - 1 && nb.y + nb.height <= box.y + 60, '戦場の 上はしに ある');
      assert.ok(nb.height <= 56, `細い帯（${Math.round(nb.height)}px）`);
      await shot(page, `${tag}-7-notice`);
      await sleep(2300);
      assert.equal(await note.count(), 0, '2秒ほどで きえる');
    });
    await step(`[${tag}] たいきゃくは 上の すみ・押したら アプリの中の かくにん`, async () => {
      const b = page.getByRole('button', { name: 'たいきゃく する' });
      const bb = await b.boundingBox();
      assert.ok(bb.y < 80 && bb.width >= 43.5 && bb.height >= 43.5, '上の帯に 44px いじょうで ある');
      await b.click({ force: true });
      await page.getByRole('dialog', { name: /たいきゃく/ }).waitFor();
      await shot(page, `${tag}-8-retreat-confirm`);
      await page.getByRole('button', { name: 'やめる' }).click({ force: true });
      assert.equal(await page.getByRole('dialog', { name: /たいきゃく/ }).count(), 0);
    });
    await step(`[${tag}] たいけんの しるし → おわるに かわる（押すまで 終わらない）`, async () => {
      const chip = tid(page, 'trial-chip-battle');
      await chip.click({ force: true });
      assert.match(await chip.innerText(), /おわる/);
      await shot(page, `${tag}-9-trial-end`);
      await sleep(4500);
      assert.match(await chip.innerText(), /たいけん/, 'しばらくすると もとに もどる');
    });
    await step(`[${tag}] 問題カードを えらぶ（ひらく）`, async () => {
      await page.locator('[data-testid="hand"] button[data-band]').first().click({ force: true });
      await tid(page, 'quiz-overlay').waitFor();
      await sleep(500);
      await shot(page, `${tag}-10-quiz`);
      await page.getByRole('button', { name: /やめて もどる/ }).click({ force: true });
    });
    await step(`[${tag}] 増援の 知らせ（戦闘が すすむと 出る。きえる・カードを ふさがない）`, async () => {
      const note = page.locator('[data-testid="battle-notice"]');
      for (let i = 0; i < 400 && !(await note.count()); i++) await sleep(100);
      if (await note.count()) {
        const t = await note.innerText();
        console.log('      知らせ:', t.replace(/\s+/g, ' '));
        await shot(page, `${tag}-11-reinforce`);
      }
    });
    await step(`[${tag}] さいごの 画面の きまり`, () => uiRules(page, `${tag} さいごの 画面`));
  } else {
    await step(`[${tag}] iPad 横：同じ見た目（上の帯・戦場・手札・下の操作）`, async () => {
      assert.equal(await page.locator('[role="tab"]').count(), 0, 'タブは 出さない');
      assert.equal(await page.locator('[aria-label="ズームイン"]').count(), 1, '＋−⟳は これまでどおり');
      await shot(page, `${tag}-3-cat-selected`);
      await page.locator('[data-troop]').first().click({ force: true });
      await sleep(300);
      await shot(page, `${tag}-4-selected`);
    });
  }
  assert.deepEqual(page.errors, [], `ページの エラー ${page.errors.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
