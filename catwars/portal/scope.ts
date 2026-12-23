/**
 * 出題の範囲を SOL・体験版の公開範囲と同じにする（2026-12-09 先生と決めた）。純粋な関数と、読みこみ（deps で差しかえ）だけ。
 *
 * - 名乗っている子：その学級で 先生が SOL で 閉じている 単元アプリ（サーバの `my_closed_apps`・kit の `fetchClosedApps`）の 単元は 出さない。
 *   **ただし kit の alwaysOpen の 3単元（大きい数・折れ線グラフ・角）は 閉じない**（2026-12-23。閉じると 区画を まだ ひらいていない子が
 *   どの章にも 出撃できず「せんせいが たんげんを ひらくまで まってね」に なった。SANMON・ムシカードバトルと 同じ きまり）。
 * - 体験版（#trial）・おためし（学級コードなし）：サーバの `trial_apps`（kit の `fetchTrialApps`＝体験に出す設定の アプリ）の 単元だけ。
 * - デモモード・ポータルにつないでいないビルド：いまのまま 全部の単元。
 * - **読めなかったとき（2026-12-10 先生と決めた「読めないときは閉じる」。kit 0.38〜の openCache）**：
 *     名乗っている子は、kit が きょう読めた結果を使う。それも無ければ **出撃・くんれんじょうを止めて**「つうしんが うまく いかないよ。すこし まってね」
 *     （`unavailable: true`。「全部の単元」に 戻さない）。間をのばして 自動で やりなおす（usePortal の beginScope）。
 *     おためし・体験版は いままでどおり（kit の 体験のアプリ一覧の 覚えに したがう。読めなくて 覚えも 無ければ 制限しない）。
 * - 単元とアプリの対応は learn/gradePack.ts の PACK_UNITS（アプリの無い単元は もともと 出していない）。
 * - 開いている単元が 1つも 無いときは 出撃の関門（portal/gate.ts）で 止める（NO_UNITS_MESSAGE）。
 * - 範囲は 出撃の はじめに 1回だけ 読む（portal/usePortal.ts の beginScope）。問題ごとには 通信しない。
 */
import { SANMON_UNITS } from 'learning-app-kit/sanmon';
import { PACK_UNITS } from '../learn/gradePack';

/** はじめから ひらいている 単元（kit の alwaysOpen＝大きい数・折れ線グラフ・角）。SOL で アプリが 閉じて いても ゲームの 中では 出す（SANMON・ムシカードバトル・くんれんじょうと 同じ） */
const ALWAYS_OPEN: ReadonlySet<string> = new Set(SANMON_UNITS.filter((u) => u.alwaysOpen).map((u) => u.key));

export const NO_UNITS_MESSAGE = 'せんせいが たんげんを ひらくまで まってね';
/** 単元は 先生が ひらいているが、月の ちずの 区画を まだ 1つも ひらいていない（先生の せいに しない） */
export const NO_REGIONS_MESSAGE = '月の ちずで 区画を 1つ ひらくと 出撃できるよ。「くんれんじょう」で れんしゅうしよう';
/** 読めなくて 単元の 開け閉めが 分からない（きょうの覚えも 無い）とき。kit の UNAVAILABLE_MESSAGE と おなじ文 */
export const SCOPE_UNAVAILABLE_MESSAGE = 'つうしんが うまく いかないよ。すこし まってね';

/**
 * いまの出題の範囲。
 * - open：開いている単元の key（制限なし＝null）
 * - unavailable：名乗っている子で、読めなくて きょうの覚えも 無い（open は 空＝何も 出さない側に 倒す。呼ぶ側は 文を 出して 止める）
 * - retryInMs：unavailable のとき、次に 読んでよいまで（自動で やりなおす タイマーに 使う）
 */
export interface UnitScope { open: string[] | null; unavailable: boolean; retryInMs: number }
export const SCOPE_ALL: UnitScope = { open: null, unavailable: false, retryInMs: 0 };

/**
 * 開いている単元の key。closedApps（名乗っている子）か trialApps（体験・おためし）の どちらかを 渡す。
 * どちらも null（読めない・つないでいない）なら null＝制限しない。
 */
export function openUnitKeys(o: { closedApps?: ReadonlySet<string> | null; trialApps?: readonly string[] | null }): string[] | null {
  if (o.closedApps) return PACK_UNITS.filter((u) => ALWAYS_OPEN.has(u.key) || !o.closedApps!.has(u.appId)).map((u) => u.key);
  if (o.trialApps) return PACK_UNITS.filter((u) => o.trialApps!.includes(u.appId)).map((u) => u.key);
  return null;
}

/**
 * えらんだ範囲を 開いている単元に しぼる。open が null（制限なし）ならそのまま。
 * しぼったら 空になるとき（えらんだ単元が ぜんぶ 閉じている）は 開いている単元 ぜんぶ。
 */
export function narrowToScope(chosen: readonly string[], open: readonly string[] | null): string[] {
  if (!open) return [...chosen];
  const r = chosen.filter((k) => open.includes(k));
  return r.length > 0 ? r : [...open];
}

export interface ScopeDeps {
  /** ポータルにつないだビルドか */
  configured: () => boolean;
  /** デモモード（いまのまま 全部） */
  isDemo: () => boolean;
  /** 名乗っている子の id（おためし・体験版は null） */
  studentId: () => string | null;
  /** kit の fetchClosedAppsDetail（読めなくて きょうの覚えも 無ければ closed が null） */
  fetchClosed: (studentId: string) => Promise<{ closed: ReadonlySet<string> | null; retryInMs: number }>;
  /** kit の fetchTrialApps の appId の一覧（読めなければ null） */
  fetchTrial: () => Promise<string[] | null>;
}

/** いまの範囲（開いている単元の key。名乗っていて 読めない＝unavailable。制限なしは open が null） */
export async function loadUnitScope(deps: ScopeDeps): Promise<UnitScope> {
  if (!deps.configured() || deps.isDemo()) return SCOPE_ALL;
  const sid = deps.studentId();
  if (sid) {
    // 名乗っている子：読めなくて 覚えも 無い（例外も）ときは 閉じる（全部には しない）
    let r: { closed: ReadonlySet<string> | null; retryInMs: number };
    try { r = await deps.fetchClosed(sid); } catch { r = { closed: null, retryInMs: 5_000 }; }
    if (!r.closed) return { open: [], unavailable: true, retryInMs: r.retryInMs };
    return { open: openUnitKeys({ closedApps: r.closed }), unavailable: false, retryInMs: 0 };
  }
  // おためし・体験版：いままでどおり（読めない・覚えも 無いときは 制限しない）
  try {
    return { open: openUnitKeys({ trialApps: await deps.fetchTrial() }), unavailable: false, retryInMs: 0 };
  } catch {
    return SCOPE_ALL;
  }
}
