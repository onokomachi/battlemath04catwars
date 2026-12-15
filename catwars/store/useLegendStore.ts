/**
 * 伝説の 宇宙ネコの 持ち物（段階・撃退の 勝ち・出撃えらび・出会いの 抽選の 回数）。鍵 SAVE_KEYS.legends（サーバの セーブにも 入る。約 0.1KB）。
 * 中身・判定は legends/core.ts（純粋）。ここは 入れものと 呼び出し口だけ。通信は しない。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SAVE_KEYS } from '../portal/saveKeys';
import { useTerritoryStore } from './useTerritoryStore';
import {
  addRepelWin, addTrialWin, checkEncounter, deployLegend, emptyLegends, sanitizeLegends, type LegendId, type LegendSave,
} from '../legends/core';

/** 戦いの 結果（結果画面に 出す） */
export type LegendOutcome =
  | { kind: 'none' }                       // 負け・まちがえずに といた 問題が 0
  | { kind: 'repel'; id: LegendId; counted: boolean }
  | { kind: 'joined'; id: LegendId };

interface LegendStore extends LegendSave {
  /** 直前の 結果（結果画面。端末の メモリだけ・セーブには 入れない） */
  last: { battleId: string; outcome: LegendOutcome } | null;
  /**
   * 区画の 戦いを はじめるとき 1回：出会うか（抽選）。出会ったら その 伝説の id。
   * force は 試験・開発の 確かめ用（本番では 使わない）。
   */
  checkEncounter: (regionKey: string, opts?: { now?: number; force?: boolean }) => LegendId | null;
  /** 撃退戦・試練の 結果（同じ battleId の 2回目は 何もしない）。勝ち＋まちがえずに 1問いじょう だけ 数える */
  settle: (r: { battleId: string; id: LegendId; trial: boolean; win: boolean; perfect: number }) => LegendOutcome | null;
  deploy: (id: LegendId | null) => void;
  reset: () => void;
}

const pure = (s: LegendStore): LegendSave => ({ stage: s.stage, wins: s.wins, deployed: s.deployed, chk: s.chk, chkDay: s.chkDay });

export const useLegendStore = create<LegendStore>()(
  persist(
    (set, get) => ({
      ...emptyLegends(),
      last: null,
      checkEncounter: (regionKey, opts) => {
        const r = checkEncounter(pure(get()), regionKey, useTerritoryStore.getState(), opts?.now ?? Date.now(), opts?.force);
        if (r.rolled) set({ stage: r.save.stage, chk: r.save.chk, chkDay: r.save.chkDay });
        return r.met;
      },
      settle: ({ battleId, id, trial, win, perfect }) => {
        if (get().last?.battleId === battleId) return null;
        let outcome: LegendOutcome = { kind: 'none' };
        if (win && perfect > 0) {
          const s = pure(get());
          if (trial) {
            const r = addTrialWin(s, id);
            if (r.joined) { set({ stage: r.save.stage }); outcome = { kind: 'joined', id }; }
          } else {
            const r = addRepelWin(s, id);
            set({ stage: r.save.stage, wins: r.save.wins });
            outcome = { kind: 'repel', id, counted: r.counted };
          }
        }
        set({ last: { battleId, outcome } });
        return outcome;
      },
      deploy: (id) => { const s = deployLegend(pure(get()), id); if (s !== pure(get())) set({ deployed: s.deployed }); },
      reset: () => set({ ...emptyLegends(), last: null }),
    }),
    {
      name: SAVE_KEYS.legends,
      partialize: (s) => pure(s) as never,
      merge: (persisted, current) => ({ ...current, ...sanitizeLegends(persisted) }),
    },
  ),
);
