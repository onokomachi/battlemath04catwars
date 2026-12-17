import React from 'react';
import { Icon } from './icons';
import { sfx } from '../../utils/audioEngine';
import { GuideHelp } from '../../guide/GuideTour';
import type { GuideId } from '../../guide/guides';
import { TrialChip } from './TrialChip';

interface TitleBarProps {
  title: React.ReactNode;
  /** 題の下の 小さな 文（12px） */
  subtitle?: React.ReactNode;
  /** 「もどる」。無ければ 出さない */
  onBack?: () => void;
  backLabel?: string;
  /** 「もどる」ボタンの data-testid（画面の確かめ用） */
  backTestId?: string;
  /** 右がわ（💠などの 数・ボタン） */
  right?: React.ReactNode;
  /** 案内役（スケにゃん）の「？」ボタン。おすと この画面の あんないを 何度でも 見られる（guide/guides.ts） */
  help?: GuideId;
  /** 体験版の「たいけん」の しるしを 出さない（スマホ縦の 戦闘は 自分の しるしを 持つ） */
  noTrial?: boolean;
  className?: string;
  'data-testid'?: string;
}

/** 画面の上の帯：もどる（44px いじょうの的）＋ 題 ＋ 右に 数。全部の画面で これを使う */
export const TitleBar: React.FC<TitleBarProps> = ({ title, subtitle, onBack, backLabel = 'もどる', backTestId = 'title-back', right, help, noTrial, className = '', ...rest }) => (
  <header className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 flex-shrink-0 min-h-[64px] phone:gap-x-2 phone:px-2 phone:py-1 phone:min-h-[52px] relative z-10 ${className}`}
    style={{ background: 'var(--cw-surface-strong)', borderBottom: '3px solid var(--cw-ink)', boxShadow: '0 4px 0 var(--cw-ink), inset 0 2px 0 var(--cw-top-light)' }} {...rest}>
    {onBack && (
      <button type="button" onClick={() => { sfx.tap(); onBack(); }} aria-label={backLabel}
        className="cw-btn cw-press cw-btn-secondary min-h-[44px] min-w-[44px] px-3 text-cw-14 flex-shrink-0" data-testid={backTestId}>
        <Icon name="back" size={22} /><span className="max-[420px]:hidden">{backLabel}</span>
      </button>
    )}
    <div className="min-w-[120px] phone:min-w-[84px] flex-1">
      <h2 className="text-cw-20 phone:text-cw-16 leading-tight truncate phone:whitespace-normal phone:line-clamp-2 phone:break-keep" style={{ color: 'var(--cw-fg)' }}>{title}</h2>
      {subtitle && <p className="text-cw-12 truncate phone:hidden" style={{ color: 'var(--cw-fg-3)' }}>{subtitle}</p>}
    </div>
    <div className="flex items-center gap-2 phone:gap-1.5 flex-shrink-0 flex-wrap justify-end ml-auto">{right}{!noTrial && <TrialChip />}{help && <GuideHelp id={help} />}</div>
  </header>
);
