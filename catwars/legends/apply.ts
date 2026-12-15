/**
 * 仲間に なった 伝説の クセを ネコの 性能表に かける（試合の前に 1回。個体の クセ individuals/apply.ts と 同じ道）。
 * **sim（catwars/sim/）の 中では 伝説も ストアも 見ない。対戦（versus）には 使わない。**
 * 伝説は その系統の「特別な 個体」：出撃の 枠で 伝説を えらぶと、その 系統の ふつうの 個体の えらびは 使わない（かさねない）。
 * 2つの 固定の クセに それぞれ +LEGEND_QUIRK_PCT％（個体の クセの 上限 +25％ を こえない）。
 */
import type { SimConfig } from '../sim/types';
import { applyQuirkMult } from '../individuals/apply';
import type { QuirkId } from '../individuals/quirks';
import type { QuirkPicks } from '../individuals/core';
import { LEGEND_QUIRK_PCT, type LegendDef } from './core';

/** 伝説の 倍率（1.2） */
export const LEGEND_MULT = 1 + LEGEND_QUIRK_PCT / 100;

/** 伝説を 出す 試合の 個体の えらび：伝説の 系統の ふつうの 個体の えらびは はずす（元は かえない） */
export function picksWithoutLegendFamily(picks: QuirkPicks, legend: LegendDef | null): QuirkPicks {
  if (!legend || !picks[legend.fam]) return picks;
  const out = { ...picks };
  delete out[legend.fam];
  return out;
}

/** 伝説の 性能表への かけ（P1 の その系統の 行だけ。出撃の 表に 無い 系統は とばす） */
export function applyLegendToConfig(cfg: SimConfig, legend: LegendDef | null): SimConfig {
  if (!legend) return cfg;
  const line = cfg.unitStats.P1[legend.fam];
  if (!line) return cfg;
  let next = line;
  for (const q of legend.quirks as readonly QuirkId[]) next = applyQuirkMult(next, q, LEGEND_MULT);
  return { ...cfg, unitStats: { ...cfg.unitStats, P1: { ...cfg.unitStats.P1, [legend.fam]: next } } };
}
