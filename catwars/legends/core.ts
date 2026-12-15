/**
 * 伝説の 宇宙ネコ（6体）の 持ち物・出会い・撃退・試練の 判定（純粋。通信・画面・ストアは 読まない）。2026-12-15（段階4）。docs/REBUILD_SPEC.md §13。
 *
 * 流れ：関係する 区画を ぜんぶ 制圧 →「うわさ」（名前・すがたは ひみつ）→ 関係する 区画の 戦いを はじめるとき ときどき（15％）出会う →
 *       撃退戦に 3回 勝つ → 試練に 勝つ → 仲間（特別な 個体。出撃に 1匹まで）。
 * - 出会う 抽選は DetRNG（Math.random を 使わない）。日づけ（日本時間）と その日の 回数から きまる。
 * - 勝ちを 数えるのは「まちがえずに 1問いじょう といた 勝ち」だけ（速さ・勝ちの数・順位は 条件に しない）。
 * - 出会うまで 名前・すがた・絵の URL は 画面に 出さない（`legendNameOf`・`LegendArt` が 出会った あとだけ 返す）。
 * - セーブ（サーバの セーブにも 入る）は 数だけの 短い形：6体ぶんの [段階・撃退の 勝ち・きょうの 抽選回数・その日] と 出撃えらび。約 100バイト。
 */
import { DetRNG } from '../sim/rng';
import { dayNumber } from '../individuals/core';
import { bossFlag } from '../territory/core';
import type { QuirkId } from '../individuals/quirks';

/** 出会う 確率（％。画面に そのまま 出す） */
export const ENCOUNTER_PCT = 15;
/** 撃退戦に 勝つと 試練に 挑める 回数 */
export const REPEL_WINS = 3;
/** 仲間の 伝説の クセ：2つの 能力に かける（％。個体の クセの 上限 +25％ を こえない） */
export const LEGEND_QUIRK_PCT = 20;
/** ごほうび（小さく。1回かぎり 6体で 約 2,200💠）：撃退戦の 勝ち（3回まで）・試練に はじめて 勝って 仲間に なったとき */
export const REPEL_CREDITS = 60;
export const JOIN_CREDITS = 300;
export const JOIN_XP = 40;

export type LegendId = 'comet' | 'nova' | 'aurora' | 'luna' | 'galaxia' | 'blackhole';
/** セーブの 番号（順番を かえない） */
export const LEGEND_IDS: readonly LegendId[] = ['comet', 'nova', 'aurora', 'luna', 'galaxia', 'blackhole'];

export interface LegendDef {
  id: LegendId;
  /** 名前（出会うまで 画面に 出さない） */
  name: string;
  /** 仲間に なったとき 出せる 系統（見た目に あう 1つ） */
  fam: string;
  /** 関係する 区画（単元）。ぜんぶ 制圧すると うわさ・撃退戦の 問題は この 単元を まぜる */
  regions: readonly string[];
  /** 戦場に つかう 区画（その章の マップ） */
  field: string;
  /** 固定の クセ（2つの 能力に +LEGEND_QUIRK_PCT％） */
  quirks: readonly [QuirkId, QuirkId];
  /** ひとこと（出会ったあとに 出す） */
  tagline: string;
  /** 作戦（出会ったあとに 出す。撃退戦・試練の 敵の ようす） */
  plan: { title: string; desc: string; hint: string };
}

export const LEGENDS: readonly LegendDef[] = [
  {
    id: 'comet', name: 'コメットにゃ', fam: 'flying', regions: ['bignum', 'rounding'], field: 'bignum', quirks: ['swift', 'rapid'],
    tagline: 'すいせいに のって 夜空を かける 水色の ネコ',
    plan: { title: '空を かける 大群', desc: '空を とぶ ドローンと 足の はやい 兵が おしよせる。', hint: '遠くまで とどく ネコ（遠距離・魔法・飛行）で うちおとそう。' },
  },
  {
    id: 'nova', name: 'ノヴァにゃん', fam: 'bomber', regions: ['div1', 'div2', 'calcrules'], field: 'div1', quirks: ['claw', 'bossbane'],
    tagline: '新星から とびだす 白金の ネコ',
    plan: { title: 'シールドの 大ボス', desc: '大ボスが シールドを なんまいも まとって やってくる。', hint: 'シールドは「ふくしゅうカード」を まちがえずに とくと われるよ。' },
  },
  {
    id: 'aurora', name: 'オーロラにゃ', fam: 'healer', regions: ['decimal', 'decmuldiv', 'fraction'], field: 'decimal', quirks: ['tough', 'swift'],
    tagline: 'オーロラの マントを ひく ネコ',
    plan: { title: 'なおしつづける 敵', desc: 'しゅうりドローンが たくさん。ほうっておくと 敵が どんどん 回復する。', hint: '回復役を 先に たおそう。まとめて うてる 魔法が 強い。' },
  },
  {
    id: 'luna', name: 'ルナにゃん', fam: 'archer', regions: ['angle', 'suihei'], field: 'angle', quirks: ['rapid', 'guardbreak'],
    tagline: '三日月の 上に たつ 銀の ネコ',
    plan: { title: '銀の かたい まもり', desc: 'たてロボが 多くて 敵の 基地の まもりも かたい。', hint: 'たては 魔法が よく きく。砲台は タンク系で ひきつけよう。' },
  },
  {
    id: 'galaxia', name: 'ギャラクシアにゃ', fam: 'magic', regions: ['graph', 'change', 'ratio'], field: 'graph', quirks: ['claw', 'swift'],
    tagline: 'うずまき銀河の マントと ほしの つえの ネコ',
    plan: { title: '3つの おしよせ', desc: '弱い 敵が つぎつぎに はやく 出てくる。まとまって おしよせる ぶん 1ぴきは 弱い。', hint: 'まとめて こうげきできる 魔法系と、うけとめる タンク系が たより。' },
  },
  {
    id: 'blackhole', name: 'ブラックホールにゃ', fam: 'giant', regions: ['area', 'solid'], field: 'area', quirks: ['tough', 'bossbane'],
    tagline: '光の わを まとう こいむらさきの ネコ',
    plan: { title: 'とても 大きな 敵', desc: '体力が とても 多い 大きな 敵が ゆっくり せまってくる。', hint: '数は 少ない。ネコを そろえて ずっと うちつづけよう。' },
  },
];

export const LEGEND_BY_ID: Record<LegendId, LegendDef> = Object.fromEntries(LEGENDS.map((l) => [l.id, l])) as Record<LegendId, LegendDef>;
export const legendIndex = (id: LegendId): number => LEGEND_IDS.indexOf(id);
/** 区画 → その 区画が 関係する 伝説（どの区画も ちょうど 1体に 関係する） */
export const legendOfRegion = (key: string): LegendDef | null => LEGENDS.find((l) => l.regions.includes(key)) ?? null;
/** 絵（出会ったあとに だけ 読みこむ。同じ名前で 上書きしない＝新しい名前で足して ここを 書きかえる） */
export const legendArtUrl = (id: LegendId): string => `/assets/sprites/pop/legends/legend-${id}.webp`;

// ── セーブ ─────────────────────────────────────────────────
/** 段階：0＝まだ 出会っていない／1＝出会った（撃退戦）／2＝撃退 3回 ずみ（試練に 挑める）／3＝仲間 */
export type LegendStage = 0 | 1 | 2 | 3;
export interface LegendSave {
  /** 6体ぶん（LEGEND_IDS の 順） */
  stage: number[];
  /** 撃退戦の 勝ち（0〜3） */
  wins: number[];
  /** 出撃に つれていく 伝説の 番号（-1＝なし。仲間に なった 1匹だけ） */
  deployed: number;
  /** 出会いの 抽選を した 回数（きょうの ぶん）と その日（日本時間の 日づけ番号） */
  chk: number[];
  chkDay: number[];
}
const N = LEGEND_IDS.length;
export const emptyLegends = (): LegendSave => ({ stage: Array(N).fill(0), wins: Array(N).fill(0), deployed: -1, chk: Array(N).fill(0), chkDay: Array(N).fill(0) });

const int = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : lo);

/** こわれた セーブは すてる（範囲外・つじつまの あわない 段階） */
export function sanitizeLegends(raw: unknown): LegendSave {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<LegendSave>;
  const arr = (a: unknown, lo: number, hi: number): number[] => Array.from({ length: N }, (_, i) => int(Array.isArray(a) ? a[i] : 0, lo, hi));
  const stage = arr(p.stage, 0, 3);
  const wins = arr(p.wins, 0, REPEL_WINS);
  for (let i = 0; i < N; i++) {
    if (stage[i] === 0) wins[i] = 0;
    else if (stage[i] === 1 && wins[i] >= REPEL_WINS) stage[i] = 2;
    else if (stage[i] >= 2) wins[i] = REPEL_WINS;
    else if (stage[i] === 1 && wins[i] < REPEL_WINS) { /* そのまま */ }
  }
  let deployed = typeof p.deployed === 'number' && Number.isFinite(p.deployed) ? Math.floor(p.deployed) : -1;
  if (deployed < 0 || deployed >= N || stage[deployed] !== 3) deployed = -1;
  return { stage, wins, deployed, chk: arr(p.chk, 0, 999), chkDay: arr(p.chkDay, 0, 99999) };
}

export const stageOf = (s: Pick<LegendSave, 'stage'>, id: LegendId): LegendStage => (s.stage[legendIndex(id)] ?? 0) as LegendStage;
export const repelWins = (s: Pick<LegendSave, 'wins'>, id: LegendId): number => s.wins[legendIndex(id)] ?? 0;
export const isMet = (s: Pick<LegendSave, 'stage'>, id: LegendId): boolean => stageOf(s, id) >= 1;
export const isJoined = (s: Pick<LegendSave, 'stage'>, id: LegendId): boolean => stageOf(s, id) === 3;
export const joinedCount = (s: Pick<LegendSave, 'stage'>): number => LEGEND_IDS.filter((id) => isJoined(s, id)).length;
export const metCount = (s: Pick<LegendSave, 'stage'>): number => LEGEND_IDS.filter((id) => isMet(s, id)).length;

/** 関係する 区画を ぜんぶ 制圧したか（territory の 旗） */
export const conqueredAll = (def: LegendDef, t: { flags: readonly string[] }): boolean => def.regions.every((k) => t.flags.includes(bossFlag(k)));

/**
 * 画面で 見せる 段階：hidden＝まだ 何も 出さない／rumor＝うわさ（？？？の けはい）／met＝出会った（撃退戦）／ready＝試練に 挑める／joined＝仲間
 */
export type LegendPhase = 'hidden' | 'rumor' | 'met' | 'ready' | 'joined';
export function phaseOf(s: LegendSave, def: LegendDef, t: { flags: readonly string[] }): LegendPhase {
  const st = stageOf(s, def.id);
  if (st === 3) return 'joined';
  if (st === 2) return 'ready';
  if (st === 1) return 'met';
  return conqueredAll(def, t) ? 'rumor' : 'hidden';
}

/** 画面に 出す 名前（出会うまでは「？？？」） */
export const legendNameOf = (s: Pick<LegendSave, 'stage'>, id: LegendId): string => (isMet(s, id) ? LEGEND_BY_ID[id].name : '？？？');

// ── 出会い ─────────────────────────────────────────────────
const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** 出会うか：伝説・日づけ・その日の 回数 だけで きまる（同じ 3つなら かならず 同じ）。確率 ENCOUNTER_PCT％ */
export function encounterRoll(id: LegendId, day: number, count: number): boolean {
  return new DetRNG(hashStr(`${id}:${day}:${count}`)).next() * 100 < ENCOUNTER_PCT;
}

export type EncounterResult = { save: LegendSave; met: LegendId | null; rolled: boolean };
/**
 * 区画の 戦いを はじめるとき 1回。その区画が 関係する 伝説が「うわさ」の 段階なら 抽選（それいがいは 何も しない）。
 * force＝試験・開発の 確かめで 結果を まねる（本番では 使わない）。
 */
export function checkEncounter(s: LegendSave, regionKey: string, t: { flags: readonly string[] }, now: number, force?: boolean): EncounterResult {
  const def = legendOfRegion(regionKey);
  if (!def || phaseOf(s, def, t) !== 'rumor') return { save: s, met: null, rolled: false };
  const i = legendIndex(def.id);
  const day = dayNumber(now);
  const count = (s.chkDay[i] === day ? s.chk[i] : 0) + 1;
  const hit = force ?? encounterRoll(def.id, day, count);
  const chk = [...s.chk]; const chkDay = [...s.chkDay];
  chk[i] = count; chkDay[i] = day;
  if (!hit) return { save: { ...s, chk, chkDay }, met: null, rolled: true };
  const stage = [...s.stage]; stage[i] = 1;
  return { save: { ...s, stage, chk, chkDay }, met: def.id, rolled: true };
}

// ── 撃退・試練 ─────────────────────────────────────────────
/** 撃退戦の 勝ち（まちがえずに 1問いじょう）。3回で 試練に 挑める。counted＝数が ふえた */
export function addRepelWin(s: LegendSave, id: LegendId): { save: LegendSave; counted: boolean } {
  const i = legendIndex(id);
  if (stageOf(s, id) !== 1) return { save: s, counted: false };
  const wins = [...s.wins]; const stage = [...s.stage];
  wins[i] = Math.min(REPEL_WINS, wins[i] + 1);
  if (wins[i] >= REPEL_WINS) stage[i] = 2;
  return { save: { ...s, wins, stage }, counted: true };
}
/** 試練に 勝った（試練に 挑める 段階の ときだけ）。仲間に なる。joined＝はじめて 仲間に なった */
export function addTrialWin(s: LegendSave, id: LegendId): { save: LegendSave; joined: boolean } {
  if (stageOf(s, id) !== 2) return { save: s, joined: false };
  const stage = [...s.stage]; stage[legendIndex(id)] = 3;
  return { save: { ...s, stage }, joined: true };
}
/** 出撃に つれていく 伝説を えらぶ（仲間の 1匹だけ・null＝えらばない）。いつも 1匹まで */
export function deployLegend(s: LegendSave, id: LegendId | null): LegendSave {
  if (id === null) return s.deployed === -1 ? s : { ...s, deployed: -1 };
  if (!isJoined(s, id)) return s;
  const i = legendIndex(id);
  return s.deployed === i ? s : { ...s, deployed: i };
}
/** 出撃の 5枠に その 系統が 入っているときだけ 出られる（入っていなければ null） */
export function deployedLegend(s: Pick<LegendSave, 'stage' | 'deployed'>, formation: readonly string[]): LegendDef | null {
  if (s.deployed < 0) return null;
  const id = LEGEND_IDS[s.deployed];
  if (!id || !isJoined(s, id)) return null;
  const def = LEGEND_BY_ID[id];
  return formation.includes(def.fam) ? def : null;
}
