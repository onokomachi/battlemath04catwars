/**
 * 区画の 戦い・主の 結果を入れる（2026-12-14）。utils/settleExpedition.ts の 区画版。docs/REBUILD_SPEC.md §10。
 *
 * 勝ち負けが決まった瞬間に1回だけ（battleId で 二重を とめる）：
 *   - 区画の 戦い：**1問いじょう まちがえずに といた 勝ちだけ** 区画の 勝ちに 数える（3回で 主に 挑める）。💠 は その区画の はじめの 3回だけ（REGION_WIN_CREDITS）。
 *   - 主の 戦い：**はじめて 勝ったときだけ** 制圧の 旗・💠（BOSS_FIRST_CREDITS）・出撃した 系統の XP（BOSS_FIRST_XP）。2回目からは 何も ふえない（戦いは なんどでも できる）。
 * 救出（段階2。individuals/）：勝って まちがえずに 1問いじょう といた 戦い（主も）で 抽選。
 * 章の記録（クリア・★・連敗＝サポートモード）・遠征の星には さわらない。サーバには 何も 送らない（セーブに 入るだけ。小さく）。
 */
import { usePlayerStore } from '../store/usePlayerStore';
import { useArmyStore } from '../store/useArmyStore';
import { useTerritoryStore } from '../store/useTerritoryStore';
import { useIndividualStore } from '../store/useIndividualStore';
import { BOSS_FIRST_CREDITS, BOSS_FIRST_XP, REGION_WIN_CREDITS, bossReady, hasFlag, winsOf } from '../territory/core';

export interface TerritorySettlement {
  battleId: string;
  key: string;
  boss: boolean;
  win: boolean;
  /** その戦いで まちがえずに といた数 */
  perfect: number;
  /** 出撃した 系統（XP を 入れる） */
  formation: readonly string[];
}

/** 画面に出す 💠（もらえるか）。BattleScene の 結果画面が 先に 使う */
export function territoryLootFor(key: string, boss: boolean, win: boolean, perfect: number): number {
  if (!win || perfect <= 0) return 0;
  const s = useTerritoryStore.getState();
  if (boss) return hasFlag(s, key) ? 0 : BOSS_FIRST_CREDITS;
  return winsOf(s, key) < 3 ? REGION_WIN_CREDITS : 0;
}

/** 入れたら true（同じ battleId の2回目は false） */
export function settleTerritory(r: TerritorySettlement): boolean {
  const st = useTerritoryStore.getState();
  if (r.boss) {
    // 主に 挑めるのは 3回 勝ったあと（画面でも 止める。ここでも 旗は 条件を 見る）
    if (!bossReady(st, r.key) && !hasFlag(st, r.key)) { useTerritoryStore.setState({ settledBattleId: r.battleId }); return true; }
    const res = st.settleBoss({ battleId: r.battleId, key: r.key, win: r.win, perfect: r.perfect });
    if (res === null) return false;
    // 救出（段階2）：主の 戦いも。勝って まちがえずに 1問いじょう といたときだけ 抽選（同じ battleId の 2回目は 入らない）
    if (r.win && r.perfect > 0) useIndividualStore.getState().rescue({ battleId: r.battleId, regionKey: r.key });
    if (res.first) {
      usePlayerStore.getState().addResources(BOSS_FIRST_CREDITS);
      const army = useArmyStore.getState();
      for (const id of r.formation) army.addXp(id, BOSS_FIRST_XP);
    }
    return true;
  }
  const before = winsOf(st, r.key);
  const res = st.settleRegion({ battleId: r.battleId, key: r.key, win: r.win, perfect: r.perfect });
  if (res === null) return false;
  if (r.win && r.perfect > 0) useIndividualStore.getState().rescue({ battleId: r.battleId, regionKey: r.key });
  if (res.counted && before < 3) usePlayerStore.getState().addResources(REGION_WIN_CREDITS);
  return true;
}
