/**
 * 学級の子（名乗り）で、SOL の「大きい数・折れ線グラフ・角」が 閉じていて、区画を まだ 1つも ひらいていない → それでも 第1章に 出撃できる（2026-12-23 学級で 起きた）。
 * 使いかたは chapter-auto.mjs と 同じ（CW_URL を わたす）。写真は docs/shots/first-region-*.png
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4191';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const OPEN = ['bignum', 'graph', 'angle'];

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}first-region-FAIL.png` }); } catch { /* */ }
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
    case 'my_closed_apps': return json(['teamcard', 'ookiikazu', 'oresen', 'kakudo', 'timss4']);
    case 'sanmon_status': return json({ stamina: 60, earned_today: 0, apps: {}, towns: {} });
    case 'sanmon_spend': return json({ ok: true, stamina: 55 });
    case 'sanmon_town_open_list': return json([]);
    default: return json(fn.startsWith('my_') ? [] : null);
  }
}
const tid = (page, id) => page.getByTestId(id);

async function newPage(contextOptions, seeds = {}) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(([seen, s]) => {
    try {
      localStorage.setItem('lak_student_v1', JSON.stringify({ studentId: 'stu-e2e', joinCode: '4-2', number: 12 })); localStorage.setItem('lak_join_choice_v1', 'named'); localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen)); window.__cwSkipIntro = true;
      if (!localStorage.getItem('__cwSeeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('__cwSeeded', '1'); }
    } catch { /* */ }
  }, [ALL_GUIDES, seeds]);
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/`);
  await tid(page, 'home').waitFor({ timeout: 20000 });
  return { ctx, page };
}

/** 12px 未満の文字・44px 未満の押せる所（解答画面の白い紙・体験の帯は 数えない） */
async function uiRules(page, label) {
  const r = await page.evaluate(() => {
    const small = []; const tiny = [];
    const skip = (el) => el.closest('.app-paper') || el.closest('svg') || el.closest('[data-lak="trial-banner"]') || el.closest('[aria-hidden=true]');
    const visible = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || skip(el) || !visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11.99) small.push(`${n.textContent.trim().slice(0, 20)}(${fs}px)`);
    }
    for (const el of document.querySelectorAll('button, a[href], [role=button], [role=radio], [role=tab], input, select')) {
      if (skip(el) || !visible(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 20)}(${Math.round(b.width)}x${Math.round(b.height)})`);
    }
    return { small, tiny };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せる所 ${r.tiny.slice(0, 5).join(' / ')}`);
}

/** 戦闘に入って 手札の もんだいの 単元を n回ぶん 引きなおして 集める（「べつの もんだい」は 答えを 出す前なら 何度でも） */
async function sampleUnits(page, n) {
  await tid(page, 'formation-proceed').dispatchEvent('click');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await tid(page, 'sortie-go').dispatchEvent('click');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
  await tid(page, 'battle-hotbar').waitFor();
  for (let i = 0; i < 80 && (await page.locator('[data-testid="popvideo-sortie"]').count()); i++) {
    if (await page.getByTestId('popvideo-skip').count()) await page.getByTestId('popvideo-skip').click({ force: true }).catch(() => {});
    await sleep(100);
  }
  await sleep(500);
  const seen = new Set();
  const read = async () => { for (const u of await page.locator('[data-testid="hand"] [data-unit]').evaluateAll((els) => els.map((e) => e.getAttribute('data-unit')))) seen.add(u); };
  await read();
  await page.locator('[data-testid="hand"] button[data-band]').first().dispatchEvent('click');
  await tid(page, 'quiz-overlay').waitFor({ timeout: 8000 });
  for (let i = 0; i < n; i++) {
    await tid(page, 'swap').dispatchEvent('click');
    await sleep(40);
    await read();
  }
  return seen;
}

const { ctx, page } = await newPage({ viewport: { width: 1180, height: 820 } });
await step('[1] 章の画面：先生が ひらいていない と 言わない・出題の 単元は 3区画', async () => {
  await (await hubTid(page, 'hub-sortie')).dispatchEvent('click');
  await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
  await tid(page, 'chapter-units-list').waitFor({ timeout: 8000 });
  assert.equal((await tid(page, 'chapter-units-list').innerText()).split('\n').filter((x) => x.trim()).length, 3);
  assert.doesNotMatch(await tid(page, 'chapter-units').innerText(), /せんせい|先生/);
  await page.screenshot({ path: `${SHOTS}first-region-stage.png` });
});
await step('[2] 第1章に 出撃して 戦闘が はじまる・もんだいは 3区画だけ', async () => {
  await page.locator('[data-chapter="ch1"]').dispatchEvent('click');
  await tid(page, 'stage-launch').dispatchEvent('click');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  const seen = await sampleUnits(page, 15);
  assert.ok(seen.size >= 1 && [...seen].every((u) => OPEN.includes(u)), `${[...seen]}`);
  assert.equal(page.errors.length, 0, page.errors.join('|'));
});
await ctx.close(); await browser.close();
console.log(failed ? `\n${failed} こ 失敗` : '\nぜんぶ 合格'); process.exit(failed ? 1 : 0);
