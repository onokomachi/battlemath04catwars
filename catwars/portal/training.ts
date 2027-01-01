/**
 * くんれんじょう（訓練場）の 記録・サーバとの やりとり（2026-12-10）。数え方は training/core.ts、画面は components/training/。
 * SANMON の services/dojo.ts と同じしくみ（docs/REBUILD_SPEC.md §8・docs/PORTAL.md「くんれんじょう」）。
 *
 * - **名乗っている子（学級）**：解答画面が作った記録を、**単元アプリで解いたのと同じ記録**として送る。
 *   kit の `createSyncedStorage({ appId: その単元アプリ })` に 端末の記録（logs・mastery・review）を書くと、kit が
 *   learning_event（1問ごと）と skill_state（到達状況）を その単元アプリの app_id で送る。サーバから見ると「その子の もう1台の端末」。
 *   PRISM・SOL・町の解放・スタミナの数え方は 単元アプリで解いたときと 同じになる。
 *   **戦闘の問題（app_id `catwars`・portal/answerSync.ts）とは 別の道**。ここから `catwars` では 送らない。
 * - **おためし・体験版・つないでいないビルド（端末だけモード）**：端末の localStorage にだけ のこす。
 *   kit の createSyncedStorage・flushEvents・サーバの関数（my_skill_state・sanmon_dojo_today）は **一切 呼ばない**（通信 0件）。
 *   スタミナは 端末の中だけで 数える（2026-12-15。portal/trialStamina.ts・training/staminaCore.ts。出撃で へる・ここで たまる）。
 * - **デモは 使えない**（記録もセーブも 送らない きまりなので）。
 * - 1日の上限などの スタミナの数は サーバが決める（ここでは 数えない）。「きょう あと いくつ」は サーバの `sanmon_dojo_today` から。
 * - 端末の記録の鍵は `cw_train_<名乗りの id か local>_<単元アプリ>`（`TRAINING_KEY_PREFIX`）。名乗りごとに 分けて、
 *   ほかの子の熟達を その子の記録として 送らないようにする。学級／おためし の セーブの入れかえの対象（portal/saveProfile.ts）。
 *   サーバに送る セーブ（saveBundle）には 入れない（記録は 単元アプリの app_id で 別に 送るため）。
 *
 * サーバとのやりとりは deps で差しかえられる（scripts/trainingTest.ts）。
 */
import { createSyncedStorage, fetchMyProgress, flushPendingSync, getStudent, isTrial, type MySkillRow, type StateStorage } from 'learning-app-kit/sync';
import { PORTAL, isPortalConfigured } from './config';
import { isDemo } from './demoMode';
import { TRAINING_KEY_PREFIX, TRAINING_LEARNED_KEY } from './saveKeys';
import { noteLocalRecord } from './townLedger';
import { noteLocalStamina } from './trialStamina';
import {
  applyRecord, emptyState, masteryStreak, todayCorrectCount, dueItems, TEST_ITEM_SUFFIX, MASTERY_STREAK,
  LOGS_CAP_CLASS, LOGS_CAP_LOCAL,
  type TrainingItem, type TrainingRecord, type TrainingState, type TrainingToday,
} from '../training/core';
import type { KV } from './saveProfile';

export type TrainingMode = 'class' | 'local' | 'demo';

export interface TrainingDeps {
  configured: () => boolean;
  /** 名乗っている子の id（おためし・体験版は null） */
  studentId: () => string | null;
  isDemo: () => boolean;
  /** 体験版のタブか（体験版は 名乗りが あっても 送らない） */
  isTrial: () => boolean;
  /** 端末の localStorage（試験で差しかえる） */
  store: () => KV | null;
  /** kit の createSyncedStorage（単元アプリの app_id で 送る。試験で差しかえる） */
  makeStorage: (app: string) => StateStorage;
  /** サーバの sanmon_dojo_today（きょうの 項目ごとの 分と 熟達した項目）。読めなければ null */
  fetchToday: (studentId: string) => Promise<TrainingToday | null>;
  /** サーバの my_skill_state（ほかの端末＝単元アプリでの 記録）。読めなければ null */
  fetchRows: (studentId: string) => Promise<MySkillRow[] | null>;
  uuid: () => string;
  now: () => number;
}

const ls = (): KV | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

async function realFetchToday(studentId: string): Promise<TrainingToday | null> {
  if (!PORTAL.supabaseUrl || !PORTAL.supabaseKey) return null;
  await flushPendingSync();   // 記録は 約30秒で まとめて送る。いま解いた分も 数えてもらってから 読む（無ければ 通信 0件）
  try {
    const res = await fetch(`${PORTAL.supabaseUrl}/rest/v1/rpc/sanmon_dojo_today`, {
      method: 'POST',
      headers: { apikey: PORTAL.supabaseKey, Authorization: `Bearer ${PORTAL.supabaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_student_id: studentId }),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { earned?: Record<string, number>; mastered?: string[]; cap?: number };
    return { earned: j.earned ?? {}, mastered: new Set(j.mastered ?? []), cap: typeof j.cap === 'number' ? j.cap : undefined };
  } catch {
    return null;
  }
}

const realDeps: TrainingDeps = {
  configured: () => isPortalConfigured,
  studentId: () => getStudent()?.studentId ?? null,
  isDemo: () => isDemo(),
  isTrial: () => isTrial(),
  store: ls,
  makeStorage: (app) => createSyncedStorage({ appId: app, keysByApp: true, supabaseUrl: PORTAL.supabaseUrl, supabaseKey: PORTAL.supabaseKey }),
  fetchToday: realFetchToday,
  fetchRows: async (id) => { const r = await fetchMyProgress(PORTAL, id); return r.ok ? r.rows : null; },
  uuid: () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
  now: () => Date.now(),
};

export function createTraining(deps: TrainingDeps) {
  /** サーバの記録（ほかの端末での つづけて正解・ふくしゅうの予定）。はじめて 解く項目は ここから つづける */
  const seeds = new Map<string, MySkillRow>();
  const storages = new Map<string, StateStorage>();

  /** いまの モード：class＝名乗っている（単元アプリの app_id で 送る）／local＝端末だけ／demo＝使えない */
  function mode(): TrainingMode {
    if (deps.configured() && deps.studentId() && !deps.isTrial()) return 'class';
    if (deps.isDemo()) return 'demo';
    return 'local';
  }
  const available = (): boolean => mode() !== 'demo';

  const sid = (): string | null => (mode() === 'class' ? deps.studentId() : null);
  const stateKey = (app: string): string => `${TRAINING_KEY_PREFIX}${sid() ?? 'local'}_${app}`;

  function storageOf(app: string): StateStorage {
    const k = `${sid()}|${app}`;
    let s = storages.get(k);
    if (!s) { s = deps.makeStorage(app); storages.set(k, s); }
    return s;
  }

  function readRaw(app: string): string | null {
    try {
      if (mode() === 'class') {
        const v = storageOf(app).getItem(stateKey(app));
        return typeof v === 'string' ? v : null;
      }
      return deps.store()?.getItem(stateKey(app)) ?? null;
    } catch { return null; }
  }

  /** この単元アプリの 端末の記録 */
  function readState(app: string): TrainingState {
    try {
      const st = (JSON.parse(readRaw(app) ?? '') as { state?: TrainingState }).state;
      if (st) return { logs: st.logs ?? [], mastery: st.mastery ?? {}, review: st.review ?? {} };
    } catch { /* はじめて */ }
    return emptyState();
  }

  function writeState(app: string, st: TrainingState): void {
    // zustand の persist と同じ形（kit の parseSyncable が state を読む）
    const raw = JSON.stringify({ state: st, version: 0 });
    if (mode() === 'class') { void storageOf(app).setItem(stateKey(app), raw); return; }
    try { deps.store()?.setItem(stateKey(app), raw); } catch { /* 容量いっぱい など。記録が のこらないだけで 学習は続ける */ }
  }

  /** 解いたときに 実際に付いた 記録の名前（項目の key → 名前）。見こみに無い名前でも「きょう あと いくつ」を正しく出す */
  function learned(): Record<string, string[]> {
    try { return JSON.parse(deps.store()?.getItem(TRAINING_LEARNED_KEY) ?? '{}') as Record<string, string[]>; } catch { return {}; }
  }
  function learn(itemKey: string, skill: string): void {
    const all = learned();
    const cur = all[itemKey] ?? [];
    if (cur.includes(skill)) return;
    all[itemKey] = [...cur, skill];
    try { deps.store()?.setItem(TRAINING_LEARNED_KEY, JSON.stringify(all)); } catch { /* noop */ }
  }

  return {
    mode, available, learned,

    /**
     * 解答画面が作った記録を 受け取る（apps/_shims/progressStore の setDojoSink から）。
     * class：単元アプリの app_id で 送る（kit が まとめて・少し 待って）／local：端末にだけ。
     * 戻り値：記録を 受けた か（デモは 受けない）。
     */
    record(app: string, itemKey: string, rec: TrainingRecord): boolean {
      if (!available()) return false;
      // 本番テストの記録（項目の名前が TEST_ITEM_SUFFIX で終わる）は「練習の項目」に 混ぜない
      if (!itemKey.endsWith(TEST_ITEM_SUFFIX)) learn(itemKey, rec.skillId);
      const cap = mode() === 'class' ? LOGS_CAP_CLASS : LOGS_CAP_LOCAL;
      const before = readState(app);
      const wasMastered = (before.mastery[rec.skillId]?.perfectStreak ?? 0) >= MASTERY_STREAK;
      writeState(app, applyRecord(app, before, rec, { id: deps.uuid(), ts: deps.now(), cap }, seeds));
      // おためし・体験：区画の 4つの 条件の 台帳（本番テストの 8わりの 日・練習した 日）に 足す。通信 0件。学級は サーバが 数える
      if (mode() === 'local') {
        noteLocalRecord(app, { moduleId: rec.moduleId, skillId: rec.skillId, abandoned: rec.abandoned, detail: rec.detail }, deps.now(), deps.store());
        // おためし・体験：端末のスタミナ（れんしゅう・ふくしゅうの ノーミスの正解だけ。本番テストの記録は たまらない）。通信 0件
        if (!itemKey.endsWith(TEST_ITEM_SUFFIX)) noteLocalStamina(app, rec, wasMastered, deps.now(), deps.store());
      }
      return true;
    },

    stateOf: readState,
    /** この単元アプリで 熟達した 記録の名前（端末の記録。5もん れんぞく ノーミスに 届いたもの）。おためし・体験の 区画の 条件に 使う */
    masteredSkills: (app: string): string[] => Object.entries(readState(app).mastery).filter(([, m]) => (m.perfectStreak ?? 0) >= MASTERY_STREAK).map(([k]) => k),
    masteryStreak: (app: string, skillId: string): number => masteryStreak(readState(app), skillId, seeds.get(`${app}|${skillId}`)),
    todayCount: (app: string, skillId: string): number => todayCorrectCount(readState(app), skillId, new Date(deps.now())),
    dueItems: (items: readonly TrainingItem[], rows: readonly MySkillRow[]): TrainingItem[] => dueItems(items, rows, readState, deps.now()),

    /** サーバの きょうの分（local は 通信しない＝null）。読めなければ null */
    async fetchToday(): Promise<TrainingToday | null> {
      const id = sid();
      return id ? deps.fetchToday(id) : null;
    },
    /** サーバの じぶんの記録（local は 通信しない＝空）。読めなければ null */
    async fetchRows(): Promise<MySkillRow[] | null> {
      const id = sid();
      return id ? deps.fetchRows(id) : [];
    },
    setSeeds(rows: readonly MySkillRow[]): void { for (const r of rows) seeds.set(`${r.app_id}|${r.skill_id}`, r); },
    /** 試験用 */
    _seeds: seeds,
  };
}

export type Training = ReturnType<typeof createTraining>;
export const training: Training = createTraining(realDeps);
