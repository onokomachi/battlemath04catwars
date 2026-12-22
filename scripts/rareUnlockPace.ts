/**
 * ボスネコ 3体に とどく 日の 見つもり（2026-12-22）。`npx tsx scripts/rareUnlockPace.ts`（数秒。check には 入れない）
 *
 * 区画の 数（ひらいた・制圧）は scripts/catwars28day.ts の 通し（仮定の 数）を そのまま 使う。
 * 章は「区画が REGIONS_FOR_CHAPTER こ ひらいた」日を クリアの 日と みなす（手持ちの 強さは それより 早く 足りる：
 * test:progress で トップ層は 2〜4日め・エンジョイ勢は 12日め ごろに ふつう 第8章）。💠は test:progress の 累計より 余る（どちらも 参考）。
 */
import { REGIONS_FOR_CHAPTER } from '../catwars/learn/chapterMastery';
import { RARE_RULES } from '../catwars/collection/rareUnlock';
import { CHARACTER_BY_ID } from '../catwars/data/characters';

process.env.CW_28DAY_LIB = '1';
const { simulate, sweep } = await import('./catwars28day');

const DAYS = 120;
const RUNS = Number(process.env.RUNS ?? 100);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
/** エンジョイ勢の 手持ちが その章に とどく 日（test:progress の めやす） */
const ARMY_DAY: Record<string, (minutes: number) => number> = { ch4: (m) => (m >= 60 ? 2 : 5), ch6: (m) => (m >= 60 ? 2 : 8), ch8: (m) => (m >= 60 ? 3 : 12) };

console.log('| 1日の 時間 | ' + RARE_RULES.map((r) => CHARACTER_BY_ID[r.id].displayName).join(' | ') + ' |');
console.log('|---|---|---|---|');
for (const minutes of [20, 30, 45, 60, 90, 120]) {
  const runs = Array.from({ length: RUNS }, (_, i) => simulate(sweep(minutes), i + 1, DAYS));
  const cells = RARE_RULES.map((rule) => {
    const days = runs.map((r) => {
      const i = r.rows.findIndex((x, d) => d + 1 >= ARMY_DAY[rule.chapterId](minutes) && x.open >= REGIONS_FOR_CHAPTER[rule.chapterNo] && x.flags >= rule.flags);
      return i < 0 ? Infinity : i + 1;
    });
    const m = median(days);
    const within28 = Math.round((100 * days.filter((d) => d <= 28).length) / RUNS);
    return `${Number.isFinite(m) ? `${m}日め` : `${DAYS}日いじょう`}（28日で ${within28}%）`;
  });
  console.log(`| ${minutes}分 | ${cells.join(' | ')} |`);
}
