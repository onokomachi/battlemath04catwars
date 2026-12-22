/**
 * ボスの 宇宙ネコ（スーパーレア）を なかまに する 条件（2026-12-22）。きまりは この 1か所（画面は components/learn/ExchangePanel.tsx・試験 scripts/rareUnlockTest.ts）。
 *
 * 章の クリア ＋ せいあつした 区画の 数 ＋ 💠。
 *  ・区画の 数は **先生が 閉じた 単元の ぶん 上限を へらす**（ひらける 区画の 数 `available`。章の 条件＝learn/chapterMastery.ts の regionsNeededFor と おなじ 考え）
 *  ・区画が 読めない（名乗っていて 範囲・状態が まだ 読めていない＝`available: null`）ときは **買えない**
 *  ・**もう 持っている ネコは 取りあげない**（permanentUnlocks は そのまま・条件は 見ない）
 *  ・デモ（紹介用）は いままで どおり（💠1500・章と 区画の 条件なし）
 */
import { CHARACTERS, CHARACTER_BY_ID } from '../data/characters';

export interface RareRule {
  /** 系統の id */
  id: string;
  /** クリアが 要る 章 */
  chapterId: string;
  chapterNo: number;
  /** せいあつ（主を たおして 旗）が 要る 区画の 数 */
  flags: number;
  /** 💠 */
  cost: number;
}

export const RARE_RULES: readonly RareRule[] = [
  { id: 'boss_artillery', chapterId: 'ch4', chapterNo: 4, flags: 2, cost: 3000 },
  { id: 'boss_titan', chapterId: 'ch6', chapterNo: 6, flags: 4, cost: 6000 },
  { id: 'boss_overlord', chapterId: 'ch8', chapterNo: 8, flags: 7, cost: 12000 },
];
export const RARE_RULE_BY_ID: Record<string, RareRule> = Object.fromEntries(RARE_RULES.map((r) => [r.id, r]));
/** デモの 値段（いままで どおり） */
export const DEMO_RARE_COST = 1500;

/** 要る 区画の 数（ひらける 区画の 数で 上限を かける） */
export const flagsNeededFor = (rule: RareRule, available: number): number => Math.min(rule.flags, Math.max(0, available));

export interface RareInput {
  owned: boolean;
  demo: boolean;
  clearedChapters: readonly string[];
  /** せいあつした 区画の 数（territory の 旗） */
  flags: number;
  /** ひらける（先生が 閉じていない）区画の 数。読めていない ときは null */
  available: number | null;
  credits: number;
}
export interface RareCondition {
  key: 'chapter' | 'region' | 'credit';
  ok: boolean;
  /** 条件の 名前（子どもの 言葉） */
  label: string;
  /** いまの ようす（「1/2」「あと 500」など） */
  now: string;
}
export interface RareStatus {
  owned: boolean;
  cost: number;
  conditions: RareCondition[];
  /** 条件を ぜんぶ 満たしていて、まだ 持っていない */
  canBuy: boolean;
}

export function rareStatus(rule: RareRule, inp: RareInput): RareStatus {
  const cost = inp.demo ? DEMO_RARE_COST : rule.cost;
  if (inp.owned) return { owned: true, cost, conditions: [], canBuy: false };
  const conditions: RareCondition[] = [];
  if (!inp.demo) {
    const cleared = inp.clearedChapters.includes(rule.chapterId);
    conditions.push({ key: 'chapter', ok: cleared, label: `第${rule.chapterNo}章を クリア`, now: cleared ? '' : 'まだ' });
    if (inp.available === null) {
      conditions.push({ key: 'region', ok: false, label: `区画を ${rule.flags}こ せいあつ`, now: 'つうしんが うまく いかないよ' });
    } else {
      const need = flagsNeededFor(rule, inp.available);
      const ok = inp.flags >= need;
      conditions.push({ key: 'region', ok, label: `区画を ${need}こ せいあつ`, now: ok ? '' : `いま ${inp.flags}こ・あと ${need - inp.flags}こ` });
    }
  }
  const short = Math.max(0, cost - Math.floor(inp.credits));
  conditions.push({ key: 'credit', ok: short === 0, label: `💠 ${cost}`, now: short === 0 ? '' : `あと ${short}` });
  return { owned: false, cost, conditions, canBuy: conditions.every((c) => c.ok) };
}

/** 図鑑・ネコ軍団の「どうやって なかまに なる？」の 1行 */
export function rareHowTo(familyId: string): string | null {
  const r = RARE_RULE_BY_ID[familyId];
  return r ? `「なかまを よぶ」：第${r.chapterNo}章クリア＋区画 ${r.flags}こ せいあつ＋💠${r.cost}` : null;
}

// ── めずらしさ ─────────────────────────────────────────────────────

export type Rarity = 'common' | 'rare' | 'super' | 'legend';
export const RARITY_LABEL: Record<Rarity, string> = { common: 'ふつう', rare: 'レア', super: 'スーパーレア', legend: 'でんせつ' };
/** ふつう＝はじめから いる系統／レア＝兵舎で ひらく系統／スーパーレア＝ボス（でんせつは 伝説の 宇宙ネコ＝legends/） */
export function rarityOfFamily(familyId: string): Rarity {
  if (RARE_RULE_BY_ID[familyId] || familyId.startsWith('boss')) return 'super';
  return CHARACTER_BY_ID[familyId]?.isStarter ? 'common' : 'rare';
}
export const SUPER_RARE_IDS: readonly string[] = CHARACTERS.filter((c) => rarityOfFamily(c.id) === 'super').map((c) => c.id);
