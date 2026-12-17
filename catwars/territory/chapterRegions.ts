/**
 * 章（メインストーリー）と 月の ちず（区画）の つなぎ（2026-12-17 先生の ねがい。docs/REBUILD_SPEC.md §9b）。
 *
 *  ・**章の 出題の 単元は えらべない**：月の ちずで ひらいている 区画の 単元（regionLockOf が null）∩ 出題の 範囲（先生が 閉じた・体験に 出していない 単元は 出さない）から 自動で。
 *  ・章を ひらく 条件に「ひらいた 区画の 数」（learn/chapterMastery.ts の `REGIONS_FOR_CHAPTER`）。数え方は ここで 差しこむ（`setRegionProvider`）。
 *  ・**いちど ひらいた 区画は 閉じなおさない**：章の 画面・出撃で 区画の ひらきぐあいを 見たら セーブ（useTerritoryStore.open）と サーバの 一覧に のこす（`persistOpenRegions`）。
 *    先生が 閉じた 単元は これまでどおり 閉じる（regionLockOf が 先に 見る）・読めないときは 閉じる。
 *
 * この ファイルは **CatWars.tsx と 章の 画面が 読みこむ**（usePortal → demo → useCampaignStore の 輪に ならないよう、useCampaignStore からは 読まない。
 * 読みこむと 区画の 数え方が 差しこまれる。差しこまれる前（試験）は 区画の 条件を 見ない）。
 */
import { useMemo } from 'react';
import { usePortal, usePortalStore, markOpenedRegions } from '../portal/usePortal';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { bumpRegionTick, setRegionProvider } from '../learn/chapterMastery';
import { REGIONS } from './regions';
import { regionLockOf, type RegionGate, type ScopeView } from './core';
import { currentOpenRegions, currentRegionGate, scopeViewOf, type OpenRegions } from './status';
import { training } from '../portal/training';
import { isDemo } from '../portal/demoMode';

/**
 * いま ひらいた 区画を セーブと サーバの 一覧に のこす（足すだけ）。デモ（ぜんぶ ひらく）・範囲が 読めないときは 足さない。
 * 月の ちずの 画面と 章の 画面・出撃が 同じ 入口を 使う（月の ちずの 画面の 効果から ここへ うつした）。
 */
export function persistOpenRegions(gate: RegionGate, scope: ScopeView, opened: readonly string[]): void {
  if (gate.kind === 'all' || scope.down) return;
  const now = REGIONS.filter((r) => regionLockOf(r.key, scope, gate, { open: [] }, opened) === null).map((r) => r.key);
  if (now.length > 0) useTerritoryStore.getState().noteOpen(now);
  // サーバの「ひらいた 一覧」にも 足す（名乗っている子だけ。サーバが まだ 知らない 区画だけ 1回で あずける。失敗しても つづける）
  const saved = useTerritoryStore.getState().open.filter((k) => !scope.open || scope.open.includes(k));
  // はじめから ひらいている 区画（always。アプリの 無い 町）は あずけない（kit の status と同じ）
  const keep = [...new Set([...now, ...saved])].filter((k) => !(gate.kind === 'class' && gate.towns[k]?.always));
  if (keep.length > 0) void markOpenedRegions(keep);
}

/** いまの ストアから 見て ひらいた 区画を のこす（章の 画面・出撃から 呼ぶ） */
export function persistOpenRegionsNow(): void {
  const p = usePortalStore.getState();
  const { view } = scopeViewOf(training.mode(), isDemo(), p.scope, p.scopeUnavailable);
  persistOpenRegions(currentRegionGate(), view, p.opened);
}

/** 章の 画面・出撃用：いま ひらいている 区画（ストアが かわったら 数えなおす） */
export function useChapterRegions(): OpenRegions {
  const status = usePortal((s) => s.status);
  const opened = usePortal((s) => s.opened);
  const scope = usePortal((s) => s.scope);
  const down = usePortal((s) => s.scopeUnavailable);
  const open = useTerritoryStore((s) => s.open);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => currentOpenRegions(), [status, opened, scope, down, open]);
}

// ── 章の 条件に 区画の 数を 差しこむ ───────────────────────────────────────────────
setRegionProvider(() => {
  const r = currentOpenRegions();
  return r.known ? { open: r.keys.length, available: r.available } : null;
});
// 区画の ひらきぐあいが かわったら 章の 条件を 見なおす（画面の 描きなおし・満たした章の 自動のこし）
if (typeof window !== 'undefined') {
  usePortalStore.subscribe((s, prev) => {
    if (s.status !== prev.status || s.opened !== prev.opened || s.scope !== prev.scope || s.scopeUnavailable !== prev.scopeUnavailable || s.student !== prev.student) bumpRegionTick();
  });
  useTerritoryStore.subscribe((s, prev) => { if (s.open !== prev.open) bumpRegionTick(); });
}
