/**
 * 月の ちずの 自分の記録（2026-12-14）。鍵 SAVE_KEYS.territory（サーバのセーブにも入る。小さく：15区画ぶんで 約0.5KB）。
 * 中身は territory/core.ts の TerritorySave（open＝いちど ひらいた 区画／wins＝区画ごとの 勝ち／flags＝制圧の 旗）。判定は 純粋な関数（core.ts）。
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SAVE_KEYS } from '../portal/saveKeys';
import { addBossWin, addOpen, addWin, emptyTerritory, sanitizeTerritory, type TerritorySave } from '../territory/core';

interface TerritoryStore extends TerritorySave {
  /** いちど ひらいた 区画を 足す（足すだけ） */
  noteOpen: (keys: readonly string[]) => void;
  /**
   * 区画の 戦いの 結果（勝ち負けが 決まった瞬間に 1回。battleId で 二重を とめる）。
   * 勝ちを 数えるのは 1問いじょう まちがえずに といたときだけ。数が ふえたら counted。
   */
  settleRegion: (r: { battleId: string; key: string; win: boolean; perfect: number }) => { counted: boolean } | null;
  /** 主の 戦いの 結果。first＝はじめて 勝って 旗が たった */
  settleBoss: (r: { battleId: string; key: string; win: boolean; perfect: number }) => { first: boolean } | null;
  reset: () => void;
}

export const useTerritoryStore = create<TerritoryStore>()(
  persist(
    (set, get) => ({
      ...emptyTerritory(),
      noteOpen: (keys) => { const s = addOpen(get(), keys); if (s !== get()) set({ open: s.open }); },
      settleRegion: ({ battleId, key, win, perfect }) => {
        const s = get();
        if (s.settledBattleId === battleId) return null;
        if (!win || perfect <= 0) { set({ settledBattleId: battleId }); return { counted: false }; }
        const r = addWin(s, key);
        set({ wins: r.save.wins, settledBattleId: battleId });
        return { counted: r.changed };
      },
      settleBoss: ({ battleId, key, win, perfect }) => {
        const s = get();
        if (s.settledBattleId === battleId) return null;
        if (!win || perfect <= 0) { set({ settledBattleId: battleId }); return { first: false }; }
        const r = addBossWin(s, key);
        set({ flags: r.save.flags, settledBattleId: battleId });
        return { first: r.first };
      },
      reset: () => set(emptyTerritory()),
    }),
    {
      name: SAVE_KEYS.territory,
      partialize: (s) => ({ open: s.open, wins: s.wins, flags: s.flags, settledBattleId: s.settledBattleId }),
      merge: (persisted, current) => ({ ...current, ...sanitizeTerritory(persisted) }),
    },
  ),
);
