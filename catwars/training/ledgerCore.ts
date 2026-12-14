/**
 * catwars/training/ledgerCore.ts — おためし・体験（学級コードなし）の「区画の 4つの 条件」を 端末の 記録から 数える（純粋。保存・通信・画面は 読まない）。
 * ムシカードバトルの src/learning/ledgerCore.ts と 同じ 数え方（2026-12-14）。
 *
 * 名乗っている子は サーバが 単元アプリの 記録から 数える（sanmon_status。kit の sanmonUnits）。おためし・体験は 同じ 4つを **端末の 記録から** 数えて、
 * **kit の SanmonStatus の 形に して kit の sanmonUnits に 渡す**（判定の 式も 数も kit の もの。ここで 条件の 数を 作らない）：
 *   練習＝項目の 7わりを 熟達（5もん れんぞく ノーミス）／テスト＝本番テストで 8わり いじょうの 日が ちがう 日に 3日／階段＝実力の 階段を ひとりで はんぶんの 段まで／ねばり＝ひとりで 3日 いじょう 練習
 * 数えかたは サーバと そろえる（kit の sanmon の ことば）：テストの 日＝「ぜんぶ」で 8わり、または 同じ 日に「表」と「裏」の 両方で 8わり（同じ日に 何回 とっても 1日）。
 * この台帳は `cw_train_` で はじまる キーに 入れる（portal/saveProfile.ts で おためしの セーブに だけ 入る）。試験は scripts/territoryTest.ts。
 */
import { SANMON_RULES, type SanmonAppRecord, type SanmonStatus } from 'learning-app-kit/sanmon';

/** その日（日本時間 YYYY-MM-DD）の テストの 合格の しるし */
export interface TestDay { all?: boolean; omote?: boolean; ura?: boolean }
/** 1つの 単元アプリの 台帳 */
export interface AppLedger {
  /** 本番テストの 記録の skill_id（mock-test など）→ 日付 → 合格の しるし */
  tests: Record<string, Record<string, TestDay>>;
  /** 練習した 日（ひとりで。ねばり） */
  days: string[];
}
export interface TownLedger { v: 1; apps: Record<string, AppLedger> }

export const emptyLedger = (): TownLedger => ({ v: 1, apps: {} });
const LEDGER_DAYS_CAP = 400;

/** 保存された 文字を 台帳に（こわれていたら 空） */
export function parseLedger(raw: string | null | undefined): TownLedger {
  try {
    const j = JSON.parse(raw ?? '') as TownLedger;
    if (j && j.v === 1 && j.apps && typeof j.apps === 'object') return j;
  } catch { /* はじめて・こわれている */ }
  return emptyLedger();
}

/** 解答画面の 記録の うち ほしい ところ（record.ts の AnswerRecord と おなじ 名前） */
export interface LedgerRec { moduleId: string; skillId: string; abandoned?: boolean; detail?: unknown }

const ratioOf = (have: unknown, max: unknown): number => (typeof have === 'number' && typeof max === 'number' && max > 0 ? have / max : 0);

/**
 * 1つの 記録を 台帳に 足す（日付は 呼ぶ側が 日本時間で わたす）。変わったら true。
 *  ・ねばり：とちゅうで やめた 記録 以外が あった 日
 *  ・テスト：moduleId が 'mock-test' の 記録の detail（mode・total・totalMax・omoteScore・omoteMax・uraScore・uraMax。単元アプリの TestDetail）から 8わりの 日を 数える
 */
export function applyRecord(l: TownLedger, app: string, rec: LedgerRec, day: string): boolean {
  if (rec.abandoned) return false;
  const a = (l.apps[app] ??= { tests: {}, days: [] });
  let changed = false;
  if (!a.days.includes(day)) { a.days.push(day); a.days.sort(); if (a.days.length > LEDGER_DAYS_CAP) a.days.splice(0, a.days.length - LEDGER_DAYS_CAP); changed = true; }
  if (rec.moduleId === 'mock-test' && rec.detail && typeof rec.detail === 'object') {
    const d = rec.detail as { mode?: string; total?: number; totalMax?: number; omoteScore?: number; omoteMax?: number; uraScore?: number; uraMax?: number };
    const pass = SANMON_RULES.testRatio;
    const t = ((a.tests[rec.skillId] ??= {})[day] ??= {});
    const before = JSON.stringify(t);
    if (d.mode === 'ぜんぶ' && ratioOf(d.total, d.totalMax) >= pass - 1e-9) t.all = true;
    else if (d.mode === '表' && ratioOf(d.omoteScore ?? d.total, d.omoteMax ?? d.totalMax) >= pass - 1e-9) t.omote = true;
    else if (d.mode === '裏' && ratioOf(d.uraScore ?? d.total, d.uraMax ?? d.totalMax) >= pass - 1e-9) t.ura = true;
    if (JSON.stringify(t) !== before) changed = true;
    else if (!t.all && !t.omote && !t.ura) delete a.tests[rec.skillId][day];
  }
  return changed;
}

/** テストの 合格の 日の 数（ちがう 日） */
export function testDaysOf(tests: Record<string, TestDay> | undefined): number {
  return Object.values(tests ?? {}).filter((t) => t.all || (t.omote && t.ura)).length;
}

/** 台帳から 実力の 階段の 割合を 読む ための 材料（端末の 階段の 記録。kit の TrialRecord の うち 使う 所） */
export interface TrialLite { mode: string; floor: number; floors: number; soloComplete: boolean }
/** 極限で ひとりで 登った いちばん 高い 段の 割合（0〜1） */
export const trialRatioOf = (rows: readonly TrialLite[]): number =>
  rows.reduce((m, r) => (r.mode === '極限' && r.soloComplete && r.floors > 0 ? Math.max(m, Math.min(1, r.floor / r.floors)) : m), 0);

/**
 * 端末の 材料 → kit の SanmonStatus（これを kit の sanmonUnits に わたす）。
 * apps：単元アプリの app_id の 一覧／masteredOf：その アプリで 熟達した 記録の 名前／trialOf：階段の 割合
 */
export function statusFromLedger(l: TownLedger, appIds: readonly string[], masteredOf: (app: string) => string[], trialOf: (app: string) => number): SanmonStatus {
  const apps: Record<string, SanmonAppRecord> = {};
  for (const app of new Set(appIds)) {
    const a = l.apps[app];
    const tests: Record<string, number> = {};
    for (const [sk, days] of Object.entries(a?.tests ?? {})) tests[sk] = testDaysOf(days);
    apps[app] = { mastered: masteredOf(app), tests, trial: trialOf(app), solo_days: a?.days.length ?? 0 };
  }
  return { stamina: 0, earnedToday: 0, apps };
}
