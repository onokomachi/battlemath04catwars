import React, { useState } from 'react';
import { isTrial, endTrial } from 'learning-app-kit/sync';
import { ConfirmDialog } from './ConfirmDialog';
import { sfx } from '../../utils/audioEngine';

/**
 * 体験版の「たいけん」の しるし（2026-12-15）。**画面の 上の 帯（TitleBar）の よこ**に 小さく 出す（44px）。
 * kit の 下の 帯（.lak-trial-banner）は CSS で かくした（下の ボタン・出撃ボタンを ふさぐため。index.css）。
 * 押すと「きろくは のこらないよ」と「おわる」を 出す（おわるは kit の 体験を おわる 関数 endTrial）。
 * 体験でなければ 何も 出さない。
 */
export const TrialChip: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [ask, setAsk] = useState(false);
  if (!isTrial()) return null;
  return (
    <>
      <button type="button" data-testid="trial-chip" aria-label="たいけんばん。きろくは のこらないよ"
        onClick={() => { sfx.tap(); setAsk(true); }}
        className={`cw-btn cw-press cw-btn-secondary cw-tone-reward min-h-[44px] min-w-[44px] px-2.5 phone:px-1.5 text-cw-14 flex-shrink-0 ${className}`}
        style={{ color: 'var(--tone)', boxShadow: 'var(--tone-lit)' }}>
        たいけん
      </button>
      <ConfirmDialog open={ask} title="たいけんばん" variant="danger"
        message={<>きろくは のこらないよ。<br />おわって ふつうの CAT-WARS に もどる？</>}
        confirmLabel="おわる" cancelLabel="つづける"
        onConfirm={() => { setAsk(false); endTrial(); }} onCancel={() => setAsk(false)} />
    </>
  );
};
