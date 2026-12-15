/**
 * 画面ぜんたいの 見た目の 写真と 点検（スペース・ストリート・ポップ。2026-12-14）。Playwright。体験版（#trial）。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4189 --host 127.0.0.1
 *   2. TAG=after node scripts/e2e/popui.mjs      （写真は docs/shots/pop-ui-<TAG>-*.png。TAG=before は 直す前の 画面と くらべる用）
 * 写す画面：ホーム・ネコ部隊・あつめる・遠征（体験版で ひらいていれば）・戦闘（第1章）を iPad 横（1180×820）と スマホ縦（390×844）で。
 * 点検：12px 未満の字 0・44px 未満の押せるもの 0。playwright は /opt/node-tools にある前提（PW_PATH で差しかえ）。
 */
import { createRequire } from 'node:module';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4189';
const TAG = process.env.TAG ?? 'after';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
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
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('.app-paper') || el.closest('svg')) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (parseFloat(cs.fontSize) < 11.99) small.push(`${n.textContent.trim().slice(0, 14)}(${cs.fontSize})`);
    }
    for (const el of document.querySelectorAll('button, [role="button"], a[href]')) {
      if (el.closest('.app-paper') || (el.closest('[data-testid="battle-field"]') && el.closest('[data-entity]'))) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.getAttribute('aria-label') || el.innerText || el.dataset.testid || '').trim().slice(0, 14)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    return { small, tiny };
  });
  console.log(`${r.small.length === 0 && r.tiny.length === 0 ? 'ok  ' : 'NG  '} ${label}: 小さい字 ${r.small.length} ${r.small.slice(0, 4).join('/')} ・小さい的 ${r.tiny.length} ${r.tiny.slice(0, 5).join('/')}`);
  return r.small.length + r.tiny.length;
}

let bad = 0;
for (const [tag, opts] of [['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }], ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((seen) => { try { localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); const pv = JSON.parse(localStorage.getItem('catwars-popvideo-v1') || '{}'); localStorage.setItem('catwars-popvideo-v1', JSON.stringify({ opening: d, title: d, ...pv })); } catch { /* */ } }, ALL_GUIDES);
  const page = await ctx.newPage();
  await page.route('**/fake.supabase.co/**', handle);
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message)));
  const shot = (n) => page.screenshot({ path: `${SHOTS}pop-ui-${TAG}-${tag}-${n}.png` });
  const go = async (id) => (await hubTid(page, id)).dispatchEvent('click');
  await page.goto(`${BASE}/#trial`);
  await page.getByTestId('home').waitFor({ timeout: 20000 });
  await sleep(700);
  await shot('1-home'); bad += await rules(page, `[${tag}] ホーム`);
  for (const [id, screen, name] of [['hub-army', 'army-screen', '2-army'], ['hub-collection', 'collection-screen', '3-collection'], ['expedition-card', 'expedition-screen', '4-expedition']]) {
    if (!(await page.getByTestId(id).count())) { console.log('--  ', tag, id, 'は 体験版で 出ない'); continue; }
    await go(id);
    try { await page.getByTestId(screen).waitFor({ timeout: 6000 }); } catch { console.log('--  ', tag, screen, 'が ひらかない'); continue; }
    await sleep(500);
    await shot(name); bad += await rules(page, `[${tag}] ${name}`);
    const back = page.getByTestId('title-back');
    if (await back.count()) await back.first().dispatchEvent('click');
    await page.getByTestId('home').waitFor({ timeout: 8000 });
  }
  // 戦闘（第1章）
  await go('hub-sortie');
  await page.getByTestId('range-screen').waitFor({ timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
  await sleep(300); await shot('5-range'); bad += await rules(page, `[${tag}] 範囲えらび`);
  await go('range-next'); await page.getByTestId('stage-screen').waitFor({ timeout: 8000 });
  await sleep(300); await shot('6-stage'); bad += await rules(page, `[${tag}] ステージ`);
  await go('stage-launch'); await page.getByTestId('formation-screen').waitFor({ timeout: 8000 });
  await sleep(300); await shot('7-formation'); bad += await rules(page, `[${tag}] 出撃メンバー`);
  await go('formation-proceed'); await page.getByTestId('sortie-go').waitFor({ timeout: 8000 });
  await go('sortie-go'); await page.getByTestId('briefing').waitFor({ timeout: 8000 });
  await sleep(300); await shot('8-briefing');
  await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
  await page.getByTestId('battle-hotbar').waitFor(); await sleep(900);
  if (process.env.DEBUG) { await sleep(1500); console.log(JSON.stringify(await page.evaluate(() => { const f = document.querySelector('[data-guide="field"]'); const b = f.getBoundingClientRect(); const ic = document.querySelector('.iso-container'); return { sw: document.documentElement.scrollWidth, iw: innerWidth, f: [b.left, b.width], fc: f.clientWidth, ic: ic && [ic.getBoundingClientRect().left, ic.getBoundingClientRect().width], tr: ic && getComputedStyle(ic.parentElement).transform, tw: ic && [ic.parentElement.offsetWidth, ic.parentElement.offsetLeft, ic.offsetWidth, getComputedStyle(ic.parentElement).marginLeft, getComputedStyle(ic.parentElement).flexShrink], anc: (() => { const a = []; for (let e = ic; e && e !== document.body && a.length < 8; e = e.parentElement) { const r = e.getBoundingClientRect(); a.push(`${e.tagName}.${String(e.className).slice(0,30)}[${Math.round(r.left)},${Math.round(r.width)}]`); } return a; })() }; }))); }
  await shot('9-battle'); bad += await rules(page, `[${tag}] 戦闘`);
  console.log(tag, errors.length ? `ページの エラー ${errors.join(' | ')}` : 'ページの エラー なし');
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
