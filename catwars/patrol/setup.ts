/**
 * パトロールの 戦いの 組み立て（2026-12-15 段階5。docs/REBUILD_SPEC.md §14）。区画の 戦い（territory/setup.ts）の 小さい版：
 * **試合の前に 入力（戦場・敵の 基地・難易度）を つくるだけ**。sim（catwars/sim/）は さわらない＝決定性は そのまま。
 *
 * - 戦場：まわる 単元の うち いちばん はじめの 単元の 区画の 章の マップ。敵の 強さは 区画の 戦いと 同じく 手持ち（上位5系統の 平均レベル）に 合わせる。
 * - 小さい 敵の 波：出る はやさを 半分ほどに（PATROL_SPAWN）。兵の 強さは 区画の 戦いと おなじ（PATROL_POWER＝1.0。弱くすると 高いレベルで「とかない」が 勝つ）、敵の 基地は かべ・電撃を のぞき 砲台も のぞく（PATROL_CANNONS＝0。patrolEnemyBase）。
 * - 問題は 問題カード 3まい（PATROL_CARDS）。まわる 項目の 問題だけ（focus）。はじめの ⚡ は 区画の 戦いと おなじ（PATROL_START_ENERGY）。
 * - 数は scripts/patrolTest.ts の BALANCE=1 で 決めた（「ふつう」75〜90%・「とかない」0%。RUNS=6・Lv 1/6/12/24/40/60）。
 */
import type { CampaignChapter, ChapterDifficulty } from '../data/campaign';
import { BuildingType, type BattleMap } from '../types';
import { regionUnitName } from '../territory/regions';
import { territorySetup, territoryChapter, territoryDifficulty, type TerritorySetup } from '../territory/setup';
import { REGION_BY_KEY } from '../territory/regions';
import { PATROL_CARDS, patrolKey, type PatrolPlan } from './core';

/** 兵の HP・こうげきに かける（1.0＝区画の 戦いと おなじ 強さ。波の 大きさは 出る はやさ PATROL_SPAWN で 小さくする） */
export const PATROL_POWER = 1.0;
/** 敵の 出る はやさに かける */
export const PATROL_SPAWN = 0.45;
/** はじめの ⚡（遠征・区画と おなじ 30。多くすると「とかない」でも 勝てて しまう） */
export const PATROL_START_ENERGY = 30;
/** 第7・8章の 戦場は 守りが 厚くて 低い レベルでは 勝てないので 兵の 強さを さらに ゆるめる（区画の 戦いの CHAPTER_EASE に かさねる） */
export const PATROL_CHAPTER_EASE: Record<number, number> = { 7: 0.85, 8: 0.65 };

/** 敵の 基地に のこす 砲台の 数（0＝ぜんぶ のぞく） */
export const PATROL_CANNONS = 0;

/** 敵の 基地（かべ・電撃を のぞく・砲台は 1つだけ）。コア・出てくる 施設・発電所は そのまま */
export function patrolEnemyBase(base: BattleMap['enemyBase']): BattleMap['enemyBase'] {
  let cannons = 0;
  return base.filter((b) => {
    if (b.type === BuildingType.WALL || b.type === BuildingType.HIDDEN_TESLA) return false;
    if (b.type === BuildingType.CANNON) { cannons += 1; return cannons <= PATROL_CANNONS; }
    return true;
  });
}

/** 難易度（手持ちの 平均レベルに 合わせる）。画面（CatWars.tsx）・想定プレイヤー（scripts/botSim.ts）が 同じものを つかう */
export function patrolDifficulty(regionKey: string, avgLevel: number): ChapterDifficulty {
  const base = territoryDifficulty(REGION_BY_KEY[regionKey], false, avgLevel);
  const power = PATROL_POWER * (PATROL_CHAPTER_EASE[REGION_BY_KEY[regionKey].chapterNo] ?? 1);
  return {
    ...base,
    enemyHpMult: base.enemyHpMult * power, enemyDamageMult: base.enemyDamageMult * power,
    enemySpawnRatePerSec: base.enemySpawnRatePerSec * PATROL_SPAWN,
    startEnergy: PATROL_START_ENERGY,
    bossAtSpawnCount: undefined, bossShield: 0,
  };
}

/** 戦闘の画面に わたす 章（文だけ パトロール用。id・no・地図・ごほうびは その章の まま） */
export function patrolChapter(plan: PatrolPlan): CampaignChapter {
  const r = REGION_BY_KEY[plan.units[0]];
  const ch = territoryChapter(r, false);
  const names = plan.units.map(regionUnitName).join('・');
  const what = plan.source === 'due' ? 'わすれかけの 項目' : plan.source === 'review' ? 'まちがえた 項目' : 'ひらいている たんげん';
  return {
    ...ch,
    title: 'パトロール',
    enemyName: 'ロボの パトロールたい',
    enemyTitle: `${r.name}を まわる ロボ`,
    background: `${what}を 見まわる 小さな 戦い。出る 問題は 3もん（${names}）。まちがえずに とけて 勝つと、きょう 1回だけ ごほうびが もらえるよ。`,
    briefing: `パトロールに 出よう。問題カードは ${PATROL_CARDS}まいだけ。（戦場：${r.name}）`,
    victoryLine: 'パトロール かんりょう！ わすれかけを 思いだせたね。',
    defeatLine: 'パトロールは まだ むずかしかったね。ネコの くみあわせを かえて もう一回！',
  };
}

export interface PatrolSetup extends TerritorySetup {
  plan: PatrolPlan;
  /** 敵の 基地（小さくした もの） */
  enemyBase: BattleMap['enemyBase'];
  /** 問題カードの しぼりこみ（まわる 項目の 鍵。空なら 単元の 問題ぜんぶ） */
  focus: string[];
}

export function patrolSetup(plan: PatrolPlan, avgLevel: number): PatrolSetup | null {
  const key = plan.units[0];
  if (!key) return null;
  const su = territorySetup(key, false, avgLevel);
  if (!su) return null;
  return {
    ...su,
    chapter: patrolChapter(plan),
    difficulty: patrolDifficulty(key, avgLevel),
    quizUnits: [...plan.units],
    plan,
    enemyBase: patrolEnemyBase(su.map.enemyBase),
    focus: plan.items.map((x) => patrolKey(x.appId, x.skillId)),
  };
}
