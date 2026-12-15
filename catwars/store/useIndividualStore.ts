/**
 * ネコの 個体（救出で 手に入る・クセつき）の 持ち物。鍵 SAVE_KEYS.individuals（サーバの セーブにも 入る。30匹で 約 0.7KB）。
 * 中身・判定は individuals/core.ts（純粋）。ここは 入れものと 救出の 呼び出し口だけ。通信は しない。
 * 抽選の 乱数は 外から わたせる（試験）。わたさないときは 端末の 時刻と 戦いの id から つくった DetRNG（Math.random は 使わない）。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SAVE_KEYS } from '../portal/saveKeys';
import { DetRNG } from '../sim/rng';
import {
  dayNumber, emptyIndividuals, pickIndividual, releaseOne, releasePending, rollRescue, sanitizeIndividuals, swapPending, toPersisted,
  type IndividualSave, type RescueOutcome,
} from '../individuals/core';

const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

interface IndividualStore extends IndividualSave {
  /** 直前の 救出の 結果（結果画面に 出す。端末の メモリだけ・セーブには 入れない） */
  last: { battleId: string; regionKey: string; outcome: RescueOutcome } | null;
  /** 救出の 抽選（同じ battleId の 2回目は 何もしない）。勝って まちがえずに 1問いじょう といた 戦いで 1回だけ 呼ぶ */
  rescue: (r: { battleId: string; regionKey: string; rand?: () => number; now?: number }) => RescueOutcome | null;
  release: (n: number) => void;
  releaseNew: () => void;
  swapNew: (n: number) => void;
  pick: (fam: string, n: number | null) => void;
  reset: () => void;
}

const pure = (s: IndividualStore): IndividualSave => ({ list: s.list, next: s.next, miss: s.miss, pending: s.pending, picks: s.picks, seen: s.seen });

export const useIndividualStore = create<IndividualStore>()(
  persist(
    (set, get) => ({
      ...emptyIndividuals(),
      last: null,
      rescue: ({ battleId, regionKey, rand, now = Date.now() }) => {
        if (get().last?.battleId === battleId) return null;
        const rng = rand ?? (() => { const r = new DetRNG((now ^ hashStr(battleId)) >>> 0); return () => r.next(); })();
        const { save, outcome } = rollRescue(pure(get()), regionKey, rng, dayNumber(now));
        set({ ...save, last: { battleId, regionKey, outcome } });
        return outcome;
      },
      release: (n) => set(releaseOne(pure(get()), n)),
      releaseNew: () => set(releasePending(pure(get()))),
      swapNew: (n) => set(swapPending(pure(get()), n)),
      pick: (fam, n) => set(pickIndividual(pure(get()), fam, n)),
      reset: () => set({ ...emptyIndividuals(), last: null }),
    }),
    {
      name: SAVE_KEYS.individuals,
      partialize: (s) => toPersisted(pure(s)) as never,
      merge: (persisted, current) => ({ ...current, ...sanitizeIndividuals(persisted) }),
    },
  ),
);
