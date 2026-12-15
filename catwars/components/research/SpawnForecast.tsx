/**
 * 研究「グラフ観測ステーション」：敵が 出てくる 場所と 時間の よこく（見た目だけ。2026-12-15 段階3）。
 * sim の 状態を 読むだけで、何も 書きかえない（決定的な 計算には 入らない）。
 * 場所＝生きている 敵の 兵舎・キャンプ（無ければ コア）に 青い わく。時間＝つぎの 増援まで あと ○びょう（ボスの ときは「ボスが くるよ」）。
 */
import React from 'react';
import { BuildingType } from '../../types';
import { BUILDING_STATS } from '../../constants';
import { ENEMY_SPAWN_BUILDINGS, ENEMY_UNIT_COST, enemySpawnRate } from '../../data/campaign';
import { msToTicks, TICK_MS, type SimConfig, type SimState } from '../../sim/types';
import { useResearchStore } from '../../store/useResearchStore';
import { effectsOf } from '../../research/core';

const CELL = 40;

/** つぎの 増援まで あと 何ミリびょう（始まる前は null） */
export function nextSpawnMs(state: SimState, cfg: SimConfig): number | null {
  if (!state.started || state.result) return null;
  const d = cfg.difficulty;
  const alive = state.entities.filter((e) => e.team === 'DEFENDER' && e.type === 'BUILDING' && e.hp > 0);
  if (alive.length === 0) return null;
  const rate = enemySpawnRate(d, alive.map((b) => b.subType as string));
  const pending = state.ai.pendingUnit ?? d.unitPool[0] ?? 'grunt';
  const first = state.ai.spawnCount === 0;
  const interval = first ? msToTicks(d.firstSpawnDelayMs) : msToTicks(Math.max(600, (ENEMY_UNIT_COST[pending] / Math.max(0.1, rate)) * 1000));
  return Math.max(0, (state.ai.lastSpawnTick + interval - state.tick) * TICK_MS);
}

export const SpawnForecast: React.FC<{ state: SimState; cfg: SimConfig }> = ({ state, cfg }) => {
  const rows = useResearchStore((s) => s.r);
  const on = effectsOf({ r: rows }).forecast;
  if (!on || state.result) return null;
  const alive = state.entities.filter((e) => e.team === 'DEFENDER' && e.type === 'BUILDING' && e.hp > 0);
  const spawn = alive.filter((b) => ENEMY_SPAWN_BUILDINGS.includes(b.subType as BuildingType));
  const marks = spawn.length > 0 ? spawn : alive.filter((b) => b.subType === BuildingType.TOWN_HALL);
  const ms = nextSpawnMs(state, cfg);
  const bossNext = cfg.difficulty.bossAtSpawnCount === state.ai.spawnCount + 1 && !state.ai.bossSpawned;
  const text = ms === null ? 'ここから 出てくるよ' : bossNext ? `ボスが くるよ あと${Math.ceil(ms / 1000)}びょう` : `増援 あと${Math.ceil(ms / 1000)}びょう`;
  return (
    <>
      {marks.map((b, i) => {
        const s = BUILDING_STATS[b.subType as BuildingType];
        return (
          <div key={b.id} aria-hidden data-testid="spawn-forecast" className="absolute pointer-events-none cw-tone-action"
            style={{
              left: b.x * CELL - 4, top: b.y * CELL - 4, width: s.width * CELL + 8, height: s.height * CELL + 8, zIndex: 12,
              border: '3px dashed var(--cw-action)', borderRadius: 8, boxShadow: '0 0 14px -2px var(--cw-action)',
            }}>
            {i === 0 && (
              <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-bold rounded-cw-pill px-2 text-cw-12"
                style={{ bottom: '100%', marginBottom: 2, background: 'var(--cw-surface-strong)', color: 'var(--cw-action)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }}>
                {text}
              </span>
            )}
          </div>
        );
      })}
    </>
  );
};
