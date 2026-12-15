/**
 * 「同じ ネコの ボタンを もういちど 押すと 出る」の 試験（2026-12-15）。  npm run test:quick
 * いちばん前（敵に 近い 列）・レーンの まん中・かさならない・出せる ますが 無ければ null・どの章でも 出せる ますの 中に 入る。
 */
import { quickDeployCell, laneOf } from '../catwars/utils/quickDeploy';
import { BATTLE_MAPS } from '../catwars/data/battleMaps';
import { placeableCells, CORE_POS } from '../catwars/versus/rules';
import { inDeployReach, type DeployAnchor } from '../catwars/sim/simulate';
import { BUILDING_STATS } from '../catwars/constants';
import { BuildingType, GRID_W } from '../catwars/types';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

console.log('[1] えらびかた');
{
  const cells = [];
  for (let x = 0; x < 4; x++) for (let y = 4; y <= 10; y++) cells.push({ x, y });
  const lane = laneOf(cells, 28)!;
  check(lane.towardRight && lane.centerY === 7, '左半分の ゾーンは 敵が 右・まん中は 7');
  const c = quickDeployCell(cells, lane)!;
  check(c.x === 3 && c.y === 7, `いちばん前の 列（x=3）の まん中（${c.x},${c.y}）`);
  const occ = new Set(['3,7']);
  const c2 = quickDeployCell(cells, { ...lane, occupied: occ })!;
  check(c2.x === 3 && c2.y !== 7 && Math.abs(c2.y - 7) === 1, `かさならない（${c2.x},${c2.y}）`);
  const c3 = quickDeployCell(cells, { ...lane, blocked: (x, y) => x === 3 })!;
  check(c3.x === 2 && c3.y === 7, '前の 列が ふさがれていたら ひとつ うしろ');
  check(quickDeployCell([], lane) === null && laneOf([], 28) === null, '出せる ますが 無ければ null');
  const right = laneOf([{ x: 20, y: 3 }, { x: 24, y: 5 }], 28)!;
  check(!right.towardRight && quickDeployCell([{ x: 20, y: 3 }, { x: 24, y: 5 }], right)!.x === 20, '右半分の ゾーンは 敵が 左（いちばん前＝小さい x）');
  const tie = quickDeployCell([{ x: 3, y: 6 }, { x: 3, y: 8 }], { towardRight: true, centerY: 7 })!;
  check(tie.y === 6, '同じ きょりなら 上（決まった 順）');
}

console.log('[2] 章の 戦場・対戦の 戦場で 出せる ますの 中に 入る');
{
  const core = BUILDING_STATS[BuildingType.TOWN_HALL];
  let n = 0;
  for (const m of BATTLE_MAPS) {
    const z = m.playerDeployZone;
    const cx = z.xMin, cy = Math.max(z.yMin, Math.min(z.yMax - 1, Math.floor((z.yMin + z.yMax) / 2)));
    const anchors: DeployAnchor[] = [{ x: cx, y: cy, w: core.width, h: core.height }];
    const cells = [];
    for (let x = z.xMin; x <= z.xMax; x++) for (let y = z.yMin; y <= z.yMax; y++) if (inDeployReach(z, anchors, x, y)) cells.push({ x, y });
    const lane = laneOf(cells, GRID_W);
    const c = lane && quickDeployCell(cells, lane);
    if (c && inDeployReach(z, anchors, c.x, c.y)) n++;
  }
  check(n === BATTLE_MAPS.length, `${BATTLE_MAPS.length} 戦場すべてで 出せる ますの 中（${n}）`);
  const vm = BATTLE_MAPS[0];
  const cells = placeableCells(vm);
  const lane = laneOf(cells, GRID_W)!;
  const c = quickDeployCell(cells, { towardRight: true, centerY: lane.centerY })!;
  check(c.x === Math.max(...cells.map((q) => q.x)) && cells.some((q) => q.x === c.x && q.y === c.y), '対戦の おく画面：いちばん 前の 列');
  void CORE_POS;
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} 件 不合格`);
process.exit(fails === 0 ? 0 : 1);
