/**
 * 学級ポータルの つなぎ（CW-5a・CW-5b）の試験。  npm run test:portal
 * サーバの関数は ぜんぶ 差しかえる（本番のサーバには 何も送らない）。
 *
 *   [1] 関門：おためし・つないでいないビルドは スタミナを使わない
 *   [2] 関門：たりない → 出撃できない・やさしい案内（責めない）
 *   [3] 関門：同じ eventId で 二重に引かない（通信が切れた→やりなおし・2回おし・通ったら次は新しい id）
 *   [4] 関門：ことわられたとき（先生が閉じた・じゅぎょうの じかん・番号ごとの停止・とちゅうで閉じた・通信できない）
 *   [5] 町のえらび方（出撃メンバーの系統の単元・町のスタミナが いちばん多い・同じなら 1回の数が少ない）と reason
 *   [6] セーブの入れかえ（学級 ↔ おためし で まざらない）・体験版のタブ
 *   [7] セーブの鍵は1か所（persist のある ストアの鍵が SAVE_KEYS と同じ）
 *   [8] saveBundle：1つの JSON に まとめて もどす（往復で同じ）・大きさ
 *   [9] かけらの入口（サーバ → 端末）
 *  [10] 記録の形（app_id は catwars・detail なし・カタログ catwars の項目だけ・module_id はカタログの町）
 *  [11] 鍵 catwars（はじめ閉じる・開ける・平日モード・番号ごとの停止）
 *  [12] 遊んでいる とちゅうで閉じる（ホームに もどす・やさしい1行）
 *  [13] 記録の送信（名乗り／おためし／ことわられたあとの送りなおし／二重に送らない／直近500件）
 *  [14] セーブを サーバに（往復・新しい方が勝つ・2台・おためしは送らない・大きさ・読みなおし／取りこんだ直後は 送らない）
 *  [15] 戦闘の結果は 勝ち負けが決まった瞬間に1回だけ（💠・章クリア・★・連敗。ボタンを押さずに 読みなおしても のこる・二重に入らない）
 *  [16] SOLO/DUO（kit の PlayModeGate）は 出さない（kit 0.37.0 の JoinGate の playMode={false}）
 *  [17] 体験版（項目の開け閉め・送らない）は scripts/portalTrialTest.ts（体験のタブを はじめから つくるため 別の試験）
 *  [19] 出題の範囲（先生が SOL で閉じた単元・体験版に出していない単元は 出さない・1つも無ければ 関門で止める・読めなければ 制限しない）
 *  [18] デモモード（0000・0）：入る・出る・セーブが3つに分かれる・送らない・関門がスタミナを使わない・鍵を見ない・中身（章・段・かけら・💠・Lv）
 */
import { memLocal, MemStorage } from './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SANMON_UNITS, modeLockMessage, isModeOpen, sanmonBattleCost, unavailableModes, MODES_UNAVAILABLE_MESSAGE, type SanmonModes, type SanmonStatus } from 'learning-app-kit/sanmon';
import { createSortieGate, closedWhilePlayingMessage, lockMessage, OFFLINE_MESSAGE, STUDENT_LOCK_MESSAGE, type GateDeps } from '../catwars/portal/gate';
import { candidateTowns, pickSortieTown, sortieStamina } from '../catwars/portal/stamina';
const sortieCost = sanmonBattleCost;
import { CATWARS_MODE_KEY, CATWARS_SPEND_REASON } from '../catwars/portal/config';
import { ensureProfile, activeProfile, stashKey, ACTIVE_KEY, trialOnClassDeviceFor } from '../catwars/portal/saveProfile';
import { SAVE_KEYS, SAVE_KEY_LIST, STORE_IDS, NON_STORE_KEYS } from '../catwars/portal/saveKeys';
import { STORES, exportBundle, importBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES, SAVE_BUNDLE_RAW_BYTES } from '../catwars/portal/saveBundle';
import { packBundle, unpackBundle, packedBytes } from '../catwars/portal/saveCodec';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { useIndividualStore } from '../catwars/store/useIndividualStore';
import { useLegendStore } from '../catwars/store/useLegendStore';
import { useResearchStore } from '../catwars/store/useResearchStore';
import { usePatrolStore } from '../catwars/store/usePatrolStore';
import { useFriendStore } from '../catwars/store/useFriendStore';
import { useReviewStore } from '../catwars/store/useReviewStore';
import { REGIONS } from '../catwars/territory/regions';
import { bossFlag, chapterRegionView, gateFromStatus } from '../catwars/territory/core';
import { FAMILY_CODES } from '../catwars/individuals/core';
import { setServerShards, unitShards, localShards, familyShards, MAX_SHARDS } from '../catwars/learn/shards';
import { buildPortalLog, sendAnswerToPortal, catalogTownOf, CATWARS_APP_ID, CATWARS_LABEL_PREFIX, PORTAL_SEND_ENABLED, grantStudyReward } from '../catwars/bridge';
import { createAnswerSync, ANSWER_WAIT_MS } from '../catwars/portal/answerSync';
import { readOutbox, OUTBOX_MAX } from '../catwars/portal/outbox';
import { createSaveSync, saveHash } from '../catwars/portal/saveSync';
import { settleBattle } from '../catwars/utils/settleBattle';
import { usePlayerStore } from '../catwars/store/usePlayerStore';
import { SAVED_AT_KEY, isProfileKey } from '../catwars/portal/saveProfile';
import { flushEvents, getSentMark, getStudent, UNAVAILABLE_MESSAGE, type LogLike } from 'learning-app-kit/sync';
import { CATALOGS } from 'learning-app-kit/catalog';
import { useProgressStore } from '../catwars/store/useProgressStore';
import { PACK_UNITS, unitSkillIds } from '../catwars/learn/gradePack';
import { useCampaignStore } from '../catwars/store/useCampaignStore';
import { useCollectionStore } from '../catwars/store/useCollectionStore';
import { useExpeditionStore } from '../catwars/store/useExpeditionStore';
import { useBaseStore } from '../catwars/store/useBaseStore';
import { useStudyStore } from '../catwars/store/useStudyStore';
import { CAMPAIGN, assistLevelForLosses } from '../catwars/data/campaign';
import { BuildingType } from '../catwars/types';
import { enterDemoWith, exitDemoWith, profileFor, trialOnDemoDeviceFor, DEMO_KEY, isDemo } from '../catwars/portal/saveProfile';
import { seedDemoOnce, DEMO_CREDITS, DEMO_LEVEL, DEMO_SEEDED_KEY } from '../catwars/portal/demo';
import { applyDemoShards } from '../catwars/portal/demo';
import { setServerShards as setShards0 } from '../catwars/learn/shards';
import { useArmyStore } from '../catwars/store/useArmyStore';
import { CHARACTERS } from '../catwars/data/characters';
import { shardsFromServer } from '../catwars/learn/shards';
import { openUnitKeys, narrowToScope, loadUnitScope, NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE, type ScopeDeps, type UnitScope } from '../catwars/portal/scope';

let fails = 0;
let bundleBytes = 0;
let packedBytesNow = 0;
let packedBytesMax = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };

/** 先生が CAT-WARS を開けた学級 */
const OPEN: SanmonModes = { catwars: true };

/** にせの サーバ（sanmon_spend と同じ きまり：同じ eventId は 1回だけ・たりなければ使わない・閉じていたら ことわる） */
function fakeServer(opt: { common: number; towns?: Record<string, number>; modes?: SanmonModes; offline?: boolean }) {
  const st = { common: opt.common, towns: { ...(opt.towns ?? {}) }, modes: opt.modes ?? OPEN, offline: !!opt.offline };
  const spent = new Map<string, number>();
  const calls: { eventId: string; amount: number; reason: string }[] = [];
  let ids = 0;
  const deps: GateDeps = {
    configured: () => true,
    studentId: () => 'stu-1',
    newEventId: () => `ev-${++ids}`,
    spend: async (_sid, eventId, amount, reason) => {
      calls.push({ eventId, amount, reason });
      if (st.offline) return { ok: false, stamina: null, message: 'ネットに つながっていないようです' };
      if (!isModeOpen(st.modes, 'catwars')) return { ok: false, stamina: null, message: 'よみこめませんでした (400)' };
      if (spent.has(eventId)) return { ok: true, stamina: st.common };
      const town = reason.includes('@') ? reason.split('@')[1] : null;
      const here = town ? st.towns[town] ?? 0 : 0;
      if (here + st.common < amount) return { ok: false, stamina: st.common };
      const fromTown = Math.min(here, amount);
      if (town) st.towns[town] = here - fromTown;
      st.common -= amount - fromTown;
      spent.set(eventId, amount);
      return { ok: true, stamina: st.common };
    },
    fetchModes: async () => (st.offline ? { ok: false, message: 'x' } : { ok: true, modes: st.modes }),
  };
  return { st, spent, calls, deps };
}
const status = (common: number, towns: Record<string, number> = {}, apps: SanmonStatus['apps'] = {}): SanmonStatus =>
  ({ stamina: common, towns, earnedToday: 0, apps });

// ── [1] ──
console.log('[1] おためし・つないでいないビルド');
{
  const f = fakeServer({ common: 0 });
  const g1 = createSortieGate({ ...f.deps, studentId: () => null });
  const r1 = await g1.startBattle({ formation: ['magic'], status: null, modes: null });
  check(r1.ok === true && r1.spent === false, 'おためし（名乗っていない）は 通す・スタミナは つかわない');
  const g2 = createSortieGate({ ...f.deps, configured: () => false });
  const r2 = await g2.startBattle({ formation: ['magic'], status: null, modes: null });
  check(r2.ok === true && r2.spent === false, 'つないでいないビルドは 通す');
  check(f.calls.length === 0, 'サーバに 1回も 聞かない');
}

// ── [2] ──
console.log('[2] たりない');
{
  const f = fakeServer({ common: 2, towns: { fraction: 1 } });
  const g = createSortieGate(f.deps);
  const r = await g.startBattle({ formation: ['magic'], status: status(2, { fraction: 1 }), modes: OPEN });
  check(r.ok === false && r.kind === 'stamina', 'たりないと 出撃できない');
  const msg = r.ok === false ? r.message : '';
  check(/単元アプリで れんしゅうすると たまるよ/.test(msg), `やさしい案内：「${msg}」`);
  check(!/だめ|ざんねん|なまけ|ダメ/.test(msg), '責める ことばが ない');
  check(f.st.common === 2 && f.st.towns.fraction === 1, 'スタミナは へっていない');
}

// ── [3] ──
console.log('[3] 同じ eventId で 二重に引かない');
{
  const f = fakeServer({ common: 20, offline: true });
  const g = createSortieGate(f.deps);
  const input = { formation: ['giant'], units: ['div1', 'div2'], status: status(20), modes: OPEN };
  const r1 = await g.startBattle(input);
  check(r1.ok === false && r1.kind === 'offline' && r1.message === OFFLINE_MESSAGE, '通信できない → 出撃しない（SANMON と同じ）');
  const id1 = g.pendingEventId();
  f.st.offline = false;
  const r2 = await g.startBattle(input);
  check(r2.ok === true && r2.spent === true && r2.eventId === id1, 'やりなおしは 同じ eventId');
  check(f.st.common === 15, `1回ぶんだけ へる（20 → ${f.st.common}）`);
  // 送りなおし（とどいたのに 返事が 消えた）でも へらない：同じ id を もう一度
  const again = await f.deps.spend('stu-1', id1!, 5, 'catwars');
  check(again.ok === true && f.st.common === 15, 'サーバに 同じ eventId が もう一度 とどいても へらない');
  // 2回おし
  const [a, b] = await Promise.all([g.startBattle(input), g.startBattle(input)]);
  check(a === b && f.st.common === 10, `同時に 2回おしても 1回ぶん（${f.st.common}）`);
  check(a.ok === true && a.spent === true && a.eventId !== id1, '通ったら 次の出撃は 新しい eventId');
  check(g.pendingEventId() === null, '通ったあとは 待っている eventId が ない');
}

// ── [4] ──
console.log('[4] ことわられたとき');
{
  const f = fakeServer({ common: 50 });
  const g = createSortieGate(f.deps);
  const closed: SanmonModes = { catwars: false };
  const r1 = await g.startBattle({ formation: ['magic'], status: status(50), modes: closed });
  check(r1.ok === false && r1.kind === 'mode' && r1.message === modeLockMessage(closed, CATWARS_MODE_KEY), `先生が閉じた：「${r1.ok === false ? r1.message : ''}」`);
  check(f.calls.length === 0, '分かっている「閉じている」は サーバに 聞かない（スタミナも へらない）');
  const school: SanmonModes = { catwars: false, _school_hours: { enabled: true, active: true, start: '08:00', end: '15:30', modes: ['catwars'], base: { catwars: true } } };
  const r2 = await g.startBattle({ formation: ['magic'], status: status(50), modes: school });
  check(r2.ok === false && /15:30から あそべるよ/.test(r2.message), `平日モード：「${r2.ok === false ? r2.message : ''}」`);
  const locked = { catwars: false, _student_lock: true } as SanmonModes;
  const r3 = await g.startBattle({ formation: ['magic'], status: status(50), modes: locked });
  check(r3.ok === false && r3.message === STUDENT_LOCK_MESSAGE, '番号ごとの停止：「せんせいと おはなししてね」（理由は出さない）');
  // 画面は 開いていると思っていたが、サーバで閉じていた（とちゅうで閉じた）
  f.st.modes = closed;
  const r4 = await g.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(r4.ok === false && r4.kind === 'mode' && !!r4.modes && r4.modes.catwars === false, 'サーバに ことわられたら モードを 読みなおして わけを出す');
  check(f.st.common === 50, 'ことわられたら へらない');
}

// ── [5] ──
console.log('[5] 町のえらび方');
{
  const ALL = PACK_UNITS.map((u) => u.key);
  check(candidateTowns().length === ALL.length, '戦いの 単元を 指定しない（章・遠征・なかま・対戦）＝ぜんぶの単元（どの町でも 使える）');
  check(JSON.stringify(candidateTowns(['decimal', 'fraction'])) === JSON.stringify(['decimal', 'fraction']), '区画・伝説：その 単元だけ');
  check(JSON.stringify(candidateTowns(undefined, ['div1', 'fraction'])) === JSON.stringify(['div1', 'fraction']), '出題の範囲で しぼる（範囲の 2単元だけ）');
  check(candidateTowns(['decimal'], ['fraction']).length === 0, '区画の 単元が 範囲の 外（閉じた）なら 1つも 無い');
  check(candidateTowns(undefined, []).length === 0, '範囲が 空なら 1つも 無い（範囲の 外の 町を 案内しない）');
  check(pickSortieTown(candidateTowns(undefined, ['div1', 'fraction', 'decimal']), status(0, { fraction: 12, decimal: 3, div1: 30 })) === 'div1', '町のスタミナが いちばん多い町（div1＝30）');
  check(pickSortieTown(candidateTowns(undefined, ['div1', 'fraction']), status(0, { fraction: 12, decimal: 99, div1: 3 })) === 'fraction', '範囲の 外の 町（decimal＝99）は えらばない');
  check(pickSortieTown(candidateTowns(['decimal', 'fraction']), status(9, {})) === 'decimal', 'どの町も 0 なら 学習の順で先（同じ数・同じ1回）');
  // 同じ町のスタミナなら 1回の数が少ない町（分数を ぜんぶ熟達＝2）
  const fracSkills = unitSkillIds('fraction');
  const st = status(9, { fraction: 4, decimal: 4 }, { bunsuu4: { mastered: fracSkills, tests: {}, trial: 0, solo_days: 0 } });
  check(sortieCost(st, 'fraction') === 2 && sortieCost(st, 'decimal') === 5, `達成度で 1回の数（分数 ${sortieCost(st, 'fraction')}・小数 ${sortieCost(st, 'decimal')}）`);
  check(pickSortieTown(['decimal', 'fraction'], st) === 'fraction', '同じ町のスタミナなら 1回の数が少ない町');
  const f = fakeServer({ common: 10, towns: { div2: 7 } });
  const g = createSortieGate(f.deps);
  const r = await g.startBattle({ formation: ['giant'], status: status(10, { div2: 7 }), modes: OPEN });
  check(r.ok === true && f.calls[0]?.reason === `${CATWARS_SPEND_REASON}@div2`, `reason は catwars@<町>：${f.calls[0]?.reason}`);
  check(f.calls[0]?.amount === 5 && f.st.towns.div2 === 2 && f.st.common === 10, '町 → 共通 の順（町 7 → 2、共通は そのまま）');
  // 章の戦い（単元を 指定しない）：出撃メンバーの 系統に かかわらず スタミナが いちばん 多い町（せいれつ：giant の 町では ない fraction）
  const fc = fakeServer({ common: 0, towns: { fraction: 20, div2: 3 } });
  const gc2 = createSortieGate(fc.deps);
  const rc2 = await gc2.startBattle({ formation: ['giant'], status: status(0, { fraction: 20, div2: 3 }), modes: OPEN });
  check(rc2.ok === true && rc2.spent === true && rc2.townKey === 'fraction', `章の戦いは どの町でも：giant でも 多い町 fraction（${rc2.ok && rc2.spent ? rc2.townKey : ''}）`);
  // 区画の戦い：その町だけ（ほかの町が 多くても 使わない）。たりなければ 止まる
  const fr = fakeServer({ common: 0, towns: { fraction: 40, div2: 3 } });
  const gr = createSortieGate(fr.deps);
  const rr = await gr.startBattle({ formation: ['giant'], units: ['div2'], status: status(0, { fraction: 40, div2: 3 }), modes: OPEN });
  check(rr.ok === false && rr.kind === 'stamina' && fr.calls.length === 1 && fr.calls[0].reason === `${CATWARS_SPEND_REASON}@div2`, '区画の戦い：その町（div2）だけ 使う（fraction が 40 でも）');
  // 範囲に しぼる：範囲が fraction・decimal だけなら div2 は 使わない
  const fs = fakeServer({ common: 0, towns: { div2: 50, fraction: 10 } });
  const gs = createSortieGate({ ...fs.deps, unitScope: async () => ({ open: ['fraction', 'decimal'], unavailable: false, retryInMs: 0 }) });
  const rs = await gs.startBattle({ formation: ['giant'], status: status(0, { div2: 50, fraction: 10 }), modes: OPEN });
  check(rs.ok === true && rs.spent === true && rs.townKey === 'fraction', '範囲の 外の 町（div2＝50）は 使わない');
  // 区画の 単元が 閉じている：スタミナを 使う前に 止める
  const fz = fakeServer({ common: 50, towns: { div2: 50 } });
  const gz2 = createSortieGate({ ...fz.deps, unitScope: async () => ({ open: ['fraction'], unavailable: false, retryInMs: 0 }) });
  const rz = await gz2.startBattle({ formation: ['giant'], units: ['div2'], status: status(50, { div2: 50 }), modes: OPEN });
  check(rz.ok === false && rz.kind === 'scope' && fz.calls.length === 0, '区画の 単元が 閉じている：スタミナを 使わず 止める');
  const ss = sortieStamina(['div2'], status(10, { div2: 7 }));
  check(ss.times === 3 && ss.enough, `あと ${ss.times}回（17 ÷ 5）`);
}

// ── [6] ──
console.log('[6] セーブの入れかえ');
{
  const kv = new MemStorage();
  kv.setItem('lak_student_v1', '{"studentId":"x","number":1}');   // kit の鍵は 入れかえない
  kv.setItem('lak_sanmon_modes_v1', '{}');
  check(ensureProfile('class', kv) === false && kv.getItem(ACTIVE_KEY) === 'class', 'はじめて：いまの中身を その側とみなして 何も動かさない');
  kv.setItem(SAVE_KEYS.player, 'CLASS-PLAYER');
  kv.setItem(SAVE_KEYS.collection, 'CLASS-COL');
  check(ensureProfile('trial', kv) === true, '学級 → おためし：入れかえた');
  check(kv.getItem(SAVE_KEYS.player) === null && kv.getItem(SAVE_KEYS.collection) === null, 'おためしには 学級のセーブが 見えない');
  check(!!kv.getItem(stashKey('class')), '学級のセーブは しまってある');
  check(kv.getItem('lak_student_v1') !== null && kv.getItem('lak_sanmon_modes_v1') === '{}', 'kit の鍵は そのまま');
  kv.setItem(SAVE_KEYS.player, 'TRIAL-PLAYER');
  kv.setItem(SAVE_KEYS.army, 'TRIAL-ARMY');
  check(ensureProfile('class', kv) === true, 'おためし → 学級：入れかえた');
  check(kv.getItem(SAVE_KEYS.player) === 'CLASS-PLAYER' && kv.getItem(SAVE_KEYS.collection) === 'CLASS-COL', '学級のセーブが もどる');
  check(kv.getItem(SAVE_KEYS.army) === null, 'おためしの ネコは 学級に まざらない');
  check(kv.getItem(stashKey('class')) === null && activeProfile(kv) === 'class', 'しまった 学級のセーブは 消した・いまは 学級');
  ensureProfile('trial', kv);
  check(kv.getItem(SAVE_KEYS.player) === 'TRIAL-PLAYER' && kv.getItem(SAVE_KEYS.army) === 'TRIAL-ARMY', 'おためしに もどると おためしの続き');
  check(ensureProfile('trial', kv) === false, '同じ側なら 何もしない');
  check(trialOnClassDeviceFor(true, kv) === false, '体験のタブ：いま おためしの端末なら そのまま あそべる');
  ensureProfile('class', kv);
  check(trialOnClassDeviceFor(true, kv) === true, '体験のタブ：学級コードの入った端末では あそばせない（SANMON と同じ）');
  check(trialOnClassDeviceFor(false, kv) === false, 'ふつうのタブは そのまま');
  // 1台を 何人かで（2027-01-01）：2人目からは 'class__u1'…。はじめの子のセーブは しまうだけで 消さない
  check(profileFor(true, false, '') === 'class' && profileFor(true, false, '1') === 'class__u1', '学級のセーブは 子どもごと');
  check(ensureProfile('class__u1', kv) === true && kv.getItem(SAVE_KEYS.player) === null, '別の子：まっさら（前の子のセーブが 見えない）');
  check(activeProfile(kv) === 'class' && trialOnClassDeviceFor(true, kv) === true, '2人目も「学級の端末」');
  kv.setItem(SAVE_KEYS.player, 'B-PLAYER');
  ensureProfile('class', kv);
  check(kv.getItem(SAVE_KEYS.player) === 'CLASS-PLAYER' && (kv.getItem(stashKey('class__u1')) ?? '').includes('B-PLAYER'), 'はじめの子に もどると もとのまま・2人目の分は しまってある');
}

// ── [7] ──
console.log('[7] セーブの鍵は1か所');
{
  for (const id of STORE_IDS) {
    check(STORES[id].persist.getOptions().name === SAVE_KEYS[id], `${id}：${SAVE_KEYS[id]}`);
  }
  check(STORE_IDS.length + NON_STORE_KEYS.length === SAVE_KEY_LIST.length, `ストア ${STORE_IDS.length}＋ストアでない鍵 ${NON_STORE_KEYS.join(',')}`);
  check(isProfileKey(SAVE_KEYS.outbox), '送れていない記録（outbox）も 学級／おためし の入れかえの対象');
  const dir = join(process.cwd(), 'catwars/store');
  let persists = 0;
  for (const f of readdirSync(dir)) {
    const src = readFileSync(join(dir, f), 'utf8');
    persists += (src.match(/\bpersist\(/g) ?? []).length;
    // persist の options に 文字で 鍵を 書いていないか（{ name: '…' } か、name: '…', のあとに merge／partialize など）
    for (const m of src.matchAll(/\{\s*name:\s*'([^']+)'\s*\}|\bname:\s*'([^']+)',\s*\n\s*(?:merge|partialize|version|storage|migrate)\b/g)) {
      check(false, `${f} に 鍵の 書きこみ '${m[1] ?? m[2]}'（SAVE_KEYS を使う）`);
    }
  }
  check(persists === STORE_IDS.length, `persist の ストア ${persists} ＝ STORE_IDS ${STORE_IDS.length}`);
}

// ── [8] ──
console.log('[8] saveBundle');
{
  // ふつうに 4週間くらい あそんだ ようす（まちがえずに 約1500問・全章 3段・施設）
  const units = PACK_UNITS.map((u) => u.key);
  const formation = ['barbarian', 'archer', 'giant', 'magic', 'healer'];
  let n = 0;
  for (let day = 0; day < 28; day++) {
    for (const u of units) for (const sk of unitSkillIds(u).slice(0, 8)) {
      if ((n++ % 3) === 0) continue;
      grantStudyReward(n % 9 !== 0, { unitKey: u, skillId: sk, difficulty: 1 + (n % 5) }, formation);
    }
  }
  for (const ch of CAMPAIGN) for (const tier of ['normal', 'hard', 'extreme'] as const) {
    useCampaignStore.getState().recordAttempt(ch.id, tier);
    useCampaignStore.getState().recordResult(ch.id, true, 3, tier);
  }
  for (let i = 0; i < 30; i++) useCollectionStore.getState().pull(() => (i * 0.37) % 1);
  // 週がわりの遠征（CW-6a）：4週ぶんの いちばん良い星・ごほうびを もらった週
  for (let w = 0; w < 4; w++) {
    const ws = `2026-11-${String(2 + w * 7).padStart(2, '0')}`;
    useExpeditionStore.getState().settle({ battleId: `exp-${w}`, weekStart: ws, stars: 3, perfect: 9, send: false });
    useExpeditionStore.getState().claim(ws);
  }
  for (const t of [BuildingType.CANNON, BuildingType.WALL, BuildingType.GOLD_MINE]) {
    try { (useBaseStore.getState() as unknown as { buy?: (t: BuildingType) => void }).buy?.(t); } catch { /* noop */ }
  }
  const b1 = exportBundle(1);
  const json = JSON.stringify(b1);
  const m = measureBundle(b1);
  const packed1 = await packBundle(b1);
  const pBytes = packedBytes(packed1);
  console.log(`    大きさ：圧縮の前 ${m.total} バイト（めやす ${SAVE_BUNDLE_RAW_BYTES}）→ 送る形（gzip＋base64）${pBytes} バイト（めやす ${SAVE_BUNDLE_TARGET_BYTES}）`);
  for (const [id, sz] of Object.entries(m.byStore).sort((a, b) => b[1] - a[1])) console.log(`      ${id.padEnd(11)} ${sz}`);
  check(Object.keys(b1.stores).length === STORE_IDS.length && !('outbox' in b1.stores), 'ストアは ぜんぶ 入っている（送れていない記録は 入れない）');
  check(!json.includes('"mastery"') && !('mastery' in useProgressStore.getState()), 'progress.mastery は 入っていない（ストアからも消した）');
  check(m.total <= SAVE_BUNDLE_RAW_BYTES, `4週間で 圧縮の前も めやす以下（${m.total} ≦ ${SAVE_BUNDLE_RAW_BYTES}）`);
  check(pBytes <= SAVE_BUNDLE_TARGET_BYTES, `4週間で 送る形（圧縮の あと）が めやす以下（${pBytes} ≦ ${SAVE_BUNDLE_TARGET_BYTES}）`);
  const back = await unpackBundle(packed1);
  check(!!back && JSON.stringify(back) === JSON.stringify(b1), '圧縮 → ほどく：まったく 同じ');
  bundleBytes = m.total;
  packedBytesNow = pBytes;
  const before = JSON.stringify(exportBundle(1).stores);
  // ぜんぶ 消してから もどす
  for (const id of STORE_IDS) (STORES[id].getState() as { reset?: () => void }).reset?.();
  check(JSON.stringify(exportBundle(1).stores) !== before, '消すと ちがう');
  check(importBundle(JSON.parse(json)) === true, 'JSON から もどせた');
  check(JSON.stringify(exportBundle(1).stores) === before, '往復で 同じ');
  check(useStudyStore.getState().perfect && Object.keys(useStudyStore.getState().perfect).length > 0, '学習の記録も もどった');
  check(importBundle(null) === false && importBundle({ v: 99, stores: {} }) === false, 'こわれた・知らない版は もどさない');
  const broken = JSON.parse(json);
  broken.stores.collection = { coins: 'たくさん', cap: 5 };
  broken.stores.study = { perfect: 'x' };
  check(importBundle(broken) === true && typeof useCollectionStore.getState().coins === 'number'
    && typeof useStudyStore.getState().perfect === 'object', 'こわれた値は すてて 落ちない');
  if (m.total > SAVE_BUNDLE_RAW_BYTES) console.log(`    ※ めやすを こえた（いちばん大きいのは ${Object.entries(m.byStore).sort((a, b) => b[1] - a[1])[0][0]}）`);
}

// ── [8b] いちばん 大きい 想定（めやすを まもれるか）──
console.log('[8b] セーブ：いちばん 大きい 想定（全項目・全章 3段・全区画・個体30匹・伝説6体・研究ぜんぶ・遠征8週・シールぜんぶ）');
{
  const keep = JSON.stringify(exportBundle(1));      // あとで もどす（この あとの 試験が 4週間の 状態を つかう）
  // 学習：ぜんぶの 項目を たくさん（3桁）
  const perfect: Record<string, number> = {};
  for (const u of PACK_UNITS) for (const sk of unitSkillIds(u.key)) perfect[`${u.key}/${sk}`] = 100 + (perfect ? Object.keys(perfect).length % 899 : 0);
  useStudyStore.setState({ perfect, todayPerfect: 120, todayDate: '2026-12-15' });
  // 章：ぜんぶ クリア・星・挑戦の回数・連敗（0 では ない）・学習の条件
  const ids = CAMPAIGN.map((c) => c.id);
  const keys = ids.flatMap((id) => [id, `${id}:hard`, `${id}:extreme`]);
  useCampaignStore.setState({
    clearedChapters: ids, tierCleared: ids.flatMap((id) => [`${id}:hard`, `${id}:extreme`]),
    lossStreak: Object.fromEntries(keys.map((k) => [k, 3])), attempts: Object.fromEntries(keys.map((k) => [k, 37])),
    stars: Object.fromEntries(keys.map((k) => [k, 3 as const])), masteryMet: ids.slice(1), lastChapterId: ids[ids.length - 1], settledBattleId: 'catwars-1797344383061-abc123',
  });
  // 軍団：ぜんぶ Lv60・戦い 3桁
  useArmyStore.setState({ army: Object.fromEntries(CHARACTERS.map((c, i) => [c.id, { level: 60, xp: 0, totalBattles: 100 + i * 37 }])), formation: ['barbarian', 'archer', 'giant', 'magic', 'healer'] });
  usePlayerStore.setState((st) => ({ resources: { ...st.resources, gold: 9_876_543 } }));
  // 区画・個体・研究・伝説・パトロール・遠征・なかま・まちがえた項目
  useTerritoryStore.setState({ open: REGIONS.map((r) => r.key), wins: Object.fromEntries(REGIONS.map((r) => [r.key, 3])), flags: REGIONS.map((r) => bossFlag(r.key)), settledBattleId: 'battle-1765700000000-abcdef' });
  useIndividualStore.setState({ list: Array.from({ length: 30 }, (_, i) => ({ n: i + 1, fam: FAMILY_CODES[i % 8], q: 'tough' as const, lv: 4 as const, region: REGIONS[i % 15].key, day: 3 })), next: 31, pending: null });
  useResearchStore.setState({ r: Object.fromEntries(REGIONS.map((r, i) => [r.key, [3, 90 + i, 90 + i, 3] as [number, number, number, number]])) });
  useLegendStore.setState({ stage: [3, 3, 3, 3, 3, 3], wins: [3, 3, 3, 3, 3, 3], deployed: 5, chk: [999, 999, 999, 999, 999, 999], chkDay: [99999, 99999, 99999, 99999, 99999, 99999] } as never);
  useReviewStore.setState({ misses: Array.from({ length: 50 }, (_, i) => ({ unitKey: PACK_UNITS[i % PACK_UNITS.length].key, skillId: unitSkillIds(PACK_UNITS[i % PACK_UNITS.length].key)[i % 5], n: 1 + (i % 9) })) });
  for (let w = 0; w < 8; w++) {
    const weekStart = new Date(Date.UTC(2026, 9, 5) + w * 7 * 86400000).toISOString().slice(0, 10);   // 月曜はじまり 8週
    useExpeditionStore.getState().settle({ battleId: `exp-big-${w}`, weekStart, stars: 3, perfect: 9, send: false });
    useExpeditionStore.getState().claim(weekStart);
  }
  for (let i = 0; i < 400; i++) useCollectionStore.getState().pull(() => (i * 0.6180339) % 1);
  const big = exportBundle(1_797_344_383_061);
  const raw = measureBundle(big);
  const packed = await packBundle(big);
  const bigBytes = packedBytes(packed);
  console.log(`    圧縮の前 ${raw.total} バイト → 送る形 ${bigBytes} バイト（めやす ${SAVE_BUNDLE_TARGET_BYTES}。サーバは 128KB まで）`);
  for (const [id, sz] of Object.entries(raw.byStore).sort((a, b) => b[1] - a[1]).slice(0, 5)) console.log(`      ${id.padEnd(11)} ${sz}`);
  check(raw.total <= SAVE_BUNDLE_RAW_BYTES, `いちばん 大きい 想定で 圧縮の前も めやす以下（${raw.total} ≦ ${SAVE_BUNDLE_RAW_BYTES}）`);
  check(bigBytes <= SAVE_BUNDLE_TARGET_BYTES, `いちばん 大きい 想定で 送る形（圧縮の あと）が めやす以下（${bigBytes} ≦ ${SAVE_BUNDLE_TARGET_BYTES}）`);
  check(bigBytes < 131072, 'サーバの 上限（128KB）に 十分 おさまる');
  const back = await unpackBundle(packed);
  check(!!back && JSON.stringify(back) === JSON.stringify(big), '圧縮 → ほどく：まったく 同じ');
  packedBytesMax = bigBytes;
  // もどす
  for (const id of STORE_IDS) (STORES[id].getState() as { reset?: () => void }).reset?.();
  importBundle(JSON.parse(keep));
}

// ── [9] ──
console.log('[9] かけらの入口');
{
  const perfect: Record<string, number> = {};
  for (const sk of unitSkillIds('fraction')) perfect[`fraction/${sk}`] = 3;
  setServerShards(null);
  check(unitShards('fraction', perfect) === MAX_SHARDS && unitShards('fraction', perfect) === localShards('fraction', perfect), 'おためし：端末の数え方');
  setServerShards({ fraction: 3, decimal: 5 });
  check(unitShards('fraction', perfect) === 3, '名乗っているとき：サーバの かけら（端末で たくさん といても 3）');
  check(familyShards('magic', perfect) === 4, `系統は 平均（(3+5)/2＝${familyShards('magic', perfect)}）`);
  setServerShards({ fraction: 99 });
  check(unitShards('fraction') === MAX_SHARDS && unitShards('area') === 0, '8より多くは ならない・無い単元は 0');
  setServerShards(null);
}

// ── [10] ──
console.log('[10] 記録の形');
{
  const fracSkill = unitSkillIds('fraction')[0];
  const log = buildPortalLog({ unitKey: 'fraction', skillId: fracSkill, perfect: false, label: '分数の しくみ', missType: '分母と分子', missAnswer: '3/4', ts: 1000 })!;
  check(CATWARS_APP_ID === 'catwars', 'app_id は catwars（単元アプリの app_id では送らない）');
  check(!!log && log.skillId === fracSkill && log.moduleId === 'fraction', 'skill_id は 単元アプリのまま・module_id は 町');
  check(!!log.label?.startsWith(CATWARS_LABEL_PREFIX) && /\[bunsuu4\]/.test(log.label ?? ''), `label：${log.label}`);
  check(log.correct === false && log.mistakes === 1 && log.missType === '分母と分子' && log.missAnswer === '3/4', '正誤・最初のまちがいの型と答え');
  check(!('detail' in log), 'detail は 付けない（sync_events が 本番テストと まちがえるため）');
  const ok = buildPortalLog({ unitKey: 'fraction', skillId: fracSkill, perfect: true, ts: 1001 })!;
  check(ok.missType === undefined && ok.mistakes === 0, '正解の行に まちがいの型は 付けない');
  check(PORTAL_SEND_ENABLED === true, 'CW-5b から 送る（PORTAL_SEND_ENABLED＝true）');
  check(buildPortalLog({ unitKey: 'fraction', skillId: 'no-such-skill', perfect: true, ts: 2 }) === null, 'カタログ catwars に無い skill_id は 送らない');
  // 戦闘で出す項目は ぜんぶ カタログ catwars に ある・module_id は カタログの町
  const cat = CATALOGS.catwars;
  const inCatalog = new Set(cat.modules.flatMap((m) => m.skills.map((x) => x.skill_id)));
  let all = 0, missing = 0, moved = 0;
  for (const u of PACK_UNITS) for (const sk of unitSkillIds(u.key)) {
    all++;
    if (!inCatalog.has(sk)) { missing++; continue; }
    const town = catalogTownOf(sk)!;
    if (!cat.modules.find((m) => m.module_id === town)?.skills.some((x) => x.skill_id === sk)) missing++;
    if (town !== u.key) moved++;
  }
  check(missing === 0, `戦闘で出す項目 ${all} は ぜんぶ カタログ catwars に ある（無い ${missing}）`);
  console.log(`    戦闘の単元と カタログの町が ちがう項目（共有の項目）：${moved}`);
  check(sendAnswerToPortal({ unitKey: 'fraction', skillId: fracSkill, perfect: true, ts: 1 }) === null, 'つないでいない・おためしは のこしも しない');
}

// ── [11] ──
console.log('[11] 鍵 catwars');
{
  check(CATWARS_MODE_KEY === 'catwars', 'CAT-WARS 専用の鍵 catwars');
  check(lockMessage({}) === '先生が まだ ひらいていないよ' && lockMessage(null) === '先生が まだ ひらいていないよ', 'はじめは閉じている（サーバが まだ catwars を返さない・読めていない）');
  check(lockMessage({ adventure: true }) !== null, 'SANMON の ぼうけんが 開いていても 閉じている（鍵が ちがう）');
  check(lockMessage({ catwars: true }) === null && lockMessage({ catwars: true, adventure: false }) === null, '先生が開けると 出撃できる（ぼうけんが 閉じていても）');
  const sh = { enabled: true, active: true, start: '08:00', end: '15:30', modes: ['catwars' as const] };
  check(/15:30から あそべるよ/.test(lockMessage({ catwars: false, _school_hours: { ...sh, base: { catwars: true } } }) ?? ''), '平日モード：じゅぎょうの じかん（15:30から）');
  check(lockMessage({ catwars: false, _school_hours: { ...sh, base: { catwars: false } } }) === '先生が まだ ひらいていないよ', '平日モードでも 先生が まだなら「先生が まだ」');
  check(lockMessage({ catwars: false, _student_lock: true } as SanmonModes) === STUDENT_LOCK_MESSAGE, '番号ごとの停止');
}

// ── [12] ──
console.log('[12] とちゅうで閉じる');
{
  check(closedWhilePlayingMessage({ catwars: true }) === null, '開いているあいだは つづける');
  const sh = { enabled: true, active: true, start: '08:00', end: '15:30', modes: ['catwars' as const], base: { catwars: true } };
  const m1 = closedWhilePlayingMessage({ catwars: false, _school_hours: sh }) ?? '';
  check(/じゅぎょうの じかんに なったよ/.test(m1) && /15:30から/.test(m1), `平日モードの時間に なった：「${m1}」`);
  const m2 = closedWhilePlayingMessage({ catwars: false }) ?? '';
  check(/とじたよ/.test(m2) && /また こんど/.test(m2), `先生が閉じた：「${m2}」`);
  check(closedWhilePlayingMessage({ catwars: false, _student_lock: true } as SanmonModes) === STUDENT_LOCK_MESSAGE, '番号ごとの停止は「せんせいと おはなししてね」');
  check(![m1, m2].some((x) => /だめ|ダメ|なまけ|ざんねん/.test(x)), '責める ことばが ない');
  // CatWars.tsx が とちゅうの画面で これを見て ホームに もどすこと（コードの形を見る）
  const src = readFileSync(join(process.cwd(), 'catwars/components/CatWars.tsx'), 'utf8');
  check(/playingLock\(portalModes, playKey\)/.test(src) && /'battle'\]\.includes\(view\)/.test(src) && /setView\('home'\)/.test(src), 'CatWars.tsx：戦闘・出撃の準備の とちゅうで閉じたら ホームへ');
}

// ── [13] ──
console.log('[13] 記録の送信');
{
  // にせの サーバ（sync_events）：kit の flushEvents を そのまま使い、fetch だけ 差しかえる
  const server = { reject: true, rows: new Map<string, unknown>(), calls: 0 };
  const g = globalThis as unknown as { fetch: unknown };
  const realFetch = g.fetch;
  g.fetch = async (_url: string, init: { body: string }) => {
    server.calls++;
    const body = JSON.parse(init.body) as { p_app_id: string; p_events: { event_id: string }[] };
    if (server.reject) return { ok: false, status: 400, text: async () => '未登録の app_id です' };
    let n = 0;
    for (const e of body.p_events) if (!server.rows.has(e.event_id)) { server.rows.set(e.event_id, { ...e, app: body.p_app_id }); n++; }
    return { ok: true, status: 200, text: async () => String(n) };
  };
  memLocal.setItem('lak_student_v1', JSON.stringify({ studentId: 'stu-1', joinCode: 'ABC', number: 3 }));
  let student: string | null = 'stu-1';
  const timers: (() => void)[] = [];
  const delays: number[] = [];
  let aclock = 5_000_000;
  const PUSH = { appId: 'catwars', supabaseUrl: 'http://fake.invalid', supabaseKey: 'x' };
  const sync = createAnswerSync({
    configured: () => true,
    studentId: () => student,
    flush: (logs: LogLike[]) => flushEvents(PUSH, logs),
    setTimer: (fn, ms) => { timers.push(fn); delays.push(ms); return timers.length; },
    clearTimer: () => { /* noop */ },
    now: () => aclock,
  });
  /** いま ならんでいる タイマーを 1回ずつ 動かす（失敗で 新しく ならんだ やりなおしは 動かさない） */
  const runTimers = async () => { const batch = timers.splice(0); for (const f of batch) { f(); await new Promise((r) => setTimeout(r, 0)); } await new Promise((r) => setTimeout(r, 0)); };
  const sk = unitSkillIds('fraction');
  const mk = (i: number) => buildPortalLog({ unitKey: 'fraction', skillId: sk[i % sk.length], perfect: i % 4 !== 0, ts: 10_000 + i })!;

  // おためし：のこさない・送らない
  student = null;
  check(sync.queue(mk(0)) === false && readOutbox().length === 0 && timers.length === 0, 'おためし（名乗っていない）は のこさない・送らない');
  student = 'stu-1';
  // 1問ごとには 通信しない：3問 解いても 待ちは1つ
  for (let i = 1; i <= 3; i++) sync.queue(mk(i));
  check(timers.length === 1 && server.calls === 0, `1問ごとには 送らない（${ANSWER_WAIT_MS / 1000}秒 まとめて）`);
  check(delays[0] >= ANSWER_WAIT_MS * 0.8 && delays[0] <= ANSWER_WAIT_MS * 1.2, `待ちは 15秒 ±20% の ばらつきつき（${delays[0]}ms）`);
  // ことわられる（apps に catwars が まだ無い サーバ）
  aclock += delays[0];
  await runTimers();
  check(server.calls === 1 && server.rows.size === 0, 'サーバに ことわられた（SQL を流す前）');
  check(readOutbox().length === 3 && getSentMark('catwars') === 0, '送れなかった分は 端末に のこる・送れたところは 進まない');
  // 失敗したら 間を のばして 自動で やりなおす（すぐ 送りなおさない）：5秒 ±25% のあと
  check(timers.length === 1 && delays.length === 2 && delays[1] >= 3750 && delays[1] <= 6250, `失敗したら 自動で やりなおす（5秒 ±25% あと＝${delays[1]}ms）・すぐ 送りなおさない`);
  check(server.calls === 1, '失敗の直後に 同じものを 送りなおさない（通信 1回のまま）');
  // 失敗中に 解いても 15秒では 送らない（のばした間を まもる）
  sync.queue(mk(4));
  check(delays.length === 2 || delays[delays.length - 1] >= 3750, '失敗中は 記録が ふえても のばした間より 早くは 送らない');
  // 失敗中の「すぐ送る」（タブを かくしたとき）も 5秒に 1回まで
  check(await sync.flushNow() === false && server.calls === 1, '失敗中の「すぐ送る」は 5秒に 1回まで（5秒いないは 送らない）');
  // つながった：やりなおしの時刻に なったら 送れる
  server.reject = false;
  aclock += 10_000;
  await runTimers();
  check(server.rows.size === 4, `あとで 送りなおせた（${server.rows.size}件）`);
  check([...server.rows.values()].every((r) => (r as { app: string }).app === 'catwars' && !('detail' in (r as object))), 'app_id catwars・detail なし');
  const callsBefore = server.calls;
  // 二重に送らない：もう一度 送っても 何も送らない（kit の 送れたところ）
  aclock += 10_000;
  await sync.flushNow();
  check(server.calls === callsBefore && server.rows.size === 4, '送れた分は もう送らない');
  // 同時に 2回 頼んでも 1回ずつ
  sync.queue(mk(5));
  aclock += 10_000;
  await Promise.all([sync.flushNow(), sync.flushNow()]);
  check(server.rows.size === 5 && server.calls === callsBefore + 1, `同時に頼んでも 二重に送らない（${server.calls - callsBefore}回）`);
  // 番号を変えた：前の子の記録は 次の子として送らない
  student = 'stu-2';
  sync.queue(mk(6));
  aclock += 10_000;
  await sync.flushNow();
  const last = [...server.rows.values()].pop() as { ts: number };
  check(server.rows.size === 6 && last.ts === 10_006, 'ちがう番号の子の記録は まざらない');
  // 直近500件まで
  for (let i = 0; i < OUTBOX_MAX + 20; i++) sync.queue(mk(100 + i));
  check(readOutbox().length === OUTBOX_MAX, `端末に のこすのは 直近 ${OUTBOX_MAX}件`);
  timers.length = 0;
  memLocal.removeItem(SAVE_KEYS.outbox);
  g.fetch = realFetch;
}

// ── [14] ──
console.log('[14] セーブを サーバに');
{
  const kv = new MemStorage();
  let remote: Record<string, unknown> | null = null;
  let saves = 0;
  let clock = 1_000_000;
  let student: string | null = 'stu-1';
  // 2台の端末（同じ子）：それぞれの セーブを もつ
  const mkDevice = (state: { stores: Record<string, unknown> }, kvx: MemStorage) => createSaveSync({
    configured: () => true,
    studentId: () => student,
    load: async () => ({ ok: true, data: remote }),
    save: async (_id, data) => { saves++; remote = JSON.parse(JSON.stringify(data)); return true; },
    exportBundle: (now) => ({ v: 1, savedAt: now, stores: JSON.parse(JSON.stringify(state.stores)) }),
    importBundle: (raw) => { state.stores = JSON.parse(JSON.stringify((raw as { stores: Record<string, unknown> }).stores)); return true; },
    store: () => kvx,
    now: () => clock,
  });
  const devA = { stores: { player: { gold: 100 } } as Record<string, unknown> };
  const devB = { stores: {} as Record<string, unknown> };
  const kvB = new MemStorage();
  const A = mkDevice(devA, kv);
  const B = mkDevice(devB, kvB);
  student = null;
  check(await A.pushSave() === false && saves === 0 && await A.pullSaveIfNewer() === false, 'おためし・体験版は 送らない・取りこまない');
  student = 'stu-1';
  check(await A.pushSave() === true && saves === 1, 'A：送った');
  check(Number(kv.getItem(SAVED_AT_KEY)) === clock, 'A：送った時刻を 覚える（catwars_portal_saved_at）');
  check(await A.pushSave() === false && saves === 1, 'A：中身が変わっていなければ 送らない');
  // 端末を変えて名乗った（B は はじめて）→ A の つづき
  clock += 1000;
  check(await B.pullSaveIfNewer() === true && JSON.stringify(devB.stores) === JSON.stringify(devA.stores), 'B：名乗ったら A の つづきを 取りこむ');
  check(await B.pushSave() === false, 'B：取りこんだ中身は 送りかえさない');
  // B で遊んで 送る → A が タブに もどると B の方が新しい
  devB.stores = { player: { gold: 300 } };
  clock += 1000;
  await B.pushSave();
  check(await A.pullSaveIfNewer() === true && (devA.stores.player as { gold: number }).gold === 300, '新しい方が勝つ：A は B の つづきを 取りこむ');
  check(await A.pullSaveIfNewer() === false, '同じ セーブは もう取りこまない');
  // A で遊んで 送る（最後に送った方が勝つ）→ B は 古いので 取りこむ
  devA.stores = { player: { gold: 350 } };
  clock += 40_000;   // 成功のあと 30秒（±20%）は あける
  await A.pushSave();
  devB.stores = { player: { gold: 999 } };   // B は 送るまえ（まだ サーバに とどいていない分）
  check(await B.pullSaveIfNewer() === true && (devB.stores.player as { gold: number }).gold === 350, '2台で同時：最後に送った方（A）が勝つ。B の 送っていない分は なくなる');
  // サーバの方が古い（時刻）なら 取りこまない
  kv.setItem(SAVED_AT_KEY, String(clock + 99999));
  check(await A.pullSaveIfNewer() === false, 'この端末の方が新しければ 取りこまない');
  // 知らない版・こわれたもの
  remote = { v: 99, savedAt: clock + 999999, stores: {} };
  check(await A.pullSaveIfNewer() === false, '知らない版は 取りこまない');
  remote = { v: 2, game: '!!こわれた!!', ver: 1, at: clock + 999999 };
  check(await A.pullSaveIfNewer() === false, 'こわれた 圧縮（ほどけない）は 取りこまない・落ちない');
  remote = { v: 2, game: Buffer.from('これは gzip では ない').toString('base64'), ver: 1, at: clock + 999999 };
  check(await A.pullSaveIfNewer() === false, 'gzip ではない 中身も 取りこまない・落ちない');
  remote = null;
  check(await B.pullSaveIfNewer() === false, 'サーバに まだ無い（はじめて）なら 何もしない');

  // 圧縮（2026-12-15）：送る形は { v:2, game, ver, at }・古い形（v1＝いままで）も 取りこめる・表の 形は かわらない（jsonb の オブジェクト）
  {
    let server: Record<string, unknown> | null = null;
    let c = 5_000_000;
    let sid: string | null = 'stu-z';
    const st = { stores: { player: { resources: { gold: 777 } }, study: { perfect: { 'div1/est-round': 5 } } } as Record<string, unknown> };
    const kvz = new MemStorage();
    const Z = createSaveSync({
      configured: () => true, studentId: () => sid,
      load: async () => ({ ok: true, data: server }),
      save: async (_i, data) => { server = JSON.parse(JSON.stringify(data)); return true; },
      exportBundle: (now) => ({ v: 1, savedAt: now, stores: JSON.parse(JSON.stringify(st.stores)) }),
      importBundle: (raw) => { st.stores = JSON.parse(JSON.stringify((raw as { stores: Record<string, unknown> }).stores)); return true; },
      store: () => kvz, now: () => c,
    });
    check(await Z.pushSave() === true && !!server && (server as Record<string, unknown>).v === 2 && typeof (server as Record<string, unknown>).game === 'string' && !('stores' in (server as object)), '送る形は 圧縮（v:2・game・ver・at。stores は そのまま 見えない）');
    const pj = server as unknown as { ver: number; at: number };
    check(pj.ver === 1 && pj.at === c, '版（ver）と 時刻（at）は 外に 見える');
    // 別の 端末が その圧縮を 取りこむ
    const stB = { stores: {} as Record<string, unknown> };
    const kvb = new MemStorage();
    const ZB = createSaveSync({
      configured: () => true, studentId: () => sid, load: async () => ({ ok: true, data: server }), save: async () => true,
      exportBundle: (now) => ({ v: 1, savedAt: now, stores: JSON.parse(JSON.stringify(stB.stores)) }),
      importBundle: (raw) => { stB.stores = JSON.parse(JSON.stringify((raw as { stores: Record<string, unknown> }).stores)); return true; },
      store: () => kvb, now: () => c + 1000,
    });
    check(await ZB.pullSaveIfNewer() === true && JSON.stringify(stB.stores) === JSON.stringify(st.stores), '圧縮した セーブを 別の 端末が 取りこめる（中身は 同じ）');
    // 古い形（いままでの 端末が 送った v1）も 取りこめる
    server = { v: 1, savedAt: c + 50_000, stores: { player: { resources: { gold: 1 } } } };
    check(await ZB.pullSaveIfNewer() === true && (stB.stores.player as { resources: { gold: number } }).resources.gold === 1, '古い形（v1）も 取りこめる');
    // 圧縮の無い 端末（CompressionStream なし）：古い形で 送る・新しい形は ほどけないので 取りこまない
    const g = globalThis as unknown as { CompressionStream?: unknown; DecompressionStream?: unknown };
    const cs = g.CompressionStream, ds = g.DecompressionStream;
    g.CompressionStream = undefined; g.DecompressionStream = undefined;
    c += 100_000; st.stores = { player: { resources: { gold: 2 } } };
    check(await Z.pushSave() === true && (server as Record<string, unknown>).v === 1 && !!(server as Record<string, unknown>).stores, '圧縮が 使えない 端末は 古い形で 送る');
    const packedFromOther = await (async () => { g.CompressionStream = cs; const r = await packBundle({ v: 1, savedAt: c + 999_999, stores: { player: { resources: { gold: 3 } } } }); g.CompressionStream = undefined; return r; })();
    server = packedFromOther;
    check(await ZB.pullSaveIfNewer() === false, '圧縮が 使えない 端末は 新しい形を 取りこまない（古い セーブで 上書きも しない）');
    g.CompressionStream = cs; g.DecompressionStream = ds;
    // 名乗っていない：通信 0 件
    sid = null; let net = 0;
    const Zn = createSaveSync({ configured: () => true, studentId: () => sid, load: async () => { net++; return { ok: true as const, data: null }; }, save: async () => { net++; return true; }, exportBundle: (now) => ({ v: 1, savedAt: now, stores: {} }), importBundle: () => true, store: () => new MemStorage(), now: () => c });
    await Zn.pushSave(); await Zn.pullSaveIfNewer();
    check(net === 0, '名乗っていない（おためし・体験・デモ）：送らない・読まない（0 件）');
  }
  check(bundleBytes > 0 && bundleBytes <= SAVE_BUNDLE_RAW_BYTES && packedBytesNow > 0 && packedBytesNow <= SAVE_BUNDLE_TARGET_BYTES, `大きさ：4週間で 圧縮の前 ${bundleBytes}・送る形 ${packedBytesNow} バイト（めやす ${SAVE_BUNDLE_RAW_BYTES}・${SAVE_BUNDLE_TARGET_BYTES} バイト以下＝遠征こみ・15単元。サーバは 128KB まで）`);
  check(packedBytesMax > 0 && packedBytesMax <= SAVE_BUNDLE_TARGET_BYTES, `いちばん 大きい 想定でも 送る形 ${packedBytesMax} バイト（めやす ${SAVE_BUNDLE_TARGET_BYTES}）`);

  // 送りなおしを へらす（2026-11-16）：最後に送った／取りこんだ中身の目印を 端末に のこす
  const kvC = new MemStorage();
  const devC = { stores: { player: { gold: 10 } } as Record<string, unknown> };
  remote = null; saves = 0; student = 'stu-1';
  check(await mkDevice(devC, kvC).pushSave() === true && saves === 1, 'C：送った');
  check(!!kvC.getItem(SAVE_KEYS.sentHash), `目印を 端末に のこす（${SAVE_KEYS.sentHash}）`);
  clock += 1000;
  check(await mkDevice(devC, kvC).pushSave() === false && saves === 1, 'アプリを 読みなおしても（メモリが空でも）同じ中身なら 送らない');
  devC.stores = { player: { gold: 11 } };
  check(await mkDevice(devC, kvC).pushSave() === true && saves === 2, '中身が変わったら 送る');
  // 別の端末 D で サーバのセーブを取りこむ → 読みなおしても 送りかえさない
  const kvD = new MemStorage();
  const devD = { stores: {} as Record<string, unknown> };
  clock += 1000;
  check(await mkDevice(devD, kvD).pullSaveIfNewer() === true, 'D：取りこんだ');
  check(await mkDevice(devD, kvD).pushSave() === false && saves === 2, 'D：取りこんだ直後（読みなおしたあと）に 同じ中身を 送りかえさない');
  check(saveHash({ a: 1 }) === saveHash({ a: 1 }) && saveHash({ a: 1 }) !== saveHash({ a: 2 }), '目印：同じ中身は 同じ・ちがえば ちがう');
  check(isProfileKey(SAVE_KEYS.sentHash), '目印も 学級／おためし の入れかえの対象');

  // 本物の ストア：取りこんで 読みなおした（persist から もどした）あとも 目印が かわらない
  {
    const kvR = new MemStorage();
    remote = exportBundle(clock + 5000) as unknown as Record<string, unknown>;
    saves = 0;
    const real = createSaveSync({
      configured: () => true, studentId: () => 'stu-1',
      load: async () => ({ ok: true, data: remote }),
      save: async () => { saves++; return true; },
      exportBundle, importBundle, store: () => kvR, now: () => clock,
    });
    check(await real.pullSaveIfNewer() === true, '本物のストア：取りこんだ');
    for (const id of STORE_IDS) if (id !== 'collection') await (STORES[id].persist as unknown as { rehydrate: () => Promise<void> }).rehydrate();
    check(await real.pushSave() === false && saves === 0, '本物のストア：読みなおしても 送りかえさない');
  }
}

// ── [15] ──
console.log('[15] 戦闘の結果は 決まった瞬間に1回だけ');
{
  const ch = CAMPAIGN[0];
  useCampaignStore.getState().reset();
  usePlayerStore.getState().addResources(0);
  const gold0 = usePlayerStore.getState().resources.gold;
  const reload = async () => { await useCampaignStore.persist.rehydrate(); await usePlayerStore.persist.rehydrate(); };
  // 勝った → 戦闘の おわり（BattleScene の useEffect）で 入れる。ボタンは押さずに 読みなおす
  check(settleBattle({ battleId: 'b1', chapterId: ch.id, tier: 'normal', win: true, gold: 300, stars: 2 }) === true, '勝ち：決まった瞬間に入れた');
  await reload();
  check(usePlayerStore.getState().resources.gold === gold0 + 300, `ボタンを押さずに 読みなおしても 💠 が のこる（${gold0} → ${usePlayerStore.getState().resources.gold}）`);
  check(useCampaignStore.getState().clearedChapters.includes(ch.id) && useCampaignStore.getState().starsFor(ch.id, 'normal') === 2, '章クリア・★ も のこる');
  // StrictMode の2回実行・ボタン（handleEndBattle も settle を呼ぶ）・連打
  for (let i = 0; i < 3; i++) settleBattle({ battleId: 'b1', chapterId: ch.id, tier: 'normal', win: true, gold: 300, stars: 3 });
  check(usePlayerStore.getState().resources.gold === gold0 + 300 && useCampaignStore.getState().starsFor(ch.id, 'normal') === 2, '同じ戦闘は 二重に入らない（2回実行・ボタン・連打）');
  // 負け：連敗の数（サポートモードの判定）も 決まった瞬間に のこる
  settleBattle({ battleId: 'b2', chapterId: ch.id, tier: 'hard', win: false, gold: 0 });
  settleBattle({ battleId: 'b2', chapterId: ch.id, tier: 'hard', win: false, gold: 0 });
  settleBattle({ battleId: 'b3', chapterId: ch.id, tier: 'hard', win: false, gold: 999 });
  await reload();
  check(useCampaignStore.getState().lossStreak[`${ch.id}:hard`] === 2, `負け：連敗の数が のこる・二重に数えない（${useCampaignStore.getState().lossStreak[`${ch.id}:hard`]}）`);
  check(usePlayerStore.getState().resources.gold === gold0 + 300, '負けは 💠 なし');
  check(useCampaignStore.getState().assistLevelFor(ch.id, 'hard') === assistLevelForLosses(2), 'サポートモードの判定は のこった 連敗の数から');
  // 勝つと 連敗は 0 に
  settleBattle({ battleId: 'b4', chapterId: ch.id, tier: 'hard', win: true, gold: 50, stars: 1 });
  check(useCampaignStore.getState().lossStreak[`${ch.id}:hard`] === 0 && useCampaignStore.getState().isTierCleared(ch.id, 'hard'), '勝つと 連敗 0・その段クリア');
  check(settleBattle({ battleId: '', chapterId: ch.id, tier: 'normal', win: true, gold: 1 }) === false, 'id の無い戦闘は 入れない');
  // ソース：結果画面のボタンは 閉じるだけ（💠 を足すのは settleBattle だけ）
  const cw = readFileSync(join(process.cwd(), 'catwars/components/CatWars.tsx'), 'utf8');
  const bs = readFileSync(join(process.cwd(), 'catwars/components/game/BattleScene.tsx'), 'utf8');
  check(!/addResources\(/.test(cw) && !/recordResult\(/.test(cw), 'CatWars.tsx は 💠・章の記録を 直接 入れない（settleBattle だけ）');
  check(/onSettle\?\.\(win/.test(bs), 'BattleScene は 勝ち負けが決まった useEffect で onSettle を呼ぶ');
}

// ── [16] ──
console.log('[16] SOLO/DUO は 出さない');
{
  const idx = readFileSync(join(process.cwd(), 'index.tsx'), 'utf8');
  const gate = readFileSync(join(process.cwd(), 'catwars/portal/PortalGate.tsx'), 'utf8');
  check(!/<JoinGate\b/.test(idx) && /<PortalGate\s*\/>/.test(idx), 'index.tsx は JoinGate を じかに 出さない（PortalGate を通す）');
  check(/<JoinGate config=\{PORTAL\} chip=\{false\} playMode=\{false\}[^>]*\/>/.test(gate), 'JoinGate の playMode={false}（kit 0.37.0）：名乗った子にも SOLO/DUO を出さない・右下の入口なし');
  check(/forceSolo\(\)/.test(gate), '前に DUO を選んでいた端末は SOLO に もどす');
  check(!/PlayModeGate/.test(idx) && !/<PlayModeGate/.test(gate), 'PlayModeGate を どこにも 出さない');
}

// ── [18] ──
console.log('[18] デモモード（0000・0）');
{
  // 入る：学級コードが入っていたら消す・デモのセーブに入れかえて 読みなおす
  const kv = new MemStorage();
  ensureProfile('class', kv);
  kv.setItem(SAVE_KEYS.player, 'CLASS-PLAYER');
  let reloads = 0;
  let cleared = 0;
  enterDemoWith(kv, () => { reloads++; }, () => true, () => { cleared++; });
  check(kv.getItem(DEMO_KEY) === '1' && activeProfile(kv) === 'demo', '入る：しるしを付けて デモの側へ');
  check(cleared === 1 && reloads === 1, '入る：名乗りを消して（記録が送られないように）読みなおす');
  check(kv.getItem(SAVE_KEYS.player) === null && !!kv.getItem(stashKey('class')), '学級のセーブは しまってある（デモには 見えない）');
  kv.setItem(SAVE_KEYS.player, 'DEMO-PLAYER');
  // 出る：おためしの側へ（デモのセーブは しまう）
  exitDemoWith(kv, () => { reloads++; }, () => false);
  check(kv.getItem(DEMO_KEY) === null && activeProfile(kv) === 'trial' && reloads === 2, '出る：しるしを消して おためしの側へ・読みなおす');
  check(kv.getItem(SAVE_KEYS.player) === null && !!kv.getItem(stashKey('demo')) && !!kv.getItem(stashKey('class')), 'セーブは3つ（学級・おためし・デモ）に分かれて まざらない');
  kv.setItem(SAVE_KEYS.player, 'TRIAL-PLAYER');
  enterDemoWith(kv, () => {}, () => false, () => { cleared++; });
  check(kv.getItem(SAVE_KEYS.player) === 'DEMO-PLAYER' && cleared === 1, 'もう一度 入ると デモの続き（名乗っていなければ 消さない）');
  ensureProfile('class', kv);
  check(kv.getItem(SAVE_KEYS.player) === 'CLASS-PLAYER', '学級に もどると 学級のセーブ（デモで さわっていない）');
  check(profileFor(false, true) === 'demo' && profileFor(true, true) === 'class' && profileFor(false, false) === 'trial', 'profileFor：名乗っていれば 学級・デモは 名乗っていないときだけ');
  // 体験のタブ × デモの端末
  const kv2 = new MemStorage();
  ensureProfile('trial', kv2);
  enterDemoWith(kv2, () => {}, () => false, () => {});
  check(trialOnDemoDeviceFor(true, kv2) === true && trialOnDemoDeviceFor(false, kv2) === false, '体験のタブ：デモの端末では あそばせない（デモのセーブを守る）');

  // 関門：デモは名乗らないので スタミナを使わない・モードの鍵を見ない（先生が閉じていても）
  const f = fakeServer({ common: 0, modes: { catwars: false } });
  const g = createSortieGate({ ...f.deps, studentId: () => null });
  const r = await g.startBattle({ formation: ['magic'], status: null, modes: { catwars: false, _student_lock: true } as SanmonModes });
  check(r.ok === true && r.spent === false && f.calls.length === 0, '関門：スタミナを使わず 通す・サーバに 聞かない（鍵・平日モード・番号ごとの停止を見ない）');

  // 送らない：名乗っていない（デモ）ときは 記録を作らない・セーブを送らない
  memLocal.removeItem('lak_student_v1');
  memLocal.setItem(DEMO_KEY, '1');
  memLocal.setItem(ACTIVE_KEY, 'demo');
  check(isDemo() === true, 'デモ中（しるし＋ふつうのタブ）');
  // デモに入ると 名乗りは消える（enterDemo が clearStudent）→ 記録・セーブを送る相手が いない
  check(getStudent() === null, 'デモ中は 名乗っていない（getStudent が null）');
  const sent: string[] = [];
  const as = createAnswerSync({
    configured: () => true,
    studentId: () => getStudent()?.studentId ?? null,
    flush: async () => { sent.push('flush'); return { ok: true }; },
    store: () => memLocal,
    setTimer: (fn) => { fn(); return 1; },
    clearTimer: () => { /* noop */ },
  });
  as.queue(buildPortalLog({ unitKey: 'fraction', skillId: unitSkillIds('fraction')[0], perfect: true, ts: 1 })!);
  await as.flushNow();
  const ss = createSaveSync({
    configured: () => true,
    studentId: () => getStudent()?.studentId ?? null,
    load: async () => { sent.push('load'); return { ok: true, data: null }; },
    save: async () => { sent.push('save'); return true; },
    exportBundle, importBundle, store: () => memLocal,
  });
  await ss.pushSave();
  await ss.pullSaveIfNewer();
  check(sent.length === 0, `記録も セーブも サーバに 送らない・読まない（${sent.length} 回）`);

  // 中身：全部の章と3つの段・かけら 8・💠9999・Lv20（デモのセーブにだけ）
  check(CAMPAIGN.every((c) => useCampaignStore.getState().isUnlocked(c.id) && useCampaignStore.getState().isTierUnlocked(c.id, 'extreme')), '全部の章と 3つの段（げきむず まで）を えらべる');
  memLocal.removeItem(DEMO_KEY);
  const last = CAMPAIGN[CAMPAIGN.length - 1].id;
  check(!useCampaignStore.getState().isTierUnlocked(last, 'extreme'), 'デモでなければ 今までどおり（最後の章の げきむず は 閉じている）');
  memLocal.setItem(DEMO_KEY, '1');
  check(applyDemoShards() === true, 'デモ：かけらを入れる');
  check(PACK_UNITS.every((u) => unitShards(u.key) === MAX_SHARDS), 'かけら：全単元 8（名乗らないので サーバの かけらの かわりに）');
  check(familyShards('magic') === MAX_SHARDS, '系統の かけらも 8（スキルが ぜんぶ 開いて見える）');
  memLocal.removeItem(DEMO_SEEDED_KEY);
  usePlayerStore.setState((st) => ({ resources: { ...st.resources, gold: 120 } }));
  useArmyStore.setState((st) => ({ army: Object.fromEntries(Object.keys(st.army).map((k) => [k, { level: 3, xp: 5, totalBattles: 0 }])) }));
  check(seedDemoOnce(memLocal) === true, 'はじめて入ったとき：中身を入れる');
  check(usePlayerStore.getState().resources.gold === DEMO_CREDITS, `💠 ${DEMO_CREDITS}`);
  check(CHARACTERS.every((c) => useArmyStore.getState().army[c.id]?.level === DEMO_LEVEL), `ネコは 全系統 Lv${DEMO_LEVEL}`);
  usePlayerStore.setState((st) => ({ resources: { ...st.resources, gold: 50 } }));
  check(seedDemoOnce(memLocal) === false && usePlayerStore.getState().resources.gold === 50, '2回目からは 入れない（デモで使った分は そのまま）');
  memLocal.setItem(ACTIVE_KEY, 'trial');
  memLocal.removeItem(DEMO_SEEDED_KEY);
  check(seedDemoOnce(memLocal) === false, 'デモの側でなければ（学級・おためし）入れない');
  memLocal.removeItem(DEMO_KEY);
  check(isDemo() === false && profileFor(false) === 'trial', 'しるしを消せば ふつう');
  check(applyDemoShards() === false, 'デモでなければ かけらを入れない');
  setShards0(null);
  check(!shardsFromServer(), 'かけらは 端末の数え方に もどる');
  memLocal.setItem(ACTIVE_KEY, 'class');

  // 画面のつなぎ（ソースを見る）
  const gate = readFileSync(join(process.cwd(), 'catwars/portal/PortalGate.tsx'), 'utf8');
  const card = readFileSync(join(process.cwd(), 'catwars/portal/PortalCard.tsx'), 'utf8');
  const idx = readFileSync(join(process.cwd(), 'index.tsx'), 'utf8');
  const up = readFileSync(join(process.cwd(), 'catwars/portal/usePortal.ts'), 'utf8');
  check(/if \(!applyDemoShards\(\)\) setServerShards\(null\)/.test(up) && /seedDemoOnce\(\);/.test(up), '名乗っていないとき：デモなら かけら 8（refreshPortal）・はじめに中身を入れる（usePortalLifecycle）');
  check(/const playLock = playingLock/.test(readFileSync(join(process.cwd(), 'catwars/components/CatWars.tsx'), 'utf8')) && /usePortalStore\.getState\(\)\.student \? closedWhilePlayingMessage/.test(up), 'とちゅうで閉じる・出撃の🔒 は 名乗っている子だけ（デモは 鍵を見ない）');
  check(/allowWithout=\{isDemo\}/.test(gate) && /onDemo=\{enterDemo\}/.test(gate), '「ログイン必須」でも デモは入れる（JoinGate の allowWithout={isDemo}・onDemo）');
  check(/JoinSettingsRow config=\{PORTAL\} onDemo=\{enterDemo\}/.test(card) && /exitDemo/.test(card), 'ホーム：0000・0 で デモに入る・「デモを おわる」');
  check(/isDemo\(\) && (?:!showIntro && )?\(/.test(idx) && /data-testid="demo-badge"/.test(idx) && />\s*DEMO\s*</.test(idx), '画面の左上に DEMO');
}

// ── [19] 出題の範囲（2026-12-09）──
console.log('[19] 出題の範囲');
{
  const allKeys = PACK_UNITS.map((u) => u.key);
  const [u0, u1] = PACK_UNITS.filter((u) => !SANMON_UNITS.find((s) => s.key === u.key)?.alwaysOpen);
  // 純粋な関数
  check(openUnitKeys({}) === null && openUnitKeys({ closedApps: null, trialApps: null }) === null, '読めない・つないでいない → 制限しない（null）');
  const closed1 = openUnitKeys({ closedApps: new Set([u0.appId]) })!;
  check(!closed1.includes(u0.key) && closed1.length === allKeys.length - PACK_UNITS.filter((u) => u.appId === u0.appId).length, `閉じている単元アプリの 単元は 出さない（${u0.name}）`);
  check(openUnitKeys({ closedApps: new Set() })!.length === allKeys.length, '何も閉じていなければ 全部');
  // 2026-12-23 学級で 起きた：大きい数・折れ線グラフ・角の アプリが SOL で 閉じていて、区画を まだ ひらいていない子が どの章にも 出撃できなかった
  {
    const always = SANMON_UNITS.filter((u) => u.alwaysOpen).map((u) => u.key);
    const real = openUnitKeys({ closedApps: new Set(['teamcard', 'ookiikazu', 'oresen', 'kakudo', 'timss4']) })!;
    check(always.length === 3 && always.every((k) => real.includes(k)) && real.length === allKeys.length, 'alwaysOpen の 3単元は SOL で 閉じていても 出る');
    const none = openUnitKeys({ closedApps: new Set(PACK_UNITS.map((u) => u.appId)) })!;
    check(none.slice().sort().join() === always.slice().sort().join(), 'ぜんぶ 閉じても 3単元は のこる（ほかは 閉じる）');
    const fresh = gateFromStatus({ stamina: 0, earnedToday: 0, apps: {} } as unknown as SanmonStatus);
    const view = chapterRegionView({ open: real, down: false }, fresh, { open: [] }, []);
    check(view.open.slice().sort().join() === always.slice().sort().join(), 'はじめての子（ひらいた区画 0）でも 第1章に 出せる 単元が ある');
  }
  const t1 = openUnitKeys({ trialApps: [u1.appId] })!;
  check(t1.length >= 1 && t1.every((k) => PACK_UNITS.find((u) => u.key === k)!.appId === u1.appId), `体験版：体験に出している アプリの 単元だけ（${u1.name}）`);
  check(openUnitKeys({ trialApps: [] })!.length === 0, '体験に出している アプリが 無ければ 0');
  check(narrowToScope([u0.key, u1.key], null).join() === [u0.key, u1.key].join(), 'null なら えらんだとおり');
  check(narrowToScope([u0.key, u1.key], [u1.key]).join() === u1.key, 'えらんだ単元から 閉じた単元を ぬく');
  check(narrowToScope([u0.key], [u1.key]).join() === u1.key, 'えらんだ単元が ぜんぶ 閉じていたら 開いている単元 ぜんぶ');
  check(narrowToScope([u0.key], []).length === 0, '1つも 開いていなければ 空');

  // 読みこみ
  const calls: string[] = [];
  const mk = (o: Partial<ScopeDeps> = {}): ScopeDeps => ({
    configured: () => true, isDemo: () => false, studentId: () => 'stu-1',
    fetchClosed: async (id) => { calls.push(`closed:${id}`); return { closed: new Set([u0.appId]), retryInMs: 0 }; },
    fetchTrial: async () => { calls.push('trial'); return [u1.appId]; },
    ...o,
  });
  const named = (await loadUnitScope(mk())).open;
  check(!!named && !named.includes(u0.key) && calls.join() === 'closed:stu-1', '名乗っている子：閉じているアプリ（my_closed_apps）を 読む');
  calls.length = 0;
  const trial = (await loadUnitScope(mk({ studentId: () => null }))).open;
  check(!!trial && trial.every((k) => PACK_UNITS.find((u) => u.key === k)!.appId === u1.appId) && calls.join() === 'trial', '体験版・おためし：体験に出す アプリ（trial_apps）を 読む');
  calls.length = 0;
  const all = (r: UnitScope) => r.open === null && !r.unavailable;
  check(all(await loadUnitScope(mk({ isDemo: () => true }))) && calls.length === 0, 'デモ：いまのまま 全部（読まない）');
  check(all(await loadUnitScope(mk({ configured: () => false }))) && calls.length === 0, 'つないでいないビルド：全部（読まない）');
  // 読めないときは閉じる（2026-12-10）：名乗っている子は 止める（全部には しない）
  const down = await loadUnitScope(mk({ fetchClosed: async () => ({ closed: null, retryInMs: 7000 }) }));
  check(down.unavailable === true && down.open !== null && down.open.length === 0 && down.retryInMs === 7000, '名乗っている子が 読めない（きょうの覚えも 無い）：閉じる・何も 出さない・やりなおしの間を 返す');
  const thrown = await loadUnitScope(mk({ fetchClosed: async () => { throw new Error('x'); } }));
  check(thrown.unavailable === true && thrown.open!.length === 0 && thrown.retryInMs > 0, '例外でも 閉じる側（全部には しない）');
  check(SCOPE_UNAVAILABLE_MESSAGE === 'つうしんが うまく いかないよ。すこし まってね' && SCOPE_UNAVAILABLE_MESSAGE === UNAVAILABLE_MESSAGE, '読めないときの文は kit と おなじ');
  // おためし・体験版は いままでどおり（kit の 体験の一覧の 覚えに したがう。読めなくて 覚えも 無ければ 制限しない）
  check(all(await loadUnitScope(mk({ studentId: () => null, fetchTrial: async () => null }))), '体験・おためし：一覧が 読めなくて 覚えも 無ければ いままでどおり（制限しない）');
  check(all(await loadUnitScope(mk({ studentId: () => null, fetchTrial: async () => { throw new Error('x'); } }))), '体験・おためし：例外でも いままでどおり');

  // 関門：1つも開いていなければ スタミナを使わずに 止める
  const f = fakeServer({ common: 50 });
  const sc = (open: string[] | null, unavailable = false): (() => Promise<UnitScope>) => async () => ({ open, unavailable, retryInMs: 0 });
  const gz = createSortieGate({ ...f.deps, unitScope: sc([]) });
  const rz = await gz.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(rz.ok === false && rz.kind === 'scope' && rz.message === NO_UNITS_MESSAGE && NO_UNITS_MESSAGE === 'せんせいが たんげんを ひらくまで まってね', `1つも 開いていない → 出撃できない：「${rz.ok === false ? rz.message : ''}」`);
  check(f.calls.length === 0 && f.st.common === 50, 'スタミナは へらない・サーバに 聞かない');
  const gzt = createSortieGate({ ...f.deps, studentId: () => null, unitScope: sc([]) });
  const rzt = await gzt.startBattle({ formation: ['magic'], status: null, modes: null });
  check(rzt.ok === false && rzt.kind === 'scope', '体験版・おためしでも 1つも 無ければ 止める');
  const gc = createSortieGate({ ...f.deps, unitScope: sc([]) });
  const rc = await gc.startBattle({ formation: ['magic'], status: status(50), modes: { catwars: false } });
  check(rc.ok === false && rc.kind === 'mode', '閉じている鍵の 文は 先に 出す（名乗っている子）');
  const go = createSortieGate({ ...f.deps, unitScope: sc([u1.key]) });
  const ro = await go.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(ro.ok === true && ro.spent === true && ro.units?.join() === u1.key, '開いている単元が あれば 通る・結果に 範囲（units）が 入る');
  const gn = createSortieGate({ ...f.deps, unitScope: sc(null) });
  const rn = await gn.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(rn.ok === true && rn.units === null, '制限なし（null。デモ・つないでいない・体験で 一覧が 無い）は 通る');
  // 読めなくて 閉じる：スタミナを 使う前に 止める
  const f2 = fakeServer({ common: 50 });
  const gu = createSortieGate({ ...f2.deps, unitScope: sc([], true) });
  const ru = await gu.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(ru.ok === false && ru.kind === 'unavailable' && ru.message === SCOPE_UNAVAILABLE_MESSAGE, `名乗っている子で 読めない → 出撃できない：「${ru.ok === false ? ru.message : ''}」`);
  check(f2.calls.length === 0 && f2.st.common === 50, '読めないとき：スタミナは へらない・サーバに 聞かない');
  const guc = createSortieGate({ ...f2.deps, unitScope: sc([], true) });
  const ruc = await guc.startBattle({ formation: ['magic'], status: status(50), modes: { catwars: false } });
  check(ruc.ok === false && ruc.kind === 'mode', '読めなくても 先生が 閉じた鍵の 文が 分かっていれば それを 先に 出す');
  const gut = createSortieGate({ ...f2.deps, studentId: () => null, unitScope: sc(null, true) });
  const rut = await gut.startBattle({ formation: ['magic'], status: null, modes: null });
  check(rut.ok === true, 'おためし・体験は unavailable が 来ない（来ても 名乗っていなければ 止めない）');
  // モードが 読めなくて 閉じている（kit の _unavailable）：文は kit の「つうしんが…」
  const gm = createSortieGate({ ...f2.deps, unitScope: sc(null) });
  const rm = await gm.startBattle({ formation: ['magic'], status: status(50), modes: unavailableModes() });
  check(rm.ok === false && rm.kind === 'mode' && rm.message === MODES_UNAVAILABLE_MESSAGE, `モードが 読めなくて 閉じている → 出撃できない：「${rm.ok === false ? rm.message : ''}」`);
  check(closedWhilePlayingMessage(unavailableModes()) === MODES_UNAVAILABLE_MESSAGE, '遊んでいる とちゅうで 読めなくなって 閉じたときの 文も「つうしんが…」（先生が 閉じたのでは ない）');
  const g0 = createSortieGate({ ...f.deps });
  const r0 = await g0.startBattle({ formation: ['magic'], status: status(50), modes: OPEN });
  check(r0.ok === true && r0.units === null, '範囲を つながない関門は 今までどおり');

  // 画面のつなぎ（ソースを見る）
  const cw = readFileSync(join(process.cwd(), 'catwars/components/CatWars.tsx'), 'utf8');
  const pb = readFileSync(join(process.cwd(), 'catwars/components/game/ProblemCards.tsx'), 'utf8');
  const up = readFileSync(join(process.cwd(), 'catwars/portal/usePortal.ts'), 'utf8');
  check((cw.match(/void beginScope\(\)/g) ?? []).length === 14, '範囲は 出撃・遠征・なかまの基地・対戦・くんれんじょう・区画の 戦い・区画から くんれんじょう・研究所から 戦い・パトロール・つぎに やること（パトロール・月の ちず）・くんれんじょうの はじめに 1回だけ 読む（14か所。月の ちずの 画面は ひらいたとき 自分で 1回）');
  check(/narrowToScope\(cur, r\.units\)/.test(cw), '関門が 通ったら その範囲で しぼる');
  check(/unitScope: \(\) => ensureScope\(\)/.test(up), '関門は 読んである範囲を 使う（出撃のたびに 通信しない）');
  check(!/fetchClosedApps|fetchTrialApps/.test(pb), '問題カードは 通信しない（問題ごとに 読まない）');
}

void memLocal;
console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
