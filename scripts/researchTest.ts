/**
 * 研究所（研究）の試験（2026-12-15 段階3）。docs/REBUILD_SPEC.md §12。
 *
 *   npm run test:research           … 15の研究の表・日の数えかた（同じ日は1回・まちがえずに3問・日本時間）・💠で進まない・
 *                                     効きめは 試合の前の入力だけ（sim は読まない）・名乗っていない子は通信0件・セーブの大きさ・こわれたセーブ・つなぎ（ソース）
 *   npm run test:research:balance   … 研究ぜんぶ完成で「とかない」0%・「ふつう」が勝つまでの問題が 研究なしの 8割より へらない（数分）
 */
import './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REGIONS } from '../catwars/territory/regions';
import { BuildingType } from '../catwars/types';
import { BUILDING_STATS } from '../catwars/constants';
import {
  RESEARCH, RESEARCH_BY_KEY, PERFECT_PER_DAY, DAYS_TO_COMPLETE, researchDay, notePerfect, emptyResearch, sanitizeResearch, isComplete, daysOf, todayCount,
  dotsText, effectsOf, allResearchEffects, noResearchEffects, labBuilt, researchOpen, completeCount, upgradesFor, countedToday,
} from '../catwars/research/core';
import { applyResearchToConfig, battleFacilityMults, facilityMaxLevel, facilityBuyCost, barracksForUnlock, powerBonusWithResearch } from '../catwars/research/apply';
import { useResearchStore } from '../catwars/store/useResearchStore';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { exportBundle, importBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES } from '../catwars/portal/saveBundle';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { unlockedFamilies } from '../catwars/utils/battleLoadout';
import { buildSimConfig } from '../catwars/sim/setup';
import { territorySetup } from '../catwars/territory/setup';
import { buyCost, facilityMult, powerPlantBonus, FACILITY_MAX_COUNT } from '../catwars/data/facilities';
import { playTerritory, playOnce, NO_SOLVE_SKILL, NORMAL_SKILL, seedFor, loadoutForLevel, chapterNoForLevel } from './botSim';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

if (process.env.BALANCE === '1') {
  await balance();
  process.exit(fails ? 1 : 0);
}

// 日本時間 2026-12-DD hh:mm（UTC に なおす）
const jst = (d: number, h = 12, m = 0): number => Date.UTC(2026, 11, d, h - 9, m);

// ── [1] 研究の 表 ─────────────────
console.log('[1] 研究の 表');
{
  check(RESEARCH.length === 15 && REGIONS.length === 15, '研究は 15（区画と おなじ数）');
  check(RESEARCH.every((d, i) => d.key === REGIONS[i].key), '研究の key と ならびは 区画（単元）と おなじ');
  check(RESEARCH.filter((d) => d.kind === 'facility').length === 5 && RESEARCH.filter((d) => d.kind === 'upgrade').length === 10, '新しい施設 5・改造 10');
  const facs = RESEARCH.filter((d) => d.kind === 'facility').map((d) => `${d.key}:${d.facility}`).sort().join();
  check(facs === 'angle:radar,fraction:crystal,graph:satellite,area:dome,ratio:launcher'.split(',').sort().join(), `施設は 先生が 決めた とおり（${facs}）`);
  check(PERFECT_PER_DAY === 3 && DAYS_TO_COMPLETE === 3, 'まちがえずに 3問 × ちがう 3日');
  const all = allResearchEffects();
  check(all.shieldCut === 1 && all.startEnergy === 5 && all.forecast && all.launcher === 1, 'レーダー：シールド -1／観測：⚡+5・よこく／ランチャー 1');
  check(Math.abs((all.mult[BuildingType.TOWN_HALL] ?? 0) - 1.15) < 1e-9 && Math.abs((all.mult[BuildingType.CANNON] ?? 0) - 1.08) < 1e-9 && Math.abs((all.mult[BuildingType.ARMY_CAMP] ?? 0) - 1.1) < 1e-9, 'コア ×1.15・砲台 ×1.08・キャンプ ×1.10');
  check(all.levelCap[BuildingType.TOWN_HALL] === 2 && all.levelCap[BuildingType.CANNON] === 2 && all.levelCap[BuildingType.HIDDEN_TESLA] === 2 && all.levelCap[BuildingType.WALL] === 2 && all.levelCap[BuildingType.GOLD_MINE] === 2, 'Lv上限 +2（コア・砲台・電撃・壁・発電所）');
  check(all.barracksCount === 1 && all.barracksCostMult === 0.75 && Math.abs(all.powerBonus - 0.05) < 1e-9 && Math.abs(all.crystalPct - 0.1) < 1e-9, '兵舎 +1・ねだん ×0.75・発電所 +5%・結晶 +10%');
  check(upgradesFor(BuildingType.CANNON).length === 2 && upgradesFor(BuildingType.BARRACKS).length === 2 && upgradesFor(BuildingType.GOLD_MINE).length === 2, '改造の しるしは その施設の 研究から（砲台 2・兵舎 2・発電所 2）');
  check(RESEARCH.every((d) => d.effect.length > 0 && d.name.length > 0 && RESEARCH_BY_KEY[d.key] === d), '名前・効きめの 文が ぜんぶ ある');
  check(labBuilt(0) === false && labBuilt(1) === true, '研究所は 旗が 1つ いじょうで 建つ');
  check(researchOpen(['b:div1'], 'div1') && !researchOpen(['b:div1'], 'bignum') && !researchOpen([], 'div1'), '研究は その区画を 制圧すると ひらく');
}

// ── [2] 日の 数えかた ─────────────────
console.log('[2] 日の 数えかた');
{
  let s = emptyResearch();
  const note = (t: number, open = true) => { const r = notePerfect(s, 'div1', t, open); s = r.save; return r; };
  check(note(jst(1), false).save === s && Object.keys(s.r).length === 0, '制圧まえ（ひらいていない）は 数えない');
  note(jst(1, 9)); note(jst(1, 10));
  check(daysOf(s, 'div1') === 0 && todayCount(s, 'div1', researchDay(jst(1))) === 2, 'まちがえずに 2問では まだ 1日に ならない');
  const r3 = note(jst(1, 11));
  check(r3.counted && daysOf(s, 'div1') === 1 && countedToday(s, 'div1', researchDay(jst(1))), '3問で その日が 1回と 数えられる');
  const before = JSON.stringify(s);
  for (let i = 0; i < 20; i++) note(jst(1, 12 + (i % 8)));
  check(JSON.stringify(s) === before && daysOf(s, 'div1') === 1, '同じ日に いくら といても 1回のまま（20問）');
  // 日本時間の かわりめ
  s = emptyResearch();
  for (let i = 0; i < 3; i++) note(Date.UTC(2026, 11, 1, 14, 59, 59 - i));   // JST 12/1 23:59 まで
  check(daysOf(s, 'div1') === 1, 'JST 23:59:59 までは その日');
  note(Date.UTC(2026, 11, 1, 15, 0, 0)); note(Date.UTC(2026, 11, 1, 15, 0, 1));
  check(daysOf(s, 'div1') === 1 && todayCount(s, 'div1', 1) === 2, 'JST 0:00（UTC 15:00）で 日が かわる＝あたらしい日の 1問め');
  check(researchDay(Date.UTC(2026, 11, 1, 14, 59, 59)) === 0 && researchDay(Date.UTC(2026, 11, 1, 15, 0, 0)) === 1, '日づけの 数えは 日本時間');
  note(jst(2, 20));
  check(daysOf(s, 'div1') === 2 && dotsText(2) === '●●○', '2日めまで ●●○');
  // 日を またいで 2問ずつ では すすまない
  let t = emptyResearch();
  for (let d = 1; d <= 6; d++) { for (let i = 0; i < 2; i++) t = notePerfect(t, 'bignum', jst(d, 10 + i), true).save; }
  check(daysOf(t, 'bignum') === 0, '毎日 2問ずつでは すすまない（1日 3問が 要る）');
  // 3つ ちがう日で かんせい
  s = emptyResearch();
  const days = [3, 3, 3, 5, 5, 5, 9, 9, 9].map((d, i) => note(jst(d, 8 + (i % 3))));
  check(days[8].completed && isComplete(s, 'div1') && completeCount(s) === 1 && dotsText(daysOf(s, 'div1')) === '●●●', 'ちがう 3日で かんせい');
  const done = JSON.stringify(s);
  note(jst(20, 10)); note(jst(20, 11)); note(jst(20, 12));
  check(JSON.stringify(s) === done, 'かんせい したら それいじょう 数えない');
  // 毎日つづけなくても よい・順番に よらない
  s = emptyResearch();
  for (const d of [2, 10, 40]) for (let i = 0; i < 3; i++) note(jst(d, 9 + i));
  check(isComplete(s, 'div1'), '毎日 つづけなくても よい（とびとびでも 3日）');
  // 日付が 巻きもどった（端末の 時計）でも 同じ日は 二重に 数えない
  s = emptyResearch();
  for (let i = 0; i < 3; i++) note(jst(7, 9 + i));
  for (let i = 0; i < 3; i++) note(jst(6, 9 + i));
  check(daysOf(s, 'div1') >= 1 && daysOf(s, 'div1') <= 2, `時計を 戻しても 暴れない（${daysOf(s, 'div1')}）`);
  // 区画ごとに 別
  s = emptyResearch();
  for (let i = 0; i < 3; i++) s = notePerfect(s, 'angle', jst(4, 9 + i), true).save;
  check(daysOf(s, 'angle') === 1 && daysOf(s, 'div1') === 0, '研究ごとに 別に 数える');
}

// ── [3] 💠では すすまない・ストア ─────────────────
console.log('[3] ストア・💠・通信');
{
  const g0 = globalThis as unknown as { fetch?: unknown };
  const realFetch = g0.fetch;
  let calls = 0;
  g0.fetch = (() => { calls++; return Promise.reject(new Error('通信しない')); }) as unknown;
  const st = useResearchStore; const tr = useTerritoryStore;
  st.getState().reset(); tr.getState().reset();
  st.getState().notePerfect('div1', jst(1));
  check(Object.keys(st.getState().r).length === 0, '旗が 無い（制圧まえ）は ストアも かわらない');
  tr.setState({ flags: ['b:div1'] });
  for (let d = 1; d <= 3; d++) for (let i = 0; i < 3; i++) st.getState().notePerfect('div1', jst(d, 9 + i));
  check(isComplete({ r: st.getState().r }, 'div1'), '旗が あれば ストアで 3日 かんせい');
  check(calls === 0, `研究の 数えは 通信 0件（fetch ${calls}回）`);
  // 💠・時間・放置では すすまない：ストアの 受け口は notePerfect だけ（💠・ほかの ストアを 読まない）
  const storeCode = (code('catwars/store/useResearchStore.ts') + code('catwars/research/core.ts')).replace(/effect: '[^']*'/g, '');
  check(!/useProgressStore|useStudyStore|useBaseStore|credit|setInterval|setTimeout|Math\.random|fetch\(|XMLHttpRequest|sendBeacon|answerSync|createSyncedStorage|flushEvents|spendStamina/.test(storeCode), '研究の 中は 💠・時計の 繰りかえし・通信・記録の送信を 使わない');
  // 受け口の呼びだし元：まちがえずの 1問だけ
  const tr2 = code('catwars/components/training/TrainingScreen.tsx');
  check(/notePerfect\(unitKeyRef\.current\)/.test(tr2) && /rec\.correct && \(rec\.mistakes \?\? 0\) === 0 && !rec\.abandoned/.test(tr2), 'くんれんじょう：れんしゅうで まちがえずに とけた 1問だけ');
  const cw = code('catwars/components/CatWars.tsx');
  check(/if \(perfect && unitKey === t\.key\) useResearchStore\.getState\(\)\.notePerfect\(unitKey\)/.test(cw), '区画の 戦い：その区画の 単元を まちがえずに とけた 1問だけ');
  // 名乗りの 入れかえ（おためし・体験・デモ）で セーブが 分かれる
  check(SAVE_KEYS.research === 'catwars-research-v1', '研究の セーブの 鍵（portal/saveKeys.ts の 1か所）');
  g0.fetch = realFetch;
  st.getState().reset(); tr.getState().reset();
}

// ── [4] 効きめは 試合の前の 入力だけ ─────────────────
console.log('[4] 効きめは 試合の前の 入力だけ');
{
  const kit = loadoutForLevel(24, chapterNoForLevel(24), 'normal');
  const su = territorySetup('fraction', true, 24)!;
  const mk = (shield: number) => buildSimConfig({ mode: 'PVE', seed: 7, chapter: su.chapter, difficulty: { ...su.difficulty, bossShield: shield }, battleMap: su.map, p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills } });
  const none = noResearchEffects();
  const base = mk(3);
  check(applyResearchToConfig(base, none) === base, '研究が 無ければ 入力は まったく かわらない（同じ もの）');
  check(effectsOf(emptyResearch()).launcher === 0 && applyResearchToConfig(base, effectsOf(emptyResearch())) === base, '完成が ひとつも 無ければ おなじ cfg');
  const frozen = JSON.stringify(base);
  const all = allResearchEffects();
  const out = applyResearchToConfig(base, all);
  check(JSON.stringify(base) === frozen, '元の cfg は かえない');
  check((out.difficulty.bossShield ?? 0) === 2 && (applyResearchToConfig(mk(0), all).difficulty.bossShield ?? 0) === 0, 'ボスの シールドが 1まい へる（0 より 下には ならない）');
  check(out.startEnergy.P1 === base.startEnergy.P1 + 5 && out.startEnergy.P2 === base.startEnergy.P2, 'はじめの ⚡ が +5（P1 だけ）');
  check(JSON.stringify(out.unitStats) === JSON.stringify(base.unitStats), 'ネコの 性能表には さわらない');
  // 施設
  const lv = (t: BuildingType) => (t === BuildingType.CANNON ? 6 : 4);
  const m0 = battleFacilityMults(lv, none), m1 = battleFacilityMults(lv, all);
  check(Math.abs((m1[BuildingType.CANNON] ?? 0) - (m0[BuildingType.CANNON] ?? 0) * 1.08) < 1e-9 && Math.abs((m1[BuildingType.TOWN_HALL] ?? 0) - (m0[BuildingType.TOWN_HALL] ?? 0) * 1.15) < 1e-9, '砲台 ×1.08・コア ×1.15');
  check(m1[BuildingType.ARMY_CAMP] === 1.1 && m0[BuildingType.ARMY_CAMP] === undefined, 'キャンプ ×1.10（研究が なければ そのまま）');
  check(m1[BuildingType.LAUNCHER] === m1[BuildingType.CANNON] && m0[BuildingType.LAUNCHER] === m0[BuildingType.CANNON], 'ランチャーは 砲台と おなじ 強さ');
  check(m1[BuildingType.WALL] === m0[BuildingType.WALL], '壁の HP は かわらない（Lv上限だけ）');
  // Lv上限・ねだん・兵舎・発電所
  check(facilityMaxLevel(BuildingType.CANNON, none) === 10 && facilityMaxLevel(BuildingType.CANNON, all) === 12 && facilityMaxLevel(BuildingType.TOWN_HALL, all) === 12 && facilityMaxLevel(BuildingType.HIDDEN_TESLA, all) === 12 && facilityMaxLevel(BuildingType.WALL, all) === 12 && facilityMaxLevel(BuildingType.GOLD_MINE, all) === 12 && facilityMaxLevel(BuildingType.BARRACKS, all) === 10, 'Lv上限は 10 → 12（兵舎は かわらない）');
  check(facilityMult(BuildingType.CANNON, 12) === 1 + 0.1 * 11 && facilityMult(BuildingType.CANNON, 99) === facilityMult(BuildingType.CANNON, 12), 'Lv12 まで 数える・それより 上は ない');
  check(facilityBuyCost(BuildingType.BARRACKS, 1, none) === buyCost(BuildingType.BARRACKS, 1) && facilityBuyCost(BuildingType.BARRACKS, 2, all) === Math.round((buyCost(BuildingType.BARRACKS, 2) * 0.75) / 10) * 10 && facilityBuyCost(BuildingType.CANNON, 1, all) === buyCost(BuildingType.CANNON, 1), '兵舎の ねだんだけ ×0.75');
  check(barracksForUnlock(0, all) === 0 && barracksForUnlock(1, all) === 2 && barracksForUnlock(1, none) === 1, '兵舎は 1つ 持っているときだけ +1');
  check(Math.abs(powerBonusWithResearch(1, 3, all) - (powerPlantBonus(1, 3) + 0.05)) < 1e-9 && powerBonusWithResearch(0, 1, all) === powerPlantBonus(0, 1), '発電所の 💠は 持っているときだけ +5%');
  const fam0 = unlockedFamilies({ [BuildingType.BARRACKS]: 1 }, [], none), fam1 = unlockedFamilies({ [BuildingType.BARRACKS]: 1 }, [], all);
  check(fam1.length >= fam0.length && unlockedFamilies({}, [], all).length === unlockedFamilies({}, [], none).length, '兵舎が 無いと 系統は ふえない');
  // ランチャー：砲台と 同じ 仕組み（sim は かえない）
  const L = BUILDING_STATS[BuildingType.LAUNCHER], C = BUILDING_STATS[BuildingType.CANNON];
  check(L.damage > 0 && L.range > C.range && FACILITY_MAX_COUNT[BuildingType.LAUNCHER] === 1, 'ランチャー：こうげきが あり 砲台より 遠くまで とどく・1つまで');
  // sim は 研究を 読まない
  const simFiles = readdirSync(join(root, 'catwars/sim')).filter((f) => /\.tsx?$/.test(f));
  check(simFiles.every((f) => !/research|useResearchStore|useBaseStore/i.test(src(`catwars/sim/${f}`))), 'sim の 中では 研究も ストアも 見ない');
  // 同じ入力 → 同じ結果
  const a = playTerritory('div1', false, 24, seedFor(1), { skill: NORMAL_SKILL, research: all });
  const b = playTerritory('div1', false, 24, seedFor(1), { skill: NORMAL_SKILL, research: all });
  check(a.checksum === b.checksum, '同じ 入力（研究つき）は おなじ 結果（決定的）');
  const c = playTerritory('div1', false, 24, seedFor(1), { skill: NORMAL_SKILL });
  const d = playTerritory('div1', false, 24, seedFor(1), { skill: NORMAL_SKILL, research: none });
  check(c.checksum === d.checksum, '研究なしと 空の 効きめは おなじ 結果');
}

// ── [5] セーブの 大きさ・こわれた セーブ ─────────────────
console.log('[5] セーブの 大きさ・こわれた セーブ');
{
  const st = useResearchStore;
  st.getState().reset();
  const full = { r: Object.fromEntries(RESEARCH.map((d) => [d.key, [3, 99999, 99999, 3]])) as Record<string, [number, number, number, number]> };
  const bytes1 = JSON.stringify(full).length;
  check(bytes1 < 800, `15研究ぜんぶ かんせいで ${bytes1}バイト（800 未満）`);
  st.setState(full);
  const bundle = exportBundle();
  const total = measureBundle(bundle).total;
  check(!!bundle.stores.research, 'サーバに 送る セーブに research が 入る');
  check(total <= SAVE_BUNDLE_TARGET_BYTES, `セーブ全体は めやす以内（${total} / ${SAVE_BUNDLE_TARGET_BYTES}）`);
  st.getState().reset();
  check(importBundle(bundle) && completeCount({ r: st.getState().r }) === 15, 'セーブを もどすと 研究が もどる');
  st.getState().reset();
  const bad = sanitizeResearch({ r: { div1: [9, -3, 5, 99], zzz: [1, 1, 1, 1], angle: [1, 2], area: [0, 0, 0, 0], bignum: [2.7, 5, 5, 1], graph: null }, x: 1 });
  check(JSON.stringify(bad.r.div1) === '[3,0,5,3]', `範囲の 外は 丸める（div1 ${JSON.stringify(bad.r.div1)}）`);
  check(!('graph' in bad.r) && !('x' in bad.r), 'null の 行・知らない 項目は すてる');
  check(!('zzz' in bad.r) && !('angle' in bad.r) && !('area' in bad.r) && !('graph' in bad.r), '知らない 区画・短い行・空の行・null は すてる');
  check(daysOf(bad, 'bignum') === 2, '小数は 切りすてる');
  check(sanitizeResearch(null).r && Object.keys(sanitizeResearch('x').r).length === 0 && Object.keys(sanitizeResearch([1, 2]).r).length === 0, 'null・文字・配列でも 落ちない');
}

// ── [6] つなぎ（ソース） ─────────────────
console.log('[6] つなぎ');
{
  const cw = src('catwars/components/CatWars.tsx');
  check(/lazyScreen\([^)]*research\/ResearchScreen/.test(cw.replace(/\s+/g, ' ')) || /ResearchScreen/.test(cw), '研究の 画面は CatWars.tsx から（遅れ読みこみ）');
  check(/lazyScreen/.test(cw) && /import\(['"]\.\/research\/ResearchScreen['"]\)/.test(cw), '研究の 画面は lazyScreen で 遅れ読みこみ');
  const hc = src('catwars/components/home/HomeCards.tsx');
  check(/research-card/.test(hc) && !/ResearchScreen/.test(hc), 'ホームの カードは 小さい（画面を 静的に import しない）');
  const bs = src('catwars/components/game/BattleScene.tsx');
  const at = bs.indexOf('applyResearchToConfig(');
  check(at > 0 && at < bs.indexOf('new SimRunner(cfg'), '研究は 試合の 前（SimRunner を 作る前）に 1回だけ かける');
  const pvpBranch = bs.slice(bs.indexOf('if (runnerRef.current === null && pvp)'), bs.indexOf('if (runnerRef.current === null) {'));
  check(!/research/i.test(pvpBranch), '同時対戦（pvp）には 研究を かけない');
  const tf = src('catwars/portal/trialFeatures.ts');
  check(/research/.test(tf), '体験版の 項目に 研究の 画面が ある');
  const art = src('catwars/research/ResearchArt.tsx');
  check(/fac-lab\.webp/.test(art) && /fac-core\.webp/.test(art), '絵が 無いときは 研究所・コアの 絵で 代わり');
  const comp = code('catwars/components/research/ResearchScreen.tsx') + code('catwars/components/research/SpawnForecast.tsx');
  check(!/text-\[\d+px\]|text-white\/|text-gray|#[0-9a-fA-F]{3,6}\b/.test(comp), '研究の 画面は トークンと 部品だけ（16進の色・px 直指定なし）');
  check(!/Math\.random|confirm\(|alert\(/.test(comp), 'Math.random・confirm・alert を 使わない');
}

console.log(fails ? `\n✗ ${fails} 件 失敗` : '\n✓ 研究の 試験は ぜんぶ 通った');
process.exit(fails ? 1 : 0);

// ── バランス（BALANCE=1）：研究ぜんぶ かんせい ─────────────────
async function balance(): Promise<void> {
  const RUNS = Number(process.env.RUNS ?? 3);
  const LEVELS = (process.env.LV ?? '6,12,24,40').split(',').map(Number);
  const KEYS = (process.env.KEYS ?? 'bignum,div1,fraction,ratio,solid').split(',');
  const CHS = (process.env.CH ?? '1,3,5,8').split(',').map(Number);
  const MAXSEC = Number(process.env.MAXSEC ?? 300);
  const all = allResearchEffects();
  console.log(`研究ぜんぶ かんせい（区画 ${KEYS.join('/')} × レベル ${LEVELS.join('/')}・各 ${RUNS}回・区画の 戦い＋主／章 ${CHS.join('/')} の 3だん）`);
  for (const boss of [false, true]) {
    let base = 0, n = 0, prob0 = 0, probN0 = 0, w = 0, prob = 0, probN = 0, ns = 0;
    for (const key of KEYS) for (const lv of LEVELS) {
      const lo = lv <= 3 ? { ...loadoutForLevel(lv, chapterNoForLevel(lv)), formation: ['barbarian', 'archer', 'giant'] } : undefined;
      for (let i = 0; i < RUNS; i++) {
        const b = playTerritory(key, boss, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
        n++; if (b.win) { base++; prob0 += b.problems; probN0++; }
        const x = playTerritory(key, boss, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC, research: all });
        if (x.win) { w++; prob += x.problems; probN++; }
        if (playTerritory(key, boss, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC, research: all }).win) ns++;
      }
    }
    const avg0 = probN0 ? prob0 / probN0 : 0, avg = probN ? prob / probN : 0;
    console.log(`${boss ? '主' : '区画'}：研究なし 勝率 ${Math.round((base / n) * 100)}%・${avg0.toFixed(1)}問／研究ぜんぶ 勝率 ${Math.round((w / n) * 100)}%・${avg.toFixed(1)}問・とかない 勝ち ${ns}回`);
    check(ns === 0, `${boss ? '主' : '区画'}：研究ぜんぶ でも「とかない」は 0%`);
    check(avg0 === 0 || avg >= avg0 * 0.8, `${boss ? '主' : '区画'}：「ふつう」が 勝つまでに 解く問題は 研究なしの 8割いか へらない（${avg.toFixed(1)} ≥ ${(avg0 * 0.8).toFixed(1)}）`);
  }
  // 章の 戦い：3だん
  for (const tier of ['normal', 'hard', 'extreme'] as const) {
    let base = 0, n = 0, prob0 = 0, probN0 = 0, w = 0, prob = 0, probN = 0, ns = 0;
    for (const ch of CHS) for (let i = 0; i < RUNS; i++) {
      const idx = ch - 1;
      const b = playOnce(idx, seedFor(i), { tier, skill: NORMAL_SKILL, maxSeconds: MAXSEC });
      n++; if (b.win) { base++; prob0 += b.problems; probN0++; }
      const x = playOnce(idx, seedFor(i), { tier, skill: NORMAL_SKILL, maxSeconds: MAXSEC, research: all });
      if (x.win) { w++; prob += x.problems; probN++; }
      if (playOnce(idx, seedFor(i), { tier, skill: NO_SOLVE_SKILL, maxSeconds: MAXSEC, research: all }).win) ns++;
    }
    const avg0 = probN0 ? prob0 / probN0 : 0, avg = probN ? prob / probN : 0;
    console.log(`章／${tier}：研究なし 勝率 ${Math.round((base / n) * 100)}%・${avg0.toFixed(1)}問／研究ぜんぶ 勝率 ${Math.round((w / n) * 100)}%・${avg.toFixed(1)}問・とかない 勝ち ${ns}回`);
    check(ns === 0, `章／${tier}：研究ぜんぶ でも「とかない」は 0%`);
    check(avg0 === 0 || avg >= avg0 * 0.8, `章／${tier}：「ふつう」が 勝つまでに 解く問題は 研究なしの 8割いか へらない（${avg.toFixed(1)} ≥ ${(avg0 * 0.8).toFixed(1)}）`);
  }
}
