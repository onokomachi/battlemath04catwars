/**
 * 案内役（スケにゃん）の チュートリアルの試験（2026-12-09）。  npm run test:guide
 *
 *   [1] 中身：8画面・1画面 3〜6こま・文と顔・光る枠の 場所（data-guide）が 画面の ソースに ある
 *   [2] 絵：4まい（smile・idea・hmm・serious）の 新しい WebP（sukenyan-<顔>・透過）が ある・先に 読む・控えの 手書き SVG（sakunyan-<顔>）も のこっている
 *   [3] 見たかどうかの 覚え：端末にだけ（サーバに 送らない・セーブに 入れない）・こわれていても 動く・書けなくても 動く
 *   [4] 流れ：自動で出る（はじめてだけ）・とばす／さいごで 見おわり・「？」で 何度でも
 *   [5] 画面の つなぎ（ソース）：8画面に 自動と「？」・戦闘は 出ているあいだ 止める・押せる大きさ・12px未満なし
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { memLocal } from './lib/memStorage';
import { GUIDES, GUIDE_NAME, GUIDE_ART_BASE, guideArt, type GuideId, type GuideFace } from '../catwars/guide/guides';
import { readSeen, addSeen, type GuideKV } from '../catwars/guide/seen';
import { useGuideStore, openGuide, closeGuide, hasSeenGuide } from '../catwars/guide/useGuide';
import { SAVE_KEYS, NON_STORE_KEYS, STORE_IDS } from '../catwars/portal/saveKeys';
import { exportBundle } from '../catwars/portal/saveBundle';

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); if (!ok) fails++; };
const root = process.cwd();
const src = (f: string) => readFileSync(join(root, f), 'utf8');
const walk = (d: string): string[] => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const allSrc = walk('catwars').filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => [f, src(f)] as const);

const IDS = Object.keys(GUIDES) as GuideId[];
const FACES: GuideFace[] = ['smile', 'idea', 'hmm', 'serious'];

console.log('[1] 中身');
{
  check(IDS.length === 10 && ['welcome', 'sortie', 'base', 'formation', 'army', 'collect', 'expedition', 'friend', 'versus', 'training'].every((i) => IDS.includes(i as GuideId)),
    'はじめての あんない・出撃（戦闘）・基地づくり・ネコ部隊（5枠・育成）・あつめる・遠征・なかまの基地・対戦・くんれんじょうの 10画面');
  for (const id of IDS) {
    const g = GUIDES[id];
    const maxSteps = id === 'welcome' ? 9 : 6;   // はじめての あんないは 4つの ボタンを 1つずつ 指すので 9こま
    check(g.id === id && g.steps.length >= 3 && g.steps.length <= maxSteps, `${id}（${g.title}）：${g.steps.length}こま（3〜${maxSteps}）`);
    check(g.steps.every((s) => s.text.length >= 10 && s.text.length <= 130 && FACES.includes(s.face)), `${id}：文は 10〜130字・顔は 4つのどれか`);
  }
  check(!/[ぁ-んァ-ン一-龥]*(ポケモン|ドラえもん|ハローキティ|キティ|ミッキー|ピカチュウ|クラッシュ|バーバリアン)/.test(JSON.stringify(GUIDES)) && /^[ぁ-んァ-ンー]+$/.test(GUIDE_NAME), `名前「${GUIDE_NAME}」は オリジナル（他社の 名前を 使わない）`);
  const sortie = GUIDES.sortie.steps.map((s) => s.text).join('');
  check(/問題カード/.test(sortie) && /⚡/.test(sortie) && /水色/.test(sortie) && /べつの もんだい/.test(sortie) && GUIDES.sortie.steps.length === 6,
    '戦闘：問題カード・⚡・ネコを出す場所・「べつの もんだい」を 説明している');
  // 光る枠の 場所は 画面の ソースに ある
  const used = new Set(IDS.flatMap((i) => GUIDES[i].steps.map((s) => s.target).filter((t): t is string => !!t)));
  const body = allSrc.map(([, s]) => s).join('\n');
  // ホームの 4つの ボタン（hub-<id>）は data-guide={`hub-${it.id}`} で 1か所から つける
  const groups = src('catwars/components/home/HomeGroups.tsx');
  const HUB = ['hub-fight', 'hub-grow', 'hub-collect', 'hub-friend'];
  for (const t of used) {
    const ok = HUB.includes(t) ? /data-guide=\{`hub-\$\{it\.id\}`\}/.test(groups) && /id: 'fight'|'fight'/.test(groups) : new RegExp(`data-guide="${t}"`).test(body);
    check(ok, `光る枠の 場所「${t}」が 画面に ある`);
  }
  const welcome = GUIDES.welcome.steps;
  check(welcome.length === 9 && welcome[0].face === 'smile' && /スケにゃん/.test(welcome[0].text) && /ストーリー|ノラボット|クロマント/.test(welcome[2].text)
    && ['home-next', 'hub-fight', 'hub-grow', 'hub-collect', 'hub-friend'].every((t) => welcome.some((s) => s.target === t)),
    'はじめての あんない：自己紹介・あらまし・ストーリー・「つぎに やること」と 4つの ボタンを 1つずつ 指す');
}

console.log('[2] 絵');
{
  check(GUIDE_ART_BASE === '/assets/guide/sukenyan', '絵の 置き場は public/assets/guide/sukenyan-<顔>.webp');
  for (const f of FACES) {
    const urls = guideArt(f);
    const artName = f === 'smile' ? 'smile-2' : f;   // にっこりは 4まいめ（2026-12-14）
    check(urls[0].endsWith(`-${artName}.webp`) && urls[1].endsWith(`-${f}.svg`), `${f}：新しい WebP（${artName}）が 先・読めないときは むかしの SVG`);
    const w = join(root, 'public', urls[0]);
    check(existsSync(w) && statSync(w).size > 2000 && statSync(w).size <= 80 * 1024, `${f}：新しい WebP が ある・80KB いか（${urls[0]}）`);
    if (existsSync(w)) {
      const b = readFileSync(w);
      check(b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP', `${f}：WebP の 形`);
    }
    const p = join(root, 'public', urls[1]);
    check(existsSync(p), `${f}：控えの 手書き SVG が ある（${urls[1]}）`);
    if (!existsSync(p)) continue;
    const svg = readFileSync(p, 'utf8');
    check(statSync(p).size <= 4096, `${f}：4KB いか（${statSync(p).size}バイト）`);
    check(/viewBox="0 0 128 128"/.test(svg) && /stroke="#1e1b4b"/.test(svg) && /stroke-width="5"/.test(svg) && !/<text|<filter|<image|<script|<mask|gradient/i.test(svg),
      `${f}：128の枠・紺のりんかく太さ5・文字／filter／外の画像／グラデなし（docs/ART_STYLE.md）`);
  }
}

console.log('[3] 見たかどうかの 覚え');
{
  const kv = memLocal as unknown as GuideKV;
  kv.setItem(SAVE_KEYS.guide, '');
  memLocal.removeItem(SAVE_KEYS.guide);
  check(readSeen(kv).length === 0, 'はじめは 何も 見ていない');
  addSeen('base', kv); addSeen('base', kv); addSeen('versus', kv);
  check(readSeen(kv).join() === 'base,versus', '足した画面だけ・二重に 足さない');
  kv.setItem(SAVE_KEYS.guide, '{こわれた');
  check(readSeen(kv).length === 0, 'こわれた 中身は 何も 見ていない ことに する（動く）');
  kv.setItem(SAVE_KEYS.guide, JSON.stringify(['base', 'なぞの画面', 3, 'army']));
  check(readSeen(kv).join() === 'base,army', '知らない 画面の id は すてる');
  const bad: GuideKV = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  check(readSeen(bad).length === 0 && addSeen('army', bad).includes('army'), '読めない・書けない 端末でも 例外を 出さない（その画面を 開くたびに 出るだけ）');
  check(SAVE_KEYS.guide === 'catwars-guide-seen-v1' && (NON_STORE_KEYS as readonly string[]).includes('guide') && !(STORE_IDS as readonly string[]).includes('guide'),
    '鍵は saveKeys.ts の SAVE_KEYS.guide（ストアではない鍵）');
  memLocal.setItem(SAVE_KEYS.guide, JSON.stringify(['base']));
  check(!('guide' in exportBundle().stores) && !JSON.stringify(exportBundle()).includes('catwars-guide'), 'サーバに 送る セーブには 入らない（端末にだけ）');
  const noNet = allSrc.filter(([f]) => f.startsWith('catwars/guide/')).every(([, s]) => !/fetch\(|supabase|rpc|flushEvents|saveCatwarsSave/.test(s));
  check(noNet, 'catwars/guide/ は 通信を しない');
  memLocal.removeItem(SAVE_KEYS.guide);
}

console.log('[4] 流れ');
{
  const st = () => useGuideStore.getState();
  useGuideStore.setState({ active: null, seen: null });
  memLocal.removeItem(SAVE_KEYS.guide);
  check(hasSeenGuide('collect') === false, 'はじめて：まだ 見ていない');
  openGuide('collect');
  check(st().active?.id === 'collect' && st().active?.step === 0, '開く：1こま目');
  st().next(); st().next();
  check(st().active?.step === 2, 'つぎへ：進む');
  st().prev(); st().prev(); st().prev();
  check(st().active?.step === 0, 'もどる：1こま目で とまる');
  closeGuide();
  check(st().active === null && hasSeenGuide('collect') === true && readSeen(memLocal as unknown as GuideKV).includes('collect'), 'とばす：閉じて 見おわりに（端末に 覚える）');
  openGuide('collect');
  const n = GUIDES.collect.steps.length;
  for (let i = 0; i < n; i++) st().next();
  check(st().active === null, 'さいごの「はじめる！」：閉じる');
  openGuide('collect');
  check(st().active?.id === 'collect', '「？」：見おわったあとでも 何度でも 見られる');
  closeGuide();
  openGuide('なぞ' as GuideId);
  check(st().active === null, '知らない 画面は 開かない');
}

console.log('[5] 画面の つなぎ（ソース）');
{
  const files: [GuideId, string][] = [
    ['sortie', 'catwars/components/game/BattleScene.tsx'], ['base', 'catwars/components/BaseBuilder.tsx'],
    ['formation', 'catwars/components/army/FormationScreen.tsx'], ['army', 'catwars/components/army/ArmyRosterScreen.tsx'],
    ['collect', 'catwars/components/collection/CollectionScreen.tsx'], ['expedition', 'catwars/components/expedition/ExpeditionParts.tsx'],
    ['friend', 'catwars/components/friend/FriendParts.tsx'], ['versus', 'catwars/components/versus/VersusParts.tsx'],
    ['training', 'catwars/components/training/TrainingScreen.tsx'],
  ];
  const idx = src('index.tsx');
  check(/useWelcomeGuide\(fromTitle\)/.test(idx) && /hasSeenGuide\('welcome'\)/.test(idx) && /setFromTitle\(true\)/.test(idx) && !/__cwSkipIntro[\s\S]{0,80}openGuide/.test(idx),
    'welcome：タイトルの GAME START の あと はじめての 1回だけ 自動（確かめ用の 近道では 出さない）');
  check(/<GuideHelp id="welcome" \/>/.test(src('catwars/components/CatWars.tsx')), 'welcome：ホームに「？」');
  for (const [id, f] of files) {
    const s = src(f);
    check(new RegExp(`useFirstVisitGuide\\('${id}'`).test(s), `${id}：はじめて来たとき 自動で 出る（${f.split('/').pop()}）`);
    check(new RegExp(`help=(\\{[^}]*)?["']${id}["']`).test(s), `${id}：上の帯に「？」ボタン`);
  }
  const bs = src('catwars/components/game/BattleScene.tsx');
  check(/battlePaused \|\| briefingOpen \|\| guideOpen/.test(bs), '戦闘：案内が 出ているあいだは 戦闘を とめる');
  check(/useFirstVisitGuide\('sortie', !isPvp && !briefingOpen && !battleResult\)/.test(bs), '戦闘：ブリーフィングが 閉じてから 出る');
  check(/index\.tsx/.test('index.tsx') && /<GuideTour \/>/.test(src('index.tsx')), 'アプリの いちばん上に 1つだけ');
  const tour = src('catwars/guide/GuideTour.tsx'), css = src('index.css');
  check(/min-h-\[44px\]/.test(src('catwars/guide/GuideTour.tsx')) && /size="sm"/.test(tour), '押せるものは 44px いじょう（ボタン sm・「？」は 44×44）');
  check(!/text-\[\d+px\]|text-white\/|#[0-9a-fA-F]{3,8}\b|text-xs|text-\[1[01]px\]/.test(tour), 'トークンと部品だけ（12px 未満・16進の色・white/NN を 使っていない）');
  check(/\.cw-guide-ring[\s\S]*prefers-reduced-motion[\s\S]*\.cw-guide-ring \{ transition: none; \}/.test(css) && !/@keyframes cw-guide/.test(css), '光る枠は 点滅しない・「動きを減らす」では うつりも 止める');
  check(/Escape/.test(tour) && /role="dialog"/.test(tour) && /aria-modal/.test(tour), 'Esc で とばせる・dialog');
}

console.log(fails === 0 ? '\nぜんぶ 合格' : `\n${fails} こ 不合格`);
process.exit(fails === 0 ? 0 : 1);
