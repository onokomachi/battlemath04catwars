/**
 * ネコの「個体」の 持ち物・救出の 判定（純粋。通信・画面・ストアは 読まない）。2026-12-14（段階2）。docs/REBUILD_SPEC.md §11。
 *
 * - 個体＝系統の 1匹。{系統・クセ・クセの Lv・もらった 区画・もらった 日}。強さは 系統のまま＋クセの 倍率だけ（individuals/apply.ts）。
 * - 救出：区画の 戦い（主の 戦いも）に 勝って **まちがえずに 1問いじょう** といたときだけ 抽選。確率 30%・救出なしが 4回つづくと 5回目は かならず。
 *   抽選の 乱数は 外から わたす（`DetRNG.next` など。Math.random を 使わない）。
 * - 持てる数は 30匹まで。いっぱいなら 救出の 子は「まよい中」（pending）に おいて、にがす／入れかえる を えらぶまで 次の 救出は 起きない。
 * - セーブ（サーバの セーブにも 入る）は 短い形：1匹 ＝ [serial,系統,クセ,Lv,区画,日] の 数だけ（20バイト いか）。
 */
import { QUIRKS, type QuirkId, type QuirkLv, drawQuirk } from './quirks';
import { REGION_BY_KEY } from '../territory/regions';

/** 救出の 確率（％。画面に そのまま 出す） */
export const RESCUE_PCT = 30;
/** 救出なしが この回数 つづくと 次は かならず（5回で 天井） */
export const RESCUE_PITY = 5;
/** 持てる 個体の 数 */
export const INDIVIDUAL_CAP = 30;

/** 系統の 番号（セーブに 書く。順番を かえない） */
export const FAMILY_CODES: readonly string[] = ['barbarian', 'archer', 'giant', 'magic', 'speed', 'flying', 'healer', 'bomber'];
/** 区画の 番号（セーブに 書く。順番を かえない・足すときは 後ろに） */
export const REGION_CODES: readonly string[] = [
  'bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio',
];
/** 日づけの 起点（2026-12-01） */
const DAY0 = Date.UTC(2026, 11, 1) / 86400000;
/** 日本時間の 日づけを「2026-12-01 から 何日め」に する */
export const dayNumber = (now: number): number => Math.max(0, Math.floor((now + 9 * 3600000) / 86400000 - DAY0));
export const dayLabel = (n: number): string => {
  const d = new Date((DAY0 + n) * 86400000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

export interface Individual {
  /** 通し番号（えらびの 目印。にがしても 使いまわさない） */
  n: number;
  fam: string;
  q: QuirkId | null;
  lv: QuirkLv;
  region: string;
  day: number;
}

export interface IndividualSave {
  list: Individual[];
  next: number;
  /** 救出が 起きなかった 連続の 回数（4で 次は かならず） */
  miss: number;
  /** もう いっぱいで まよい中の 子（にがす／入れかえる を えらぶまで 次の 救出は 起きない） */
  pending: Individual | null;
  /** 系統 → 出撃で えらんだ 個体の n */
  picks: Record<string, number>;
  /** クセの 記録：6しゅるい × Lv1〜4 の 見つけた 数（0〜99） */
  seen: number[];
}
export const SEEN_LEN = QUIRKS.length * 4;
export const emptyIndividuals = (): IndividualSave => ({ list: [], next: 1, miss: 0, pending: null, picks: {}, seen: Array(SEEN_LEN).fill(0) });

// ── セーブの 短い形 ─────────────────────────────────────────
export type IndividualRow = [number, number, number, number, number, number];
export interface PersistedIndividuals { l: IndividualRow[]; n: number; m: number; p: IndividualRow | null; k: Record<string, number>; s: number[] }

const encode = (i: Individual): IndividualRow => [
  i.n, Math.max(0, FAMILY_CODES.indexOf(i.fam)), i.q ? QUIRKS.findIndex((x) => x.id === i.q) + 1 : 0, i.lv, Math.max(0, REGION_CODES.indexOf(i.region)), i.day,
];
function decode(r: unknown): Individual | null {
  if (!Array.isArray(r) || r.length < 6) return null;
  const [n, f, q, lv, rg, day] = r.map((x) => (typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : NaN));
  if ([n, f, q, lv, rg, day].some(Number.isNaN)) return null;
  if (n < 1 || f < 0 || f >= FAMILY_CODES.length || rg < 0 || rg >= REGION_CODES.length || q < 0 || q > QUIRKS.length || lv < 0 || lv > 4 || day < 0) return null;
  if ((q === 0) !== (lv === 0)) return null;   // クセの 有る無しと Lv は そろっている
  return { n, fam: FAMILY_CODES[f], q: q === 0 ? null : QUIRKS[q - 1].id, lv: lv as QuirkLv, region: REGION_CODES[rg], day };
}

export function toPersisted(s: IndividualSave): PersistedIndividuals {
  return { l: s.list.map(encode), n: s.next, m: s.miss, p: s.pending ? encode(s.pending) : null, k: s.picks, s: s.seen };
}

/** こわれた セーブは すてる（知らない系統・数の 範囲外・30匹いじょう・重なった 番号） */
export function sanitizeIndividuals(raw: unknown): IndividualSave {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<PersistedIndividuals>;
  const list: Individual[] = [];
  const used = new Set<number>();
  for (const r of Array.isArray(p.l) ? p.l : []) {
    const d = decode(r);
    if (!d || used.has(d.n) || list.length >= INDIVIDUAL_CAP) continue;
    used.add(d.n); list.push(d);
  }
  const pend = decode(p.p);
  const pending = pend && !used.has(pend.n) ? pend : null;
  if (pending) used.add(pending.n);
  const maxN = Math.max(0, ...used);
  const next = Math.max(maxN + 1, typeof p.n === 'number' && Number.isFinite(p.n) ? Math.floor(p.n) : 1);
  const miss = typeof p.m === 'number' && Number.isFinite(p.m) ? Math.max(0, Math.min(RESCUE_PITY - 1, Math.floor(p.m))) : 0;
  const picks: Record<string, number> = {};
  if (p.k && typeof p.k === 'object') {
    for (const [f, n] of Object.entries(p.k)) {
      const it = list.find((x) => x.n === n);
      if (FAMILY_CODES.includes(f) && it && it.fam === f) picks[f] = it.n;
    }
  }
  const seen = Array.from({ length: SEEN_LEN }, (_, i) => {
    const v = Array.isArray(p.s) ? p.s[i] : 0;
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(99, Math.floor(v))) : 0;
  });
  return { list, next, miss, pending, picks, seen };
}

// ── 救出 ─────────────────────────────────────────────────
export interface RescueChance {
  pct: number;
  /** あと 何回で かならず（1＝この戦いで かならず） */
  left: number;
  sure: boolean;
  /** まよい中の 子が いて、救出が 起きない */
  blocked: boolean;
}
export function rescueChance(s: Pick<IndividualSave, 'miss' | 'pending'>): RescueChance {
  const left = Math.max(1, RESCUE_PITY - s.miss);
  return { pct: RESCUE_PCT, left, sure: left <= 1, blocked: !!s.pending };
}
/** 画面に 出す 1行（「救出の チャンス 30％（あと 3回で かならず）」） */
export function rescueChanceText(c: RescueChance): string {
  if (c.blocked) return '救出：まよい中の ネコを きめると また 救出できるよ';
  return c.sure ? `救出の チャンス ${c.pct}％（この たたかいで かならず！）` : `救出の チャンス ${c.pct}％（あと ${c.left}回で かならず）`;
}

/** 区画に ゆかりの ある 系統から 1つ えらぶ（同じ確率） */
export function pickFamily(regionKey: string, rand: () => number): string {
  const kin = REGION_BY_KEY[regionKey]?.kin ?? [];
  const pool = kin.length > 0 ? kin : FAMILY_CODES;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

export type RescueOutcome =
  | { kind: 'none'; chance: RescueChance }
  | { kind: 'blocked'; chance: RescueChance }
  | { kind: 'joined'; ind: Individual; chance: RescueChance }
  | { kind: 'pending'; ind: Individual; chance: RescueChance };

/**
 * 救出の 抽選（勝って まちがえずに 1問いじょう といた 戦いで 1回）。
 * 順番：天井（miss が 4）なら かならず／そうでなければ RESCUE_PCT。当たったら 系統 → クセ の 順に 乱数を 引く。
 */
export function rollRescue(s: IndividualSave, regionKey: string, rand: () => number, day: number): { save: IndividualSave; outcome: RescueOutcome } {
  const chance = rescueChance(s);
  if (s.pending) return { save: s, outcome: { kind: 'blocked', chance } };
  const hit = chance.sure || rand() * 100 < RESCUE_PCT;
  if (!hit) return { save: { ...s, miss: Math.min(RESCUE_PITY - 1, s.miss + 1) }, outcome: { kind: 'none', chance } };
  const fam = pickFamily(regionKey, rand);
  const { q, lv } = drawQuirk(rand);
  const ind: Individual = { n: s.next, fam, q, lv, region: regionKey, day };
  const seen = q && lv > 0 ? s.seen.map((v, i) => (i === QUIRKS.findIndex((x) => x.id === q) * 4 + (lv - 1) ? Math.min(99, v + 1) : v)) : s.seen;
  const base = { ...s, next: s.next + 1, miss: 0, seen };
  if (s.list.length < INDIVIDUAL_CAP) return { save: { ...base, list: [...s.list, ind] }, outcome: { kind: 'joined', ind, chance } };
  return { save: { ...base, pending: ind }, outcome: { kind: 'pending', ind, chance } };
}

/** まよい中の 子を にがす */
export function releasePending(s: IndividualSave): IndividualSave {
  return s.pending ? { ...s, pending: null } : s;
}
/** 1匹 にがす（出撃の えらびも はずす） */
export function releaseOne(s: IndividualSave, n: number): IndividualSave {
  const it = s.list.find((x) => x.n === n);
  if (!it) return s;
  const picks = { ...s.picks };
  if (picks[it.fam] === n) delete picks[it.fam];
  return { ...s, list: s.list.filter((x) => x.n !== n), picks };
}
/** まよい中の 子と 1匹を 入れかえる（にがした 子の えらびは はずれる） */
export function swapPending(s: IndividualSave, n: number): IndividualSave {
  if (!s.pending) return s;
  const out = releaseOne(s, n);
  if (out === s) return s;
  return { ...out, list: [...out.list, s.pending], pending: null };
}
/** 出撃で その系統の 個体を えらぶ（null＝えらばない）。1つの系統に 1匹だけ */
export function pickIndividual(s: IndividualSave, fam: string, n: number | null): IndividualSave {
  const picks = { ...s.picks };
  if (n === null) delete picks[fam];
  else {
    const it = s.list.find((x) => x.n === n);
    if (!it || it.fam !== fam) return s;
    picks[fam] = n;
  }
  return { ...s, picks };
}

/** 出撃の 5枠に 入っている 系統の えらんだ 個体の クセ（クセなしは 入れない）→ apply.ts に わたす */
export type QuirkPicks = Record<string, { q: QuirkId; lv: QuirkLv }>;
export function quirkPicksFor(s: Pick<IndividualSave, 'list' | 'picks'>, formation: readonly string[]): QuirkPicks {
  const out: QuirkPicks = {};
  for (const fam of formation) {
    const n = s.picks[fam];
    const it = n === undefined ? undefined : s.list.find((x) => x.n === n && x.fam === fam);
    if (it && it.q && it.lv > 0) out[fam] = { q: it.q, lv: it.lv };
  }
  return out;
}

export type SortMode = 'new' | 'lv' | 'family';
export function sortIndividuals(list: readonly Individual[], mode: SortMode): Individual[] {
  const fi = (f: string) => FAMILY_CODES.indexOf(f);
  const cmp: Record<SortMode, (a: Individual, b: Individual) => number> = {
    new: (a, b) => b.n - a.n,
    lv: (a, b) => b.lv - a.lv || b.n - a.n,
    family: (a, b) => fi(a.fam) - fi(b.fam) || b.lv - a.lv || b.n - a.n,
  };
  return [...list].sort(cmp[mode]);
}
/** クセの 記録：見つけた しゅるい×Lv の 数（のべ 24のうち いくつ） */
export const seenKinds = (s: Pick<IndividualSave, 'seen'>): number => s.seen.filter((v) => v > 0).length;
export const seenCount = (s: Pick<IndividualSave, 'seen'>, q: QuirkId, lv: number): number => s.seen[QUIRKS.findIndex((x) => x.id === q) * 4 + (lv - 1)] ?? 0;
