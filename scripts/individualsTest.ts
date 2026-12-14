/**
 * ネコの 個体と クセ（救出）の試験（2026-12-14 段階2）。docs/REBUILD_SPEC.md §11。
 *
 *   npm run test:individuals           … 抽選の確率（10万回で ±0.5%）・天井・30匹の上限・セーブの大きさ・sim に焼きこむ倍率・Lv4 でも 上限を こえない・
 *                                        クセなしは 入力が かわらない・名乗っていない子は 通信0件・つなぎ（ソース）（数十秒。npm run check に入れた）
 *   npm run test:individuals:balance   … 全枠に Lv4 の クセ：「とかない」0% が かわらない・「ふつう」が勝つまでに 解く問題が 2割より へらない（数分）
 */
import './lib/memStorage';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DetRNG } from '../catwars/sim/rng';
import { CHARACTERS } from '../catwars/data/characters';
import { REGIONS } from '../catwars/territory/regions';
import {
  QUIRKS, QUIRK_LV_RATE, QUIRK_LV_ORDER, QUIRK_PCT, QUIRK_PCT_CAP, quirkMult, drawQuirk, drawQuirkLv, quirkIndex, type QuirkId, type QuirkLv,
} from '../catwars/individuals/quirks';
import {
  RESCUE_PCT, RESCUE_PITY, INDIVIDUAL_CAP, FAMILY_CODES, REGION_CODES, emptyIndividuals, rescueChance, rescueChanceText, rollRescue, sanitizeIndividuals, toPersisted,
  releaseOne, releasePending, swapPending, pickIndividual, quirkPicksFor, sortIndividuals, seenKinds, seenCount, pickFamily, dayNumber,
  type Individual, type IndividualSave,
} from '../catwars/individuals/core';
import { applyIndividualsToConfig, applyQuirkToLine } from '../catwars/individuals/apply';
import { useIndividualStore } from '../catwars/store/useIndividualStore';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { settleTerritory } from '../catwars/utils/settleTerritory';
import { exportBundle, importBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES } from '../catwars/portal/saveBundle';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { buildSimConfig } from '../catwars/sim/setup';
import { territorySetup } from '../catwars/territory/setup';
import { playTerritory, NO_SOLVE_SKILL, NORMAL_SKILL, seedFor, loadoutForLevel, chapterNoForLevel } from './botSim';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const rngOf = (seed: number) => { const r = new DetRNG(seed); return () => r.next(); };

if (process.env.BALANCE === '1') {
  await balance();
  process.exit(fails ? 1 : 0);
}

// ── [1] クセの 表 ─────────────────
console.log('[1] クセの 表');
{
  check(QUIRKS.length === 6 && new Set(QUIRKS.map((q) => q.id)).size === 6, 'クセは 6しゅるい');
  check(QUIRKS.map((q) => q.name).join('/') === 'かたい毛/するどい爪/はやあし/れんだ/ボスキラー/ガードやぶり', '先生が 決めた 6つの 名前');
  check(QUIRK_PCT.join() === '0,5,10,15,25', 'Lv1/2/3/4 ＝ +5/+10/+15/+25%');
  check(QUIRK_LV_ORDER.reduce((a, lv) => a + QUIRK_LV_RATE[lv], 0) === 100 && QUIRK_LV_RATE[0] === 35 && QUIRK_LV_RATE[1] === 35 && QUIRK_LV_RATE[2] === 18 && QUIRK_LV_RATE[3] === 9 && QUIRK_LV_RATE[4] === 3, 'Lv の 確率は なし35・Lv1 35・Lv2 18・Lv3 9・Lv4 3（合計100）');
  check(Math.max(...QUIRK_PCT) === QUIRK_PCT_CAP && QUIRK_PCT_CAP === 25 && quirkMult(4) === 1.25 && quirkMult(99) === 1.25 && quirkMult(-3) === 1, '上限は +25%（Lv が 大きすぎても こえない）');
  check(RESCUE_PCT === 30 && RESCUE_PITY === 5 && INDIVIDUAL_CAP === 30, '救出 30%・5回で 天井・30匹まで');
}

// ── [2] クセの 抽選（10万回） ─────────────────
console.log('[2] クセの 抽選（10万回）');
{
  const N = 100000;
  const r = rngOf(12345);
  const lvCount = [0, 0, 0, 0, 0];
  const qCount: Record<string, number> = {};
  let noneWithQuirk = 0, quirkWithoutLv = 0;
  for (let i = 0; i < N; i++) {
    const d = drawQuirk(r);
    lvCount[d.lv]++;
    if (d.lv === 0 && d.q) noneWithQuirk++;
    if (d.lv > 0 && !d.q) quirkWithoutLv++;
    if (d.q) qCount[d.q] = (qCount[d.q] ?? 0) + 1;
  }
  for (const lv of QUIRK_LV_ORDER) {
    const p = (lvCount[lv] / N) * 100;
    check(Math.abs(p - QUIRK_LV_RATE[lv]) <= 0.5, `${lv === 0 ? 'クセなし' : `Lv${lv}`}：${p.toFixed(2)}%（${QUIRK_LV_RATE[lv]}% ±0.5）`);
  }
  check(noneWithQuirk === 0 && quirkWithoutLv === 0, 'クセなし には しゅるいが 無く・Lv があれば しゅるいが ある');
  const withQ = N - lvCount[0];
  check(QUIRKS.every((q) => Math.abs(((qCount[q.id] ?? 0) / withQ) * 100 - 100 / 6) <= 0.8), `6しゅるいは 同じ確率（${QUIRKS.map((q) => (((qCount[q.id] ?? 0) / withQ) * 100).toFixed(1)).join('・')}%）`);
  check(drawQuirkLv(() => 0) === 0 && drawQuirkLv(() => 0.9999999) === 4 && drawQuirkLv(() => 0.35) === 1 && drawQuirkLv(() => 0.97) === 4 && drawQuirkLv(() => 0.969) === 3, 'しきいの 値（35／70／88／97）');
  const a = Array.from({ length: 20 }, () => JSON.stringify(drawQuirk(rngOf(7)))).join('|');
  check(new Set(a.split('|')).size === 1, '同じ seed なら 同じ クセ（再現できる）');
}

// ── [3] 救出の 抽選・天井 ─────────────────
console.log('[3] 救出の 抽選・天井（10万回）');
{
  // 天井に かからない ときの 1回の 確率は 30%
  let s: IndividualSave = emptyIndividuals();
  const r = rngOf(999);
  let free = 0, freeHit = 0, rolls = 0, hits = 0, maxMiss = 0, curMiss = 0;
  for (let i = 0; i < 100000; i++) {
    const wasSure = rescueChance(s).sure;
    const res = rollRescue(s, 'div1', r, 0);
    rolls++;
    if (!wasSure) { free++; if (res.outcome.kind === 'joined') freeHit++; }
    if (res.outcome.kind === 'joined') { hits++; curMiss = 0; } else if (res.outcome.kind === 'none') { curMiss++; maxMiss = Math.max(maxMiss, curMiss); }
    // 30匹に ならないように 毎回 すてる
    s = { ...res.save, list: [], picks: {} };
  }
  const p = (freeHit / free) * 100;
  check(Math.abs(p - RESCUE_PCT) <= 0.5, `天井に かからない ときの 救出は ${p.toFixed(2)}%（30% ±0.5）`);
  check(maxMiss === RESCUE_PITY - 1, `救出なしの つづきは さいだい ${maxMiss}回（4回で 次は かならず）`);
  check(hits / rolls > 0.3 && hits / rolls < 0.5, `天井ありの 全体の 救出率は ${((hits / rolls) * 100).toFixed(1)}%`);
  // 天井：ぜったいに 当たらない 乱数でも 5回目で かならず
  let t = emptyIndividuals();
  const never = () => 0.999999;
  const kinds: string[] = [];
  for (let i = 0; i < 5; i++) { const x = rollRescue(t, 'fraction', never, 3); kinds.push(x.outcome.kind); t = x.save; }
  check(kinds.join() === 'none,none,none,none,joined' && t.miss === 0 && t.list.length === 1, `当たらない 乱数でも 5回目で かならず（${kinds.join('→')}）`);
  check(rescueChanceText(rescueChance({ miss: 0, pending: null })) === '救出の チャンス 30％（あと 5回で かならず）', `画面の 文：${rescueChanceText(rescueChance({ miss: 0, pending: null }))}`);
  check(rescueChanceText(rescueChance({ miss: 3, pending: null })).includes('あと 2回で かならず') && rescueChanceText(rescueChance({ miss: 4, pending: null })).includes('かならず'), '画面の 文は あと何回かを 出す');
  // 区画に ゆかりの 系統から
  const rr = rngOf(5);
  const seenFam: Record<string, Set<string>> = {};
  for (let i = 0; i < 3000; i++) { const reg = REGIONS[i % 15]; (seenFam[reg.key] ??= new Set()).add(pickFamily(reg.key, rr)); }
  check(REGIONS.every((reg) => [...seenFam[reg.key]].every((f) => reg.kin.includes(f)) && seenFam[reg.key].size === reg.kin.length), '救出される 系統は その区画の ゆかりの 系統だけ（2〜3系統。ぜんぶ 出る）');
  check(REGIONS.every((reg) => reg.kin.length >= 2 && reg.kin.length <= 3 && new Set(reg.kin).size === reg.kin.length && reg.kin.every((f) => FAMILY_CODES.includes(f))), '区画ごとに 2〜3系統・ぜんぶ 実在の 系統');
  check(FAMILY_CODES.every((f) => REGIONS.some((reg) => reg.kin.includes(f))), '8系統 どれも どこかの 区画で 救出できる');
  // 記録（図鑑）
  let u = emptyIndividuals();
  const forced = () => 0;   // 当たり・先頭の 系統・クセ Lv0 → なし
  u = rollRescue(u, 'bignum', forced, 0).save;
  check(seenKinds(u) === 0 && u.list[0].q === null && u.list[0].lv === 0, 'クセなしは 記録に 数えない');
  const seq = [0.0, 0.0, 0.99, 0.0];   // 当たり・系統0・Lv4・クセ0（かたい毛）
  let k = 0;
  u = rollRescue(emptyIndividuals(), 'bignum', () => seq[k++ % seq.length], 0).save;
  check(u.list[0].q === 'tough' && u.list[0].lv === 4 && seenCount(u, 'tough', 4) === 1 && seenKinds(u) === 1, 'クセつきは 記録（しゅるい×Lv）に 数える');
}

// ── [4] 30匹の 上限・にがす・入れかえる ─────────────────
console.log('[4] 30匹の 上限・にがす・入れかえる');
{
  let s = emptyIndividuals();
  const r = rngOf(42);
  const outs: string[] = [];
  for (let i = 0; i < 40; i++) {
    const x = rollRescue({ ...s, miss: 4 }, 'ratio', r, 1);   // 天井で かならず
    outs.push(x.outcome.kind);
    s = x.save;
    if (s.pending) break;
  }
  check(s.list.length === INDIVIDUAL_CAP && !!s.pending && outs.filter((k) => k === 'joined').length === 30 && outs[30] === 'pending', `30匹で いっぱい → 31匹めは まよい中（pending）`);
  const blocked = rollRescue({ ...s, miss: 4 }, 'ratio', r, 1);
  check(blocked.outcome.kind === 'blocked' && blocked.save.list.length === 30 && blocked.save.pending === s.pending && rescueChance(s).blocked, 'まよい中が いるあいだは 救出が 起きない（次の子を うばわない）');
  check(new Set(s.list.map((i) => i.n)).size === 30 && !s.list.some((i) => i.n === s.pending!.n), '通し番号は かさならない');
  const rel = releasePending(s);
  check(rel.pending === null && rel.list.length === 30, 'まよい中の 子を にがす（ばつなし・30匹の まま）');
  const target = s.list[3];
  const sw = swapPending(pickIndividual(s, target.fam, target.n), target.n);
  check(sw.pending === null && sw.list.length === 30 && !sw.list.some((i) => i.n === target.n) && sw.list.some((i) => i.n === s.pending!.n) && sw.picks[target.fam] === undefined, '入れかえる：えらんだ子が いなくなり 新しい子が 入る（その子の 出撃の えらびも はずれる）');
  check(swapPending(s, 99999) === s && swapPending(rel, 1) === rel, 'いない子との 入れかえ・まよい中が 無いときは 何も しない');
  const one = releaseOne(s, target.n);
  check(one.list.length === 29 && releaseOne(one, target.n) === one, '1匹 にがす（いない子は 何も しない）');
  // えらび：1つの系統に 1匹だけ・ほかの系統の 子は えらべない
  const other = s.list.find((i) => i.fam !== target.fam)!;
  const p1 = pickIndividual(emptyIndividuals(), target.fam, target.n);
  check(p1 === emptyIndividuals() || Object.keys(p1.picks).length === 0, '持っていない子は えらべない');
  const p2 = pickIndividual(s, target.fam, target.n);
  check(p2.picks[target.fam] === target.n && pickIndividual(p2, target.fam, other.n) === p2, '系統ごとに 1匹・ほかの 系統の 子は えらべない');
  const sameFam = s.list.find((i) => i.fam === target.fam && i.n !== target.n);
  if (sameFam) check(pickIndividual(p2, target.fam, sameFam.n).picks[target.fam] === sameFam.n, 'おなじ 系統の ほかの子に えらびなおせる（1匹だけ）');
  check(pickIndividual(p2, target.fam, null).picks[target.fam] === undefined, 'えらばない（null）に もどせる');
  // ならびかえ
  check(sortIndividuals(s.list, 'new')[0].n === Math.max(...s.list.map((i) => i.n)) && sortIndividuals(s.list, 'lv')[0].lv === Math.max(...s.list.map((i) => i.lv)), 'ならびかえ（あたらしい・クセの Lv）');
  const fo = sortIndividuals(s.list, 'family').map((i) => FAMILY_CODES.indexOf(i.fam));
  check(fo.every((v, i) => i === 0 || v >= fo[i - 1]), 'ならびかえ（系統の 順）');
}

// ── [5] セーブの 大きさ・こわれた セーブ ─────────────────
console.log('[5] セーブの 大きさ・こわれた セーブ');
{
  const st = useIndividualStore;
  st.getState().reset();
  let big = emptyIndividuals();
  const maxed: Individual[] = Array.from({ length: INDIVIDUAL_CAP }, (_, i) => ({
    n: 9000 + i, fam: FAMILY_CODES[i % 8], q: QUIRKS[i % 6].id, lv: 4, region: REGION_CODES[i % 15], day: 999,
  }));
  big = { ...big, list: maxed, next: 9100, miss: 4, pending: { n: 9099, fam: 'bomber', q: 'claw', lv: 3, region: 'ratio', day: 999 }, picks: Object.fromEntries(FAMILY_CODES.map((f) => [f, maxed.find((x) => x.fam === f)!.n])), seen: Array(24).fill(99) };
  const per = JSON.stringify(toPersisted(big).l[0]).length;
  check(per <= 20, `1匹 ${per}バイト（20バイト いか）`);
  const total = JSON.stringify(toPersisted(big)).length;
  check(total < 1000, `30匹＋まよい中＋えらび＋記録で ${total}バイト（1KB 未満）`);
  // 往復
  const back = sanitizeIndividuals(JSON.parse(JSON.stringify(toPersisted(big))));
  check(JSON.stringify(back) === JSON.stringify(big), '短い形から 元に もどる（往復で おなじ）');
  st.setState({ ...big, last: null });
  const bundle = exportBundle();
  const bytes = measureBundle(bundle).total;
  check(SAVE_KEYS.individuals === 'catwars-individuals-v1' && !!bundle.stores.individuals, 'サーバに 送る セーブに individuals が 入る');
  check(bytes <= SAVE_BUNDLE_TARGET_BYTES, `セーブ全体は めやす以内（30匹ぜんぶ クセ Lv4 でも ${bytes} / ${SAVE_BUNDLE_TARGET_BYTES}）`);
  st.getState().reset();
  check(importBundle(bundle) && st.getState().list.length === 30 && st.getState().pending?.n === 9099 && st.getState().miss === 4, 'セーブを もどすと 個体が もどる');
  st.getState().reset();
  // こわれた セーブ
  const bad = sanitizeIndividuals({
    l: [[1, 0, 1, 2, 0, 3], [1, 0, 1, 2, 0, 3], [2, 99, 1, 2, 0, 3], [3, 0, 9, 2, 0, 3], [4, 0, 0, 2, 0, 3], [5, 0, 1, 7, 0, 3], 'x', null, [6, 1, 0, 0, 14, 0]],
    n: 'a', m: 99, p: [1, 2, 3], k: { barbarian: 1, archer: 1, zzz: 3 }, s: [5, -4, 1000, 'x'],
  });
  check(bad.list.map((i) => i.n).join() === '1,6', `こわれた 個体は すてる・重なった 番号は 1つだけ（${bad.list.map((i) => i.n).join()}）`);
  check(bad.miss === RESCUE_PITY - 1 && bad.pending === null && bad.next >= 7, '天井の 数・まよい中・次の 番号を 正しく');
  check(bad.picks.barbarian === 1 && !('archer' in bad.picks) && !('zzz' in bad.picks), 'えらびは 持っている 自分の 系統の 子だけ');
  check(bad.seen.length === 24 && bad.seen[0] === 5 && bad.seen[1] === 0 && bad.seen[2] === 99, '記録は 24こ・0〜99');
  check(sanitizeIndividuals(null).list.length === 0 && sanitizeIndividuals('x').next === 1, 'null・文字でも 落ちない');
  const over = sanitizeIndividuals({ l: Array.from({ length: 50 }, (_, i) => [i + 1, 0, 0, 0, 0, 0]) });
  check(over.list.length === INDIVIDUAL_CAP, '30匹を こえた セーブは 30匹で とめる');
  check(FAMILY_CODES.join() === CHARACTERS.slice(0, 8).map((c) => c.id).join() && REGION_CODES.join() === REGIONS.map((r) => r.key).join(), '系統・区画の 番号は 表と そろっている（かえない）');
  check(dayNumber(Date.parse('2026-12-14T00:00:00+09:00')) === 13 && dayNumber(Date.parse('2026-12-13T23:59:00+09:00')) === 12, '日づけは 日本時間（2026-12-01 から）');
}

// ── [6] sim に 焼きこむ 倍率 ─────────────────
console.log('[6] sim に 焼きこむ 倍率');
{
  const kit = loadoutForLevel(24, chapterNoForLevel(24), 'normal');
  const su = territorySetup('fraction', false, 24)!;
  const base = buildSimConfig({ mode: 'PVE', seed: 7, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map, p1: { levels: kit.levels, buffs: kit.buffs, formation: kit.formation, skills: kit.skills } });
  const fam = kit.formation[0];
  const line = base.unitStats.P1[fam];
  const frozen = JSON.stringify(base.unitStats);
  check(applyIndividualsToConfig(base, {}) === base, 'クセが 無い（空）なら 入力は まったく かわらない（同じ もの）');
  const fx: Record<QuirkId, (a: typeof line, b: typeof line, m: number) => boolean> = {
    tough: (a, b, m) => b.hp === Math.round(a.hp * m) && b.damage === a.damage && b.moveSpeed === a.moveSpeed,
    claw: (a, b, m) => b.damage === Math.round(a.damage * m) && b.hp === a.hp,
    swift: (a, b, m) => Math.abs(b.moveSpeed - a.moveSpeed * m) < 1e-9 && b.hp === a.hp,
    rapid: (a, b, m) => b.attackSpeed === Math.round(a.attackSpeed / m) && b.attackSpeed < a.attackSpeed && b.damage === a.damage,
    bossbane: (a, b, m) => Math.abs((b.skills?.vsBossMult ?? 0) - (a.skills?.vsBossMult ?? 1) * m) < 1e-9 && b.hp === a.hp && b.damage === a.damage,
    guardbreak: (a, b, m) => Math.abs((b.skills?.vsGuardMult ?? 0) - (a.skills?.vsGuardMult ?? 1) * m) < 1e-9 && b.hp === a.hp && b.damage === a.damage,
  };
  let allOk = true, capOk = true;
  for (const q of QUIRKS) {
    for (const lv of [1, 2, 3, 4] as QuirkLv[]) {
      const out = applyIndividualsToConfig(base, { [fam]: { q: q.id, lv } });
      const m = 1 + QUIRK_PCT[lv] / 100;
      allOk &&= fx[q.id](line, out.unitStats.P1[fam], m);
      // 上限：どの 数字も 元の 1.25ばい（まるめ 1 つぶんを ゆるす）を こえない
      const a = line, b = out.unitStats.P1[fam];
      capOk &&= b.hp <= Math.round(a.hp * 1.25) && b.damage <= Math.round(a.damage * 1.25) && b.moveSpeed <= a.moveSpeed * 1.25 + 1e-9
        && b.attackSpeed >= Math.round(a.attackSpeed / 1.25) && (b.skills?.vsBossMult ?? 1) <= 1.25 + 1e-9
        && (b.skills?.vsGuardMult ?? 1) / (a.skills?.vsGuardMult ?? 1) <= 1.25 + 1e-9;
      // 元の cfg は かえない・ほかの 系統・P2 も かえない
      allOk &&= JSON.stringify(base.unitStats) === frozen && JSON.stringify(out.unitStats.P2) === JSON.stringify(base.unitStats.P2);
      for (const o of kit.formation.filter((x) => x !== fam)) allOk &&= JSON.stringify(out.unitStats.P1[o]) === JSON.stringify(base.unitStats.P1[o]);
    }
  }
  check(allOk, '6しゅるい × Lv1〜4：その 数字だけが 倍率ぶん かわる（元の cfg・ほかの系統・P2 は かえない）');
  check(capOk, 'Lv4 でも どの 数字も 元の 1.25ばい（+25%。整数の まるめ 以外）を こえない');
  const multi = applyIndividualsToConfig(base, Object.fromEntries(kit.formation.map((f) => [f, { q: 'tough' as QuirkId, lv: 4 as QuirkLv }])));
  check(kit.formation.every((f) => multi.unitStats.P1[f].hp === Math.round(base.unitStats.P1[f].hp * 1.25)), '全枠に Lv4 を つけても 1つの 枠は +25%');
  check(applyIndividualsToConfig(base, { zzz: { q: 'claw', lv: 4 } }) === base, '出撃の 表に 無い 系統は とばす');
  // スキルと かさなる（ガードやぶり×たてやぶり）
  const magicLine = { ...line, skills: { vsGuardMult: 1.5 } };
  check(Math.abs((applyQuirkToLine(magicLine, 'guardbreak', 4).skills?.vsGuardMult ?? 0) - 1.875) < 1e-9, 'スキル「たてやぶり」×ガードやぶり Lv4 ＝ 1.5 × 1.25');
  check(applyQuirkToLine(line, 'claw', 0) === line, 'Lv0（クセなし）は 何もしない');
  // quirkPicksFor
  const inds: Individual[] = [{ n: 1, fam: fam, q: 'claw', lv: 3, region: 'div1', day: 0 }, { n: 2, fam: 'archer', q: null, lv: 0, region: 'div1', day: 0 }];
  const picks = quirkPicksFor({ list: inds, picks: { [fam]: 1, archer: 2, giant: 9 } }, [fam, 'archer', 'giant']);
  check(Object.keys(picks).join() === fam && picks[fam].lv === 3, '出撃の 枠に ある 系統の クセつきだけ（クセなし・いない子は とばす）');
  check(Object.keys(quirkPicksFor({ list: inds, picks: { [fam]: 1 } }, ['archer'])).length === 0, '枠に 入っていない 系統の 個体は 効かない');
  // 決定性：同じ 入力なら 同じ 結果（クセつき）／クセなし（Lv0 の 空）は 今までと 同じ
  const q4 = { [fam]: { q: 'claw' as QuirkId, lv: 4 as QuirkLv } };
  const a1 = playTerritory('fraction', false, 12, seedFor(0), { skill: NORMAL_SKILL, quirks: q4 });
  const a2 = playTerritory('fraction', false, 12, seedFor(0), { skill: NORMAL_SKILL, quirks: q4 });
  const n0 = playTerritory('fraction', false, 12, seedFor(0), { skill: NORMAL_SKILL });
  const n1 = playTerritory('fraction', false, 12, seedFor(0), { skill: NORMAL_SKILL, quirks: {} });
  check(a1.checksum === a2.checksum, 'sim は 決定的（クセつきでも 同じ seed なら 同じ 結果）');
  check(n0.checksum === n1.checksum, 'クセなしの 試合は 今までと まったく 同じ 結果');
}

// ── [7] ストア・救出の つなぎ（通信 0件） ─────────────────
console.log('[7] ストア・救出の つなぎ');
{
  let calls = 0;
  const g0 = globalThis as unknown as { fetch?: unknown };
  const realFetch = g0.fetch;
  g0.fetch = (() => { calls++; return Promise.reject(new Error('通信しない')); }) as unknown;
  const st = useIndividualStore;
  st.getState().reset();
  const o1 = st.getState().rescue({ battleId: 'b1', regionKey: 'div1', rand: () => 0.999999 });
  check(o1?.kind === 'none' && st.getState().miss === 1 && st.getState().last?.battleId === 'b1', '外した：miss が ふえる・結果が のこる（画面用）');
  check(st.getState().rescue({ battleId: 'b1', regionKey: 'div1', rand: () => 0 }) === null && st.getState().miss === 1, '同じ battleId の 2回目は 抽選しない');
  st.setState({ miss: 4 });
  const o2 = st.getState().rescue({ battleId: 'b2', regionKey: 'div1', rand: rngOf(3) });
  check(o2?.kind === 'joined' && st.getState().list.length === 1 && st.getState().miss === 0, '天井で かならず 救出 → 持ち物に 入る・miss は 0');
  // 乱数を わたさない とき（本番）：同じ 時刻・同じ id なら 同じ 結果（DetRNG）
  st.getState().reset();
  const t0 = Date.parse('2026-12-14T03:00:00Z');
  st.setState({ miss: 4 });
  st.getState().rescue({ battleId: 'battle-x', regionKey: 'fraction', now: t0 });
  const first = JSON.stringify(st.getState().list);
  st.getState().reset(); st.setState({ miss: 4 });
  st.getState().rescue({ battleId: 'battle-x', regionKey: 'fraction', now: t0 });
  check(JSON.stringify(st.getState().list) === first && st.getState().list[0].day === dayNumber(t0), 'seed（時刻＋戦いの id）が おなじなら 同じ 個体');
  // settleTerritory：勝って まちがえずに 1問いじょう ＋ 区画の 戦いで だけ 抽選
  st.getState().reset(); useTerritoryStore.getState().reset();
  const form = ['barbarian'];
  const fight = (id: string, boss: boolean, win: boolean, perfect: number) => settleTerritory({ battleId: id, key: 'div1', boss, win, perfect, formation: form });
  fight('s1', false, false, 5);
  check(st.getState().last === null && st.getState().miss === 0, '負けは 抽選しない');
  fight('s2', false, true, 0);
  check(st.getState().last === null, '勝っても まちがえずに といた 問題が 0 なら 抽選しない');
  fight('s3', false, true, 3);
  check(st.getState().last?.battleId === 's3' && (st.getState().miss === 1 || st.getState().list.length === 1), '区画の 戦いで 勝って まちがえずに 1問 → 抽選');
  const before = JSON.stringify(st.getState());
  fight('s3', false, true, 3);
  check(JSON.stringify(st.getState()) === before, '同じ戦いを もういちど 入れても 二重に 抽選しない');
  // 主：3回 勝つ前は 抽選しない・3回 勝ったあと 勝てば 抽選（旗が すでに 立っていても 毎回）
  st.getState().reset();
  fight('t1', true, true, 3);
  check(st.getState().last === null, '3回 勝つ前の 主の 戦いでは 抽選しない');
  useTerritoryStore.setState({ wins: { div1: 3 } });
  fight('t2', true, true, 3);
  check(st.getState().last?.battleId === 't2', '主の 戦いでも 勝てば 抽選（はじめての 勝ちでなくても）');
  fight('t3', true, true, 3);
  check(st.getState().last?.battleId === 't3', '主の 旗が たったあとも 勝てば また 抽選');
  check(calls === 0, `救出の 抽選・セーブは 通信 0件（fetch ${calls}回）`);
  g0.fetch = realFetch;
  st.getState().reset(); useTerritoryStore.getState().reset();
}

// ── [8] つなぎ（ソース） ─────────────────
console.log('[8] つなぎ');
{
  const dir = readdirSync(join(root, 'catwars/individuals')).filter((f) => /\.tsx?$/.test(f));
  const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const all = dir.map((f) => code(`catwars/individuals/${f}`)).join('\n') + code('catwars/store/useIndividualStore.ts');
  check(!/Math\.random|fetch\(|XMLHttpRequest|sendBeacon|answerSync|createSyncedStorage|flushEvents|spendStamina/.test(all), 'individuals／ストアは Math.random・通信・記録の送信を 使わない');
  const simFiles = readdirSync(join(root, 'catwars/sim')).filter((f) => /\.tsx?$/.test(f));
  check(simFiles.every((f) => !/individuals|useIndividualStore/.test(src(`catwars/sim/${f}`))), 'sim の 中では 個体も ストアも 見ない');
  const bs = src('catwars/components/game/BattleScene.tsx');
  const at = bs.indexOf('applyIndividualsToConfig(tuned');
  check(at > 0 && at < bs.indexOf('new SimRunner(cfg'), '個体の クセは 試合の 前（SimRunner を 作る前）に 1回だけ かける');
  const pvpBranch = bs.slice(bs.indexOf('if (runnerRef.current === null && pvp)'), bs.indexOf('if (runnerRef.current === null) {'));
  check(!/Individual|quirk/i.test(pvpBranch), '同時対戦（pvp）の 設定には クセを かけない');
  const st = code('catwars/utils/settleTerritory.ts');
  check((st.match(/useIndividualStore\.getState\(\)\.rescue/g) ?? []).length === 2 && /r\.win && r\.perfect > 0/.test(st), '救出は 区画の 戦い・主の 戦いの 結果だけから（勝ち＋まちがえずに 1問いじょう）');
  const cw = code('catwars/components/CatWars.tsx');
  check(/introExtra: <RescueChanceNote/.test(cw) && /RescueResultNote battleId/.test(cw), '作戦説明と 結果画面に 救出の 文を 出す');
  check(/lazyScreen\(\(\) => import\('\.\/individuals\/IndividualParts'\)/.test(cw) && !/^import[^\n]*IndividualParts/m.test(cw), '画面の 部品は lazyScreen（ホームの JS に 入れない）');
  const parts = src('catwars/components/individuals/IndividualParts.tsx');
  const pc = parts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  check(!/#[0-9a-fA-F]{3,8}\b|text-white\/|bg-black|text-\[1[01]px\]|text-\[\d\]px|window\.confirm|alert\(|setInterval/.test(pc), '画面は トークンと 部品だけ（16進の 色・12px 未満・confirm・setInterval なし）');
  const fm = src('catwars/components/army/FormationScreen.tsx');
  check(/IndividualPicker/.test(fm) && /slot-indiv-/.test(fm), '出撃の 枠で 個体を えらべる');
  check(/IndividualTab/.test(src('catwars/components/army/ArmyRosterScreen.tsx')) && /QuirkRecord/.test(src('catwars/components/collection/CollectionScreen.tsx')), 'ネコ部隊の「個体」タブ・ずかんの「クセの 記録」');
}

console.log(fails ? `\n✗ ${fails} 件 失敗` : '\n✓ 個体の 試験は ぜんぶ 通った');
process.exit(fails ? 1 : 0);

// ── バランス（BALANCE=1）：全枠に Lv4 の クセ ─────────────────
async function balance(): Promise<void> {
  const RUNS = Number(process.env.RUNS ?? 3);
  const LEVELS = (process.env.LV ?? '6,12,24,40').split(',').map(Number);
  const KEYS = (process.env.KEYS ?? 'bignum,div1,fraction,ratio,solid').split(',');
  const MAXSEC = Number(process.env.MAXSEC ?? 300);
  // 想定する いちばん 強い 組み：どの 枠にも Lv4。クセは 3とおり（バラバラ・ぜんぶ こうげき・ぜんぶ かたい毛＋れんだ）
  const SETS: Record<string, (fams: string[]) => Record<string, { q: QuirkId; lv: QuirkLv }>> = {
    'バラバラ': (fams) => Object.fromEntries(fams.map((f, i) => [f, { q: (['tough', 'claw', 'swift', 'rapid', 'guardbreak'] as QuirkId[])[i % 5], lv: 4 as QuirkLv }])),
    'ぜんぶ こうげき': (fams) => Object.fromEntries(fams.map((f) => [f, { q: 'claw' as QuirkId, lv: 4 as QuirkLv }])),
    'かたい毛＋れんだ': (fams) => Object.fromEntries(fams.map((f, i) => [f, { q: (i % 2 ? 'rapid' : 'tough') as QuirkId, lv: 4 as QuirkLv }])),
  };
  console.log(`全枠に クセ Lv4（区画 ${KEYS.join('/')} × レベル ${LEVELS.join('/')}・各 ${RUNS}回・区画の 戦い＋主）`);
  for (const boss of [false, true]) {
    let base = 0, n = 0, prob0 = 0, probN0 = 0;
    const per: Record<string, { w: number; prob: number; probN: number; ns: number }> = Object.fromEntries(Object.keys(SETS).map((k) => [k, { w: 0, prob: 0, probN: 0, ns: 0 }]));
    for (const key of KEYS) {
      for (const lv of LEVELS) {
        const lo = lv <= 3 ? { ...loadoutForLevel(lv, chapterNoForLevel(lv)), formation: ['barbarian', 'archer', 'giant'] } : undefined;
        const fams = (lo ?? loadoutForLevel(lv, chapterNoForLevel(lv), 'normal')).formation;
        for (let i = 0; i < RUNS; i++) {
          const b = playTerritory(key, boss, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
          n++; if (b.win) { base++; prob0 += b.problems; probN0++; }
          for (const [name, mk] of Object.entries(SETS)) {
            const q = mk(fams);
            const x = playTerritory(key, boss, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC, quirks: q });
            if (x.win) { per[name].w++; per[name].prob += x.problems; per[name].probN++; }
            if (playTerritory(key, boss, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC, quirks: q }).win) per[name].ns++;
          }
        }
      }
    }
    const avg0 = probN0 ? prob0 / probN0 : 0;
    console.log(`${boss ? '主' : '区画'}：クセなし 勝率 ${Math.round((base / n) * 100)}%・勝つまでの 問題 ${avg0.toFixed(1)}問`);
    for (const [name, v] of Object.entries(per)) {
      const avg = v.probN ? v.prob / v.probN : 0;
      console.log(`   ${name.padEnd(10)} 勝率 ${Math.round((v.w / n) * 100)}%・勝つまでの 問題 ${avg.toFixed(1)}問・とかない 勝ち ${v.ns}回`);
      check(v.ns === 0, `${boss ? '主' : '区画'}／${name}：全枠 Lv4 でも「とかない」は 0%`);
      check(avg0 === 0 || avg >= avg0 * 0.8, `${boss ? '主' : '区画'}／${name}：「ふつう」が 勝つまでに 解く問題は クセなしの 2割いか へらない（${avg.toFixed(1)} ≥ ${(avg0 * 0.8).toFixed(1)}）`);
    }
  }
}
