import { SimRunner } from '../catwars/sim/runner';
import { buildSimConfig } from '../catwars/sim/setup';
import { TICK_MS, TICKS_PER_SEC } from '../catwars/sim/types';
import { CAMPAIGN, tierDifficulty, withThreat, threatMultFor, chapterBaseLevel, cardLimitFor } from '../catwars/data/campaign';
import { BATTLE_MAP_BY_ID, tierEnemyBase } from '../catwars/data/battleMaps';
import { stageFxForChapter } from '../catwars/data/gimmicks';
import { BotPlayer, BRUTE_SKILL, SMART_SKILL, NORMAL_SKILL, loadoutForChapter, smartFormation, seedFor } from './botSim';
const chNo = Number(process.env.CH ?? 4); const i = chNo - 1; const style = process.env.STYLE ?? 'brute';
const ch = CAMPAIGN[i]; const map = BATTLE_MAP_BY_ID[ch.mapId];
const base = chapterBaseLevel(ch, 'normal');
const difficulty = withThreat(tierDifficulty(ch, 'normal'), threatMultFor(base, base));
console.log('pool', difficulty.unitPool.join(','), 'base lv', base);
const kit0 = loadoutForChapter(i);
const fx = (process.env.NOFX ? [] : stageFxForChapter(ch.id)).filter(d => !process.env.ONLY || process.env.ONLY.split(',').includes(d.id));
const skill = style === 'smart' ? SMART_SKILL : style === 'normal' ? NORMAL_SKILL : { ...BRUTE_SKILL, family: process.env.FAM ?? 'archer' };
const kit = skill.style === 'smart' ? { ...kit0, formation: smartFormation(fx, difficulty.unitPool) } : kit0;
console.log('formation', kit.formation.join(','));
const cfg = buildSimConfig({ mode: 'PVE', seed: seedFor(Number(process.env.RUN ?? 0)), chapter: ch, difficulty, battleMap: map,
  p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills }, stageFx: fx });
const runner = new SimRunner(cfg, { defenderBuildings: tierEnemyBase(map, 'normal'), playerBuildings: kit.buildings, spellCharges: { P1: { HEAL: 2, RAGE: 2 }, P2: { HEAL: 0, RAGE: 0 } } });
const special = difficulty.unitPool.some(k => k === 'flyer' || k === 'guard' || k === 'medic' || k === 'kamikaze');
const bot = new BotPlayer(runner, skill, seedFor(Number(process.env.RUN ?? 0)) ^ 0x5bf03635, special, cardLimitFor(ch, 'normal'), difficulty.unitPool);
let lastMine = 0;
for (let t = 0; t < 300 * TICKS_PER_SEC; t++) {
  if (process.env.TRACE) console.error("t", runner.tick);
  bot.think();
  const r = runner.advance(TICK_MS, bot);
  for (const e of r.events) if (e.type === 'FX_WARN' || e.type === 'FX_HIT') {
    const mine = runner.state.entities.filter(x => x.team === 'ATTACKER' && x.type === 'TROOP' && x.hp > 0).length;
    const ene = runner.state.entities.filter(x => x.team === 'DEFENDER' && x.type === 'TROOP' && x.hp > 0).length;
    console.log((runner.tick / TICKS_PER_SEC).toFixed(1) + 's', e.type, e.defId, (e as any).text ?? '', `mine=${mine} ene=${ene}`);
  }
  for (const x of runner.state.entities) if (!Number.isFinite(x.x) || !Number.isFinite(x.y) || Math.abs(x.x) > 60 || Math.abs(x.y) > 40) { console.log('BAD', runner.tick, x.id, x.team, x.subType, x.kind, x.x, x.y, x.hp, x.moveSpeed, x.targetPreference, JSON.stringify(x.customTarget), JSON.stringify(x.path?.slice(0,3))); process.exit(1); }
  if (runner.state.result || (process.env.STOP && runner.tick > Number(process.env.STOP) * 20)) break;
}
console.log('result', runner.state.result, (runner.tick / TICKS_PER_SEC).toFixed(0) + 's problems', bot.problems);
console.log(runner.state.entities.filter(x => x.type === 'TROOP').slice(0, 8).map(x => `${x.team[0]}:${x.subType}${x.kind ? '/' + x.kind : ''} hp${Math.round(x.hp)}/${Math.round(x.maxHp)} spd${x.moveSpeed} @${x.x.toFixed(1)},${x.y.toFixed(1)}`).join('\n'));
