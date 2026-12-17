/**
 * ステージの しかけ・ボスの スキルの バランス計測（2026-12-17。docs/REBUILD_SPEC.md §15）
 *
 *   npm run test:fx:balance               … 章（CH=4,5 でしぼれる）＋区画の主（PART=boss）。RUNS=24
 *   PART=chapter|boss  TIER=normal|hard|extreme  FAMS=barbarian,archer,... （ゴリ押しの系統）
 *
 * 合格の 目安（第4章から）：
 *   ゴリ押し（いちばん 強い 1系統を 数で）  25〜35%    相性（相手と しかけを 見て えらぶ・よける）  75〜90%   とかない 0%
 *   第1〜3章：ふつう は しかけなしと ±5ポイント いない
 *   区画の主：相性 55〜75%（ゴリ押しは それより 低い）・とかない 0%
 */
import { CAMPAIGN, chapterBaseLevel, type ChapterTier } from '../catwars/data/campaign';
import { allFxDefs, STAGE_PRESSURE } from '../catwars/data/gimmicks';
import { REGIONS } from '../catwars/territory/regions';
import {
  playOnce, playTerritory, seedFor, BRUTE_SKILL, SMART_SKILL, NORMAL_SKILL, NO_SOLVE_SKILL, type Skill, type PlayResult,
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

/** FXTUNE='{"ch4-meteor":{"dmg":20,"everyMs":12000}}'：しかけの 数を その場で かえて 測る（きめる とき だけ。きまった 数は data/gimmicks.ts） */
{
  const tune = JSON.parse(process.env.FXTUNE ?? '{}') as Record<string, Record<string, unknown>>;
  for (const d of allFxDefs()) if (tune[d.id]) Object.assign(d, tune[d.id]);
}

/** PRESSURE='{"ch4":1.3}'：第4章からの 手ごわさを その場で かえる */
Object.assign(STAGE_PRESSURE, JSON.parse(process.env.PRESSURE ?? '{}'));
const SMART: Skill = { ...SMART_SKILL, reactRate: Number(process.env.REACT ?? SMART_SKILL.reactRate), sloppy: Number(process.env.SLOPPY ?? SMART_SKILL.sloppy), reactMinSec: Number(process.env.RMIN ?? SMART_SKILL.reactMinSec), reactSpreadSec: Number(process.env.RSPREAD ?? SMART_SKILL.reactSpreadSec) };
const rate = (rs: PlayResult[]) => (rs.filter(r => r.win).length / rs.length) * 100;
const pct = (v: number) => (Number.isNaN(v) ? '  - ' : `${v.toFixed(0).padStart(3)}%`);

const problems: string[] = [];
if (PART === 'chapter') {
  console.log(`段：${TIER}（各 ${RUNS}回）  ふつう(しかけなし)・ふつう・ゴリ押し[${FAMS.join('/')}]・相性・とかない`);
  for (let i = 0; i < CAMPAIGN.length; i++) {
    const ch = CAMPAIGN[i];
    if (ONLY.length > 0 && !ONLY.includes(ch.no)) continue;
    const run = (skill: Skill, noFx = false) => Array.from({ length: RUNS }, (_, r) => playOnce(i, seedFor(r), { skill, tier: TIER, maxSeconds: MAXSEC, noFx }));
    const base = QUICK ? NaN : rate(run(NORMAL_SKILL, true));
    const normal = QUICK ? NaN : rate(run(NORMAL_SKILL));
    const brutes = FAMS.map(f => rate(run({ ...BRUTE_SKILL, family: f })));
    const smart = rate(run(SMART));
    const none = QUICK ? NaN : rate(run(NO_SOLVE_SKILL));
    const bruteMax = Math.max(...brutes);
    if (!QUICK) {
      if (none !== 0) problems.push(`第${ch.no}章 とかない ${none}%`);
      if (ch.no <= 3 && Math.abs(base - normal) > 10) problems.push(`第${ch.no}章 ふつうが しかけで ${(normal - base).toFixed(0)}ポイント かわった（±10 まで）`);
    }
    if (ch.no >= 4 && (bruteMax > 45 || smart < 65 || smart - bruteMax < 30)) problems.push(`第${ch.no}章 ゴリ押し ${bruteMax}% 相性 ${smart}%（ゴリ押し 45 いか・相性 65 いじょう・差 30 いじょう）`);
    console.log(`第${ch.no}章  なし${pct(base)}  ふつう${pct(normal)}  ゴリ押し ${brutes.map(pct).join('')}（最大${pct(Math.max(...brutes))}）  相性${pct(smart)}  とかない${pct(none)}`);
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
if (problems.length > 0) {
  console.log(`\n✗ 目標の 外：\n  ${problems.join('\n  ')}`);
  if (process.env.BAND === '1') process.exit(1);
} else console.log('\n✓ 目標の 中');
