import React, { useEffect, useRef, useState } from 'react';
import { PopVideo, popVideoAllowed, popVideoSeenToday, markPopVideoSeen } from '../ui/PopVideo';

/**
 * アプリを ひらいたときの オープニングと タイトル（2026-12-15。docs/UI_STYLE.md §11）。**小さな 1部品**（ホーム＝CatWars は 後ろで 読みこむ。index.tsx）。
 *   ① オープニング動画（`opening`・10秒）：その端末で 日本時間の 1日 1回だけ。音なしで 自動再生・すみに「おと」と「とばす」（44px）。
 *      動画の 差しこみ口（PopVideo）だけで 出す：「動きを減らす」・データ節約・読めない（4秒 はじまらない）なら ①は とばす。**待たせない**（最長 12秒で 自動で すすむ）。
 *   ② タイトル（`/assets/title/title-catwars.webp`）：その日 はじめては 約1.5秒・2回目からは 0.6秒。どこかを 押すと すぐ ホームへ。絵が 読めなくても ロゴの 字で 出す。
 */
export const OPENING_MAX_MS = 12000;
export const TITLE_FIRST_MS = 1500;
export const TITLE_AGAIN_MS = 600;
/** タイトルの 絵が 読めないときも この長さを こえて とめない */
const TITLE_CAP_MS = 4000;

export const TITLE_ART = '/assets/title/title-catwars.webp';

type Phase = 'opening' | 'title';

export const Intro: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [phase, setPhase] = useState<Phase>(() => (popVideoAllowed() && !popVideoSeenToday('opening') ? 'opening' : 'title'));
  return phase === 'opening'
    ? <Opening onDone={() => setPhase('title')} />
    : <Title onDone={onDone} />;
};

const Opening: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const doneRef = useRef(false);
  const finish = () => { if (doneRef.current) return; doneRef.current = true; onDone(); };
  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center" style={{ background: '#000' }} data-testid="intro-opening" data-ready={ready || undefined}
      onClick={ready ? finish : undefined}>
      <PopVideo name="opening" muted={!sound} maxMs={OPENING_MAX_MS} className="w-full h-full object-contain"
        onReady={() => { setReady(true); markPopVideoSeen('opening'); }} onDone={finish} />
      {ready && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); setSound((v) => !v); }} data-testid="intro-sound" aria-pressed={sound}
            className="cw-btn cw-press cw-btn-secondary absolute bottom-3 left-3 min-h-[44px] min-w-[44px] px-4 text-cw-14"
            style={{ bottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
            {sound ? '🔊 おと' : '🔇 おと'}
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); finish(); }} data-testid="intro-skip"
            className="cw-btn cw-press cw-btn-secondary absolute top-3 right-3 min-h-[44px] min-w-[44px] px-4 text-cw-14"
            style={{ top: 'max(env(safe-area-inset-top), 12px)' }}>
            とばす
          </button>
        </>
      )}
    </div>
  );
};

const Title: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const hold = useRef(popVideoSeenToday('title') ? TITLE_AGAIN_MS : TITLE_FIRST_MS).current;
  const [imgOk, setImgOk] = useState(true);
  const doneRef = useRef(false);
  const finish = () => { if (doneRef.current) return; doneRef.current = true; onDone(); };
  const finishRef = useRef(finish); finishRef.current = finish;
  const start = () => { window.setTimeout(() => finishRef.current(), hold); };
  const started = useRef(false);
  const begin = () => { if (started.current) return; started.current = true; markPopVideoSeen('title'); start(); };
  // 絵が 読めない・おそいときも 止めない
  useEffect(() => {
    const t = window.setTimeout(() => { begin(); }, TITLE_CAP_MS - hold);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center cursor-pointer" style={{ background: 'var(--cw-bg-0)' }} role="button" tabIndex={0}
      aria-label="はじめる" data-testid="intro-title" onClick={finish} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') finish(); }}>
      {imgOk ? (
        <>
          {/* うしろに ぼかした 同じ絵（たて長の 画面で あまる所を うめる）→ 前に 全体が 見える 絵 */}
          <img src={TITLE_ART} alt="" aria-hidden draggable={false} className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'blur(18px) brightness(.55)', transform: 'scale(1.1)' }} />
          <img src={TITLE_ART} alt="CAT-WARS" draggable={false} className="relative w-full max-h-full object-contain"
            onLoad={begin} onError={() => { setImgOk(false); begin(); }} />
        </>
      ) : (
        <h1 className="cw-logo text-cw-40 leading-none">CAT-WARS</h1>
      )}
      <span className="absolute left-1/2 -translate-x-1/2 text-cw-14 font-bold rounded-cw-pill px-4 py-1.5"
        style={{ bottom: 'max(env(safe-area-inset-bottom), 20px)', background: 'var(--cw-surface-strong)', color: 'var(--cw-fg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }}>
        タップで はじめる
      </span>
    </div>
  );
};
