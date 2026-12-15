/**
 * くんれんじょう（訓練場）の画面（2026-12-10 先生と決めた）。SANMON の「スタミナ道場」（components/adventure/DojoScreen.tsx）と同じしくみ。
 *
 *   単元（町）を えらぶ → 項目を えらぶ（れんしゅう／おまかせ／ふくしゅう）→ 単元アプリと **同じ問題・同じ答え方**で とく。
 *   解いた記録は **単元アプリで解いたのと同じ記録**として 送る（portal/training.ts）。だから その町の スタミナ・共通スタミナが たまる。
 *   **戦闘の問題とは 別の道**（戦闘は app_id `catwars`）。数（1日の上限・町の上限）は サーバが決める。ここは 見せるだけ。
 *
 * - 出す単元は 先生が SOL で 開けた単元だけ（portal/scope.ts。出撃と同じ範囲）。
 * - 「きょう あと いくつ たまるか」は サーバの sanmon_dojo_today。解いたら 少し あとに 読みなおして スタミナの数も 見せる
 *   （サーバが 数えなおすまでは「さっき +n」を 画面の中だけで 足して見せる）。
 * - **🍂 わすれかけ**（2026-12-14。kit 0.47.0・portal/due.ts）：復習の期限が来た項目に しるし。単元の 一覧では わすれかけの ある単元が 先に・項目の 一覧では
 *   わすれかけの項目が いちばん上（「🍂 わすれかけ」の まとまり）。解くと しるしが 消える（記録は 今までどおり 単元アプリの app_id。新しい通信は 足さない）。
 * - 判定は 1回目の まちがいで × ＝ スタミナに ならない（まちがえても ヒントで さいごまで 解けて、記録は のこる）。速さは 見ない。
 * - おためし・体験版（名乗っていない）は「端末だけモード」：サーバに 何も 送らない・読まない。スタミナは 端末の 中だけで たまる・出撃で つかう（portal/trialStamina.ts）。
 * - デモは 使えない。
 * - **道場（2026-12-14）**：単元の中に タブが 3つ：**れんしゅう**（今までの 項目・ふくしゅう）／**ほんばんテスト**（apps/<id>/sanmonTest.tsx＝単元アプリと 同じ 本番テスト）／
 *   **じつりょくの かいだん**（apps/<id>/components/modules/TrialModule.tsx＝kit の 実力の階段）。ムシカードバトルの ムシ道場と 同じ作り。
 *   名乗っている子：テストは 単元アプリと 同じ detail で test_result・階段は kit の saveTrial が その単元アプリの app_id で trial_result（区画の 条件は サーバの sanmon_status が 数える）。
 *   おためし・体験：端末だけ（通信 0件）。同じ4つを 端末の記録から 数える（portal/townLedger.ts・territory/status.ts）。測る場面（テスト・階段）の 入口で forceSolo()。
 *   記録の道は 戦闘の問題（app_id `catwars`）と まぜない。
 */
import { useResearchStore } from '../../store/useResearchStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { staminaForTown, SANMON_RULES } from 'learning-app-kit/sanmon';
import { forceSolo, type MySkillRow, type DueKind } from 'learning-app-kit/sync';
import type { AppTestDef } from '../../../apps/types';
import type { TrialModuleProps } from '../../../apps/trialLoaders';
import { loadAppTests, loadAppTrial, testsOfUnit } from '../../learn/appModules';
import { loadPack, PACK_UNITS, type PackRound, type RoundRegistry } from '../../learn/gradePack';
import { AppRoundHost } from '../../learn/AppRoundHost';
import { setDojoSink, clearDojoSink, type DojoSink } from '../../../apps/_shims/progressStore';
import { training } from '../../portal/training';
import { usePortal, beginScope, refreshStatus } from '../../portal/usePortal';
import { useDue, dueKey, dueInScope, markDone, FORGETTING_LABEL, WEAK_LABEL } from '../../portal/due';
import { jitter, backoffDelay } from '../../portal/netPolicy';
import { NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE } from '../../portal/scope';
import {
  trainingItems, remainingToday, isMasteredItem, provisionalGain, localMastered, TOWN_CAP, TEST_ITEM_SUFFIX,
  type TrainingItem, type TrainingRecord, type TrainingToday,
} from '../../training/core';
import { useFirstVisitGuide } from '../../guide/useGuide';
import { sfx } from '../../utils/audioEngine';
import { Button, Card, Chip, Icon, Notice, Panel, ScreenBackdrop, SectionTitle, Segmented, StatPill, TitleBar } from '../ui';

interface Props {
  onBack: () => void;
  /** 区画（月の ちず）から 来たとき：この単元の 道場を 開く */
  initialUnit?: string;
  /** はじめに 開く タブ（区画の「ひらく」ボタンから） */
  initialMain?: Main;
}

/** 単元の中の タブ（れんしゅう／ほんばんテスト／じつりょくの かいだん） */
export type Main = 'practice' | 'test' | 'trial';
const MAIN_LABEL: Record<Main, string> = { practice: 'れんしゅう', test: 'ほんばんテスト', trial: 'じつりょくの かいだん' };
type Tab = 'practice' | 'review';
interface TestRun { app: string; def: AppTestDef }
interface Playing { item: TrainingItem; omakase: boolean; review: boolean }
type LoadState = 'loading' | 'ok' | 'failed';

/**
 * 解いたあと、スタミナを 読みなおすまでの 待ち（kit が 記録を まとめて 送るまで 3秒ほど＋とどく時間。±20% ゆらす）。
 * 通信の間かくのきまり（portal/netPolicy.ts・SANMON の docs/PORTAL.md と同じ）：スタミナ・きょうの分は **8秒いないに 2回 読まない**・
 * 失敗したら 5秒 → 10秒 → … 最大2分（±25%）に のばす（すぐ 送りなおさない）。モードは 読まない（スタミナだけ）。
 */
export const REREAD_WAIT_MS = 4500;
export const READ_GAP_MS = 8000;
export const READ_RETRY_BASE_MS = 5000;
export const READ_RETRY_MAX_MS = 120_000;

/** 0.5 きざみの 数を 見せる（熟達した項目は 1問 0.5） */
const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const packRoundOf = (it: TrainingItem, unitKey: string): PackRound => ({
  unitKey, appId: it.app, regKey: it.regApp, round: it.round, skillId: it.level, label: it.label, moduleTitle: it.moduleTitle, difficulty: 3,
});

export const TrainingScreen: React.FC<Props> = ({ onBack, initialUnit, initialMain }) => {
  useFirstVisitGuide('training');
  const mode = training.mode();
  const classMode = mode === 'class';
  const status = usePortal((s) => s.status);
  const loaded = usePortal((s) => s.loaded);

  /* ---------- 出す単元（先生が ひらいた 単元だけ） ---------- */
  // 範囲は usePortal の store が 持つ（読めなかったら 間をのばして 自動で やりなおす。つながったら ここも かわる）
  const [scopeReady, setScopeReady] = useState(false);
  const scopeOpen = usePortal((s) => s.scope);
  /** 名乗っていて 読めなくて きょうの覚えも 無い：くんれんじょうは 止めて 文を 出す（2026-12-10。「読めなければ 全部」には しない） */
  const scopeUnavailable = usePortal((s) => s.scopeUnavailable);
  useEffect(() => {
    let alive = true;
    // 画面を ひらいたとき 1回だけ 読む（問題ごとには 通信しない）
    void beginScope().then(() => { if (alive) setScopeReady(true); });
    return () => { alive = false; };
  }, []);
  const openUnits = useMemo(
    () => (scopeUnavailable ? [] : PACK_UNITS.filter((u) => !scopeOpen || scopeOpen.includes(u.key))),
    [scopeOpen, scopeUnavailable],
  );
  /** 期限が来た項目（わすれかけ・にがて）。名乗っていない子は 空。解くと 消える */
  const dueItems = useDue((s) => s.items);
  const dueKinds = useDue((s) => s.kinds);
  /** 単元ごとの わすれかけの数（出題の範囲の中だけ） */
  const forgettingBy = useMemo(() => {
    const m: Record<string, number> = {};
    for (const u of openUnits) m[u.key] = dueInScope(dueItems, [u.key]).filter((d) => d.kind === 'forgetting').length;
    return m;
  }, [dueItems, openUnits]);
  /** わすれかけの ある単元を 先に（あとは もとの 順） */
  const units = useMemo(
    () => [...openUnits].sort((a, b) => Number((forgettingBy[b.key] ?? 0) > 0) - Number((forgettingBy[a.key] ?? 0) > 0)),
    [openUnits, forgettingBy],
  );
  /** 項目の しるし（記録の名前の どれかが 期限切れ。わすれかけが 先） */
  const dueKindOfItem = useCallback((it: TrainingItem): DueKind | null => {
    let kind: DueKind | null = null;
    for (const sk of it.skills) {
      const k = dueKinds[dueKey(it.app, sk)];
      if (k === 'forgetting') return 'forgetting';
      if (k) kind = k;
    }
    return kind;
  }, [dueKinds]);

  /* ---------- 問題の一覧（アプリの解答画面） ---------- */
  const [registry, setRegistry] = useState<RoundRegistry | null>(null);
  const [packError, setPackError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadPack().then((p) => { if (alive) setRegistry(p.registry); }).catch(() => { if (alive) setPackError(true); });
    return () => { alive = false; };
  }, []);

  const [unitKey, setUnitKey] = useState<string | null>(initialUnit ?? null);
  const unit = unitKey ? PACK_UNITS.find((u) => u.key === unitKey) ?? null : null;
  const [tab, setTab] = useState<Tab>('practice');
  const [main, setMain] = useState<Main>(initialMain ?? 'practice');
  // 先生が閉じた単元の 道場には 入れない（範囲が 読めたあとで 見る。月の ちずから 来たときも おなじ）
  useEffect(() => {
    if (scopeReady && unitKey && !openUnits.some((u) => u.key === unitKey)) setUnitKey(null);
  }, [scopeReady, unitKey, openUnits]);

  /* ---------- ほんばんテスト・じつりょくの かいだん ---------- */
  const [tests, setTests] = useState<AppTestDef[] | null>(null);
  const [testRun, setTestRun] = useState<TestRun | null>(null);
  const testRunRef = useRef<TestRun | null>(null); testRunRef.current = testRun;
  /** テストを 閉じたあとに 来る「とちゅうでやめた」記録も その テストの 記録に つける */
  const lastTestRef = useRef<TestRun | null>(null);
  if (testRun) lastTestRef.current = testRun;
  const [TrialMod, setTrialMod] = useState<React.ComponentType<TrialModuleProps> | null | 'none'>(null);
  const [trialRun, setTrialRun] = useState(false);
  const unitApp = unit?.appId ?? null;
  useEffect(() => {
    let live = true;
    setTests(null);
    if (!unitKey || !unitApp) { setTests([]); return; }
    void loadAppTests(unitApp).then((all) => { if (live) setTests(testsOfUnit(all, unitKey)); });
    return () => { live = false; };
  }, [unitKey, unitApp]);
  useEffect(() => {
    let live = true;
    setTrialMod(null);
    if (!unitApp) { setTrialMod('none'); return; }
    void loadAppTrial(unitApp).then((m) => { if (live) setTrialMod(() => m ?? 'none'); });
    return () => { live = false; };
  }, [unitApp]);
  const items = useMemo(() => (registry && unitKey ? trainingItems(registry, unitKey, training.learned()) : null), [registry, unitKey]);

  /* ---------- きょうの分・じぶんの記録（サーバ。おためしは 読まない） ---------- */
  const [today, setToday] = useState<TrainingToday | null>(null);
  const [rows, setRows] = useState<MySkillRow[]>([]);
  const [todayState, setTodayState] = useState<LoadState>(classMode ? 'loading' : 'ok');
  const [rowsState, setRowsState] = useState<LoadState>(classMode ? 'loading' : 'ok');
  /** サーバに まだ入っていない「さっき ためた分」（項目："app|skill" → 数。町 → 数） */
  const [pendingItems, setPendingItems] = useState<Record<string, number>>({});
  const [pendingTownBy, setPendingTownBy] = useState<Record<string, number>>({});
  const todayRef = useRef<TrainingToday | null>(null); todayRef.current = today;
  const pendingItemsRef = useRef(pendingItems); pendingItemsRef.current = pendingItems;
  const pendingTownRef = useRef(pendingTownBy); pendingTownRef.current = pendingTownBy;
  /** 町のスタミナを 最後に 読んだときの数（町の key → 数。これより ふえた分だけ「さっき」から のぞく） */
  const baseTownRef = useRef<Record<string, number>>({});
  const unitKeyRef = useRef<string | null>(null); unitKeyRef.current = unitKey;

  const townServer = unitKey ? staminaForTown(status, unitKey).town : 0;
  const common = status?.stamina ?? 0;
  const pendingTown = unitKey ? pendingTownBy[unitKey] ?? 0 : 0;
  const townNow = Math.min(TOWN_CAP, townServer + pendingTown);
  const townFull = townNow >= TOWN_CAP;

  /** 読みなおしの 間かく・失敗（きまりは 上の READ_GAP_MS など） */
  const lastStatusAt = useRef(0);
  const lastTodayAt = useRef(0);
  const readFails = useRef(0);

  /** スタミナ（町・共通）だけ 読みなおす。町の数が ふえた分は「さっき ためた分」から のぞく。読めたら true */
  const rereadStatus = useCallback(async (): Promise<boolean> => {
    if (!classMode) return true;
    lastStatusAt.current = Date.now();
    const ok = await refreshStatus();
    if (!ok) { readFails.current += 1; return false; }
    readFails.current = 0;
    const towns = usePortal.getState().status?.towns ?? {};
    // 町の数が ふえた分は「さっき ためた分」から のぞく（サーバが かぞえた 印）
    const base = baseTownRef.current;   // 更新関数は あとで 動くので、ここで 取っておく（下で 上書きする）
    setPendingTownBy((p) => {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(p)) {
        const left = v - Math.max(0, (towns[k] ?? 0) - (base[k] ?? 0));
        if (left > 0) out[k] = left;
      }
      return out;
    });
    baseTownRef.current = { ...towns };
    return true;
  }, [classMode]);

  /** きょうの 項目ごとの 分（サーバの sanmon_dojo_today）を 読みなおす。サーバに 入った分は「さっき ためた分」から のぞく */
  const rereadToday = useCallback(async (): Promise<boolean> => {
    if (!classMode) return true;
    lastTodayAt.current = Date.now();
    const prev = todayRef.current;
    const td = await training.fetchToday();
    if (!td) { readFails.current += 1; setTodayState((s) => (s === 'ok' ? s : 'failed')); return false; }
    readFails.current = 0;
    setToday(td);
    setTodayState('ok');
    setPendingItems((p) => {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(p)) {
        const left = v - Math.max(0, (td.earned[k] ?? 0) - (prev?.earned[k] ?? 0));
        if (left > 0) out[k] = left;
      }
      return out;
    });
    return true;
  }, [classMode]);

  // 単元を はじめて えらんだら：きょうの分・じぶんの記録を 読む（1回だけ。一覧は サーバの返事を待たずに出す。単元を かえるたびには 読まない）
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (!unitKey || !classMode || loadedOnce.current) return;
    loadedOnce.current = true;
    baseTownRef.current = { ...(usePortal.getState().status?.towns ?? {}) };
    setTodayState('loading'); setRowsState('loading');
    lastTodayAt.current = Date.now();
    void training.fetchToday().then((td) => { if (td) { setToday(td); setTodayState('ok'); } else { readFails.current += 1; setTodayState('failed'); } });
    void training.fetchRows().then((my) => { if (my) { setRows(my); training.setSeeds(my); setRowsState('ok'); } else setRowsState('failed'); });
    // スタミナは ホームで 読んでいる。ここへ 来たとき 古そうなら 1回だけ（8秒いないなら 読まない）
    if (Date.now() - lastStatusAt.current >= READ_GAP_MS) void rereadStatus();
  }, [unitKey, classMode, rereadStatus]);

  /* ---------- いま といている もんだい ---------- */
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [serial, setSerial] = useState(0);
  /** 1回目の結果（ノーミスか）。null＝まだ。solved＝さいごまで といた */
  const [first, setFirst] = useState<boolean | null>(null);
  const [solved, setSolved] = useState(false);
  const [gained, setGained] = useState(0);
  const [reviewDone, setReviewDone] = useState<Set<string>>(new Set());
  const playingRef = useRef<Playing | null>(null); playingRef.current = playing;
  /** さいごに といていた項目。「もどる」で 画面を とじたあとに 解答画面から来る「とちゅうでやめた」記録も その項目に付ける */
  const lastPlayingRef = useRef<Playing | null>(null);
  if (playing) lastPlayingRef.current = playing;
  const rereadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 解いたあと、スタミナを 読みなおす（まとめて 1回。間かく・失敗は きまりどおり）。つづけて 解いても 待ちを のばすだけ */
  const scheduleReread = useCallback(() => {
    if (!classMode) return;
    if (rereadTimer.current) clearTimeout(rereadTimer.current);
    const gap = Math.max(0, lastStatusAt.current + READ_GAP_MS - Date.now());
    const wait = Math.max(jitter(REREAD_WAIT_MS), gap, readFails.current > 0 ? backoffDelay(readFails.current, READ_RETRY_BASE_MS, READ_RETRY_MAX_MS) : 0);
    rereadTimer.current = setTimeout(() => { rereadTimer.current = null; void rereadStatus(); }, wait);
  }, [classMode, rereadStatus]);
  useEffect(() => () => { if (rereadTimer.current) clearTimeout(rereadTimer.current); }, []);

  // 解答画面の記録を 受け取る（くんれんじょうが ひらいているあいだだけ）。
  // とじるとき、解答画面の「とちゅうでやめた」記録が あとから来るので、少し待ってから はずす
  useEffect(() => {
    const mine: DojoSink = {
      recordResult: (r) => {
        // 本番テストを といているあいだ（閉じた直後を ふくむ）は テストの記録。れんしゅうを といているときは れんしゅうの記録
        const tr = testRunRef.current ?? (playingRef.current ? null : lastTestRef.current);
        if (tr) { training.record(tr.app, tr.app + TEST_ITEM_SUFFIX, r as TrainingRecord); return; }
        const p = playingRef.current ?? lastPlayingRef.current;
        if (!p) return;
        const rec = r as TrainingRecord;
        if (!training.record(p.item.app, p.item.key, rec)) return;
        if (!rec.abandoned) markDone(p.item.app, rec.skillId);   // わすれかけの しるしを 消す（とちゅうで やめた記録は 消さない）
        // 研究所：その単元を まちがえずに 1問 といた（れんしゅうだけ。ほんばんテスト・階段は 数えない。通信なし）
        if (rec.correct && (rec.mistakes ?? 0) === 0 && !rec.abandoned && unitKeyRef.current) useResearchStore.getState().notePerfect(unitKeyRef.current);
        if (classMode && rec.correct && !rec.abandoned) {
          // サーバが 数えなおすまで 見せる分（数え方は サーバと同じ。決めるのは サーバ）
          const add = provisionalGain(p.item, rec.skillId, todayRef.current, pendingItemsRef.current);
          if (add > 0) {
            const k = `${p.item.app}|${rec.skillId}`;
            const uk = unitKeyRef.current;
            const room = uk ? Math.max(0, TOWN_CAP - (staminaForTown(usePortal.getState().status, uk).town + (pendingTownRef.current[uk] ?? 0))) : 0;
            setGained((g) => g + add);
            setPendingItems((prev) => ({ ...prev, [k]: (prev[k] ?? 0) + add }));
            if (uk) setPendingTownBy((t) => ({ ...t, [uk]: (t[uk] ?? 0) + Math.min(add, room) }));
          }
        }
      },
      getMasteryStreak: (sk) => { const a = testRunRef.current?.app ?? (playingRef.current ?? lastPlayingRef.current)?.item.app; return a ? training.masteryStreak(a, sk) : 0; },
      getTodaySkillCount: (sk) => { const a = testRunRef.current?.app ?? (playingRef.current ?? lastPlayingRef.current)?.item.app; return a ? training.todayCount(a, sk) : 0; },
    };
    setDojoSink(mine);
    return () => { setTimeout(() => clearDojoSink(mine), 50); };
  }, [classMode]);

  const remaining = useCallback((it: TrainingItem) => remainingToday(it, today, pendingItems), [today, pendingItems]);
  const mastered = useCallback((it: TrainingItem) => (classMode ? isMasteredItem(it, today) : false), [classMode, today]);
  const localStars = useMemo(() => (!classMode && items ? localMastered(items, training.stateOf) : new Set<string>()), [classMode, items, solved, playing]);

  /** おまかせ：まだ たまる項目のうち、熟達していない・つづけて ノーミスが 少ないものから */
  const pickOmakase = useCallback((exclude?: string): TrainingItem | null => {
    if (!items?.length) return null;
    const pool = items.filter((it) => it.key !== exclude);
    const open = classMode ? pool.filter((it) => remaining(it) > 0) : pool;
    const base = open.length ? open : pool;
    const scored = base
      .map((it) => ({ it, s: (mastered(it) ? 10 : 0) + training.masteryStreak(it.app, it.skills[0]) * 5 + Math.random() * 2 }))
      .sort((a, b) => a.s - b.s);
    return scored[0]?.it ?? null;
  }, [items, classMode, remaining, mastered]);

  const start = (item: TrainingItem, omakase: boolean, review = false) => {
    sfx.select();
    setFirst(null); setSolved(false); setGained(0);
    setPlaying({ item, omakase, review });
    setSerial((n) => n + 1);
  };
  const next = () => {
    if (!playing) return;
    if (playing.review) { backToList(); return; }
    const it = playing.omakase ? pickOmakase(playing.item.key) ?? playing.item : playing.item;
    start(it, playing.omakase);
  };
  const backToList = () => {
    if (playing?.review) setReviewDone((s) => new Set(s).add(playing.item.key));
    setPlaying(null); setFirst(null); setSolved(false);
    // 一覧に もどったとき：きょうの分・スタミナを 読みなおす（8秒いないに 読んだ分は 読まない。失敗したあとは 間をのばす）
    if (rereadTimer.current) { clearTimeout(rereadTimer.current); rereadTimer.current = null; }
    if (classMode) {
      const now = Date.now();
      const backoff = readFails.current > 0 ? backoffDelay(readFails.current, READ_RETRY_BASE_MS, READ_RETRY_MAX_MS) : 0;
      if (now - lastTodayAt.current >= READ_GAP_MS && now - lastTodayAt.current >= backoff) void rereadToday();
      if (now - lastStatusAt.current >= READ_GAP_MS && now - lastStatusAt.current >= backoff) void rereadStatus();
    }
  };

  const due = useMemo(
    () => (items ? training.dueItems(items, rows).filter((it) => !reviewDone.has(it.key)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, rows, reviewDone, playing],
  );
  /** いちばん上：わすれかけの項目（単元の 中の 順） */
  const forgettingTop = useMemo(() => (items ?? []).filter((it) => dueKindOfItem(it) === 'forgetting'), [items, dueKindOfItem]);
  const groups = useMemo(() => {
    const m = new Map<string, TrainingItem[]>();
    for (const it of items ?? []) {
      if (dueKindOfItem(it) === 'forgetting') continue;
      const g = it.moduleTitle || 'そのほか';
      m.set(g, [...(m.get(g) ?? []), it]);
    }
    return [...m.entries()];
  }, [items, dueKindOfItem]);
  const openCount = items?.filter((it) => remaining(it) > 0).length ?? 0;

  /* ---------- つかえない ---------- */
  if (mode === 'demo') {
    return (
      <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="training-demo">
        <ScreenBackdrop name="home" />
        <TitleBar title="くんれんじょう" onBack={onBack} />
        <div className="flex-1 p-4"><div className="max-w-xl mx-auto"><Notice tone="neutral" icon="lock">デモでは くんれんじょうは つかえないよ（きろくを どこにも おくらないため）。</Notice></div></div>
      </div>
    );
  }

  /* ---------- ほんばんテストを といているところ ---------- */
  if (testRun) {
    const exitTest = () => {
      setTestRun(null);
      // テストの 点数で たまる スタミナ（サーバが 数える）を 少し あとに 読みなおす。きょうの分も 読みなおす
      scheduleReread();
      if (classMode && Date.now() - lastTodayAt.current >= READ_GAP_MS) void rereadToday();
    };
    const { Module } = testRun.def;
    return (
      <div className="fixed inset-0 z-[140] flex flex-col" data-testid="training-test-run" data-app={testRun.app}
        style={{ fontFamily: 'var(--cw-font)', color: 'var(--cw-fg)', background: 'linear-gradient(180deg, var(--cw-bg-0), var(--cw-bg-1))' }}>
        <TitleBar title={testRun.def.title} subtitle="ほんばんテスト" onBack={() => { sfx.tap(); exitTest(); }} backLabel="やめる" backTestId="training-test-exit" />
        <div className="shrink-0 px-3 py-2">
          <Notice tone="reward" icon="bulb" className="max-w-3xl mx-auto">
            {classMode
              ? 'テストが おわると、てんすうに おうじて スタミナが たまるよ（すこし まって 入るよ）。8わり いじょうの 日が 3日で 区画が ひらく じょうけんの ひとつに なるよ'
              : 'おためしでは スタミナは たまらないよ。8わり いじょうの 日が 3日で 区画が ひらく じょうけんの ひとつに なるよ（きろくは この たんまつにだけ のこるよ）'}
          </Notice>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto cw-scroll p-2 sm:p-4">
          <div className="app-paper rounded-2xl text-left max-w-3xl mx-auto"><Module onExit={exitTest} onPractice={() => { exitTest(); setMain('practice'); }} /></div>
        </div>
      </div>
    );
  }

  /* ---------- じつりょくの かいだんを のぼっているところ ---------- */
  if (trialRun && TrialMod && TrialMod !== 'none') {
    const exitTrial = () => { setTrialRun(false); scheduleReread(); };
    return (
      <div className="fixed inset-0 z-[140] overflow-y-auto" style={{ background: "var(--cw-bg-0)" }} data-testid="training-trial-run" data-app={unitApp ?? ""}>
        <TrialMod onExit={exitTrial} onPractice={() => { exitTrial(); setMain('practice'); }} />
      </div>
    );
  }

  /* ---------- といているところ ---------- */
  if (playing && registry && unit) {
    const left = remaining(playing.item);
    const isMastered = mastered(playing.item);
    const round = packRoundOf(playing.item, unit.key);
    const perfect = first === true;
    return (
      <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="training-solve">
        <ScreenBackdrop name="home" />
        <TitleBar
          title={playing.item.label}
          subtitle={`${playing.review ? 'ふくしゅう' : playing.omakase ? 'おまかせ' : 'れんしゅう'}・${playing.item.moduleTitle || unit.name}`}
          onBack={() => { sfx.tap(); backToList(); }}
          backLabel={solved ? 'もどる' : 'やめて もどる'}
          backTestId="training-solve-back"
          right={classMode ? <StatPill icon="energy" value={<>{fmt(townNow)}<span style={{ color: 'var(--cw-fg-3)' }}>/{TOWN_CAP}</span></>} label="町のスタミナ" data-testid="training-town-now" /> : undefined}
        />
        <div className="flex-1 overflow-y-auto cw-scroll p-3 flex flex-col items-center">
          <div className="w-full max-w-2xl">
            {classMode ? (
              <Notice tone="reward" icon="energy" className="mb-2" data-testid="training-left">
                {townFull
                  ? '町の スタミナは まんタン。れんしゅうの きろくは のこるよ'
                  : left > 0
                    ? <>この もんだいで きょうは あと <b className="font-cw-num" style={{ color: 'var(--cw-fg)' }}>{fmt(left)}</b> たまる{isMastered ? '（熟達ずみ：1問で すこしだけ）' : '（まちがえずに とけると 1問 1）'}</>
                    : 'この もんだいは きょうは もう たまらないよ。ほかの もんだいで ためよう'}
              </Notice>
            ) : (
              <Notice tone="neutral" icon="bulb" className="mb-2">おためしでは スタミナは たまらないよ。れんしゅうの きろくは この たんまつにだけ のこるよ</Notice>
            )}
            <AppRoundHost
              key={serial}
              registry={registry}
              item={round}
              onFirstResult={(ok) => { setFirst(ok); if (ok) sfx.correct(); else sfx.incorrect(); }}
              onSolved={() => { setSolved(true); scheduleReread(); }}
            />
            {solved && (
              <Panel strong className="mt-3 text-center" data-testid="training-result">
                <p className="text-cw-20 font-extrabold" style={{ color: perfect ? 'var(--cw-growth)' : 'var(--cw-fg)' }}>
                  {perfect ? <><Icon name="check" size={26} className="inline-block align-[-6px] mr-1" />ノーミス！</> : 'さいごまで とけたね'}
                </p>
                <p className="text-cw-14 mt-1" style={{ color: 'var(--cw-fg-2)' }} role="status" data-testid="training-gain">
                  {!classMode
                    ? (perfect ? 'おためしでは スタミナは たまらないけど、きろくは この たんまつに のこるよ' : 'まちがえても だいじょうぶ。きろくは この たんまつに のこるよ')
                    : gained > 0
                      ? <>スタミナ <b className="font-cw-num" style={{ color: 'var(--cw-reward)' }}>+{fmt(gained)}</b>（サーバが かぞえると 町の スタミナに 入るよ）</>
                      : perfect
                        ? (townFull ? '町の スタミナは まんタン' : 'この もんだいは きょうは もう たまらないよ')
                        : 'まちがえた もんだいは スタミナに ならないけど、きろくは のこるよ'}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="md" onClick={backToList} data-testid="training-done">もどる</Button>
                  {!playing.review && (
                    <Button variant="primary" size="md" onClick={next} data-testid="training-next">
                      {playing.omakase ? 'おまかせで つぎへ' : 'もう1問'}<Icon name="chevron" size={20} />
                    </Button>
                  )}
                </div>
              </Panel>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 単元を えらぶ／項目を えらぶ ---------- */
  const scopeDown = scopeReady && scopeUnavailable;
  const noUnits = scopeReady && !scopeUnavailable && units.length === 0;
  const loadingUnits = !scopeReady || (!scopeDown && !registry && !packError);
  return (
    <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="training-screen">
      <ScreenBackdrop name="home" />
      <TitleBar
        title="くんれんじょう"
        subtitle={unit ? unit.name : '単元アプリと おなじ もんだいで スタミナを ためよう'}
        onBack={() => { sfx.tap(); if (unitKey) { setUnitKey(null); setTab('practice'); setMain('practice'); } else onBack(); }}
        backTestId="training-back"
        help="training"
        right={classMode ? <StatPill icon="energy" value={loaded ? common : '…'} label="共通スタミナ" data-testid="training-common" /> : undefined}
      />
      <div className="flex-1 overflow-y-auto cw-scroll px-3 py-3 cw-enter">
        <div className="max-w-3xl mx-auto flex flex-col gap-3">
          {/* スタミナ */}
          <Panel data-guide="training-stamina" data-testid="training-stamina">
            {classMode ? (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="flex items-center gap-1.5 text-cw-14 font-bold" style={{ color: 'var(--cw-reward)' }}>
                    <Icon name="energy" size={22} />{unit ? `『${unit.name}』の 町の スタミナ` : '共通スタミナ'}
                  </span>
                  <span className="font-cw-num text-cw-20 font-bold" style={{ color: 'var(--cw-fg)' }} data-testid="training-stamina-n">
                    {!loaded ? '…' : unit
                      ? <>{fmt(townNow)}<span className="text-cw-14" style={{ color: 'var(--cw-fg-3)' }}> / {TOWN_CAP}</span></>
                      : <>{common}<span className="text-cw-14" style={{ color: 'var(--cw-fg-3)' }}> / {SANMON_RULES.maxStamina}</span></>}
                  </span>
                </div>
                {unit && loaded && (
                  <div className="text-cw-12 mt-0.5" style={{ color: 'var(--cw-fg-2)' }}>
                    共通スタミナ {common}／{SANMON_RULES.maxStamina}
                    {pendingTown > 0 && <span style={{ color: 'var(--cw-growth)' }}>　さっき +{fmt(pendingTown)}（サーバが かぞえると 入るよ）</span>}
                  </div>
                )}
                <p className="text-cw-12 mt-1.5 leading-relaxed" style={{ color: 'var(--cw-fg-3)' }}>
                  まちがえずに とけると スタミナが たまるよ（1つの もんだいで ためられる 数は 1日の 上限が あるよ）。町の スタミナは その町の 出撃に、共通スタミナは どの町でも つかえるよ。
                  ここで といた きろくは、単元アプリで といたのと おなじように 先生に とどくよ。
                </p>
              </>
            ) : (
              <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }} data-testid="training-local-note">
                いまは <b style={{ color: 'var(--cw-fg)' }}>おためし</b>。まちがえずに とくと この たんまつに スタミナが たまるよ（出撃で つかう）。れんしゅうの きろくは この たんまつにだけ のこって、先生には とどかないよ。
              </p>
            )}
          </Panel>

          {packError && <Notice tone="danger" icon="warn">もんだいを よみこめなかったよ。ネットを たしかめて、もういちど ひらいてね</Notice>}
          {loadingUnits && !packError && <p className="text-center text-cw-14 py-6" style={{ color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>}
          {noUnits && <Notice tone="reward" icon="lock" data-testid="training-no-units">{NO_UNITS_MESSAGE}</Notice>}
          {scopeDown && <Notice tone="reward" icon="lock" data-testid="training-unavailable">{SCOPE_UNAVAILABLE_MESSAGE}</Notice>}

          {/* 単元（町）を えらぶ */}
          {!unit && !loadingUnits && !noUnits && !scopeDown && (
            <div className="flex flex-col gap-2" data-guide="training-units" data-testid="training-units">
              <SectionTitle tone="action">単元を えらぼう</SectionTitle>
              <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                {units.map((u) => {
                  const t = staminaForTown(status, u.key).town;
                  return (
                    <Card key={u.key} icon="target" title={u.name} data-testid={`training-unit-${u.key}`}
                      sub={classMode ? undefined : 'れんしゅう・ふくしゅう'}
                      right={(classMode && loaded) || (forgettingBy[u.key] ?? 0) > 0 ? (
                        <span className="flex flex-col items-end gap-1">
                          {(forgettingBy[u.key] ?? 0) > 0 && <Chip tone="cat"><span data-testid={`training-unit-due-${u.key}`}>{FORGETTING_LABEL} {forgettingBy[u.key]}</span></Chip>}
                          {classMode && loaded && <Chip tone="reward"><Icon name="energy" size={16} />町 {t}/{TOWN_CAP}</Chip>}
                        </span>
                      ) : undefined}
                      onClick={() => { sfx.select(); setUnitKey(u.key); setTab('practice'); setMain('practice'); }} />
                  );
                })}
              </div>
            </div>
          )}

          {/* 項目を えらぶ */}
          {unit && items && (
            <>
              {classMode && townFull && (
                <Notice tone="growth" icon="check">町の スタミナは まんタン！ 出撃で つかうと、また ためられるよ。れんしゅうの きろくは のこるよ。</Notice>
              )}
              {classMode && (todayState === 'failed' || rowsState === 'failed') && (
                <Notice tone="reward" icon="warn">つうしんが よわいみたい。きょうの のこりは あとで でるよ</Notice>
              )}
              <div data-testid="training-main-tabs">
                <Segmented<Main> label="れんしゅう・ほんばんテスト・じつりょくの かいだん" value={main} onChange={(m) => { sfx.select(); setMain(m); }}
                  options={(['practice', 'test', 'trial'] as const).map((k) => ({ value: k, label: MAIN_LABEL[k], tone: k === 'practice' ? 'action' as const : k === 'test' ? 'reward' as const : 'growth' as const }))} />
              </div>

              {main === 'test' && (
                <Panel data-testid="training-test">
                  <p className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-reward)' }}>ほんばんテスト</p>
                  <p className="text-cw-14 mt-1 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>
                    単元アプリの 本番テストと おなじ もんだい・おなじ 点数で ちょうせん。8わり いじょうの 日が ちがう 日に 3日で、区画が ひらく じょうけんの ひとつに なるよ。ひとりで やる ばめんなので、ペアの 時間には ならないよ。
                    {classMode ? ' 点数が 高いほど スタミナも たまるよ。' : ' おためしでは スタミナは たまらないよ。'}
                  </p>
                  {!tests && <p className="mt-2 text-cw-14 font-bold" style={{ color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>}
                  {tests && tests.length === 0 && <Notice tone="neutral" icon="bulb" className="mt-2" data-testid="training-test-none">この 単元の 本番テストは まだ ないよ</Notice>}
                  <div className="mt-2 grid grid-cols-1 gap-2">
                    {tests?.map((t) => (
                      <Card key={t.key} icon="check" tone="reward" title={t.title} sub={t.desc} data-testid={`training-test-${t.key}`}
                        right={<Chip tone="reward">ちょうせん</Chip>}
                        onClick={() => { sfx.select(); forceSolo(); setTestRun({ app: t.app, def: t }); }} />
                    ))}
                  </div>
                </Panel>
              )}

              {main === 'trial' && (
                <Panel data-testid="training-trial">
                  <p className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-growth)' }}>じつりょくの かいだん</p>
                  <p className="text-cw-14 mt-1 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>
                    単元アプリと おなじ 階段。やさしい 段から のぼって、同じ 段で 2回 まちがえると とまるよ。ひとりで はんぶんの 段まで のぼると、区画が ひらく じょうけんの ひとつに なるよ。ペアの 時間には ならないよ。
                  </p>
                  {TrialMod === null && <p className="mt-2 text-cw-14 font-bold" style={{ color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>}
                  {TrialMod === 'none' && <Notice tone="neutral" icon="bulb" className="mt-2" data-testid="training-trial-none">この 単元の 階段は まだ ないよ</Notice>}
                  {TrialMod && TrialMod !== 'none' && (
                    <div className="mt-2">
                      <Button variant="primary" size="lg" data-testid="training-trial-start" onClick={() => { sfx.select(); forceSolo(); setTrialRun(true); }}>かいだんに ちょうせん</Button>
                    </div>
                  )}
                </Panel>
              )}

              {main === 'practice' && (
                <Segmented<Tab> label="れんしゅう・ふくしゅう" value={tab} onChange={setTab}
                  options={[
                    { value: 'practice', label: 'れんしゅう', tone: 'action' },
                    { value: 'review', label: `ふくしゅう${due.length ? `（${due.length}）` : ''}`, tone: 'growth' },
                  ]} />
              )}

              {main === 'practice' && tab === 'practice' && (
                <>
                  <Card icon="target" tone="reward" title="おまかせ" data-testid="training-omakase"
                    sub={!classMode ? 'にがてそうな じゅんに 出すよ'
                      : todayState === 'loading' ? 'きょうの のこりを しらべています…'
                      : openCount > 0 ? `まだ スタミナが たまる もんだい（${openCount}こ）から、にがてそうな じゅんに 出すよ`
                      : 'きょうは どの もんだいも まんタン。れんしゅうは できるよ'}
                    locked={!items.length}
                    onClick={() => { const it = pickOmakase(); if (it) start(it, true); }} />
                  {forgettingTop.length > 0 && (
                    <div className="flex flex-col gap-2" data-testid="training-forgetting">
                      <SectionTitle tone="cat">{FORGETTING_LABEL}（まえに できた もんだい）</SectionTitle>
                      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                        {forgettingTop.map((it) => <ItemCard key={it.key} it={it} dueKind="forgetting" classMode={classMode} today={todayState} left={remaining(it)} mastered={mastered(it) || localStars.has(`${it.app}|${it.skills[0]}`)} townFull={townFull} onStart={() => start(it, false)} />)}
                      </div>
                    </div>
                  )}
                  {groups.map(([title, its]) => (
                    <div key={title} className="flex flex-col gap-2">
                      <SectionTitle tone="growth">{title}</SectionTitle>
                      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                        {its.map((it) => <ItemCard key={it.key} it={it} dueKind={dueKindOfItem(it)} classMode={classMode} today={todayState} left={remaining(it)} mastered={mastered(it) || localStars.has(`${it.app}|${it.skills[0]}`)} townFull={townFull} onStart={() => start(it, false)} />)}
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && <Notice tone="neutral" icon="bulb">この単元には まだ くんれんじょうの もんだいが ないよ</Notice>}
                </>
              )}

              {main === 'practice' && tab === 'review' && (
                <div className="flex flex-col gap-2">
                  <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>まえに といた もんだいを、わすれかけた ころに もう一度。単元アプリで といた もんだいも ここに 出るよ。</p>
                  {due.length === 0 && (
                    <Notice tone="growth" icon="check">
                      {classMode && rowsState === 'loading' ? 'しらべています…' : classMode && rowsState === 'failed' ? 'つうしんが よわくて しらべられなかったよ。あとで また ひらいてね' : 'いまは ふくしゅうする もんだいは ないよ'}
                    </Notice>
                  )}
                  <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                    {due.map((it) => {
                      const left = remaining(it);
                      return (
                        <Card key={it.key} icon="chartup" title={it.label} sub={it.moduleTitle} data-testid="training-review-item"
                          right={classMode && left > 0 && !townFull ? <Chip tone="reward"><Icon name="energy" size={16} />{fmt(left)}</Chip> : undefined}
                          onClick={() => start(it, false, true)} />
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
          {unit && !items && !packError && <p className="text-center text-cw-14 py-6" style={{ color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>}
        </div>
      </div>
    </div>
  );
};

/** 項目の カード：きょう あと いくつ たまるか・熟達 */
const ItemCard: React.FC<{
  it: TrainingItem; dueKind?: DueKind | null; classMode: boolean; today: LoadState; left: number; mastered: boolean; townFull: boolean; onStart: () => void;
}> = ({ it, dueKind, classMode, today, left, mastered, townFull, onStart }) => {
  const open = classMode && (left > 0 || today === 'loading') && !townFull;
  return (
    <Card icon={open ? 'energy' : 'check'} title={it.label} data-testid="training-item" onClick={onStart}
      sub={dueKind || mastered ? (
        <>
          {dueKind && <span className="cw-chip cw-tone-cat mr-1.5" data-testid="item-due-chip" data-kind={dueKind} style={{ padding: '1px 8px' }}>{dueKind === 'forgetting' ? FORGETTING_LABEL : WEAK_LABEL}</span>}
          {mastered && <><Icon name="star" size={14} className="inline-block align-[-2px] mr-1" />熟達</>}
        </>
      ) : undefined}
      right={!classMode ? undefined
        : today === 'loading' ? <span className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>…</span>
        : left > 0 && !townFull ? <Chip tone="reward"><span data-testid="training-item-left">きょう あと {fmt(left)}</span></Chip>
        : <Chip tone="neutral">まんタン</Chip>} />
  );
};
