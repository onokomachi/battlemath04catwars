/**
 * 伝説の 撃退戦・試練の 結果を 入れる（2026-12-15 段階4）。utils/settleTerritory.ts の 伝説版。docs/REBUILD_SPEC.md §13。
 *
 * 勝ち負けが 決まった瞬間に 1回だけ（battleId で 二重を とめる）：
 *   - 撃退戦：**まちがえずに 1問いじょう といた 勝ちだけ** 数える（3回で 試練に 挑める）。💠 は 3回までの 勝ち（REPEL_CREDITS）。
 *   - 試練：はじめて 勝つと 仲間に なる・💠（JOIN_CREDITS）・出撃した 系統の XP（JOIN_XP）。
 * 章の記録・区画の 勝ち・救出（個体）・遠征の星には さわらない。サーバには 何も 送らない（セーブに 入るだけ。小さく）。
 */
import { usePlayerStore } from '../store/usePlayerStore';
import { useArmyStore } from '../store/useArmyStore';
import { useLegendStore } from '../store/useLegendStore';
import { JOIN_CREDITS, JOIN_XP, REPEL_CREDITS, REPEL_WINS, repelWins, stageOf, type LegendId } from '../legends/core';

export interface LegendSettlement {
  battleId: string;
  id: LegendId;
  trial: boolean;
  win: boolean;
  /** その戦いで まちがえずに といた数 */
  perfect: number;
  /** 出撃した 系統（XP を 入れる） */
  formation: readonly string[];
}

/** 画面に出す 💠（もらえるか）。BattleScene の 結果画面が 先に 使う */
export function legendLootFor(id: LegendId, trial: boolean, win: boolean, perfect: number): number {
  if (!win || perfect <= 0) return 0;
  const s = useLegendStore.getState();
  if (trial) return stageOf(s, id) === 2 ? JOIN_CREDITS : 0;
  return stageOf(s, id) === 1 && repelWins(s, id) < REPEL_WINS ? REPEL_CREDITS : 0;
}

/** 入れたら true（同じ battleId の2回目は false） */
export function settleLegend(r: LegendSettlement): boolean {
  const before = useLegendStore.getState();
  const loot = legendLootFor(r.id, r.trial, r.win, r.perfect);
  const res = before.settle({ battleId: r.battleId, id: r.id, trial: r.trial, win: r.win, perfect: r.perfect });
  if (res === null) return false;
  if (loot > 0 && (res.kind === 'joined' || (res.kind === 'repel' && res.counted))) usePlayerStore.getState().addResources(loot);
  if (res.kind === 'joined') {
    const army = useArmyStore.getState();
    for (const id of r.formation) army.addXp(id, JOIN_XP);
  }
  return true;
}
