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
import { gateFromStatus, type RegionGate } from './core';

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
