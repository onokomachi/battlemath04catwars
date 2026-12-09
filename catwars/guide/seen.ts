/**
 * 案内役（サクにゃん）の チュートリアルを 見おわった 画面の 覚え（2026-12-09）。**端末にだけ**（サーバには 送らない・セーブに 入れない）。
 * 鍵は portal/saveKeys.ts の SAVE_KEYS.guide（学級／おためし の入れかえの対象＝そのセーブの子が 見たかどうか）。
 * 書けなくても（容量・プライベートモード）遊びは止めない：その画面を 開くたびに 出るだけ。
 */
import { SAVE_KEYS } from '../portal/saveKeys';
import { GUIDES, type GuideId } from './guides';

export interface GuideKV { getItem(k: string): string | null; setItem(k: string, v: string): void }
const ls = (): GuideKV | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

const isId = (x: unknown): x is GuideId => typeof x === 'string' && x in GUIDES;

export function readSeen(store: GuideKV | null = ls()): GuideId[] {
  try {
    const v = JSON.parse(store?.getItem(SAVE_KEYS.guide) ?? '[]') as unknown;
    return Array.isArray(v) ? [...new Set(v.filter(isId))] : [];
  } catch {
    return [];
  }
}

/** 見おわった 画面を 足す。書けなくても 例外を 出さない。足したあとの 一覧を返す */
export function addSeen(id: GuideId, store: GuideKV | null = ls()): GuideId[] {
  const cur = readSeen(store);
  if (cur.includes(id)) return cur;
  const next = [...cur, id];
  try { store?.setItem(SAVE_KEYS.guide, JSON.stringify(next)); } catch { /* のこせなくても 遊べる */ }
  return next;
}
