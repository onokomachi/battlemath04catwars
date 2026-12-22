/**
 * 電撃トラップの くりかえしの 画面の 確かめ（data/trapCycle.ts）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite build && npx vite preview --port 4210 --host 127.0.0.1
 *   2. CW_URL=http://127.0.0.1:4210 node scripts/e2e/trap.mjs      （写真は docs/shots/trap-<画面>-*.png）
 *
 * 見ること（第1章。自分の トラップを 2こ 置いた 体験版）：
 *   もぐって じゅんび（ready）→ 敵が 来て とびだす → じゅうでん中（charging）→ また とびだす。iPad 横と スマホ縦。
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
import { seedTrialStamina } from './_seedStamina.mjs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4210';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;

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
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}

const CASES = [
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
  ['iphone', { ...devices['iPhone 13'] }],
];

for (const [name, opts] of CASES.filter(([n]) => !process.env.ONLY || n === process.env.ONLY)) {
  const ctx = await browser.newContext(opts);
  await seedTrialStamina(ctx);
  await ctx.addInitScript(([seen]) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
      if (!localStorage.getItem('catwars-base-v2')) {
        localStorage.setItem('catwars-base-v2', JSON.stringify({
          state: { owned: { HIDDEN_TESLA: 2 }, levels: {}, layouts: { ch1: [
            { type: 'TOWN_HALL', x: 0, y: 7 }, { type: 'HIDDEN_TESLA', x: 8, y: 6 }, { type: 'HIDDEN_TESLA', x: 8, y: 9 },
          ] } }, version: 0,
        }));
      }
      window.__cwSkipIntro = true;
    } catch { /* */ }
  }, [ALL_GUIDES]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.route('**/fake.supabase.co/**', handle);
  const tid = (id) => page.getByTestId(id);
  const shot = (s) => page.screenshot({ path: `${SHOTS}trap-${name}-${s}.png` });
  try {
    await page.goto(`${BASE}/#trial`);
    await tid('home').waitFor({ timeout: 20000 });
    const go = async (id) => (await hubTid(page, id)).dispatchEvent('click');
    await go('hub-sortie');
    await tid('stage-screen').waitFor({ timeout: 8000 });
    await page.locator('[data-chapter="ch1"]').dispatchEvent('click');
    await go('stage-launch');
    await tid('formation-screen').waitFor({ timeout: 8000 });
    await go('formation-proceed');
    await tid('sortie-go').waitFor({ timeout: 8000 });
    await go('sortie-go');
    await tid('briefing').waitFor({ timeout: 8000 });
    const video = page.locator('[data-testid="popvideo-sortie"]');
    for (let i = 0; i < 80 && (await video.count()); i++) { await page.getByTestId('popvideo-skip').click({ force: true }).catch(() => {}); await sleep(100); }
    await page.getByRole('button', { name: '作戦かいし！' }).click({ force: true });
    await tid('trap-burrowed').first().waitFor({ timeout: 8000 });
    assert.equal(await tid('trap-burrowed').count(), 2, 'はじめは 2こ とも もぐっている');
    await shot('ready');

    // 戦いを はじめる：ネコを 1ひき（同じ ボタンを 2回）
    const cat = page.locator('button[data-troop]:visible').first();
    for (let k = 0; k < 3; k++) { await cat.click({ force: true }); await sleep(250); }

    const popped = () => page.locator('img[alt="HIDDEN_TESLA"]');
    const waitFor = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150); } return false; };
    assert.ok(await waitFor(async () => (await popped().count()) > 0, 90000), 'とびだした');
    await sleep(80);
    await shot('popped');
    assert.ok(await waitFor(async () => (await page.locator('[data-testid="trap-burrowed"][data-state="charging"]').count()) > 0, 20000), 'じゅうでん中');
    await sleep(2200);
    await shot('charging');
    assert.ok(await waitFor(async () => (await popped().count()) > 0, 30000), 'また とびだした');
    assert.equal(errors.length, 0, errors.join(' / '));
    console.log('ok  ', name);
  } catch (e) {
    failed++;
    console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    await shot('FAIL');
  }
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
