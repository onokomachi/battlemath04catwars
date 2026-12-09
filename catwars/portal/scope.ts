/**
 * 出題の範囲を SOL・体験版の公開範囲と同じにする（2026-12-09 先生と決めた）。純粋な関数と、読みこみ（deps で差しかえ）だけ。
 *
 * - 名乗っている子：その学級で 先生が SOL で 閉じている 単元アプリ（サーバの `my_closed_apps`・kit の `fetchClosedApps`）の 単元は 出さない。
 * - 体験版（#trial）・おためし（学級コードなし）：サーバの `trial_apps`（kit の `fetchTrialApps`＝体験に出す設定の アプリ）の 単元だけ。
 * - デモモード・ポータルにつないでいないビルド：いまのまま 全部の単元。
 * - 読めなかったとき（通信エラー）：制限しない＝全部の単元（遊びを止めない）。
 * - 単元とアプリの対応は learn/gradePack.ts の PACK_UNITS（アプリの無い単元は もともと 出していない）。
 * - 開いている単元が 1つも 無いときは 出撃の関門（portal/gate.ts）で 止める（NO_UNITS_MESSAGE）。
 * - 範囲は 出撃の はじめに 1回だけ 読む（portal/usePortal.ts の beginScope）。問題ごとには 通信しない。
 */
import { PACK_UNITS } from '../learn/gradePack';

export const NO_UNITS_MESSAGE = 'せんせいが たんげんを ひらくまで まってね';

/**
 * 開いている単元の key。closedApps（名乗っている子）か trialApps（体験・おためし）の どちらかを 渡す。
 * どちらも null（読めない・つないでいない）なら null＝制限しない。
 */
export function openUnitKeys(o: { closedApps?: ReadonlySet<string> | null; trialApps?: readonly string[] | null }): string[] | null {
  if (o.closedApps) return PACK_UNITS.filter((u) => !o.closedApps!.has(u.appId)).map((u) => u.key);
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
  /** kit の fetchClosedApps（読めなければ null） */
  fetchClosed: (studentId: string) => Promise<Set<string> | null>;
  /** kit の fetchTrialApps の appId の一覧（読めなければ null） */
  fetchTrial: () => Promise<string[] | null>;
}

/** いまの範囲（開いている単元の key。制限なし・読めないときは null） */
export async function loadUnitScope(deps: ScopeDeps): Promise<string[] | null> {
  if (!deps.configured() || deps.isDemo()) return null;
  try {
    const sid = deps.studentId();
    if (sid) return openUnitKeys({ closedApps: await deps.fetchClosed(sid) });
    return openUnitKeys({ trialApps: await deps.fetchTrial() });
  } catch {
    return null;
  }
}
