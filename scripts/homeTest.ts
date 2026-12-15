/**
 * ホームの「つぎに やること」と 4つの ボタンの 試験（2026-12-15）。  npm run test:home
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeNextStep, type NextStepInput } from '../catwars/utils/nextStep';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const base: NextStepInput = {
  dueKnown: true, forgetting: 0, patrolRewarded: false, bossReady: 0, nearBoss: 0, clearedChapters: 0, totalChapters: 8,
  nextChapterNo: 1, nextChapterTitle: 'x', coins: 0, capsuleCost: 5, expeditionStars: null,
};
console.log('[1] 選びかた');
check(computeNextStep(base).id === 'chapter' && computeNextStep(base).go === 'sortie', 'はじめては 第1章に 出撃');
check(computeNextStep({ ...base, forgetting: 3 }).id === 'patrol', 'わすれかけが あれば パトロール');
check(computeNextStep({ ...base, forgetting: 3, patrolRewarded: true }).id === 'chapter', 'パトロールの ごほうびを もらったら 次へ');
check(computeNextStep({ ...base, forgetting: 3, dueKnown: false }).id === 'chapter', '読めないときは わすれかけを 数えない');
check(computeNextStep({ ...base, bossReady: 1 }).id === 'boss' && computeNextStep({ ...base, nearBoss: 1 }).id === 'region', '区画が もうすぐ なら 月の ちず');
check(computeNextStep({ ...base, clearedChapters: 8, coins: 5 }).id === 'capsule', '全章クリアで コインが あれば カプセル');
check(computeNextStep({ ...base, clearedChapters: 8 }).id === 'expedition', '全章クリアなら 遠征');
check(computeNextStep({ ...base, clearedChapters: 8, expeditionStars: 2 }).id === 'training', 'ぜんぶ おわったら くんれんじょう');
const all = [base, { ...base, forgetting: 2 }, { ...base, bossReady: 1 }, { ...base, nearBoss: 1 }, { ...base, clearedChapters: 8, coins: 9 }, { ...base, clearedChapters: 8 }, { ...base, clearedChapters: 8, expeditionStars: 1 }];
check(all.every((i) => { const s = computeNextStep(i); return s.title.length <= 20 && s.sub.length <= 36; }), '文は みじかい（題 20字・説明 36字 いか）');

console.log('[2] ソース');
{
  const cw = readFileSync(join(process.cwd(), 'catwars/components/CatWars.tsx'), 'utf8');
  check(/hub-fight/.test(cw) || /BigButtons/.test(cw), 'ホームに 4つの 大きな ボタン');
  const hg = readFileSync(join(process.cwd(), 'catwars/components/home/HomeGroups.tsx'), 'utf8');
  check(['fight', 'grow', 'collect', 'friend'].every((g) => new RegExp(`'${g}'`).test(hg)), 'たたかう・そだてる・あつめる・なかま');
  check(!/setInterval|\bfetch\(|rpc\//.test(hg + readFileSync(join(process.cwd(), 'catwars/utils/nextStep.ts'), 'utf8')), '通信を 足していない');
}
console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} 件 不合格`);
process.exit(fails === 0 ? 0 : 1);
