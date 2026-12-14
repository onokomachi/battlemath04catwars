// このファイルは単元アプリ syo4-ookiikazunosikumi の src/lib/trialConfig.ts の写し（ムシカードバトルの scripts/sync-app-sources.mjs で写したもの。CAT-WARS では scripts/sync-apps-from-sanmon.mjs の LOCAL_ONLY で守る）。手で直さない。
/**
 * 実力の階段の段。
 *
 * いまは本番テストの設問から**仮に**組んでいる（設問の順＝やさしい順、同じモジュールはまとめる）。
 * 実際の紙のテストに合わせるときは、ここを手で書きかえる
 * （floors と reqs を直接書く。倍の見方の trialConfig.ts が見本）。
 */
import { floorsFromTestSteps, withExtraSkills } from 'learning-app-kit/trial';
import { TEST_STEPS, makeProblem, type TestProblem } from './testConfig';

export const TRIAL = floorsFromTestSteps(TEST_STEPS);
export const FLOOR_COUNT = TRIAL.floors.length;

/** その項目の本番テストの設問を1つ選んで作る（同じ項目の設問が複数あれば、ばらばらに出す） */
export function trialProblem(skillId: string): TestProblem {
  const pool = TEST_STEPS.filter((s) => s.skillId === skillId);
  const step = pool[Math.floor(Math.random() * pool.length)] ?? TEST_STEPS[0]!;
  return step.gen();
}

/**
 * 本番テストに出ない項目。極限には出さず（テスト予想を正直に保つ）、無限でだけ出す。
 * 頂点に届いた子は、無限で単元のすべての項目に挑める。
 * 「カタログの全項目 − 本番テストの項目」と一致する（scripts/verify-problems.ts が確かめる）。
 */
export const EXTRA_SKILLS: readonly string[] = [
  'yomi-word',
  'shikumi-word',
  'suuchoku-scale',
  'bai-mix',
  'bai-word',
];

/** 無限で出す段（テスト外の項目を、同じモジュールの段に混ぜたもの） */
export const ENDLESS_FLOORS = withExtraSkills(TRIAL.floors, EXTRA_SKILLS);

/** テスト外の項目の 1問（練習と同じ作り方） */
export const extraProblem = (skillId: string): TestProblem => makeProblem(skillId);
