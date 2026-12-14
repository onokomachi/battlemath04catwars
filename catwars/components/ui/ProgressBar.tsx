import React from 'react';
import type { Tone } from './Card';

/** 進み具合の バー（ふちどり 2px・中の 太さ 8）。0〜1。色は 役目の色 */
export const ProgressBar: React.FC<{ value: number; tone?: Tone; label?: string; className?: string }> = ({ value, tone = 'growth', label, className = '' }) => (
  <div className={`cw-tone-${tone} ${className}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(1, value)) * 100)}>
    <div className="h-3 rounded-full overflow-hidden" style={{ background: 'var(--cw-ink)', boxShadow: '0 0 0 2px var(--cw-ink), 0 3px 0 2px var(--cw-ink)', border: '2px solid var(--cw-ink)' }}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: 'var(--tone)', boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.4)' }} />
    </div>
  </div>
);
