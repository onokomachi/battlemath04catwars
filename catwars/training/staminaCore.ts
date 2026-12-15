/**
 * catwars/training/staminaCore.ts — おためし・体験（学級コードなし）の「端末のスタミナ」の数え方（純粋。保存・通信・画面は 読まない）。2026-12-15。
 *
 * 名乗っている子の スタミナは サーバが 数える（sanmon_status。SANMON と 共通）。おためし・体験は 同じ きまりを **端末の中だけ** で 数える：
 *  ・たまり方は kit の `sanmonTrialEarn`（SANMON の 体験・おためしと 同じ）：くんれんじょうの 正解 +1・1項目 1日 5まで・熟達した項目は 半分・町は 50まで。
 *    数は kit の `SANMON_TRIAL_RULES`。ここで 数を 書かない。日づけは 日本時間（kit の jstDay）。
 *  ・町のスタミナだけ（共通は 無い。SANMON の おためしと 同じ）。はじめは 0（くんれんじょうで ためる）。
 *  ・出撃1回の数は 名乗っている子と 同じ式（kit の sanmonBattleCost＝町の 達成度。達成度は 端末の 熟達の記録から）。
 *  ・本番テスト・ボス・実力の階段・戦闘の 問題は たまらない（くんれんじょうの れんしゅう・ふくしゅうの 正解だけ）。
 *  ・デモは 使わない（呼ぶ側が 見る）。通信は 0件。
 * 試験は scripts/trialStaminaTest.ts。
 */
import { SANMON_TRIAL_RULES as R, sanmonTrialEarn, type SanmonStatus } from 'learning-app-kit/sanmon';

export interface TrialStamina {
  v: 1;
  /** 「きょう」（日本時間 YYYY-MM-DD）。日が かわったら earned を 0 に もどす（町のスタミナは のこる） */
  day: string;
  /** 町の key → 町のスタミナ（0〜50。小数は 熟達した項目の 半分） */
  towns: Record<string, number>;
  /** きょう たまった数（`app|記録の名前` → 数） */
  earned: Record<string, number>;
}

export const emptyTrialStamina = (day: string): TrialStamina => ({ v: 1, day, towns: {}, earned: {} });

const isNumRecord = (x: unknown): x is Record<string, number> =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x as object).every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);

/** 日が かわっていたら 「きょう」を 0 に もどす（町のスタミナは そのまま）。変えたら true */
export function rollDay(l: TrialStamina, today: string): boolean {
  if (l.day === today) return false;
  l.day = today; l.earned = {};
  return true;
}

/** 保存された 文字から 読む。こわれていたら 空（0 から）。日が かわっていたら きょうに そろえる */
export function parseTrialStamina(raw: string | null | undefined, today: string): TrialStamina {
  try {
    const j = JSON.parse(raw ?? '') as Partial<TrialStamina>;
    if (j && j.v === 1 && typeof j.day === 'string' && isNumRecord(j.towns) && isNumRecord(j.earned)) {
      const l: TrialStamina = { v: 1, day: j.day, towns: { ...j.towns }, earned: { ...j.earned } };
      for (const k of Object.keys(l.towns)) l.towns[k] = Math.min(l.towns[k], R.townCap);
      rollDay(l, today);
      return l;
    }
  } catch { /* はじめて・こわれている */ }
  return emptyTrialStamina(today);
}

/**
 * くんれんじょうで 1問 正解したとき（ノーミスの正解だけを 呼ぶ）。l を 直接 書きかえる。増えた数を 返す。
 * item＝`app|記録の名前`／wasMastered＝その項目は 解く前に もう 熟達（5れんぞくノーミス）していたか／town＝たまる町の key
 */
export function earnTrialStamina(l: TrialStamina, a: { item: string; town: string; wasMastered: boolean }, today: string): number {
  rollDay(l, today);
  const e = sanmonTrialEarn({ earnedToday: l.earned[a.item] ?? 0, mastered: a.wasMastered, stamina: l.towns[a.town] ?? 0 });
  if (e.gain <= 0) return 0;
  l.earned[a.item] = e.earnedToday;
  l.towns[a.town] = e.stamina;
  return e.gain;
}

/** 出撃の関門・画面に 渡す 形（kit の SanmonStatus の うち 使う所。共通スタミナは 0）。apps は 端末の 熟達（町の達成度で 1回の数が きまる） */
export function trialStatus(l: TrialStamina, masteredOf: (app: string) => string[], appIds: readonly string[]): Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> & { earnedToday: number } {
  const apps: SanmonStatus['apps'] = {};
  for (const app of new Set(appIds)) apps[app] = { mastered: masteredOf(app), tests: {}, trial: 0, solo_days: 0 };
  return { stamina: 0, earnedToday: 0, towns: { ...l.towns }, apps };
}

/** 出撃で その町の スタミナを 使う（たりなければ 使わず false）。l を 直接 書きかえる */
export function spendTrialStamina(l: TrialStamina, town: string | null, cost: number): boolean {
  if (!town || cost <= 0) return false;
  const have = l.towns[town] ?? 0;
  if (have < cost) return false;
  l.towns[town] = have - cost;
  return true;
}
