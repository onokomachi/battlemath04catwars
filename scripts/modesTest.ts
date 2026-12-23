/**
 * CAT-WARS の モードごとの 開け閉め（portal/modes.ts・出撃の関門）の試験。  npm run test:portal
 * サーバの関数は ぜんぶ 差しかえる（本番のサーバには 何も送らない）。画面を 通した 確かめは scripts/e2e/modes.mjs。
 *
 *   [1] 画面・戦いの種類 → 鍵
 *   [2] 8つの鍵 × 開く／閉じる（ほかの鍵に ひびかない）・全体が閉じる
 *   [3] 平日モード（_catwars_hours）・番号ごとの停止（_catwars_student_lock）・読めない・むかしの サーバの形
 *   [4] 名乗っていない子は 何も 閉じない
 *   [5] とちゅうで閉じる（いま 遊んでいる 鍵だけ）・サーバに のこす鍵
 *   [6] 「つぎに やること」は 閉じた モードを すすめない
 *   [7] 出撃の関門：閉じていれば **スタミナを 使う前に** 止める
 *   [8] つなぎ（コードの形）
 */
import './lib/memStorage';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CATWARS_MODES, isModeOpen, unavailableModes, MODES_UNAVAILABLE_MESSAGE,
  type CatwarsModeKey, type SanmonModes, type SanmonStatus,
} from 'learning-app-kit/sanmon';
import {
  childLock, closedWhilePlayingMessage, fightModeOf, lockHitKey, lockMessage, modeKeyOfView, modeLock, studentLocked,
  GO_MODE, MODE_NAMES, STUDENT_LOCK_MESSAGE,
} from '../catwars/portal/modes';
import { createSortieGate, type GateDeps } from '../catwars/portal/gate';
import { computeNextStep, type NextStepInput } from '../catwars/utils/nextStep';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

const KEYS = CATWARS_MODES.map((m) => m.key);
const NOT_YET = '先生が まだ ひらいていないよ';
/** いまの サーバの形：catwars と cw_* 8つを かならず true/false で返す */
const server = (over: Partial<Record<CatwarsModeKey | 'catwars', boolean>> = {}, extra: Partial<SanmonModes> = {}): SanmonModes => {
  const all = over.catwars ?? true;
  const m: SanmonModes = { catwars: all };
  for (const k of KEYS) m[k] = all && (over[k] ?? true);
  return { ...m, ...extra };
};
/** 平日モード（授業の時間）。closed＝時間で 閉じる鍵・base＝時間で 閉じる前の 先生の設定 */
const hours = (closed: (CatwarsModeKey | 'catwars')[], base: SanmonModes = server()) =>
  ({ enabled: true, active: true, start: '08:00', end: '15:30', modes: closed, base });

// ── [1] ──
console.log('[1] 画面・戦いの種類 → 鍵');
{
  check(KEYS.join() === 'cw_chapter,cw_territory,cw_expedition,cw_patrol,cw_legend,cw_friend,cw_versus,cw_training', `kit の 8つの鍵（${KEYS.join()}）`);
  check(KEYS.every((k) => !!MODE_NAMES[k]), 'どの鍵にも 子どもに出す 名前がある');
  check(fightModeOf({}) === 'cw_chapter', '何も えらんでいない＝章');
  check(fightModeOf({ patrol: {} }) === 'cw_patrol', 'パトロール');
  check(fightModeOf({ territory: {} }) === 'cw_territory', '区画・主');
  check(fightModeOf({ territory: { legend: { id: 'x' } } }) === 'cw_legend', '伝説');
  check(fightModeOf({ friend: {} }) === 'cw_friend', 'なかまの基地');
  check(fightModeOf({ expeditionWeek: 0 }) === 'cw_expedition', '遠征（週の番号 0 でも）');
  check(fightModeOf({ patrol: {}, territory: {}, friend: {}, expeditionWeek: 3 }) === 'cw_patrol', 'かさなったら パトロールが 先（CatWars.tsx の きっぷの 順）');
  const views: [string, CatwarsModeKey | null][] = [
    ['training', 'cw_training'], ['territory', 'cw_territory'], ['research', 'cw_territory'], ['patrol', 'cw_patrol'],
    ['stage', 'cw_chapter'], ['expedition', 'cw_expedition'], ['friend', 'cw_friend'], ['versus', 'cw_versus'],
    ['home', null], ['army', null], ['collection', null], ['buffs', null], ['mercs', null],
  ];
  check(views.every(([v, k]) => modeKeyOfView(v) === k), '画面の 鍵（研究所は 月の ちず・ホーム／ネコ部隊／図鑑は なし）');
  for (const v of ['range', 'formation', 'prep', 'battle']) {
    check(modeKeyOfView(v) === 'cw_chapter' && modeKeyOfView(v, { territory: { legend: {} } }) === 'cw_legend' && modeKeyOfView(v, { friend: {} }) === 'cw_friend', `${v}：戦いの種類で きまる`);
  }
  check(GO_MODE.sortie === 'cw_chapter' && GO_MODE.training === 'cw_training' && GO_MODE.collection === null, '「つぎに やること」の 行き先の 鍵（図鑑は なし）');
}

// ── [2] ──
console.log('[2] 8つの鍵 × 開く／閉じる');
for (const key of KEYS) {
  const shut = server({ [key]: false });
  const others = KEYS.filter((k) => k !== key);
  check(childLock(true, server(), key) === null, `${key}：開いていれば null`);
  check(childLock(true, shut, key) === NOT_YET && childLock(true, shut) === null && others.every((k) => childLock(true, shut, k) === null),
    `${key}：閉じると その鍵だけ 🔒（全体・ほかの7つは 開いたまま）`);
}
{
  const off = server({ catwars: false });
  check(childLock(true, off) === NOT_YET && KEYS.every((k) => childLock(true, off, k) === NOT_YET), '全体が 閉じる：どの入口も 今までどおりの 文');
  check(modeLock({ catwars: false, cw_versus: true }, 'cw_versus') === NOT_YET, '全体の鍵が 先（cw_* が true でも 全体が 閉じていれば 閉じる）');
  check(childLock(true, null, 'cw_chapter') === NOT_YET, '名乗っていて まだ 読めていない：閉じている（今までどおり）');
}

// ── [3] ──
console.log('[3] 平日モード・番号ごとの停止・読めない・むかしの サーバの形');
for (const key of KEYS) {
  const m = server({ [key]: false }, { _catwars_hours: hours([key]) });
  check(/じゅぎょうの じかん。15:30から/.test(childLock(true, m, key) ?? '') && childLock(true, m) === null, `${key}：授業の時間は「15:30から」`);
  const teacher = server({ [key]: false }, { _catwars_hours: hours([key], server({ [key]: false })) });
  check(childLock(true, teacher, key) === NOT_YET, `${key}：先生が もともと 閉じていれば 授業の時間でも「まだ」`);
}
{
  const whole = server({ catwars: false }, { _catwars_hours: hours(['catwars', ...KEYS]) });
  check(/15:30から/.test(childLock(true, whole, 'cw_versus') ?? ''), '全体が 授業の時間で 閉じる：どの入口も「15:30から」');
  // SANMON の 平日モード（_school_hours）は CAT-WARS の 1つずつの鍵に ひびかない
  const sanmon = server({}, { _school_hours: { enabled: true, active: true, start: '08:00', end: '12:00', modes: ['adventure'] } });
  check(KEYS.every((k) => childLock(true, sanmon, k) === null), 'SANMON の 平日モードは ひびかない');

  const stopped = server({ catwars: false }, { _catwars_student_lock: true });
  check(studentLocked(stopped) && childLock(true, stopped) === STUDENT_LOCK_MESSAGE && KEYS.every((k) => childLock(true, stopped, k) === STUDENT_LOCK_MESSAGE),
    '番号ごとの停止（_catwars_student_lock）：どの入口も「せんせいと おはなししてね」');
  check(lockMessage(server({}, { _student_lock: true })) === null && !studentLocked(server({}, { _student_lock: true })), 'SANMON の 番号の停止（_student_lock）は もう CAT-WARS を 止めない');
  check(lockMessage(server({ catwars: false }, { _student_lock: true })) === NOT_YET, 'いまの サーバ：SANMON の停止＋全体が閉じている → 停止の文では なく「まだ」');
  check(lockMessage({ catwars: false, _student_lock: true }) === STUDENT_LOCK_MESSAGE, 'むかしの サーバの覚え（cw_* が 無い）の 停止は 今までどおり 停止の文');

  const gone = unavailableModes();
  check(childLock(true, gone) === MODES_UNAVAILABLE_MESSAGE && KEYS.every((k) => childLock(true, gone, k) === MODES_UNAVAILABLE_MESSAGE), '読めなくて 覚えも 無い（_unavailable）：ぜんぶ 閉じる');

  const old: SanmonModes = { catwars: true };
  check(lockMessage(old) === null && KEYS.filter((k) => k !== 'cw_versus').every((k) => childLock(true, old, k) === null), 'むかしの サーバの形（catwars だけ）：書いていない鍵は 開く');
  check(childLock(true, old, 'cw_versus') === NOT_YET && !isModeOpen(old, 'cw_versus'), '同時対戦だけは 書いていなければ 閉じる（kit の きまり）');
}

// ── [4] ──
console.log('[4] 名乗っていない子（おためし・体験・デモ）');
{
  const cases: [string, SanmonModes | null | undefined][] = [
    ['modes が null', null], ['まだ 読めていない', undefined], ['ぜんぶ 閉じた形', server({ catwars: false })],
    ['読めない', unavailableModes()], ['番号の停止', server({ catwars: false }, { _catwars_student_lock: true })],
  ];
  for (const [name, m] of cases) check(childLock(false, m) === null && KEYS.every((k) => childLock(false, m, k) === null), `${name}：何も 閉じない`);
}

// ── [5] ──
console.log('[5] とちゅうで閉じる・サーバに のこす鍵');
for (const key of KEYS) {
  const shut = server({ [key]: false });
  const msg = closedWhilePlayingMessage(shut, key) ?? '';
  check(msg === `先生が ${MODE_NAMES[key]} を とじたよ。つづきは また こんどね`, `${key}：「${msg}」`);
  check(KEYS.filter((k) => k !== key).every((k) => closedWhilePlayingMessage(shut, k) === null) && closedWhilePlayingMessage(shut) === null && closedWhilePlayingMessage(shut, null) === null,
    `${key}：ほかの モードで 遊んでいる子は もどさない`);
}
{
  const m = server({ cw_versus: false }, { _catwars_hours: hours(['cw_versus']) });
  const msg = closedWhilePlayingMessage(m, 'cw_versus') ?? '';
  check(/じゅぎょうの じかんに なったよ。つづきは 15:30から/.test(msg), `授業の時間に なった：「${msg}」`);
  check(/CAT-WARS を とじたよ/.test(closedWhilePlayingMessage(server({ catwars: false }), 'cw_territory') ?? ''), '全体が 閉じた：今までどおりの 文');
  check(closedWhilePlayingMessage(server({ catwars: false }, { _catwars_student_lock: true }), 'cw_chapter') === STUDENT_LOCK_MESSAGE, '番号ごとの停止');
  check(closedWhilePlayingMessage(unavailableModes(), 'cw_chapter') === MODES_UNAVAILABLE_MESSAGE, '読めなくて 閉じた');
  check(Object.values(MODE_NAMES).every((n) => !/だめ|ダメ|ざんねん/.test(n)), '責める ことばが ない');

  check(lockHitKey(server(), 'cw_versus') === null, '開いている：のこさない');
  check(lockHitKey(server({ cw_versus: false }), 'cw_versus') === null, '先生が 閉じた：のこさない');
  check(lockHitKey(m, 'cw_versus') === 'cw_versus' && lockHitKey(m, 'cw_chapter') === null && lockHitKey(m) === null, '授業の時間で その鍵が 閉じている：その鍵で のこす');
  check(lockHitKey(server({ catwars: false }, { _catwars_hours: hours(['catwars', ...KEYS]) }), 'cw_versus') === 'catwars', '全体が 授業の時間で 閉じている：catwars で のこす（今までどおり）');
}

// ── [6] ──
console.log('[6] つぎに やること');
{
  const base: NextStepInput = {
    dueKnown: true, forgetting: 2, patrolRewarded: false, bossReady: 1, nearBoss: 1, coins: 0, capsuleCost: 30,
    clearedChapters: 0, totalChapters: 8, nextChapterNo: 1, nextChapterTitle: 'x', expeditionStars: null,
  };
  const id = (closed: NextStepInput['closed']) => computeNextStep({ ...base, closed }).id;
  check(id(undefined) === 'patrol' && id([]) === 'patrol', '閉じていなければ 今までどおり');
  check(id(['patrol']) === 'boss', 'パトロールが 閉じている → 主');
  check(id(['patrol', 'territory']) === 'chapter', '月の ちずも 閉じている → 章');
  check(id(['patrol', 'territory', 'sortie']) === 'expedition', '章も 閉じている → 遠征');
  check(id(['patrol', 'territory', 'sortie', 'expedition']) === 'training', '遠征も 閉じている → くんれんじょう');
  const none = computeNextStep({ ...base, closed: ['patrol', 'territory', 'sortie', 'expedition', 'training'] });
  check(none.id === 'album' && none.go === 'collection' && none.title.length <= 20 && none.sub.length <= 36, `ぜんぶ 閉じている → 図鑑「${none.title}／${none.sub}」`);
}

// ── [7] ──
console.log('[7] 出撃の関門：スタミナを 使う前に 止める');
const status: Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> = { stamina: 50, towns: {}, apps: {} };
function fake(first: SanmonModes, opt: { student?: string | null; spendFails?: boolean; after?: SanmonModes } = {}) {
  const calls = { spend: 0, modes: 0 };
  let modes = first;
  let n = 0;
  const deps: GateDeps = {
    configured: () => true,
    studentId: () => (opt.student === undefined ? 'stu-1' : opt.student),
    newEventId: () => `ev-${++n}`,
    spend: async () => {
      calls.spend++;
      if (opt.spendFails) { modes = opt.after ?? modes; return { ok: false, stamina: null, message: 'x' }; }
      return { ok: true, stamina: 40 };
    },
    fetchModes: async () => { calls.modes++; return { ok: true, modes }; },
  };
  return { gate: createSortieGate(deps), calls };
}
for (const key of KEYS) {
  const shut = server({ [key]: false });
  const a = fake(shut);
  const r = await a.gate.startBattle({ formation: ['magic'], status, modes: shut, mode: key });
  check(r.ok === false && r.kind === 'mode' && r.message === NOT_YET && a.calls.spend === 0, `${key}：閉じていれば sanmon_spend を 呼ばない`);
  const other: CatwarsModeKey = key === 'cw_chapter' ? 'cw_territory' : 'cw_chapter';
  const b = fake(shut);
  const r2 = await b.gate.startBattle({ formation: ['magic'], status, modes: shut, mode: other });
  check(r2.ok === true && r2.spent && b.calls.spend === 1, `${key}：ほかの戦い（${other}）は 出撃できる`);
}
{
  const shut = server({ cw_friend: false });
  const a = fake(shut);
  const r = await a.gate.startBattle({ formation: ['magic'], status, modes: null, mode: 'cw_friend' });
  check(r.ok === false && r.kind === 'mode' && a.calls.modes === 1 && a.calls.spend === 0, 'まだ 読めていないとき：1回 読んでから 止める（使わない）');

  const sh = server({ cw_patrol: false }, { _catwars_hours: hours(['cw_patrol']) });
  const b = fake(sh);
  const r2 = await b.gate.startBattle({ formation: ['magic'], status, modes: sh, mode: 'cw_patrol' });
  check(r2.ok === false && /15:30から/.test(r2.message) && b.calls.spend === 0, '授業の時間：「15:30から」・使わない');

  const st = server({ catwars: false }, { _catwars_student_lock: true });
  const c = fake(st);
  const r3 = await c.gate.startBattle({ formation: ['magic'], status, modes: st, mode: 'cw_chapter' });
  check(r3.ok === false && r3.message === STUDENT_LOCK_MESSAGE && c.calls.spend === 0, '番号ごとの停止・使わない');

  const d = fake(server(), { spendFails: true, after: server({ cw_expedition: false }) });
  const r4 = await d.gate.startBattle({ formation: ['magic'], status, modes: server(), mode: 'cw_expedition' });
  check(r4.ok === false && r4.kind === 'mode' && r4.message === NOT_YET, 'spend が ことわられたとき：読みなおして その鍵が 閉じていれば その文');

  const e = fake(shut, { student: null });
  const r5 = await e.gate.startBattle({ formation: ['magic'], status: null, modes: null, mode: 'cw_friend' });
  check(r5.ok === true && !r5.spent && e.calls.modes === 0 && e.calls.spend === 0, '名乗っていない子：通す・モードを 読まない');
}

// ── [8] ──
console.log('[8] つなぎ');
{
  const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  const cw = src('catwars/components/CatWars.tsx');
  const begin = cw.slice(cw.indexOf('const beginBattle'), cw.indexOf('const handleSettle'));
  check(/const mode = fightModeOf\(fightPicks\)/.test(begin) && begin.indexOf('const mode = fightModeOf') < begin.indexOf('startSortie(formation,'), 'beginBattle：戦いの鍵を 関門に わたす');
  check(/legendShut \? null/.test(begin), '伝説が 閉じているあいだは 出会いの 抽選を しない');
  const v = src('catwars/components/versus/VersusParts.tsx');
  check((v.match(/startSortie\(form, \{ mode: 'cw_versus' \}\)/g) ?? []).length === 2 && !/startSortie\(form\)/.test(v), '同時対戦：関門に cw_versus（へや・れんしゅうの 2つとも）');
  check(/if \(lockedRef\.current\) return;\s*\n\s*const r = await roomState/.test(v) && /!shut\) void leaveRoom/.test(v), '同時対戦：閉じているあいだは へやの 読みなおし・「でる」を 送らない');
  check(!/sortieLock\(|homeLock \?\?|locked=\{homeLock\}/.test(cw), '入口は 鍵ごとの 文を つかう（homeLock を そのまま わたさない）');
  check(!/fetchSanmonModes/.test(src('catwars/portal/modes.ts')), 'modes.ts は 通信しない（モードの 読みは usePortal の 1本だけ）');
}

console.log(fails === 0 ? '\n✓ モードの開け閉めの試験は ぜんぶ通った' : `\n✗ ${fails} 件 失敗`);
if (fails > 0) process.exit(1);
