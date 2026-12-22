/** 絵の 大きさの 表（catwars/utils/drawSize.ts）の 試験。  npm run test:size */
import { unitDrawSize, catDrawSize, commanderDrawSize, menuArtSize, CAT_MIN, PHONE_UNIT_CAP, PHONE_COMMANDER_CAP } from '../catwars/utils/drawSize';
import { CHARACTERS } from '../catwars/data/characters';
import { ENEMY_UNIT_STATS, type EnemyUnitKind } from '../catwars/data/campaign';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

const normals = CHARACTERS.filter((c) => !c.id.startsWith('boss'));
check(normals.every((c) => catDrawSize(c.id, 1) >= CAT_MIN), `ふつうの ネコは ${CAT_MIN}px 以上`);
check(catDrawSize('giant') > catDrawSize('speed'), '体格の 差は のこる（タンク＞素早い）');
check(normals.every((c) => catDrawSize(c.id, 2) > catDrawSize(c.id, 1) && catDrawSize(c.id, 3) > catDrawSize(c.id, 2)), '進化で 大きくなる');
const bosses = CHARACTERS.filter((c) => c.id.startsWith('boss'));
check(bosses.every((c) => catDrawSize(c.id, 1) === 120 && catDrawSize(c.id, 2) === 135 && catDrawSize(c.id, 3) === 150), 'ボスネコ 120 → 135 → 150');
check(Math.min(...bosses.map((b) => catDrawSize(b.id, 1))) > Math.max(...normals.map((n) => catDrawSize(n.id, 3))), 'ボスネコは 進化した ふつうの ネコより 大きい');
const l = catDrawSize('archer', 1, true);
check(l >= 120 && l <= 140, `伝説 ${l}px`);
const enemy = (kind: EnemyUnitKind) => unitDrawSize({ team: 'DEFENDER', subType: ENEMY_UNIT_STATS[kind].subType, kind });
check((['grunt', 'shooter', 'runner', 'flyer', 'medic', 'kamikaze'] as const).every((k) => enemy(k) >= 56 && enemy(k) <= 64), 'ざこは 56〜64');
check(enemy('guard') >= 76 && enemy('brute') >= 76, 'つよい 敵は 80 前後');
const region = unitDrawSize({ team: 'DEFENDER', subType: 'boss_overlord', kind: 'boss' }, { regionBoss: true });
check(region === 130, `区画の 主 ${region}`);
check(commanderDrawSize(1) === 120 && commanderDrawSize(8) === 170, '章の ボス 第1章 120 → 第8章 170');
check([1, 2, 3, 4, 5, 6, 7].every((n) => commanderDrawSize(n + 1) > commanderDrawSize(n)), '章が すすむほど 大きい');
check(commanderDrawSize(8, { phase2: true }) > commanderDrawSize(8) && commanderDrawSize(3, { tier: 'extreme' }) > commanderDrawSize(3), '2だんめ・げきむずは 少し 大きい');
check(commanderDrawSize(8, { phase2: true, tier: 'extreme', compact: true }) <= PHONE_COMMANDER_CAP
  && unitDrawSize({ team: 'ATTACKER', subType: 'boss_titan' }, { stage: 3, compact: true }) <= PHONE_UNIT_CAP, 'スマホ縦は 上限');
const phoneBoss = ([1, 2, 3] as const).map((stage) => unitDrawSize({ team: 'ATTACKER', subType: 'boss_titan' }, { stage, compact: true }));
check(phoneBoss.join(',') === '104,112,120', `スマホ縦の ボスネコも 進化で 大きくなる ${phoneBoss.join('→')}`);
check(Math.min(phoneBoss[0]) > Math.max(...normals.map((n) => unitDrawSize({ team: 'ATTACKER', subType: n.id }, { stage: 3, compact: true }))), 'スマホ縦でも ボスネコは ふつうの ネコより 大きい');
check(commanderDrawSize(8, { compact: true, phase2: true }) > commanderDrawSize(8, { compact: true }), 'スマホ縦でも 2だんめは 大きく なる');
check(menuArtSize('boss_titan', 60) > 60 && menuArtSize('magic', 60) === 60, '画面の 絵：ボスだけ 少し 大きい');

console.log(fails ? `\n✗ ${fails}件 失敗` : '\n✓ ぜんぶ 合格');
process.exit(fails ? 1 : 0);
