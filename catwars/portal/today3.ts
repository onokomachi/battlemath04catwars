/**
 * ホームの いちばん上の「きょうの 3つ」（2026-12-14）。純粋な関数と、端末への のこしかただけ（試験 scripts/dueTest.ts）。
 *
 * 小さなカード3まい。押すと そこへ行く。終わったら ✓。**端末の中だけで 決め**（サーバに 送らない・読まない）、日本時間の日付で 入れかわる。
 *   ① 学習：わすれかけ（あれば）→ にがて（それも 無ければ）→ きょうの がくしゅう の 目標
 *   ② ゲームの 次の目標：次の章（全章クリアなら 週がわりの遠征）
 *   ③ 小さな 目標：シール（カプセルを まわせるなら カプセル・まだなら シールコインを あつめる）
 * 名乗っている子だけ（呼ぶ側が 決める）。きょうの 3つは その日の はじめに 決めて のこす：
 *   ・① は その日の はじめに 見えた わすれかけの数（n）を のこし、いま のこっている数が 0 なら ✓（わすれかけの数は due.ts が 解くたびに 減らす）
 *   ・② は その日の はじめの クリアした章の数を のこし、ふえたら ✓
 *   ・③ は その日の はじめの シールコイン／カプセルを まわした回数を のこし、まわしたら（またはコインが たまったら）✓
 *   ・✓ は その日の あいだ 消えない（あとで コインを つかっても ✓ のまま）
 * 読めなくて まだ 決められないとき（due が 分からない）は ① を「きょうの がくしゅう」で 仮に 出し、のこさない（分かってから 決める）。
 */
import type { IconName } from '../components/ui';
import type { TodaySave } from './due';

export type Today3Id = 'review' | 'next' | 'small';
export type Today3Go = 'training' | 'sortie' | 'expedition' | 'collection';
export interface Today3Card {
  id: Today3Id;
  /** ① の 種類など（試験・data-kind に 使う） */
  kind: string;
  icon: IconName;
  title: string;
  sub: string;
  done: boolean;
  go: Today3Go;
}

export interface Today3Input {
  now: number;
  /** わすれかけ・にがての数が 分かっているか（読めて 出題の範囲も 分かっている）。false のあいだは ① を のこさない */
  dueKnown: boolean;
  /** いま のこっている わすれかけ・にがての数（出題の範囲の中・解いて 消した分は のぞく） */
  forgetting: number;
  weak: number;
  todayAnswered: number;
  dailyGoal: number;
  /** クリアした章の数・全部の章の数・つぎの章の番号と名前 */
  clearedChapters: number;
  totalChapters: number;
  nextChapterNo: number;
  nextChapterTitle: string;
  /** 今週の遠征の 自分の星（まだ なら null） */
  expeditionStars: number | null;
  /** いま持っている シールコイン・カプセル1回の値段・これまでに まわした回数 */
  coins: number;
  capsuleCost: number;
  pulls: number;
}

type T3 = NonNullable<TodaySave['t3']>;

/** きょうの 3つを 計算する。決めたことを のこす必要が あれば save を 返す（なければ null） */
export function computeToday3(prev: TodaySave, i: Today3Input): { cards: Today3Card[]; save: TodaySave | null } {
  const base = prev;
  const t3: T3 = { ...(base.t3 ?? {}), d: [...(base.t3?.d ?? [])] };
  let changed = false;
  const done = new Set(t3.d);
  const markDone = (id: string, now: boolean): boolean => {
    if (done.has(id)) return true;
    if (now) { done.add(id); t3.d = [...done]; changed = true; return true; }
    return false;
  };

  // ① 学習
  let r = t3.r;
  if (!r && i.dueKnown) {
    r = i.forgetting > 0 ? { k: 'forgetting', n: i.forgetting } : i.weak > 0 ? { k: 'weak', n: i.weak } : { k: 'daily', n: 0 };
    t3.r = r; changed = true;
  }
  const rk = r?.k ?? 'daily';
  let review: Today3Card;
  if (rk === 'forgetting' || rk === 'weak') {
    const left = rk === 'forgetting' ? i.forgetting : i.weak;
    const fin = markDone('review', i.dueKnown && left === 0);
    const mark = rk === 'forgetting' ? '🍂' : '💪';
    review = {
      id: 'review', kind: rk, icon: 'chartup', title: rk === 'forgetting' ? 'わすれかけ' : 'にがて', done: fin, go: 'training',
      sub: fin ? `${mark} ふくしゅう できた` : `${mark} のこり ${left}こ`,
    };
  } else {
    const goal = Math.max(1, i.dailyGoal);
    const fin = markDone('review', i.todayAnswered >= goal);
    review = {
      id: 'review', kind: 'daily', icon: 'target', title: 'きょうの がくしゅう', done: fin, go: 'sortie',
      sub: `${Math.min(i.todayAnswered, goal)}/${goal}もん`,
    };
  }

  // ② 次の目標
  let next: Today3Card;
  if (i.clearedChapters < i.totalChapters) {
    if (t3.c === undefined) { t3.c = i.clearedChapters; changed = true; }
    const fin = markDone('next', i.clearedChapters > t3.c);
    next = {
      id: 'next', kind: 'chapter', icon: 'enemy', title: `第${i.nextChapterNo}章`, done: fin, go: 'sortie',
      sub: fin ? 'クリア！' : `「${i.nextChapterTitle}」`,
    };
  } else {
    const fin = markDone('next', i.expeditionStars != null);
    next = {
      id: 'next', kind: 'expedition', icon: 'expedition', title: '週がわりの 遠征', done: fin, go: 'expedition',
      sub: fin ? 'ほし ゲット！' : 'ちょうせん',
    };
  }

  // ③ 小さな目標（シール）
  let s = t3.s;
  if (!s) { s = i.coins >= i.capsuleCost ? { k: 'capsule', p: i.pulls } : { k: 'coin', p: i.coins }; t3.s = s; changed = true; }
  let small: Today3Card;
  if (s.k === 'capsule') {
    const fin = markDone('small', i.pulls > s.p);
    small = {
      id: 'small', kind: 'capsule', icon: 'capsule', title: 'カプセル', done: fin, go: 'collection',
      sub: fin ? 'ゲット！' : '1かい まわそう',
    };
  } else {
    const fin = markDone('small', i.coins >= i.capsuleCost);
    small = {
      id: 'small', kind: 'coin', icon: 'coin', title: 'シールコイン', done: fin, go: 'collection',
      sub: fin ? 'たまった！' : `あと ${Math.max(0, i.capsuleCost - i.coins)}まい`,
    };
  }

  const save: TodaySave | null = changed ? { ...base, t3 } : null;
  return { cards: [review, next, small], save };
}
