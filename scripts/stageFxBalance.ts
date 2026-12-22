/**
 * ステージの しかけ・ボスの スキルの バランス計測（2026-12-17。docs/REBUILD_SPEC.md §15）
 *
 *   npm run test:fx:balance               … 章（CH=4,5 でしぼれる）＋区画の主（PART=boss）。RUNS=24
 *   PART=chapter|boss  TIER=normal|hard|extreme  FAMS=barbarian,archer,... （ゴリ押しの系統）
 *
 * 合格の 目安（第4章から）：
 *   第4章：ゴリ押し（いちばん 強い 1系統を 数で）  25〜35%    相性（相手と しかけを 見て えらぶ・よける）  75〜90%   とかない 0%
 *   第5〜8章（2026-12-21 CW-H）：相性 80／72／63／55%（各 ±8）・ゴリ押し 第5章 20% いか・第6章から 5% いか・とかない 0%・
 *     ふつう（決まった 配分）は 表に 出す（第8章は 20% を 大きく 下まわったら 注意）
 *     遠＋強2（遠距離だけ＋はじめに 2回 強化。2026-12-22）は 相性の 目標を こえない
 *     2だんめ（章ボスの 変身後の しかけが 1回いじょう 出た 戦いの 割合）は 相性 70% いじょう（ふつうは 表に 出して 注意だけ）
 *   第1〜3章：ふつう は しかけなしと ±5ポイント いない
 *   区画の主：相性 55〜75%（ゴリ押しは それより 低い）・とかない 0%
 */
import { CAMPAIGN, chapterBaseLevel, TIER_CARD_LIMIT, type ChapterTier } from '../catwars/data/campaign';
import { allFxDefs, STAGE_PRESSURE } from '../catwars/data/gimmicks';
import { REGIONS } from '../catwars/territory/regions';
import {
  playOnce, playTerritory, seedFor, BRUTE_SKILL, BRUTE_RANK_SKILL, SMART_SKILL, NORMAL_SKILL, NO_SOLVE_SKILL, type Skill, type PlayResult,
} from './botSim';

const RUNS = Number(process.env.RUNS ?? 24);
const MAXSEC = Number(process.env.MAXSEC ?? 300);
const TIER = (['normal', 'hard', 'extreme'].includes(process.env.TIER ?? '') ? process.env.TIER : 'normal') as ChapterTier;
const ONLY = (process.env.CH ?? '').split(',').map(s => Number(s.trim())).filter(n => n > 0);
const PART = process.env.PART ?? 'chapter';
const FAMS = (process.env.FAMS ?? 'barbarian,archer,giant,bomber,magic').split(',');
const LV = Number(process.env.LV ?? 0);
/** QUICK=1：ゴリ押し（FAMS）と 相性だけ（しらべながら 数を 決める とき） */
const QUICK = process.env.QUICK === '1';
/** NORMAL=1：QUICK でも「ふつう」（決まった配分）は 測る */
const WITH_NORMAL = process.env.NORMAL === '1';

/** FXTUNE='{"ch4-meteor":{"dmg":20,"everyMs":12000}}'：しかけの 数を その場で かえて 測る（きめる とき だけ。きまった 数は data/gimmicks.ts） */
{
  const tune = JSON.parse(process.env.FXTUNE ?? '{}') as Record<string, Record<string, unknown>>;
  for (const d of allFxDefs()) if (tune[d.id]) Object.assign(d, tune[d.id]);
}

/** PRESSURE='{"ch4":1.3}'：第4章からの 手ごわさを その場で かえる */
Object.assign(STAGE_PRESSURE, JSON.parse(process.env.PRESSURE ?? '{}'));
/** CARDLIM='{"5":24,"8":20}'：ふつうの カードの まいすうを その場で かえる */
Object.assign((TIER_CARD_LIMIT.normal ??= {}), JSON.parse(process.env.CARDLIM ?? '{}'));
/** POOL='{"7":["grunt","shooter"]}'：章の 敵の 種類を その場で かえる */
{
  const pool = JSON.parse(process.env.POOL ?? '{}') as Record<string, string[]>;
  for (const ch of CAMPAIGN) if (pool[ch.no]) ch.difficulty.unitPool = pool[ch.no] as typeof ch.difficulty.unitPool;
}
const SMART: Skill = { ...SMART_SKILL, reactRate: Number(process.env.REACT ?? SMART_SKILL.reactRate), sloppy: Number(process.env.SLOPPY ?? SMART_SKILL.sloppy), reactMinSec: Number(process.env.RMIN ?? SMART_SKILL.reactMinSec), reactSpreadSec: Number(process.env.RSPREAD ?? SMART_SKILL.reactSpreadSec) };
const rate = (rs: PlayResult[]) => (rs.filter(r => r.win).length / rs.length) * 100;
const pct = (v: number) => (Number.isNaN(v) ? '  - ' : `${v.toFixed(0).padStart(3)}%`);

/** 第5〜8章の 目標（2026-12-21 CW-H）：相性は だんだん 手ごわく（±8）・ゴリ押しは 第6章から 5% いか（第5章は 20% いか） */
const LATE_SMART: Record<number, number> = { 5: 80, 6: 72, 7: 63, 8: 55 };
const LATE_SMART_TOL = 8;
const LATE_BRUTE_MAX: Record<number, number> = { 5: 20, 6: 5, 7: 5, 8: 5 };
const notes: string[] = [];
const problems: string[] = [];
if (PART === 'chapter') {
  console.log(`段：${TIER}（各 ${RUNS}回）  ふつう(しかけなし)・ふつう・ゴリ押し[${FAMS.join('/')}]・相性・とかない`);
  for (let i = 0; i < CAMPAIGN.length; i++) {
    const ch = CAMPAIGN[i];
    if (ONLY.length > 0 && !ONLY.includes(ch.no)) continue;
    const run = (skill: Skill, noFx = false) => Array.from({ length: RUNS }, (_, r) => playOnce(i, seedFor(r), { skill, tier: TIER, maxSeconds: MAXSEC, noFx }));
    const base = QUICK ? NaN : rate(run(NORMAL_SKILL, true));
    const normalRuns = QUICK && !WITH_NORMAL ? [] : run(NORMAL_SKILL);
    const normal = normalRuns.length ? rate(normalRuns) : NaN;
    const brutes = FAMS.map(f => rate(run({ ...BRUTE_SKILL, family: f })));
    const smartRuns = run(SMART);
    const smart = rate(smartRuns);
    const none = QUICK ? NaN : rate(run(NO_SOLVE_SKILL));
    let late = '';
    if (LATE_SMART[ch.no] !== undefined) {
      const ranked = rate(run(BRUTE_RANK_SKILL));
      const p2 = (rs: PlayResult[]) => (rs.length ? (rs.filter(r => (r.phase2Warns ?? 0) > 0).length / rs.length) * 100 : NaN);
      const p2s = p2(smartRuns), p2n = p2(normalRuns);
      late = `  遠＋強2${pct(ranked)}  2だんめ 相性${pct(p2s)}・ふつう${pct(p2n)}`;
      if (ranked > LATE_SMART[ch.no]) problems.push(`第${ch.no}章 遠距離＋強化2 ${ranked.toFixed(0)}%（相性の 目標 ${LATE_SMART[ch.no]}% を こえた）`);
      if (p2s < 70) problems.push(`第${ch.no}章 2だんめの しかけが 出た 戦い（相性）${p2s.toFixed(0)}%（70% いじょう）`);
      if (p2n < 70) notes.push(`第${ch.no}章 2だんめの しかけが 出た 戦い（ふつう）${p2n.toFixed(0)}%（目安 70%）`);
    }
    const bruteMax = Math.max(...brutes);
    if (!QUICK) {
      if (none !== 0) problems.push(`第${ch.no}章 とかない ${none}%`);
      if (ch.no <= 3 && Math.abs(base - normal) > 10) problems.push(`第${ch.no}章 ふつうが しかけで ${(normal - base).toFixed(0)}ポイント かわった（±10 まで）`);
    }
    if (LATE_SMART[ch.no] !== undefined) {
      const t = LATE_SMART[ch.no];
      if (Math.abs(smart - t) > LATE_SMART_TOL) problems.push(`第${ch.no}章 相性 ${smart.toFixed(0)}%（目標 ${t}% ±${LATE_SMART_TOL}）`);
      if (bruteMax > LATE_BRUTE_MAX[ch.no]) problems.push(`第${ch.no}章 ゴリ押し ${bruteMax}%（${LATE_BRUTE_MAX[ch.no]}% いか）`);
      if (ch.no === 8 && !QUICK && normal < 15) notes.push(`第8章 ふつう ${normal.toFixed(0)}%（めやす 20% を 下まわった。決まった 配分で 合わせない 子の 勝率）`);
    } else if (ch.no >= 4 && (bruteMax > 45 || smart < 65 || smart - bruteMax < 30)) problems.push(`第${ch.no}章 ゴリ押し ${bruteMax}% 相性 ${smart}%（ゴリ押し 45 いか・相性 65 いじょう・差 30 いじょう）`);
    console.log(`第${ch.no}章  なし${pct(base)}  ふつう${pct(normal)}  ゴリ押し ${brutes.map(pct).join('')}（最大${pct(Math.max(...brutes))}）  相性${pct(smart)}  とかない${pct(none)}${late}`);
  }
} else {
  const lv = (r: (typeof REGIONS)[number]) => LV || chapterBaseLevel(CAMPAIGN[r.chapterNo - 1], 'normal');
  console.log(`区画の主（各 ${RUNS}回。レベル＝その章の めやす）  ふつう(しかけなし)・ふつう・ゴリ押し[${FAMS.join('/')}]・相性・とかない`);
  const tot: Record<string, number[]> = { base: [], normal: [], brute: [], smart: [], none: [] };
  for (const r of REGIONS) {
    const run = (skill: Skill, noFx = false) => Array.from({ length: RUNS }, (_, k) => playTerritory(r.key, true, lv(r), seedFor(k), { skill, maxSeconds: MAXSEC, noFx }));
    const base = QUICK ? NaN : rate(run(NORMAL_SKILL, true));
    const normal = QUICK ? NaN : rate(run(NORMAL_SKILL));
    const brutes = FAMS.map(f => rate(run({ ...BRUTE_SKILL, family: f })));
    const smart = rate(run(SMART));
    const none = QUICK ? NaN : rate(run(NO_SOLVE_SKILL));
    if (!QUICK && none !== 0) problems.push(`${r.key} とかない ${none}%`);
    tot.base.push(base); tot.normal.push(normal); tot.brute.push(Math.max(...brutes)); tot.smart.push(smart); tot.none.push(none);
    console.log(`${r.key.padEnd(9)} 第${r.chapterNo}章 Lv${lv(r)}  なし${pct(base)}  ふつう${pct(normal)}  ゴリ押し ${brutes.map(pct).join('')}  相性${pct(smart)}  とかない${pct(none)}`);
  }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  if (!QUICK && avg(tot.smart) < avg(tot.brute)) problems.push('区画の主：相性が ゴリ押しより ひくい');
  console.log(`平均  なし${pct(avg(tot.base))}  ふつう${pct(avg(tot.normal))}  ゴリ押し(最大)${pct(avg(tot.brute))}  相性${pct(avg(tot.smart))}  とかない${pct(avg(tot.none))}`);
}
if (notes.length > 0) console.log(`\n△ 注意：\n  ${notes.join('\n  ')}`);
if (problems.length > 0) {
  console.log(`\n✗ 目標の 外：\n  ${problems.join('\n  ')}`);
  if (process.env.BAND === '1') process.exit(1);
} else console.log('\n✓ 目標の 中');
