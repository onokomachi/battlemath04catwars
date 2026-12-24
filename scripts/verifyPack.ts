/**
 * 学年パックの検査：すべての単元に出せる問題があり、すべての項目で問題を作れることを確かめる。
 *   npm run test:pack
 * （解答画面は React の部品なので、ここでは問題を作る関数 make だけを呼ぶ。SANMON の verify-app-rounds と同じ考え方）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ROUNDS } from '../apps/registry';
import { buildPackRounds, unitSkillIds, PACK_UNITS, LEVEL_SKILL_IDS } from '../catwars/learn/gradePack';
import { catalogTownOf, buildPortalLog } from '../catwars/bridge';

const rounds = buildPackRounds(APP_ROUNDS);
let bad = 0;
for (const u of PACK_UNITS) {
  const mine = rounds.filter((r) => r.unitKey === u.key);
  const diffs = [1, 2, 3, 4, 5].map((d) => mine.filter((r) => r.difficulty === d).length).join('/');
  console.log(`${mine.length ? '✓' : '✗'} ${u.name}（${u.key}・${u.appId}）: ${mine.length}項目  むずかしさ1〜5=${diffs}`);
  if (mine.length === 0) bad++;
}
// カタログの 項目は ぜんぶ 出題でき、記録の名前は カタログ catwars に ある（送れる）
for (const u of PACK_UNITS) {
  const have = new Set(rounds.filter((r) => r.unitKey === u.key).map((r) => r.skillId));
  const lack = unitSkillIds(u.key).filter((id) => !have.has(id));
  if (lack.length) { console.log(`✗ ${u.name}：出題できない 項目 ${lack.join(', ')}`); bad++; }
}
const unsendable = rounds.filter((r) => !catalogTownOf(r.skillId));
if (unsendable.length) { console.log(`✗ カタログ catwars に 無い 記録名: ${unsendable.map((r) => r.skillId).join(', ')}`); bad++; }
// 小数の たし算・ひき算：26項目ぜんぶ・解答画面には レベル名・記録は addsub-… で
const dec = rounds.filter((r) => r.unitKey === 'decimal');
const addsub = Object.entries(LEVEL_SKILL_IDS.syousu);
const okAddSub = dec.length === 26 && addsub.every(([level, skillId]) => {
  const r = dec.find((x) => x.skillId === skillId);
  if (!r || r.level !== level || !APP_ROUNDS[r.regKey]?.[r.round]) return false;
  const log = buildPortalLog({ unitKey: 'decimal', skillId: r.skillId, appId: r.appId, perfect: true, ts: 1 });
  return log?.skillId === skillId && !!log.moduleId;
});
if (!okAddSub) { console.log(`✗ 小数の たし算・ひき算が 正しく 出せない（小数 ${dec.length}項目）`); bad++; }
else console.log('✓ 小数：26項目ぜんぶ 出題でき、たし算・ひき算 5項目の 記録は addsub-… で 送る');
let made = 0;
for (const r of rounds) {
  const def = APP_ROUNDS[r.regKey]?.[r.round];
  if (!def?.make) continue;
  try {
    for (let i = 0; i < 20; i++) { if (def.make(r.level) == null) throw new Error('null'); }
    made++;
  } catch (e) { console.log(`✗ 問題を作れない: ${r.regKey}/${r.round} (${r.skillId}) ${(e as Error).message}`); bad++; }
}
const keys = new Set(rounds.map((r) => `${r.unitKey}/${r.skillId}`));
if (keys.size !== rounds.length) { console.log(`✗ 同じ単元に同じ項目が重なっている（${rounds.length - keys.size}件）`); bad++; }
console.log(`合計 ${rounds.length} 項目・うち ${made} 項目で問題を各20回作れた`);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// アプリが使う CSS 変数が、紙（.app-paper）に ぜんぶ ある（足りないと 図形が 黒く ぬりつぶされる）
{
  const used = new Set<string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/var\((--[a-zA-Z0-9-]+)/g)) used.add(m[1]);
    }
  };
  walk(path.join(root, 'apps'));
  const block = fs.readFileSync(path.join(root, 'index.css'), 'utf8').match(/\.app-paper\s*\{([^}]*)\}/)?.[1] ?? '';
  const defined = new Set([...block.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((m) => m[1]));
  const missing = [...used].filter((v) => !defined.has(v));
  if (missing.length || !used.size) { console.log(`✗ 紙（.app-paper）に定義の無い CSS 変数: ${missing.join(' ')}（index.css に足す）`); bad++; }
  else console.log(`✓ アプリの CSS 変数 ${used.size} 個は、紙にぜんぶ定義してある`);
}
process.exit(bad ? 1 : 0);
