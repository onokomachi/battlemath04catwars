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
}

interface Source { named: boolean; server: Record<string, string[]> | null; scope: string[] | null; scopeDown: boolean }
const initialNamed = (): boolean => {
  try { return typeof window !== 'undefined' && isPortalConfigured && !!getStudent(); } catch { return false; }
};
/** いまの サーバの熟達・範囲・名乗り。usePortal が 入れる（かけらの `setServerShards` と おなじ 置き方） */
export const useMasterySource = create<Source>()(() => ({ named: initialNamed(), server: null, scope: null, scopeDown: false }));
export function setMasterySource(patch: Partial<Source>): void {
  useMasterySource.setState(patch);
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
}

/** その章の 条件の いまのようす（純粋） */
export function chapterMastery(chapterNo: number, p: MasteryProgress): ChapterMastery {
  const ratio = masteryRatioFor(chapterNo);
  const base = { chapterNo, ratio, done: p.done, total: p.total, status: p.status, basis: p.basis };
  if (ratio <= 0) return { ...base, need: 0, remaining: 0, met: true, sticky: false };
  if (p.status === 'unknown') return { ...base, need: 0, remaining: 0, met: false, sticky: false };
  if (p.status === 'none') return { ...base, need: 0, remaining: 0, met: true, sticky: false };
  const need = Math.max(1, Math.ceil(p.total * ratio - 1e-9));
  const met = p.done >= need;
  return { ...base, need, remaining: Math.max(0, need - p.done), met, sticky: met };
}

// ── 画面の文 ─────────────────────────────────────────────────

/** ボタンの下・段の下に 出す 短い理由 */
export function masteryLockNote(m: ChapterMastery): string {
  if (m.status === 'unknown') return 'つうしんが うまく いかないよ。すこし まってね';
  return `ひらいている 単元の 項目を あと ${m.remaining}こ 熟達すると ひらく`;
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
  return { named: s.named, server: s.server, scope: s.scope, scopeDown: s.scopeDown, perfect };
}
