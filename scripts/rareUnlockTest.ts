/**
 * ボスの 宇宙ネコを なかまに する 条件（catwars/collection/rareUnlock.ts）の 試験。  npm run test:rare
 */
import {
  RARE_RULES, RARE_RULE_BY_ID, DEMO_RARE_COST, rareStatus, flagsNeededFor, rarityOfFamily, type RareInput,
} from '../catwars/collection/rareUnlock';
import { CHARACTERS } from '../catwars/data/characters';
import { CAMPAIGN } from '../catwars/data/campaign';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

const bosses = CHARACTERS.filter((c) => c.id.startsWith('boss')).map((c) => c.id).sort();
check(JSON.stringify(RARE_RULES.map((r) => r.id).sort()) === JSON.stringify(bosses), `ボスの 系統 ${bosses.length}体 ぜんぶに 条件が ある`);
check(RARE_RULES.every((r) => CAMPAIGN.some((c) => c.id === r.chapterId && c.no === r.chapterNo)), '条件の 章は ある章（id と 番号が 合う）');
for (const [id, ch, flags, cost] of [['boss_artillery', 4, 2, 3000], ['boss_titan', 6, 4, 6000], ['boss_overlord', 8, 7, 12000]] as const) {
  const r = RARE_RULE_BY_ID[id];
  check(r.chapterNo === ch && r.flags === flags && r.cost === cost, `${id}：第${ch}章＋区画 ${flags}＋💠${cost}`);
}

const dark = RARE_RULE_BY_ID.boss_overlord;
const full: RareInput = { owned: false, demo: false, clearedChapters: ['ch8'], flags: 7, available: 15, credits: 12000 };
check(rareStatus(dark, full).canBuy, 'ぜんぶ 満たすと 買える');
check(!rareStatus(dark, { ...full, clearedChapters: ['ch1', 'ch7'] }).canBuy, '章が まだ → 買えない');
check(!rareStatus(dark, { ...full, flags: 6 }).canBuy, '区画が 1こ 足りない → 買えない');
check(!rareStatus(dark, { ...full, credits: 11999 }).canBuy, '💠が 足りない → 買えない');
check(rareStatus(dark, { ...full, credits: 11999 }).conditions.find((c) => c.key === 'credit')?.now === 'あと 1', 'あと いくつ（💠）');
check(rareStatus(dark, { ...full, flags: 5 }).conditions.find((c) => c.key === 'region')?.now === 'いま 5こ・あと 2こ', 'あと いくつ（区画）');
check(!rareStatus(dark, { ...full, available: null }).canBuy, '区画が 読めない → 買えない（閉じる）');
check(!rareStatus(dark, { ...full, available: null, flags: 15 }).canBuy, '旗が たくさん あっても 読めなければ 買えない');
check(flagsNeededFor(dark, 3) === 3 && flagsNeededFor(dark, 15) === 7 && flagsNeededFor(dark, 0) === 0, '先生が 閉じた ぶん 上限が へる');
check(rareStatus(dark, { ...full, available: 3, flags: 3 }).canBuy, 'ひらける 区画 3 → 3こで よい');
const own = rareStatus(dark, { ...full, owned: true, clearedChapters: [], flags: 0, available: null, credits: 0 });
check(own.owned && !own.canBuy && own.conditions.length === 0, 'もう 持っている → 取りあげない（条件は 見ない・買いなおさない）');
const demo = rareStatus(dark, { ...full, demo: true, clearedChapters: [], flags: 0, available: null, credits: DEMO_RARE_COST });
check(demo.canBuy && demo.cost === 1500 && demo.conditions.length === 1, 'デモは いままで どおり（💠1500 だけ）');
check(rarityOfFamily('barbarian') === 'common' && rarityOfFamily('magic') === 'rare' && rarityOfFamily('boss_titan') === 'super', 'めずらしさ：はじめから＝ふつう・兵舎＝レア・ボス＝スーパーレア');

console.log(fails ? `\n✗ ${fails}件 失敗` : '\n✓ ぜんぶ 合格');
process.exit(fails ? 1 : 0);
