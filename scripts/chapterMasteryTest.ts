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
  REGIONS_FOR_CHAPTER, regionsForChapter, regionsNeededFor, regionProgress, setRegionProvider,
  type MasteryInput,
} from '../catwars/learn/chapterMastery';
import { UNMASTERED_WEIGHT, itemMastered, weightOfItem, pickWeighted } from '../catwars/learn/weakFirst';
import { chapterRegionView, type RegionGate } from '../catwars/territory/core';
import { REGIONS } from '../catwars/territory/regions';
import { SANMON_UNITS } from 'learning-app-kit/sanmon';
import { loadPack } from '../catwars/learn/gradePack';
import { PACK_UNITS, unitSkillIds } from '../catwars/learn/gradePack';
import { useCampaignStore, grandfatheredChapters } from '../catwars/store/useCampaignStore';
import { useStudyStore } from '../catwars/store/useStudyStore';
import { CAMPAIGN } from '../catwars/data/campaign';
import { DEMO_KEY } from '../catwars/portal/demoMode';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { exportBundle, measureBundle, SAVE_BUNDLE_RAW_BYTES } from '../catwars/portal/saveBundle';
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
  check(sz.byStore.campaign > 0 && sz.total <= SAVE_BUNDLE_RAW_BYTES, `サーバに送る セーブ：全章 のこしても campaign ${sz.byStore.campaign} バイト・ぜんぶで ${sz.total} バイト（めやす ${SAVE_BUNDLE_RAW_BYTES}）`);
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


console.log('[9] 章と 区画（2026-12-17）：ひらいた 区画の 数・ひらける 数で 上限・読めないときは 閉じる');
{
  check(CAMPAIGN.length === 8 && REGIONS.length === 15, '章は 8つ・区画は 15');
  const table = CAMPAIGN.map((c) => regionsForChapter(c.no));
  check(JSON.stringify(table) === JSON.stringify([0, 3, 4, 6, 7, 9, 10, 12]), `要る 区画の 数：第1章 0・第2章 3 … 第8章 12（${table.join('・')}）`);
  check(table.every((n, i) => i === 0 || n >= table[i - 1]) && regionsForChapter(9) === 12 && REGIONS_FOR_CHAPTER.length === 9, '章が すすむほど ふえる・第8章いじょうは 12');
  const always = SANMON_UNITS.filter((u) => u.alwaysOpen && PACK_UNITS.some((p) => p.key === u.key)).map((u) => u.key);
  check(always.length === 3 && regionsForChapter(2) <= always.length, `はじめから ひらいている 区画は ${always.length}つ（${always.join('・')}）：第2章までは 区画を ふやさなくても ひらける`);
  check(regionsNeededFor(8, 15) === 12 && regionsNeededFor(8, 5) === 5 && regionsNeededFor(8, 0) === 0 && regionsNeededFor(2, 2) === 2 && regionsNeededFor(1, 15) === 0, 'ひらける 区画の 数で 上限を かける（先生が 閉じて 5つしか ひらけないなら 第8章も 5つで よい）');

  // 純粋：章の 条件（熟達 ＋ 区画）
  const mp = masteryProgress(local(['fraction'], Object.fromEntries(unitSkillIds('fraction').slice(0, 40).map((s) => [`fraction/${s}`, 3]))));   // 熟達は ぜんぶ
  const rp = (open: number, available = 15) => regionProgress({ ...local(null), regions: { open, available } });
  check(chapterMastery(2, mp, rp(3)).met && !chapterMastery(2, mp, rp(2)).met, '第2章：熟達が そろっていても 区画が 2つなら 閉じる・3つで ひらく');
  check(chapterMastery(2, mp, rp(2)).regionRemaining === 1 && chapterMastery(8, mp, rp(5)).regionRemaining === 7 && chapterMastery(8, mp, rp(12)).met, '区画の あと いくつ（第8章は 12）');
  check(chapterMastery(8, mp, rp(5, 5)).met, '先生が 閉じて ひらける 区画が 5つ → 5つ ひらいて いれば 第8章も ひらく（行きどまりに しない）');
  const noMas = masteryProgress(local(['fraction']));   // 熟達 0
  check(!chapterMastery(2, noMas, rp(3)).met && chapterMastery(2, noMas, rp(3)).regionMet && !chapterMastery(2, noMas, rp(3)).masteryMet, '区画が そろっても 熟達が まだなら 閉じる（どちらが たりないかも わかる）');
  check(chapterMastery(1, noMas, rp(0)).met, '第1章は いつも ひらく（区画 0 でも）');
  check(!chapterMastery(3, mp, regionProgress({ ...local(null), regions: null })).met && !chapterMastery(3, mp, regionProgress({ ...local(null), regions: null })).sticky, '区画が まだ 読めていない（null）→ 閉じる・のこさない');
  check(chapterMastery(3, mp, regionProgress({ ...local(null), regions: { open: 0, available: 0 } })).met, 'ひらける 区画が 0（先生が ぜんぶ 閉じた）→ 区画の 条件なし（出撃の関門が 先に 止める）');
  check(chapterMastery(4, mp, rp(2)).sticky === false && chapterMastery(4, mp, rp(6)).sticky === true, 'sticky：満たしたときだけ のこす');
  const legacy = chapterMastery(4, masteryProgress(local(['fraction'])));
  check(legacy.regionMet && legacy.regionNeed === 0 && legacy.met === false, '区画の 材料が 無いとき（差しこみ前）は 区画の 条件を 見ない（むかしと おなじ）');
  // 文
  const m1 = chapterMastery(3, noMas, rp(4));
  const m2 = chapterMastery(3, mp, rp(2));
  const m3 = chapterMastery(3, noMas, rp(2));
  check(/熟達すると ひらく$/.test(masteryLockNote(m1)) && !/区画/.test(masteryLockNote(m1)), '熟達だけ たりない：「項目を あと n こ 熟達すると ひらく」');
  check(masteryLockNote(m2) === '月の ちずで 区画を あと 2こ ひらくと ひらく', `区画だけ たりない：「月の ちずで 区画を あと n こ ひらくと ひらく」（${masteryLockNote(m2)}）`);
  check(/熟達して、月の ちずで 区画を あと 2こ ひらくと ひらく$/.test(masteryLockNote(m3)), '両方：「熟達して、月の ちずで 区画を … ひらくと ひらく」');
  check(/つうしん/.test(masteryLockNote(chapterMastery(3, mp, regionProgress({ ...local(null), regions: null })))), '区画が 読めないときの 文：「つうしんが うまく いかないよ」');

  // ストア：区画の 数え方を 差しこむ
  reset();
  let open = 3;
  let known = true;
  setRegionProvider(() => (known ? { open, available: 15 } : null));
  const st = useCampaignStore.getState();
  const c2 = CAMPAIGN[1].id, c3 = CAMPAIGN[2].id;
  const done = Object.fromEntries(unitSkillIds('fraction').map((sid) => [`fraction/${sid}`, 3]));
  useStudyStore.setState({ perfect: done });
  setMasterySource({ named: false, server: null, scope: ['fraction'], scopeDown: false });
  useCampaignStore.setState({ clearedChapters: [CAMPAIGN[0].id] });
  check(st.isUnlocked(c2), '章（ストア）：第2章は 前の章 ＋ 熟達 ＋ 区画 3つで ひらく');
  useCampaignStore.setState({ clearedChapters: [CAMPAIGN[0].id, c2] });
  check(!useCampaignStore.getState().isUnlocked(c3) && useCampaignStore.getState().masteryFor(c3).regionRemaining === 1, '第3章は 区画が 3つだと あと 1つ たりなくて 閉じる');
  open = 4; setMasterySource({ scope: ['fraction'] });
  check(useCampaignStore.getState().isUnlocked(c3), '区画が 4つに ふえたら 第3章が ひらく');
  useCampaignStore.getState().noteMastery();
  check(useCampaignStore.getState().masteryMet.includes(c3), '満たした章は masteryMet に 自動で のこる（sticky）');
  open = 3; known = false;
  setMasterySource({ scope: ['fraction'] });
  check(useCampaignStore.getState().isUnlocked(c3) && useCampaignStore.getState().masteryFor(c3).met, '一度 ひらいた章は 区画が へっても・読めなくなっても 閉じなおさない');
  const c4 = CAMPAIGN[3].id;
  useCampaignStore.setState({ clearedChapters: [CAMPAIGN[0].id, c2, c3] });
  check(!useCampaignStore.getState().isUnlocked(c4) && useCampaignStore.getState().masteryFor(c4).regionStatus === 'unknown', '読めていない間は まだの 章を ひらかない（閉じる）');
  useCampaignStore.getState().noteMastery();
  check(!useCampaignStore.getState().masteryMet.includes(c4), '読めていない間は のこさない');
  known = true; open = 6;
  check(useCampaignStore.getState().isUnlocked(c4), '読めて 区画が 6つ → 第4章が ひらく');
  // デモは 条件なし
  memLocal.setItem(DEMO_KEY, '1');
  check(CAMPAIGN.every((c) => useCampaignStore.getState().isUnlocked(c.id)), 'デモは ぜんぶ ひらく（区画の 条件も 見ない）');
  memLocal.removeItem(DEMO_KEY);
  setRegionProvider(null);
  reset();
}

console.log('[10] 区画の 判定（純粋）：章の 出題の 単元');
{
  const keysAll = REGIONS.map((r) => r.key);
  const towns = (open: string[]): RegionGate => ({
    kind: 'class',
    towns: Object.fromEntries(keysAll.map((k) => [k, { open: open.includes(k), always: false }])),
  });
  const none = { open: [] as string[] };
  const v1 = chapterRegionView({ open: null, down: false }, towns(['bignum', 'graph', 'angle']), none, []);
  check(JSON.stringify(v1.open) === JSON.stringify(keysAll.filter((k) => ['bignum', 'graph', 'angle'].includes(k))) && v1.available === 15, 'ひらいている 区画だけ（先生の 制限なし）');
  const v2 = chapterRegionView({ open: keysAll.filter((k) => k !== 'graph'), down: false }, towns(['bignum', 'graph', 'angle']), none, []);
  check(!v2.open.includes('graph') && v2.available === 14, '先生が 閉じた 単元の 区画は 出さない（ひらいていても）・ひらける 数も へる');
  const v3 = chapterRegionView({ open: null, down: false }, towns(['bignum']), { open: ['angle'] }, ['graph']);
  check(['bignum', 'angle', 'graph'].every((k) => v3.open.includes(k)) && v3.open.length === 3, 'いちど ひらいた 区画（セーブ・サーバの 一覧）は 条件が たりなく なっても ひらいたまま');
  const v4 = chapterRegionView({ open: null, down: false }, { kind: 'unavailable' }, none, []);
  check(v4.open.length === 0, '材料が 読めない（unavailable）ときは 閉じる');
  const v5 = chapterRegionView({ open: [], down: true }, towns(keysAll), { open: keysAll }, keysAll);
  check(v5.open.length === 0 && v5.available === 0, '範囲が 読めない（名乗っていて 覚えも 無い）ときは 閉じる');
  const v6 = chapterRegionView({ open: null, down: false }, { kind: 'all' }, none, []);
  check(v6.open.length === 15, 'デモは ぜんぶ');

  // いまの ストアから（おためし：端末の 台帳）
  const { currentOpenRegions } = await import('../catwars/territory/status');
  const cur = currentOpenRegions();
  const always = SANMON_UNITS.filter((u) => u.alwaysOpen && PACK_UNITS.some((p) => p.key === u.key)).map((u) => u.key).sort();
  check(JSON.stringify([...cur.keys].sort()) === JSON.stringify(always) && cur.known, `おためし（記録なし）：はじめから ひらいている ${always.length}区画だけ（${cur.keys.join('・')}）`);
  // 第1章は その 3単元だけで 問題が たりるか
  const pack = await loadPack();
  const pool = pack.rounds.filter((r) => cur.keys.includes(r.unitKey));
  const band = (f: (d: number) => boolean) => pool.filter((r) => f(r.difficulty)).length;
  check(pool.length >= 60 && band((d) => d <= 2) >= 15 && band((d) => d === 3) >= 10 && band((d) => d >= 4) >= 15, `第1章（3区画）の 項目は ${pool.length}こ（やさしい ${band((d) => d <= 2)}・ふつう ${band((d) => d === 3)}・むずかしい ${band((d) => d >= 4)}）：1戦で 引く 18もん ほどには 十分（同じ 項目ばかりに ならない）`);
  check(new Set(pool.map((r) => r.unitKey)).size === 3, '3つの 単元に わたって 出る');

  // つなぎ（chapterRegions）：差しこんだ 数え方・ひらいた 区画の のこし
  const { persistOpenRegionsNow } = await import('../catwars/territory/chapterRegions');
  const { readMasteryInput } = await import('../catwars/learn/chapterMastery');
  const { useTerritoryStore } = await import('../catwars/store/useTerritoryStore');
  const rin = readMasteryInput({});
  check(rin.regions?.open === always.length && rin.regions?.available === 15, `差しこんだ 数え方：ひらいている ${rin.regions?.open}・ひらける ${rin.regions?.available}`);
  useTerritoryStore.getState().reset();
  persistOpenRegionsNow();
  check(JSON.stringify([...useTerritoryStore.getState().open].sort()) === JSON.stringify(always), 'いま ひらいている 区画を セーブに のこす（章の 画面・出撃が 呼ぶ。足すだけ）');
  useTerritoryStore.getState().reset();
  setRegionProvider(null);
}

console.log('[11] にがて優先（learn/weakFirst.ts）');
{
  const inp = (named: boolean, server: Record<string, string[]> | null, perfect: Record<string, number> = {}) => ({ named, server, perfect });
  const sk = unitSkillIds('bignum');
  const app = appOf('bignum');
  check(itemMastered(inp(true, { [app]: [sk[0]] }), 'bignum', app, sk[0]) === true && itemMastered(inp(true, { [app]: [sk[0]] }), 'bignum', app, sk[1]) === false, '名乗っている：サーバの 熟達の 表で 見る');
  check(itemMastered(inp(true, null), 'bignum', app, sk[0]) === null, '名乗っていて 記録が 読めない：見分けない（null）');
  check(itemMastered(inp(false, null, { [`bignum/${sk[0]}`]: 3 }), 'bignum', app, sk[0]) === true && itemMastered(inp(false, null, { [`bignum/${sk[0]}`]: 2 }), 'bignum', app, sk[0]) === false, 'おためし：まちがえずに 3回で 熟達');
  check(weightOfItem(true) === 1 && weightOfItem(null) === 1 && weightOfItem(false) === UNMASTERED_WEIGHT && UNMASTERED_WEIGHT > 1 && UNMASTERED_WEIGHT <= 2, `重み：熟達ずみ・見分けない＝1／まだ＝${UNMASTERED_WEIGHT}（小さく はじめる）`);
  // 半分ずつ なら まだの項目が 6割（1.5 : 1）
  const rng = new DetRNG(77);
  const items = Array.from({ length: 20 }, (_, i) => ({ i, m: i < 10 }));   // 10こ 熟達・10こ まだ
  let weak = 0;
  const N = 20000;
  for (let n = 0; n < N; n++) if (!pickWeighted(items, (t) => weightOfItem(t.m), () => rng.next()).m) weak++;
  const share = weak / N;
  check(Math.abs(share - UNMASTERED_WEIGHT / (1 + UNMASTERED_WEIGHT)) < 0.02, `半々なら まだの 項目が ${Math.round(share * 100)}％ 出る（めやす ${Math.round(UNMASTERED_WEIGHT / (1 + UNMASTERED_WEIGHT) * 100)}％）`);
  check(new Set(Array.from({ length: 400 }, () => pickWeighted(items, (t) => weightOfItem(t.m), () => rng.next()).i)).size === 20, 'どの 項目も 出る（熟達ずみを 出さなく しない）');
  const all1 = pickWeighted([1, 2, 3], () => 0, () => 0.5);
  check(all1 === 2, '重みが ぜんぶ 0 でも 落ちない（ふつうに えらぶ）');
  const pc = src('catwars/components/game/ProblemCards.tsx');
  check(/weakFirst/.test(pc) && /pickWeighted\(cand/.test(pc) && /DUE_PICK_RATE/.test(pc), 'ProblemCards：わすれかけ（DUE_PICK_RATE）に くわえて 熟達していない 項目を 多めに');
}

console.log('[12] つなぎ（ソース）：章は 出題範囲を えらべない・区画から 自動');
{
  const cw = src('catwars/components/CatWars.tsx');
  const goSortie = cw.slice(cw.indexOf('const goSortie'), cw.indexOf('/** くんれんじょう（ホームの'));
  check(/setView\('stage'\)/.test(goSortie) && !/setView\('range'\)/.test(goSortie), 'ホームの「出撃」は 範囲えらびを とばして ステージえらびへ');
  check(/setView\('range'\)/.test(cw) && /expeditionWeek|setFriendPick/.test(cw), '遠征・なかまの 基地の 範囲えらびは そのまま');
  check(/RangeSelect/.test(src('catwars/components/versus/VersusParts.tsx')), '同時対戦の 範囲えらびは そのまま（2人で あわせる ため）');
  const begin = cw.slice(cw.indexOf('const beginBattle'), cw.indexOf('const handleSettle'));
  check(/currentOpenRegions\(\)/.test(begin) && /persistOpenRegionsNow\(\)/.test(begin) && /chapterUnits/.test(begin), '章の 出撃：いま ひらいている 区画を 数えて のこし、その 単元だけを 出題・スタミナの 町に する');
  check(/isChapterRun/.test(cw) && /<BattleScene[\s\S]{0,1500}weakFirst/.test(cw), '章の 戦闘だけ にがて優先（weakFirst）');
  const bs = src('catwars/components/game/BattleScene.tsx');
  check(!/renderStickFigure/.test(bs) && /enemySubtypeArt/.test(bs), '棒人間の 描画は なくした（敵は 今ある 絵）');
  const ss = src('catwars/components/game/StageSelectScreen.tsx');
  check(/chapter-units/.test(ss) && /region-need/.test(ss) && /月の ちずで 区画を/.test(ss), 'ステージえらび：出題の 単元（区画）・区画の あと いくつ・月の ちずへ');
  check(/chapterRegions/.test(cw) && !/chapterRegions/.test(src('catwars/store/useCampaignStore.ts')), 'chapterRegions は CatWars・画面が 読む（useCampaignStore からは 読まない＝循環を つくらない）');
  const cr = src('catwars/territory/chapterRegions.ts');
  check(!/\bfetch\(|flushEvents|spendStamina|fetchSanmon/.test(cr), '章の 区画の つなぎは 新しい 通信を 足さない（すでに 読んだ status・一覧を 使う）');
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
