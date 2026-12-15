/**
 * おためし・体験（学級コードなし）の「端末のスタミナ」の 保存（2026-12-15）。数え方は training/staminaCore.ts（純粋）。
 *  ・たまる：portal/training.ts の record が 'local' のとき、れんしゅう・ふくしゅうの ノーミスの正解で noteLocalStamina を 呼ぶ。
 *  ・へる：出撃の関門（portal/gate.ts の deps.local）。
 *  ・保存は localStorage `cw_train_stamina_v1`（学級／おためし の入れかえの 対象。サーバに送らない・セーブに入れない）。**通信は しない**。
 *  ・デモは 使わない（呼ぶ側＝gate が 見る）。
 * 画面は useTrialStamina()（PortalCard の SortieStamina が 数を出す）。
 */
import { create } from 'zustand';
import { jstDay } from 'learning-app-kit/sync';
import { SANMON_UNITS, type SanmonStatus } from 'learning-app-kit/sanmon';
import { TRIAL_STAMINA_KEY } from './saveKeys';
import { earnTrialStamina, parseTrialStamina, spendTrialStamina, trialStatus, type TrialStamina } from '../training/staminaCore';
import { townsOfSkill } from '../training/core';
import type { KV } from './saveProfile';

const ls = (): KV | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

export { TRIAL_STAMINA_KEY };

/** 画面を 読みなおす 合図（保存が かわるたび +1） */
export const useTrialStaminaRev = create<{ rev: number }>(() => ({ rev: 0 }));
const bump = (): void => useTrialStaminaRev.setState((s) => ({ rev: s.rev + 1 }));

export function readTrialStamina(now: number = Date.now(), store: KV | null = ls()): TrialStamina {
  try { return parseTrialStamina(store?.getItem(TRIAL_STAMINA_KEY), jstDay(now)); } catch { return parseTrialStamina(null, jstDay(now)); }
}
function write(l: TrialStamina, store: KV | null): boolean {
  try { store?.setItem(TRIAL_STAMINA_KEY, JSON.stringify(l)); bump(); return true; } catch { return false; /* 容量いっぱい など：学習は つづける */ }
}

/** 記録 1つぶんの ほしい ところ（portal/training の TrainingRecord の うち） */
export interface StaminaRec { moduleId: string; skillId: string; correct: boolean; mistakes?: number; abandoned?: boolean }

/** たまる 町（その記録を 解いた 単元アプリの 町。町が 2つ ある ときは スタミナが 少ない ほう） */
export function townForRecord(app: string, rec: Pick<StaminaRec, 'moduleId' | 'skillId'>, l: TrialStamina): string | null {
  const towns = townsOfSkill(app, rec.skillId, rec.moduleId);
  if (towns.length === 0) return null;
  return [...towns].sort((a, b) => (l.towns[a] ?? 0) - (l.towns[b] ?? 0))[0];
}

/**
 * くんれんじょうで 1問 解いた（おためし・体験の ときだけ 呼ぶ）。たまった数を 返す。
 * 本番テスト・ボス戦・とちゅうで やめた・まちがえた 記録は たまらない。wasMastered＝解く前に その項目は 熟達（5れんぞく）ずみ
 */
export function noteLocalStamina(app: string, rec: StaminaRec, wasMastered: boolean, now: number = Date.now(), store: KV | null = ls()): number {
  if (rec.abandoned || !rec.correct || (rec.mistakes ?? 0) > 0) return 0;
  if (rec.moduleId === 'mock-test' || rec.moduleId === 'boss-battle') return 0;
  try {
    const l = readTrialStamina(now, store);
    const town = townForRecord(app, rec, l);
    if (!town) return 0;
    const gain = earnTrialStamina(l, { item: `${app}|${rec.skillId}`, town, wasMastered }, jstDay(now));
    if (gain > 0) write(l, store);
    return gain;
  } catch { return 0; }
}

/** 出撃の関門・画面に わたす 形（端末の 熟達は masteredOf＝training.masteredSkills） */
export function trialStaminaStatus(masteredOf: (app: string) => string[], now: number = Date.now(), store: KV | null = ls()): Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> {
  const l = readTrialStamina(now, store);
  return trialStatus(l, masteredOf, SANMON_UNITS.map((u) => u.appId).filter((a): a is string => !!a));
}

/** 出撃で スタミナを 使う（たりなければ 使わず false）。日が かわっていれば きょうに そろえて 保存する */
export function spendLocalStamina(town: string | null, cost: number, now: number = Date.now(), store: KV | null = ls()): boolean {
  const l = readTrialStamina(now, store);
  if (!spendTrialStamina(l, town, cost)) return false;
  return write(l, store);
}
