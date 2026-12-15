/**
 * 区画の 戦いの 組み立て（2026-12-14。docs/REBUILD_SPEC.md §10）。週がわりの遠征（expedition/expedition.ts）・なかまの基地（friend/friendAttack.ts）と
 * 同じ作り方：**試合の前に 入力（戦場・敵・難易度）を つくるだけ**。sim（catwars/sim/）には 手を入れない＝決定性は そのまま。
 *
 * - 戦場：その区画に 決めた 章（第2〜8章）の マップ。敵の基地は その章の まま。
 * - 敵の強さ：遠征と同じく 手持ち（上位5系統の平均レベル）に 合わせる（その章の ふつう を Lv1 まで下げ、脅威レベルのしくみ・基準 Lv1）。
 *   手持ちが その章の めやすより 育っていないときは 出現と 砲台を 少し ゆるめる（遠征と同じ BEHIND_*）。上限・下限は 遠征と 同じ。
 * - 区画の 戦い：ボス無し。週の敵 1種が まざる。問題は **その区画の 単元だけ**（quizSubtopics＝[区画の key]）。
 * - 区画の 主：ボスが 1体 わりこむ（シールドつき＝ふくしゅうカードで わる）。主の 戦いは 敵の 出現が 少し 速く 砲台が 少し 強い（BOSS_*）。
 * - 数（REGION_*・BOSS_*・CHAPTER_EASE）は scripts/territoryTest.ts の BALANCE=1 で 決めた（区画の 戦い ふつう 88%・主 63%・とかない 0%。RUNS=4・Lv1/6/12/24/40/60・2026-12-14）。
 */
import {
  CAMPAIGN, tierDifficulty, chapterBaseLevel, withThreat, type CampaignChapter, type ChapterDifficulty,
} from '../data/campaign';
import { BATTLE_MAP_BY_ID } from '../data/battleMaps';
import { levelMult } from '../data/characters';
import type { BattleMap } from '../types';
import {
  EXPEDITION_BASE_LEVEL, EXPEDITION_START_ENERGY, BEHIND_SPAWN_CUT, BEHIND_DEFENSE_CUT,
  behindRatioOf, expeditionEnemyLevel, expeditionThreatMult,
} from '../expedition/expedition';
import { REGION_BY_KEY, regionUnitName, type RegionDef } from './regions';
import { WINS_FOR_BOSS } from './core';

/** 区画の 戦い：砲台・電撃トラップの こうげきに かける（1.0＝遠征と おなじ） */
export const REGION_DEFENSE = 1.0;
/** 区画の 戦い：敵の 出る はやさに かける */
export const REGION_SPAWN = 1.25;
/** 区画の 戦い：敵の 兵の HP・こうげきに かける（段階5で 1.36 → 1.5。「ふつう」90% → 84%。docs/REBUILD_SPEC.md §10・§14） */
export const REGION_POWER = 1.5;
/** 主：何体めの 増援のところで 主が わりこむか */
export const BOSS_AT = 8;
/** 主の シールドの まいすう（ふくしゅうカードを といて わる） */
export const BOSS_SHIELD = 2;
/** 主の 戦い：砲台・電撃トラップの こうげきに かける */
export const BOSS_DEFENSE = 1.0;
/** 主の 戦い：敵の 出る はやさに かける */
export const BOSS_SPAWN = 1.12;
/** 主の 戦い：敵の 兵（主を ふくむ）の HP・こうげきに かける */
export const BOSS_POWER = 1.52;

/** 第7・8章の 戦場は 守りが 厚いので 兵の 強さを 少し ゆるめる（想定プレイヤーで 測って 決めた） */
export const CHAPTER_EASE: Record<number, number> = { 7: 0.92, 8: 0.87 };

export const chapterOfRegion = (r: RegionDef): CampaignChapter => CAMPAIGN.find((c) => c.no === r.chapterNo) ?? CAMPAIGN[1];

export interface TerritorySetup {
  region: RegionDef;
  boss: boolean;
  /** 戦闘の画面に わたす 章（文だけ 区画用。id・no・地図・ごほうびは その章の まま） */
  chapter: CampaignChapter;
  map: BattleMap;
  difficulty: ChapterDifficulty;
  /** 出す 問題の 単元（その区画だけ） */
  quizUnits: string[];
  /** 画面に出す「てき Lv.n」 */
  enemyLevel: number;
}

/** 難易度（手持ちの 平均レベルに 合わせる）。画面（CatWars.tsx）・想定プレイヤー（scripts/botSim.ts）が 同じものを使う */
export function territoryDifficulty(r: RegionDef, boss: boolean, avgLevel: number): ChapterDifficulty {
  const ch = chapterOfRegion(r);
  const d = tierDifficulty(ch, 'normal');
  const k = levelMult(EXPEDITION_BASE_LEVEL) / levelMult(chapterBaseLevel(ch, 'normal'));
  const pool = d.unitPool.includes(r.extra) ? d.unitPool : [...d.unitPool, r.extra];
  const power = (boss ? BOSS_POWER : REGION_POWER) * (CHAPTER_EASE[r.chapterNo] ?? 1);
  const defense = boss ? BOSS_DEFENSE : REGION_DEFENSE;
  const spawn = boss ? BOSS_SPAWN : REGION_SPAWN;
  const base: ChapterDifficulty = {
    ...d,
    enemyHpMult: d.enemyHpMult * k * power, enemyDamageMult: d.enemyDamageMult * k * power,
    defenseHpMult: d.defenseHpMult * k, defenseDamageMult: d.defenseDamageMult * k * defense,
    enemySpawnRatePerSec: d.enemySpawnRatePerSec * spawn,
    unitPool: pool,
    startEnergy: EXPEDITION_START_ENERGY,
    bossAtSpawnCount: boss ? BOSS_AT : undefined,
    bossShield: boss ? BOSS_SHIELD : 0,
  };
  const out = withThreat(base, expeditionThreatMult(avgLevel));
  const b = behindRatioOf(ch, avgLevel);
  if (b <= 0) return out;
  return {
    ...out,
    enemySpawnRatePerSec: out.enemySpawnRatePerSec * (1 - BEHIND_SPAWN_CUT * b),
    defenseDamageMult: out.defenseDamageMult * (1 - BEHIND_DEFENSE_CUT * b),
  };
}

/** 戦闘の画面に わたす 章（文だけ 区画用） */
export function territoryChapter(r: RegionDef, boss: boolean): CampaignChapter {
  const ch = chapterOfRegion(r);
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const unit = regionUnitName(r.key);
  return {
    ...ch,
    title: boss ? `${r.name}の 主 ${r.boss}` : `${r.name}の たたかい`,
    enemyName: boss ? r.boss : `${r.name}の しゅびたい`,
    enemyTitle: boss ? `${r.name}を まもる 区画の 主` : `${r.name}を まもる ロボ`,
    background: boss
      ? `${r.name}の 主、${r.boss}が たちはだかる。シールドは「ふくしゅうカード」を といて わろう。たおせば この 区画に 制圧の 旗が たつ！`
      : `${r.name}は「${unit}」の 区画。ここで 出る 問題は ぜんぶ「${unit}」だよ。${WINS_FOR_BOSS}回 勝つと 区画の 主に ちょうせん できる。`,
    briefing: `${r.name}で 戦おう。出る 問題は「${unit}」だけ。（戦場：第${ch.no}章の ${map?.name ?? ''}）`,
    hint: ch.hint,
    victoryLine: boss ? `${r.boss}を たおした！ ${r.name}に 制圧の 旗が たったよ。` : `${r.name}の 守りを ぬけた！ あと すこしで 主に 会えるよ。`,
    defeatLine: boss ? `${r.boss}は つよかった。シールドを わるのを わすれずに もう一回！` : 'まもりが かたかった。ネコの くみあわせを かえて もう一回！',
  };
}

export function territorySetup(key: string, boss: boolean, avgLevel: number): TerritorySetup | null {
  const r = REGION_BY_KEY[key];
  if (!r) return null;
  const ch = chapterOfRegion(r);
  return {
    region: r, boss, chapter: territoryChapter(r, boss), map: BATTLE_MAP_BY_ID[ch.mapId],
    difficulty: territoryDifficulty(r, boss, avgLevel), quizUnits: [r.key], enemyLevel: expeditionEnemyLevel(avgLevel),
  };
}
