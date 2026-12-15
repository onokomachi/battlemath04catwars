/**
 * ネコの「個体」の クセ（ランダムな アビリティ）。2026-12-14 先生と決めた（段階2）。docs/REBUILD_SPEC.md §11。
 *
 * - クセは 6しゅるい（系統を 問わない）。Lv は 0（なし）〜4。効き目は +5／+10／+15／+25%（上限 +25%）。
 * - **強さは 試合の前に その系統の 性能表に かけるだけ**（individuals/apply.ts）。sim の中では 個体も ストアも 見ない。
 * - 抽選は 乱数を 外から わたす 純粋な 関数（`DetRNG.next` など。Math.random を 使わない＝試験で 再現できる）。
 *   確率は 下の QUIRK_LV_RATE を そのまま 画面に 出す。
 */
import type { IconName } from '../components/ui';

export type QuirkId = 'tough' | 'claw' | 'swift' | 'rapid' | 'bossbane' | 'guardbreak';
/** クセの Lv：0＝なし／1〜4 */
export type QuirkLv = 0 | 1 | 2 | 3 | 4;

export interface QuirkDef {
  id: QuirkId;
  name: string;
  icon: IconName;
  /** どこが 強くなるか（短く） */
  stat: string;
  /** 説明（Lv の 倍率は 別に 出す） */
  desc: string;
}

/** 6しゅるい（この順で セーブに 番号を つける＝順番を かえない・足すときは 後ろに） */
export const QUIRKS: readonly QuirkDef[] = [
  { id: 'tough', name: 'かたい毛', icon: 'shield', stat: 'HP', desc: 'HP が ふえて、たおれにくい' },
  { id: 'claw', name: 'するどい爪', icon: 'power', stat: 'こうげき', desc: 'こうげきが つよくなる' },
  { id: 'swift', name: 'はやあし', icon: 'boot', stat: 'いどう', desc: 'あるく はやさが あがる' },
  { id: 'rapid', name: 'れんだ', icon: 'bow', stat: 'こうげきの はやさ', desc: 'こうげきの 間が みじかくなる' },
  { id: 'bossbane', name: 'ボスキラー', icon: 'crown', stat: 'ボスへの ダメージ', desc: 'ボスに あたると ダメージが ふえる' },
  { id: 'guardbreak', name: 'ガードやぶり', icon: 'wall', stat: 'たてもちへの ダメージ', desc: 'たて持ちの てきに ダメージが ふえる' },
];
export const QUIRK_BY_ID: Record<QuirkId, QuirkDef> = Object.fromEntries(QUIRKS.map((q) => [q.id, q])) as Record<QuirkId, QuirkDef>;
export const quirkIndex = (id: QuirkId): number => QUIRKS.findIndex((q) => q.id === id);

/** Lv ごとの 効き目（％。Lv0 は 0）。上限は QUIRK_PCT_CAP */
export const QUIRK_PCT: readonly number[] = [0, 5, 10, 15, 25];
/** どの クセ・どの Lv でも こえない 上限（％） */
export const QUIRK_PCT_CAP = 25;
export const quirkPct = (lv: number): number => QUIRK_PCT[Math.max(0, Math.min(4, Math.floor(lv)))] ?? 0;
/** 倍率（1.05 など） */
export const quirkMult = (lv: number): number => 1 + quirkPct(lv) / 100;

/** クセの Lv の 出る 確率（％。合計100。画面に そのまま 出す） */
export const QUIRK_LV_RATE: Record<QuirkLv, number> = { 0: 35, 1: 35, 2: 18, 3: 9, 4: 3 };
export const QUIRK_LV_ORDER: readonly QuirkLv[] = [0, 1, 2, 3, 4];
export const quirkLvLabel = (lv: number): string => (lv <= 0 ? 'クセなし' : `Lv${Math.min(4, lv)}`);

/** 乱数（0以上1未満）から クセの Lv を 決める */
export function drawQuirkLv(rand: () => number): QuirkLv {
  const r = rand() * 100;
  let acc = 0;
  for (const lv of QUIRK_LV_ORDER) {
    acc += QUIRK_LV_RATE[lv];
    if (r < acc) return lv;
  }
  return 0;
}

/** クセの しゅるいを 決める（6つから 同じ確率） */
export function drawQuirkId(rand: () => number): QuirkId {
  return QUIRKS[Math.min(QUIRKS.length - 1, Math.floor(rand() * QUIRKS.length))].id;
}

/** クセ（なし または 1つ＋Lv）を 決める */
export function drawQuirk(rand: () => number): { q: QuirkId | null; lv: QuirkLv } {
  const lv = drawQuirkLv(rand);
  if (lv === 0) return { q: null, lv: 0 };
  return { q: drawQuirkId(rand), lv };
}

/** 「かたい毛 Lv3」のような 名前 */
export function quirkText(q: QuirkId | null, lv: number): string {
  if (!q || lv <= 0) return 'クセなし';
  return `${QUIRK_BY_ID[q].name} Lv${Math.min(4, lv)}`;
}
/** 効き目の 文（「HP +15%」） */
export function quirkEffectText(q: QuirkId | null, lv: number): string {
  if (!q || lv <= 0) return 'とくべつな 効き目は ないよ';
  return `${QUIRK_BY_ID[q].stat} +${quirkPct(lv)}%`;
}
