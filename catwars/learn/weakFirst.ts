/**
 * 章の 問題の「にがて優先」（2026-12-17 先生の ねがい。docs/REBUILD_SPEC.md §9b）。
 *
 * 章の 問題は 月の ちずで ひらいた 区画の 単元から 自動で 出る。得意な 項目だけ くりかえして 進めないよう、
 * **まだ 熟達していない 項目を 多めに** 出す（わすれかけ・にがては 今まどおり `DUE_PICK_RATE` で さらに よる）。
 * 重みは **この1か所**（`UNMASTERED_WEIGHT`）。小さく はじめる（熟達ずみ＝1・まだ＝1.5 ＝ 半々なら まだの項目が 6割）。
 * 純粋（乱数は 呼ぶ側が わたす）。熟達の 数え方は learn/chapterMastery.ts と おなじ（名乗っている子＝サーバの 5問れんぞく ノーミス・おためし＝端末で 3回）。
 */
import { PERFECT_TIMES_FOR_SHARD } from './shards';
import type { MasteryInput } from './chapterMastery';

/** まだ 熟達していない 項目の 重み（熟達ずみは 1） */
export const UNMASTERED_WEIGHT = 1.5;

/** その項目が 熟達ずみか。名乗っていて サーバの 記録が まだ 読めていない ときは null（見分けられない＝かたよらせない） */
export function itemMastered(inp: Pick<MasteryInput, 'named' | 'server' | 'perfect'>, unitKey: string, appId: string, skillId: string): boolean | null {
  if (inp.named) {
    if (!inp.server) return null;
    return (inp.server[appId] ?? []).includes(skillId);
  }
  return (inp.perfect[`${unitKey}/${skillId}`] ?? 0) >= PERFECT_TIMES_FOR_SHARD;
}

/** 重み（熟達ずみ・見分けられない＝1／まだ＝UNMASTERED_WEIGHT） */
export const weightOfItem = (mastered: boolean | null): number => (mastered === false ? UNMASTERED_WEIGHT : 1);

/** 重みつきで 1つ えらぶ。rnd は 0以上 1未満（Math.random など） */
export function pickWeighted<T>(items: readonly T[], weightOf: (t: T) => number, rnd: () => number): T {
  let total = 0;
  for (const t of items) total += Math.max(0, weightOf(t));
  if (total <= 0) return items[Math.floor(rnd() * items.length)];
  let x = rnd() * total;
  for (const t of items) { x -= Math.max(0, weightOf(t)); if (x < 0) return t; }
  return items[items.length - 1];
}
