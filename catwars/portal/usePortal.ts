/**
 * 学級ポータルの いまのようす（名乗り・スタミナ・モードの開け閉め・サーバのかけら）。CW-5a・2026-11-16。
 * SANMON の hooks/useSanmonPortal.ts と同じ読み方：
 *   - 名乗ったら スタミナとモードを読む。アプリにもどってきたら（visibilitychange）、**60秒 いじょう はなれていたときだけ** 読みなおす。
 *   - 平日モード（授業の時間）は時刻で変わるので、開いているあいだは 2分ごと（±20%）に モードだけ読みなおす。
 *     読めなかったら 4分 → 5分に のばす。
 *   - **読めないときは 閉じる**（2026-12-10。kit 0.38〜）：kit の fetchSanmonModes が きょう読めた設定を使い（平日モードだけ 端末の時計で やりなおす）、
 *     覚えも 無ければ ゲームのモードを ぜんぶ 閉じる（`_unavailable`）。閉じているあいだは 5秒 → 10秒 … 最大2分で 自動で やりなおす。
 *   - 間かく・失敗の のばしかたは portal/netPolicy.ts の きまり（docs/PORTAL.md の表）。
 * かけらは サーバの記録（kit の sanmonShards）を learn/shards.ts の入口に わたす。
 *
 * 画面は usePortal() で読む。出撃は かならず `startSortie`（portal/gate.ts の関門）を通す。
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { getStudent, subscribeStudent, fetchClosedAppsDetail, fetchTrialApps, type StudentIdentity } from 'learning-app-kit/sync';
import {
  fetchSanmonStatus, fetchSanmonModes, spendStamina, sanmonShards, isModeOpen, reportLockHit,
  type SanmonStatus, type SanmonModes, type SanmonModeKey, type CatwarsModeKey,
} from 'learning-app-kit/sanmon';
import { PORTAL, isPortalConfigured, CATWARS_MODE_KEY } from './config';
import { createSortieGate, type GateDeps, type GateResult } from './gate';
import { modeLock, closedWhilePlayingMessage, lockHitKey } from './modes';
import { syncAnswersNow, syncAnswersSoon, resetAnswerSync } from './answerSync';
import { saveSync } from './saveSync';
import { readOpened, markOpened, realOpenedDeps, type OpenedDeps } from './openedTowns';
import { useStudyStore } from '../store/useStudyStore';
import { setServerShards } from '../learn/shards';
import { setMasterySource, masteredByApp } from '../learn/chapterMastery';
import { applyDemoShards, seedDemoOnce } from './demo';
import { loadUnitScope, type ScopeDeps, type UnitScope } from './scope';
import { isDemo } from './demoMode';
import { trialStaminaStatus, spendLocalStamina } from './trialStamina';
import { training } from './training';
import { NET, jitter, backoffDelay, createBackoff, makeGate } from './netPolicy';

/** サーバとのやりとり（開発のときだけ 差しかえられる：__cwPortalMock） */
export interface PortalService {
  configured: () => boolean;
  student: () => StudentIdentity | null;
  /** opts.lite＝スタミナと 町だけの 軽い 読み（apps は prev の まま。kit 0.51.0〜。関数が 無い サーバでは kit が 全部の 読みに 落とす） */
  fetchStatus: (studentId: string, opts?: { prev?: SanmonStatus | null; lite?: boolean }) => Promise<{ ok: true; status: SanmonStatus } | { ok: false; message?: string }>;
  /** opts.force＝kit の 覚えを 無視して 読む（サーバが モードを 理由に ことわったあと だけ） */
  fetchModes: (studentId: string, opts?: { force?: boolean }) => ReturnType<GateDeps['fetchModes']>;
  spend: GateDeps['spend'];
  /** 平日モードで閉じた出撃を押した（先生の PRISM に「押した回数」。サーバは3分に1回だけ残す） */
  reportLockHit: (studentId: string, key: SanmonModeKey) => Promise<void>;
  /** 出題の範囲を読むための つなぎ（portal/scope.ts） */
  scopeDeps: () => ScopeDeps;
  /** いちど ひらいた 区画の 一覧（portal/openedTowns.ts。無ければ kit の 本物）。開発の差しかえでは 通信しない形を 入れる */
  opened?: OpenedDeps;
}

const realService: PortalService = {
  configured: () => isPortalConfigured,
  student: () => getStudent(),
  fetchStatus: (id, opts) => fetchSanmonStatus(PORTAL, id, opts),
  fetchModes: (id, opts) => fetchSanmonModes(PORTAL, id, opts),
  spend: (id, ev, amount, reason) => spendStamina(PORTAL, id, ev, amount, reason),
  reportLockHit: (id, key) => reportLockHit(PORTAL, id, key),
  scopeDeps: () => ({
    configured: () => isPortalConfigured,
    isDemo: () => isDemo(),
    studentId: () => getStudent()?.studentId ?? null,
    fetchClosed: async (id) => { const r = await fetchClosedAppsDetail(PORTAL, id); return { closed: r.closed, retryInMs: r.retryInMs }; },
    fetchTrial: async () => (await fetchTrialApps(PORTAL))?.map((a) => a.appId) ?? null,
  }),
};
let service: PortalService = realService;
/** 試験の差しかえ（null で もとにもどす）。scripts/netPolicyTest.ts */
export function __setPortalServiceForTest(s: PortalService | null): void { service = s ?? realService; }

interface PortalState {
  student: StudentIdentity | null;
  status: SanmonStatus | null;
  modes: SanmonModes | null;
  /** スタミナを読めたか */
  loaded: boolean;
  /** 出題の範囲：開いている単元の key（制限なし・まだ読めていないときは null）。portal/scope.ts */
  scope: string[] | null;
  /** いちど ひらいた 区画の key（サーバの 一覧 ∪ 端末の 覚え。月の ちずが「または 一覧に ある」で 見る。名乗っていない子・読めなくて 覚えも 無い ときは 空） */
  opened: string[];
  /** 名乗っている子で 単元の開け閉めが 読めなくて きょうの覚えも 無い（出撃・くんれんじょうを 止める。自動で やりなおし中） */
  scopeUnavailable: boolean;
}

export const usePortalStore = create<PortalState>()(() => ({
  student: typeof window === 'undefined' ? null : getStudent(),
  status: null,
  modes: null,
  loaded: false,
  scope: null,
  opened: [],
  scopeUnavailable: false,
}));

// ── 出題の範囲（2026-12-09）：出撃の はじめに 1回だけ 読む ───────────────────────────
/** いま読んでいる（読んだ）範囲。10分たったら 読みなおす（長く 開きっぱなしの タブ用）。読めなかった結果は 使い回さない */
let scopeJob: { at: number; p: Promise<UnitScope>; res: UnitScope | null } | null = null;
const SCOPE_TTL_MS = 10 * 60_000;
let scopeRetryTimer: ReturnType<typeof setTimeout> | null = null;
function clearScopeRetry(): void { if (scopeRetryTimer) { clearTimeout(scopeRetryTimer); scopeRetryTimer = null; } }

/**
 * 出撃の はじめ（ホームの 出撃・遠征・なかまの基地・対戦・くんれんじょうを おしたとき）に 呼ぶ：範囲を 読みなおす。読めたら store の scope に 入る。
 * **名乗っていて 読めなくて きょうの覚えも 無いとき（unavailable）は、store の scopeUnavailable を 立て、間をのばして 自動で やりなおす**
 * （5秒 → 10秒 … 最大2分。kit の openCache が 間を 数える。そのあいだに 呼ばれても 通信しない）。
 */
export function beginScope(): Promise<UnitScope> {
  const p = loadUnitScope(service.scopeDeps());
  const job: { at: number; p: Promise<UnitScope>; res: UnitScope | null } = { at: Date.now(), p, res: null };
  scopeJob = job;
  void p.then((r) => {
    if (scopeJob !== job) return;
    job.res = r;
    usePortalStore.setState({ scope: r.open, scopeUnavailable: r.unavailable });
    setMasterySource({ scope: r.open, scopeDown: r.unavailable });   // 章の学習の条件（learn/chapterMastery.ts）も おなじ範囲で 数える
    clearScopeRetry();
    if (r.unavailable) scopeRetryTimer = setTimeout(() => { scopeRetryTimer = null; void beginScope(); }, Math.max(1_000, r.retryInMs));
  });
  return p;
}
/** 関門が 使う範囲：読んであって 読めていれば それ（10分いない）、なければ 読む */
export function ensureScope(): Promise<UnitScope> {
  if (scopeJob && Date.now() - scopeJob.at < SCOPE_TTL_MS && !scopeJob.res?.unavailable) return scopeJob.p;
  return beginScope();
}
/** 名乗りが かわった・試験用：読んだ範囲を わすれる */
export function _resetScopeForTest(): void {
  scopeJob = null; clearScopeRetry();
  usePortalStore.setState({ scope: null, scopeUnavailable: false });
  setMasterySource({ scope: null, scopeDown: false });
}

// ── 読みなおしの 間かく（portal/netPolicy.ts の きまり。SANMON の useSanmonPortal と同じ） ──────────────
let statusAt = 0;
let modesAt = 0;
let hiddenAt = 0;
/** ひらいた 一覧を 最後に 読んだ 時刻（kit も 60秒は 通信しない。ここでも 画面の 開閉の たびに 呼ばない） */
let openedAt = 0;
/** スタミナを 読めなかった回数（失敗がつづくあいだは 間を のばす） */
const statusRetry = createBackoff(NET.readRetryBase, NET.readRetryCap);
/** モードを 読めなかった（kit が 覚えで こたえた／閉じた）回数。定期の読みなおしの 間を きめる */
let modesFails = 0;
let refreshInflight: Promise<void> | null = null;
/** サーバが モードを 理由に ことわったあとの force の読みなおしは 5秒に 1回まで */
const forceModesGate = makeGate(NET.saveForceGap);
/** 名乗りが かわった：間かくを ぜんぶ リセット（新しい子は かならず 読む） */
function resetNetGates(): void {
  statusAt = 0; modesAt = 0; hiddenAt = 0; modesFails = 0;
  statusRetry.reset(); forceModesGate.reset();
  scopeJob = null; clearScopeRetry();
  usePortalStore.setState({ scope: null, scopeUnavailable: false, opened: [] });
  openedAt = 0;
  setMasterySource({ scope: null, scopeDown: false, server: null });   // 別の子の記録で 数えない
}

/** モードを 読んで store に 入れる（読めなかった数も かぞえる）。名乗っていなければ 何もしない */
async function readModes(): Promise<void> {
  const s = service.configured() ? service.student() : null;
  if (!s) return;
  modesAt = Date.now();
  const m = await service.fetchModes(s.studentId);
  if (!m.ok) { modesFails += 1; return; }
  modesFails = m.offline ? modesFails + 1 : 0;
  usePortalStore.setState({ modes: m.modes });
}

/** lite＝スタミナと 町だけ（出撃の あと）。全部の 読みでは ないので statusAt は 進めない（地図を 開いたときに 4つの 条件を ちゃんと 読む） */
async function readStatus(studentId: string, lite = false): Promise<boolean> {
  const prev = lite ? usePortalStore.getState().status : null;
  if (!prev) statusAt = Date.now();
  statusRetry.tried();
  const r = prev ? await service.fetchStatus(studentId, { prev, lite: true }) : await service.fetchStatus(studentId);
  if (!r.ok) { statusRetry.fail(); return false; }
  statusRetry.ok();
  usePortalStore.setState({ status: r.status, loaded: true });
  setServerShards(Object.fromEntries(sanmonShards(r.status).map((x) => [x.key, x.shards])));
  setMasterySource({ named: true, server: masteredByApp(r.status.apps) });   // 章の学習の条件：サーバの熟達（5問れんぞくノーミス）
  return true;
}

async function refreshInner(force: boolean, withModes: boolean, lite = false): Promise<void> {
  const s = service.configured() ? service.student() : null;
  usePortalStore.setState({ student: s });
  setMasterySource({ named: !!s });
  if (!s) {
    usePortalStore.setState({ status: null, modes: null, loaded: false });
    setMasterySource({ server: null });
    // デモモード（名乗らない・紹介用）は かけらを 全単元 8 に。おためしは 端末の数え方（portal/demo.ts）
    if (!applyDemoShards()) setServerShards(null);
    return;
  }
  const t = Date.now();
  // スタミナ・町：8秒いないに 読んでいれば 読まない。失敗中は のばした間（force も 5秒に 1回まで）
  const needStatus = force ? statusRetry.waitMs(true) === 0 : t - statusAt >= NET.statusMinGap && statusRetry.waitMs() === 0;
  // モード：30秒いないに 読んでいれば 読まない（kit の覚えも 30秒は 通信しない）
  const needModes = withModes && (force || t - modesAt >= NET.modesMinGap);
  await Promise.all([needStatus ? readStatus(s.studentId, lite) : null, needModes ? readModes() : null]);
}

/** 同じ読みなおしが 重なったら 1本に まとめる（force は 読んでいる最中の が おわってから もう1回） */
function refreshWith(force: boolean, withModes: boolean, lite = false): Promise<void> {
  if (refreshInflight) return force ? refreshInflight.then(() => refreshInner(true, withModes, lite)) : refreshInflight;
  const p: Promise<void> = refreshInner(force, withModes, lite).finally(() => { if (refreshInflight === p) refreshInflight = null; });
  refreshInflight = p;
  return p;
}

/** スタミナ・モード・かけら を 読みなおす（名乗ったとき・はじめ。かならず 読む） */
export function refreshPortal(): Promise<void> { return refreshWith(true, true); }
/** タブに もどった とき など：間かくを まもって 読みなおす（スタミナ 8秒・モード 30秒） */
function refreshSoft(): Promise<void> { return refreshWith(false, true); }
/** 出撃で スタミナを 使った あと：スタミナと 町だけの 軽い 読み（使っても 熟達・テスト・モードは かわらない） */
function refreshAfterSpend(): Promise<void> { return refreshWith(true, false, true); }

/**
 * スタミナ（と かけら）だけ 読みなおす。モードは 読まない（くんれんじょうが 解いたあとに 使う。呼ぶ側が 間をあける＝portal/netPolicy.ts）。
 * 読めたら true。名乗っていない・読めなかったら false（store は 前のまま）。
 */
export async function refreshStatus(): Promise<boolean> {
  const s = service.configured() ? service.student() : null;
  if (!s) return false;
  return readStatus(s.studentId);
}

/**
 * 月の ちず（区画）を 開いたとき・タブに もどったとき：スタミナ・町（sanmon_status）だけ 間かくを まもって 読みなおす
 * （8秒いないに 読んでいれば 読まない・失敗中は のばした間。モードは 読まない）。区画の 4つの 条件は この status から 数える。
 */
export function refreshStatusSoft(): Promise<void> { return Promise.all([refreshWith(false, false), refreshOpened()]).then(() => undefined); }

/**
 * いちど ひらいた 区画の 一覧を 読んで store に 入れる（月の ちずを 開いたとき・タブに もどったとき。kit が 60秒は 通信しない）。
 * 名乗っていなければ 何もしない（通信 0 件）。読めなくても 端末の 覚えが 入る（ひらいた 区画は 通信障害で 閉じない）。kit が 古くて 関数が 無いときも 動く。
 */
export async function refreshOpened(): Promise<void> {
  const s = service.configured() ? service.student() : null;
  if (!s) { if (usePortalStore.getState().opened.length) usePortalStore.setState({ opened: [] }); return; }
  const t = Date.now();
  if (t - openedAt < 5_000) return;
  openedAt = t;
  const r = await readOpened(s.studentId, service.opened ?? realOpenedDeps);
  const cur = usePortalStore.getState().opened;
  // 減らさない（読めなかった 回でも 覚えは のこす）。足りない ものが あれば 入れる
  const next = [...new Set([...cur, ...r.towns])];
  if (next.length !== cur.length) usePortalStore.setState({ opened: next });
}

/** 「この区画は ひらいた」を サーバの 一覧に 足す（月の ちずが 4つの 条件で ひらいたと 分かったとき）。名乗っていなければ 何もしない */
export async function markOpenedRegions(keys: readonly string[]): Promise<void> {
  const s = service.configured() ? service.student() : null;
  if (!s) return;
  await markOpened(s.studentId, keys, service.opened ?? realOpenedDeps);
}

const newEventId = () => `catwars-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const gate = createSortieGate({
  configured: () => service.configured(),
  studentId: () => service.student()?.studentId ?? null,
  spend: (...a) => service.spend(...a),
  // サーバに ことわられた あと：モードを 覚えを 無視して 読む（ただし 5秒に 1回まで。つながらないとき 連打しても 2本 ずつ 出さない）
  fetchModes: (id) => service.fetchModes(id, forceModesGate.try() ? { force: true } : undefined),
  newEventId,
  unitScope: () => ensureScope(),
  demo: () => isDemo(),
  // おためし・体験：端末のスタミナ（くんれんじょうで たまる。通信 0件。portal/trialStamina.ts）
  local: {
    status: () => trialStaminaStatus((app) => training.masteredSkills(app)),
    spend: (town, cost) => spendLocalStamina(town, cost),
  },
});

/** 出撃の関門を通す。通ったら スタミナを読みなおす（スタミナだけ）。ことわられて モードが分かったら 覚えておく */
export async function startSortie(formation: readonly string[], opts?: { units?: readonly string[]; mode?: CatwarsModeKey }): Promise<GateResult> {
  const { status, modes } = usePortalStore.getState();
  const r = await gate.startBattle({ formation, units: opts?.units, mode: opts?.mode, status, modes });
  if (r.ok && r.spent) {
    usePortalStore.setState((st) => ({ status: st.status ? { ...st.status, stamina: r.stamina } : st.status }));
    void refreshAfterSpend();
  }
  if (r.ok === false && r.modes) usePortalStore.setState({ modes: r.modes });
  if (r.ok === false && r.kind === 'stamina') void refreshAfterSpend();
  return r;
}

/** 名乗っている子の 出撃が いま閉じているか（閉じていれば その文）。mode＝1つずつの鍵 cw_*（なければ 全体だけ。portal/modes.ts） */
export function sortieLock(modes: SanmonModes | null, mode?: CatwarsModeKey | null): string | null {
  return modeLock(modes, mode);
}
export const sortieOpen = (modes: SanmonModes | null): boolean => isModeOpen(modes, CATWARS_MODE_KEY);
/** 遊んでいる とちゅうで閉じたときの文（名乗っている子だけ。開いていれば null）。mode＝いま 遊んでいる画面の鍵 */
export function playingLock(modes: SanmonModes | null, mode?: CatwarsModeKey | null): string | null {
  return usePortalStore.getState().student ? closedWhilePlayingMessage(modes, mode) : null;
}

/** 閉じた入口を押した：平日モード（授業の時間）で閉じているときだけ その鍵を サーバに残す（SANMON の reportLock と同じ。間引きは サーバが 3分に1回） */
export function reportSortieLock(mode?: CatwarsModeKey | null): void {
  const { student, modes } = usePortalStore.getState();
  const key = student ? lockHitKey(modes, mode) : null;
  if (student && key) void service.reportLockHit(student.studentId, key).catch(() => { /* noop */ });
}

/** 戦闘が おわった（勝ち・負け・とちゅうで もどった）：記録を まとめて送る・セーブを しまう（セーブは 前に 送ってから 30秒あけて。あいていなければ 60秒ごとの ときに） */
export function afterBattle(): void {
  syncAnswersSoon();
  setTimeout(() => { void saveSync.pushSave(); }, 1000);
}

/** サーバの セーブを見て、新しければ 取りこんで 読みなおす。新しくなければ この端末の セーブを送る */
async function pullThenPush(): Promise<void> {
  if (await saveSync.pullSaveIfNewer()) { window.location.reload(); return; }
  void saveSync.pushSave();
}

/**
 * モードの 定期読みなおしの 次までの 間（ばらつきつき）。
 * - ふだん：2分（±20%）／読めなくて 覚えで 動いているとき：4分 → 5分（のばす）
 * - **読めなくて 閉じているとき（`_unavailable`）：5秒 → 10秒 … 最大2分**（つながったら すぐ 開けるため。自動で やりなおす）
 */
export function nextModesDelay(fails: number, unavailable: boolean): number {
  if (fails <= 0) return jitter(NET.modesPoll);
  if (unavailable) return backoffDelay(fails - 1, NET.closedRetryBase, NET.closedRetryCap);
  return backoffDelay(fails, NET.modesPoll, NET.modesPollCap);
}

let started = false;
/** アプリの いちばん上で1回だけ呼ぶ（CatWars.tsx） */
export function usePortalLifecycle(): void {
  useEffect(() => {
    if (started) return;
    started = true;
    let stop = false;
    // デモモード：はじめて入ったときだけ 💠・ネコのレベルを入れる（デモのセーブにだけ）・かけら 8
    seedDemoOnce();
    applyDemoShards();
    // モードの 定期読みなおし（自分で 次を 決める。読めなかったら 間を のばす・閉じているときは 早めに やりなおす）
    let modesTimer: ReturnType<typeof setTimeout> | null = null;
    const armModes = () => {
      if (modesTimer) clearTimeout(modesTimer);
      if (stop) return;
      modesTimer = setTimeout(async () => {
        modesTimer = null;
        if (!document.hidden) await readModes();
        armModes();
      }, nextModesDelay(modesFails, !!usePortalStore.getState().modes?._unavailable));
    };
    void refreshPortal().finally(armModes);
    // 記録とセーブ（CW-5b。名乗っているときだけ動く。SANMON の App.tsx と同じ間のあけ方）
    void pullThenPush();
    syncAnswersSoon();
    const unsub = subscribeStudent(() => {
      // 名乗りが かわった：間かくを ぜんぶ リセットして かならず 読む
      resetNetGates(); saveSync.reset(); resetAnswerSync();
      void refreshPortal().finally(armModes); void pullThenPush(); syncAnswersSoon();
    });
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); void syncAnswersNow(); void saveSync.pushSave({ force: true }); return; }
      // 60秒 いじょう はなれていたときだけ 読みなおす（すぐ もどったときは 読まない）
      const away = hiddenAt ? Date.now() - hiddenAt : Infinity;
      hiddenAt = 0;
      if (away < NET.visibleMinAway) return;
      void refreshSoft().finally(armModes);
      void saveSync.pullSaveIfNewer().then((pulled) => { if (pulled) window.location.reload(); });
    };
    document.addEventListener('visibilitychange', onVis);
    // セーブの 定期送り：60秒ごと（±20%）。成功してから 30秒は あける・失敗は 15秒 → … 最大10分（saveSync.ts）。中身が同じなら 送らない
    let saveIv: ReturnType<typeof setTimeout> | null = null;
    const armSave = () => {
      if (stop) return;
      saveIv = setTimeout(() => { void saveSync.pushSave(); armSave(); }, jitter(NET.saveIntervalEvery));
    };
    armSave();
    // 問題を解いたら 10秒あとに セーブを送る（そのあいだに解いたら まちなおす）
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubStudy = useStudyStore.subscribe(() => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = null; void saveSync.pushSave(); }, NET.saveAfterSolve);
    });
    return () => {
      started = false; stop = true; unsub(); unsubStudy(); document.removeEventListener('visibilitychange', onVis);
      if (modesTimer) clearTimeout(modesTimer);
      if (saveIv) clearTimeout(saveIv);
      if (saveTimer) clearTimeout(saveTimer);
    };
  }, []);
}

export const usePortal = usePortalStore;

// 開発のときだけ：画面の確かめ（Playwright）で サーバを差しかえる。本番のビルドには入らない。
//   window.__cwPortalMock({ student, status, modes, spend: 'ok' | 'short' | 'offline' | 'closed' })
//   window.__cwPortalSetModes(modes) … 2分ごとの読みなおしで モードが変わった ことにする（とちゅうで閉じる の確かめ）
//   記録とセーブ（answerSync／saveSync）は kit の名乗り（getStudent）を見るので、差しかえても 本番のサーバには 何も送らない
if (import.meta.env?.DEV && typeof window !== 'undefined') {
  (window as unknown as { __cwPortalMock?: (o: {
    student?: StudentIdentity; status?: SanmonStatus; modes?: SanmonModes; spend?: 'ok' | 'short' | 'offline' | 'closed';
    closedApps?: string[]; trial?: boolean; trialApps?: string[];
  }) => Promise<void> }).__cwPortalMock = async (o) => {
    const student = o.student ?? { studentId: 'dev-student', joinCode: 'DEV', number: 1 };
    let status: SanmonStatus = o.status ?? { stamina: 0, towns: {}, earnedToday: 0, apps: {} };
    let modes: SanmonModes = o.modes ?? { catwars: true };
    (window as unknown as { __cwPortalSetModes?: (m: SanmonModes) => void }).__cwPortalSetModes = (m) => {
      modes = m;
      usePortalStore.setState({ modes: m });
    };
    service = {
      configured: () => true,
      student: () => student,
      fetchStatus: async () => ({ ok: true, status }),
      fetchModes: async () => ({ ok: true, modes }),
      spend: async (_id, _ev, amount) => {
        if (o.spend === 'offline' || o.spend === 'closed') return { ok: false, stamina: null, message: 'x' };
        if (o.spend === 'short') return { ok: false, stamina: status.stamina };
        status = { ...status, stamina: Math.max(0, status.stamina - amount) };
        return { ok: true, stamina: status.stamina };
      },
      reportLockHit: async (_id, key) => { console.info(`[mock] reportLockHit ${key}`); },
      opened: { load: async () => null, mark: async () => false, onDevice: () => [] },
      // 出題の範囲（開発の確かめ用）：closed に アプリの id を 渡すと その単元が 閉じる。trial に 渡すと 体験版の 一覧
      scopeDeps: () => ({
        configured: () => true,
        isDemo: () => false,
        studentId: () => (o.trial ? null : student.studentId),
        fetchClosed: async () => ({ closed: o.closedApps ? new Set(o.closedApps) : new Set<string>(), retryInMs: 0 }),
        fetchTrial: async () => o.trialApps ?? null,
      }),
    };
    await refreshPortal();
  };
}
