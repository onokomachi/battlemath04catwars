/**
 * 研究所（段階3・2026-12-15）の 判定と 記録（純粋。通信・画面・ストアは 読まない）。docs/REBUILD_SPEC.md §12。
 *
 * - 区画を **制圧（主に はじめて 勝つ）** と、その区画の **研究** が ひらく（15区画＝15研究）。研究所は 1つめの 旗で 建つ（💠は かからない）。
 * - **研究を すすめるのは 学習だけ**：その区画の 単元の 問題を **まちがえずに 3問** といた 日を 1回と 数え、**ちがう日（日本時間）に 3回** で 完成。
 *   1日に 何問 といても 1回。数える所は ①その区画の 戦い（主も）②くんれんじょうの その単元の れんしゅう。💠・待つ・放置では すすまない。
 *   おためし・体験・名乗り・デモ どれも 端末の セーブで 数える（新しい 通信は 足さない。デモは デモの セーブだけ）。
 * - 研究の 効きめは **試合の前の 入力だけ**（research/apply.ts。sim の中で 研究・ストアを 見ない。決定的）。放置で ふえる 収入は 作らない。
 * - セーブ（サーバの セーブにも 入る。小さく）：区画ごとに [完成した 日の数, 最後に 数えた 日, きょうの 日, きょうの まちがえずの 数] の 4つの 数だけ。
 */
import { BuildingType } from '../types';
import { REGIONS, REGION_BY_KEY } from '../territory/regions';

/** まちがえずに この数 といた 日を 1回と 数える */
export const PERFECT_PER_DAY = 3;
/** ちがう日に この回数で 完成 */
export const DAYS_TO_COMPLETE = 3;
/** 研究で ふえる 施設の Lv上限（+2。11・12） */
export const LEVEL_CAP_BONUS = 2;

/** 研究の 施設の id（絵は `public/assets/sprites/pop/facilities/fac-<id>.webp`。無ければ 研究所の 絵） */
export type ResearchFacilityId = 'radar' | 'satellite' | 'dome' | 'launcher' | 'crystal';

/** 研究の 効きめ（足す・かける 数。ぜんぶ 試合の前の 入力にだけ 使う） */
export interface ResearchEffects {
  /** 分度器レーダー塔：ボスの シールドを 試合の はじめに へらす まいすう */
  shieldCut: number;
  /** グラフ観測ステーション：はじめの ⚡ */
  startEnergy: number;
  /** グラフ観測ステーション：敵が 出てくる 場所と 時間の よこくを 戦場に 出す（見た目だけ） */
  forecast: boolean;
  /** 施設の HP・こうげきに かける 倍率（バリアドーム＝コア・まっすぐ砲台＝砲台・カッコ・キャンプ＝キャンプ） */
  mult: Partial<Record<BuildingType, number>>;
  /** 持てる 紙ふぶきランチャーの 数（買わない・研究で 手に入る） */
  launcher: number;
  /** 結晶の 採掘機：勝ったときの 💠 に 足す 割合（といて 勝ったときだけ） */
  crystalPct: number;
  /** 施設の Lv上限に 足す 数 */
  levelCap: Partial<Record<BuildingType, number>>;
  /** 兵舎の 数に 足して 数える 数（1つ いじょう 持つとき。系統を ひらく 数え方だけ） */
  barracksCount: number;
  /** 兵舎を 買う 値段に かける 倍率 */
  barracksCostMult: number;
  /** 発電所の 勝ったときの 💠 に 足す 割合（1つ いじょう 持つとき） */
  powerBonus: number;
}

export const noResearchEffects = (): ResearchEffects => ({
  shieldCut: 0, startEnergy: 0, forecast: false, mult: {}, launcher: 0, crystalPct: 0, levelCap: {},
  barracksCount: 0, barracksCostMult: 1, powerBonus: 0,
});

/** 研究 1つぶんの 効きめ（足したい 所だけ 書く） */
export type ResearchFx = Partial<{
  shieldCut: number; startEnergy: number; forecast: boolean; launcher: number; crystalPct: number;
  mult: Partial<Record<BuildingType, number>>; levelCap: Partial<Record<BuildingType, number>>;
  barracksCount: number; barracksCostMult: number; powerBonus: number;
}>;

export interface ResearchDef {
  /** 区画の key＝単元の key＝研究の key */
  key: string;
  /** 研究の 名前 */
  name: string;
  /** facility＝新しい 施設／upgrade＝今の 施設の 改造 */
  kind: 'facility' | 'upgrade';
  /** 新しい 施設の id（kind=facility） */
  facility?: ResearchFacilityId;
  /** 改造する 施設（kind=upgrade。その施設の カードに しるしを 出す） */
  target?: BuildingType;
  /** 効きめの 説明（子どもの 言葉・1行） */
  effect: string;
  fx: ResearchFx;
}

/** 15の 研究（区画の ならびと おなじ）。数は scripts/researchTest.ts の BALANCE=1 で 測る（研究 ぜんぶ 完成でも「とかない」0%） */
export const RESEARCH: readonly ResearchDef[] = [
  { key: 'bignum', name: 'ギガ・コア', kind: 'upgrade', target: BuildingType.TOWN_HALL, effect: 'コアの レベルの 上限が +2（Lv12まで）', fx: { levelCap: { [BuildingType.TOWN_HALL]: LEVEL_CAP_BONUS } } },
  { key: 'graph', name: 'グラフ観測ステーション', kind: 'facility', facility: 'satellite', effect: '敵が 出てくる 場所と 時間が 見える。はじめの ⚡ +5', fx: { forecast: true, startEnergy: 5 } },
  { key: 'div1', name: 'ワリカン兵舎', kind: 'upgrade', target: BuildingType.BARRACKS, effect: '兵舎を 1つ 持っていれば 2つぶんに 数える（系統が ひらく）', fx: { barracksCount: 1 } },
  { key: 'angle', name: '分度器レーダーとう', kind: 'facility', facility: 'radar', effect: '試合の はじめに ボスの シールドが 1まい へる', fx: { shieldCut: 1 } },
  { key: 'suihei', name: 'まっすぐ砲台', kind: 'upgrade', target: BuildingType.CANNON, effect: '砲台の HP・こうげきが +8%', fx: { mult: { [BuildingType.CANNON]: 1.08 } } },
  { key: 'decimal', name: 'ドット電撃', kind: 'upgrade', target: BuildingType.HIDDEN_TESLA, effect: '電撃トラップの レベルの 上限が +2（Lv12まで）', fx: { levelCap: { [BuildingType.HIDDEN_TESLA]: LEVEL_CAP_BONUS } } },
  { key: 'div2', name: 'ダブル兵舎', kind: 'upgrade', target: BuildingType.BARRACKS, effect: '兵舎を 買う ねだんが 25% やすく なる', fx: { barracksCostMult: 0.75 } },
  { key: 'rounding', name: 'ザックリ発電', kind: 'upgrade', target: BuildingType.GOLD_MINE, effect: '勝ったときの 💠が +5%（発電所を 持っているとき）', fx: { powerBonus: 0.05 } },
  { key: 'calcrules', name: 'カッコ・キャンプ', kind: 'upgrade', target: BuildingType.ARMY_CAMP, effect: 'キャンプの HPが +10%', fx: { mult: { [BuildingType.ARMY_CAMP]: 1.1 } } },
  { key: 'area', name: 'バリアドーム', kind: 'facility', facility: 'dome', effect: 'コアの HPが +15%', fx: { mult: { [BuildingType.TOWN_HALL]: 1.15 } } },
  { key: 'decmuldiv', name: 'ミックス発電', kind: 'upgrade', target: BuildingType.GOLD_MINE, effect: '発電所の レベルの 上限が +2（Lv12まで）', fx: { levelCap: { [BuildingType.GOLD_MINE]: LEVEL_CAP_BONUS } } },
  { key: 'fraction', name: '結晶の 採掘機', kind: 'facility', facility: 'crystal', effect: '問題を といて 勝ったとき 💠が +10%', fx: { crystalPct: 0.1 } },
  { key: 'change', name: 'チェンジ砲台', kind: 'upgrade', target: BuildingType.CANNON, effect: '砲台の レベルの 上限が +2（Lv12まで）', fx: { levelCap: { [BuildingType.CANNON]: LEVEL_CAP_BONUS } } },
  { key: 'solid', name: 'ブロックの かべ', kind: 'upgrade', target: BuildingType.WALL, effect: '壁の レベルの 上限が +2（Lv12まで）', fx: { levelCap: { [BuildingType.WALL]: LEVEL_CAP_BONUS } } },
  { key: 'ratio', name: '紙ふぶきランチャー', kind: 'facility', facility: 'launcher', effect: '砲台の なかま。砲台より 遠くまで とどく（砲台と おなじ レベル）', fx: { launcher: 1 } },
];

export const RESEARCH_BY_KEY: Record<string, ResearchDef> = Object.fromEntries(RESEARCH.map((r) => [r.key, r]));
const KEYS = new Set(REGIONS.map((r) => r.key));

// ── 日づけ（日本時間。2026-12-01 から 何日め）──────────────────────────────
const DAY0 = Date.UTC(2026, 11, 1) / 86400000;
/** 日本時間の 日づけを「2026-12-01 から 何日め」に する（individuals/core.ts の dayNumber と おなじ） */
export const researchDay = (now: number): number => Math.max(0, Math.floor((now + 9 * 3600000) / 86400000 - DAY0));
export const dayText = (n: number): string => { const d = new Date((DAY0 + n) * 86400000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };

// ── セーブ ────────────────────────────────────────────────────────────────
/** [完成した 日の数(0〜3), 最後に 数えた 日, きょうの 日, きょうの まちがえずの 数(0〜3)] */
export type ResearchRow = [number, number, number, number];
export interface ResearchSave { r: Record<string, ResearchRow> }
export const emptyResearch = (): ResearchSave => ({ r: {} });

const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : null;

/** こわれた セーブは すてる（知らない 区画・数の 範囲外）。1行は 4つの 数 */
export function sanitizeResearch(raw: unknown): ResearchSave {
  const p = (raw && typeof raw === 'object' ? raw : {}) as { r?: unknown };
  const out: Record<string, ResearchRow> = {};
  if (p.r && typeof p.r === 'object' && !Array.isArray(p.r)) {
    for (const [k, v] of Object.entries(p.r as Record<string, unknown>)) {
      if (!KEYS.has(k) || !Array.isArray(v) || v.length < 4) continue;
      const days = int(v[0], 0, DAYS_TO_COMPLETE), last = int(v[1], 0, 99999), day = int(v[2], 0, 99999), n = int(v[3], 0, PERFECT_PER_DAY);
      if (days === null || last === null || day === null || n === null) continue;
      if (days === 0 && n === 0) continue;   // 何も ない 行は のこさない
      out[k] = [days, last, day, n];
    }
  }
  return { r: out };
}

export const daysOf = (s: Pick<ResearchSave, 'r'>, key: string): number => s.r[key]?.[0] ?? 0;
export const isComplete = (s: Pick<ResearchSave, 'r'>, key: string): boolean => daysOf(s, key) >= DAYS_TO_COMPLETE;
/** きょう まちがえずに といた 数（0〜3。きょうで なければ 0） */
export const todayCount = (s: Pick<ResearchSave, 'r'>, key: string, today: number): number => {
  const row = s.r[key];
  return row && row[2] === today ? row[3] : 0;
};
/** 「●●○」（完成した 日の数） */
export const dotsText = (days: number): string => '●'.repeat(Math.min(DAYS_TO_COMPLETE, days)) + '○'.repeat(Math.max(0, DAYS_TO_COMPLETE - days));
/** きょうは もう 1回と 数えたか（最後に 数えた 日が きょう） */
export const countedToday = (s: Pick<ResearchSave, 'r'>, key: string, today: number): boolean => {
  const row = s.r[key];
  return !!row && row[0] > 0 && row[1] === today;
};
export const completeCount = (s: Pick<ResearchSave, 'r'>): number => RESEARCH.filter((d) => isComplete(s, d.key)).length;

/** 研究所が 建つ（制圧の 旗が 1つ いじょう） */
export const labBuilt = (flags: number): boolean => flags >= 1;
/** その研究が ひらいている（その区画を 制圧した） */
export const researchOpen = (territoryFlags: readonly string[], key: string): boolean => territoryFlags.includes(`b:${key}`);

export interface NoteResult { save: ResearchSave; /** その日が 1回と 数えられた */ counted: boolean; /** 完成した */ completed: boolean }
/**
 * まちがえずに 1問 といた（その区画の 単元の 問題だけ 呼ぶ）。
 * - 研究が ひらいていない（制圧まえ）・もう 完成 → 何も かえない。
 * - きょうの 数が 3に なった 日を 1回と 数える（その日は それいじょう 数えない）。ちがう日が 3回で 完成。
 * 同じ入力 → 同じ結果（now は 外から わたす）。
 */
export function notePerfect(s: ResearchSave, key: string, now: number, open: boolean): NoteResult {
  const same = { save: s, counted: false, completed: false };
  if (!open || !KEYS.has(key) || isComplete(s, key)) return same;
  const today = researchDay(now);
  const row = s.r[key] ?? [0, -1, today, 0];
  let [days, last, day, n] = row;
  if (day !== today) { day = today; n = 0; }
  // きょう すでに 1回と 数えた 日は ふやさない（数も それいじょう ためない）
  if (days > 0 && last === today) return same;
  n = Math.min(PERFECT_PER_DAY, n + 1);
  let counted = false;
  if (n >= PERFECT_PER_DAY) { days += 1; last = today; counted = true; }
  const next: ResearchRow = [days, last, day, n];
  return { save: { r: { ...s.r, [key]: next } }, counted, completed: counted && days >= DAYS_TO_COMPLETE };
}

// ── 効きめ ────────────────────────────────────────────────────────────────
function addFx(e: ResearchEffects, fx: ResearchFx): void {
  e.shieldCut += fx.shieldCut ?? 0;
  e.startEnergy += fx.startEnergy ?? 0;
  e.forecast = e.forecast || !!fx.forecast;
  e.launcher += fx.launcher ?? 0;
  e.crystalPct += fx.crystalPct ?? 0;
  e.barracksCount += fx.barracksCount ?? 0;
  e.barracksCostMult *= fx.barracksCostMult ?? 1;
  e.powerBonus += fx.powerBonus ?? 0;
  for (const [t, m] of Object.entries(fx.mult ?? {})) e.mult[t as BuildingType] = (e.mult[t as BuildingType] ?? 1) * (m as number);
  for (const [t, n] of Object.entries(fx.levelCap ?? {})) e.levelCap[t as BuildingType] = (e.levelCap[t as BuildingType] ?? 0) + (n as number);
}

/** 完成した 研究の 効きめを 合わせる */
export function effectsOf(s: Pick<ResearchSave, 'r'>): ResearchEffects {
  const e = noResearchEffects();
  for (const d of RESEARCH) if (isComplete(s, d.key)) addFx(e, d.fx);
  return e;
}

/** 研究が ぜんぶ 完成したときの 効きめ（想定プレイヤーの 試験・「研究ぜんぶ完成の想定」） */
export function allResearchEffects(): ResearchEffects {
  const e = noResearchEffects();
  for (const d of RESEARCH) addFx(e, d.fx);
  return e;
}

/** その施設を 改造する 研究（カードに しるしを 出す） */
export const upgradesFor = (t: BuildingType): ResearchDef[] => RESEARCH.filter((d) => d.target === t);

/** 区画の 名前（研究の カードに 出す） */
export const regionNameOf = (key: string): string => REGION_BY_KEY[key]?.name ?? key;
