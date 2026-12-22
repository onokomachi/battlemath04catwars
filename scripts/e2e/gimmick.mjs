/**
 * ステージの しかけ・ボスの スキルの 画面の 確かめ（2026-12-17。docs/REBUILD_SPEC.md §15）。Playwright。
 *
 * 使いかた（CAT-WARS のフォルダで）:
 *   1. VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk npx vite --port 4195 --host 127.0.0.1
 *      （開発サーバで。__cwGrantEnergy は 開発のときだけ。ネコを 3ひき 出して「3びき いじょう あつまる」しかけを 見るため）
 *   2. CW_URL=http://127.0.0.1:4195 node scripts/e2e/gimmick.mjs      （写真は docs/shots/gimmick-<画面>-*.png）
 *
 * 見ること（第4章。体験版で 第1〜3章を クリアずみにして ひらく）：
 *   ・作戦説明に しかけの 一覧（アイコン・名前・どこに・こたえの ヒント）が 出る（briefing-fx）
 *   ・戦いの 中で 予告（フィールドの 点線の しるし fx-warn-mark と 知らせの 帯）が 出る
 *   ・スマホ縦：知らせは 戦場の 上の 細い帯（かさならない）・12px 未満の文字 0・押せるもの 44px いじょう
 *   ・iPad 横：これまでの 見た目の まま
 *   ・第5章いじょう（CH=ch5〜ch8。CH=ch8 など）：作戦説明に「ボスが ほんきに なる」の 1行（briefing-fx-phase2）・
 *     敵の 基地の HP を 4わりに（開発の __cwHalveEnemyBase）すると 帯に「ボスが ほんきに なった！」・2だんめの 予告が 出る
 *     （写真 docs/shots/gimmick-phase2-{iphone,ipad}.png）
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { hubTid } from './lib/hub.mjs';
import { seedTrialStamina } from './_seedStamina.mjs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW_PATH ?? '/opt/node-tools/node_modules/playwright');

const BASE = process.env.CW_URL ?? 'http://127.0.0.1:4195';
const SHOTS = (process.env.SHOTS ?? new URL('../../docs/shots/', import.meta.url).pathname).replace(/\/?$/, '/');
const APPS = ['bunsuu4', 'hissan', 'syousu', 'kakudo', 'ookiikazu', 'oresen', 'gaisu', 'bai', 'kawari', 'menseki4', 'rippoutai', 'suihei', 'karakuri'];
const ALL_GUIDES = ['sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training', 'welcome'];
const CH = process.env.CH ?? 'ch4';
const CH_NO = Number(CH.replace('ch', '')) || 4;

const browser = await chromium.launch({ args: ['--no-sandbox', '--no-proxy-server', '--proxy-bypass-list=<-loopback>'] });
let failed = 0;
let curPage = null;
const step = async (name, fn) => {
  try { await fn(); console.log('ok  ', name); } catch (e) {
    failed++; console.log('FAIL', name, '\n    ', String(e.message).split('\n').slice(0, 5).join('\n     '));
    try { await curPage?.screenshot({ path: `${SHOTS}gimmick-FAIL.png` }); } catch { /* */ }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tid = (page, id) => page.getByTestId(id);
const shot = (page, name) => page.screenshot({ path: `${SHOTS}gimmick-${name}.png` });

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
  await seedTrialStamina(ctx);
  await ctx.addInitScript(([seen, chNo]) => {
    try {
      localStorage.setItem('catwars-guide-seen-v1', JSON.stringify(seen));
      // 第1〜3章を クリアずみ・第4章まで ひらいた ことにする（学習の条件も 満たした あつかい）
      if (!localStorage.getItem('catwars-campaign')) {
        localStorage.setItem('catwars-campaign', JSON.stringify({
          state: {
            clearedChapters: Array.from({ length: chNo - 1 }, (_, i) => `ch${i + 1}`), tierCleared: [], lossStreak: {}, attempts: {}, stars: {},
            masteryMet: Array.from({ length: chNo - 1 }, (_, i) => `ch${i + 2}`), lastChapterId: `ch${chNo}`, settledBattleId: null,
          },
          version: 0,
        }));
      }
      window.__cwSkipIntro = true;
    } catch { /* */ }
  }, [ALL_GUIDES, CH_NO]);
  const page = await ctx.newPage();
  curPage = page;
  await page.route('**/fake.supabase.co/**', handle);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e.message)));
  await page.goto(`${BASE}/#trial`);
  await tid(page, 'home').waitFor({ timeout: 20000 });
  return { ctx, page };
}

async function toBriefing(page) {
  const go = async (id) => (await hubTid(page, id)).dispatchEvent('click');
  await go('hub-sortie');
  await tid(page, 'stage-screen').waitFor({ timeout: 8000 });
  await page.locator(`[data-chapter="${CH}"]`).dispatchEvent('click');
  await go('stage-launch');
  await tid(page, 'formation-screen').waitFor({ timeout: 8000 });
  await go('formation-proceed');
  await tid(page, 'sortie-go').waitFor({ timeout: 8000 });
  await go('sortie-go');
  await tid(page, 'briefing').waitFor({ timeout: 8000 });
}
async function skipSortieVideo(page) {
  const ov = page.locator('[data-testid="popvideo-sortie"]');
  for (let i = 0; i < 80 && (await ov.count()); i++) {
    const skip = page.getByTestId('popvideo-skip');
    if (await skip.count()) await skip.click({ force: true }).catch(() => {});
    await sleep(100);
  }
}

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
      if (el.closest('.app-paper') || (el.closest('[data-testid="battle-field"]') && el.closest('[data-entity]'))) continue;
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.width <= 0 || b.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${(el.getAttribute('aria-label') || el.innerText || '').trim().slice(0, 14)}(${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    return { small, tiny };
  });
  assert.equal(r.small.length, 0, `${label}: 12px 未満の文字 ${r.small.slice(0, 5).join(' / ')}`);
  assert.equal(r.tiny.length, 0, `${label}: 44px 未満の押せるもの ${r.tiny.slice(0, 6).join(' / ')}`);
}

const CASES = [
  ['iphone', { ...devices['iPhone 13'] }],
  ['ipad', { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }],
];

for (const [name, opts] of CASES.filter(([n]) => !process.env.ONLY || n === process.env.ONLY)) {
  const { ctx, page } = await newPage(opts);
  await step(`${name}: 作戦説明に しかけの 一覧（${CH}）`, async () => {
    await toBriefing(page);
    await skipSortieVideo(page);
    await tid(page, 'briefing-fx').waitFor({ timeout: 5000 });
    const rows = await tid(page, 'briefing-fx-row').count();
    assert.ok(rows >= 2, `しかけの 行が ${rows} しか ない`);
    assert.ok(await tid(page, 'briefing-fx-hint').count(), 'こたえの ヒントが ない');
    // 画面の 中に 入っている（切れていない）
    const inside = await tid(page, 'briefing-fx').evaluate((el) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth + 1; });
    assert.ok(inside, 'しかけの 欄が 画面の 横に はみ出している');
    if (CH_NO >= 5) assert.ok(await tid(page, 'briefing-fx-phase2').count(), '「ほんきに なる」の 1行が 作戦説明に ない');
    else assert.equal(await tid(page, 'briefing-fx-phase2').count(), 0, '第4章いかに「ほんき」の 1行が 出ている');
    // 2だんめの スキルは 変身するまで 見せない（一覧に 出ない）
    const names = await tid(page, 'briefing-fx-row').allInnerTexts();
    assert.ok(names.every((t) => !/こうていの いかり|ダブル サテライト|じゅうりょく ばくだん|どくの あめ/.test(t)), '2だんめの スキルが 変身の前から 見えている');
    await shot(page, `briefing-${name}`);
    await uiRules(page, `${name} 作戦説明`);
  });
  await step(`${name}: 戦いの 中の 予告（点線の しるし＋知らせの 帯）`, async () => {
    await page.getByRole('button', { name: /作戦かいし/ }).dispatchEvent('click');
    await tid(page, 'battle-hotbar').waitFor({ timeout: 8000 });
    await skipSortieVideo(page);
    // ネコを 3ひき 出す（同じ ネコの ボタンの 2回おしで 前の まん中に 出る）。第4章の 流星は 3びき いじょう あつまった ところを ねらう
    await page.evaluate(() => window.__cwGrantEnergy?.(400));
    await sleep(300);
    const troops = page.locator('[data-troop]');
    const nTroops = await troops.count();
    assert.ok(nTroops >= 3, `ネコの ボタンが ${nTroops} しか ない`);
    for (let i = 0; i < 3; i++) { await troops.nth(i).click({ force: true }); await troops.nth(i).click({ force: true }); await sleep(250); }
    // 予告は 最初の しかけの 少し前から。最長 75 秒 まつ
    await page.waitForFunction(() => document.querySelector('[data-testid="fx-warn-mark"]') && (document.querySelector('[data-testid="battle-notice"]')?.textContent ?? '').trim().length > 0, null, { timeout: 75000, polling: 50 });
    const banner = await tid(page, 'battle-notice').innerText().catch(() => '');
    console.log('     ', name, '知らせの 帯：', banner.replace(/\s+/g, ' ').slice(0, 60));
    assert.ok(banner.trim().length > 0, '予告の 知らせの 帯が 出ていない');
    const mark = await tid(page, 'fx-warn-mark').first().evaluate((el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, x: b.left, y: b.top }; });
    assert.ok(mark.w > 8 && mark.h > 8, `しるしが 小さすぎる ${JSON.stringify(mark)}`);
    await shot(page, `battle-warn-${name}`);
    if (name === 'ipad') {
      // 「2本指で〜」の案内は 知らせの 帯と かさなるので、帯が 出ている あいだは 出ない・消えたら もどる
      const both = await page.evaluate(() => !!document.querySelector('[data-testid="battle-notice"]') && !!document.querySelector('[data-testid="pinch-hint"]'));
      assert.equal(both, false, '知らせの 帯と 「2本指で〜」が いっしょに 出ている');
      await page.waitForFunction(() => !document.querySelector('[data-testid="battle-notice"]') && !!document.querySelector('[data-testid="pinch-hint"]'), null, { timeout: 30000, polling: 50 });
    }
    if (name === 'iphone') {
      // 知らせは 戦場の 上の 細い帯（戦場の 中に あって 問題カードと かさならない）
      const msg = await page.evaluate(() => {
        const f = document.querySelector('[data-guide="field"]')?.getBoundingClientRect();
        const h = document.querySelector('[data-testid="hand"]')?.getBoundingClientRect();
        return f && h ? { fieldBottom: f.bottom, handTop: h.top } : null;
      });
      assert.ok(!msg || msg.fieldBottom <= msg.handTop + 1, '戦場と 問題カードが かさなっている');
    }
    await uiRules(page, `${name} 戦闘`);
    assert.equal(page.errors.length, 0, `エラー: ${page.errors.join(' | ')}`);
  });
  if (CH_NO >= 5) {
    await step(`${name}: 章ボスの 変身（基地の HP が 半分 →「ボスが ほんきに なった！」→ 2だんめの 予告）`, async () => {
      assert.equal(await page.evaluate(() => typeof window.__cwHalveEnemyBase), 'function', '開発サーバで 動かしてね（__cwHalveEnemyBase）');
      await page.evaluate(() => window.__cwHalveEnemyBase?.());
      // 変身の 帯（iPhone は 2びょうで きえるので 速く 読む）
      await page.waitForFunction(() => (document.querySelector('[data-testid="battle-notice"]')?.textContent ?? '').includes('ほんきに なった'), null, { timeout: 8000, polling: 30 });
      await shot(page, `phase2-${name}`);
      // 2だんめの 予告（予告の しるし。id は <章>-p2-）が 出る
      await page.waitForFunction((pre) => [...document.querySelectorAll('[data-testid="fx-warn-mark"]')].some((el) => (el.getAttribute('data-fx') ?? '').startsWith(pre)), `${CH}-p2-`, { timeout: 40000, polling: 100 });
      await uiRules(page, `${name} 変身のあと`);
      assert.equal(page.errors.length, 0, `エラー: ${page.errors.join(' | ')}`);
    });
  }
  await ctx.close();
}

await browser.close();
console.log(failed ? `\n${failed} 件 しっぱい` : '\nすべて 成功');
process.exit(failed ? 1 : 0);
