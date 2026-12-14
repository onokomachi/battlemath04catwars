/** territory.mjs が 使う：その区画の 4つの 条件を 端末の 記録で ぜんぶ そろえる 材料を JSON で 出す（node scripts/e2e/lib/territorySeed.ts ではなく npx tsx で 実行）。 */
import { CATALOGS } from 'learning-app-kit/catalog';
import { SANMON_UNITS, SANMON_RULES } from 'learning-app-kit/sanmon';

const key = process.argv[2] ?? 'fraction';
const u = SANMON_UNITS.find((x) => x.key === key)!;
const skills = (CATALOGS[u.appId!]?.modules ?? []).filter((m) => !u.modules || u.modules.includes(m.module_id)).flatMap((m) => m.skills.map((s) => s.skill_id));
const need = Math.ceil(skills.length * SANMON_RULES.practiceRatio);
const mastery = Object.fromEntries(skills.slice(0, need).map((s) => [s, { perfectStreak: 5, attempts: 5, corrects: 5 }]));
const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
const testSkill = u.testSkill ?? 'mock-test';
const ledger = {
  v: 1,
  apps: { [u.appId!]: { days, tests: { [testSkill]: Object.fromEntries(days.map((d) => [d, { all: true }])) } } },
};
const trial = [{ eventId: 'e2e-trial', ts: 1, mode: '極限', floor: 8, floors: 8, score: 0, soloComplete: true }];
console.log(JSON.stringify({ app: u.appId, need, total: skills.length, mastery, ledger, trial, testSkill }));
