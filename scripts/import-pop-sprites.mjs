#!/usr/bin/env node
/**
 * 先生の 新しい 絵（ポップな ストリート調。白い背景の JPEG）を、ゲームで 使う 大きさの WebP に して 置く道具（直しA 2026-12-14）。
 *
 *   node scripts/import-pop-sprites.mjs <元の絵の フォルダ>            … 名前どおりの <名前>.jpg を まとめて
 *   node scripts/import-pop-sprites.mjs <フォルダ> --only melee-1,tank-2 … 名前を しぼる
 *   node scripts/import-pop-sprites.mjs <フォルダ> --dry                 … 書かずに 確かめる
 *   node scripts/import-pop-sprites.mjs <フォルダ> --force               … すでに ある 絵も 書きなおす（作り直すとき だけ）
 *
 * 名前と 置き場所（**同じ名前で 上書きしない**きまり。新しい フォルダ。--force なしでは 書かない）：
 *   ネコ・宇宙人   <系統>-<段>（melee-1 … boss-overlord-3・alien-1）   → public/assets/sprites/pop/chars/<名前>.webp      320×320
 *   敵・章の ボス  enemy-<種類>・boss-ch1〜ch8                         → public/assets/sprites/pop/enemies/<名前>.webp    320×320
 *   案内役         guide-smile | idea | hmm | serious                   → public/assets/guide/sukenyan-<顔>.webp             320×320（胸から上。下は 切らない）
 *                  guide-smile-2（先生の 4まいめ・手をふる にっこり。2026-12-14）   → public/assets/guide/sukenyan-smile-2.webp
 *   施設7          fac-core|generator|barracks|camp|wall|turret|trap          → public/assets/sprites/pop/facilities/<名前>.webp  320×320（2026-12-14。`FacilityImg.tsx` が 読む）
 *   施設 新6       fac-lab|radar|satellite|dome|launcher|crystal               → 同じ facilities/（2026-12-14。まだ 使う画面は 無い＝段階3 で 使う）
 *   区画の主15     rival-<区画の key>（bignum graph div1 angle suihei decimal div2 rounding calcrules area decmuldiv fraction change solid ratio）
 *                  → public/assets/sprites/pop/rivals/<key>.webp   320×320・左むき（`territory/BossArt.tsx` が 読む。2026-12-14）
 *   伝説の宇宙ネコ6 legend-comet|nova|aurora|luna|galaxia|blackhole         → public/assets/sprites/pop/legends/<名前>.webp  320×320・右むき（まだ 使う画面は 無い＝段階4）
 *
 * へんかん：ふちから つながる 白を 消す → ふちの 白い にじみを 取る → キャラの 外枠で 切りぬく → 正方形に 余白（約6%）→ 320px・品質 85・透過。
 * **向き**：ネコは 右むき・敵と ボスは 左むき（`enemySprites.ts` は 反転しない）。届いた 絵が ぎゃくの ものは FLIP の 表で 左右はんてん。
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SIZE = 320;
const MARGIN = 0.06;
const TOL = 30; // 白と みなす ずれ（JPEG の にじみを 見こむ）

/** 届いた 絵の 向きが きまりと ぎゃくの もの（目で 見て きめた。2026-12-14） */
const FLIP = new Set([
  'enemy-runner', // 右むきで 走る → 敵は 左むき
  'boss-ch5',     // 右むき（大砲と 橋の 門が 右）→ ボスは 左むき
]);

/** 輪の 中・マントの ひだの 中に 白い 背景が とじこめられて いる 絵（ふちから つながって いない 大きな 白を 背景として 消す。キャラの 白い 毛の ある 絵には 使わない） */
const CLEAR_POCKETS = new Set(['legend-aurora', 'legend-blackhole', 'legend-luna']);
const POCKET_MIN = 3000;

const CHAR_NAMES = [
  ...['melee', 'ranged', 'tank', 'magic', 'speed', 'flying', 'healer', 'bomber', 'boss-titan', 'boss-artillery', 'boss-overlord']
    .flatMap((f) => [1, 2, 3].map((s) => `${f}-${s}`)),
  'alien-1',
];
const ENEMY_NAMES = [
  ...['grunt', 'shooter', 'runner', 'brute', 'guard', 'medic', 'kamikaze', 'flyer', 'elite'].map((k) => `enemy-${k}`),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `boss-ch${n}`),
];
const GUIDE_FACES = ['smile', 'idea', 'hmm', 'serious', 'smile-2'];
const FAC_NAMES = [
  'fac-core', 'fac-generator', 'fac-barracks', 'fac-camp', 'fac-wall', 'fac-turret', 'fac-trap',
  'fac-lab', 'fac-radar', 'fac-satellite', 'fac-dome', 'fac-launcher', 'fac-crystal',
];
/** 区画の主（区画の key＝`territory/regions.ts`。入力の 名前は rival-<key>.jpg） */
const RIVAL_KEYS = ['bignum', 'graph', 'div1', 'angle', 'suihei', 'decimal', 'div2', 'rounding', 'calcrules', 'area', 'decmuldiv', 'fraction', 'change', 'solid', 'ratio'];
const RIVAL_NAMES = RIVAL_KEYS.map((k) => `rival-${k}`);
const LEGEND_NAMES = ['legend-comet', 'legend-nova', 'legend-aurora', 'legend-luna', 'legend-galaxia', 'legend-blackhole'];

function slotOf(name, root) {
  if (CHAR_NAMES.includes(name)) return { out: path.join(root, 'sprites/pop/chars', `${name}.webp`), kind: 'char' };
  if (ENEMY_NAMES.includes(name)) return { out: path.join(root, 'sprites/pop/enemies', `${name}.webp`), kind: 'enemy' };
  if (FAC_NAMES.includes(name)) return { out: path.join(root, 'sprites/pop/facilities', `${name}.webp`), kind: 'facility' };
  if (RIVAL_NAMES.includes(name)) return { out: path.join(root, 'sprites/pop/rivals', `${name.slice('rival-'.length)}.webp`), kind: 'rival' };
  if (LEGEND_NAMES.includes(name)) return { out: path.join(root, 'sprites/pop/legends', `${name}.webp`), kind: 'legend' };
  const g = /^guide-(.+)$/.exec(name);
  if (g && GUIDE_FACES.includes(g[1])) return { out: path.join(root, 'guide', `sukenyan-${g[1]}.webp`), kind: 'guide' };
  return null;
}

/** ふちから つながる 白を 透明に し、のこった ふちの 白い にじみ（黒い 線と 白の まざった 灰色）を うすく する */
export function cutOut(rgba, w, h, tol = TOL, pocketMin = 0) {
  const near = (i) => rgba[i] >= 255 - tol && rgba[i + 1] >= 255 - tol && rgba[i + 2] >= 255 - tol;
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => { const p = y * w + x; if (!seen[p] && near(p * 4)) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  if (pocketMin > 0) {
    // 中に とじこめられた 白（pocketMin こ いじょうの まとまり）も 背景として 消す
    const lab = new Uint8Array(w * h);
    for (let s0 = 0; s0 < w * h; s0++) {
      if (seen[s0] || lab[s0] || !near(s0 * 4)) continue;
      const comp = [s0]; lab[s0] = 1; let n = 0;
      while (comp.length) {
        const p = comp.pop(); n++;
        const x = p % w, y = (p - x) / w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !lab[q] && !seen[q] && near(q * 4)) { lab[q] = 1; comp.push(q); }
      }
      if (n >= pocketMin) push(s0 % w, (s0 - (s0 % w)) / w, true);
    }
  }
  let removed = 0;
  while (stack.length) {
    const p = stack.pop();
    rgba[p * 4 + 3] = 0; removed++;
    const x = p % w, y = (p - x) / w;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  // 透明に となりあう 2マスぶんの ふち：線の 黒と 白が まざった 灰色（色が うすい）は 黒い線の 色に して うすく
  const isT = (p) => rgba[p * 4 + 3] === 0;
  let ring = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (isT(p)) continue;
    if ((x > 0 && isT(p - 1)) || (x < w - 1 && isT(p + 1)) || (y > 0 && isT(p - w)) || (y < h - 1 && isT(p + w))) ring.push(p);
  }
  const fringe = new Set(ring);
  // 2マスめ
  for (const p of ring) {
    const x = p % w, y = (p - x) / w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !isT(q)) fringe.add(q);
  }
  for (const p of fringe) {
    const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum > 70 && sat < 45) {
      rgba[p * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (255 - lum) / 230)));
      rgba[p * 4] = 22; rgba[p * 4 + 1] = 20; rgba[p * 4 + 2] = 30;
    }
  }
  return removed;
}

/** ふちから つながって いない（とじた わっかの 中の）白い まとまり：大きさだけ 報告 */
function enclosedWhite(rgba, w, h) {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || rgba[s * 4 + 3] === 0) continue;
    const i = s * 4;
    if (!(rgba[i] >= 248 && rgba[i + 1] >= 248 && rgba[i + 2] >= 248)) continue;
    const st = [s]; seen[s] = 1; let n = 0;
    while (st.length) {
      const p = st.pop(); n++;
      const x = p % w, y = (p - x) / w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || seen[q] || rgba[q * 4 + 3] === 0) continue;
        const j = q * 4;
        if (rgba[j] >= 248 && rgba[j + 1] >= 248 && rgba[j + 2] >= 248) { seen[q] = 1; st.push(q); }
      }
    }
    if (n > 800) out.push(n);
  }
  return out;
}

async function convert(file, name, slot, opts) {
  const { data, info } = await sharp(file, { failOn: 'none' }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const removed = cutOut(data, w, h, TOL, CLEAR_POCKETS.has(name) ? POCKET_MIN : 0);
  const pockets = enclosedWhite(data, w, h);
  // 外枠（alpha が 少しでも ある 所）
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error(`${name}: キャラが 見つからない`);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  let img = sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: bw, height: bh });
  if (FLIP.has(name)) img = img.flop();
  const inner = Math.round(SIZE * (1 - MARGIN * 2));
  const guide = slot.kind === 'guide';
  // 案内役は 胸から 上で 絵が 下で 切れて いるので、下には 余白を 作らない（下に そろえる）
  const avail = guide ? { w: inner, h: SIZE - Math.round(SIZE * MARGIN) } : { w: inner, h: inner };
  const scale = Math.min(avail.w / bw, avail.h / bh);
  const rw = Math.max(1, Math.round(bw * scale)), rh = Math.max(1, Math.round(bh * scale));
  const resized = await img.resize(rw, rh, { kernel: 'lanczos3' }).png().toBuffer();
  const left = Math.round((SIZE - rw) / 2);
  const top = guide ? SIZE - rh : Math.round((SIZE - rh) / 2);
  const buf = await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: resized, left, top }])
    .webp({ quality: 85, alphaQuality: 100, effort: 5 })
    .toBuffer();
  const pct = (100 * removed / (w * h)).toFixed(0);
  const note = `${w}x${h} 白 ${pct}% 消す・外枠 ${bw}x${bh}${FLIP.has(name) ? '・左右はんてん' : ''}${pockets.length ? `・! 中に 白い まとまり ${pockets.join(',')}px` : ''}`;
  if (opts.dry) { console.log(`(dry) ${name}: ${note} → ${slot.out}`); return; }
  fs.mkdirSync(path.dirname(slot.out), { recursive: true });
  fs.writeFileSync(slot.out, buf);
  console.log(`✓ ${name}: ${note}  ${(buf.length / 1024).toFixed(0)}KB`);
}

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = (n) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const only = flag('--only')?.split(',') ?? null;
const rootOpt = flag('--out');
const dry = bool('--dry');
const force = bool('--force');
const dir = args[0];
if (!dir || !fs.existsSync(dir)) { console.error('使い方: node scripts/import-pop-sprites.mjs <元の絵の フォルダ> [--only a,b] [--dry] [--force]'); process.exit(1); }
const root = path.resolve(rootOpt ?? 'public/assets');
const names = [...CHAR_NAMES, ...ENEMY_NAMES, ...GUIDE_FACES.map((f) => `guide-${f}`), ...FAC_NAMES, ...RIVAL_NAMES, ...LEGEND_NAMES];
let done = 0, skipped = 0;
const missing = [];
for (const name of names) {
  if (only && !only.includes(name)) continue;
  const file = path.join(dir, `${name}.jpg`);
  if (!fs.existsSync(file)) { missing.push(name); continue; }
  const slot = slotOf(name, root);
  if (fs.existsSync(slot.out) && !force && !dry) { console.log(`- ${name}: もう ある（同じ名前で 上書きしない。作り直すときは --force）`); skipped++; continue; }
  await convert(file, name, slot, { dry });
  done++;
}
console.log(`${done}まい へんかん・${skipped}まい とばした${missing.length ? `・絵が ないもの：${missing.join(' ')}` : ''}`);
