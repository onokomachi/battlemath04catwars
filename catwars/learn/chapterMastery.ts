/**
 * 章の「ひらく条件」の学習の部分（2026-12-11 先生の ねがい。数は 提案＝先生の 確認が 要る）：**前の章を クリア ＋ ひらいている 単元の 項目を 熟達**。
 *
 * 入口は この1か所：`chapterMastery(章の番号, 進み具合)`（純粋）と、いまの値を 集める `readMasteryInput()`。
 * 章の開放（store/useCampaignStore.ts の isUnlocked）・画面（StageSelectScreen）・試験（scripts/chapterMasteryTest.ts）は ここだけを 見る。
 *
 * きまり
 *   - 数えるのは **いま ひらいている 単元の 項目**（portal/scope.ts の範囲＝先生が SOL で閉じた単元・体験版に出していない単元は 数えない）。
 *     先生が まだ ひらいていない 単元が あっても 章が ひらけなくなることは ない。
 *   - 熟達した項目の数え方（サーバと 端末で ちがう。かけら＝learn/shards.ts と おなじ 入口の考え方）：
 *       名乗っているとき … サーバの記録（SanmonStatus.apps[アプリ].mastered ＝ 5問れんぞくノーミス。SANMON の「練習」と おなじ）。
 *                         単元アプリ・くんれんじょうで 解いた分が 数えられる（戦闘の問題は app_id catwars なので サーバの熟達には 入らない）
 *       おためし・体験版 … 端末の記録（まちがえずに 3回 解けた項目。かけらの端末の数え方と おなじ。戦闘の問題も 数える）
 *   - 章 N（第1章は 条件なし）には、**ひらいている 単元の 項目の `ratio(N)` ぶん**（第2章 10％ … 第8章 70％）が 熟達していること。
 *     項目が 90 を こえるときは 90 こ ぶんで 数える（`MASTERY_ITEMS_CAP`。単元を たくさん ひらいても 要る数が ふくらみつづけない）。
 *   - ひらいている 単元が 1つも 無い（項目 0）：条件なし（出撃の関門が 先に 止める。ここで つけると 章が ひらけない行きどまりに なる）。
 *     ただし **「ひらいた」しるし（sticky）は 残さない**（単元が ひらいたとき 条件を 見る）。
 *   - 名乗っているのに サーバの記録・範囲が まだ 読めていない：**閉じる**（`unknown`。「読めないときは 閉じる」と そろえる）。
 *   - sticky：一度 条件を 満たした章は 満たしたまま（store/useCampaignStore.ts の `masteryMet`。まちがえても・単元が ふえても 閉じなおさない）。
 *   - デモモードは 条件なし（store の isUnlocked が 先に 見る）。
 *   - **月の ちずで「ひらいた 区画の 数」**（2026-12-17 先生の ねがい「章は 区画と 連動」。docs/REBUILD_SPEC.md §9b）：章 N には 熟達に くわえて
 *     区画が `REGIONS_FOR_CHAPTER[N]` こ ひらいていること（第2章 3〜第8章 12。はじめから ひらいている 3区画で 第2章まで）。
 *     **先生が 閉じた 単元が あって ひらける 区画が 足りない ときは「ひらける 区画の 数」で 上限を かける**（足りなくて 行きどまりに しない）。
 *     区画の 数え方（territory/chapterRegions.ts）は `setRegionProvider` で 差しこむ（learn → territory の 依存を つくらない）。
 *     名乗っているのに 区画が まだ 読めていない：閉じる。一度 満たした章は 閉じなおさない（sticky）。
 */
import { create } from 'zustand';
import { getStudent } from 'learning-app-kit/sync';
import { PACK_UNITS, unitSkillIds } from './gradePack';
import { PERFECT_TIMES_FOR_SHARD } from './shards';
import { isPortalConfigured } from '../portal/config';

/** 第N章（1〜）に 要る 熟達の割合（第1章は 0）。第2章 10％ から 10％ずつ、第8章 70％（SANMON の 町の「練習」と おなじ 7割） */
export const MASTERY_RATIO_STEP = 0.1;
export const MASTERY_RATIO_MAX = 0.7;
export const masteryRatioFor = (chapterNo: number): number =>
  chapterNo <= 1 ? 0 : Math.min(MASTERY_RATIO_MAX, Math.round((chapterNo - 1) * MASTERY_RATIO_STEP * 100) / 100);

/**
 * 第N章（1〜）に 要る「ひらいた 区画の 数」（月の ちず・15区画。**数は 提案＝先生の 確認が 要る**）。第1章は 条件なし・第2章 3（はじめから ひらいている 大きい数・折れ線・角で 足りる）〜第8章 12。
 * 先生が 閉じた 単元が あるときは `regionsNeededFor` が「ひらける 区画の 数」で 上限を かける。
 */
export const REGIONS_FOR_CHAPTER: readonly number[] = [0, 0, 3, 4, 6, 7, 9, 10, 12];   // 添字＝章の番号（0・1 は 条件なし）
export const regionsForChapter = (chapterNo: number): number =>
  chapterNo <= 1 ? 0 : REGIONS_FOR_CHAPTER[Math.min(chapterNo, REGIONS_FOR_CHAPTER.length - 1)];
/** 要る 区画の 数（ひらける 区画の 数 `available` で 上限を かける） */
export const regionsNeededFor = (chapterNo: number, available: number): number => Math.min(regionsForChapter(chapterNo), Math.max(0, available));

/** 数える項目の上限（これを こえたら 90 こぶんで 数える。およそ 3単元ぶん） */
export const MASTERY_ITEMS_CAP = 90;

/** 熟達の数え方（画面の文に つかう） */
export const SERVER_MASTERY_STREAK = 5;
export const LOCAL_MASTERY_TIMES = PERFECT_TIMES_FOR_SHARD;

// ── 入力（いまの値）──────────────────────────────────────────────

export interface MasteryInput {
  /** 学級コードで 名乗っているか（ポータルにつないであって 名乗りがある） */
  named: boolean;
  /** サーバの熟達（アプリ → 熟達した skill_id）。名乗っていて まだ 読めていないとき null */
  server: Readonly<Record<string, readonly string[]>> | null;
  /** 開いている単元の key（制限なし＝null。名乗っているのに null は「まだ 読めていない」） */
  scope: readonly string[] | null;
  /** 名乗っていて 単元の開け閉めが 読めなくて きょうの覚えも 無い */
  scopeDown: boolean;
  /** 端末の記録（鍵「単元の key/skill_id」→ まちがえずに 解けた回数。useStudyStore.perfect） */
  perfect: Readonly<Record<string, number>>;
  /**
   * 月の ちずで ひらいている 区画の 数と ひらける 区画の 数（territory/chapterRegions.ts が 数える）。
   * 無し（undefined）＝区画の 条件を 見ない（試験・差しこみ前）／null＝まだ 読めていない（閉じる）。
   */
  regions?: RegionCount | null;
}
export interface RegionCount { open: number; available: number }

let regionProvider: (() => RegionCount | null) | null = null;
/** 区画の 数え方を 差しこむ（territory/chapterRegions.ts が アプリの 起動で 1回）。null で もとに もどす（試験） */
export function setRegionProvider(fn: (() => RegionCount | null) | null): void { regionProvider = fn; }

interface Source { named: boolean; server: Record<string, string[]> | null; scope: string[] | null; scopeDown: boolean; regionTick: number }
const initialNamed = (): boolean => {
  try { return typeof window !== 'undefined' && isPortalConfigured && !!getStudent(); } catch { return false; }
};
/** いまの サーバの熟達・範囲・名乗り。usePortal が 入れる（かけらの `setServerShards` と おなじ 置き方） */
export const useMasterySource = create<Source>()(() => ({ named: initialNamed(), server: null, scope: null, scopeDown: false, regionTick: 0 }));
export function setMasterySource(patch: Partial<Omit<Source, 'regionTick'>>): void {
  useMasterySource.setState(patch);
}
/** 区画の ひらきぐあいが かわった（画面・自動のこしを 更新する しるし） */
export function bumpRegionTick(): void {
  useMasterySource.setState((s) => ({ regionTick: s.regionTick + 1 }));
}
/** サーバの記録（SanmonStatus.apps）から 熟達の表を つくる */
export function masteredByApp(apps: Readonly<Record<string, { mastered?: readonly string[] }>> | null | undefined): Record<string, string[]> | null {
  if (!apps) return null;
  return Object.fromEntries(Object.entries(apps).map(([a, r]) => [a, [...(r?.mastered ?? [])]]));
}

// ── 数える ────────────────────────────────────────────────────

export type MasteryBasis = 'server' | 'local';
export interface MasteryProgress {
  /** ok＝数えられた／none＝ひらいている 単元の 項目が 0（条件なし）／unknown＝名乗っているのに まだ 読めていない（閉じる） */
  status: 'ok' | 'none' | 'unknown';
  basis: MasteryBasis;
  /** 熟達した項目の数 */
  done: number;
  /** 項目の数（上限 MASTERY_ITEMS_CAP を かけたあと） */
  total: number;
  /** 上限を かけずに 数えた 項目の数 */
  rawTotal: number;
  /** 数えた 単元の key */
  units: string[];
}

/** いまの進み具合（熟達した項目の数と、ひらいている単元の項目の数） */
export function masteryProgress(inp: MasteryInput): MasteryProgress {
  const basis: MasteryBasis = inp.named ? 'server' : 'local';
  const none = (status: MasteryProgress['status']): MasteryProgress => ({ status, basis, done: 0, total: 0, rawTotal: 0, units: [] });
  if (inp.named && (inp.scopeDown || inp.scope === null || inp.server === null)) return none('unknown');
  const open = PACK_UNITS.filter((u) => !inp.scope || inp.scope.includes(u.key));
  // 項目ごとに「熟達したか」（同じ アプリの 同じ 項目が 2つの 単元に 入っているとき＝わり算の筆算 ÷1けた／÷2けた は 1つと 数える）
  const items = new Map<string, boolean>();
  for (const u of open) {
    const ms = inp.named ? new Set(inp.server![u.appId] ?? []) : null;
    for (const id of unitSkillIds(u.key)) {
      const ok = ms ? ms.has(id) : (inp.perfect[`${u.key}/${id}`] ?? 0) >= PERFECT_TIMES_FOR_SHARD;
      const k = `${u.appId}/${id}`;
      items.set(k, (items.get(k) ?? false) || ok);
    }
  }
  const rawTotal = items.size;
  const done = [...items.values()].filter(Boolean).length;
  if (rawTotal === 0) return { ...none('none'), units: open.map((u) => u.key) };
  const total = Math.min(rawTotal, MASTERY_ITEMS_CAP);
  return { status: 'ok', basis, done: Math.min(done, total), total, rawTotal, units: open.map((u) => u.key) };
}

export interface RegionProgress {
  /** ok＝数えられた／none＝ひらける 区画が 0・または 区画の 条件を 見ない／unknown＝まだ 読めていない（閉じる） */
  status: 'ok' | 'none' | 'unknown';
  open: number;
  available: number;
}
/** いまの 区画の ひらきぐあい（入力から） */
export function regionProgress(inp: MasteryInput): RegionProgress {
  if (inp.regions === undefined) return { status: 'none', open: 0, available: 0 };
  if (inp.regions === null) return { status: 'unknown', open: 0, available: 0 };
  if (inp.regions.available <= 0) return { status: 'none', open: inp.regions.open, available: 0 };
  return { status: 'ok', open: inp.regions.open, available: inp.regions.available };
}

export interface ChapterMastery {
  chapterNo: number;
  /** 要る 割合（第1章は 0） */
  ratio: number;
  /** 要る 項目の数（上限の 90 を かけたあと。条件なし・読めていないときは 0） */
  need: number;
  done: number;
  total: number;
  /** あと 何こ（満たしていれば 0） */
  remaining: number;
  /** いま 条件を 満たしているか（unknown は false） */
  met: boolean;
  /** 満たしたことを「ひらいた」しるし（masteryMet）に 残してよいか（読めていて 項目が あるときだけ） */
  sticky: boolean;
  status: MasteryProgress['status'];
  basis: MasteryBasis;
  /** 区画の 条件：要る数（ひらける 数で 上限を かけたあと）・いま ひらいている 数・あと 何こ・満たしているか・読めているか */
  regionNeed: number;
  regionHave: number;
  regionRemaining: number;
  regionMet: boolean;
  regionStatus: RegionProgress['status'];
  /** 熟達の 条件だけを 見た met（画面で どちらが たりないか 出し分ける） */
  masteryMet: boolean;
}

/** その章の 条件の いまのようす（純粋） */
export function chapterMastery(chapterNo: number, p: MasteryProgress, r: RegionProgress = { status: 'none', open: 0, available: 0 }): ChapterMastery {
  const ratio = masteryRatioFor(chapterNo);
  const regionNeed = ratio <= 0 || r.status !== 'ok' ? 0 : regionsNeededFor(chapterNo, r.available);
  const regionMet = ratio <= 0 || r.status === 'none' || (r.status === 'ok' && r.open >= regionNeed);
  const base = {
    chapterNo, ratio, done: p.done, total: p.total, status: p.status, basis: p.basis,
    regionNeed, regionHave: r.open, regionRemaining: Math.max(0, regionNeed - r.open), regionMet, regionStatus: r.status,
  };
  if (ratio <= 0) return { ...base, need: 0, remaining: 0, met: true, sticky: false, masteryMet: true };
  // 熟達の部分（読めない＝閉じる／項目が 0＝条件なし）
  const need = p.status === 'ok' ? Math.max(1, Math.ceil(p.total * ratio - 1e-9)) : 0;
  const mMet = p.status === 'none' ? true : p.status === 'ok' && p.done >= need;
  const remaining = p.status === 'ok' ? Math.max(0, need - p.done) : 0;
  if (p.status === 'unknown' || r.status === 'unknown') return { ...base, need, remaining, met: false, sticky: false, masteryMet: mMet };
  const met = mMet && regionMet;
  // 「ひらいた」しるしを 残してよいのは 熟達が 数えられて（項目が ある）区画も 読めているとき
  return { ...base, need, remaining, met, sticky: met && p.status === 'ok', masteryMet: mMet };
}

// ── 画面の文 ─────────────────────────────────────────────────

/** ボタンの下・段の下に 出す 短い理由 */
export function masteryLockNote(m: ChapterMastery): string {
  if (m.status === 'unknown' || m.regionStatus === 'unknown') return 'つうしんが うまく いかないよ。すこし まってね';
  const mas = `ひらいている 単元の 項目を あと ${m.remaining}こ 熟達`;
  const reg = `月の ちずで 区画を あと ${m.regionRemaining}こ ひらく`;
  if (!m.masteryMet && !m.regionMet) return `${mas}して、${reg}と ひらく`;
  if (!m.regionMet) return `${reg}と ひらく`;
  return `${mas}すると ひらく`;
}
/** 熟達の いみ（名乗っている子は 5もん れんぞく／おためしは 3回） */
export function masteryMeaning(basis: MasteryBasis): string {
  return basis === 'server'
    ? `熟達 ＝ 同じ項目を ${SERVER_MASTERY_STREAK}もん れんぞくで まちがえずに とく`
    : `熟達 ＝ 同じ項目を まちがえずに ${LOCAL_MASTERY_TIMES}回 とく`;
}

// ── いまの値を あつめる ──────────────────────────────────────────

/** いまの入力（ストアから）。perfect は useStudyStore から わたしてもらう（learn → store の かたよった 依存を つくらない） */
export function readMasteryInput(perfect: Readonly<Record<string, number>>): MasteryInput {
  const s = useMasterySource.getState();
  return { named: s.named, server: s.server, scope: s.scope, scopeDown: s.scopeDown, perfect, regions: regionProvider ? regionProvider() : undefined };
}
