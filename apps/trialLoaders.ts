/**
 * 実力の階段（くんれんじょうの「じつりょくの かいだん」。2026-12-14）。単元アプリの TrialModule（kit の TrialScreen を 包んだもの）の 写し。アプリごと 別のかたまり。
 * 送り先は apps/_shims/trialPortal.ts（名乗っている子は その単元アプリの app_id で trial_result／おためし・体験は 端末だけ）。
 * このファイルは SANMON の registryLoaders.ts には 無い（SANMON の写しと ずれないよう 別ファイル。scripts/sync-apps-from-sanmon.mjs の LOCAL_ONLY）。
 */
import type React from 'react';

export interface TrialModuleProps { onExit: () => void; onPractice: (id: string) => void }
type TrialMod = React.ComponentType<TrialModuleProps>;

export const APP_TRIAL_LOADERS: Record<string, () => Promise<TrialMod>> = {
  gaisu: () => import('./gaisu/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  bai: () => import('./bai/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  hissan: () => import('./hissan/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  karakuri: () => import('./karakuri/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  kawari: () => import('./kawari/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  menseki4: () => import('./menseki4/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  rippoutai: () => import('./rippoutai/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  suihei: () => import('./suihei/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  bunsuu4: () => import('./bunsuu4/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  syousu: () => import('./syousu/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  ookiikazu: () => import('./ookiikazu/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  oresen: () => import('./oresen/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
  kakudo: () => import('./kakudo/components/modules/TrialModule').then((m) => m.TrialModule as TrialMod),
};
