import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { GameState, Troop, BuildingType, BattleEntity, GRID_W, GRID_H } from '../../types';
import { BUILDING_STATS } from '../../constants';
import { Button, Chip, ConfirmDialog, FACILITY_SPRITE, FacilityImg, Icon, Panel, PopVideo, StatPill, TitleBar, type IconName } from '../ui';
import { isTrial, endTrial } from 'learning-app-kit/sync';
import { usePortraitPhone } from '../../utils/usePortraitPhone';
import { SAVE_KEYS } from '../../portal/saveKeys';
import { TerrainLayer } from './TerrainLayer';
import { TrapBurrowed } from './TrapBurrowed';
import { FxLayer, FxBriefing } from './FxParts';
// ── 決定論シミュレーション（catwars/sim/）──
// ゲーム状態はすべてこちらが持つ。このコンポーネントは描画と入力だけを担当する。
import { SimRunner, LocalCommandProvider } from '../../sim/runner';
import { canDeployAt, deployAnchors, inDeployReach, isBlockedCell, playerOf, rankUpCost, SimInit } from '../../sim/simulate';
import { buildSimConfig } from '../../sim/setup';
import { stateChecksum } from '../../sim/checksum';
import { SimCommand, SimEvent, SimConfig, SimState, PlayerId, TICK_MS, TEAM_OF } from '../../sim/types';
import { quickDeployCell, laneOf } from '../../utils/quickDeploy';
import type { LockstepSession, LockstepStatus } from '../../net/lockstep';
import { ProblemCards, starsFor } from './ProblemCards';
import { QUIZ_BASE_REWARD, cardLimitFor } from '../../data/campaign';
import { familySkillIds } from '../../learn/shards';
import { swapEnemyCount } from '../../learn/swap';
import { useGuideStore, useFirstVisitGuide } from '../../guide/useGuide';
import { NewSkillNotice } from '../army/SkillParts';
import { grantStudyReward } from '../../bridge';
import { useCollectionStore } from '../../store/useCollectionStore';
import { useCampaignStore } from '../../store/useCampaignStore';
import { refreshCollection } from '../../collection/record';
import { unitDexKey, bossDexKey } from '../../collection/dex';
import { bossSprite, enemyUnitSprite, enemySubtypeArt, ENEMY_FALLBACK_SPRITE } from '../../data/enemySprites';
import { unitDrawSize, commanderDrawSize, UNIT_FOOT } from '../../utils/drawSize';
import { lossHint, fxThatTook, type LossFacts } from '../../utils/lossHint';
import type { FxDef } from '../../data/gimmicks';
import { GainsSummary, type Gains } from '../collection/CollectionParts';
import { sfx } from '../../utils/audioEngine';
import { useProgressStore, BUFF_LEVEL_INFO } from '../../store/useProgressStore';
import { useArmyStore } from '../../store/useArmyStore';
import { useIndividualStore } from '../../store/useIndividualStore';
import { applyIndividualsToConfig } from '../../individuals/apply';
import { applyLegendToConfig, picksWithoutLegendFamily } from '../../legends/apply';
import { deployedLegend } from '../../legends/core';
import { useLegendStore } from '../../store/useLegendStore';
import { quirkPicksFor } from '../../individuals/core';
import { applyResearchToConfig } from '../../research/apply';
import { SpawnForecast } from '../research/SpawnForecast';
import { CHARACTERS, CHARACTER_BY_ID, charSpriteByName, getCharacterSprite, spriteFamilyForSubType, stageForLevel } from '../../data/characters';
import { PinchZoomLayer } from './PinchZoomLayer';
import { useOptionalImage } from '../ui/useOptionalImage';
import {
  CampaignChapter, ChapterDifficulty, ENEMY_UNIT_STATS, ENEMY_UNIT_COST, ASSIST_LEVELS,
  ENEMY_TRAIT_NOTE, TIER_INFO, tierKey, type ChapterTier,
  EnemyUnitKind, pickWeightedEnemyUnit, enemySpawnRate,
  ENEMY_SPAWN_BUILDINGS, ENEMY_PRODUCTION_RATE, BARRACKS_ONLY_UNITS,
} from '../../data/campaign';
import { collectWallCells, hasLineOfSight, isFlying, pickDefenseTarget } from '../../utils/combatRules';
import {
  ALIEN_STATS, LAVA_DPS, MeteorState, collectLavaCells, isOnLava,
  makeAlienEntity, makeTitanEntity, stepTitan,
} from '../../utils/stageHazards';

const IN_BATTLE_BUILD_COSTS: Partial<Record<BuildingType, number>> = {
  [BuildingType.WALL]: 40,
  [BuildingType.CANNON]: 120,
  [BuildingType.ARMY_CAMP]: 80,
};
const IN_BATTLE_BUILD_OPTIONS: BuildingType[] = [BuildingType.WALL, BuildingType.CANNON, BuildingType.ARMY_CAMP];
/** 1問も ひらかないまま これだけ 戦いが すすんだら 「まず 1もん とこう」 */
const FIRST_NUDGE_MS = 15000;

// 兵士subType + 進化段階 → スプライトURL（図鑑系統にマップ）
const troopSpriteUrl = (subType: string, stage: 1 | 2 | 3 = 1): string | null => {
  const fam = spriteFamilyForSubType(subType);
  return fam ? getCharacterSprite(fam, stage) : null;
};


interface Props {
  attackerState: GameState;
  defenderBuildings: { type: BuildingType; x: number; y: number }[];
  playerDeployments?: import('../../types').DeployedBuilding[];
  battleMap?: import('../../types').BattleMap;
  loadout?: import('../../types').BattleLoadout;
  /** 挑戦中の章（ストーリー表示・報酬に使う） */
  chapter: CampaignChapter;
  /** サポートモードを反映ずみの実効難易度 */
  difficulty: ChapterDifficulty;
  /** 0=通常 / 1,2=サポートモード（プレイヤーに明示する） */
  assistLevel?: 0 | 1 | 2;
  /** 難易度の段（ふつう いがいは 上の帯に出す。勝利報酬の倍率） */
  tier?: ChapterTier;
  /** 脅威レベル（1以上なら 上の帯に「脅威 Lv.n」を出す。隠れた調整はしない） */
  threat?: number;
  /** 脅威レベルで 敵が強くなっている割合（%。帯の説明に出す） */
  threatPct?: number;
  /** 出撃の5枠（下のバーには これだけを出す。sim の表にも これだけを入れる＝5枠の外は出せない） */
  formation: string[];
  /** 発電所による 勝利の 💠 の上乗せ（0.1＝+10%） */
  creditBonus?: number;
  /** 研究「結晶の 採掘機」：勝ったときの 💠 に 足す 割合（といて 勝ったときだけ。章・遠征。研究所 段階3） */
  crystalBonus?: number;
  /** 施設の種類 → レベルの倍率（HP・こうげき。試合の前に決めて sim に渡す） */
  facilityMults?: Partial<Record<BuildingType, number>>;
  /** 出撃前に選んだ出題範囲（戦闘中クイズで使う。空なら「といて⚡」は無効） */
  quizSubtopics?: string[];
  /** 章の 戦い：まだ 熟達していない 項目を 多めに 出す（にがて優先。learn/weakFirst.ts）。ほかの 戦いは 今までどおり */
  weakFirst?: boolean;
  /**
   * PvP対戦の接続。省略すると単体プレイ（PvE）になる。
   * 渡された場合、コマンドは LockstepSession 経由で相手にも送られ、
   * 両者のコマンドが揃うまでシミュレーションは進まない。
   */
  pvp?: {
    session: LockstepSession;
    localPlayer: PlayerId;
    /** 両者で完全に同一でなければならない（マッチ開始時に確定させる） */
    config: SimConfig;
    init: SimInit;
    opponentName: string;
  };
  /**
   * 勝ち負けが決まった瞬間に1回だけ呼ぶ（勝ちの 💠・章の記録を ここで入れる。結果画面のまま 読みなおしても のこるように）。
   * 二重に入れない しくみは 呼ぶ側（utils/settleBattle.ts）。対戦（pvp）では 呼ばない。
   */
  onSettle?: (win: boolean, loot: { gold: number }, stars?: 1 | 2 | 3, quiz?: { answered: number; perfect: number }) => void;
  /**
   * 週がわりの遠征（CW-6a）：上の帯・はじめの説明・結果画面を 遠征の文にする。章の星・ボスの印には 数えない（収集の expedition）。
   * enemyLevel＝「てきの つよさ Lv.n」。resultExtra＝結果画面に足すもの（今週の自分の星・学級の合計）。
   */
  expedition?: {
    enemyLevel: number; ruleIcon: IconName; ruleName: string; resultExtra?: React.ReactNode;
    /**
     * なかまの 基地を 攻める（CW-6b）：同じ「特別な戦い」の 枠を 文だけ かえて つかう。
     * label＝上の帯の 名前（既定「遠征」）・kicker＝はじめの説明の 小さな字・winLabel＝勝ったときの 小さな字・loseNote＝負けたときの 1行・
     * hideBoss＝章のボスの 絵を 出さない・loot＝勝ちの 💠（章の ごほうびの かわり。その日 1回目だけ など）
     */
    label?: string; kicker?: string; winLabel?: string; loseNote?: string; hideBoss?: boolean;
    loot?: (win: boolean, quiz: { answered: number; perfect: number }) => number;
    /** 月の ちずの 主：はじめの説明・結果画面に 出す 敵の絵（大きさ px → 絵）。あれば hideBoss より 先 */
    enemyArt?: (size: number) => React.ReactNode;
    /** 月の ちずの 主：戦場に 出る「主」（敵の kind＝boss。いつもは 皇帝の親衛隊の 絵）を この 絵に する。読めなければ いつもの 絵（見た目だけ。sim の数・当たりは そのまま） */
    bossUnitArt?: string;
    /** 作戦説明（開戦ブリーフィング）に 足すもの（月の ちず：救出の チャンス） */
    introExtra?: React.ReactNode;
    /** 問題を 1問 とくたび（単元の key・まちがえずに といたか）。月の ちずの 研究の 数えに 使う */
    onAnswered?: (unitKey: string, perfect: boolean) => void;
    /** パトロール（段階5）：引ける カードの まいすう（章の きまりを おきかえる）と、出す 問題の 項目（dueKey 形式）の しぼりこみ */
    cardLimit?: number | null;
    focus?: readonly string[];
  };
  /**
   * ステージの しかけ・ボスの スキル（data/gimmicks.ts。キャンペーンの 章と 区画の主だけ。無ければ 何も 起きない）。
   * 試合の前に sim の 設定に 入れる。同時対戦（pvp）には わたさない。
   */
  stageFx?: FxDef[];
  /** 試合の前に SimConfig を書きかえる（遠征のルール。sim の外で1回だけ。決定的な関数を わたす） */
  tuneConfig?: (cfg: SimConfig) => SimConfig;
  /** 結果画面のボタン・退却（画面を閉じる）。stars＝勝ったときの星（1〜3。まちがえずに解けた割合で決まる） */
  onEndBattle: (win: boolean, loot: { gold: number }, stars?: 1 | 2 | 3) => void;
}

export const BattleScene: React.FC<Props> = ({
  attackerState,
  defenderBuildings,
  playerDeployments = [],
  battleMap,
  loadout,
  chapter,
  difficulty,
  assistLevel = 0,
  tier = 'normal',
  threat = 0,
  threatPct = 0,
  formation,
  facilityMults = {},
  creditBonus = 0,
  crystalBonus = 0,
  quizSubtopics = [],
  weakFirst = false,
  pvp,
  onSettle,
  onEndBattle,
  expedition,
  tuneConfig,
  stageFx,
}) => {
  /** 自分がどちらのプレイヤーか。PvEでは常に P1 */
  const localPlayer: PlayerId = pvp?.localPlayer ?? 'P1';
  const isPvp = !!pvp;
  /** スマホ縦（2026-12-13）：戦場を 画面の半分に・問題カードは 戦場の 下に よこ1列・下の操作は タブ。iPad・横は 今までどおり（docs/UI_STYLE.md §9） */
  const compact = usePortraitPhone();
  const ownBossUnit = useOptionalImage(expedition?.bossUnitArt ? [expedition.bossUnitArt] : []);
  // ══════════════════════════════════════════════════════════════════════
  // このコンポーネントは「決定論シミュレーション（catwars/sim/）を駆動して
  // 描画するだけの殻」になっている。ゲーム状態は一切 React state に持たない。
  //
  //   ・状態を変えるのは simulateTick() だけ。UIは SimCommand を積むのみ
  //   ・弾道・ヒットエフェクト・メッセージ・音は SimEvent として受け取る
  //   ・シミュレーションは 20Hz 固定。描画は 60fps のまま
  //
  // こうしてある理由は docs/PVP_LOCKSTEP.md を参照。要点は2つ。
  //   (1) PvP（ロックステップ同期）は「両端末で同じ計算をする」ことが前提で、
  //       React の再描画タイミングに状態遷移がぶら下がっていると成立しない。
  //   (2) 旧実装は requestAnimationFrame ごとに 1 回進めて移動量を
  //       「1フレームあたり」で加算していたため、**120Hz の端末では 60Hz の
  //       端末の2倍の速さでゲームが進んでいた**。固定タイムステップでこれが直る。
  // ══════════════════════════════════════════════════════════════════════

  // ── UIだけの状態（シミュレーションには影響しない）──
  const [selectedTroopId, setSelectedTroopId] = useState<string | null>(null);
  const [selectedSpell, setSelectedSpell] = useState<'HEAL' | 'RAGE' | null>(null);
  const [selectedOrderTroopId, setSelectedOrderTroopId] = useState<string | null>(null);
  const [buildMode, setBuildMode] = useState<BuildingType | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(true);
  const [battlePaused, setBattlePaused] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  // スマホ縦：下の操作の タブ・たいきゃくの かくにん・たいけんの しるし・「2本指で〜」の案内（はじめの1回だけ）
  const [dockTab, setDockTab] = useState<'cats' | 'build' | 'spell'>('cats');
  const [retreatAsk, setRetreatAsk] = useState(false);
  const [trialAsk, setTrialAsk] = useState(false);
  const [pinchHint, setPinchHint] = useState(false);
  /** この戦闘で解いた問題の数・うち まちがえずに解けた数（星と結果の画面に使う） */
  const quizStatsRef = useRef({ answered: 0, perfect: 0 });
  // ── 図鑑（CW-4c）：見た敵・たおした敵を 盤上の出入りから拾う（sim の外。sim には手を入れない）──
  const dexSeenRef = useRef<Set<string>>(new Set(isPvp || expedition ? [] : [bossDexKey(chapter.id)]));
  const dexAliveRef = useRef<Map<string, { key: string; x: number; y: number; kamikaze: boolean }>>(new Map());
  /** 負けたあとの ひとことヒントの 材料（画面の 側だけで 数える。sim は 読むだけ） */
  const lossRef = useRef({
    own: new Map<string, { x: number; y: number; sub: string }>(),
    hits: [] as { d: FxDef; x: number; y: number; tick: number }[],
    fxLost: new Map<string, { name: string; kind: string; lost: number }>(),
    flyerSeen: false,
    guardSeen: false,
  });
  /** 1問も ひらかずに たたかいが 15びょう すすんだら「まず 1もん とこう」（1戦に 1回） */
  const nudgeRef = useRef({ runMs: 0, opened: false, shown: false });
  const [firstNudge, setFirstNudge] = useState(false);
  const dexDefeatedRef = useRef<Record<string, number>>({});
  const shieldsBrokenRef = useRef(0);
  const coinsAtStartRef = useRef(useCollectionStore.getState().coinsTotal);
  const [gains, setGains] = useState<Gains | null>(null);
  const [triggerMessage, setTriggerMessage] = useState<string | null>(null);
  const [damagedEntities, setDamagedEntities] = useState<Set<string>>(new Set());
  const [projectiles, setProjectiles] = useState<{ id: string; fromX: number; fromY: number; toX: number; toY: number; startedAt: number; duration: number; type: 'CANNON' | 'TESLA' }[]>([]);
  const [hitFx, setHitFx] = useState<{ id: string; x: number; y: number; fromX: number; fromY: number; kind: 'SLASH' | 'BOLT' | 'SHOCK'; color: string; startedAt: number; duration: number }[]>([]);
  const [levelUps, setLevelUps] = useState<import('../../store/useArmyStore').LevelUpEvent[]>([]);
  const [, forceRender] = useState(0);

  const { getTodayBuffs } = useProgressStore();
  const { getStage, getLevel, grantBattleXp } = useArmyStore();
  const activeBuffs = getTodayBuffs();
  const hasBuff = (t: string) => activeBuffs.some(b => b.type === t);
  const buffLvl = (t: string): 0 | 1 | 2 | 3 => {
    const b = activeBuffs.find(b => b.type === t);
    if (!b) return 0;
    return ((b as { level?: number }).level ?? 2) as 0 | 1 | 2 | 3;
  };
  const buffVal = (t: string): number => {
    const lv = buffLvl(t);
    if (lv === 0) return 0;
    const info = (BUFF_LEVEL_INFO as Record<string, { values: number[] }>)[t];
    return info ? info.values[lv - 1] : 0;
  };

  // ── シミュレーションの初期化（1回だけ）──
  //
  // ★重要★ 進化段階・デイリーバフは端末ごとに違うので、ここで**すべて解決して
  // SimConfig に焼き込む**。シミュレーションの途中でストアを参照してはいけない
  // （相手の端末には無い情報なので、参照した瞬間にデシンクする）。
  const runnerRef = useRef<SimRunner | null>(null);
  const legendFamRef = useRef<string | null>(null);
  const providerRef = useRef(new LocalCommandProvider());
  if (runnerRef.current === null && pvp) {
    // PvP: 設定と初期配置はマッチ開始時にサーバー経由で確定ずみのものを使う。
    // ここでローカルのストアを読んではいけない（相手と食い違う）。
    runnerRef.current = new SimRunner(pvp.config, pvp.init);
  }
  if (runnerRef.current === null) {
    const values: Record<string, number> = {};
    for (const b of activeBuffs) {
      const info = (BUFF_LEVEL_INFO as Record<string, { values: number[] }>)[b.type];
      const lv = ((b as { level?: number }).level ?? 2) as 1 | 2 | 3;
      if (info) values[b.type] = info.values[lv - 1];
    }
    const levels: Record<string, number> = {};
    for (const c of CHARACTERS) levels[c.id] = getLevel(c.id);
    // スキル：かけらで開いているものを 試合開始時に決めて sim に焼きこむ（戦闘中に開いても この試合には効かない）
    const skills: Record<string, string[]> = {};
    for (const id of formation) skills[id] = familySkillIds(id);

    const built = buildSimConfig({
      mode: 'PVE',
      // ソロプレイなので seed はローカルで決めてよい。
      // PvP ではサーバー（RTDBのserverTimestamp由来）が確定させた値を使う
      // ——クライアントが選べると有利な乱数を引くまで作り直せてしまうため。
      seed: (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0,
      chapter, difficulty, battleMap: battleMap ?? null,
      p1: { levels, buffs: { values }, formation, skills },
      stageFx,
    });
    // 個体の クセ（段階2）：出撃の枠で えらんだ 個体の 倍率を 性能表に かける（試合の前に 1回。sim の中では ストアを 読まない。対戦は ここを 通らない）
    const tuned = tuneConfig ? tuneConfig(built) : built;
    // 仲間に なった 伝説（段階4）：出撃の 枠に その系統が あり 伝説を えらんでいれば、その系統の 個体の かわりに 固定の 2つの クセ（+20％）を かける
    const legend = deployedLegend(useLegendStore.getState(), formation);
    legendFamRef.current = legend?.fam ?? null;
    const cfg = applyResearchToConfig(applyLegendToConfig(applyIndividualsToConfig(tuned, picksWithoutLegendFamily(quirkPicksFor(useIndividualStore.getState(), formation), legend)), legend));
    runnerRef.current = new SimRunner(cfg, {
      defenderBuildings: defenderBuildings.map(b => ({ type: b.type, x: b.x, y: b.y })),
      playerBuildings: playerDeployments.map(b => ({ type: b.type, x: b.x, y: b.y, mult: facilityMults[b.type] ?? 1 })),
      spellCharges: {
        P1: { HEAL: loadout?.healCharges ?? 2, RAGE: loadout?.rageCharges ?? 2 },
        P2: { HEAL: 0, RAGE: 0 },
      },
    });
  }
  const runner = runnerRef.current;
  const simState = runner.state;

  // ── JSX が読む値（すべてシミュレーション状態からの派生）──
  const me = simState.players[localPlayer];
  const entities = simState.entities;
  const gold = me.energy;
  /** 引ける カードの まいすう（パトロールは 3まい。ほかは 章・段の きまり） */
  const activeCardLimit: number | null = expedition?.cardLimit !== undefined ? expedition.cardLimit : cardLimitFor(chapter, tier, assistLevel);
  /** いま盤上にいる敵の シールドの合計（ふくしゅうカードを出す） */
  const shieldLayers = entities.reduce((a, e) => a + (e.team === 'DEFENDER' ? (e.shield ?? 0) : 0), 0);
  const battleResult: 'WIN' | 'LOSE' | null =
    simState.result === null ? null : simState.result === localPlayer ? 'WIN' : 'LOSE';
  const battleStarted = simState.started;
  const lossFacts = (): LossFacts => {
    const deployed = me.deployedFamilies;
    return {
      answered: quizStatsRef.current.answered,
      fx: [...lossRef.current.fxLost.values()],
      flyerSeen: lossRef.current.flyerSeen,
      airReached: deployed.some(f => isFlying(f) || (runner.cfg.unitStats.P1[f]?.attackRange ?? 0) >= 2),
      guardSeen: lossRef.current.guardSeen,
      magicDeployed: deployed.includes('magic'),
      magicOwned: formation.includes('magic') || useProgressStore.getState().permanentUnlocks.includes('magic'),
      deployed: deployed.length,
      energyLeft: me.energy,
    };
  };
  // 案内役（スケにゃん）：はじめての戦闘で ブリーフィングが 閉じたあと 戦い方を 説明する。出ているあいだは 戦闘を とめる
  const guideOpen = useGuideStore((g) => g.active !== null);
  useFirstVisitGuide('sortie', !isPvp && !briefingOpen && !battleResult);
  // スマホ縦：「2本指で うごかす・ひろげる」は はじめての 1回だけ（5秒）。知らせ・案内役と かさならないよう、案内役が 閉じてから
  useEffect(() => {
    if (!compact || briefingOpen || guideOpen || battleResult) return;
    let seen = false;
    try { seen = localStorage.getItem(SAVE_KEYS.pinchHint) === '1'; } catch { /* 読めなければ 出す */ }
    if (seen) return;
    setPinchHint(true);
    const t = window.setTimeout(() => {
      try { localStorage.setItem(SAVE_KEYS.pinchHint, '1'); } catch { /* のこせなくても 遊べる */ }
      setPinchHint(false);
    }, 5000);
    return () => { window.clearTimeout(t); setPinchHint(false); };
  }, [compact, briefingOpen, guideOpen, !!battleResult]);
  // ネコを出せる場所（コア・キャンプの まわり）：うすく 見せる。sim の canDeployAt と 同じ inDeployReach
  const reachZone = runner.statics.deployZones[localPlayer];
  const reachAnchors = deployAnchors(simState, localPlayer);
  const reachKey = reachAnchors.map(a => `${a.x},${a.y}`).join('|');
  const reachCells = useMemo(() => {
    const out: { x: number; y: number }[] = [];
    if (!reachZone) return out;
    for (let x = reachZone.xMin; x <= reachZone.xMax; x++) for (let y = reachZone.yMin; y <= reachZone.yMax; y++) {
      if (inDeployReach(reachZone, reachAnchors, x, y)) out.push({ x, y });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachKey, reachZone]);
  const spellCounts = me.spells;
  const tempRank = me.tempRank;

  // 呪文・流星は「残り tick」を実時間に直して描画に渡す（見た目だけの変換）
  const nowMs = Date.now();
  const activeSpells = simState.activeSpells.map(s => ({
    id: s.id, x: s.x, y: s.y, type: s.type,
    endTime: nowMs + (s.endTick - simState.tick) * TICK_MS,
  }));
  const meteorZones = runner.cfg.battleMap?.meteorZones ?? [];
  const meteors = simState.meteors.map(m => ({
    id: m.id,
    zone: meteorZones[m.zoneIndex],
    warnedAt: nowMs + (m.warnedTick - simState.tick) * TICK_MS,
    impactAt: nowMs + (m.impactTick - simState.tick) * TICK_MS,
    resolved: m.resolved,
  })).filter(m => m.zone);

  // 下のバーは 出撃の5枠だけ（えらんだ順）
  const availableTroops: Troop[] = useMemo(() => formation
    .map(id => CHARACTER_BY_ID[id]).filter((c): c is NonNullable<typeof c> => !!c)
    .map(c => ({
      id: c.id, name: c.forms[0].name, count: 1,
      damage: c.base.damage, hp: c.base.hp, target: c.base.target, moveSpeed: c.base.moveSpeed,
    })), [formation]);

  // 下の操作の列の高さ（問題カードの手札を その上に のせる。見た目だけ）
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hotbarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const bar = hotbarRef.current, root = rootRef.current;
    if (!bar || !root) return;
    const set = () => root.style.setProperty('--cw-hotbar-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  // ひとこと通知。スマホ縦は 戦場の 上はしの 細い帯に 出して 2秒で きえる（新しい知らせが 来たら 前の タイマーは やめる）
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const msgTimerRef = useRef<number | undefined>(undefined);
  /** スマホ縦の 下の操作の 行の数（ネコの数＋強化 を 4れつに ならべた 数。どの タブも 同じ高さ＝切りかえで 戦場が 動かない） */
  const dockRows = Math.max(1, Math.ceil((availableTroops.length + 1) / 4));
  const fxMsgUntilRef = useRef(0);
  const showMessage = (text: string, ms = 2000) => {
    setTriggerMessage(text);
    window.clearTimeout(msgTimerRef.current);
    msgTimerRef.current = window.setTimeout(() => setTriggerMessage(null), compactRef.current ? Math.min(ms, 2000) : ms);
  };
  useEffect(() => () => window.clearTimeout(msgTimerRef.current), []);

  // スマホ縦の戦闘のあいだ：kit の 体験の帯（下に fixed で 出て 下の ボタンを ふさぐ）を CSS で かくし、上の帯の「たいけん」に かえる
  useEffect(() => {
    if (!compact) return;
    document.body.classList.add('cw-battle-compact');
    return () => document.body.classList.remove('cw-battle-compact');
  }, [compact]);
  // 「たいけん」を 押して「おわる？」に なったら、しばらくして もとに もどる（まちがえて 終わらせない）
  useEffect(() => {
    if (!trialAsk) return;
    const t = window.setTimeout(() => setTrialAsk(false), 4000);
    return () => window.clearTimeout(t);
  }, [trialAsk]);

  // ── SimEvent を見た目に変換する ──
  const applyEvents = useCallback((events: SimEvent[]) => {
    if (events.length === 0) return;
    const damaged = new Set<string>();
    const newProj: typeof projectiles = [];
    const newFx: typeof hitFx = [];
    const playedSfx = new Set<string>();   // 同じ音を1フレームに何度も鳴らさない
    let message: { text: string; ms: number } | null = null;
    let fxMessage: { text: string; ms: number } | null = null;
    const now = Date.now();
    let seq = 0;

    for (const e of events) {
      switch (e.type) {
        case 'PROJECTILE':
          newProj.push({
            id: `p-${now}-${seq++}`,
            fromX: e.fromX, fromY: e.fromY, toX: e.toX, toY: e.toY,
            startedAt: now, duration: e.kind === 'TESLA' ? 220 : 500, type: e.kind,
          });
          break;
        case 'HIT':
          newFx.push({
            id: `f-${now}-${seq++}`,
            x: e.x, y: e.y, fromX: e.fromX, fromY: e.fromY,
            kind: e.kind, color: e.color,
            startedAt: now, duration: e.kind === 'BOLT' ? 260 : 360,
          });
          break;
        case 'DAMAGED': damaged.add(e.entityId); break;
        case 'MESSAGE': message = { text: e.text, ms: e.durationMs }; break;
        case 'SFX':
          if (!playedSfx.has(e.name)) {
            playedSfx.add(e.name);
            (sfx as unknown as Record<string, () => void>)[e.name]?.();
          }
          break;
        case 'FX_WARN': fxMessage = { text: e.text, ms: 2800 }; break;   // 予告：細い帯に 出す（印は 戦場の FxLayer）
        case 'FX_HIT': break;   // 音は SFX イベント
        case 'FX_PHASE': fxMessage = { text: e.text, ms: 3200 }; break;   // 章ボスの 変身：細い帯に「ボスが ほんきに なった！」
        case 'RESULT': break;   // 勝敗は simState.result を直接見る
      }
    }

    if (newProj.length > 0) setProjectiles(prev => [...prev, ...newProj].slice(-60));
    if (newFx.length > 0) setHitFx(prev => [...prev, ...newFx].slice(-40));
    setDamagedEntities(damaged);
    // しかけの 予告は ほかの 知らせより 先（予告の あいだ ほかの 知らせで 上書きしない）
    if (fxMessage) { fxMsgUntilRef.current = Date.now() + 2400; showMessage(fxMessage.text, fxMessage.ms); }
    else if (message && Date.now() >= fxMsgUntilRef.current) showMessage(message.text, message.ms);
  }, []);

  /**
   * 図鑑のために 敵の兵の出入りを見る（見た目の側だけ。sim の状態は読むだけ）。
   * 盤上から消えた兵は「たおした」。自爆ロボが 施設のそばで消えたときは 自分で ばくはつした ので 数えない。
   */
  const trackEnemies = (ents: BattleEntity[]) => {
    const alive = dexAliveRef.current;
    const now = new Set<string>();
    for (const e of ents) {
      if (e.team !== 'DEFENDER' || e.type !== 'TROOP' || !e.kind) continue;
      now.add(e.id);
      const key = unitDexKey(e.kind);
      if (!alive.has(e.id)) dexSeenRef.current.add(key);
      alive.set(e.id, { key, x: e.x, y: e.y, kamikaze: e.kind === 'kamikaze' });
    }
    for (const [id, v] of alive) {
      if (now.has(id)) continue;
      alive.delete(id);
      if (v.kamikaze && ents.some(b => b.type === 'BUILDING' && b.team === 'ATTACKER_BUILDING' && Math.hypot(b.x - v.x, b.y - v.y) <= 1.8)) continue;
      dexDefeatedRef.current[v.key] = (dexDefeatedRef.current[v.key] ?? 0) + 1;
    }
  };

  /** いなくなった じぶんの ネコが しかけの 範囲に いたかを 数える（負けたあとの ヒント用） */
  const trackOwn = (state: SimState, events: SimEvent[]) => {
    const t = lossRef.current;
    const defs = runnerRef.current!.cfg.stageFx ?? [];
    for (const ev of events) {
      if (ev.type !== 'FX_HIT') continue;
      const d = defs.find(x => x.id === ev.defId);
      if (d && d.kind === 'strike') t.hits.push({ d, x: ev.x, y: ev.y, tick: state.tick });
    }
    t.hits = t.hits.filter(h => state.tick - h.tick <= 10);
    const now = new Set<string>();
    for (const e of state.entities) {
      if (e.type !== 'TROOP') continue;
      if (e.team === 'DEFENDER') {
        if (e.kind === 'flyer') t.flyerSeen = true;
        if (e.kind === 'guard') t.guardSeen = true;
      }
      if (e.team !== 'ATTACKER') continue;
      now.add(e.id);
      t.own.set(e.id, { x: e.x, y: e.y, sub: e.subType });
    }
    let aliens: { x: number; y: number }[] | null = null;
    for (const [id, v] of t.own) {
      if (now.has(id)) continue;
      t.own.delete(id);
      aliens ??= state.entities.filter(n => n.team === 'NEUTRAL' && n.subType === ALIEN_STATS.subType);
      const def = fxThatTook(v, { defs, strikes: t.hits, active: state.fx.active, aliens });
      if (!def) continue;
      const tally = t.fxLost.get(def.name) ?? { name: def.name, kind: def.kind, lost: 0 };
      tally.lost += 1;
      t.fxLost.set(def.name, tally);
    }
  };

  // ── メインループ（固定タイムステップ）──
  const pvpRef = useRef(pvp);
  pvpRef.current = pvp;
  const netStatusRef = useRef<LockstepStatus>({ kind: 'RUNNING' });
  const pausedRef = useRef(false);
  // PvPでは自分だけ止めるわけにいかない（相手を待たせてしまう）ので、
  // ブリーフィング中でもシミュレーションは進める
  pausedRef.current = isPvp ? false : (battlePaused || briefingOpen || guideOpen);
  const rafRef = useRef<number | undefined>(undefined);
  const lastRealRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const frame = () => {
      if (cancelled) return;
      const now = performance.now();
      const dt = lastRealRef.current === 0 ? 0 : now - lastRealRef.current;
      lastRealRef.current = now;

      const r = runnerRef.current!;
      if (!pausedRef.current && r.state.result === null) {
        const session = pvpRef.current?.session;
        if (session) {
          // 送れるバケットをすべて送る。**コマンドが無い tick でも必ず送る**
          // ——これを省くと「まだ届いていない」のか「操作しなかった」のかが
          // 区別できず、相手が永久に待つことになる。
          session.flush(r.tick, () => ({ tick: r.tick, sum: stateChecksum(r.state) }));
        }
        const res = r.advance(dt, session ?? providerRef.current);
        if (res.events.length > 0) applyEvents(res.events);
        if (res.ticks > 0 && !session) { trackEnemies(r.state.entities); trackOwn(r.state, res.events); }
        if (!session) {
          // 戦いが 動いている 時間だけ 数える（タブを はなれた ぶんは 数えすぎない）
          const n = nudgeRef.current;
          n.runMs += Math.min(dt, 250);
          if (n.runMs >= FIRST_NUDGE_MS && !n.opened && !n.shown) { n.shown = true; setFirstNudge(true); }
        }
        if (session) {
          session.recordChecksum(r.tick, stateChecksum(r.state));
          session.prune(r.tick);
          const st = session.status;
          if (st.kind !== netStatusRef.current.kind) {
            netStatusRef.current = st;
            forceRender(n => (n + 1) % 1000000);
          } else {
            netStatusRef.current = st;
          }
        }
        if (res.ticks > 0) forceRender(n => (n + 1) % 1000000);
      }
      // 期限切れの演出を掃除する
      const t = Date.now();
      setProjectiles(prev => (prev.length ? prev.filter(p => t - p.startedAt < p.duration) : prev));
      setHitFx(prev => (prev.length ? prev.filter(f => t - f.startedAt < f.duration) : prev));

      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [applyEvents]);

  // ポーズ解除時に、止まっていた分をまとめて進めてしまわないようにする
  useEffect(() => {
    if (!pausedRef.current) lastRealRef.current = 0;
  }, [battlePaused, briefingOpen]);

  /** 勝ったときの 💠（章・段・きょうの「💠 2ばい」・発電所） */
  const lootFor = (win: boolean): number => {
    if (!win) return 0;
    if (expedition?.loot) return Math.max(0, Math.round(expedition.loot(win, quizStatsRef.current)));
    const lootMult = hasBuff('DOUBLE_LOOT') ? 1 + buffVal('DOUBLE_LOOT') / 100 : 1;
    return Math.round(chapter.rewardCredits * TIER_INFO[tier].rewardMult * lootMult * (1 + creditBonus + (crystalBonus > 0 && quizStatsRef.current.perfect > 0 ? crystalBonus : 0)));
  };
  /** 勝ち負けが決まったときに入れた 💠 と ★（結果画面は これを出す） */
  const [settled, setSettled] = useState<{ gold: number; stars?: 1 | 2 | 3 } | null>(null);

  // 戦闘終了時：出撃した系統にXPを付与
  const xpGrantedRef = useRef(false);
  useEffect(() => {
    if (!battleResult || xpGrantedRef.current) return;
    xpGrantedRef.current = true;
    const families = simState.players[localPlayer].deployedFamilies;
    if (families.length > 0) {
      const events = grantBattleXp(families, battleResult === 'WIN');
      if (events.length > 0) setLevelUps(events);
    }
    // 収集（CW-4c）：図鑑・章の星・げきむず パーフェクト → バッジ・ネコの図鑑を決めなおす → 結果画面に「あたらしく 手に入れたもの」
    if (!isPvp) {
      try {
        const win = battleResult === 'WIN';
        const { answered, perfect } = quizStatsRef.current;
        const k = tierKey(chapter.id, tier);
        const prevStars = expedition ? 0 : useCampaignStore.getState().stars[k] ?? 0;
        const stars = win ? starsFor(answered, perfect) : undefined;
        const col = useCollectionStore.getState();
        const rb = col.recordBattle({
          chapterId: chapter.id, tier, win, stars, prevStars, answered, perfect,
          shields: shieldsBrokenRef.current, seen: [...dexSeenRef.current], defeated: { ...dexDefeatedRef.current },
          expedition: !!expedition,
        });
        const rf = refreshCollection(!expedition && win && stars && stars > prevStars ? { [k]: stars } : undefined);
        const after = useCollectionStore.getState();
        const badges = Object.entries(after.badges).filter(([id, t]) => t > (after.badgesSeen[id] ?? 0)).map(([id, t]) => ({ id, tier: t }));
        after.markBadgesSeen(badges.map(b => b.id));
        setGains({ coins: after.coinsTotal - coinsAtStartRef.current, badges, dex: [...rb.newDex, ...rf.cats] });
      } catch { /* 収集の記録で 戦いの結果を止めない */ }
      // 勝ちの 💠・章の記録（クリア・★・連敗）も ここで入れる（ボタンを待たない）。★の前の値を 収集が読んだあと
      const win = battleResult === 'WIN';
      const r = { gold: lootFor(win), stars: win ? starsFor(quizStatsRef.current.answered, quizStatsRef.current.perfect) : undefined };
      setSettled(r);
      onSettle?.(win, { gold: r.gold }, r.stars, { ...quizStatsRef.current });
    }
  }, [battleResult]);

  // ── 操作 → コマンド ──
  //
  // UIは状態を直接いじらない。必ずコマンドとして積み、simulateTick が処理する。
  // PvP ではこの issue() が LockstepSession.issue() に差し替わり、
  // 入力遅延ぶん未来の tick に予約されたうえで相手にも送られる。
  const issue = useCallback((cmd: SimCommand) => {
    const session = pvpRef.current?.session;
    if (session) {
      // 入力遅延ぶん未来の tick に予約され、同時に相手へも送られる
      session.issue(cmd, runnerRef.current!.tick);
    } else {
      providerRef.current.push(cmd);
    }
  }, []);

  // 開発のときだけ：画面の確かめ（Playwright）で 結果画面を出す。__cwEndBattle(true)＝勝ち・false＝負け（本番のビルドには入らない）
  useEffect(() => {
    if (!import.meta.env.DEV || isPvp) return;
    const w = window as unknown as { __cwEndBattle?: (win: boolean) => void; __cwGrantEnergy?: (n: number) => void; __cwHalveEnemyBase?: () => void };
    w.__cwEndBattle = (win: boolean) => issue({ type: 'SURRENDER', player: win ? 'P2' : localPlayer });
    // 確かめ用：ネコを たくさん 出して しかけの 予告を 見る（問題を とかずに エナジーを 足す道は 本番には 入らない）
    w.__cwGrantEnergy = (n: number) => issue({ type: 'GRANT_ENERGY', player: localPlayer, amount: n });
    // 確かめ用：敵の 基地の HP を 4割に して、章ボスの 変身（2だんめ）を すぐ 見る（本番には 入らない）
    w.__cwHalveEnemyBase = () => {
      const st = runnerRef.current?.state;
      if (!st) return;
      for (const e of st.entities) if (e.team === 'DEFENDER' && e.type === 'BUILDING' && e.subType !== 'WALL') e.hp = Math.max(1, e.maxHp * 0.4);
    };
    return () => { delete w.__cwEndBattle; delete w.__cwGrantEnergy; delete w.__cwHalveEnemyBase; };
  }, [issue, isPvp, localPlayer]);

  const handleGridClick = (x: number, y: number) => {
    const r = runnerRef.current!;
    if (r.state.result) return;

    if (buildMode !== null) {
      const cost = IN_BATTLE_BUILD_COSTS[buildMode] ?? 999;
      if (Math.floor(gold) < cost) { showMessage('エナジーがたりない！', 1400); setBuildMode(null); return; }
      if (!canDeployAt(r.state, r.statics, localPlayer, x, y)) {
        showMessage('ここには たてられない！ コアの ちかくに おこう', 1600); setBuildMode(null); return;
      }
      issue({ type: 'BUILD', player: localPlayer, building: buildMode, x, y });
      setBuildMode(null);
      return;
    }

    if (selectedSpell) {
      if (spellCounts[selectedSpell] <= 0) return;
      issue({ type: 'CAST_SPELL', player: localPlayer, spell: selectedSpell, x, y });
      setSelectedSpell(null);
      return;
    }

    if (selectedOrderTroopId) {
      if (isBlockedCell(r.state, r.statics, x, y)) return;
      issue({ type: 'MOVE_TO', player: localPlayer, entityId: selectedOrderTroopId, x, y });
      setSelectedOrderTroopId(null);
      return;
    }

    // 出撃
    if (!selectedTroopId) return;
    deployAt(selectedTroopId, x, y);
  };

  /** そのますに ネコを 出す（ますを えらんで 出すときも、同じ ネコの ボタンを もういちど 押したときも ここ） */
  const deployAt = (troopId: string, x: number, y: number) => {
    const r = runnerRef.current!;
    if (isBlockedCell(r.state, r.statics, x, y)) return;
    if (!canDeployAt(r.state, r.statics, localPlayer, x, y)) {
      showMessage(compact ? 'ここには 出せないよ！ 水色の ところに 出そう' : 'ここには 出せないよ！ コアや キャンプの まわりの 水色の ところから 出そう', 2200);
      return;
    }
    const line = r.cfg.unitStats[localPlayer][troopId];
    if (line && gold < Math.round(line.cost * r.cfg.costMult[localPlayer])) {
      showMessage('エナジーが たりない！ 問題カードを といて ためよう', 1600);
      return;
    }
    issue({ type: 'DEPLOY', player: localPlayer, troopId, x, y });
  };

  /**
   * 同じ ネコの ボタンを 2回 つづけて 押す（ダブルタップ）と、出せる ますの うち いちばん前（敵に 近い 列）で レーンの まん中に 近い ますに 出す（2026-12-15）。
   * 出せる ますが 無ければ いつもの 文。ますを えらんで 出す 今までの やりかたも そのまま。sim は さわらない（置く場所を えらぶだけ）。
   */
  const quickDeploy = (troopId: string) => {
    const r = runnerRef.current!;
    if (r.state.result) return;
    const lane = laneOf(reachCells, GRID_W);
    const mine = new Set<string>();
    for (const e of r.state.entities) if (e.type === 'TROOP' && e.team === TEAM_OF[localPlayer].troop && e.hp > 0) mine.add(`${Math.floor(e.x)},${Math.floor(e.y)}`);
    const cell = lane ? quickDeployCell(reachCells, { ...lane, occupied: mine, blocked: (x, y) => isBlockedCell(r.state, r.statics, x, y) }) : null;
    if (!cell) {
      showMessage(compact ? 'ここには 出せないよ！ 水色の ところに 出そう' : 'ここには 出せないよ！ コアや キャンプの まわりの 水色の ところから 出そう', 2200);
      return;
    }
    deployAt(troopId, cell.x, cell.y);
  };

  /** 出撃クールダウンの残り ms（表示用） */
  const deployCooldownLeftMs = (troopId: string): number => {
    const last = simState.players[localPlayer].deployCd[troopId];
    if (last === undefined) return 0;
    const cdMs = runner.cfg.unitStats[localPlayer][troopId]?.cooldownMs
      ?? runner.cfg.deployCooldownMs[localPlayer];
    const cdTicks = Math.max(1, Math.round(cdMs / TICK_MS));
    const leftTicks = cdTicks - (simState.tick - last);
    return Math.max(0, leftTicks * TICK_MS);
  };

  // Initialize cells
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      cells.push({ x, y });
    }
  }


  const buildingAccentColor: Record<string, string> = {
    TOWN_HALL: 'rgba(250,204,21,0.25)',
    WALL: 'rgba(148,163,184,0.2)',
    CANNON: 'rgba(239,68,68,0.25)',
    ARMY_CAMP: 'rgba(34,197,94,0.2)',
    GOLD_MINE: 'rgba(250,204,21,0.2)',
    HIDDEN_TESLA: 'rgba(34,211,238,0.2)',
  };

  return (
    <div ref={rootRef} className="cw-screen relative w-full min-h-[100dvh] h-[100dvh] flex flex-col overflow-hidden" style={{ background: 'var(--cw-bg-0)' }}>
       {/* High-quality micro-dynamic keyframes style definitions */}
       <style>{`
         @keyframes limb-swing-L {
           0%, 100% { transform: rotate(0deg); }
           50% { transform: rotate(26deg); }
         }
         @keyframes limb-swing-R {
           0%, 100% { transform: rotate(0deg); }
           50% { transform: rotate(-26deg); }
         }
         @keyframes head-bob {
           0%, 100% { transform: translateY(0px); }
           50% { transform: translateY(1.5px); }
         }
         @keyframes weapon-attack {
           0%, 100% { transform: rotate(0deg) translateY(0); }
           50% { transform: rotate(-45deg) translateY(-2px); }
         }
         @keyframes archer-pull {
           0%, 100% { transform: scale(1) translateX(0); }
           50% { transform: scale(1.1) translateX(-1px); }
         }
         @keyframes giant-fist {
           0%, 100% { transform: scale(1) translateY(0); }
           50% { transform: scale(1.2) translateY(2.5px); }
         }
         @keyframes pulse-ring {
           0% { transform: scale(0.95); opacity: 0.4; }
           50% { transform: scale(1.05); opacity: 0.75; }
           100% { transform: scale(0.95); opacity: 0.4; }
         }
         .anim-leg-L {
           animation: limb-swing-L 0.6s infinite ease-in-out;
         }
         .anim-leg-R {
           animation: limb-swing-R 0.6s infinite ease-in-out;
         }
         .anim-head {
           animation: head-bob 0.6s infinite ease-in-out;
         }
         .anim-attack-sword {
           animation: weapon-attack 0.3s infinite ease-in-out;
         }
         .anim-attack-bow {
           animation: archer-pull 0.35s infinite ease-in-out;
         }
         .anim-attack-fist {
           animation: giant-fist 0.4s infinite ease-in-out;
         }
         .animate-ping-slow {
           animation: pulse-ring 2s infinite ease-in-out;
         }
         @keyframes cw-aura-spin {
           0% { transform: rotate(0deg) scale(1.7); }
           100% { transform: rotate(360deg) scale(1.7); }
         }
         .cw-battle-aura {
           position: absolute; inset: 0; pointer-events: none; z-index: 0; opacity: 0.30;
           background: conic-gradient(from 0deg at 50% 50%,
             rgba(37,99,235,0) 0%, rgba(37,99,235,0.55) 18%, rgba(2,4,12,0) 34%,
             rgba(239,68,68,0.55) 62%, rgba(2,4,12,0) 80%, rgba(37,99,235,0) 100%);
           animation: cw-aura-spin 26s linear infinite;
           filter: blur(34px);
         }
         @keyframes cw-titan-breathe {
           0%, 100% { transform: scale(1); }
           50% { transform: scale(1.07); }
         }
         @keyframes cw-alien-float {
           0%, 100% { transform: translateY(0) rotate(-3deg); }
           50% { transform: translateY(-5px) rotate(3deg); }
         }
         @keyframes cw-quiz-idle {
           0%, 100% { transform: scale(1); }
           50% { transform: scale(1.06); }
         }
         @keyframes cw-shield-glow {
           0%, 100% { box-shadow: 0 0 10px rgba(103,232,249,0.6); }
           50% { box-shadow: 0 0 22px rgba(103,232,249,1); }
         }
         @keyframes cw-shield-ring {
           0%, 100% { opacity: 0.7; transform: scale(1); }
           50% { opacity: 1; transform: scale(1.06); }
         }
         @keyframes cw-quiz-urgent {
           0%, 100% { transform: scale(1) rotate(0deg); }
           25% { transform: scale(1.12) rotate(-4deg); }
           75% { transform: scale(1.12) rotate(4deg); }
         }
         @keyframes cw-meteor-warn {
           0%, 100% { opacity: 0.30; transform: scale(0.9); }
           50% { opacity: 0.75; transform: scale(1.04); }
         }
         @keyframes cw-meteor-scan {
           0% { transform: rotate(0deg); }
           100% { transform: rotate(360deg); }
         }
         @keyframes cw-meteor-comet-trail {
           0%, 100% { opacity: 0.6; }
           50% { opacity: 1; }
         }
         @keyframes cw-meteor-shock-ring {
           0% { transform: scale(0.2); opacity: 0.9; }
           100% { transform: scale(1); opacity: 0; }
         }
         @keyframes cw-meteor-debris {
           0% { transform: translate(0, 0) rotate(0deg) scale(1); opacity: 1; }
           100% { transform: translate(var(--dx), var(--dy)) rotate(180deg) scale(0.3); opacity: 0; }
         }
         @keyframes cw-meteor-scorch-fade {
           0% { opacity: 0.85; }
           100% { opacity: 0; }
         }
         @keyframes cw-meteor-flash {
           0% { opacity: 1; transform: scale(0.6); }
           100% { opacity: 0; transform: scale(1.6); }
         }
         @media (prefers-reduced-motion: reduce) {
           .cw-battle-aura, .cw-meteor-ring, .cw-meteor-scan, .cw-meteor-comet,
           .cw-meteor-shock, .cw-meteor-debris-bit, .cw-meteor-scorch, .cw-meteor-flash,
           [style*="cw-titan-breathe"], [style*="cw-alien-float"] {
             animation: none !important;
           }
         }
         .building-3d {
           box-shadow:
             inset -3px -3px 6px rgba(0,0,0,0.5),
             inset 2px 2px 4px rgba(255,255,255,0.08),
             2px 4px 8px rgba(0,0,0,0.6);
         }
       `}</style>

       {/* 上の帯：章・段・脅威・⚡・たいきゃく */}
       {compact ? (
         // スマホ縦：章・⚡・たいけん（体験版だけ）・たいきゃく（上の すみ・かくにんつき）・？ だけ。段・脅威は 戦場の 左上の 小さな 札に
         <TitleBar
           title={expedition ? <span className="inline-flex items-center gap-2"><Icon name={expedition.ruleIcon} size={24} />{expedition.label ?? '遠征'}</span> : `第${chapter.no}章`}
           subtitle={chapter.title}
           className="!z-50 !px-3 !gap-2 !py-0.5 !min-h-[50px]"
           noTrial
           data-testid="battle-topbar"
           help={isPvp ? undefined : 'sortie'}
           right={<>
             <span data-guide="energy"><StatPill icon="energy" value={Math.floor(gold)} label="エナジー" data-testid="energy" /></span>
             {!isPvp && isTrial() && (
               // 体験版：小さな「たいけん」。押すと「おわる？」に かわる（もういちど 押すと 体験を おわる）。4秒で もとに もどる
               <button type="button" data-testid="trial-chip-battle" aria-label={trialAsk ? 'たいけんを おわる' : 'たいけんばん。きろくは のこらないよ'}
                 onClick={() => { if (trialAsk) endTrial(); else setTrialAsk(true); }}
                 className={`cw-btn cw-press cw-btn-secondary ${trialAsk ? 'cw-tone-danger' : 'cw-tone-reward'} min-h-[44px] px-2.5 text-cw-14 flex-shrink-0`}
                 style={{ color: 'var(--tone)', boxShadow: 'var(--tone-lit)' }}>
                 {trialAsk ? 'おわる？' : 'たいけん'}
               </button>
             )}
             <Button variant="secondary" size="sm" className="!px-0 !min-w-[44px] w-[44px] flex-shrink-0" aria-label="たいきゃく する" data-testid="retreat"
               onClick={() => { setRetreatAsk(true); if (!isPvp) setBattlePaused(true); }}>
               <Icon name="back" size={22} />
             </Button>
           </>}
         />
       ) : (
       <TitleBar
         title={expedition ? <span className="inline-flex items-center gap-2"><Icon name={expedition.ruleIcon} size={28} />{expedition.label ?? '遠征'}</span> : `第${chapter.no}章`}
         subtitle={chapter.title}
         className="!z-50"
         data-testid="battle-topbar"
         help={isPvp ? undefined : 'sortie'}
         right={<>
           {tier !== 'normal' && <Chip tone={tier === 'hard' ? 'rare' : 'danger'}>{TIER_INFO[tier].label}</Chip>}
           {expedition && (
             <span data-testid="expedition-enemy-level" title="てきの つよさは きみの ネコの レベルに あわせて きまるよ">
               <Chip tone="danger">てき Lv.{expedition.enemyLevel}</Chip>
             </span>
           )}
           {threat >= 1 && (
             <span title={`手持ちが育っているぶん、敵も強くなっているよ（+${threatPct}%）`}>
               <Chip tone="danger"><Icon name="warn" size={16} />脅威 Lv.{threat}</Chip>
             </span>
           )}
           {assistLevel > 0 && <Chip tone="growth">{ASSIST_LEVELS[assistLevel].label}</Chip>}
           {selectedSpell && <Chip tone="action">まほうを おく 場所を タップ</Chip>}
           <span data-guide="energy"><StatPill icon="energy" value={Math.floor(gold)} label="エナジー" data-testid="energy" /></span>
           <Button variant="secondary" size="sm" onClick={() => onEndBattle(false, { gold: 0 })}>
             たいきゃく する
           </Button>
         </>}
       />
       )}

       {/* 問題カード（戦闘の主役の操作）。エナジーは自動ではたまらず、カードを解いて手に入れる。
           解いている間は戦闘を止める（対戦のときは止めない）。 */}
       {quizSubtopics.length > 0 && !battleResult && !briefingOpen && (
         <ProblemCards
           unitKeys={quizSubtopics}
           weakFirst={weakFirst}
           baseReward={Math.round(QUIZ_BASE_REWARD * (1 + (isPvp ? 0 : buffVal('GOLD_BOOST')) / 100))}
           poor={Math.floor(gold) < runner.cfg.minTroopCost[localPlayer]}
           onOpenChange={(open) => { setQuizOpen(open); setBattlePaused(open); if (open) { nudgeRef.current.opened = true; setFirstNudge(false); } }}
           firstNudge={firstNudge}
           onReward={(en) => issue({ type: 'GRANT_ENERGY', player: localPlayer, amount: en })}
           onAnswered={(item, perfect) => {
             quizStatsRef.current.answered += 1;
             if (perfect) quizStatsRef.current.perfect += 1;
             grantStudyReward(perfect, item, formation);
             expedition?.onAnswered?.(item.unitKey, perfect);
           }}
           shieldLayers={shieldLayers}
           onShieldBreak={() => { shieldsBrokenRef.current += 1; issue({ type: 'BREAK_SHIELD', player: localPlayer }); }}
           cardLimit={isPvp ? null : activeCardLimit}
           focus={expedition?.focus}
           onSwap={isPvp ? undefined : (nth) => issue({ type: 'PENALTY_SPAWN', player: localPlayer, count: swapEnemyCount(nth) })}
           strip={compact}
         />
       )}

       {/* 戦闘中の ひとこと通知 */}
       {!compact && triggerMessage && (
         <div role="status" data-testid="battle-notice" className="cw-panel cw-panel-strong cw-enter absolute top-[76px] left-1/2 -translate-x-1/2 z-50 text-cw-14 font-bold py-2 px-5 rounded-cw-pill max-w-[92vw] text-center"
           style={{ color: 'var(--cw-fg)', boxShadow: 'var(--cw-lit-reward)' }}>
           {triggerMessage}
         </div>
       )}

       {/* ── 通信状態の表示（PvPのみ）──
           ロックステップは相手待ちで画面が止まる。無言のフリーズは
           いちばん悪い体験なので、何が起きているかを必ず言葉で出す。 */}
       {isPvp && netStatusRef.current.kind !== 'RUNNING' && (
         <div className="absolute inset-0 z-[200] flex items-center justify-center p-4" style={{ background: 'rgba(10,5,32,0.78)' }}>
           <Panel strong className="text-center max-w-sm w-full" style={{ boxShadow: `${netStatusRef.current.kind === 'WAITING' ? 'var(--cw-lit-reward)' : 'var(--cw-lit-danger)'}` }}>
             {netStatusRef.current.kind === 'WAITING' && (
               <>
                 <div className="text-cw-20 font-extrabold mb-1" style={{ color: 'var(--cw-reward)' }}>あいてを まっています…</div>
                 <div className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>
                   つうしんが すこし おそいみたい。そのまま まってね
                   （{Math.round(netStatusRef.current.waitingMs / 1000)}びょう）
                 </div>
               </>
             )}
             {netStatusRef.current.kind === 'DROPPED' && (
               <>
                 <div className="text-cw-20 font-extrabold mb-1" style={{ color: 'var(--cw-danger)' }}>あいてと せつだんされました</div>
                 <div className="text-cw-14 mb-4" style={{ color: 'var(--cw-fg-2)' }}>
                   あいての つうしんが とぎれたため、この しょうぶは ここまでです。
                 </div>
                 <Button size="md" onClick={() => onEndBattle(true, { gold: 0 })}>もどる</Button>
               </>
             )}
             {netStatusRef.current.kind === 'DESYNC' && (
               <>
                 <div className="text-cw-20 font-extrabold mb-1" style={{ color: 'var(--cw-danger)' }}>しあいを ちゅうだんしました</div>
                 <div className="text-cw-14 mb-4" style={{ color: 'var(--cw-fg-2)' }}>
                   ふたりの がめんで ちがう けっかに なってしまったため、
                   ひきわけで しゅうりょうします。（tick {netStatusRef.current.tick}）
                 </div>
                 <Button size="md" onClick={() => onEndBattle(false, { gold: 0 })}>もどる</Button>
               </>
             )}
           </Panel>
         </div>
       )}

       {/* Battle Stage */}
       <div
         className="flex-1 relative overflow-hidden flex items-center justify-center"
         data-guide="field"
         style={{
           ...(compact ? { order: 1, minHeight: 0 } : null),
           backgroundImage: 'radial-gradient(1px 1px at 20% 30%, rgba(255,255,255,0.6) 0, transparent 100%), radial-gradient(1px 1px at 70% 60%, rgba(255,255,255,0.5) 0, transparent 100%), radial-gradient(1px 1px at 40% 80%, rgba(34,211,238,0.5) 0, transparent 100%), radial-gradient(1.5px 1.5px at 85% 20%, rgba(168,85,247,0.5) 0, transparent 100%)',
           backgroundColor: 'var(--cw-bg-1)',
         }}
       >
        {/* 青⇄赤の回転オーラ（CAT-WARS 世界観の動的バックドロップ） */}
        <div className="cw-battle-aura" />
        {/* contentSize を渡すと盤面が表示領域に自動で収まる（iPad 横向きで下が切れていた対策） */}
        <PinchZoomLayer contentSize={{ width: GRID_W * 40, height: GRID_H * 40 }} minScale={0.25} compact={compact} hideHint={!!triggerMessage}>
          {/* ISOMETRIC CONTAINER */}
          <div
            className="relative iso-container shadow-2xl"
            style={{
                width: GRID_W * 40,
                height: GRID_H * 40,
                backgroundColor: 'rgba(10,14,26,0.5)'
            }}
          >
            {/* Terrain Layer */}
            {battleMap && <TerrainLayer terrain={battleMap.terrain} />}

            {/* 研究所「グラフ観測ステーション」：敵が 出てくる 場所と 時間の よこく（見た目だけ） */}
            {!isPvp && !battleResult && <SpawnForecast state={simState} cfg={runner.cfg} />}

            {/* ネコを出せる場所（コア・キャンプの まわり）。うすい水色。ネコを えらんでいるときは すこし 濃く */}
            {!battleResult && reachCells.map(c => (
              <div key={`reach-${c.x}-${c.y}`} aria-hidden data-testid="reach-cell"
                className={`absolute w-10 h-10 pointer-events-none cw-tone-action cw-reach ${selectedTroopId ? 'is-armed' : ''}`}
                style={{ left: c.x * 40, top: c.y * 40, zIndex: 1 }} />
            ))}

            {/* Clickable Grid Layer */}
            {cells.map(cell => (
                 <div 
                    key={`grid-${cell.x}-${cell.y}`}
                    className={`absolute w-10 h-10 border border-white/5 transition-colors ${
                      selectedSpell ? 'hover:bg-purple-500/35 cursor-crosshair' :
                      buildMode ? 'hover:bg-[#22d3ee]/20 cursor-cell' : 'hover:bg-white/15'
                    }`}
                    style={{ left: cell.x * 40, top: cell.y * 40 }}
                    onClick={() => handleGridClick(cell.x, cell.y)}
                 />
            ))}

            {/* Active spells ring indicators on isometric perspective */}
            {activeSpells.filter(s => Date.now() < s.endTime).map(s => (
              <div
                 key={s.id}
                 className={`absolute rounded-full border-4 animate-ping-slow flex items-center justify-center`}
                 style={{
                    left: (s.x - 1.5) * 40,
                    top: (s.y - 1.5) * 40,
                    width: 140, // spell boundary
                    height: 140,
                    zIndex: 10,
                    pointerEvents: 'none',
                    borderColor: s.type === 'HEAL' ? 'rgba(16,185,129,0.7)' : 'rgba(139,92,246,0.7)',
                    background: s.type === 'HEAL' ? 'rgba(16,185,129,0.12)' : 'rgba(139,92,246,0.12)',
                    boxShadow: s.type === 'HEAL' 
                      ? 'inset 0 0 15px rgba(16,185,129,0.4), 0 0 15px rgba(16,185,129,0.4)' 
                      : 'inset 0 0 15px rgba(139,92,246,0.4), 0 0 15px rgba(139,92,246,0.4)'
                 }}
              >
                <span className="text-cw-12 font-black flex items-center gap-1 rounded-cw-pill px-2" style={{ background: 'var(--cw-surface-strong)', color: s.type === 'HEAL' ? 'var(--cw-growth)' : 'var(--cw-cat)' }}>
                  <Icon name={s.type === 'HEAL' ? 'heal' : 'rage'} size={16} />{s.type === 'HEAL' ? 'かいふく' : 'げきおこ'}
                </span>
              </div>
            ))}

            {/* Render flying projectiles overlay perfectly positioned */}
            {projectiles.map(p => {
              const elapsed = Date.now() - p.startedAt;
              const pct = Math.min(1, elapsed / p.duration);
              const curX = p.fromX + (p.toX - p.fromX) * pct;
              const curY = p.fromY + (p.toY - p.fromY) * pct;

              if (p.type === 'TESLA') {
                return (
                  <svg key={p.id} className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" style={{ zIndex: 60 }}>
                    <line 
                      x1={p.fromX * 40 + 20} y1={p.fromY * 40 + 20} 
                      x2={p.toX * 40 + 13} y2={p.toY * 40 + 16} 
                      stroke="#22d3ee" 
                      strokeWidth="3.2" 
                      strokeDasharray="4,2"
                      className="animate-pulse"
                    />
                    <line 
                      x1={p.fromX * 40 + 20} y1={p.fromY * 40 + 20} 
                      x2={p.toX * 40 + 13} y2={p.toY * 40 + 16} 
                      stroke="#ffffff" 
                      strokeWidth="1.2" 
                    />
                  </svg>
                );
              } else {
                return (
                  <div 
                    key={p.id}
                    className="absolute w-3.5 h-3.5 bg-gradient-to-r from-amber-500 to-amber-700 border border-black rounded-full shadow-lg z-50 flex items-center justify-center pointer-events-none"
                    style={{
                      left: curX * 40 + 13,
                      top: curY * 40 + 16
                    }}
                  >
                    <span className="w-1.5 h-1.5 bg-yellow-200 rounded-full animate-ping" />
                  </div>
                );
              }
            })}

            {/* 移動命令の矢印（うすい赤）＋ 遠距離攻撃のビーム */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" style={{ zIndex: 58 }}>
              <defs>
                <marker id="moveArrowHead" markerWidth="6" markerHeight="6" refX="4.5" refY="3"
                  orient="auto" markerUnits="strokeWidth">
                  <path d="M0,0 L6,3 L0,6 Z" fill="rgba(248,113,113,0.55)" />
                </marker>
              </defs>
              {entities
                .filter(e => e.type === 'TROOP' && e.team === 'ATTACKER' && e.customTarget && e.hp > 0)
                .map(e => (
                  <line
                    key={`mv-${e.id}`}
                    x1={e.x * 40 + 20} y1={e.y * 40 + 20}
                    x2={e.customTarget!.x * 40 + 20} y2={e.customTarget!.y * 40 + 20}
                    stroke="rgba(248,113,113,0.45)" strokeWidth="2.5"
                    strokeDasharray="6,4" strokeLinecap="round"
                    markerEnd="url(#moveArrowHead)"
                  />
                ))}
              {hitFx.filter(f => f.kind === 'BOLT').map(f => {
                const t = Math.min(1, (Date.now() - f.startedAt) / f.duration);
                return (
                  <line key={f.id}
                    x1={f.fromX * 40 + 20} y1={f.fromY * 40 + 20}
                    x2={f.x * 40 + 20} y2={f.y * 40 + 20}
                    stroke={f.color} strokeWidth={3 * (1 - t) + 0.5} strokeLinecap="round"
                    style={{ opacity: 1 - t, filter: `drop-shadow(0 0 3px ${f.color})` }}
                  />
                );
              })}
            </svg>

            {/* 攻撃ヒットの華やかなエフェクト（斬撃・衝撃・遠距離スパーク） */}
            {hitFx.map(f => {
              const t = Math.min(1, (Date.now() - f.startedAt) / f.duration);
              const cx = f.x * 40 + 20;
              const cy = f.y * 40 + 20;
              if (f.kind === 'SHOCK') {
                const size = 18 + t * 52;
                return (
                  <div key={f.id} className="absolute rounded-full pointer-events-none"
                    style={{
                      left: cx - size / 2, top: cy - size / 2, width: size, height: size,
                      border: `3px solid ${f.color}`, opacity: 0.8 * (1 - t),
                      boxShadow: `0 0 12px ${f.color}`, zIndex: 59,
                    }} />
                );
              }
              if (f.kind === 'BOLT') {
                const s = 10 * (1 - t) + 4;
                return (
                  <div key={f.id} className="absolute rounded-full pointer-events-none"
                    style={{
                      left: cx - s / 2, top: cy - s / 2, width: s, height: s,
                      background: f.color, opacity: 1 - t,
                      boxShadow: `0 0 8px ${f.color}`, zIndex: 59,
                    }} />
                );
              }
              // SLASH: 斜めに走る斬撃の光
              const len = 26 + t * 8;
              return (
                <div key={f.id} className="absolute pointer-events-none"
                  style={{
                    left: cx, top: cy, width: len, height: 4,
                    background: `linear-gradient(90deg, transparent, ${f.color}, transparent)`,
                    borderRadius: 4, opacity: 1 - t,
                    transform: `translate(-50%,-50%) rotate(-35deg) scaleX(${0.6 + t})`,
                    boxShadow: `0 0 8px ${f.color}`, zIndex: 59,
                  }} />
              );
            })}

            {/* 流星の予告 → 落下 → 着弾。絵文字1個の「スタンプ感」を避け、
                レーダー走査・カウントダウンリング・彗星の落下軌道・爆発の衝撃波と
                デブリ・こげ跡まで多層のエフェクトで表現する（既存のBOLT/SHOCKヒット演出と
                同じ「発光レイヤーの重ね合わせ」手法に統一）。 */}
            {meteors.map(m => {
              const now2 = Date.now();
              const impacted = now2 >= m.impactAt;
              const sinceImpact = now2 - m.impactAt;
              const size = m.zone.radius * 2 * 40;
              const cx = m.zone.x * 40 + 20;
              const cy = m.zone.y * 40 + 20;
              const left = cx - size / 2;
              const top = cy - size / 2;
              const totalMs = Math.max(1, m.impactAt - m.warnedAt);
              const prog = Math.min(1, (now2 - m.warnedAt) / totalMs);
              // カウントダウンリング: 残り時間が減るほど円が閉じていく（conic-gradientで残量を表現）
              const remainDeg = Math.max(0, 360 * (1 - prog));

              if (!impacted) {
                // 彗星は画面外(右上)から目標地点へ、予告時間ぶんかけて落ちてくる
                const cometStartX = cx + 150;
                const cometStartY = cy - 150;
                const cometX = cometStartX + (cx - cometStartX) * prog;
                const cometY = cometStartY + (cy - cometStartY) * prog;
                return (
                  <React.Fragment key={m.id}>
                    {/* 地面のターゲットサークル（レーダー走査つき） */}
                    <div className="absolute rounded-full pointer-events-none cw-meteor-ring"
                      style={{
                        left, top, width: size, height: size, zIndex: 56,
                        border: '2px dashed rgba(251,146,60,0.85)',
                        background: `radial-gradient(circle, rgba(251,146,60,${0.08 + prog * 0.18}), transparent 72%)`,
                        boxShadow: '0 0 16px rgba(251,146,60,0.5)',
                        animation: 'cw-meteor-warn 0.6s ease-in-out infinite',
                      }}>
                      {/* カウントダウンリング（残り時間ぶんだけ光の弧が残る） */}
                      <div className="absolute inset-[3px] rounded-full pointer-events-none"
                        style={{
                          background: `conic-gradient(rgba(254,215,170,0.95) ${remainDeg}deg, transparent ${remainDeg}deg)`,
                          WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
                          mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
                        }} />
                      {/* レーダー走査線 */}
                      <div className="absolute inset-0 cw-meteor-scan" style={{ animation: 'cw-meteor-scan 1.1s linear infinite' }}>
                        <div style={{
                          position: 'absolute', left: '50%', top: '50%', width: '50%', height: 2,
                          background: 'linear-gradient(90deg, rgba(251,191,36,0.9), transparent)',
                          transformOrigin: '0 50%',
                        }} />
                      </div>
                    </div>
                    {/* 落下中の彗星本体（尾を引きながら目標へ接近） */}
                    <div className="absolute pointer-events-none cw-meteor-comet"
                      style={{
                        left: cometX, top: cometY, zIndex: 62,
                        width: 14, height: 14, borderRadius: '9999px',
                        transform: 'translate(-50%,-50%)',
                        background: 'radial-gradient(circle, #fff7ed, #fb923c 55%, #c2410c 85%)',
                        boxShadow: '0 0 14px rgba(251,146,60,0.95), 0 0 28px rgba(251,146,60,0.55)',
                        animation: 'cw-meteor-comet-trail 0.4s ease-in-out infinite',
                      }}>
                      <div style={{
                        position: 'absolute', right: '90%', top: '50%', width: 46, height: 5,
                        background: 'linear-gradient(90deg, transparent, rgba(251,191,36,0.75))',
                        transform: `translateY(-50%) rotate(${Math.atan2(cometY - cometStartY, cometX - cometStartX) * 180 / Math.PI}deg)`,
                        transformOrigin: '100% 50%',
                        borderRadius: 4,
                      }} />
                    </div>
                  </React.Fragment>
                );
              }

              // ── 着弾: 衝撃波リング×2 + フラッシュ + 放射状デブリ + じわっと消えるこげ跡 ──
              const debris = Array.from({ length: 8 }, (_, i) => {
                const ang = (i / 8) * Math.PI * 2;
                const dist = size * 0.6;
                return { dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist, ang };
              });
              return (
                <React.Fragment key={m.id}>
                  {/* こげ跡（一番下のレイヤー・ゆっくり消える） */}
                  <div className="absolute rounded-full pointer-events-none cw-meteor-scorch"
                    style={{
                      left: cx - size * 0.55, top: cy - size * 0.55, width: size * 1.1, height: size * 1.1, zIndex: 20,
                      background: 'radial-gradient(circle, rgba(40,20,10,0.55), transparent 70%)',
                      animation: 'cw-meteor-scorch-fade 0.9s ease-out forwards',
                    }} />
                  {/* フラッシュ */}
                  {sinceImpact < 220 && (
                    <div className="absolute rounded-full pointer-events-none cw-meteor-flash"
                      style={{
                        left: cx - size * 0.5, top: cy - size * 0.5, width: size, height: size, zIndex: 63,
                        background: 'radial-gradient(circle, #fffbeb, #fde68a 40%, transparent 72%)',
                        animation: 'cw-meteor-flash 0.22s ease-out forwards',
                      }} />
                  )}
                  {/* 衝撃波リング（2重） */}
                  {[0, 120].map(delay => (
                    <div key={delay} className="absolute rounded-full pointer-events-none cw-meteor-shock"
                      style={{
                        left, top, width: size, height: size, zIndex: 61,
                        border: '3px solid rgba(255,224,178,0.9)',
                        animation: `cw-meteor-shock-ring 0.6s ease-out ${delay}ms forwards`,
                      }} />
                  ))}
                  {/* 放射状デブリ */}
                  {sinceImpact < 500 && debris.map((d, i) => (
                    <div key={i} className="absolute pointer-events-none cw-meteor-debris-bit"
                      style={{
                        left: cx, top: cy, zIndex: 62,
                        width: 8, height: 8, borderRadius: 2,
                        background: i % 2 === 0 ? '#fb923c' : '#fde68a',
                        transform: `rotate(${(d.ang * 180) / Math.PI}deg)`,
                        boxShadow: '0 0 6px rgba(251,146,60,0.8)',
                        ['--dx']: `${d.dx}px`, ['--dy']: `${d.dy}px`,
                        animation: 'cw-meteor-debris 0.5s ease-out forwards',
                      } as React.CSSProperties}
                    />
                  ))}
                </React.Fragment>
              );
            })}

            {/* ステージの しかけ・ボスの スキル：予告の 印と 続いている ぬま・どく・通行止め・あらし（FxParts.tsx） */}
            {!isPvp && runner.cfg.stageFx && <FxLayer defs={runner.cfg.stageFx} fx={simState.fx} tick={simState.tick} />}

            {/* 章の ボス（敵の 大将）：コアの うしろに 大きく 立つ。見た目だけ（当たりも タップも ない）。2だんめで 大きく なる */}
            {!isPvp && !expedition && bossSprite(chapter.id) && (() => {
              const core = entities.find(e => e.team === 'DEFENDER' && e.type === 'BUILDING' && e.subType === BuildingType.TOWN_HALL && e.hp > 0);
              if (!core) return null;
              const phase2 = (simState.fx?.p2T0 ?? -1) >= 0;
              const size = commanderDrawSize(chapter.no, { tier, phase2, compact });
              return (
                <img src={bossSprite(chapter.id)} alt="" aria-hidden draggable={false}
                  data-testid="commander-art" data-draw-size={size} data-phase2={phase2 ? '1' : undefined}
                  className="absolute pointer-events-none select-none"
                  style={{
                    left: core.x * 40 + 40 - size / 2, top: core.y * 40 - 18 - size, width: size, height: size,
                    maxWidth: 'none', objectFit: 'contain', zIndex: 2, transition: 'width .4s, height .4s, left .4s, top .4s',
                    filter: phase2
                      ? 'drop-shadow(0 0 10px var(--cw-danger)) drop-shadow(0 0 4px var(--cw-danger))'
                      : 'drop-shadow(0 4px 6px rgba(10,5,32,0.8))',
                  }} />
              );
            })()}

            {/* Entities Render sorted correctly */}
            {entities
                .sort((a, b) => (a.y - b.y) || (a.x - b.x)) // 手前（下）ほど あとに 描く
                .map(e => {
                if (e.isHidden) {
                  // かくれた トラップは 見せない。じぶんの くりかえす トラップ だけは「地面に もぐった」見た目で 出す
                  if (e.trapUntil === undefined || playerOf(e) !== localPlayer) return null;
                  const rechargeMs = runner.cfg.trapCycle?.[localPlayer]?.rechargeMs ?? 1;
                  return <TrapBurrowed key={e.id} x={e.x} y={e.y} charge={1 - Math.max(0, e.trapUntil - simState.tick) * TICK_MS / rechargeMs} />;
                }

                let width = 28;
                let height = 32;
                let bgStyle = "";
                
                if (e.type === 'BUILDING') {
                   const bStats = BUILDING_STATS[e.subType as BuildingType];
                   width = (bStats?.width || 1) * 40;
                   height = (bStats?.height || 1) * 40;
                   bgStyle = bStats?.color || 'bg-gray-500';
                } else {
                   // 体格は系統ごとに定義した bodySize から決める（1マス=40px）。
                   // タンクはマスをはみ出す大柄、高速系は小さく、ボスは圧倒的に大きい。
                   const fam = CHARACTER_BY_ID[e.subType];
                   if (fam) {
                      width = fam.bodySize;
                      height = Math.round(fam.bodySize * 1.15);
                   } else if (e.subType === 'titan') {
                      width = 110;
                      height = 120;
                   } else if (e.subType === ALIEN_STATS.subType) {
                      width = ALIEN_STATS.bodySize;
                      height = Math.round(ALIEN_STATS.bodySize * 1.15);
                   } else if (e.subType === 'skeleton') {
                      width = 24;
                      height = 28;
                   } else {
                      width = 28;
                      height = 32;
                   }
                }

                const isDamaged = damagedEntities.has(e.id);
                // 絵の 大きさは 表示だけ（utils/drawSize.ts）。sim の座標・当たり・箱の大きさは そのまま。足もとの 高さを そろえる
                const isTroop = e.type === 'TROOP';
                const draw = !isTroop ? 0 : unitDrawSize(e, {
                  stage: e.team === 'ATTACKER' ? getStage(e.subType) : 1,
                  legendFamily: legendFamRef.current,
                  regionBoss: !!expedition?.bossUnitArt,
                  tier, compact,
                  phase2: !isPvp && (simState.fx?.p2T0 ?? -1) >= 0,
                });
                // タップできる 広さは 絵より せまく（大きい絵が となりの マスを ふさがない）。絵そのものは pointer-events なし
                const hitW = Math.min(draw, Math.max(64, width));
                const hitH = Math.min(draw, Math.max(72, height));
                const footInBox = height / 2 + UNIT_FOOT;
                // HPバー・しるし：絵の 上に そろえ、ほかの 絵に かくれない 別の 層に 置く（盤面の 上はしでは はみ出さない）
                const barW = isTroop ? Math.max(Math.min(width, 80), Math.min(80, Math.round(draw * 0.6))) : width;
                const barLeft = isTroop ? e.x * 40 + 20 - barW / 2 : e.x * 40;
                const barTop = isTroop ? Math.max(18, e.y * 40 + 20 + UNIT_FOOT - draw) : e.y * 40;
                const depth = isTroop ? 32 + Math.floor(e.y) : Math.floor(e.x + e.y);

                return (
                  <React.Fragment key={e.id}>
                    <div
                        className={`absolute flex items-center justify-center transition-transform iso-item
                            ${e.type === 'BUILDING' ? `building-3d rounded-md border border-white/5 ${bgStyle}` : 'bg-transparent'}
                            ${isDamaged ? 'animate-shake hit-flash scale-105' : ''}
                            ${e.team === 'ATTACKER_BUILDING' ? 'ring-2 ring-[#22d3ee]/50' : ''}
                        `}
                        style={{
                            // 施設はマスの左上に合わせる。キャラは体格がまちまちなので、
                            // マスの中心を基準にそろえる（大型が右下にずれて見えるのを防ぐ）。
                            left: e.type === 'BUILDING' ? e.x * 40 : e.x * 40 + 20 - width / 2,
                            top:  e.type === 'BUILDING' ? e.y * 40 : e.y * 40 + 20 - height / 2,
                            width: width,
                            height: height,
                            // 手前（下）の キャラを 前に（手前奥の順）。施設は 今までどおり
                            zIndex: depth,
                            ...(e.type === 'BUILDING' ? {
                              background: buildingAccentColor[e.subType as string] ?? 'rgba(255,255,255,0.05)',
                              boxShadow: e.team === 'ATTACKER_BUILDING'
                                ? 'inset -3px -3px 6px rgba(0,0,0,0.5), inset 2px 2px 4px rgba(255,255,255,0.1), 0 0 8px rgba(34,211,238,0.4)'
                                : 'inset -3px -3px 6px rgba(0,0,0,0.5), inset 2px 2px 4px rgba(255,255,255,0.08), 2px 4px 8px rgba(0,0,0,0.6)',
                            } : {}),
                        }}
                        onClick={(ev) => {
                          // 自軍のネコ → 選択（もう一度押すと解除）
                          if (e.team === 'ATTACKER' && e.type === 'TROOP') {
                            ev.stopPropagation();
                            setSelectedOrderTroopId(prev => prev === e.id ? null : e.id);
                            return;
                          }
                          // ⑤ ネコを選んだ状態で敵（キャラ・施設）をタップ → そいつを狙わせる。
                          // 「どこへ行くか」だけでなく「なにを狙うか」を指示できるようにする。
                          if (selectedOrderTroopId && e.team !== 'ATTACKER' && e.team !== 'ATTACKER_BUILDING') {
                            ev.stopPropagation();
                            issue({ type: 'FOCUS', player: localPlayer, entityId: selectedOrderTroopId, targetId: e.id });
                            setSelectedOrderTroopId(null);
                          }
                        }}
                    >
                        {e.type === 'BUILDING' ? (
                          <div className="flex flex-col items-center w-full h-full relative">
                            <img
                              src={FACILITY_SPRITE[e.subType as BuildingType] ?? `/assets/sprites/${(e.subType as string).toLowerCase().replace(/_/g, '-')}.png`}
                              alt={e.subType as string}
                              style={{
                                width: '100%', height: '100%',
                                objectFit: 'contain',
                                imageRendering: 'crisp-edges',
                                filter: e.team === 'ATTACKER_BUILDING'
                                  ? 'drop-shadow(0 0 5px rgba(34,211,238,0.7)) brightness(1.1)'
                                  : e.hp < e.maxHp * 0.3
                                  ? 'brightness(0.6) sepia(1) saturate(3) hue-rotate(-20deg)'
                                  : undefined,
                              }}
                              draggable={false}
                            />
                            {e.subType === BuildingType.HIDDEN_TESLA && (
                              <span aria-label="活性中" className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full" style={{ background: 'var(--cw-action)', boxShadow: '0 0 8px var(--cw-action)' }} />
                            )}
                          </div>
                        ) : (
                          <>
                          <div aria-hidden className="absolute" data-testid="unit-hit"
                            style={{ left: (width - hitW) / 2, top: footInBox - hitH, width: hitW, height: hitH }} />
                          <div className="absolute flex items-end justify-center pointer-events-none"
                            data-testid="unit-art" data-draw-size={draw} data-sub={e.subType} data-team={e.team}
                            style={{ left: (width - draw) / 2, top: footInBox - draw, width: draw, height: draw }}>
                            {e.subType === 'skeleton' && (
                              <div className="absolute w-4 h-1.5 bg-blue-900/40 rounded-full bottom-0 left-1/2 -translate-x-1/2 blur-[1px]" />
                            )}
                            {(() => {
                              // 中立勢力（エイリアン・ヌシ）はネコではないので、専用スプライトを使う。
                              // 絵文字1文字だと「スタンプ感」が出るため、生成した専用イラストに
                              // 発光・浮遊アニメーションを重ねてリッチに見せる。
                              if (e.team === 'NEUTRAL') {
                                const isTitan = e.subType === 'titan';
                                return (
                                  <div className="w-full h-full flex items-center justify-center select-none relative"
                                    style={{ animation: isTitan ? 'cw-titan-breathe 2.6s ease-in-out infinite' : 'cw-alien-float 1.4s ease-in-out infinite' }}>
                                    <div className="absolute rounded-full pointer-events-none"
                                      style={{
                                        inset: isTitan ? -14 : -6,
                                        background: isTitan
                                          ? 'radial-gradient(circle, rgba(168,85,247,0.35), transparent 70%)'
                                          : 'radial-gradient(circle, rgba(192,132,252,0.4), transparent 70%)',
                                        filter: 'blur(4px)',
                                      }} />
                                    <img
                                      src={charSpriteByName(isTitan ? 'titan-1' : 'alien-1')}
                                      alt={e.subType}
                                      style={{
                                        width: '100%', height: '100%', objectFit: 'contain',
                                        imageRendering: 'crisp-edges', position: 'relative',
                                        filter: isTitan
                                          ? 'drop-shadow(0 0 10px rgba(168,85,247,0.75))'
                                          : 'drop-shadow(0 0 6px rgba(192,132,252,0.7))',
                                      }}
                                      draggable={false}
                                    />
                                  </div>
                                );
                              }
                              // 章の敵の兵は 種類ごとの絵（`data/enemySprites.ts`。もとから左むき）
                              const ownBoss = e.team === 'DEFENDER' && e.kind === 'boss' ? ownBossUnit : null;
                              // kind の 無い 敵（墓から 出る スケルトンガードなど）も 今ある 敵の 絵（色ちがい）で 描く。棒人間は 出さない
                              const subArt = e.team === 'DEFENDER' && !e.kind ? enemySubtypeArt(e.subType) : undefined;
                              const enemyImg = ownBoss ?? (e.team === 'DEFENDER' ? enemyUnitSprite(e.kind) ?? subArt?.src : undefined);
                              if (enemyImg) {
                                return (
                                  <img
                                    src={enemyImg}
                                    alt={e.kind ?? e.subType}
                                    data-enemy-kind={e.kind ?? e.subType}
                                    data-own-boss={ownBoss ? '1' : undefined}
                                    style={{
                                      width: '100%', height: '100%',
                                      objectFit: 'contain',
                                      filter: `${subArt && !e.kind ? `${subArt.filter} ` : ''}drop-shadow(0 0 3px rgba(239,68,68,0.8))`,
                                    }}
                                    draggable={false}
                                  />
                                );
                              }
                              // 攻撃側は自軍の進化段階、敵側（対戦の相手のネコ）は段階1で描画
                              const st = e.team === 'ATTACKER' ? getStage(e.subType) : 1;
                              const url = troopSpriteUrl(e.subType, st);
                              return url ? (
                                <img
                                  src={url}
                                  alt={e.subType}
                                  style={{
                                    width: '100%', height: '100%',
                                    objectFit: 'contain',
                                    imageRendering: 'crisp-edges',
                                    filter: e.team !== 'ATTACKER'
                                      ? 'hue-rotate(150deg) brightness(0.85) drop-shadow(0 0 3px rgba(239,68,68,0.8))'
                                      : (tempRank[e.subType] ?? 0) > 0
                                        ? 'drop-shadow(0 0 7px rgba(250,204,21,0.95)) brightness(1.2) sepia(0.2) saturate(1.8)'
                                        : 'drop-shadow(0 2px 3px rgba(34,211,238,0.4))',
                                    transform: e.team !== 'ATTACKER' ? 'scaleX(-1)' : (tempRank[e.subType] ?? 0) > 0 ? 'scale(1.18)' : undefined,
                                  }}
                                  draggable={false}
                                />
                              ) : (
                                // どの 絵にも 当てはまらない 兵：棒人間は 出さず、敵は ざこの 絵・味方は 近接系の 絵
                                <img
                                  src={e.team === 'ATTACKER' ? troopSpriteUrl('barbarian', 1) ?? ENEMY_FALLBACK_SPRITE : ENEMY_FALLBACK_SPRITE}
                                  alt={e.subType}
                                  data-fallback-art="1"
                                  style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0 3px rgba(239,68,68,0.8))' }}
                                  draggable={false}
                                />
                              );
                            })()}

                          </div>
                          </>
                        )}

                        {/* ボスのシールドの輪（ふくしゅうカードを といて わる）。絵を かこむ */}
                        {e.team === 'DEFENDER' && (e.shield ?? 0) > 0 && (
                          <div className="absolute rounded-full pointer-events-none"
                            style={{
                              left: (width - draw) / 2 - 4, top: footInBox - draw - 4, width: draw + 8, height: draw + 8,
                              border: '3px solid rgba(103,232,249,0.9)',
                              boxShadow: '0 0 14px rgba(103,232,249,0.85), inset 0 0 10px rgba(103,232,249,0.5)',
                              animation: 'cw-shield-ring 1.4s ease-in-out infinite',
                            }} />
                        )}
                    </div>
                    <div className="absolute pointer-events-none" data-testid="unit-bar" style={{ left: barLeft, top: barTop, width: barW, height: 0, zIndex: isTroop ? 55 : depth }}>
                      <div className="absolute -top-4 left-0 w-full h-1.5 rounded-full overflow-hidden"
                        style={{ background: 'rgba(10,5,32,0.85)', boxShadow: '0 0 0 1px rgba(10,5,32,0.9)' }}>
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${(e.hp / e.maxHp) * 100}%`,
                            background: e.team === 'DEFENDER' ? 'var(--cw-danger)' : 'var(--cw-growth)',
                            boxShadow: e.team === 'DEFENDER' ? '0 0 4px var(--cw-danger)' : '0 0 4px var(--cw-growth)',
                          }}
                        ></div>
                      </div>
                      {/* 特別な敵のしるし（空中・盾持ち・回復役・自爆）。たおし方は ステージえらびの画面に出している */}
                      {e.team === 'DEFENDER' && e.kind && ENEMY_TRAIT_NOTE[e.kind as EnemyUnitKind] && (
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 text-[16px] leading-none select-none"
                          style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.9))' }}>
                          {ENEMY_TRAIT_NOTE[e.kind as EnemyUnitKind]!.icon}
                        </div>
                      )}
                      {/* ボスのシールド（ふくしゅうカードを といて わる） */}
                      {e.team === 'DEFENDER' && (e.shield ?? 0) > 0 && (
                        <div className="absolute -top-10 left-1/2 -translate-x-1/2 text-cw-12 font-black px-2 py-0.5 rounded-cw-pill whitespace-nowrap"
                          style={{ background: 'var(--cw-surface-strong)', boxShadow: '0 0 0 1px var(--cw-action)', color: 'var(--cw-action)' }}>
                          シールド×{e.shield}
                        </div>
                      )}
                      {e.team === 'ATTACKER' && (tempRank[e.subType] ?? 0) > 0 && (
                        <div className="absolute -top-8 left-1/2 -translate-x-1/2 text-cw-12 font-black px-2 py-0.5 rounded-cw-pill whitespace-nowrap font-cw-num"
                          style={{ background: 'var(--cw-surface-strong)', boxShadow: '0 0 0 1px var(--cw-reward)', color: 'var(--cw-reward)' }}>
                          強化+{tempRank[e.subType]}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
            })}
            
            {/* Spawn Ground Overlay */}
            {!battleStarted && (
               <div className="absolute inset-0 pointer-events-none flex items-center justify-center iso-item" style={{ border: '3px dashed rgba(110,231,183,0.45)' }}>
                  {!compact && (
                  <span className="cw-panel cw-panel-strong text-cw-16 font-bold py-3 px-6 rounded-cw-pill " style={{ color: 'var(--cw-fg)', boxShadow: 'var(--cw-lit-growth)' }}>
                     ネコは 水色の ところ（コアと キャンプの まわり）を タップして 出そう
                  </span>
                  )}
               </div>
            )}
          </div>
        </PinchZoomLayer>

        {/* スマホ縦：戦場の 上はしの 細い帯（知らせ・えらんだ ものの つかいかた・はじめの 案内）。1つだけ 出す・タップを ふさがない・2秒の 知らせは きえる */}
        {compact && (() => {
          const note = triggerMessage
            ?? (selectedSpell ? 'まほうを おく 場所を タップ' : buildMode ? '配置する場所を タップ'
              : !battleStarted ? 'ネコを えらんで 水色の ところを タップ'
              : pinchHint ? '2本指で うごかす・ひろげる' : null);
          return note ? (
            <div role="status" data-testid="battle-notice" className="cw-enter absolute left-2 right-2 top-2 z-[85] pointer-events-none flex justify-center">
              <span className="cw-panel cw-panel-strong text-cw-14 font-bold px-3 py-1 rounded-cw-pill text-center leading-snug text-balance"
                style={{ color: triggerMessage ? 'var(--cw-fg)' : 'var(--cw-action)', boxShadow: `${triggerMessage ? 'var(--cw-lit-reward)' : 'var(--cw-lit-action)'}` }}>
                {note}
              </span>
            </div>
          ) : null;
        })()}
        {/* スマホ縦：むずかしさ・脅威・サポートの 札（上の帯に 入らないぶん）。戦場の 左上・タップは とおす */}
        {compact && (tier !== 'normal' || expedition || threat >= 1 || assistLevel > 0) && (
          <div className="absolute left-2 top-12 z-[80] flex flex-wrap gap-1.5 pointer-events-none max-w-[70%]" data-testid="battle-tags">
            {tier !== 'normal' && <Chip tone={tier === 'hard' ? 'rare' : 'danger'}>{TIER_INFO[tier].label}</Chip>}
            {expedition && <span data-testid="expedition-enemy-level"><Chip tone="danger">てき Lv.{expedition.enemyLevel}</Chip></span>}
            {threat >= 1 && <Chip tone="danger"><Icon name="warn" size={16} />脅威 Lv.{threat}</Chip>}
            {assistLevel > 0 && <Chip tone="growth">{ASSIST_LEVELS[assistLevel].label}</Chip>}
          </div>
        )}
       </div>

       {/* ネコへの めいれい（ネコを タップすると 出る。ひろげた 盤面の外に 出して、的を 48px に保つ） */}
       {selectedOrderTroopId && (() => {
         const ent = entities.find(x => x.id === selectedOrderTroopId && x.type === 'TROOP');
         if (!ent) return null;
         const fam = CHARACTER_BY_ID[ent.subType];
         const nm = fam ? fam.forms[Math.max(0, getStage(ent.subType) - 1)]?.name ?? fam.displayName : '';
         return (
           <Panel strong pad={false} className="absolute z-[90] px-3 py-2 flex flex-col items-center gap-1.5 cw-enter" data-testid="order-menu"
             style={{ top: compact ? 68 : 124, maxWidth: '96vw', ...(ent.x > GRID_W / 2 ? { left: 12 } : { right: compact ? 12 : 72 }) }}>
             <span className="text-cw-12 font-bold" style={{ color: 'var(--cw-fg-2)' }}>{nm} への めいれい ・ 行き先か 敵を タップでも OK</span>
             <div className="flex gap-2">
               {(
                 [
                   { order: 'RUSH' as const, label: 'とつげき', tone: 'danger' },
                   { order: 'DEFENSE' as const, label: 'まもる', tone: 'action' },
                   { order: 'HOLD' as const, label: 'たいき', tone: 'neutral' },
                 ] as { order: 'RUSH' | 'DEFENSE' | 'HOLD'; label: string; tone: string }[]
               ).map(({ order, label, tone }) => (
                 <button key={order} type="button"
                   onClick={() => {
                     issue({ type: 'SET_ORDER', player: localPlayer, entityId: selectedOrderTroopId, order });
                     setSelectedOrderTroopId(null);
                   }}
                   className={`cw-btn cw-press cw-btn-secondary cw-tone-${tone} min-h-[48px] min-w-[80px] px-3 text-cw-14`}
                   style={{ color: tone === 'neutral' ? 'var(--cw-fg)' : 'var(--tone)', whiteSpace: 'nowrap', boxShadow: 'var(--tone-lit)' }}>
                   {label}
                 </button>
               ))}
               <button type="button" onClick={() => setSelectedOrderTroopId(null)} aria-label="めいれいを とじる"
                 className="cw-btn cw-press cw-btn-ghost min-h-[48px] min-w-[48px] px-3 text-cw-14 whitespace-nowrap">とじる</button>
             </div>
           </Panel>
         );
       })()}

       {/* Result Modal display */}
       {battleResult && (() => {
         const win = battleResult === 'WIN';
         // 戦利品は章ごとに設定（難しい章ほど多い）。勝ち負けが決まったときに もう入れてある（settled）
         const loot = { gold: settled ? settled.gold : lootFor(win) };
         const winStars = settled?.stars ?? starsFor(quizStatsRef.current.answered, quizStatsRef.current.perfect);
         // fixed + z-[160] にして、下部のキャラ出撃バー(z-50)より確実に手前へ出す。
         // 以前は両方 z-50 の兄弟要素で、DOM順が後のバーがリザルトを覆っていた。
         // 負けたあとの ひとことヒント（1つだけ。無ければ 章の ヒント）
         const hint = win || isPvp ? null : lossHint(lossFacts());
         return (
         <div className="fixed inset-0 z-[160] flex flex-col items-center justify-center p-4 cw-enter" data-testid="battle-result" style={{ background: 'rgba(10,5,32,0.88)' }}>
            {win && (
               /* 動画 victory（あれば。1回・音なし・上の すみに ステッカーのように。無い・動きを減らす・データ節約・読めないなら 何も 出ない） */
               <PopVideo name="victory" maxMs={6000} data-testid="result-victory-video"
                 className="fixed top-3 right-3 z-[170] w-36 h-[81px] object-cover rounded-cw-lg pointer-events-none"
                 style={{ boxShadow: '0 0 0 3px var(--cw-ink), 0 4px 0 3px var(--cw-ink)' }} />
            )}
            {win ? (
               <Panel strong pad={false} className="cw-reward-pop text-center max-w-md w-full max-h-[94dvh] flex flex-col" style={{ boxShadow: 'var(--cw-lit-reward)' }}>
                 <div className="min-h-0 flex-1 overflow-y-auto cw-scroll p-5 pb-3">
                   <div className="flex items-center justify-center gap-2 mb-1" style={{ color: 'var(--cw-reward)' }}>
                     <Icon name="crown" size={36} />
                     <span className="text-cw-14 font-extrabold">
                       {expedition ? (expedition.winLabel ?? '遠征 せいこう！') : `だい${chapter.no}しょう クリア！`}
                     </span>
                   </div>
                   <h2 className="text-cw-28 font-extrabold mb-3 leading-tight" style={{ color: 'var(--cw-fg)' }}>{chapter.title}</h2>
                   <QuizSummary answered={quizStatsRef.current.answered} perfect={quizStatsRef.current.perfect} win />
                   {loot.gold > 0 && (
                     <div className="flex items-center justify-center gap-2 mb-3" data-testid="result-loot" aria-label={`クレジット ${loot.gold}`}>
                       <Icon name="credit" size={44} />
                       <span className="font-cw-num font-black text-cw-40" style={{ color: 'var(--cw-reward)' }}>+{loot.gold}</span>
                       {hasBuff('DOUBLE_LOOT') && <Chip tone="reward">アップ！</Chip>}
                     </div>
                   )}
                   <div className="flex items-center gap-3 mb-3 text-left">
                     {!isPvp && expedition?.enemyArt && expedition.enemyArt(52)}
                     {!isPvp && !expedition?.enemyArt && !expedition?.hideBoss && bossSprite(chapter.id) && (
                       <img src={bossSprite(chapter.id)} alt={chapter.enemyName} draggable={false} data-testid="result-boss"
                         style={{ width: 52, height: 52, objectFit: 'contain', flexShrink: 0, opacity: 0.9 }} />
                     )}
                     <p className="text-cw-14 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>{chapter.victoryLine}</p>
                   </div>
                   {expedition?.resultExtra}
                   <GainsSummary gains={gains} />
                   <NewSkillNotice />
                   <LevelUpSummary events={levelUps} />
                 </div>
                 <div className="p-4 pt-2" style={{ boxShadow: 'inset 0 1px 0 var(--cw-line)' }}>
                   <Button variant="reward" size="xl" fullWidth onClick={() => onEndBattle(true, loot, winStars)}>
                     {loot.gold <= 0 ? '基地へ もどる'
                       : settled ? `基地へ もどる（💠${loot.gold} ゲット！${hasBuff('DOUBLE_LOOT') ? ' アップ！' : ''}）` : `ごほうびを もらって かえる（💠${loot.gold}）${hasBuff('DOUBLE_LOOT') ? ' アップ！' : ''}`}
                   </Button>
                 </div>
               </Panel>
            ) : (
               <Panel strong pad={false} className="text-center max-w-md w-full max-h-[94dvh] flex flex-col">
                 <div className="min-h-0 flex-1 overflow-y-auto cw-scroll p-5 pb-3">
                   <div className="flex justify-center mb-1"><Icon name="cats" size={56} /></div>
                   <h2 className="text-cw-28 font-extrabold mb-2" style={{ color: 'var(--cw-fg)' }}>たいきゃく...</h2>
                   <p className="text-cw-14 mb-2 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>{chapter.defeatLine}</p>
                   <p className="text-cw-14 mb-3 leading-relaxed" data-testid={hint ? 'loss-hint' : 'chapter-hint'} data-key={hint?.key} style={{ color: 'var(--cw-action)' }}>
                     <Icon name="bulb" size={20} className="inline-block align-[-4px] mr-1" />{hint ? hint.text : chapter.hint}
                   </p>
                   {/* 連敗時は次回サポートが入ることを先に伝える（隠れた調整はしない） */}
                   <div className="text-cw-14 mb-3 leading-relaxed" style={{ color: 'var(--cw-growth)' }}>
                     {expedition
                       ? (expedition.loseNote ?? 'まけても ネコたちの けいけんちは 手に入るよ。遠征は 今週 なんかいでも ちょうせん できる。いちばん よい 星が のこるよ！')
                       : 'まけても ネコたちの けいけんちは 手に入るよ。何回か まけると「サポートモード」で やさしく なるので、あきらめずに もう一回！'}
                   </div>
                   <QuizSummary answered={quizStatsRef.current.answered} perfect={quizStatsRef.current.perfect} />
                   {expedition?.resultExtra}
                   <GainsSummary gains={gains} />
                   <NewSkillNotice />
                   <LevelUpSummary events={levelUps} />
                 </div>
                 <div className="p-4 pt-2" style={{ boxShadow: 'inset 0 1px 0 var(--cw-line)' }}>
                   <Button variant="secondary" size="xl" fullWidth onClick={() => onEndBattle(false, { gold: 0 })}>
                     基地へ もどる
                   </Button>
                 </div>
               </Panel>
            )}
         </div>
         );
       })()}

       {/* スマホ縦の 下の操作：「ネコ」「たてもの」「じゅもん」の 3つの タブ（いちどに 1つだけ 見せる）。中は 4れつの ます（1つ 60px いじょう）。
           よく つかう「ネコ」を はじめに ひらく。⚡の 数は 各ボタンの 中に。どの タブも 同じ 高さ（切りかえで 戦場が 動かない） */}
       {compact && (
         <div ref={hotbarRef} className="px-2 pt-1.5 z-50 relative flex flex-col gap-1.5 flex-shrink-0" data-testid="battle-hotbar" data-guide="hotbar"
           style={{ order: 3, paddingBottom: 'max(env(safe-area-inset-bottom), 6px)', background: 'var(--cw-surface-strong)', borderTop: '3px solid var(--cw-ink)', boxShadow: '0 -4px 0 var(--cw-ink)' }}>
           <div role="tablist" aria-label="下の そうさ" className="grid grid-cols-3 gap-1.5">
             {([
               { id: 'cats' as const, label: 'ネコ', icon: 'cats' as const, tone: 'cat' },
               { id: 'build' as const, label: 'たてもの', icon: 'wall' as const, tone: 'action' },
               { id: 'spell' as const, label: 'じゅもん', icon: 'heal' as const, tone: 'rare' },
             ]).map(t => (
               <button key={t.id} type="button" role="tab" aria-selected={dockTab === t.id} data-testid={`dock-tab-${t.id}`}
                 onClick={() => { sfx.tap?.(); setDockTab(t.id); }}
                 className={`cw-seg cw-press cw-tone-${t.tone} min-h-[44px] flex items-center justify-center gap-1.5 text-cw-14 font-extrabold`}>
                 <Icon name={t.icon} size={22} />{t.label}
               </button>
             ))}
           </div>
           <div role="tabpanel" className="grid grid-cols-4 gap-1.5 content-start" data-testid={`dock-${dockTab}`}
             style={{ minHeight: dockRows * 60 + (dockRows - 1) * 6 }}>
             {dockTab === 'cats' && (<>
               {availableTroops.map(troop => {
                 const fam = CHARACTER_BY_ID[troop.id];
                 const baseStage = getStage(troop.id);
                 const tr = tempRank[troop.id] ?? 0;
                 const formName = fam ? fam.forms[baseStage - 1].name : troop.name;
                 const sprite = troopSpriteUrl(troop.id, baseStage) ?? `/assets/sprites/${troop.id}.png`;
                 const cost = Math.round((runner.cfg.unitStats[localPlayer][troop.id]?.cost ?? 0) * runner.cfg.costMult[localPlayer]);
                 const cdLeft = deployCooldownLeftMs(troop.id);
                 const affordable = Math.floor(gold) >= cost && cdLeft <= 0;
                 const sel = selectedTroopId === troop.id;
                 return (
                   <button key={troop.id} type="button" aria-pressed={sel} aria-disabled={!affordable || undefined} data-troop={troop.id}
                     onClick={() => { if (sel) { quickDeploy(troop.id); return; } setSelectedTroopId(troop.id); setSelectedSpell(null); setBuildMode(null); }}
                     className={`cw-card cw-press cw-tone-cat relative min-h-[60px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 ${sel ? 'cw-card-on' : ''}`}
                     style={sel ? { background: 'var(--tone-bg)' } : undefined}>
                     <img src={sprite} alt={troop.id} style={{ width: 32, height: 32, objectFit: 'contain', imageRendering: 'crisp-edges' }} draggable={false} />
                     <span className="text-cw-12 font-bold leading-none truncate w-full text-center" style={{ color: affordable ? 'var(--cw-fg)' : 'var(--cw-fg-3)' }}>{formName}</span>
                     <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none" style={{ color: affordable ? 'var(--cw-reward)' : 'var(--cw-fg-3)' }}>
                       {cost}<Icon name="energy" size={14} />
                     </span>
                     {tr > 0 && (
                       <span className="absolute top-0.5 left-0.5 text-cw-12 font-black px-1 rounded-cw-pill font-cw-num leading-[16px]" style={{ background: 'var(--cw-reward)', color: 'var(--cw-on-color)' }}>+{tr}</span>
                     )}
                     {baseStage > 1 && (
                       <span className="absolute top-0.5 right-0.5 text-cw-12 font-black px-1 rounded-cw-pill leading-[16px] whitespace-nowrap"
                         style={{ background: 'var(--cw-surface-strong)', color: fam?.accent ?? 'var(--cw-reward)', boxShadow: `inset 0 0 0 1px ${fam?.accent ?? 'var(--cw-reward)'}` }}>
                         進化{baseStage}
                       </span>
                     )}
                     {cdLeft > 0 && (
                       <div className="absolute inset-0 rounded-cw-md flex items-center justify-center" style={{ background: 'rgba(10,5,32,0.7)' }}>
                         <span className="font-cw-num text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }}>{(cdLeft / 1000).toFixed(1)}</span>
                       </div>
                     )}
                   </button>
                 );
               })}
               {/* 一時ランクアップ（えらんだ ネコを ⚡で 強化）。ネコを えらぶまでは 押せない（場所は いつも 同じ） */}
               {(() => {
                 const fam = selectedTroopId ? CHARACTER_BY_ID[selectedTroopId] : undefined;
                 const rankCost = fam && selectedTroopId ? rankUpCost(runner.cfg.unitStats[localPlayer][selectedTroopId]?.cost ?? fam.cost.gold, tempRank[selectedTroopId] ?? 0) : 0;
                 const can = !!fam && Math.floor(gold) >= rankCost;
                 return (
                   <button type="button" disabled={!can} data-testid="rank-up"
                     aria-label={fam ? `${fam.displayName}を 強化（${rankCost}エナジー）` : '強化（ネコを えらぶと つかえるよ）'}
                     onClick={() => {
                       if (!selectedTroopId || Math.floor(gold) < rankCost) return;
                       issue({ type: 'BUY_RANK', player: localPlayer, troopId: selectedTroopId });
                       sfx.correct();
                     }}
                     className="cw-btn cw-press cw-btn-secondary cw-tone-growth flex-col !gap-0.5 min-h-[60px] min-w-0 px-0.5"
                     style={can ? { boxShadow: 'var(--tone-lit)', background: 'var(--tone-bg)' } : undefined}>
                     <Icon name="buff" size={26} />
                     <span className="text-cw-12 font-bold leading-none">強化</span>
                     <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none">{fam ? rankCost : '—'}{fam && <Icon name="energy" size={14} />}</span>
                   </button>
                 );
               })()}
             </>)}
             {dockTab === 'build' && (<>
               {IN_BATTLE_BUILD_OPTIONS.map(type => {
                 const bCost = IN_BATTLE_BUILD_COSTS[type] ?? 0;
                 const canAfford = Math.floor(gold) >= bCost;
                 const selected = buildMode === type;
                 return (
                   <button key={type} type="button" aria-pressed={selected}
                     aria-label={`${BUILDING_STATS[type].name}を たてる（${bCost}エナジー）`}
                     disabled={!canAfford && !selected}
                     onClick={() => { setBuildMode(selected ? null : type); setSelectedTroopId(null); setSelectedSpell(null); }}
                     className={`cw-card cw-press cw-tone-action min-h-[60px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 ${selected ? 'cw-card-on' : ''}`}
                     style={selected ? { background: 'var(--tone-bg)' } : undefined}>
                     <FacilityImg type={type} size={30} style={!canAfford && !selected ? { filter: 'grayscale(1) brightness(.8)' } : undefined} />
                     <span className="text-cw-12 font-bold leading-none truncate w-full text-center" style={{ color: canAfford || selected ? 'var(--cw-fg)' : 'var(--cw-fg-3)' }}>{BUILDING_STATS[type].name}</span>
                     <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none" style={{ color: canAfford || selected ? 'var(--cw-reward)' : 'var(--cw-fg-3)' }}>
                       {bCost}<Icon name="energy" size={14} />
                     </span>
                   </button>
                 );
               })}
             </>)}
             {dockTab === 'spell' && (<>
               {([
                 { id: 'HEAL' as const, label: 'かいふく', icon: 'heal' as const, tone: 'growth', cost: 60 },
                 { id: 'RAGE' as const, label: 'げきおこ', icon: 'rage' as const, tone: 'cat', cost: 80 },
               ]).map(sp => {
                 const sel = selectedSpell === sp.id;
                 const none = spellCounts[sp.id] <= 0;
                 return (
                   <button key={sp.id} type="button" aria-pressed={sel} aria-disabled={none || undefined} disabled={none} data-spell={sp.id}
                     onClick={() => { setSelectedSpell(sp.id); setSelectedTroopId(null); setBuildMode(null); }}
                     className={`cw-card cw-press cw-tone-${sp.tone} min-h-[60px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 ${sel ? 'cw-card-on' : ''}`}
                     style={sel ? { background: 'var(--tone-bg)' } : undefined}>
                     <Icon name={sp.icon} size={28} />
                     <span className="text-cw-12 font-bold leading-none" style={{ color: none ? 'var(--cw-fg-3)' : 'var(--cw-fg)' }}>{sp.label}</span>
                     <span className="font-cw-num text-cw-12 font-black leading-none" style={{ color: none ? 'var(--cw-fg-3)' : 'var(--cw-fg-2)' }}>のこり {spellCounts[sp.id]}</span>
                   </button>
                 );
               })}
               {([
                 { id: 'HEAL' as const, label: 'かいふく', icon: 'heal' as const, cost: 60 },
                 { id: 'RAGE' as const, label: 'げきおこ', icon: 'rage' as const, cost: 80 },
               ]).map(sp => (
                 <button key={`buy-${sp.id}`} type="button" disabled={gold < sp.cost} aria-label={`${sp.label}を ふやす（${sp.cost}エナジー）`}
                   onClick={() => issue({ type: 'BUY_SPELL', player: localPlayer, spell: sp.id })}
                   className="cw-btn cw-press cw-btn-secondary min-h-[60px] min-w-0 flex-col !gap-0.5 px-0.5">
                   <span className="flex items-center gap-0.5 text-cw-12 font-bold leading-none"><span aria-hidden>＋</span><Icon name={sp.icon} size={22} /></span>
                   <span className="text-cw-12 font-bold leading-none">ふやす</span>
                   <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none">{sp.cost}<Icon name="energy" size={14} /></span>
                 </button>
               ))}
             </>)}
           </div>
         </div>
       )}

       {/* 下の操作の列：まほう・たてる（上の段）／出撃するネコ（下の段）。的は 48px いじょう（iPad・横。スマホ縦は 上の タブ） */}
       {/* iPad 横向きでは画面の高さが限られるため、2段にまとめている */}
       {!compact && (
       <div ref={hotbarRef} className="px-3 py-2 z-50 relative flex flex-col gap-2 flex-shrink-0" data-testid="battle-hotbar" data-guide="hotbar"
         style={{ background: 'var(--cw-surface-strong)', borderTop: '3px solid var(--cw-ink)', boxShadow: '0 -4px 0 var(--cw-ink)' }}>
         {/* 上の段：魔法（えらぶ・ふやす） */}
         <div className="flex gap-2 items-center justify-center flex-wrap">
           {([
             { id: 'HEAL' as const, label: 'かいふく', icon: 'heal' as const, tone: 'growth', cost: 60 },
             { id: 'RAGE' as const, label: 'げきおこ', icon: 'rage' as const, tone: 'cat', cost: 80 },
           ]).map(sp => {
             const sel = selectedSpell === sp.id;
             const none = spellCounts[sp.id] <= 0;
             return (
               <React.Fragment key={sp.id}>
                 <button type="button" aria-pressed={sel} aria-disabled={none || undefined} disabled={none}
                   onClick={() => { setSelectedSpell(sp.id); setSelectedTroopId(null); }}
                   className={`cw-btn cw-press cw-btn-secondary cw-tone-${sp.tone} min-h-[48px] px-2.5 !gap-1.5 text-cw-14`}
                   style={sel ? { background: 'var(--tone-bg)', boxShadow: 'var(--tone-lit)' } : undefined}>
                   <Icon name={sp.icon} size={26} />
                   <span>{sp.label}</span>
                   <span className="font-cw-num text-cw-12" style={{ color: none ? undefined : 'var(--cw-fg-2)' }}>のこり {spellCounts[sp.id]}</span>
                 </button>
                 <button type="button" disabled={gold < sp.cost} aria-label={`${sp.label}を ふやす（${sp.cost}エナジー）`}
                   onClick={() => issue({ type: 'BUY_SPELL', player: localPlayer, spell: sp.id })}
                   className="cw-btn cw-press cw-btn-secondary min-h-[48px] px-2 !gap-1 text-cw-14">
                   <span aria-hidden>＋</span><span className="font-cw-num">{sp.cost}</span><Icon name="energy" size={18} />
                 </button>
               </React.Fragment>
             );
           })}

         </div>
         {buildMode && (
           <span role="status" className="cw-panel cw-panel-strong absolute -top-12 left-1/2 -translate-x-1/2 text-cw-14 font-bold px-4 py-2 rounded-cw-pill whitespace-nowrap"
             style={{ color: 'var(--cw-action)', boxShadow: 'var(--cw-lit-action)' }}>
             配置する場所を タップ
           </span>
         )}

         {/* 下の段：出撃（えらんだ5枠・エナジーで出す）+ 一時ランクアップ + たてる */}
         <div className="relative flex flex-wrap items-center gap-2 px-1" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 4px)' }}>
            {availableTroops.map(troop => {
               const fam = CHARACTER_BY_ID[troop.id];
               const baseStage = getStage(troop.id);
               const tr = tempRank[troop.id] ?? 0;
               const formName = fam ? fam.forms[baseStage - 1].name : troop.name;
               const sprite = troopSpriteUrl(troop.id, baseStage) ?? `/assets/sprites/${troop.id}.png`;
               // コスト・クールダウンはシミュレーションが持つ確定値から引く
               // （UIで再計算するとシミュレーションとズレて「押せるのに出ない」が起きる）
               const cost = Math.round((runner.cfg.unitStats[localPlayer][troop.id]?.cost ?? 0) * runner.cfg.costMult[localPlayer]);
               const cdLeft = deployCooldownLeftMs(troop.id);
               const affordable = Math.floor(gold) >= cost && cdLeft <= 0;
               const sel = selectedTroopId === troop.id;
               return (
                  <button
                    key={troop.id}
                    type="button"
                    aria-pressed={sel}
                    aria-disabled={!affordable || undefined}
                    data-troop={troop.id}
                    onClick={() => {
                      if (sel) { quickDeploy(troop.id); return; }   // 同じ ネコを もういちど 押すと 前の まん中に 出る
                      setSelectedTroopId(troop.id);
                      setSelectedSpell(null);
                    }}
                    className={`cw-card cw-press cw-tone-cat flex-shrink-0 relative w-[96px] min-h-[76px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 ${sel ? 'cw-card-on' : ''}`}
                    style={sel ? { background: 'var(--tone-bg)' } : undefined}
                  >
                     <img src={sprite} alt={troop.id}
                       style={{ width: 34, height: 34, objectFit: 'contain', imageRendering: 'crisp-edges' }}
                       draggable={false} />
                     <span className="text-cw-12 font-bold leading-none truncate w-full text-center" style={{ color: affordable ? 'var(--cw-fg)' : 'var(--cw-fg-3)' }}>{formName}</span>
                     <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none" style={{ color: affordable ? 'var(--cw-reward)' : 'var(--cw-fg-3)' }}>
                       {cost}<Icon name="energy" size={14} />
                     </span>
                     {tr > 0 && (
                       <span className="absolute top-1 left-1 text-cw-12 font-black px-1.5 py-0.5 rounded-cw-pill font-cw-num leading-[16px]" style={{ background: 'var(--cw-reward)', color: 'var(--cw-on-color)' }}>+{tr}</span>
                     )}
                     {(baseStage > 1) && (
                       <span className="absolute top-1 right-1 text-cw-12 font-black px-1.5 py-0.5 rounded-cw-pill leading-[16px] whitespace-nowrap"
                         style={{ background: 'var(--cw-surface-strong)', color: fam?.accent ?? 'var(--cw-reward)', boxShadow: `inset 0 0 0 1px ${fam?.accent ?? 'var(--cw-reward)'}` }}>
                         進化{baseStage}
                       </span>
                     )}
                     {cdLeft > 0 && (
                       <div className="absolute inset-0 rounded-cw-md flex items-center justify-center" style={{ background: 'rgba(10,5,32,0.7)' }}>
                         <span className="font-cw-num text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }}>{(cdLeft/1000).toFixed(1)}</span>
                       </div>
                     )}
                  </button>
               );
            })}

            {/* 一時ランクアップ（選択中の兵種をエナジーで強化） */}
            {selectedTroopId && (() => {
              const fam = CHARACTER_BY_ID[selectedTroopId];
              if (!fam) return null;
              const rankCost = rankUpCost(runner.cfg.unitStats[localPlayer][selectedTroopId]?.cost ?? fam.cost.gold, tempRank[selectedTroopId] ?? 0);
              const can = Math.floor(gold) >= rankCost;
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (Math.floor(gold) < rankCost) return;
                    issue({ type: 'BUY_RANK', player: localPlayer, troopId: selectedTroopId });
                    sfx.correct();
                  }}
                  disabled={!can}
                  className="cw-btn cw-press cw-btn-secondary cw-tone-growth flex-shrink-0 flex-col !gap-0.5 w-[96px] min-h-[76px] px-1"
                  style={can ? { boxShadow: 'var(--tone-lit)', background: 'var(--tone-bg)' } : undefined}
                >
                  <Icon name="buff" size={28} />
                  <span className="text-cw-12 font-bold leading-none">強化</span>
                  <span className="flex items-center gap-0.5 font-cw-num text-cw-12 font-black leading-none">{rankCost}<Icon name="energy" size={14} /></span>
                </button>
              );
            })()}

            {/* 建設（旧・独立した行を、この行に統合） */}
           <span aria-hidden className="w-px h-10 mx-1" style={{ background: 'var(--cw-line-strong)' }} />
           <span className="text-cw-12 font-bold" style={{ color: 'var(--cw-fg-3)' }}>たてる</span>
           {IN_BATTLE_BUILD_OPTIONS.map(type => {
             const bCost = IN_BATTLE_BUILD_COSTS[type] ?? 0;
             const canAfford = Math.floor(gold) >= bCost;
             const selected = buildMode === type;
             return (
               <button
                 key={type}
                 type="button"
                 aria-pressed={selected}
                 aria-label={`${BUILDING_STATS[type].name}を たてる（${bCost}エナジー）`}
                 onClick={() => {
                   setBuildMode(selected ? null : type);
                   setSelectedTroopId(null);
                   setSelectedSpell(null);
                 }}
                 disabled={!canAfford && !selected}
                 className="cw-btn cw-press cw-btn-secondary cw-tone-action min-h-[48px] px-2 !gap-1 text-cw-14"
                 style={selected ? { background: 'var(--tone-bg)', boxShadow: 'var(--tone-lit)' } : undefined}
               >
                 <FacilityImg type={type} size={30} style={!canAfford && !selected ? { filter: 'grayscale(1) brightness(.8)' } : undefined} />
                 <span className="font-cw-num">{bCost}</span><Icon name="energy" size={18} />
               </button>
             );
           })}
         </div>

       </div>
       )}

       {/* スマホ縦：たいきゃくは アプリの中の かくにん（window.confirm は 使わない） */}
       <ConfirmDialog open={retreatAsk} variant="danger" title="たいきゃく する？" message="この たたかいは ここで おわるよ。"
         confirmLabel="たいきゃく" cancelLabel="やめる"
         onConfirm={() => { setRetreatAsk(false); onEndBattle(false, { gold: 0 }); }}
         onCancel={() => { setRetreatAsk(false); if (!isPvp && !quizOpen) setBattlePaused(false); }} />

       {/* 開戦ブリーフィング（②: 戦いのタイトル・敵の背景・作戦の一言） */}
       {briefingOpen && (
         <div className="absolute inset-0 z-[130] flex items-center justify-center p-4"
           style={{ background: 'rgba(10,5,32,0.9)', WebkitBackdropFilter: 'blur(6px)', backdropFilter: 'blur(6px)' }}>
           <Panel strong pad={false} className="cw-enter w-full max-w-md max-h-[94dvh] flex flex-col" data-testid="briefing">
             <div className="min-h-0 flex-1 overflow-y-auto cw-scroll p-5 pb-3">
               <div className="font-cw-num text-cw-12 font-bold tracking-widest" style={{ color: 'var(--cw-action)' }}>
                 {expedition ? (expedition.kicker ?? 'WEEKLY EXPEDITION') : `CHAPTER ${chapter.no}`}
               </div>
               <h2 className="text-cw-28 font-extrabold mt-0.5 mb-3 leading-tight" style={{ color: 'var(--cw-fg)' }}>{chapter.title}</h2>

               <div className="cw-tone-danger flex items-start gap-3 p-3 rounded-cw-md mb-3" style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }}>
                 {expedition?.enemyArt
                   ? expedition.enemyArt(72)
                   : bossSprite(chapter.id) && !expedition?.hideBoss
                   ? <img src={bossSprite(chapter.id)} alt="" draggable={false} data-testid="briefing-boss"
                       style={{ width: 72, height: 72, objectFit: 'contain', flexShrink: 0, filter: 'drop-shadow(0 0 4px rgba(248,113,113,0.6))' }} />
                   : <Icon name={expedition?.hideBoss ? expedition.ruleIcon : 'enemy'} size={56} />}
                 <div className="min-w-0">
                   <div className="font-extrabold text-cw-16" style={{ color: 'var(--cw-danger)' }}>{chapter.enemyName}</div>
                   <div className="text-cw-12 mb-1" style={{ color: 'var(--cw-fg-3)' }}>{chapter.enemyTitle}</div>
                   <p className="text-cw-14 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>{chapter.background}</p>
                 </div>
               </div>

               <p className="text-cw-14 leading-relaxed mb-2" style={{ color: 'var(--cw-fg)' }}>▸ {chapter.briefing}</p>
               <p className="text-cw-14 leading-relaxed mb-3" style={{ color: 'var(--cw-reward)' }}><Icon name="bulb" size={20} className="inline-block align-[-4px] mr-1" />{chapter.hint}</p>
               {expedition?.introExtra}
               {!isPvp && runner.cfg.stageFx && <FxBriefing defs={runner.cfg.stageFx} unitPool={difficulty.unitPool} />}
               {!isPvp && activeCardLimit != null && (
                 <p className="cw-tone-danger text-cw-14 leading-relaxed mb-3 p-3 rounded-cw-md" data-testid="briefing-card-limit"
                   style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)', color: 'var(--cw-fg)' }}>
                   この たたかいの カードは {activeCardLimit} まいまで。まちがえずに とくほど ⚡ が ふえて、たくさん 出撃できるよ
                 </p>
               )}

               {assistLevel > 0 && (
                 <div className="cw-tone-growth p-3 rounded-cw-md mb-1 text-cw-14 leading-relaxed"
                   style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)', color: 'var(--cw-growth)' }}>
                   <strong>{ASSIST_LEVELS[assistLevel].label}</strong>：{ASSIST_LEVELS[assistLevel].description}
                 </div>
               )}
             </div>
             <div className="p-4 pt-2" style={{ boxShadow: 'inset 0 1px 0 var(--cw-line)' }}>
               <Button variant="primary" size="xl" fullWidth onClick={() => { sfx.select(); setBriefingOpen(false); }}>
                 <Icon name="sortie" size={30} />作戦かいし！
               </Button>
             </div>
           </Panel>
         </div>
       )}

    </div>
  );
};

/** この戦闘で解いた問題のまとめ。勝ったときは星（まちがえずに解けた割合で決まる。速さでは決まらない） */
const QuizSummary: React.FC<{ answered: number; perfect: number; win?: boolean }> = ({ answered, perfect, win }) => {
  const stars = starsFor(answered, perfect);
  return (
    <div className="mb-3 text-center" data-testid="quiz-summary">
      {win && (
        <div className="flex justify-center gap-1.5 mb-2" role="img" aria-label={`星 ${stars}つ`}>
          {[1, 2, 3].map((n) => (
            <Icon key={n} name="star" size={n === 2 ? 64 : 52}
              style={n <= stars ? { filter: 'drop-shadow(0 0 10px rgba(250,204,21,.6))' } : { filter: 'grayscale(1) brightness(.5)', opacity: 0.7 }} />
          ))}
        </div>
      )}
      <div className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>
        といた問題 <b className="font-cw-num text-cw-16" style={{ color: 'var(--cw-fg)' }}>{answered}</b>問 ・ まちがえずに とけた <b className="font-cw-num text-cw-16" style={{ color: 'var(--cw-growth)' }}>{perfect}</b>問
      </div>
      {win && stars < 3 && (
        <div className="text-cw-12 mt-1" style={{ color: 'var(--cw-fg-3)' }}>
          ★3は「8問いじょう といて、9わり まちがえない」。★2は「5問いじょうで 7わり」。はやさは かんけいないよ
        </div>
      )}
    </div>
  );
};

const LevelUpSummary: React.FC<{ events: import('../../store/useArmyStore').LevelUpEvent[] }> = ({ events }) => {
  if (!events || events.length === 0) {
    return (
      <div className="text-cw-14 mb-2" style={{ color: 'var(--cw-action)' }}>出撃した ネコに けいけんちが 入ったよ！</div>
    );
  }
  return (
    <div className="mb-3 flex flex-col gap-1.5">
      {events.map(ev => {
        const fam = CHARACTER_BY_ID[ev.familyId];
        if (!fam) return null;
        const newForm = fam.forms[ev.newStage - 1];
        return (
          <div key={ev.familyId}
            className="flex items-center gap-3 p-2 rounded-cw-md"
            style={{ background: 'var(--cw-surface)', boxShadow: 'inset 0 0 0 1px var(--cw-line)' }}>
            <img src={getCharacterSprite(fam.spriteFamily, ev.newStage)} alt={fam.id}
              style={{ width: 44, height: 44, objectFit: 'contain' }} draggable={false} />
            <div className="flex-1 text-left">
              <div className="font-bold text-cw-14" style={{ color: 'var(--cw-fg)' }}>
                {ev.evolved ? `進化！ ${newForm.name}` : `${newForm.name}`}
              </div>
              <div className="text-cw-12 font-cw-num" style={{ color: 'var(--cw-growth)' }}>
                Lv{ev.fromLevel} → Lv{ev.toLevel}{ev.evolved && ' ・ あたらしいすがた！'}
              </div>
            </div>
            {/* 動画 evolve（あれば。進化した ネコだけ・1回。無ければ 何も 出ない） */}
            {ev.evolved && <PopVideo name="evolve" maxMs={6000} className="w-12 h-12 object-cover rounded-cw-md flex-shrink-0" />}
          </div>
        );
      })}
    </div>
  );
};
