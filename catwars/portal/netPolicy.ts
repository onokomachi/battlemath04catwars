/**
 * 通信の間かくのきまり（2026-12-10。SANMON の services/netPolicy.ts と同じ きまり・同じ式）。
 *
 * 35人が いっせいに 同じ間かくで 問い合わせると、サーバ（無料枠の小さな共有CPU）が つまる（SANMON で 全通信が 504 に なった）。
 * そこで ① 間かくに ばらつき（jitter）を入れ ② 失敗したら 少しずつ 間を のばす（指数バックオフ）。
 * CAT-WARS の 通信は ぜんぶ ここを とおす（くんれんじょう・モード・セーブ・記録・遠征・なかま・対戦。数の表は NET と docs/PORTAL.md）。
 * **ここの数を かえたら docs/PORTAL.md の表と `npm run test:net` も なおす。**
 * 失敗を「また すぐ」で 送りなおさない（35人が いっせいに やりなおして つまりを ひどくする）。やりなおしには かならず ばらつきを 入れる。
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

/** 同じ仕事を「最後に やってから minGapMs は あける」ための ゲート（時刻は 差しかえられる） */
export function makeGate(minGapMs: number, now: () => number = Date.now) {
  let last = -Infinity;
  return {
    /** やってよいなら true にして 時刻を きろくする */
    try(): boolean {
      const t = now();
      if (t - last < minGapMs) return false;
      last = t;
      return true;
    },
    /** 最後に やった時刻（まだなら -Infinity） */
    lastAt: () => last,
    reset(): void { last = -Infinity; },
  };
}

/**
 * 失敗のかぞえと、「次に やってよい時刻」。base → 2倍 … cap（ばらつきつき）。
 * fail() が 次まで 待つ ミリ秒を 返す。ok() で もとにもどる。
 * force（タブを かくすとき など 急ぐもの）も 失敗中は forceGapMs に 1回までに する（waitMs(true)）。
 */
export function createBackoff(baseMs: number, capMs: number, o: { now?: () => number; rnd?: () => number; forceGapMs?: number } = {}) {
  const now = o.now ?? Date.now;
  const forceGap = o.forceGapMs ?? 5_000;
  let fails = 0;
  let until = 0;
  let lastTry = -Infinity;
  return {
    fails: () => fails,
    /** 試しに やった（force の 5秒ゲート用） */
    tried(): void { lastTry = now(); },
    ok(): void { fails = 0; until = 0; },
    fail(): number {
      const d = backoffDelay(fails, baseMs, capMs, o.rnd);
      fails += 1;
      until = now() + d;
      return d;
    },
    /** 次に やってよいまで あと何ミリ秒か（0 ならいま よい）。force は 失敗中でも forceGapMs に 1回 */
    waitMs(force = false): number {
      if (fails === 0) return 0;
      if (force) return Math.max(0, lastTry + forceGap - now());
      return Math.max(0, until - now());
    },
    reset(): void { fails = 0; until = 0; lastTry = -Infinity; },
  };
}

/**
 * 通信の 間かく・やりなおしの 数の 表（ミリ秒）。画面・同期の コードは ここの 名前を 使う。
 * docs/PORTAL.md「通信の間かくのきまり」の 表と おなじ。`npm run test:net` が コードと 見くらべる。
 */
export const NET = {
  /** 記録（戦闘の問題。portal/answerSync.ts）：解いてから まとめて 送るまで */
  answerWait: 15_000,
  /** 記録：戦闘の おわり（portal/answerSync.ts） */
  battleEndWait: 500,
  /** 記録：失敗したときの やりなおし 5秒 → 倍 … 最大2分 */
  answerRetryBase: 5_000,
  answerRetryCap: 120_000,
  /** セーブ：成功したら 次まで あける */
  saveMinGap: 30_000,
  /** セーブ：失敗したら 15秒 → 倍 … 最大10分 */
  saveRetryBase: 15_000,
  saveRetryCap: 600_000,
  /** セーブ：force（タブを かくすとき）でも 失敗中は 5秒に 1回まで */
  saveForceGap: 5_000,
  /** セーブ：定期の 送りかた（usePortal）と 問題を 解いてからの 待ち */
  saveIntervalEvery: 60_000,
  saveAfterSolve: 10_000,
  /** スタミナ・町（sanmon_status）：8秒いないに 読んでいれば 読まない／モード（sanmon_modes）：30秒いない */
  statusMinGap: 8_000,
  modesMinGap: 30_000,
  /** タブに もどったとき：60秒 いじょう はなれていたときだけ 読みなおす */
  visibleMinAway: 60_000,
  /** モードの 定期読みなおし（2分ごと・±20%）。読めなかったら 4分 → 5分に のばす */
  modesPoll: 120_000,
  modesPollCap: 300_000,
  /** 読めなくて 閉じているとき（つうしんが うまく いかないよ）の 自動やりなおし 5秒 → 倍 … 最大2分 */
  closedRetryBase: 5_000,
  closedRetryCap: 120_000,
  /** スタミナ・きょうの分 など 読みなおしの 失敗：5秒 → 倍 … 最大2分（くんれんじょう） */
  readRetryBase: 5_000,
  readRetryCap: 120_000,
  /** 遠征（学級の合計・星）：読めたら 60秒は 読まない・失敗は 5秒 → 倍 … 最大2分 */
  expeditionFresh: 60_000,
  /** なかまの基地（読む）：読めたら 60秒は 読まない・失敗は 5秒 → 倍 … 最大2分 */
  friendFresh: 60_000,
  /** なかまの基地（しまう）：失敗は 30秒 → 倍 … 最大10分 */
  shareRetryBase: 30_000,
  shareRetryCap: 600_000,
  /** 対戦のへや：ロビーの 読みなおし 10秒（±20%）・失敗は 20秒まで のばす。合図（Realtime の pg 3秒ごと・25秒で いなくなった）は 通信の数に 入らない */
  versusLobbyPoll: 10_000,
  versusLobbyPollCap: 20_000,
  /** 出撃の関門（portal/gate.ts）：sanmon_spend を 待つのは 10秒まで（打ち切っても 同じ eventId で もういちど＝二重に 引かれない） */
  spendTimeout: 10_000,
  /** 出撃の関門：使う前の 読み取り（モード・出題の範囲。あわせて）は 8秒まで・ことわられた あとの モードの 読みなおしは 3秒まで */
  gateReadTimeout: 8_000,
  gateRecheckTimeout: 3_000,
  /** 出撃の関門で 3秒 いじょう 待つときは ボタンの字を「サーバと はなしちゅう…」に */
  spendSlowNote: 3_000,
  /** 戦闘の問題：単元ごとの 部品を 待つ 上限（すぎて 1つでも 読めていれば その単元だけで はじめる） */
  packWait: 10_000,
} as const;
