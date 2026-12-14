import React from 'react';

/** 画面の中の 小見出し（14px）。太い 下線（役目の色の マーカー線） */
export const SectionTitle: React.FC<{ children: React.ReactNode; right?: React.ReactNode; tone?: 'action' | 'reward' | 'growth' | 'rare' | 'danger' | 'cat' | 'neutral' | 'opp'; className?: string }> = ({ children, right, tone = 'action', className = '' }) => (
  <div className={`flex items-center justify-between gap-3 cw-tone-${tone} ${className}`}>
    <h3 className="cw-section-title text-cw-14" style={{ color: 'var(--cw-fg)' }}>
      {children}
    </h3>
    {right && <span className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{right}</span>}
  </div>
);
