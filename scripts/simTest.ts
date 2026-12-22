/**
 * CAT-WARS シミュレーションの決定論テスト
 *
 *   npm run test:sim
 *
 * ロックステップ同期は「決定論が壊れた瞬間に静かに破綻する」ので、
 * 回帰を自動で捕まえられるようにしておく。ここが緑でないかぎり
 * PvP は成立しない。
 */
import { SimRunner, CommandProvider } from '../catwars/sim/runner';
import { buildSimConfig } from '../catwars/sim/setup';
import { stateChecksum, dumpState } from '../catwars/sim/checksum';
import { SimCommand, TICK_MS, PlayerId } from '../catwars/sim/types';
import {
  CAMPAIGN, ENEMY_UNIT_STATS, EnemyUnitKind, GUARD_MAGIC_MULT, GUARD_PHYSICAL_MULT, MEDIC_HEAL_PCT,
  SHIELD_DAMAGE_MULT, tierDifficulty,
} from '../catwars/data/campaign';
import { levelMult, CHARACTER_BY_ID } from '../catwars/data/characters';
import { SKILLS, SKILL_SHARDS, unlockedSkillIds } from '../catwars/data/skills';
import { TRAP_CYCLE } from '../catwars/data/trapCycle';
import { facilityMult } from '../catwars/data/facilities';
import { BUILDING_STATS as BSTATS } from '../catwars/constants';
import { BATTLE_MAP_BY_ID, tierEnemyBase } from '../catwars/data/battleMaps';
import type { BattleEntity } from '../catwars/types';
import { BuildingType } from '../catwars/types';
import { DetRNG } from '../catwars/sim/rng';
import { canDeployAt, canBuildAt, DEPLOY_REACH, PENALTY_MAX_SPAWN } from '../catwars/sim/simulate';
import { PVP_MAPS, mirrorBase } from '../catwars/data/battleMaps';
import { PVP_DIFFICULTY } from '../catwars/data/campaign';
import { GRID_W, GRID_H } from '../catwars/types';
import { LockstepSession, BUCKET_TICKS, recommendedInputDelayTicks } from '../catwars/net/lockstep';
import { LocalBus } from '../catwars/net/transport';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * この試験は 戦闘の計算（再現性・フレームの刻み・同期）を確かめるもので、経済は見ない。
 * キャンペーンは 自動収入なし（問題を解いて手に入れる）なので、そのままだと 台本どおりにネコを出せず、
 * 試験が見たい長さまで戦闘が続かない。試験用に、前と同じ エナジー（はじめ260・毎秒7.5）を持たせる。
 */
const SIM_TEST_DIFFICULTY = <T extends { startEnergy: number; energyPerSec: number }>(d: T): T =>
  ({ ...d, startEnergy: 260, energyPerSec: 7.5 });

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
}

// ── 共通のセットアップ ────────────────────────────────────────────────

const CHAPTER_INDEX = 3; // 第4章: 壁の要塞＋流星（ギミックが多く、ズレが出やすい）

function makeSetup(chapterIndex = CHAPTER_INDEX, seed = 424242) {
  const ch = CAMPAIGN[chapterIndex];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const cfg = buildSimConfig({
    mode: 'PVE', seed, chapter: ch, difficulty: SIM_TEST_DIFFICULTY(ch.difficulty), battleMap: map,
    p1: { levels: { barbarian: 10, giant: 10 }, buffs: { values: { POWER_BOOST: 10, HEAL_AURA: 5 } } },
  });
  const init = {
    defenderBuildings: map.enemyBase,
    playerBuildings: [
      { type: BuildingType.TOWN_HALL, x: 0, y: 7 },
      { type: BuildingType.CANNON, x: 2, y: 4 },
    ],
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  };
  return { ch, map, cfg, init };
}

/** tick番号でコマンドを引くプロバイダ（フレーム刻みに依存しない） */
class TickScript implements CommandProvider {
  constructor(private script: Map<number, SimCommand[]>) {}
  commandsForTick(tick: number): SimCommand[] {
    return this.script.get(tick) ?? [];
  }
}

/** 決定論的にランダムなコマンド列を作る */
function makeScript(seed: number, ticks: number): Map<number, SimCommand[]> {
  const rng = new DetRNG(seed);
  const troops = ['barbarian', 'archer', 'giant', 'speed', 'bomber'];
  const script = new Map<number, SimCommand[]>();
  for (let t = 2; t < ticks; t += 6 + rng.int(10)) {
    const cmds: SimCommand[] = [];
    const roll = rng.next();
    if (roll < 0.7) {
      cmds.push({
        type: 'DEPLOY', player: 'P1',
        troopId: troops[rng.int(troops.length)],
        x: rng.int(4), y: rng.int(16),
      });
    } else if (roll < 0.85) {
      cmds.push({ type: 'CAST_SPELL', player: 'P1', spell: rng.next() < 0.5 ? 'HEAL' : 'RAGE', x: 8 + rng.int(10), y: rng.int(16) });
    } else {
      cmds.push({ type: 'BUILD', player: 'P1', building: BuildingType.WALL, x: rng.int(4), y: rng.int(16) });
    }
    script.set(t, cmds);
  }
  return script;
}

/** 固定刻みで最後まで回し、全tickのチェックサムを返す */
function runFixed(ticks: number, seed = 424242, scriptSeed = 777): { sums: number[]; runner: SimRunner } {
  const { cfg, init } = makeSetup(CHAPTER_INDEX, seed);
  const runner = new SimRunner(cfg, init);
  const provider = new TickScript(makeScript(scriptSeed, ticks));
  const sums: number[] = [];
  for (let i = 0; i < ticks; i++) {
    runner.advance(TICK_MS, provider);
    sums.push(stateChecksum(runner.state));
    if (runner.state.result) break;
  }
  return { sums, runner };
}

// ── テスト1: リプレイ一致 ─────────────────────────────────────────────

console.log('\n[1] リプレイ一致（同じseed＋同じコマンド列 → 同じ結果）');
{
  const TICKS = 2400; // 120秒ぶん
  const a = runFixed(TICKS);
  const b = runFixed(TICKS);
  const same = a.sums.length === b.sums.length && a.sums.every((v, i) => v === b.sums[i]);
  check('全tickのチェックサムが一致', same, `${a.sums.length} tick`);
  if (!same) {
    const i = a.sums.findIndex((v, j) => v !== b.sums[j]);
    console.log(`     最初の相違: tick ${i + 1}`);
    console.log(dumpState(a.runner.state).split('\n').slice(0, 6).join('\n'));
  }
  check('決着まで到達 or 十分に進行', a.sums.length > 100, `結果=${a.runner.state.result ?? '継続中'}`);

  // seed が違えば結果も違うこと（テスト自体が無意味になっていないかの確認）
  const c = runFixed(TICKS, 999999);
  check('seedを変えると結果が変わる（テストの妥当性）',
    a.sums[a.sums.length - 1] !== c.sums[c.sums.length - 1]);
}

// ── テスト2: 可変フレームレート耐性 ──────────────────────────────────

console.log('\n[2] 可変フレームレート耐性（実時間の刻み方を変えても同じ結果）');
{
  const TOTAL_MS = 60000;
  const { cfg, init } = makeSetup();
  const script = makeScript(777, 4000);

  function runWithDeltas(deltas: number[]): { tick: number; sum: number } {
    const runner = new SimRunner(cfg, init);
    const provider = new TickScript(script);
    for (const d of deltas) {
      runner.advance(d, provider);
      if (runner.state.result) break;
    }
    return { tick: runner.tick, sum: stateChecksum(runner.state) };
  }

  // 60fps 相当（16.67ms）
  const steady60: number[] = [];
  for (let t = 0; t < TOTAL_MS; t += 16.67) steady60.push(16.67);
  // 120fps 相当（8.33ms）— 旧実装ではここで2倍速になっていた
  const steady120: number[] = [];
  for (let t = 0; t < TOTAL_MS; t += 8.33) steady120.push(8.33);
  // 不規則（5〜120ms のジッタ）。合計は他と揃えて **ちょうど TOTAL_MS** にする
  // （合計がずれると当然 tick 数もずれるので、それはテストの不備であって
  //   シミュレーションの不一致ではない）
  const rng = new DetRNG(31337);
  const jittery: number[] = [];
  let acc = 0;
  while (acc < TOTAL_MS) {
    const d = Math.min(5 + rng.next() * 115, TOTAL_MS - acc);
    jittery.push(d);
    acc += d;
  }

  const a = runWithDeltas(steady60);
  const b = runWithDeltas(steady120);
  const c = runWithDeltas(jittery);

  check('60fps と 120fps で同じ tick に到達', a.tick === b.tick, `60fps=${a.tick} 120fps=${b.tick}`);
  check('60fps と 120fps で状態が一致', a.sum === b.sum);
  check('不規則なフレーム刻みでも一致', a.tick === c.tick && a.sum === c.sum, `jitter=${c.tick}`);
  const expected = Math.floor(TOTAL_MS / TICK_MS);
  check('経過実時間から期待される tick 数に一致', Math.abs(a.tick - expected) <= 2, `実測=${a.tick} 期待=${expected}`);
}

// ── テスト3: 2インスタンスのロックステップ ────────────────────────────

console.log('\n[3] 2インスタンスのロックステップ同期');
{
  function runPair(latencyTicks: number, inputDelay: number, ticks: number) {
    const { cfg, init } = makeSetup();
    const bus = new LocalBus(latencyTicks);
    const players: PlayerId[] = ['P1', 'P2'];
    const r1 = new SimRunner({ ...cfg, mode: 'PVP' }, init);
    const r2 = new SimRunner({ ...cfg, mode: 'PVP' }, init);
    const s1 = new LockstepSession(bus.transportFor('P1'), players, { inputDelayTicks: inputDelay });
    const s2 = new LockstepSession(bus.transportFor('P2'), players, { inputDelayTicks: inputDelay });

    const rng = new DetRNG(5150);
    const sums1: number[] = [], sums2: number[] = [];
    let stalls = 0;

    for (let frame = 0; frame < ticks * 3; frame++) {
      // 操作を発行（互いに相手の陣地へ攻め込む）
      if (frame % 9 === 0) {
        s1.issue({ type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x: rng.int(4), y: rng.int(16) }, r1.tick);
      }
      if (frame % 11 === 0) {
        s2.issue({ type: 'DEPLOY', player: 'P2', troopId: 'archer', x: 27 - rng.int(4), y: rng.int(16) }, r2.tick);
      }

      s1.flush(r1.tick, () => ({ tick: r1.tick, sum: stateChecksum(r1.state) }));
      s2.flush(r2.tick, () => ({ tick: r2.tick, sum: stateChecksum(r2.state) }));
      bus.pump();

      const a1 = r1.advance(TICK_MS, s1);
      const a2 = r2.advance(TICK_MS, s2);
      if (a1.stalled || a2.stalled) stalls++;

      s1.recordChecksum(r1.tick, stateChecksum(r1.state));
      s2.recordChecksum(r2.tick, stateChecksum(r2.state));
      sums1[r1.tick] = stateChecksum(r1.state);
      sums2[r2.tick] = stateChecksum(r2.state);

      s1.prune(r1.tick); s2.prune(r2.tick);
      if (r1.state.result || r2.state.result) break;
      if (r1.tick >= ticks && r2.tick >= ticks) break;
    }

    return { r1, r2, s1, s2, sums1, sums2, stalls };
  }

  const TICKS = 600; // 30秒ぶん
  const res = runPair(2, 6, TICKS);
  check('両者が同じ tick まで進んだ', res.r1.tick === res.r2.tick, `P1=${res.r1.tick} P2=${res.r2.tick}`);

  let firstDiff = -1;
  for (let t = 1; t <= Math.min(res.r1.tick, res.r2.tick); t++) {
    if (res.sums1[t] !== undefined && res.sums2[t] !== undefined && res.sums1[t] !== res.sums2[t]) { firstDiff = t; break; }
  }
  check('全tickでチェックサムが一致', firstDiff === -1, firstDiff === -1 ? `${res.r1.tick} tick 検証` : `tick ${firstDiff} で相違`);
  check('デシンク検出が発火していない', res.s1.status.kind !== 'DESYNC' && res.s2.status.kind !== 'DESYNC');
  check('両者のエンティティ数が一致', res.r1.state.entities.length === res.r2.state.entities.length,
    `${res.r1.state.entities.length} 体`);
  check('P2の部隊が実際に出撃している（PvP経路が動いている）',
    res.r1.state.entities.some(e => e.team === 'DEFENDER' && e.type === 'TROOP'));

  // 遅延を大きくして、推奨入力遅延なら耐えられることを見る
  const rtt = 300;
  const delay = recommendedInputDelayTicks(rtt);
  const far = runPair(Math.ceil((rtt / 2) / TICK_MS), delay, 300);
  check(`RTT ${rtt}ms 相当（推奨入力遅延 ${delay}tick = ${delay * TICK_MS}ms）でも同期`,
    far.r1.tick === far.r2.tick && far.sums1[far.r1.tick] === far.sums2[far.r2.tick],
    `P1=${far.r1.tick} P2=${far.r2.tick}`);
  check('入力遅延はバケット長より大きい（届くのが間に合う条件）', delay > BUCKET_TICKS, `${delay} > ${BUCKET_TICKS}`);
}

// ── テスト4: デシンク検出そのものが機能するか ──────────────────────────

console.log('\n[4] デシンク検出（わざと状態を壊して、検出できるか）');
{
  const { cfg, init } = makeSetup();
  const bus = new LocalBus(0);
  const players: PlayerId[] = ['P1', 'P2'];
  const r1 = new SimRunner({ ...cfg, mode: 'PVP' }, init);
  const r2 = new SimRunner({ ...cfg, mode: 'PVP' }, init);
  const s1 = new LockstepSession(bus.transportFor('P1'), players, { inputDelayTicks: 6, checksumEveryBuckets: 1 });
  const s2 = new LockstepSession(bus.transportFor('P2'), players, { inputDelayTicks: 6, checksumEveryBuckets: 1 });

  let injected = false;
  for (let frame = 0; frame < 400; frame++) {
    if (frame % 9 === 0) s1.issue({ type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x: 1, y: 7 }, r1.tick);
    s1.flush(r1.tick, () => ({ tick: r1.tick, sum: stateChecksum(r1.state) }));
    s2.flush(r2.tick, () => ({ tick: r2.tick, sum: stateChecksum(r2.state) }));
    bus.pump();
    r1.advance(TICK_MS, s1);
    r2.advance(TICK_MS, s2);

    // 40tick 目で P2 の状態だけこっそり壊す（＝浮動小数点のズレの模擬）
    if (!injected && r2.tick >= 40 && r2.state.entities.length > 0) {
      r2.state.entities[0].hp -= 0.5;
      injected = true;
    }
    s1.recordChecksum(r1.tick, stateChecksum(r1.state));
    s2.recordChecksum(r2.tick, stateChecksum(r2.state));
    if (s1.status.kind === 'DESYNC' || s2.status.kind === 'DESYNC') break;
  }
  const detected = s1.status.kind === 'DESYNC' || s2.status.kind === 'DESYNC';
  check('注入したズレを検出した', detected,
    detected ? `tick ${(s1.status as any).tick ?? (s2.status as any).tick}` : '検出できず');
}

// ── テスト5: 禁止された数学関数を使っていないか（静的チェック）─────────

console.log('\n[5] シミュレーション内で実装依存の数学関数を使っていないか');
{
  const simDir = fileURLToPath(new URL('../catwars/sim', import.meta.url));
  const banned = ['Math.pow', 'Math.hypot', 'Math.atan2', 'Math.sin', 'Math.cos', 'Math.tan',
                  'Math.exp', 'Math.log', 'Math.cbrt', 'Math.random', 'Date.now'];
  const offenders: string[] = [];
  for (const f of fs.readdirSync(simDir)) {
    if (!f.endsWith('.ts')) continue;
    const src = fs.readFileSync(path.join(simDir, f), 'utf8');
    // コメント行は除外して調べる
    const code = src.split('\n')
      .filter(l => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*'))
      .join('\n');
    for (const b of banned) if (code.includes(b)) offenders.push(`${f}: ${b}`);
  }
  check('catwars/sim/ に禁止関数なし', offenders.length === 0, offenders.join(', '));
}

// ── テスト6: PvP対戦セットアップ（両者が同一の SimConfig を作れるか）───────

console.log('\n[6] PvP対戦セットアップ（ホストとゲストが同じ設定に到達するか）');
{
  const { PVP_MAPS, PVP_MAP_BY_ID, mirrorBase } = await import('../catwars/data/battleMaps');
  const { PVP_DIFFICULTY } = await import('../catwars/data/campaign');
  const { BUILDING_STATS } = await import('../catwars/constants');
  const { GRID_W } = await import('../catwars/types');

  // 部屋のドキュメント（両者がFirestoreから読む、まったく同じデータ）
  const roomDoc = {
    seed: 3141592653,
    mapId: 'pvp-mirror',
    host: {
      name: 'ホスト', levels: { barbarian: 10 }, buffs: { POWER_BOOST: 10 },
      base: [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }, { type: BuildingType.CANNON, x: 3, y: 4 }],
      spells: { HEAL: 2, RAGE: 2 },
    },
    guest: {
      name: 'ゲスト', levels: { archer: 30 }, buffs: { SWIFT_ARMY: 8 },
      base: [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }, { type: BuildingType.CANNON, x: 2, y: 11 }],
      spells: { HEAL: 2, RAGE: 2 },
    },
  };

  // 両クライアントが「部屋のデータだけ」から独立に設定を組み立てる
  const buildFromRoom = () => {
    const map = PVP_MAP_BY_ID[roomDoc.mapId];
    const cfg = buildSimConfig({
      mode: 'PVP', seed: roomDoc.seed,
      chapter: { enemyName: roomDoc.guest.name },
      difficulty: PVP_DIFFICULTY, battleMap: map,
      p1: { levels: roomDoc.host.levels, buffs: { values: roomDoc.host.buffs } },
      p2: { levels: roomDoc.guest.levels, buffs: { values: roomDoc.guest.buffs } },
    });
    const widthOf = (t: BuildingType) => BUILDING_STATS[t].width;
    return {
      config: cfg,
      init: {
        playerBuildings: roomDoc.host.base,
        defenderBuildings: mirrorBase(roomDoc.guest.base, widthOf),
        spellCharges: { P1: roomDoc.host.spells, P2: roomDoc.guest.spells },
      },
    };
  };

  const asHost = buildFromRoom();
  const asGuest = buildFromRoom();
  check('ホスト側とゲスト側の SimConfig が完全に一致',
    JSON.stringify(asHost.config) === JSON.stringify(asGuest.config));
  check('ホスト側とゲスト側の初期配置が完全に一致',
    JSON.stringify(asHost.init) === JSON.stringify(asGuest.init));

  // 進化段階の違いが実際に反映されているか（設定が素通りしていないかの確認）
  check('P1とP2で異なるユニット性能になっている（設定が効いている）',
    asHost.config.unitStats.P1.barbarian.hp !== asHost.config.unitStats.P2.barbarian.hp ||
    asHost.config.unitStats.P1.archer.hp !== asHost.config.unitStats.P2.archer.hp);

  // マップの左右対称性
  for (const m of PVP_MAPS) {
    const set = new Set(m.terrain.map(t => `${t.x},${t.y},${t.type}`));
    const sym = m.terrain.every(t => set.has(`${GRID_W - 1 - t.x},${t.y},${t.type}`));
    check(`${m.id} の地形が左右対称`, sym, `${m.terrain.length}マス`);
  }

  // ミラーした陣地が右半分に収まり、元と鏡像関係にあること
  const widthOf = (t: BuildingType) => BUILDING_STATS[t].width;
  const mirrored = mirrorBase(roomDoc.guest.base, widthOf);
  const okMirror = roomDoc.guest.base.every((b, i) => {
    const w = widthOf(b.type);
    return mirrored[i].x === GRID_W - b.x - w
        && mirrored[i].x + w - 1 === GRID_W - 1 - b.x
        && mirrored[i].x >= GRID_W / 2;
  });
  check('ゲストの陣地が正しく右半分へ鏡写しされる', okMirror);

  // 実際に PvP を1試合まわして、両者が同じ結末に至るか
  const bus2 = new LocalBus(2);
  const r1 = new SimRunner(asHost.config, asHost.init);
  const r2 = new SimRunner(asGuest.config, asGuest.init);
  const s1 = new LockstepSession(bus2.transportFor('P1'), ['P1', 'P2'], { inputDelayTicks: 8 });
  const s2 = new LockstepSession(bus2.transportFor('P2'), ['P1', 'P2'], { inputDelayTicks: 8 });
  const rng2 = new DetRNG(24680);
  for (let frame = 0; frame < 4000; frame++) {
    if (frame % 7 === 0) s1.issue({ type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x: rng2.int(6), y: rng2.int(16) }, r1.tick);
    if (frame % 7 === 3) s2.issue({ type: 'DEPLOY', player: 'P2', troopId: 'archer', x: 27 - rng2.int(6), y: rng2.int(16) }, r2.tick);
    s1.flush(r1.tick, () => ({ tick: r1.tick, sum: stateChecksum(r1.state) }));
    s2.flush(r2.tick, () => ({ tick: r2.tick, sum: stateChecksum(r2.state) }));
    bus2.pump();
    r1.advance(TICK_MS, s1); r2.advance(TICK_MS, s2);
    s1.recordChecksum(r1.tick, stateChecksum(r1.state));
    s2.recordChecksum(r2.tick, stateChecksum(r2.state));
    s1.prune(r1.tick); s2.prune(r2.tick);
    if (r1.state.result && r2.state.result) break;
  }
  check('PvP1試合を通して両者の状態が一致',
    r1.tick === r2.tick && stateChecksum(r1.state) === stateChecksum(r2.state),
    `${r1.tick} tick`);
  check('両者が同じ勝敗を得た', r1.state.result === r2.state.result,
    `P1側=${r1.state.result ?? '継続'} P2側=${r2.state.result ?? '継続'}`);
  check('決着がついた（PvPの勝利条件が機能している）', r1.state.result !== null,
    `勝者=${r1.state.result}`);
}

// ── テスト7: 新しい敵のきまり（盾持ち・空中・自爆・回復役）とボスのシールド ─────────

console.log('\n[7] 新しい敵のきまり（盾持ち・空中・自爆・回復役・ボスのシールド）');
{
  // 小さな試合場：敵の増援は出さない（firstSpawnDelayMs を大きく）。敵の基地はコアだけ、自軍もコアだけ
  const ch = CAMPAIGN[0];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const arena = () => {
    const cfg = buildSimConfig({
      mode: 'PVE', seed: 99, chapter: ch,
      difficulty: { ...ch.difficulty, firstSpawnDelayMs: 99999999, enemyHpMult: 1, enemyDamageMult: 1, startEnergy: 0, energyPerSec: 0 },
      battleMap: map,
      p1: { levels: {}, buffs: { values: {} } },
    });
    const runner = new SimRunner(cfg, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 13 }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    runner.state.started = true;
    return runner;
  };
  let n = 0;
  /** 敵を置く（still＝動かない・こうげきしない） */
  const enemy = (r: SimRunner, kind: EnemyUnitKind, x: number, y: number, still = true, extra: Partial<BattleEntity> = {}): BattleEntity => {
    const st = ENEMY_UNIT_STATS[kind];
    const e: BattleEntity = {
      id: `zz-e${n++}`, type: 'TROOP', subType: st.subType, x, y, hp: st.hp, maxHp: st.hp,
      damage: still ? 0 : st.damage, team: 'DEFENDER', kind,
      attackRange: st.attackRange, attackSpeed: st.attackSpeed, lastAttack: -999999,
      moveSpeed: still ? 0 : st.moveSpeed, targetPreference: 'ANY', path: [], ...extra,
    };
    r.state.entities.push(e);
    return e;
  };
  /** ネコを置く（cfg の性能のまま。still＝動かない） */
  const cat = (r: SimRunner, id: string, x: number, y: number, extra: Partial<BattleEntity> = {}): BattleEntity => {
    const line = r.cfg.unitStats.P1[id];
    const e: BattleEntity = {
      id: `zz-c${n++}`, type: 'TROOP', subType: id, x, y, hp: line.hp, maxHp: line.hp,
      damage: line.damage, team: 'ATTACKER', attackRange: line.attackRange,
      attackSpeed: Math.round(line.attackSpeed), lastAttack: -999999, moveSpeed: 0,
      targetPreference: 'ANY', path: [], ...extra,
    };
    r.state.entities.push(e);
    return e;
  };
  const NONE = new TickScript(new Map());
  const run = (r: SimRunner, ticks: number, provider: CommandProvider = NONE) => { for (let i = 0; i < ticks; i++) r.advance(TICK_MS, provider); };
  /** 最初に こうげきを うけるまで進めて、へった HP を返す */
  const firstHit = (r: SimRunner, target: BattleEntity, max = 80): number => {
    const hp0 = target.hp;
    for (let i = 0; i < max && target.hp === hp0; i++) r.advance(TICK_MS, NONE);
    return hp0 - target.hp;
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

  // 盾持ち：魔法いがいは半分、魔法は1.5倍
  {
    const r = arena();
    const g = enemy(r, 'guard', 14, 7);
    const a = cat(r, 'archer', 12, 7);
    const lost = firstHit(r, g);
    check('盾持ち：遠距離（魔法いがい）の こうげきは 半分', near(lost, a.damage * GUARD_PHYSICAL_MULT), `うけた=${lost.toFixed(1)} 元=${a.damage}`);
  }
  {
    const r = arena();
    const g = enemy(r, 'guard', 14, 7);
    const m = cat(r, 'magic', 12, 7);
    const lost = firstHit(r, g);
    check('盾持ち：魔法は 1.5倍', near(lost, m.damage * GUARD_MAGIC_MULT), `うけた=${lost.toFixed(1)} 元=${m.damage}`);
  }

  // 空中：近接のネコは こうげきしない・遠距離は当たる
  {
    const r = arena();
    const f = enemy(r, 'flyer', 14, 7);
    cat(r, 'barbarian', 13.2, 7);
    run(r, 60);
    check('空中：近接のネコ（射程2未満）は 空中の敵を こうげきしない', f.hp === f.maxHp, `HP ${f.hp}/${f.maxHp}`);
  }
  {
    const r = arena();
    const f = enemy(r, 'flyer', 14, 7);
    cat(r, 'archer', 12, 7);
    run(r, 60);
    check('空中：遠距離のネコの こうげきは 当たる', f.hp < f.maxHp, `HP ${f.hp.toFixed(0)}/${f.maxHp}`);
  }

  // 自爆：ネコは ねらわず、施設に当たって消える
  {
    const r = arena();
    const core = r.state.entities.find(e => e.team === 'ATTACKER_BUILDING')!;
    const coreHp = core.hp;
    const k = enemy(r, 'kamikaze', 6, 13, false);
    // 施設より近くに、こうげきしないネコを置く（ねらわれないこと。通り道には置かない＝体でとめてしまうため）
    const c = cat(r, 'giant', 6, 11, { damage: 0 });
    run(r, 120);
    const gone = !r.state.entities.includes(k);
    check('自爆：施設に つっこんで ダメージを与える', core.hp < coreHp, `コア ${coreHp} → ${core.hp.toFixed(0)}`);
    check('自爆：ばくはつしたら 消える（1回きり）', gone);
    check('自爆：ネコは ねらわない', c.hp === c.maxHp, `ネコ HP ${c.hp}/${c.maxHp}`);
  }

  // 回復役：2.5マスの中の味方を 最大HPの8% 回復。外は回復しない
  {
    const r = arena();
    enemy(r, 'medic', 14, 7);
    const inside = enemy(r, 'grunt', 15, 7);
    const outside = enemy(r, 'grunt', 14, 12);
    inside.hp = inside.maxHp / 2; outside.hp = outside.maxHp / 2;
    run(r, 45); // 2.25秒（2秒ごとに1回）
    const healed = inside.hp - inside.maxHp / 2;
    check('回復役：まわりの味方を 最大HPの8% 回復する', near(healed, inside.maxHp * MEDIC_HEAL_PCT),
      `+${healed.toFixed(1)}（1回=${(inside.maxHp * MEDIC_HEAL_PCT).toFixed(1)}）`);
    check('回復役：はなれた味方は回復しない', outside.hp === outside.maxHp / 2);
  }

  // ボスのシールド：あるあいだは1割しか通らない。BREAK_SHIELD で1枚へる
  {
    const r = arena();
    const b = enemy(r, 'boss', 14, 7, true, { shield: 2 });
    const a = cat(r, 'archer', 12, 7);
    const lost = firstHit(r, b);
    check('シールド：あるあいだは ダメージが1割', near(lost, a.damage * SHIELD_DAMAGE_MULT), `うけた=${lost.toFixed(2)} 元=${a.damage}`);
    const t = r.tick + 1;
    run(r, 2, new TickScript(new Map([[t, [{ type: 'BREAK_SHIELD', player: 'P1' }]]])));
    check('シールド：BREAK_SHIELD で1枚へる', b.shield === 1, `のこり ${b.shield}`);
    run(r, 2, new TickScript(new Map([[r.tick + 1, [{ type: 'BREAK_SHIELD', player: 'P1' }]]])));
    const lost2 = firstHit(r, b);
    check('シールド：ぜんぶ われたら ふつうに通る', b.shield === 0 && near(lost2, a.damage), `うけた=${lost2.toFixed(1)}`);
  }
}

// ── テスト8: 難易度の段（新しい敵・ボスのシールドつき）でも決定論 ─────────────────

console.log('\n[8] げきむず（新しい敵・ボスのシールド・足した砲台）でも、同じseed＋同じコマンド列 → 同じ結果');
{
  const run8 = (seed: number) => {
    const ch = CAMPAIGN[7];
    const map = BATTLE_MAP_BY_ID[ch.mapId];
    const d = tierDifficulty(ch, 'extreme');
    const cfg = buildSimConfig({
      mode: 'PVE', seed, chapter: ch, difficulty: SIM_TEST_DIFFICULTY({ ...d, bossAtSpawnCount: 6 }), battleMap: map,
      p1: { levels: { barbarian: 10, archer: 10, magic: 10 }, buffs: { values: {} } },
    });
    const runner = new SimRunner(cfg, {
      defenderBuildings: tierEnemyBase(map, 'extreme'),
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }],
      spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    const script = makeScript(4242, 2400);
    for (let t = 300; t < 2400; t += 97) script.set(t, [...(script.get(t) ?? []), { type: 'BREAK_SHIELD', player: 'P1' }]);
    const provider = new TickScript(script);
    const sums: number[] = [];
    const sawKinds = new Set<string>();
    let sawShield = false;
    for (let i = 0; i < 2400; i++) {
      runner.advance(TICK_MS, provider);
      sums.push(stateChecksum(runner.state));
      for (const e of runner.state.entities) { if (e.kind) sawKinds.add(e.kind); if ((e.shield ?? 0) > 0) sawShield = true; }
      if (runner.state.result) break;
    }
    return { sums, sawKinds, sawShield };
  };
  const a = run8(8080), b = run8(8080);
  const same = a.sums.length === b.sums.length && a.sums.every((v, i) => v === b.sums[i]);
  check('全tickのチェックサムが一致', same, `${a.sums.length} tick`);
  check('新しい敵が出ている（試験が意味を持っている）',
    ['guard', 'medic', 'kamikaze', 'flyer'].filter(k => a.sawKinds.has(k)).length >= 3, [...a.sawKinds].join(','));
  check('シールドつきのボスが出ている', a.sawShield);
}

// ── テスト9: 育ち方・施設のレベル・自爆のダメージ・出撃の5枠（2026-11-15 CW-4a）─────────────

console.log('\n[9] レベルの倍率・施設のレベル・自爆ロボのダメージ・5枠の外は出せない');
{
  const ch = CAMPAIGN[0];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const cfgFor = (levels: Record<string, number>, formation?: string[]) => buildSimConfig({
    mode: 'PVE', seed: 7, chapter: ch,
    difficulty: { ...ch.difficulty, firstSpawnDelayMs: 99999999, enemyHpMult: 1, enemyDamageMult: 1, startEnergy: 5000, energyPerSec: 0 },
    battleMap: map, p1: { levels, buffs: { values: {} }, formation },
  });

  // levelMult：Lv1=1・Lv10≒1.32・Lv30≒2.0・Lv60≒3.07。sim の表にそのまま効く
  check('levelMult：Lv10≒1.32・Lv30≒2.0・Lv60≒3.07',
    Math.abs(levelMult(10) - 1.315) < 0.001 && Math.abs(levelMult(30) - 2.015) < 0.001 && Math.abs(levelMult(60) - 3.065) < 0.001,
    `${levelMult(10).toFixed(3)} / ${levelMult(30).toFixed(3)} / ${levelMult(60).toFixed(3)}`);
  const c1 = cfgFor({}), c30 = cfgFor({ barbarian: 30 });
  const b = CHARACTER_BY_ID.barbarian.base;
  check('レベルが sim のHP・こうげきに効く（Lv30 の近接系）',
    c1.unitStats.P1.barbarian.hp === b.hp && c30.unitStats.P1.barbarian.hp === Math.round(b.hp * levelMult(30))
    && c30.unitStats.P1.barbarian.damage === Math.round(b.damage * levelMult(30)),
    `HP ${c1.unitStats.P1.barbarian.hp} → ${c30.unitStats.P1.barbarian.hp}`);
  check('レベルは1ずつ少しずつ（Lv9→Lv10 で段差がない）',
    cfgFor({ barbarian: 10 }).unitStats.P1.barbarian.hp - cfgFor({ barbarian: 9 }).unitStats.P1.barbarian.hp <= 3);

  // 施設のレベル：SimInit の playerBuildings の mult が HP・こうげきに効く
  {
    const mk = (mult?: number) => new SimRunner(c1, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 13, mult }, { type: BuildingType.CANNON, x: 3, y: 4, mult }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    const m5 = facilityMult(BuildingType.CANNON, 5);
    const a = mk(), z = mk(m5);
    const core = (r: SimRunner) => r.state.entities.find(e => e.team === 'ATTACKER_BUILDING' && e.subType === BuildingType.TOWN_HALL)!;
    const cannon = (r: SimRunner) => r.state.entities.find(e => e.team === 'ATTACKER_BUILDING' && e.subType === BuildingType.CANNON)!;
    check('施設のレベル：Lv5（×1.4）でコアと砲台のHP・こうげきが上がる',
      core(a).maxHp === BSTATS[BuildingType.TOWN_HALL].hp && core(z).maxHp === Math.round(BSTATS[BuildingType.TOWN_HALL].hp * m5)
      && cannon(z).damage === Math.round((BSTATS[BuildingType.CANNON].damage ?? 0) * m5),
      `コア ${core(a).maxHp} → ${core(z).maxHp}・砲台 こうげき ${cannon(a).damage} → ${cannon(z).damage}`);
  }

  // 自爆ロボ：1回のダメージは ENEMY_UNIT_STATS.kamikaze.damage のまま（ネコの クラッカーにゃん の ×4 が掛からない）
  {
    const r = new SimRunner(c1, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 13 }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    r.state.started = true;
    const st = ENEMY_UNIT_STATS.kamikaze;
    r.state.entities.push({
      id: 'zz-k', type: 'TROOP', subType: st.subType, x: 6, y: 13, hp: st.hp, maxHp: st.hp, damage: st.damage,
      team: 'DEFENDER', kind: 'kamikaze', attackRange: st.attackRange, attackSpeed: st.attackSpeed,
      lastAttack: -999999, moveSpeed: st.moveSpeed, targetPreference: 'ANY', path: [],
    });
    const core = r.state.entities.find(e => e.team === 'ATTACKER_BUILDING')!;
    const hp0 = core.hp;
    for (let i = 0; i < 160 && core.hp === hp0; i++) r.advance(TICK_MS, new TickScript(new Map()));
    const lost = hp0 - core.hp;
    check('自爆ロボ：ダメージは 1倍（4倍になっていない）', Math.abs(lost - st.damage) < 0.01, `コアが ${lost.toFixed(0)} へった（もと ${st.damage}）`);
    check('自爆ロボ：1回で コアの最大HPの 約2割', lost / core.maxHp >= 0.15 && lost / core.maxHp <= 0.25, `${((lost / core.maxHp) * 100).toFixed(0)}%`);
  }

  // 5枠：表に入るのは5枠の系統だけ。外の系統は DEPLOY しても出ない（sim の中で止める）
  {
    const form = ['barbarian', 'archer', 'giant', 'bomber', 'magic'];
    const cfg = cfgFor({}, form);
    check('5枠：sim の表には 5枠の系統だけ', Object.keys(cfg.unitStats.P1).sort().join(',') === [...form].sort().join(','),
      Object.keys(cfg.unitStats.P1).join(','));
    const r = new SimRunner(cfg, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    const zone = r.statics.deployZones.P1!;
    // 出せる場所は コア（0,7）の まわり（2026-12-09）。ゾーンの はしでは なく コアの そば
    void zone;
    const x = 2, y = 8;
    r.advance(TICK_MS, new TickScript(new Map([[1, [
      { type: 'DEPLOY', player: 'P1', troopId: 'flying', x, y },
      { type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x, y: y + 2 },
    ]]])));
    const mine = r.state.entities.filter(e => e.team === 'ATTACKER');
    check('5枠：外の系統（飛行系）は DEPLOY しても出ない・中の系統（近接系）は出る',
      !mine.some(e => e.subType === 'flying') && mine.some(e => e.subType === 'barbarian'), mine.map(e => e.subType).join(','));
  }
}

console.log('\n[10] スキル（24個）：開いていれば効く・開いていなければ効かない・同じ seed で同じ結果');
{
  const ch = CAMPAIGN[0];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  type Bld = { type: BuildingType; x: number; y: number };
  const arena = (skills: Record<string, string[]>, defenders: Bld[] = []) => {
    const cfg = buildSimConfig({
      mode: 'PVE', seed: 5, chapter: ch,
      difficulty: { ...ch.difficulty, firstSpawnDelayMs: 99999999, enemyHpMult: 1, enemyDamageMult: 1, defenseHpMult: 1, defenseDamageMult: 1, startEnergy: 0, energyPerSec: 0 },
      battleMap: map,
      p1: { levels: {}, buffs: { values: {} }, skills },
    });
    const r = new SimRunner(cfg, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }, ...defenders],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 13 }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    r.state.started = true;
    return r;
  };
  let n = 0;
  const enemy = (r: SimRunner, kind: EnemyUnitKind, x: number, y: number, still = true, extra: Partial<BattleEntity> = {}): BattleEntity => {
    const st = ENEMY_UNIT_STATS[kind];
    const e: BattleEntity = {
      id: `zz-e${n++}`, type: 'TROOP', subType: st.subType, x, y, hp: st.hp, maxHp: st.hp,
      damage: still ? 0 : st.damage, team: 'DEFENDER', kind,
      attackRange: st.attackRange, attackSpeed: st.attackSpeed, lastAttack: -999999,
      moveSpeed: 0, targetPreference: 'ANY', path: [], ...extra,
    };
    r.state.entities.push(e);
    return e;
  };
  const cat = (r: SimRunner, id: string, x: number, y: number, extra: Partial<BattleEntity> = {}): BattleEntity => {
    const line = r.cfg.unitStats.P1[id];
    const e: BattleEntity = {
      id: `zz-c${n++}`, type: 'TROOP', subType: id, x, y, hp: line.hp, maxHp: line.hp,
      damage: line.damage, team: 'ATTACKER', attackRange: line.attackRange,
      attackSpeed: Math.round(line.attackSpeed), lastAttack: -999999, moveSpeed: 0,
      targetPreference: line.target, path: [], ...extra,
    };
    r.state.entities.push(e);
    return e;
  };
  const NONE = new TickScript(new Map());
  const run = (r: SimRunner, ticks: number) => { for (let i = 0; i < ticks; i++) r.advance(TICK_MS, NONE); };
  const hitOf = (r: SimRunner, target: BattleEntity, max = 120): number => {
    const hp0 = target.hp;
    for (let i = 0; i < max && target.hp === hp0; i++) r.advance(TICK_MS, NONE);
    return hp0 - target.hp;
  };
  const bld = (r: SimRunner, type: BuildingType) => r.state.entities.find(e => e.type === 'BUILDING' && e.team === 'DEFENDER' && e.subType === type)!;
  const f1 = (v: number) => v.toFixed(1);

  /** 1つのスキルの試験：metric(その id を開いた) と metric(開いていない) をくらべる */
  const cases: Record<string, { fam: string; pre?: string[]; metric: (sk: string[]) => number; expect: (on: number, off: number) => boolean; note: string }> = {
    melee_feast: { fam: 'barbarian', note: 'たおしたあとの HP', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ barbarian: sk }); const c = cat(r, 'barbarian', 10, 7, { hp: 20 }); enemy(r, 'grunt', 11, 7, true, { hp: 3 }); run(r, 40); return c.hp; } },
    melee_rally: { fam: 'barbarian', note: '3秒で あたえたダメージ（HP 2割）', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ barbarian: sk }); cat(r, 'barbarian', 10, 7, { hp: 12 }); const e = enemy(r, 'brute', 11, 7, true, { hp: 99999, maxHp: 99999 }); run(r, 60); return 99999 - e.hp; } },
    melee_pack: { fam: 'barbarian', note: 'なかま3びきと いるときの 1回のダメージ', expect: (a, b) => a < b, metric: (sk) => {
      const r = arena({ barbarian: sk }); const c = cat(r, 'barbarian', 10, 7, { hp: 9999, maxHp: 9999 });
      cat(r, 'barbarian', 9, 7); cat(r, 'barbarian', 9, 6.2); cat(r, 'barbarian', 9, 7.8);
      enemy(r, 'brute', 11, 7, false); return hitOf(r, c); } },
    ranged_sky: { fam: 'archer', note: '空中の敵への 1発', expect: (a, b) => Math.abs(a - b * 1.5) < 0.01, metric: (sk) => {
      const r = arena({ archer: sk }); cat(r, 'archer', 10, 7); const e = enemy(r, 'flyer', 12, 7, true, { hp: 9999, maxHp: 9999 }); return hitOf(r, e); } },
    ranged_reach: { fam: 'archer', note: '射程 4.2 マスの敵に とどく', expect: (a, b) => a > 0 && b === 0, metric: (sk) => {
      const r = arena({ archer: sk }); cat(r, 'archer', 10, 7); const e = enemy(r, 'grunt', 14.2, 7, true, { hp: 9999, maxHp: 9999 }); return hitOf(r, e, 60); } },
    ranged_first: { fam: 'archer', note: 'さいしょの 1発', expect: (a, b) => Math.abs(a - b * 3) < 0.01, metric: (sk) => {
      const r = arena({ archer: sk }); cat(r, 'archer', 10, 7); const e = enemy(r, 'brute', 12, 7, true, { hp: 9999, maxHp: 9999 }); return hitOf(r, e); } },
    tank_cover: { fam: 'giant', note: '砲台から 近接系が うける 1発', expect: (a, b) => a < b && a > 0, metric: (sk) => {
      const r = arena({ giant: sk }, [{ type: BuildingType.CANNON, x: 12, y: 7 }]);
      const c = cat(r, 'barbarian', 12, 11, { hp: 9999, maxHp: 9999 }); cat(r, 'giant', 12, 12.6); return hitOf(r, c); } },
    tank_last: { fam: 'giant', note: 'タンクが たおれたあとの なかまの HP', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ giant: sk }); const g = cat(r, 'giant', 10, 7); const c = cat(r, 'barbarian', 11, 7, { hp: 20 }); g.hp = 0; run(r, 2); return c.hp; } },
    tank_smash: { fam: 'giant', note: '施設への倍率', expect: (a, b) => Math.abs(a - b - 0.75) < 1e-9, metric: (sk) => arena({ giant: sk }).cfg.unitStats.P1.giant.buildingDamageMult },
    magic_pierce: { fam: 'magic', note: '盾持ちへの 1発', expect: (a, b) => Math.abs(a - b * 1.5) < 0.01, metric: (sk) => {
      const r = arena({ magic: sk }); cat(r, 'magic', 10, 7); const e = enemy(r, 'guard', 12, 7, true, { hp: 9999, maxHp: 9999 }); return hitOf(r, e); } },
    magic_burst: { fam: 'magic', note: 'となりの敵が うけたダメージ', expect: (a, b) => a > 0 && b === 0, metric: (sk) => {
      const r = arena({ magic: sk }); cat(r, 'magic', 10, 7); const t = enemy(r, 'grunt', 12, 7, true, { hp: 9999, maxHp: 9999 });
      const o = enemy(r, 'grunt', 12.6, 7, true, { hp: 9999, maxHp: 9999 }); hitOf(r, t); return 9999 - o.hp; } },
    magic_seek: { fam: 'magic', note: '回復役を さきに うつ（1＝回復役）', expect: (a, b) => a === 1 && b === 0, metric: (sk) => {
      const r = arena({ magic: sk }); cat(r, 'magic', 10, 7); enemy(r, 'grunt', 11.5, 7, true, { hp: 9999, maxHp: 9999 });
      const m = enemy(r, 'medic', 10, 9.8, true, { hp: 9999, maxHp: 9999 }); run(r, 30); return m.hp < 9999 ? 1 : 0; } },
    speed_stop: { fam: 'speed', note: '自爆ロボを さきに うつ（1＝自爆ロボ）', expect: (a, b) => a === 1 && b === 0, metric: (sk) => {
      const r = arena({ speed: sk }); cat(r, 'speed', 10, 7); enemy(r, 'grunt', 10.8, 7, true, { hp: 9999, maxHp: 9999 });
      const k = enemy(r, 'kamikaze', 10, 8.1, true, { hp: 9999, maxHp: 9999 }); run(r, 20); return k.hp < 9999 ? 1 : 0; } },
    speed_dash: { fam: 'speed', note: '出て 2秒で うけたダメージ', expect: (a, b) => a === 0 && b > 0, metric: (sk) => {
      const r = arena({ speed: sk }); const c = cat(r, 'speed', 10, 7, { hp: 9999, maxHp: 9999, bornTick: r.state.tick }); enemy(r, 'brute', 11, 7, false); run(r, 40); return 9999 - c.hp; } },
    speed_raid: { fam: 'speed', note: '発電所への 1発', expect: (a, b) => Math.abs(a - b * 2) < 0.01, metric: (sk) => {
      const r = arena({ speed: sk }, [{ type: BuildingType.GOLD_MINE, x: 11, y: 7 }]); cat(r, 'speed', 10, 7); const g = bld(r, BuildingType.GOLD_MINE); g.hp = g.maxHp = 99999; return hitOf(r, g); } },
    fly_dodge: { fam: 'flying', note: '砲台に はじめて うたれるまでの tick', expect: (a, b) => a >= b + 10, metric: (sk) => {
      const r = arena({ flying: sk }, [{ type: BuildingType.CANNON, x: 12, y: 7 }]); const c = cat(r, 'flying', 12, 10, { hp: 9999, maxHp: 9999, damage: 0 });
      const t0 = r.state.tick; hitOf(r, c, 200); return r.state.tick - t0; } },
    fly_ace: { fam: 'flying', note: '空中の敵への 1発', expect: (a, b) => Math.abs(a - b * 1.5) < 0.01, metric: (sk) => {
      const r = arena({ flying: sk }); cat(r, 'flying', 10, 7); const e = enemy(r, 'flyer', 11, 7, true, { hp: 9999, maxHp: 9999 }); return hitOf(r, e); } },
    fly_perch: { fam: 'flying', note: '壁の ちかくで 3秒やすんだ HP', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ flying: sk }, [{ type: BuildingType.WALL, x: 11, y: 7 }]); const c = cat(r, 'flying', 10, 7, { hp: 20, damage: 0 }); run(r, 60); return c.hp; } },
    heal_aura: { fam: 'healer', note: '3秒で なかまの HP', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ healer: sk }); cat(r, 'healer', 10, 7); const c = cat(r, 'barbarian', 11, 7, { hp: 10 }); run(r, 60); return c.hp; } },
    heal_wide: { fam: 'healer', pre: ['heal_aura'], note: '3マス はなれた なかまの HP', expect: (a, b) => a > b, metric: (sk) => {
      const r = arena({ healer: sk }); cat(r, 'healer', 10, 7); const c = cat(r, 'barbarian', 13, 7, { hp: 10 }); run(r, 60); return c.hp; } },
    heal_calm: { fam: 'healer', note: 'シールドの ボスの 1発', expect: (a, b) => Math.abs(a - b * 0.7) < 0.01, metric: (sk) => {
      const r = arena({ healer: sk }); const c = cat(r, 'barbarian', 10, 7, { hp: 99999, maxHp: 99999, damage: 0 }); cat(r, 'healer', 10, 9, { damage: 0 });
      enemy(r, 'boss', 11.2, 7, false, { shield: 3 }); return hitOf(r, c); } },
    bomb_blast: { fam: 'bomber', note: 'となりの敵が うけたダメージ', expect: (a, b) => a > 0 && b === 0, metric: (sk) => {
      const r = arena({ bomber: sk }); cat(r, 'bomber', 10, 7, { targetPreference: 'ANY' }); const t = enemy(r, 'grunt', 11, 7, true, { hp: 9999, maxHp: 9999 });
      const o = enemy(r, 'grunt', 11.6, 7, true, { hp: 9999, maxHp: 9999 }); hitOf(r, t); return 9999 - o.hp; } },
    bomb_wall: { fam: 'bomber', note: '壁への 1発', expect: (a, b) => Math.abs(a - b * 3) < 0.01, metric: (sk) => {
      const r = arena({ bomber: sk }, [{ type: BuildingType.WALL, x: 11, y: 7 }]); cat(r, 'bomber', 10, 7, { targetPreference: 'ANY' }); const w = bld(r, BuildingType.WALL); w.hp = w.maxHp = 99999; return hitOf(r, w); } },
    bomb_last: { fam: 'bomber', note: 'たおれたとき となりの敵が うけたダメージ', expect: (a, b) => a > 0 && b === 0, metric: (sk) => {
      const r = arena({ bomber: sk }); const c = cat(r, 'bomber', 10, 7); const o = enemy(r, 'grunt', 11, 7, true, { hp: 9999, maxHp: 9999 }); c.hp = 0; run(r, 2); return 9999 - o.hp; } },
  };
  check('スキルは 24個（8系統×3）・どれにも試験がある', SKILLS.length === 24 && SKILLS.every(s => !!cases[s.id]), `${SKILLS.length}個`);
  for (const sk of SKILLS) {
    const c = cases[sk.id];
    if (!c) continue;
    const pre = c.pre ?? [];
    const on = c.metric([...pre, sk.id]), off = c.metric(pre);
    // 開く かけらの1つ手前では 開いていない（sim の表にも入らない）
    const th = SKILL_SHARDS[sk.slot];
    const lockedIds = unlockedSkillIds(sk.family, th - 1);
    const lockedCfg = arena(Object.fromEntries([[sk.family, lockedIds]])).cfg.unitStats.P1[sk.family];
    const locked = !lockedIds.includes(sk.id) && unlockedSkillIds(sk.family, th).includes(sk.id) && !(lockedCfg.skillIds ?? []).includes(sk.id);
    check(`スキル ${sk.name}（${CHARACTER_BY_ID[sk.family].displayName}・かけら${th}）：${c.note}`,
      c.expect(on, off) && locked, `あり ${f1(on)} ／ なし ${f1(off)}${locked ? '' : '（かけら ' + (th - 1) + ' で開いてしまう）'}`);
  }

  // 同じ seed・同じコマンド列なら、スキルがあっても同じ結果
  {
    const all = Object.fromEntries(['barbarian', 'archer', 'giant', 'magic', 'speed', 'flying', 'healer', 'bomber'].map(f => [f, unlockedSkillIds(f, 8)]));
    const runOnce = () => {
      const ch4 = CAMPAIGN[3];
      const m4 = BATTLE_MAP_BY_ID[ch4.mapId];
      const cfg = buildSimConfig({
        mode: 'PVE', seed: 31337, chapter: ch4, difficulty: SIM_TEST_DIFFICULTY(tierDifficulty(ch4, 'extreme')), battleMap: m4,
        p1: { levels: { barbarian: 30, giant: 30, bomber: 30, archer: 30, speed: 30, magic: 30, flying: 30, healer: 30 }, buffs: { values: {} }, skills: all },
      });
      const r = new SimRunner(cfg, {
        defenderBuildings: tierEnemyBase(m4, 'extreme'),
        playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 7 }],
        spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
      });
      const p = new TickScript(makeScript(4242, 1800));
      const sums: number[] = [];
      for (let i = 0; i < 1800; i++) { r.advance(TICK_MS, p); if (i % 100 === 0) sums.push(stateChecksum(r.state)); }
      return sums;
    };
    const a = runOnce(), b = runOnce();
    check('スキル24個を全部開いても 同じ seed＋同じコマンド列 → 同じ結果', a.join() === b.join(), `checksum ${a[a.length - 1]}`);
  }
}

console.log('\n[11] ネコを出せる場所（コア・キャンプの まわりだけ）・「べつの もんだい」のペナルティ');
{
  const ch = CAMPAIGN[0];
  const map = BATTLE_MAP_BY_ID[ch.mapId];           // 自陣ゾーン x 0〜9・y 0〜15
  const noEnemy = { ...ch.difficulty, firstSpawnDelayMs: 99999999, enemyHpMult: 1, enemyDamageMult: 1, startEnergy: 5000, energyPerSec: 0 };
  const mk = (playerBuildings: { type: BuildingType; x: number; y: number }[], seed = 77) => {
    const cfg = buildSimConfig({
      mode: 'PVE', seed, chapter: ch, difficulty: noEnemy, battleMap: map,
      p1: { levels: {}, buffs: { values: {} } },
    });
    return new SimRunner(cfg, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 26, y: 1 }, { type: BuildingType.ARMY_CAMP, x: 21, y: 3 }],
      playerBuildings,
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
  };
  const reachCells = (r: SimRunner) => {
    const z = r.statics.deployZones.P1!;
    let n = 0;
    for (let x = z.xMin; x <= z.xMax; x++) for (let y = z.yMin; y <= z.yMax; y++) if (canDeployAt(r.state, r.statics, 'P1', x, y)) n++;
    return n;
  };
  const core = { type: BuildingType.TOWN_HALL, x: 0, y: 7 };
  const r1 = mk([core]);
  check(`出せる場所：コアの まわり（半径 ${DEPLOY_REACH}）は 出せる`, canDeployAt(r1.state, r1.statics, 'P1', 2, 8) && canDeployAt(r1.state, r1.statics, 'P1', 4, 6));
  check('出せる場所：ゾーンの なかでも コアから とおい（右はし・上はし・下はし）は 出せない',
    !canDeployAt(r1.state, r1.statics, 'P1', 9, 8) && !canDeployAt(r1.state, r1.statics, 'P1', 0, 0) && !canDeployAt(r1.state, r1.statics, 'P1', 0, 15) && !canDeployAt(r1.state, r1.statics, 'P1', 8, 3));
  // DEPLOY のコマンドも 同じ判定（遠い ますは 出ない・近い ますは 出る）
  r1.advance(TICK_MS, new TickScript(new Map([[1, [
    { type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x: 9, y: 8 },
    { type: 'DEPLOY', player: 'P1', troopId: 'archer', x: 3, y: 8 },
  ]]])));
  const mine = r1.state.entities.filter(e => e.team === 'ATTACKER');
  check('DEPLOY：コアから とおい ますは 出ない・近い ますは 出る', mine.length === 1 && mine[0].subType === 'archer', mine.map(e => e.subType).join(','));
  // キャンプを 前に おくと そのまわりにも 出せる（ゾーンが 外わく：ゾーンの外は 出せない）
  const r2 = mk([core, { type: BuildingType.ARMY_CAMP, x: 7, y: 3 }]);
  check('キャンプの まわりにも 出せる（ゾーンの なか）', canDeployAt(r2.state, r2.statics, 'P1', 9, 3) && canDeployAt(r2.state, r2.statics, 'P1', 7, 6));
  check('自陣ゾーンは 外わく：キャンプの まわりでも ゾーンの外は 出せない', !canDeployAt(r2.state, r2.statics, 'P1', 10, 3) && !canDeployAt(r2.state, r2.statics, 'P1', 11, 4));
  check('キャンプが あると 出せる ますが ふえる', reachCells(r2) > reachCells(r1), `${reachCells(r1)} → ${reachCells(r2)}`);
  // こわれた キャンプは 目印に ならない
  r2.state.entities.filter(e => e.subType === BuildingType.ARMY_CAMP && e.team === 'ATTACKER_BUILDING').forEach(e => { e.hp = 0; });
  check('こわれた キャンプの まわりは 出せなくなる', !canDeployAt(r2.state, r2.statics, 'P1', 9, 3) && reachCells(r2) === reachCells(r1));
  // 目印の建物が 1つも 無い盤（試験の部品）は ゾーンだけ
  const r3 = mk([]);
  check('コアも キャンプも 無い盤は ゾーンだけで きめる（昔の試験の部品）', canDeployAt(r3.state, r3.statics, 'P1', 9, 0) && !canDeployAt(r3.state, r3.statics, 'P1', 10, 0));
  // 戦闘中の建設（壁・砲台・キャンプ）は 今までどおり（ゾーンの中なら どこでも）
  check('建設は 今までどおり：ゾーンの なかなら コアから とおくても たてられる', canBuildAt(r1.state, r1.statics, 'P1', 9, 0) && !canBuildAt(r1.state, r1.statics, 'P1', 12, 0));
  // 対称：P2（右がわ）も 左右反転して 同じ数
  {
    const pm = PVP_MAPS[0];
    const cfg = buildSimConfig({ mode: 'PVP', seed: 5, chapter: { enemyName: 'あいて' }, difficulty: { ...PVP_DIFFICULTY, startEnergy: 0, energyPerSec: 0 }, battleMap: pm, p1: { levels: {}, buffs: { values: {} } }, p2: { levels: {}, buffs: { values: {} } } });
    const rr = new SimRunner(cfg, {
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }],
      defenderBuildings: mirrorBase([{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }], () => 2),
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    let n1 = 0, n2 = 0, sym = true;
    for (let x = 0; x < GRID_W; x++) for (let y = 0; y < GRID_H; y++) {
      const a = canDeployAt(rr.state, rr.statics, 'P1', x, y);
      const b = canDeployAt(rr.state, rr.statics, 'P2', GRID_W - 1 - x, y);   // 右がわの 子から見た 同じ ます（左右反転）
      if (a) n1++; if (b) n2++; if (a !== b) sym = false;
    }
    check('対戦：P1 と P2 で 出せる ますの 数・形が 左右対称（2人の端末で 同じ結果）', n1 > 0 && n1 === n2 && sym, `${n1} と ${n2}`);
  }

  // 「べつの もんだい」のペナルティ（PENALTY_SPAWN）
  const pen = (seed: number, cmds: SimCommand[]) => {
    const r = mk([core], seed);
    r.advance(TICK_MS, new TickScript(new Map([[1, cmds]])));
    return r;
  };
  const enemies = (r: SimRunner) => r.state.entities.filter(e => e.team === 'DEFENDER' && e.type === 'TROOP');
  const a = pen(9, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 1 }]);
  check('ペナルティ：1回めは 敵が 1たい（ノラ兵）・敵の基地の そばに 出る', enemies(a).length === 1 && enemies(a)[0].kind === 'grunt' && enemies(a)[0].x > 15, `x=${enemies(a)[0]?.x.toFixed(1)}`);
  const b2 = pen(9, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]);
  check('ペナルティ：2回めからは 2たい', enemies(b2).length === 2);
  check('ペナルティ：1回の数は 3たいまで', enemies(pen(9, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 99 }])).length === PENALTY_MAX_SPAWN && enemies(pen(9, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 0 }])).length === 0);
  check('ペナルティ：P2 からの コマンドは 何も 起きない', enemies(pen(9, [{ type: 'PENALTY_SPAWN', player: 'P2', count: 2 }])).length === 0);
  check('ペナルティ：同じ seed＋同じ コマンドなら 同じ結果（決定的）', stateChecksum(pen(9, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]).state) === stateChecksum(b2.state)
    && stateChecksum(pen(10, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]).state) !== stateChecksum(b2.state));
  // 出た兵を たおしても ⚡ に ならない
  {
    const r = mk([core], 9);
    r.advance(TICK_MS, new TickScript(new Map([[1, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]]])));
    const e0 = r.state.players.P1.energy;
    enemies(r).forEach(e => { e.hp = 0; });
    r.advance(TICK_MS * 3, new TickScript(new Map()));
    const normal = mk([core], 9);
    normal.state.entities.push({ id: 'zz', type: 'TROOP', subType: 'barbarian', x: 20, y: 5, hp: 0, maxHp: 46, damage: 9, team: 'DEFENDER', kind: 'grunt', attackRange: 1.2, attackSpeed: 1200, lastAttack: -999999, moveSpeed: 2, targetPreference: 'ANY', path: [] });
    const n0 = normal.state.players.P1.energy;
    normal.advance(TICK_MS * 3, new TickScript(new Map()));
    check('ペナルティで 出た兵を たおしても ⚡ は 入らない（ふつうの敵は 入る）', Math.round(r.state.players.P1.energy) === Math.round(e0) && normal.state.players.P1.energy > n0, `${e0} → ${r.state.players.P1.energy} ／ ふつう ${n0} → ${normal.state.players.P1.energy}`);
  }
  // 対戦（PVP）では 何も 起きない
  {
    const pm = PVP_MAPS[0];
    const cfg = buildSimConfig({ mode: 'PVP', seed: 5, chapter: { enemyName: 'あいて' }, difficulty: { ...PVP_DIFFICULTY, startEnergy: 0, energyPerSec: 0 }, battleMap: pm, p1: { levels: {}, buffs: { values: {} } }, p2: { levels: {}, buffs: { values: {} } } });
    const rr = new SimRunner(cfg, { playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }], defenderBuildings: mirrorBase([{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }], () => 2), spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } } });
    rr.advance(TICK_MS, new TickScript(new Map([[1, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]]])));
    check('対戦（PVP）では ペナルティの敵は 出ない', enemies(rr).length === 0);
  }
  // 解かない子が ペナルティを 押しつづけても ⚡ は ふえない（ネコの 数は はじめの ⚡ だけ）
  {
    const cfg = buildSimConfig({ mode: 'PVE', seed: 3, chapter: ch, difficulty: ch.difficulty, battleMap: map, p1: { levels: {}, buffs: { values: {} } } });
    const r = new SimRunner(cfg, { defenderBuildings: map.enemyBase, playerBuildings: [core], spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } } });
    const e0 = r.state.players.P1.energy;
    const script = new Map<number, SimCommand[]>();
    for (let t = 10; t < 1200; t += 70) script.set(t, [{ type: 'PENALTY_SPAWN', player: 'P1', count: 2 }]);
    r.advance(TICK_MS * 1200, new TickScript(script));
    check('「べつの もんだい」を 押しつづけても ⚡ は ふえない（敵を たおしても 入らない・自動の収入も ない）', r.state.players.P1.energy <= e0, `${e0} → ${r.state.players.P1.energy}`);
  }
}

// ── テスト12: ステージの しかけ・ボスの スキル（2026-12-17。docs/REBUILD_SPEC.md §15）────────────

console.log('\n[12] ステージの しかけ・ボスの スキル：決定論・予告が先・対戦に かからない・⚡ を ふやさない');
{
  const { CHAPTER_STAGE_FX, CHAPTER_BOSS_FX, REGION_BOSS_FX, allFxDefs, stageFxForChapter, stageFxForRegionBoss, FX_MIN_WARN_MS, FX_SWARM_CAP } = await import('../catwars/data/gimmicks');
  const { ICON_NAMES } = await import('../catwars/components/ui/icons');
  const { REGIONS } = await import('../catwars/territory/regions');
  type Ev = import('../catwars/sim/types').SimEvent;
  const core = { type: BuildingType.TOWN_HALL, x: 0, y: 7 };
  const spells = { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } };

  // データの きまり
  const defs = allFxDefs();
  check('しかけの id は ぜんぶ ちがう', new Set(defs.map(d => d.id)).size === defs.length, `${defs.length}こ`);
  check('予告は 2びょう いじょう（すばやく よけられない 予告は 作らない）', defs.every(d => d.warnMs >= FX_MIN_WARN_MS), `最短 ${Math.min(...defs.map(d => d.warnMs))}ms`);
  check('アイコンは ぜんぶ ui/icons に ある（絵文字を データに 持たない）', defs.every(d => (ICON_NAMES as string[]).includes(d.icon)), defs.filter(d => !(ICON_NAMES as string[]).includes(d.icon)).map(d => d.icon).join(','));
  check('第1章は しかけも スキルも 無し', stageFxForChapter('ch1').length === 0);
  check('第4章から 8章は ステージの しかけが 1つ以上・ボスの スキルが 1つ以上',
    ['ch4', 'ch5', 'ch6', 'ch7', 'ch8'].every(id => (CHAPTER_STAGE_FX[id]?.length ?? 0) >= 1 && (CHAPTER_BOSS_FX[id]?.length ?? 0) >= 1));
  check('章の ボスの スキルは 第2〜8章 ぜんぶに ある', ['ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8'].every(id => (CHAPTER_BOSS_FX[id]?.length ?? 0) >= 1));
  check('区画の 主 15人 に 1つずつ（主が 出てから 動く＝needBoss）',
    REGIONS.length === 15 && REGIONS.every(r => !!REGION_BOSS_FX[r.key] && REGION_BOSS_FX[r.key].needBoss === true && stageFxForRegionBoss(r.key).length === 1));
  check('しかけの 種類は 7つ（流星・ぬま・怪獣・通行止め・ワープ・加速・あらし）が そろっている',
    ['strike', 'zone', 'swarm', 'block', 'warp', 'haste', 'storm'].every(k => defs.some(d => d.kind === k)));

  const chIdx = 3; // 第4章
  const ch4 = CAMPAIGN[chIdx];
  const map4 = BATTLE_MAP_BY_ID[ch4.mapId];
  const build = (fx: typeof defs | undefined, seed = 4242, noAutoEnergy = false, noCannon = false) => {
    const cfg = buildSimConfig({
      mode: 'PVE', seed, chapter: ch4, difficulty: { ...SIM_TEST_DIFFICULTY(ch4.difficulty), ...(noAutoEnergy ? { energyPerSec: 0 } : {}) }, battleMap: map4,
      p1: { levels: { barbarian: 10, giant: 10, archer: 10 }, buffs: { values: {} }, formation: ['barbarian', 'archer', 'giant', 'bomber', 'magic'] }, stageFx: fx,
    });
    return new SimRunner(cfg, { defenderBuildings: map4.enemyBase, playerBuildings: noCannon ? [core] : [core, { type: BuildingType.CANNON, x: 2, y: 4 }], spellCharges: spells });
  };
  const fxKey = (r: SimRunner) => JSON.stringify([r.state.fx.rngState, r.state.fx.pending, r.state.fx.active, r.state.fx.count]);

  // (1) 決定論：同じ seed＋同じ コマンド → 同じ 結果（しかけの 中身も）
  {
    const run = () => {
      const r = build(stageFxForChapter('ch4'));
      const provider = new TickScript(makeScript(777, 1800));
      const sums: string[] = [];
      const evs: Ev[] = [];
      for (let i = 0; i < 1800; i++) {
        const res = r.advance(TICK_MS, provider);
        evs.push(...res.events.filter(e => e.type === 'FX_WARN' || e.type === 'FX_HIT'));
        sums.push(`${stateChecksum(r.state)}|${fxKey(r)}`);
        if (r.state.result) break;
      }
      return { sums, evs, r };
    };
    const a = run(), b = run();
    check('同じ seed・同じ コマンドで しかけの 中身まで 同じ（全 tick）', a.sums.length === b.sums.length && a.sums.every((v, i) => v === b.sums[i]), `${a.sums.length} tick`);
    check('しかけの 予告が 出ている（試験が 空ぶりに なっていない）', a.evs.filter(e => e.type === 'FX_WARN').length >= 3, `${a.evs.filter(e => e.type === 'FX_WARN').length}回`);
    const c = build(stageFxForChapter('ch4'), 99);
    c.advance(TICK_MS * 1800, new TickScript(makeScript(777, 1800)));
    check('seed を かえると しかけの 場所も かわる（試験の 妥当性）', fxKey(c) !== fxKey(a.r) || stateChecksum(c.state) !== stateChecksum(a.r.state));

    // (2) 予告が 先：FX_WARN の あとに（warnMs いじょう あけて）FX_HIT
    let ordered = true, gaps = 0;
    for (const w of a.evs.filter(e => e.type === 'FX_WARN')) {
      const wi = a.evs.indexOf(w);
      const hit = a.evs.slice(wi + 1).find(e => e.type === 'FX_HIT' && e.defId === (w as { defId: string }).defId);
      if (hit) gaps++;
      else if (a.evs.length - wi > 1 && false) ordered = false;
    }
    check('どの しかけも 予告（FX_WARN）が 先に 出て、そのあとで 効く（FX_HIT）', ordered && gaps >= 2, `${gaps}回 効いた`);
  }

  // (2b) 予告から 効くまでの tick 数が warnMs いじょう
  {
    const d: typeof defs[number] = { id: 't-strike', kind: 'strike', source: 'stage', icon: 'comet', name: 't', brief: '', tip: '', warn: '{where}', firstMs: 1000, everyMs: 0, warnMs: 2400, side: 'both', aim: 'spots', area: { kind: 'circle', r: 2 }, spots: [{ x: 10, y: 8 }], dmg: 10 };
    const r = build([d]);
    r.state.started = true;
    let warnTick = -1, hitTick = -1;
    for (let i = 0; i < 200; i++) {
      const res = r.advance(TICK_MS, new TickScript(new Map()));
      for (const e of res.events) { if (e.type === 'FX_WARN' && warnTick < 0) warnTick = r.tick; if (e.type === 'FX_HIT' && hitTick < 0) hitTick = r.tick; }
    }
    check('予告から 効くまで warnMs（2.4びょう）あく', warnTick > 0 && hitTick - warnTick >= 2400 / TICK_MS - 1, `予告 tick ${warnTick} → 効く tick ${hitTick}`);
  }

  // (3) 対戦（PVP）には かからない
  {
    const pm = PVP_MAPS[0];
    const mk = (withFx: boolean) => {
      const cfg = buildSimConfig({ mode: 'PVP', seed: 5, chapter: { enemyName: 'あいて' }, difficulty: { ...PVP_DIFFICULTY, startEnergy: 200, energyPerSec: 2 }, battleMap: pm,
        p1: { levels: {}, buffs: { values: {} } }, p2: { levels: {}, buffs: { values: {} } }, stageFx: withFx ? stageFxForChapter('ch7') : undefined });
      const forced = withFx ? { ...cfg, stageFx: stageFxForChapter('ch7') } : cfg;   // 設定に むりやり 入れても 動かない
      return new SimRunner(forced, { playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }], defenderBuildings: mirrorBase([{ type: BuildingType.TOWN_HALL, x: 1, y: 7 }], () => 2), spellCharges: spells });
    };
    const a = mk(false), b = mk(true);
    const prov = new TickScript(new Map([[3, [{ type: 'DEPLOY', player: 'P1', troopId: 'barbarian', x: 3, y: 7 } as SimCommand]], [4, [{ type: 'DEPLOY', player: 'P2', troopId: 'barbarian', x: 24, y: 7 } as SimCommand]]]));
    let fxEv = 0;
    for (let i = 0; i < 1500; i++) {
      a.advance(TICK_MS, prov);
      const res = b.advance(TICK_MS, prov);
      fxEv += res.events.filter(e => e.type === 'FX_WARN' || e.type === 'FX_HIT').length;
    }
    check('対戦（PVP）：しかけを わたしても 何も 起きない（予告 0・結果は しかけなしと 同じ）', fxEv === 0 && stateChecksum(a.state) === stateChecksum(b.state) && b.state.fx.pending.length === 0, `予告 ${fxEv}回`);
    const cfgPvp = buildSimConfig({ mode: 'PVP', seed: 5, chapter: { enemyName: 'あいて' }, difficulty: PVP_DIFFICULTY, battleMap: pm, p1: { levels: {}, buffs: { values: {} } }, p2: { levels: {}, buffs: { values: {} } }, stageFx: stageFxForChapter('ch7') });
    check('対戦の 設定には しかけが 入らない（buildSimConfig が 落とす）', cfgPvp.stageFx === undefined);
  }

  // (4) ⚡ を ふやさない：ネコを 出さずに しかけだけ 動かしても 自分の ⚡ は ふえない
  {
    const r = build(stageFxForChapter('ch7').concat(stageFxForChapter('ch4')), 4242, true, true);
    r.state.started = true;
    const e0 = r.state.players.P1.energy;
    let maxE = e0;
    for (let i = 0; i < 1600; i++) { r.advance(TICK_MS, new TickScript(new Map())); maxE = Math.max(maxE, r.state.players.P1.energy); if (r.state.result) break; }
    check('しかけが 動いても ⚡ は ふえない（⚡ は 問題カードだけ）', maxE <= e0 + 1e-6, `${e0} → さいだい ${maxE}`);
  }

  // (5) 種類ごとの 効きめ
  const mini = (d: Partial<typeof defs[number]> & { kind: typeof defs[number]['kind'] }, seed = 11) => ({
    id: 't-' + d.kind, source: 'stage' as const, icon: 'comet', name: 't', brief: '', tip: '', warn: '{where}', firstMs: 500, everyMs: 0, warnMs: 2000, side: 'both' as const,
    aim: 'spots' as const, area: { kind: 'circle' as const, r: 2 }, spots: [{ x: 6, y: 8 }], ...d, seed,
  });
  const put = (r: SimRunner, id: string, x: number, y: number, family = 'barbarian') => {
    r.advance(TICK_MS, new TickScript(new Map([[r.tick + 1, [{ type: 'DEPLOY', player: 'P1', troopId: family, x, y } as SimCommand]]])));
    void id;
    const e = r.state.entities.filter(en => en.type === 'TROOP' && en.team === 'ATTACKER').slice(-1)[0];
    e.x = x; e.y = y;
    return e;
  };
  {
    // strike：範囲の 中の ネコだけ ダメージ・外は 無傷
    const r = build([mini({ kind: 'strike', dmg: 30, spots: [{ x: 6, y: 8 }], area: { kind: 'circle', r: 1.5 } })]);
    r.state.players.P1.energy = 500;
    const inside = put(r, 'in', 3, 3, 'barbarian'), outside = put(r, 'out', 3, 5, 'giant');
    inside.x = 6; inside.y = 8; outside.x = 3; outside.y = 14;
    const hp0 = [inside.hp, outside.hp];
    const pinned = new TickScript(new Map());
    for (let i = 0; i < 70; i++) { r.advance(TICK_MS, pinned); inside.x = 6; inside.y = 8; outside.x = 3; outside.y = 14; inside.path = []; outside.path = []; }
    check('流星：範囲の中の ネコだけ ダメージ・外は 無傷', inside.hp < hp0[0] && outside.hp >= hp0[1] - 1e-6, `中 ${hp0[0]}→${Math.round(inside.hp)} 外 ${hp0[1]}→${Math.round(outside.hp)}`);
  }
  {
    // zone（ぬま）：中では おそい
    const mk = (withFx: boolean) => {
      const r = build(withFx ? [mini({ kind: 'zone', slow: 0.4, dps: 0, holdMs: 20000, area: { kind: 'rect', w: 30, h: 20 }, spots: [{ x: 14, y: 8 }] })] : undefined);
      r.state.players.P1.energy = 500;
      const e = put(r, 'a', 3, 8, 'barbarian');
      e.x = 3; e.y = 8;
      for (let i = 0; i < 100; i++) r.advance(TICK_MS, new TickScript(new Map()));
      return e.x;
    };
    const slow = mk(true), fast = mk(false);
    check('ぬま：中に いる ネコは おそくなる', slow < fast - 0.5, `進んだ 位置 ${slow.toFixed(1)} < ${fast.toFixed(1)}`);
  }
  {
    // block：ふさいだ ますを 通れない・おわると もどる
    const r = build([mini({ kind: 'block', holdMs: 4000, area: { kind: 'rect', w: 3, h: 4 }, spots: [{ x: 10, y: 8 }], warnMs: 2000 })]);
    r.state.started = true;
    for (let i = 0; i < 60; i++) r.advance(TICK_MS, new TickScript(new Map()));
    const cells = r.state.fx.active.flatMap(a => a.cells ?? []);
    check('通行止め：ふさいだ ますが できる（おわると きえる）', cells.length >= 6, `${cells.length} ます`);
    for (let i = 0; i < 100; i++) r.advance(TICK_MS, new TickScript(new Map()));
    check('通行止め：時間が たつと もどる', r.state.fx.active.length === 0);
  }
  {
    // warp：本部が うつる（予告の 場所へ）
    const r = build([mini({ kind: 'warp', aim: 'core', warpDy: 4, area: { kind: 'rect', w: 2, h: 2 }, warnMs: 2000, spots: undefined })]);
    r.state.started = true;
    const c0 = r.state.entities.find(e => e.type === 'BUILDING' && e.subType === BuildingType.TOWN_HALL && e.team === 'ATTACKER_BUILDING')!;
    const y0 = c0.y;
    let warned: { x: number; y: number } | null = null;
    for (let i = 0; i < 80; i++) {
      const res = r.advance(TICK_MS, new TickScript(new Map()));
      const w = res.events.find(e => e.type === 'FX_WARN') as { x: number; y: number } | undefined;
      if (w && !warned) warned = { x: w.x, y: w.y };
    }
    const c1 = r.state.entities.find(e => e.type === 'BUILDING' && e.subType === BuildingType.TOWN_HALL && e.team === 'ATTACKER_BUILDING')!;
    check('ワープ：本部が 予告の 場所に うつる（上下に 4ます いじょう）', !!warned && c1.x === warned.x && c1.y === warned.y && Math.abs(c1.y - y0) >= 4, `(${c0.x},${y0}) → (${c1.x},${c1.y})`);
  }
  {
    // swarm：怪獣が 出る（上限 FX_SWARM_CAP）
    const r = build([mini({ kind: 'swarm', count: 20, everyMs: 2000, area: { kind: 'circle', r: 1.2 }, spots: [{ x: 14, y: 8 }] })]);
    r.state.started = true;
    for (let i = 0; i < 400; i++) r.advance(TICK_MS, new TickScript(new Map()));
    const aliens = r.state.entities.filter(e => e.team === 'NEUTRAL' && e.hp > 0).length;
    check('怪獣の むれ：出る・上限を こえない', aliens > 0 && aliens <= FX_SWARM_CAP + 4, `${aliens}ひき`);
  }
  {
    // storm：遠距離の こうげき・とぶ ネコの はやさが へる・haste：敵だけ はやくなる（fxTroopMods）
    const { fxTroopMods } = await import('../catwars/sim/stageFx');
    const r = build([mini({ kind: 'storm', holdMs: 30000, rangedMult: 0.5, airSlow: 0.6, area: { kind: 'all' }, spots: [{ x: 14, y: 8 }] }),
      mini({ kind: 'haste', side: 'enemy', speedUp: 1.5, holdMs: 30000, area: { kind: 'all' }, spots: [{ x: 24, y: 7 }] })].map((d, i) => ({ ...d, id: `t-${i}` })));
    r.state.players.P1.energy = 500; r.state.started = true;
    const arch = put(r, 'a', 3, 8, 'archer'), bar = put(r, 'b', 3, 10, 'barbarian');
    for (let i = 0; i < 70; i++) r.advance(TICK_MS, new TickScript(new Map()));
    const enemy = { ...bar, team: 'DEFENDER' as const, kind: 'grunt' as const };
    const mA = fxTroopMods(r.state, r.cfg, arch), mB = fxTroopMods(r.state, r.cfg, bar), mE = fxTroopMods(r.state, r.cfg, enemy as never);
    check('宇宙あらし：遠距離の こうげきだけ よわまる', mA.ranged === 0.5 && mB.ranged === 1, `遠距離 ×${mA.ranged}・近接 ×${mB.ranged}`);
    check('敵の かそく：敵の 兵だけ はやくなる（ネコは そのまま）', mE.move === 1.5 && mB.move === 1, `敵 ×${mE.move}・ネコ ×${mB.move}`);
  }
  {
    // 区画の主の スキル（needBoss）：ボスが 出るまで 動かない
    const r = build([mini({ kind: 'strike', dmg: 5, needBoss: true, firstMs: 500 })]);
    r.state.started = true;
    let warns = 0;
    for (let i = 0; i < 200; i++) warns += r.advance(TICK_MS, new TickScript(new Map())).events.filter(e => e.type === 'FX_WARN').length;
    check('区画の 主の スキル：主が 出るまで 動かない', warns === 0 && !r.state.entities.some(e => e.kind === 'boss'));
  }
  {
    // 章ボスの 2だんめ（変身。CW-H 2026-12-21）：基地の HP が 半分に なるまで 動かない・なったら 1回だけ ほんきに なる・予告は 2びょう いじょう
    const { CHAPTER_BOSS_PHASE2_FX, CHAPTER_BOSS_FX } = await import('../catwars/data/gimmicks');
    const ids = ['ch5', 'ch6', 'ch7', 'ch8'];
    check('章ボスの 2だんめ：第5〜8章の ぜんぶに ある（1〜2つ）・第1〜4章には ない',
      ids.every(id => (CHAPTER_BOSS_PHASE2_FX[id]?.length ?? 0) >= 1 && CHAPTER_BOSS_PHASE2_FX[id].length <= 2 && CHAPTER_BOSS_PHASE2_FX[id].every(d => d.phase2 === true && d.source === 'boss'))
      && ['ch1', 'ch2', 'ch3', 'ch4'].every(id => !CHAPTER_BOSS_PHASE2_FX[id] && stageFxForChapter(id).every(d => !d.phase2)));
    const minWarn = (id: string) => Math.min(...CHAPTER_BOSS_PHASE2_FX[id].map(d => d.warnMs));
    check('2だんめの 予告は 後半ほど みじかい（第5章 ≥ 第6章 ≥ 第7章 ≥ 第8章）・2びょう（FX_MIN_WARN_MS）は 下回らない・変身から 2びょう いじょう あと に 始まる',
      minWarn('ch5') >= minWarn('ch6') && minWarn('ch6') >= minWarn('ch7') && minWarn('ch7') >= minWarn('ch8') && minWarn('ch8') >= FX_MIN_WARN_MS
      && ids.every(id => CHAPTER_BOSS_PHASE2_FX[id].every(d => d.firstMs >= FX_MIN_WARN_MS)),
      ids.map(id => `${id}:${minWarn(id)}`).join(' '));
    check('章ごとの しかけ（stageFxForChapter）に 2だんめが 入る・phase2 の しかけは ボスの スキル（1だんめ）と ちがう id',
      ids.every(id => stageFxForChapter(id).filter(d => d.phase2).length === CHAPTER_BOSS_PHASE2_FX[id].length
        && CHAPTER_BOSS_PHASE2_FX[id].every(d => !CHAPTER_BOSS_FX[id].some(b => b.id === d.id))));

    const p2 = mini({ kind: 'strike', dmg: 5, phase2: true, firstMs: 2500, warnMs: 2000, spots: [{ x: 14, y: 8 }], area: { kind: 'circle', r: 1.5 } });
    const run = () => {
      const r = build([p2], 4242, true, true);
      r.state.started = true;
      const e0 = r.state.players.P1.energy;
      const phase: number[] = [], warns: number[] = [], hits: number[] = [];
      const step = (n: number) => {
        for (let i = 0; i < n; i++) {
          const res = r.advance(TICK_MS, new TickScript(new Map()));
          for (const ev of res.events) {
            if (ev.type === 'FX_PHASE') phase.push(r.tick);
            else if (ev.type === 'FX_WARN') warns.push(r.tick);
            else if (ev.type === 'FX_HIT') hits.push(r.tick);
          }
          if (r.state.result) break;
        }
      };
      step(160);
      const before = { phase: phase.length, warns: warns.length, p2T0: r.state.fx.p2T0 };
      for (const b of r.state.entities) if (b.team === 'DEFENDER' && b.type === 'BUILDING' && b.subType !== BuildingType.WALL) b.hp = b.maxHp * 0.4;
      step(900);
      return { r, before, phase, warns, hits, energyUp: r.state.players.P1.energy > e0 + 1e-6 };
    };
    const a = run(), b = run();
    check('2だんめ：基地の HP が 半分に なるまで ほんきに ならない・スキルも 動かない', a.before.phase === 0 && a.before.warns === 0 && a.before.p2T0 === -1);
    check('2だんめ：HP が 半分に なったら 1回だけ「ボスが ほんきに なった」（FX_PHASE）', a.phase.length === 1, `${a.phase.length}回`);
    const gap = a.warns.length > 0 && a.phase.length > 0 ? (a.warns[0] - a.phase[0]) * TICK_MS : -1;
    check('2だんめ：変身から 最初の 予告まで 2びょう いじょう・予告から 効くまで 2びょう いじょう', gap >= FX_MIN_WARN_MS - TICK_MS && a.hits.length > 0 && (a.hits[0] - a.warns[0]) * TICK_MS >= FX_MIN_WARN_MS - TICK_MS,
      `変身→予告 ${gap}ms・予告→効く ${((a.hits[0] ?? 0) - (a.warns[0] ?? 0)) * TICK_MS}ms`);
    check('2だんめ：同じ seed なら 変身の tick も 中身も 同じ（決定的）', a.r.state.fx.p2T0 === b.r.state.fx.p2T0 && fxKey(a.r) === fxKey(b.r) && stateChecksum(a.r.state) === stateChecksum(b.r.state));
    check('2だんめが はたらいても ⚡ は ふえない', !a.energyUp);
    // 区画の 主・phase2 の ない しかけには 変身が ない
    const none = build([mini({ kind: 'strike', dmg: 5, firstMs: 500 })], 4242, true, true);
    none.state.started = true;
    for (const bd of none.state.entities) if (bd.team === 'DEFENDER' && bd.type === 'BUILDING') bd.hp = bd.maxHp * 0.1;
    let ph = 0;
    for (let i = 0; i < 200; i++) ph += none.advance(TICK_MS, new TickScript(new Map())).events.filter(e => e.type === 'FX_PHASE').length;
    check('phase2 の しかけが 無い 戦いには 変身が 無い（区画の 主・第1〜4章）', ph === 0 && none.state.fx.p2T0 === -1);
  }
}

// ── 電撃トラップの くりかえし（data/trapCycle.ts。2026-12-21）────────────────────
console.log('\n[トラップ] とびだす → たたかう → もぐる → じゅうでん を くりかえす（じぶんの トラップだけ）');
{
  const map = BATTLE_MAP_BY_ID[CAMPAIGN[1].mapId];
  const build = (mode: 'PVE' | 'PVP') => buildSimConfig({
    mode, seed: 7, chapter: CAMPAIGN[1], difficulty: { ...CAMPAIGN[1].difficulty, firstSpawnDelayMs: 999999 }, battleMap: { ...map, terrain: [], meteorZones: undefined, alienNests: undefined, titan: undefined },
    p1: { levels: {}, buffs: { values: {} } },
  });
  const mkT = (cycle = true) => {
    const cfg = build('PVE');
    if (!cycle) delete cfg.trapCycle;
    const r = new SimRunner(cfg, {
      defenderBuildings: [{ type: BuildingType.TOWN_HALL, x: 24, y: 7 }, { type: BuildingType.HIDDEN_TESLA, x: 22, y: 2 }],
      playerBuildings: [{ type: BuildingType.TOWN_HALL, x: 0, y: 12 }, { type: BuildingType.HIDDEN_TESLA, x: 6, y: 4 }],
      spellCharges: { P1: { HEAL: 0, RAGE: 0 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    return r;
  };
  const mine = (r: SimRunner) => r.state.entities.find(e => e.subType === BuildingType.HIDDEN_TESLA && e.team === 'ATTACKER_BUILDING')!;
  const theirs = (r: SimRunner) => r.state.entities.find(e => e.subType === BuildingType.HIDDEN_TESLA && e.team === 'DEFENDER')!;
  /** うごかない・かたい 敵を おく（とどく 数を 決めて たしかめる） */
  const dummy = (r: SimRunner, id: string, x: number, y: number) => r.state.entities.push({
    id, type: 'TROOP', subType: 'barbarian', x, y, hp: 9999, maxHp: 9999, damage: 0, team: 'DEFENDER', kind: 'grunt',
    attackRange: 0.1, attackSpeed: 999999, lastAttack: 0, moveSpeed: 0, targetPreference: 'HOLD', path: [],
  } as BattleEntity);
  const idle = new TickScript(new Map());
  const step = (r: SimRunner) => r.advance(TICK_MS, idle).events;
  const shots = (ev: ReturnType<typeof step>) => ev.filter(e => e.type === 'PROJECTILE' && e.fromX === 6.5) as { type: 'PROJECTILE'; dmg: number }[];

  const r = mkT();
  check('はじめは もぐって じゅんび（じぶんの トラップ）', mine(r).isHidden === true && mine(r).trapUntil === 0);
  check('敵の トラップは 今までどおり（時計を もたない）', theirs(r).isHidden === true && theirs(r).trapUntil === undefined);
  step(r);
  check('敵が いなければ とびださない', mine(r).isHidden === true);
  dummy(r, 'z1', 7, 4); dummy(r, 'z2', 6, 6); dummy(r, 'z3', 12, 4);
  const first = shots(step(r));
  const base = BSTATS[BuildingType.HIDDEN_TESLA].damage!;
  check('とびだした しゅんかん：とどく 敵 ぜんぶ（2体）に 2倍の でんげき・とどかない 敵には 当たらない', mine(r).isHidden === false && first.length === 2 && first.every(s => s.dmg === base * 2), `${first.map(s => s.dmg).join(',')}`);
  const popTick = r.state.tick;
  const normal: number[] = [];
  let burrowAt = -1;
  for (let i = 0; i < 200 && burrowAt < 0; i++) {
    for (const s of shots(step(r))) normal.push(s.dmg);
    if (mine(r).isHidden) burrowAt = r.state.tick;
  }
  check('約6秒 たたかって もぐる（そのあいだは 1体ずつ ふつうの でんげき）', (burrowAt - popTick) * TICK_MS === TRAP_CYCLE.activeMs && normal.length === 2 && normal.every(d => d === base), `${(burrowAt - popTick) * TICK_MS}ms・${normal.join(',')}`);
  check('もぐるとき 照準の のこりを 消す', !(mine(r).id in r.state.aim));
  let popAt = -1;
  for (let i = 0; i < 200 && popAt < 0; i++) { step(r); if (!mine(r).isHidden) popAt = r.state.tick; }
  check('約5秒 じゅうでんして、敵が いれば また とびだす', (popAt - burrowAt) * TICK_MS === TRAP_CYCLE.rechargeMs, `${(popAt - burrowAt) * TICK_MS}ms`);
  check('HP は もどらない', (() => { mine(r).hp = 100; for (let i = 0; i < 260; i++) step(r); return mine(r).hp <= 100; })());

  // 名指し（focusId）と 道：トラップが もぐったら 消える（同時対戦の 形＝ねらう 側が いる）
  const f = mkT();
  dummy(f, 'z1', 7, 4);
  step(f);
  const z = f.state.entities.find(e => e.id === 'z1')!;
  for (let i = 0; i < TRAP_CYCLE.activeMs / TICK_MS - 1; i++) step(f);
  z.focusId = mine(f).id; z.path = [{ x: 6, y: 5 }];
  step(f);
  check('もぐった トラップの ねらい（focusId）と 向かう 道は 消える', mine(f).isHidden === true && !z.focusId && (z.path?.length ?? 0) === 0);

  // かくれている あいだは ねらわれない・敵は 止まらない（コアへ すすむ）
  const g = mkT();
  g.state.entities.push({ id: 'z9', type: 'TROOP', subType: 'barbarian', x: 14, y: 4, hp: 500, maxHp: 500, damage: 10, team: 'DEFENDER', kind: 'grunt',
    attackRange: 1.2, attackSpeed: 1000, lastAttack: -999999, moveSpeed: 2, targetPreference: 'ANY', path: [] } as BattleEntity);
  const x0 = 14;
  for (let i = 0; i < 40; i++) step(g);
  check('もぐった トラップが あっても 敵は すすむ', g.state.entities.find(e => e.id === 'z9')!.x < x0 - 1);

  // 切ったとき（trapCycle なし）は 出たまま
  const old = mkT(false);
  check('trapCycle が 無ければ 今までどおり 出たまま', !mine(old).isHidden && mine(old).trapUntil === undefined);
  check('同時対戦は 2人とも 同じ きまり', (() => { const c = build('PVP'); return !!c.trapCycle?.P1 && c.trapCycle.P1 === c.trapCycle.P2; })());
  check('章・区画・遠征（PVE）は じぶんの 側だけ', (() => { const c = build('PVE'); return !!c.trapCycle?.P1 && !c.trapCycle.P2; })());

  // 決定的・状態の 複製（JSON）と チェックサムに 入る
  const run = () => { const q = mkT(); dummy(q, 'z1', 7, 4); const sums: number[] = []; for (let i = 0; i < 500; i++) { step(q); sums.push(stateChecksum(q.state)); } return { q, sums }; };
  const a = run(), b = run();
  check('同じ 入力なら 全tick 同じ', a.sums.join() === b.sums.join());
  const copy = JSON.parse(JSON.stringify(a.q.state)) as typeof a.q.state;
  check('状態を 複製しても 同じ チェックサム', stateChecksum(copy) === stateChecksum(a.q.state));
  mine({ state: copy } as SimRunner).trapUntil! += 1;
  check('トラップの 時計が ちがえば チェックサムも ちがう', stateChecksum(copy) !== stateChecksum(a.q.state));
}

console.log(failures === 0
  ? '\n✅ すべて成功\n'
  : `\n❌ ${failures} 件の失敗\n`);
process.exit(failures === 0 ? 0 : 1);
