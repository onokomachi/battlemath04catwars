/**
 * スマホ縦の 画面の きまりの 試験（2026-12-17）。  npm run test:phone
 *   高さは dvh（URL欄を ふくむ）・古い ブラウザは vh に もどる・`phone:` の 条件は 1つ（usePortraitPhone と index.css と tailwind が 同じ）・
 *   ボタンの スマホ縦の 大きさは 44px を 下回らない・文字は 12px 未満に しない・説明の たたみ（Notice の fold）・ホームの 並び
 * 画面での 確かめは scripts/e2e/phone.mjs（Playwright）。
 */
import { readFileSync } from 'node:fs';
import { PORTRAIT_PHONE_QUERY } from '../catwars/utils/usePortraitPhone';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const src = (f: string) => readFileSync(f, 'utf8');

console.log('[1] 条件は 1つ');
{
  const tw = src('tailwind.config.js'), css = src('index.css');
  check(PORTRAIT_PHONE_QUERY === '(orientation: portrait) and (max-width: 600px)', `usePortraitPhone：${PORTRAIT_PHONE_QUERY}`);
  check(tw.includes(`addVariant('phone', '@media ${PORTRAIT_PHONE_QUERY}')`), 'tailwind の `phone:` が 同じ条件（プラグイン。screens に raw で 足すと min-[…] が 消える）');
  check(!/screens:\s*\{[^}]*phone/.test(tw), 'screens に raw で 足していない');
  check(css.includes('@media (orientation: portrait) and (max-width: 600px)'), 'index.css の @media も 同じ条件');
}

console.log('[2] 高さは dvh・古い ブラウザは vh');
{
  const html = src('index.html'), css = src('index.css');
  check(/#root \{[^}]*height: 100vh;[^}]*height: 100svh;[^}]*height: 100dvh;/.test(html), '#root：vh → svh → dvh の じゅん');
  check(/@supports not \(height: 100dvh\)[\s\S]*\.h-\\\[100dvh\\\] \{ height: 100vh; \}[\s\S]*\.min-h-\\\[100dvh\\\] \{ min-height: 100vh; \}/.test(css), 'dvh が 使えない ブラウザは vh にもどす（h-[100dvh]・min-h-[100dvh]）');
  const files = ['catwars/components/CatWars.tsx', 'catwars/components/BaseBuilder.tsx', 'catwars/components/game/RangeSelect.tsx', 'catwars/components/game/StageSelectScreen.tsx',
    'catwars/components/army/FormationScreen.tsx', 'catwars/components/game/BattleScene.tsx', 'catwars/components/training/TrainingScreen.tsx'];
  for (const f of files) check(/100dvh/.test(src(f)) && !/100vh|h-screen/.test(src(f)), `${f.split('/').pop()}：dvh（vh・h-screen を 使わない）`);
}

console.log('[3] 押せる大きさ・文字');
{
  const btn = src('catwars/components/ui/Button.tsx');
  const mins = [...btn.matchAll(/phone:min-h-\[(\d+)px\]/g)].map((m) => Number(m[1]));
  check(mins.length >= 3 && mins.every((n) => n >= 44), `Button の スマホ縦の 高さは 44px いじょう（${mins.join('・')}）`);
  const tb = src('catwars/components/ui/TitleBar.tsx');
  check(/phone:min-h-\[52px\]/.test(tb) && /phone:text-cw-16/.test(tb) && !/phone:text-\[/.test(tb), 'TitleBar：スマホ縦は 1行（52px）・題は 16px');
  const all = ['catwars/components/ui/Notice.tsx', 'catwars/components/home/HomeGroups.tsx', 'catwars/guide/GuideTour.tsx', 'catwars/components/ui/TrialChip.tsx', 'catwars/components/CatWars.tsx'].map(src).join('\n');
  check(!/phone:text-\[|phone:text-xs|phone:text-\[1[01]px\]/.test(all) && !/phone:min-h-\[(?:[0-3]\d|4[0-3])px\]/.test(all), 'phone: で 12px 未満・44px 未満に しない');
  const n = src('catwars/components/ui/Notice.tsx');
  check(/fold\?: boolean \| string/.test(n) && /min-h-\[44px\]/.test(n) && /usePortraitPhone/.test(n), 'Notice の fold：スマホ縦だけ たたんで 1行（44px）');
}

console.log('[4] 画面ごと');
{
  const home = src('catwars/components/CatWars.tsx');
  check(/phone:contents/.test(home) && /<GuideHelp id="welcome" \/>/.test(home), 'ホーム：スマホ縦は 2段の 上の帯（ロゴ＋ボタン／数）・「？」');
  const bb = src('catwars/components/BaseBuilder.tsx');
  check(/viewRows/.test(bb) && /yOff/.test(bb), '陣地づくり：スマホ縦は ゾーンの 上下だけ 出して マスを 大きく');
  for (const f of ['territory/TerritoryScreen', 'research/ResearchScreen', 'patrol/PatrolScreen']) check(/icon="bulb" fold/.test(src(`catwars/components/${f}.tsx`)), `${f.split('/')[1]}：せつめいは たたむ`);
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
