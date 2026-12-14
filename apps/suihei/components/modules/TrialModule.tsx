// このファイルは単元アプリ syo4-suityoku-heikotosikakkei の src/components/modules/TrialModule.tsx の写し（ムシカードバトルの scripts/sync-app-sources.mjs で写したもの。CAT-WARS では scripts/sync-apps-from-sanmon.mjs の LOCAL_ONLY で守る）。手で直さない。
/**
 * 実力の階段 ── この単元の中で、自分がどこまで確実にできるかを測る。
 *
 * 画面と決まり（極限・無限・セーブ・予想点・記録）は learning-app-kit の TrialScreen。
 * このアプリが決めるのは、段（trialConfig）と、1問の作り方・出し方だけ。
 * 問題は本番テストと同じ解答画面（testMode）で出す。
 */
import React from 'react';
import { trialAppId, trialPortal } from '../../../_shims/trialPortal';
import confetti from 'canvas-confetti';
import { TrialScreen } from 'learning-app-kit/react';
import { TRIAL, trialProblem } from '../../lib/trialConfig';
import { practiceModuleOf } from '../../lib/testConfig';
import type { GeoProblem } from '../../lib/problemTypes';
import type { ModuleId } from '../../store/progressStore';
import { playClear, playCorrect, playSoftTry } from '../../lib/sound';
import { GeoRound } from '../shared/GeoRound';

interface Props {
  onExit: () => void;
  /** 結果から「やるべき段」の練習へ飛ぶ */
  onPractice: (id: ModuleId) => void;
}

export const TrialModule: React.FC<Props> = ({ onExit, onPractice }) => (
  <TrialScreen<GeoProblem>
    appId={trialAppId("suihei")}
    supabaseUrl={trialPortal().url}
    supabaseKey={trialPortal().key}
    floors={TRIAL.floors}
    testReqs={TRIAL.reqs}
    testMax={TRIAL.max}
    generate={(skillId) => trialProblem(skillId)}
    render={(problem, h) => (
      // 本番テストと同じ出題画面を、明るい面の上に置く（読みやすさを優先）
      <div className="rounded-[28px] bg-bg text-content p-2 sm:p-4 shadow-[0_0_60px_-20px_rgba(103,232,249,0.45)]">
        <GeoRound problem={problem} testMode onAnswered={h.onResult} onMiss={h.onMiss} onNext={() => {}} nextLabel="つぎへ" />
      </div>
    )}
    onExit={onExit}
    exitLabel="もどる"
    onPractice={(skillId) => {
      const m = practiceModuleOf(skillId);
      if (m) onPractice(m);
    }}
    sound={{
      correct: playCorrect,
      miss: playSoftTry,
      clear: () => {
        playClear();
        confetti({ particleCount: 160, spread: 90, origin: { y: 0.4 }, colors: ['#67e8f9', '#f0abfc', '#fde68a'] });
      },
    }}
  />
);
