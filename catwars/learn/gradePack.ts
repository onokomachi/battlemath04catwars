/**
 * 学年パック：その学年で「どの単元の、どの問題を出すか」。
 *
 * CAT-WARS の問題は、SOL の単元アプリと同じ問題・同じ答え方にする（2026-11-15 持ち主と決めた）。
 * 問題の作り方と解答画面は apps/<app>/（単元アプリの写し。SANMON と同じもの）。
 * ここは「単元（町）→ 出せる問題（ラウンド）」の対応だけを持つ。
 *
 * 問題の部品は 単元（アプリ）ごとに 読む（apps/registryLoaders.ts。loadUnits）。apps/registry.ts（全部いり）は 画面から 読まない。
 * ゲーム本体はこのパックだけを見る。5年・6年は、パック（単元の一覧・apps の写し・カタログ）を足す。
 * 単元の一覧と分け方は kit の SANMON_UNITS と同じ（共通スタミナ・町のスタミナの鍵をそろえるため）。
 */
import { CATALOGS, lookupSkill } from 'learning-app-kit/catalog';
import { SANMON_UNITS } from 'learning-app-kit/sanmon';
import type { AppRoundDef } from '../../apps/types';
import { APP_ROUND_LOADERS } from '../../apps/registryLoaders';

export type RoundRegistry = Record<string, Record<string, AppRoundDef>>;

export interface PackUnit {
  /** 単元の鍵（kit の町の key と同じ） */
  key: string;
  name: string;
  appId: string;
  /** その単元に入れるモジュール（無ければアプリの全部） */
  modules?: string[];
}

export interface PackRound {
  unitKey: string;
  appId: string;
  /** apps/registry の鍵（app → round） */
  regKey: string;
  round: string;
  /** 記録の名前（単元アプリの skill_id＝カタログの項目）。熟達・わすれかけ・章の条件は すべて これで 数える */
  skillId: string;
  /** 解答画面に わたす レベル名。ふつうは skillId と 同じ（ちがうのは LEVEL_SKILL_IDS の ぶんだけ） */
  level: string;
  label: string;
  moduleTitle: string;
  /** むずかしさ 1〜5（カタログの並びから。あとで学級の正答率に置きかえる） */
  difficulty: number;
}

/** 1つの単元アプリの問題が、registry の複数の鍵に分かれているもの */
const REG_KEYS: Record<string, string[]> = { syousu: ['syousu', 'decimal'] };

/**
 * 解答画面の レベル名と カタログの 項目名が ちがうもの（appId → レベル名 → 項目名）。小数の たし算・ひき算の 写し
 * （apps/syousu の DECIMAL_ROUNDS）は `add-basic`、カタログと 単元アプリの 記録は `addsub-add-basic`。
 * apps/ は 直さず ここで 対応させる（**記録は 必ず 項目名で 送る**）。
 */
export const LEVEL_SKILL_IDS: Record<string, Record<string, string>> = {
  syousu: Object.fromEntries(['add-basic', 'add-diff', 'sub-basic', 'sub-diff', 'sub-whole'].map((l) => [l, `addsub-${l}`])),
};
const skillIdOfLevel = (appId: string, level: string): string => LEVEL_SKILL_IDS[appId]?.[level] ?? level;

/** わり算の筆算は2つの単元に分かれる：筆算そのもの（hissan-?-1＝÷1けた／?-2・?-3＝÷2けた）。ほかの項目は共有 */
const unitAccepts = (unitKey: string, skillId: string): boolean => {
  const m = /^hissan-\d-(\d)$/.exec(skillId);
  if (!m) return true;
  if (unitKey === 'div1') return m[1] === '1';
  if (unitKey === 'div2') return m[1] !== '1';
  return true;
};

export const GRADE = 4;

/** 単元アプリのある単元だけ（アプリの無い単元は、単元アプリと同じ問題が無いので出さない） */
export const PACK_UNITS: PackUnit[] = SANMON_UNITS
  .filter((u) => !!u.appId)
  .map((u) => ({ key: u.key, name: u.name, appId: u.appId!, modules: u.modules }));

/**
 * 系統（ネコ）と単元の結びつき（2026-11-15 CW-4a）。その系統のレベルの上限は、ここに書いた単元の「かけら」で上がる。
 * ゲーム本体に4年の単元名を書かないため、パックに書く。ここに無い系統（ボス）は「全単元」。
 * 8系統に 12単元を 1〜2個ずつ（魔法系＝分数・小数、タンク系＝わり算の筆算 など。役わりの感じが合うものを）。
 */
export const FAMILY_UNITS: Record<string, string[]> = {
  magic: ['fraction', 'decimal'],
  giant: ['div1', 'div2'],
  archer: ['rounding', 'ratio'],
  bomber: ['decmuldiv', 'calcrules'],
  flying: ['suihei'],
  speed: ['change'],
  healer: ['area'],
  barbarian: ['solid'],
};
/** その系統に結びついた単元の key（パックに無い系統は全単元） */
export function unitsForFamily(familyId: string): string[] {
  const keys = FAMILY_UNITS[familyId];
  const all = PACK_UNITS.map((u) => u.key);
  if (!keys) return all;
  return keys.filter((k) => all.includes(k));
}
export const UNIT_NAME_BY_KEY: Record<string, string> = Object.fromEntries(PACK_UNITS.map((u) => [u.key, u.name]));

/** アプリのカタログでの並び順（小さいほど先に学ぶ） */
function catalogOrder(appId: string, skillId: string): number {
  const all = (CATALOGS[appId]?.modules ?? []).flatMap((m) => m.skills.map((x) => x.skill_id));
  const i = all.indexOf(skillId);
  return i < 0 ? all.length : i;
}

/** registry（apps の解答画面の一覧）から、単元ごとの出せる問題を作る */
export function buildPackRounds(registry: RoundRegistry): PackRound[] {
  const out: PackRound[] = [];
  for (const u of PACK_UNITS) {
    for (const regKey of REG_KEYS[u.appId] ?? [u.appId]) {
      for (const [round, def] of Object.entries(registry[regKey] ?? {})) {
        // 1つのラウンドに複数のレベルがあるときは、レベルごとに1件にする（記録の名前を項目にそろえるため）
        for (const level of def.levels) {
          const skillId = skillIdOfLevel(u.appId, level);
          const s = lookupSkill(u.appId, skillId);
          if (!s || s.is_extra) continue;
          if (u.modules && !u.modules.includes(s.module_id)) continue;
          if (!unitAccepts(u.key, skillId)) continue;
          out.push({
            unitKey: u.key, appId: u.appId, regKey, round, skillId, level,
            label: s.label, moduleTitle: s.module_title, difficulty: 3,
          });
        }
      }
    }
  }
  // 同じ単元に同じ項目が2つの鍵から入ることがあるので、1つにする
  const seen = new Set<string>();
  const uniq = out.filter((r) => { const k = `${r.unitKey}/${r.skillId}`; if (seen.has(k)) return false; seen.add(k); return true; });
  // むずかしさ 1〜5：**その単元の中で**先に学ぶ項目ほど 1、あとの項目ほど 5（あとで学級の正答率に置きかえる）
  for (const u of PACK_UNITS) {
    const mine = uniq.filter((r) => r.unitKey === u.key).sort((a, b) => catalogOrder(a.appId, a.skillId) - catalogOrder(b.appId, b.skillId));
    mine.forEach((r, i) => { r.difficulty = mine.length < 2 ? 3 : 1 + Math.round((i / (mine.length - 1)) * 4); });
  }
  out.length = 0; out.push(...uniq);
  return out;
}

const skillIdCache = new Map<string, string[]>();

/**
 * その単元の項目（skill_id）の一覧＝出せる問題の 項目と 同じ（並びは カタログの順）。**カタログだけで 数える**（問題の部品を 読まない。
 * ネコ部隊・出撃メンバーの 画面が 全単元を 読みこまないように。2026-12-21）。かけら（learn/shards.ts）・章の条件・わすれかけ が 使う。
 */
export function unitSkillIds(unitKey: string): string[] {
  let ids = skillIdCache.get(unitKey);
  if (!ids) {
    const u = PACK_UNITS.find((x) => x.key === unitKey);
    ids = !u ? [] : [...new Set((CATALOGS[u.appId]?.modules ?? [])
      .filter((m) => !u.modules || u.modules.includes(m.module_id))
      .flatMap((m) => m.skills.map((x) => x.skill_id))
      .filter((id) => unitAccepts(unitKey, id)))];
    skillIdCache.set(unitKey, ids);
  }
  return [...ids];
}

/* ---------- 問題は 単元（アプリ）ごとに 読む（2026-12-21） ---------- */

export type Pack = { registry: RoundRegistry; rounds: PackRound[] };
/** failed＝読めなかった（待ちきれなかった）単元の key。rounds には 入らない */
export type PackLoad = Pack & { failed: string[] };
export type RoundLoaders = Record<string, () => Promise<Record<string, AppRoundDef>>>;

let loaders: RoundLoaders = APP_ROUND_LOADERS;
let loaded: RoundRegistry = {};
const jobs = new Map<string, Promise<void>>();

/** 1つの置き場（apps の鍵）を 読む。読めたら 覚える。**失敗は 覚えない**（つぎに もういちど 読みに いく） */
function loadRegKey(key: string): Promise<void> {
  if (loaded[key]) return Promise.resolve();
  let p = jobs.get(key);
  if (!p) {
    p = Promise.resolve()
      .then(() => loaders[key]!())
      .then((rounds) => { loaded[key] = rounds; });
    jobs.set(key, p);
    const done = () => { if (jobs.get(key) === p) jobs.delete(key); };
    p.then(done, done);
  }
  return p;
}
const regKeysOfUnit = (u: PackUnit): string[] => REG_KEYS[u.appId] ?? [u.appId];

/**
 * その単元のぶんだけ 読む。ぜんぶ 読めるか 失敗が 決まるまで 待つ（はやい単元に 出題が かたよらないように、途中では 返さない）。
 * softMs を 渡すと：その時間が すぎて 1つでも 読めていれば、読めた単元だけで 返す（回線が 止まった ときに ずっと 待たせない。のこりは failed）。
 */
export function loadUnits(unitKeys: readonly string[], softMs?: number): Promise<PackLoad> {
  const units = PACK_UNITS.filter((u) => unitKeys.includes(u.key));
  const ready = (u: PackUnit) => regKeysOfUnit(u).every((k) => !!loaded[k]);
  const snapshot = (): PackLoad => {
    const ok = new Set(units.filter(ready).map((u) => u.key));
    const registry = { ...loaded };
    return { registry, rounds: buildPackRounds(registry).filter((r) => ok.has(r.unitKey)), failed: units.filter((u) => !ok.has(u.key)).map((u) => u.key) };
  };
  return new Promise((resolve) => {
    let done = false;
    let late = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => { if (done) return; done = true; if (timer) clearTimeout(timer); resolve(snapshot()); };
    const each = units.map((u) => Promise.all(regKeysOfUnit(u).map(loadRegKey)).then(() => { if (late) finish(); }, () => {}));
    void Promise.all(each).then(finish);
    if (softMs) timer = setTimeout(() => { late = true; if (units.some(ready)) finish(); }, softMs);
  });
}

/** 全単元を 読む（試験・くんれんじょう の 全部の一覧用）。1つでも 読めなければ 失敗にする */
export async function loadPack(): Promise<Pack> {
  const p = await loadUnits(PACK_UNITS.map((u) => u.key));
  if (p.failed.length) throw new Error(`pack load failed: ${p.failed.join(',')}`);
  return { registry: p.registry, rounds: p.rounds };
}

/** 試験の差しかえ（null で もとにもどす。読んだ覚えも すてる） */
export function __setRoundLoadersForTest(l: RoundLoaders | null): void { loaders = l ?? APP_ROUND_LOADERS; loaded = {}; jobs.clear(); }

/** 報酬の重み（0.75〜1.45）。むずかしい項目ほど多い。かんたんな項目だけの周回を得にしない */
export function rewardWeight(difficulty: number): number {
  const d = Math.max(1, Math.min(5, difficulty || 3));
  return 0.75 + 0.175 * (d - 1);
}
