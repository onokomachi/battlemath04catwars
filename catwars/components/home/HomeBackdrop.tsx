import React, { useEffect } from 'react';
import { PopVideo, ScreenBackdrop } from '../ui';

/**
 * ホームの 全面の 背景（2026-12-15）。動画 `home-loop`（480×480・16秒・ループ）を 大きく して ぼかし＋暗くして 雰囲気に する。
 *   ・うしろは 今までの 背景の 絵（`ScreenBackdrop`）。動画が 読めて 再生が はじまったら 上に かさなる
 *   ・読めない・「動きを減らす」・データ節約 のときは 今までの 背景の 絵だけ（PopVideo が 何も 出さない）
 *   ・画面が 見えないとき（タブを はなれた・かくれた）は 止める（visibilitychange）。もどったら 再生
 *   ・字の 読みやすさ：ぼかし ＋ 暗い 重ね（下へ むかって もっと 暗く）。文字は 面（カード・パネル）の 上に 出るので 4.5:1 を 守れる
 */
export const HomeBackdrop: React.FC = () => {
  useEffect(() => {
    const sync = () => {
      const v = document.querySelector<HTMLVideoElement>('[data-testid="home-bg-video"]');
      if (!v) return;
      if (document.hidden) v.pause();
      else void v.play().catch(() => { /* ことわられたら そのまま（止まった絵） */ });
    };
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  return (
    <>
      <ScreenBackdrop name="home" />
      <div className="cw-backdrop" aria-hidden data-testid="home-bg">
        <PopVideo name="home-loop" loop data-testid="home-bg-video" className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: 'blur(10px) brightness(.5) saturate(1.1)', transform: 'scale(1.3)' }} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(10,5,32,0.25) 0%, rgba(10,5,32,0.55) 50%, rgba(10,5,32,0.9) 100%)' }} />
      </div>
    </>
  );
};
