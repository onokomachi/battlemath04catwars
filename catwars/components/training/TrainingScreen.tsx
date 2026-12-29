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
import { useTerritoryStore } from '../../store/useTerritoryStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { staminaForTown, SANMON_RULES } from 'learning-app-kit/sanmon';
import { flushPendingSync, forceSolo, type MySkillRow, type DueKind } from 'learning-app-kit/sync';
import type { AppTestDef } from '../../../apps/types';
import type { TrialModuleProps } from '../../../apps/trialLoaders';
import { loadAppTests, loadAppTrial, testsOfUnit } from '../../learn/appModules';
import { loadUnits, PACK_UNITS, type PackLoad, type PackRound, type RoundRegistry } from '../../learn/gradePack';
import { AppRoundHost } from '../../learn/AppRoundHost';
import { setDojoSink, clearDojoSink, type DojoSink } from '../../../apps/_shims/progressStore';
import { training } from '../../portal/training';
import { readTrialStamina, useTrialStaminaRev } from '../../portal/trialStamina';
import { regionLockOf, type ScopeView } from '../../territory/core';
import { currentRegionGate } from '../../territory/status';
import { usePortal, beginScope, refreshStatus } from '../../portal/usePortal';
import { useDue, dueKey, dueInScope, markDone, FORGETTING_LABEL, WEAK_LABEL } from '../../portal/due';
import { jitter, backoffDelay } from '../../portal/netPolicy';
import { NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE } from '../../portal/scope';
import {
  trainingItems, remainingToday, isMasteredItem, provisionalGain, TOWN_CAP, TEST_ITEM_SUFFIX,
  type TrainingItem, type TrainingRecord, type TrainingToday,
} from '../../training/core';
import {
  fmtN, regionHint, partOf, sortUnitKeys, localTodayOf, unitLeft, unitStaminaLine, itemStaminaChip, streakLeft, masteryNote, masteryMatters,
  NEAR_TEXT, MASTERY_REGION_TEXT, MASTERY_REGION_DONE_TEXT, type RegionHint,
} from '../../training/hints';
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

/** 端末の 町の スタミナの 合計（おためし・体験。ふえた分を 見せるだけ） */
const localTownSum = (): number => Object.values(readTrialStamina().towns).reduce((a, b) => a + b, 0);

/** 0.5 きざみの 数を 見せる（熟達した項目は 1問 0.5） */
const fmt = fmtN;

const packRoundOf = (it: TrainingItem, unitKey: string): PackRound => ({
  unitKey, appId: it.app, regKey: it.regApp, round: it.round, skillId: it.skills[0] ?? it.level, level: it.level, label: it.label, moduleTitle: it.moduleTitle, difficulty: 3,
});

export const TrainingScreen: React.FC<Props> = ({ onBack, initialUnit, initialMain }) => {
  useFirstVisitGuide('training');
  const mode = training.mode();
  const classMode = mode === 'class';
  /** おためし・体験の 端末のスタミナ（保存が かわるたび 読みなおす）。名乗っている子は サーバの数 */
  const trialRev = useTrialStaminaRev((s) => s.rev);
  const localL = useMemo(() => (classMode ? null : readTrialStamina()), [classMode, trialRev]);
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
  /** 読めた 単元の 問題の部品（単元ごとに 読む。2026-12-21） */
  const [pack, setPack] = useState<{ registry: RoundRegistry; ready: ReadonlySet<string> }>({ registry: {}, ready: new Set() });
  const [packError, setPackError] = useState(false);
  const registry = pack.registry;
  const addPack = useCallback((keys: readonly string[], p: PackLoad) => {
    const ok = keys.filter((k) => !p.failed.includes(k));
    if (ok.length === 0) return;
    setPack((cur) => (ok.every((k) => cur.ready.has(k)) ? cur : { registry: { ...cur.registry, ...p.registry }, ready: new Set([...cur.ready, ...ok]) }));
  }, []);

  const [unitKey, setUnitKey] = useState<string | null>(initialUnit ?? null);
  const unit = unitKey ? PACK_UNITS.find((u) => u.key === unitKey) ?? null : null;
  const [tab, setTab] = useState<Tab>('practice');
  const [main, setMain] = useState<Main>(initialMain ?? 'practice');
  // えらんだ単元の ぶんは すぐ 読む
  useEffect(() => {
    setPackError(false);
    if (!unitKey) return;
    let alive = true;
    void loadUnits([unitKey]).then((p) => { if (!alive) return; if (p.failed.length) setPackError(true); else addPack([unitKey], p); });
    return () => { alive = false; };
  }, [unitKey, addPack]);
  // 一覧の「きょう あと いくつ」の ために、開いている ほかの単元は 後ろで 3つずつ 読む（一覧は 待たずに 出す）
  const listSig = scopeReady ? openUnits.map((u) => u.key).join(',') : '';
  useEffect(() => {
    if (!listSig) return;
    let alive = true;
    void (async () => {
      const keys = listSig.split(',');
      let ok = 0;
      for (let i = 0; i < keys.length && alive; i += 3) {
        const part = keys.slice(i, i + 3);
        const p = await loadUnits(part);
        if (!alive) return;
        ok += part.length - p.failed.length;
        addPack(part, p);
      }
      if (alive && ok === 0) setPackError(true);
    })();
    return () => { alive = false; };
  }, [listSig, addPack]);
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
  const unitReady = !!unitKey && pack.ready.has(unitKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => (unitReady ? trainingItems(registry, unitKey!, training.learned()) : null), [unitReady, unitKey]);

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

  const townServer = unitKey ? (classMode ? staminaForTown(status, unitKey).town : localL?.towns[unitKey] ?? 0) : 0;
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

  // 画面を ひらいて 単元が 見えたら：きょうの分を 1回だけ 読む（単元ごとの「きょう あと」を 一覧に 出すため。新しい 通信ではなく、読む 時期が 早く なっただけ。
  // 単元を かえるたびには 読まない）。じぶんの記録は 単元を はじめて えらんだとき 1回だけ
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (!classMode || loadedOnce.current || !scopeReady || scopeUnavailable) return;
    if (!unitKey && openUnits.length === 0) return;
    loadedOnce.current = true;
    baseTownRef.current = { ...(usePortal.getState().status?.towns ?? {}) };
    setTodayState('loading');
    lastTodayAt.current = Date.now();
    void training.fetchToday().then((td) => { if (td) { setToday(td); setTodayState('ok'); } else { readFails.current += 1; setTodayState('failed'); } });
    // スタミナは ホームで 読んでいる。ここへ 来たとき 古そうなら 1回だけ（8秒いないなら 読まない）
    if (Date.now() - lastStatusAt.current >= READ_GAP_MS) void rereadStatus();
  }, [unitKey, classMode, rereadStatus, scopeReady, scopeUnavailable, openUnits.length]);
  const rowsOnce = useRef(false);
  useEffect(() => {
    if (!unitKey || !classMode || rowsOnce.current) return;
    rowsOnce.current = true;
    setRowsState('loading');
    void training.fetchRows().then((my) => { if (my) { setRows(my); training.setSeeds(my); setRowsState('ok'); } else setRowsState('failed'); });
  }, [unitKey, classMode]);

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
        // おためし・体験：端末の スタミナは training.record の中で たまる。ふえた分を 前後の 合計の ちがいで 見せる（通信 0件）
        const sumBefore = classMode ? 0 : localTownSum();
        if (!training.record(p.item.app, p.item.key, rec)) return;
        if (!classMode) { const add = localTownSum() - sumBefore; if (add > 0) setGained((g) => g + add); }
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
    return () => {
      setTimeout(() => {
        clearDojoSink(mine);
        // とじたら たまった記録を すぐ送り、スタミナを 読みなおす（すぐ 出撃しても いま ためた分が 使えるように。送るものが 無ければ 通信 0件）
        if (classMode) void flushPendingSync().then((sent) => { if (sent) void refreshStatus(); });
      }, 50);
    };
  }, [classMode]);

  /* ---------- 区画・スタミナの ヒント（読むだけ。新しい 数・通信は 無い。training/hints.ts） ---------- */
  /** 熟達した項目（おためし・体験：端末の 記録から。名乗っている子は サーバの today.mastered） */
  const localMasteredAll = useMemo(() => {
    const out = new Set<string>();
    if (classMode) return out;
    for (const app of new Set(openUnits.map((u) => u.appId))) for (const sk of training.masteredSkills(app)) out.add(`${app}|${sk}`);
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classMode, openUnits, playing, solved, trialRev, testRun, trialRun, unitKey]);
  /** きょうの分：名乗っている子は サーバ・おためし・体験は 端末のスタミナ（同じ 形） */
  const todayView = useMemo<TrainingToday | null>(
    () => (classMode ? today : localL ? localTodayOf(localL, localMasteredAll) : null),
    [classMode, today, localL, localMasteredAll],
  );
  const todayLoading = classMode && todayState === 'loading';
  const remaining = useCallback((it: TrainingItem) => remainingToday(it, todayView, pendingItems), [todayView, pendingItems]);
  const mastered = useCallback((it: TrainingItem) => isMasteredItem(it, todayView), [todayView]);
  /** 区画を ひらく 4つの 条件（kit の sanmonUnits。名乗っている子は サーバ・おためし・体験は 端末の 台帳）。単元ごとの ようす */
  const terrOpen = useTerritoryStore((s) => s.open);
  const openedList = usePortal((s) => s.opened);
  const gate = useMemo(() => currentRegionGate(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, classMode, trialRev, playing, solved, testRun, trialRun, unitKey]);
  const regionOf = useMemo(() => {
    const view: ScopeView = { open: scopeOpen, down: scopeUnavailable };
    const m: Record<string, RegionHint> = {};
    for (const u of openUnits) m[u.key] = regionHint(regionLockOf(u.key, view, gate, { open: terrOpen }, openedList));
    return m;
  }, [openUnits, scopeOpen, scopeUnavailable, gate, terrOpen, openedList]);
  const nearOf = useCallback((k: string) => { const h = regionOf[k]; return !!h && h.kind === 'town' && h.near; }, [regionOf]);
  /** 単元の 並び：わすれかけ → 区画が あと すこし → もとの 順 */
  const units = useMemo(() => {
    const by = new Map(openUnits.map((u) => [u.key, u]));
    return sortUnitKeys(openUnits.map((u) => u.key), (k) => forgettingBy[k] ?? 0, nearOf).map((k) => by.get(k)!);
  }, [openUnits, forgettingBy, nearOf]);
  /** 単元ごとの 項目（きょう あと いくつ の 合計を 出すため） */
  const unitItems = useMemo(() => {
    const m: Record<string, TrainingItem[]> = {};
    const learned = training.learned();
    for (const u of openUnits) if (pack.ready.has(u.key)) m[u.key] = trainingItems(registry, u.key, learned);
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack, openUnits, playing]);
  const unitInfo = useMemo(() => {
    const m: Record<string, { town: number; line: ReturnType<typeof unitStaminaLine> }> = {};
    for (const u of openUnits) {
      const town = Math.min(TOWN_CAP, classMode ? staminaForTown(status, u.key).town + (pendingTownBy[u.key] ?? 0) : localL?.towns[u.key] ?? 0);
      const ul = unitLeft(unitItems[u.key] ?? [], todayView, pendingItems, town, TOWN_CAP);
      m[u.key] = { town, line: unitStaminaLine({ loading: (classMode && todayState !== 'ok') || !unitItems[u.key], left: ul.left, full: ul.full }) };
    }
    return m;
  }, [openUnits, classMode, status, pendingTownBy, localL, unitItems, todayView, pendingItems, todayState]);

  /** おまかせ：まだ たまる項目のうち、熟達していない・つづけて ノーミスが 少ないものから */
  const pickOmakase = useCallback((exclude?: string): TrainingItem | null => {
    if (!items?.length) return null;
    const pool = items.filter((it) => it.key !== exclude);
    const open = pool.filter((it) => remaining(it) > 0);
    const base = open.length ? open : pool;
    const scored = base
      .map((it) => ({ it, s: (mastered(it) ? 10 : 0) + training.masteryStreak(it.app, it.skills[0]) * 5 + Math.random() * 2 }))
      .sort((a, b) => a.s - b.s);
    return scored[0]?.it ?? null;
  }, [items, remaining, mastered]);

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
  /** 熟達まで あと 何回 ノーミスか（項目の key → 回数）。名乗っている子は サーバの記録を 読めてから（読めるまでは 出さない） */
  const streakReady = !classMode || (todayState === 'ok' && rowsState === 'ok');
  const streakLeftBy = useMemo(() => {
    const m: Record<string, number> = {};
    if (!streakReady) return m;
    for (const it of items ?? []) m[it.key] = streakLeft(it, training.masteryStreak);
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, streakReady, playing, solved, rows]);
  const regionHere: RegionHint | null = unit ? regionOf[unit.key] ?? null : null;
  const regionMatter = !!regionHere && masteryMatters(regionHere);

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
          <Notice tone="reward" icon="bulb" fold className="max-w-3xl mx-auto">
            {classMode
              ? 'テストが おわると、てんすうに おうじて スタミナが たまるよ（すこし まって 入るよ）。8わり いじょうの 日が 3日で 区画が ひらく じょうけんの ひとつに なるよ'
              : 'おためしでは テストで スタミナは たまらないよ。8わり いじょうの 日が 3日で 区画が ひらく じょうけんの ひとつに なるよ（きろくは この たんまつにだけ のこるよ）'}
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
  if (playing && unit && unitReady) {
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
          right={<StatPill icon="energy" value={<>{fmt(townNow)}<span style={{ color: 'var(--cw-fg-3)' }}>/{TOWN_CAP}</span></>} label="町のスタミナ" data-testid="training-town-now" />}
        />
        <div className="flex-1 overflow-y-auto cw-scroll p-3 flex flex-col items-center">
          <div className="w-full max-w-2xl">
            <Notice tone="reward" icon="energy" className="mb-2" data-testid="training-left">
              {townFull
                ? '町の スタミナは まんタン。れんしゅうの きろくは のこるよ'
                : left > 0
                  ? <>この もんだいで きょうは あと <b className="font-cw-num" style={{ color: 'var(--cw-fg)' }}>{fmt(left)}</b> たまる{isMastered ? '（熟達ずみ：1問で すこしだけ）' : '（まちがえずに とけると 1問 1）'}</>
                  : 'この もんだいは きょうは もう たまらないよ。ほかの もんだいで ためよう'}
            </Notice>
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
                  {gained > 0
                    ? <>スタミナ <b className="font-cw-num" style={{ color: 'var(--cw-reward)' }}>+{fmt(gained)}</b>{classMode ? '（サーバが かぞえると 町の スタミナに 入るよ）' : '（この たんまつの 町の スタミナに たまったよ）'}</>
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
  const loadingUnits = !scopeReady;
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
                <p className="text-cw-12 mt-1.5 leading-relaxed phone:hidden" style={{ color: 'var(--cw-fg-3)' }}>
                  まちがえずに とけると スタミナが たまるよ（1つの もんだいで ためられる 数は 1日の 上限が あるよ）。町の スタミナは その町の 出撃に、共通スタミナは どの町でも つかえるよ。
                  ここで といた きろくは、単元アプリで といたのと おなじように 先生に とどくよ。
                </p>
              </>
            ) : (
              <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }} data-testid="training-local-note">
                いまは <b style={{ color: 'var(--cw-fg)' }}>おためし</b>。まちがえずに とくと この たんまつに スタミナが たまるよ（出撃で つかう）。<span className="phone:hidden">れんしゅうの きろくは この たんまつにだけ のこって、先生には とどかないよ。</span>
                {unit && <span className="block mt-1 font-bold" style={{ color: 'var(--cw-reward)' }} data-testid="training-local-town">『{unit.name}』の 町の スタミナ {fmt(townNow)} / {TOWN_CAP}</span>}
              </p>
            )}
          </Panel>

          {packError && <Notice tone="danger" icon="warn">もんだいを よみこめなかったよ。ネットを たしかめて、もういちど ひらいてね</Notice>}
          {loadingUnits && <p className="text-center text-cw-14 py-6" style={{ color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>}
          {noUnits && <Notice tone="reward" icon="lock" data-testid="training-no-units">{NO_UNITS_MESSAGE}</Notice>}
          {scopeDown && <Notice tone="reward" icon="lock" data-testid="training-unavailable">{SCOPE_UNAVAILABLE_MESSAGE}</Notice>}

          {/* 単元（町）を えらぶ */}
          {!unit && !loadingUnits && !noUnits && !scopeDown && (
            <div className="flex flex-col gap-2" data-guide="training-units" data-testid="training-units">
              <SectionTitle tone="action">単元を えらぼう</SectionTitle>
              <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                {units.map((u) => {
                  const info = unitInfo[u.key];
                  const t = info?.town ?? 0;
                  const rh = regionOf[u.key];
                  const line = info?.line ?? null;
                  const showTown = classMode ? loaded : true;
                  return (
                    <Card key={u.key} icon="target" title={u.name} data-testid={`training-unit-${u.key}`}
                      right={showTown || (forgettingBy[u.key] ?? 0) > 0 ? (
                        <span className="flex flex-col items-end gap-1">
                          {(forgettingBy[u.key] ?? 0) > 0 && <Chip tone="cat"><span data-testid={`training-unit-due-${u.key}`}>{FORGETTING_LABEL} {forgettingBy[u.key]}</span></Chip>}
                          {showTown && <Chip tone="reward"><Icon name="energy" size={16} />町 {fmt(t)}/{TOWN_CAP}</Chip>}
                        </span>
                      ) : undefined}
                      onClick={() => { sfx.select(); setUnitKey(u.key); setTab('practice'); setMain('practice'); }}>
                      <span className="block mt-1 text-cw-12 leading-snug" style={{ color: 'var(--cw-fg-2)', wordBreak: 'keep-all' }}>
                        {rh?.kind === 'open' && (
                          <span className="block font-bold" style={{ color: 'var(--cw-growth)' }} data-testid={`unit-region-${u.key}`}>
                            <Icon name="check" size={14} className="inline-block align-[-2px] mr-1" />区画は ひらいたよ
                          </span>
                        )}
                        {rh?.kind === 'town' && (
                          <span className="block" data-testid={`unit-region-${u.key}`}>
                            区画：{rh.parts.map((p, i) => (
                              <React.Fragment key={p.key}>{i > 0 && '・'}<span className="whitespace-nowrap" style={{ color: p.done ? 'var(--cw-growth)' : undefined, fontWeight: p.done ? 700 : undefined }}>{p.label} {p.text}</span></React.Fragment>
                            ))}
                          </span>
                        )}
                        {rh?.kind === 'town' && rh.near && (
                          <span className="block mt-1"><Chip tone="reward"><span className="whitespace-nowrap" data-testid={`unit-near-${u.key}`}>{NEAR_TEXT}</span></Chip></span>
                        )}
                        {line && (
                          <span className="block font-bold" style={{ color: line.kind === 'left' ? 'var(--cw-reward)' : 'var(--cw-fg-2)' }} data-testid={`unit-left-${u.key}`} data-kind={line.kind}>
                            <Icon name="energy" size={14} className="inline-block align-[-2px] mr-1" />{line.text}
                          </span>
                        )}
                      </span>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* 項目を えらぶ */}
          {unit && items && (
            <>
              {townFull && (
                <Notice tone="growth" icon="check">町の スタミナは まんタン！ 出撃で つかうと、また ためられるよ。れんしゅうの きろくは のこるよ。</Notice>
              )}
              {classMode && (todayState === 'failed' || rowsState === 'failed') && (
                <Notice tone="reward" icon="warn">つうしんが よわいみたい。きょうの のこりは あとで でるよ</Notice>
              )}
              <div data-testid="training-main-tabs">
                <Segmented<Main> label="れんしゅう・ほんばんテスト・じつりょくの かいだん" value={main} onChange={(m) => { sfx.select(); setMain(m); }}
                  options={(['practice', 'test', 'trial'] as const).map((k) => {
                    const part = regionHere ? partOf(regionHere, k === 'practice' ? 'practice' : k) : null;
                    return {
                      value: k, label: MAIN_LABEL[k], tone: k === 'practice' ? 'action' as const : k === 'test' ? 'reward' as const : 'growth' as const,
                      sub: part ? <span data-testid={`main-tab-hint-${k}`} data-done={part.done ? '1' : '0'}>{part.label} {part.text}</span> : undefined,
                    };
                  })} />
                {regionHere && (regionHere.kind === 'open' || regionHere.kind === 'town') && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="training-region-line">
                    {regionHere.kind === 'open'
                      ? <Chip tone="growth"><Icon name="check" size={14} /><span style={{ color: 'var(--cw-fg)' }}>区画は ひらいたよ</span></Chip>
                      : (
                        <>
                          <span className="text-cw-12 font-bold" style={{ color: 'var(--cw-fg-2)' }}>区画を ひらく じょうけん</span>
                          {regionHere.parts.map((p) => (
                            <Chip key={p.key} tone={p.done ? 'growth' : 'neutral'} data-testid={`region-part-${p.key}`}>
                              {p.done && <Icon name="check" size={14} />}<span style={{ color: 'var(--cw-fg)' }}>{p.label} {p.text}</span>
                            </Chip>
                          ))}
                          {regionHere.near && <Chip tone="reward"><span data-testid="training-near">{NEAR_TEXT}</span></Chip>}
                        </>
                      )}
                  </div>
                )}
              </div>

              {main === 'test' && (
                <Panel data-testid="training-test">
                  <p className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-reward)' }}>ほんばんテスト</p>
                  <p className="text-cw-14 mt-1 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>
                    単元アプリの 本番テストと おなじ もんだい・おなじ 点数で ちょうせん。8わり いじょうの 日が ちがう 日に 3日で、区画が ひらく じょうけんの ひとつに なるよ。ひとりで やる ばめんなので、ペアの 時間には ならないよ。
                    {classMode ? ' 点数が 高いほど スタミナも たまるよ。' : ' おためしでは テストで スタミナは たまらないよ（れんしゅうの 正解で たまるよ）。'}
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
                    sub={todayLoading ? 'きょうの のこりを しらべています…'
                      : openCount > 0 ? `まだ スタミナが たまる もんだい（${openCount}こ）から、にがてそうな じゅんに 出すよ`
                      : 'きょうは どの もんだいも まんタン。れんしゅうは できるよ'}
                    locked={!items.length}
                    onClick={() => { const it = pickOmakase(); if (it) start(it, true); }} />
                  {forgettingTop.length > 0 && (
                    <div className="flex flex-col gap-2" data-testid="training-forgetting">
                      <SectionTitle tone="cat">{FORGETTING_LABEL}（まえに できた もんだい）</SectionTitle>
                      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                        {forgettingTop.map((it) => <ItemCard key={it.key} it={it} dueKind="forgetting" loading={todayLoading} left={remaining(it)} mastered={mastered(it)} townFull={townFull} streakLeft={streakLeftBy[it.key] ?? null} regionMatters={regionMatter} onStart={() => start(it, false)} />)}
                      </div>
                    </div>
                  )}
                  {groups.map(([title, its]) => (
                    <div key={title} className="flex flex-col gap-2">
                      <SectionTitle tone="growth">{title}</SectionTitle>
                      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 gap-2">
                        {its.map((it) => <ItemCard key={it.key} it={it} dueKind={dueKindOfItem(it)} loading={todayLoading} left={remaining(it)} mastered={mastered(it)} townFull={townFull} streakLeft={streakLeftBy[it.key] ?? null} regionMatters={regionMatter} onStart={() => start(it, false)} />)}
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

/** 項目の カード：きょう あと いくつ たまるか・熟達まで あと k回・熟達が 区画に かかわること（数は ぜんぶ 読むだけ。training/hints.ts） */
const ItemCard: React.FC<{
  it: TrainingItem; dueKind?: DueKind | null; loading: boolean; left: number; mastered: boolean; townFull: boolean;
  streakLeft: number | null; regionMatters: boolean; onStart: () => void;
}> = ({ it, dueKind, loading, left, mastered, townFull, streakLeft: k, regionMatters, onStart }) => {
  const chip = itemStaminaChip({ loading, left, townFull });
  const note = masteryNote({ mastered, left: k });
  const open = chip.kind === 'left' || chip.kind === 'loading';
  return (
    <Card icon={open ? 'energy' : 'check'} title={it.label} data-testid="training-item" onClick={onStart}
      sub={dueKind ? <span className="cw-chip cw-tone-cat" data-testid="item-due-chip" data-kind={dueKind} style={{ padding: '1px 8px' }}>{dueKind === 'forgetting' ? FORGETTING_LABEL : WEAK_LABEL}</span> : undefined}
      right={chip.kind === 'loading' ? <span className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>…</span>
        : chip.kind === 'left' ? <Chip tone="reward"><span data-testid="training-item-left">{chip.text}</span></Chip>
        : <Chip tone="neutral"><span data-testid="training-item-full" data-kind={chip.kind}>{chip.text}</span></Chip>}>
      {(note || regionMatters) && (
        <span className="block text-cw-12 leading-snug mt-0.5" style={{ color: 'var(--cw-fg-2)', wordBreak: 'keep-all' }}>
          {note && (
            <span className="block" data-testid="item-mastery" data-kind={note.kind}>
              <Icon name="star" size={14} className="inline-block align-[-2px] mr-1" />
              {note.kind === 'done' ? '熟達ずみ' : <>あと <b className="font-cw-num" style={{ color: 'var(--cw-fg)' }}>{note.n}</b>回 ノーミスで 熟達</>}
            </span>
          )}
          {regionMatters && (
            <span className="block font-bold" style={{ color: 'var(--cw-growth)' }} data-testid="item-region-note">
              <Icon name="ribbon" size={14} className="inline-block align-[-2px] mr-1" />{mastered ? MASTERY_REGION_DONE_TEXT : MASTERY_REGION_TEXT}
            </span>
          )}
        </span>
      )}
    </Card>
  );
};
