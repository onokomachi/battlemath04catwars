/**
 * 研究所の 研究の 進み（2026-12-15 段階3）。鍵 SAVE_KEYS.research（サーバの セーブにも 入る。15研究で 約 0.5KB いか）。
 * 中身・判定は research/core.ts（純粋）。ここは 入れものと「まちがえずに 1問」の 受け口だけ。**通信は しない**。
 * 研究が ひらいている（その区画の 旗が ある）ときだけ 数える。名乗り・おためし・体験・デモは セーブの 入れかえで 分かれる（portal/saveProfile.ts）。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SAVE_KEYS } from '../portal/saveKeys';
import { emptyResearch, notePerfect, researchOpen, sanitizeResearch, type NoteResult, type ResearchSave } from '../research/core';
import { useTerritoryStore } from './useTerritoryStore';

interface ResearchStore extends ResearchSave {
  /** その区画の 単元の 問題を まちがえずに 1問 といた（戦い・くんれんじょうの れんしゅう）。数えたら 結果を 返す */
  notePerfect: (key: string, now?: number) => NoteResult;
  reset: () => void;
}

export const useResearchStore = create<ResearchStore>()(
  persist(
    (set, get) => ({
      ...emptyResearch(),
      notePerfect: (key, now = Date.now()) => {
        const open = researchOpen(useTerritoryStore.getState().flags, key);
        const res = notePerfect({ r: get().r }, key, now, open);
        if (res.save.r !== get().r) set({ r: res.save.r });
        return res;
      },
      reset: () => set(emptyResearch()),
    }),
    {
      name: SAVE_KEYS.research,
      partialize: (s) => ({ r: s.r }),
      merge: (persisted, current) => ({ ...current, ...sanitizeResearch(persisted) }),
    },
  ),
);
