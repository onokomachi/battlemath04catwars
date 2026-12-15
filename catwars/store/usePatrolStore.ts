/**
 * パトロールの 自分の記録（きょう ごほうびを もらった 日だけ）。鍵 SAVE_KEYS.patrol（サーバの セーブにも 入る。もらうまで {}・もらうと {"l":日} の 約 12バイト）。
 * 判定は patrol/core.ts（純粋）。ここは 入れものだけ。**通信は しない**。
 * last＝直前の 戦いの 結果（結果画面に 出す。端末の メモリだけ・セーブには 入れない）。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SAVE_KEYS } from '../portal/saveKeys';
import { emptyPatrol, sanitizePatrol, type PatrolSave } from '../patrol/core';

export interface PatrolOutcome {
  battleId: string;
  /** きょう はじめての ごほうびが 入った */
  rewarded: boolean;
  credits: number;
  /** 研究の 数が +1 された 単元（無ければ null） */
  research: string | null;
}

interface PatrolStore extends PatrolSave {
  last: PatrolOutcome | null;
  reset: () => void;
}

export const usePatrolStore = create<PatrolStore>()(
  persist(
    (set) => ({ ...emptyPatrol(), last: null as PatrolOutcome | null, reset: () => set({ ...emptyPatrol(), last: null }) }),
    {
      name: SAVE_KEYS.patrol,
      // まだ ごほうびを もらっていない子は {}（セーブを 小さく。merge が l=-1 に もどす）
      partialize: (s) => (s.l >= 0 ? { l: s.l } : {}) as never,
      merge: (persisted, current) => ({ ...current, ...sanitizePatrol(persisted) }),
    },
  ),
);
