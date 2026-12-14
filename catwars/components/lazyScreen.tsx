import React, { Suspense } from 'react';

/**
 * 画面ごとの 遅れ読みこみ（2026-12-14）。はじめの画面（ホーム）に 要らない 画面は、ひらくときに はじめて 読みこむ。
 * 見た目・つかいかたは 今までの 部品と おなじ（props もそのまま）。読みこむあいだだけ 「よみこみちゅう…」を 出す。
 * 通信が切れて読みこめなかったときは ErrorBoundary（index.tsx）が 受ける。
 */
export const ScreenFallback: React.FC = () => (
  <div className="cw-screen min-h-[100dvh] h-[100dvh] grid place-items-center" data-testid="screen-loading" role="status">
    <p className="text-cw-16 font-bold" style={{ fontFamily: 'var(--cw-font)', color: 'var(--cw-fg-2)' }}>よみこみちゅう…</p>
  </div>
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyScreen<C extends React.ComponentType<any>>(
  load: () => Promise<C>,
  /** 読みこむあいだに 出すもの（既定は 画面いっぱいの「よみこみちゅう…」。ホームの中の 小さい部品は null） */
  fallback: React.ReactNode = <ScreenFallback />,
): React.ComponentType<React.ComponentProps<C>> {
  const L = React.lazy(() => load().then((c) => ({ default: c })));
  const Wrapped = (props: React.ComponentProps<C>) => (
    <Suspense fallback={fallback}>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <L {...(props as any)} />
    </Suspense>
  );
  return Wrapped;
}
