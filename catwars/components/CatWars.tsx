import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BuildingType, GameState } from '../types';
import { BUILDING_STATS } from '../constants';
import { usePlayerStore } from '../store/usePlayerStore';
import { useProgressStore } from '../store/useProgressStore';
import { useBaseStore } from '../store/useBaseStore';
import { useBattleSetupStore } from '../store/useBattleSetupStore';
import { computeBattleLoadout, splitActiveLayout, unlockedFamilies } from '../utils/battleLoadout';
import { useStudyStore } from '../store/useStudyStore';
import { activeFacilityLimit } from '../data/facilities';
import { useResearchStore } from '../store/useResearchStore';
import { battleFacilityMults, powerBonusWithResearch } from '../research/apply';
import { completeCount, effectsOf, labBuilt } from '../research/core';
import { effectiveFormation } from '../store/useArmyStore';
import { BATTLE_MAP_BY_ID, BATTLE_MAPS, tierEnemyBase } from '../data/battleMaps';
import {
  CHAPTER_BY_ID, CAMPAIGN, effectiveDifficulty, threatLevel, threatMultFor, chapterBaseLevel, type ChapterTier,
} from '../data/campaign';
import { stageFxForChapter, stageFxForRegionBoss } from '../data/gimmicks';
import { useCampaignStore } from '../store/useCampaignStore';
import { useArmyStore } from '../store/useArmyStore';
import { DailyBuffsPanel } from './learn/DailyBuffsPanel';
import { ExchangePanel } from './learn/ExchangePanel';
import { NewBadgeNotice, TitleChip, DecorFlag } from './collection/CollectionParts';
import { useCollectionStore } from '../store/useCollectionStore';
import { refreshCollection } from '../collection/record';
import { CAPSULE_RULES } from '../collection/stickers';
import { sfx } from '../utils/audioEngine';
import { loadUnits } from '../learn/gradePack';
import { usePortalLifecycle, startSortie, usePortal, playingLock, reportSortieLock, afterBattle, beginScope, ensureScope } from '../portal/usePortal';
import { childLock, fightModeOf, modeKeyOfView, GO_MODE } from '../portal/modes';
import type { CatwarsModeKey } from 'learning-app-kit/sanmon';
import { narrowToScope, NO_REGIONS_MESSAGE, NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE } from '../portal/scope';
import { PortalCard, SortieStamina } from '../portal/PortalCard';
import { training } from '../portal/training';
import { settleBattle, newBattleId } from '../utils/settleBattle';
import { TrialLock, useTrialAllows } from 'learning-app-kit/react';
import { catwarsTrialKeyOf, CATWARS_TRIAL_LABEL, type CatwarsTrialKey } from '../portal/trialFeatures';
import {
  currentExpedition, expeditionForWeek, expeditionChapter, expeditionDifficulty, expeditionEnemyBase, expeditionEnemyLevel, tuneExpeditionConfig,
} from '../expedition/expedition';
import { ExpeditionCard, ExpeditionRewardNote, FriendCard, VersusCard, TerritoryCard, ResearchCard, PatrolCard } from './home/HomeCards';
import { TodayThree, ClassGoalPanel } from './home/TodayParts';
import { BigButtons, NextStepCard, GroupScreen, type BigItem, type HomeGroup } from './home/HomeGroups';
import { HomeBackdrop } from './home/HomeBackdrop';
import { GuideHelp } from '../guide/GuideTour';
import { computeNextStep, type NextStep } from '../utils/nextStep';
import { useExpeditionStore } from '../store/useExpeditionStore';
import { useDueSkills } from 'learning-app-kit/react';
import { PORTAL } from '../portal/config';
import { setDue, useDue, dueInScope } from '../portal/due';
import type { Today3Go } from '../portal/today3';
import { settleExpedition } from '../utils/settleExpedition';
import { friendSetup, type FriendTarget } from '../friend/friendAttack';
import { noteLayoutEdited, flushShare } from '../portal/friendSync';
import { settleFriend, friendBonusFor } from '../utils/settleFriend';
import { bossSprite } from '../data/enemySprites';
import { territoryChapter, territoryDifficulty } from '../territory/setup';
import { pickSetup, pickChapter, type TerritoryPick } from '../legends/setup';
import { settleLegend, legendLootFor } from '../utils/settleLegend';
import { useLegendStore } from '../store/useLegendStore';
import { LEGEND_BY_ID, legendArtUrl, type LegendId } from '../legends/core';
import { REGION_BY_KEY } from '../territory/regions';
import { useChapterRegions, persistOpenRegionsNow } from '../territory/chapterRegions';
import { currentOpenRegions } from '../territory/status';
import { BossArt, rivalArtUrl } from '../territory/BossArt';
import { settleTerritory, territoryLootFor } from '../utils/settleTerritory';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { flagCount, WINS_FOR_BOSS, bossFlag } from '../territory/core';
import { patrolSetup } from '../patrol/setup';
import { rewardedToday, PATROL_CARDS, type PatrolPlan } from '../patrol/core';
import { usePatrolStore } from '../store/usePatrolStore';
import { settlePatrol, patrolLootFor } from '../utils/settlePatrol';
import { researchDay } from '../research/core';
import { lazyScreen } from './lazyScreen';
import {
  Button, Card, Chip, FacilityImg, Icon, Panel, PopVideoOverlay, ProgressBar, ScreenBackdrop, StatPill, TitleBar, TrialChip, useOptionalImage, RULE_ICON, iconOr,
} from './ui';

const font = { fontFamily: 'var(--cw-font)' };
// 戦闘・基地・出撃のじゅんび・収集・くんれんじょうなどの 画面は、ひらくときに はじめて 読みこむ（lazyScreen。ホームだけ 先に出す）
/** 端末の「データ節約」 */
const savingData = (): boolean => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
/** delayMs の あと、ひまな ときに 1回 やる。もどり値で とりやめ */
function whenIdle(fn: () => void, delayMs: number): () => void {
  let idle: number | null = null;
  const t = setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(fn, { timeout: 2_000 });
    else fn();
  }, delayMs);
  return () => { clearTimeout(t); if (idle !== null) window.cancelIdleCallback(idle); };
}

const FormationScreen = lazyScreen(() => import('./army/FormationScreen').then((m) => m.FormationScreen));
const BattleScene = lazyScreen(() => import('./game/BattleScene').then((m) => m.BattleScene));
const StageSelectScreen = lazyScreen(() => import('./game/StageSelectScreen').then((m) => m.StageSelectScreen));
const RangeSelect = lazyScreen(() => import('./game/RangeSelect').then((m) => m.RangeSelect));
const ArmyRosterScreen = lazyScreen(() => import('./army/ArmyRosterScreen').then((m) => m.ArmyRosterScreen));
const BaseBuilder = lazyScreen(() => import('./BaseBuilder').then((m) => m.BaseBuilder));
const CollectionScreen = lazyScreen(() => import('./collection/CollectionScreen').then((m) => m.CollectionScreen));
const ExpeditionScreen = lazyScreen(() => import('./expedition/ExpeditionParts').then((m) => m.ExpeditionScreen));
const FriendScreen = lazyScreen(() => import('./friend/FriendParts').then((m) => m.FriendScreen));
const VersusScreen = lazyScreen(() => import('./versus/VersusParts').then((m) => m.VersusScreen));
// 結果画面に足す 小さな 表示（戦闘が おわったあとに 出る。読みこむあいだは 何も 出さない）
const RescueChanceNote = lazyScreen(() => import('./individuals/IndividualParts').then((m) => m.RescueChanceNote), null);
const RescueResultNote = lazyScreen(() => import('./individuals/IndividualParts').then((m) => m.RescueResultNote), null);
const LegendResultNote = lazyScreen(() => import('./legends/LegendParts').then((m) => m.LegendResultNote), null);
const LegendPlanNote = lazyScreen(() => import('./legends/LegendParts').then((m) => m.LegendPlanNote), null);
const LegendEncounter = lazyScreen(() => import('./legends/LegendParts').then((m) => m.LegendEncounter));
const TerritoryResultNote = lazyScreen(() => import('./territory/TerritoryScreen').then((m) => m.TerritoryResultNote), null);
const ExpeditionResultNote = lazyScreen(() => import('./expedition/ExpeditionParts').then((m) => m.ExpeditionResultNote), null);
const FriendResultNote = lazyScreen(() => import('./friend/FriendParts').then((m) => m.FriendResultNote), null);
const TrainingScreen = lazyScreen(() => import('./training/TrainingScreen').then((m) => m.TrainingScreen));
const TerritoryScreen = lazyScreen(() => import('./territory/TerritoryScreen').then((m) => m.TerritoryScreen));
const ResearchScreen = lazyScreen(() => import('./research/ResearchScreen').then((m) => m.ResearchScreen));
const PatrolScreen = lazyScreen(() => import('./patrol/PatrolScreen').then((m) => m.PatrolScreen));
const PatrolResultNote = lazyScreen(() => import('./patrol/PatrolScreen').then((m) => m.PatrolResultNote), null);

/** 体験版で 先生が閉じた項目の ボタンの下の文（押すと kit の TrialLock） */
const TRIAL_LOCKED = 'たいけんばんでは つかえないよ';

// 出撃導線: ステージえらび（出題は 月の ちずで ひらいた 区画から 自動。範囲えらびは 無い）→ 出撃メンバー（5枠）→ 陣地づくり（施設の買う・レベル上げも ここ）→ 戦闘
// 陣地はステージごとに組む（ゾーンの広さが章によって変わるため）。
// 週がわりの遠征（CW-6a）: ホームのカード → 遠征の説明（expedition）→ 範囲えらび → 出撃メンバー → 陣地づくり → 戦闘（章えらびは無い）
// 同時対戦（CW-6c）: ホームのカード → 対戦の画面（versus。へや／れんしゅう → 出題範囲 → とく・おく・みる ×3。戦闘の画面・陣地づくりは 通らない。関門は 画面の中で 通す）
// くんれんじょう（2026-12-10）: ホームのカード（または 陣地づくりで スタミナが たりないとき）→ 単元をえらぶ → 項目をえらぶ → 単元アプリと同じ問題を とく（戦闘の問題とは 別の道。記録は 単元アプリの app_id）。もどると 来た画面（home か prep）
// なかまの 基地に いく（CW-6b）: ホームのカード → 相手をえらぶ（friend）→ 範囲えらび → 出撃メンバー → 陣地づくり → 戦闘（戦場・敵の基地は 相手に あわせて きまる）
/** 開発のときだけ：画面の確かめ（Playwright）で 出会いを まねる（window.__cwLegendForce＝true で かならず 出会う・false で 出会わない）。本番のビルドには入らない */
const devForceEncounter = (): boolean | undefined => (import.meta.env.DEV ? (window as unknown as { __cwLegendForce?: boolean }).__cwLegendForce : undefined);

type View = 'home' | 'army' | 'collection' | 'training' | 'territory' | 'research' | 'patrol' | 'range' | 'stage' | 'expedition' | 'friend' | 'versus' | 'formation' | 'prep' | 'battle' | 'buffs' | 'mercs';

interface Props {
  /** 上の階のメニューがあるときだけ（いまは CAT-WARS だけで動くので無い） */
  onExit?: () => void;
  playerName?: string;
}

export const CatWars: React.FC<Props> = ({ onExit, playerName }) => {
  const [view, setView] = useState<View>('home');
  const { resources, buildings, troops, lastTick } = usePlayerStore();
  const { resetBattleSession } = useBattleSetupStore();
  const {
    getTodayDailyStars, dailyStreak, todayAnswered, dailyGoal, updateDailyStreak, permanentUnlocks,
  } = useProgressStore();
  const campaign = useCampaignStore();
  const base = useBaseStore();

  const [activeChapterId, setActiveChapterId] = useState<string>(CAMPAIGN[0].id);
  /** えらんだ難易度の段（ふつう／むずかしい／げきむず） */
  const [activeTier, setActiveTier] = useState<ChapterTier>('normal');
  const army = useArmyStore((s) => s.army);
  /** 手持ちの上位5系統の平均レベル（脅威レベルの もと） */
  const topAvgLevel = useMemo(() => topFamiliesAvgLevel(army), [army]);
  const [quizSubtopics, setQuizSubtopics] = useState<string[]>([]);
  const gameState: GameState = { resources, buildings, troops, lastTick };
  // 施設は持ちつづける（useBaseStore）。きょう動かせる数は、きょう まちがえずに解いた数で決まる
  const owned = base.owned;
  const todayPerfect = useStudyStore(s => (s.todayDate === new Date().toISOString().slice(0, 10) ? s.todayPerfect : 0));
  const limit = activeFacilityLimit(todayPerfect);
  // 研究所（段階3）：完成した 研究の 効きめ（試合の 前の 入力・兵舎の 数え方・Lv上限）
  const researchRows = useResearchStore((s) => s.r);
  const fx = useMemo(() => effectsOf({ r: researchRows }), [researchRows]);
  const unlocked = useMemo(() => unlockedFamilies(owned, permanentUnlocks, fx), [owned, permanentUnlocks, fx]);
  const savedFormation = useArmyStore((s) => s.formation);
  const formation = useMemo(() => effectiveFormation(savedFormation, unlocked), [savedFormation, unlocked]);
  const loadout = useMemo(() => computeBattleLoadout(owned, [], permanentUnlocks, fx), [owned, permanentUnlocks, fx]);
  const dailyStars = getTodayDailyStars();
  /** 発電所：勝ったときの 💠 の上乗せ（放置の収入は無い） */
  const creditBonus = powerBonusWithResearch(owned[BuildingType.GOLD_MINE] ?? 0, base.levelOf(BuildingType.GOLD_MINE), fx);

  useEffect(() => {
    updateDailyStreak();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 収集：ホームに もどるたびに バッジ・ネコの図鑑を 決めなおす（傭兵召集・兵舎で ネコが ふえたときも）
  useEffect(() => { if (view === 'home') { try { refreshCollection(); } catch { /* noop */ } } }, [view]);
  const coins = useCollectionStore((s) => s.coins);
  const territoryFlags = useTerritoryStore((s) => flagCount(s));
  const researchDone = useMemo(() => completeCount({ r: researchRows }), [researchRows]);
  /** ホームの 4つの ボタンの 中の 画面（たたかう・そだてる・なかま）。ひらいているあいだも view は 'home'（もどると ここに もどる） */
  const [group, setGroup] = useState<HomeGroup | null>(null);
  // つぎに やること の もと（端末の中の数だけ。通信しない）
  const dueItems = useDue((s) => s.items);
  const dueKnown = useDue((s) => s.known);
  const dueScope = usePortal((s) => s.scope);
  const dueScopeDown = usePortal((s) => s.scopeUnavailable);
  const terrWins = useTerritoryStore((s) => s.wins);
  const terrFlags = useTerritoryStore((s) => s.flags);
  const terrBoss = useMemo(() => {
    let ready = 0, near = 0;
    for (const [k, n] of Object.entries(terrWins)) {
      if (terrFlags.includes(bossFlag(k))) continue;
      if (n >= WINS_FOR_BOSS) ready++; else if (n === WINS_FOR_BOSS - 1) near++;
    }
    return { ready, near };
  }, [terrWins, terrFlags]);
  const patrolLast = usePatrolStore((s) => s.l);
  const patrolRewarded = rewardedToday({ l: patrolLast }, researchDay(Date.now()));

  // 学級ポータル（名乗り・スタミナ・モードの開け閉め・サーバのかけら）。CW-5a
  usePortalLifecycle();
  const portalStudent = usePortal((s) => s.student);
  const portalModes = usePortal((s) => s.modes);
  const portalStatus = usePortal((s) => s.status);
  // わすれかけ（kit 0.47.0 の 覚え。30分は 通信しない。名乗っていない・体験・デモは 空で 通信 0件）→ portal/due.ts に わたす
  const dueStudentId = portalStudent?.studentId ?? null;
  const dueRes = useDueSkills(PORTAL, dueStudentId);
  useEffect(() => { setDue(dueStudentId, dueRes); }, [dueStudentId, dueRes.due, dueRes.at, dueRes.ok]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ホームの「きょうの 3つ」が 出題の範囲（先生が閉じた単元は のぞく）を 使うので、名乗っている子は ホームで 1回 読む（kit の 覚え。10分は 読みなおさない）
  useEffect(() => { if (dueStudentId && view === 'home') void ensureScope(); }, [dueStudentId, view]);
  /** 閉じているときの文（名乗っている子だけ。おためしは閉じない）。先に 全体の鍵、次に 1つずつの鍵 cw_*（portal/modes.ts） */
  const lockOf = (mode?: CatwarsModeKey | null): string | null => childLock(!!portalStudent, portalModes, mode);
  const homeLock = lockOf();
  const chapterLock = lockOf('cw_chapter');
  const territoryLock = lockOf('cw_territory');
  const expeditionLock = lockOf('cw_expedition');
  const patrolLock = lockOf('cw_patrol');
  const legendLock = lockOf('cw_legend');
  const friendLock = lockOf('cw_friend');
  const versusLock = lockOf('cw_versus');
  const trainingLock = lockOf('cw_training');
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  /** 閉じた入口（ホーム）を 押した：入らずに 文を出す（平日モードなら 先生の画面に のこる）。閉じていれば true */
  const refuse = (mode: CatwarsModeKey): boolean => {
    const msg = lockOf(mode);
    if (!msg) return false;
    setHomeNotice(msg);
    reportSortieLock(mode);
    return true;
  };
  /** 開いている画面の中の、べつの鍵の ボタンを 押した：その画面に のこる（わけは ボタンに 出ている）。閉じていれば true */
  const refuseHere = (mode: CatwarsModeKey): boolean => {
    if (!lockOf(mode)) return false;
    reportSortieLock(mode);
    return true;
  };
  /**
   * 戦闘の きっぷ。出撃の関門（portal/gate.ts）を通ったときだけ できる。戦闘の画面は これが無いと出さない
   * （関門を通らずに戦闘を始める道を残さない）。戦闘が おわったら 消す。
   */
  const [battleTicket, setBattleTicket] = useState<{
    id: string; chapterId: string; tier: ChapterTier; expeditionWeek?: number; friend?: { t: FriendTarget; day: string };
    territory?: TerritoryPick; patrol?: PatrolPlan;
  } | null>(null);
  /** いまの出撃が 月の ちずの 区画の 戦い・主か（区画の key と 主かどうか。ふだんの章・遠征・なかまの 基地なら null） */
  const [territoryPick, setTerritoryPick] = useState<TerritoryPick | null>(null);
  /** いまの出撃が パトロール（わすれかけ ミニ戦）か（まわる 項目と 単元。ふだんの章・遠征なら null） */
  const [patrolPick, setPatrolPick] = useState<PatrolPlan | null>(null);
  /** パトロールの 結果画面に出す（その戦いで まちがえずに といた数・勝ったか）・まちがえずに とけた 単元（といた 順。研究 +1 の 行き先） */
  const [patrolPerfect, setPatrolPerfect] = useState(0);
  const [patrolWin, setPatrolWin] = useState(false);
  const patrolUnitsRef = useRef<string[]>([]);
  /** 伝説に 出会った とき（演出を 出してから 戦闘に すすむ。出会いは 区画の 戦いを はじめるとき 1回だけ 抽選） */
  const [encounter, setEncounter] = useState<LegendId | null>(null);
  /** 区画の 戦いの 結果画面に出す（その戦いで まちがえずに といた数） */
  const [territoryPerfect, setTerritoryPerfect] = useState(0);
  /** 区画の 戦いの 結果（勝ったか。救出の 結果の 出しわけ） */
  const [territoryWin, setTerritoryWin] = useState(false);
  /** くんれんじょうを 開くとき はじめに 開く 単元・タブ（月の ちずの「くんれんじょうで ひらく」から） */
  const [trainingUnit, setTrainingUnit] = useState<string | null>(null);
  /** いまの出撃が なかまの 基地を 攻めるものか（えらんだ 相手と その日の日づけ。ふだんの章・遠征なら null） */
  const [friendPick, setFriendPick] = useState<{ t: FriendTarget; day: string } | null>(null);
  /** いまの出撃が 週がわりの遠征か（その週の番号。ふだんの章なら null） */
  const [expeditionWeek, setExpeditionWeek] = useState<number | null>(null);
  /** いまの週の遠征（ホームに もどるたびに 決めなおす＝月曜 0:00 を またいでも 新しい週になる） */
  const expedition = useMemo(() => currentExpedition(), [view]);
  const expeditionStars = useExpeditionStore((s) => s.best[expedition.weekStart]);
  /** 遠征の戦闘の 結果画面に出す（その戦いで まちがえずに といた数） */
  const [expeditionPerfect, setExpeditionPerfect] = useState(0);
  /** なかまの 基地の 戦闘の 結果画面に出す（その戦いで まちがえずに といた数） */
  const [friendPerfect, setFriendPerfect] = useState(0);
  const [sortieBusy, setSortieBusy] = useState(false);
  /** 出撃の はじめの 画面（章えらび・出撃メンバー）の ファイルを、ホームが 落ちついたら 読んでおく（「データ節約」では しない） */
  useEffect(() => {
    if (view !== 'home' || savingData()) return;
    return whenIdle(() => { void StageSelectScreen.preload().then(FormationScreen.preload); }, 1_200);
  }, [view]);
  const [sortieMsg, setSortieMsg] = useState<string | null>(null);
  /** 出撃を ことわられた わけが スタミナの たりなさか（陣地づくりに「くんれんじょうへ」を 出す） */
  const [sortieShort, setSortieShort] = useState(false);
  /** くんれんじょうから もどる先（ホーム／陣地づくり） */
  const [trainingFrom, setTrainingFrom] = useState<'home' | 'prep' | 'stage' | 'territory' | 'research'>('home');

  // 遊んでいる とちゅう（出撃の準備・戦闘）で モードが閉じたら（平日モードの時間になった・先生が閉じた・番号ごとの停止）、
  // 見るのは いま 遊んでいる画面の 鍵だけ（全体＋cw_*。開いている べつのモードの子は もどさない）。
  // すぐ ホームに もどす（CW-5b。SANMON の App.tsx と同じ）。モードは usePortal が 2分ごと・タブに もどったときに 読みなおす。
  // その戦闘の 勝ちの ごほうび・章の記録は 無し・出撃の スタミナは もどらない（SANMON と同じ）。解いた問題の ごほうびと記録は のこる。
  /** いま えらんでいる 戦い（何の 鍵で 出るかを 決める。どれも 無ければ 章） */
  const fightPicks = { patrol: patrolPick, territory: territoryPick, friend: friendPick, expeditionWeek };
  const playKey = modeKeyOfView(view, view === 'battle' && battleTicket ? battleTicket : fightPicks);
  const playLock = playingLock(portalModes, playKey);
  useEffect(() => {
    if (!playLock) return;
    if (!['training', 'territory', 'research', 'patrol', 'range', 'stage', 'expedition', 'friend', 'versus', 'formation', 'prep', 'battle'].includes(view)) return;
    if (view === 'battle') afterBattle();
    setBattleTicket(null);
    setEncounter(null);
    setFriendPick(null);
    setTerritoryPick(null);
    setPatrolPick(null);
    setSortieMsg(null);
    setHomeNotice(playLock);
    setGroup(null);
    setView('home');
  }, [playLock, view]);

  /** この出撃で 出る 単元（スタミナの 町の 候補）。区画の戦い・主＝その区画／伝説＝その伝説の区画／パトロール＝まわる単元／ほかは 無し（＝出題の範囲ぜんぶ） */
  /** 章（ふつうの 出撃）か：遠征・なかまの 基地・区画・パトロールでは ない */
  const isChapterRun = !patrolPick && !territoryPick && !friendPick && expeditionWeek == null;
  /** 章の 出題の 単元＝月の ちずで ひらいている 区画（先生が 閉じた 単元は のぞく）。えらべない（2026-12-17）。1つも 無いときは undefined にして 出撃で 止める */
  const chapterRegions = useChapterRegions();
  const sortieUnits: readonly string[] | undefined = patrolPick
    ? patrolPick.units
    : territoryPick ? (territoryPick.legend ? LEGEND_BY_ID[territoryPick.legend.id].regions : [territoryPick.key])
    : isChapterRun && chapterRegions.keys.length > 0 ? chapterRegions.keys : undefined;

  // 先読み（2026-12-21）：出撃メンバー → 陣地づくりと 戦闘の ファイル／陣地づくり → 戦闘の ファイル、つぎに その戦いの 問題。
  // 読むのは つぎに かならず 要る ぶんだけ（問題は 出る 単元だけ）。順は「次の画面 → 問題」
  const prepUnitSig = view === 'prep' ? (sortieUnits ?? quizSubtopics).filter((k) => !dueScope || dueScope.includes(k)).join(',') : '';
  useEffect(() => {
    if (view === 'formation') return whenIdle(() => { void BaseBuilder.preload().then(BattleScene.preload); }, 0);
    if (view !== 'prep') return;
    let on = true;
    const cancel = whenIdle(() => { void BattleScene.preload().then(() => { if (on && prepUnitSig) void loadUnits(prepUnitSig.split(',')); }); }, 0);
    return () => { on = false; cancel(); };
  }, [view, prepUnitSig]);
  // 戦闘に はいったら（作戦せつめいを 読んでいる あいだに）その戦いの 問題を 読む
  useEffect(() => { if (view === 'battle' && quizSubtopics.length) void loadUnits(quizSubtopics); }, [view, quizSubtopics]);

  /** 出撃の関門。ここだけが battleTicket を作る */
  const beginBattle = async (chapterId: string) => {
    if (sortieBusy) return;
    setSortieBusy(true);
    setSortieMsg(null);
    setSortieShort(false);
    try {
      // 章：出す 問題は 月の ちずで ひらいている 区画の 単元だけ（いま 数えなおす。ひらいた 区画は セーブに のこす）
      let chapterUnits: string[] | null = null;
      if (isChapterRun) {
        persistOpenRegionsNow();
        const cr = currentOpenRegions();
        if (cr.keys.length === 0) { setSortieMsg(cr.down || !cr.known ? SCOPE_UNAVAILABLE_MESSAGE : cr.available > 0 ? NO_REGIONS_MESSAGE : NO_UNITS_MESSAGE); return; }
        chapterUnits = cr.keys;
      }
      // この戦いの鍵（パトロール・伝説・区画・なかま・遠征・章）。閉じていれば 関門が スタミナを 使う前に 止める
      const mode = fightModeOf(fightPicks);
      const r = await startSortie(formation, { units: chapterUnits ?? sortieUnits, mode });
      if (r.ok === false) {
        // 区画・伝説・パトロールの 単元が 閉じている：スタミナを 使う前に 関門が 止める（文は その戦いの もの）
        const own = sortieUnits && r.kind === 'scope' ? (patrolPick ? 'この たんげんは いま あそべないよ' : territoryPick?.legend ? 'この 伝説の たんげんは いま あそべないよ' : 'この 区画の たんげんは いま あそべないよ') : null;
        setSortieMsg(own ?? r.message); setSortieShort(r.kind === 'stamina'); return;
      }
      if (patrolPick) {
        // パトロール：出す 問題は まわる 項目の 単元だけ（いま 閉じている 単元は のぞく）。出会いの 抽選・章の記録・遠征には 数えない
        const openUnits = patrolPick.units.filter((k) => !r.units || r.units.includes(k));
        if (openUnits.length === 0) { setSortieMsg('この たんげんは いま あそべないよ'); return; }
        setQuizSubtopics(openUnits);
        setPatrolPerfect(0); setPatrolWin(false); patrolUnitsRef.current = [];
        setBattleTicket({ id: newBattleId(), chapterId, tier: 'normal', patrol: patrolPick });
        setView('battle');
        return;
      }
      if (territoryPick) {
        // 区画の 戦い：出す 問題は その区画の 単元だけ。単元が いま 閉じていたら（先生が 閉じた・体験に 出していない）出撃させない
        // 伝説の 撃退戦・試練は 関係する 単元を まぜる（閉じた 単元は のぞく）。区画の 戦い・主は その区画の 単元だけ
        const units = territoryPick.legend ? LEGEND_BY_ID[territoryPick.legend.id].regions : [territoryPick.key];
        const openUnits = units.filter((k) => !r.units || r.units.includes(k));
        if (openUnits.length === 0) { setSortieMsg(territoryPick.legend ? 'この 伝説の たんげんは いま あそべないよ' : 'この 区画の たんげんは いま あそべないよ'); return; }
        setQuizSubtopics(openUnits);
        setTerritoryPerfect(0);
        // 出会い（段階4）：区画の 戦い・主を はじめるとき 1回 抽選（伝説の 戦いでは 抽選しない）。当たったら 作戦説明の 前に 演出を 出す
        // 伝説の 戦いが 閉じているあいだは 抽選も しない（出会っても 戦えないので。開いたら また 会える）
        const legendShut = childLock(!!usePortal.getState().student, usePortal.getState().modes, 'cw_legend') != null;
        const met = legendShut ? null : territoryPick.legend ? null : useLegendStore.getState().checkEncounter(territoryPick.key, { force: devForceEncounter() });
        setEncounter(met);
        setBattleTicket({ id: newBattleId(), chapterId, tier: 'normal', territory: territoryPick });
        setView('battle');
        return;
      }
      // 出題の範囲：先生が SOL で閉じた単元・体験版に出していない単元は 出さない（関門が 読んだ範囲）
      if (chapterUnits) {
        // 章：ひらいている 区画の 単元 ∩ 出題の 範囲（関門が 読んだ）。選べない
        const open = chapterUnits.filter((k) => !r.units || r.units.includes(k));
        if (open.length === 0) { setSortieMsg(NO_UNITS_MESSAGE); return; }
        setQuizSubtopics(open);
      } else setQuizSubtopics((cur) => narrowToScope(cur, r.units));
      if (friendPick) {
        // なかまの 基地は 章の記録（連敗＝サポートモード）にも 遠征にも 数えない
        setFriendPerfect(0);
        setBattleTicket({ id: newBattleId(), chapterId, tier: 'normal', friend: friendPick });
      } else if (expeditionWeek != null) {
        // 遠征は 章の記録（連敗＝サポートモード）に数えない
        setExpeditionPerfect(0);
        setBattleTicket({ id: newBattleId(), chapterId, tier: 'normal', expeditionWeek });
      } else {
        campaign.recordAttempt(chapterId, activeTier);
        setBattleTicket({ id: newBattleId(), chapterId, tier: activeTier });
      }
      setView('battle');
    } finally {
      setSortieBusy(false);
    }
  };

  /**
   * 勝ち負けが決まった瞬間に1回だけ：勝ちの 💠・章の記録（クリア・★・連敗の数）を入れる（utils/settleBattle.ts）。
   * BattleScene の 戦闘終了の useEffect が呼ぶ。結果画面のまま 読みなおしても のこる。入れたら すぐ セーブを送る。
   */
  const handleSettle = (win: boolean, loot: { gold: number }, stars?: 1 | 2 | 3, quiz?: { answered: number; perfect: number }) => {
    if (!battleTicket) return;
    if (battleTicket.patrol) {
      // パトロール：まちがえずに 1問いじょう といて 勝ったときだけ、きょう 1回の ごほうび。章の記録・区画の 勝ち・救出には 数えない
      if (!quiz) return;
      setPatrolPerfect(quiz.perfect);
      setPatrolWin(win);
      const done = settlePatrol({ battleId: battleTicket.id, win, perfect: quiz.perfect, perfectUnits: patrolUnitsRef.current });
      if (done) afterBattle();
      return;
    }
    if (battleTicket.territory?.legend) {
      // 伝説の 撃退戦・試練：まちがえずに 1問いじょう といた 勝ちだけ 数える。区画の 勝ち・章の記録・救出には 数えない
      if (!quiz) return;
      setTerritoryPerfect(quiz.perfect);
      setTerritoryWin(win);
      const done = settleLegend({
        battleId: battleTicket.id, id: battleTicket.territory.legend.id, trial: battleTicket.territory.legend.trial, win, perfect: quiz.perfect, formation,
      });
      if (done) afterBattle();
      return;
    }
    if (battleTicket.territory) {
      // 月の ちず：区画の 勝ち（まちがえずに 1問いじょう）・主の 旗。章の記録・遠征の星には 数えない。サーバには 送らない（セーブに 入るだけ）
      if (!quiz) return;
      setTerritoryPerfect(quiz.perfect);
      setTerritoryWin(win);
      const done = settleTerritory({
        battleId: battleTicket.id, key: battleTicket.territory.key, boss: battleTicket.territory.boss, win, perfect: quiz.perfect, formation,
      });
      if (done) afterBattle();
      return;
    }
    if (battleTicket.friend) {
      // なかまの 基地：きょうの その枠の 自分の星（前より良いときだけ）・その日 1回目の 勝ちの 💠。サーバには 何も 送らない
      if (!quiz) return;
      setFriendPerfect(quiz.perfect);
      const done = settleFriend({
        battleId: battleTicket.id, day: battleTicket.friend.day, slot: battleTicket.friend.t.slot,
        win, stars, perfect: quiz.perfect,
      });
      if (done) afterBattle();
      return;
    }
    if (battleTicket.expeditionWeek != null) {
      // 遠征：今週の自分の星（前より良いときだけ）・勝ちの 💠。結果画面のボタン（quiz なし）では 二重に入らない
      if (!quiz) return;
      setExpeditionPerfect(quiz.perfect);
      const done = settleExpedition({
        battleId: battleTicket.id, weekStart: expeditionForWeek(battleTicket.expeditionWeek).weekStart,
        win, gold: loot.gold, stars, perfect: quiz.perfect,
      });
      if (done) afterBattle();
      return;
    }
    const done = settleBattle({ battleId: battleTicket.id, chapterId: battleTicket.chapterId, tier: battleTicket.tier, win, gold: loot.gold, stars });
    if (done) afterBattle();
  };

  /** 結果画面のボタン・退却：画面を閉じる（まだ結果を入れていない＝退却 のときだけ ここで 負けとして入れる。💠 は無し） */
  const handleEndBattle = (win: boolean, loot: { gold: number }, stars?: 1 | 2 | 3) => {
    handleSettle(win, loot, stars);
    const fromTerritory = !!battleTicket?.territory;
    const fromPatrol = !!battleTicket?.patrol;
    setEncounter(null);
    setBattleTicket(null);
    setExpeditionWeek(null);
    setFriendPick(null);
    setTerritoryPick(null);
    setPatrolPick(null);
    setView(fromTerritory ? 'territory' : fromPatrol ? 'patrol' : 'home');
    // 解いた問題の記録を まとめて送る・セーブを しまう（名乗っているときだけ。中身が変わっていなければ 送らない）
    afterBattle();
  };

  // 体験版（SOL の体験の入口）：先生が PRISM の管理タブで閉じた項目（portal/trialFeatures.ts。体験でなければ いつも使える）
  const trialAllows = useTrialAllows();
  const trialOpen = (key: CatwarsTrialKey) => trialAllows(key);
  const viewKey = catwarsTrialKeyOf(view);
  if (viewKey && !trialOpen(viewKey)) {
    // 閉じた項目の画面には 入れない（ボタンから来ても・とちゅうで設定が読めても）
    return (
      <div className="fixed inset-0 z-[130]" style={font} data-testid="trial-lock">
        <TrialLock label={CATWARS_TRIAL_LABEL[viewKey]} onBack={() => { setBattleTicket(null); setTerritoryPick(null); setPatrolPick(null); setView('home'); }} />
      </div>
    );
  }

  // ── サブ画面 ───────────────────────────────
  if (view === 'army') return <ArmyRosterScreen onBack={() => setView('home')} />;
  if (view === 'training') return <TrainingScreen onBack={() => { setTrainingUnit(null); setView(trainingFrom); }} initialUnit={trainingUnit ?? undefined} />;
  if (view === 'territory') {
    return (
      <TerritoryScreen locked={territoryLock} dojoLock={trainingLock} legendLock={legendLock}
        onBack={() => { setTerritoryPick(null); setView('home'); }}
        onDojo={(key) => {
          if (refuseHere('cw_training')) return;
          if (!training.available() || !trialOpen('sortie')) return;
          sfx.select(); void beginScope();
          setHomeNotice(null); setTrainingFrom('territory'); setTrainingUnit(key); setView('training');
        }}
        onFight={(key, boss) => {
          if (refuse('cw_territory')) { setView('home'); return; }
          sfx.select(); void beginScope();
          setSortieMsg(null); setSortieShort(false); resetBattleSession(); setExpeditionWeek(null); setFriendPick(null);
          setTerritoryPick({ key, boss });
          setActiveChapterId(territoryChapter(REGION_BY_KEY[key], boss).id);
          setActiveTier('normal');
          setView('formation');
        }}
        onFightLegend={(id, trial) => {
          if (refuseHere('cw_legend')) return;
          sfx.select();   // 範囲は 月の ちずの 画面を ひらいたとき 読みずみ（画面の beginScope）
          setSortieMsg(null); setSortieShort(false); resetBattleSession(); setExpeditionWeek(null); setFriendPick(null);
          const pick: TerritoryPick = { key: LEGEND_BY_ID[id].field, boss: false, legend: { id, trial } };
          setTerritoryPick(pick);
          setActiveChapterId(pickChapter(pick).id);
          setActiveTier('normal');
          setView('formation');
        }} />
    );
  }
  if (view === 'patrol') {
    return (
      <PatrolScreen locked={patrolLock} dojoLock={trainingLock}
        onBack={() => { setPatrolPick(null); setView('home'); }}
        onDojo={() => {
          if (refuseHere('cw_training')) return;
          if (!training.available() || !trialOpen('sortie')) return;
          sfx.select(); void beginScope();
          setHomeNotice(null); setTrainingFrom('home'); setTrainingUnit(null); setView('training');
        }}
        onStart={(plan) => {
          if (refuse('cw_patrol')) { setView('home'); return; }
          sfx.select(); void beginScope();
          setSortieMsg(null); setSortieShort(false); resetBattleSession(); setExpeditionWeek(null); setFriendPick(null); setTerritoryPick(null);
          setPatrolPick(plan);
          setActiveChapterId(patrolSetup(plan, topAvgLevel)?.chapter.id ?? CAMPAIGN[1].id);
          setActiveTier('normal');
          setView('formation');
        }} />
    );
  }
  if (view === 'research') {
    return (
      <ResearchScreen onBack={() => setView('home')}
        onDojo={(key) => {
          if (refuseHere('cw_training')) return;
          if (!training.available() || !trialOpen('sortie')) return;
          sfx.select(); void beginScope();
          setHomeNotice(null); setTrainingFrom('research'); setTrainingUnit(key); setView('training');
        }}
        onFight={(key) => {
          if (refuse('cw_territory')) { setView('home'); return; }
          sfx.select(); void beginScope();
          setSortieMsg(null); setSortieShort(false); resetBattleSession(); setExpeditionWeek(null); setFriendPick(null);
          setTerritoryPick({ key, boss: false });
          setActiveChapterId(territoryChapter(REGION_BY_KEY[key], false).id);
          setActiveTier('normal');
          setView('formation');
        }}
        locked={territoryLock} dojoLock={trainingLock}
        onTerritory={() => { if (refuseHere('cw_territory')) return; sfx.select(); setView('territory'); }} />
    );
  }
  if (view === 'collection') return <CollectionScreen onBack={() => setView('home')} />;

  if (view === 'range') {
    return (
      <RangeSelect
        onBack={() => setView(friendPick ? 'friend' : expeditionWeek != null ? 'expedition' : 'home')}
        nextLabel={friendPick ? 'この範囲で なかまの 基地へ →' : expeditionWeek != null ? 'この範囲で 遠征の 出撃メンバーへ →' : undefined}
        onConfirm={(subs) => {
          setQuizSubtopics(subs);
          if (friendPick) {
            // なかまの 基地：戦場は 相手に あわせて きまっている（章えらびは とばす）。難易度は ふつう＋手持ちに合わせた 敵の強さ
            setActiveChapterId(CAMPAIGN.find((c) => c.no === friendPick.t.chapterNo)?.id ?? CAMPAIGN[1].id);
            setActiveTier('normal');
            setView('formation');
          } else if (expeditionWeek != null) {
            // 遠征：戦場は 週で決まっている（章えらびは とばす）。難易度は ふつう＋手持ちに合わせた 敵の強さ
            setActiveChapterId(expeditionForWeek(expeditionWeek).chapter.id);
            setActiveTier('normal');
            setView('formation');
          } else setView('stage');
        }}
      />
    );
  }

  if (view === 'stage') {
    return (
      <StageSelectScreen
        loadout={loadout}
        onBack={() => setView('home')}
        avgLevel={topAvgLevel}
        trainingLock={trainingLock} territoryLock={territoryLock}
        onTraining={training.available() && trialOpen('sortie') ? () => { if (refuseHere('cw_training')) return; setTrainingFrom('stage'); setTrainingUnit(null); setView('training'); } : undefined}
        onTerritory={trialOpen('sortie') ? () => { if (refuseHere('cw_territory')) return; sfx.select(); setView('territory'); } : undefined}
        onStart={(chapterId, tier) => {
          setActiveChapterId(chapterId);
          setActiveTier(tier);
          // ステージを決めたら、その敵に合わせて 出撃メンバー（5枠）をえらぶ → 陣地づくり
          setView('formation');
        }}
      />
    );
  }

  if (view === 'expedition') {
    return (
      <ExpeditionScreen expedition={expedition} avgLevel={topAvgLevel} locked={expeditionLock}
        onBack={() => { setExpeditionWeek(null); setView('home'); }}
        onStart={() => {
          if (refuse('cw_expedition')) { setView('home'); return; }
          void beginScope();
          setSortieMsg(null); resetBattleSession(); setFriendPick(null); setTerritoryPick(null); setExpeditionWeek(expedition.week); setView('range');
        }} />
    );
  }

  if (view === 'friend') {
    return (
      <FriendScreen avgLevel={topAvgLevel} locked={friendLock}
        onBack={() => { setFriendPick(null); setView('home'); }}
        onPick={(t, day) => {
          if (refuse('cw_friend')) { setView('home'); return; }
          void beginScope();
          setSortieMsg(null); resetBattleSession(); setExpeditionWeek(null); setTerritoryPick(null); setFriendPick({ t, day }); setView('range');
        }} />
    );
  }

  if (view === 'versus') {
    // 同時対戦：出撃の関門（スタミナ）は 画面の中で「たたかう」を おしたとき 通す（portal/usePortal.ts の startSortie）。ネコの レベルは みんな同じ
    return <VersusScreen formation={formation} unlocked={unlocked} locked={versusLock} onBack={() => setView('home')} />;
  }

  if (view === 'formation') {
    if (patrolPick) {
      const su = patrolSetup(patrolPick, topAvgLevel);
      if (su) {
        return (
          <FormationScreen chapter={su.chapter} tier="normal" difficulty={su.difficulty}
            onBack={() => { setPatrolPick(null); setView('patrol'); }} onProceed={() => setView('prep')} />
        );
      }
    }
    if (territoryPick) {
      return (
        <FormationScreen chapter={pickChapter(territoryPick)} tier="normal"
          difficulty={pickSetup(territoryPick, topAvgLevel)?.difficulty ?? territoryDifficulty(REGION_BY_KEY[territoryPick.key], territoryPick.boss, topAvgLevel)}
          onBack={() => setView('territory')} onProceed={() => setView('prep')} />
      );
    }
    if (friendPick) {
      const su = friendSetup(friendPick.t, topAvgLevel);
      return (
        <FormationScreen chapter={su.chapter} tier="normal" difficulty={su.difficulty}
          onBack={() => setView('range')} onProceed={() => setView('prep')} />
      );
    }
    if (expeditionWeek != null) {
      const e = expeditionForWeek(expeditionWeek);
      return (
        <FormationScreen chapter={expeditionChapter(e)} tier="normal" difficulty={expeditionDifficulty(e, topAvgLevel)}
          onBack={() => setView('range')} onProceed={() => setView('prep')} />
      );
    }
    const chapter = CHAPTER_BY_ID[activeChapterId] ?? CAMPAIGN[0];
    return (
      <FormationScreen chapter={chapter} tier={activeTier}
        onBack={() => setView('stage')} onProceed={() => setView('prep')} />
    );
  }

  if (view === 'prep') {
    const psu = patrolPick ? patrolSetup(patrolPick, topAvgLevel) : null;
    const fsu = friendPick ? friendSetup(friendPick.t, topAvgLevel) : null;
    const chapter = psu ? psu.chapter : territoryPick ? pickChapter(territoryPick) : fsu ? fsu.chapter : expeditionWeek != null ? expeditionChapter(expeditionForWeek(expeditionWeek)) : CHAPTER_BY_ID[activeChapterId] ?? CAMPAIGN[0];
    return (
      <BaseBuilder
        chapter={chapter}
        enemyBase={psu ? psu.enemyBase : fsu ? fsu.enemyBase : undefined}
        onLayoutEdited={noteLayoutEdited}
        onBack={() => { setSortieMsg(null); setSortieShort(false); void flushShare(); setView('formation'); }}
        onProceed={() => { void flushShare(); void beginBattle(chapter.id); }}
        proceedBusy={sortieBusy}
        proceedSlot={<SortieStamina units={sortieUnits} message={sortieMsg} short={sortieShort} trainingLock={trainingLock}
          onTraining={training.available() && trialOpen('sortie') ? (unit) => { if (refuseHere('cw_training')) return; sfx.select(); setSortieMsg(null); setSortieShort(false); void flushShare(); setTrainingFrom('prep'); setTrainingUnit(unit ?? null); setView('training'); } : undefined} />}
      />
    );
  }

  if (view === 'battle' && battleTicket && battleTicket.patrol) {
    // パトロール：戦場は まわる 最初の 単元の 区画の マップ。敵の 基地・波を 小さく（patrol/setup.ts）・問題カードは 3まい・まわる 項目の 問題だけ。サポートモードは無し
    const su = patrolSetup(battleTicket.patrol, topAvgLevel);
    if (!su) return null;
    const { active } = splitActiveLayout(base.getLayout(su.chapter.id), limit);
    const facilityMults = battleFacilityMults(base.levelOf, fx);
    return (
      <>
      <BattleScene
        attackerState={gameState}
        defenderBuildings={su.enemyBase}
        playerDeployments={active}
        battleMap={su.map}
        loadout={computeBattleLoadout(owned, active, permanentUnlocks, fx)}
        formation={formation}
        facilityMults={facilityMults}
        creditBonus={0}
        chapter={su.chapter}
        difficulty={su.difficulty}
        assistLevel={0}
        tier="normal"
        quizSubtopics={quizSubtopics}
        expedition={{
          enemyLevel: su.enemyLevel, ruleIcon: 'helmet', ruleName: 'パトロール',
          label: 'パトロール', kicker: 'PATROL', winLabel: 'パトロール かんりょう！', hideBoss: true,
          loseNote: 'まけても ネコたちの けいけんちは 手に入るよ。パトロールは なんかいでも できる（ごほうびは 1日 1回）。',
          cardLimit: PATROL_CARDS,
          focus: su.focus,
          loot: (win, q) => patrolLootFor(win, q.perfect),
          onAnswered: (unitKey, perfect) => { if (perfect) patrolUnitsRef.current = [...patrolUnitsRef.current, unitKey]; },
          resultExtra: <PatrolResultNote battleId={battleTicket.id} win={patrolWin} perfect={patrolPerfect} />,
        }}
        onSettle={handleSettle}
        onEndBattle={handleEndBattle}
      />
      <PopVideoOverlay key={battleTicket.id} name="sortie" />
      </>
    );
  }

  if (view === 'battle' && battleTicket && battleTicket.territory) {
    // 月の ちず：戦場・敵は 区画で きまる。敵の強さは 手持ちに 合わせる（遠征と同じしくみ・基準 Lv1）。出る 問題は その区画の 単元だけ。サポートモードは無し
    const t = battleTicket.territory;
    const su = pickSetup(t, topAvgLevel);
    if (!su) return null;
    const lg = su.legend ?? null;
    const { active } = splitActiveLayout(base.getLayout(su.chapter.id), limit);
    const facilityMults = battleFacilityMults(base.levelOf, fx);
    return (
      <>
      <BattleScene
        attackerState={gameState}
        defenderBuildings={su.map.enemyBase}
        playerDeployments={active}
        battleMap={su.map}
        loadout={computeBattleLoadout(owned, active, permanentUnlocks, fx)}
        formation={formation}
        facilityMults={facilityMults}
        creditBonus={0}
        chapter={su.chapter}
        difficulty={su.difficulty}
        assistLevel={0}
        tier="normal"
        quizSubtopics={quizSubtopics}
        stageFx={t.boss && !t.legend ? stageFxForRegionBoss(t.key) : undefined}
        expedition={lg && t.legend ? {
          // 伝説の 撃退戦・試練（出会ったあとだけ ここに 来る。名前・絵を 出して よい）
          enemyLevel: su.enemyLevel, ruleIcon: 'crown', ruleName: lg.name,
          label: `${lg.name}の ${t.legend.trial ? 'しれん' : 'げきたい戦'}`, kicker: t.legend.trial ? 'LEGEND TRIAL' : 'LEGEND',
          winLabel: t.legend.trial ? `${lg.name}の しれんに うちかった！` : `${lg.name}の しもべを げきたいした！`,
          loseNote: 'まけても ネコたちの けいけんちは 手に入るよ。伝説の 戦いは なんかいでも ちょうせん できる。',
          enemyArt: (size) => <img src={legendArtUrl(lg.id)} alt="" draggable={false} style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0 }} />,
          bossUnitArt: lg.id === 'nova' ? legendArtUrl(lg.id) : undefined,
          hideBoss: true,
          loot: (win, q) => legendLootFor(lg.id, t.legend!.trial, win, q.perfect),
          introExtra: <LegendPlanNote id={lg.id} trial={t.legend.trial} />,
          resultExtra: <LegendResultNote battleId={battleTicket.id} id={lg.id} trial={t.legend.trial} win={territoryWin} perfect={territoryPerfect} />,
        } : {
          enemyLevel: su.enemyLevel, ruleIcon: t.boss ? 'crown' : 'enemy', ruleName: su.region.name,
          label: t.boss ? `区画の 主：${su.region.boss}` : su.region.name, kicker: t.boss ? 'REGION BOSS' : 'MOON TERRITORY',
          winLabel: t.boss ? `${su.region.boss}を たおした！` : `${su.region.name}の 守りを ぬけた！`,
          loseNote: 'まけても ネコたちの けいけんちは 手に入るよ。区画の 戦いは なんかいでも ちょうせん できる。',
          enemyArt: t.boss ? (size) => <BossArt regionKey={t.key} size={size} /> : undefined,
          bossUnitArt: t.boss ? rivalArtUrl(t.key) : undefined,
          hideBoss: !t.boss,
          loot: (win, q) => territoryLootFor(t.key, t.boss, win, q.perfect),
          // 研究所：その区画の 単元を まちがえずに 1問 といたら 研究の 数に 足す（戦い・主。通信なし）
          onAnswered: (unitKey, perfect) => { if (perfect && unitKey === t.key) useResearchStore.getState().notePerfect(unitKey); },
          introExtra: <RescueChanceNote />,
          resultExtra: <><TerritoryResultNote regionKey={t.key} boss={t.boss} perfect={territoryPerfect} /><RescueResultNote battleId={battleTicket.id} win={territoryWin} perfect={territoryPerfect} /></>,
        }}
        onSettle={handleSettle}
        onEndBattle={handleEndBattle}
      />
      {encounter ? <LegendEncounter id={encounter} onContinue={() => setEncounter(null)} /> : <PopVideoOverlay key={battleTicket.id} name="sortie" />}
      </>
    );
  }

  if (view === 'battle' && battleTicket && battleTicket.friend) {
    // なかまの 基地：戦場・敵の基地は 相手の 配置に あわせて きまる。敵の強さは 手持ちに 合わせる（遠征と同じしくみ・基準 Lv1）。サポートモードは無し
    const f = battleTicket.friend;
    const su = friendSetup(f.t, topAvgLevel);
    const { active } = splitActiveLayout(base.getLayout(su.chapter.id), limit);
    const facilityMults = battleFacilityMults(base.levelOf, fx);
    return (
      <>
      <BattleScene
        attackerState={gameState}
        defenderBuildings={su.enemyBase}
        playerDeployments={active}
        battleMap={su.map}
        loadout={computeBattleLoadout(owned, active, permanentUnlocks, fx)}
        formation={formation}
        facilityMults={facilityMults}
        creditBonus={0}
        chapter={su.chapter}
        difficulty={su.difficulty}
        assistLevel={0}
        tier="normal"
        quizSubtopics={quizSubtopics}
        expedition={{
          enemyLevel: su.enemyLevel, ruleIcon: 'friend', ruleName: 'なかまの 基地',
          label: 'なかまの 基地', kicker: 'FRIEND BASE', winLabel: 'なかまの 基地を せめおとした！', hideBoss: true,
          loseNote: 'まけても ネコたちの けいけんちは 手に入るよ。なかまの 基地は なんかいでも ちょうせん できる。あいてには 何も 伝わらないよ！',
          loot: (win, q) => friendBonusFor(f.day, win, q.perfect),
          resultExtra: <FriendResultNote day={f.day} slot={f.t.slot} label={f.t.label} perfect={friendPerfect} />,
        }}
        onSettle={handleSettle}
        onEndBattle={handleEndBattle}
      />
      {/* 動画 sortie（あれば。出撃の関門を 通ったあと・戦闘の前に 重ねる。最長3秒・タップで とばす・その日は 1回） */}
      <PopVideoOverlay key={battleTicket.id} name="sortie" fit="contain" bg="#f2f2f2" />
      </>
    );
  }

  if (view === 'battle' && battleTicket && battleTicket.expeditionWeek != null) {
    // 週がわりの遠征：戦場・敵・ルールは 週で決まる。敵の強さは 手持ちに合わせる（脅威レベルのしくみ・基準 Lv1）。サポートモードは無し
    const e = expeditionForWeek(battleTicket.expeditionWeek);
    const { active } = splitActiveLayout(base.getLayout(e.chapter.id), limit);
    const facilityMults = battleFacilityMults(base.levelOf, fx);
    return (
      <>
      <BattleScene
        attackerState={gameState}
        defenderBuildings={expeditionEnemyBase(e)}
        playerDeployments={active}
        battleMap={e.map}
        loadout={computeBattleLoadout(owned, active, permanentUnlocks, fx)}
        formation={formation}
        facilityMults={facilityMults}
        creditBonus={creditBonus}
        crystalBonus={fx.crystalPct}
        chapter={expeditionChapter(e)}
        difficulty={expeditionDifficulty(e, topAvgLevel)}
        assistLevel={0}
        tier="normal"
        quizSubtopics={quizSubtopics}
        tuneConfig={(cfg) => tuneExpeditionConfig(e, cfg)}
        expedition={{
          enemyLevel: expeditionEnemyLevel(topAvgLevel), ruleIcon: iconOr(RULE_ICON, e.rule.id), ruleName: e.rule.name,
          resultExtra: <ExpeditionResultNote weekStart={e.weekStart} perfect={expeditionPerfect} />,
        }}
        onSettle={handleSettle}
        onEndBattle={handleEndBattle}
      />
      {/* 動画 sortie（あれば。出撃の関門を 通ったあと・戦闘の前に 重ねる。最長3秒・タップで とばす・その日は 1回） */}
      <PopVideoOverlay key={battleTicket.id} name="sortie" fit="contain" bg="#f2f2f2" />
      </>
    );
  }

  if (view === 'battle' && battleTicket) {
    const chapter = CHAPTER_BY_ID[battleTicket.chapterId] ?? CAMPAIGN[0];
    const map = BATTLE_MAP_BY_ID[chapter.mapId] ?? BATTLE_MAPS[0];
    // サポートモードは段ごとの連敗で決まる
    const assist = campaign.assistLevelFor(chapter.id, activeTier);
    // 脅威レベル：手持ちが その段の めやすより育っているぶん、敵も強くなる（画面に出す）
    const baseLv = chapterBaseLevel(chapter, activeTier);
    const threat = threatLevel(topAvgLevel, baseLv);
    const tMult = threatMultFor(topAvgLevel, baseLv);
    // 陣地づくりで組んだ配置のうち、きょう動かせるもの（先に置いた順）だけを戦場に出す
    const { active } = splitActiveLayout(base.getLayout(chapter.id), limit);
    const facilityMults = battleFacilityMults(base.levelOf, fx);
    return (
      <>
      <BattleScene
        attackerState={gameState}
        defenderBuildings={tierEnemyBase(map, activeTier)}
        playerDeployments={active}
        battleMap={map}
        loadout={computeBattleLoadout(owned, active, permanentUnlocks, fx)}
        formation={formation}
        facilityMults={facilityMults}
        creditBonus={creditBonus}
        crystalBonus={fx.crystalPct}
        chapter={chapter}
        difficulty={effectiveDifficulty(chapter, assist, activeTier, tMult)}
        assistLevel={assist}
        tier={activeTier}
        threat={threat}
        threatPct={Math.round((tMult - 1) * 100)}
        quizSubtopics={quizSubtopics}
        stageFx={stageFxForChapter(chapter.id)}
        weakFirst
        onSettle={handleSettle}
        onEndBattle={handleEndBattle}
      />
      {/* 動画 sortie（あれば。出撃の関門を 通ったあと・戦闘の前に 重ねる。最長3秒・タップで とばす・その日は 1回） */}
      <PopVideoOverlay key={battleTicket.id} name="sortie" fit="contain" bg="#f2f2f2" />
      </>
    );
  }

  // ── ハブ（ホーム）───────────────────────────
  const dailyProgress = Math.min(1, todayAnswered / Math.max(1, dailyGoal));
  const clearedCount = campaign.clearedChapters.length;
  const nextChapter = CHAPTER_BY_ID[campaign.nextChapterId()];
  const allCleared = clearedCount >= CAMPAIGN.length;
  const nextBoss = bossSprite(nextChapter.id);
  const sortieLocked = !!chapterLock || !trialOpen('sortie');
  const sortieSub = chapterLock ?? (!trialOpen('sortie') ? TRIAL_LOCKED : allCleared ? '全章クリア！ 好きな章に再挑戦' : `第${nextChapter.no}章「${nextChapter.title}」へ`);

  /** 出撃（ホームの「出撃！」・きょうの 3つ から）。閉じていても 押せる形のまま。押すと わけを出す（SANMON と同じ） */
  const goSortie = () => {
    sfx.select();
    if (refuse('cw_chapter')) return;
    if (!trialOpen('sortie')) return;
    void beginScope();
    // 章の 出題は 月の ちずで ひらいた 区画から 自動（出題範囲を えらぶ 画面は 出さない。2026-12-17）
    setSortieMsg(null); resetBattleSession(); setExpeditionWeek(null); setFriendPick(null); setTerritoryPick(null); setView('stage');
  };
  /** くんれんじょう（ホームの カード・きょうの 3つ から） */
  const goTraining = () => {
    sfx.select();
    if (training.mode() === 'demo') return;
    if (refuse('cw_training')) return;
    if (!trialOpen('sortie')) return;
    void beginScope();
    setHomeNotice(null); setTrainingFrom('home'); setTrainingUnit(null); setView('training');
  };
  /** きょうの 3つ：押した先へ（どれも ホームの カードと おなじ道。関門・鍵は そのまま） */
  const goToday = (go: Today3Go) => {
    if (go === 'sortie') goSortie();
    else if (go === 'training') goTraining();
    else if (go === 'expedition') { sfx.select(); if (!trialOpen('sortie') || refuse('cw_expedition')) return; setHomeNotice(null); setView('expedition'); }
    else { sfx.select(); if (!trialOpen('collection')) return; setView('collection'); }
  };

  /** ボタンの 中から 出撃・つぎに やること から 行く（どれも ホームの カードと おなじ道。関門・鍵は そのまま） */
  const goNext = (go: NextStep['go']) => {
    if (go === 'patrol') { sfx.select(); if (!trialOpen('sortie') || refuse('cw_patrol')) return; setHomeNotice(null); void beginScope(); setView('patrol'); }
    else if (go === 'territory') { sfx.select(); if (!trialOpen('sortie') || refuse('cw_territory')) return; setHomeNotice(null); void beginScope(); setView('territory'); }
    else goToday(go);
  };
  const openGroup = (g: HomeGroup) => {
    sfx.select();
    setHomeNotice(null);
    if (g === 'collect') { if (trialOpen('collection')) setView('collection'); return; }
    setGroup(g);
  };
  // つぎに やること：いちばん すすめたい 1つ（端末の中の数だけで 決める。わすれかけは 読めて 出題の範囲が 分かっているときだけ）
  const dueOk = !!portalStudent && dueKnown && dueScope !== null && !dueScopeDown;
  const dueInUse = dueOk ? dueInScope(dueItems, dueScope) : [];
  const nextStep = computeNextStep({
    // 閉じた モードは すすめない（全体が 閉じているときは 今までどおり 🔒 と文）
    closed: homeLock ? [] : (Object.keys(GO_MODE) as (keyof typeof GO_MODE)[]).filter((go) => !!GO_MODE[go] && !!lockOf(GO_MODE[go])),
    dueKnown: dueOk, forgetting: dueInUse.filter((d) => d.kind === 'forgetting').length, patrolRewarded,
    bossReady: terrBoss.ready, nearBoss: terrBoss.near, clearedChapters: clearedCount, totalChapters: CAMPAIGN.length,
    nextChapterNo: nextChapter.no, nextChapterTitle: nextChapter.title, coins, capsuleCost: CAPSULE_RULES.cost, expeditionStars: expeditionStars ?? null,
  });
  const nextLock = nextStep.go === 'collection' ? (trialOpen('collection') ? undefined : TRIAL_LOCKED)
    : nextStep.go === 'training' && training.mode() === 'demo' ? 'デモでは つかえないよ'
    : !trialOpen('sortie') ? TRIAL_LOCKED : lockOf(GO_MODE[nextStep.go]) ?? undefined;
  const bigItems: BigItem[] = [
    { id: 'fight', title: 'たたかう', sub: '出撃・月の ちず', icon: 'sortie', tone: 'action', lockReason: trialOpen('sortie') ? undefined : TRIAL_LOCKED },
    { id: 'grow', title: 'そだてる', sub: 'ネコ・基地・研究', icon: 'cats', tone: 'growth', lockReason: trialOpen('army') || trialOpen('sortie') ? undefined : TRIAL_LOCKED },
    { id: 'collect', title: 'あつめる', sub: coins >= CAPSULE_RULES.cost ? 'カプセルを まわせるよ' : '図鑑・カプセル・シール', icon: 'collect', tone: 'reward', badge: coins >= CAPSULE_RULES.cost ? 'カプセル' : undefined, lockReason: trialOpen('collection') ? undefined : TRIAL_LOCKED },
    { id: 'friend', title: 'なかま', sub: 'なかまの 基地・たいせん', icon: 'friend', tone: 'rare', lockReason: trialOpen('sortie') ? undefined : TRIAL_LOCKED },
  ];
  const noticeEl = homeNotice && (
    <div role="status" className="cw-panel cw-tone-danger cw-enter p-3 flex items-center gap-3 col-span-full mt-3" style={{ boxShadow: 'var(--cw-lit-danger)' }} data-testid="home-notice">
      <Icon name="warn" size={28} />
      <p className="flex-1 text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }}>{homeNotice}</p>
      <Button variant="secondary" size="sm" onClick={() => setHomeNotice(null)}>とじる</Button>
    </div>
  );

  return (
    <div className="cw-screen cw-scroll min-h-[100dvh] h-[100dvh] overflow-y-auto" data-testid="home">
      <HomeBackdrop />
      <div className="mx-auto w-full max-w-[980px] px-4 pb-8 cw-enter relative">
        {/* ロゴ・数（スマホ縦は 2段：ロゴ＋ボタン／数。右の まとまりを `contents` に して order で ならべかえる。docs/UI_STYLE.md §12） */}
        <div className="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap pt-3 phone:gap-x-2 phone:gap-y-1 phone:pt-1.5 phone:justify-start">
          <div className="flex items-center gap-3 min-w-0 phone:gap-2 phone:flex-1">
            {onExit && <Button variant="secondary" size="sm" onClick={onExit}>メニュー</Button>}
            <HomeEmblem />
            <div className="min-w-0">
              <h1 className="cw-logo text-cw-40 phone:text-cw-28 leading-none">CAT-WARS</h1>
              <p className="text-cw-12 mt-1 phone:hidden" style={{ color: 'var(--cw-fg-2)' }}>基地を きずき ネコぐんだんで せめこもう</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2 phone:contents">
            <div className="flex items-center gap-2 flex-wrap justify-end phone:order-3 phone:gap-1.5 phone:justify-start">
              {dailyStreak >= 1 && <StatPill icon="streak" value={dailyStreak} label="れんぞく" />}
              <StatPill icon="credit" value={Math.floor(resources.gold)} label="クレジット" data-testid="pill-credit" />
              <StatPill icon="energy" value={dailyStars} label="エナジー" />
              <StatPill icon="coin" value={coins} label="シールコイン" />
            </div>
            <div className="flex items-center gap-2 phone:contents">
              {/* 体験の入口から来た子の しるし（おわる は 押すと 出る）。画面の 上の 帯の よこに 小さく（下の kit の 帯は かくした） */}
              {!onExit && <span className="phone:order-1"><TrialChip /></span>}
              <span className="hidden phone:block phone:order-2 w-full h-0" aria-hidden />
              <span className="phone:order-3"><TitleChip /></span>
              <span className="phone:order-1"><GuideHelp id="welcome" /></span>
            </div>
          </div>
        </div>

        {/* あたらしい バッジ（1回だけ） */}
        <NewBadgeNotice />

        {noticeEl && <div className="grid">{noticeEl}</div>}

        {/* つぎに やること（いちばん すすめたい 1つ） */}
        <NextStepCard step={nextStep} lockReason={nextLock} onGo={() => goNext(nextStep.go)} />

        {/* 4つの 大きな ボタン */}
        <BigButtons items={bigItems} onOpen={openGroup} />

        {/* きょうの 3つ（名乗っている子だけ。わすれかけ・次の章・シール。端末の中だけで 決める） */}
        <TodayThree clearedChapters={clearedCount} totalChapters={CAMPAIGN.length} nextChapterNo={nextChapter.no} nextChapterTitle={nextChapter.title} onGo={goToday}
          lockOf={(go) => (GO_MODE[go] ? lockOf(GO_MODE[go]) : null)} />

        {/* 学級ポータル：名乗りの入口・スタミナ（つないでいないビルドでは出さない） */}
        <PortalCard />

        {/* 学級みんなの 今週の もくひょう（名乗っている子だけ。週がわりの 遠征の 星とは べつ） */}
        <ClassGoalPanel />

        {/* きょうの がくしゅう・ストーリー */}
        <Panel className="flex flex-col gap-3 mt-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="flex items-center gap-2 text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg-2)' }}><Icon name="target" size={22} />きょうの がくしゅう</span>
              <span className="text-cw-14 font-bold font-cw-num" style={{ color: 'var(--cw-growth)' }}>{todayAnswered}/{dailyGoal}問</span>
            </div>
            <ProgressBar value={dailyProgress} tone="growth" label="きょうの がくしゅう" />
            <p className="text-cw-12 mt-1.5" style={{ color: 'var(--cw-fg-3)' }}>まちがえずに とくと 💠クレジット・⚡エナジー・施設を 動かす力 が たまる</p>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="flex items-center gap-2 text-cw-14 font-extrabold min-w-0" style={{ color: 'var(--cw-fg-2)' }}>
                <Icon name={allCleared ? 'crown' : 'enemy'} size={22} />
                <span className="truncate">{allCleared ? '銀河にへいわがもどった' : `つぎの戦い：第${nextChapter.no}章「${nextChapter.title}」`}</span>
              </span>
              <span className="text-cw-14 font-bold font-cw-num flex-shrink-0" style={{ color: 'var(--cw-cat)' }}>{clearedCount}/{CAMPAIGN.length}章</span>
            </div>
            <ProgressBar value={clearedCount / CAMPAIGN.length} tone="cat" label="クリアした章" />
          </div>
        </Panel>
      </div>

      {/* ボタンの 中の 画面（たたかう・そだてる・なかま。もどると ホーム） */}
      {group === 'fight' && (
        <GroupScreen title="たたかう" testid="group-fight" onBack={() => setGroup(null)}>
          {noticeEl}
          <Button variant="primary" size="hero" fullWidth locked={sortieLocked} className="col-span-full !justify-between gap-4" data-testid="hub-sortie"
            onClick={goSortie}>
            <Icon name="sortie" size={64} />
            <span className="flex-1 text-left min-w-0">
              <span className="block text-cw-28 font-black leading-tight">出撃！</span>
              <span className="block text-cw-14 font-bold truncate">
                {sortieLocked && <Icon name="lock" size={16} className="inline-block align-[-3px] mr-1" />}{sortieSub}
              </span>
            </span>
            {nextBoss && !allCleared && (
              <img src={nextBoss} alt="" draggable={false} className="w-[76px] h-[76px] object-contain flex-shrink-0"
                style={{ filter: sortieLocked ? 'grayscale(1) opacity(.6)' : 'drop-shadow(0 4px 6px rgba(10,5,32,.45))' }} />
            )}
          </Button>
          {trialOpen('sortie') && (
            <TerritoryCard flags={territoryFlags} locked={territoryLock}
              onOpen={() => { sfx.select(); if (refuse('cw_territory')) return; setHomeNotice(null); setView('territory'); }} />
          )}
          {trialOpen('sortie') && (
            <PatrolCard rewarded={patrolRewarded} locked={patrolLock}
              onOpen={() => { sfx.select(); if (refuse('cw_patrol')) return; setHomeNotice(null); void beginScope(); setView('patrol'); }} />
          )}
          {trialOpen('sortie') && (
            <ExpeditionCard expedition={expedition} locked={expeditionLock}
              onOpen={() => { sfx.select(); if (refuse('cw_expedition')) return; setHomeNotice(null); setView('expedition'); }} />
          )}
          {trialOpen('sortie') && <div className="col-span-full"><ExpeditionRewardNote /></div>}
        </GroupScreen>
      )}
      {group === 'grow' && (
        <GroupScreen title="そだてる" testid="group-grow" onBack={() => setGroup(null)}>
          {noticeEl}
          <Card icon="cats" title="ネコ部隊" sub="レベル・進化・スキル" data-testid="hub-army"
            locked={!trialOpen('army')} lockReason={trialOpen('army') ? undefined : TRIAL_LOCKED}
            onClick={() => { sfx.select(); setView('army'); }} />
          {(() => {
            const tm = training.mode();
            const reason = tm === 'demo' ? 'デモでは つかえないよ' : !trialOpen('sortie') ? TRIAL_LOCKED : trainingLock ?? undefined;
            return (
              <Card icon="energy" tone="reward" title="くんれんじょう" data-testid="hub-training"
                sub={tm === 'class' ? '単元の もんだいを とくと スタミナが たまるよ（出撃に つかう）' : 'れんしゅう・ふくしゅう（おためしでは スタミナは たまらないよ）'}
                lockReason={reason}
                right={tm === 'class' && !reason && portalStatus ? <StatPill icon="energy" value={portalStatus.stamina} label="共通スタミナ" /> : undefined}
                onClick={goTraining} />
            );
          })()}
          {trialOpen('sortie') && (
            <ResearchCard built={labBuilt(territoryFlags)} done={researchDone} locked={territoryLock}
              onOpen={() => { sfx.select(); if (refuse('cw_territory')) return; setHomeNotice(null); setView('research'); }} />
          )}
          <Card icon="buff" title="出撃バフ" sub="エナジーで きょうの 戦力アップ" data-testid="hub-buffs"
            locked={!trialOpen('army')} lockReason={trialOpen('army') ? undefined : TRIAL_LOCKED}
            onClick={() => { sfx.select(); setView('buffs'); }} />
          <Card icon="credit" title="なかまを よぶ" sub="章・区画を すすめて ボスの 宇宙ネコを なかまに" data-testid="hub-mercs"
            locked={!trialOpen('army')} lockReason={trialOpen('army') ? undefined : TRIAL_LOCKED}
            onClick={() => { sfx.select(); setView('mercs'); }} />
          {/* 基地のようす（施設の買う・レベル上げ・配置は 出撃の中の「陣地づくり」で） */}
          <Panel data-testid="hub-base" className="col-span-full">
            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <span className="flex items-center gap-2 text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg-2)' }}><DecorFlag size={22} />基地</span>
              <span className="text-cw-12" style={{ color: 'var(--cw-reward)' }}>きょう 動かせる施設 {limit}こ まで（コアのほか）</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Chip><FacilityImg type={BuildingType.TOWN_HALL} size={22} />コア Lv{base.levelOf(BuildingType.TOWN_HALL)}</Chip>
              {(Object.entries(owned) as [BuildingType, number][]).filter(([, n]) => (n ?? 0) > 0).map(([type, n]) => (
                <Chip key={type}><FacilityImg type={type} size={22} />{BUILDING_STATS[type].name}×{n} Lv{base.levelOf(type)}</Chip>
              ))}
            </div>
            {Object.values(owned).every(n => !n) && (
              <p className="text-cw-12 mt-2" style={{ color: 'var(--cw-fg-3)' }}>「出撃！」の 陣地づくりで、💠クレジットで 施設を 買えるよ。施設は ずっと のこる。</p>
            )}
          </Panel>
        </GroupScreen>
      )}
      {group === 'friend' && (
        <GroupScreen title="なかま" testid="group-friend" onBack={() => setGroup(null)}>
          {noticeEl}
          {trialOpen('sortie') && (
            <FriendCard locked={friendLock} onOpen={() => { sfx.select(); if (refuse('cw_friend')) return; setHomeNotice(null); setView('friend'); }} />
          )}
          {trialOpen('sortie') && (
            <VersusCard locked={versusLock} onOpen={() => { sfx.select(); if (refuse('cw_versus')) return; setHomeNotice(null); void beginScope(); setView('versus'); }} />
          )}
        </GroupScreen>
      )}

      {/* Overlay panels */}
      {view === 'buffs' && (
        <Overlay title="出撃バフ" onClose={() => setView('home')}>
          <DailyBuffsPanel />
        </Overlay>
      )}
      {view === 'mercs' && (
        <Overlay title="なかまを よぶ" onClose={() => setView('home')}>
          <ExchangePanel />
        </Overlay>
      )}
    </div>
  );
};

/** 手持ちの上位5系統の平均レベル（脅威レベルの もと） */
export function topFamiliesAvgLevel(army: Record<string, { level: number }>): number {
  const lv = Object.values(army).map((e) => e?.level ?? 1).sort((a, b) => b - a).slice(0, 5);
  if (lv.length === 0) return 1;
  return lv.reduce((a, b) => a + b, 0) / lv.length;
}

/**
 * ホームの ロゴの となり：エンブレムの絵（あれば）。無ければ 出撃の アイコン。
 * 動画 home-loop は ホームの 全面の 背景（home/HomeBackdrop）に 使うので、ここでは 静止画のまま（同じ動画を 2か所に 出さない。2026-12-15）。
 */
const HomeEmblem: React.FC = () => {
  const src = useOptionalImage(['/assets/emblem/emblem-catwars.webp', '/assets/emblem/emblem-catwars.png']);
  return src
    ? <img src={src} alt="" draggable={false} className="w-14 h-14 phone:w-10 phone:h-10 object-contain flex-shrink-0" data-testid="home-emblem" />
    : <Icon name="sortie" size={52} />;
};

const Overlay: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-[120] flex flex-col" style={{ fontFamily: 'var(--cw-font)', color: 'var(--cw-fg)', background: 'linear-gradient(180deg, var(--cw-bg-0), var(--cw-bg-1))' }}>
    <ScreenBackdrop name="home" />
    <TitleBar title={title} onBack={onClose} />
    <div className="flex-1 overflow-y-auto cw-scroll p-4 cw-enter">{children}</div>
  </div>
);
