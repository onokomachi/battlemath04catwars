/**
 * ホームの「つぎに やること」1まい（2026-12-15）。純粋な関数（試験 scripts/homeTest.ts）。
 * いちばん すすめたい 1つだけを 選ぶ。はじめての 小学生が まよわない 短い文。端末の中の 数だけで 決める（通信しない・順位なし）。
 *   ① わすれかけが あれば パトロール（きょうの ごほうびを もらっていなければ）
 *   ② 月の ちず：主に ちょうせんできる 区画 → あと 1勝の 区画
 *   ③ まだ クリアしていない 章があれば 出撃（つぎの章）
 *   ④ カプセルを まわせるなら カプセル
 *   ⑤ 全章クリアなら 今週の 遠征（まだ 星が なければ）
 *   ⑥ それも なければ くんれんじょう
 * 先生が 閉じている 行き先（closed。portal/modes.ts の 1つずつの鍵）は すすめない（つぎの候補へ）。ぜんぶ 閉じていたら 図鑑。
 */
import type { IconName } from '../components/ui';

export type NextGo = 'patrol' | 'territory' | 'sortie' | 'collection' | 'expedition' | 'training';
export interface NextStep {
  id: 'patrol' | 'boss' | 'region' | 'chapter' | 'capsule' | 'expedition' | 'training' | 'album';
  icon: IconName;
  title: string;
  sub: string;
  go: NextGo;
}
export interface NextStepInput {
  /** わすれかけの 数が 分かっているか（読めて 出題の範囲も 分かっている）と その数（出題の範囲の中） */
  dueKnown: boolean;
  forgetting: number;
  patrolRewarded: boolean;
  /** 月の ちず：主に ちょうせんできる（3勝ずみで 旗が まだ）区画の 数・あと 1勝で 主に なる 区画の 数 */
  bossReady: number;
  nearBoss: number;
  clearedChapters: number;
  totalChapters: number;
  nextChapterNo: number;
  nextChapterTitle: string;
  coins: number;
  capsuleCost: number;
  expeditionStars: number | null;
  /** 先生が 閉じている 行き先（全体が 閉じているときは 入れない＝今までどおり 🔒 と文） */
  closed?: readonly NextGo[];
}

export function computeNextStep(i: NextStepInput): NextStep {
  const open = (go: NextGo): boolean => !i.closed?.includes(go);
  if (i.dueKnown && i.forgetting > 0 && !i.patrolRewarded && open('patrol')) {
    return { id: 'patrol', icon: 'helmet', title: 'パトロールで わすれかけを まわろう', sub: `わすれかけが ${i.forgetting}こ あるよ。3問で おわるよ`, go: 'patrol' };
  }
  if (i.bossReady > 0 && open('territory')) {
    return { id: 'boss', icon: 'crown', title: '月の ちずで 区画の 主に ちょうせん', sub: '3勝 したよ！ 主を たおすと 旗が 立つよ', go: 'territory' };
  }
  if (i.nearBoss > 0 && open('territory')) {
    return { id: 'region', icon: 'ribbon', title: '月の ちずで あと 1勝', sub: 'もうすぐ 区画の 主に ちょうせん できるよ', go: 'territory' };
  }
  if (i.clearedChapters < i.totalChapters && open('sortie')) {
    return { id: 'chapter', icon: 'sortie', title: `第${i.nextChapterNo}章に 出撃`, sub: `「${i.nextChapterTitle}」。問題を とくと ネコが 出せるよ`, go: 'sortie' };
  }
  if (i.coins >= i.capsuleCost) {
    return { id: 'capsule', icon: 'capsule', title: 'カプセルを まわそう', sub: `シールコインが ${i.coins}まい あるよ`, go: 'collection' };
  }
  if (i.expeditionStars == null && open('expedition')) {
    return { id: 'expedition', icon: 'expedition', title: '今週の 遠征に ちょうせん', sub: '毎週 かわる とくべつな 戦い', go: 'expedition' };
  }
  if (open('training')) return { id: 'training', icon: 'energy', title: 'くんれんじょうで れんしゅう', sub: '問題を とくと スタミナが たまるよ', go: 'training' };
  return { id: 'album', icon: 'collect', title: '図鑑を 見よう', sub: 'あつめた ネコや シールを ながめよう', go: 'collection' };
}
