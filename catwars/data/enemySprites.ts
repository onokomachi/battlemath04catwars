// 敵とボスの絵（2026-12-14〜 先生の ポップな 新しい絵。320×320 の WebP・背景透過。`docs/ART_LIST.md`）。
// 取りこみは scripts/import-pop-sprites.mjs（右むきで 届いた 絵は そこで 左右はんてん ずみ）。
// 絵は 左むき（ネコと 向かいあう）で そろえてあるので、ここでは 反転しない。
// 同じ名前で上書きしない（新しい名前で足して、ここを書きかえる）。むかしの png（/assets/sprites/enemies/）は 端末の 覚えのため 消さない。
import type { EnemyUnitKind } from './campaign';

const DIR = '/assets/sprites/pop/enemies';

/** 敵の兵の種類 → 絵（boss＝皇帝の親衛隊） */
export const ENEMY_UNIT_SPRITE: Record<EnemyUnitKind, string> = {
  grunt: `${DIR}/enemy-grunt.webp`,
  shooter: `${DIR}/enemy-shooter.webp`,
  runner: `${DIR}/enemy-runner.webp`,
  brute: `${DIR}/enemy-brute.webp`,
  guard: `${DIR}/enemy-guard.webp`,
  medic: `${DIR}/enemy-medic.webp`,
  kamikaze: `${DIR}/enemy-kamikaze.webp`,
  flyer: `${DIR}/enemy-flyer.webp`,
  boss: `${DIR}/enemy-elite.webp`,
};

const BOSS_CHAPTERS = new Set(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8']);

/** 章のボスの絵（章の id → 絵。絵の無い章は undefined） */
export function bossSprite(chapterId: string): string | undefined {
  return BOSS_CHAPTERS.has(chapterId) ? `${DIR}/boss-${chapterId}.webp` : undefined;
}

/** 戦闘の敵の兵（sim の kind）→ 絵。kind の無いもの（対戦の相手のネコなど）は undefined */
export function enemyUnitSprite(kind: string | undefined): string | undefined {
  return kind && kind in ENEMY_UNIT_SPRITE ? ENEMY_UNIT_SPRITE[kind as EnemyUnitKind] : undefined;
}

/**
 * kind の 無い 敵（墓から 出てくる スケルトンガード など）の 絵（2026-12-17。前は 棒人間で 描かれていた）。
 * **新しい 絵は 作らない**：今ある 敵の 絵を 色ちがい（CSS の filter）で 当てる。どれに 当てたかは docs/ART_LIST.md。
 */
export const ENEMY_SUBTYPE_ART: Record<string, { src: string; filter: string }> = {
  // 墓から 出てくる 兵：親衛兵（guard）の 絵を 白っぽい 骨の 色に（灰色に して 明るく）
  skeleton: { src: `${DIR}/enemy-guard.webp`, filter: 'grayscale(0.95) brightness(1.35) contrast(1.05)' },
};
export function enemySubtypeArt(subType: string | undefined): { src: string; filter: string } | undefined {
  return subType && subType in ENEMY_SUBTYPE_ART ? ENEMY_SUBTYPE_ART[subType] : undefined;
}
/** どの 絵にも 当てはまらない 敵の 兵の 絵（棒人間は 出さない）。ざこの 絵 */
export const ENEMY_FALLBACK_SPRITE = `${DIR}/enemy-grunt.webp`;
