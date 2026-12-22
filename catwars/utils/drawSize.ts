/**
 * 戦場・画面の **絵の 大きさ（表示だけ）** の 表（2026-12-22。強いキャラほど 大きく）。
 * 当たり・射程・座標・sim は ここを 見ない。大きさを 変えるのは この 1か所（試験 scripts/drawSizeTest.ts）。
 * 単位は 盤面の px（1マス＝40px）。足もと（下の はし）は どの 大きさでも 同じ 高さ（UNIT_FOOT）。
 */
import { CHARACTER_BY_ID } from '../data/characters';
import type { EnemyUnitKind, ChapterTier } from '../data/campaign';

/** 足もとの 位置（マスの まん中から 下へ px） */
export const UNIT_FOOT = 24;
/** ふつうの ネコの いちばん 小さい 大きさ（小さい子でも 見える） */
export const CAT_MIN = 56;
/** 進化（段階 1・2・3）の 倍率 */
export const STAGE_MULT = [1, 1.1, 1.2] as const;
/** ボスの ネコ（スーパーレア）の 段階ごとの 大きさ */
export const BOSS_CAT_SIZE = [120, 135, 150] as const;
/** 伝説の 宇宙ネコ（出撃に えらんだ 系統の ネコ） */
export const LEGEND_SIZE = 124;
/** 敵の 兵（章の ふつうの 兵は 56〜64・つよい 兵は 80 前後） */
export const ENEMY_SIZE: Record<EnemyUnitKind, number> = {
  grunt: 60, shooter: 58, runner: 56, flyer: 64, medic: 58, kamikaze: 60,
  guard: 80, brute: 84,
  boss: 110, // 皇帝の親衛隊
};
/** 区画の 主（と 伝説の 敵） */
export const REGION_BOSS_SIZE = 130;
/** kind の 無い 兵（墓の スケルトンガード） */
export const SKELETON_SIZE = 56;
export const TITAN_SIZE = 110;
export const ALIEN_SIZE = 58;
/** げきむず・2だんめ（章ボスの 変身）の ときの 倍率 */
export const EXTREME_MULT = 1.1;
export const PHASE2_MULT = 1.15;
/** スマホ縦で 盤面が かくれない 上限 */
export const PHONE_UNIT_CAP = 120;
export const PHONE_COMMANDER_CAP = 150;
/** スマホ縦の ボスの ネコ（上限 120 の 中で、進化の 差が 見えるように 3段） */
export const PHONE_BOSS_CAT_SIZE = [104, 112, 120] as const;

export interface UnitLook {
  team: string;
  subType: string;
  /** 敵の 兵の しゅるい */
  kind?: string;
}
export interface DrawContext {
  /** 味方の ネコの 進化の 段階 */
  stage?: 1 | 2 | 3;
  /** 出撃に えらんだ 伝説の 系統（無ければ null） */
  legendFamily?: string | null;
  /** kind='boss' の 敵が 区画の 主・伝説（独自の 絵）か */
  regionBoss?: boolean;
  tier?: ChapterTier;
  phase2?: boolean;
  compact?: boolean;
}

/** ネコの 大きさ（味方。ボス・伝説も） */
export function catDrawSize(familyId: string, stage: 1 | 2 | 3 = 1, legend = false, compact = false): number {
  if (legend) return LEGEND_SIZE;
  if (familyId.startsWith('boss')) return (compact ? PHONE_BOSS_CAT_SIZE : BOSS_CAT_SIZE)[stage - 1];
  const body = CHARACTER_BY_ID[familyId]?.bodySize ?? 30;
  return Math.round(Math.max(CAT_MIN, CAT_MIN + (body - 26) * 0.7) * STAGE_MULT[stage - 1]);
}

function rawSize(u: UnitLook, c: DrawContext): number {
  if (u.team === 'NEUTRAL') return u.subType === 'titan' ? TITAN_SIZE : ALIEN_SIZE;
  if (u.team === 'ATTACKER') return catDrawSize(u.subType, c.stage ?? 1, c.legendFamily === u.subType, c.compact);
  // 敵
  if (u.kind && u.kind in ENEMY_SIZE) {
    const boss = u.kind === 'boss';
    let s = boss && c.regionBoss ? REGION_BOSS_SIZE : ENEMY_SIZE[u.kind as EnemyUnitKind];
    if (c.tier === 'extreme') s *= EXTREME_MULT;
    if (boss && c.phase2) s *= PHASE2_MULT;
    return Math.round(s);
  }
  if (u.subType === 'skeleton') return SKELETON_SIZE;
  if (CHARACTER_BY_ID[u.subType]) return catDrawSize(u.subType, 1, false, c.compact); // 対戦の あいての ネコ
  return SKELETON_SIZE;
}

/** 戦場の 兵の 絵の 大きさ（盤面 px） */
export function unitDrawSize(u: UnitLook, c: DrawContext = {}): number {
  const s = rawSize(u, c);
  return c.compact ? Math.min(PHONE_UNIT_CAP, s) : s;
}

/** 章の ボス（敵の 大将）の 立ち姿の 大きさ：第1章 120 → 第8章 170 */
export function commanderDrawSize(chapterNo: number, c: Pick<DrawContext, 'tier' | 'phase2' | 'compact'> = {}): number {
  const no = Math.max(1, Math.min(8, chapterNo));
  // スマホ縦は 章ごとの 差を 小さく（2だんめで 大きくなる 余地を 残す）
  let s = c.compact ? 120 + (no - 1) * 2 : 120 + ((no - 1) * 50) / 7;
  if (c.tier === 'extreme') s *= EXTREME_MULT;
  if (c.phase2) s *= PHASE2_MULT;
  s = Math.round(s);
  return c.compact ? Math.min(PHONE_COMMANDER_CAP, s) : s;
}

/** ネコ軍団・出撃・図鑑などの 絵：ボスは 少し 大きく（枠から はみ出さない 1.15倍） */
export function menuArtSize(familyId: string, base: number): number {
  return familyId.startsWith('boss') ? Math.round(base * 1.15) : base;
}
