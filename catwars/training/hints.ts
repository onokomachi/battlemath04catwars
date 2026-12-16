/**
 * くんれんじょうの「どれを やれば 区画が ひらく／スタミナが たまるか」の 見せかた（2026-12-16 先生の ねがい）。純粋な関数だけ（試験 scripts/trainingTest.ts [9]）。
 *
 * **ここでは 新しい 数・条件を 決めない。読むだけ**：
 *   ・区画を ひらく 4つの 条件の 数＝kit の sanmonUnits（territory/core.ts の regionLockOf が 返す Meter）。名乗っている子は サーバの sanmon_status・
 *     おためし・体験は 端末の 台帳（portal/townLedger.ts）から 同じ 形に した ものを kit に わたして 数える（territory/status.ts）。
 *   ・スタミナの 数＝名乗っている子は サーバの sanmon_dojo_today・町の スタミナ（sanmon_status）／おためし・体験は 端末の スタミナ（portal/trialStamina.ts。
 *     たまり方は kit の SANMON_TRIAL_RULES）。1日 1項目の 上限は サーバの `cap`（おためしは SANMON_TRIAL_RULES.perSkillDaily）。
 *   ・熟達＝5れんぞく ノーミス（MASTERY_STREAK）。「あと k回」は 端末の 記録（サーバの 記録から つづけた もの）から 引き算するだけ。
 * 新しい 通信は 足さない（今 読んでいる status・today・rows・台帳 だけ）。
 */
import { SANMON_TRIAL_RULES } from 'learning-app-kit/sanmon';
import type { RegionLock } from '../territory/core';
import { MASTERY_STREAK, remainingToday, type TrainingItem, type TrainingToday } from './core';
import type { TrialStamina } from './staminaCore';

/** 0.5 きざみの 数を 見せる（熟達した項目は 1問 0.5） */
export const fmtN = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/* ---------------- 区画（4つの 条件） ---------------- */

export type PartKey = 'practice' | 'test' | 'trial' | 'days';
export interface HintPart { key: PartKey; label: string; text: string; done: boolean }

/** 条件の 名前（子どもの 言葉。territory/core.ts の lockParts と 数は おなじ・ことばだけ くんれんじょうむけ） */
export const PART_LABEL: Record<PartKey, string> = { practice: '熟達', test: 'テスト', trial: 'かいだん', days: 'れんしゅうの 日' };

export type RegionHint =
  | { kind: 'open' }
  | { kind: 'teacher' }
  | { kind: 'unavailable' }
  | { kind: 'town'; parts: HintPart[]; unmet: number; near: boolean };

/** 区画の 閉じかた（regionLockOf の 結果）→ 見せる 材料。unmet＝まだの 条件の 数・near＝あと 1つ（あと すこし） */
export function regionHint(lock: RegionLock): RegionHint {
  if (!lock) return { kind: 'open' };
  if (lock.kind === 'teacher') return { kind: 'teacher' };
  if (lock.kind === 'unavailable') return { kind: 'unavailable' };
  const mk = (key: PartKey, m: { have: number; need: number; done: boolean }, unit = ''): HintPart => ({
    key, label: PART_LABEL[key], text: m.done ? '✓' : `${m.have}/${m.need}${unit}`, done: m.done,
  });
  const parts = [mk('practice', lock.practice), mk('test', lock.test, '日'), mk('trial', lock.trial), mk('days', lock.days, '日')];
  const unmet = parts.filter((p) => !p.done).length;
  return { kind: 'town', parts, unmet, near: unmet === 1 };
}

/** 「あと すこしで 区画が ひらく」（条件が あと 1つ） */
export const NEAR_TEXT = 'あと すこしで 区画が ひらく';

export const partOf = (h: RegionHint, key: PartKey): HintPart | null => (h.kind === 'town' ? h.parts.find((p) => p.key === key) ?? null : null);
/** 文に したとき（試験・読み上げ）。「熟達 5/12・テスト 1/3日・かいだん ✓・れんしゅうの 日 2/3日」 */
export const regionLine = (h: RegionHint): string => (h.kind === 'town' ? h.parts.map((p) => `${p.label} ${p.text}`).join('・') : h.kind === 'open' ? '区画は ひらいたよ' : '');

/**
 * 単元の 一覧の 並び：わすれかけの ある単元が 先（今までの きまり）→ 区画が あと すこしの 単元 → もとの 順。安定（同じ 組は もとの 順を まもる）。
 */
export function sortUnitKeys(keys: readonly string[], forgetting: (k: string) => number, near: (k: string) => boolean): string[] {
  const rank = (k: string): number => (forgetting(k) > 0 ? 0 : near(k) ? 1 : 2);
  return keys.map((k, i) => ({ k, i })).sort((a, b) => rank(a.k) - rank(b.k) || a.i - b.i).map((x) => x.k);
}

/* ---------------- スタミナ ---------------- */

/**
 * おためし・体験の「きょうの分」を 名乗っている子と 同じ 形（TrainingToday）に する。remainingToday・isMasteredItem が そのまま 使える。
 * mastered＝端末で 熟達（5れんぞく ノーミス）した `app|記録の名前`。1日の上限は kit の SANMON_TRIAL_RULES.perSkillDaily。
 */
export function localTodayOf(l: Pick<TrialStamina, 'earned'>, mastered: ReadonlySet<string>): TrainingToday {
  return { earned: l.earned, mastered: new Set(mastered), cap: SANMON_TRIAL_RULES.perSkillDaily };
}

/**
 * 単元の「きょう あと いくつ たまるか」＝その単元の 項目の きょうの 残りの 合計。ただし 町は 50 までなので、町の あきを こえない。
 * room＝町の あき（townCap − いまの 町の スタミナ）。full＝町が まんタン。
 */
export function unitLeft(items: readonly TrainingItem[], today: TrainingToday | null, local: Record<string, number>, townNow: number, townCap: number): { sum: number; room: number; left: number; full: boolean } {
  const sum = items.reduce((n, it) => n + remainingToday(it, today, local), 0);
  const room = Math.max(0, townCap - townNow);
  return { sum, room, left: Math.min(sum, room), full: room <= 0 };
}

export type StaminaChip =
  | { kind: 'loading'; text: string }
  | { kind: 'full'; text: string }
  | { kind: 'done'; text: string }
  | { kind: 'left'; text: string; n: number };

/** 項目カードの 右の 札：まんタン／きょうは もう たまった／きょう あと N。loading＝きょうの 分を まだ 読めていない */
export function itemStaminaChip(a: { loading: boolean; left: number; townFull: boolean }): StaminaChip {
  if (a.loading) return { kind: 'loading', text: '…' };
  if (a.townFull) return { kind: 'full', text: '町が まんタン' };
  if (a.left > 0) return { kind: 'left', text: `きょう あと ${fmtN(a.left)}`, n: a.left };
  return { kind: 'done', text: 'きょうは もう たまった' };
}

/** 単元カードの 一行：きょう あと N たまる／町が まんタン／きょうの ぶんは たまった。null＝まだ 読めていない */
export function unitStaminaLine(a: { loading: boolean; left: number; full: boolean }): { kind: 'left' | 'full' | 'done'; text: string } | null {
  if (a.loading) return null;
  if (a.full) return { kind: 'full', text: '町が まんタン（出撃で つかうと また たまるよ）' };
  if (a.left > 0) return { kind: 'left', text: `きょう あと ${fmtN(a.left)} たまる` };
  return { kind: 'done', text: 'きょうの ぶんは もう たまったよ' };
}

/* ---------------- 熟達 ---------------- */

/**
 * 熟達まで あと 何回 ノーミスか（5れんぞくで 熟達。つづけて ノーミスの 数は 項目の 記録の名前の うち いちばん すすんでいる もの）。
 * normStreak＝training.masteryStreak と おなじ（0〜1＝つづけた数 ÷ 5）。熟達ずみは 0。
 */
export function streakLeft(it: Pick<TrainingItem, 'app' | 'skills'>, normStreak: (app: string, skill: string) => number): number {
  let best = 0;
  for (const sk of it.skills) best = Math.max(best, Math.round(Math.max(0, Math.min(1, normStreak(it.app, sk))) * MASTERY_STREAK));
  return Math.max(0, MASTERY_STREAK - best);
}

/** 熟達に ついての 一言：熟達ずみ／あと k回 ノーミスで 熟達。unknown＝まだ 数を 読めていない（出さない） */
export function masteryNote(a: { mastered: boolean; left: number | null }): { kind: 'done' } | { kind: 'left'; n: number } | null {
  if (a.mastered) return { kind: 'done' };
  if (a.left === null || a.left <= 0) return null;
  return { kind: 'left', n: a.left };
}

/** 熟達が 区画の 条件（熟達）に かかわるか：区画が まだ 閉じていて、熟達の 条件が まだ そろっていない */
export function masteryMatters(h: RegionHint): boolean {
  const p = partOf(h, 'practice');
  return !!p && !p.done;
}

/** 熟達が 区画の 条件に かかわる ことの 短い 字（熟達まえ／熟達ずみ） */
export const MASTERY_REGION_TEXT = '熟達で 区画に ちかづく';
export const MASTERY_REGION_DONE_TEXT = '区画の 条件に 数えるよ';
