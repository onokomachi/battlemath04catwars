import { useSyncExternalStore } from 'react';

/**
 * スマホを 縦に もっているか（2026-12-13）。`(orientation: portrait) and (max-width: 600px)`。
 * 戦闘の画面（BattleScene）が、スマホ縦のときだけ 並べかたを かえるのに使う（iPad・横の 見た目は かえない）。
 * CSS の @media（index.css）と 同じ条件を 1か所に（PORTRAIT_PHONE_QUERY）。
 */
export const PORTRAIT_PHONE_QUERY = '(orientation: portrait) and (max-width: 600px)';

const mq = (): MediaQueryList | null => {
  try { return typeof window === 'undefined' || !window.matchMedia ? null : window.matchMedia(PORTRAIT_PHONE_QUERY); } catch { return null; }
};
const subscribe = (cb: () => void) => {
  const m = mq();
  if (!m) return () => {};
  m.addEventListener?.('change', cb);
  return () => m.removeEventListener?.('change', cb);
};

export function usePortraitPhone(): boolean {
  return useSyncExternalStore(subscribe, () => mq()?.matches ?? false, () => false);
}
