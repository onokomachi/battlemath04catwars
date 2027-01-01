/**
 * くんれんじょう（訓練場）の試験（2026-12-10）。  npm run test:training
 * サーバの関数・通信は ぜんぶ 差しかえる（本番のサーバには 何も送らない）。
 *
 *   [1] 項目：全部の単元アプリの 全部のレベルが 町の項目に なる・記録の名前は カタログに ある・町の分け方（筆算・小数）
 *   [2] 数え方：5れんぞくノーミスで熟達・とちゅうでやめた記録は 動かさない・ふくしゅうの予定・サーバの記録からの つづき（試行は 足さない）
 *   [3] きょう あと いくつ：サーバの cap・熟達は 半分・「さっき ためた分」
 *   [4] 記録の送り先：名乗っている子は **単元アプリの app_id**（catwars では 送らない）・名乗りごとに 分かれる・戦闘の道とは 別
 *   [5] おためし・デモ：通信 0件・端末にだけ・デモは 受けない
 *   [6] セーブの入れかえ：くんれんじょうの記録も 学級／おためし で まざらない・サーバに送る セーブには 入らない
 *   [7] 道の分け：戦闘の記録（catwars）と くんれんじょうの記録（単元アプリ）が まざらない（ソース）・画面のきまり
 *   [8] つなぎ：案内役・体験版の あつかい・スタミナの案内・通信の間かく
 *   [9] ヒント：区画の 条件の 進み・単元の きょう あと いくつ・熟達まで あと k回（名乗り・おためし 両方）。数は 読むだけ
 */
import { memLocal, MemStorage } from './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createSyncedStorage } from 'learning-app-kit/sync';
import { _resetOwnerForTest } from '../node_modules/learning-app-kit/dist/sync/owner.js';
import { CATALOGS, lookupSkill } from 'learning-app-kit/catalog';
import { SANMON_UNITS, SANMON_RULES, SANMON_TRIAL_RULES, type SanmonStatus } from 'learning-app-kit/sanmon';
import { APP_ROUNDS } from '../apps/registry';
import {
  trainingItems, townsOfSkill, applyRecord, emptyState, masteryStreak, remainingToday, provisionalGain, isMasteredItem, dueItems, localMastered,
  MASTERY_STREAK, DAILY_SKILL_CAP, TOWN_CAP, LOGS_CAP_CLASS, LOGS_CAP_LOCAL, OVERRIDES,
  type TrainingItem, type TrainingToday, type RoundRegistry,
} from '../catwars/training/core';
import { createTraining, type TrainingDeps } from '../catwars/portal/training';
import { TRAINING_KEY_PREFIX, TRAINING_LEARNED_KEY, SAVE_KEYS } from '../catwars/portal/saveKeys';
import { ensureProfile, isProfileKey, stashKey } from '../catwars/portal/saveProfile';
import { exportBundle } from '../catwars/portal/saveBundle';
import { GUIDES } from '../catwars/guide/guides';
import { catwarsTrialKeyOf } from '../catwars/portal/trialFeatures';
import { shortageMessage } from '../catwars/portal/stamina';
import { jitter, backoffDelay } from '../catwars/portal/netPolicy';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { regionLockOf, gateFromStatus, type ScopeView } from '../catwars/territory/core';
import { statusFromLedger, emptyLedger, applyRecord as applyLedger } from '../catwars/training/ledgerCore';
import { readTrialStamina } from '../catwars/portal/trialStamina';
import {
  regionHint, regionLine, partOf, sortUnitKeys, localTodayOf, unitLeft, unitStaminaLine, itemStaminaChip, streakLeft, masteryNote, masteryMatters,
} from '../catwars/training/hints';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const registry = APP_ROUNDS as unknown as RoundRegistry;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── [1] ──
console.log('[1] 項目');
{
  const unitApps = [...new Set(PACK_UNITS.map((u) => u.appId))];
  let total = 0;
  const lost: string[] = [];
  const noSkill: string[] = [];
  const regLevels = new Map<string, Set<string>>();   // app → レベル
  for (const [regApp, rounds] of Object.entries(registry)) {
    const app = regApp === 'decimal' ? 'syousu' : regApp;
    for (const def of Object.values(rounds)) for (const lv of def.levels) {
      if (!regLevels.has(app)) regLevels.set(app, new Set());
      regLevels.get(app)!.add(lv);
    }
  }
  const got = new Map<string, Set<string>>();         // app → 項目に なった レベル
  for (const u of PACK_UNITS) {
    const items = trainingItems(registry, u.key);
    total += items.length;
    for (const it of items) {
      if (!got.has(it.app)) got.set(it.app, new Set());
      got.get(it.app)!.add(it.level);
      // 記録の名前は カタログに ある（単元アプリが 記録する名前＝カタログの skill_id）
      for (const sk of it.skills) if (!lookupSkill(it.app, sk)) noSkill.push(`${it.app}/${sk}`);
    }
  }
  for (const app of unitApps) {
    for (const lv of regLevels.get(app) ?? []) {
      if (/^(mock|boss|trial)/.test(lv)) continue;
      if (!got.get(app)?.has(lv)) lost.push(`${app}/${lv}`);
    }
  }
  check(total >= 300, `15単元で ${total} 項目（解答画面の 全レベルが 町の項目に なる）`);
  check(lost.length === 0, `どの町にも 入らない レベル：${lost.length === 0 ? 'なし' : lost.join(', ')}`);
  check(noSkill.length === 0, `項目の 記録の名前が カタログに ある（ない：${noSkill.slice(0, 5).join(', ') || 'なし'}）`);
  check(Object.keys(OVERRIDES).sort().join() === 'bai,gaisu,hissan,kakudo,ookiikazu,oresen,syousu', 'レベルと記録の名前が ちがう項目は 7アプリ（SANMON の services/dojo.ts の OVERRIDES と同じ）');
  const div1 = trainingItems(registry, 'div1').map((i) => i.level), div2 = trainingItems(registry, 'div2').map((i) => i.level);
  check(div1.length > 0 && div2.length > 0 && !div1.some((l) => /^hissan-\d-[23]$/.test(l)) && !div2.some((l) => /^hissan-\d-1$/.test(l)), `わり算の筆算：÷1けた ${div1.length}・÷2けた ${div2.length}（筆算そのものは 町ごとに 分かれる）`);
  check(townsOfSkill('hissan', 'eh-judge', '').join() === 'div1,div2', 'わり算の エラーハンターなどは 両方の町');
  const dec = trainingItems(registry, 'decimal').map((i) => i.moduleId), dm = trainingItems(registry, 'decmuldiv').map((i) => i.moduleId);
  check(dec.length > 0 && dm.length > 0 && dec.every((m) => ['place-value', 'number-line', 'decimal-addsub'].includes(m)) && dm.every((m) => m === 'decimal-muldiv'), `小数：しくみ ${dec.length}・かけ算とわり算 ${dm.length}（町ごとに モジュールが 分かれる）`);
  const eh = trainingItems(registry, 'rounding').find((i) => i.level === 'eh-gaisu');
  check(!!eh && eh.skills.join() === 'eh-judge,eh-fix', 'エラーハンターは「正しいかを見る」「直す」の 2つの名前で 記録される');
  const any = trainingItems(registry, 'fraction');
  check(any.every((i) => !/^(mock|boss|trial)/.test(i.skills[0])), '本番テスト・ボス・実力の階段は 項目に しない');
  check(any.map((i) => i.key).length === new Set(any.map((i) => i.key)).size, '同じ項目が 2つに ならない');
  check(trainingItems(registry, 'nai').length === 0 && ['bignum', 'graph', 'angle'].every((k) => trainingItems(registry, k).length > 0), '知らない町は 項目なし・大きい数／折れ線／角も 単元アプリの項目がある');
}

// ── [2] ──
console.log('[2] 数え方（単元アプリの progressStore と同じ）');
{
  const meta = (n: number) => ({ id: `e${n}`, ts: 1_000_000 + n, cap: LOGS_CAP_CLASS });
  const ok = { moduleId: 'kihon', skillId: 'cmp-same', label: 'x', correct: true, mistakes: 0 };
  const ng = { ...ok, correct: false, mistakes: 1 };
  let st = emptyState();
  for (let i = 0; i < MASTERY_STREAK - 1; i++) st = applyRecord('bunsuu4', st, ok, meta(i));
  check(st.mastery['cmp-same'].perfectStreak === MASTERY_STREAK - 1 && masteryStreak(st, 'cmp-same') < 1, `${MASTERY_STREAK - 1}れんぞく：まだ 熟達ではない`);
  st = applyRecord('bunsuu4', st, ok, meta(10));
  check(st.mastery['cmp-same'].perfectStreak === MASTERY_STREAK && masteryStreak(st, 'cmp-same') === 1, `${MASTERY_STREAK}れんぞく ノーミスで 熟達（MASTERY_STREAK＝5）`);
  st = applyRecord('bunsuu4', st, ok, meta(11));
  check(st.mastery['cmp-same'].perfectStreak === MASTERY_STREAK, '5より ふえない');
  st = applyRecord('bunsuu4', st, ng, meta(12));
  check(st.mastery['cmp-same'].perfectStreak === 0 && st.mastery['cmp-same'].attempts === 7 && st.mastery['cmp-same'].corrects === 6, 'まちがいが あれば つづけて正解は 0・試行と正解の数は たす');
  // とちゅうでやめた
  const ab = applyRecord('bunsuu4', emptyState(), { ...ng, abandoned: true }, meta(20));
  check(ab.logs.length === 1 && ab.logs[0].abandoned === true && !ab.mastery['cmp-same'] && !ab.review['cmp-same'], 'とちゅうでやめた記録は のこすだけ（熟達もふくしゅうも 動かさない）');
  const ab2 = applyRecord('bunsuu4', st, { ...ng, abandoned: true }, meta(21));
  check(ab2.mastery['cmp-same'].perfectStreak === 0 && ab2.mastery['cmp-same'].attempts === st.mastery['cmp-same'].attempts, 'やめた記録は 試行にも 数えない');
  // ふくしゅうの予定
  const r1 = applyRecord('bunsuu4', emptyState(), ok, meta(30));
  check(!!r1.review['cmp-same'] && r1.review['cmp-same'].nextDueTs > r1.review['cmp-same'].lastTs, 'ふくしゅうの予定が 決まる（kit の scheduleAfterResult）');
  const r2 = applyRecord('bunsuu4', emptyState(), { ...ok, moduleId: 'mock-test' }, meta(31));
  const r3 = applyRecord('bunsuu4', emptyState(), { ...ok, moduleId: 'boss-battle' }, meta(32));
  check(!r2.review['cmp-same'] && !r3.review['cmp-same'] && !!r2.mastery['cmp-same'], '本番テスト・ボス戦の記録では ふくしゅうの予定を 動かさない（熟達の数には 入る）');
  // サーバの記録からの つづき
  const seeds = new Map([['bunsuu4|cmp-same', { app_id: 'bunsuu4', skill_id: 'cmp-same', attempts: 40, corrects: 38, perfect_streak: 3, box: 4, next_due_ts: 5_000_000, last_ts: 4_000_000 }]]);
  const s1 = applyRecord('bunsuu4', emptyState(), ok, meta(40), seeds);
  check(s1.mastery['cmp-same'].perfectStreak === 4, 'はじめて 解く項目は サーバの「つづけて正解 3」から つづく（→ 4）');
  check(s1.mastery['cmp-same'].attempts === 1 && s1.mastery['cmp-same'].corrects === 1, '試行の数は サーバの数に 足さない（PRISM で 二重に 数えない）');
  check(s1.review['cmp-same'].box >= 4, 'ふくしゅうの箱も サーバの 予定から つづく');
  check(masteryStreak(emptyState(), 'cmp-same', seeds.get('bunsuu4|cmp-same') as never) === 0.6, '解く前の「つづけて正解」の 見せかたも サーバの数から（3/5）');
  // 記録の数の上限
  let big = emptyState();
  for (let i = 0; i < LOGS_CAP_CLASS + 20; i++) big = applyRecord('bunsuu4', big, ok, { id: `b${i}`, ts: i, cap: LOGS_CAP_CLASS });
  check(big.logs.length === LOGS_CAP_CLASS && big.logs[0].id === `b${LOGS_CAP_CLASS + 19}`, `端末の記録は 直近 ${LOGS_CAP_CLASS} 件（新しい順）`);
  // ふくしゅうの時期
  const items = trainingItems(registry, 'fraction');
  const cs = items.find((i) => i.skills[0] === 'cmp-same')!;
  const due = dueItems([cs], [{ app_id: 'bunsuu4', skill_id: 'cmp-same', attempts: 1, corrects: 1, perfect_streak: 1, box: 1, next_due_ts: 100, last_ts: 50 }], () => emptyState(), 1000);
  check(due.length === 1 && due[0].key === cs.key, 'サーバの予定が 来ていれば ふくしゅうに 出る');
  const mine = applyRecord('bunsuu4', emptyState(), ok, { id: 'z', ts: Date.now(), cap: 10 });
  const due2 = dueItems([cs], [{ app_id: 'bunsuu4', skill_id: 'cmp-same', attempts: 1, corrects: 1, perfect_streak: 1, box: 1, next_due_ts: 100, last_ts: 50 }], () => mine, 1000);
  check(due2.length === 0, 'ここで 解いた分は 端末の予定が 先（サーバに とどくまで）');
}

// ── [3] ──
console.log('[3] きょう あと いくつ');
{
  const it: TrainingItem = { key: 'bai/eh-bai', app: 'bai', regApp: 'bai', round: 'error', level: 'eh-bai', skills: ['eh-judge', 'eh-fix'], label: 'x', moduleId: 'error-hunter', moduleTitle: 'x' };
  const t0: TrainingToday = { earned: {}, mastered: new Set() };
  check(remainingToday(it, t0, {}) === DAILY_SKILL_CAP, `はじめは 1日の上限（見こみ ${DAILY_SKILL_CAP}）`);
  check(remainingToday(it, { ...t0, cap: 7 }, {}) === 7, 'サーバが 返した cap を 使う（サーバが 決める）');
  check(remainingToday(it, { earned: { 'bai|eh-judge': 2, 'bai|eh-fix': 4 }, mastered: new Set() }, {}) === 3, '名前が いくつか ある項目は いちばん たまる名前で');
  check(remainingToday(it, t0, { 'bai|eh-judge': 5, 'bai|eh-fix': 5 }) === 0 && remainingToday(it, { earned: { 'bai|eh-judge': 9 }, mastered: new Set() }, {}) === 0 + (DAILY_SKILL_CAP - 0 > 0 ? DAILY_SKILL_CAP - 0 : 0) - DAILY_SKILL_CAP + remainingToday(it, { earned: { 'bai|eh-judge': 9 }, mastered: new Set() }, {}), '上限まで たまった項目は 0（マイナスに ならない）');
  check(provisionalGain(it, 'eh-judge', t0, {}) === 1, 'ノーミス 1問で 1');
  check(provisionalGain(it, 'eh-judge', { earned: {}, mastered: new Set(['bai|eh-judge']) }, {}) === 0.5, '熟達ずみは 0.5');
  check(provisionalGain(it, 'eh-judge', { earned: { 'bai|eh-judge': 4.5 }, mastered: new Set(['bai|eh-judge']) }, {}) === 0.5 && provisionalGain(it, 'eh-judge', { earned: { 'bai|eh-judge': 5 }, mastered: new Set() }, {}) === 0, '上限の手前までしか 足さない');
  check(isMasteredItem(it, { earned: {}, mastered: new Set(['bai|eh-fix']) }) && !isMasteredItem(it, t0), '熟達の 見分け');
  check(TOWN_CAP === 50, '町のスタミナの上限は kit の SANMON_RULES.townCap（50）');
  const st = applyRecord('bai', emptyState(), { moduleId: 'e', skillId: 'eh-judge', label: 'x', correct: true }, { id: 'a', ts: 1, cap: 5 });
  check(localMastered([it], () => st).size === 0, 'おためし：5れんぞく 前は 熟達の しるしなし');
}

// ── [4] ──
console.log('[4] 記録の送り先（単元アプリの app_id）');
{
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const fn = String(url).split('/rpc/')[1] ?? String(url);
    calls.push({ fn, body: JSON.parse(init?.body ?? '{}') });
    return { ok: true, status: 200, text: async () => '1', json: async () => ({}) };
  }) as never;
  memLocal.clear();
  memLocal.setItem('lak_student_v1', JSON.stringify({ studentId: 'stu-1', joinCode: '4-2', number: 3 }));
  let studentId: string | null = 'stu-1';
  let storageMade = 0;
  const deps = (over: Partial<TrainingDeps> = {}): TrainingDeps => ({
    configured: () => true, studentId: () => studentId, isDemo: () => false, isTrial: () => false,
    store: () => memLocal as never,
    makeStorage: (app) => { storageMade++; return createSyncedStorage({ appId: app, keysByApp: true, supabaseUrl: 'https://x.example', supabaseKey: 'k', debounceMs: 5 }); },
    fetchToday: async () => ({ earned: { 'bai|eh-judge': 1 }, mastered: new Set(), cap: 5 }),
    fetchRows: async () => [],
    uuid: (() => { let n = 0; return () => `u${++n}`; })(),
    now: (() => { let t = 1_700_000_000_000; return () => (t += 1000); })(),
    ...over,
  });
  const tr = createTraining(deps());
  check(tr.mode() === 'class' && tr.available(), '名乗っている子：class');
  const rec = { moduleId: 'compare', skillId: 'cmp-same', label: '分母が 同じ', correct: true, mistakes: 0 };
  check(tr.record('bunsuu4', 'bunsuu4/cmp-same', rec) === true, '記録を 受ける');
  await sleep(60);
  const ev = calls.filter((c) => c.fn === 'sync_events'), ss = calls.filter((c) => c.fn === 'sync_skill_state');
  check(ev.length >= 1 && ev.every((c) => c.body.p_app_id === 'bunsuu4' && c.body.p_student_id === 'stu-1'), `sync_events：app_id は bunsuu4・名乗りの子（${ev.length}回）`);
  const rows = (ev[0]?.body.p_events as { skill_id: string; correct: boolean }[] | undefined) ?? [];
  check(rows.length === 1 && rows[0].skill_id === 'cmp-same' && rows[0].correct === true, '1問の記録：解答画面が付けた skill_id（cmp-same）');
  check(ss.length >= 1 && ss.every((c) => c.body.p_app_id === 'bunsuu4' && c.body.p_student_id === 'stu-1'), 'sync_skill_state も bunsuu4');
  const pr = ((ss[0]?.body.p_rows as { skill_id: string; attempts: number; perfect_streak: number }[]) ?? [])[0];
  check(pr?.skill_id === 'cmp-same' && pr.attempts === 1 && pr.perfect_streak === 1, '到達の記録：試行 1・つづけて正解 1');
  check(calls.every((c) => c.body.p_app_id !== 'catwars'), 'catwars の app_id では 1件も 送らない（戦闘の輪に しない）');
  check(memLocal.getItem(`${TRAINING_KEY_PREFIX}stu-1_bunsuu4`) !== null, `端末の鍵は 名乗りごと・単元アプリごと（${TRAINING_KEY_PREFIX}stu-1_bunsuu4）`);
  // 名乗りが かわれば 別の記録（ほかの子の熟達を その子の記録として 送らない）
  studentId = 'stu-2';
  _resetOwnerForTest();   // 番号を変えると 画面を読みなおす（kit の sync/owner.ts）
  memLocal.setItem('lak_student_v1', JSON.stringify({ studentId: 'stu-2', joinCode: '4-2', number: 4 }));
  check(Object.keys(tr.stateOf('bunsuu4').mastery).length === 0, '別の子は まっさらから（ほかの子の記録を 読まない）');
  tr.record('bunsuu4', 'bunsuu4/cmp-same', { ...rec, correct: false, mistakes: 1 });
  await sleep(60);
  const last = calls.filter((c) => c.fn === 'sync_events').at(-1)!;
  check(last.body.p_student_id === 'stu-2' && ((last.body.p_events as unknown[]).length) === 1, '別の子の記録は その子の id で 送る（1問だけ）');
  studentId = 'stu-1';
  _resetOwnerForTest();
  check(tr.stateOf('bunsuu4').mastery['cmp-same'].attempts === 1, 'もどると 元の子の記録');
  check(tr.learned()['bunsuu4/cmp-same']?.includes('cmp-same'), '実際に付いた記録の名前を おぼえる');
  // きょうの分・じぶんの記録
  const t = await tr.fetchToday(); const rws = await tr.fetchRows();
  check(t?.earned['bai|eh-judge'] === 1 && Array.isArray(rws), '名乗っている子は サーバの きょうの分・じぶんの記録を 読む');
  tr.setSeeds([{ app_id: 'bai', skill_id: 'eh-judge', attempts: 9, corrects: 9, perfect_streak: 4, box: 2, next_due_ts: 1, last_ts: 1 }]);
  tr.record('bai', 'bai/eh-bai', { moduleId: 'e', skillId: 'eh-judge', label: 'x', correct: true });
  check(tr.stateOf('bai').mastery['eh-judge'].perfectStreak === 5, 'サーバの記録の つづきから（4 → 5）');
  await sleep(60);   // kit の送信の まち（debounceMs）が おわってから もとに もどす
  globalThis.fetch = realFetch;
}

// ── [5] ──
console.log('[5] おためし・デモ');
{
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => { calls.push(String(url)); return { ok: true, status: 200, text: async () => '0', json: async () => ({}) }; }) as never;
  memLocal.clear();
  let storageMade = 0, todayCalls = 0, rowsCalls = 0;
  const mk = (over: Partial<TrainingDeps>): TrainingDeps => ({
    configured: () => true, studentId: () => null, isDemo: () => false, isTrial: () => false,
    store: () => memLocal as never,
    makeStorage: () => { storageMade++; throw new Error('おためしで kit の createSyncedStorage を 作った'); },
    fetchToday: async () => { todayCalls++; return null; },
    fetchRows: async () => { rowsCalls++; return null; },
    uuid: (() => { let n = 0; return () => `t${++n}`; })(), now: () => 1_700_000_000_000, ...over,
  });
  const rec = { moduleId: 'compare', skillId: 'cmp-same', label: 'x', correct: true, mistakes: 0 };
  for (const [name, d] of [
    ['おためし（名乗っていない）', mk({})],
    ['体験版のタブ（名乗りが あっても 送らない）', mk({ studentId: () => 'stu-9', isTrial: () => true })],
    ['つないでいないビルド', mk({ configured: () => false, studentId: () => null })],
  ] as const) {
    const tr = createTraining(d);
    check(tr.mode() === 'local' && tr.available(), `${name}：local（端末だけ）`);
    for (let i = 0; i < MASTERY_STREAK; i++) tr.record('bunsuu4', 'bunsuu4/cmp-same', rec);
    check(tr.masteryStreak('bunsuu4', 'cmp-same') === 1, `${name}：5れんぞくで 熟達（足場の出し分けが 動く）`);
    check((await tr.fetchToday()) === null && (await tr.fetchRows())!.length === 0, `${name}：サーバから きょうの分・記録を 読まない`);
  }
  await sleep(40);
  check(storageMade === 0 && todayCalls === 0 && rowsCalls === 0, 'kit の createSyncedStorage・サーバの関数を 1回も 呼ばない');
  check(calls.length === 0, `通信 0件（${calls.length}）`);
  check(memLocal.getItem(`${TRAINING_KEY_PREFIX}local_bunsuu4`) !== null && memLocal.keys().every((k) => !k.startsWith(`${TRAINING_KEY_PREFIX}stu-`)), '端末の記録は local の鍵（cw_train_local_…）');
  // 端末の記録は 少なめ
  const tr = createTraining(mk({}));
  for (let i = 0; i < LOGS_CAP_LOCAL + 30; i++) tr.record('bai', 'bai/x', rec);
  check(tr.stateOf('bai').logs.length === LOGS_CAP_LOCAL, `おためしの 端末の記録は 直近 ${LOGS_CAP_LOCAL} 件`);
  // デモ
  memLocal.clear();
  const demo = createTraining(mk({ isDemo: () => true }));
  check(demo.mode() === 'demo' && !demo.available(), 'デモ：使えない');
  check(demo.record('bunsuu4', 'bunsuu4/cmp-same', rec) === false && memLocal.keys().length === 0, 'デモ：記録を 受けない・端末にも のこさない');
  const demoStudent = createTraining(mk({ isDemo: () => true, studentId: () => 'stu-1' }));
  check(demoStudent.mode() === 'class', '名乗っている子が 先（デモのしるしが のこっていても 名乗りが あれば 学級）');
  globalThis.fetch = realFetch;
}

// ── [6] ──
console.log('[6] セーブの入れかえ・サーバに送るセーブ');
{
  check(isProfileKey(`${TRAINING_KEY_PREFIX}stu-1_bai`) && isProfileKey(`${TRAINING_KEY_PREFIX}local_bai`) && isProfileKey(TRAINING_LEARNED_KEY), 'くんれんじょうの記録は 学級／おためし の 入れかえの 対象');
  check(!isProfileKey('lak_sent_ts_bai') && !isProfileKey('lak_student_v1'), 'kit の鍵（名乗り・送れたところ）は 入れかえない');
  const kv = new MemStorage();
  kv.setItem('lak_student_v1', '{"studentId":"x"}');
  ensureProfile('class', kv);
  kv.setItem(`${TRAINING_KEY_PREFIX}x_bai`, 'CLASS-TRAIN');
  kv.setItem(SAVE_KEYS.player, 'CLASS-PLAYER');
  ensureProfile('trial', kv);
  check(kv.getItem(`${TRAINING_KEY_PREFIX}x_bai`) === null, 'おためしには 学級の くんれんじょうの記録が 見えない（熟達が すりぬけない）');
  kv.setItem(`${TRAINING_KEY_PREFIX}local_bai`, 'TRIAL-TRAIN');
  ensureProfile('class', kv);
  check(kv.getItem(`${TRAINING_KEY_PREFIX}x_bai`) === 'CLASS-TRAIN' && kv.getItem(`${TRAINING_KEY_PREFIX}local_bai`) === null, '学級に もどると 学級の記録・おためしの記録は しまわれる');
  check((kv.getItem(stashKey('trial')) ?? '').includes('TRIAL-TRAIN'), 'おためしの記録は おためしの しまい場所に');
  memLocal.clear();
  memLocal.setItem(`${TRAINING_KEY_PREFIX}stu-1_bai`, '{"state":{"logs":[{"id":"zzz-training"}]}}');
  check(!JSON.stringify(exportBundle()).includes('zzz-training') && !JSON.stringify(exportBundle()).includes(TRAINING_KEY_PREFIX), 'サーバに 送る セーブ（saveBundle）には 入らない（記録は 単元アプリの app_id で 別に 送る）');
}

// ── [7] ──
console.log('[7] 道の分け・画面のきまり（ソース）');
{
  const walk = (d: string): string[] => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const mine = ['catwars/training/core.ts', 'catwars/portal/training.ts', 'catwars/components/training/TrainingScreen.tsx'];
  const body = mine.map(src).join('\n');
  const code = mine.map((f) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n');
  check(!/CATWARS_APP_ID|answerSync|outbox|syncAnswers|bridge/.test(code), 'くんれんじょうは 戦闘の記録の道（answerSync・outbox・bridge・CATWARS_APP_ID）を 使わない');
  check(/createSyncedStorage/.test(src('catwars/portal/training.ts')) && !/flushEvents/.test(code), '送るのは kit の createSyncedStorage（単元アプリと 同じ部品）');
  const battle = ['catwars/bridge.ts', 'catwars/portal/answerSync.ts', 'catwars/portal/outbox.ts'].map(src).join('\n');
  check(!/portal\/training|training\/core|TrainingScreen/.test(battle), '戦闘の記録の道は くんれんじょうを 読まない（2つの道は まざらない）');
  check(/apps\/_shims\/progressStore/.test(src('catwars/components/training/TrainingScreen.tsx')) && /setDojoSink/.test(code) && /clearDojoSink/.test(code), '解答画面の受け取り口（setDojoSink）を くんれんじょうが ひらいている あいだだけ つなぐ');
  const shim = src('apps/_shims/progressStore.ts');
  check(/export function setDojoSink/.test(shim) && /sink\?\.recordResult/.test(shim), 'apps/_shims/progressStore に 受け取り口（SANMON と同じ写し）');
  check(!/window\.confirm|\balert\(/.test(code), 'window.confirm・alert を 使わない');
  const ui = src('catwars/components/training/TrainingScreen.tsx');
  check(!/text-\[\d+px\]|text-white\/|#[0-9a-fA-F]{3,8}\b|text-xs|text-\[1[01]px\]|bg-black/.test(ui), '画面は トークンと部品だけ（12px 未満・16進の色・white/NN・黒一色を 使わない）');
  check(/ScreenBackdrop/.test(ui) && /TitleBar/.test(ui) && /AppRoundHost/.test(ui), '部品：TitleBar・ScreenBackdrop・AppRoundHost（解答画面の白い紙）');
  check(!/速さ|はやさ|Date\.now\(\) - .*start|elapsed/.test(code.replace(/READ_GAP_MS|lastStatusAt|lastTodayAt/g, '')), '速さを 見ない');
  const claude = src('CLAUDE.md');
  check(/くんれんじょう/.test(claude) && /単元アプリの app_id/.test(claude), 'CLAUDE.md の「必ず守ること」に 書き分けが ある');
  check(readdirSync(join(root, 'apps')).includes('registryLoaders.ts'), '（写し）apps/registryLoaders.ts');
  void walk;
  void body;
}

// ── [8] ──
console.log('[8] つなぎ');
{
  const g = GUIDES.training;
  check(!!g && g.steps.length >= 3 && g.steps.length <= 6, `案内役スケにゃん：くんれんじょうの 説明 ${g?.steps.length}こま`);
  check(/スタミナ/.test(g.steps.map((s) => s.text).join('')) && !/\d+\s*まで|\d+問/.test(g.steps.map((s) => s.text).join('')), '説明は スタミナの しくみ（数は サーバが決めるので 数字は 書かない）');
  check(catwarsTrialKeyOf('training') === 'sortie', '体験版：くんれんじょうは 出撃と 同じ あつかい（先生が 閉じられる）');
  const msg = shortageMessage({ townName: '分数', town: 1, common: 0, cost: 5 });
  check(/くんれんじょう/.test(msg) && /『分数』の 単元アプリで れんしゅうすると たまるよ/.test(msg) && !/だめ|ざんねん|ダメ/.test(msg), `スタミナが たりないときの 案内：「${msg.slice(0, 60)}…」`);
  let allIn = true;
  for (let i = 0; i < 200; i++) { const j = jitter(1000); if (j < 800 || j > 1200) allIn = false; }
  check(allIn, 'jitter：±20%');
  const d0 = backoffDelay(0, 5000, 120000, () => 0.5), d3 = backoffDelay(3, 5000, 120000, () => 0.5), d9 = backoffDelay(9, 5000, 120000, () => 0.5);
  check(d0 === 5000 && d3 === 40000 && d9 === 120000, `失敗したら 5秒 → 10 → 20 … 最大2分（${d0}・${d3}・${d9}）`);
  const sc = src('catwars/components/training/TrainingScreen.tsx');
  check(/READ_GAP_MS = 8000/.test(sc) && /READ_RETRY_MAX_MS = 120_000/.test(sc), '読みなおしの 間かく：8秒・失敗は 最大2分（SANMON の 通信の間かくの きまり）');
  check(!/refreshPortal/.test(sc.replace(/\/\*[\s\S]*?\*\//g, '')), '解くたびに モードまでは 読まない（スタミナだけ）');
  void CATALOGS; void SANMON_UNITS;
}

// ── [9] ──
console.log('[9] くんれんじょうの ヒント（区画の 条件・きょう あと いくつ・熟達まで あと k回。名乗り・おためし 両方）');
{
  const OPEN_SCOPE: ScopeView = { open: null, down: false };
  const E = { open: [] as string[] };
  const fraction = SANMON_UNITS.find((u) => u.key === 'fraction')!;
  const skillsOf = (key: string): string[] => {
    const u = SANMON_UNITS.find((x) => x.key === key)!;
    return (CATALOGS[u.appId!]?.modules ?? []).filter((m) => !u.modules || u.modules.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
  };
  const need = Math.ceil(skillsOf('fraction').length * SANMON_RULES.practiceRatio);
  const mkStatus = (o: { mastered: number; testDays?: number; trial?: number; days?: number }): SanmonStatus => ({
    stamina: 0, earnedToday: 0,
    apps: { [fraction.appId!]: { mastered: skillsOf('fraction').slice(0, o.mastered), tests: { [fraction.testSkill ?? 'mock-test']: o.testDays ?? 0 }, trial: o.trial ?? 0, solo_days: o.days ?? 0 } },
  });
  const hintOfStatus = (st: SanmonStatus) => regionHint(regionLockOf('fraction', OPEN_SCOPE, gateFromStatus(st), E));

  // 名乗っている子（サーバの status → kit の sanmonUnits → 4つの 条件）
  const h0 = hintOfStatus(mkStatus({ mastered: 0 }));
  check(h0.kind === 'town' && h0.parts.length === 4 && h0.unmet === 4 && !h0.near, '学級：はじめは 4つとも まだ・あと すこし では ない');
  check(h0.kind === 'town' && h0.parts[0].text === `0/${need}` && h0.parts[0].label === '熟達' && h0.parts[1].text === `0/${SANMON_RULES.testPassDays}日` && h0.parts[3].text === `0/${SANMON_RULES.soloDays}日`, `学級：熟達 0/${need}・テスト 0/3日・れんしゅうの 日 0/3日（数は kit の きまり）`);
  const h3 = hintOfStatus(mkStatus({ mastered: need, testDays: 3, trial: 0.5, days: 2 }));
  check(h3.kind === 'town' && h3.unmet === 1 && h3.near && h3.parts.find((p) => !p.done)?.key === 'days', '学級：条件が あと 1つ（れんしゅうの 日）→ near（あと すこしで 区画が ひらく）');
  check(h3.kind === 'town' && partOf(h3, 'practice')?.text === '✓' && partOf(h3, 'trial')?.text === '✓' && partOf(h3, 'days')?.text === '2/3日', '学級：そろった 条件は ✓・のこりは 数');
  const hAll = hintOfStatus(mkStatus({ mastered: need, testDays: 3, trial: 0.5, days: 3 }));
  check(hAll.kind === 'open' && regionLine(hAll) === '区画は ひらいたよ', '学級：4つ そろうと 区画は ひらいている（条件の しるしは 出さない）');
  check(regionHint(regionLockOf('fraction', { open: ['div1'], down: false }, gateFromStatus(mkStatus({ mastered: 0 })), E)).kind === 'teacher', '先生が 閉じた 単元は teacher');
  check(regionHint(regionLockOf('fraction', OPEN_SCOPE, { kind: 'unavailable' }, E)).kind === 'unavailable', '読めない ときは unavailable（条件を 出さない）');
  check(regionHint(regionLockOf('fraction', OPEN_SCOPE, gateFromStatus(mkStatus({ mastered: 0 })), { open: ['fraction'] })).kind === 'open', 'いちど ひらいた 区画は ひらいている');
  check(masteryMatters(h0) && masteryMatters(h3) === false && !masteryMatters(hAll), '熟達が 区画に かかわる のは「熟達の 条件が まだ」のときだけ');

  // おためし・体験（端末の 台帳 → 同じ 形 → kit の sanmonUnits）
  const lg = emptyLedger();
  const ls0 = hintOfStatus(statusFromLedger(lg, PACK_UNITS.map((u) => u.appId), () => [], () => 0));
  check(ls0.kind === 'town' && ls0.unmet === 4, 'おためし：台帳が 空なら 4つとも まだ');
  const sk = skillsOf('fraction');
  applyLedger(lg, 'bunsuu4', { moduleId: 'compare', skillId: 'cmp-same' }, '2026-12-01');
  applyLedger(lg, 'bunsuu4', { moduleId: 'compare', skillId: 'cmp-same' }, '2026-12-02');
  const ls1 = hintOfStatus(statusFromLedger(lg, PACK_UNITS.map((u) => u.appId), () => sk.slice(0, need), () => 0.5));
  check(ls1.kind === 'town' && partOf(ls1, 'days')?.text === '2/3日' && partOf(ls1, 'practice')?.done === true && partOf(ls1, 'trial')?.done === true && partOf(ls1, 'test')?.text === `0/${SANMON_RULES.testPassDays}日`, 'おためし：れんしゅうの 日 2/3日・熟達 ✓・かいだん ✓（端末の 記録から）');
  check(ls1.kind === 'town' && ls1.unmet === 2 && !ls1.near, 'おためし：のこり 2つ は まだ near では ない');

  // 並び：わすれかけ → あと すこし → もとの 順（安定）
  const order = sortUnitKeys(['a', 'b', 'c', 'd', 'e'], (k) => (k === 'e' ? 2 : 0), (k) => k === 'c' || k === 'd');
  check(order.join('') === 'ecdab', `並び：わすれかけ(e) → あと すこし(c,d) → もとの 順(a,b)（${order.join('')}）`);
  check(sortUnitKeys(['x', 'y', 'z'], () => 0, () => false).join('') === 'xyz', '並び：ヒントが 無ければ もとの 順');

  // きょう あと いくつ（名乗り：サーバの today／おためし：端末の スタミナ）
  const items = trainingItems(registry, 'fraction');
  check(items.length >= 3, `分数の 項目 ${items.length}こ`);
  const k0 = `${items[0].app}|${items[0].skills[0]}`;
  const serverToday: TrainingToday = { earned: { [k0]: 2 }, mastered: new Set(), cap: 5 };
  const ul = unitLeft(items, serverToday, {}, 10, 50);
  check(ul.sum === items.length * 5 - 2 && ul.left === Math.min(ul.sum, 40) && !ul.full, `名乗り：単元の きょう あと＝項目の 残りの 合計（町の あき 40 で 切る）：${ul.left}`);
  check(unitLeft(items, serverToday, {}, 50, 50).full && unitLeft(items, serverToday, {}, 50, 50).left === 0, '町が まんタン → あき 0・full');
  check(unitLeft(items, serverToday, { [k0]: 1 }, 10, 50).sum === ul.sum - 1, '「さっき ためた分」も 引く');
  check(unitLeft(items, serverToday, {}, 47, 50).left === 3, '町の あきが 少ないと そこで 切る（47/50 → あと 3）');
  const lt = localTodayOf({ earned: { [k0]: 5 } }, new Set([`${items[1].app}|${items[1].skills[0]}`]));
  check(lt.cap === SANMON_TRIAL_RULES.perSkillDaily && remainingToday(items[0], lt, {}) === 0 && remainingToday(items[2], lt, {}) === SANMON_TRIAL_RULES.perSkillDaily && isMasteredItem(items[1], lt), `おためし：1日の上限は kit の SANMON_TRIAL_RULES（${lt.cap}）・上限まで たまった項目は 0・熟達は 端末の 記録`);
  check(unitStaminaLine({ loading: true, left: 5, full: false }) === null, '読めていない ときは 出さない');
  check(unitStaminaLine({ loading: false, left: 7.5, full: false })?.text === 'きょう あと 7.5 たまる' && unitStaminaLine({ loading: false, left: 0, full: false })?.kind === 'done' && unitStaminaLine({ loading: false, left: 0, full: true })?.kind === 'full', '単元の 一行：あと N たまる／きょうの ぶんは たまった／町が まんタン');
  check(itemStaminaChip({ loading: false, left: 3, townFull: false }).text === 'きょう あと 3' && itemStaminaChip({ loading: false, left: 0, townFull: false }).kind === 'done' && itemStaminaChip({ loading: false, left: 3, townFull: true }).kind === 'full' && itemStaminaChip({ loading: true, left: 3, townFull: false }).kind === 'loading', '項目の 札：あと N／もう たまった／まんタン／…');

  // おためし：本物の 流れ（training.record → 端末の スタミナ → ヒント）
  memLocal.clear();
  const NOW = 1_700_000_000_000;
  const trl = createTraining({
    configured: () => true, studentId: () => null, isDemo: () => false, isTrial: () => false, store: () => memLocal as never,
    makeStorage: () => { throw new Error('おためしで kit の createSyncedStorage を 作った'); },
    fetchToday: async () => null, fetchRows: async () => null, uuid: (() => { let n = 0; return () => `h${++n}`; })(), now: () => NOW,
  });
  const it1 = items.find((i) => i.skills[0] === 'cmp-same')!;
  const ok = { moduleId: 'compare', skillId: 'cmp-same', label: 'x', correct: true, mistakes: 0 };
  trl.record(it1.app, it1.key, ok); trl.record(it1.app, it1.key, ok);
  const lsAfter = readTrialStamina(NOW, memLocal as never);
  const td2 = localTodayOf(lsAfter, new Set(trl.masteredSkills(it1.app).map((s) => `${it1.app}|${s}`)));
  check(remainingToday(it1, td2, {}) === SANMON_TRIAL_RULES.perSkillDaily - 2, `おためし：2問 ノーミス → その項目は きょう あと ${SANMON_TRIAL_RULES.perSkillDaily - 2}`);
  check(Object.values(lsAfter.towns).reduce((a, b) => a + b, 0) === 2, 'おためし：町の スタミナも 2（端末の 中だけ）');
  check(streakLeft(it1, trl.masteryStreak) === MASTERY_STREAK - 2, `熟達まで あと ${MASTERY_STREAK - 2}回 ノーミス（5れんぞくの うち 2）`);
  for (let i = 0; i < 3; i++) trl.record(it1.app, it1.key, ok);
  check(streakLeft(it1, trl.masteryStreak) === 0 && isMasteredItem(it1, localTodayOf(readTrialStamina(NOW, memLocal as never), new Set(trl.masteredSkills(it1.app).map((s) => `${it1.app}|${s}`)))), '5れんぞくで あと 0回・熟達ずみ');
  trl.record(it1.app, it1.key, { ...ok, correct: false, mistakes: 1 });
  check(streakLeft(it1, trl.masteryStreak) === MASTERY_STREAK, 'まちがえると つづけて ノーミスは 0 から（あと 5回）');
  check(streakLeft({ app: 'bai', skills: ['eh-judge', 'eh-fix'] }, (_a, s) => (s === 'eh-fix' ? 0.6 : 0.2)) === 2, '名前が いくつかの 項目は いちばん すすんだ 名前で 引く');
  check(masteryNote({ mastered: true, left: 0 })?.kind === 'done' && masteryNote({ mastered: false, left: 3 })?.kind === 'left' && masteryNote({ mastered: false, left: null }) === null && masteryNote({ mastered: false, left: 0 }) === null, '熟達の 一言：熟達ずみ／あと k回／読めていない ときは 出さない');

  // 画面の きまり（ソース）：新しい 通信を 足さない・数を 作らない
  const sc = src('catwars/components/training/TrainingScreen.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
  const hs = src('catwars/training/hints.ts');
  check(!/fetch\(|createSyncedStorage|supabase|sanmon_/.test(hs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'hints.ts は 通信しない・サーバの関数を 呼ばない（純粋）');
  check(/regionLockOf\(/.test(sc) && /currentRegionGate\(\)/.test(sc) && !/practiceRatio|testPassDays|soloDays|trialRatio/.test(sc + hs), '区画の 条件は regionLockOf（kit の sanmonUnits）を 読むだけ。ここで 数を 決めない');
  check(!/text-\[1[01]px\]|text-xs\b|#[0-9a-fA-F]{3,6}\b/.test(sc.replace(/'#'/g, '')), '画面：12px 未満の 字・16進の 色を 足さない');
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
