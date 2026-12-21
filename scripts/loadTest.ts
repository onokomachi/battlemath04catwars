/**
 * 出撃まで サクサクに（2026-12-21）の 試験。  npm run test:load   （サーバは ぜんぶ 差しかえ。本番には 何も 送らない）
 *
 *   [1] 項目の 数え方（カタログだけ）が、問題の部品から 作る 一覧と 同じ
 *   [2] 単元ごとに 読んでも、全部 読んだときと 同じ 問題（順・むずかしさ も）。読むのは 出る 単元の 置き場だけ
 *   [3] 読めなかった単元は のぞく・失敗を 覚えない・止まった回線は 待ちきりに しない
 *   [4] 同時対戦：2人の 手札が 同じ（読みこみの 順に よらない）
 *   [5] 出撃の関門：10秒で 打ち切る・同じ eventId・あとから とどいた 返事で 二重に 引かない／勝手に はじまらない
 *   [6] つなぎ：画面は apps/registry（全部いり）を 読まない・NET の数
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { APP_ROUNDS } from '../apps/registry';
import { APP_ROUND_LOADERS } from '../apps/registryLoaders';
import { buildPackRounds, unitSkillIds, loadUnits, loadPack, PACK_UNITS, __setRoundLoadersForTest, type RoundLoaders } from '../catwars/learn/gradePack';
import { dealCards } from '../catwars/versus/rules';
import { createSortieGate, BUSY_MESSAGE, STUDENT_LOCK_MESSAGE, type GateDeps } from '../catwars/portal/gate';
import { NET } from '../catwars/portal/netPolicy';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const full = buildPackRounds(APP_ROUNDS);
const ALL = PACK_UNITS.map((u) => u.key);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

console.log('[1] 項目の 数え方（カタログ）＝出せる問題の 項目');
for (const u of PACK_UNITS) {
  const fromPack = full.filter((r) => r.unitKey === u.key).map((r) => r.skillId).sort();
  const fromCatalog = unitSkillIds(u.key).sort();
  check(same(fromPack, fromCatalog), `${u.name}：${fromCatalog.length}項目（部品から ${fromPack.length}）`);
}

console.log('[2] 単元ごとに 読む');
const asked: string[] = [];
const counting: RoundLoaders = Object.fromEntries(Object.entries(APP_ROUND_LOADERS).map(([k, f]) => [k, () => { asked.push(k); return f(); }]));
for (const u of PACK_UNITS) {
  __setRoundLoadersForTest(counting);
  asked.length = 0;
  const p = await loadUnits([u.key]);
  const want = u.appId === 'syousu' ? ['syousu', 'decimal'] : [u.appId];
  check(p.failed.length === 0 && same(p.rounds, full.filter((r) => r.unitKey === u.key)) && same([...asked].sort(), [...want].sort()),
    `${u.key}：${p.rounds.length}問の型が 全部読みと 同じ・読んだのは ${asked.join('+')} だけ`);
}
{
  __setRoundLoadersForTest(counting);
  asked.length = 0;
  const units = ['ratio', 'fraction', 'div2', 'div1'];
  const p = await loadUnits(units);
  check(same(p.rounds, full.filter((r) => units.includes(r.unitKey))), '4単元まとめて：順も むずかしさも 全部読みと 同じ');
  check(p.rounds.every((r) => !!p.registry[r.regKey]?.[r.round]), 'どの問題も 解答画面が ある');
  check(asked.length === new Set(asked).size && !asked.includes('menseki4'), `同じ置き場は 1回だけ（${asked.join('+')}）`);
  asked.length = 0;
  await loadUnits(units);
  check(asked.length === 0, '2回めは 読みに いかない');
  __setRoundLoadersForTest(null);
  const all = await loadPack();
  check(same(all.rounds, full), '全単元（loadPack）も 同じ');
}

console.log('[3] 読めなかったとき');
{
  let broken = true;
  const flaky: RoundLoaders = { ...APP_ROUND_LOADERS, decimal: () => (broken ? Promise.reject(new Error('net')) : APP_ROUND_LOADERS.decimal()) };
  __setRoundLoadersForTest(flaky);
  const p = await loadUnits(['decimal', 'fraction']);
  check(same(p.failed, ['decimal']) && p.rounds.length > 0 && p.rounds.every((r) => r.unitKey === 'fraction'), '小数（2つの 置き場の 片方が 失敗）は のぞいて、分数だけで 続ける');
  broken = false;
  const q = await loadUnits(['decimal', 'fraction']);
  check(q.failed.length === 0 && same(q.rounds, full.filter((r) => ['decimal', 'fraction'].includes(r.unitKey))), 'もういちど：失敗は 覚えていない（読みなおして ぜんぶ そろう）');
  const dead: RoundLoaders = Object.fromEntries(Object.keys(APP_ROUND_LOADERS).map((k) => [k, () => Promise.reject(new Error('net'))]));
  __setRoundLoadersForTest(dead);
  const d = await loadUnits(['fraction', 'ratio']);
  check(d.rounds.length === 0 && d.failed.length === 2, '全部 だめ：問題 0・失敗 2（画面は「もういちど」）');
  let threw = false;
  try { await loadPack(); } catch { threw = true; }
  check(threw, 'loadPack は 1つでも だめなら 失敗');

  const never = new Promise<never>(() => {});
  __setRoundLoadersForTest({ ...APP_ROUND_LOADERS, bai: () => never });
  const t0 = Date.now();
  const s = await loadUnits(['fraction', 'ratio'], 80);
  check(same(s.failed, ['ratio']) && s.rounds.length > 0 && Date.now() - t0 < 2_000, '1つが 止まったまま：待ち時間の あと 読めた単元だけで はじめる');
  let release: () => void = () => {};
  __setRoundLoadersForTest({ bunsuu4: () => new Promise((r) => { release = () => r(APP_ROUNDS.bunsuu4); }), bai: () => never });
  let got: Awaited<ReturnType<typeof loadUnits>> | null = null;
  void loadUnits(['fraction', 'ratio'], 30).then((x) => { got = x; });
  await sleep(100);
  check(got === null, '待ち時間が すぎても 1つも 無ければ まつ（空で はじめない）');
  release();
  await sleep(30);
  check(!!got && (got as { rounds: unknown[] }).rounds.length > 0, '1つ そろったら はじめる');
  __setRoundLoadersForTest(null);
}

console.log('[4] 同時対戦の 手札');
{
  const units = ['fraction', 'decimal', 'area', 'angle'];
  const slow: RoundLoaders = Object.fromEntries(Object.entries(APP_ROUND_LOADERS).map(([k, f], i) => [k, async () => { await sleep((i * 7) % 23); return f(); }]));
  __setRoundLoadersForTest(slow);
  const keys = (rs: typeof full) => rs.filter((r) => units.includes(r.unitKey)).map((r) => ({ unitKey: r.unitKey, skillId: r.skillId, difficulty: r.difficulty }));
  const a = await loadUnits([...units].reverse());
  check(same(dealCards(keys(a.rounds), 12345), dealCards(keys(full), 12345)), '読みこみの 順が ちがっても 同じ 手札（全部読みとも 同じ）');
  __setRoundLoadersForTest(null);
}

console.log('[5] 出撃の関門：おそい サーバ');
{
  type Spend = Awaited<ReturnType<GateDeps['spend']>>;
  /** sanmon_spend と同じ きまり（同じ eventId は 1回だけ）。返事は こちらで 出すまで とどかない */
  const server = () => {
    const st = { stamina: 20 };
    const done = new Set<string>();
    const calls: string[] = [];
    const replies: (() => void)[] = [];
    const deps: GateDeps = {
      configured: () => true, studentId: () => 'stu-1', newEventId: (() => { let n = 0; return () => `ev-${++n}`; })(),
      spend: (_s, eventId, amount) => {
        calls.push(eventId);
        if (!done.has(eventId)) { done.add(eventId); st.stamina -= amount; }   // サーバは すぐ 引くが、返事が おそい
        const stamina = st.stamina;
        return new Promise<Spend>((r) => { replies.push(() => r({ ok: true, stamina })); });
      },
      fetchModes: async () => ({ ok: true, modes: { catwars: true } }),
      timeouts: { spend: 40, read: 40, recheck: 40 },
    };
    return { st, calls, replies, deps };
  };
  const input = { formation: ['magic'], status: { stamina: 20, towns: {}, apps: {} }, modes: { catwars: true } };

  const f = server();
  const g = createSortieGate(f.deps);
  let started = 0;
  const press = async () => { const r = await g.startBattle(input); if (r.ok) started++; return r; };
  const r1 = await press();
  check(r1.ok === false && r1.kind === 'busy' && r1.message === BUSY_MESSAGE, `打ち切り →「${BUSY_MESSAGE}」`);
  const id1 = g.pendingEventId();
  check(!!id1, 'eventId は のこる');
  const after = f.st.stamina;
  f.replies[0]();   // 打ち切った あとに 成功の 返事が とどく
  await sleep(20);
  check(g.pendingEventId() === id1 && started === 0, 'あとから とどいた 返事で pending を 消さない・戦闘は はじまらない');
  const p2 = press();
  await sleep(5);
  f.replies[1]();
  const r2 = await p2;
  check(r2.ok === true && r2.spent === true && r2.eventId === id1 && started === 1, 'もういちど おすと 同じ eventId で 出撃できる');
  check(f.st.stamina === after && f.calls.every((c) => c === id1), `二重に 引かない（のこり ${f.st.stamina}）`);
  check(g.pendingEventId() === null, '通ったら 次は 新しい eventId');

  // 打ち切り → もういちど（まだ 1回めの 返事が 来ていない）→ 1回めが あとから 来る
  const f2 = server();
  const g2 = createSortieGate(f2.deps);
  await g2.startBattle(input);
  await g2.startBattle(input);
  const p3 = g2.startBattle(input);
  await sleep(5);
  f2.replies[2]();
  const r3 = await p3;
  f2.replies[0](); f2.replies[1]();
  await sleep(10);
  check(r3.ok === true && f2.calls.length === 3 && new Set(f2.calls).size === 1 && f2.st.stamina === after, `3回 おして 通っても 引くのは 1回（${f2.st.stamina}）`);

  // 読み取りが 返らない
  const never = new Promise<never>(() => {});
  const f3 = server();
  const g3 = createSortieGate({ ...f3.deps, unitScope: () => never });
  const t0 = Date.now();
  const r4 = await g3.startBattle(input);
  check(r4.ok === false && r4.kind === 'busy' && f3.calls.length === 0 && Date.now() - t0 < 1_000, '範囲が 読めない（返事が 無い）：使わずに 打ち切る（閉じる）');
  const g4 = createSortieGate({ ...f3.deps, fetchModes: () => never });
  const r5 = await g4.startBattle({ ...input, modes: null });
  check(r5.ok === false && r5.kind === 'busy' && f3.calls.length === 0, 'モードが 読めない（返事が 無い）：使わずに 打ち切る');
  const g5 = createSortieGate({ ...f3.deps, studentId: () => null, unitScope: () => never });
  const r6 = await g5.startBattle({ ...input, status: null, modes: null });
  check(r6.ok === true, 'おためし：範囲の 返事が 無くても 読めないときと 同じ（制限しないで 通す）');

  // ことわられた あとの モードの 読みなおしが 返らない
  const g6 = createSortieGate({ ...f3.deps, spend: async () => ({ ok: false, stamina: null }), fetchModes: () => never });
  const t1 = Date.now();
  const r7 = await g6.startBattle(input);
  check(r7.ok === false && r7.kind === 'offline' && Date.now() - t1 < 1_000, 'ことわられたあとの 読みなおしも 待ちきりに しない');
  const g7 = createSortieGate({ ...f3.deps, spend: async () => ({ ok: false, stamina: null }), fetchModes: async () => ({ ok: true, modes: { catwars: false, _student_lock: true } as never }) });
  const r8 = await g7.startBattle(input);
  check(r8.ok === false && r8.message === STUDENT_LOCK_MESSAGE, '読めれば いままでどおり わけを 出す');
}

console.log('[6] つなぎ');
{
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : []; });
  const bad = walk('catwars').filter((p) => /['"][./]*apps\/registry['"]/.test(readFileSync(p, 'utf8')));
  check(bad.length === 0, `画面は apps/registry（全部いり）を 読まない ${bad.join(' ')}`);
  for (const p of ['catwars/components/army/FormationScreen.tsx', 'catwars/components/army/ArmyRosterScreen.tsx']) {
    check(!/loadPack|loadUnits/.test(readFileSync(p, 'utf8')), `${p.split('/').pop()}：問題の部品を 読まない`);
  }
  check(NET.spendTimeout === 10_000 && NET.spendSlowNote === 3_000 && NET.gateReadTimeout === 8_000, 'NET：spend 10秒・3秒で 字を かえる・読み取り 8秒');
  check(/はなしちゅう…/.test(readFileSync('catwars/components/BaseBuilder.tsx', 'utf8')), '出撃ボタン：3秒 すぎたら「サーバと はなしちゅう…」');
}

console.log(fails ? `\n✗ ${fails}件 失敗` : '\n✓ すべて 合格');
process.exit(fails ? 1 : 0);
