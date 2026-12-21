import React, { Suspense } from 'react';

export type LazyScreen<C extends React.ComponentType<any>> = React.ComponentType<React.ComponentProps<C>> & { // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 先読み（portal の 通信では ない。画面の ファイルだけ）。失敗は 覚えない */
  preload: () => Promise<void>;
};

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
): LazyScreen<C> {
  /** 読めたら 覚える（先読みできていれば「よみこみちゅう…」を はさまず すぐ 出す） */
  let ready: C | null = null;
  let job: Promise<C> | null = null;
  const get = (): Promise<C> => (job ??= load().then((c) => { ready = c; return c; }, (e: unknown) => { job = null; throw e; }));
  const L = React.lazy(() => get().then((c) => ({ default: c })));
  const Wrapped = (props: React.ComponentProps<C>) => {
    // 出したときの 形を とちゅうで かえない（かえると 画面が 作りなおされて、えらんだ ことが 消える）
    const [Direct] = React.useState(() => ready);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (Direct) { const D = Direct as React.ComponentType<any>; return <D {...(props as any)} />; }
    return (
      <Suspense fallback={fallback}>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <L {...(props as any)} />
      </Suspense>
    );
  };
  return Object.assign(Wrapped, { preload: () => get().then(() => {}, () => {}) });
}
