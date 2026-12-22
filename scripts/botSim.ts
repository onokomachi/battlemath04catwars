/**
 * バランス計測・レート探索で共通に使う「AIプレイヤー」と「章ごとの想定装備」。
 *
 * balanceTest.ts（計測）と tuneRates.ts（探索）が別々にボットを持っていると、
 * 探索した値を反映しても計測結果が合わない、という事故が起きる。
 * ここに1つだけ置いて両方から使う。
 */
import { SimRunner, CommandProvider } from '../catwars/sim/runner';
import { deployAnchors, inDeployReach, isBlockedCell, rankUpCost } from '../catwars/sim/simulate';
import { buildSimConfig, ResolvedBuffs } from '../catwars/sim/setup';
import { SimCommand, TICK_MS, TICKS_PER_SEC } from '../catwars/sim/types';
import {
  CAMPAIGN, ChapterDifficulty, withStagePressure, QUIZ_BASE_REWARD, ChapterTier, tierDifficulty, withThreat, threatMultFor, chapterBaseLevel, cardLimitFor,
} from '../catwars/data/campaign';
import { unlockedSkillIds } from '../catwars/data/skills';
import { BATTLE_MAP_BY_ID, tierEnemyBase } from '../catwars/data/battleMaps';
import { facilityMult } from '../catwars/data/facilities';
import { BuildingType } from '../catwars/types';
import { BUILDING_STATS } from '../catwars/constants';
import { DetRNG } from '../catwars/sim/rng';
import { stageFxForChapter, stageFxForRegionBoss, type FxDef } from '../catwars/data/gimmicks';
import { fxAreaContains } from '../catwars/sim/stageFx';
import { isFlying } from '../catwars/utils/combatRules';

/**
 * プレイヤーの上手さ。
 *
 * 戦闘のエナジーは自動ではたまらず、問題を解いて手に入れる。解いている間は戦闘が止まるので、
 * 「何秒に1問」ではなく **「ネコを出したいのにエナジーが足りないとき、解く」** で模す。
 * 上手さは 正答率（まちがえると その問題のエナジーは無し）・根気（1戦で何問まで解くか）・編成の適切さ で表す。
 */
export interface Skill {
  label: string;
  /** 一度もまちがえずに解ける割合 */
  accuracy: number;
  /** 1戦で解く問題の上限（根気）。0 なら「解かない子」 */
  maxProblems: number;
  /** タンクを混ぜる確率（役割理解の指標） */
  tankRatio: number;
  /**
   * 次の一手までの秒数（戦場を見る → 決める → 出す）。機械の速さで出しつづけると、どの章も楽勝に見えてしまう。
   * 8〜10歳の選択反応は大人より遅い（campaign.ts 冒頭の Kail 1991）。問題を解く時間は入れない（その間は戦闘が止まる）。
   * 操作の速さは 算数の力ではないので、3段の差は小さくしてある（2026-11-15 CW-4b：2.0／3.0／4.5 → 2.5／3.5／4.0）。
   */
  actionIntervalSec: number;
  /**
   * 「べつの もんだい」を おしつづける（2026-12-09）。問題を 解かない子が ⚡ を 稼ぐ道は 無いことを たしかめるための 想定：
   * ネコを出す ⚡ が たりないとき、解くかわりに 押す（1回目は敵1体・2回目から2体のペナルティ）。
   */
  swapSpam?: boolean;
  /**
   * 遊びかた（2026-12-17。ステージの しかけ・ボスの スキルの 試験）。
   * brute＝ゴリ押し：いちばん強い 1系統だけを 数で ならべる（相手も しかけも 見ない・よけない・指示を 出さない）。
   * smart＝相性：敵と しかけを 見て 系統を えらぶ・予告の わくを よける・ばらけて ならべる・指示（MOVE_TO）を 出す。
   * 無し＝これまでの 想定プレイヤー（敵の 種類で すこし 混ぜるだけ）。
   */
  style?: 'brute' | 'smart';
  /** brute の 系統 */
  family?: string;
  /** smart：予告に 気づいて よける 確率（子どもは 見のがす ことも ある） */
  reactRate?: number;
  /** smart：予告を 見てから 動かしはじめるまでの 時間（最短・ばらつき。秒） */
  reactMinSec?: number;
  reactSpreadSec?: number;
  /** smart：相性を わすれて いつもの えらびかたに なる 割合（子どもは いつも 完ぺきでは ない） */
  sloppy?: number;
  /** 強化（BUY_RANK）：はじめに family を この 回数 つづけて 買う（足りなければ 問題を 解いて ためる。2026-12-22） */
  rankFirst?: number;
  /** 強化：⚡が あまった とき（つぎの 値段＋RANK_RESERVE いじょう、または どれも 出せない とき）に いちばん 出している 系統を 買う */
  rankSpare?: boolean;
}
/** rankSpare：強化の あとも これだけは のこす（つぎの ネコの ぶん） */
export const RANK_RESERVE = 100;

/**
 * 3段階で挟んで評価する。設計の目標勝率（章1〜2で85%など）は実在の子ども向けの数字なので、
 * 「にがて」がおおよそ目標に届いているかを合格条件にする。
 * 「とかない」は、問題を1問も解かない子。**どの章でも勝てないこと**を毎回確かめる（解かずに勝てる作りに戻さない）。
 */
export const SKILL_LEVELS: Skill[] = [
  { label: 'じょうず', accuracy: 0.92, maxProblems: 30, tankRatio: 0.35, actionIntervalSec: 2.5 },
  { label: 'ふつう',   accuracy: 0.78, maxProblems: 30, tankRatio: 0.25, actionIntervalSec: 3.5 },
  { label: 'にがて',   accuracy: 0.58, maxProblems: 30, tankRatio: 0.10, actionIntervalSec: 4.0 },
];
export const NO_SOLVE_SKILL: Skill = { label: 'とかない', accuracy: 0, maxProblems: 0, tankRatio: 0.25, actionIntervalSec: 3.5, swapSpam: true };

/** ゴリ押し：ふつうと 同じ 正答率・速さで、1系統だけを ならべる（系統は 試験が 5つとも 測って いちばん 勝つ ものを 報告する） */
export const BRUTE_SKILL: Skill = { label: 'ゴリ押し', accuracy: 0.78, maxProblems: 30, tankRatio: 0, actionIntervalSec: 3.5, style: 'brute', family: 'barbarian' };
/** 相性：ふつうと 同じ 正答率・速さで、相手と しかけに 合わせる */
export const SMART_SKILL: Skill = { label: '相性', accuracy: 0.78, maxProblems: 30, tankRatio: 0.25, actionIntervalSec: 3.5, style: 'smart', reactRate: 0.85, reactMinSec: 0.9, reactSpreadSec: 1.3, sloppy: 0.25 };

/** 強化を 使う 想定（2026-12-22）：遠距離だけを 出して、はじめに 2回 強化する（いちばん 安い ネコを 強くする ゴリ押し） */
export const BRUTE_RANK_SKILL: Skill = { ...BRUTE_SKILL, label: '遠距離＋強化2', family: 'archer', rankFirst: 2 };
/** 強化を 使う 想定：相性を 見る子が 余った ⚡ で 強化する */
export const SMART_RANK_SKILL: Skill = { ...SMART_SKILL, label: '相性＋強化', rankSpare: true };

export const NORMAL_SKILL: Skill = SKILL_LEVELS[1];
export const WEAK_SKILL: Skill = SKILL_LEVELS[2];

// ── 章ごとの「そこに着いた子が普通に持っているもの」（2026-11-15 CW-4a で作りなおした）────────────
//
// 手持ちのレベル＝その章・その段の めやす（chapterBaseLevel）。レベルは levelMult で少しずつ強くなる。
// 施設：持ちつづける形（data/facilities.ts）。戦闘に出せるのは その日に動かせる数まで（2 + まちがえずに解いた数÷5）。
//   1日に数戦して 10問ほど まちがえずに解いた子を想定し、コアのほか 4つまで（BASE_MID）。
//   施設のレベルは scripts/progressionSim.ts の進み方から（エンジョイ勢が4週間で Lv4・トップ層は げきむず のころ Lv7〜9）。
// バフ：デイリー配布なので日によってブレる。ここでは控えめに見積もる（Lomas et al. 2013 の「易しめが最適」）。
// 出撃の5枠：近接・遠距離・タンク・爆発・魔法（空中・盾持ちに とどく 遠距離・魔法を ふくむ。章の画面で すすめている形）。

export interface Loadout {
  /** 系統ID → レベル */
  levels: Record<string, number>;
  buffs: ResolvedBuffs;
  /** mult＝施設のレベルの倍率 */
  buildings: { type: BuildingType; x: number; y: number; mult?: number }[];
  /** 出撃の5枠（この外の系統は出せない） */
  formation: string[];
  /** 系統ID → 開いているスキル（無ければ スキルなし） */
  skills?: Record<string, string[]>;
}

/**
 * レベル level に届くのに要る かけら（上限＝20＋5×かけら なので ceil((level−20)/5)。0〜8）。
 * その かけらで開く スキルを 想定プレイヤーに持たせる（2026-11-15 CW-4b）。
 */
export function shardsForLevel(level: number): number {
  return Math.max(0, Math.min(8, Math.ceil((level - 20) / 5)));
}
export function skillsForLevel(level: number): Record<string, string[]> {
  const sh = shardsForLevel(level);
  return Object.fromEntries(ALL_FAMILIES.map(id => [id, unlockedSkillIds(id, sh)]));
}

const CORE_ONLY = [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }];
const BASE_SMALL = [
  ...CORE_ONLY,
  { type: BuildingType.CANNON, x: 2, y: 5 },
];
const BASE_MID = [
  ...CORE_ONLY,
  { type: BuildingType.CANNON, x: 2, y: 5 },
  { type: BuildingType.CANNON, x: 2, y: 9 },
  { type: BuildingType.WALL, x: 3, y: 6 },
  { type: BuildingType.WALL, x: 3, y: 8 },
];

/** 想定の出撃の5枠（ボットが使う系統。ほかの系統は5枠の外なので出せない） */
export const BOT_FORMATION = ['barbarian', 'archer', 'giant', 'bomber', 'magic'];

const ALL_FAMILIES = ['barbarian', 'archer', 'giant', 'bomber', 'magic', 'speed', 'flying', 'healer'];

/**
 * 前に おく キャンプ（2026-12-09）。ネコを出せる場所は コアと キャンプの まわりだけ（sim/simulate.ts の inDeployReach）なので、
 * 想定プレイヤーは キャンプを 自陣ゾーンの 前（右）に おく＝前線に ネコを 出したい 子の 基本の 形。
 * 地形（水・岩・沼・溶岩）に かさならない 2×2 を、前から 順に さがす（毎回 同じ結果）。
 */
function forwardCamp(chNo: number, taken: { type: BuildingType; x: number; y: number }[]): { type: BuildingType; x: number; y: number } | null {
  const ch = CAMPAIGN[Math.max(0, Math.min(CAMPAIGN.length - 1, chNo - 1))];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  if (!map) return null;
  const z = map.playerDeployZone;
  const bad = new Set(map.terrain.filter(t => t.type !== 'GRASS').map(t => `${t.x},${t.y}`));
  for (const b of taken) { const st = BUILDING_STATS[b.type]; for (let dx = -1; dx <= st.width; dx++) for (let dy = -1; dy <= st.height; dy++) bad.add(`${b.x + dx},${b.y + dy}`); }
  for (let x = z.xMax - 1; x >= 3; x--) for (const y of [7, 5, 9, 3, 11, 1, 13]) {
    if ([0, 1].some(dx => [0, 1].some(dy => bad.has(`${x + dx},${y + dy}`)))) continue;
    return { type: BuildingType.ARMY_CAMP, x, y };
  }
  return null;
}

/** 章・段ごとの 施設のレベル（progressionSim の進み方から） */
function facilityLevelFor(chNo: number, tier: ChapterTier): number {
  if (tier === 'hard') return 5;
  if (tier === 'extreme') return 7;
  return 1 + Math.floor((chNo - 1) / 2);
}

/**
 * 手持ちのレベルが level の子の想定装備（章・段で 施設とバフを決める）。
 * 章ごとの想定装備も、脅威レベルの試験（めやす＋20）も、これ1つで作る。
 */
export function loadoutForLevel(level: number, chNo = 8, tier: ChapterTier = 'normal'): Loadout {
  const lv = Math.max(1, Math.round(level));
  const buffs: Record<string, number> =
    tier !== 'normal' || chNo >= 8 ? { POWER_BOOST: 15, GENIUS_COMMANDER: 10 }
    : chNo >= 7 ? { POWER_BOOST: 15 }
    : chNo >= 6 ? { POWER_BOOST: 10 }
    : {};
  const base0 = tier !== 'normal' || chNo >= 5 ? BASE_MID : chNo >= 3 ? BASE_SMALL : CORE_ONLY;
  // 施設を 持つ章から キャンプも 前に おく（キャンプは コアのほか の 数に 入らない 1つとして 足す）
  const camp = base0 === CORE_ONLY ? null : forwardCamp(chNo, base0);
  const base = camp ? [...base0, camp] : base0;
  const fl = facilityLevelFor(chNo, tier);
  return {
    levels: Object.fromEntries(ALL_FAMILIES.map(id => [id, lv])),
    buffs: { values: buffs },
    buildings: base.map(b => ({ ...b, mult: facilityMult(b.type, fl) })),
    formation: BOT_FORMATION,
    skills: skillsForLevel(lv),
  };
}

/** その章・その段に着いた子の想定装備（手持ち＝めやすのレベル＋plus） */
export function loadoutForChapter(chapterIndex: number, tier: ChapterTier = 'normal', plus = 0): Loadout {
  const ch = CAMPAIGN[chapterIndex];
  return loadoutForLevel(chapterBaseLevel(ch, tier) + plus, ch.no, tier);
}

/** 何も育てていない最悪ケース（ここでも詰まないかの下限チェック用） */
export const BARE_LOADOUT: Loadout = {
  levels: {}, buffs: { values: {} }, buildings: CORE_ONLY, formation: BOT_FORMATION,
};

/** 相性プレイヤーの 系統の 重み（敵の 種類と しかけの counter から）。5枠は 重みの 大きい 順 */
export function smartWeights(fx: FxDef[], pool: string[]): Record<string, number> {
  const w: Record<string, number> = { barbarian: 2.5, archer: 3.5, giant: 1.5, bomber: 1, magic: 2, flying: 0, healer: 0 };
  // 2だんめ（ボスの 変身）の スキルは はじまるまで 知らない＝出撃の えらびには つかわない
  for (const d of fx.filter(x => !x.phase2)) for (const c of d.counter ?? []) if (c in w) w[c] += 1.5;
  if (pool.includes('guard')) w.magic += 2;
  if (pool.includes('flyer')) { w.archer += 1.5; w.magic += 1; w.flying += 1; }
  if (pool.includes('medic')) w.archer += 1;
  return w;
}
export function smartFormation(fx: FxDef[], pool: string[]): string[] {
  const w = smartWeights(fx, pool);
  return Object.keys(w).sort((a, b) => w[b] - w[a] || a.localeCompare(b)).slice(0, 5);
}

/**
 * AIプレイヤー。
 * ・出せるものがあれば自陣ゾーンの前線寄りに出す（安いものを主軸に、たまにタンク）
 * ・エナジーが足りないときは、問題を解いて手に入れる（正答率と根気は Skill）
 * ・役割を理解したプレイヤーを模し、攻城(クラッカーにゃん)・盾(ガードにゃん)を混ぜる
 */
export class BotPlayer implements CommandProvider {
  private rng: DetRNG;
  private queued: SimCommand[] = [];
  private streak = 0;
  private nextActionTick = 0;
  /** 「べつの もんだい」を おした回数（swapSpam のとき） */
  swaps = 0;
  /** 解いた問題の数・うち まちがえずに解けた数 */
  problems = 0;
  corrects = 0;
  /** 引いた 問題カード（シールドの カードは数えない） */
  cards = 0;
  /** 1戦で引ける カードの まいすう（げきむず は cardLimit、ほかは 根気＝maxProblems） */
  private cardCap: number;

  /** 強化を 買った 回数・系統ごとの 出した 数（rankFirst・rankSpare） */
  ranksBought = 0;
  private deployCount: Record<string, number> = {};
  /** 相性：もう 見て 動いた 予告（「しかけの id#回」） */
  private reacted = new Set<string>();
  private reactAt = new Map<string, number>();
  /** 相性：よけて ついた 場所で とまって まっている 兵（id → この tick まで） */
  private holds = new Map<string, number>();
  /** 敵の 種類（unitPool） */
  private pool: string[];

  constructor(private runner: SimRunner, private skill: Skill, seed: number, private tiered = false, cardLimit: number | null = null, pool: string[] = []) {
    this.pool = pool;
    this.rng = new DetRNG(seed);
    this.cardCap = cardLimit == null ? skill.maxProblems : Math.min(skill.maxProblems, cardLimit);
  }

  think(): void {
    const st = this.runner.state;
    const cfg = this.runner.cfg;
    const p = st.players.P1;

    const zone = this.runner.statics.deployZones.P1;
    if (!zone) return;
    // 相性：予告を 見て よける（人の 速さで：予告から 0.6びょう あとに 決める）
    if (this.skill.style === 'smart') this.react();
    // 人の速さでしか動かない
    if (st.tick < this.nextActionTick) return;
    // ボスにシールドがあるときは、復習の問題を解いて わる（まちがえたら われない。1手ぶんの時間を使う）
    if (st.entities.some(e => e.team === 'DEFENDER' && (e.shield ?? 0) > 0) && this.problems < this.skill.maxProblems) {
      this.problems++;
      if (this.rng.next() < this.skill.accuracy) {
        this.corrects++; this.streak++;
        this.queued.push({ type: 'BREAK_SHIELD', player: 'P1' });
      } else this.streak = 0;
      this.nextActionTick = st.tick + Math.round(this.skill.actionIntervalSec * TICKS_PER_SEC);
      return;
    }
    const roll = this.rng.next();
    // むずかしい・げきむず では、新しい敵に合わせて 魔法（盾持ちに強い）・遠距離（空中にとどく）を混ぜる。
    // 役割が分かっている子ほど（tankRatio を目安にする）よく混ぜる
    const counter = this.tiered && this.rng.next() < 0.15 + this.skill.tankRatio;
    let order = counter ? (this.rng.next() < 0.5 ? ['magic', 'archer', 'barbarian'] : ['archer', 'barbarian', 'giant'])
                : roll < 0.18 ? ['bomber', 'giant', 'barbarian']
                : roll < this.skill.tankRatio + 0.18 ? ['giant', 'barbarian', 'archer']
                : ['barbarian', 'archer', 'giant'];
    if (this.skill.style === 'brute') order = [this.skill.family ?? 'barbarian'];
    else if (this.skill.style === 'smart' && this.rng.next() >= (this.skill.sloppy ?? 0)) order = this.smartOrder();

    // このティックに 解いて入るぶん（命令は次のティックで効くので、見こみを足して考える）
    let pending = 0;
    let acted = false;
    // 強化：はじめに 決めた 回数だけ（値段ぶんを 解いて ためてから 買う）
    const fam = this.skill.family;
    if (this.skill.rankFirst && fam && this.ranksBought < this.skill.rankFirst && cfg.unitStats.P1[fam]) {
      const cost = rankUpCost(cfg.unitStats.P1[fam].cost, p.tempRank[fam] ?? 0);
      pending = this.solveUntil(cost, p.energy, pending);
      if (Math.floor(p.energy + pending) >= cost) { this.buyRank(fam); return; }
    }
    if (this.skill.rankSpare && this.trySpareRank()) return;
    for (const id of order) {
      const line = cfg.unitStats.P1[id];
      if (!line) continue;
      const cost = Math.round(line.cost * cfg.costMult.P1);
      const last = p.deployCd[id];
      const cdTicks = Math.max(1, Math.round(line.cooldownMs / TICK_MS));
      if (last !== undefined && st.tick - last < cdTicks) continue;
      // 足りないときは、足りるまで問題を解く（解いている間は戦闘が止まるので、時間は進まない）
      pending = this.solveUntil(cost, p.energy, pending);
      if (p.energy + pending < cost) continue;
      // 出せる場所は コア・キャンプの まわり（2026-12-09）。その中で いちばん前（右）の 2列から えらぶ
      const spot = this.skill.style === 'smart' ? this.smartSpot() : this.frontSpot();
      if (!spot) continue;
      pending -= cost;
      this.nextActionTick = st.tick + Math.round(this.skill.actionIntervalSec * TICKS_PER_SEC);
      this.queued.push({ type: 'DEPLOY', player: 'P1', troopId: id, x: spot.x, y: spot.y });
      this.deployCount[id] = (this.deployCount[id] ?? 0) + 1;
      acted = true;
      break;
    }
    // どれも 出せない（待ち時間）とき、あまった ⚡ で 強化
    if (!acted && this.skill.rankSpare && this.trySpareRank(0)) return;
    // ⚡ が たりなくて 解けない子は「べつの もんだい」を おしつづける（効かないことの 確かめ）
    if (!acted && this.skill.swapSpam) {
      this.swaps++;
      this.queued.push({ type: 'PENALTY_SPAWN', player: 'P1', count: this.swaps === 1 ? 1 : 2 });
      this.nextActionTick = st.tick + Math.round(this.skill.actionIntervalSec * TICKS_PER_SEC);
    }
  }

  /** ⚡ が need に とどくまで 問題を 解く（まちがえた カードは ⚡ なし）。返り値＝このティックで 入る 見こみ */
  private solveUntil(need: number, energy: number, pending: number): number {
    while (energy + pending < need && this.cards < this.cardCap && this.problems < this.skill.maxProblems) {
      this.problems++;
      this.cards++;
      if (this.rng.next() < this.skill.accuracy) {
        this.streak++;
        this.corrects++;
        // むずかしさは 1〜5 が同じ割合で出るとみる。連続正解で ×1.0〜2.0（InBattleQuiz と同じ式）
        const weight = 0.75 + 0.175 * this.rng.int(5);
        const combo = Math.min(2.0, 1 + (this.streak - 1) * 0.2);
        const amount = Math.round(QUIZ_BASE_REWARD * weight * combo);
        pending += amount;
        this.queued.push({ type: 'GRANT_ENERGY', player: 'P1', amount });
      } else {
        this.streak = 0;
      }
    }
    return pending;
  }

  private buyRank(troopId: string): void {
    this.queued.push({ type: 'BUY_RANK', player: 'P1', troopId });
    this.ranksBought++;
    this.nextActionTick = this.runner.state.tick + Math.round(this.skill.actionIntervalSec * TICKS_PER_SEC);
  }

  /** いちばん よく 出している 系統の 強化が、reserve を のこして 買えるなら 買う */
  private trySpareRank(reserve = RANK_RESERVE): boolean {
    const p = this.runner.state.players.P1;
    let id: string | null = null;
    for (const k of Object.keys(this.deployCount).sort()) if (!id || this.deployCount[k] > this.deployCount[id]) id = k;
    if (!id || this.deployCount[id] < 3) return false;
    if (Math.floor(p.energy) - rankUpCost(this.runner.cfg.unitStats.P1[id].cost, p.tempRank[id] ?? 0) < reserve) return false;
    this.buyRank(id);
    return true;
  }

  /**
   * ネコを出せる場所のうち「前線」から 1つ（2026-12-09）。むかしは 自陣ゾーンの 右はし 2列の どこか（たて方向は ぜんぶの 段から ランダム）だった。
   * いまは 出せる場所（コア・キャンプの まわり）の **各段の いちばん右（前）**から 段をランダムに えらぶ＝人が 前線に ならべる形。
   */
  private frontSpot(): { x: number; y: number } | null {
    const st = this.runner.state;
    const zone = this.runner.statics.deployZones.P1;
    if (!zone) return null;
    const anchors = deployAnchors(st, 'P1');
    const rows: { x: number; y: number }[][] = [];
    for (let y = zone.yMin; y <= zone.yMax; y++) {
      const row: { x: number; y: number }[] = [];
      for (let x = zone.xMin; x <= zone.xMax; x++) {
        if (inDeployReach(zone, anchors, x, y) && !isBlockedCell(st, this.runner.statics, x, y)) row.push({ x, y });
      }
      if (row.length > 0) rows.push(row);
    }
    if (rows.length === 0) return null;
    const row = rows[this.rng.int(rows.length)];
    // その段の いちばん右（前）か そのとなり
    const k = Math.max(0, row.length - 1 - this.rng.int(2));
    return row[k];
  }

  // ── 相性プレイヤー（2026-12-17）──────────────────────────────────────

  /** 重みで 系統を ならべかえる（出撃の 5枠の 中だけ。おもみの 大きい 系統ほど 先に 出る 見こみ） */
  private smartOrder(): string[] {
    const cfg = this.runner.cfg;
    const w = smartWeights(cfg.stageFx ?? [], this.pool);
    const ids = Object.keys(cfg.unitStats.P1).filter(id => (w[id] ?? 0) > 0);
    const out: string[] = [];
    const left = [...ids];
    while (left.length > 0) {
      const tot = left.reduce((a, id) => a + w[id], 0);
      let r = this.rng.next() * tot;
      let k = 0;
      for (; k < left.length - 1; k++) { r -= w[left[k]]; if (r <= 0) break; }
      out.push(left.splice(k, 1)[0]);
    }
    return out;
  }

  /** 兵に あたる しかけの 範囲（予告中・続いている zone）。{def,x,y} */
  private hazards(): { d: FxDef; x: number; y: number }[] {
    const st = this.runner.state;
    const defs = this.runner.cfg.stageFx ?? [];
    const out: { d: FxDef; x: number; y: number }[] = [];
    const hurts = (d: FxDef) => d.side !== 'enemy' && (d.kind === 'strike' || (d.kind === 'zone' && (!!d.dps || (d.slow ?? 1) < 1)));
    for (const pd of st.fx.pending) { const d = defs.find(x => x.id === pd.defId); if (d && hurts(d)) out.push({ d, x: pd.x, y: pd.y }); }
    for (const a of st.fx.active) { const d = defs.find(x => x.id === a.defId); if (d && hurts(d)) out.push({ d, x: a.x, y: a.y }); }
    return out;
  }

  private mine(): import('../catwars/types').BattleEntity[] {
    return this.runner.state.entities.filter(e => e.type === 'TROOP' && e.team === 'ATTACKER' && e.hp > 0);
  }

  /** 出す 場所：しかけの 範囲を さけ、ほかの 兵と かさならない 場所（前の 2列から） */
  private smartSpot(): { x: number; y: number } | null {
    const st = this.runner.state;
    const zone = this.runner.statics.deployZones.P1;
    if (!zone) return null;
    const anchors = deployAnchors(st, 'P1');
    const hz = this.hazards();
    const mine = this.mine();
    const defs = this.runner.cfg.stageFx ?? [];
    const clusterFx = defs.some(d => d.aim === 'cluster' || d.kind === 'strike');
    const blocked = new Set(st.fx.active.flatMap(a => a.cells ?? []));
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (let y = zone.yMin; y <= zone.yMax; y++) {
      const cells: { x: number; y: number }[] = [];
      for (let x = zone.xMin; x <= zone.xMax; x++) {
        if (inDeployReach(zone, anchors, x, y) && !isBlockedCell(st, this.runner.statics, x, y) && !blocked.has(`${x},${y}`)) cells.push({ x, y });
      }
      for (const c of cells.slice(-2)) {
        let sc = this.rng.next() * 0.6;
        for (const h of hz) if (fxAreaContains(h.d, h.x, h.y, c.x, c.y, 0.8)) sc -= 100;
        const near = mine.filter(m => Math.abs(m.x - c.x) < 2.5 && Math.abs(m.y - c.y) < 2.5).length;
        sc -= near * 0.25;
        if (sc > bestScore) { bestScore = sc; best = c; }
      }
    }
    return best;
  }

  /** 予告を 見て、範囲の 中の 兵を 外へ うごかし、当たる まで そこで まつ（おわったら もどす） */
  private react(): void {
    const st = this.runner.state;
    const cfg = this.runner.cfg;
    const defs = cfg.stageFx ?? [];
    // 待ちを とく
    for (const [id, until] of [...this.holds]) {
      const e = st.entities.find(x => x.id === id);
      if (!e || e.hp <= 0) { this.holds.delete(id); continue; }
      if (st.tick >= until) {
        this.holds.delete(id);
        this.queued.push({ type: 'MOVE_TO', player: 'P1', entityId: id, x: Math.round(e.x), y: Math.round(e.y) });
      } else if (e.targetPreference !== 'MOVE_TO' && e.targetPreference !== 'HOLD') {
        this.queued.push({ type: 'SET_ORDER', player: 'P1', entityId: id, order: 'HOLD' });
      }
    }
    if (defs.length === 0) return;
    const zone = this.runner.statics.deployZones.P1;
    for (const pd of st.fx.pending) {
      const key = `${pd.defId}#${pd.n}`;
      if (this.reacted.has(key)) continue;
      // 見つけて 決めて 動かす までの 時間（子どもは 1〜2.2びょう かかる）
      let at = this.reactAt.get(key);
      if (at === undefined) { at = pd.warnTick + Math.round((this.skill.reactMinSec ?? 0.6) * TICKS_PER_SEC) + this.rng.int(Math.round((this.skill.reactSpreadSec ?? 1.2) * TICKS_PER_SEC)); this.reactAt.set(key, at); }
      if (st.tick < at) continue;
      this.reacted.add(key);
      if (this.rng.next() >= (this.skill.reactRate ?? 1)) continue;
      const d = defs.find(x => x.id === pd.defId);
      if (!d || d.side === 'enemy') continue;
      if (!(d.kind === 'strike' || (d.kind === 'zone' && (!!d.dps || (d.slow ?? 1) < 1)))) continue;
      const hz = this.hazards();
      let moved = 0;
      for (const e of this.mine()) {
        if (moved >= 8) break;
        if (d.hitAir === false && isFlying(e.subType)) continue;
        if (!fxAreaContains(d, pd.x, pd.y, e.x, e.y, 0.2)) continue;
        // いちばん ちかい 「どの 範囲にも 入らない」 マス
        let best: { x: number; y: number } | null = null;
        let bd = Infinity;
        for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++) {
          const x = Math.round(e.x) + dx, y = Math.round(e.y) + dy;
          if (x < 0 || y < 0 || x >= 28 || y >= 16) continue;
          if (isBlockedCell(st, this.runner.statics, x, y)) continue;
          if (hz.some(h => fxAreaContains(h.d, h.x, h.y, x, y, 0.9))) continue;
          const dd = Math.hypot(dx, dy) + (zone && x > zone.xMax + 3 ? 2 : 0);
          if (dd < bd) { bd = dd; best = { x, y }; }
        }
        if (!best) continue;
        this.queued.push({ type: 'MOVE_TO', player: 'P1', entityId: e.id, x: best.x, y: best.y });
        this.holds.set(e.id, pd.impactTick + 3);
        moved++;
      }
      if (moved > 0) this.nextActionTick = Math.max(this.nextActionTick, st.tick + Math.round(this.skill.actionIntervalSec * 0.5 * TICKS_PER_SEC));
    }
  }

  commandsForTick(): SimCommand[] {
    const c = this.queued;
    this.queued = [];
    return c;
  }
}


// ── 研究所（段階3・2026-12-15）：研究が ぜんぶ 完成した 想定 ───────────────────────
// 画面（BattleScene）と同じく 試合の 前の 入力だけを かえる（sim は さわらない）。
import { applyResearchToConfig } from '../catwars/research/apply';
import type { ResearchEffects } from '../catwars/research/core';
import { MAX_FACILITY_LEVEL_RESEARCHED } from '../catwars/data/facilities';

/** 研究の 効きめを 想定装備に かける：施設の Lv上限ぶん（＋cap）まで 育てた 前提・HP/こうげきの 倍率・ランチャー（砲台と おなじ 強さ） */
export function withResearchKit(kit: Loadout, fx: ResearchEffects | undefined, map: { playerDeployZone: { xMin: number; xMax: number; yMin: number; yMax: number }; terrain: { type: string; x: number; y: number }[] }): Loadout {
  if (!fx) return kit;
  const buildings = kit.buildings.map(b => {
    const fl = Math.round(((b.mult ?? 1) - 1) / 0.1) + 1;
    const cap = fx.levelCap[b.type] ?? 0;
    return { ...b, mult: facilityMult(b.type, Math.min(MAX_FACILITY_LEVEL_RESEARCHED, fl + cap)) * (fx.mult[b.type] ?? 1) };
  });
  const cannon = buildings.find(b => b.type === BuildingType.CANNON);
  if (fx.launcher > 0 && cannon) {
    const bad = new Set(map.terrain.filter(t => t.type !== 'GRASS').map(t => `${t.x},${t.y}`));
    for (const b of buildings) { const st = BUILDING_STATS[b.type]; for (let dx = 0; dx < st.width; dx++) for (let dy = 0; dy < st.height; dy++) bad.add(`${b.x + dx},${b.y + dy}`); }
    const z = map.playerDeployZone;
    let placed = false;
    for (let x = Math.min(4, z.xMax - 1); x >= 2 && !placed; x--) for (const y of [7, 6, 8, 5, 9, 4, 10, 3, 11]) {
      if (bad.has(`${x},${y}`)) continue;
      buildings.push({ type: BuildingType.LAUNCHER, x, y, mult: cannon.mult });
      placed = true; break;
    }
  }
  return { ...kit, buildings };
}
import type { SimConfig } from '../catwars/sim/types';
export const withResearchCfg = (cfg: SimConfig, fx: ResearchEffects | undefined): SimConfig => (fx ? applyResearchToConfig(cfg, fx) : cfg);

export interface PlayResult {
  win: boolean;
  seconds: number;
  enemySpawned: number;
  /** 同時に盤上へ出た最大エンティティ数（描画負荷の上限を見るため） */
  peakEntities: number;
  /** 解いた問題の数・うち まちがえずに解けた数 */
  problems: number;
  corrects: number;
  /** 章ボスの 2だんめの しかけの 予告が 出た 回数（章の 戦いだけ）・強化を 買った 回数 */
  phase2Warns?: number;
  /** 章ボスが 2だんめ（変身）に なった 秒（ならなければ undefined） */
  phase2At?: number;
  ranks?: number;
}

export interface PlayOptions {
  /** 章の 戦い：毎 tick の 前に 呼ぶ（量を はかる 道具用） */
  onTick?: (runner: SimRunner) => void;
  /** 章の難易度を差し替える（レート探索で使う） */
  difficulty?: ChapterDifficulty;
  loadout?: Loadout;
  maxSeconds?: number;
  skill?: Skill;
  /** 難易度の段（既定は ふつう） */
  tier?: ChapterTier;
  /** 章の基準より どれだけ育てたか（レベル）。脅威レベルの試験で使う */
  plusLevel?: number;
  /** 脅威レベルを はたらかせない（くらべるため） */
  noThreat?: boolean;
  /** スキルを持たせない（くらべるため） */
  noSkills?: boolean;
  /** カードの まいすうを 差しかえる（null＝上限なし。無ければ 段のきまり） */
  cardLimit?: number | null;
  /** 研究が かんせいした 想定（段階3。無ければ 研究なし） */
  research?: ResearchEffects;
  /** ステージの しかけ・ボスの スキルを はたらかせない（2026-12-17。くらべるため） */
  noFx?: boolean;
}

/** 1試合ぶんシミュレーションして結果を返す（同じ seed なら必ず同じ結果） */
export function playOnce(chapterIndex: number, seed: number, opts: PlayOptions = {}): PlayResult {
  const ch = CAMPAIGN[chapterIndex];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const tier = opts.tier ?? 'normal';
  const plus = opts.plusLevel ?? 0;
  const baseLevel = chapterBaseLevel(ch, tier);
  const kit0 = withResearchKit(opts.loadout ?? loadoutForChapter(chapterIndex, tier, plus), opts.research, map);
  const skill = opts.skill ?? NORMAL_SKILL;
  const threat = opts.noThreat ? 1 : threatMultFor(baseLevel + plus, baseLevel);
  const difficulty0 = withThreat(opts.difficulty ?? tierDifficulty(ch, tier), threat);
  // 第4章からの 手ごわさは キャンペーンの 章だけ（画面は effectiveDifficulty）。差しかえた 難易度（レート探索）には かけない
  const noFx = opts.noFx || process.env.CW_NOFX === '1';
  const difficulty = noFx || opts.difficulty ? difficulty0 : withStagePressure(difficulty0, ch.id, tier);
  const stageFx = noFx ? [] : stageFxForChapter(ch.id);
  // 相性：敵と しかけに 合わせて 出撃の 5枠を えらぶ（レベル・スキルは 全系統ぶん 持っている）
  const kit = skill.style === 'smart' ? { ...kit0, formation: smartFormation(stageFx, difficulty.unitPool) } : kit0;

  const cfg = withResearchCfg(buildSimConfig({
    mode: 'PVE', seed, chapter: ch,
    difficulty,
    battleMap: map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: opts.noSkills ? undefined : kit.skills },
    stageFx,
  }), opts.research);
  const runner = new SimRunner(cfg, {
    defenderBuildings: tierEnemyBase(map, tier),
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  // 特別な敵（空中・盾持ち など）が出る章では、それに合う系統を混ぜる（章の画面に 敵の種類と たおし方を出している）
  const special = difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const limit = opts.cardLimit !== undefined ? opts.cardLimit : cardLimitFor(ch, tier);
  const bot = new BotPlayer(runner, skill, seed ^ 0x5bf03635, special, limit, difficulty.unitPool);

  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  const p2ids = new Set(stageFx.filter(d => d.phase2).map(d => d.id));
  let phase2Warns = 0;
  let phase2At: number | undefined;
  for (let i = 0; i < maxTicks; i++) {
    opts.onTick?.(runner);
    bot.think();
    const adv = runner.advance(TICK_MS, bot);
    if (p2ids.size > 0) for (const ev of adv.events) {
      if (ev.type === 'FX_WARN' && p2ids.has(ev.defId)) phase2Warns++;
      else if (ev.type === 'FX_PHASE') phase2At = runner.tick / TICKS_PER_SEC;
    }
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  return {
    phase2Warns,
    phase2At,
    ranks: bot.ranksBought,
    win: runner.state.result === 'P1',
    seconds: runner.tick / TICKS_PER_SEC,
    enemySpawned: runner.state.ai.spawnCount,
    peakEntities: peak,
    problems: bot.problems,
    corrects: bot.corrects,
  };
}

/** 計測のたねを固定しておく（毎回同じ試合列を回すので、差分が読める） */
export const seedFor = (run: number): number => 1000 + run * 7919;

// ── 週がわりの遠征（CW-6a・2026-11-17）──────────────────────────────────
// 画面（CatWars.tsx → BattleScene）と同じ組み立て：expeditionDifficulty（脅威レベル 基準Lv1）・expeditionEnemyBase・tuneExpeditionConfig。
import {
  expeditionForWeek, expeditionDifficulty, expeditionEnemyBase, tuneExpeditionConfig, expeditionChapter,
} from '../catwars/expedition/expedition';
import { CHAPTER_BASE_LEVEL } from '../catwars/data/campaign';

/** そのレベルの子が 今いる章（めやすの レベルが level 以下の いちばん後の章）。施設・バフの見積もりに使う */
export function chapterNoForLevel(level: number): number {
  let no = 1;
  for (const [k, v] of Object.entries(CHAPTER_BASE_LEVEL)) if (v <= level && Number(k) > no) no = Number(k);
  return no;
}

export interface ExpeditionPlayOptions {
  skill?: Skill;
  maxSeconds?: number;
  /** 想定装備を 差しかえる（無ければ loadoutForLevel(level, いまの章)） */
  loadout?: Loadout;
  /** 個体の クセ（段階2。出撃の枠の 系統ごと）。画面（BattleScene）と同じく 試合の前に 性能表に かける */
  quirks?: QuirkPicks;
  /** 研究が かんせいした 想定（段階3） */
  research?: ResearchEffects;
  /** 区画の 主の スキルを はたらかせない（2026-12-17。くらべるため） */
  noFx?: boolean;
}

/** 遠征を1試合（同じ week・level・seed なら必ず同じ結果） */
export function playExpedition(week: number, level: number, seed: number, opts: ExpeditionPlayOptions = {}): PlayResult & { checksum: string } {
  const e = expeditionForWeek(week);
  const kit = withResearchKit(opts.loadout ?? loadoutForLevel(level, chapterNoForLevel(level), 'normal'), opts.research, e.map);
  const difficulty = expeditionDifficulty(e, level);
  const cfg = withResearchCfg(tuneExpeditionConfig(e, buildSimConfig({
    mode: 'PVE', seed, chapter: expeditionChapter(e), difficulty, battleMap: e.map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills },
  })), opts.research);
  const runner = new SimRunner(cfg, {
    defenderBuildings: expeditionEnemyBase(e),
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, opts.skill ?? NORMAL_SKILL, seed ^ 0x5bf03635, special, null);
  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  for (let i = 0; i < maxTicks; i++) {
    bot.think();
    runner.advance(TICK_MS, bot);
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  const s = runner.state;
  const checksum = `${s.tick}|${s.result}|${s.ai.spawnCount}|${s.entities.length}|${s.rngState}|${Math.round(s.players.P1.energy)}|`
    + s.entities.map(x => `${x.id}:${Math.round(x.hp)}:${x.x.toFixed(2)},${x.y.toFixed(2)}`).join(';');
  return {
    win: s.result === 'P1', seconds: runner.tick / TICKS_PER_SEC, enemySpawned: s.ai.spawnCount,
    peakEntities: peak, problems: bot.problems, corrects: bot.corrects, checksum,
  };
}

// ── なかまの 基地を 攻める（CW-6b・2026-11-17）──────────────────────────────
// 画面（CatWars.tsx → BattleScene）と同じ組み立て：friendSetup（敵の基地＝なかまの配置を反転・難易度＝手持ちに合わせる）。
import { friendSetup, type FriendTarget } from '../catwars/friend/friendAttack';

/** なかまの 基地を 1試合（同じ target・level・seed なら必ず同じ結果） */
export function playFriend(target: FriendTarget, level: number, seed: number, opts: ExpeditionPlayOptions = {}): PlayResult & { checksum: string } {
  const su = friendSetup(target, level);
  const kit = withResearchKit(opts.loadout ?? loadoutForLevel(level, chapterNoForLevel(level), 'normal'), opts.research, su.map);
  const cfg = withResearchCfg(buildSimConfig({
    mode: 'PVE', seed, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills },
  }), opts.research);
  const runner = new SimRunner(cfg, {
    defenderBuildings: su.enemyBase,
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = su.difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, opts.skill ?? NORMAL_SKILL, seed ^ 0x5bf03635, special, null);
  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  for (let i = 0; i < maxTicks; i++) {
    bot.think();
    runner.advance(TICK_MS, bot);
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  const s = runner.state;
  const checksum = `${s.tick}|${s.result}|${s.ai.spawnCount}|${s.entities.length}|${s.rngState}|${Math.round(s.players.P1.energy)}|`
    + s.entities.map(x => `${x.id}:${Math.round(x.hp)}:${x.x.toFixed(2)},${x.y.toFixed(2)}`).join(';');
  return {
    win: s.result === 'P1', seconds: runner.tick / TICKS_PER_SEC, enemySpawned: s.ai.spawnCount,
    peakEntities: peak, problems: bot.problems, corrects: bot.corrects, checksum,
  };
}

// ── 月の ちず（区画の 戦い・主。2026-12-14）──────────────────────────────
// 画面（CatWars.tsx → BattleScene）と同じ組み立て：territorySetup（戦場＝区画の 章の マップ・難易度＝手持ちに合わせる・主は ボスが わりこむ）。
import { territorySetup } from '../catwars/territory/setup';
import { applyIndividualsToConfig } from '../catwars/individuals/apply';
import type { QuirkPicks } from '../catwars/individuals/core';

/** 区画の 戦い（boss=false）・主の 戦い（boss=true）を 1試合（同じ key・level・seed なら必ず同じ結果） */
export function playTerritory(key: string, boss: boolean, level: number, seed: number, opts: ExpeditionPlayOptions = {}): PlayResult & { checksum: string } {
  const su = territorySetup(key, boss, level);
  if (!su) throw new Error(`区画が ない: ${key}`);
  const kit0 = withResearchKit(opts.loadout ?? loadoutForLevel(level, chapterNoForLevel(level), 'normal'), opts.research, su.map);
  // 主の 戦いだけ スキルが ある（区画の 戦い・ほかの ゲームには かけない）
  const stageFx = boss && !opts.noFx ? stageFxForRegionBoss(key) : [];
  const kit = opts.skill?.style === 'smart' ? { ...kit0, formation: smartFormation(stageFx, su.difficulty.unitPool) } : kit0;
  const built = buildSimConfig({
    mode: 'PVE', seed, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills },
    stageFx,
  });
  const cfg = withResearchCfg(opts.quirks ? applyIndividualsToConfig(built, opts.quirks) : built, opts.research);
  const runner = new SimRunner(cfg, {
    defenderBuildings: su.map.enemyBase,
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = su.difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, opts.skill ?? NORMAL_SKILL, seed ^ 0x5bf03635, special, null, su.difficulty.unitPool);
  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  for (let i = 0; i < maxTicks; i++) {
    bot.think();
    runner.advance(TICK_MS, bot);
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  const s = runner.state;
  const checksum = `${s.tick}|${s.result}|${s.ai.spawnCount}|${s.entities.length}|${s.rngState}|${Math.round(s.players.P1.energy)}|`
    + s.entities.map(x => `${x.id}:${Math.round(x.hp)}:${x.x.toFixed(2)},${x.y.toFixed(2)}`).join(';');
  return {
    win: s.result === 'P1', seconds: runner.tick / TICKS_PER_SEC, enemySpawned: s.ai.spawnCount,
    peakEntities: peak, problems: bot.problems, corrects: bot.corrects, checksum,
  };
}

// ── 伝説の 撃退戦・試練（段階4・2026-12-15）──────────────────────────────
// 画面（CatWars.tsx → BattleScene）と同じ組み立て：legendSetup（戦場＝field の 区画の 章の マップ・難易度＝手持ちに合わせる＋作戦）。
import { legendSetup } from '../catwars/legends/setup';
import { applyLegendToConfig } from '../catwars/legends/apply';
import type { LegendDef, LegendId } from '../catwars/legends/core';

export interface LegendPlayOptions extends ExpeditionPlayOptions {
  /** 仲間の 伝説を つれていく（出撃の 枠に その系統が あるとき 固定の 2つの クセが かかる） */
  legend?: LegendDef | null;
}

/** 伝説の 撃退戦（trial=false）・試練（trial=true）を 1試合（同じ id・level・seed なら必ず同じ結果） */
export function playLegend(id: LegendId, trial: boolean, level: number, seed: number, opts: LegendPlayOptions = {}): PlayResult & { checksum: string } {
  const su = legendSetup(id, trial, level);
  if (!su) throw new Error(`伝説が ない: ${id}`);
  const kit = opts.loadout ?? loadoutForLevel(level, chapterNoForLevel(level), 'normal');
  const built = buildSimConfig({
    mode: 'PVE', seed, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills },
  });
  const withQ = opts.quirks ? applyIndividualsToConfig(built, opts.quirks) : built;
  const cfg = applyLegendToConfig(withQ, opts.legend && kit.formation.includes(opts.legend.fam) ? opts.legend : null);
  const runner = new SimRunner(cfg, {
    defenderBuildings: su.map.enemyBase,
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = su.difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, opts.skill ?? NORMAL_SKILL, seed ^ 0x5bf03635, special, null);
  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  for (let i = 0; i < maxTicks; i++) {
    bot.think();
    runner.advance(TICK_MS, bot);
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  const s = runner.state;
  const checksum = `${s.tick}|${s.result}|${s.ai.spawnCount}|${s.entities.length}|${s.rngState}|${Math.round(s.players.P1.energy)}|`
    + s.entities.map(x => `${x.id}:${Math.round(x.hp)}:${x.x.toFixed(2)},${x.y.toFixed(2)}`).join(';');
  return {
    win: s.result === 'P1', seconds: runner.tick / TICKS_PER_SEC, enemySpawned: s.ai.spawnCount,
    peakEntities: peak, problems: bot.problems, corrects: bot.corrects, checksum,
  };
}

// ── パトロール（段階5・2026-12-15）──────────────────────────────
// 画面（CatWars.tsx → BattleScene）と同じ組み立て：patrolSetup（小さい 波・小さい 敵の 基地・問題カード 3まい）。
import { patrolSetup } from '../catwars/patrol/setup';
import { PATROL_CARDS, type PatrolPlan } from '../catwars/patrol/core';

/** パトロールを 1試合（同じ unit・level・seed なら必ず同じ結果）。カードは 3まいまで（根気より 小さい） */
export function playPatrol(unit: string, level: number, seed: number, opts: ExpeditionPlayOptions = {}): PlayResult & { checksum: string } {
  const plan: PatrolPlan = { source: 'units', items: [], units: [unit] };
  const su = patrolSetup(plan, level);
  if (!su) throw new Error(`パトロールを 組めない: ${unit}`);
  const kit = withResearchKit(opts.loadout ?? loadoutForLevel(level, chapterNoForLevel(level), 'normal'), opts.research, su.map);
  const built = buildSimConfig({
    mode: 'PVE', seed, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills },
  });
  const cfg = withResearchCfg(opts.quirks ? applyIndividualsToConfig(built, opts.quirks) : built, opts.research);
  const runner = new SimRunner(cfg, {
    defenderBuildings: su.enemyBase,
    playerBuildings: kit.buildings,
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = su.difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, opts.skill ?? NORMAL_SKILL, seed ^ 0x5bf03635, special, PATROL_CARDS);
  const maxTicks = (opts.maxSeconds ?? 300) * TICKS_PER_SEC;
  let peak = 0;
  for (let i = 0; i < maxTicks; i++) {
    bot.think();
    runner.advance(TICK_MS, bot);
    if (i % 20 === 0 && runner.state.entities.length > peak) peak = runner.state.entities.length;
    if (runner.state.result) break;
  }
  const s = runner.state;
  const checksum = `${s.tick}|${s.result}|${s.ai.spawnCount}|${s.entities.length}|${s.rngState}|${Math.round(s.players.P1.energy)}|`
    + s.entities.map(x => `${x.id}:${Math.round(x.hp)}:${x.x.toFixed(2)},${x.y.toFixed(2)}`).join(';');
  return {
    win: s.result === 'P1', seconds: runner.tick / TICKS_PER_SEC, enemySpawned: s.ai.spawnCount,
    peakEntities: peak, problems: bot.problems, corrects: bot.corrects, checksum,
  };
}
