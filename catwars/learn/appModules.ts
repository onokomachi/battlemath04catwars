/**
 * 単元アプリの「本番テスト」と「実力の階段」の画面を、アプリごとに 読みこむ（くんれんじょうの タブ。2026-12-14）。
 * ムシカードバトルの learning/appRounds.ts（loadAppTests・loadAppTrial）と 同じ作り。
 *  - 本番テスト：apps/<app>/sanmonTest.tsx（アプリの MockTestModule と testConfig の写し。SANMON と同じもの。apps/registryLoaders.ts の APP_TEST_LOADERS）
 *  - 実力の階段：apps/<app>/components/modules/TrialModule.tsx（アプリの TrialModule の写し。apps/trialLoaders.ts の APP_TRIAL_LOADERS）
 * どちらも 重いので 画面を ひらいたとき だけ 読みこむ（ホームの JS に 入れない）。無い・読みこめないときは 空／null。
 */
import type React from 'react';
import type { AppTestDef } from '../../apps/types';
import type { TrialModuleProps } from '../../apps/trialLoaders';

/** そのアプリの 本番テスト（無い・読みこめないときは 空） */
export function loadAppTests(app: string): Promise<AppTestDef[]> {
  return import('../../apps/registryLoaders').then((m) => m.APP_TEST_LOADERS[app]?.() ?? []).catch(() => []);
}

/** そのアプリの 実力の階段（無い・読みこめないときは null） */
export function loadAppTrial(app: string): Promise<React.ComponentType<TrialModuleProps> | null> {
  return import('../../apps/trialLoaders').then((m) => m.APP_TRIAL_LOADERS[app]?.() ?? null).catch(() => null);
}

/** 単元の key に ひもづく本番テスト（1つの アプリに 2つの テストが あるとき＝小数のしくみ／小数のかけ算とわり算 は towns で 分ける） */
export function testsOfUnit(all: readonly AppTestDef[], unitKey: string): AppTestDef[] {
  return all.filter((t) => !t.towns || t.towns.includes(unitKey));
}
