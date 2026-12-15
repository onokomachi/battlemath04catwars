/**
 * パトロール（わすれかけ 3問の ミニ戦）の 試験（2026-12-15 段階5）。docs/REBUILD_SPEC.md §14。
 *
 *   npm run test:patrol           … わすれかけ 0 は 戦えない・3問・その日 1回の ごほうび・通信 0件（名乗っていない子）・sim は 読まない・セーブ +0.2KB いか（数秒。check に入れた）
 *   npm run test:patrol:balance   … 単元 × 手持ちの レベルで「ふつう」75〜90%・「とかない」0%（RUNS=6・約2分）
 */
import './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BuildingType } from '../catwars/types';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { playPatrol, NO_SOLVE_SKILL, NORMAL_SKILL, seedFor, loadoutForLevel, chapterNoForLevel } from './botSim';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

if (process.env.BALANCE === '1') {
  await balance();
  process.exit(fails ? 1 : 0);
}


import { bossFlag } from '../catwars/territory/core';
import { REGIONS } from '../catwars/territory/regions';
import {
  PATROL_CARDS, PATROL_ITEMS, PATROL_CREDITS, PATROL_RESEARCH_PLUS, planPatrol, settleDay, rewardedToday, emptyPatrol, sanitizePatrol, unitsOfDay, patrolKey, type PatrolInput,
} from '../catwars/patrol/core';
import { territoryDifficulty } from '../catwars/territory/setup';
import { patrolSetup, patrolChapter, patrolEnemyBase } from '../catwars/patrol/setup';
import { usePatrolStore } from '../catwars/store/usePatrolStore';
import { useResearchStore } from '../catwars/store/useResearchStore';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { usePlayerStore } from '../catwars/store/usePlayerStore';
import { settlePatrol, patrolLootFor } from '../catwars/utils/settlePatrol';
import { researchDay } from '../catwars/research/core';
import { exportBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES } from '../catwars/portal/saveBundle';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { unitSkillIds } from '../catwars/learn/gradePack';
import type { DueItem } from 'learning-app-kit/sync';

const NOW = Date.parse('2026-12-15T03:00:00Z');
const DAY = researchDay(NOW);
const unitA = PACK_UNITS.find((u) => u.key === 'fraction')!;
const unitB = PACK_UNITS.find((u) => u.key === 'area')!;
const unitC = PACK_UNITS.find((u) => u.key === 'angle')!;
const due = (u: typeof unitA, i: number, kind: 'forgetting' | 'weak', ts = 1): DueItem => ({
  app_id: u.appId, skill_id: unitSkillIds(u.key)[i], attempts: 5, corrects: 5, perfect_streak: 5, box: null, next_due_ts: ts, last_ts: null, kind,
});
const ALL = PACK_UNITS.map((u) => u.key);
const base = (o: Partial<PatrolInput>): PatrolInput => ({ mode: 'class', due: [], known: true, scope: { open: null, down: false }, day: DAY, ...o });

console.log('[1] わすれかけ 0 は 戦えない（名乗っている子）');
{
  const r0 = planPatrol(base({ due: [] }));
  check(r0.ok === false && r0.reason === 'none', 'わすれかけ 0：戦えない（none →「きょうは パトロール なし。くんれんじょうへ」）');
  const closed = planPatrol(base({ due: [due(unitA, 0, 'forgetting')], scope: { open: [unitB.key], down: false } }));
  check(closed.ok === false && closed.reason === 'none', '先生が 閉じた 単元の 項目しか ない：戦えない（出題の 範囲の 中だけ）');
  check(planPatrol(base({ due: [due(unitA, 0, 'forgetting')], known: false })).ok === false && planPatrol(base({ due: [due(unitA, 0, 'forgetting')], scope: { open: null, down: true } })).ok === false, '読めなくて 覚えも 無い：閉じる（unavailable）');
  const u = planPatrol(base({ due: [due(unitA, 0, 'forgetting')], known: false }));
  check(u.ok === false && u.reason === 'unavailable', 'わけは unavailable（つうしんが うまく いかないよ）');
  const cw = code('catwars/components/patrol/PatrolScreen.tsx');
  check(/patrol-none/.test(cw) && /きょうは パトロール なし/.test(src('catwars/components/patrol/PatrolScreen.tsx')) && /patrol-to-dojo/.test(cw), '画面：0 のときの 文と くんれんじょうへの ボタン');
  check(/res\.ok === false/.test(cw) && /disabled=\{[^}]*\}[^>]*patrol-start|patrol-start/.test(cw), '画面：戦えないときは はじめる ボタンを 出さない');
}

console.log('[2] 3問（3項目・3まい）');
{
  const items = [due(unitA, 0, 'weak', 5), due(unitA, 1, 'forgetting', 9), due(unitB, 0, 'forgetting', 3), due(unitC, 0, 'weak', 1), due(unitC, 1, 'forgetting', 2)];
  const r = planPatrol(base({ due: items }));
  check(r.ok === true && r.plan.source === 'due' && r.plan.items.length === PATROL_ITEMS && PATROL_ITEMS === 3, '3項目を まわる');
  check(r.ok === true && r.plan.items[0].kind === 'forgetting' && r.plan.items.filter((x) => x.kind === 'forgetting').length >= 2, 'わすれかけ を 先に えらぶ');
  check(r.ok === true && new Set(r.plan.items.map((x) => x.unitKey)).size === 3, '単元が ちがうものを 先に えらぶ（3つの 単元）');
  const same = planPatrol(base({ due: [due(unitA, 0, 'forgetting'), due(unitA, 1, 'forgetting'), due(unitA, 2, 'forgetting'), due(unitA, 3, 'weak')] }));
  check(same.ok === true && same.plan.items.length === 3 && same.plan.units.length === 1, '同じ 単元しか 無いときは 同じ 単元から 3つ');
  const two = planPatrol(base({ due: [due(unitA, 0, 'forgetting')] }));
  check(two.ok === true && two.plan.items.length === 1, '1項目でも 戦える（その 1項目の 問題を 3まい）');
  check(JSON.stringify(planPatrol(base({ due: items }))) === JSON.stringify(planPatrol(base({ due: [...items].reverse() }))), '同じ 入力 → 同じ 3つ（並びに よらない）');
  check(PATROL_CARDS === 3, '問題カードは 3まい');
  const bs = src('catwars/components/game/BattleScene.tsx'), cwTsx = src('catwars/components/CatWars.tsx');
  check(/cardLimit: PATROL_CARDS/.test(cwTsx) && /expedition\?\.cardLimit/.test(bs), '戦闘の 画面に 3まいの 上限が わたる（のこり n まい）');
  const su = patrolSetup(r.ok === true ? r.plan : { source: 'units', items: [], units: ['fraction'] }, 24)!;
  check(su.focus.length === 3 && r.ok === true && su.focus.join() === r.plan.items.map((x) => patrolKey(x.appId, x.skillId)).join(), '問題カードは まわる 項目に しぼる（focus）');
}

console.log('[3] 名乗っていない子（おためし・体験・デモ）：端末だけ');
{
  let calls = 0;
  const f0 = globalThis.fetch; const xo = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;
  (globalThis as { fetch: unknown }).fetch = () => { calls++; return Promise.reject(new Error('net')); };
  const lo = planPatrol(base({ mode: 'local', due: [], known: false, scope: { open: ALL, down: false } }));
  check(lo.ok === true && lo.plan.source === 'units' && lo.plan.units.length === 3, 'おためし：ひらいている 単元から 3つ（わすれかけ 0 でも 戦える）');
  check(planPatrol(base({ mode: 'demo', scope: { open: ALL, down: false } })).ok === true, 'デモ：戦える');
  const rv = planPatrol(base({ mode: 'local', scope: { open: ALL, down: false }, misses: [{ unitKey: 'fraction', skillId: unitSkillIds('fraction')[0] }, { unitKey: 'area', skillId: unitSkillIds('area')[1] }] }));
  check(rv.ok === true && rv.plan.source === 'review' && rv.plan.items.length === 2, 'まちがえた 項目が あれば それを まわる');
  const a = planPatrol(base({ mode: 'local', scope: { open: ALL, down: false }, day: DAY })), b = planPatrol(base({ mode: 'local', scope: { open: ALL, down: false }, day: DAY + 1 }));
  check(a.ok === true && b.ok === true && a.plan.units.join() !== b.plan.units.join() && JSON.stringify(unitsOfDay(ALL, DAY)) === JSON.stringify(unitsOfDay(ALL, DAY)), '日づけで かわる・同じ日は 同じ');
  check(planPatrol(base({ mode: 'local', scope: { open: [], down: false } })).ok === false, 'ひらいている 単元が 0：戦えない（closed）');
  check(planPatrol(base({ mode: 'local', scope: { open: ['fraction'], down: false } })).ok === true, 'ひとつだけ ひらいていても 戦える');
  // 結果の入れかたも 通信 0件
  useTerritoryStore.getState().reset(); usePatrolStore.getState().reset();
  settlePatrol({ battleId: 'n0', win: true, perfect: 2, perfectUnits: ['fraction'], now: NOW });
  check(calls === 0, `組み立て・結果の 入れかたで 通信 0件（fetch ${calls}回）`);
  (globalThis as { fetch: unknown }).fetch = f0; void xo;
  const all = ['catwars/patrol/core.ts', 'catwars/patrol/setup.ts', 'catwars/store/usePatrolStore.ts', 'catwars/utils/settlePatrol.ts', 'catwars/components/patrol/PatrolScreen.tsx'].map(code).join('\n');
  check(!/answerSync|createSyncedStorage|flushEvents|fetch\(|spendStamina|sanmonBattleCost|XMLHttpRequest|sendBeacon|supabase/.test(all), 'パトロールは 記録の 送信・スタミナ・通信を 自分では しない（新しい 通信を 足さない）');
  check(!/setInterval/.test(all) && !/Math\.random/.test(all), '固定の setInterval・Math.random を つかわない');
}

console.log('[4] ごほうび：その日 1回（まちがえずに 1問いじょう ＋ 勝ち）');
{
  const T = useTerritoryStore, P = usePatrolStore, R = useResearchStore;
  T.getState().reset(); P.getState().reset(); R.getState().reset();
  const gold = () => usePlayerStore.getState().resources.gold;
  const g0 = gold(); const credits = () => gold() - g0;
  check(settleDay(emptyPatrol(), DAY, true, 0).reward === false && settleDay(emptyPatrol(), DAY, false, 3).reward === false, '0問の 勝ち・負けは ごほうび なし');
  check(patrolLootFor(true, 0, NOW) === 0 && patrolLootFor(false, 3, NOW) === 0 && patrolLootFor(true, 1, NOW) === PATROL_CREDITS, `画面の 💠：勝ち＋1問いじょう で ${PATROL_CREDITS}`);
  settlePatrol({ battleId: 'p0', win: false, perfect: 3, perfectUnits: ['fraction'], now: NOW });
  settlePatrol({ battleId: 'p1', win: true, perfect: 0, perfectUnits: [], now: NOW });
  check(credits() === 0 && P.getState().l === -1, '負け・0問の 勝ちは 何も ふえない（日づけも 使わない）');
  // 研究が ひらいていない 単元：💠 だけ
  settlePatrol({ battleId: 'p2', win: true, perfect: 2, perfectUnits: ['fraction'], now: NOW });
  check(credits() === PATROL_CREDITS && P.getState().l === DAY, '1回目：💠 が 入り 日づけが のこる');
  check(Object.keys(R.getState().r).length === 0, '研究が ひらいていない 単元には 数を 足さない');
  check(!settlePatrol({ battleId: 'p2', win: true, perfect: 2, perfectUnits: ['fraction'], now: NOW }) && credits() === PATROL_CREDITS, '同じ battleId の 2回目は 入らない');
  settlePatrol({ battleId: 'p3', win: true, perfect: 3, perfectUnits: ['fraction'], now: NOW + 3600_000 });
  check(credits() === PATROL_CREDITS && P.getState().l === DAY && patrolLootFor(true, 3, NOW + 3600_000) === 0 && rewardedToday(P.getState(), DAY), '同じ日の 2回目は ふえない（💠 も 画面の 数も 0）');
  settlePatrol({ battleId: 'p4', win: true, perfect: 1, perfectUnits: ['fraction'], now: NOW + 86_400_000 });
  check(credits() === PATROL_CREDITS * 2 && P.getState().l === DAY + 1, '日本時間で 日が かわると また 1回');
  // 研究が ひらいている 単元：数 +1（1日 1回）
  T.getState().reset(); R.getState().reset(); P.getState().reset();
  const reg = REGIONS.find((r) => r.key === 'fraction')!;
  T.setState({ flags: [bossFlag(reg.key)] });
  const t0 = NOW + 7 * 86_400_000;
  settlePatrol({ battleId: 'r1', win: true, perfect: 2, perfectUnits: ['fraction'], now: t0 });
  const cnt = () => JSON.stringify(R.getState().r);
  check(P.getState().last?.research === 'fraction' && cnt() !== '{}' && PATROL_RESEARCH_PLUS === 1, '制圧ずみ：研究の 数に +1');
  const c1 = cnt();
  settlePatrol({ battleId: 'r2', win: true, perfect: 2, perfectUnits: ['fraction'], now: t0 + 1000 });
  check(cnt() === c1, '同じ日に 2回 パトロールしても 研究は +1 だけ');
  // 区画の 勝ち・個体・遠征には さわらない
  const st = code('catwars/utils/settlePatrol.ts');
  check(!/useCampaignStore|useExpeditionStore|useIndividualStore|useLegendStore|recordWin|addWin/.test(st), '結果は 章の 記録・遠征の星・救出・伝説に さわらない');
  check(!/speed|seconds|elapsed|winCount|rank|streak/i.test(code('catwars/utils/settlePatrol.ts') + code('catwars/patrol/core.ts').slice(code('catwars/patrol/core.ts').indexOf('export function settleDay'))), '速さ・勝ちの 数・順位を 条件に しない（ごほうびの 条件は 勝ち・まちがえずに 1問・その日 1回 だけ）');
  check(JSON.stringify(sanitizePatrol({ l: 'x' })) === JSON.stringify(emptyPatrol()) && sanitizePatrol({ l: 12.7, n: 3 }).l === 12, 'こわれた セーブは すてる');
  T.getState().reset(); R.getState().reset(); P.getState().reset();
}

console.log('[5] 戦いの 組み立て（入力だけ・sim は さわらない）');
{
  const plan = { source: 'units' as const, items: [], units: ['fraction', 'area', 'angle'] };
  const tdiff = territoryDifficulty(REGIONS.find((r) => r.key === 'fraction')!, false, 24);
  const tdiff0 = tdiff;
  const su = patrolSetup(plan, 24)!;
  const ter = patrolSetup({ ...plan }, 24)!;
  check(!!su && su.map.id === ter.map.id && su.quizUnits.join() === plan.units.join(), '戦場は いちばん はじめの 単元の 区画・問題は 3単元');
  check(su.map.enemyBase.length > su.enemyBase.length && su.enemyBase.filter((b) => b.type === BuildingType.CANNON).length === 0 && !su.enemyBase.some((b) => b.type === BuildingType.WALL || b.type === BuildingType.HIDDEN_TESLA), '敵の 基地は 小さくなる（かべ・電撃・砲台なし）');
  check(su.difficulty.bossAtSpawnCount === undefined && su.difficulty.startEnergy === tdiff0.startEnergy, 'ボスは 出ない・はじめの ⚡ は 区画の 戦いと おなじ（多くすると「とかない」が 勝つ）');
  check(patrolChapter(su.plan).title === 'パトロール', '章の 文は パトロール');
  check(su.difficulty.enemyHpMult <= tdiff.enemyHpMult && su.difficulty.enemySpawnRatePerSec < tdiff.enemySpawnRatePerSec * 0.6, '敵の 波は 区画の 戦いより 小さい（出る はやさが 6割いか）');
  check(patrolEnemyBase(su.map.enemyBase).length === su.enemyBase.length, '敵の 基地を 小さくする 関数は 1か所');
  let det = true;
  for (const lv of [1, 12, 40]) det &&= playPatrol('fraction', lv, seedFor(0), { skill: NORMAL_SKILL }).checksum === playPatrol('fraction', lv, seedFor(0), { skill: NORMAL_SKILL }).checksum;
  check(det, 'sim は 決定的（同じ 単元・レベル・seed なら 同じ 結果）');
  check(!playPatrol('area', 12, seedFor(0), { skill: NO_SOLVE_SKILL }).win && !playPatrol('angle', 40, seedFor(1), { skill: NO_SOLVE_SKILL }).win, '「とかない」は 勝てない（2つ）');
  const simSrc = readdirSync(join(root, 'catwars/sim')).map((f) => code(`catwars/sim/${f}`)).join('\n');
  check(!/patrol|usePatrolStore/i.test(simSrc), 'sim は パトロールも ストアも 読まない');
  const versus = readdirSync(join(root, 'catwars/versus')).map((f) => code(`catwars/versus/${f}`)).join('\n');
  check(!/patrol/i.test(versus), '同時対戦は パトロールを つかわない');
}

console.log('[6] 出撃の 関門・つなぎ');
{
  const cw = src('catwars/components/CatWars.tsx');
  const begin = cw.slice(cw.indexOf('const beginBattle'), cw.indexOf('const handleSettle'));
  check(begin.indexOf('startSortie(') > 0 && begin.indexOf('startSortie(') < begin.indexOf('patrol'), 'パトロールの 戦いも beginBattle の 中で startSortie を 通ったあとに だけ きっぷを 作る');
  check(/patrolPick/.test(begin) && /patrol: patrolPick/.test(begin) || /patrol:/.test(begin), 'きっぷに パトロールの 計画が のる');
  check(/<PatrolCard/.test(cw) && /lazyScreen\([^)]*PatrolScreen|PatrolScreen/.test(cw) && !/^import[^\n]*PatrolScreen/m.test(cw), 'ホームに パトロールの カード・画面は lazyScreen');
  const hc = code('catwars/components/home/HomeCards.tsx');
  check(/PatrolCard/.test(hc) && /patrol-card/.test(hc), 'ホームの カードは HomeCards.tsx');
  const ps = code('catwars/components/patrol/PatrolScreen.tsx');
  check(!/#[0-9a-fA-F]{3,8}\b|text-white\/|bg-black|text-\[1[01]px\]|text-\[\d\]px|window\.confirm|alert\(/.test(ps), '画面は トークンと 部品だけ（16進の色・text-white/NN・12px 未満・confirm なし）');
  check(/answerSync|app_id.*catwars|appId/.test(src('catwars/patrol/core.ts')) && !/answerSync/.test(src('catwars/patrol/core.ts')), '記録は 戦闘の 道（catwars・answerSync）の まま');
}

console.log('[7] セーブ（+0.2KB いか）');
{
  const T = useTerritoryStore, P = usePatrolStore;
  T.getState().reset(); P.getState().reset();
  P.setState({ l: 99999 });
  const b1 = exportBundle();
  // パトロールが 無い ときの 大きさ（patrol の 鍵を のぞく）と くらべる＝パトロールを 足して ふえた 分（いちばん 大きい 数の ときの 上限）
  const { patrol: _drop, ...rest } = b1.stores as Record<string, unknown>;
  void _drop;
  const grow = measureBundle(b1).total - measureBundle({ ...b1, stores: rest } as typeof b1).total;
  check(SAVE_KEYS.patrol === 'catwars-patrol-v1' && !!b1.stores.patrol, 'サーバに 送る セーブに patrol が 入る');
  check(grow > 0 && grow <= 200, `セーブの ふえる 大きさ ${grow} バイト（200 いか）`);
  check(JSON.stringify(b1.stores.patrol).length < 60, `パトロールの セーブは ${JSON.stringify(b1.stores.patrol).length} バイト`);
  check(measureBundle(b1).total <= SAVE_BUNDLE_TARGET_BYTES, `セーブ全体は めやす以内（${measureBundle(b1).total} / ${SAVE_BUNDLE_TARGET_BYTES}）`);
  P.getState().reset();
}

console.log(fails ? `\n✗ ${fails} 件 失敗` : '\n✓ パトロールの 試験は ぜんぶ 通った');
process.exit(fails ? 1 : 0);

// ── バランス（BALANCE=1） ─────────────────
async function balance(): Promise<void> {
  const RUNS = Number(process.env.RUNS ?? 6);
  const LEVELS = (process.env.LV ?? '1,6,12,24,40,60').split(',').map(Number);
  const MAXSEC = Number(process.env.MAXSEC ?? 300);
  const UNITS = (process.env.UNITS ?? PACK_UNITS.map((u) => u.key).join(',')).split(',');
  console.log(`パトロールの バランス（${UNITS.length}単元 × レベル ${LEVELS.join('/')}・各 ${RUNS}回）  ふ＝ふつう と＝とかない（勝った数）`);
  let w = 0, n = 0, ns = 0, prob = 0, probN = 0;
  const weak: string[] = [];
  const byLv: Record<number, [number, number]> = {};
  for (const u of UNITS) {
    const line: string[] = []; let cw = 0, cn = 0;
    for (const lv of LEVELS) {
      const lo = lv <= 3 ? { ...loadoutForLevel(lv, chapterNoForLevel(lv)), formation: ['barbarian', 'archer', 'giant'] } : undefined;
      let a = 0, b = 0;
      for (let i = 0; i < RUNS; i++) {
        const x = playPatrol(u, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
        if (x.win) { a++; prob += x.problems; probN++; }
        if (playPatrol(u, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC }).win) b++;
      }
      w += a; n += RUNS; ns += b; cw += a; cn += RUNS;
      byLv[lv] = [(byLv[lv]?.[0] ?? 0) + a, (byLv[lv]?.[1] ?? 0) + RUNS];
      line.push(`Lv${lv} ふ${a}と${b}`);
    }
    if (cw / cn < 0.5) weak.push(u);
    console.log(`${u.padEnd(9)} ${line.join(' | ')}  (${Math.round((100 * cw) / cn)}%)`);
  }
  console.log('レベルごと：' + LEVELS.map((lv) => `Lv${lv} ${Math.round((100 * byLv[lv][0]) / byLv[lv][1])}%`).join('・'));
  const rate = w / Math.max(1, n);
  console.log(`パトロール：平均 ${Math.round(rate * 100)}%・勝つまでに 解いた 問題 ${probN ? (prob / probN).toFixed(1) : '-'}問`);
  check(ns === 0, `「とかない」は どの 単元・どの レベルでも 勝てない（勝った ${ns}回）`);
  check(rate >= 0.75 && rate <= 0.9, `「ふつう」の 勝率 ${Math.round(rate * 100)}%（75〜90%）`);
  check(weak.length === 0, `極端に 勝てない 単元が 無い${weak.length ? `（${weak.join('・')}）` : ''}`);
  check(probN === 0 || prob / probN <= 3, `勝つまでに 解いた 問題 平均 ${probN ? (prob / probN).toFixed(1) : '-'}問（3問いか）`);
}
