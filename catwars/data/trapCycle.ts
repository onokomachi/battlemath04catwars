// ── 電撃トラップの くりかえし（2026-12-21 先生の おねがい「一定時間ごとに 発動しなおせるように」）──
//
// 対象は **子どもの 側の トラップだけ**（PVE は P1・同時対戦は 2人とも）。章・区画・遠征の 敵の トラップと、
// なかまの 基地（守る側）の トラップは 今までどおり（1回 とびだしたら 出たまま）＝合わせた 勝率を 動かさない。
//
//   もぐって じゅんび（ねらわれない）→ 敵が とどく ところに 来る → とびだして、とどく 敵 ぜんぶに 強い でんげき
//   → activeMs の あいだ たたかう（ねらわれる）→ もぐる → rechargeMs じゅうでん → また じゅんび …（こわされるまで）
//
// HP は もどらない。数は ここ 1か所（試合の 前に SimConfig.trapCycle に 焼きこむ。sim は ここを 直接 読まない）。
// くらべる：npx tsx scripts/trapBalance.ts

export interface TrapCycle {
  /** とびだして たたかう 時間 */
  activeMs: number;
  /** もぐって じゅうでん する 時間（じゅうでんが おわるまで とびださない） */
  rechargeMs: number;
  /** とびだした しゅんかんの 1発の ばいりつ（とどく 敵 ぜんぶに 当たる） */
  burstMult: number;
}

export const TRAP_CYCLE: TrapCycle = { activeMs: 6000, rechargeMs: 5000, burstMult: 2 };
