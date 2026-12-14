/**
 * 「わすれかけ」（復習の期限が来た項目）の、CAT-WARS の側の受け皿（2026-12-14。kit 0.47.0 の `loadDueSkills`・`useDueSkills`）。
 *
 * - 読むのは kit だけ（CatWars.tsx の `useDueSkills`。30分は通信しない・日本時間で日付がかわったら読みなおす・失敗は間をのばす・同時は1本）。
 *   **ここでは 通信しない**。読めた結果を `setDue` で 受けて、戦闘の問題カード（ProblemCards）・くんれんじょう・ホームの「きょうの 3つ」が 見る。
 * - 名乗っていない（おためし・体験・デモ）・つないでいないビルドは kit が 空を返す＝何も出ない・通信 0件。
 * - 出す単元は 学年パックにある単元アプリ（PACK_UNITS）だけ。さらに 出題の範囲（portal/scope.ts。先生が 閉じた単元は 出さない）の中だけ（`dueInScope`）。
 * - **解くと 消える**：どの道（戦闘・くんれんじょう）でも 1問 答えたら `markDone`。サーバの「つぎの日」は ふつうの記録を送れば 進むので、
 *   新しい通信は 足さない。kit の覚えは 30分 古いことが あるので、消した記録を 端末に のこして（`SAVE_KEYS.today`・日付がかわったら 捨てる）、
 *   読みなおした覚えが それより 新しくなるまでは 出さない。
 * - ごほうびは「まちがえずに といたら すこし」だけ（bridge.ts の `grantStudyReward`。速さでは 出さない）。
 */
import { create } from 'zustand';
import { dueForApps, jstDay, type DueItem, type DueKind } from 'learning-app-kit/sync';
import { SAVE_KEYS } from './saveKeys';
import { PACK_UNITS, unitSkillIds } from '../learn/gradePack';

export const dueKey = (appId: string, skillId: string): string => `${appId}|${skillId}`;

/** きょう 解いて 消した項目（時刻つき）。読みなおした覚えが この時刻より 十分あとなら、サーバも 知っているので 消さなくてよい */
export interface ClearedMark { k: string; ts: number }
/** 消した記録を 覚えの新しさと くらべるときの ゆとり（解いてから 記録が サーバに とどくまで） */
export const CLEAR_GRACE_MS = 2 * 60_000;
/** 1日に のこす 上限（こわれた・ふくらんだ 覚えを 避ける） */
const CLEARED_MAX = 200;

/** 端末の「きょうの 分」。ホームの「きょうの 3つ」（today3.ts）と、消した わすれかけ（ここ）が 同じ鍵を つかう */
export interface TodaySave {
  v: 1;
  /** 日本時間の日付。かわったら 捨てる */
  day: string;
  cleared: ClearedMark[];
  /** きょうの 3つ（today3.ts が 決めて のこす） */
  t3?: { r?: { k: 'forgetting' | 'weak' | 'daily'; n: number }; c?: number; s?: { k: 'capsule' | 'coin'; p: number }; d?: string[] };
}
export const emptyToday = (day: string): TodaySave => ({ v: 1, day, cleared: [] });

export interface TodayKV { getItem(k: string): string | null; setItem(k: string, v: string): void }
const ls = (): TodayKV | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

/** 読む（こわれていたら・日付が ちがえば きょうの からっぽ） */
export function readToday(now = Date.now(), kv: TodayKV | null = ls()): TodaySave {
  const day = jstDay(now);
  try {
    const v = JSON.parse(kv?.getItem(SAVE_KEYS.today) ?? 'null') as Partial<TodaySave> | null;
    if (!v || v.v !== 1 || v.day !== day) return emptyToday(day);
    const cleared = Array.isArray(v.cleared)
      ? v.cleared.filter((c): c is ClearedMark => !!c && typeof c.k === 'string' && typeof c.ts === 'number').slice(-CLEARED_MAX)
      : [];
    return { v: 1, day, cleared, ...(v.t3 && typeof v.t3 === 'object' ? { t3: v.t3 } : {}) };
  } catch { return emptyToday(day); }
}
/** 書く。書けなくても（容量・プライベートモード）遊びは止めない */
export function writeToday(s: TodaySave, kv: TodayKV | null = ls()): void {
  try { kv?.setItem(SAVE_KEYS.today, JSON.stringify(s)); } catch { /* のこせなくても 遊べる */ }
}

/** 解いて 消した項目を のぞく（覚えが 消した時刻より 十分 新しければ サーバが 知っているので のぞかない） */
export function effectiveDue(due: readonly DueItem[], cleared: readonly ClearedMark[], at: number): DueItem[] {
  if (cleared.length === 0) return [...due];
  const hide = new Set(cleared.filter((c) => at <= c.ts + CLEAR_GRACE_MS).map((c) => c.k));
  return due.filter((d) => !hide.has(dueKey(d.app_id, d.skill_id)));
}

/** 学年パックの単元アプリの項目だけ（ゲームが 出せない単元アプリは のぞく） */
export function dueForPack(due: readonly DueItem[]): DueItem[] {
  return dueForApps(due, [...new Set(PACK_UNITS.map((u) => u.appId))]);
}

/**
 * 出題の範囲（開いている単元の key。null＝制限なし）の中に ある項目だけ。
 * 項目が 単元に 入っているかは 学年パックの項目（unitSkillIds。筆算は ÷1けた／÷2けた で分かれる）で 決める。
 */
export function dueInScope(due: readonly DueItem[], open: readonly string[] | null): DueItem[] {
  const ids = new Map<string, Set<string>>();
  const idsOf = (key: string): Set<string> => { let s = ids.get(key); if (!s) { s = new Set(unitSkillIds(key)); ids.set(key, s); } return s; };
  return due.filter((d) => PACK_UNITS.some((u) => u.appId === d.app_id && (open === null || open.includes(u.key)) && idsOf(u.key).has(d.skill_id)));
}

export interface DueState {
  /** 名乗っている子の id（変わったら 消した記録も 読みなおす） */
  studentId: string | null;
  /** kit が 返した 期限が来た項目（パックの単元アプリだけ。消す前） */
  raw: DueItem[];
  /** 覚えた時刻（0＝覚えも 無い） */
  at: number;
  /** 読めた（または 覚えがある）か。読めず 覚えも 無いとき false */
  known: boolean;
  cleared: ClearedMark[];
  /** 消したあとの 期限が来た項目 */
  items: DueItem[];
  /** "app|skill" → わすれかけ／にがて */
  kinds: Record<string, DueKind>;
}

const EMPTY: DueState = { studentId: null, raw: [], at: 0, known: false, cleared: [], items: [], kinds: {} };

function derive(s: Pick<DueState, 'raw' | 'at' | 'cleared'>): Pick<DueState, 'items' | 'kinds'> {
  const items = effectiveDue(s.raw, s.cleared, s.at);
  return { items, kinds: Object.fromEntries(items.map((d) => [dueKey(d.app_id, d.skill_id), d.kind])) };
}

export const useDue = create<DueState>()(() => EMPTY);

/** kit の読み取りの結果を 受ける（CatWars.tsx）。名乗っていない（studentId なし）・読めない 覚えなし は 空 */
export function setDue(studentId: string | null, res: { ok: boolean; due: readonly DueItem[]; at: number }): void {
  if (!studentId) { useDue.setState(EMPTY); return; }
  const prev = useDue.getState();
  const cleared = prev.studentId === studentId ? prev.cleared : readToday().cleared;
  const raw = dueForPack(res.due);
  const at = res.at;
  // 読めたかは at（読んだ時刻）で 決める。kit の useDueSkills は 読む前に { ok: true, at: 0 } を 返すので、ok だけでは「読めて 0こ」と まちがえる
  const known = res.at > 0;
  useDue.setState({ studentId, raw, at, known, cleared, ...derive({ raw, at, cleared }) });
}

/** この項目の いまの しるし（わすれかけ／にがて／無し） */
export function dueKindOf(appId: string | undefined, skillId: string): DueKind | null {
  if (!appId) return null;
  return useDue.getState().kinds[dueKey(appId, skillId)] ?? null;
}

/**
 * 1問 答えた：その項目の しるしを 消す（どの道でも）。消す前の しるしを返す（ごほうびに 使う）。
 * 消した記録は 端末に のこす（日付がかわったら 捨てる）。名乗っていない（空）ときは 何もしない。
 */
export function markDone(appId: string | undefined, skillId: string, now = Date.now()): DueKind | null {
  if (!appId) return null;
  const st = useDue.getState();
  const k = dueKey(appId, skillId);
  const kind = st.kinds[k] ?? null;
  if (!kind) return null;
  const cleared = [...st.cleared.filter((c) => c.k !== k), { k, ts: now }].slice(-CLEARED_MAX);
  useDue.setState({ cleared, ...derive({ raw: st.raw, at: st.at, cleared }) });
  const t = readToday(now);
  writeToday({ ...t, cleared });
  return kind;
}

/** 試験用 */
export function _resetDueForTest(): void { useDue.setState(EMPTY); }

/** 出す しるし（カード・くんれんじょう）の 文 */
export const FORGETTING_LABEL = '🍂 ひさしぶり';
export const WEAK_LABEL = '💪 にがて';
