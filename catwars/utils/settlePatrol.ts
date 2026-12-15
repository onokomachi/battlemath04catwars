/**
 * パトロールの 結果を 入れる（2026-12-15 段階5）。utils/settleLegend.ts の パトロール版。docs/REBUILD_SPEC.md §14。
 *
 * 勝ち負けが 決まった瞬間に 1回だけ（battleId で 二重を とめる）：
 *   まちがえずに 1問いじょう といて 勝ったとき、**きょう 1回だけ**（日本時間）💠 と 研究の 数 +1（その単元の 研究が ひらいていれば）。
 * 章の記録・区画の 勝ち・救出・遠征の星には さわらない。サーバには 何も 送らない（セーブに 入るだけ）。
 */
import { usePlayerStore } from '../store/usePlayerStore';
import { usePatrolStore } from '../store/usePatrolStore';
import { useResearchStore } from '../store/useResearchStore';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { PATROL_CREDITS, researchUnitFor, rewardedToday, settleDay } from '../patrol/core';
import { countedToday, isComplete, researchDay, researchOpen } from '../research/core';

export interface PatrolSettlement {
  battleId: string;
  win: boolean;
  /** その戦いで まちがえずに といた数 */
  perfect: number;
  /** まちがえずに とけた 問題の 単元（といた 順） */
  perfectUnits: readonly string[];
  now?: number;
}

/** 画面に出す 💠（もらえるか）。BattleScene の 結果画面が 先に 使う */
export function patrolLootFor(win: boolean, perfect: number, now = Date.now()): number {
  if (!win || perfect <= 0) return 0;
  return rewardedToday(usePatrolStore.getState(), researchDay(now)) ? 0 : PATROL_CREDITS;
}

/** 入れたら true（同じ battleId の2回目は false） */
export function settlePatrol(r: PatrolSettlement): boolean {
  const st = usePatrolStore.getState();
  if (st.last?.battleId === r.battleId) return false;
  const now = r.now ?? Date.now();
  const today = researchDay(now);
  const res = settleDay({ l: st.l, n: st.n }, today, r.win, r.perfect);
  let research: string | null = null;
  if (res.reward) {
    usePatrolStore.setState({ l: res.save.l, n: res.save.n });
    usePlayerStore.getState().addResources(PATROL_CREDITS);
    const rs = useResearchStore.getState();
    const flags = useTerritoryStore.getState().flags;
    const key = researchUnitFor(r.perfectUnits, (u) => researchOpen(flags, u) && !isComplete({ r: rs.r }, u) && !countedToday({ r: rs.r }, u, today));
    if (key) { rs.notePerfect(key, now); research = key; }
  }
  usePatrolStore.setState({ last: { battleId: r.battleId, rewarded: res.reward, credits: res.reward ? PATROL_CREDITS : 0, research } });
  return true;
}
