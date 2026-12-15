/**
 * 個体の クセを ネコの 性能表に かける（試合の前に 1回。遠征の ルール `expedition/rules.ts` の `applyRuleToConfig` と 同じ 作り）。
 * **sim（catwars/sim/）の 中では 個体も ストアも 見ない**＝決定性は そのまま。クセなしの 試合は 入力が まったく かわらない。
 * 効き目は 1つの クセで 最大 +25%（QUIRK_PCT_CAP）。
 */
import type { SimConfig, UnitStatLine } from '../sim/types';
import { quirkMult, type QuirkId } from './quirks';
import type { QuirkPicks } from './core';

/** 1つの系統の 性能表（1行）に クセを かける（元の行は かえない） */
export function applyQuirkToLine(line: UnitStatLine, q: QuirkId, lv: number): UnitStatLine {
  return applyQuirkMult(line, q, quirkMult(lv));
}

/** 倍率（1.2 など）を 直接 かける（伝説の 固定の クセ legends/apply.ts も これを 使う） */
export function applyQuirkMult(line: UnitStatLine, q: QuirkId, m: number): UnitStatLine {
  if (m === 1) return line;
  switch (q) {
    case 'tough': return { ...line, hp: Math.round(line.hp * m) };
    case 'claw': return { ...line, damage: Math.round(line.damage * m) };
    case 'swift': return { ...line, moveSpeed: line.moveSpeed * m };
    case 'rapid': return { ...line, attackSpeed: Math.max(1, Math.round(line.attackSpeed / m)) };
    case 'bossbane': return { ...line, skills: { ...(line.skills ?? {}), vsBossMult: (line.skills?.vsBossMult ?? 1) * m } };
    case 'guardbreak': return { ...line, skills: { ...(line.skills ?? {}), vsGuardMult: (line.skills?.vsGuardMult ?? 1) * m } };
  }
}

/** ネコ（P1）の 性能表に 個体の クセを あてた SimConfig を返す（元の cfg は かえない。出撃の 表に 無い 系統は とばす） */
export function applyIndividualsToConfig(cfg: SimConfig, picks: QuirkPicks): SimConfig {
  const fams = Object.keys(picks).filter((f) => cfg.unitStats.P1[f]);
  if (fams.length === 0) return cfg;
  const p1 = { ...cfg.unitStats.P1 };
  for (const f of fams) p1[f] = applyQuirkToLine(p1[f], picks[f].q, picks[f].lv);
  return { ...cfg, unitStats: { ...cfg.unitStats, P1: p1 } };
}
