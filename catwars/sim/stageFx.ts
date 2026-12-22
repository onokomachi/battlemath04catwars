// ── ステージの しかけ・ボスの スキル（2026-12-17。data/gimmicks.ts を 動かす きまり）────────────────
//
// 決定的：時間は sim の tick・乱数は state.fx.rngState の 専用 DetRNG（ほかの 乱数を うごかさない・Math.random なし）。
// cfg.stageFx が 無い／同時対戦（PVP）の ときは 何も しない（呼ぶ側も わたさない）。
// かならず「予告（pending）」が 先に 出て、warnMs あとに 効く。予告の 場所は 予告の 瞬間に 決める（見える・よけられる）。
// ⚡ には ふれない（エナジーは 問題カードだけ）。

import { BuildingType, GRID_H, GRID_W, type BattleEntity } from '../types';
import { BUILDING_STATS } from '../constants';
import { isFlying } from '../utils/combatRules';
import { ALIEN_STATS, makeAlienEntity } from '../utils/stageHazards';
import { FX_SWARM_CAP, fxWarnText, whereText, type FxDef } from '../data/gimmicks';
import { DetRNG } from './rng';
import { dist } from './math';
import { msToTicks, TICKS_PER_SEC, type FxActive, type FxPending, type FxState, type SimConfig, type SimEvent, type SimState } from './types';
import type { SimStatics } from './simulate';

export function emptyFxState(seed: number): FxState {
  return { t0: -1, bossT0: -1, p2T0: -1, count: {}, rngState: new DetRNG((seed ^ 0x1f3a5c7e) >>> 0).getState(), pending: [], active: [] };
}

const defOf = (cfg: SimConfig, id: string): FxDef | undefined => cfg.stageFx?.find(d => d.id === id);

const isPlayerSide = (e: BattleEntity): boolean => e.team === 'ATTACKER' || e.team === 'ATTACKER_BUILDING';
function onSide(side: FxDef['side'], e: BattleEntity): boolean {
  if (side === 'both') return true;
  return side === 'player' ? isPlayerSide(e) : e.team === 'DEFENDER';
}

/** 建物の 中心（ネコの x,y と おなじ ものさし＝ますの 番号ぐらい）。 */
function entityPos(e: BattleEntity): { x: number; y: number } {
  if (e.type === 'BUILDING') {
    const s = BUILDING_STATS[e.subType as BuildingType];
    return { x: e.x + (s?.width ?? 1) / 2 - 0.5, y: e.y + (s?.height ?? 1) / 2 - 0.5 };
  }
  return { x: e.x, y: e.y };
}

function inArea(d: FxDef, cx: number, cy: number, e: BattleEntity): boolean {
  const p = entityPos(e);
  if (d.area.kind === 'all') return true;
  if (d.area.kind === 'circle') return dist(p.x, p.y, cx, cy) <= d.area.r;
  return Math.abs(p.x - cx) <= d.area.w / 2 && Math.abs(p.y - cy) <= d.area.h / 2;
}

/** 点（px,py）が しかけの 範囲（中心 cx,cy）の 中か。想定プレイヤー・画面が 使う（margin＝よゆう） */
export function fxAreaContains(d: FxDef, cx: number, cy: number, px: number, py: number, margin = 0): boolean {
  if (d.area.kind === 'all') return true;
  if (d.area.kind === 'circle') return dist(px, py, cx, cy) <= d.area.r + margin;
  return Math.abs(px - cx) <= d.area.w / 2 + margin && Math.abs(py - cy) <= d.area.h / 2 + margin;
}

/**
 * 章ボスの「HP が 半分」（2026-12-21 CW-H）。章の ボス＝敵の 大将：
 *  ・敵の 基地（かべ・かくれテスラ いがい の 施設の HP の 合計）が 半分いか
 *  ・または 敵の コア（本部）の HP が 半分いか（2026-12-22。コアへ まっすぐ 行くと 合計が 半分に ならず 変身しなかった）
 *  ・または 親衛隊の ボス（kind=boss。第8章などで 出る）の HP が 半分いか
 * どちらかで 2だんめに かわる。sim は 章を 見ない（cfg.stageFx に phase2 の しかけが あるときだけ）。
 */
export const PHASE2_RATIO = 0.5;
export function bossHalfHp(state: SimState): boolean {
  let hp = 0, max = 0;
  for (const e of state.entities) {
    if (e.team !== 'DEFENDER') continue;
    if (e.type === 'TROOP') {
      if (e.kind === 'boss' && e.maxHp > 0 && e.hp > 0 && e.hp / e.maxHp <= PHASE2_RATIO) return true;
      continue;
    }
    if (e.type !== 'BUILDING' || e.subType === BuildingType.WALL || e.subType === BuildingType.HIDDEN_TESLA) continue;
    if (e.subType === BuildingType.TOWN_HALL && e.maxHp > 0 && e.hp / e.maxHp <= PHASE2_RATIO) return true;
    hp += Math.max(0, e.hp); max += e.maxHp;
  }
  return max > 0 && hp / max <= PHASE2_RATIO;
}

/** 区画の 主（敵の kind=boss）が 生きているか */
const bossAlive = (state: SimState): boolean => state.entities.some(e => e.kind === 'boss' && e.hp > 0);

/** ふさいだ ますの 一覧（obstacles に 足す。とぶ ネコには かけない） */
export function fxBlockedCells(state: SimState): string[] {
  const out: string[] = [];
  for (const a of state.fx.active) if (a.cells) out.push(...a.cells);
  return out;
}

/** 速さ・遠距離の 倍率（updateTroop が 使う）。しかけが 何も 続いていなければ 1・1 */
export function fxTroopMods(state: SimState, cfg: SimConfig, e: BattleEntity): { move: number; ranged: number } {
  let move = 1, ranged = 1;
  if (state.fx.active.length === 0) return { move, ranged };
  const flying = isFlying(e.subType);
  for (const a of state.fx.active) {
    const d = defOf(cfg, a.defId);
    if (!d || !onSide(d.side, e)) continue;
    if (d.kind === 'zone' && d.slow && !flying && inArea(d, a.x, a.y, e)) move *= d.slow;
    else if (d.kind === 'storm') {
      if (d.rangedMult && e.attackRange >= 2) ranged *= d.rangedMult;
      if (d.airSlow && flying) move *= d.airSlow;
    } else if (d.kind === 'haste' && e.team === 'DEFENDER' && d.speedUp) move *= d.speedUp;
  }
  return { move, ranged };
}

// ── 予告の 場所を きめる ──────────────────────────────────────────────

const playerGround = (state: SimState, hitAir: boolean): BattleEntity[] =>
  state.entities.filter(e => e.type === 'TROOP' && e.team === 'ATTACKER' && e.hp > 0 && (hitAir || !isFlying(e.subType)));

function resolveTarget(
  d: FxDef, state: SimState, statics: SimStatics, rng: DetRNG, n: number,
): { x: number; y: number } | null {
  if (d.kind === 'haste' || d.kind === 'storm') return d.spots?.[0] ? { ...d.spots[0] } : { x: 14, y: 8 };
  if (d.kind === 'warp') return resolveWarp(d, state, statics, rng);
  switch (d.aim) {
    case 'spots': {
      const s = d.spots?.[(n - 1) % Math.max(1, d.spots.length)];
      return s ? { ...s } : null;
    }
    case 'core': {
      const core = state.entities.find(e => e.type === 'BUILDING' && e.team === 'ATTACKER_BUILDING' && e.subType === BuildingType.TOWN_HALL && e.hp > 0);
      return core ? entityPos(core) : null;
    }
    case 'cluster': {
      const hitAir = d.hitAir !== false;
      const ts = playerGround(state, hitAir).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
      if (ts.length < (d.minTargets ?? 1)) return null;
      const r = d.area.kind === 'circle' ? d.area.r : 1.6;
      let best: BattleEntity | null = null, bestN = 0;
      for (const t of ts) {
        let c = 0;
        for (const o of ts) if (dist(o.x, o.y, t.x, t.y) <= r) c++;
        if (c > bestN) { best = t; bestN = c; }
      }
      if (!best) return null;
      let sx = 0, sy = 0, k = 0;
      for (const o of ts) if (dist(o.x, o.y, best.x, best.y) <= r) { sx += o.x; sy += o.y; k++; }
      return { x: sx / k, y: sy / k };
    }
    case 'lane': {
      const ts = playerGround(state, true);
      const band = d.xBand ?? { xMin: 10, xMax: 14 };
      const x = band.xMin + rng.int(band.xMax - band.xMin + 1);
      if (ts.length === 0) return { x, y: 2 + rng.int(12) };
      // いちばん ネコが おおい 3段ぶんの はば
      let bestY = 0, bestN = -1;
      for (let y = 1; y <= GRID_H - 2; y++) {
        let c = 0;
        for (const t of ts) if (Math.abs(t.y - y) <= 1.5) c++;
        if (c > bestN) { bestN = c; bestY = y; }
      }
      return { x, y: bestY };
    }
  }
  return null;
}

/** 本部の うつる 先（左上の ます。2×2 が あいていて、今の 場所から 上下に warpDy いじょう はなれた 自陣の 中） */
function resolveWarp(d: FxDef, state: SimState, statics: SimStatics, rng: DetRNG): { x: number; y: number } | null {
  const core = state.entities.find(e => e.type === 'BUILDING' && e.team === 'ATTACKER_BUILDING' && e.subType === BuildingType.TOWN_HALL && e.hp > 0);
  const zone = statics.deployZones.P1;
  if (!core || !zone) return null;
  const free = (x: number, y: number): boolean => {
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) {
      const cx = x + dx, cy = y + dy;
      if (cx < 0 || cy < 0 || cx >= GRID_W || cy >= GRID_H || statics.impassable.has(`${cx},${cy}`)) return false;
    }
    for (const b of state.entities) {
      if (b.type !== 'BUILDING' || b.hp <= 0 || b.id === core.id) continue;
      const s = BUILDING_STATS[b.subType as BuildingType];
      if (b.x < x + 2 && b.x + (s?.width ?? 1) > x && b.y < y + 2 && b.y + (s?.height ?? 1) > y) return false;
    }
    return true;
  };
  const cands: { x: number; y: number }[] = [];
  for (let y = zone.yMin; y <= zone.yMax - 1; y++) {
    for (let x = zone.xMin; x <= Math.min(zone.xMax - 1, core.x + 2); x++) {
      if (Math.abs(y - core.y) < (d.warpDy ?? 4)) continue;
      if (free(x, y)) cands.push({ x, y });
    }
  }
  if (cands.length === 0) return null;
  return cands[rng.int(cands.length)];
}

// ── 1tick ──────────────────────────────────────────────────────────────

export function stepStageFx(state: SimState, cfg: SimConfig, statics: SimStatics, out: SimEvent[]): void {
  if (cfg.mode !== 'PVE' || !cfg.stageFx || cfg.stageFx.length === 0 || state.result) return;
  const fx = state.fx;
  if (fx.t0 < 0) fx.t0 = state.tick;
  const alive = bossAlive(state);
  if (alive && fx.bossT0 < 0) fx.bossT0 = state.tick;
  const rng = new DetRNG(1); rng.setState(fx.rngState);

  // 章ボスの 変身（2だんめ）：HP が 半分に なったら 1回だけ。予告は 2びょう いじょう（phase2 の しかけは p2T0 から firstMs あと）
  if (fx.p2T0 < 0 && state.tick % 5 === 0 && cfg.stageFx.some(d => d.phase2) && bossHalfHp(state)) {
    fx.p2T0 = state.tick;
    out.push({ type: 'FX_PHASE', text: 'ボスが ほんきに なった！' });
    out.push({ type: 'SFX', name: 'laserShot' });
  }

  // 区画の 主が たおれたら 主の スキルは きえる
  if (fx.bossT0 >= 0 && !alive) {
    const keep = (id: string): boolean => !defOf(cfg, id)?.needBoss;
    const hadBlock = fx.active.some(a => a.cells && !keep(a.defId));
    fx.pending = fx.pending.filter(p => keep(p.defId));
    fx.active = fx.active.filter(a => keep(a.defId));
    if (hadBlock) clearPaths(state);
  }

  // 1) 予告を 出す
  for (const d of cfg.stageFx) {
    const base = d.needBoss ? fx.bossT0 : d.phase2 ? fx.p2T0 : fx.t0;
    if (base < 0 || (d.needBoss && !alive)) continue;
    const n0 = fx.count[d.id] ?? 0;
    if (n0 >= 1 && d.everyMs <= 0) continue;
    const due = base + msToTicks(d.firstMs) + n0 * (d.everyMs > 0 ? msToTicks(d.everyMs) : 0);
    if (state.tick < due) continue;
    fx.count[d.id] = n0 + 1;
    // 同じ しかけが まだ 続いて いる／予告中なら この回は とばす
    if (fx.pending.some(p => p.defId === d.id) || fx.active.some(a => a.defId === d.id)) continue;
    const t = resolveTarget(d, state, statics, rng, n0 + 1);
    if (!t) continue;
    fx.pending.push({ defId: d.id, n: n0 + 1, x: t.x, y: t.y, warnTick: state.tick, impactTick: state.tick + msToTicks(d.warnMs) });
    const warp = d.kind === 'warp';
    out.push({ type: 'FX_WARN', defId: d.id, text: fxWarnText(d, warp ? t.x + 1 : t.x, warp ? t.y + 1 : t.y, n0 + 1), x: t.x, y: t.y });
  }

  // 2) 予告が おわった ものを 効かせる
  if (fx.pending.some(p => state.tick >= p.impactTick)) {
    const due = fx.pending.filter(p => state.tick >= p.impactTick);
    fx.pending = fx.pending.filter(p => state.tick < p.impactTick);
    for (const p of due) {
      const d = defOf(cfg, p.defId);
      if (d) land(state, cfg, statics, d, p, rng, out);
    }
  }

  // 3) 続いている もの（ダメージ・きげれ）
  if (fx.active.length > 0) {
    let cleared = false;
    for (const a of fx.active) {
      const d = defOf(cfg, a.defId);
      if (!d) continue;
      if (d.kind === 'zone' && d.dps) {
        const dmg = d.dps / TICKS_PER_SEC;
        for (const e of state.entities) {
          if (e.type !== 'TROOP' || e.hp <= 0 || !onSide(d.side, e) || (d.hitAir === false && isFlying(e.subType))) continue;
          if (inArea(d, a.x, a.y, e)) { e.hp -= dmg; if (e.hp <= 0 && e.team === 'DEFENDER') e.noBounty = true; if (state.tick % 4 === 0) out.push({ type: 'DAMAGED', entityId: e.id }); }
        }
      }
    }
    for (const a of fx.active) if (a.endTick <= state.tick && a.cells) cleared = true;
    fx.active = fx.active.filter(a => a.endTick > state.tick);
    if (cleared) clearPaths(state);
  }
  fx.rngState = rng.getState();
}

/** 道が かわったとき 全員の 道すじを 引きなおす */
function clearPaths(state: SimState): void {
  for (const e of state.entities) if (e.type === 'TROOP') e.path = [];
}

function land(
  state: SimState, cfg: SimConfig, statics: SimStatics, d: FxDef, p: FxPending, rng: DetRNG, out: SimEvent[],
): void {
  const fx = state.fx;
  const hold = d.holdMs ? msToTicks(d.holdMs) : 0;
  switch (d.kind) {
    case 'strike': {
      out.push({ type: 'FX_HIT', defId: d.id, x: p.x, y: p.y });
      out.push({ type: 'SFX', name: 'explosion' });
      for (const e of state.entities) {
        if (e.hp <= 0 || !onSide(d.side, e)) continue;
        if (e.type === 'TROOP') {
          if (d.hitAir === false && isFlying(e.subType)) continue;
          if (inArea(d, p.x, p.y, e)) { e.hp -= d.dmg ?? 0; if (e.hp <= 0 && e.team === 'DEFENDER') e.noBounty = true; out.push({ type: 'DAMAGED', entityId: e.id }); }
        } else if (d.bldMult && inArea(d, p.x, p.y, e)) {
          e.hp -= (d.dmg ?? 0) * d.bldMult; if (e.hp <= 0 && e.team === 'DEFENDER') e.noBounty = true; out.push({ type: 'DAMAGED', entityId: e.id });
        }
      }
      return;
    }
    case 'zone': case 'storm': case 'haste':
      fx.active.push({ defId: d.id, x: p.x, y: p.y, startTick: state.tick, endTick: state.tick + Math.max(1, hold) });
      out.push({ type: 'FX_HIT', defId: d.id, x: p.x, y: p.y });
      return;
    case 'swarm': {
      const n = d.count ?? 4;
      let cur = state.entities.filter(e => e.team === 'NEUTRAL' && e.subType === ALIEN_STATS.subType && e.hp > 0).length;
      out.push({ type: 'FX_HIT', defId: d.id, x: p.x, y: p.y });
      for (let i = 0; i < n && cur < FX_SWARM_CAP; i++, cur++) {
        const a = makeAlienEntity({ x: p.x, y: p.y, intervalMs: 0, max: 0 }, `a${state.entityCounter++}`);
        a.x = Math.max(0, Math.min(GRID_W - 1, p.x + (rng.next() - 0.5) * 2.4));
        a.y = Math.max(0, Math.min(GRID_H - 1, p.y + (rng.next() - 0.5) * 2.4));
        state.entities.push(a);
      }
      return;
    }
    case 'block': {
      if (d.area.kind !== 'rect') return;
      const x0 = Math.round(p.x - d.area.w / 2 + 0.5), y0 = Math.round(p.y - d.area.h / 2 + 0.5);
      const occupied = new Set(state.entities.filter(e => e.type === 'TROOP' && e.hp > 0).map(e => `${Math.round(e.x)},${Math.round(e.y)}`));
      const cells: string[] = [];
      for (let x = x0; x < x0 + d.area.w; x++) for (let y = y0; y < y0 + d.area.h; y++) {
        if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) continue;
        const k = `${x},${y}`;
        if (statics.impassable.has(k) || occupied.has(k)) continue;
        cells.push(k);
      }
      fx.active.push({ defId: d.id, x: p.x, y: p.y, startTick: state.tick, endTick: state.tick + Math.max(1, hold), cells });
      out.push({ type: 'FX_HIT', defId: d.id, x: p.x, y: p.y });
      clearPaths(state);
      return;
    }
    case 'warp': {
      const core = state.entities.find(e => e.type === 'BUILDING' && e.team === 'ATTACKER_BUILDING' && e.subType === BuildingType.TOWN_HALL && e.hp > 0);
      if (!core) return;
      // 予告の あと その場所が ふさがれていたら やめる（なにも 起きない）
      const blocked = state.entities.some(b => {
        if (b.type !== 'BUILDING' || b.hp <= 0 || b.id === core.id) return false;
        const s = BUILDING_STATS[b.subType as BuildingType];
        return b.x < p.x + 2 && b.x + (s?.width ?? 1) > p.x && b.y < p.y + 2 && b.y + (s?.height ?? 1) > p.y;
      });
      if (blocked) return;
      core.x = p.x; core.y = p.y;
      out.push({ type: 'FX_HIT', defId: d.id, x: p.x + 1, y: p.y + 1 });
      out.push({ type: 'SFX', name: 'tap' });
      return;
    }
  }
}

/** 場所の ことば（画面・試験用に 再 export） */
export { whereText };

export type { FxActive };
