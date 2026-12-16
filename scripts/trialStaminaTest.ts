/**
 * おためし・体験（学級コードなし）の「端末のスタミナ」の試験（2026-12-15）。  npm run test:portal に 入っている
 *   [1] 数え方（純粋）：正解 +1・1項目 1日5まで・熟達は半分・町 50まで・日が かわると きょうの分だけ もどる・たりなければ 使えない
 *   [2] くんれんじょうの記録から たまる（本番テスト・まちがい・やめた記録は たまらない）・通信 0件
 *   [3] 出撃の関門：0 → くんれんじょう → たまる → 出撃で へる → たりなければ 止まる（名乗っている子と おなじ文）・日本時間の日がわり・デモ／つないでいないビルドは 使わない
 *   [4] 名乗っている子は これまでどおり（サーバの スタミナ）・セーブの入れかえ／サーバに送る セーブに 入らない
 */
import { memLocal } from './lib/memStorage';
import { SANMON_TRIAL_RULES as R } from 'learning-app-kit/sanmon';
import { jstDay } from 'learning-app-kit/sync';
import { APP_ROUNDS } from '../apps/registry';
import { earnTrialStamina, emptyTrialStamina, parseTrialStamina, spendTrialStamina } from '../catwars/training/staminaCore';
import { trainingItems, MASTERY_STREAK, TEST_ITEM_SUFFIX, type RoundRegistry } from '../catwars/training/core';
import { createTraining, type TrainingDeps } from '../catwars/portal/training';
import { readTrialStamina, spendLocalStamina, trialStaminaStatus, TRIAL_STAMINA_KEY } from '../catwars/portal/trialStamina';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { createSortieGate } from '../catwars/portal/gate';
import { candidateTowns, shortageMessage, sortieStamina, townRuleText } from '../catwars/portal/stamina';
import { isProfileKey } from '../catwars/portal/saveProfile';
import { exportBundle } from '../catwars/portal/saveBundle';
import { TRAINING_KEY_PREFIX } from '../catwars/portal/saveKeys';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const registry = APP_ROUNDS as unknown as RoundRegistry;

const DAY0 = Date.UTC(2026, 11, 15, 3, 0, 0);   // 日本時間 2026-12-15 12:00
const DAY1 = DAY0 + 24 * 3600 * 1000;
const today = jstDay(DAY0), tomorrow = jstDay(DAY1);

console.log('[1] 数え方（純粋）');
{
  const l = emptyTrialStamina(today);
  check(Object.keys(l.towns).length === 0, 'はじめは 0（くんれんじょうで ためる）');
  let got = 0;
  for (let i = 0; i < 8; i++) got += earnTrialStamina(l, { item: 'a|x', town: 't1', wasMastered: false }, today);
  check(got === R.perSkillDaily && l.towns.t1 === R.perSkillDaily, `1項目 1日 ${R.perSkillDaily} まで（${got}）`);
  const m = earnTrialStamina(l, { item: 'a|y', town: 't1', wasMastered: true }, today);
  check(m === R.masteredFactor, `熟達した項目は 半分（${m}）`);
  // 町は 50まで
  const l2 = emptyTrialStamina(today);
  for (let i = 0; i < 20; i++) for (let k = 0; k < 6; k++) earnTrialStamina(l2, { item: `a|k${i}`, town: 't1', wasMastered: false }, today);
  check(l2.towns.t1 === R.townCap, `町は ${R.townCap} まで（${l2.towns.t1}）`);
  // 日がわり：きょうの分だけ もどり、町のスタミナは のこる
  const before = l.towns.t1;
  const g1 = earnTrialStamina(l, { item: 'a|x', town: 't1', wasMastered: false }, tomorrow);
  check(l.day === tomorrow && g1 > 0 && l.towns.t1 === before + g1, `つぎの日（日本時間）：その項目が また たまる・町のスタミナは のこる（+${g1}）`);
  check(spendTrialStamina(l, 't1', 3) === true && l.towns.t1 === before + g1 - 3, '出撃で へる');
  check(spendTrialStamina(l, 't1', 999) === false && spendTrialStamina(l, null, 1) === false, 'たりなければ 使えない');
  check(parseTrialStamina('こわれた', today).day === today && parseTrialStamina('{"v":1,"day":"x","towns":{"a":-1},"earned":{}}', today).day === today, 'こわれた保存は 0 から');
  check(parseTrialStamina(JSON.stringify({ v: 1, day: today, towns: { a: 999 }, earned: {} }), today).towns.a === R.townCap, '保存の 数が 50 を こえていても 50 に そろえる');
}

console.log('[2] くんれんじょうの 記録から たまる（通信 0件）');
const calls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: unknown) => { calls.push(String(u)); throw new Error('通信してはいけない'); }) as typeof fetch;
let now = DAY0;
const mk = (over: Partial<TrainingDeps> = {}): TrainingDeps => ({
  configured: () => true, studentId: () => null, isDemo: () => false, isTrial: () => false,
  store: () => memLocal as never,
  makeStorage: () => { throw new Error('おためしで createSyncedStorage を 作った'); },
  fetchToday: async () => null, fetchRows: async () => null,
  uuid: (() => { let n = 0; return () => `s${++n}`; })(), now: () => now, ...over,
});
const tr = createTraining(mk());
const FORM = ['magic'];
const town = candidateTowns(['decimal', 'fraction'])[0];
const items = trainingItems(registry, town);
const it = items[0];
const goodRec = (skill: string) => ({ moduleId: it.moduleId, skillId: skill, label: 'x', correct: true, mistakes: 0 });
{
  memLocal.clear();
  check(readTrialStamina(now).towns[town] === undefined, `はじめ：町 ${town} は 0`);
  check(tr.record(it.app, it.key, goodRec(it.skills[0])) === true, '記録を 受ける');
  check(readTrialStamina(now).towns[town] === 1, '正解 1問で +1');
  tr.record(it.app, it.key, { ...goodRec(it.skills[0]), correct: false, mistakes: 1 });
  tr.record(it.app, it.key, { ...goodRec(it.skills[0]), abandoned: true });
  check(readTrialStamina(now).towns[town] === 1, 'まちがい・とちゅうで やめた記録は たまらない');
  tr.record(it.app, it.app + TEST_ITEM_SUFFIX, { moduleId: 'mock-test', skillId: 'mock-test', label: 't', correct: true, mistakes: 0 });
  check(readTrialStamina(now).towns[town] === 1, '本番テストの記録は たまらない');
  check(memLocal.getItem(TRIAL_STAMINA_KEY) !== null && TRIAL_STAMINA_KEY.startsWith(TRAINING_KEY_PREFIX), `端末の鍵 ${TRIAL_STAMINA_KEY}`);
  check(calls.length === 0, `通信 0件（${calls.length}）`);
}

console.log('[3] 出撃の関門');
{
  memLocal.clear();
  let named: string | null = null;
  let demo = false, configured = true;
  const spends: number[] = [];
  const gate = createSortieGate({
    configured: () => configured, studentId: () => named,
    spend: async (_s, _e, amount) => { spends.push(amount); return { ok: true, stamina: 77 }; },
    fetchModes: async () => ({ ok: true, modes: { catwars: true } as never }),
    newEventId: () => 'e1',
    demo: () => demo,
    local: { status: () => trialStaminaStatus((app) => tr.masteredSkills(app), now), spend: (t, c) => spendLocalStamina(t, c, now) },
  });
  const start = () => gate.startBattle({ formation: FORM, units: [town], status: null, modes: null });
  const st0 = sortieStamina([town], trialStaminaStatus((a) => tr.masteredSkills(a), now));
  const r0 = await start();
  check(r0.ok === false && r0.kind === 'stamina' && r0.message === shortageMessage(st0), '0 のとき：止まる（名乗っている子と おなじ 文）');
  check(r0.ok === false && /くんれんじょう/.test(r0.message), '案内：くんれんじょうで ためよう');
  // くんれんじょうで ためる：項目ごとに 1日 5まで → いくつかの 項目で
  const cost = st0.cost;
  let n = 0;
  for (const x of items) for (let k = 0; k < R.perSkillDaily && n < cost * 3; k++, n++) tr.record(x.app, x.key, goodRec(x.skills[0]));
  const have = readTrialStamina(now).towns[town] ?? 0;
  check(have >= cost * 2, `くんれんじょうで たまった（町 ${have}・1回 ${cost}）`);
  let ok = 0, last = have;
  for (;;) {
    const r = await start();
    if (r.ok === false) { check(r.kind === 'stamina', 'たりなくなったら 止まる（stamina）'); break; }
    ok++;
    const nowHave = readTrialStamina(now).towns[town] ?? 0;
    check(r.ok && r.spent === false && r.local?.cost === cost && nowHave === last - cost, `出撃 ${ok}回め：${last} → ${nowHave}（-${cost}）`);
    last = nowHave;
    if (ok > 60) break;
  }
  check(ok === Math.floor(have / cost), `出撃できた回数 ${ok} ＝ ${Math.floor(have / cost)}`);
  check((readTrialStamina(now).towns[town] ?? 0) < cost, '止まったとき 1回ぶんに たりない');
  check(spends.length === 0, 'サーバの スタミナは 使わない（名乗っていない）');
  // 日本時間の日がわり：きょうの分が もどって また ためられる（町のスタミナは のこる）
  const keep = readTrialStamina(now).towns[town] ?? 0;
  now = DAY1;
  const a = readTrialStamina(now);
  check(a.day === tomorrow && (a.towns[town] ?? 0) === keep && Object.keys(a.earned).length === 0, `日がわり：${today} → ${tomorrow}・町は のこり ${keep}・きょうの分は 0`);
  const before = readTrialStamina(now).towns[town] ?? 0;
  const want = tr.masteryStreak(it.app, it.skills[0]) >= 1 ? R.masteredFactor : 1;   // 5れんぞくで 熟達した項目は 半分
  tr.record(it.app, it.key, goodRec(it.skills[0]));
  check((readTrialStamina(now).towns[town] ?? 0) === before + want, `つぎの日は その項目で また たまる（+${want}。熟達した項目は 半分）`);
  // デモ・つないでいないビルドは 使わない
  demo = true;
  const rd = await start();
  check(rd.ok === true && rd.spent === false && !('local' in rd && rd.local), 'デモ：スタミナを つかわず 通る');
  demo = false; configured = false;
  const rc = await start();
  check(rc.ok === true && rc.spent === false && !('local' in rc && rc.local), 'つないでいないビルド：スタミナを つかわず 通る');
  configured = true;
  // 名乗っている子は これまでどおり サーバ
  named = 'stu-1';
  const rn = await start();
  check(rn.ok === true && rn.spent === true && spends.length === 1, '名乗っている子：サーバの スタミナ（sanmon_spend）を 使う');
  check(calls.length === 0, `おためしの あいだ 通信 0件（${calls.length}）`);
}

const localTown = (r: Awaited<ReturnType<ReturnType<typeof createSortieGate>['startBattle']>>): string | null => (r.ok && r.spent === false ? r.local?.townKey ?? null : null);
console.log('[3b] 章の戦いは どの町でも（体験版の範囲の どの単元でも くんれんじょうで ためれば 出撃できる）');
{
  const SCOPE = ['div1', 'fraction'];
  const mkGate = (scope: string[] | null) => createSortieGate({
    configured: () => true, studentId: () => null,
    spend: async () => ({ ok: true, stamina: 0 }),
    fetchModes: async () => ({ ok: true, modes: { catwars: true } as never }),
    newEventId: () => 'e', demo: () => false,
    unitScope: async () => ({ open: scope, unavailable: false, retryInMs: 0 }),
    local: { status: () => trialStaminaStatus((app) => tr.masteredSkills(app), now), spend: (t, c) => spendLocalStamina(t, c, now) },
  });
  now = DAY0;
  for (const k of SCOPE) {
    memLocal.clear();
    const g = mkGate(SCOPE);
    const towns = candidateTowns(undefined, SCOPE);
    check(JSON.stringify(towns) === JSON.stringify(SCOPE), `範囲の町：${towns.join(',')}`);
    const r0 = await g.startBattle({ formation: ['giant'], status: null, modes: null });
    check(r0.ok === false && r0.kind === 'stamina', `${k}：はじめは 止まる`);
    const its = trainingItems(registry, k);
    check(its.length > 0, `${k}：くんれんじょうの 項目が ある（${its.length}）`);
    let n = 0;
    for (const x of its) for (let j = 0; j < R.perSkillDaily && n < 40; j++, n++) tr.record(x.app, x.key, { moduleId: x.moduleId, skillId: x.skills[0], label: 'x', correct: true, mistakes: 0 });
    const have = readTrialStamina(now).towns[k] ?? 0;
    const st = sortieStamina([k], trialStaminaStatus((a) => tr.masteredSkills(a), now));
    check(have >= st.cost, `${k}：くんれんじょうで たまった（${have}・1回 ${st.cost}）`);
    const r1 = await g.startBattle({ formation: ['giant'], status: null, modes: null });
    check(localTown(r1) === k, `${k}：章の戦いに 出撃できる（${localTown(r1)}）`);
    check((readTrialStamina(now).towns[k] ?? 0) === have - st.cost, `${k}：その町が ${st.cost} へった`);
    const other = SCOPE.find((x) => x !== k)!;
    check((readTrialStamina(now).towns[other] ?? 0) === 0, `${other}：ほかの町は そのまま`);
  }
  // 範囲を 1単元に しぼっても、どの単元でも くんれんじょうで ためれば 章の戦いに 出撃できる（ぜんぶの単元）
  {
    const bad: string[] = [];
    for (const u of PACK_UNITS) {
      memLocal.clear();
      const g1 = mkGate([u.key]);
      const its = trainingItems(registry, u.key);
      let n = 0;
      for (const x of its) for (let j = 0; j < R.perSkillDaily && n < 40; j++, n++) tr.record(x.app, x.key, { moduleId: x.moduleId, skillId: x.skills[0], label: 'x', correct: true, mistakes: 0 });
      const r = await g1.startBattle({ formation: ['giant'], status: null, modes: null });
      if (localTown(r) !== u.key) bad.push(`${u.key}（${localTown(r)}）`);
    }
    check(bad.length === 0, `範囲が 1単元だけでも ぜんぶの 単元（${PACK_UNITS.length}）で 出撃できる${bad.length ? '：' + bad.join(',') : ''}`);
  }
  // 範囲の 外の町（angle）に たまっていても 範囲の 外は 使わない・案内しない
  memLocal.clear();
  const o = trainingItems(registry, 'angle');
  let m = 0;
  for (const x of o) for (let j = 0; j < R.perSkillDaily && m < 40; j++, m++) tr.record(x.app, x.key, { moduleId: x.moduleId, skillId: x.skills[0], label: 'x', correct: true, mistakes: 0 });
  check((readTrialStamina(now).towns.angle ?? 0) > 0, '範囲の 外（angle）に スタミナが ある');
  const gOut = mkGate(SCOPE);
  const rOut = await gOut.startBattle({ formation: ['giant'], status: null, modes: null });
  check(rOut.ok === false && rOut.kind === 'stamina' && !/angle/.test(rOut.message), '範囲の 外の 町は 使わない・案内しない');
  const sOut = sortieStamina(candidateTowns(undefined, SCOPE), trialStaminaStatus((a) => tr.masteredSkills(a), now));
  check(sOut.townKey !== 'angle' && sOut.count === 2 && /どの 単元/.test(townRuleText(sOut) ?? ''), '表示：「どの 単元の スタミナでも」');
  // 区画の 戦い：その町だけ（範囲に ある 別の町が 多くても）
  const gz = mkGate(SCOPE);
  const rz = await gz.startBattle({ formation: ['giant'], units: ['fraction'], status: null, modes: null });
  check(rz.ok === false && rz.kind === 'stamina', '区画（fraction）：ほかの町に あっても その町が 0 なら 止まる');
  const s1 = sortieStamina(['fraction'], trialStaminaStatus((a) => tr.masteredSkills(a), now));
  check(s1.count === 1 && /『.+』の 町の スタミナを 使うよ/.test(townRuleText(s1) ?? ''), `表示：その町だけ（${townRuleText(s1)}）`);
  // 範囲に 単元が 1つも 無い：せんせいが 開くまで
  const g0 = mkGate([]);
  const r00 = await g0.startBattle({ formation: ['giant'], status: null, modes: null });
  check(r00.ok === false && r00.kind === 'scope', '範囲が 空：出撃しない');
  check(calls.length === 0, `通信 0件（${calls.length}）`);
}

console.log('[4] セーブの入れかえ・サーバに送るセーブ');
{
  memLocal.clear();
  tr.record(it.app, it.key, goodRec(it.skills[0]));
  check(isProfileKey(TRIAL_STAMINA_KEY), '学級／おためし の 入れかえの 対象（鍵が cw_train_ ではじまる）');
  check(!JSON.stringify(exportBundle()).includes('stamina_v1'), 'サーバに送る セーブには 入らない');
  void MASTERY_STREAK;
}
globalThis.fetch = realFetch;
if (fails) { console.log(`\n✗ ${fails} 件 失敗`); process.exit(1); }
console.log('\nおためしの スタミナの 試験は ぜんぶ 通った');
