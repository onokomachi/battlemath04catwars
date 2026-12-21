/**
 * 電撃トラップの くりかえし（data/trapCycle.ts）の 前と後を くらべる（2026-12-21）。
 *
 *   npx tsx scripts/trapBalance.ts              … 全部（トラップ 1・2こ × Lv1・5・10 × 第2・4・6・8章。約2分）
 *   RUNS=40 CH=4,6 LV=10 npx tsx scripts/trapBalance.ts
 *   TRAP=6000,6000,2 npx tsx scripts/trapBalance.ts  … 数を かえて くらべる（activeMs,rechargeMs,burstMult）
 *
 * くらべる 4つ：なし／前（出たまま）／後（くりかえし）／同じ 場所に 砲台（値うちの くらべ）。
 * 2つの 相手：
 *   「とかない」…敵が かならず 陣地まで 来る（発動の 回数・当てた ダメージ・こわされるまでの 時間を はかる）
 *   勝率    …第2章は「ふつう」、第4章からは「相性」（しかけが あるので 合わせない 編成は ほとんど 勝てない作り）
 * 不合格（exit 1）：発動 平均2回 未満／ダメージ合計 1.5倍 未満／とかない子が 1勝でも する。
 */
import { SimRunner } from '../catwars/sim/runner';
import { buildSimConfig } from '../catwars/sim/setup';
import { TICK_MS, TICKS_PER_SEC } from '../catwars/sim/types';
import { CAMPAIGN, tierDifficulty, withStagePressure, cardLimitFor } from '../catwars/data/campaign';
import { BATTLE_MAP_BY_ID, tierEnemyBase } from '../catwars/data/battleMaps';
import { stageFxForChapter } from '../catwars/data/gimmicks';
import { buyCost, upgradeCost, facilityMult, FACILITY_MAX_COUNT } from '../catwars/data/facilities';
import { BuildingType } from '../catwars/types';
import { BUILDING_STATS } from '../catwars/constants';
import { BotPlayer, loadoutForChapter, seedFor, smartFormation, NORMAL_SKILL, SMART_SKILL, NO_SOLVE_SKILL, type Skill, type Loadout } from './botSim';

const RUNS = Number(process.env.RUNS ?? 20);
const list = (v: string | undefined, d: number[]) => (v ? v.split(',').map(Number) : d);
const CHAPTERS = list(process.env.CH, [2, 4, 6, 8]);
const LEVELS = list(process.env.LV, [1, 5, 10]);
const COUNTS = list(process.env.N, [1, 2]);
/** 数の くらべ（無ければ data/trapCycle.ts の まま） */
const ALT = process.env.TRAP ? process.env.TRAP.split(',').map(Number) : null;

type Variant = 'none' | 'before' | 'after' | 'cannon';

/** 足す 場所（コアと 前の かべの あいだの 上下）。地形・ほかの 施設に かさなる ときは となりを さがす */
function freeSpots(chapterNo: number, kit: Loadout, n: number): { x: number; y: number }[] {
  const map = BATTLE_MAP_BY_ID[CAMPAIGN[chapterNo - 1].mapId];
  const taken = new Set(map.terrain.filter(t => t.type !== 'GRASS').map(t => `${t.x},${t.y}`));
  for (const b of kit.buildings) {
    const st = BUILDING_STATS[b.type];
    for (let dx = 0; dx < st.width; dx++) for (let dy = 0; dy < st.height; dy++) taken.add(`${b.x + dx},${b.y + dy}`);
  }
  const out: { x: number; y: number }[] = [];
  for (const [x, y] of [[4, 6], [4, 9], [4, 7], [4, 8], [3, 4], [3, 10], [5, 6], [5, 9], [2, 7], [2, 3]]) {
    if (out.length >= n) break;
    if (taken.has(`${x},${y}`)) continue;
    taken.add(`${x},${y}`);
    out.push({ x, y });
  }
  return out;
}

interface One {
  win: boolean;
  /** 足した 施設 ごと：発動の 回数・当てた ダメージ・こわされた 秒（のこった ら null） */
  units: { pops: number; dmg: number; deadAt: number | null }[];
  /** 戦いの 長さ（秒） */
  seconds: number;
}

function play(chapterNo: number, seed: number, variant: Variant, count: number, level: number, skill: Skill): One {
  const i = chapterNo - 1;
  const ch = CAMPAIGN[i];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  const kit = loadoutForChapter(i, 'normal');
  const type = variant === 'cannon' ? BuildingType.CANNON : BuildingType.HIDDEN_TESLA;
  const added = variant === 'none' ? [] : freeSpots(chapterNo, kit, count).map(p => ({ type, ...p, mult: facilityMult(type, level) }));
  const stageFx = stageFxForChapter(ch.id);
  const difficulty = withStagePressure(tierDifficulty(ch, 'normal'), ch.id, 'normal');
  const formation = skill.style === 'smart' ? smartFormation(stageFx, difficulty.unitPool) : kit.formation;
  const cfg = buildSimConfig({
    mode: 'PVE', seed, chapter: ch, difficulty, battleMap: map,
    p1: { levels: kit.levels, buffs: kit.buffs, formation, skills: kit.skills }, stageFx,
  });
  if (variant === 'before') delete cfg.trapCycle;
  else if (ALT) cfg.trapCycle = { P1: { activeMs: ALT[0], rechargeMs: ALT[1], burstMult: ALT[2] } };
  const runner = new SimRunner(cfg, {
    defenderBuildings: tierEnemyBase(map, 'normal'),
    playerBuildings: [...kit.buildings, ...added],
    spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
  });
  const special = difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
  const bot = new BotPlayer(runner, skill, seed ^ 0x5bf03635, special, cardLimitFor(ch, 'normal'), difficulty.unitPool);

  const mine = added.map(a => {
    const e = runner.state.entities.find(x => x.team === 'ATTACKER_BUILDING' && x.x === a.x && x.y === a.y)!;
    return { id: e.id, x: a.x + 0.5, y: a.y + 0.5, hidden: !!e.isHidden, pops: 0, dmg: 0, deadAt: null as number | null };
  });
  let startTick = -1;
  for (let t = 0; t < 300 * TICKS_PER_SEC; t++) {
    bot.think();
    // 1tick ずつ 進めて、弾の イベントと とびだしを 数える
    const { events } = runner.advance(TICK_MS, bot);
    const s = runner.state;
    if (s.started && startTick < 0) startTick = s.tick;
    for (const ev of events) {
      if (ev.type !== 'PROJECTILE') continue;
      const u = mine.find(m => m.x === ev.fromX && m.y === ev.fromY && m.deadAt === null);
      if (!u) continue;
      u.dmg += ev.dmg;
      // 出たままの 施設は「はじめて うった」を 1回の 発動と する
      if (variant !== 'after' && u.pops === 0) u.pops = 1;
    }
    for (const u of mine) {
      if (u.deadAt !== null) continue;
      const e = s.entities.find(x => x.id === u.id);
      if (!e || e.hp <= 0) { u.deadAt = (s.tick - Math.max(0, startTick)) / TICKS_PER_SEC; continue; }
      if (variant === 'after' && u.hidden && !e.isHidden) u.pops++;
      u.hidden = !!e.isHidden;
    }
    if (s.result) break;
  }
  return { win: runner.state.result === 'P1', units: mine, seconds: (runner.tick - Math.max(0, startTick)) / TICKS_PER_SEC };
}

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

interface Stat { fired: number; pops: number; dmg: number; life: number; dead: number; hold: number; win: number; noneWin: number }

function measure(chapterNo: number, variant: Variant, count: number, level: number): Stat {
  const winSkill = chapterNo >= 4 ? SMART_SKILL : NORMAL_SKILL;
  const none = Array.from({ length: RUNS }, (_, r) => play(chapterNo, seedFor(r), variant, count, level, NO_SOLVE_SKILL));
  const play2 = Array.from({ length: RUNS }, (_, r) => play(chapterNo, seedFor(r), variant, count, level, winSkill));
  const units = none.flatMap(g => g.units.map(u => ({ ...u, seconds: g.seconds })));
  const fired = units.filter(u => u.pops > 0);
  return {
    fired: units.length ? (fired.length / units.length) * 100 : 0,
    pops: avg(fired.map(u => u.pops)),
    // 足した ぶん 全部の 合計（1戦 あたり）
    dmg: avg(none.map(g => g.units.reduce((a, u) => a + u.dmg, 0))),
    life: avg(units.map(u => u.deadAt ?? u.seconds)),
    dead: units.length ? (units.filter(u => u.deadAt !== null).length / units.length) * 100 : 0,
    hold: avg(none.map(g => g.seconds)),
    win: (play2.filter(g => g.win).length / RUNS) * 100,
    noneWin: (none.filter(g => g.win).length / RUNS) * 100,
  };
}

/** N こ 買って Lv まで 上げた 💠（1こめから 数える） */
function spent(type: BuildingType, count: number, level: number): number {
  let c = 0;
  for (let n = 1; n <= count; n++) c += buyCost(type, n);
  for (let l = 1; l < level; l++) c += upgradeCost(type, l);
  return c;
}

console.log(`\n電撃トラップ：前（出たまま）と後（くりかえし）・砲台（各 ${RUNS}戦）`);
console.log('発動・ダメージ・こわされるまで・陣地が もつ 時間＝「とかない」の 戦い（敵が かならず 来る）。勝率＝第2章は ふつう・第4章からは 相性。\n');
console.log('章 こ Lv │ 発動した割合 前→後 │ 発動の回数 後 │ ダメージ合計 前→後（倍） 砲台 │ こわされるまで秒 前→後 砲台 │ こわれた% 前→後 │ 陣地が もつ秒 なし/前/後/砲 │ 勝率% なし/前/後/砲 │ 買い値100💠あたり 後/砲');
const all = { popsW: [] as number[], before: 0, after: 0, cannon: 0, noneWins: 0, perTrap: 0, perCannon: 0, grownTrap: 0, grownCannon: 0 };
for (const chNo of CHAPTERS) {
  const base = measure(chNo, 'none', 0, 1);
  for (const n of COUNTS) for (const lv of LEVELS) {
    const b = measure(chNo, 'before', n, lv);
    const a = measure(chNo, 'after', n, lv);
    const c = measure(chNo, 'cannon', n, lv);
    all.popsW.push(a.pops); all.before += b.dmg; all.after += a.dmg; all.cannon += c.dmg;
    all.noneWins += b.noneWin + a.noneWin + c.noneWin + base.noneWin;
    const pt = a.dmg / (spent(BuildingType.HIDDEN_TESLA, n, 1) / 100), pc = c.dmg / (spent(BuildingType.CANNON, n, 1) / 100);
    all.perTrap += pt; all.perCannon += pc;
    all.grownTrap += a.dmg / spent(BuildingType.HIDDEN_TESLA, n, lv); all.grownCannon += c.dmg / spent(BuildingType.CANNON, n, lv);
    const f = (v: number) => v.toFixed(0);
    console.log(
      `${chNo}  ${n}  ${String(lv).padStart(2)} │ ${f(b.fired)}→${f(a.fired)}% │ ${a.pops.toFixed(1)} │ ${f(b.dmg)}→${f(a.dmg)}（×${(a.dmg / Math.max(1, b.dmg)).toFixed(2)}） ${f(c.dmg)} │ ` +
      `${f(b.life)}→${f(a.life)} ${f(c.life)} │ ${f(b.dead)}→${f(a.dead)} │ ${f(base.hold)}/${f(b.hold)}/${f(a.hold)}/${f(c.hold)} │ ${f(base.win)}/${f(b.win)}/${f(a.win)}/${f(c.win)} │ ${f(pt)}/${f(pc)}`,
    );
  }
}

const ratio = all.after / Math.max(1, all.before);
const pops = avg(all.popsW);
console.log(`\n合計：発動 平均 ${pops.toFixed(2)}回・ダメージ ×${ratio.toFixed(2)}・砲台との 比（ダメージ）後/砲 ×${(all.after / Math.max(1, all.cannon)).toFixed(2)}・買い値あたり 後/砲 ×${(all.perTrap / Math.max(1e-9, all.perCannon)).toFixed(2)}・Lvまで 上げた 💠あたり 後/砲 ×${(all.grownTrap / Math.max(1e-12, all.grownCannon)).toFixed(2)}`);

// 持てる だけ ぜんぶ（砲台4・トラップ2・どちらも Lv10）でも「とかない」は 勝てない
let maxWins = 0;
for (const chNo of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const i = chNo - 1;
  const kit = loadoutForChapter(i, 'normal');
  const have = kit.buildings.filter(b => b.type === BuildingType.CANNON).length;
  const more = freeSpots(chNo, kit, FACILITY_MAX_COUNT[BuildingType.CANNON] - have + FACILITY_MAX_COUNT[BuildingType.HIDDEN_TESLA]);
  const extra = more.map((p, k) => {
    const type = k < FACILITY_MAX_COUNT[BuildingType.HIDDEN_TESLA] ? BuildingType.HIDDEN_TESLA : BuildingType.CANNON;
    return { type, ...p, mult: facilityMult(type, 10) };
  });
  const ch = CAMPAIGN[i];
  const map = BATTLE_MAP_BY_ID[ch.mapId];
  for (let r = 0; r < RUNS; r++) {
    const difficulty = withStagePressure(tierDifficulty(ch, 'normal'), ch.id, 'normal');
    const cfg = buildSimConfig({
      mode: 'PVE', seed: seedFor(r), chapter: ch, difficulty, battleMap: map,
      p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills }, stageFx: stageFxForChapter(ch.id),
    });
    const runner = new SimRunner(cfg, {
      defenderBuildings: tierEnemyBase(map, 'normal'), playerBuildings: [...kit.buildings, ...extra],
      spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } },
    });
    const bot = new BotPlayer(runner, NO_SOLVE_SKILL, seedFor(r) ^ 0x5bf03635, true, null, difficulty.unitPool);
    for (let t = 0; t < 300 * TICKS_PER_SEC && !runner.state.result; t++) { bot.think(); runner.advance(TICK_MS, bot); }
    if (runner.state.result === 'P1') maxWins++;
  }
}
console.log(`持てる だけ ぜんぶ（トラップ2・砲台4・Lv10）の「とかない」：${maxWins}勝 / ${RUNS * 8}戦\n`);

const ok = pops >= 2 && ratio >= 1.5 && all.noneWins === 0 && maxWins === 0;
console.log(ok ? '✓ 合格（発動 平均2回いじょう・ダメージ1.5倍いじょう・とかない 0勝）' : '✗ 不合格');
if (!ok) process.exit(1);
