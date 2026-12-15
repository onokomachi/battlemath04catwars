/**
 * 伝説の 撃退戦・試練の 組み立て（2026-12-15 段階4。docs/REBUILD_SPEC.md §13）。区画の 戦い（territory/setup.ts）と 同じ作り：
 * **試合の前に 入力（戦場・敵・難易度）を つくるだけ**。sim（catwars/sim/）は さわらない＝決定性は そのまま。
 *
 * - 戦場：その伝説の「field」の 区画の 章の マップ。敵の 強さは 区画の 戦いと 同じく 手持ち（上位5系統の 平均レベル）に 合わせる。
 * - 出す 問題：その伝説の 関係する 単元を まぜる（regions）。
 * - 撃退戦は 区画の 戦いより 少し 強く、試練は さらに 強い（REPEL_*・TRIAL_*）。伝説ごとの 作戦は STRATEGY（敵の 顔ぶれ・出る はやさ・ボスの シールド）。
 * - 数は scripts/legendsTest.ts の BALANCE=1 で 決めた（撃退 60〜80%・試練 45〜65%・「とかない」0%）。
 */
import type { CampaignChapter, ChapterDifficulty } from '../data/campaign';
import { BATTLE_MAP_BY_ID } from '../data/battleMaps';
import { expeditionEnemyLevel } from '../expedition/expedition';
import { REGION_BY_KEY } from '../territory/regions';
import { territoryDifficulty, territoryChapter, territorySetup, chapterOfRegion, type TerritorySetup } from '../territory/setup';
import { LEGEND_BY_ID, REPEL_WINS, type LegendDef, type LegendId } from './core';

/** 撃退戦：区画の 戦いの 敵の HP・こうげきに かける */
export const REPEL_POWER = 1.1;
/** 試練：区画の 戦いの 敵の HP・こうげきに かける */
export const TRIAL_POWER = 1.15;
/** 試練：敵の 出る はやさに かける */
export const TRIAL_SPAWN = 1.06;

/** 伝説ごとの 強さの 微調整（敵の HP・こうげきに かける。1.0＝そのまま。scripts/legendsTest.ts の BALANCE=1 で そろえた） */
export const LEGEND_TUNE: Record<LegendId, number> = { comet: 1.15, nova: 0.85, aurora: 1.2, luna: 1.0, galaxia: 1.08, blackhole: 1.0 };

type Plan = (d: ChapterDifficulty, trial: boolean) => ChapterDifficulty;

/** 伝説ごとの 作戦（敵の 顔ぶれ・出る はやさ・シールド。ChapterDifficulty だけを かえる） */
export const STRATEGY: Record<LegendId, Plan> = {
  // 飛ぶ敵が 多く 速い：飛行ドローンと かけぬけ兵
  comet: (d) => ({ ...d, unitPool: ['flyer', 'flyer', 'runner'], enemySpawnRatePerSec: d.enemySpawnRatePerSec * 0.85 }),
  // ボスの シールドが 多い：ボスが 出て シールド 3まい（試練は 4まい）。区画の 主（2まい）より 多い
  nova: (d, trial) => ({ ...d, bossAtSpawnCount: trial ? 8 : 10, bossShield: trial ? 4 : 3 }),
  // 回復役が 多い
  aurora: (d) => ({ ...d, unitPool: ['medic', 'medic', 'medic', 'grunt', 'shooter'] }),
  // 盾持ちが 多く 守りが かたい
  luna: (d) => ({ ...d, unitPool: ['guard', 'guard', 'guard', 'shooter', 'grunt'], defenseHpMult: d.defenseHpMult * 1.25 }),
  // おしよせる（弱い 敵が はやく 出る）。sim に 波の しくみは 無いので「出る はやさ」で あらわす
  galaxia: (d) => ({ ...d, enemySpawnRatePerSec: d.enemySpawnRatePerSec * 1.6, enemyHpMult: d.enemyHpMult * 0.75, enemyDamageMult: d.enemyDamageMult * 0.85 }),
  // 体力が とても 多い 大きな 敵（数は 少ない）
  blackhole: (d) => ({ ...d, unitPool: ['brute', 'brute', 'guard'], enemyHpMult: d.enemyHpMult * 1.9, enemySpawnRatePerSec: d.enemySpawnRatePerSec * 0.55 }),
};

/** 難易度（手持ちの 平均レベルに 合わせる）。画面（CatWars.tsx）・想定プレイヤー（scripts/botSim.ts）が 同じものを つかう */
export function legendDifficulty(def: LegendDef, trial: boolean, avgLevel: number): ChapterDifficulty {
  const region = REGION_BY_KEY[def.field];
  const base = territoryDifficulty(region, false, avgLevel);
  const power = (trial ? TRIAL_POWER : REPEL_POWER) * LEGEND_TUNE[def.id];
  const scaled: ChapterDifficulty = {
    ...base,
    enemyHpMult: base.enemyHpMult * power, enemyDamageMult: base.enemyDamageMult * power,
    enemySpawnRatePerSec: base.enemySpawnRatePerSec * (trial ? TRIAL_SPAWN : 1),
    // 区画の 戦いには ボスが いない（伝説の 作戦で 足す）
    bossAtSpawnCount: undefined, bossShield: 0,
  };
  return STRATEGY[def.id](scaled, trial);
}

/** 戦闘の画面に わたす 章（文だけ 伝説用。id・no・地図・ごほうびは その章の まま） */
export function legendChapter(def: LegendDef, trial: boolean): CampaignChapter {
  const ch = chapterOfRegion(REGION_BY_KEY[def.field]);
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  return {
    ...ch,
    title: trial ? `${def.name}の しれん` : `${def.name}を げきたい`,
    enemyName: def.name,
    enemyTitle: trial ? '伝説の しれん' : '伝説の 宇宙ネコ',
    background: trial
      ? `${def.name}が 仲間に なるか ためす しれんだ。${def.plan.desc} 勝てば 伝説の 仲間！`
      : `${def.name}の しもべが おそってくる。${def.plan.desc} ${REPEL_WINS}回 げきたいすると しれんに 挑めるよ。`,
    briefing: `${def.name}の ${trial ? 'しれん' : 'げきたい戦'}。出る 問題は 関係する たんげんを まぜて。（戦場：第${ch.no}章の ${map?.name ?? ''}）`,
    hint: def.plan.hint,
    victoryLine: trial ? `${def.name}が 仲間に なったよ！` : `${def.name}の しもべを げきたいした！`,
    defeatLine: `${def.name}の 作戦は むずかしい。「${def.plan.title}」を ふまえて 組みあわせを かえて もう一回！`,
  };
}

export interface LegendSetup extends TerritorySetup {
  legend: LegendDef;
  trial: boolean;
}
export function legendSetup(id: LegendId, trial: boolean, avgLevel: number): LegendSetup | null {
  const def = LEGEND_BY_ID[id];
  if (!def) return null;
  const region = REGION_BY_KEY[def.field];
  const ch = chapterOfRegion(region);
  return {
    region, boss: false, chapter: legendChapter(def, trial), map: BATTLE_MAP_BY_ID[ch.mapId],
    difficulty: legendDifficulty(def, trial, avgLevel), quizUnits: [...def.regions], enemyLevel: expeditionEnemyLevel(avgLevel),
    legend: def, trial,
  };
}

/** 月の ちずの 出撃（区画の 戦い・主・伝説の 撃退戦・試練） */
export interface TerritoryPick { key: string; boss: boolean; legend?: { id: LegendId; trial: boolean } }
export type PickSetup = TerritorySetup & { legend?: LegendDef; trial?: boolean };
/** どの 出撃でも 同じ 呼びかたで 組み立てる（CatWars.tsx の 4か所が これを つかう） */
export function pickSetup(p: TerritoryPick, avgLevel: number): PickSetup | null {
  if (p.legend) return legendSetup(p.legend.id, p.legend.trial, avgLevel);
  return territorySetup(p.key, p.boss, avgLevel);
}
export const pickChapter = (p: TerritoryPick): CampaignChapter =>
  p.legend ? legendChapter(LEGEND_BY_ID[p.legend.id], p.legend.trial) : territoryChapter(REGION_BY_KEY[p.key], p.boss);
