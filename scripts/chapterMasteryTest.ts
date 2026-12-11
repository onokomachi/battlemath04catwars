/**
 * 章の「ひらく条件」（学習の熟達）の試験（2026-12-11）。  npm run test:chapters
 *   BALANCE=1 npm run test:chapters   … ふつうの子が 何日で 各章の条件に とどくか（ドキュメントの表）。数秒
 * サーバの関数・通信は 使わない（サーバの熟達は `setMasterySource` で わたす）。
 *
 *   [1] きまり：割合の表（第1章 0／第2章 10％ … 第8章 70％）・要る数・項目の上限 90・ぴったりの境目
 *   [2] 数え方：開いている単元だけ・閉じた単元の熟達は 数えない・サーバ／端末の数え方・同じ項目は 1つ
 *   [3] 読めないとき：名乗っていて 範囲／サーバの記録が 無い → 閉じる・開いている単元が 0 → 条件なし（でも のこさない）
 *   [4] 章の開放（ストア）：前の章 ＋ 条件・クリアずみは 閉じない・デモは 全部 開く・第1章は いつも 開く・むずかしい／げきむず は そのまま
 *   [5] sticky：一度 満たした章は のこる（まちがえても・単元が ふえても・サーバが 読めなくても）・自動で のこる・読めないときは のこさない
 *   [6] むかしの セーブ：学習の条件より前の セーブで 遊べていた 章は 開いたまま
 *   [7] 通信しない・記録の形は かえない（ソースを見る）・サーバに送るセーブの大きさ
 *   [8] 画面：閉じた章に わけ・進み具合・れんしゅうする場所（ソース）
 */
import { memLocal } from './lib/memStorage';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MASTERY_ITEMS_CAP, masteryRatioFor, masteryProgress, chapterMastery, masteryLockNote, masteryMeaning, setMasterySource, useMasterySource, masteredByApp,
  type MasteryInput,
} from '../catwars/learn/chapterMastery';
import { PACK_UNITS, unitSkillIds } from '../catwars/learn/gradePack';
import { useCampaignStore, grandfatheredChapters } from '../catwars/store/useCampaignStore';
import { useStudyStore } from '../catwars/store/useStudyStore';
import { CAMPAIGN } from '../catwars/data/campaign';
import { DEMO_KEY } from '../catwars/portal/demoMode';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { exportBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES } from '../catwars/portal/saveBundle';
import { DetRNG } from '../catwars/sim/rng';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');

const keys = PACK_UNITS.map((u) => u.key);
const appOf = (k: string) => PACK_UNITS.find((u) => u.key === k)!.appId;
/** 単元 k の 先頭 n 項目を サーバで 熟達にした記録 */
const serverMastered = (k: string, n: number): Record<string, string[]> => ({ [appOf(k)]: unitSkillIds(k).slice(0, n) });
const local = (scope: string[] | null, perfect: Record<string, number> = {}): MasteryInput => ({ named: false, server: null, scope, scopeDown: false, perfect });
const named = (scope: string[] | null, server: Record<string, string[]> | null, scopeDown = false): MasteryInput => ({ named: true, server, scope, scopeDown, perfect: {} });
const ch = (no: number, inp: MasteryInput) => chapterMastery(no, masteryProgress(inp));
const reset = () => {
  useCampaignStore.getState().reset();
  useStudyStore.getState().reset();
  setMasterySource({ named: false, server: null, scope: null, scopeDown: false });
  memLocal.removeItem(DEMO_KEY);
};

console.log('[1] きまり');
{
  const ratios = CAMPAIGN.map((c) => masteryRatioFor(c.no));
  check(CAMPAIGN.length === 8, '章は 8つ');
  check(JSON.stringify(ratios) === JSON.stringify([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]), `割合：第1章 0／第2章 10％ … 第8章 70％（${ratios.join('・')}）`);
  check(ratios.every((r, i) => i === 0 || r > ratios[i - 1]) && masteryRatioFor(9) === 0.7, '章が すすむほど きびしい・第8章いじょうは 70％');
  const u = 'fraction';
  const total = unitSkillIds(u).length;                                   // 40
  const need = (no: number) => ch(no, local([u])).need;
  check(total === 40 && need(1) === 0 && need(2) === 4 && need(5) === 16 && need(8) === 28, `1単元（${total}項目）：第2章 4・第5章 16・第8章 28（${[1, 2, 3, 4, 5, 6, 7, 8].map(need).join('・')}）`);
  const ok = ch(2, local([u], Object.fromEntries(unitSkillIds(u).slice(0, 4).map((s) => [`${u}/${s}`, 3]))));
  const ng = ch(2, local([u], Object.fromEntries(unitSkillIds(u).slice(0, 3).map((s) => [`${u}/${s}`, 3]))));
  check(ok.met && !ng.met && ng.remaining === 1, 'ちょうど 4こで ひらく・3こでは あと 1こ');
  const two = ch(2, local([u, 'suihei'], Object.fromEntries(unitSkillIds(u).slice(0, 4).map((s) => [`${u}/${s}`, 3]))));
  check(two.need === Math.ceil((40 + unitSkillIds('suihei').length) * 0.1) && !two.met, '単元を ふやすと 要る数も ふえる（割合は おなじ）');
  const all = ch(8, local(null));
  check(all.total === MASTERY_ITEMS_CAP && all.need === Math.ceil(MASTERY_ITEMS_CAP * 0.7), `全単元ひらいても 上限 ${MASTERY_ITEMS_CAP} こぶん（第8章 ${all.need}こ）`);
  check(ch(1, local(null)).met && ch(1, named(null, null)).met, '第1章は いつも 条件なし（読めなくても）');
}

console.log('[2] 数え方');
{
  // 閉じた単元の熟達は 数えない・開いている単元だけで 割合を 出す
  const a = ch(8, named(['fraction'], { ...serverMastered('fraction', 40), ...serverMastered('suihei', 35) }));
  check(a.basis === 'server' && a.total === 40 && a.done === 40 && a.met, '名乗っている：サーバの熟達で 数える・閉じている単元（垂直・平行）は 数えない');
  const b = ch(2, named(['fraction'], serverMastered('suihei', 35)));
  check(b.done === 0 && b.need === 4 && !b.met, '閉じている単元だけ 熟達していても 開かない（先生が まだ ひらいていない単元は 数に入らない）');
  const c = ch(5, named(['fraction'], serverMastered('fraction', 16)));
  check(c.met && c.remaining === 0 && !ch(5, named(['fraction'], serverMastered('fraction', 15))).met, '第5章（40％）＝16こで ちょうど');
  // 端末：まちがえずに 3回
  const perfect2 = Object.fromEntries(unitSkillIds('fraction').slice(0, 4).map((s) => [`fraction/${s}`, 2]));
  check(ch(2, local(['fraction'], perfect2)).done === 0, '端末：2回では 熟達に ならない（3回から。かけらと おなじ）');
  const fromServerOnly = ch(2, local(['fraction'], {}));
  check(fromServerOnly.basis === 'local', '名乗っていない：端末の数え方');
  // 同じ項目（わり算の筆算の 共通の項目）は 1つ
  const both = masteryProgress(named(['div1', 'div2'], serverMastered('div1', 5)));
  const div1 = unitSkillIds('div1'), div2 = unitSkillIds('div2');
  const union = new Set([...div1, ...div2]).size;
  check(both.rawTotal === union && union < div1.length + div2.length, `÷1けた／÷2けたで 共通の項目は 1つと 数える（${div1.length}＋${div2.length} → ${union}）`);
  check(masteredByApp({ a: { mastered: ['x'] }, b: {} as never })!.b.length === 0 && masteredByApp(null) === null, 'サーバの記録 → 熟達の表');
}

console.log('[3] 読めないとき・単元が 無いとき');
{
  const sv = serverMastered('fraction', 40);
  for (const [label, inp] of [
    ['範囲が まだ 読めていない', named(null, sv)],
    ['サーバの記録が まだ 読めていない', named(['fraction'], null)],
    ['単元の開け閉めが 読めない（きょうの覚えも 無い）', named(['fraction'], sv, true)],
  ] as const) {
    const m = ch(8, inp);
    check(m.status === 'unknown' && !m.met && !m.sticky, `名乗っていて ${label} → 閉じる（のこさない）`);
  }
  check(/つうしん/.test(masteryLockNote(ch(8, named(null, null)))), '読めないときの 文：「つうしんが うまく いかないよ」');
  const none = ch(8, named([], {}));
  check(none.status === 'none' && none.met && !none.sticky && none.need === 0, '開いている単元が 0：条件なし（出撃は 関門が 止める）・でも「ひらいた」しるしは のこさない');
  const none2 = ch(8, local([]));
  check(none2.status === 'none' && none2.met && !none2.sticky, '体験版で 出している単元が 0：おなじ');
  check(masteryLockNote(ch(4, local(['fraction']))) === 'ひらいている 単元の 項目を あと 12こ 熟達すると ひらく', '文：ひらいている 単元の 項目を あと N こ 熟達すると ひらく');
  check(/5もん れんぞく/.test(masteryMeaning('server')) && /3回/.test(masteryMeaning('local')), '熟達の いみ：名乗っている＝5もん れんぞく／おためし＝3回');
}

console.log('[4] 章の開放（ストア）');
{
  reset();
  const st = () => useCampaignStore.getState();
  const [c1, c2, c3] = CAMPAIGN;
  setMasterySource({ named: true, server: {}, scope: ['fraction'], scopeDown: false });
  check(st().isUnlocked(c1.id), '第1章は いつも 開いている');
  check(!st().isUnlocked(c2.id), '前の章を クリアしていない → 第2章は 閉じている');
  st().recordResult(c1.id, true, 3);
  check(st().isPrevCleared(c2.id) && !st().isUnlocked(c2.id) && st().masteryFor(c2.id).remaining === 4, '前の章を クリアしても 熟達が たりなければ 閉じている（あと 4こ）');
  check(!st().isTierUnlocked(c2.id, 'normal') && !st().isTierUnlocked(c2.id, 'hard') && !st().isTierUnlocked(c2.id, 'extreme'), '閉じた章は 3つの段とも 閉じている');
  setMasterySource({ server: serverMastered('fraction', 4) });
  check(st().isUnlocked(c2.id) && st().isTierUnlocked(c2.id, 'normal'), '4こ 熟達 → 第2章が ひらく');
  check(!st().isUnlocked(c3.id), '第3章は まだ（前の章を クリアしていない）');
  setMasterySource({ server: serverMastered('fraction', 12) });
  check(!st().isUnlocked(c3.id), '熟達が 足りていても 前の章を クリアしないと 第3章は 閉じている');
  st().recordResult(c2.id, true, 2);
  check(st().isUnlocked(c3.id), '前の章を クリア ＋ 熟達 → 第3章が ひらく');
  // むずかしい・げきむず は 今までどおり（その章の ふつう／むずかしい を クリア）
  check(!st().isTierUnlocked(c3.id, 'hard') && (st().recordResult(c3.id, true, 1), st().isTierUnlocked(c3.id, 'hard')), 'むずかしい：その章の ふつう を クリアで ひらく（今までどおり）');
  check(st().nextChapterId() === CAMPAIGN[3].id, 'つぎの章：まだ クリアしていない 最初の章');
  // デモ
  reset();
  memLocal.setItem(DEMO_KEY, '1');
  check(CAMPAIGN.every((c) => st().isUnlocked(c.id) && st().isTierUnlocked(c.id, 'extreme')), 'デモモードは 条件なしで 全部 えらべる');
  memLocal.removeItem(DEMO_KEY);
  // おためし（端末の数え方）
  reset();
  setMasterySource({ named: false, scope: ['fraction'] });
  st().recordResult(c1.id, true, 3);
  check(!st().isUnlocked(c2.id), 'おためし：条件が たりなければ 閉じる');
  useStudyStore.setState({ perfect: Object.fromEntries(unitSkillIds('fraction').slice(0, 4).map((s) => [`fraction/${s}`, 3])) });
  check(st().isUnlocked(c2.id), 'おためし：端末の数え方（3回）で 開く');
}

console.log('[5] sticky');
{
  reset();
  const st = () => useCampaignStore.getState();
  const [c1, c2, c3] = CAMPAIGN;
  st().recordResult(c1.id, true, 3);
  setMasterySource({ named: true, scope: ['fraction'], scopeDown: false, server: serverMastered('fraction', 4) });
  check(st().masteryMet.includes(c2.id) && !st().masteryMet.includes(c3.id), '満たした章は 自動で のこる（画面を ひらかなくても）');
  // 熟達が へった・単元が ふえた・サーバが 読めない → 閉じなおさない
  setMasterySource({ server: serverMastered('fraction', 0) });
  check(st().isUnlocked(c2.id), 'サーバの熟達が へっても 閉じなおさない');
  setMasterySource({ scope: keys, server: serverMastered('fraction', 4) });
  check(st().isUnlocked(c2.id), '先生が 単元を ふやして 割合が 下がっても 閉じなおさない');
  setMasterySource({ server: null, scopeDown: true });
  check(st().isUnlocked(c2.id), '読めなくなっても 開いたまま');
  check(st().masteryFor(c3.id).met === false, 'まだ 満たしていない章は 読めないとき 閉じる');
  // 読めないとき・単元が 0 のときは のこさない
  reset();
  setMasterySource({ named: true, scope: null, server: serverMastered('fraction', 40), scopeDown: false });
  check(st().masteryMet.length === 0, '範囲が 読めていないあいだは のこさない');
  setMasterySource({ scope: [], server: {} });
  check(st().masteryMet.length === 0, '開いている単元が 0 のときは のこさない（あとで 単元が ひらいたとき 条件を 見る）');
  // 端末（おためし）の記録でも 自動で のこる
  reset();
  setMasterySource({ named: false, scope: ['fraction'], scopeDown: false, server: null });
  useStudyStore.setState({ perfect: Object.fromEntries(unitSkillIds('fraction').slice(0, 8).map((s) => [`fraction/${s}`, 3])) });
  check(st().masteryMet.includes(CAMPAIGN[1].id) && st().masteryMet.includes(CAMPAIGN[2].id) && !st().masteryMet.includes(CAMPAIGN[3].id), 'おためし：記録が ふえたら 自動で のこす（8こ＝第3章まで）');
  const before = st().masteryMet;
  useStudyStore.getState().record('fraction', unitSkillIds('fraction')[20], true);
  check(st().masteryMet === before, '変わらないときは 書かない');
  // クリアずみは 閉じない
  reset();
  st().recordResult(CAMPAIGN[0].id, true, 1); st().recordResult(CAMPAIGN[1].id, true, 1);
  check(st().isUnlocked(CAMPAIGN[1].id), 'クリアずみの章は 条件が 足りなくても 閉じない');
  // サーバのセーブに のこる
  reset();
  setMasterySource({ named: false, scope: ['fraction'] });
  useStudyStore.setState({ perfect: Object.fromEntries(unitSkillIds('fraction').slice(0, 4).map((s) => [`fraction/${s}`, 3])) });
  const saved = JSON.parse(memLocal.getItem(SAVE_KEYS.campaign) ?? '{}').state;
  check(Array.isArray(saved?.masteryMet) && saved.masteryMet.includes(CAMPAIGN[1].id), 'masteryMet は セーブ（サーバに送る セーブにも）に のこる');
}

console.log('[6] むかしの セーブ');
{
  const ids = (n: number) => CAMPAIGN.slice(0, n).map((c) => c.id);
  check(JSON.stringify(grandfatheredChapters([])) === JSON.stringify(ids(1)), 'むかしの セーブ（クリア 0）：第1章だけ（第2章は 前の章の クリアが 先）');
  check(JSON.stringify(grandfatheredChapters(ids(3))) === JSON.stringify(ids(4)), 'むかしの セーブ（第3章までクリア）：第4章まで 開いたまま');
  check(grandfatheredChapters(ids(8)).length === 8, '全クリア：8つ');
  // 実際に 読みこむ（masteryMet の 無い セーブ）
  memLocal.setItem(SAVE_KEYS.campaign, JSON.stringify({ state: { clearedChapters: ids(2), tierCleared: [], lossStreak: {}, attempts: {}, stars: {}, lastChapterId: CAMPAIGN[0].id, settledBattleId: null }, version: 0 }));
  await useCampaignStore.persist.rehydrate();
  check(JSON.stringify(useCampaignStore.getState().masteryMet) === JSON.stringify(ids(3)), 'masteryMet の 無い セーブを 読みこむと 遊べていた 章（クリア＋次の1つ）が 入る');
  memLocal.setItem(SAVE_KEYS.campaign, JSON.stringify({ state: { clearedChapters: [], masteryMet: [] }, version: 0 }));
  await useCampaignStore.persist.rehydrate();
  check(useCampaignStore.getState().masteryMet.length === 0, '新しいセーブ（masteryMet が ある）には 足さない');
  reset();
}

console.log('[7] 通信しない・記録の形は かえない');
{
  const cm = src('catwars/learn/chapterMastery.ts');
  const imports = [...cm.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  check(!imports.some((i) => /supabase|answerSync|saveSync|usePortal|outbox|gate/.test(i)) && !/\bfetch\(|flushEvents|spendStamina|fetchSanmon|loadCatwarsSave|saveCatwarsSave/.test(cm), 'chapterMastery は 通信の部品を 読まない（サーバの記録は usePortal が すでに 読んだものを わたす）');
  const cs = src('catwars/store/useCampaignStore.ts');
  check(!/flushEvents|fetch\(|answerSync|saveSync|usePortal/.test(cs), 'useCampaignStore も 通信しない');
  const up = src('catwars/portal/usePortal.ts');
  const calls = (up.match(/setMasterySource\(/g) ?? []).length;
  check(calls >= 4 && /masteredByApp\(r\.status\.apps\)/.test(up), 'usePortal は 読んだ記録を わたすだけ（新しい通信なし）');
  const bridge = src('catwars/bridge.ts');
  check(!/chapterMastery/.test(bridge) && !/chapterMastery/.test(src('catwars/portal/answerSync.ts')), '送る記録の形（bridge・answerSync）は さわっていない');
  reset();
  useCampaignStore.setState({ masteryMet: CAMPAIGN.map((c) => c.id), clearedChapters: CAMPAIGN.map((c) => c.id) });
  const sz = measureBundle(exportBundle());
  check(sz.byStore.campaign > 0 && sz.total <= SAVE_BUNDLE_TARGET_BYTES, `サーバに送る セーブ：全章 のこしても campaign ${sz.byStore.campaign} バイト・ぜんぶで ${sz.total} バイト（めやす ${SAVE_BUNDLE_TARGET_BYTES}）`);
  reset();
}

console.log('[8] 画面');
{
  const ss = src('catwars/components/game/StageSelectScreen.tsx');
  check(/mastery-lock/.test(ss) && /masteryFor\(selected\.id\)/.test(ss) && /isPrevCleared/.test(ss), '閉じた章に わけ（前の章／熟達）と 進み具合を 出す');
  check(/くんれんじょう/.test(ss) && /onTraining/.test(ss), 'れんしゅうする場所（くんれんじょう・単元アプリ）を 案内する');
  check(/ensureScope\(\)/.test(ss), '名乗っている子は 開いている単元を 読みなおしてから 数える');
  check(/onTraining=/.test(src('catwars/components/CatWars.tsx')) && /'prep' \| 'stage'/.test(src('catwars/components/CatWars.tsx')), 'ステージえらびから くんれんじょうへ いって もどれる');
  check(!/text-\[1[01]px\]|text-white\/40/.test(ss), '12px 未満・薄い字を 使わない');
}

// ── BALANCE=1：ふつうの子が 何日で 条件に とどくか ─────────────────────────────
if (process.env.BALANCE === '1') {
  console.log('\n[B] 到達の見こみ（学校のある日で 数える）');
  const RUNS = Number(process.env.RUNS ?? 200);
  const scopes: Array<{ label: string; units: string[] }> = [
    { label: '1単元', units: keys.slice(0, 1) },
    { label: '2単元', units: keys.slice(0, 2) },
    { label: '3単元', units: keys.slice(0, 3) },
    { label: '全12単元', units: keys },
  ];
  /** 項目ごとの 正答率（0.55〜0.95 でばらつく。平均 meanAcc）。れんしゅうで すこしずつ のびる */
  const itemP = (rng: DetRNG, mean: number) => Math.max(0.35, Math.min(0.97, mean + (rng.next() - 0.5) * 0.4));
  interface Mode { label: string; perDay: number; acc: number; rule: 'streak5' | 'times3'; pick: 'focus' | 'omakase' | 'random' }
  const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

  /** 1人が 毎日 perDay もん とく。熟達した項目の数が 要る数に とどくまでの日数（週5日。最大 200日） */
  function daysToNeed(m: Mode, nItems: number, needs: number[], seed: number): number[] {
    const rng = new DetRNG(seed);
    const p = Array.from({ length: nItems }, () => itemP(rng, m.acc));
    const streak = new Array(nItems).fill(0), tries = new Array(nItems).fill(0), good = new Array(nItems).fill(0);
    const mastered = new Array(nItems).fill(false);
    let count = 0;
    const out = needs.map(() => Infinity);
    for (let day = 1; day <= 200; day++) {
      for (let q = 0; q < m.perDay; q++) {
        let i: number;
        if (m.pick === 'focus') {
          // 単元アプリ・くんれんじょうで 1つの項目を 熟達するまで つづけて とく（先生が いまの単元を すすめるときの ふつうの使い方）
          i = mastered.findIndex((x) => !x);
          if (i < 0) break;
        } else if (m.pick === 'omakase') {
          // まだ 熟達していない 項目から（つづけて ノーミスが 少ないものを 先に）
          const open = mastered.map((x, k) => (x ? -1 : k)).filter((k) => k >= 0);
          if (open.length === 0) break;
          const minS = Math.min(...open.map((k) => streak[k]));
          const pool = open.filter((k) => streak[k] === minS);
          i = pool[rng.int(pool.length)];
        } else i = rng.int(nItems);
        if (mastered[i]) continue;
        const pe = Math.min(0.97, p[i] + 0.01 * Math.min(tries[i], 8));
        const hit = rng.next() < pe;
        tries[i]++;
        if (hit) { streak[i]++; good[i]++; } else streak[i] = 0;
        const done = m.rule === 'streak5' ? streak[i] >= 5 : good[i] >= 3;
        if (done && !mastered[i]) { mastered[i] = true; count++; }
      }
      needs.forEach((n, k) => { if (out[k] === Infinity && count >= n) out[k] = day; });
      if (out[needs.length - 1] !== Infinity) break;
    }
    return out;
  }
  const modes: Mode[] = [
    { label: '名乗っている・ふつう（1日20もん・正答率 .75・項目を 1つずつ 熟達まで）', perDay: 20, acc: 0.75, rule: 'streak5', pick: 'focus' },
    { label: '名乗っている・ゆっくり（1日10もん・正答率 .7・項目を 1つずつ 熟達まで）', perDay: 10, acc: 0.7, rule: 'streak5', pick: 'focus' },
    { label: '名乗っている・がんばる（1日40もん・正答率 .85・項目を 1つずつ 熟達まで）', perDay: 40, acc: 0.85, rule: 'streak5', pick: 'focus' },
    { label: '名乗っている・いちばん おそい形（1日10もん・正答率 .7・ぜんぶの項目に ばらまく）', perDay: 10, acc: 0.7, rule: 'streak5', pick: 'random' },
    { label: '名乗っている・おまかせで ばらまく（1日20もん・正答率 .75・熟達していない 項目を 順ぐりに）', perDay: 20, acc: 0.75, rule: 'streak5', pick: 'omakase' },
    { label: 'おためし（戦いの もんだい 1日25もん・正答率 .7・3回）', perDay: 25, acc: 0.7, rule: 'times3', pick: 'random' },
  ];
  for (const m of modes) {
    console.log(`\n  ${m.label}\n  （数字＝学校のある日の数（週5日として 週 ＝ 日÷5）。中央値［9割の子が とどく日］。ひらくまでの 日数は 条件だけを 見たもの）`);
    console.log(`  ${'範囲'.padEnd(8)}${CAMPAIGN.slice(1).map((c) => `第${c.no}章`.padStart(12)).join('')}`);
    for (const sc of scopes) {
      const prog = masteryProgress(local(sc.units));
      const needs = CAMPAIGN.slice(1).map((c) => chapterMastery(c.no, prog).need);
      const runs: number[][] = [];
      for (let r = 0; r < RUNS; r++) runs.push(daysToNeed(m, prog.rawTotal, needs, 9000 + r));
      const cells = needs.map((_, k) => {
        const col = runs.map((x) => x[k]);
        const med = median(col), p90 = pct(col, 0.9);
        return `${med === Infinity ? '—' : med}日[${p90 === Infinity ? '—' : p90}]`.padStart(12);
      });
      console.log(`  ${(sc.label + `(${prog.rawTotal})`).padEnd(10)}${cells.join('')}`);
    }
    console.log(`  要る数      ${scopes.map((sc) => { const prog = masteryProgress(local(sc.units)); return `${sc.label}:第2章${chapterMastery(2, prog).need}／第8章${chapterMastery(8, prog).need}こ`; }).join('　')}`);
  }
}

console.log(fails === 0 ? '\n✅ 章の学習の条件：すべて 通った' : `\n❌ ${fails} 件 通らなかった`);
if (fails > 0) process.exit(1);
