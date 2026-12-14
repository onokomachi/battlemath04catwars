/**
 * 実力の階段（TrialModule の写し）の 送り先を きめる（くんれんじょうの「じつりょくの かいだん」。2026-12-14）。
 * apps/<app>/components/modules/TrialModule.tsx の appId・supabaseUrl・supabaseKey が ここの 関数に 差しかえてある
 * （ムシカードバトルの apps/_shims/trialPortal.ts と同じ しくみ。写しは scripts/sync-apps-from-sanmon.mjs の LOCAL_ONLY で 守る）。
 *
 *  ・名乗っている子（くんれんじょうの mode が 'class'）：その単元アプリの app_id・ポータルの URL・キーのまま。kit の saveTrial が trial_result を 送る（単元アプリと 同じ）。
 *  ・おためし・体験（'local'）：**通信しない**。appId を 別の 名前（`cwl-<app>`）に して 端末の 入れ物を 分け（学級に 入ったとき 送られて その子の 記録に まざらない）、
 *    URL・キーを 空に する（kit の flushTrials・syncTrialsFromServer が 何も 呼ばない）。
 *  戦闘の問題の道（app_id `catwars`）とは まぜない。
 */
import { PORTAL } from '../../catwars/portal/config';
import { training } from '../../catwars/portal/training';

/** 端末だけで 使う 実力の階段の 名前（kit の 入れ物は lak_trial_v1_<この名前>） */
export const LOCAL_TRIAL_PREFIX = 'cwl-';
const isClass = (): boolean => training.mode() === 'class';
export const trialAppId = (app: string): string => (isClass() ? app : `${LOCAL_TRIAL_PREFIX}${app}`);
export const trialPortal = (): { url: string | undefined; key: string | undefined } =>
  isClass() ? { url: PORTAL.supabaseUrl || undefined, key: PORTAL.supabaseKey || undefined } : { url: undefined, key: undefined };
