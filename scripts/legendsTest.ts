/**
 * 伝説の 宇宙ネコ（6体）の 試験（2026-12-15 段階4）。docs/REBUILD_SPEC.md §13。
 *
 *   npm run test:legends           … 伝説の 表・うわさの 条件・出会いの 確率（10万回 ±0.5%）と 決定性・撃退3回→試練→仲間・出撃に 1匹まで・
 *                                    出会うまで 名前と 絵の URL が 画面の 文字・DOM に 出ない・セーブの 大きさ・名乗っていない子は 通信 0件・つなぎ（ソース）（数十秒。npm run check に入れた）
 *   npm run test:legends:balance   … 6体 × 手持ちの レベルで「撃退 60〜80%」「試練 45〜65%」「とかない 0%」・仲間を つれても「とかない」0%（数分。RUNS=4）
 */
import './lib/memStorage';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PACK_UNITS } from '../catwars/learn/gradePack';
import { BuildingType } from '../catwars/types';
import { CHARACTERS } from '../catwars/data/characters';
import { REGIONS } from '../catwars/territory/regions';
import { bossFlag } from '../catwars/territory/core';
import { BOSS_SHIELD } from '../catwars/territory/setup';
import { QUIRK_PCT_CAP } from '../catwars/individuals/quirks';
import { FAMILY_CODES } from '../catwars/individuals/core';
import {
  LEGENDS, LEGEND_IDS, LEGEND_BY_ID, ENCOUNTER_PCT, REPEL_WINS, LEGEND_QUIRK_PCT, REPEL_CREDITS, JOIN_CREDITS, JOIN_XP,
  emptyLegends, sanitizeLegends, phaseOf, conqueredAll, encounterRoll, checkEncounter, addRepelWin, addTrialWin, deployLegend, deployedLegend,
  legendOfRegion, legendNameOf, legendArtUrl, stageOf, repelWins, isJoined, joinedCount, metCount, type LegendId, type LegendSave,
} from '../catwars/legends/core';
import { legendSetup, pickSetup, pickChapter, legendDifficulty, STRATEGY, REPEL_POWER, TRIAL_POWER } from '../catwars/legends/setup';
import { applyLegendToConfig, picksWithoutLegendFamily, LEGEND_MULT } from '../catwars/legends/apply';
import { useLegendStore } from '../catwars/store/useLegendStore';
import { useTerritoryStore } from '../catwars/store/useTerritoryStore';
import { usePlayerStore } from '../catwars/store/usePlayerStore';
import { useArmyStore } from '../catwars/store/useArmyStore';
import { useIndividualStore } from '../catwars/store/useIndividualStore';
import { settleLegend, legendLootFor } from '../catwars/utils/settleLegend';
import { dayNumber } from '../catwars/individuals/core';
import { exportBundle, importBundle, measureBundle, SAVE_BUNDLE_TARGET_BYTES } from '../catwars/portal/saveBundle';
import { SAVE_KEYS } from '../catwars/portal/saveKeys';
import { buildSimConfig } from '../catwars/sim/setup';
import { playLegend, NO_SOLVE_SKILL, NORMAL_SKILL, seedFor, loadoutForLevel, chapterNoForLevel } from './botSim';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

if (process.env.BALANCE === '1') {
  await balance();
  process.exit(fails ? 1 : 0);
}

const flagsOf = (keys: readonly string[]) => ({ flags: keys.map(bossFlag) });
const NOW = Date.parse('2026-12-15T03:00:00Z');

// ── [1] 伝説の 表 ─────────────────
console.log('[1] 伝説の 表');
{
  check(LEGENDS.length === 6 && LEGEND_IDS.length === 6 && new Set(LEGENDS.map((l) => l.id)).size === 6, '伝説は 6体（ID は ぜんぶ ちがう）');
  const expect: Record<string, string[]> = {
    comet: ['bignum', 'rounding'], nova: ['div1', 'div2', 'calcrules'], aurora: ['decimal', 'decmuldiv', 'fraction'],
    luna: ['angle', 'suihei'], galaxia: ['graph', 'change', 'ratio'], blackhole: ['area', 'solid'],
  };
  check(LEGENDS.every((l) => [...l.regions].sort().join() === [...expect[l.id]].sort().join()), '関係する 区画は 先生が 決めた とおり（コメット＝bignum・rounding／ノヴァ＝div1・div2・calcrules／オーロラ＝decimal・decmuldiv・fraction／ルナ＝angle・suihei／ギャラクシア＝graph・change・ratio／ブラックホール＝area・solid）');
  const all = LEGENDS.flatMap((l) => l.regions);
  check(all.length === 15 && new Set(all).size === 15 && all.every((k) => PACK_UNITS.some((u) => u.key === k) && REGIONS.some((r) => r.key === k)), '15区画は ちょうど 1体ずつに 関係する（かさならない・もれない）');
  check(REGIONS.every((r) => legendOfRegion(r.key)?.regions.includes(r.key)), 'どの 区画からも 関係する 伝説が 引ける');
  check(LEGENDS.every((l) => l.regions.includes(l.field)), '戦場に つかう 区画は 関係する 区画の 1つ');
  check(new Set(LEGENDS.map((l) => l.fam)).size === 6 && LEGENDS.every((l) => FAMILY_CODES.includes(l.fam) && CHARACTERS.some((c) => c.id === l.fam)), '系統は 見た目に あう 1つずつ（6体で ぜんぶ ちがう）');
  check(LEGENDS.every((l) => new Set(l.quirks).size === 2), 'クセは 2つ（同じ 能力を ふたつ 持たない）');
  check(LEGEND_QUIRK_PCT === 20 && LEGEND_QUIRK_PCT <= QUIRK_PCT_CAP, `クセは +${LEGEND_QUIRK_PCT}%（個体の 上限 +${QUIRK_PCT_CAP}% を こえない）`);
  check(LEGENDS.every((l) => l.name.endsWith('にゃ') || l.name.endsWith('にゃん')) && LEGENDS.map((l) => l.name).join('/') === 'コメットにゃ/ノヴァにゃん/オーロラにゃ/ルナにゃん/ギャラクシアにゃ/ブラックホールにゃ', '名前は 先生が 決めた とおり');
  check(LEGENDS.every((l) => existsSync(join(root, `public${legendArtUrl(l.id)}`))), '絵は 6体とも public/assets/sprites/pop/legends に ある');
  const text = JSON.stringify(LEGENDS.map((l) => [l.tagline, l.plan]));
  check(!/タウンホール|エリクサー|バーバリアン/.test(text), '他社ゲームの 固有名を 足していない');
  check(ENCOUNTER_PCT === 15 && REPEL_WINS === 3, '出会う 確率 15％・撃退 3回');
}

// ── [2] うわさ ─────────────────
console.log('[2] うわさ（関係する 区画を ぜんぶ 制圧）');
{
  const s = emptyLegends();
  for (const d of LEGENDS) {
    check(phaseOf(s, d, flagsOf([])) === 'hidden', `${d.id}：制圧が 0 なら 何も 出ない`);
    const part = d.regions.slice(0, d.regions.length - 1);
    check(phaseOf(s, d, flagsOf(part)) === 'hidden' && !conqueredAll(d, flagsOf(part)), `${d.id}：1つ たりない うちは うわさに ならない`);
    check(phaseOf(s, d, flagsOf(d.regions)) === 'rumor', `${d.id}：ぜんぶ 制圧すると うわさ`);
    // ほかの 伝説の 区画を 制圧しても うわさに ならない
    const others = REGIONS.map((r) => r.key).filter((k) => !d.regions.includes(k));
    check(phaseOf(s, d, flagsOf(others)) === 'hidden', `${d.id}：ほかの 区画を 15−${d.regions.length} ぜんぶ 制圧しても うわさに ならない`);
  }
  check(legendNameOf(s, 'comet') === '？？？', '出会うまでの 名前は「？？？」');
}

// ── [3] 出会い（確率・決定性）─────────────────
console.log('[3] 出会い（確率 15％・DetRNG・日づけと 回数で きまる）');
{
  let hit = 0; const N = 100000;
  for (let i = 0; i < N; i++) if (encounterRoll(LEGEND_IDS[i % 6], 100 + Math.floor(i / 6), 1 + (i % 7))) hit++;
  const rate = (hit / N) * 100;
  check(Math.abs(rate - ENCOUNTER_PCT) <= 0.5, `10万回で ${rate.toFixed(2)}％（${ENCOUNTER_PCT}％ ±0.5）`);
  for (const id of LEGEND_IDS) {
    let h = 0; for (let i = 0; i < 20000; i++) if (encounterRoll(id, i % 400, 1 + Math.floor(i / 400))) h++;
    check(Math.abs((h / 20000) * 100 - ENCOUNTER_PCT) <= 1.0, `${id}：2万回で ${((h / 20000) * 100).toFixed(2)}％（±1.0）`);
  }
  check(encounterRoll('luna', 7, 3) === encounterRoll('luna', 7, 3) && [1, 2, 3, 4, 5, 6, 7, 8].map((c) => encounterRoll('nova', 9, c)).join() === [1, 2, 3, 4, 5, 6, 7, 8].map((c) => encounterRoll('nova', 9, c)).join(), '同じ（伝説・日づけ・回数）なら かならず 同じ 結果');
  check(new Set(Array.from({ length: 60 }, (_, i) => encounterRoll('comet', 5, i + 1))).size === 2, '回数が かわれば 結果も かわる（当たり・はずれが 両方 ある）');

  const t = flagsOf(['bignum', 'rounding']);
  // うわさの 段階で 関係する 区画の 戦いだけ 抽選
  let r = checkEncounter(emptyLegends(), 'bignum', flagsOf(['bignum']), NOW);
  check(!r.rolled && r.met === null && r.save === emptyLegends() || (!r.rolled && r.met === null), 'うわさに なる前は 抽選しない（1つ たりない）');
  r = checkEncounter(emptyLegends(), 'div1', t, NOW);
  check(!r.rolled && r.met === null, 'ほかの 伝説の 区画の 戦いでは 抽選しない');
  r = checkEncounter(emptyLegends(), 'bignum', t, NOW, false);
  check(r.rolled && r.met === null && r.save.chk[0] === 1 && r.save.chkDay[0] === dayNumber(NOW), 'はずれ：回数が 1 になり 日づけが のこる');
  const r2 = checkEncounter(r.save, 'rounding', t, NOW, false);
  check(r2.save.chk[0] === 2, '同じ日の 2回めは 回数 2（どちらの 区画でも 数える）');
  const r3 = checkEncounter(r2.save, 'bignum', t, NOW + 86400000, false);
  check(r3.save.chk[0] === 1 && r3.save.chkDay[0] === dayNumber(NOW) + 1, '日づけが かわると 回数は 1から');
  // 確率どおり：ほんとうの 抽選（force なし）を 同じ 状態から 2回 → 同じ 結果
  const a = checkEncounter(emptyLegends(), 'bignum', t, NOW), b = checkEncounter(emptyLegends(), 'bignum', t, NOW);
  check(a.met === b.met && JSON.stringify(a.save) === JSON.stringify(b.save), '同じ 状態・同じ 日 なら 同じ 結果（決定的）');
  // 当たり
  const hitR = checkEncounter(emptyLegends(), 'rounding', t, NOW, true);
  check(hitR.met === 'comet' && stageOf(hitR.save, 'comet') === 1 && phaseOf(hitR.save, LEGEND_BY_ID.comet, t) === 'met', '当たり：出会った（段階 1）');
  check(!checkEncounter(hitR.save, 'bignum', t, NOW, true).rolled, '出会ったあとは もう 抽選しない');
  // 日づけと 回数を くりかえして 平均 15％ に 近い（実際の 流れ）
  let enc = 0; let st = emptyLegends(); let days = 0;
  for (let d = 0; d < 4000; d++) {
    st = emptyLegends();
    for (let c = 0; c < 1; c++) { const x = checkEncounter(st, 'bignum', t, NOW + d * 86400000); if (x.met) enc++; }
    days++;
  }
  check(Math.abs((enc / days) * 100 - ENCOUNTER_PCT) <= 2, `4000日ぶんの 1回めで ${((enc / days) * 100).toFixed(1)}％（15％ ±2）`);
  // 6体 どれでも 出会える
  check(LEGENDS.every((d) => checkEncounter(emptyLegends(), d.regions[0], flagsOf(d.regions), NOW, true).met === d.id), '6体とも 自分の 区画の 戦いで 出会える');
  // Math.random を 使わない
  const files = ['core.ts', 'setup.ts', 'apply.ts'].map((f) => code(`catwars/legends/${f}`)).join('\n') + code('catwars/store/useLegendStore.ts') + code('catwars/utils/settleLegend.ts');
  check(!/Math\.random/.test(files), 'Math.random を 使わない');
}

// ── [4] 撃退 3回 → 試練 → 仲間 ─────────────────
console.log('[4] 撃退 3回 → 試練 → 仲間・出撃に 1匹まで');
{
  let s = emptyLegends();
  check(!addRepelWin(s, 'luna').counted && !addTrialWin(s, 'luna').joined, '出会う前は 撃退も 試練も 数えない');
  s = checkEncounter(s, 'angle', flagsOf(['angle', 'suihei']), NOW, true).save;
  check(stageOf(s, 'luna') === 1 && repelWins(s, 'luna') === 0, '出会った → 撃退 0/3');
  check(!addTrialWin(s, 'luna').joined, '撃退 3回の 前は 試練に 挑めない（勝っても 仲間に ならない）');
  for (let i = 1; i <= REPEL_WINS; i++) {
    const r = addRepelWin(s, 'luna'); s = r.save;
    check(r.counted && repelWins(s, 'luna') === i && stageOf(s, 'luna') === (i < REPEL_WINS ? 1 : 2), `撃退 ${i}/${REPEL_WINS}${i === REPEL_WINS ? ' → 試練に 挑める（段階 2）' : ''}`);
  }
  check(!addRepelWin(s, 'luna').counted, '3回の あとは 撃退を 数えない');
  const j = addTrialWin(s, 'luna');
  check(j.joined && isJoined(j.save, 'luna') && joinedCount(j.save) === 1, '試練に 勝つと 仲間（段階 3）');
  check(!addTrialWin(j.save, 'luna').joined, '仲間に なったあとは もう 数えない');
  // 出撃に 1匹まで
  let d = emptyLegends();
  for (const id of ['comet', 'nova'] as const) { d = checkEncounter(d, LEGEND_BY_ID[id].regions[0], flagsOf(LEGEND_BY_ID[id].regions), NOW, true).save; for (let i = 0; i < 3; i++) d = addRepelWin(d, id).save; d = addTrialWin(d, id).save; }
  check(deployLegend(d, 'luna') === d, '仲間に なっていない 伝説は えらべない');
  d = deployLegend(d, 'comet');
  check(d.deployed === 0 && typeof d.deployed === 'number', '1匹 えらぶ');
  d = deployLegend(d, 'nova');
  check(d.deployed === 1 && [d.deployed].length === 1, '2匹めを えらぶと 1匹めは はずれる（出撃に 伝説は 1匹まで）');
  check(deployedLegend(d, ['barbarian', 'bomber'])?.id === 'nova' && deployedLegend(d, ['barbarian', 'archer']) === null, '出撃の 5枠に その 系統が あるときだけ 出られる');
  check(deployLegend(d, null).deployed === -1, 'つれていかない も えらべる');
  check(sanitizeLegends({ stage: [3, 3, 0, 0, 0, 0], wins: [3, 3, 0, 0, 0, 0], deployed: 2 }).deployed === -1, '仲間でない 伝説を えらんだ セーブは すてる');
}

// ── [5] ストア・ごほうび ─────────────────
console.log('[5] 結果の 入れかた・ごほうび（まちがえずに 1問いじょう の 勝ちだけ）');
{
  const L = useLegendStore, T = useTerritoryStore;
  L.getState().reset(); T.getState().reset();
  const gold = () => usePlayerStore.getState().resources.gold;
  const g0 = gold(); const credits = () => gold() - g0;
  const form = ['barbarian', 'archer'];
  // まだ 出会っていない → 何も 入らない
  check(settleLegend({ battleId: 'z0', id: 'luna', trial: false, win: true, perfect: 3, formation: form }) && stageOf(L.getState(), 'luna') === 0 && credits() === 0, '出会う前は 撃退戦の 勝ちを 数えない・💠 なし');
  T.setState({ flags: ['angle', 'suihei'].map(bossFlag) });
  check(L.getState().checkEncounter('angle', { now: NOW, force: true }) === 'luna' && stageOf(L.getState(), 'luna') === 1, 'ストア：当たりで 出会う');
  check(legendLootFor('luna', false, true, 2) === REPEL_CREDITS && legendLootFor('luna', false, false, 2) === 0 && legendLootFor('luna', false, true, 0) === 0 && legendLootFor('luna', true, true, 2) === 0, `撃退戦：勝ち＋まちがえずに 1問 で 💠 ${REPEL_CREDITS}（負け・0問・試練は 無し）`);
  settleLegend({ battleId: 'z1', id: 'luna', trial: false, win: true, perfect: 0, formation: form });
  settleLegend({ battleId: 'z2', id: 'luna', trial: false, win: false, perfect: 5, formation: form });
  check(repelWins(L.getState(), 'luna') === 0 && credits() === 0, '0問の 勝ち・負けは 数えない');
  check(settleLegend({ battleId: 'z3', id: 'luna', trial: false, win: true, perfect: 2, formation: form }) && repelWins(L.getState(), 'luna') === 1 && credits() === REPEL_CREDITS, '1回め：撃退 1・💠');
  check(!settleLegend({ battleId: 'z3', id: 'luna', trial: false, win: true, perfect: 2, formation: form }) && repelWins(L.getState(), 'luna') === 1 && credits() === REPEL_CREDITS, '同じ battleId の 2回目は 入らない（二重に 入れない）');
  settleLegend({ battleId: 'z4', id: 'luna', trial: false, win: true, perfect: 2, formation: form });
  check(settleLegend({ battleId: 'z5', id: 'luna', trial: false, win: true, perfect: 2, formation: form }) && stageOf(L.getState(), 'luna') === 2 && credits() === REPEL_CREDITS * 3, `3回で 試練に 挑める・💠 は ${REPEL_WINS}回ぶん`);
  settleLegend({ battleId: 'z6', id: 'luna', trial: false, win: true, perfect: 2, formation: form });
  check(credits() === REPEL_CREDITS * 3 && legendLootFor('luna', false, true, 2) === 0, '4回目の 撃退戦は 💠 が ふえない（段階が すすんだので 数えない）');
  // 試練
  const xp0 = JSON.stringify(useArmyStore.getState().army);
  check(legendLootFor('luna', true, true, 1) === JOIN_CREDITS, `試練：はじめて 勝つと 💠 ${JOIN_CREDITS}`);
  settleLegend({ battleId: 't1', id: 'luna', trial: true, win: false, perfect: 4, formation: form });
  settleLegend({ battleId: 't2', id: 'luna', trial: true, win: true, perfect: 0, formation: form });
  check(!isJoined(L.getState(), 'luna') && credits() === REPEL_CREDITS * 3, '試練に 負け・0問の 勝ちは 仲間に ならない');
  settleLegend({ battleId: 't3', id: 'luna', trial: true, win: true, perfect: 3, formation: form });
  check(isJoined(L.getState(), 'luna') && credits() === REPEL_CREDITS * 3 + JOIN_CREDITS && JSON.stringify(useArmyStore.getState().army) !== xp0, `試練に 勝つと 仲間・💠 ${JOIN_CREDITS}・出撃した 系統に XP ${JOIN_XP}`);
  const c9 = credits();
  settleLegend({ battleId: 't4', id: 'luna', trial: true, win: true, perfect: 3, formation: form });
  check(credits() === c9 && legendLootFor('luna', true, true, 3) === 0, '仲間に なったあとは 何も ふえない');
  const total = LEGENDS.length * (REPEL_CREDITS * REPEL_WINS + JOIN_CREDITS);
  check(total <= 3500, `ごほうびは 小さい（6体ぜんぶで 1回かぎり ${total}💠）`);
  // 区画の 勝ち・旗・救出には さわらない
  check(Object.keys(T.getState().wins).length === 0 && useIndividualStore.getState().last === null, '区画の 勝ち・救出（個体）には 数えない');
  L.getState().reset(); T.getState().reset();
}

// ── [6] 出会うまで 名前・絵の URL を 出さない ─────────────────
console.log('[6] 出会う前は 名前・絵の URL が 画面に 出ない');
{
  const L = useLegendStore, T = useTerritoryStore;
  L.getState().reset(); T.getState().reset();
  const { LegendSection, LegendDex, LegendPicker, LegendArt, LegendEncounter } = await import('../catwars/components/legends/LegendParts');
  const noop = () => undefined;
  const leaks = (html: string, ids: readonly LegendId[]): string[] => {
    const bad: string[] = [];
    for (const id of ids) {
      const d = LEGEND_BY_ID[id];
      for (const needle of [d.name, d.name.replace(/にゃん?$/, ''), `legend-${id}`, `legends/legend-${id}`, d.tagline, d.plan.title, d.plan.desc]) if (needle && html.includes(needle)) bad.push(`${id}:${needle}`);
    }
    return bad;
  };
  // renderToStaticMarkup は zustand の「さいしょの 状態」を 読む → 今の 状態を そこへ うつしてから 描く
  const sync = (st: { getState: () => object; getInitialState: () => object }) => Object.assign(st.getInitialState(), st.getState());
  const render = (el: React.ReactElement) => { sync(L as never); sync(T as never); return renderToStaticMarkup(el); };
  // 区画を ひとつも 制圧していない
  let html = render(React.createElement(LegendSection, { onFight: noop }));
  check(html === '', '制圧が 0 なら 伝説の 一覧は 何も 出さない');
  // うわさ：6体とも ぜんぶ 制圧
  T.setState({ flags: REGIONS.map((r) => bossFlag(r.key)) });
  html = render(React.createElement(LegendSection, { onFight: noop }));
  check((html.match(/data-testid="legend-rumor"/g) ?? []).length === 6 && html.includes('？？？の けはい'), 'うわさ：6体とも「？？？の けはい」');
  check(leaks(html, LEGEND_IDS).length === 0, `うわさの 画面に 名前・絵の URL・作戦が 出ない ${leaks(html, LEGEND_IDS).join(',')}`);
  check(!/<img/.test(html) && /data-testid="legend-silhouette"/.test(html), '絵は 読みこまない（形だけの かげ＝SVG）');
  const dex = render(React.createElement(LegendDex));
  check(leaks(dex, LEGEND_IDS).length === 0 && !/<img/.test(dex), 'ずかんも 出会う前は 名前・絵の URL が 出ない');
  check(render(React.createElement(LegendArt, { id: 'comet' })).includes('legend-silhouette') && !render(React.createElement(LegendArt, { id: 'comet' })).includes('/legends/'), 'LegendArt は 出会う前は かげだけ（呼ぶ側が 間ちがえても 出ない）');
  check(render(React.createElement(LegendPicker, { formation: ['flying'] })) === '', '仲間が いなければ 出撃の えらびは 何も 出さない');
  // 1体だけ 出会う → その1体だけ 名前・絵
  L.getState().checkEncounter('bignum', { now: NOW, force: true });
  html = render(React.createElement(LegendSection, { onFight: noop }));
  check(html.includes('コメットにゃ') && html.includes('legend-art-comet') && html.includes('/legends/legend-comet.webp'), '出会った 1体は 名前と 絵が 出る');
  check(leaks(html, ['nova', 'aurora', 'luna', 'galaxia', 'blackhole']).length === 0 && (html.match(/data-testid="legend-rumor"/g) ?? []).length === 5, 'ほかの 5体は まだ ひみつのまま');
  const dex2 = render(React.createElement(LegendDex));
  check(dex2.includes('コメットにゃ') && leaks(dex2, ['nova', 'aurora', 'luna', 'galaxia', 'blackhole']).length === 0, 'ずかんも 出会った 1体だけ');
  // 出会いの 演出（出会ったあとの 画面）
  const enc = render(React.createElement(LegendEncounter, { id: 'comet', onContinue: noop }));
  check(enc.includes('legend-encounter') && !enc.includes('legend-comet.webp'), '出会いの 演出は はじめは 暗いだけ（名前・絵は 光の あと）');
  // ソース：絵の URL を 作る所
  const callers = readdirSync(join(root, 'catwars'), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).filter((f) => /legendArtUrl\(/.test(src(`catwars/${f}`)));
  check(callers.sort().join() === ['components/CatWars.tsx', 'components/legends/LegendParts.tsx'].join(), `絵の URL を 作る 所は 2か所だけ（${callers.join(' / ')}）`);
  const cw = src('catwars/components/CatWars.tsx');
  check(/battleTicket\.territory\.legend|t\.legend/.test(cw) && cw.indexOf('legendArtUrl(lg.id)') > cw.indexOf('lg && t.legend'), 'CatWars の 絵は 伝説の 戦い（出会った あと）の 中だけ');
  L.getState().reset(); T.getState().reset();
}

// ── [7] セーブ ─────────────────
console.log('[7] セーブ（サーバの セーブにも 入る・小さく）');
{
  const L = useLegendStore, T = useTerritoryStore, I = useIndividualStore;
  const full: LegendSave = { stage: [3, 3, 3, 3, 3, 3], wins: [3, 3, 3, 3, 3, 3], deployed: 5, chk: [999, 999, 999, 999, 999, 999], chkDay: [99999, 99999, 99999, 99999, 99999, 99999] };
  const bytes = JSON.stringify(full).length;
  check(bytes < 220, `伝説の セーブは 小さい（いちばん 大きくても ${bytes} バイト）`);
  const bad = sanitizeLegends({ stage: [9, -1, 'x', 1, 2, 3, 4, 5], wins: [9, 9, 9, 0, 0, 1], deployed: 99, chk: [-5], chkDay: null });
  check(bad.stage.length === 6 && bad.stage.every((v) => v >= 0 && v <= 3) && bad.wins.every((v) => v >= 0 && v <= 3) && bad.deployed === -1, 'こわれた セーブは すてる（範囲・長さ）');
  check(sanitizeLegends({ stage: [1, 0, 0, 0, 0, 0], wins: [3, 0, 0, 0, 0, 0] }).stage[0] === 2 && sanitizeLegends({ stage: [0, 0, 0, 0, 0, 0], wins: [2, 0, 0, 0, 0, 0] }).wins[0] === 0, 'つじつまが あわない 段階・勝ちは そろえる');
  check(JSON.stringify(sanitizeLegends(null)) === JSON.stringify(emptyLegends()), 'null・知らない 形は はじめの 状態');
  L.setState({ ...full, last: null }); T.setState({ open: REGIONS.map((r) => r.key), wins: Object.fromEntries(REGIONS.map((r) => [r.key, 3])), flags: REGIONS.map((r) => bossFlag(r.key)), settledBattleId: 'battle-1765700000000-abcdef' });
  I.setState({ list: Array.from({ length: 30 }, (_, i) => ({ n: i + 1, fam: FAMILY_CODES[i % 8], q: 'tough' as const, lv: 4 as const, region: REGIONS[i % 15].key, day: 3 })), next: 31, pending: null });
  const b = exportBundle();
  const total = measureBundle(b).total;
  check(SAVE_KEYS.legends === 'catwars-legends-v1' && !!b.stores.legends && JSON.stringify(b.stores.legends).length < 220, 'サーバに 送る セーブに legends が 入る');
  check(total <= SAVE_BUNDLE_TARGET_BYTES, `セーブ全体は めやす以内（区画ぜんぶ・個体30匹・伝説6体で ${total} / ${SAVE_BUNDLE_TARGET_BYTES}）`);
  L.getState().reset();
  check(importBundle(b) && joinedCount(L.getState()) === 6 && L.getState().deployed === 5, 'セーブを もどすと 仲間・えらびが もどる');
  L.getState().reset(); T.getState().reset(); I.getState().reset();
  check(metCount(L.getState()) === 0, 'はじめから ＝ 何も 出会っていない');
}

// ── [8] 戦いの 組み立て（入力だけ。sim は さわらない）─────────────────
console.log('[8] 戦いの 組み立て');
{
  const hasBarracks = (id: LegendId) => LEGEND_BY_ID[id] && legendSetup(id, false, 12)!.map.enemyBase.some((b) => b.type === BuildingType.BARRACKS);
  let ok = true; let units = true; let det = true;
  for (const d of LEGENDS) {
    for (const trial of [false, true]) for (const lv of [1, 12, 40]) {
      const su = legendSetup(d.id, trial, lv)!;
      ok &&= !!su && su.legend.id === d.id && su.trial === trial && su.map.id === pickSetup({ key: d.field, boss: false, legend: { id: d.id, trial } }, lv)!.map.id;
      units &&= su.quizUnits.join() === d.regions.join();
    }
  }
  check(ok, '6体 × 撃退・試練 × 手持ちレベル：戦場は field の 区画の マップ');
  check(units, '出す 問題は その伝説の 関係する 単元を まぜる（quizUnits＝regions）');
  check(LEGENDS.every((d) => !(['flyer', 'guard', 'brute'] as const).some((k) => legendSetup(d.id, false, 12)!.difficulty.unitPool.includes(k)) || hasBarracks(d.id)), '兵舎が ひつような 敵（飛行・たて・重装）を 出す 伝説の 戦場には 兵舎が ある');
  const dd = (id: LegendId, trial: boolean, lv = 12) => legendDifficulty(LEGEND_BY_ID[id], trial, lv);
  for (const d of LEGENDS) check(dd(d.id, true).enemyHpMult > dd(d.id, false).enemyHpMult, `${d.id}：試練は 撃退戦より 敵が 強い（HP ${dd(d.id, false).enemyHpMult.toFixed(2)} → ${dd(d.id, true).enemyHpMult.toFixed(2)}）`);
  check(REPEL_POWER > 1 && TRIAL_POWER > REPEL_POWER, '撃退戦は 区画の 戦いより 少し 強く、試練は さらに 強い');
  // 作戦
  const pool = (id: LegendId) => dd(id, false).unitPool;
  check(pool('comet').every((k) => k === 'flyer' || k === 'runner') && pool('comet').filter((k) => k === 'flyer').length >= 2, 'コメット：飛ぶ敵と 足の はやい 敵');
  check(dd('nova', false).bossAtSpawnCount !== undefined && (dd('nova', false).bossShield ?? 0) > BOSS_SHIELD && (dd('nova', true).bossShield ?? 0) > (dd('nova', false).bossShield ?? 0), `ノヴァ：ボスの シールドが 区画の 主（${BOSS_SHIELD}まい）より 多い（${dd('nova', false).bossShield}→${dd('nova', true).bossShield}まい）`);
  check(pool('aurora').filter((k) => k === 'medic').length * 2 > pool('aurora').length, 'オーロラ：回復役が 多い');
  check(pool('luna').filter((k) => k === 'guard').length * 2 > pool('luna').length && dd('luna', false).defenseHpMult > dd('comet', false).defenseHpMult, 'ルナ：盾持ちが 多く 基地の 守りも かたい');
  check(dd('galaxia', false).enemySpawnRatePerSec > dd('comet', false).enemySpawnRatePerSec && dd('galaxia', false).enemyHpMult < dd('blackhole', false).enemyHpMult, 'ギャラクシア：弱めの 敵が たくさん おしよせる（sim に 波は 無いので 3回の 波は 「おしよせ」で ちかづける）');
  check(dd('blackhole', false).enemyHpMult > dd('luna', false).enemyHpMult * 1.5 && pool('blackhole').every((k) => k === 'brute' || k === 'guard'), 'ブラックホール：体力が とても 多い 大きな 敵');
  // 区画の 戦いと くらべる（撃退戦は 区画の 戦いより 少し 強い）
  const region = pickSetup({ key: 'bignum', boss: false }, 12)!;
  check(region.difficulty.enemyHpMult < legendSetup('comet', false, 12)!.difficulty.enemyHpMult, '撃退戦の 敵は 同じ 戦場の 区画の 戦いより 強い');
  // sim の 決定性・とかない
  for (const [id, trial] of [['comet', false], ['nova', true], ['blackhole', false]] as const) det &&= playLegend(id, trial, 12, seedFor(0), { skill: NORMAL_SKILL }).checksum === playLegend(id, trial, 12, seedFor(0), { skill: NORMAL_SKILL }).checksum;
  check(det, 'sim は 決定的（同じ 伝説・レベル・seed なら 同じ 結果）');
  check(!playLegend('aurora', true, 12, seedFor(0), { skill: NO_SOLVE_SKILL }).win && !playLegend('galaxia', false, 24, seedFor(1), { skill: NO_SOLVE_SKILL }).win, '「とかない」は 勝てない（2つ）');
  check(pickChapter({ key: 'bignum', boss: false, legend: { id: 'comet', trial: true } }).title.includes('しれん') && pickChapter({ key: 'bignum', boss: true }).title.includes('主'), '章の 文は 区画・主・伝説で かわる');
}

// ── [9] 仲間の クセを 性能表に かける ─────────────────
console.log('[9] 仲間の 伝説：固定の 2つの クセ（試合の前に 性能表へ。sim は 読まない）');
{
  const kit = loadoutForLevel(24, chapterNoForLevel(24), 'normal');
  const su = legendSetup('comet', false, 24)!;
  const base = buildSimConfig({ mode: 'PVE', seed: 1, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map, p1: { levels: kit.levels, buffs: kit.buffs, formation: ['barbarian', 'flying', 'archer', 'giant', 'magic'], skills: kit.skills } });
  const comet = LEGEND_BY_ID.comet;
  const out = applyLegendToConfig(base, comet);
  const b = base.unitStats.P1.flying, o = out.unitStats.P1.flying;
  check(LEGEND_MULT === 1.2 && Math.abs(o.moveSpeed / b.moveSpeed - 1.2) < 1e-9, 'はやあし：いどう ×1.2');
  check(o.attackSpeed === Math.max(1, Math.round(b.attackSpeed / 1.2)) && o.attackSpeed < b.attackSpeed, 'れんだ：こうげきの 間が みじかく');
  check(o.hp === b.hp && o.damage === b.damage, '2つの 能力 いがいは かわらない');
  check(['barbarian', 'archer', 'giant', 'magic'].every((f) => out.unitStats.P1[f] === base.unitStats.P1[f]), 'ほかの 系統の 性能表は そのまま');
  check(out.unitStats.P2 === base.unitStats.P2 && out.difficulty === base.difficulty, '敵の 性能表・難易度は かえない');
  check(applyLegendToConfig(base, null) === base && applyLegendToConfig({ ...base, unitStats: { ...base.unitStats, P1: { barbarian: base.unitStats.P1.barbarian } } }, comet).unitStats.P1.flying === undefined, '伝説が いない・その系統が 出撃の 表に 無いときは かわらない');
  for (const d of LEGENDS) {
    const c = buildSimConfig({ mode: 'PVE', seed: 1, chapter: su.chapter, difficulty: su.difficulty, battleMap: su.map, p1: { levels: kit.levels, buffs: kit.buffs, formation: [d.fam, 'barbarian'], skills: kit.skills } });
    const a = applyLegendToConfig(c, d).unitStats.P1[d.fam], z = c.unitStats.P1[d.fam];
    const ratios = [a.hp / z.hp, a.damage / z.damage, a.moveSpeed / z.moveSpeed, z.attackSpeed / a.attackSpeed];
    check(ratios.every((r) => r <= 1 + QUIRK_PCT_CAP / 100 + 0.01), `${d.id}：どの 能力も +${QUIRK_PCT_CAP}% を こえない（最大 ×${Math.max(...ratios).toFixed(2)}）`);
  }
  // 個体と かさねない
  const picks = { flying: { q: 'tough' as const, lv: 4 as const }, archer: { q: 'claw' as const, lv: 2 as const } };
  const p2 = picksWithoutLegendFamily(picks, comet);
  check(!('flying' in p2) && 'archer' in p2 && 'flying' in picks, '伝説の 系統の ふつうの 個体の えらびは はずす（かさねない。元は かえない）');
  check(picksWithoutLegendFamily(picks, null) === picks && picksWithoutLegendFamily({ archer: picks.archer }, comet).archer === picks.archer, '伝説が いない ときは そのまま');
}

// ── [10] つなぎ（ソース） ─────────────────
console.log('[10] つなぎ');
{
  const cw = src('catwars/components/CatWars.tsx');
  const begin = cw.slice(cw.indexOf('const beginBattle'), cw.indexOf('const handleSettle'));
  check(begin.indexOf('startSortie(formation)') > 0 && begin.indexOf('startSortie(formation)') < begin.indexOf('checkEncounter(') && begin.indexOf('checkEncounter(') < begin.indexOf('territory: territoryPick'), '出会いの 抽選は 出撃の 関門（startSortie）を 通ったあとに だけ');
  check(/territoryPick\.legend \? null : useLegendStore/.test(begin), '伝説の 戦いでは 出会いの 抽選を しない');
  check((cw.match(/setBattleTicket\(\{/g) ?? []).length === 5 && (cw.match(/setView\('battle'\)/g) ?? []).length === 3, '戦闘の きっぷを 作る 場所は beginBattle の 中だけ（伝説・パトロールの 戦いも 同じ 道）');
  check(/settleLegend\(/.test(cw) && /battleTicket\.territory\?\.legend/.test(cw), '伝説の 結果は settleLegend だけが 入れる');
  check(/legend \? LEGEND_BY_ID\[territoryPick\.legend\.id\]\.regions/.test(cw) && /setQuizSubtopics\(openUnits\)/.test(cw), '問題は 関係する 単元を まぜる（閉じた 単元は のぞく）');
  check(cw.includes("import('./legends/LegendParts')") && !/^import[^\n]*LegendParts/m.test(cw), '伝説の 画面の 部品は lazyScreen（ホームの JS に 入れない）');
  check(/setEncounter\(null\)/.test(cw.slice(cw.indexOf('const playLock'), cw.indexOf('/** 出撃の関門'))), '遊んでいる とちゅうで モードが 閉じたら 出会いの 演出も 消す');
  const bs = src('catwars/components/game/BattleScene.tsx');
  check(/applyLegendToConfig\(applyIndividualsToConfig\(tuned, picksWithoutLegendFamily/.test(bs) && /deployedLegend\(useLegendStore\.getState\(\), formation\)/.test(bs), 'BattleScene：試合の前に 1回 だけ 伝説の クセを かける');
  const sim = readdirSync(join(root, 'catwars/sim')).map((f) => src(`catwars/sim/${f}`)).join('\n');
  check(!/legend|useLegendStore/i.test(sim.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'sim は 伝説も ストアも 読まない');
  const versus = readdirSync(join(root, 'catwars/versus')).map((f) => src(`catwars/versus/${f}`)).join('\n') + src('catwars/components/versus/VersusParts.tsx');
  check(!/legends\/|useLegendStore/.test(versus), '対戦（versus）は 伝説を つかわない');
  const all = readdirSync(join(root, 'catwars/legends')).map((f) => code(`catwars/legends/${f}`)).join('\n') + code('catwars/store/useLegendStore.ts') + code('catwars/utils/settleLegend.ts') + code('catwars/components/legends/LegendParts.tsx');
  check(!/answerSync|createSyncedStorage|flushEvents|fetch\(|spendStamina|sanmonBattleCost|XMLHttpRequest|sendBeacon/.test(all), '伝説は 記録の送信・スタミナ・通信を 自分では しない（新しい 通信を 足さない）');
  const parts = code('catwars/components/legends/LegendParts.tsx');
  check(!/#[0-9a-fA-F]{3,8}\b|text-white\/|bg-black|text-\[1[01]px\]|text-\[\d\]px|setInterval|window\.confirm|alert\(/.test(parts), '画面は トークンと 部品だけ（16進の色・text-white/NN・12px 未満・setInterval・confirm なし）');
  check(!/data-testid=\{?`?[^\n]*legend-art-\$\{[^}]*\}`?[^\n]*aria-label/.test(parts) && !/aria-label=\{[^}]*def\.name/.test(parts.split('LegendEncounter')[0]), '出会う前の 画面の aria-label に 名前を 入れない');
  // 伝説の 戦いの 結果は 区画・章・遠征の 記録を さわらない
  const st = code('catwars/utils/settleLegend.ts');
  check(!/useTerritoryStore|useCampaignStore|useExpeditionStore|useIndividualStore/.test(st), '伝説の 結果は 区画の 勝ち・章の記録・遠征の星・救出に さわらない');
  check(/SAVE_KEYS\.legends/.test(src('catwars/store/useLegendStore.ts')) && /sanitizeLegends/.test(src('catwars/store/useLegendStore.ts')), 'ストアは SAVE_KEYS・sanitize を 通す');
  const ter = src('catwars/components/territory/TerritoryScreen.tsx');
  check(/<LegendSection/.test(ter) && /onFightLegend/.test(ter), '月の ちずに 伝説の まとまりが ある');
  check(/LegendPicker/.test(src('catwars/components/army/FormationScreen.tsx')) && /LegendDex/.test(src('catwars/components/collection/CollectionScreen.tsx')), '出撃メンバー・ずかんに 伝説が ある');
}

console.log(fails ? `\n✗ ${fails} 件 失敗` : '\n✓ 伝説の 試験は ぜんぶ 通った');
process.exit(fails ? 1 : 0);

// ── バランス（BALANCE=1） ─────────────────
async function balance(): Promise<void> {
  const RUNS = Number(process.env.RUNS ?? 4);
  const LEVELS = (process.env.LV ?? '1,6,12,24,40,60').split(',').map(Number);
  const MAXSEC = Number(process.env.MAXSEC ?? 300);
  const only = process.env.ONLY?.split(',');
  console.log(`伝説の バランス（6体 × レベル ${LEVELS.join('/')}・各 ${RUNS}回）  ふ＝ふつう と＝とかない（勝った数）`);
  for (const trial of [false, true]) {
    let w = 0, n = 0, ns = 0, prob = 0, probN = 0;
    const weak: string[] = [];
    for (const d of LEGENDS) {
      if (only && !only.includes(d.id)) continue;
      const line: string[] = []; let cw = 0, cn = 0;
      for (const lv of LEVELS) {
        const lo = lv <= 3 ? { ...loadoutForLevel(lv, chapterNoForLevel(lv)), formation: ['barbarian', 'archer', 'giant'] } : undefined;
        let a = 0, b = 0;
        for (let i = 0; i < RUNS; i++) {
          const x = playLegend(d.id, trial, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
          if (x.win) { a++; prob += x.problems; probN++; }
          if (playLegend(d.id, trial, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC }).win) b++;
        }
        w += a; n += RUNS; ns += b; cw += a; cn += RUNS;
        line.push(`Lv${lv} ふ${a}と${b}`);
      }
      if (cw / cn < (trial ? 0.2 : 0.3)) weak.push(d.id);
      console.log(`${trial ? '試' : '撃'} ${d.id.padEnd(9)} ${line.join(' | ')}  (${Math.round((100 * cw) / cn)}%)`);
    }
    const rate = w / Math.max(1, n);
    console.log(`${trial ? '試練' : '撃退戦'}：平均 ${Math.round(rate * 100)}%・勝つまでに 解いた 問題 ${probN ? (prob / probN).toFixed(1) : '-'}問`);
    check(ns === 0, `${trial ? '試練' : '撃退戦'}：「とかない」は どの 伝説・どの レベルでも 勝てない（勝った ${ns}回）`);
    if (trial) check(rate >= 0.45 && rate <= 0.65, `試練：「ふつう」の 勝率 ${Math.round(rate * 100)}%（45〜65%）`);
    else check(rate >= 0.6 && rate <= 0.8, `撃退戦：「ふつう」の 勝率 ${Math.round(rate * 100)}%（60〜80%）`);
    check(weak.length === 0, `${trial ? '試練' : '撃退戦'}：極端に 勝てない 伝説が 無い${weak.length ? `（${weak.join('・')}）` : ''}`);
    check(probN === 0 || prob / probN <= 18, `${trial ? '試練' : '撃退戦'}：勝つまでに 解いた 問題 平均 ${probN ? (prob / probN).toFixed(1) : '-'}問（18問いか）`);
  }
  // 仲間の 伝説を つれても「とかない」は 0%・解く 問題は クセなしの 8割より へらない（試練・撃退戦 どちらも）
  const LV2 = (process.env.LV2 ?? '6,12,24,40').split(',').map(Number);
  let base = 0, bn = 0, ns2 = 0, withL = 0, pb = 0, pbn = 0, pw = 0, pwn = 0;
  for (const d of LEGENDS) {
    if (only && !only.includes(d.id)) continue;
    for (const lv of LV2) {
      const fams = loadoutForLevel(lv, chapterNoForLevel(lv), 'normal').formation;
      // 伝説の 系統が 出撃の 枠に 入る（入らなければ かからない）
      for (let i = 0; i < Math.max(2, Math.floor(RUNS / 2)); i++) {
        const lo = { ...loadoutForLevel(lv, chapterNoForLevel(lv), 'normal'), formation: fams.includes(d.fam) ? fams : [...fams.slice(0, fams.length - 1), d.fam] };
        const a = playLegend(d.id, true, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC });
        const b = playLegend(d.id, true, lv, seedFor(i), { skill: NORMAL_SKILL, loadout: lo, maxSeconds: MAXSEC, legend: d });
        bn++; if (a.win) { base++; pb += a.problems; pbn++; }
        if (b.win) { withL++; pw += b.problems; pwn++; }
        if (playLegend(d.id, true, lv, seedFor(i), { skill: NO_SOLVE_SKILL, loadout: lo, maxSeconds: MAXSEC, legend: d }).win) ns2++;
      }
    }
  }
  const avgB = pbn ? pb / pbn : 0, avgW = pwn ? pw / pwn : 0;
  console.log(`試練（枠に 入れて 6体 ぜんぶ）：伝説なし ${Math.round((base / bn) * 100)}%（${avgB.toFixed(1)}問） → 伝説を つれる ${Math.round((withL / bn) * 100)}%（${avgW.toFixed(1)}問）`);
  check(ns2 === 0, `仲間の 伝説を つれても「とかない」は 0%（勝った ${ns2}回）`);
  check(avgB === 0 || avgW >= avgB * 0.8, `仲間の 伝説を つれても 勝つまでに 解く 問題は 伝説なしの 8割より へらない（${avgW.toFixed(1)} ≥ ${(avgB * 0.8).toFixed(1)}）`);
}
