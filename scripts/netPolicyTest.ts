/**
 * 通信の間かくのきまり・「読めないときは閉じる」の試験（2026-12-10）。  npm run test:net
 * サーバは ぜんぶ 差しかえる（本番のサーバには 何も送らない）。
 *
 *   [1] netPolicy：ばらつき・指数バックオフ・force の 5秒ゲート・NET の表
 *   [2] セーブ（saveSync）：成功のあと 30秒あける・失敗は 15秒 → … 最大10分・force も 失敗中は 5秒に 1回・取りこみの失敗
 *   [3] モードの 定期読みなおしの 間（nextModesDelay）：ふだん 2分・読めなくて 覚えで 4分 → 5分・閉じているとき 5秒 → 最大2分
 *   [4] usePortal：読めないときは閉じる（出題の範囲）・自動やりなおし・出撃で スタミナだけ 読む・スタミナの 失敗の のばし
 *   [5] 遠征：学級の合計は 60秒 使い回す・失敗の あき・星を送る 失敗の あき
 *   [6] なかまの基地：読む 60秒 使い回す・重ねない・失敗の あき
 *   [7] 対戦：ロビーの 読みなおし 10秒（まだいるよ は 合図の pg 3秒・25秒 で 変えない）
 *   [8] ソースの つなぎ（間かくの 数は NET 1か所・docs の 表）
 */
import { MemStorage } from './lib/memStorage';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jitter, backoffDelay, makeGate, createBackoff, NET } from '../catwars/portal/netPolicy';
import { createSaveSync } from '../catwars/portal/saveSync';
import { exportBundle, importBundle } from '../catwars/portal/saveBundle';
import {
  usePortalStore, beginScope, ensureScope, startSortie, refreshPortal, refreshStatus, nextModesDelay, __setPortalServiceForTest,
  _resetScopeForTest, type PortalService,
} from '../catwars/portal/usePortal';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { SCOPE_UNAVAILABLE_MESSAGE } from '../catwars/portal/scope';
import {
  __setExpeditionRpc, refreshClassExpedition, flushExpedition, useClassExpedition,
} from '../catwars/portal/expeditionSync';
import { useExpeditionStore } from '../catwars/store/useExpeditionStore';
import { weekStartOf } from '../catwars/expedition/week';
import { __setFriendRpc, __setFriendClock, resetShareState, loadFriendOffers, useFriendOffers } from '../catwars/portal/friendSync';
import { PING_MS, DROP_MS } from '../catwars/versus/rules';
import { UNAVAILABLE_MESSAGE } from 'learning-app-kit/sync';
import type { SanmonStatus, SanmonModes } from 'learning-app-kit/sanmon';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const within = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

// ── [1] netPolicy ──
console.log('[1] netPolicy');
{
  const lo = jitter(1000, 0.2, () => 0), hi = jitter(1000, 0.2, () => 1);
  check(lo === 800 && hi === 1200, `ばらつき：±20%（800〜1200＝${lo}〜${hi}）`);
  const seq = [0, 1, 2, 3, 4, 5, 6, 9].map((n) => backoffDelay(n, 5000, 120_000, () => 0.5));
  check(seq.join() === [5000, 10000, 20000, 40000, 80000, 120000, 120000, 120000].join(), `指数バックオフ：5秒 → 倍 … 最大2分（${seq.map((v) => v / 1000).join('・')}秒）`);
  check(within(backoffDelay(3, 5000, 120_000, () => 0), 30_000, 30_000) && within(backoffDelay(3, 5000, 120_000, () => 1), 50_000, 50_000), '±25% の ばらつきが 入る');
  let t = 1_000;
  const gate = makeGate(8000, () => t);
  check(gate.try() === true && gate.try() === false, 'ゲート：1回目は 通る・すぐは 通らない');
  t += 8001;
  check(gate.try() === true, 'ゲート：8秒 あけば 通る');
  const b = createBackoff(5000, 120_000, { now: () => t, rnd: () => 0.5, forceGapMs: 5000 });
  check(b.waitMs() === 0 && b.waitMs(true) === 0, 'バックオフ：失敗が なければ いつでも');
  b.tried(); const d1 = b.fail();
  check(d1 === 5000 && b.waitMs() === 5000 && b.fails() === 1, '失敗1回：5秒');
  t += 1000;
  check(b.waitMs() === 4000 && b.waitMs(true) === 4000, '失敗中：force も 5秒に 1回まで');
  t += 4000;
  check(b.waitMs() === 0, '間が あけば また できる');
  b.tried(); check(b.fail() === 10_000 && b.fails() === 2, '失敗2回：10秒');
  check(b.waitMs(true) === 5000 || b.waitMs(true) > 0, 'force も 試した直後は 待つ');
  b.ok(); check(b.fails() === 0 && b.waitMs() === 0, '成功で もとにもどる');
  check(NET.answerWait === 15_000 && NET.saveMinGap === 30_000 && NET.saveRetryCap === 600_000 && NET.modesPoll === 120_000 && NET.visibleMinAway === 60_000
    && NET.statusMinGap === 8_000 && NET.modesMinGap === 30_000 && NET.readRetryCap === 120_000 && NET.versusLobbyPoll === 10_000, 'NET の表の 数（docs/PORTAL.md の 表と おなじ）');
}

// ── [2] セーブ ──
console.log('[2] セーブ（saveSync）');
{
  let clock = 10_000_000;
  const store = new MemStorage();
  let saves = 0, loads = 0, saveOk = true, loadOk = true;
  const state = { stores: { player: { gold: 1 } } as Record<string, unknown> };
  let remote: Record<string, unknown> | null = null;
  const sync = createSaveSync({
    configured: () => true, studentId: () => 'stu-1',
    load: async () => { loads++; return loadOk ? { ok: true as const, data: remote } : { ok: false as const }; },
    save: async (_id, data) => { saves++; if (saveOk) remote = data; return saveOk; },
    exportBundle: (now) => ({ v: 1, savedAt: now, stores: JSON.parse(JSON.stringify(state.stores)) }),
    importBundle: () => true, store: () => store, now: () => clock,
  });
  const set = (n: number) => { state.stores = { player: { gold: n } }; };
  check(await sync.pushSave() === true && saves === 1, '1回目は 送る');
  set(2); clock += 5_000;
  check(await sync.pushSave() === false && saves === 1, '成功の あと 30秒は 送らない（中身が かわっても。問題を解いて10秒あと・60秒ごと・戦闘の おわり）');
  clock += 15_000;
  check(await sync.pushSave() === false && saves === 1, '20秒でも まだ');
  clock += 20_000;   // 合計 40秒 ＞ 30秒 ±20%（最大 36秒）
  check(await sync.pushSave() === true && saves === 2, '30秒（±20%）あけば 送る');
  // force（タブを かくす）：成功の あきは 無視する
  set(3); clock += 1_000;
  check(await sync.pushSave({ force: true }) === true && saves === 3, 'force は 成功の あきを 無視（タブを かくしたとき すぐ）');
  // 失敗：15秒 → 30秒 → … 最大10分。同じ中身を すぐ 送りなおさない
  set(4); clock += 40_000; saveOk = false;
  check(await sync.pushSave() === false && saves === 4, '失敗した（送った 1回）');
  clock += 2_000;
  check(await sync.pushSave() === false && saves === 4, '失敗の あと 2秒では 送らない（15秒 ±25% あける）');
  check(await sync.pushSave({ force: true }) === false && saves === 4, 'force も 失敗中は 5秒に 1回まで（試した 5秒いない）');
  clock += 4_000;   // 試してから 6秒
  check(await sync.pushSave({ force: true }) === false && saves === 5, 'force は 5秒 あけば 試せる（失敗中でも）');
  // 失敗を つづける：のばす（最大10分）
  let t0 = saves;
  for (let i = 0; i < 12; i++) { clock += 800_000; await sync.pushSave(); }
  check(saves - t0 === 12, '失敗が つづいても 10分(+α) あければ 1回ずつ 試す（最大10分）');
  const before = saves;
  clock += 100_000; await sync.pushSave(); clock += 100_000; await sync.pushSave();
  check(saves === before, '失敗が つづいているとき 100秒おきでは 送らない（のびている）');
  saveOk = true; clock += 800_000;
  check(await sync.pushSave() === true, 'つながったら 送れる');
  check(await sync.pushSave({ force: true }) === false, '同じ中身は force でも 送らない（目印）');
  // 取りこみの失敗
  sync.reset();
  loadOk = false; const l0 = loads;
  check(await sync.pullSaveIfNewer() === false && loads === l0 + 1, '取りこみ：読めなかった');
  check(await sync.pullSaveIfNewer() === false && loads === l0 + 1, '取りこみ：失敗の あと すぐは 読まない（5秒 → … 最大2分）');
  clock += 200_000; loadOk = true;
  check(await sync.pullSaveIfNewer() === false && loads === l0 + 2, '間が あけば また 読む');
  // 名乗りが かわった：リセット
  saveOk = false; set(77); clock += 100_000; await sync.pushSave();
  sync.reset(); saveOk = true;
  check(await sync.pushSave() === true, '名乗りが かわったら すぐ 送れる（reset）');
}

// ── [3] モードの 定期読みなおしの 間 ──
console.log('[3] モードの 定期読みなおし');
{
  const ds = Array.from({ length: 200 }, () => nextModesDelay(0, false));
  check(ds.every((d) => within(d, 96_000, 144_000)) && new Set(ds).size > 20, '読めているとき：2分（±20%）・ばらつく');
  const off = [1, 2, 3].map((n) => nextModesDelay(n, false));
  check(within(off[0], 180_000, 300_000) && within(off[1], 225_000, 375_000) && off[2] <= 375_000, `読めなくて 覚えで 動くとき：4分 → 5分に のばす（${off.map((v) => Math.round(v / 1000)).join('・')}秒）`);
  const cl = [1, 2, 3, 4, 5, 6, 9].map((n) => nextModesDelay(n, true));
  check(within(cl[0], 3_750, 6_250) && within(cl[1], 7_500, 12_500) && cl.every((v) => v <= 150_000) && within(cl[6], 90_000, 150_000), `読めなくて 閉じているとき：5秒 → 10秒 … 最大2分（${cl.map((v) => Math.round(v / 1000)).join('・')}秒）`);
}

// ── [4] usePortal ──
console.log('[4] usePortal：読めないときは閉じる・間かく');
{
  const calls = { status: 0, modes: 0, spend: 0, closed: 0 };
  let statusOk = true;
  let closedState: { closed: Set<string> | null; retryInMs: number } = { closed: null, retryInMs: 1200 };
  const stat: SanmonStatus = { stamina: 40, towns: {}, earnedToday: 0, apps: {} };
  const MODES: SanmonModes = { catwars: true };
  const svc: PortalService = {
    configured: () => true,
    student: () => ({ studentId: 'stu-1', joinCode: 'ABC', number: 3 }),
    fetchStatus: async () => { calls.status++; return statusOk ? { ok: true as const, status: stat } : { ok: false as const }; },
    fetchModes: async () => { calls.modes++; return { ok: true as const, modes: MODES }; },
    spend: async () => { calls.spend++; return { ok: true as const, stamina: 35 }; },
    reportLockHit: async () => { /* noop */ },
    scopeDeps: () => ({
      configured: () => true, isDemo: () => false, studentId: () => 'stu-1',
      fetchClosed: async () => { calls.closed++; return closedState; },
      fetchTrial: async () => null,
    }),
  };
  __setPortalServiceForTest(svc);

  usePortalStore.setState({ modes: MODES });
  // 読めなくて 覚えも 無い → 閉じる
  const r1 = await beginScope();
  check(r1.unavailable === true && r1.open !== null && r1.open.length === 0, '名乗っている子：読めない → 閉じる（何も 出さない）');
  await sleep(5);
  check(usePortalStore.getState().scopeUnavailable === true && usePortalStore.getState().scope?.length === 0, 'store：scopeUnavailable が 立つ・範囲は 空');
  const g1 = await startSortie(['magic']);
  check(g1.ok === false && g1.kind === 'unavailable' && g1.message === SCOPE_UNAVAILABLE_MESSAGE && SCOPE_UNAVAILABLE_MESSAGE === UNAVAILABLE_MESSAGE, `出撃は 止まる：「${g1.ok === false ? g1.message : ''}」`);
  check(calls.spend === 0, 'スタミナは 使わない');
  const c0 = calls.closed;
  await ensureScope();
  check(calls.closed === c0 + 1, '読めなかった結果は 使い回さない（次に 呼ばれたら また 読む。通信の間は kit が 守る）');
  // 自動で やりなおす（retryInMs 1.2秒）
  closedState = { closed: new Set<string>(), retryInMs: 0 };
  await sleep(1700);
  const st = usePortalStore.getState();
  check(st.scopeUnavailable === false && st.scope !== null && st.scope.length === PACK_UNITS.length, '間をおいて 自動で やりなおして つながったら 開く');
  const callsAfter = calls.closed;
  await sleep(1300);
  check(calls.closed === callsAfter, 'つながったら やりなおしは とまる');
  // 閉じた単元が ある
  const CLOSABLE = PACK_UNITS.find((u) => u.key === 'fraction')!;   // 大きい数・折れ線グラフ・角は 閉じない（kit の alwaysOpen）
  closedState = { closed: new Set([CLOSABLE.appId]), retryInMs: 0 };
  _resetScopeForTest();
  const r2 = await beginScope();
  check(!r2.unavailable && r2.open !== null && !r2.open.includes(CLOSABLE.key), '読めたら 閉じた単元だけ ぬく');

  // 出撃のあとは スタミナだけ 読む（モードは 読まない）
  await refreshPortal();
  const s0 = calls.status, m0 = calls.modes;
  // 名乗っている子で モードが まだ 読めていないとき：関門が 読む（「先生が まだ…」と 言いまちがえない）
  usePortalStore.setState({ modes: null });
  const mm = calls.modes;
  const g2 = await startSortie(['magic']);
  await sleep(20);
  check(g2.ok === true && g2.spent === true && calls.spend === 1, '出撃が 通った');
  check(g2.ok === true && calls.modes === mm + 1, '名乗っている子で モードが まだ 読めていないとき：関門が 読む（「先生が まだ…」と 言いまちがえない）');
  check(calls.status === s0 + 1 && calls.modes === mm + 1, '出撃で スタミナを 使ったあと：スタミナだけ 読む・モードは 読まない');

  // スタミナの 失敗：のばす・force も 5秒に 1回まで
  statusOk = false;
  const f0 = calls.status;
  await sleep(10);
  await refreshPortal();       // 失敗（読んだ）
  await refreshPortal();       // すぐ もう一度：5秒 あいていない
  await refreshPortal();
  check(calls.status === f0 + 1, `スタミナが 読めないとき：force の 読みなおしも 5秒に 1回まで（${calls.status - f0}回）`);
  check(await refreshStatus() === false, 'refreshStatus は 失敗を 返す');
  statusOk = true;

  __setPortalServiceForTest(null);
  _resetScopeForTest();
}

// ── [5] 遠征 ──
console.log('[5] 遠征');
{
  const W = weekStartOf(Date.now());
  const calls: string[] = [];
  let fail = false;
  const rpc = async <T,>(fn: string) => {
    calls.push(fn);
    if (fail) return { ok: false as const, message: 'x' };
    if (fn === 'catwars_expedition_put') return { ok: true as const, data: { week: W, stars: 2 } as T };
    return { ok: true as const, data: { size: 3, weeks: [{ week: W, total: 5, goal: 5, achieved: false, me: null }] } as T };
  };
  __setExpeditionRpc(rpc, () => 'stu-a');
  const n = () => calls.filter((c) => c === 'catwars_expedition_class').length;
  await refreshClassExpedition();
  await refreshClassExpedition();
  await Promise.all([refreshClassExpedition(), refreshClassExpedition()]);
  check(n() === 1 && useClassExpedition.getState().data !== null, '学級の合計：60秒は 読みなおさない（開くたびに 通信しない）・重ねない');
  await refreshClassExpedition(true);
  check(n() === 2, 'force なら 読む');
  // 失敗
  __setExpeditionRpc(rpc, () => 'stu-a'); calls.length = 0; fail = true;
  await refreshClassExpedition(true);
  await refreshClassExpedition();
  await refreshClassExpedition(true);
  check(n() === 1, `失敗の あとは 通信しない（5秒 → … 最大2分。force も 5秒に 1回まで）（${n()}回）`);
  // 星を送る
  fail = true; calls.length = 0;
  useExpeditionStore.setState({ best: {}, pending: { weekStart: W, stars: 2 } });
  check(await flushExpedition() === false, '星：送れなかった');
  await flushExpedition(); await flushExpedition(Date.now(), true);
  check(calls.filter((c) => c === 'catwars_expedition_put').length === 1 && useExpeditionStore.getState().pending !== null, '星を送る失敗の あとは すぐ 送りなおさない（force も 5秒に 1回）・星は のこる');
  __setExpeditionRpc(null);
}

// ── [6] なかまの基地 ──
console.log('[6] なかまの基地');
{
  let clock = 20_000_000;
  const calls: string[] = [];
  let fail = false;
  const DAY = new Date(clock + 9 * 3600_000).toISOString().slice(0, 10);
  const rpc = async <T,>(fn: string) => {
    calls.push(fn);
    if (fail) return { ok: false as const, message: '(504)' };
    return { ok: true as const, data: { day: DAY, bases: [] } as T };
  };
  __setFriendRpc(rpc, () => 'stu-a');
  __setFriendClock(() => clock);
  await loadFriendOffers();
  await loadFriendOffers();
  await Promise.all([loadFriendOffers(), loadFriendOffers()]);
  check(calls.length === 1 && useFriendOffers.getState().status === 'ready', 'なかまの基地：60秒は 読みなおさない・重ねない（画面を 開くたびに 通信しない）');
  clock += 61_000;
  await loadFriendOffers();
  check(calls.length === 2, '60秒 たてば 読む');
  clock += 61_000; fail = true;
  await loadFriendOffers();
  const c1 = calls.length;
  const o = await loadFriendOffers();
  await loadFriendOffers();
  check(c1 === 3 && calls.length === 3 && o.real.length === 0 && useFriendOffers.getState().status === 'error', '失敗の あとは 通信しない（みほんで あそべる。5秒 → … 最大2分）');
  clock += 130_000; fail = false;
  await loadFriendOffers();
  check(calls.length === 4 && useFriendOffers.getState().status === 'ready', 'のばした間が あけたら また 読む');
  __setFriendRpc(null); __setFriendClock(null); resetShareState();
}

// ── [6b] 出撃の あと：スタミナと 町だけの 軽い 読み ──
console.log('[6b] 出撃の あとの 軽い 読み');
{
  const { usePortalStore, startSortie, refreshStatus, __setPortalServiceForTest, _resetScopeForTest } = await import('../catwars/portal/usePortal');
  const apps = { hissan: { mastered: ['a'], tests: {}, trial: 0, solo_days: 0 } };
  const full = { stamina: 50, towns: {}, earnedToday: 0, apps, opened: ['x'] } as unknown as import('learning-app-kit/sanmon').SanmonStatus;
  const reads: { lite: boolean; prev: boolean }[] = [];
  __setPortalServiceForTest({
    configured: () => true,
    student: () => ({ studentId: 'stu-lite', number: 1 }) as never,
    fetchStatus: async (_id, opts) => { reads.push({ lite: !!opts?.lite, prev: !!opts?.prev }); return { ok: true, status: opts?.lite ? { ...opts.prev!, stamina: 40 } : full }; },
    fetchModes: async () => ({ ok: true, modes: { catwars: true } }) as never,
    spend: async () => ({ ok: true, stamina: 40 }) as never,
    reportLockHit: async () => {},
    scopeDeps: () => ({ configured: () => true, isDemo: () => false, studentId: () => 'stu-lite', fetchClosed: async () => ({ closed: new Set<string>(), retryInMs: 0 }), fetchTrial: async () => null }) as never,
  });
  _resetScopeForTest();
  await refreshStatus();
  check(reads.length === 1 && !reads[0].lite, 'はじめ・くんれんじょうの あとは 全部の 読み（熟達が かわるので）');
  usePortalStore.setState({ modes: { catwars: true } as never });
  const r = await startSortie([]);
  await new Promise((f) => setTimeout(f, 20));
  check(r.ok === true && reads.length === 2 && reads[1].lite && reads[1].prev, `出撃の あとは 軽い 読み（前の apps を わたす）（ok=${r.ok}・${JSON.stringify(reads)}）`);
  const st = usePortalStore.getState().status;
  check(st?.stamina === 40 && st?.apps === apps && st?.opened?.[0] === 'x', '軽い 読みの あとも 熟達・ひらいた 区画は 前の まま のこる');
  __setPortalServiceForTest(null); usePortalStore.setState({ status: null, modes: null, loaded: false, student: null });
}

// ── [7][8] ソース ──
console.log('[7] 対戦・ソースの つなぎ');
{
  const vp = read('catwars/components/versus/VersusParts.tsx');
  check(/NET\.versusLobbyPoll/.test(vp) && !/}, 4000\)/.test(vp), '対戦ロビーの 読みなおしは NET の 10秒（±20%・失敗は 20秒まで）。前の 4秒ごとは なくなった');
  check(PING_MS === 3000 && DROP_MS === 25_000, '「まだいるよ」の 判定は そのまま：合図 pg 3秒ごと・25秒 聞こえなければ いなくなった（versus/rules.ts）');
  const up = read('catwars/portal/usePortal.ts');
  check(!/setInterval/.test(up), 'usePortal：固定の setInterval は 無い（ばらつきつき・失敗で のばす 自分で つぎを きめる タイマー）');
  check(/hiddenAt/.test(up) && /NET\.visibleMinAway/.test(up), 'タブに もどったとき：60秒 いじょう はなれていたときだけ 読みなおす');
  check(/void refreshAfterSpend\(\)/.test(up) && !/void refreshPortal\(\);\n\s*}\n\s*if \(r\.ok === false && r\.modes\)/.test(up), '出撃のあとは スタミナだけ（モードは 読まない）');
  check(/saveSync\.pushSave\(\{ force: true \}\)/.test(up), 'タブを かくしたときの セーブは force（成功の あきは 無視・失敗中は 5秒に 1回）');
  check(/saveSync\.reset\(\)/.test(up) && /resetAnswerSync\(\)/.test(up) && /resetNetGates\(\)/.test(up), '名乗りが かわったら 間かくを リセット（新しい子は すぐ 読める・送れる）');
  const doc = read('docs/PORTAL.md');
  check(/通信の間かくのきまり/.test(doc), 'docs/PORTAL.md に「通信の間かくのきまり」の 表が ある');
  for (const key of ['記録', 'セーブ', 'モード', '遠征', 'なかまの基地', '対戦', 'くんれんじょう', '出題の範囲']) check(doc.includes(key), `docs の 表に「${key}」`);
  const all = ['catwars/portal/saveSync.ts', 'catwars/portal/answerSync.ts', 'catwars/portal/expeditionSync.ts', 'catwars/portal/friendSync.ts', 'catwars/portal/usePortal.ts']
    .map((f) => read(f)).join('\n');
  check(!/setInterval\(.*120_000|setInterval\(.*60_000/.test(all), '60秒・2分の 固定の setInterval は のこっていない');
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
