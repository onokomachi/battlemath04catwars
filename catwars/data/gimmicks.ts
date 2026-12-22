// ── ステージの ギミックと ボスの 固有スキル（2026-12-17 先生の ねがい。docs/REBUILD_SPEC.md §15）──────────
//
// 「時間が たつと 起こる しかけ」（流星・火山・怪獣の群れ・宇宙嵐・ぬま・加速タイル・通路の変化）と
// 「ボスの 固有スキル」（サテライトキャノン・本部を うごかす・通行止めスプレー・ミサイル・毒スプレー・味方の 加速）を
// **データで 決める**（ここ）。動かす きまりは sim/stageFx.ts（決定的・乱数は 専用の DetRNG・Math.random なし）。
//
// ・試合の はじめに SimConfig.stageFx として わたす（sim の中で ストアを 読まない）。**同時対戦（PVP）・遠征・なかま・伝説・パトロールには かけない**
//   （呼ぶ側が わたさないだけ＝あとで 足せる作り。sim も PVP には 何もしない）。
// ・かならず「予告」が 先に 出る（warnMs。2〜3.4びょう）。予告の 印は 戦場に・短い 知らせは 細い帯に（BattleScene の FxLayer）。
// ・**⚡ は 問題カードだけ。** しかけは ⚡ を 増やさない・解かずに 勝てる 道を 作らない。
// ・「ゴリ押し（いちばん 強い 1系統を 数で）」は 第4章から 勝ちにくく、「相性（相手と しかけを 見て えらぶ・よける・指示）」は 勝ちやすい。数は scripts/stageFxBalance.ts で 決めた。

import type { EnemyUnitKind } from './campaign';

export type FxKind =
  /** ねらった 場所に 予告 → 落下（流星・サテライトキャノン・ミサイル・火山） */
  | 'strike'
  /** 予告 → しばらく 場所に とどまる（ぬま・毒・加速タイル）。中に いるあいだ ダメージ／速さが かわる */
  | 'zone'
  /** 予告 → 宇宙怪獣の群れが あらわれる（どちらの 味方でも ない） */
  | 'swarm'
  /** 予告 → しばらく 通れなくなる（通行止めスプレー・通路の 変化）。とぶ ネコは こえられる */
  | 'block'
  /** 予告 → こちらの 本部（コア）が べつの 場所に うつる */
  | 'warp'
  /** 予告 → 敵の 兵が はやくなる（味方スピードアップ） */
  | 'haste'
  /** 予告 → 戦場ぜんたいが 宇宙嵐（遠距離の こうげきが 弱まり、飛行が おそくなる） */
  | 'storm';

/** どこを ねらうか：spots＝きまった 場所を じゅんばんに（予告の 説明に 出せる）／cluster＝ネコが いちばん あつまっている ところ／core＝こちらの 本部／lane＝ネコの いる 段（たて）に そろえて */
export type FxAim = 'spots' | 'cluster' | 'core' | 'lane';
/** だれに 効くか：player＝ネコ側（建物を ふくむ）／enemy＝敵の 兵・基地／both＝どちらにも（中立の 怪獣も） */
export type FxSide = 'both' | 'player' | 'enemy';
export type FxArea = { kind: 'circle'; r: number } | { kind: 'rect'; w: number; h: number } | { kind: 'all' };

export interface FxDef {
  id: string;
  kind: FxKind;
  /** 章の しかけ（stage）か ボスの スキル（boss）か（画面の 札の 色分けに 使う） */
  source: 'stage' | 'boss';
  /** 画面の アイコン（ui/icons の IconName。データに 絵文字は 持たない） */
  icon: string;
  /** 短い 名前（作戦説明・戦場の 札） */
  name: string;
  /** 作戦説明に 出す 1行（「いつ・どこに・何が 起きるか」） */
  brief: string;
  /** こたえ方の ヒント 1行 */
  tip: string;
  /** 予告の 帯の 文（{where} は 場所の ことば。{n} は 何回め） */
  warn: string;
  /** はじめて 予告が 出る 時間（戦闘の はじめから。ミリびょう） */
  firstMs: number;
  /** くりかえす 間かく（0＝1回だけ） */
  everyMs: number;
  /** 予告の 長さ（この あいだに 戦場に 印が 出る） */
  warnMs: number;
  /** zone・block・haste・storm が つづく 長さ */
  holdMs?: number;
  side: FxSide;
  aim: FxAim;
  area: FxArea;
  /** aim=spots：場所の 一覧（回ごとに じゅんばんに めぐる。中心 = マスの 座標） */
  spots?: { x: number; y: number }[];
  /** aim=lane／cluster の とき 中心の x を えらぶ はんい（lane）。ネコの いる 段に y を そろえる */
  xBand?: { xMin: number; xMax: number };
  /** strike：1回の ダメージ（ネコ・敵の 兵・中立に） */
  dmg?: number;
  /** strike：建物への ダメージ倍率（なければ 建物には 当たらない） */
  bldMult?: number;
  /** strike・zone：空を とぶ 兵にも 当たるか（既定 true） */
  hitAir?: boolean;
  /** zone：中に いるあいだの 毎秒ダメージ */
  dps?: number;
  /** zone：中に いるあいだの 移動の 倍率（<1 おそい・>1 はやい。地上だけ） */
  slow?: number;
  /** storm：遠距離（射程 2 いじょう）の こうげきの 倍率 */
  rangedMult?: number;
  /** storm：空を とぶ 兵の 移動の 倍率 */
  airSlow?: number;
  /** haste：移動の 倍率 */
  speedUp?: number;
  /** swarm：出る 怪獣の 数 */
  count?: number;
  /** cluster：いくつ あつまって いれば ねらうか（既定 1） */
  minTargets?: number;
  /** warp：うつる 先は 自陣の はんいの 中で 今の 場所から 少なくとも これだけ 上下に はなれた 場所 */
  warpDy?: number;
  /** 区画の 主：ボス（敵の kind=boss）が いるあいだだけ。時間は ボスが 出た ときから 数える */
  needBoss?: boolean;
  /** 章ボスの 2だんめ（ほんき）：ボスの HP が 半分に なって から はじまる。時間は 変身した ときから 数える（CW-H 2026-12-21） */
  phase2?: boolean;
  /** よく きく ネコの 系統（作戦説明・想定プレイヤーが 使う）。CHARACTERS の id */
  counter?: string[];
}

export interface StageFxSet {
  /** 戦闘の はじめの 説明に 出す 小見出し（章の しかけ／ボスの スキル） */
  defs: FxDef[];
}

// ── ことば ─────────────────────────────────────────────────────────────

/** 戦場（28×16）の 場所を ことばに（「右下」「まん中」など） */
export function whereText(x: number, y: number): string {
  const col = x < 9 ? '左' : x < 19 ? 'まん中' : '右';
  const row = y < 5 ? '上' : y < 11 ? 'まん中' : '下';
  if (col === 'まん中' && row === 'まん中') return 'まん中';
  if (col === 'まん中') return `まん中の ${row}`;
  if (row === 'まん中') return `${col}の まん中`;
  return `${col}${row}`;
}

/** 予告の 文を 作る（{where}・{n} を うめる） */
export function fxWarnText(d: FxDef, x: number, y: number, n: number): string {
  return d.warn.replace('{where}', whereText(x, y)).replace('{n}', String(n));
}

/** 1回ごとの 場所の 説明（作戦説明用。spots の ある しかけだけ。「1かいめ 右上・2かいめ 右下」） */
export function spotsText(d: FxDef): string | null {
  if (d.aim !== 'spots' || !d.spots || d.spots.length === 0) return null;
  if (d.spots.length === 1) return whereText(d.spots[0].x, d.spots[0].y);
  return d.spots.slice(0, 4).map((s, i) => `${i + 1}かいめ ${whereText(s.x, s.y)}`).join('・');
}

// ── 数の まとめ（試験・画面が 読む）────────────────────────────────────────

/** 予告の 最低の 長さ（ミリびょう）。これより 短い 予告は 作らない（子どもの 反応時間。campaign.ts 冒頭の Kail 1991） */
export const FX_MIN_WARN_MS = 2000;
/** 同時に いる 怪獣（swarm）の 上限 */
export const FX_SWARM_CAP = 12;

// ── 章の しかけ（stage）───────────────────────────────────────────────

const stage = (d: Omit<FxDef, 'source'>): FxDef => ({ ...d, source: 'stage' });
const boss = (d: Omit<FxDef, 'source'>): FxDef => ({ ...d, source: 'boss' });

/** 章ごとの しかけ（ふつう・むずかしい・げきむず とも 同じ） */
export const CHAPTER_STAGE_FX: Record<string, FxDef[]> = {
  // 第1章は 操作を おぼえる 章。しかけは 無し
  ch1: [],
  ch2: [],
  // 第3章：はじめての 流星（やさしい 予告 つき）
  ch3: [
    stage({
      id: 'ch3-meteor', kind: 'strike', icon: 'comet', name: 'りゅうせい',
      brief: 'ときどき 流星が おちる。ねらわれる 場所には 赤い わく が 出るよ',
      tip: 'わくの 外に ネコを 出そう', warn: 'りゅうせいが {where}に おちる！',
      firstMs: 14000, everyMs: 13000, warnMs: 2600, side: 'both', aim: 'spots', area: { kind: 'circle', r: 1.9 },
      spots: [{ x: 11, y: 3 }, { x: 11, y: 12 }, { x: 11, y: 7 }], dmg: 5,
    }),
  ],
  // 第4章：流星ぐん。ネコが あつまっている ところを ねらう
  ch4: [
    stage({
      id: 'ch4-meteor', kind: 'strike', icon: 'comet', name: 'りゅうせいぐん',
      brief: '14びょうごとに、ネコが 3ひき いじょう あつまっている ところへ 流星が おちる。まとめて やられるよ',
      tip: 'わくが 出たら その 外へ ネコを うごかそう。ならべる 場所を ばらけると 安全',
      warn: '{n}かいめの りゅうせいは {where}に おちる！',
      firstMs: 10000, everyMs: 14000, warnMs: 2400, side: 'both', aim: 'cluster', area: { kind: 'circle', r: 1.7 }, dmg: 30, minTargets: 3,
    }),
  ],
  // 第5章：橋の たもとから 宇宙怪獣の 群れ。だれの 味方でも ない
  ch5: [
    stage({
      id: 'ch5-swarm', kind: 'swarm', icon: 'swarm', name: 'うちゅうかいじゅうの むれ',
      brief: '25びょうごとに、橋の 上か 下に 宇宙怪獣の 群れが あらわれる。ネコにも 敵にも おそいかかるよ',
      tip: '群れは 弱いけど 数が 多い。ひろく こうげきできる 魔法系・ばくはつ系が 強い',
      warn: '{where}の 橋に かいじゅうの むれ！',
      firstMs: 16000, everyMs: 25000, warnMs: 2600, side: 'both', aim: 'spots', area: { kind: 'circle', r: 1.2 },
      spots: [{ x: 15, y: 3 }, { x: 15, y: 12 }], count: 5, counter: ['magic', 'bomber'],
    }),
  ],
  // 第6章：沼が ひろがる（ステージ変化）。入ると おそくなって ダメージ
  ch6: [
    stage({
      id: 'ch6-swamp', kind: 'zone', icon: 'swamp', name: 'ぬまの ひろがり',
      brief: '14びょうごとに 沼が ひろがる。入ると とても おそくなって すこしずつ ダメージ。10びょうで もとに もどる',
      tip: 'とぶ ネコは 沼に はまらない。ほかの ネコは 沼を よけて 左右の はしを 通ろう',
      warn: '{where}に ぬまが ひろがる！',
      firstMs: 12000, everyMs: 15000, warnMs: 2600, holdMs: 10000, side: 'both', aim: 'spots', area: { kind: 'rect', w: 8, h: 4 },
      spots: [{ x: 14, y: 3 }, { x: 14, y: 12 }, { x: 14, y: 7 }], dps: 7, slow: 0.4, counter: ['flying'],
    }),
  ],
  // 第7章：宇宙嵐（遠距離が よわる・空の ネコが おそい）
  ch7: [
    stage({
      id: 'ch7-storm', kind: 'storm', icon: 'storm', name: 'うちゅうあらし',
      brief: '30びょうごとに 9びょう 宇宙嵐が ふく。遠距離の こうげきが 4わりへり、空を とぶ ネコが おそくなる',
      tip: 'あらしの あいだは 近接と タンクが かつやく。遠距離は 嵐が 終わるまで まとう',
      warn: 'うちゅうあらしが くる！ えんきょりが よわくなるよ',
      firstMs: 20000, everyMs: 30000, warnMs: 3000, holdMs: 9000, side: 'both', aim: 'spots', area: { kind: 'all' },
      spots: [{ x: 14, y: 8 }], rangedMult: 0.6, airSlow: 0.55, counter: ['barbarian', 'giant'],
    }),
  ],
  // 第8章：中央を 一掃する 火山・迷宮の 通路・加速タイル
  ch8: [
    stage({
      id: 'ch8-volcano', kind: 'strike', icon: 'volcano', name: 'かざんの ふんか',
      brief: '34びょうごとに まん中の 道が ふんかする。地面の ネコは ほぼ たおれる（空は ぶじ）。予告が 出たら まん中から はなれよう',
      tip: 'ふんかの 前に まん中を ぬけるか、手前で たいきしよう（ネコを タップ→たいき）',
      warn: 'かざんが ふんか する！ まん中から はなれて！',
      firstMs: 24000, everyMs: 34000, warnMs: 3400, side: 'both', aim: 'spots', area: { kind: 'rect', w: 6, h: 16 },
      spots: [{ x: 14, y: 8 }], dmg: 120, hitAir: false, counter: ['flying'],
    }),
    stage({
      id: 'ch8-maze', kind: 'block', icon: 'maze', name: 'めいろの つうろ',
      brief: '20びょうごとに 通路が かわる。上の 道と 下の 道が こうごに 岩で ふさがれる',
      tip: 'ふさがる 前に 通れる 道を えらぼう。とぶ ネコは 岩を こえられる',
      warn: '{where}の 道が ふさがる！',
      firstMs: 16000, everyMs: 20000, warnMs: 2400, holdMs: 16000, side: 'both', aim: 'spots', area: { kind: 'rect', w: 3, h: 5 },
      spots: [{ x: 14, y: 3 }, { x: 14, y: 12 }], counter: ['flying'],
    }),
    stage({
      id: 'ch8-boost', kind: 'zone', icon: 'boost', name: 'かそくタイル',
      brief: 'まん中の 帯に かそくタイルが ならぶ。上を 通ると はやくなる（敵も）',
      tip: 'タイルで はやくなる 敵の 波が 来る。おいついて こうげきできる 遠距離を まぜよう',
      warn: 'かそくタイルが ならんだ',
      firstMs: 1000, everyMs: 0, warnMs: 2000, holdMs: 3_600_000, side: 'both', aim: 'spots', area: { kind: 'rect', w: 3, h: 16 },
      spots: [{ x: 19, y: 8 }], slow: 1.6,
    }),
  ],
};

// ── 章の ボスの 固有スキル（boss）──────────────────────────────────────────

export const CHAPTER_BOSS_FX: Record<string, FxDef[]> = {
  ch1: [],
  // ふたごの 見はり：ライトで 上と 下を こうごに てらす
  ch2: [
    boss({
      id: 'ch2-light', kind: 'strike', icon: 'target', name: 'みはりライト',
      brief: 'ふたごの ライトが 上と 下を こうごに てらす。てらされた 場所に いると ダメージ',
      tip: '光の わくが 出たら よけよう',
      warn: '{where}を ライトが てらす！',
      firstMs: 18000, everyMs: 16000, warnMs: 2600, side: 'player', aim: 'spots', area: { kind: 'circle', r: 1.8 },
      spots: [{ x: 11, y: 3 }, { x: 11, y: 12 }], dmg: 22,
    }),
  ],
  ch3: [
    boss({
      id: 'ch3-missile', kind: 'strike', icon: 'missile', name: 'いん石ミサイル',
      brief: 'ロックニャンが いん石ミサイルを うつ。ネコが あつまっている ところを ねらうよ',
      tip: 'ネコを 1ヶ所に あつめすぎない',
      warn: 'いん石ミサイル！ {where}に おちる！',
      firstMs: 24000, everyMs: 22000, warnMs: 2600, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 1.5 }, dmg: 8,
    }),
  ],
  // ヨロイニャン：通行止めスプレー
  ch4: [
    boss({
      id: 'ch4-spray', kind: 'block', icon: 'spray', name: 'つうこうどめ スプレー',
      brief: 'ヨロイニャンが 25びょうごとに スプレーで 道を ふさぐ（12びょう）。ネコが おおい 段の 前が ふさがるよ',
      tip: 'とぶ ネコは こえられる。ふさがれたら 前に でずに 後ろから 遠距離で うとう',
      warn: '{where}の 道を ヨロイニャンが ふさぐ！',
      firstMs: 28000, everyMs: 25000, warnMs: 2400, holdMs: 12000, side: 'both', aim: 'lane', area: { kind: 'rect', w: 2, h: 6 },
      xBand: { xMin: 9, xMax: 13 }, counter: ['flying', 'archer'],
    }),
    boss({
      id: 'ch4-charge', kind: 'haste', icon: 'boost', name: 'とっげき ごうれい',
      brief: 'ヨロイニャンが 22びょうごとに 6びょう、敵の ぜんぶを 1.5ばいの はやさに する',
      tip: 'とっげきの あいだは かたい ネコ（タンク）で うけて、おわったら はんげき',
      warn: 'ヨロイニャンが とっげき ごうれい！',
      firstMs: 20000, everyMs: 22000, warnMs: 2400, holdMs: 6000, side: 'enemy', aim: 'spots', area: { kind: 'all' },
      spots: [{ x: 24, y: 7 }], speedUp: 1.5, counter: ['giant'],
    }),
  ],
  // ブリッジャ：どく スプレー
  ch5: [
    boss({
      id: 'ch5-poison', kind: 'zone', icon: 'poison', name: 'どくスプレー',
      brief: 'ブリッジャが 16びょうごとに、ネコが あつまっている ところへ どくを まく（10びょう）。どくの 中の 地面の ネコは ダメージを うける（空は ぶじ）',
      tip: 'わくが 出たら ネコを ばらけよう。どくが 消えるまで まつか、とぶ ネコ・遠距離で はなれて たたかおう',
      warn: '{where}に どくスプレー！',
      firstMs: 22000, everyMs: 16000, warnMs: 2400, holdMs: 10000, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 2.2 },
      dps: 12, hitAir: false, counter: ['flying', 'archer', 'healer'],
    }),
  ],
  // グラビニャ：本部を うごかす
  ch6: [
    boss({
      id: 'ch6-warp', kind: 'warp', icon: 'warp', name: 'じゅうりょく ワープ',
      brief: 'グラビニャが 45びょうごとに こちらの 本部（コア）を べつの 場所へ うつす。ネコを 出せる 場所も うつる',
      tip: 'うつる 先の わくを 見て、キャンプを おいて 出す 場所を ふやそう',
      warn: '本部が {where}に ワープする！',
      firstMs: 30000, everyMs: 45000, warnMs: 3200, side: 'player', aim: 'core', area: { kind: 'rect', w: 2, h: 2 }, warpDy: 4,
    }),
  ],
  // アステロ：サテライトキャノン
  ch7: [
    boss({
      id: 'ch7-satellite', kind: 'strike', icon: 'satellite', name: 'サテライトキャノン',
      brief: 'アステロが 17びょうごとに サテライトキャノンで ネコの いちばん あつまっている ところを ねらう。いたい！',
      tip: '赤い わくが 出たら そこに いる ネコを うごかそう（ネコを タップ→行き先を タップ）',
      warn: 'サテライトキャノン！ {where}を ねらっている！',
      firstMs: 22000, everyMs: 17000, warnMs: 2800, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 1.5 }, dmg: 80, minTargets: 1,
    }),
  ],
  // クロマント：味方の 加速・ミサイル
  ch8: [
    boss({
      id: 'ch8-haste', kind: 'haste', icon: 'boost', name: 'ぜんぐん かそく',
      brief: 'クロマントが 24びょうごとに 7びょう 敵の ぜんぶを 1.5ばいの はやさに する',
      tip: '加速中は 壁と タンクで うけとめて、おわったら はんげき',
      warn: 'クロマントが ぜんぐんを かそくする！',
      firstMs: 30000, everyMs: 24000, warnMs: 2400, holdMs: 7000, side: 'enemy', aim: 'spots', area: { kind: 'all' },
      spots: [{ x: 24, y: 7 }], speedUp: 1.5, counter: ['giant'],
    }),
    boss({
      id: 'ch8-missile', kind: 'strike', icon: 'missile', name: 'ミサイル',
      brief: 'クロマントが 20びょうごとに こちらの 本部の ちかくへ ミサイルを うつ',
      tip: '本部の まわりに ネコを あつめすぎない。たてものも すこし ダメージ',
      warn: 'ミサイル！ 本部の ちかくに おちる！',
      firstMs: 26000, everyMs: 20000, warnMs: 2600, side: 'player', aim: 'core', area: { kind: 'circle', r: 1.9 }, dmg: 60, bldMult: 0.4,
    }),
  ],
};

// ── 章ボスの 2だんめ（変身。第5〜8章。2026-12-21 先生の ねがい：後半の 手ごたえ）──────────────────────
//
// 章の ボス（敵の 大将）の HP（敵の 基地の HP の 合計・または 親衛隊の ボス）が 半分に なると「ボスが ほんきに なった！」。
// 予告の 2びょう いじょう あとから 新しい スキルが 1〜2つ ふえる（phase2＝変身から 時間を 数える）。
// 後半の 章ほど 予告から 発動までが 短い（第5章 2.8びょう → 第8章 2.0びょう。FX_MIN_WARN_MS は 下回らない）。
// 第1〜4章・区画の 主・遠征・伝説・パトロール・なかま・対戦には ない。

export const CHAPTER_BOSS_PHASE2_FX: Record<string, FxDef[]> = {
  ch5: [
    boss({
      id: 'ch5-p2-toll', kind: 'block', icon: 'spray', name: 'つうこうりょう ゲート',
      brief: 'ブリッジャが ほんきに なると、橋の 入口に ゲートを おろす（12びょう）。ネコが おおい 段の 前が ふさがるよ',
      tip: 'とぶ ネコは こえられる。ふさがれたら 遠距離で ゲートの むこうを うとう',
      warn: '{where}の 橋に ゲートが おりる！',
      firstMs: 2000, everyMs: 20000, warnMs: 2800, holdMs: 12000, side: 'both', aim: 'lane', area: { kind: 'rect', w: 2, h: 6 },
      xBand: { xMin: 12, xMax: 16 }, phase2: true, counter: ['flying', 'archer'],
    }),
    boss({
      id: 'ch5-p2-rain', kind: 'strike', icon: 'missile', name: 'どくの あめ',
      brief: 'ブリッジャが ほんきに なると、ネコが あつまっている ところへ どくの あめを ふらせる',
      tip: 'わくが 出たら ネコを ばらけよう',
      warn: '{where}に どくの あめ！',
      firstMs: 8000, everyMs: 15000, warnMs: 2800, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 1.6 }, dmg: 40, minTargets: 2, phase2: true,
    }),
  ],
  ch6: [
    boss({
      id: 'ch6-p2-gravity', kind: 'strike', icon: 'satellite', name: 'じゅうりょく ばくだん',
      brief: 'グラビニャが ほんきに なると、ネコが あつまっている ところへ じゅうりょく ばくだんを おとす',
      tip: 'わくが 出たら その 外へ ネコを うごかそう',
      warn: '{where}に じゅうりょく ばくだん！',
      firstMs: 2000, everyMs: 13000, warnMs: 2500, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 1.7 }, dmg: 60, minTargets: 2, phase2: true,
    }),
    boss({
      id: 'ch6-p2-rush', kind: 'haste', icon: 'boost', name: 'ぜんぐん とつげき',
      brief: 'グラビニャが ほんきに なると、敵の ぜんぶを 1.5ばいの はやさに する（6びょう）',
      tip: 'とっげきの あいだは かたい ネコ（タンク）で うけて、おわったら はんげき',
      warn: 'グラビニャが ぜんぐんを とつげきさせる！',
      firstMs: 9000, everyMs: 18000, warnMs: 2500, holdMs: 6000, side: 'enemy', aim: 'spots', area: { kind: 'all' },
      spots: [{ x: 24, y: 7 }], speedUp: 1.5, phase2: true, counter: ['giant'],
    }),
  ],
  ch7: [
    boss({
      id: 'ch7-p2-double', kind: 'strike', icon: 'satellite', name: 'ダブル サテライト',
      brief: 'アステロが ほんきに なると、サテライトキャノンを もう1つ うつ。こんどは こちらの 本部の ちかく',
      tip: '本部の まわりに ネコを あつめすぎない',
      warn: 'ダブル サテライト！ 本部の ちかくを ねらっている！',
      firstMs: 2000, everyMs: 11000, warnMs: 2300, side: 'player', aim: 'core', area: { kind: 'circle', r: 1.9 }, dmg: 95, bldMult: 0.5, phase2: true,
    }),
    boss({
      id: 'ch7-p2-rage', kind: 'haste', icon: 'boost', name: 'いかりの かそく',
      brief: 'アステロが ほんきに なると、敵の ぜんぶを 1.6ばいの はやさに する（8びょう）',
      tip: '加速中は 壁と タンクで うけとめて、おわったら はんげき',
      warn: 'アステロが いかりの かそく！',
      firstMs: 9000, everyMs: 16000, warnMs: 2300, holdMs: 8000, side: 'enemy', aim: 'spots', area: { kind: 'all' },
      spots: [{ x: 24, y: 7 }], speedUp: 1.6, phase2: true, counter: ['giant'],
    }),
  ],
  ch8: [
    boss({
      id: 'ch8-p2-wrath', kind: 'strike', icon: 'satellite', name: 'こうていの いかり',
      brief: 'クロマントが ほんきに なると、ネコの あつまっている ところへ 大きな ひかりを おとす。とても いたい！',
      tip: '赤い わくが 出たら そこに いる ネコを すぐに うごかそう',
      warn: 'こうていの いかり！ {where}を ねらっている！',
      firstMs: 2000, everyMs: 10000, warnMs: 2000, side: 'player', aim: 'cluster', area: { kind: 'circle', r: 1.6 }, dmg: 120, minTargets: 1, phase2: true,
    }),
    boss({
      id: 'ch8-p2-wall', kind: 'block', icon: 'maze', name: 'ぎんがの かべ',
      brief: 'クロマントが ほんきに なると、まん中の 道に かべを たてる（12びょう）',
      tip: 'とぶ ネコは こえられる。ふさがれたら 後ろから 遠距離で うとう',
      warn: '{where}に ぎんがの かべ！',
      firstMs: 8000, everyMs: 18000, warnMs: 2000, holdMs: 12000, side: 'both', aim: 'lane', area: { kind: 'rect', w: 2, h: 6 },
      xBand: { xMin: 10, xMax: 15 }, phase2: true, counter: ['flying', 'archer'],
    }),
  ],
};

// ── 区画の 主（15人）の スキル（boss・1人 1つ。needBoss＝主が 出てから）────────────────

export const REGION_BOSS_FX: Record<string, FxDef> = {
  bignum: boss({
    id: 'r-bignum', kind: 'strike', icon: 'missile', name: 'おおきな ミサイル',
    brief: 'オクチョウにゃが 大きな ミサイルを うつ（予告つき・おおはば）', tip: '予告の わくの 外へ ネコを ずらそう',
    warn: '大きな ミサイル！ {where}に おちる！', firstMs: 6000, everyMs: 18000, warnMs: 2600, side: 'player', aim: 'cluster',
    area: { kind: 'circle', r: 2.0 }, dmg: 70, needBoss: true,
  }),
  graph: boss({
    id: 'r-graph', kind: 'storm', icon: 'storm', name: 'なみの あらし',
    brief: 'グラフィにゃが 波の あらしを おこす。遠距離が よわる', tip: '近接と タンクで たたかおう',
    warn: 'あらしが くる！ 遠距離が よわくなるよ', firstMs: 6000, everyMs: 28000, warnMs: 3000, holdMs: 9000, side: 'both', aim: 'spots',
    area: { kind: 'all' }, spots: [{ x: 14, y: 8 }], rangedMult: 0.45, airSlow: 0.6, needBoss: true, counter: ['barbarian', 'giant'],
  }),
  div1: boss({
    id: 'r-div1', kind: 'block', icon: 'spray', name: 'わりきりの かべ',
    brief: 'ワリカンにゃが 道を 2つに わる かべを つくる', tip: 'とぶ ネコは こえられる。遠くから うとう',
    warn: '{where}の 道が わられる！', firstMs: 6000, everyMs: 24000, warnMs: 2400, holdMs: 11000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 2, h: 6 }, xBand: { xMin: 10, xMax: 14 }, needBoss: true, counter: ['flying', 'archer'],
  }),
  angle: boss({
    id: 'r-angle', kind: 'strike', icon: 'satellite', name: 'かくどの ビーム',
    brief: 'カクドにゃが ネコの あつまった ところを ビームで ねらう', tip: 'わくが 出たら ネコを うごかそう',
    warn: 'ビーム！ {where}を ねらっている！', firstMs: 6000, everyMs: 16000, warnMs: 2800, side: 'player', aim: 'cluster',
    area: { kind: 'circle', r: 1.4 }, dmg: 85, needBoss: true,
  }),
  suihei: boss({
    id: 'r-suihei', kind: 'block', icon: 'spray', name: 'せんろの しゃだん',
    brief: 'ヘイコにゃが 線路を ふさぐ（よこに ならんだ かべ）', tip: 'とぶ ネコは こえられる',
    warn: '{where}の 線路が ふさがる！', firstMs: 6000, everyMs: 22000, warnMs: 2400, holdMs: 10000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 3, h: 4 }, xBand: { xMin: 10, xMax: 14 }, needBoss: true, counter: ['flying', 'archer'],
  }),
  decimal: boss({
    id: 'r-decimal', kind: 'swarm', icon: 'swarm', name: 'てんてん かいじゅう',
    brief: 'テンテンにゃが 小さな 怪獣を たくさん よぶ', tip: 'まとめて たおせる 魔法系・ばくはつ系が 強い',
    warn: '{where}に かいじゅうの むれ！', firstMs: 6000, everyMs: 22000, warnMs: 2400, side: 'both', aim: 'spots',
    area: { kind: 'circle', r: 1.2 }, spots: [{ x: 16, y: 4 }, { x: 16, y: 11 }], count: 4, needBoss: true, counter: ['magic', 'bomber'],
  }),
  div2: boss({
    id: 'r-div2', kind: 'warp', icon: 'warp', name: 'わりこみ ワープ',
    brief: 'ワリザンにゃが こちらの 本部を べつの 場所へ うつす', tip: 'キャンプを おいて 出せる 場所を ふやそう',
    warn: '本部が {where}に ワープする！', firstMs: 8000, everyMs: 40000, warnMs: 3200, side: 'player', aim: 'core',
    area: { kind: 'rect', w: 2, h: 2 }, warpDy: 4, needBoss: true,
  }),
  rounding: boss({
    id: 'r-rounding', kind: 'strike', icon: 'comet', name: 'ざっくり ばくげき',
    brief: 'ガイスーにゃが ざっくり ひろい 範囲を ばくげき', tip: 'わくの 外へ ネコを ずらそう',
    warn: 'ばくげき！ {where}あたりに おちる！', firstMs: 6000, everyMs: 18000, warnMs: 2600, side: 'player', aim: 'cluster',
    area: { kind: 'circle', r: 2.6 }, dmg: 55, needBoss: true,
  }),
  calcrules: boss({
    id: 'r-calcrules', kind: 'block', icon: 'maze', name: 'カッコの かべ',
    brief: 'カッコにゃが カッコの かたちの かべを つくる', tip: 'とぶ ネコは こえられる。まわりこもう',
    warn: '{where}に カッコの かべ！', firstMs: 6000, everyMs: 23000, warnMs: 2400, holdMs: 11000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 2, h: 5 }, xBand: { xMin: 10, xMax: 14 }, needBoss: true, counter: ['flying', 'archer'],
  }),
  area: boss({
    id: 'r-area', kind: 'zone', icon: 'poison', name: 'スクエア どく',
    brief: 'メンセキにゃが 四角い どくの ゆかを つくる（地面の ネコだけ）', tip: 'とぶ ネコ・遠距離で はなれて たたかおう',
    warn: '{where}に どくの ゆか！', firstMs: 6000, everyMs: 20000, warnMs: 2400, holdMs: 9000, side: 'player', aim: 'lane',
    area: { kind: 'rect', w: 4, h: 4 }, xBand: { xMin: 10, xMax: 15 }, dps: 15, hitAir: false, needBoss: true, counter: ['flying', 'archer', 'healer'],
  }),
  decmuldiv: boss({
    id: 'r-decmuldiv', kind: 'haste', icon: 'boost', name: 'ぜんぐん かそく',
    brief: 'ショウスウにゃが 敵の ぜんぶを はやくする', tip: '加速中は タンクで うけて、おわったら はんげき',
    warn: 'ぜんぐんが かそくする！', firstMs: 6000, everyMs: 22000, warnMs: 2400, holdMs: 7000, side: 'enemy', aim: 'spots',
    area: { kind: 'all' }, spots: [{ x: 24, y: 7 }], speedUp: 1.5, needBoss: true, counter: ['giant'],
  }),
  fraction: boss({
    id: 'r-fraction', kind: 'zone', icon: 'swamp', name: 'ピースの ぬま',
    brief: 'ブンスウにゃが 沼を ふたつに わけて つくる（おそくなる）', tip: 'とぶ ネコは はまらない。沼を よけよう',
    warn: '{where}に ぬまが できる！', firstMs: 6000, everyMs: 20000, warnMs: 2400, holdMs: 10000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 4, h: 4 }, xBand: { xMin: 10, xMax: 15 }, dps: 6, slow: 0.4, needBoss: true, counter: ['flying'],
  }),
  change: boss({
    id: 'r-change', kind: 'zone', icon: 'boost', name: 'かぜの かそくタイル',
    brief: 'カワリにゃが 風の かそくタイルを ならべる（敵も はやくなる）', tip: 'はやい 敵に おいつける 遠距離を まぜよう',
    warn: '{where}に かそくタイル！', firstMs: 6000, everyMs: 24000, warnMs: 2400, holdMs: 12000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 5, h: 4 }, xBand: { xMin: 12, xMax: 18 }, slow: 1.7, needBoss: true,
  }),
  solid: boss({
    id: 'r-solid', kind: 'block', icon: 'maze', name: 'キューブの かべ',
    brief: 'ハコにゃが 四角い かべを ならべて 道を ふさぐ', tip: 'とぶ ネコは こえられる。ふさがれたら まつ',
    warn: '{where}の 道が ふさがる！', firstMs: 6000, everyMs: 23000, warnMs: 2400, holdMs: 11000, side: 'both', aim: 'lane',
    area: { kind: 'rect', w: 3, h: 4 }, xBand: { xMin: 11, xMax: 15 }, needBoss: true, counter: ['flying', 'archer'],
  }),
  ratio: boss({
    id: 'r-ratio', kind: 'haste', icon: 'boost', name: 'ばいばい かそく',
    brief: 'バイにゃが 敵の ぜんぶを 2ばいに はやくする（みじかい あいだ）', tip: 'かたい タンクで うけよう',
    warn: 'ばいばい かそく！', firstMs: 6000, everyMs: 20000, warnMs: 2400, holdMs: 5000, side: 'enemy', aim: 'spots',
    area: { kind: 'all' }, spots: [{ x: 24, y: 7 }], speedUp: 1.7, needBoss: true, counter: ['giant'],
  }),
};

// ── 第4章からの 手ごわさ（敵の 兵の HP・こうげきの 倍率。キャンペーンの 章だけ）──────────────────
//
// 「ふつうに つよい 兵を ならべる」だけでは 勝てなく する（ゴリ押し 3割・相性 8割）ための 土台。
// しかけ・スキル（上）が 「どう うごくか」を 決め、これは「どれだけ かたいか」。**遠征・なかま・区画・伝説・パトロール・対戦には かけない**
// （effectiveDifficulty＝キャンペーンの 章だけが 使う。docs/REBUILD_SPEC.md §15）。

export const STAGE_PRESSURE: Record<string, number> = {
  ch1: 1, ch2: 1, ch3: 0.925, ch4: 1.22, ch5: 1.25, ch6: 1.66, ch7: 1.27, ch8: 1.49,
};
/**
 * むずかしい・げきむず の 倍率（2026-12-21 CW-H）。この 2段は もともと HP・こうげき・出る はやさが 上がっていて、
 * ふつうの 後半（上の 数）を そのまま かけると 正確さの 差（げきむず）が 出なく なる＝第5〜8章は 前の 数の まま。
 */
export const STAGE_PRESSURE_UPPER_TIERS: Record<string, number> = {
  ch1: 1, ch2: 1, ch3: 1, ch4: 1.23, ch5: 1.07, ch6: 1.45, ch7: 1, ch8: 1.2,
};
/** その章・その段の 倍率（ふつう＝STAGE_PRESSURE・むずかしい／げきむず＝STAGE_PRESSURE_UPPER_TIERS） */
export const stagePressureFor = (chapterId: string, tier: 'normal' | 'hard' | 'extreme' = 'normal'): number =>
  (tier === 'normal' ? STAGE_PRESSURE : STAGE_PRESSURE_UPPER_TIERS)[chapterId] ?? 1;

// ── 呼びだし（画面・想定プレイヤー・試験が 使う）──────────────────────────────

/** 章の しかけ＋ボスの スキル（章の ふつう・むずかしい・げきむず）。無ければ 空 */
export function stageFxForChapter(chapterId: string): FxDef[] {
  return [...(CHAPTER_STAGE_FX[chapterId] ?? []), ...(CHAPTER_BOSS_FX[chapterId] ?? []), ...(CHAPTER_BOSS_PHASE2_FX[chapterId] ?? [])];
}

/** 区画の 主の スキル（主の 戦いだけ。区画の 戦い・伝説・遠征・なかま・パトロール・対戦 には かけない） */
export function stageFxForRegionBoss(regionKey: string): FxDef[] {
  const d = REGION_BOSS_FX[regionKey];
  return d ? [d] : [];
}

/** 全部の 定義（試験用） */
export function allFxDefs(): FxDef[] {
  return [
    ...Object.values(CHAPTER_STAGE_FX).flat(), ...Object.values(CHAPTER_BOSS_FX).flat(), ...Object.values(CHAPTER_BOSS_PHASE2_FX).flat(),
    ...Object.values(REGION_BOSS_FX),
  ];
}

/** 敵の 種類ごとの「こたえ方」（作戦説明の 1行。ENEMY_TRAIT_NOTE の かわりに 戦闘の 説明で 使う 短い 版） */
export const ENEMY_COUNTER_LINE: Partial<Record<EnemyUnitKind, string>> = {
  flyer: 'そらを とぶ 敵には 近接が とどかない。遠距離・魔法で',
  guard: 'たてロボには 魔法が よく きく',
  medic: 'しゅうりドローンは 先に たおそう（敵を タップ）',
  kamikaze: 'ばくだんロボは とどく 前に 遠距離で',
};
