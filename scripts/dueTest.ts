/**
 * わすれかけ・学級の目標・きょうの 3つ の試験（2026-12-14）。  npm run test:due
 * サーバの関数・通信は 使わない（kit の覚えは 呼ばない。ここは CAT-WARS の側の受け皿と 数え方だけ）。
 *
 *   [1] 受け皿：パックの単元アプリだけ・出題の範囲の中だけ・解いたら 消える（端末に のこす・覚えが 新しくなれば 戻る）
 *   [2] きょうの 3つ：①わすれかけ → にがて → きょうの がくしゅう ②次の章 → 遠征 ③カプセル／コイン。決めたら のこす・✓ は 消えない・日付で 入れかわる
 *   [3] ごほうび：まちがえずに といた わすれかけだけ すこし ⚡（1項目 1回）・まちがえたら 無し・名乗っていない子は 何も 起きない
 *   [4] 道の分け：戦闘の記録（catwars）の形・出題の割合の よせかた・新しい通信の道が 無い（ソース）
 *   [5] 名乗っていない・体験・デモでは 何も 出ない
 *   [6] 保存：SAVE_KEYS.today は ストアでない鍵（サーバに送る セーブに 入れない）・学級／おためし の入れかえの対象
 */
import { memLocal } from './lib/memStorage';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DueItem } from 'learning-app-kit/sync';
import { SANMON_UNITS } from 'learning-app-kit/sanmon';
import {
  dueKey, effectiveDue, dueForPack, dueInScope, readToday, writeToday, setDue, markDone, useDue, _resetDueForTest, emptyToday, CLEAR_GRACE_MS,
  type TodayKV,
} from '../catwars/portal/due';
import { computeToday3, type Today3Input } from '../catwars/portal/today3';
import { SAVE_KEYS, NON_STORE_KEYS, STORE_IDS } from '../catwars/portal/saveKeys';
import { isProfileKey } from '../catwars/portal/saveProfile';
import { PACK_UNITS, unitSkillIds } from '../catwars/learn/gradePack';
import { grantStudyReward, buildPortalLog } from '../catwars/bridge';
import { useProgressStore } from '../catwars/store/useProgressStore';
import { DUE_REVIEW_BONUS_ENERGY } from '../catwars/data/rewards';
import { DUE_PICK_RATE } from '../catwars/components/game/ProblemCards';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);   // 12/14 12:00 JST
const DAY = '2026-12-14';
const unitA = PACK_UNITS.find((u) => u.key === 'fraction')!;
const unitB = PACK_UNITS.find((u) => u.key === 'area')!;
const skillA = unitSkillIds(unitA.key)[0];
const skillA2 = unitSkillIds(unitA.key)[1];
const skillB = unitSkillIds(unitB.key)[0];
const mk = (app: string, sk: string, kind: 'forgetting' | 'weak'): DueItem => ({
  app_id: app, skill_id: sk, attempts: 5, corrects: 5, perfect_streak: kind === 'forgetting' ? 5 : 1, box: null, next_due_ts: 1, last_ts: null, kind,
});
const kv = (): TodayKV & { raw: () => string | null } => {
  let v: string | null = null;
  return { getItem: () => v, setItem: (_k, x) => { v = x; }, raw: () => v };
};

console.log('[1] 受け皿');
{
  _resetDueForTest();
  const all = [mk(unitA.appId, skillA, 'forgetting'), mk(unitB.appId, skillB, 'weak'), mk('not-a-pack-app', 'x', 'forgetting')];
  const pack = dueForPack(all);
  check(pack.length === 2 && !pack.some((d) => d.app_id === 'not-a-pack-app'), 'パックに無い 単元アプリの項目は のぞく');
  check(dueInScope(pack, null).length === 2, '制限なし（null）：ぜんぶ');
  check(dueInScope(pack, [unitA.key]).length === 1 && dueInScope(pack, [unitA.key])[0].skill_id === skillA, '出題の範囲：開いている単元の項目だけ');
  check(dueInScope(pack, []).length === 0, '読めなくて 閉じている（空）：ぜんぶ 出ない');
  check(dueInScope([mk(unitA.appId, 'no-such-skill', 'forgetting')], null).length === 0, '単元に 無い 項目は 数えない（押しても 行き先が 無いため）');

  setDue('s1', { ok: true, due: all, at: NOW });
  let st = useDue.getState();
  check(st.known && st.items.length === 2 && st.kinds[dueKey(unitA.appId, skillA)] === 'forgetting', 'setDue：しるし（わすれかけ・にがて）を 引ける');
  const t0 = NOW;
  const k = markDone(unitA.appId, skillA, t0);
  check(k === 'forgetting' && !useDue.getState().kinds[dueKey(unitA.appId, skillA)], 'markDone：1問 答えたら しるしが 消える（消す前の しるしを 返す）');
  check(markDone(unitA.appId, skillA, t0) === null, '2回めは 何も 返さない（ごほうびの 二重取り なし）');
  check(markDone(undefined, skillA) === null && markDone('x', 'y') === null, 'しるしの 無い項目・アプリ不明は 何も 起きない');
  check(readToday(t0).cleared.some((c) => c.k === dueKey(unitA.appId, skillA)), '消した記録は 端末に のこる（読みなおした 古い覚えで 戻らない）');
  // 古い覚え（解く前に 覚えた）で 読みなおしても 出ない・十分あたらしい 覚えなら 戻ってよい
  setDue('s1', { ok: true, due: all, at: t0 - 60_000 });
  check(!useDue.getState().kinds[dueKey(unitA.appId, skillA)], '解く前の 覚えで setDue しても 出ない');
  setDue('s1', { ok: true, due: all, at: t0 + CLEAR_GRACE_MS + 1000 });
  check(!!useDue.getState().kinds[dueKey(unitA.appId, skillA)], '解いたあとに 十分 新しく 読めた覚えに まだ 残っていれば 出す（サーバに とどいていない）');
  check(effectiveDue(pack, [], NOW).length === 2, '消した記録が 無ければ そのまま');
  // 別の子に かわったら 消した記録は その子の分を 読む
  setDue('s2', { ok: true, due: all, at: NOW });
  setDue(null, { ok: true, due: [], at: 0 });
  st = useDue.getState();
  check(st.items.length === 0 && !st.known && st.studentId === null, '名乗っていない（studentId なし）：空');
  const d2 = readToday(NOW + 36 * 3600_000);
  check(d2.cleared.length === 0 && d2.day !== DAY, '日付が かわったら 消した記録も 捨てる（日本時間）');
}

console.log('[2] きょうの 3つ');
const base: Today3Input = {
  now: NOW, dueKnown: true, forgetting: 3, weak: 1, todayAnswered: 0, dailyGoal: 10,
  clearedChapters: 2, totalChapters: 8, nextChapterNo: 3, nextChapterTitle: 'テスト', expeditionStars: null,
  coins: 3, capsuleCost: 8, pulls: 0,
};
{
  let save = emptyToday(DAY);
  let r = computeToday3(save, base);
  check(r.cards.length === 3 && r.cards.map((c) => c.id).join() === 'review,next,small', 'カードは 3まい（①②③）');
  check(r.cards[0].kind === 'forgetting' && r.cards[0].go === 'training' && !r.cards[0].done, '①わすれかけが あれば わすれかけ（押すと くんれんじょう）');
  check(r.cards[1].kind === 'chapter' && r.cards[1].go === 'sortie' && r.cards[1].title === '第3章', '②次の章（押すと 出撃）');
  check(r.cards[2].kind === 'coin' && r.cards[2].go === 'collection' && /あと 5まい/.test(r.cards[2].sub), '③コインが たりなければ「シールコインを あつめよう」');
  check(r.save !== null && r.save.t3?.r?.k === 'forgetting' && r.save.t3.r.n === 3 && r.save.t3.c === 2, 'その日の はじめを のこす（わすれかけ 3こ・クリア 2章）');
  save = r.save!;
  // 解いて 減っても ①は わすれかけのまま（きょうの はじめに 決めた）。0 で ✓
  r = computeToday3(save, { ...base, forgetting: 1 });
  check(r.cards[0].kind === 'forgetting' && !r.cards[0].done && /のこり 1こ/.test(r.cards[0].sub), '解くと のこりが へる');
  r = computeToday3(save, { ...base, forgetting: 0, weak: 0 });
  check(r.cards[0].done && r.save !== null, 'わすれかけが 0 に なったら ✓（のこす）');
  save = r.save!;
  r = computeToday3(save, { ...base, forgetting: 2, weak: 0 });
  check(r.cards[0].done, '✓ は その日の あいだ 消えない');
  // ②③
  r = computeToday3(save, { ...base, forgetting: 0, clearedChapters: 3, coins: 9, pulls: 0 });
  check(r.cards[1].done && r.cards[2].done, '②章を クリアしたら ✓・③コインが たまったら ✓');
  save = r.save!;
  r = computeToday3(save, { ...base, forgetting: 0, clearedChapters: 3, coins: 1, pulls: 1 });
  check(r.cards[2].done, 'コインを つかっても ✓ のまま');
  // にがて・日課
  let r2 = computeToday3(emptyToday(DAY), { ...base, forgetting: 0, weak: 2 });
  check(r2.cards[0].kind === 'weak' && /にがて/.test(r2.cards[0].title), 'わすれかけが 無くて にがてが あれば にがて');
  r2 = computeToday3(emptyToday(DAY), { ...base, forgetting: 0, weak: 0, todayAnswered: 4 });
  check(r2.cards[0].kind === 'daily' && r2.cards[0].go === 'sortie' && !r2.cards[0].done && /4\/10/.test(r2.cards[0].sub), 'どちらも 無ければ きょうの がくしゅう（出撃で とく）');
  r2 = computeToday3(r2.save!, { ...base, forgetting: 0, weak: 0, todayAnswered: 10 });
  check(r2.cards[0].done, 'きょうの がくしゅうが 目標に とどいたら ✓');
  // まだ 分からない
  const unk = computeToday3(emptyToday(DAY), { ...base, dueKnown: false, forgetting: 0, weak: 0 });
  check(unk.cards[0].kind === 'daily' && !unk.save?.t3?.r, 'わすれかけが まだ 分からないときは 仮に きょうの がくしゅう（のこさない。分かってから 決める）');
  const later = computeToday3(unk.save ?? emptyToday(DAY), base);
  check(later.cards[0].kind === 'forgetting', '分かったら わすれかけに なる');
  // ③カプセル
  const cap = computeToday3(emptyToday(DAY), { ...base, coins: 20, pulls: 2 });
  check(cap.cards[2].kind === 'capsule' && !cap.cards[2].done, '③コインが あれば「カプセルを まわそう」');
  check(computeToday3(cap.save!, { ...base, coins: 12, pulls: 3 }).cards[2].done, 'カプセルを まわしたら ✓');
  // 全章クリア → 遠征
  const ex = computeToday3(emptyToday(DAY), { ...base, clearedChapters: 8 });
  check(ex.cards[1].kind === 'expedition' && ex.cards[1].go === 'expedition' && !ex.cards[1].done, '全章クリアなら ②は 週がわりの 遠征');
  check(computeToday3(ex.save!, { ...base, clearedChapters: 8, expeditionStars: 2 }).cards[1].done, '遠征の 星を とったら ✓');
  // 日付がかわったら 入れかわる（のこしは その日だけ）
  const k2 = kv();
  writeToday(save, k2);
  const nextDay = readToday(NOW + 24 * 3600_000, k2);
  check(nextDay.day === '2026-12-15' && !nextDay.t3, '日本時間の日付が かわったら 入れかわる');
  check(readToday(NOW, k2).t3?.d?.includes('review') === true, '同じ日なら のこっている');
  check(readToday(NOW, { getItem: () => '{こわれた', setItem: () => { throw new Error('x'); } }).day === DAY, 'こわれた覚えでも 落ちない・書けなくても 落ちない');
  writeToday(save, { getItem: () => null, setItem: () => { throw new Error('容量'); } });
}

console.log('[3] ごほうび');
{
  _resetDueForTest();
  memLocal.clear();
  const stars = (): number => useProgressStore.getState().getTodayDailyStars();
  setDue('s1', { ok: true, due: [mk(unitA.appId, skillA, 'forgetting'), mk(unitA.appId, skillA2, 'weak')], at: Date.now() });
  const item = (sk: string) => ({ unitKey: unitA.key, skillId: sk, appId: unitA.appId, label: sk, difficulty: 3 });
  const before = stars();
  grantStudyReward(true, item(skillA2 + '-no'), []);   // わすれかけでは ない項目（しるし無し）
  const plain = stars() - before;
  const b1 = stars();
  grantStudyReward(true, item(skillA), []);
  const withDue = stars() - b1;
  check(withDue === plain + DUE_REVIEW_BONUS_ENERGY, `まちがえずに といた わすれかけは ⚡ +${DUE_REVIEW_BONUS_ENERGY}（ふつう ${plain} → ${withDue}）`);
  const b2 = stars();
  grantStudyReward(true, item(skillA), []);
  check(stars() - b2 === plain, '同じ項目の 2回めは ふつうどおり（1日1回）');
  const b3 = stars();
  grantStudyReward(false, item(skillA2), []);
  check(stars() - b3 === 0, 'まちがえたら ⚡ は 入らない');
  check(!useDue.getState().kinds[dueKey(unitA.appId, skillA2)], 'まちがえても しるしは 消える（解いたので サーバの 予定は 進む）');
  _resetDueForTest();
  const b4 = stars();
  grantStudyReward(true, item(skillA), []);
  check(stars() - b4 === plain, '名乗っていない子（しるし無し）は ふつうどおり');
  const log = buildPortalLog({ unitKey: unitA.key, skillId: skillA, appId: unitA.appId, label: 'x', perfect: true, ts: 1 });
  check(!log || (log.label?.startsWith('たたかい：') && !('detail' in (log as object))), '戦闘の記録の形は そのまま（label「たたかい：」・detail なし）');
}

console.log('[4] 道の分け・通信');
{
  const files = ['catwars/portal/due.ts', 'catwars/portal/today3.ts', 'catwars/components/home/TodayParts.tsx'];
  for (const f of files) {
    const t = strip(src(f));
    check(!/setInterval|\bfetch\(|XMLHttpRequest|rpc\//.test(t), `${f}：固定の setInterval・fetch・rpc を 足していない`);
  }
  const cw = strip(src('catwars/components/CatWars.tsx'));
  check(/useDueSkills\(PORTAL, dueStudentId\)/.test(cw), 'わすれかけを 読むのは CatWars.tsx の kit の useDueSkills の 1か所');
  const pc = strip(src('catwars/components/game/ProblemCards.tsx'));
  check(DUE_PICK_RATE > 0 && DUE_PICK_RATE <= 0.5, `出題の よせかたは すこしだけ（${DUE_PICK_RATE}）`);
  check(/dueRef\.current/.test(pc) && /pick\(cand\)/.test(pc), '手札を 引くとき 候補に 期限が来た項目が あれば よせる（無ければ いつもどおり）');
  const all = ['catwars/components/game/ProblemCards.tsx', 'catwars/components/training/TrainingScreen.tsx', 'catwars/components/home/TodayParts.tsx'].map((f) => strip(src(f))).join('\n');
  check(!/answerSync|flushEvents|createSyncedStorage/.test(strip(src('catwars/portal/due.ts'))), 'due.ts から 記録の送信の部品を 呼ばない');
  check(/markDone/.test(strip(src('catwars/bridge.ts'))) && /markDone\(p\.item\.app, rec\.skillId\)/.test(all), '解いたら 消す：戦闘（bridge）・くんれんじょう（TrainingScreen）の 両方');
  const scope = strip(src('catwars/portal/due.ts'));
  check(/dueInScope/.test(scope) && /dueInScope/.test(strip(src('catwars/components/home/TodayParts.tsx'))), '出題の範囲（読めないときは 閉じる）を 通して 数える');
  void SANMON_UNITS;
}

console.log('[5] 名乗っていない・体験・デモ');
{
  _resetDueForTest();
  setDue(null, { ok: true, due: [mk(unitA.appId, skillA, 'forgetting')], at: Date.now() });
  const st = useDue.getState();
  check(st.items.length === 0 && Object.keys(st.kinds).length === 0, '名乗っていない子には しるしが 出ない（kit が 空を返す・受けても 空）');
  const th = strip(src('catwars/components/home/TodayParts.tsx'));
  check(/if \(!student\) return null/.test(th) && /student\?\.studentId \?\? null/.test(th), 'きょうの 3つ・学級の もくひょうは 名乗っているときだけ');
  const kit = readFileSync(join(root, 'node_modules/learning-app-kit/dist/sync/dueCache.js'), 'utf8');
  check(/isTrial\(\)\) return EMPTY/.test(kit.replace(/\s+/g, ' ')) || /isTrial\(\)/.test(kit), 'kit の loadDueSkills は 体験中・名乗りなしで 通信しない（kit 0.47.0）');
}

console.log('[6] 保存');
{
  check(SAVE_KEYS.today === 'catwars-today-v1' && (NON_STORE_KEYS as readonly string[]).includes('today') && !(STORE_IDS as readonly string[]).includes('today'), 'today は ストアでない鍵（サーバに送る セーブに 入れない）');
  check(isProfileKey(SAVE_KEYS.today), '学級／おためし の入れかえの対象（その子の きょうの分）');
}


console.log('[7] 読む前（kit の はじめの 値）');
{
  _resetDueForTest();
  setDue('s1', { ok: true, due: [], at: 0 });
  check(!useDue.getState().known, 'kit が 読む前に 返す { ok: true, at: 0 } では「分かった」に しない（きょうの 3つを 早く 決めない）');
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
