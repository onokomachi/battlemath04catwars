import React, { useState } from 'react';
import { Icon, type IconName } from './icons';
import type { Tone } from './Card';
import { usePortraitPhone } from '../../utils/usePortraitPhone';

/**
 * ひとこと の お知らせ（めやす・注意・ひらけない わけ）。左に アイコン・文は 14px 以上。色は 役目の色。
 * `fold`：スマホ縦のときだけ たたんで 1行（44px）に する（「？ せつめい」を 押すと ひらく）。操作する 面を 大きく するため（docs/UI_STYLE.md §12）。
 * 大きい画面・横は これまでどおり 出しっぱなし。ひらけない わけ など 「いま 見ないと こまる」文には 使わない。
 */
export const Notice: React.FC<{
  tone?: Tone; icon?: IconName; children: React.ReactNode; className?: string; role?: string; 'data-testid'?: string;
  fold?: boolean | string;
}> = ({ tone = 'neutral', icon, children, className = '', fold, ...rest }) => {
  const phone = usePortraitPhone();
  const [open, setOpen] = useState(false);
  if (fold && phone && !open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} data-testid={rest['data-testid'] ? `${rest['data-testid']}-fold` : 'notice-fold'}
        className={`cw-btn cw-press cw-btn-secondary cw-tone-${tone} min-h-[44px] w-full px-3 text-cw-14 justify-start gap-2 ${className}`}>
        <Icon name={icon ?? 'bulb'} size={22} />
        <span className="flex-1 text-left font-bold">{typeof fold === 'string' ? fold : 'せつめい'}</span>
        <Icon name="chevron" size={20} />
      </button>
    );
  }
  return (
    <div className={`cw-panel cw-tone-${tone} flex items-start gap-2.5 px-3 py-2.5 text-cw-14 leading-snug ${className}`}
      style={{ borderRadius: 'var(--cw-r-md)', color: 'var(--cw-fg-2)', background: 'var(--tone-bg)' }} {...rest}>
      {icon && <Icon name={icon} size={24} className="mt-0.5" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};
