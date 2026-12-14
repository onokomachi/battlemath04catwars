/**
 * おためし・体験（学級コードなし）の 区画の 4つの 条件の 台帳（端末の 中だけ。**通信は しない・kit の 送信の 部品は 読まない**）。
 * 数える ところは training/ledgerCore.ts（純粋）。ここは 保存（localStorage の `cw_train_ledger_v1`＝おためしの セーブに だけ 入る）と 階段の 記録の 読みとり。
 *  ・portal/training.ts の record が 'local' のとき 1問ごとに noteLocalRecord を 呼ぶ。
 *  ・実力の階段は kit の TrialScreen が 端末の 入れ物（lak_trial_v1_cwl-<app>。apps/_shims/trialPortal.ts が 名前を 変えている）に のこす。
 *    その 割合は loadTrials から（kit の trial は 重くないが、ホームの JS に 入れないため 画面の側で 読む＝territory/status.ts）。
 * ムシカードバトルの src/learning/townLedger.ts と 同じ 作り。
 */
import { jstDay } from 'learning-app-kit/sync';
import { TOWN_LEDGER_KEY } from './saveKeys';
import { applyRecord, parseLedger, type LedgerRec, type TownLedger } from '../training/ledgerCore';
import type { KV } from './saveProfile';

const ls = (): KV | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

export { TOWN_LEDGER_KEY };
/** おためし・体験の 実力の階段の 入れ物の 名前の 頭（apps/_shims/trialPortal.ts の LOCAL_TRIAL_PREFIX と おなじ） */
export const LOCAL_TRIAL_APP_PREFIX = 'cwl-';

export function readTownLedger(store: KV | null = ls()): TownLedger {
  try { return parseLedger(store?.getItem(TOWN_LEDGER_KEY)); } catch { return parseLedger(null); }
}

/** 解いた 1問の 記録を 台帳に 足す（おためし・体験の ときだけ 呼ぶ）。変わったら true */
export function noteLocalRecord(app: string, rec: LedgerRec, now: number = Date.now(), store: KV | null = ls()): boolean {
  try {
    const l = readTownLedger(store);
    if (!applyRecord(l, app, rec, jstDay(now))) return false;
    store?.setItem(TOWN_LEDGER_KEY, JSON.stringify(l));
    return true;
  } catch { return false; /* 保存できなくても 学習は つづける */ }
}
