import React, { useEffect, useRef, useState } from 'react';
import { getStudent, isTrial, subscribeStudent, type StudentIdentity } from 'learning-app-kit/sync';
import { PopVideo, popVideoAllowed } from '../ui/PopVideo';
import { Button } from '../ui/Button';
import { isDemo } from '../../portal/demoMode';
import { SAVE_KEYS } from '../../portal/saveKeys';

/**
 * アプリを ひらいたときの オープニングと タイトル（2026-12-15。2026-12-16 に 毎回・GAME START に かえた。docs/UI_STYLE.md §11）。
 * **小さな 1部品**（ホーム＝CatWars は 後ろで 読みこむ。index.tsx）。
 *   ① オープニング動画（`opening2`・17.8秒・音つき）：**ひらくたび 毎回**。音なしで 自動再生・すみに「おと」と「とばす」（44px）・画面を 押しても とばせる。
 *      「おと」を オンに した子は 次も オン（端末にだけ 覚える。ブラウザが 音つきの 自動再生を ことわったら 音なしで はじめる）。
 *      動画の 差しこみ口（PopVideo）だけで 出す：「動きを減らす」・データ節約・読めない（4秒 はじまらない）なら ①は とばす。**待たせない**（最長 22秒で 自動で すすむ）。
 *   ② タイトル（`/assets/title/title-catwars.webp`）：**自動では すすまない**。大きな「GAME START」（Enter でも）を 押すと ホームへ。
 *      「だれで あそぶか」の 札（学級コード・番号／たいけんばん／おためし／デモ。氏名は 出さない・通信しない）と、「オープニングを もういちど」。
 *      絵が 読めなくても ロゴの 字で 出す。
 */
export const OPENING_MAX_MS = 22000;

export const TITLE_ART = '/assets/title/title-catwars.webp';

type Phase = 'opening' | 'title';

export const Intro: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [phase, setPhase] = useState<Phase>(() => (popVideoAllowed() ? 'opening' : 'title'));
  return phase === 'opening'
    ? <Opening onDone={() => setPhase('title')} />
    : <Title onDone={onDone} onReplay={() => setPhase('opening')} />;
};

const readSound = (): boolean => { try { return localStorage.getItem(SAVE_KEYS.introSound) === '1'; } catch { return false; } };
const writeSound = (on: boolean): void => { try { localStorage.setItem(SAVE_KEYS.introSound, on ? '1' : '0'); } catch { /* のこせなくても 遊べる */ } };

const Opening: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  /** 子の きぼう（端末に 覚える） */
  const [wantSound, setWantSound] = useState(readSound);
  /** 音つきの 自動再生を ためすのは 最初の 1回だけ（ことわられたら 音なしで やりなおす） */
  const [tryUnmuted, setTryUnmuted] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const sound = wantSound && tryUnmuted;
  const doneRef = useRef(false);
  const finish = () => { if (doneRef.current) return; doneRef.current = true; onDone(); };
  const toggleSound = () => {
    const next = !sound;
    setWantSound(next); setTryUnmuted(true); writeSound(next);
  };
  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center" style={{ background: '#000' }} data-testid="intro-opening" data-ready={ready || undefined}
      onClick={ready ? finish : undefined}>
      <PopVideo key={attempt} name="opening2" muted={!sound} maxMs={OPENING_MAX_MS} className="w-full h-full object-contain"
        onReady={() => { readyRef.current = true; setReady(true); }}
        onDone={(why) => {
          if (why === 'failed' && !readyRef.current && sound) { setTryUnmuted(false); setAttempt((a) => a + 1); return; }
          finish();
        }} />
      {ready && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); toggleSound(); }} data-testid="intro-sound" aria-pressed={sound}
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

/** タイトルの「だれで あそぶか」。氏名は 出さない（学級コードと 番号だけ）。通信しない */
export type IntroWhoKind = 'class' | 'trial' | 'demo' | 'otameshi';
export function introWho(student: Pick<StudentIdentity, 'joinCode' | 'number'> | null, trial: boolean, demo: boolean): { kind: IntroWhoKind; label: string } {
  if (student) return { kind: 'class', label: `${student.joinCode}　${student.number}ばん` };
  if (trial) return { kind: 'trial', label: 'たいけんばん（きろくは のこらないよ）' };
  if (demo) return { kind: 'demo', label: 'デモ' };
  return { kind: 'otameshi', label: 'おためし（きろくは この たんまつだけ）' };
}
const whoNow = () => introWho(getStudent(), isTrial(), isDemo());

const Title: React.FC<{ onDone: () => void; onReplay: () => void }> = ({ onDone, onReplay }) => {
  const [imgOk, setImgOk] = useState(true);
  const [who, setWho] = useState(whoNow);
  const doneRef = useRef(false);
  const start = () => { if (doneRef.current) return; doneRef.current = true; onDone(); };
  const startRef = useRef(start); startRef.current = start;
  // SOL から 名乗って きたときは 名乗りが あとから 決まる
  useEffect(() => subscribeStudent(() => setWho(whoNow())), []);
  // Enter でも はじめる（ほかの ボタンに フォーカスが あるときは そのボタンの 動きを 先に）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      if ((e.target as HTMLElement | null)?.closest?.('button')) return;
      startRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const tone = who.kind === 'class' ? 'var(--cw-growth)' : who.kind === 'demo' ? 'var(--cw-rare)' : 'var(--cw-reward)';
  return (
    <div className="fixed inset-0 z-[500] flex flex-col items-center overflow-hidden" style={{ background: 'var(--cw-bg-0)' }} data-testid="intro-title">
      {imgOk && (
        // うしろに ぼかした 同じ絵（たて長の 画面で あまる所を うめる）
        <img src={TITLE_ART} alt="" aria-hidden draggable={false} className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'blur(18px) brightness(.55)', transform: 'scale(1.1)' }} />
      )}
      {/* だれで あそぶか */}
      <div className="relative z-10 pt-3 px-3 max-w-full" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
        <span data-testid="intro-who" data-who={who.kind}
          className="inline-flex items-center gap-2 rounded-cw-pill px-4 min-h-[36px] py-1.5 text-cw-14 font-bold max-w-full"
          style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-fg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }}>
          <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: tone }} />
          <span className="min-w-0">{who.kind === 'class' && <span style={{ color: 'var(--cw-fg-2)' }}>がっきゅう　</span>}{who.label}</span>
        </span>
      </div>
      {/* タイトルの 絵 */}
      <div className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center">
        {imgOk ? (
          // タイトルの ループ動画（2026-12-16。音なし）。出ない（動きを減らす・データ節約・読めない）あいだは 同じ 絵
          <PopVideo name="title-loop" loop className="w-full max-h-full object-contain" data-testid="intro-title-video"
            fallback={<img src={TITLE_ART} alt="CAT-WARS" draggable={false} className="w-full max-h-full object-contain" onError={() => setImgOk(false)} />} />
        ) : (
          <h1 className="cw-logo text-cw-40 leading-none">CAT-WARS</h1>
        )}
      </div>
      {/* ボタン */}
      <div className="relative z-10 w-full flex flex-col items-center gap-2 px-4 pt-2" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}>
        <Button variant="primary" size="xl" onClick={start} data-testid="intro-start" autoFocus
          className="w-[min(86vw,360px)] whitespace-nowrap">
          <span className="flex flex-col items-center leading-tight">
            <span className="font-cw-num tracking-widest">GAME START</span>
            <span className="text-cw-12 font-bold">ゲーム スタート</span>
          </span>
        </Button>
        {popVideoAllowed() && (
          <button type="button" onClick={onReplay} data-testid="intro-replay"
            className="cw-btn cw-press cw-btn-ghost min-h-[44px] px-4 text-cw-14 whitespace-nowrap">
            オープニングを もういちど
          </button>
        )}
      </div>
    </div>
  );
};
