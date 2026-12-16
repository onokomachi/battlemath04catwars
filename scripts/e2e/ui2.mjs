import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * 画面まわりの 見なおし（2026-12-15）の 通しの 確かめ。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4195 --host 127.0.0.1
 *   2. CW_URL=http://127.0.0.1:4195 node scripts/e2e/ui2.mjs      （写真は docs/shots/ui2-*.png）
 *
 * 見ること：iPhone（390×844）・小さめ（360×740）・iPad 横（1180×820）
 *   ・ホーム：4つの 大きな ボタン・「つぎに やること」1まい・kit の 下の帯は 出ない・上に「たいけん」（44px）→ おわる／つづける
 *   ・大きな ボタン → 中の 画面（もどる で ホームへ）・あつめる は そのまま 図鑑
 *   ・陣地づくり：出撃ボタンが ほかと かさならない・マスが 小さすぎない・よこに はみださない・12px/44px
 *   ・戦闘：同じ ネコの ボタンを 2回 押すと 前の まん中に すぐ 出る（エナジーが へる）
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4195';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0; let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}ui2-FAIL.png` }); } catch { /* */ }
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
async function newPage(opts) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((seen) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
      const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      window.__cwSkipIntro = true;
      localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ sortie: d, victory: d }));
    } catch { /* */ }
  }, ALL_GUIDES);
  await seedTrialStamina(ctx);
  const page = await ctx.newPage(); curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  await sleep(700);
  return { ctx, page };
}
const tid = (page, id) => page.getByTestId(id);
const go = (page, id) => tid(page, id).dispatchEvent('click');
const shot = (page, name) => page.screenshot({ path: `${SHOTS}ui2-${name}.png` });

async function uiRules(page, label) {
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
      if (el.closest('.app-paper')) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.getAttribute('aria-label') || el.innerText || el.dataset.testid || '').trim().slice(0, 14)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    return { small, tiny, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せるもの ${r.tiny.slice(0, 6).join(' / ')}`);
  assert.ok(r.overflow <= 1, `${label}: よこに はみだす（${r.overflow}px）`);
}
const overlap = (a, b) => a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

const CASES = [
  ['iphone', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }, true],
  ['small', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true],
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }, false],
];

for (const [tag, opts, phone] of CASES) {
  let ctx; let page;
  await step(`[${tag}] ホーム：4つの 大きな ボタン・つぎに やること・kit の 下の帯は 出ない`, async () => {
    ({ ctx, page } = await newPage(opts));
    for (const g of ['fight', 'grow', 'collect', 'friend']) assert.equal(await tid(page, `hub-${g}`).count(), 1, `hub-${g}`);
    assert.equal(await tid(page, 'next-step').count(), 1, 'つぎに やること 1まい');
    const kit = await page.locator('.lak-trial-banner, [data-lak="trial-banner"]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== 'none').length);
    assert.equal(kit, 0, 'kit の 帯は かくす');
    await shot(page, `${tag}-home`);
    await uiRules(page, `${tag} ホーム`);
  });
  if (!page) continue;
  await step(`[${tag}] たいけんの しるし：押すと「きろくは のこらないよ」→ つづける`, async () => {
    const chip = tid(page, 'trial-chip').first();
    const b = await chip.boundingBox();
    assert.ok(b.width >= 43.5 && b.height >= 43.5, `44px（${Math.round(b.width)}×${Math.round(b.height)}）`);
    await chip.click({ force: true });
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    assert.match(await dlg.innerText(), /きろくは のこらない/);
    assert.match(await dlg.innerText(), /おわる/);
    await shot(page, `${tag}-trial-dialog`);
    await page.getByRole('button', { name: 'つづける' }).click({ force: true });
    assert.equal(await page.getByRole('dialog').count(), 0);
  });
  await step(`[${tag}] 大きな ボタン → 中の 画面 → もどる`, async () => {
    await go(page, 'hub-fight');
    await tid(page, 'group-fight').waitFor();
    for (const id of ['hub-sortie', 'territory-card', 'patrol-card']) assert.equal(await tid(page, id).count(), 1, id);
    await shot(page, `${tag}-group-fight`);
    await uiRules(page, `${tag} たたかう`);
    await go(page, 'group-back');
    await tid(page, 'home').waitFor();
    await go(page, 'hub-grow');
    await tid(page, 'group-grow').waitFor();
    for (const id of ['hub-army', 'hub-training', 'hub-base']) assert.equal(await tid(page, id).count(), 1, id);
    await shot(page, `${tag}-group-grow`);
    await uiRules(page, `${tag} そだてる`);
    await go(page, 'group-back');
    await go(page, 'hub-friend');
    await tid(page, 'group-friend').waitFor();
    await shot(page, `${tag}-group-friend`);
    await go(page, 'group-back');
    await tid(page, 'home').waitFor();
  });
  await step(`[${tag}] 陣地づくり：出撃ボタンが かさならない・マスの 大きさ・はみださない`, async () => {
    await go(page, 'hub-fight'); await tid(page, 'group-fight').waitFor();
    await go(page, 'hub-sortie');
    await tid(page, 'range-screen').waitFor({ timeout: 8000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
    await go(page, 'range-next');
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    await go(page, 'stage-launch');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await go(page, 'formation-proceed');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await sleep(700);
    await shot(page, `${tag}-prep`);
    await uiRules(page, `${tag} 陣地づくり`);
    const go1 = await tid(page, 'sortie-go').boundingBox();
    const vh = page.viewportSize().height;
    assert.ok(go1.y + go1.height <= vh + 1, '出撃ボタンは 画面の 中');
    const boxes = await page.locator('button:visible, [data-testid="facility-card"]:visible').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { id: e.dataset.testid || e.innerText.slice(0, 10), x: b.x, y: b.y, width: b.width, height: b.height }; }));
    const bad = boxes.filter((b) => b.id !== 'sortie-go' && overlap(b, go1));
    assert.equal(bad.length, 0, `出撃ボタンに かさなる：${bad.map((b) => b.id).join(',')}`);
    const cell = await page.locator('[data-testid="reach-cell"], [data-cell]').first().boundingBox().catch(() => null);
    if (phone && cell) assert.ok(cell.width >= 24, `マスは 24px いじょう（${Math.round(cell.width)}）`);
  });
  await step(`[${tag}] 戦闘：同じ ネコを 2回 押すと 前の まん中に すぐ 出る`, async () => {
    await go(page, 'sortie-go');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    await sleep(900);
    const energy = async () => Number((await tid(page, 'energy').first().innerText()).replace(/[^0-9]/g, ''));
    const e0 = await energy();
    const troop = page.locator('[data-troop]').first();
    await troop.click({ force: true });
    assert.equal(await troop.getAttribute('aria-pressed'), 'true', '1回めは えらぶだけ');
    assert.equal(await energy(), e0, '1回めでは エナジーは へらない');
    await troop.click({ force: true });
    await sleep(400);
    const e1 = await energy();
    console.log('     ', tag, `energy ${e0} -> ${e1}`);
    assert.ok(e1 < e0, '2回めで 出た（エナジーが へる）');
    await shot(page, `${tag}-quick-deploy`);
  });
  assert.deepEqual(page.errors, [], `ページの エラー ${page.errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
