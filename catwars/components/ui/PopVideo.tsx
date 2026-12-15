import React, { useEffect, useRef, useState } from 'react';
import { popVideoUrls, type PopVideoName } from './media';
import { SAVE_KEYS } from '../../portal/saveKeys';

/**
 * 動画の 差しこみ口（先生が 動画生成で 作った 短い動画を あとから 置く。docs/UI_STYLE.md §10）。
 * **無くても 今までどおり 動く**：
 *   ・「動きを減らす」か データ節約（`navigator.connection.saveData`）なら 出さない（代わりの絵 `fallback` か 何も 出さない）
 *   ・読めない（404・エラー）なら すぐ 消えて 今までの 画面（`fallback`）。読めるまでは 場所を とらない・押せるものを ふさがない
 *   ・`preload="none"`：その場面に なってから 読む。動画を 待って 先に すすませない（`maxMs` で 自動で とじる）
 *   ・音なし・インライン。`loop` は 指定のときだけ
 */

/** 動画を 出してよい 環境か（動きを減らす・データ節約では 出さない） */
export function popVideoAllowed(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return false;
    return true;
  } catch {
    return false;
  }
}

type SeenMap = Record<string, string>;
const todayKey = (): string => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);   // 日本時間の日づけ
function readSeen(): SeenMap {
  try { return JSON.parse(localStorage.getItem(SAVE_KEYS.popVideo) ?? '{}') as SeenMap; } catch { return {}; }
}
/** その日は もう 見せたか（端末にだけ のこす） */
export function popVideoSeenToday(name: PopVideoName | 'title'): boolean {
  return readSeen()[name] === todayKey();
}
/** 「その日は 見せた」と 覚える */
export function markPopVideoSeen(name: PopVideoName | 'title'): void {
  try { localStorage.setItem(SAVE_KEYS.popVideo, JSON.stringify({ ...readSeen(), [name]: todayKey() })); } catch { /* のこせなくても 遊べる */ }
}

export type PopVideoEnd = 'ended' | 'failed' | 'skipped' | 'timeout';

interface PopVideoProps {
  name: PopVideoName;
  loop?: boolean;
  /** 音を ミュートに するか（既定は ミュート。オープニングの「おと」ボタンだけ はずす） */
  muted?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** 動画が 出ない（動きを減らす・データ節約・読めない）あいだ／出るまで 出す 代わりの 絵 */
  fallback?: React.ReactNode;
  /** 再生が 読めて はじまった */
  onReady?: () => void;
  /** 動画が おわった／出ない／最長に なった。呼ぶ側は ここで 動画の 場所を 片づける（呼ばれなくても 画面は 進む） */
  onDone?: (why: PopVideoEnd) => void;
  /** 最長の 長さ（ミリ秒）。これを すぎたら 自動で とじる（既定は なし＝1回の動画は おわるまで・loop は 出しつづける） */
  maxMs?: number;
  /** 読みはじめてから この時間 はじまらなければ あきらめる（既定 4000） */
  startMs?: number;
  'data-testid'?: string;
}

/** 短い 動画を 出す。出ない・読めないときは `fallback`（無ければ 何も 出さない） */
export const PopVideo: React.FC<PopVideoProps> = ({ name, loop = false, muted = true, className = '', style, fallback = null, onReady, onDone, maxMs, startMs = 4000, ...rest }) => {
  const allowed = useRef(popVideoAllowed()).current;
  const [state, setState] = useState<'loading' | 'ready' | 'gone'>(allowed ? 'loading' : 'gone');
  const ref = useRef<HTMLVideoElement | null>(null);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone); onDoneRef.current = onDone;
  const onReadyRef = useRef(onReady); onReadyRef.current = onReady;
  const urls = popVideoUrls(name);

  const finish = (why: PopVideoEnd) => {
    if (doneRef.current) return;
    doneRef.current = true;
    setState('gone');
    onDoneRef.current?.(why);
  };

  useEffect(() => {
    if (!allowed) { finish('skipped'); return; }
    const v = ref.current;
    if (v) { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => { /* 自動再生が ことわられたら あきらめる */ finish('failed'); }); }
    const t1 = window.setTimeout(() => { if (!doneRef.current && !ref.current?.currentTime) finish('failed'); }, startMs);   // はじまらない
    const t2 = maxMs ? window.setTimeout(() => finish('timeout'), maxMs) : 0;
    return () => { window.clearTimeout(t1); if (t2) window.clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === 'gone') return <>{fallback}</>;
  return (
    <>
      {state === 'loading' && fallback}
      <video
        ref={ref}
        muted={muted} playsInline preload="none" loop={loop} aria-hidden
        draggable={false}
        className={className}
        style={{ ...style, ...(state === 'loading' ? { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' } : null) }}
        onPlaying={() => { setState('ready'); onReadyRef.current?.(); }}
        onEnded={() => { if (!loop) finish('ended'); }}
        onError={() => finish('failed')}
        {...rest}
      >
        <source src={urls.webm} type="video/webm" />
        {/* source の 失敗は video に のぼらない：さいごの source の error で あきらめる */}
        <source src={urls.mp4} type="video/mp4" onError={() => finish('failed')} />
      </video>
    </>
  );
};

/**
 * 画面の 上に 重ねる 動画（出撃のあと・戦闘の前）。**待たせない**：読めるまでは 見えない・押せるものを ふさがない／
 * 読めたら 全面に 出す・「とばす」（44px）か どこかを タップで とじる・`maxMs`（既定 3000）で 自動で とじる。
 * `oncePerDay` なら その日 1回だけ（動画が 実際に 出たときに 覚える）。
 */
export const PopVideoOverlay: React.FC<{
  name: PopVideoName; maxMs?: number; oncePerDay?: boolean; onClose?: () => void; 'data-testid'?: string;
  /** 動画の おさめかた。既定は 全面に 広げる（cover）。横長の 動画を スマホ縦で 切りたくないときは 'contain'（まわりは `bg` の 色） */
  fit?: 'cover' | 'contain'; bg?: string;
}> = ({ name, maxMs = 3000, oncePerDay = true, onClose, fit = 'cover', bg = 'var(--cw-bg-0)', ...rest }) => {
  const [open, setOpen] = useState(() => popVideoAllowed() && !(oncePerDay && popVideoSeenToday(name)));
  const [ready, setReady] = useState(false);
  if (!open) return null;
  const close = () => { setOpen(false); onClose?.(); };
  return (
    <div className="fixed inset-0 z-[400]" style={{ pointerEvents: ready ? 'auto' : 'none', background: ready ? bg : 'transparent' }}
      onClick={ready ? close : undefined} data-testid={rest['data-testid'] ?? `popvideo-${name}`} data-ready={ready || undefined}>
      <PopVideo name={name} className={`w-full h-full ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} maxMs={maxMs}
        onReady={() => { setReady(true); if (oncePerDay) markPopVideoSeen(name); }}
        onDone={close} />
      {ready && (
        <button type="button" onClick={(e) => { e.stopPropagation(); close(); }} data-testid="popvideo-skip"
          className="cw-btn cw-press cw-btn-secondary absolute top-3 right-3 min-h-[44px] min-w-[44px] px-4 text-cw-14">
          とばす
        </button>
      )}
    </div>
  );
};
