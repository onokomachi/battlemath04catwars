/**
 * 負けたあとの ひとことヒント（1つだけ）。その戦いで 起きたことから えらぶ（2026-12-22）。
 * 責める ことば・正答率・「まちがえたから」は 出さない。材料は 画面が もつ 戦いの 状態だけ（sim は かえない・通信 0件）。
 * どれにも 当てはまらなければ null（章の ヒントを そのまま 出す）。
 */

import { fxAreaContains } from '../sim/stageFx';
import { isFlying } from './combatRules';
import type { FxDef } from '../data/gimmicks';

export interface Spot { x: number; y: number }
/** いなくなった じぶんの ネコが どの しかけに やられたか（画面が 見た ものだけで 決める）。当てはまらなければ undefined */
export function fxThatTook(
  cat: Spot & { sub: string },
  at: { defs: readonly FxDef[]; strikes: readonly (Spot & { d: FxDef })[]; active: readonly (Spot & { defId: string })[]; aliens: readonly Spot[] },
): FxDef | undefined {
  const hurts = (d: FxDef, c: Spot) => d.side !== 'enemy' && !(d.hitAir === false && isFlying(cat.sub)) && fxAreaContains(d, c.x, c.y, cat.x, cat.y, 0.6);
  const strike = at.strikes.find((h) => hurts(h.d, h))?.d;
  if (strike) return strike;
  for (const a of at.active) {
    const d = at.defs.find((x) => x.id === a.defId);
    if (d?.dps && hurts(d, a)) return d;
  }
  if (at.aliens.some((n) => Math.hypot(n.x - cat.x, n.y - cat.y) <= 1.6)) return at.defs.find((x) => x.kind === 'swarm');
  return undefined;
}

/** しかけで たおれた と 数える はじまりの 数 */
export const FX_LOST_MIN = 3;
/** 「⚡が のこっていた」と 言う はじまりの 数（ネコ 2ひきぶん くらい） */
export const ENERGY_LEFT_MIN = 250;

export interface LossFxTally {
  name: string;
  kind: string;
  /** しかけの 範囲で いなくなった じぶんの ネコの 数 */
  lost: number;
}
export interface LossFacts {
  /** とき終えた 問題の 数 */
  answered: number;
  fx: LossFxTally[];
  /** 空を とぶ 敵が 出た／じぶんの 出した ネコに 空に とどく ネコが いた */
  flyerSeen: boolean;
  airReached: boolean;
  /** たてを もつ 敵が 出た／まほうの ネコを 出した／まほうの ネコを 持っている */
  guardSeen: boolean;
  magicDeployed: boolean;
  magicOwned: boolean;
  deployed: number;
  energyLeft: number;
}

export type LossHintKey = 'solve' | 'fx' | 'air' | 'guard' | 'energy';
export interface LossHint { key: LossHintKey; text: string }

const FX_ADVICE: Record<string, string> = {
  strike: 'よこくの しるしが 出たら、はなれてみよう',
  zone: 'しるしの 場所を よけて すすんでみよう',
  swarm: 'ひろく こうげきできる ネコも 出してみよう',
};

export function lossHint(f: LossFacts): LossHint | null {
  if (f.answered <= 0) return { key: 'solve', text: 'まず 1もん とこう。とけると ⚡が ふえて、ネコを 出せるよ' };
  const worst = f.fx.filter((x) => x.lost >= FX_LOST_MIN).sort((a, b) => b.lost - a.lost)[0];
  if (worst) {
    return { key: 'fx', text: `「${worst.name}」で、ネコが ${worst.lost}ひき たおれたよ。${FX_ADVICE[worst.kind] ?? FX_ADVICE.strike}` };
  }
  if (f.flyerSeen && f.deployed > 0 && !f.airReached) {
    return { key: 'air', text: '空を とぶ 敵には、近くの こうげきは とどかないよ。遠くから うてる ネコを 出してみよう' };
  }
  if (f.guardSeen && f.magicOwned && f.deployed > 0 && !f.magicDeployed) {
    return { key: 'guard', text: 'たてを もつ 敵には、まほうの ネコが よく きくよ' };
  }
  if (f.energyLeft >= ENERGY_LEFT_MIN) {
    return { key: 'energy', text: `⚡が ${Math.floor(f.energyLeft)} のこっていたよ。たまったら すぐ ネコを 出してみよう` };
  }
  return null;
}
