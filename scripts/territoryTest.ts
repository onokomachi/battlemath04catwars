/**
 * 月の ちず（15区画）の試験（2026-12-14）。docs/REBUILD_SPEC.md §10。
 *
 *   npm run test:territory           … 区画の表・ひらく条件（kit の sanmonUnits）・おためしは 通信 0件・いちど ひらいたら 閉じない・読めないときは 閉じる・
 *                                      勝ちと旗の数え方・ごほうび・セーブの大きさ・戦いの組み立て（sim の決定性）・つなぎ（ソース）（数十秒。npm run check に入れた）
 *   npm run test:territory:balance   … 15区画 × 手持ちのレベルで「区画の 戦い ふつう 75〜90%」「主 55〜75%」「とかない 0%」（数分。RUNS=6 LV=1,6,12,24,40,60）
 */
import './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATALOGS } from 'learning-app-kit/catalog';
import { SANMON_UNITS, SANMON_RULES, sanmonUnits, type SanmonStatus } from 'learning-app-kit/sanmon';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { REGIONS, REGION_BY_KEY } from '../catwars/territory/regions';
import {
  WINS_FOR_BOSS, REGION_WIN_CREDITS, BOSS_FIRST_CREDITS, BOSS_FIRST_XP, emptyTerritory, sanitizeTerritory, regionLockOf, lockParts, lockShort,
  gateFromStatus, addWin, addBossWin, addOpen, bossReady, hasFlag, winsOf, flagCount, LOCK_UNAVAILABLE, LOCK_TEACHER, type RegionGate, type ScopeView,
} from '../catwars/territory/core';
import { territorySetup, territoryDifficulty, BOSS_AT, BOSS_SHIELD, chapterOfRegion } from '../catwars/territory/setup';
import { localRegionGate, classRegionGate } from '../catwars/territory/status';
import { emptyLedger, applyRecord, statusFromLedger } from '../catwars/training/ledgerCore';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { usePlayerStore } from '../catwars/store/usePlayerStore';
import { useArmyStore } from '../catwars/store/useArmyStore';
import { settleTerritory, territoryLootFor } from '../catwars/utils/settleTerritory';
import { exportBundle, importBundle, measureBundle, SAVE_BUNDLE_RAW_BYTES } from '../catwars/portal/saveBundle';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { catwarsTrialKeyOf } from '../catwars/portal/trialFeatures';
import { noteLocalRecord, readTownLedger } from '../catwars/portal/townLedger';
import { readOpened, markOpened, realOpenedDeps, type OpenedDeps } from '../catwars/portal/openedTowns';
import { usePortalStore, refreshOpened, markOpenedRegions, refreshStatusSoft, __setPortalServiceForTest, type PortalService } from '../catwars/portal/usePortal';
import { memLocal } from './lib/memStorage';
import { playTerritory, NO_SOLVE_SKILL, NORMAL_SKILL, seedFor, loadoutForLevel, chapterNoForLevel } from './botSim';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');

if (process.env.BALANCE === '1') {
  await balance();
  process.exit(fails ? 1 : 0);
}

const ALWAYS = SANMON_UNITS.filter((u) => u.alwaysOpen).map((u) => u.key);
const OPEN_SCOPE: ScopeView = { open: null, down: false };
const E = { open: [] as string[] };

/** その区画の 4つが ぜんぶ そろう status（kit の きまり：練習 7わり・テスト 3日・階段 はんぶん・ねばり 3日） */
function fullStatus(key: string, drop?: 'practice' | 'test' | 'trial' | 'days'): SanmonStatus {
  const u = SANMON_UNITS.find((x) => x.key === key)!;
  const skills = (CATALOGS[u.appId!]?.modules ?? []).filter((m) => !u.modules || u.modules.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
  const take = drop === 'practice' ? 0 : Math.ceil(skills.length * SANMON_RULES.practiceRatio);
  return {
    stamina: 0, earnedToday: 0,
    apps: { [u.appId!]: {
      mastered: skills.slice(0, take),
      tests: { [u.testSkill ?? 'mock-test']: drop === 'test' ? 0 : SANMON_RULES.testPassDays },
      trial: drop === 'trial' ? 0 : 1,
      solo_days: drop === 'days' ? 0 : SANMON_RULES.soloDays,
    } },
  };
}
const emptyStatus = (): SanmonStatus => ({ stamina: 0, earnedToday: 0, apps: {} });

// ── [1] 区画の 表 ─────────────────
console.log('[1] 区画の 表');
{
  check(REGIONS.length === 15, `区画は 15（${REGIONS.length}）`);
  const keys = REGIONS.map((r) => r.key);
  check(new Set(keys).size === 15 && keys.every((k) => PACK_UNITS.some((u) => u.key === k)), '区画の key は 単元の key（PACK_UNITS）と 1対1');
  check(PACK_UNITS.every((u) => REGION_BY_KEY[u.key]), '単元は ぜんぶ どれかの 区画になる');
  check(new Set(REGIONS.map((r) => r.boss)).size === 15 && REGIONS.every((r) => r.boss.endsWith('にゃ')), '主の名前は 15人ぜんぶ ちがう（〜にゃ）');
  check(REGIONS.every((r) => r.chapterNo >= 2 && r.chapterNo <= 8 && chapterOfRegion(r).no === r.chapterNo), '戦場は 第2〜8章（守りの 無い 第1章は 使わない）');
  check(REGIONS.map((r) => r.name).join('/').includes('ギガ高原') && REGION_BY_KEY.fraction.name.startsWith('ピース森'), '先生が 決めた 区画の名前');
}

// ── [2] ひらく 条件（kit の sanmonUnits） ─────────────────
console.log('[2] ひらく 条件：学級（名乗っている子）');
{
  const g = gateFromStatus(emptyStatus());
  for (const r of REGIONS) {
    const lock = regionLockOf(r.key, OPEN_SCOPE, g, E);
    if (ALWAYS.includes(r.key)) check(lock === null, `${r.key}：alwaysOpen は はじめから ひらいている`);
    else check(!!lock && lock.kind === 'town' && lockParts(lock).length === 4, `${r.key}：はじめは 閉じている・条件は 4つ`);
  }
  const kitOpen = sanmonUnits(emptyStatus()).filter((u) => u.open).map((u) => u.key).sort().join(',');
  const ours = REGIONS.filter((r) => regionLockOf(r.key, OPEN_SCOPE, g, E) === null).map((r) => r.key).sort().join(',');
  check(kitOpen === ours, `ひらく区画は kit の sanmonUnits と まったく同じ（${ours}）`);
  // 4つ そろう → 開く／1つ たりない → 閉じて その1つが ✓ でない
  for (const key of ['div1', 'fraction', 'decmuldiv', 'ratio']) {
    check(regionLockOf(key, OPEN_SCOPE, gateFromStatus(fullStatus(key)), E) === null, `${key}：4つ そろうと ひらく`);
    for (const drop of ['practice', 'test', 'trial', 'days'] as const) {
      const lock = regionLockOf(key, OPEN_SCOPE, gateFromStatus(fullStatus(key, drop)), E);
      const parts = lockParts(lock);
      check(!!lock && parts.length === 4 && parts.filter((p) => !p.done).map((p) => p.key).join() === drop, `${key}：${drop} だけ たりないと 閉じて、のこりは ${drop} だけ`);
    }
  }
  // 数は kit の きまり（ここで 作らない）
  const lk = regionLockOf('div1', OPEN_SCOPE, g, E);
  check(lk?.kind === 'town' && lk.test.need === SANMON_RULES.testPassDays && lk.days.need === SANMON_RULES.soloDays, `メーターの 数は kit の SANMON_RULES（テスト ${SANMON_RULES.testPassDays}日・ねばり ${SANMON_RULES.soloDays}日）`);
  check(lockShort(lk).includes('れんしゅう 0/') && lockShort(lk).includes('テスト 0/3日'), `ならびの文：${lockShort(lk)}`);
  // SANMON で いちど ひらいた 町（status.opened）は ひらいている
  check(regionLockOf('div1', OPEN_SCOPE, gateFromStatus({ ...emptyStatus(), opened: ['div1'] }), E) === null, 'SANMON で ひらいた 町（status.opened）は ひらいている');
  // いちど ひらいたら 閉じなおさない（セーブ）／足すだけ
  const saved = addOpen(emptyTerritory(), ['div1']);
  check(regionLockOf('div1', OPEN_SCOPE, g, saved) === null, 'いちど ひらいた 区画は 条件が くずれても 閉じない（セーブの open）');
  check(addOpen(saved, ['div1']) === saved && addOpen(saved, ['nope']) === saved && addOpen(saved, ['area']).open.join() === 'div1,area', 'open は 足すだけ（重ならない・ない 区画は 入れない）');
  // 読めないときは 閉じる
  const bad = regionLockOf('div1', OPEN_SCOPE, { kind: 'unavailable' }, E);
  check(bad?.kind === 'unavailable' && lockShort(bad) === 'つうしんが うまく いかないよ' && LOCK_UNAVAILABLE.includes('つうしん'), 'status が 読めない（きょうの覚えも 無い）→ 閉じる');
  check(regionLockOf('bignum', OPEN_SCOPE, { kind: 'unavailable' }, E)?.kind === 'unavailable', '読めないときは alwaysOpen の 区画も 閉じる（全部 閉じる側に 倒す）');
  check(regionLockOf('div1', OPEN_SCOPE, null, E)?.kind === 'unavailable', '材料が まだ 無い（null）→ 閉じる');
  check(classRegionGate(null).kind === 'unavailable' && classRegionGate(emptyStatus()).kind === 'class', '名乗っている子：status が 無ければ unavailable');
  check(regionLockOf('div1', OPEN_SCOPE, { kind: 'all' }, E) === null, 'デモ（all）は ぜんぶ ひらく');
  // 先生が 閉じた 単元
  const closed: ScopeView = { open: PACK_UNITS.map((u) => u.key).filter((k) => k !== 'area'), down: false };
  check(regionLockOf('area', closed, gateFromStatus(fullStatus('area')), E)?.kind === 'teacher', '先生が SOL で 閉じた 単元の 区画は 🔒（条件が そろっていても）');
  check(regionLockOf('area', closed, gateFromStatus(fullStatus('area')), { open: ['area'] })?.kind === 'teacher', '先生が 閉じたら いちど ひらいた 区画も 閉じる');
  check(regionLockOf('bignum', { open: closed.open!.filter((k) => k !== 'bignum'), down: false }, g, E)?.kind === 'teacher', 'alwaysOpen の 区画も 先生が 閉じたら 閉じる');
  check(lockShort({ kind: 'teacher' }) === LOCK_TEACHER, `わけの文：${LOCK_TEACHER}`);
  check(regionLockOf('div1', { open: [], down: true }, gateFromStatus(fullStatus('div1')), { open: ['div1'] })?.kind === 'unavailable', '範囲が 読めない（down）ときは いちど ひらいた 区画も 閉じる');
}

console.log('[2b] いちど ひらいた 区画の 一覧（3つの ゲームで 1つ。kit の loadOpenedTowns。2026-12-15）');
{
  const g = gateFromStatus(emptyStatus());
  const closedAll = { kind: 'unavailable' } as const;
  // 判定：「4つの 条件」または「一覧に ある」で ひらく
  check(regionLockOf('div1', OPEN_SCOPE, g, E, ['div1']) === null, '条件が 足りなくても 一覧に ある 区画は ひらく');
  check(regionLockOf('fraction', OPEN_SCOPE, g, E, ['div1'])?.kind === 'town', '一覧に 無い 区画は 4つの 条件のまま');
  check(regionLockOf('div1', OPEN_SCOPE, g, E, null)?.kind === 'town' && regionLockOf('div1', OPEN_SCOPE, g, E, [])?.kind === 'town' && regionLockOf('div1', OPEN_SCOPE, g, E)?.kind === 'town', '一覧が 空・null・無し でも 今までどおり（kit が 古い／名乗っていない）');
  check(regionLockOf('div1', OPEN_SCOPE, closedAll, E, ['div1']) === null, 'status が 読めなくて（通信障害）も 一覧に ある 区画は 閉じない');
  check(regionLockOf('fraction', OPEN_SCOPE, closedAll, E, ['div1'])?.kind === 'unavailable', '…ほかの 区画は 「読めない」で 閉じる');
  check(regionLockOf('div1', OPEN_SCOPE, null, E, ['div1']) === null, '材料が まだ 無い（null）でも 一覧に ある 区画は ひらく');
  // 先生が 閉じた 単元は 一覧に あっても 閉じる／範囲が 読めない（down）ときも 閉じる
  const closed: ScopeView = { open: PACK_UNITS.map((u) => u.key).filter((k) => k !== 'area'), down: false };
  check(regionLockOf('area', closed, g, E, ['area'])?.kind === 'teacher', '先生が 閉じたら 一覧に あっても 閉じる（これは 今までどおり 勝つ）');
  check(regionLockOf('div1', { open: [], down: true }, g, E, ['div1'])?.kind === 'unavailable', '範囲が 読めない（down）ときは 一覧に あっても 閉じる');
  check(regionLockOf('nope', OPEN_SCOPE, g, E, ['nope']) !== undefined, '知らない key でも 落ちない');

  // adapter（portal/openedTowns.ts）：名乗っていなければ 通信 0 件・kit が 古くても 動く・読めなければ 端末の 覚え
  const log: string[] = [];
  const mk = (over: Partial<OpenedDeps> = {}): OpenedDeps => ({
    load: async (id) => { log.push(`load:${id}`); return { towns: ['div1'], ok: true, retryInMs: 0 }; },
    mark: async (id, keys) => { log.push(`mark:${id}:${keys.join('+')}`); return true; },
    onDevice: () => ['area'],
    ...over,
  });
  check((await readOpened(null, mk())).towns.length === 0 && (await markOpened(null, ['div1'], mk())) === false && log.length === 0, '名乗っていない（studentId なし）：読まない・足さない（通信 0 件）');
  const r1 = await readOpened('stu-1', mk());
  check(r1.ok && r1.towns.sort().join() === 'area,div1', '読めた：サーバの 一覧 ∪ 端末の 覚え');
  const r2 = await readOpened('stu-1', mk({ load: async () => ({ towns: ['area'], ok: false, retryInMs: 5000 }) }));
  check(!r2.ok && r2.towns.join() === 'area' && r2.retryInMs === 5000, '読めない：端末の 覚えだけ（ok:false）');
  const r3 = await readOpened('stu-1', mk({ load: async () => { throw new Error('x'); } }));
  check(!r3.ok && r3.towns.join() === 'area', '例外でも 落ちない（端末の 覚え）');
  const r4 = await readOpened('stu-1', mk({ load: async () => null }));
  check(!r4.ok && r4.towns.join() === 'area', 'kit に 関数が 無い（null）：端末の 覚えだけ');
  check(await markOpened('stu-1', ['div1', 'area'], mk()) === true && log.at(-1) === 'mark:stu-1:div1+area' && (await markOpened('stu-1', [], mk())) === false, '足す：まとめて 1回・空は 何もしない');
  check(await markOpened('stu-1', ['div1'], mk({ mark: async () => { throw new Error('x'); } })) === false, '足すのが 失敗しても 落ちない');
  // この アプリの kit（古い版でも）で 本物の つなぎが 通信しない・落ちない
  const g0 = globalThis as unknown as { fetch?: unknown };
  const realFetch = g0.fetch;
  let net = 0;
  g0.fetch = (() => { net++; return Promise.reject(new Error('通信しない')); }) as unknown;
  const rr = await readOpened(null);
  const rm = await markOpened(null, ['div1']);
  g0.fetch = realFetch;
  check(rr.towns.length === 0 && rm === false && net === 0, '本物の つなぎ：名乗っていなければ 通信 0 件');

  // usePortal：名乗っている子だけ 読む・減らさない・名乗りが かわったら 空
  const calls = { load: 0, mark: [] as string[] };
  let student: { studentId: string; joinCode: string; number: number } | null = { studentId: 'stu-1', joinCode: 'ABC', number: 3 };
  let server: { towns: string[]; ok: boolean } = { towns: ['div1', 'area'], ok: true };
  const svc: PortalService = {
    configured: () => true,
    student: () => student,
    fetchStatus: async () => ({ ok: true as const, status: emptyStatus() }),
    fetchModes: async () => ({ ok: true as const, modes: { catwars: true } }),
    spend: async () => ({ ok: true as const, stamina: 1 }),
    reportLockHit: async () => { /* noop */ },
    scopeDeps: () => ({ configured: () => true, isDemo: () => false, studentId: () => 'stu-1', fetchClosed: async () => ({ closed: new Set<string>(), retryInMs: 0 }), fetchTrial: async () => null }),
    opened: { load: async () => { calls.load++; return { ...server, retryInMs: 0 }; }, mark: async (_id, keys) => { calls.mark.push(keys.join('+')); return true; }, onDevice: () => [] },
  };
  __setPortalServiceForTest(svc);
  usePortalStore.setState({ opened: [] });
  await refreshOpened();
  check(calls.load === 1 && usePortalStore.getState().opened.sort().join() === 'area,div1', 'refreshOpened：名乗っていれば 読んで store に 入れる');
  await refreshOpened();
  check(calls.load === 1, '5秒いないに 続けて 呼んでも 通信しない（kit も 60秒は 通信しない）');
  server = { towns: [], ok: false };      // 通信障害になった
  const realNow = Date.now;
  Date.now = () => realNow() + 10_000;      // 5秒の 間を すぎた ことに する
  await refreshOpened();
  Date.now = realNow;
  check(calls.load === 2 && usePortalStore.getState().opened.length === 2, '読めなくなっても（通信障害）ひらいた 区画は へらさない');
  await markOpenedRegions(['div1', 'area']);
  check(calls.mark.join('|') === 'div1+area', 'markOpenedRegions：名乗っていれば サーバに あずける');
  student = null;
  await refreshOpened();
  check(usePortalStore.getState().opened.length === 0, '名乗っていない（おためし・体験・デモ）：空にして 通信しない');
  const before = calls.load + calls.mark.length;
  await markOpenedRegions(['div1']); await refreshOpened(); await refreshStatusSoft();
  check(calls.load + calls.mark.length === before, 'おためし・体験・デモ：読まない・足さない（通信 0 件）');
  __setPortalServiceForTest(null);
  usePortalStore.setState({ opened: [] });
}

console.log('[3] ひらく 条件：おためし・体験（端末の記録。通信 0件）');
{
  // 通信 0件：fetch が 呼ばれたら 失敗
  let calls = 0;
  const g0 = globalThis as unknown as { fetch?: unknown };
  const realFetch = g0.fetch;
  g0.fetch = (() => { calls++; return Promise.reject(new Error('通信しない')); }) as unknown;
  const u = SANMON_UNITS.find((x) => x.key === 'div1')!;
  const skills = (CATALOGS[u.appId!]?.modules ?? []).filter((m) => !u.modules || u.modules.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
  const need = Math.ceil(skills.length * SANMON_RULES.practiceRatio);
  const l = emptyLedger();
  const test = (day: string, mode: string, score: number) => applyRecord(l, 'hissan', { moduleId: 'mock-test', skillId: 'mock-test', detail: { mode, total: score, totalMax: 100, omoteScore: score, omoteMax: 100, uraScore: score, uraMax: 100 } }, day);
  // 練習 7わり・階段 はんぶん・ねばり（日の記録は テストで 足される）
  const mastered = (app: string) => (app === 'hissan' ? skills.slice(0, need) : []);
  const trialOf = (app: string) => (app === 'hissan' ? 0.5 : 0);
  test('2026-12-01', 'ぜんぶ', 85); test('2026-12-02', 'ぜんぶ', 79); test('2026-12-02', 'ぜんぶ', 90);   // 79 は 8わりに 届かない・同じ日に 90 → 1日
  const lock0 = regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, mastered, trialOf), E);
  check(lock0?.kind === 'town' && lockParts(lock0).find((p) => p.key === 'test')?.text === '2/3日', `テスト：8わり いじょうの 日だけ 数える（2日）→ ${lockShort(lock0)}`);
  check(lockParts(lock0).find((p) => p.key === 'days')?.text === '2/3日', 'ねばり：練習した 日（ちがう 日）を 数える');
  test('2026-12-02', 'ぜんぶ', 95);
  check(lockParts(regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, mastered, trialOf), E)).find((p) => p.key === 'test')?.text === '2/3日', '同じ日に 何回 とっても 1日');
  test('2026-12-03', '表', 90);
  check(lockParts(regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, mastered, trialOf), E)).find((p) => p.key === 'test')?.text === '2/3日', '「表」だけ 8わりでは 1日に ならない（表と裏の 両方）');
  test('2026-12-03', '裏', 90);
  check(regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, mastered, trialOf), E) === null, '4つ そろうと ひらく（学級と おなじ 式）');
  check(regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, mastered, (a) => (a === 'hissan' ? 0.3 : 0)), E)?.kind === 'town', '階段が はんぶん まで 行かないと ひらかない');
  check(regionLockOf('div1', OPEN_SCOPE, localRegionGate(l, () => [], trialOf), E)?.kind === 'town', '練習が 7わりに 届かないと ひらかない');
  // 台帳の 保存（端末の 中だけ）
  const store = memLocal;
  const before = JSON.stringify(readTownLedger(store));
  noteLocalRecord('hissan', { moduleId: 'mock-test', skillId: 'mock-test', detail: { mode: 'ぜんぶ', total: 90, totalMax: 100 } }, Date.parse('2026-12-05T03:00:00Z'), store);
  check(JSON.stringify(readTownLedger(store)) !== before && readTownLedger(store).apps.hissan.tests['mock-test']['2026-12-05'].all === true, '台帳に 保存される（日本時間の日づけ）');
  noteLocalRecord('hissan', { moduleId: 'x', skillId: 's', abandoned: true }, Date.parse('2026-12-06T03:00:00Z'), store);
  check(!readTownLedger(store).apps.hissan.days.includes('2026-12-06'), 'とちゅうで やめた 記録は ねばりに 数えない');
  // おためし・体験は 通信しない（currentRegionGate・localRegionGate・台帳の 保存）
  const gate = localRegionGate();
  check(gate.kind === 'class' && calls === 0, `おためし・体験は 通信 0件（fetch ${calls}回）`);
  g0.fetch = realFetch;
  // alwaysOpen
  const ls = localRegionGate(emptyLedger(), () => [], () => 0);
  check(ALWAYS.every((k) => regionLockOf(k, OPEN_SCOPE, ls, E) === null) && regionLockOf('area', OPEN_SCOPE, ls, E)?.kind === 'town', 'alwaysOpen（大きい数・折れ線グラフ・角）は はじめから ひらく');
  check(JSON.stringify(statusFromLedger(emptyLedger(), ['hissan'], () => [], () => 0).apps.hissan) === JSON.stringify({ mastered: [], tests: {}, trial: 0, solo_days: 0 }), 'ledger → kit の SanmonStatus の 形');
}

// ── [4] 勝ち・旗・ごほうび・セーブ ─────────────────
console.log('[4] 勝ち・旗・ごほうび・セーブ');
{
  let s = emptyTerritory();
  check(!bossReady(s, 'div1') && winsOf(s, 'div1') === 0, 'はじめは 勝ち 0・主に 挑めない');
  for (let i = 0; i < WINS_FOR_BOSS; i++) s = addWin(s, 'div1').save;
  check(winsOf(s, 'div1') === WINS_FOR_BOSS && bossReady(s, 'div1'), `${WINS_FOR_BOSS}回 勝つと 主に 挑める`);
  check(!addWin(s, 'div1').changed && addWin(s, 'div1').save === s, `勝ちは ${WINS_FOR_BOSS} で とまる（それいじょう 数えない）`);
  check(!addWin(s, 'nope').changed, 'ない 区画は 数えない');
  const b1 = addBossWin(s, 'div1');
  check(b1.first && hasFlag(b1.save, 'div1') && flagCount(b1.save) === 1 && !addBossWin(b1.save, 'div1').first, '主に はじめて 勝つと 旗・2回目は 何も ふえない');
  const sane = sanitizeTerritory({ open: ['div1', 'zzz', 3], wins: { div1: 99, area: -2, zzz: 1 }, flags: ['b:div1', 'b:zzz', 'x', 7], settledBattleId: 4 });
  check(sane.open.join() === 'div1' && sane.wins.div1 === WINS_FOR_BOSS && !('area' in sane.wins) && sane.flags.join() === 'b:div1' && sane.settledBattleId === null, 'こわれた セーブは すてる（知らない 区画・マイナス・上限）');

  // ストア＋ごほうび
  const st = useTerritoryStore;
  st.getState().reset();
  const gold = () => usePlayerStore.getState().resources.gold;
  const gold0 = gold();
  const credits = () => gold() - gold0;
  const form = ['barbarian'];
  const fight = (id: string, boss: boolean, win: boolean, perfect: number) => settleTerritory({ battleId: id, key: 'div1', boss, win, perfect, formation: form });
  check(territoryLootFor('div1', false, true, 3) === REGION_WIN_CREDITS && territoryLootFor('div1', false, false, 3) === 0 && territoryLootFor('div1', false, true, 0) === 0, '区画の 戦い：勝ち＋まちがえずに 1問 で 💠（負け・0問は 無し）');
  check(fight('b1', false, true, 0) && winsOf(st.getState(), 'div1') === 0 && credits() === 0, 'まちがえずに といた 問題が 0 の 勝ちは 数えない・💠 なし');
  check(fight('b2', false, false, 5) && winsOf(st.getState(), 'div1') === 0, '負けは 数えない');
  check(fight('b3', false, true, 4) && winsOf(st.getState(), 'div1') === 1 && credits() === REGION_WIN_CREDITS, `1回目の 勝ち：勝ち 1・💠 ${REGION_WIN_CREDITS}`);
  check(!fight('b3', false, true, 4) && winsOf(st.getState(), 'div1') === 1 && credits() === REGION_WIN_CREDITS, '同じ battleId の 2回目は 入らない（二重に 入れない）');
  fight('b4', false, true, 2); fight('b5', false, true, 2);
  check(winsOf(st.getState(), 'div1') === 3 && credits() === REGION_WIN_CREDITS * 3, '3回で 勝ち 3・💠 は はじめの 3回だけ');
  fight('b6', false, true, 2);
  check(credits() === REGION_WIN_CREDITS * 3 && territoryLootFor('div1', false, true, 2) === 0, '4回目からの 勝ちでは 💠 は ふえない');
  // 主
  st.getState().reset(); const c1 = gold();
  check(settleTerritory({ battleId: 'x1', key: 'div1', boss: true, win: true, perfect: 3, formation: form }) && !hasFlag(st.getState(), 'div1'), '3回 勝つ前の 主の 勝ちでは 旗は たたない');
  for (let i = 0; i < 3; i++) settleTerritory({ battleId: `w${i}`, key: 'div1', boss: false, win: true, perfect: 1, formation: form });
  const c2 = gold();
  const xp0 = JSON.stringify(useArmyStore.getState().army);
  check(territoryLootFor('div1', true, true, 3) === BOSS_FIRST_CREDITS, `主：はじめての 勝ちの 💠 ${BOSS_FIRST_CREDITS}`);
  settleTerritory({ battleId: 'x2', key: 'div1', boss: true, win: false, perfect: 4, formation: form });
  check(!hasFlag(st.getState(), 'div1'), '主に 負けたら 旗は たたない');
  settleTerritory({ battleId: 'x3', key: 'div1', boss: true, win: true, perfect: 0, formation: form });
  check(!hasFlag(st.getState(), 'div1'), '主に 勝っても まちがえずに といた 問題が 0 なら 旗は たたない');
  settleTerritory({ battleId: 'x4', key: 'div1', boss: true, win: true, perfect: 5, formation: form });
  check(hasFlag(st.getState(), 'div1') && gold() - c2 === BOSS_FIRST_CREDITS && JSON.stringify(useArmyStore.getState().army) !== xp0, `主に はじめて 勝つと 旗・💠 ${BOSS_FIRST_CREDITS}・XP ${BOSS_FIRST_XP}`);
  const c3 = gold();
  settleTerritory({ battleId: 'x5', key: 'div1', boss: true, win: true, perfect: 5, formation: form });
  check(gold() === c3 && territoryLootFor('div1', true, true, 5) === 0, '2回目の 主の 勝ちは 何も ふえない');
  void c1;

  // セーブ（サーバの セーブに 入る・小さい）
  st.getState().reset();
  const full = { open: REGIONS.map((r) => r.key), wins: Object.fromEntries(REGIONS.map((r) => [r.key, WINS_FOR_BOSS])), flags: REGIONS.map((r) => `b:${r.key}`), settledBattleId: 'battle-1765700000000-abcdef' };
  st.setState(full);
  const bundle = exportBundle();
  const bytes = measureBundle(bundle).total;
  check(SAVE_KEYS.territory === 'catwars-territory-v1' && !!bundle.stores.territory, 'サーバに 送る セーブに territory が 入る');
  check(JSON.stringify(bundle.stores.territory).length < 1100, `territory は 小さい（全部 そろって ${JSON.stringify(bundle.stores.territory).length} バイト）`);
  check(bytes <= SAVE_BUNDLE_RAW_BYTES, `セーブ全体（圧縮の 前）は めやす以内（${bytes} / ${SAVE_BUNDLE_RAW_BYTES}）`);
  st.getState().reset();
  check(importBundle(bundle) && flagCount(st.getState()) === 15 && st.getState().open.length === 15, 'セーブを もどすと 旗・ひらいた区画が もどる');
  st.getState().reset();
}

// ── [5] 戦いの 組み立て ─────────────────
console.log('[5] 戦いの 組み立て');
{
  let allOk = true; let unitsOk = true; let bossOk = true; let regionOk = true;
  for (const r of REGIONS) {
    for (const lv of [1, 12, 40]) {
      const a = territorySetup(r.key, false, lv)!, b = territorySetup(r.key, true, lv)!;
      allOk &&= !!a && !!b && a.map.id === chapterOfRegion(r).mapId;
      unitsOk &&= a.quizUnits.length === 1 && a.quizUnits[0] === r.key && b.quizUnits[0] === r.key;
      regionOk &&= a.difficulty.bossAtSpawnCount === undefined && (a.difficulty.bossShield ?? 0) === 0;
      bossOk &&= b.difficulty.bossAtSpawnCount === BOSS_AT && b.difficulty.bossShield === BOSS_SHIELD && b.difficulty.unitPool.includes(r.extra);
    }
  }
  check(allOk, '15区画 × 手持ちレベル：戦場は その区画の 章の マップ');
  check(unitsOk, '出す 問題は その区画の 単元だけ（quizUnits＝[区画の key]）');
  check(regionOk, '区画の 戦いに ボスは いない');
  check(bossOk, `主の 戦い：ボスが 増援 ${BOSS_AT}体めで わりこむ・シールド ${BOSS_SHIELD}まい・週の敵が まざる`);
  const d1 = territoryDifficulty(REGION_BY_KEY.div1, false, 1), d2 = territoryDifficulty(REGION_BY_KEY.div1, false, 40);
  check(d2.enemyHpMult > d1.enemyHpMult && d2.defenseHpMult > d1.defenseHpMult, '敵の強さは 手持ちの レベルに 合わせて 上がる（遠征と 同じ しくみ）');
  check(territoryDifficulty(REGION_BY_KEY.ratio, true, 12).enemyHpMult > territoryDifficulty(REGION_BY_KEY.ratio, false, 12).enemyHpMult, '主の 戦いは 区画の 戦いより 敵が 強い');
  check(territorySetup('nope', false, 1) === null, 'ない 区画は null');
  // sim の 決定性（同じ 入力から 同じ 結果）
  let det = true;
  for (const [k, boss] of [['bignum', false], ['fraction', true], ['ratio', true]] as const) {
    const a = playTerritory(k, boss, 12, seedFor(0), { skill: NORMAL_SKILL });
    const b = playTerritory(k, boss, 12, seedFor(0), { skill: NORMAL_SKILL });
    det &&= a.checksum === b.checksum;
  }
  check(det, 'sim は 決定的（同じ 区画・レベル・seed なら 同じ 結果）');
  check(!playTerritory('div2', false, 12, seedFor(0), { skill: NO_SOLVE_SKILL }).win, '「とかない」は 勝てない（1つ）');
}

// ── [6] つなぎ（ソース） ─────────────────
console.log('[6] つなぎ');
{
  check(catwarsTrialKeyOf('territory') === 'sortie', '体験版では 月の ちずも「出撃」の 項目と 同じ あつかい');
  const cw = src('catwars/components/CatWars.tsx');
  const begin = cw.slice(cw.indexOf('const beginBattle'), cw.indexOf('const handleSettle'));
  check(begin.indexOf('startSortie(formation,') > 0 && begin.indexOf('startSortie(formation,') < begin.indexOf('territory: territoryPick'), '区画の 戦闘は 出撃の 関門（startSortie）の あとに だけ きっぷが できる');
  check(/startSortie\(formation, \{ units: chapterUnits \?\? sortieUnits, mode \}\)/.test(begin) && /sortieUnits[^;]*patrolPick\.units[^;]*LEGEND_BY_ID\[territoryPick\.legend\.id\]\.regions[^;]*\[territoryPick\.key\]/s.test(cw), 'スタミナの 町は その戦いの 単元（区画＝その区画・伝説＝その伝説の区画・パトロール＝まわる単元）だけ。章＝ひらいている 区画の 単元（chapterUnits）・遠征・なかま・対戦は 範囲ぜんぶ');
  check((cw.match(/setBattleTicket\(\{/g) ?? []).length === 5 && (cw.match(/setView\('battle'\)/g) ?? []).length === 3, '戦闘の きっぷを 作る 場所は beginBattle の 中だけ（章・遠征・なかま・区画・パトロール）');
  check(/'territory'/.test(cw.slice(cw.indexOf('const playLock'), cw.indexOf('/** 出撃の関門'))), '遊んでいる とちゅうで モードが 閉じたら 月の ちずも ホームに もどす');
  check(/onTraining|setTrainingUnit\(key\)/.test(cw) && cw.includes("initialUnit={trainingUnit ?? undefined}"), '閉じた 区画の「くんれんじょうで ひらく」は その単元の 道場を 開く');
  check(!/import[^\n]*TerritoryScreen[^\n]*from/.test(cw.replace(/lazyScreen\([^)]*\)/g, '')) && cw.includes("import('./territory/TerritoryScreen')"), '月の ちずの 画面は lazyScreen（ホームの JS に 入れない）');
  const hc = src('catwars/components/home/HomeCards.tsx');
  check(!/TerritoryScreen/.test(hc) && /TerritoryCard/.test(hc), 'ホームの カードは 画面を 静的に import しない');
  // territory/ は 記録の道（answerSync・createSyncedStorage）を 読まない・判定の 数を 作らない
  const files = readdirSync(join(root, 'catwars/territory')).filter((f) => /\.tsx?$/.test(f));
  const all = files.map((f) => src(`catwars/territory/${f}`)).join('\n') + src('catwars/components/territory/TerritoryScreen.tsx') + src('catwars/utils/settleTerritory.ts');
  check(!/answerSync|createSyncedStorage|flushEvents|fetch\(|spendStamina|sanmonBattleCost/.test(all), '月の ちずは 記録の送信・スタミナ・通信を 自分では しない');
  const core = src('catwars/territory/core.ts');
  check(/sanmonUnits/.test(core) && !/practiceRatio|testRatio|trialRatio|soloDays|testPassDays|0\.7|0\.8/.test(core.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), '条件の 数は kit の sanmonUnits だけ（core.ts に 数を 書かない）');
  const scr = src('catwars/components/territory/TerritoryScreen.tsx');
  const scrCode = scr.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  check(!/setInterval|window\.confirm|alert\(/.test(scrCode) && /visibilitychange/.test(scr), '固定の setInterval・confirm なし・読みなおしは 開いたときと visibilitychange だけ');
  check(!/#[0-9a-fA-F]{3,8}\b|text-white\/|bg-black|text-\[1[01]px\]|text-\[\d\]px/.test(scr + src('catwars/territory/BossArt.tsx')), '画面は トークンと 部品だけ（16進の色・text-white/NN・12px 未満なし）');
  const st = src('catwars/store/useTerritoryStore.ts');
  check(/SAVE_KEYS\.territory/.test(st) && /sanitizeTerritory/.test(st), 'ストアは SAVE_KEYS・sanitize を 通す');
}

console.log(fails ? `\n✗ ${fails} 件 失敗` : '\n✓ 月の ちずの 試験は ぜんぶ 通った');
process.exit(fails ? 1 : 0);

// ── バランス（BALANCE=1） ─────────────────
async function balance(): Promise<void> {
  const RUNS = Number(process.env.RUNS ?? 6);
  const LEVELS = (process.env.LV ?? '1,6,12,24,40,60').split(',').map(Number);
  const MAXSEC = Number(process.env.MAXSEC ?? 300);
  const only = process.env.ONLY?.split(',');
  console.log(`月の ちずの バランス（15区画 × レベル ${LEVELS.join('/')}・各 ${RUNS}回）  ふ＝ふつう と＝とかない（勝った数）・ふつうが勝つまでに 解いた問題の平均`);
  const part = process.env.PART;   // region＝区画の 戦いだけ・boss＝主だけ（数を 調整する とき 早く 測るため）
  for (const boss of [false, true]) {
    if ((part === 'region' && boss) || (part === 'boss' && !boss)) continue;
    let w = 0, n = 0, ns = 0, prob = 0, probN = 0;
    const byLv: Record<number, [number, number]> = {};
    const weak: string[] = [];
    for (const r of REGIONS) {
      if (only && !only.includes(r.key)) continue;
      const line: string[] = []; let cw = 0, cn = 0;
      for (const lv of LEVELS) {
        const lo = lv <= 3 ? { ...loadoutForLevel(lv, chapterNoForLevel(lv)), formation: ['barbarian', 'archer', 'giant'] } : undefined;
        let a = 0, b = 0;
        for (let i = 0; i < RUNS; i++) {
          const x = playTerritory(r.key, boss, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
          if (x.win) { a++; prob += x.problems; probN++; }
          if (playTerritory(r.key, boss, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC }).win) b++;
        }
        w += a; n += RUNS; ns += b; cw += a; cn += RUNS;
        byLv[lv] = [(byLv[lv]?.[0] ?? 0) + a, (byLv[lv]?.[1] ?? 0) + RUNS];
        line.push(`Lv${lv} ふ${a}と${b}`);
      }
      if (cw / cn < (boss ? 0.3 : 0.5)) weak.push(r.key);
      console.log(`${boss ? '主' : '区'} ${r.key.padEnd(9)} 第${r.chapterNo}章 ${line.join(' | ')}`);
    }
    const rate = w / Math.max(1, n);
    console.log(`${boss ? '主' : '区画'}：` + Object.entries(byLv).map(([lv, [a, t]]) => `Lv${lv} ${Math.round((a / t) * 100)}%`).join('・') + ` ／ 平均 ${probN ? (prob / probN).toFixed(1) : '-'}問`);
    check(ns === 0, `${boss ? '主' : '区画の 戦い'}：「とかない」は どの区画・どのレベルでも 勝てない（勝った ${ns}回）`);
    if (boss) check(rate >= 0.55 && rate <= 0.75, `主：「ふつう」の勝率 ${Math.round(rate * 100)}%（55〜75%）`);
    else check(rate >= 0.75 && rate <= 0.9, `区画の 戦い：「ふつう」の勝率 ${Math.round(rate * 100)}%（75〜90%）`);
    check(weak.length === 0, `${boss ? '主' : '区画'}：半分も（主は 3割も）勝てない 区画が 無い${weak.length ? `（${weak.join('・')}）` : ''}`);
    check(probN === 0 || prob / probN <= 18, `${boss ? '主' : '区画'}：勝つまでに 解いた問題 平均 ${probN ? (prob / probN).toFixed(1) : '-'}問（18問いか）`);
  }
}
