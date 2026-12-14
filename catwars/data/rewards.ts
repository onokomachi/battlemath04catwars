// ── 報酬の数（2026-11-15 CW-4a。scripts/progressionSim.ts で決めた）─────────────────
// 画面（bridge.ts・useArmyStore）と 進み方の計算（progressionSim）が同じ数を使うよう、ここに1つだけ置く。

/** むずかしさ3の問題を まちがえずに解いたときの 💠 */
export const CREDIT_PER_CORRECT = 12;
/** むずかしさ3の問題を まちがえずに解いたときの ⚡（その日の出撃バフに使う） */
export const ENERGY_PER_CORRECT = 2;
/** むずかしさ3の問題を まちがえずに解いたとき、出撃の5枠の系統それぞれに入るXP */
export const STUDY_XP_PER_CORRECT = 12;
/**
 * 復習の期限が来た項目（わすれかけ・にがて。portal/due.ts）を まちがえずに といたとき、もう少し ⚡（その日の出撃バフに使う）。
 * 速さでは 出さない・1つの項目に 1日1回だけ（解くと しるしが 消える）。名乗っている子だけ（おためし・体験・デモは しるしが 無いので 入らない）
 */
export const DUE_REVIEW_BONUS_ENERGY = 1;
/** 戦闘のあと、出撃させた系統それぞれに入るXP（勝ち／負け。負けても育つ） */
export const BATTLE_XP_WIN = 150;
export const BATTLE_XP_LOSS = 50;

/** 💠 のはじめの額（施設を1つ買えるくらい） */
export const START_CREDITS = 500;
/** 💠 の上限（事実上なし。前は 8000 で、施設を持ちつづける形では すぐ止まってしまう） */
export const MAX_CREDITS = 9_999_999;

/** 星（★1〜3）：勝ったうえで、まちがえずに解けた割合で決める。速さでは決めない（急いで雑に解くことを得にしない） */
export function starsFor(answered: number, perfect: number): 1 | 2 | 3 {
  if (answered <= 0) return 1;
  const rate = perfect / answered;
  if (answered >= 8 && rate >= 0.9) return 3;
  if (answered >= 5 && rate >= 0.7) return 2;
  return 1;
}
