/**
 * 出撃のスタミナ：どの町から使うか・1回いくつか（CW-5a・2026-11-16）。純粋な関数だけ（試験 scripts/portalTest.ts）。
 *
 * - スタミナは SANMON と共通（kit の SanmonStatus。数えるのはサーバの sanmon_status／sanmon_spend）。
 * - 出撃1回は SANMON の ぼうけんのバトル1回と同じ。サーバの sanmon_spend は reason に「@町」があると
 *   その町の達成度で 数を決めなおす（送った数は使わない）。画面に「1回 n」を出す数え方は kit の sanmonBattleCost
 *   （SANMON と同じもの。CW-5b で ここにあった写しを消した。達成度は kit の sanmonTownMastery）。
 * - 町（2026-12-16 先生が決めた「章の 戦いは どの町でも 使える」）：**その戦いで 出る 単元 ∩ 出題の範囲**（先生が閉じた単元・体験版に出していない単元は のぞく）のうち、
 *   その町で使えるスタミナ（町のスタミナ）が いちばん多い町。同じなら 1回の数が少ない町、それも同じなら 学習の順で先の町。
 *   区画の戦い・主＝その区画の単元 1つ／パトロール＝わすれかけの単元／伝説の戦い＝その伝説の区画／章・遠征・なかまの基地・対戦＝範囲の単元ぜんぶ。
 *   出撃メンバーの系統（FAMILY_UNITS）は 町えらびに 使わない（かけら・スキルの表示だけ）。
 */
import { SANMON_UNITS, staminaForTown, sanmonBattleCost, type SanmonStatus } from 'learning-app-kit/sanmon';
import { PACK_UNITS } from '../learn/gradePack';

/**
 * スタミナを使える町の key（学習の順・重なりなし）。
 * units＝この戦いで 出る 単元（無ければ ぜんぶ）。scope＝出題の範囲（開いている単元。null＝制限なし）。
 */
export function candidateTowns(units?: readonly string[] | null, scope?: readonly string[] | null): string[] {
  const all = PACK_UNITS.map((u) => u.key);
  const set = new Set<string>((units && units.length > 0 ? units : all).filter((k) => all.includes(k)));
  const open = scope ? [...set].filter((k) => scope.includes(k)) : [...set];
  const order = SANMON_UNITS.map((u) => u.key);
  return open.sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/** その出撃で スタミナを使う町（上の きまり） */
export function pickSortieTown(cands: readonly string[], status: Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> | null | undefined): string | null {
  let best: string | null = null;
  let bestTown = -1;
  let bestCost = Infinity;
  for (const k of cands) {
    const t = staminaForTown(status, k).town;
    const c = sanmonBattleCost(status, k);
    if (t > bestTown || (t === bestTown && c < bestCost)) { best = k; bestTown = t; bestCost = c; }
  }
  return best;
}

export const townNameOf = (key: string | null | undefined): string =>
  (key && SANMON_UNITS.find((u) => u.key === key)?.name) || '';

/** 出撃の前に出す スタミナのようす（町・共通・1回の数・あと何回） */
export interface SortieStamina {
  townKey: string | null;
  townName: string;
  town: number;
  common: number;
  cost: number;
  /** あと何回 出撃できるか（めやす） */
  times: number;
  enough: boolean;
  /** 使える町の数（2つ いじょう＝「どの 単元の スタミナでも」） */
  count: number;
}
export function sortieStamina(cands: readonly string[], status: Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> | null | undefined): SortieStamina {
  const townKey = pickSortieTown(cands, status);
  const s = staminaForTown(status, townKey);
  const cost = sanmonBattleCost(status, townKey);
  return { townKey, townName: townNameOf(townKey), town: s.town, common: s.common, cost, times: Math.floor(s.total / cost), enough: s.total >= cost, count: cands.length };
}

/** スタミナが たりないときの やさしい案内（責めない）。使える町が 1つなら その単元の名前を出す */
export function shortageMessage(st: Pick<SortieStamina, 'townName' | 'town' | 'common' | 'cost'> & { count?: number }): string {
  const where = st.townName && (st.count ?? 1) <= 1 ? `『${st.townName}』の 単元アプリ` : '単元アプリ';
  return `スタミナが あと すこし たりないよ（町 ${st.town}・共通 ${st.common}。出撃には ${st.cost}）。ホームの「くんれんじょう」か、${where}で れんしゅうすると たまるよ。たまったら また 出撃しよう！`;
}

/** 出撃の前に出す 町の 説明（どの町でも／この町だけ）。使える町が 無いときは null */
export function townRuleText(st: Pick<SortieStamina, 'townName' | 'count'>): string | null {
  if (st.count <= 0) return null;
  if (st.count === 1) return `『${st.townName}』の 町の スタミナを 使うよ`;
  return 'この 戦いは どの 単元の スタミナでも 出撃できるよ（いちばん 多い 町から 使う）';
}
