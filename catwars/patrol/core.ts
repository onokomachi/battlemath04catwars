/**
 * パトロール（わすれかけ ミニ戦）の 判定と 記録（純粋。通信・画面・ストアは 読まない）。2026-12-15 段階5。docs/REBUILD_SPEC.md §14。
 *
 * - **何を まわるか**：名乗っている子は「わすれかけ（期限が来た 項目）」から 3つ（なければ「にがて」）。出題の範囲の 中だけ（先生が 閉じた 単元は のぞく）。
 *   わすれかけが 0 のときは 戦わせない（「きょうは パトロール なし。くんれんじょうへ」）。読めなくて 覚えも 無いときは 閉じる（つうしんが うまく いかない）。
 *   名乗っていない子（おためし・体験・デモ）は 端末の「まちがえた 項目」（ふくしゅう）が あれば それ、無ければ ひらいている 単元から 3つ（その日の 日づけで きまる）。通信 0件。
 * - **戦い**は 3問の ミニ戦（問題カード 3まい・その 3項目の 問題だけ）。敵の 組み立ては patrol/setup.ts（入力だけ・sim は さわらない）。
 * - **ごほうび**：まちがえずに 1問いじょう とけて 勝ったとき、**その日 1回だけ**（日本時間）研究の 数に +1（その単元の 研究が ひらいていれば）と 少しの 💠。
 *   速さ・勝ちの 数・ログインは 条件に ならない。
 * - セーブ（サーバの セーブにも 入る）：{ l＝最後に ごほうびを もらった 日（-1＝まだ）, n＝これまでに もらった 回数 } の 2つの 数だけ（約 15バイト）。
 */
import type { DueItem } from 'learning-app-kit/sync';
import { PACK_UNITS, unitSkillIds } from '../learn/gradePack';

/** ミニ戦で 引ける 問題カードの まいすう（＝「3問」） */
export const PATROL_CARDS = 3;
/** 1回の パトロールで まわる 項目の 数 */
export const PATROL_ITEMS = 3;
/** その日 1回目の ごほうびの 💠（小さく。区画の 勝ち 60💠 より 少なく） */
export const PATROL_CREDITS = 40;
/** その日 1回目の ごほうびで 研究の 数に 足す 数（その単元の 研究が ひらいていれば） */
export const PATROL_RESEARCH_PLUS = 1;

export type PatrolKind = 'forgetting' | 'weak' | 'review';
export interface PatrolItem {
  appId: string;
  unitKey: string;
  skillId: string;
  kind: PatrolKind;
}
/** どこから まわる 項目を えらんだか：due＝サーバの わすれかけ・にがて／review＝端末の まちがえた 項目／units＝ひらいている 単元から（項目の 指定なし） */
export type PatrolSource = 'due' | 'review' | 'units';
export interface PatrolPlan {
  source: PatrolSource;
  /** まわる 項目（source が units のときは 空） */
  items: PatrolItem[];
  /** 出す 問題の 単元（いちばん はじめの 単元が 戦場に なる） */
  units: string[];
}
export type PatrolNone = 'none' | 'unavailable' | 'closed';
export type PatrolResult = { ok: true; plan: PatrolPlan } | { ok: false; reason: PatrolNone };

/** 問題カードの しぼりこみの 鍵（portal/due.ts の dueKey と おなじ形） */
export const patrolKey = (appId: string, skillId: string): string => `${appId}|${skillId}`;

export interface PatrolInput {
  mode: 'class' | 'local' | 'demo';
  /** 名乗っている子の いま のこっている 期限が来た 項目（portal/due.ts の items。解いて 消した分は のぞいてある） */
  due: readonly DueItem[];
  /** わすれかけを 読めたか（覚えも ある）。名乗っている子だけが 見る */
  known: boolean;
  /** 出題の 範囲：open＝ひらいている 単元の key（null＝制限なし）／down＝読めなくて 覚えも 無い */
  scope: { open: readonly string[] | null; down: boolean };
  /** 日本時間の 日の 数（research/core.ts の researchDay） */
  day: number;
  /** 端末の「まちがえた 項目」（store/useReviewStore の misses）。名乗っていない子が つかう */
  misses?: readonly { unitKey: string; skillId: string }[];
}

const UNIT_KEYS = PACK_UNITS.map((u) => u.key);

/** 期限が来た 項目が 入っている 単元（ひらいている 単元の うち、その項目を 持つ はじめの 1つ）。無ければ null */
export function unitOfItem(appId: string, skillId: string, open: readonly string[] | null): string | null {
  const u = PACK_UNITS.find((x) => x.appId === appId && (open === null || open.includes(x.key)) && unitSkillIds(x.key).includes(skillId));
  return u ? u.key : null;
}

/** 候補（期限が来た 順）から 3つ：まず 単元が ちがうものを 先に、足りなければ 同じ 単元から 足す */
function pickThree<T extends { unitKey: string }>(cands: readonly T[]): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  for (const c of cands) { if (out.length < PATROL_ITEMS && !seen.has(c.unitKey)) { out.push(c); seen.add(c.unitKey); } }
  for (const c of cands) { if (out.length < PATROL_ITEMS && !out.includes(c)) out.push(c); }
  return out;
}

/** わすれかけ → にがて の 順・いちばん 期限が すぎている ものから（同じなら 項目の 名前順＝いつも 同じ 並び） */
function dueCandidates(due: readonly DueItem[], open: readonly string[] | null): PatrolItem[] {
  const rank = (k: string) => (k === 'forgetting' ? 0 : 1);
  const sorted = [...due].sort((a, b) => rank(a.kind) - rank(b.kind) || (a.next_due_ts ?? 0) - (b.next_due_ts ?? 0) || (a.skill_id < b.skill_id ? -1 : a.skill_id > b.skill_id ? 1 : 0));
  const out: PatrolItem[] = [];
  for (const d of sorted) {
    const unitKey = unitOfItem(d.app_id, d.skill_id, open);
    if (!unitKey) continue;
    out.push({ appId: d.app_id, unitKey, skillId: d.skill_id, kind: d.kind === 'forgetting' ? 'forgetting' : 'weak' });
  }
  return out;
}

/** 端末の まちがえた 項目（ふくしゅう）から。ひらいている 単元の 中だけ */
function reviewCandidates(misses: readonly { unitKey: string; skillId: string }[], open: readonly string[] | null): PatrolItem[] {
  const out: PatrolItem[] = [];
  for (const m of misses) {
    const u = PACK_UNITS.find((x) => x.key === m.unitKey);
    if (!u || (open !== null && !open.includes(u.key)) || !unitSkillIds(u.key).includes(m.skillId)) continue;
    if (out.some((o) => o.unitKey === u.key && o.skillId === m.skillId)) continue;
    out.push({ appId: u.appId, unitKey: u.key, skillId: m.skillId, kind: 'review' });
  }
  return out;
}

/** その日の 日づけで きまる 3つの 単元（ひらいている 単元を 順に ぐるぐる）。同じ 日なら 同じ 3つ */
export function unitsOfDay(open: readonly string[], day: number): string[] {
  const list = UNIT_KEYS.filter((k) => open.includes(k));
  if (list.length === 0) return [];
  const n = Math.min(PATROL_ITEMS, list.length);
  const start = (Math.max(0, day) * PATROL_ITEMS) % list.length;
  return Array.from({ length: n }, (_, i) => list[(start + i) % list.length]);
}

/** 今日の パトロールを 組み立てる（純粋）。戦えないときは わけを かえす */
export function planPatrol(i: PatrolInput): PatrolResult {
  const open = i.scope.open;
  if (i.mode === 'class') {
    // 名乗っている子：読めなくて 覚えも 無い → 閉じる（「ぜんぶ 出す」には もどさない）
    if (i.scope.down || !i.known) return { ok: false, reason: 'unavailable' };
    const items = pickThree(dueCandidates(i.due, open));
    if (items.length === 0) return { ok: false, reason: 'none' };
    return { ok: true, plan: { source: 'due', items, units: [...new Set(items.map((x) => x.unitKey))] } };
  }
  // おためし・体験・デモ：端末だけ（通信 0件）
  const openUnits = open === null ? UNIT_KEYS : UNIT_KEYS.filter((k) => open.includes(k));
  if (openUnits.length === 0) return { ok: false, reason: 'closed' };
  const rv = pickThree(reviewCandidates(i.misses ?? [], open));
  if (rv.length > 0) return { ok: true, plan: { source: 'review', items: rv, units: [...new Set(rv.map((x) => x.unitKey))] } };
  return { ok: true, plan: { source: 'units', items: [], units: unitsOfDay(openUnits, i.day) } };
}

// ── セーブ ────────────────────────────────────────────────────────────────
export interface PatrolSave { l: number; n: number }
export const emptyPatrol = (): PatrolSave => ({ l: -1, n: 0 });

const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : null;

/** こわれた セーブは すてる */
export function sanitizePatrol(raw: unknown): PatrolSave {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<PatrolSave>;
  const l = num(p.l, -1, 99999), n = num(p.n, 0, 9999);
  return { l: l ?? -1, n: n ?? 0 };
}

/** きょう もう ごほうびを もらったか */
export const rewardedToday = (s: Pick<PatrolSave, 'l'>, today: number): boolean => s.l === today;

export interface PatrolSettle { save: PatrolSave; /** きょう はじめての ごほうび（💠・研究 +1） */ reward: boolean }
/**
 * 戦いの 結果。勝ち＋まちがえずに 1問いじょう で、きょう まだ もらっていなければ ごほうび（1日 1回）。
 * 同じ入力 → 同じ結果（today は 外から わたす）。
 */
export function settleDay(s: PatrolSave, today: number, win: boolean, perfect: number): PatrolSettle {
  if (!win || perfect <= 0 || rewardedToday(s, today)) return { save: s, reward: false };
  return { save: { l: today, n: Math.min(9999, s.n + 1) }, reward: true };
}

/** 研究の 数に +1 する 単元：まちがえずに といた 単元の うち、研究が ひらいていて・まだ かんせいせず・きょうは まだ 1回と 数えていない はじめの 1つ */
export function researchUnitFor(perfectUnits: readonly string[], canAdd: (unitKey: string) => boolean): string | null {
  for (const u of perfectUnits) if (canAdd(u)) return u;
  return null;
}
