/**
 * 研究の 効きめを 試合の 前の 入力に あてる（2026-12-15 段階3。個体の individuals/apply.ts と おなじ作り）。
 * **sim（catwars/sim/）の 中では 研究も ストアも 見ない**＝決定性は そのまま。研究が なければ 入力は まったく かわらない（同じ cfg を そのまま 返す）。
 *   - シールドを へらす／はじめの ⚡ を ふやす → SimConfig（difficulty.bossShield・startEnergy.P1）
 *   - 施設の HP・こうげき → playerBuildings の mult（battleFacilityMults）
 *   - 勝ったときの 💠・兵舎・Lv上限 → 画面・ストアが 読む（このファイルの 関数）
 */
import { BuildingType } from '../types';
import type { SimConfig } from '../sim/types';
import {
  FACILITY_BUY_COST, LEVELED_COMBAT, MAX_FACILITY_LEVEL, buyCost, facilityMult, powerPlantBonus,
} from '../data/facilities';
import { effectsOf, noResearchEffects, type ResearchEffects } from './core';
import { useResearchStore } from '../store/useResearchStore';

/** いまの 研究の 効きめ（ストアから） */
export const currentEffects = (): ResearchEffects => effectsOf({ r: useResearchStore.getState().r });

/** 試合の 前に かける（ネコの 性能表は さわらない）。効きめが 無ければ おなじ cfg */
export function applyResearchToConfig(cfg: SimConfig, fx: ResearchEffects = currentEffects()): SimConfig {
  let out = cfg;
  const shield = cfg.difficulty.bossShield ?? 0;
  if (fx.shieldCut > 0 && shield > 0) {
    out = { ...out, difficulty: { ...out.difficulty, bossShield: Math.max(0, shield - fx.shieldCut) } };
  }
  if (fx.startEnergy > 0) {
    out = { ...out, startEnergy: { ...out.startEnergy, P1: out.startEnergy.P1 + fx.startEnergy } };
  }
  return out;
}

/** その施設の Lv上限（10＋研究） */
export const facilityMaxLevel = (type: BuildingType, fx: ResearchEffects = currentEffects()): number =>
  MAX_FACILITY_LEVEL + (fx.levelCap[type] ?? 0);

/** 兵舎を 買う 値段（ダブル兵舎の 研究で やすく なる）。ほかは 今までの 値段 */
export function facilityBuyCost(type: BuildingType, nth: number, fx: ResearchEffects = currentEffects()): number {
  const c = buyCost(type, nth);
  if (type !== BuildingType.BARRACKS || fx.barracksCostMult === 1) return c;
  return Math.round((c * fx.barracksCostMult) / 10) * 10;
}
export const hasFacilityShop = (type: BuildingType): boolean => FACILITY_BUY_COST[type] > 0 || type === BuildingType.TOWN_HALL;

/** 系統を ひらく ときの 兵舎の 数（1つ いじょう 持つとき 研究で +n） */
export const barracksForUnlock = (owned: number, fx: ResearchEffects = currentEffects()): number => (owned > 0 ? owned + fx.barracksCount : 0);

/** 発電所の 勝ったときの 💠 の 上乗せ（研究ぶん込み。1つ 以上 持つとき） */
export function powerBonusWithResearch(count: number, level: number, fx: ResearchEffects = currentEffects()): number {
  return powerPlantBonus(count, level) + (count > 0 ? fx.powerBonus : 0);
}

/**
 * 試合に わたす 施設の 倍率（HP・こうげき）。レベルの 倍率 × 研究の 倍率。
 * ランチャーは 砲台と おなじ レベル。キャンプは レベルが 無いので 研究の 倍率だけ。
 */
export function battleFacilityMults(levelOf: (t: BuildingType) => number, fx: ResearchEffects = currentEffects()): Partial<Record<BuildingType, number>> {
  const out: Partial<Record<BuildingType, number>> = {};
  for (const t of LEVELED_COMBAT) out[t] = facilityMult(t, levelOf(t)) * (fx.mult[t] ?? 1);
  if (fx.mult[BuildingType.ARMY_CAMP]) out[BuildingType.ARMY_CAMP] = fx.mult[BuildingType.ARMY_CAMP];
  out[BuildingType.LAUNCHER] = facilityMult(BuildingType.CANNON, levelOf(BuildingType.CANNON)) * (fx.mult[BuildingType.CANNON] ?? 1);
  return out;
}

/** 勝ったときの 結晶ぼーなす（といて 勝った＝まちがえずに 1問いじょう）。ほかは 0 */
export const crystalBonusFor = (fx: ResearchEffects, win: boolean, perfect: number): number => (win && perfect > 0 ? fx.crystalPct : 0);

export { noResearchEffects };
