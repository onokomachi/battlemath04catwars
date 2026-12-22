import React from 'react';

/**
 * 地面に もぐった 電撃トラップ（じぶんの くりかえす トラップ。data/trapCycle.ts）。
 * 丸い ふた＋じゅうでんの 輪（charge 0〜1。1＝じゅんびできた）。点滅しない・押せない（下の ますを そのまま タップできる）。
 */
export const TrapBurrowed: React.FC<{ x: number; y: number; charge: number }> = ({ x, y, charge }) => {
  const ready = charge >= 1;
  const deg = Math.round(Math.max(0, Math.min(1, charge)) * 360);
  return (
    <div
      className="absolute flex items-center justify-center pointer-events-none"
      style={{ left: x * 40, top: y * 40, width: 40, height: 40, zIndex: Math.floor(x + y) }}
      data-testid="trap-burrowed" data-state={ready ? 'ready' : 'charging'}
      role="img" aria-label={ready ? '電撃トラップ じゅんびできた' : '電撃トラップ じゅうでん中'}
    >
      {/* ほった あな */}
      <div className="absolute rounded-full" style={{ left: 1, right: 1, top: 7, bottom: 1, background: 'var(--cw-ink)', opacity: 0.75, boxShadow: 'inset 0 0 0 2px var(--cw-line-strong)' }} />
      {/* じゅうでんの 輪 */}
      <div className="relative rounded-full flex items-center justify-center" style={{ width: 28, height: 28, marginTop: 2, background: `conic-gradient(var(--cw-action) ${deg}deg, var(--cw-surface-strong) ${deg}deg)`, boxShadow: '0 0 0 2px var(--cw-ink)' }}>
        <div className="rounded-full flex items-center justify-center" style={{ width: 18, height: 18, background: 'var(--cw-ink)' }}>
          <svg width="12" height="14" viewBox="0 0 10 12" aria-hidden="true">
            <path d="M6 0 1 7h3l-1 5 6-7H6l1-5z" style={{ fill: ready ? 'var(--cw-action)' : 'var(--cw-fg-3)' }} />
          </svg>
        </div>
      </div>
    </div>
  );
};
