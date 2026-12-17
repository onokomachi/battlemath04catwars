import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * はじめての あんない（案内役スケにゃんの `welcome`）の 通しの 確かめ（2026-12-17）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite build
 *   2. npx vite preview --port 4197 --host 127.0.0.1
 *   3. CW_URL=http://127.0.0.1:4197 node scripts/e2e/tutorial.mjs      （写真は docs/shots/tutorial-*.png）
 *
 * 見ること：オープニングは 動画が 読めず タイトルへ → GAME START → ホームで はじめての あんないが 自動で 出る
 *   ・自己紹介 → あらまし → ストーリー → 「つぎに やること」と 4つの ボタンを 1つずつ 光らせる（枠が 画面の 中・会話の パネルと かさならない）
 *   ・「とばす」で 閉じる・次に 開いても 自動では 出ない・ホームの「？」で もう一度 見られる・ほかの あんない（戦いかた など）と ぶつからない
 *   ・スマホ縦（390×664）と iPad 横（1180×740）。12px 未満 0・44px 未満 0
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4197';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const OTHER_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0; let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}tutorial-FAIL.png` }); } catch { /* */ }
  }
};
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

async function rules(page, label) {
  const r = await page.evaluate(() => {
    const small = []; const tiny = [];
    const root = document.querySelector('[data-testid="guide-tour"]');
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement; if (!el || !n.textContent.trim()) continue;
      const b = el.getBoundingClientRect(); if (b.width <= 0) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 11.99) small.push(n.textContent.trim().slice(0, 12));
    }
    for (const el of root.querySelectorAll('button')) {
      const b = el.getBoundingClientRect(); if (b.width <= 0) continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${el.innerText.trim().slice(0, 8)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    return { small, tiny, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満 ${r.small}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満 ${r.tiny}`);
  assert.ok(r.overflow <= 1, `${label}: よこに はみだす`);
}

const CASES = [
  ['phone', { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['ipad', { viewport: { width: 1180, height: 740 }, deviceScaleFactor: 1 }],
];

for (const [tag, opts] of CASES) {
  const ctx = await browser.newContext(opts);
  // ほかの あんないは 見たことに する（はじめの 1回の「welcome」だけを 見る）。オープニング・タイトルは とばさない
  await ctx.addInitScript((seen) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); localStorage.setItem('__seeded', '1'); } } catch { /* */ } }, OTHER_GUIDES);
  await seedTrialStamina(ctx);
  const page = await ctx.newPage(); curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  const tid = (id) => page.getByTestId(id);
  const guide = () => page.getByTestId('guide-tour');

  await step(`[${tag}] タイトル → GAME START → ホームで はじめての あんないが 自動で 出る`, async () => {
    await page.goto(`${BASE}/#trial`);
    await tid('intro-title').waitFor({ timeout: 30000 });
    assert.equal(await guide().count(), 0, 'タイトルの あいだは 出ない');
    await sleep(300);
    await page.screenshot({ path: `${SHOTS}tutorial-${tag}-0-title.png` });
    await tid('intro-start').click({ force: true });
    await tid('home').waitFor({ timeout: 20000 });
    await guide().waitFor({ timeout: 6000 });
    assert.equal(await guide().getAttribute('data-guide-id'), 'welcome');
    assert.equal(await tid('guide-count').innerText(), '1/9');
  });
  await step(`[${tag}] 9こま：自己紹介 → あらまし → ストーリー → つぎに やること → 4つの ボタン → おわり`, async () => {
    const wantTarget = { 3: 'home-next', 4: 'hub-fight', 5: 'hub-grow', 6: 'hub-collect', 7: 'hub-friend' };
    for (let i = 0; i < 9; i++) {
      await sleep(450);
      assert.equal(await guide().getAttribute('data-step'), String(i));
      const txt = await tid('guide-text').innerText();
      assert.ok(txt.length >= 20, `こま ${i + 1} の 文`);
      const ring = page.getByTestId('guide-ring');
      if (wantTarget[i]) {
        await ring.waitFor({ timeout: 3000 });
        const target = await page.locator(`[data-guide="${wantTarget[i]}"]`).boundingBox();
        const rb = await ring.boundingBox();
        const pb = await tid('guide-panel').boundingBox();
        assert.ok(rb.y >= -2 && rb.y + rb.height <= opts.viewport.height + 2, `こま ${i + 1}：枠が 画面の 中 ${JSON.stringify(rb)}`);
        assert.ok(Math.abs(rb.x + rb.width / 2 - (target.x + target.width / 2)) < 12, `こま ${i + 1}：枠が ${wantTarget[i]} を 指す`);
        const olap = rb.x < pb.x + pb.width && pb.x < rb.x + rb.width && rb.y < pb.y + pb.height && pb.y < rb.y + rb.height;
        assert.ok(!olap, `こま ${i + 1}：会話の パネルが 枠に かさならない（枠 ${JSON.stringify(rb)} / パネル ${JSON.stringify(pb)}）`);
      } else {
        assert.equal(await ring.count(), 0, `こま ${i + 1}：枠なし`);
      }
      await rules(page, `こま ${i + 1}`);
      await page.screenshot({ path: `${SHOTS}tutorial-${tag}-${i + 1}.png` });
      if (i < 8) await tid('guide-next').click({ force: true });
    }
    assert.match(await tid('guide-next').innerText(), /はじめる/);
    await tid('guide-next').click({ force: true });
    await guide().waitFor({ state: 'detached' });
  });
  await step(`[${tag}] ホームの「？」で もう一度・とばす・次の 起動では 自動で 出ない`, async () => {
    const help = page.locator('[data-guide-help="welcome"]');
    assert.equal(await help.count(), 1, 'ホームに「？」');
    const hb = await help.boundingBox();
    assert.ok(hb.width >= 43.5 && hb.height >= 43.5, '「？」は 44px');
    await help.click({ force: true });
    await guide().waitFor();
    await sleep(300);
    await tid('guide-skip').click({ force: true });
    await guide().waitFor({ state: 'detached' });
    await page.reload();
    await tid('intro-title').waitFor({ timeout: 30000 });
    await tid('intro-start').click({ force: true });
    await tid('home').waitFor();
    await sleep(2200);
    assert.equal(await guide().count(), 0, '見おわったら 自動では 出ない');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('catwars-guide-seen-v1')).includes('welcome')), true, '端末に 覚える');
  });
  await step(`[${tag}] ほかの あんない（戦いかた）とは ぶつからない：出撃の 画面では welcome は 出ない`, async () => {
    await tid('hub-fight').dispatchEvent('click');
    await sleep(1200);
    assert.equal(await guide().count(), 0, 'welcome は ホームだけ');
  });
  assert.deepEqual(page.errors, [], `ページの エラー ${page.errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 ? 0 : 1);
