/**
 * 案内役（サクにゃん）の いまの ようす：どの画面の 何こまめを 出しているか・見おわった 画面（guide/seen.ts）。
 * - `useFirstVisitGuide(id)`：その画面に はじめて来たとき 自動で 出す（見おわったことが ある画面は 出さない）。
 * - `openGuide(id)`：「？」ボタン。何度でも 見られる（見おわった覚えは そのまま）。
 * - `closeGuide()`：「とばす」・さいごの「はじめる」。見おわった ことに する（とばしても 次から 自動では 出ない。「？」で いつでも）。
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { GUIDES, type GuideId } from './guides';
import { addSeen, readSeen } from './seen';

interface GuideState {
  active: { id: GuideId; step: number } | null;
  /** 見おわった画面（まだ 読んでいなければ null＝はじめて使うとき 1回 読む） */
  seen: GuideId[] | null;
  open: (id: GuideId) => void;
  next: () => void;
  prev: () => void;
  close: () => void;
}

export const useGuideStore = create<GuideState>()((set, get) => ({
  active: null,
  seen: null,
  open: (id) => { if (GUIDES[id]) set({ active: { id, step: 0 } }); },
  next: () => {
    const a = get().active; if (!a) return;
    if (a.step + 1 >= GUIDES[a.id].steps.length) { get().close(); return; }
    set({ active: { id: a.id, step: a.step + 1 } });
  },
  prev: () => { const a = get().active; if (a && a.step > 0) set({ active: { id: a.id, step: a.step - 1 } }); },
  close: () => {
    const a = get().active; if (!a) return;
    set({ active: null, seen: addSeen(a.id) });
  },
}));

export const openGuide = (id: GuideId): void => useGuideStore.getState().open(id);
export const closeGuide = (): void => useGuideStore.getState().close();
export const isGuideOpen = (): boolean => useGuideStore.getState().active !== null;

/** 見おわった画面か（端末の 覚えを 1回 読んで 使う） */
export function hasSeenGuide(id: GuideId): boolean {
  const st = useGuideStore.getState();
  const seen = st.seen ?? readSeen();
  if (st.seen === null) useGuideStore.setState({ seen });
  return seen.includes(id);
}

/** その画面に はじめて 来たとき 自動で 出す。enabled が false の間は 出さない（戦闘の ブリーフィング中 など） */
export function useFirstVisitGuide(id: GuideId, enabled = true): void {
  useEffect(() => {
    if (!enabled || hasSeenGuide(id)) return;
    // 画面の 部品が 並んでから（光る枠の 場所が 決まるよう）
    const t = setTimeout(() => { if (!hasSeenGuide(id) && !isGuideOpen()) openGuide(id); }, 350);
    return () => clearTimeout(t);
  }, [id, enabled]);
}
