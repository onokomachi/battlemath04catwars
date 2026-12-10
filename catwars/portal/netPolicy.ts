/**
 * 通信の間かくのきまり（2026-12-10。SANMON の services/netPolicy.ts と同じ きまり・同じ式）。
 *
 * 35人が いっせいに 同じ間かくで 問い合わせると、サーバ（無料枠の小さな共有CPU）が つまる（SANMON で 全通信が 504 に なった）。
 * そこで ① 間かくに ばらつき（jitter）を入れ ② 失敗したら 少しずつ 間を のばす（指数バックオフ）。
 * いまは くんれんじょう（portal/training.ts・components/training/）だけが 使う。ほかの 定期の読みなおし（usePortal の 2分ごと など）は これから（docs/PORTAL.md）。
 */

/** ms を ±ratio（既定 20%）ゆらす。みんなが同じ時刻に 動かないように */
export function jitter(ms: number, ratio = 0.2, rnd: () => number = Math.random): number {
  const d = ms * ratio;
  return Math.max(0, Math.round(ms - d + rnd() * 2 * d));
}

/**
 * 失敗が fails 回つづいたときの 次の待ち時間。base → 2倍 → 4倍 … cap まで。ばらつきつき。
 * fails が 0 のときは base（失敗していない）。
 */
export function backoffDelay(fails: number, baseMs: number, capMs: number, rnd: () => number = Math.random): number {
  const n = Math.max(0, fails | 0);
  const raw = Math.min(capMs, baseMs * 2 ** Math.min(n, 20));
  return jitter(raw, 0.25, rnd);
}
