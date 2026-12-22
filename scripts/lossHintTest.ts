/** 負けたあとの ひとことヒント（catwars/utils/lossHint.ts）の 試験。  npm run test:hint */
import { CHAPTER_STAGE_FX } from '../catwars/data/gimmicks';
import { lossHint, fxThatTook, ENERGY_LEFT_MIN, FX_LOST_MIN, type LossFacts } from '../catwars/utils/lossHint';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

const base: LossFacts = { answered: 5, fx: [], flyerSeen: false, airReached: true, guardSeen: false, magicDeployed: false, magicOwned: true, deployed: 4, energyLeft: 0 };
const key = (p: Partial<LossFacts>) => lossHint({ ...base, ...p })?.key ?? null;
const all: Partial<LossFacts> = { fx: [{ name: 'りゅうせい', kind: 'strike', lost: 5 }], flyerSeen: true, airReached: false, guardSeen: true, energyLeft: 900 };

check(key({}) === null, '当てはまる ことが 無ければ 出さない');
check(key({ ...all, answered: 0 }) === 'solve', '1問も といていない → まず 1もん（いちばん 先）');
check(key(all) === 'fx', 'しかけで たおれた が つぎ');
check(lossHint({ ...base, ...all })!.text === '「りゅうせい」で、ネコが 5ひき たおれたよ。よこくの しるしが 出たら、はなれてみよう', 'しかけの 名前と 数');
check(key({ fx: [{ name: 'x', kind: 'strike', lost: FX_LOST_MIN - 1 }] }) === null, `${FX_LOST_MIN}びき みまんは 言わない`);
check(lossHint({ ...base, fx: [{ name: 'a', kind: 'strike', lost: 3 }, { name: 'ぬま', kind: 'zone', lost: 6 }] })!.text.startsWith('「ぬま」で、ネコが 6ひき'), 'いちばん 多い しかけを 1つ');
check(key({ flyerSeen: true, airReached: false }) === 'air', '空の 敵に とどく ネコが いなかった');
check(key({ flyerSeen: true, airReached: false, deployed: 0 }) === null, 'ネコを 出していなければ 空の 話は しない');
check(key({ guardSeen: true }) === 'guard', 'たての 敵に まほうが 無かった');
check(key({ guardSeen: true, magicDeployed: true }) === null && key({ guardSeen: true, magicOwned: false }) === null, 'まほうを 出した・持っていない子には 言わない');
check(key({ energyLeft: ENERGY_LEFT_MIN }) === 'energy' && key({ energyLeft: ENERGY_LEFT_MIN - 1 }) === null, '⚡が あまっていた');
const texts = [all, { ...all, answered: 0 }, { flyerSeen: true, airReached: false }, { guardSeen: true }, { energyLeft: 999 },
  { fx: [{ name: 'n', kind: 'zone', lost: 3 }] }, { fx: [{ name: 'n', kind: 'swarm', lost: 3 }] }].map((p) => lossHint({ ...base, ...p })!.text);
check(texts.every((t) => !/まちがえ|まちがい|正答|せいとうりつ|だめ|ダメ|へた|%/.test(t)), '責める ことば・正答率は 出さない');

const [meteor] = CHAPTER_STAGE_FX.ch4;
const [swamp] = CHAPTER_STAGE_FX.ch6;
const [swarm] = CHAPTER_STAGE_FX.ch5;
const cat = { x: 10, y: 7, sub: 'barbarian' };
const none = { defs: [meteor, swamp, swarm], strikes: [], active: [], aliens: [] };
check(fxThatTook(cat, { ...none, strikes: [{ d: meteor, x: 11, y: 7 }] }) === meteor, '流星の わくの 中で いなくなった');
check(fxThatTook(cat, { ...none, strikes: [{ d: meteor, x: 20, y: 7 }] }) === undefined, 'わくの 外は 数えない');
check(fxThatTook(cat, { ...none, active: [{ defId: swamp.id, x: 12, y: 7 }] }) === swamp, 'ぬまの 中で いなくなった');
check(fxThatTook(cat, { ...none, aliens: [{ x: 10.5, y: 7 }] }) === swarm, '怪獣の そばで いなくなった');
check(fxThatTook(cat, none) === undefined, 'しかけが 無ければ 数えない');

console.log(fails ? `\n✗ ${fails}件 失敗` : '\n✓ ぜんぶ 合格');
process.exit(fails ? 1 : 0);
