/**
 * 28日の 通し（段階1〜5 ぜんぶ）：ふつうの 子と たくさん 遊ぶ 子が 28日で どこまで 行くか（2026-12-15 段階5）。docs/REBUILD_SPEC.md §14。
 *
 *   npm run test:28day            … 1日の 時間（5〜120分）ごとの 表・ふつうの 子（1日15分）・たくさん 遊ぶ 子（1日60分）。100人ぶん（seed）の 平均。数秒。npm run check には 入れない
 *   RUNS=200 npm run test:28day   … 人数を ふやす
 *
 * **これは 仮定の 数で 組んだ 見つもり**（実際の 子の 記録では ない）。戦闘は 回さず、勝率は 各 balance 試験の 結果を そのまま 使う。
 * 区画・救出・研究・伝説・パトロールの 判定は 本物の core（territory/individuals/research/legends/patrol の core.ts）を そのまま 呼ぶ。
 * 仮定（下の ASSUME）を かえたら 表が かわる。実物の 記録が 取れたら 仮定を 直す。
 */
import './lib/memStorage';
import { DetRNG } from '../catwars/sim/rng';
import { REGIONS } from '../catwars/territory/regions';
import { unitSkillIds } from '../catwars/learn/gradePack';
import { emptyTerritory, addWin, addBossWin, addOpen, winsOf, hasFlag, bossReady, WINS_FOR_BOSS, type TerritorySave } from '../catwars/territory/core';
import { emptyIndividuals, rollRescue, releasePending, INDIVIDUAL_CAP, seenKinds, type IndividualSave } from '../catwars/individuals/core';
import { emptyResearch, notePerfect, researchOpen, completeCount, daysOf, DAYS_TO_COMPLETE, researchDay, type ResearchSave } from '../catwars/research/core';
import { RESEARCH } from '../catwars/research/core';
import {
  emptyLegends, checkEncounter, addRepelWin, addTrialWin, stageOf, joinedCount, metCount, LEGENDS, type LegendSave, type LegendDef,
} from '../catwars/legends/core';
import { emptyPatrol, settleDay, PATROL_CARDS, type PatrolSave } from '../catwars/patrol/core';

/** ── 仮定の 数（すべて 見つもり。実際の 子の 記録では ない） ── */
export const ASSUME = {
  secPerProblem: 30,          // 1問に かかる 時間（読む・考える・答える）
  battleOverheadSec: 90,      // 1戦の まえおき（出撃・ならべる・結果）
  patrolOverheadSec: 60,
  // 1戦で とく 問題の 数（各 balance 試験の 平均。勝つまでに 解く 問題）
  problemsRegion: 11, problemsBoss: 16, problemsLegend: 14, problemsPatrol: PATROL_CARDS,
  // 勝率（各 balance 試験の 「ふつう」）
  winRegion: 0.84, winBoss: 0.65, winRepel: 0.70, winTrial: 0.51, winPatrol: 0.86,
  // 区画を ひらく 条件（kit の SANMON_RULES）：れんしゅう＝項目の 7わりを 熟達（1項目 ≒ skillProblems 問）・ほんばんテスト 3日（1回 ≒ 10問）・階段 半分（≒ 20問）・ねばり 3日
  practiceRatio: 0.7, testProblems: 30, stairProblems: 20, soloDays: 3,
  // 分かりやすさのため：1日の 時間の うち くんれんじょう（単元の れんしゅう）に 使う 割合
  trainShare: 0.4,
  // 「わすれかけ」が 出はじめる 日（それまでは パトロールは「くんれんじょうへ」）
  dueFromDay: 2,
};

interface Profile {
  label: string;
  minutes: number;
  /** ふだんの 正答率（1問目で まちがえない 割合） */
  accuracy: number;
  /** 1項目を 熟達させるのに かかる 問題の 数 */
  skillProblems: number;
  /** 同時に すすめる 単元の 数 */
  parallel: number;
  patrol: boolean;
}

const NOW0 = Date.parse('2026-12-15T00:00:00+09:00');
const DAY_MS = 86400000;
/** SANMON の 学習順（町の ならび）。はじめから ひらいている 区画 */
const ORDER = ['bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio'];
const ALWAYS = ['bignum', 'graph', 'angle'];

export interface DayRow { problems: number; battles: number; patrol: number; flags: number; open: number; ind: number; research: number; met: number; joined: number }
export interface Run { rows: DayRow[]; patrolDays: number; kinds: number; pending: number; researchFirst: number }

export function simulate(p: Profile, seed: number, days = 28): Run {
  const rng = new DetRNG(seed * 2654435761 + 12345);
  const rand = () => rng.next();
  const bern = (q: number) => rand() < q;
  const baseNow = NOW0 + (seed * 37 % 4000) * DAY_MS;   // 日づけが 人ごとに ちがう（出会い・研究の 日づけの かたより を へらす）
  let T: TerritorySave = addOpen(emptyTerritory(), ALWAYS);
  let I: IndividualSave = emptyIndividuals();
  let R: ResearchSave = emptyResearch();
  let L: LegendSave = emptyLegends();
  let P: PatrolSave = emptyPatrol();
  const trained: Record<string, number> = {};        // 単元ごとの れんしゅうの 問題
  const trainDays: Record<string, Set<number>> = {};
  const need = (k: string) => Math.ceil(Math.ceil(unitSkillIds(k).length * ASSUME.practiceRatio) * p.skillProblems) + ASSUME.testProblems + ASSUME.stairProblems;
  const rows: DayRow[] = [];
  let patrolDays = 0; let researchFirst = -1;
  const perfectOf = (problems: number) => { let n = 0; for (let i = 0; i < problems; i++) if (bern(p.accuracy)) n++; return n; };
  const studyDay = (now: number, key: string, perfect: number) => {
    if (!researchOpen(T.flags, key)) return;
    for (let i = 0; i < perfect; i++) R = notePerfect(R, key, now, true).save;
  };
  const rescue = (key: string, day: number) => {
    if (I.pending) I = releasePending(I);   // まよい中は にがす（子が 迷わない 想定）
    I = rollRescue(I, key, rand, day).save;
  };

  /** つぎに する 戦い（伝説 → 主 → 区画の 戦い → くりかえし）。無ければ null */
  const nextBattle = (): { kind: 'legend' | 'boss' | 'region' | 'farm'; key: string; ld: LegendDef | null; n: number; cost: number } | null => {
    const legend = LEGENDS.find((l) => stageOf(L, l.id) === 1 || stageOf(L, l.id) === 2);
    const boss = ORDER.find((k) => T.open.includes(k) && !hasFlag(T, k) && bossReady(T, k));
    const reg = ORDER.find((k) => T.open.includes(k) && !hasFlag(T, k) && winsOf(T, k) < WINS_FOR_BOSS);
    const farm = ORDER.filter((k) => T.open.includes(k));
    let kind: 'legend' | 'boss' | 'region' | 'farm'; let key = ''; let ld: LegendDef | null = null;
    if (legend) { kind = 'legend'; ld = legend; key = legend.field; }
    else if (boss) { kind = 'boss'; key = boss; }
    else if (reg) { kind = 'region'; key = reg; }
    else if (farm.length) { kind = 'farm'; key = farm[Math.floor(rand() * farm.length)]; }
    else return null;
    const n = kind === 'boss' ? ASSUME.problemsBoss : kind === 'legend' ? ASSUME.problemsLegend : ASSUME.problemsRegion;
    return { kind, key, ld, n, cost: ASSUME.battleOverheadSec + n * ASSUME.secPerProblem };
  };

  for (let day = 0; day < days; day++) {
    const now = baseNow + day * DAY_MS;
    let sec = p.minutes * 60;
    let problems = 0; let battles = 0; let patrolP = 0;
    // 1. パトロール（わすれかけが 出てから 1日 1回）
    const patrolCost = ASSUME.patrolOverheadSec + PATROL_CARDS * ASSUME.secPerProblem;
    const nb0 = nextBattle();
    // 今日の 戦いが できる 時間が あるなら、パトロールで その時間を つぶさない
    const patrolOk = !nb0 || sec < nb0.cost || sec - patrolCost >= nb0.cost;
    if (p.patrol && day >= ASSUME.dueFromDay && patrolOk && sec >= patrolCost) {
      sec -= patrolCost;
      problems += PATROL_CARDS; patrolP = PATROL_CARDS;
      const win = bern(ASSUME.winPatrol);
      const perfect = perfectOf(PATROL_CARDS);
      const s = settleDay(P, researchDay(now), win, perfect);
      P = s.save;
      if (s.reward) {
        patrolDays += 1;
        // 研究が ひらいている 単元の うち まだ かんせいして いない もの（ひらいた 順）に +1
        const k = ORDER.find((u) => researchOpen(T.flags, u) && daysOf(R, u) < DAYS_TO_COMPLETE);
        if (k) R = notePerfect(R, k, now, true).save;
      }
    }
    // 2. くんれんじょう（まだ ひらいていない 単元を 順に。ぜんぶ ひらいたら 制圧ずみの 単元で れんしゅう＝研究を すすめる）
    // 戦いを 1回は できるように（時間が あれば）のこして から くんれんじょうに あてる
    const nb1 = nextBattle();
    const oneBattle = nb1 ? nb1.cost : ASSUME.battleOverheadSec + ASSUME.problemsRegion * ASSUME.secPerProblem;
    let trainSec = Math.floor(sec * ASSUME.trainShare);
    if (sec >= oneBattle) trainSec = Math.min(trainSec, sec - oneBattle);
    sec -= trainSec;
    const frontier = ORDER.filter((k) => !T.open.includes(k)).slice(0, p.parallel);
    const trainUnits = frontier.length ? frontier : ORDER.filter((k) => researchOpen(T.flags, k) && daysOf(R, k) < DAYS_TO_COMPLETE).slice(0, p.parallel);
    if (trainUnits.length) {
      const each = Math.floor(trainSec / ASSUME.secPerProblem / trainUnits.length);
      for (const k of trainUnits) {
        if (each <= 0) continue;
        problems += each;
        if (frontier.length) {
          trained[k] = (trained[k] ?? 0) + each;
          (trainDays[k] ??= new Set()).add(day);
        } else {
          studyDay(now, k, perfectOf(each));
        }
      }
    } else { sec += trainSec; trainSec = 0; }
    for (const k of frontier) if ((trained[k] ?? 0) >= need(k) && (trainDays[k]?.size ?? 0) >= ASSUME.soloDays) T = addOpen(T, [k]);
    // 3. 戦い（時間が あるかぎり）。優先：伝説 → 主 → 区画の 戦い → くりかえし（救出・出会い・研究）
    let guard = 0;
    while (guard++ < 60) {
      const nb = nextBattle();
      if (!nb) break;
      const { kind, key, ld, n, cost } = nb;
      if (sec < cost) break;
      sec -= cost; problems += n; battles += 1;
      if (kind !== 'legend') L = checkEncounter(L, key, T, now).save;   // 出会いの 抽選（出撃の あと）
      const perfect = perfectOf(n);
      const win = bern(kind === 'boss' ? ASSUME.winBoss : kind === 'legend' ? (stageOf(L, ld!.id) === 2 ? ASSUME.winTrial : ASSUME.winRepel) : ASSUME.winRegion);
      if (perfect > 0) studyDay(now, key, perfect);
      if (win && perfect > 0) {
        if (kind === 'legend') {
          if (stageOf(L, ld!.id) === 2) L = addTrialWin(L, ld!.id).save; else L = addRepelWin(L, ld!.id).save;
        } else {
          if (kind === 'boss') T = addBossWin(T, key).save; else if (kind === 'region') T = addWin(T, key).save;
          rescue(key, day);
        }
      }
    }
    if (researchFirst < 0 && completeCount(R) > 0) researchFirst = day + 1;
    rows.push({ problems, battles, patrol: patrolP, flags: T.flags.length, open: T.open.length, ind: I.list.length, research: completeCount(R), met: metCount(L), joined: joinedCount(L) });
  }
  return { rows, patrolDays, kinds: seenKinds(I), pending: I.pending ? 1 : 0, researchFirst };
}

const RUNS = Number(process.env.RUNS ?? 100);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const f1 = (x: number) => x.toFixed(1);
const f0 = (x: number) => String(Math.round(x));
function avg(p: Profile, days = 28): { runs: Run[]; at: (d: number, f: (r: DayRow) => number) => number; sum: (f: (r: DayRow) => number, to?: number) => number } {
  const runs = Array.from({ length: RUNS }, (_, i) => simulate(p, i + 1, days));
  return {
    runs,
    at: (d, f) => mean(runs.map((r) => f(r.rows[d - 1]))),
    sum: (f, to = days) => mean(runs.map((r) => r.rows.slice(0, to).reduce((a, x) => a + f(x), 0))),
  };
}

const NORMAL: Profile = { label: 'ふつうの 子（1日15分）', minutes: 15, accuracy: 0.75, skillProblems: 7, parallel: 1, patrol: true };
const HEAVY: Profile = { label: 'たくさん 遊ぶ 子（1日60分）', minutes: 60, accuracy: 0.9, skillProblems: 6, parallel: 3, patrol: true };
export const sweep = (m: number): Profile => ({ label: `${m}分`, minutes: m, accuracy: m >= 60 ? 0.85 : 0.8, skillProblems: m >= 60 ? 6 : 7, parallel: Math.min(3, Math.max(1, Math.ceil(m / 25))), patrol: true });

/** ほかの 見つもり（rareUnlockPace.ts）が 通しの 計算だけ 読むときは CW_28DAY_LIB=1（表は 出さない） */
function report(): void {
  const out: string[] = [];
  const P = (s = '') => { out.push(s); console.log(s); };

  P(`# 28日の 通し（仮定の 数。${RUNS}人ぶんの 平均。npm run test:28day）`);
  P('');
  P(`仮定：1問 ${ASSUME.secPerProblem}秒・1戦の まえおき ${ASSUME.battleOverheadSec}秒・1日の 時間の ${Math.round(ASSUME.trainShare * 100)}% を くんれんじょう（区画を ひらく）に・のこりを 戦い。勝率は 各 balance 試験の「ふつう」（区画 ${ASSUME.winRegion * 100}%・主 ${ASSUME.winBoss * 100}%・撃退 ${ASSUME.winRepel * 100}%・試練 ${ASSUME.winTrial * 100}%・パトロール ${ASSUME.winPatrol * 100}%）。1戦で とく 問題は 区画 ${ASSUME.problemsRegion}・主 ${ASSUME.problemsBoss}・伝説 ${ASSUME.problemsLegend}・パトロール ${ASSUME.problemsPatrol}。`);
  P('');
  for (const prof of [NORMAL, HEAVY]) {
    const a = avg(prof);
    P(`## ${prof.label}（正答率 ${Math.round(prof.accuracy * 100)}%・同時に ${prof.parallel}単元）`);
    P('');
    P('| 日 | 1日の 問題数 | 戦い | ひらいた 区画 | 制圧の 旗 | 個体（匹） | 研究 かんせい | 伝説 出会い／仲間 |');
    P('|---|---|---|---|---|---|---|---|');
    for (const d of [1, 3, 7, 14, 21, 28]) {
      const prob = d === 1 ? a.at(1, (r) => r.problems) : a.sum((r) => r.problems, d) / d;
      P(`| ${d}日め${d === 1 ? '' : 'まで'} | ${f0(prob)}${d === 1 ? '' : '（平均）'} | ${f1(a.sum((r) => r.battles, d))} | ${f1(a.at(d, (r) => r.open))}/15 | ${f1(a.at(d, (r) => r.flags))}/15 | ${f1(a.at(d, (r) => r.ind))} | ${f1(a.at(d, (r) => r.research))}/15 | ${f1(a.at(d, (r) => r.met))}／${f1(a.at(d, (r) => r.joined))} |`);
    }
    const probs = a.sum((r) => r.problems);
    P('');
    P(`28日の 合計：問題 ${f0(probs)}問（1日 平均 ${f0(probs / 28)}問）・戦い ${f1(a.sum((r) => r.battles))}回・パトロールの ごほうび ${f1(mean(a.runs.map((r) => r.patrolDays)))}日・クセの しゅるい ${f1(mean(a.runs.map((r) => r.kinds)))}/24・はじめて 研究が かんせいする 日 ${f1(mean(a.runs.filter((r) => r.researchFirst > 0).map((r) => r.researchFirst)))}日め（かんせいした 人 ${f0((100 * a.runs.filter((r) => r.researchFirst > 0).length) / RUNS)}%）。`);
    P('');
  }
  P('## 1日の 問題数の めやす（時間ごと。28日め）');
  P('');
  P('| 1日の 時間 | 問題数／日（平均） | ひらいた 区画 | 旗 | 個体 | 研究 かんせい | 伝説 出会い／仲間 | 旗が ぜんぶ（15）に なる 人 |');
  P('|---|---|---|---|---|---|---|---|');
  for (const m of [5, 10, 15, 30, 45, 60, 90, 120]) {
    const a = avg(sweep(m));
    P(`| ${m}分 | ${f0(a.sum((r) => r.problems) / 28)}問 | ${f1(a.at(28, (r) => r.open))} | ${f1(a.at(28, (r) => r.flags))} | ${f1(a.at(28, (r) => r.ind))} | ${f1(a.at(28, (r) => r.research))} | ${f1(a.at(28, (r) => r.met))}／${f1(a.at(28, (r) => r.joined))} | ${f0((100 * a.runs.filter((r) => r.rows[27].flags >= 15).length) / RUNS)}% |`);
  }
  P('');
  const heavy = avg(HEAVY), normal = avg(NORMAL);
  const all15 = heavy.runs.filter((r) => r.rows[27].flags >= 15).length / RUNS;
  P(`めやす：ふつうの 子は 28日で 旗 ${f1(normal.at(28, (r) => r.flags))}・個体 ${f1(normal.at(28, (r) => r.ind))}匹。たくさん 遊ぶ 子は 旗 ${f1(heavy.at(28, (r) => r.flags))}・個体 ${f1(heavy.at(28, (r) => r.ind))}匹・伝説 ${f1(heavy.at(28, (r) => r.joined))}体 が 仲間（15区画ぜんぶ 制圧できる 人 ${f0(all15 * 100)}%）。`);

  // ── 合格条件（めやす。どちらかが 欠けたら exit 1）──
  let fails = 0;
  const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
  console.log('');
  check(normal.at(28, (r) => r.flags) >= 3 && normal.at(28, (r) => r.flags) < 15, `ふつうの 子：28日で 旗が 3つ いじょう・ぜんぶ ではない（${f1(normal.at(28, (r) => r.flags))}）`);
  check(normal.at(28, (r) => r.ind) >= 3, `ふつうの 子：28日で 個体が 3匹いじょう あつまる（${f1(normal.at(28, (r) => r.ind))}）`);
  check(all15 < 0.5, `たくさん 遊ぶ 子でも 28日で 15区画ぜんぶ 制圧は 半分いか（${f0(all15 * 100)}%。目標が のこる）`);
  check(heavy.at(28, (r) => r.joined) < 6, `たくさん 遊ぶ 子でも 28日で 伝説 6体ぜんぶ 仲間には ならない（${f1(heavy.at(28, (r) => r.joined))}体）`);
  process.exit(fails ? 1 : 0);
}
if (!process.env.CW_28DAY_LIB) report();
