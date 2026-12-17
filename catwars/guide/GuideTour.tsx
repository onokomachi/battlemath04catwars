import React, { useEffect, useLayoutEffect, useState } from 'react';
// ui の入口（index）ではなく 部品を 直接 読む（TitleBar が この ファイルを 読むので ぐるぐる 読みを さける）
import { Button } from '../components/ui/Button';
import { Panel } from '../components/ui/Panel';
import { Icon } from '../components/ui/icons';
import { useOptionalImage } from '../components/ui/useOptionalImage';
import { PopVideo, popVideoSeenToday, markPopVideoSeen } from '../components/ui/PopVideo';
import { GUIDES, GUIDE_NAME, guideArt, type GuideFace, type GuideId } from './guides';
import { useGuideStore, openGuide } from './useGuide';
import { usePortraitPhone } from '../utils/usePortraitPhone';

/**
 * 案内役（スケにゃん）の 短い会話と、押すところを 示す 光る枠（2026-12-09）。アプリの いちばん上に 1つだけ 出す（index.tsx）。
 *
 * - 1画面 3〜6こま。「つぎへ」「もどる」「とばす」。どれも 44px いじょう。Esc で とばす。
 * - 光る枠は 画面の部品の `data-guide="名前"`（guide/guides.ts の target）。まわりを うす暗くして 枠だけ 見せる。点滅しない（動くのは 枠が 次の場所へ うつるときだけ。
 *   「動きを 減らす」設定では うつりも 止める＝index.css の .cw-guide-ring）。
 * - 会話の パネルは 枠の 反対がわ（枠が 下半分なら 上・それ以外は 下）に 出す＝押す場所を かくさない。
 * - 絵は 4まい（smile・idea・hmm・serious）。先生の WebP（sukenyan-<顔>）・読めないときは むかしの 手書き SVG（guide/guides.ts の guideArt）。
 */

/** 案内役の 顔（絵が まだ 読めないあいだは 場所だけ とっておく） */
export const GuideFaceImg: React.FC<{ face: GuideFace; size?: number; className?: string }> = ({ face, size = 96, className = '' }) => {
  const src = useOptionalImage(guideArt(face));
  return src
    ? <img src={src} alt="" draggable={false} width={size} height={size} className={`object-contain flex-shrink-0 ${className}`} style={{ width: size, height: size }} data-testid="guide-face" data-face={face} />
    : <span aria-hidden className={`flex-shrink-0 ${className}`} style={{ width: size, height: size }} />;
};

/** 1こま目の 顔：その日 はじめてなら あいさつの 動画（guide-hello）。無い・動きを減らす・2回目は いつもの 顔（docs/UI_STYLE.md §10） */
const GuideHello: React.FC<{ face: GuideFace; px: number }> = ({ face, px }) => {
  const [play] = useState(() => !popVideoSeenToday('guide-hello'));
  const img = <GuideFaceImg face={face} size={px} />;
  if (!play) return img;
  return <PopVideo name="guide-hello" maxMs={8000} className="object-cover flex-shrink-0 rounded-cw-lg" style={{ width: px, height: px, boxShadow: '0 0 0 3px var(--cw-ink)' }}
    fallback={img} onReady={() => markPopVideoSeen('guide-hello')} data-testid="guide-hello-video" />;
};

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 6;

function measure(target: string | undefined): Rect | null {
  if (!target || typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLElement>(`[data-guide="${target}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
}

export const GuideTour: React.FC = () => {
  const active = useGuideStore((s) => s.active);
  const next = useGuideStore((s) => s.next);
  const prev = useGuideStore((s) => s.prev);
  const close = useGuideStore((s) => s.close);
  const [rect, setRect] = useState<Rect | null>(null);
  const phone = usePortraitPhone();
  /** スマホ縦は 顔と 字を 小さく（光る枠で 示す 場所を かくさない・操作の 面を 大きく。docs/UI_STYLE.md §12） */
  const facePx = phone ? 64 : 96;

  const def = active ? GUIDES[active.id] : null;
  const step = def && active ? def.steps[active.step] : null;
  const target = step?.target;

  // 光る枠の 場所：こまが かわったとき・画面の大きさが かわったとき・スクロールしたとき・ときどき（盤面の ゆれ・出入りに あわせる）
  useLayoutEffect(() => {
    if (!active) { setRect(null); return; }
    const place = () => {
      const r = measure(target);
      setRect((cur) => (cur && r && cur.x === r.x && cur.y === r.y && cur.w === r.w && cur.h === r.h ? cur : r));
    };
    // 画面の外に ある部品は 見えるところまで スクロール
    const el = target ? document.querySelector<HTMLElement>(`[data-guide="${target}"]`) : null;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) el.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
    place();
    const iv = setInterval(place, 400);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { clearInterval(iv); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [active, target]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, close]);

  if (!active || !def || !step) return null;
  const total = def.steps.length;
  const last = active.step === total - 1;
  const lower = rect ? rect.y + rect.h / 2 > window.innerHeight * 0.55 : false;

  return (
    <div className="fixed inset-0 z-[290]" data-testid="guide-tour" data-guide-id={def.id} data-step={active.step} role="dialog" aria-modal="true" aria-label={`${GUIDE_NAME}の あんない：${def.title}`}>
      {/* 光る枠の ほか うす暗く（さわれない）。枠が 無いときは 全体を うす暗く */}
      {rect
        ? <div className="cw-guide-ring" data-testid="guide-ring" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />
        : <div className="absolute inset-0 cw-guide-dim" />}
      <div className="absolute inset-0" />
      <div className="absolute left-0 right-0 px-3 flex justify-center pointer-events-none"
        style={lower ? { top: 'max(env(safe-area-inset-top), 12px)' } : { bottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
        <Panel strong className="cw-enter w-full max-w-[640px] pointer-events-auto phone:!p-3" data-testid="guide-panel"
          style={{ boxShadow: 'var(--cw-lit-action)' }}>
          <div className="flex items-start gap-3">
            {active.step === 0 ? <GuideHello key={def.id} face={step.face} px={facePx} /> : <GuideFaceImg face={step.face} size={facePx} />}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-action)' }}>{GUIDE_NAME}</span>
                <span className="text-cw-14 font-bold font-cw-num" style={{ color: 'var(--cw-fg-2)' }} data-testid="guide-count">{active.step + 1}/{total}</span>
              </div>
              <p className="text-cw-16 phone:text-cw-14 font-bold leading-relaxed phone:leading-snug" style={{ color: 'var(--cw-fg)' }} data-testid="guide-text">{step.text}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3 phone:mt-2 flex-wrap">
            <Button variant="ghost" size="sm" onClick={close} data-testid="guide-skip">とばす</Button>
            <span className="flex-1" />
            {active.step > 0 && <Button variant="secondary" size="sm" onClick={prev} data-testid="guide-prev">もどる</Button>}
            <Button autoFocus variant="primary" size="sm" onClick={next} data-testid="guide-next">
              {last ? 'はじめる！' : 'つぎへ'}{!last && <Icon name="back" size={18} className="rotate-180" />}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
};

/** 「？」ボタン（上の帯の 右）。おすと その画面の あんないが 何度でも 見られる */
export const GuideHelp: React.FC<{ id: GuideId }> = ({ id }) => (
  <button type="button" onClick={() => openGuide(id)} data-testid="guide-help" data-guide-help={id}
    aria-label={`${GUIDE_NAME}の あんない（${GUIDES[id].title}）`}
    className="cw-btn cw-press cw-btn-secondary cw-tone-action min-h-[44px] min-w-[44px] !px-0 rounded-full text-cw-20 font-black flex-shrink-0">
    <span aria-hidden style={{ color: 'var(--tone)' }}>？</span>
  </button>
);
