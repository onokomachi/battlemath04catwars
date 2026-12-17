import { seedTrialStamina } from './_seedStamina.mjs';
/**
 * スマホ縦・URL欄つきの 画面の 通しの 確かめ（2026-12-17）。Playwright。
 *
 * Chrome は URL欄が 画面の 上を ふさぐので、ふくめた 高さを まねる：
 *   スマホ縦  390×664（URL欄が 大きい）・390×740（小さい）／ iPad 横 1180×740（URL欄あり）。
 * 各 画面で：下の 操作が 画面の 中に 見えている・よこの はみ出し 0・12px 未満 0・44px 未満の ボタン 0・ボタンどうしの かさなり 0。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_E2E=1 VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite build
 *   2. npx vite preview --port 4197 --host 127.0.0.1
 *   3. CW_URL=http://127.0.0.1:4197 node scripts/e2e/phone.mjs     （写真は docs/shots/phone-*.png・ipad-urlbar-*.png）
 *   ONLY=small  のように 1つの サイズだけ。 SURVEY=1 で 失敗しても 最後まで 写真を とる。
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4197';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const ONLY = process.env.ONLY ?? '';
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0; let curPage = null; let curTag = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let soft = [];
const step = async (name, fn) => {
  soft = [];
  try { await fn(); if (soft.length) throw new Error(soft.join('\n')); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}phone-${curTag}-FAIL.png` }); } catch { /* */ }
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
const click = async (page, id) => (await hubTid(page, id)).dispatchEvent('click');
const shot = (page, tag, name, ipad) => page.screenshot({ path: `${SHOTS}${ipad ? 'ipad-urlbar' : 'phone'}-${tag}-${name}.png` });

/** 画面の きまり：下の操作が 見える・はみ出し 0・12px 未満 0・44px 未満 0・ボタンの かさなり 0 */
async function rules(page, label, { bottom = [], strictTap = true } = {}) {
  const r = await page.evaluate((bottomIds) => {
    const small = []; const tiny = []; const overlaps = [];
    const vis = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('.app-paper') || el.closest('svg') || el.closest('[data-entity]')) continue;
      if (!vis(el)) continue;
      const cs = getComputedStyle(el);
      if (parseFloat(cs.fontSize) < 11.99) small.push(`${n.textContent.trim().slice(0, 14)}(${cs.fontSize})`);
    }
    const clipped = (el) => {
      let b = el.getBoundingClientRect(); let l = b.left; let t = b.top; let r = b.right; let bt = b.bottom;
      for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(cs.overflowX + cs.overflowY)) {
          const pb = p.getBoundingClientRect();
          l = Math.max(l, pb.left); t = Math.max(t, pb.top); r = Math.min(r, pb.right); bt = Math.min(bt, pb.bottom);
        }
      }
      return { left: l, top: t, right: r, bottom: bt, width: r - l, height: bt - t, full: b };
    };
    // 全面に かぶさった 画面（fixed・z-index 100 いじょう）が あれば、その 中だけ 見る（下の ホームの ボタンは 数えない）
    const overlays = [...document.querySelectorAll('body *')].filter((e) => {
      const cs = getComputedStyle(e); if (cs.position !== 'fixed') return false;
      const b = e.getBoundingClientRect();
      return b.width >= window.innerWidth * 0.95 && b.height >= window.innerHeight * 0.95 && parseInt(cs.zIndex || '0', 10) >= 100 && !e.className?.toString().includes('cw-backdrop');
    });
    const top = overlays[overlays.length - 1];
    const btns = [...document.querySelectorAll('button, [role="button"], [role="tab"], a[href]')].filter((el) => !el.closest('.app-paper') && !el.closest('[data-entity]') && vis(el) && (!top || top.contains(el)));
    const inView = (b) => b.width > 8 && b.height > 8 && b.bottom > 0 && b.top < window.innerHeight && b.right > 0 && b.left < window.innerWidth;
    for (const el of btns) {
      const c = clipped(el); const b = el.getBoundingClientRect();
      if (!inView(c) || c.height < b.height * 0.6) continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.getAttribute('aria-label') || el.innerText || el.dataset.testid || '').trim().slice(0, 14)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    // 上に かぶさった 別の 画面（fixed の 重ね）に かくれている ボタンは 数えない：中心の 点が ボタン以外の ものに おおわれていたら とばす
    const covered = (el, b) => {
      const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      return !!hit && !el.contains(hit) && !hit.closest('button, [role="button"], [role="tab"], a[href]');
    };
    const list = btns.map((el) => ({ el, b: clipped(el) })).filter((x) => inView(x.b) && x.b.height >= x.b.full.height * 0.6 && !covered(x.el, x.b));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i]; const c = list[j];
      if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
      const ox = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left);
      const oy = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top);
      if (ox > 3 && oy > 3) overlaps.push(`${(a.el.innerText || a.el.dataset.testid || '').trim().slice(0, 10)}×${(c.el.innerText || c.el.dataset.testid || '').trim().slice(0, 10)}`);
    }
    const hidden = [];
    for (const id of bottomIds) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) { hidden.push(`${id}(なし)`); continue; }
      const b = el.getBoundingClientRect();
      if (b.bottom > window.innerHeight + 0.5 || b.top < -0.5) hidden.push(`${id}(top${Math.round(b.top)} bottom${Math.round(b.bottom)} / ${window.innerHeight})`);
    }
    return { small, tiny, overlaps, hidden, overflow: document.documentElement.scrollWidth - window.innerWidth, bodyOverflow: document.body.scrollWidth - window.innerWidth };
  }, bottom);
  const errs = [];
  if (r.small.length) errs.push(`12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  if (strictTap && r.tiny.length) errs.push(`44px 未満の押せるもの ${r.tiny.slice(0, 6).join(' / ')}`);
  if (r.overlaps.length) errs.push(`ボタンの かさなり ${r.overlaps.slice(0, 5).join(' / ')}`);
  if (r.hidden.length) errs.push(`下の操作が 画面の 外 ${r.hidden.join(' / ')}`);
  if (r.overflow > 1 || r.bodyOverflow > 1) errs.push(`よこに はみだす（${r.overflow}px）`);
  if (errs.length) soft.push(`${label}: ${errs.join(' ; ')}`);
}

const CASES = [
  ['390x664', { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true],
  ['390x740', { viewport: { width: 390, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true],
  ['1180x740', { viewport: { width: 1180, height: 740 }, deviceScaleFactor: 1 }, false],
];

for (const [tag, opts, phone] of CASES) {
  if (ONLY && !ONLY.split(',').includes(tag)) continue;
  curTag = tag;
  let ctx; let page;
  const S = (n) => shot(page, tag, n, !phone);
  await step(`[${tag}] ホーム`, async () => {
    ({ ctx, page } = await newPage(opts));
    await S('1-home');
    await rules(page, 'ホーム');
  });
  if (!page) continue;
  const back = async () => { await click(page, 'group-back').catch(() => {}); };
  await step(`[${tag}] ボタンの 中：たたかう・そだてる`, async () => {
    await tid(page, 'hub-fight').dispatchEvent('click'); await tid(page, 'group-fight').waitFor(); await sleep(500);
    await S('2-group-fight'); await rules(page, 'たたかう');
    await tid(page, 'group-back').dispatchEvent('click'); await tid(page, 'home').waitFor();
    await tid(page, 'hub-grow').dispatchEvent('click'); await tid(page, 'group-grow').waitFor(); await sleep(500);
    await S('3-group-grow'); await rules(page, 'そだてる');
    await tid(page, 'group-back').dispatchEvent('click'); await tid(page, 'home').waitFor();
  });
  await step(`[${tag}] あつめる（図鑑）`, async () => {
    await tid(page, 'hub-collect').dispatchEvent('click'); await tid(page, 'collection-screen').waitFor();
    await sleep(400); await S('4-collection'); await rules(page, '図鑑');
    await page.getByRole('button', { name: /もどる/ }).first().dispatchEvent('click'); await tid(page, 'home').waitFor();
  });
  await step(`[${tag}] 章：範囲 → ステージ → 出撃メンバー → 陣地づくり`, async () => {
    await click(page, 'hub-sortie');
    await tid(page, 'range-screen').waitFor({ timeout: 8000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-guide="range-units"] button').length > 0, null, { timeout: 8000 });
    await sleep(300); await S('5-range'); await rules(page, '範囲えらび', { bottom: ['range-next'] });
    await click(page, 'range-next');
    await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
    await sleep(300); await S('6-stage'); await rules(page, 'ステージ', { bottom: ['stage-launch'] });
    await click(page, 'stage-launch');
    await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
    await sleep(300); await S('7-formation'); await rules(page, '出撃メンバー', { bottom: ['formation-proceed'] });
    await click(page, 'formation-proceed');
    await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
    await sleep(400); await S('8-prep'); await rules(page, '陣地づくり', { bottom: ['sortie-go'] });
  });
  await step(`[${tag}] 戦闘（ブリーフィング → はじまり）`, async () => {
    await click(page, 'sortie-go');
    await tid(page, 'briefing').waitFor({ timeout: 8000 });
    await sleep(300); await S('9-briefing');
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor();
    for (let i = 0; i < 60 && (await page.locator('[data-testid="popvideo-sortie"]').count()); i++) { await page.getByTestId('popvideo-skip').click({ force: true }).catch(() => {}); await sleep(100); }
    await sleep(900); await S('10-battle');
    await rules(page, '戦闘', { bottom: ['battle-hotbar'], strictTap: true });
  });
  await ctx.close();
  // そのほかの 画面：たいけんで ひらけるもの
  ({ ctx, page } = await newPage(opts));
  const visit = async (label, id, rdy, name, bottom = []) => step(`[${tag}] ${label}`, async () => {
    await click(page, id);
    await tid(page, rdy).waitFor({ timeout: 8000 });
    await sleep(500); await S(name); await rules(page, label, { bottom });
    // もどる
    const bk = page.getByRole('button', { name: /もどる|^もどる$/ }).first();
    await bk.dispatchEvent('click');
    await tid(page, 'home').waitFor({ timeout: 8000 }).catch(async () => { await page.getByTestId('group-back').dispatchEvent('click'); await tid(page, 'home').waitFor({ timeout: 8000 }); });
  });
  await visit('くんれんじょう', 'hub-training', 'training-screen', '11-training');
  await visit('ネコ部隊', 'hub-army', 'army-screen', '12-army');
  await visit('月の ちず', 'territory-card', 'territory-screen', '13-territory');
  await visit('研究所', 'research-card', 'research-screen', '14-research');
  await visit('パトロール', 'patrol-card', 'patrol-screen', '15-patrol');
  await visit('遠征', 'expedition-card', 'expedition-screen', '16-expedition');
  await visit('なかまの基地', 'friend-card', 'friend-screen', '17-friend');
  await visit('対戦', 'versus-card', 'versus-menu', '18-versus');
  assert.deepEqual(page.errors, [], `ページの エラー ${page.errors.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(failed === 0 ? '\nぜんぶ 合格' : `\n${failed} こ 不合格`);
process.exit(failed === 0 && !process.env.SURVEY ? 0 : failed === 0 ? 0 : 1);
