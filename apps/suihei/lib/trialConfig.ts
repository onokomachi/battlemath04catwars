// このファイルは単元アプリ syo4-suityoku-heikotosikakkei の src/lib/trialConfig.ts の写し（ムシカードバトルの scripts/sync-app-sources.mjs で写したもの。CAT-WARS では scripts/sync-apps-from-sanmon.mjs の LOCAL_ONLY で守る）。手で直さない。
/**
 * 実力の階段の段。
 *
 * いまは本番テストの設問から**仮に**組んでいる（設問の順＝やさしい順、同じモジュールはまとめる）。
 * 実際の紙のテストに合わせるときは、ここを手で書きかえる
 * （floors と reqs を直接書く。倍の見方の trialConfig.ts が見本）。
 *
 * このアプリの設問は「出題プール（pool）」から1つ選ぶ形なので、プールの項目を1つずつ段に並べ、
 * 設問の点は「プールの項目が ぜんぶ突破できている段」で取れる、とみなす（控えめに見る）。
 */
import { floorsFromTestSteps, type TestItemReq } from 'learning-app-kit/trial';
import { TEST_STEPS } from './testConfig';
import { generate, type SkillId } from './problems';
import type { GeoProblem } from './problemTypes';

const plan = floorsFromTestSteps(
  TEST_STEPS.flatMap((s) => s.pool.map((skillId) => ({ skillId, title: s.title, points: s.points > 0 ? 1 : 0 }))),
);
const floorOf = (skillId: string) => plan.floors.findIndex((f) => f.skills.includes(skillId)) + 1;
const reqs: TestItemReq[] = TEST_STEPS.filter((s) => s.points > 0)
  .map((s) => ({ points: s.points, floor: Math.max(...s.pool.map(floorOf)) }));

export const TRIAL = { floors: plan.floors, reqs, max: reqs.reduce((a, r) => a + r.points, 0) };
export const FLOOR_COUNT = TRIAL.floors.length;

export function trialProblem(skillId: string): GeoProblem {
  return generate(skillId as SkillId);
}
