/**
 * 月の ちずの 「ひらく 材料」を いまの 状態から つくる（2026-12-14）。判定そのものは territory/core.ts（kit の sanmonUnits）。
 *
 *  ・名乗っている子（training.mode()＝'class'）：usePortal が 読んだ SANMON の status（サーバの sanmon_status）。**読めていなければ 閉じる**（unavailable）。
 *    読みなおしは 画面を 開いたとき・タブに もどったときだけ（portal/usePortal.ts の refreshStatusSoft。8秒の 間・失敗は のばす）。ここは 通信しない。
 *  ・おためし・体験（'local'）：通信 0件。学級と おなじ 4つを 端末の 記録（portal/townLedger.ts・training.ts・kit の 実力の階段の 入れ物）から 数える。
 *  ・デモ：ぜんぶ ひらく。
 */
import { loadTrials } from 'learning-app-kit/trial';
import type { SanmonStatus } from 'learning-app-kit/sanmon';
import { usePortalStore } from '../portal/usePortal';
import { training } from '../portal/training';
import { readTownLedger, LOCAL_TRIAL_APP_PREFIX } from '../portal/townLedger';
import { statusFromLedger, trialRatioOf, type TownLedger } from '../training/ledgerCore';
import { PACK_UNITS } from '../learn/gradePack';
import { isDemo } from '../portal/demoMode';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { gateFromStatus, chapterRegionView, type RegionGate, type ScopeView } from './core';

/** 実力の 階段で ひとりで 登った いちばん 高い 段の 割合（0〜1。おためし・体験の 端末の 記録） */
export const localTrialRatio = (app: string): number => trialRatioOf(loadTrials(`${LOCAL_TRIAL_APP_PREFIX}${app}`));

/** おためし・体験：端末の 台帳から 区画の 材料を つくる（通信 0件。試験では 材料を 差しかえて 呼ぶ） */
export function localRegionGate(
  ledger: TownLedger = readTownLedger(),
  masteredOf: (app: string) => string[] = training.masteredSkills,
  trialOf: (app: string) => number = localTrialRatio,
): RegionGate {
  return gateFromStatus(statusFromLedger(ledger, PACK_UNITS.map((u) => u.appId), masteredOf, trialOf));
}

/** 名乗っている子：SANMON の status から（読めていなければ 閉じる） */
export function classRegionGate(status: SanmonStatus | null): RegionGate {
  return status ? gateFromStatus(status) : { kind: 'unavailable' };
}

/** いまの 材料（同期。通信しない） */
export function currentRegionGate(): RegionGate {
  const m = training.mode();
  if (m === 'demo') return { kind: 'all' };
  if (m === 'class') return classRegionGate(usePortalStore.getState().status);
  return localRegionGate();
}

/**
 * いまの 出題の 範囲（名乗っている子は 読めるまで 閉じる）→ 判定の 材料。月の ちずの 画面（useScopeView）と 章（chapterRegions）が 同じ 読み方を する。
 * pending＝名乗っていて まだ 範囲を 読めていない。
 */
export function scopeViewOf(mode: 'class' | 'local' | 'demo', demo: boolean, scope: readonly string[] | null, down: boolean): { view: ScopeView; pending: boolean } {
  if (mode === 'demo' || demo) return { view: { open: null, down: false }, pending: false };
  if (mode === 'class') {
    if (down) return { view: { open: [], down: true }, pending: false };
    if (scope === null) return { view: { open: [], down: true }, pending: true };
    return { view: { open: [...scope], down: false }, pending: false };
  }
  return { view: { open: scope ? [...scope] : null, down: false }, pending: false };
}

export interface OpenRegions {
  /** いま 入れる 区画（＝章の 問題に 出せる 単元）の key */
  keys: string[];
  /** 先生が 閉じていない 区画の 数 */
  available: number;
  /** 読めている か（名乗っていて 範囲・スタミナの status が まだ 読めていない ＝ false → 章は 閉じる） */
  known: boolean;
  /** 範囲が 読めない（名乗っていて 読めなくて 覚えも 無い） */
  down: boolean;
}

/** いま ひらいている 区画（同期。通信しない。ストアから）。章の 出題・章の 開放の 入口 */
export function currentOpenRegions(): OpenRegions {
  const p = usePortalStore.getState();
  const mode = training.mode();
  const { view } = scopeViewOf(mode, isDemo(), p.scope, p.scopeUnavailable);
  const r = chapterRegionView(view, currentRegionGate(), useTerritoryStore.getState(), p.opened);
  const known = !(mode === 'class' && (view.down || p.status === null));
  return { keys: r.open, available: r.available, known, down: view.down };
}
