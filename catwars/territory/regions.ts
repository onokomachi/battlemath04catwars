/**
 * 月の ちずの 15区画（2026-12-14 先生と決めた。docs/REBUILD_SPEC.md §10）。
 *
 * 区画の key は 単元の key（kit の SANMON_UNITS＝learn/gradePack.ts の PACK_UNITS）と おなじ。**ひらく条件は kit の sanmonUnits が決める**（territory/core.ts）。
 * ここに 書くのは 名前・戦う場所（章の戦場）・週の敵・主の名前だけ（数は 決めない）。
 * 主の絵（先生の 絵。2026-12-14 に 14人ぶん・suihei は まだ）：`public/assets/sprites/pop/rivals/<区画の key>.webp` があれば それを出し、無ければ 章のボスの絵を 色ちがいで 出す（territory/BossArt.tsx）。
 */
import { PACK_UNITS } from '../learn/gradePack';
import type { EnemyUnitKind } from '../data/campaign';

export interface RegionDef {
  /** 区画の key＝単元の key（PACK_UNITS） */
  key: string;
  /** 区画の 名前（月の 地形） */
  name: string;
  /** 区画の 主の 名前 */
  boss: string;
  /** 戦う 場所（第n章の 戦場。第1章は 守りが 無いので 使わない） */
  chapterNo: number;
  /** その区画の 週の 敵（章の ふつう の敵に 足す1種） */
  extra: EnemyUnitKind;
  /** 章のボスの絵を 色ちがいにするとき（hue-rotate の 角度） */
  hue: number;
}

export const REGIONS: readonly RegionDef[] = [
  { key: 'bignum',   name: 'ギガ高原',                 boss: 'オクチョウにゃ', chapterNo: 2, extra: 'shooter',  hue: 20 },
  { key: 'graph',    name: 'ウェーブ谷',               boss: 'グラフィにゃ',   chapterNo: 3, extra: 'medic',   hue: 60 },
  { key: 'div1',     name: 'スプリット砂丘',           boss: 'ワリカンにゃ',   chapterNo: 4, extra: 'medic',    hue: 100 },
  { key: 'angle',    name: 'アングル・クレーター',     boss: 'カクドにゃ',     chapterNo: 5, extra: 'kamikaze', hue: 140 },
  { key: 'suihei',   name: 'パラレル線路',             boss: 'ヘイコにゃ',     chapterNo: 6, extra: 'guard',    hue: 180 },
  { key: 'decimal',  name: 'ドット湖',                 boss: 'テンテンにゃ',   chapterNo: 7, extra: 'guard',    hue: 220 },
  { key: 'div2',     name: 'ダブルスプリット峡谷',     boss: 'ワリザンにゃ',   chapterNo: 8, extra: 'shooter',  hue: 260 },
  { key: 'rounding', name: 'ザックリ岬',               boss: 'ガイスーにゃ',   chapterNo: 2, extra: 'runner',   hue: 300 },
  { key: 'calcrules', name: 'カッコ迷路',              boss: 'カッコにゃ',     chapterNo: 3, extra: 'medic',    hue: 340 },
  { key: 'area',     name: 'スクエア平原',             boss: 'メンセキにゃ',   chapterNo: 4, extra: 'kamikaze', hue: 40 },
  { key: 'decmuldiv', name: 'ドットミックス鉱山',      boss: 'ショウスウにゃ', chapterNo: 5, extra: 'medic',      hue: 80 },
  { key: 'fraction', name: 'ピース森（月の結晶の森）', boss: 'ブンスウにゃ',   chapterNo: 6, extra: 'guard',    hue: 120 },
  { key: 'change',   name: 'チェンジ風の丘',           boss: 'カワリにゃ',     chapterNo: 7, extra: 'shooter',  hue: 160 },
  { key: 'solid',    name: 'キューブ遺跡',             boss: 'ハコにゃ',       chapterNo: 8, extra: 'runner',   hue: 200 },
  { key: 'ratio',    name: 'バイバイ塔',               boss: 'バイにゃ',       chapterNo: 2, extra: 'medic',    hue: 240 },
];

export const REGION_BY_KEY: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.key, r]));

/** 単元の名前（PACK_UNITS）。画面に 小さく 出す */
export const regionUnitName = (key: string): string => PACK_UNITS.find((u) => u.key === key)?.name ?? key;
/** 区画の 単元アプリの id */
export const regionAppId = (key: string): string | undefined => PACK_UNITS.find((u) => u.key === key)?.appId;
