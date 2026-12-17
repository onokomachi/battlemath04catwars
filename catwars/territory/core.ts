/**
 * 月の ちず（区画）の 判定と 記録（純粋。通信・画面・ストアは 読まない）。2026-12-14。docs/REBUILD_SPEC.md §10。
 *
 * **区画を ひらく 条件は kit の `sanmonUnits`（SANMON の 町の 解放と 同じ 4つ）を そのまま つかう。ここで 数を 作らない。**
 *   練習（項目の 7わりを 熟達）・本番テスト（8わり いじょうの 日が ちがう 日に 3日）・実力の 階段（ひとりで はんぶんの 段）・ねばり（ひとりで 3日いじょう）。
 *   alwaysOpen の 3区画（大きい数・折れ線グラフ・角）は はじめから ひらく。SANMON で いちど ひらいた 町（status.opened）も ひらいている。
 * おためし・体験（学級コードなし）は 同じ 4つを 端末の 記録から 数える（training/ledgerCore.ts の statusFromLedger → kit の sanmonUnits）。
 * 先生が SOL で 閉じた 単元の 区画は 🔒（読めないときは 閉じる）。**いちど ひらいた 区画は 閉じなおさない**（セーブの open。ただし 先生が 閉じたら 閉じる）。
 * ムシカードバトルの src/game/maps.ts（mapLockOf）と 同じ 考え方。
 */
import { sanmonUnits, type SanmonStatus } from 'learning-app-kit/sanmon';
import { REGIONS } from './regions';

/** 区画の 戦いで 勝つと 主に 挑める 回数 */
export const WINS_FOR_BOSS = 3;
/**
 * ごほうび（小さく。章の ふつう は 300〜1200💠。test:progress で 1回かぎりの 合計を 見る）：
 *   区画の 戦いの 勝ち（まちがえずに 1問いじょう）の 💠＝その区画の はじめの 3回だけ／主に はじめて 勝った 💠・XP（出撃した 系統ぜんぶに）。
 */
export const REGION_WIN_CREDITS = 60;
export const BOSS_FIRST_CREDITS = 300;
export const BOSS_FIRST_XP = 40;

/** セーブに のこす 勝ちの数の 上限（これいじょうは 数えない） */
export const WINS_CAP = WINS_FOR_BOSS;

/** セーブ（サーバの セーブにも 入る。小さく）：open＝いちど ひらいた 区画／wins＝区画ごとの 勝ち（0〜3）／flags＝'b:<区画>'（主を たおした＝制圧の 旗）・'r:<battleId>' は 入れない */
export interface TerritorySave {
  open: string[];
  wins: Record<string, number>;
  flags: string[];
  /** 結果を 入れた 出撃の id（二重に 入れない） */
  settledBattleId: string | null;
}
export const emptyTerritory = (): TerritorySave => ({ open: [], wins: {}, flags: [], settledBattleId: null });

const KEYS = new Set(REGIONS.map((r) => r.key));
export const bossFlag = (key: string): string => `b:${key}`;

export function sanitizeTerritory(raw: unknown): TerritorySave {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<TerritorySave>;
  const open = Array.isArray(p.open) ? [...new Set(p.open.filter((k): k is string => typeof k === 'string' && KEYS.has(k)))] : [];
  const wins: Record<string, number> = {};
  if (p.wins && typeof p.wins === 'object') {
    for (const [k, v] of Object.entries(p.wins)) {
      if (KEYS.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) wins[k] = Math.min(WINS_CAP, Math.floor(v));
    }
  }
  const flags = Array.isArray(p.flags)
    ? [...new Set(p.flags.filter((f): f is string => typeof f === 'string' && /^b:/.test(f) && KEYS.has(f.slice(2))))]
    : [];
  return { open, wins, flags, settledBattleId: typeof p.settledBattleId === 'string' ? p.settledBattleId : null };
}

// ── ひらく 条件（kit の sanmonUnits）─────────────────────────────────────────
export interface Meter { have: number; need: number; done: boolean }
/** 区画（＝単元）の ようす（kit の sanmonUnits の 1つぶん） */
export interface Progress { open: boolean; always: boolean; practice?: Meter; test?: Meter; trial?: Meter; days?: Meter }
/**
 * 区画を ひらく 材料。class＝名乗っている子（サーバの sanmon_status）／おためし・体験（端末の記録から おなじ 形に）。all＝デモ。
 * unavailable＝読めない（きょうの覚えも 無い）→ 閉じる。
 */
export type RegionGate =
  | { kind: 'class'; towns: Readonly<Record<string, Progress>> }
  | { kind: 'all' }
  | { kind: 'unavailable' };

/** サーバの sanmon_status（kit の fetchSanmonStatus の 結果）→ 区画ごとの ようす */
export function gateFromStatus(status: SanmonStatus): RegionGate {
  const towns: Record<string, Progress> = {};
  for (const u of sanmonUnits(status)) towns[u.key] = { open: u.open, always: u.always, practice: u.practice, test: u.test, trial: u.trial, days: u.days };
  return { kind: 'class', towns };
}

/** 区画が 閉じている わけ：teacher＝先生が まだ ひらいていない／town＝4つが まだ／unavailable＝読めない／null＝入れる */
export type RegionLock =
  | { kind: 'teacher' }
  | { kind: 'town'; practice: Meter; test: Meter; trial: Meter; days: Meter }
  | { kind: 'unavailable' }
  | null;

/** 出題の 範囲（portal/scope.ts）：open＝ひらいている 単元の key（null＝制限なし）／down＝読めなくて 覚えも 無い */
export interface ScopeView { open: readonly string[] | null; down: boolean }

/**
 * 区画に 入れるか（**ここ1か所**。一覧・出撃が 呼ぶ）。
 *  1. 範囲が 読めない（down）→ 閉じる ／ 範囲に その単元が 無い → 先生が ひらいていない。（先生が 閉じた 単元は 下の「ひらいた」より 先に 見て 閉じる）
 *  2. セーブに「いちど ひらいた」が あれば 入れる（条件で 閉じなおさない）。
 *     **または サーバの「ひらいた 一覧」（opened。portal/openedTowns.ts＝kit の loadOpenedTowns。端末の 覚えも 入る）に あれば 入れる**
 *     （通信障害で gate が 読めなくても 閉じない・ほかの 端末で ひらいた 区画も ひらく。名乗っていない子は opened が 空）。
 *  3. gate が all → 入れる／unavailable → 閉じる／class → その区画の open（kit）。
 */
export function regionLockOf(key: string, scope: ScopeView, gate: RegionGate | null, save: Pick<TerritorySave, 'open'>, opened?: readonly string[] | null): RegionLock {
  if (scope.down) return { kind: 'unavailable' };
  if (scope.open && !scope.open.includes(key)) return { kind: 'teacher' };
  if (save.open.includes(key) || opened?.includes(key)) return null;
  if (!gate) return { kind: 'unavailable' };
  if (gate.kind === 'all') return null;
  if (gate.kind === 'unavailable') return { kind: 'unavailable' };
  const t = gate.towns[key];
  if (!t) return { kind: 'unavailable' };
  if (t.open) return null;
  if (!t.practice || !t.test || !t.trial || !t.days) return { kind: 'unavailable' };
  return { kind: 'town', practice: t.practice, test: t.test, trial: t.trial, days: t.days };
}

/**
 * **章の 出題と 章の 開放が 見る「いま ひらいている 区画」**（2026-12-17 先生の ねがい「章は 区画と 連動」。docs/REBUILD_SPEC.md §9b）。
 *  open＝いま 入れる 区画の key（regionLockOf が null。先生が 閉じた 単元は 入らない）・available＝先生が 閉じていない 区画の 数（章の 条件の 上限に 使う）。
 * 判定は regionLockOf の 1か所（ここで 数を 作らない）。REGIONS の ならび（学習の順）。
 */
export function chapterRegionView(scope: ScopeView, gate: RegionGate | null, save: Pick<TerritorySave, 'open'>, opened?: readonly string[] | null): { open: string[]; available: number } {
  const here = REGIONS.filter((r) => !scope.open || scope.open.includes(r.key));
  const open = scope.down ? [] : here.filter((r) => regionLockOf(r.key, scope, gate, save, opened) === null).map((r) => r.key);
  return { open, available: scope.down ? 0 : here.length };
}

/** 条件の ならび（子どもの 言葉）。「れんしゅう 5/12」「テスト 1/3日」「かいだん ✓」「ねばり 2/3日」 */
export interface LockPart { key: 'practice' | 'test' | 'trial' | 'days'; label: string; text: string; done: boolean }
export function lockParts(lock: RegionLock): LockPart[] {
  if (!lock || lock.kind !== 'town') return [];
  const part = (key: LockPart['key'], label: string, m: Meter, unit = ''): LockPart => ({ key, label, text: m.done ? '✓' : `${m.have}/${m.need}${unit}`, done: m.done });
  return [part('practice', 'れんしゅう', lock.practice), part('test', 'テスト', lock.test, '日'), part('trial', 'かいだん', lock.trial), part('days', 'ねばり', lock.days, '日')];
}
export const LOCK_UNAVAILABLE = 'つうしんが うまく いかないよ。すこし まってね';
export const LOCK_TEACHER = '先生が まだ ひらいていない たんげん';
export function lockShort(lock: RegionLock): string {
  if (!lock) return '';
  if (lock.kind === 'teacher') return LOCK_TEACHER;
  if (lock.kind === 'unavailable') return 'つうしんが うまく いかないよ';
  return lockParts(lock).map((p) => `${p.label} ${p.text}`).join('・');
}

// ── 区画の 戦い・主 ─────────────────────────────────────────────────────────
export const winsOf = (s: Pick<TerritorySave, 'wins'>, key: string): number => Math.min(WINS_CAP, s.wins[key] ?? 0);
export const hasFlag = (s: Pick<TerritorySave, 'flags'>, key: string): boolean => s.flags.includes(bossFlag(key));
/** 主に 挑めるか（その区画で 3回 勝った） */
export const bossReady = (s: Pick<TerritorySave, 'wins'>, key: string): boolean => winsOf(s, key) >= WINS_FOR_BOSS;
export const flagCount = (s: Pick<TerritorySave, 'flags'>): number => s.flags.length;

/** 区画の 戦いに 勝った（その戦いで 1問いじょう まちがえずに といたときだけ 呼ぶ）。数が ふえたら changed */
export function addWin(s: TerritorySave, key: string): { save: TerritorySave; changed: boolean } {
  if (!KEYS.has(key)) return { save: s, changed: false };
  const n = winsOf(s, key);
  if (n >= WINS_CAP) return { save: s, changed: false };
  return { save: { ...s, wins: { ...s.wins, [key]: n + 1 } }, changed: true };
}
/** 主に 勝った（はじめてだけ 旗が たつ）。first＝はじめての 勝ち */
export function addBossWin(s: TerritorySave, key: string): { save: TerritorySave; first: boolean } {
  if (!KEYS.has(key) || hasFlag(s, key)) return { save: s, first: false };
  return { save: { ...s, flags: [...s.flags, bossFlag(key)] }, first: true };
}
/** いちど ひらいた 区画を 足す（足すだけ） */
export function addOpen(s: TerritorySave, keys: readonly string[]): TerritorySave {
  const add = keys.filter((k) => KEYS.has(k) && !s.open.includes(k));
  return add.length === 0 ? s : { ...s, open: [...s.open, ...add] };
}
