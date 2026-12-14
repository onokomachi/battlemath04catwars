/**
 * くんれんじょう（訓練場）の 数え方（2026-12-10 先生と決めた）。純粋な関数だけ（試験 scripts/trainingTest.ts）。
 *
 * SANMON の「スタミナ道場」（SANMON の services/dojo.ts）と **同じしくみ**：
 *   CAT-WARS の中で 単元を えらび、単元アプリと **同じ問題・同じ答え方**（apps/ の写し）を解く。
 *   その記録は **単元アプリで解いたのと同じ記録**（app_id＝その単元アプリ・skill_id＝解答画面が付ける名前）として 送る。
 *   だから サーバの きまりどおり、その町の スタミナ・共通スタミナが たまる（数は サーバが決める。ここでは 決めない）。
 *
 * これは **戦闘の問題とは 別の道**。戦闘の問題は 今までどおり app_id `catwars`（portal/answerSync.ts）。
 * くんれんじょうの記録を `catwars` で送ると「戦闘 → スタミナ → 戦闘」の輪に なる（逆に 戦闘の記録を 単元アプリの app_id で送ってもいけない）。
 *
 * 数え方（単元アプリの progressStore・SANMON の道場と同じ）：
 *   ・5問れんぞくノーミスで 熟達（MASTERY_STREAK）
 *   ・とちゅうでやめた記録は 記録に のこすだけ。熟達も ふくしゅうの予定も 動かさない
 *   ・ふくしゅうの予定は kit の scheduleAfterResult（本番テスト・ボス戦の記録では 動かさない）
 *   ・はじめて 解く項目は サーバの記録（my_skill_state）の「つづけて正解」「ふくしゅうの予定」から つづける。
 *     試行の数（attempts）は サーバの数に 足さない＝PRISM で 二重に 数えない
 */
import { CATALOGS } from 'learning-app-kit/catalog';
import { SANMON_UNITS, SANMON_RULES } from 'learning-app-kit/sanmon';
import { scheduleAfterResult, type ReviewState } from 'learning-app-kit/review';
import type { MySkillRow } from 'learning-app-kit/sync';
import type { AppRoundDef } from '../../apps/types';

/** 熟達＝5問れんぞくノーミス（単元アプリの progressStore と同じ） */
export const MASTERY_STREAK = 5;
/** 本番テストの記録に付ける項目の名前の おわり（練習の「項目」とは 別。練習の「きょう あと いくつ」に 混ぜない。SANMON の services/dojo.ts と同じ） */
export const TEST_ITEM_SUFFIX = '/__test';
/**
 * 1日に 1項目で たまる スタミナの上限の 見こみ（画面の「きょう あと いくつ」の計算用）。**決めるのは サーバ**：
 * サーバの sanmon_dojo_today が `cap` を 返すので、読めたら それを 使う（`TrainingToday.cap`）。これは 読めるまでの 見こみだけ。
 */
export const DAILY_SKILL_CAP = 5;
/** 町のスタミナの上限（kit の SANMON_RULES.townCap。画面の表示用） */
export const TOWN_CAP = SANMON_RULES.townCap;

export type RoundRegistry = Record<string, Record<string, AppRoundDef>>;

/* ---------------- 町の項目 ---------------- */

export interface TrainingItem {
  /** くんれんじょうの中での名前（app/レベル） */
  key: string;
  app: string;
  /** registry の アプリの置き場（小数の たし算・ひき算は 'decimal'） */
  regApp: string;
  round: string;
  level: string;
  /** この項目を解くと付く記録の名前（はじめは見こみ。解いたあとは 実際に付いた名前も足す） */
  skills: string[];
  label: string;
  moduleId: string;
  moduleTitle: string;
}

/**
 * レベルの名前と 記録の名前が ちがう項目（アプリの解答画面が 別の名前で記録する）。SANMON の services/dojo.ts の OVERRIDES と同じ。
 * エラーハンターは「正しいかを見る」と「直す」で 名前が分かれる（単元アプリでも同じ）。
 * SANMON 側が 変わったら ここも 合わせる（試験 scripts/trainingTest.ts が「全部のレベルが 項目に なる」を 見る）。
 */
export const OVERRIDES: Record<string, Record<string, { skills: string[]; label: string; moduleId: string; moduleTitle: string }>> = {
  gaisu: { 'eh-gaisu': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  hissan: { 'eh-div': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  bai: { 'eh-bai': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  ookiikazu: { 'eh-ookiikazu': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  oresen: { 'eh-oresen': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  kakudo: { 'eh-kakudo': { skills: ['eh-judge', 'eh-fix'], label: 'まちがいを さがせ', moduleId: 'error-hunter', moduleTitle: 'エラーハンター' } },
  syousu: {
    decompose: { skills: ['decompose-3'], label: '小数を 分解する', moduleId: 'place-value', moduleTitle: '小数のしくみ' },
    error: { skills: ['judge-correct', 'fix-number', 'fix-sign'], label: 'まちがいを さがせ', moduleId: 'place-value', moduleTitle: 'エラーハンター' },
    ...Object.fromEntries(['add-basic', 'add-diff', 'sub-basic', 'sub-diff', 'sub-whole'].map((l) => [l, {
      skills: [`addsub-${l}`, `addsub-build-${l}`, `addsub-master-${l}`], label: '', moduleId: 'decimal-addsub', moduleTitle: '',
    }])),
  },
};

/** 記録の名前 → その町（サーバの _sanmon_pool と同じ分け方。わり算の筆算は ÷1けた／÷2けた で分かれ、ほかは両方の町） */
export function townsOfSkill(app: string, skill: string, moduleId: string): string[] {
  if (app === 'hissan') {
    if (/^hissan-\d-1$/.test(skill)) return ['div1'];
    if (/^hissan-\d-[23]$/.test(skill)) return ['div2'];
    return ['div1', 'div2'];
  }
  if (app === 'syousu') {
    return SANMON_UNITS.filter((u) => u.appId === 'syousu' && (u.modules ?? []).includes(moduleId)).map((u) => u.key);
  }
  return SANMON_UNITS.filter((u) => u.appId === app).map((u) => u.key);
}

/** 解答画面の置き場のキー（小数の たし算・ひき算は 'decimal'）。その町の単元アプリが使うもの */
export const regAppsOf = (app: string): string[] => (app === 'syousu' ? ['syousu', 'decimal'] : [app]);

/**
 * その町のくんれんじょうで 解ける項目（単元アプリの解答画面の写しがあるもの）。カタログの並び順。
 * learned＝解いたときに 実際に付いた記録の名前（項目の key → 名前）。見こみに無い名前でも「きょう あと いくつ」を正しく出すため
 */
export function trainingItems(registry: RoundRegistry, townKey: string, learned: Record<string, string[]> = {}): TrainingItem[] {
  const unit = SANMON_UNITS.find((u) => u.key === townKey);
  if (!unit?.appId) return [];
  const app = unit.appId;
  const cat = CATALOGS[app];
  const skillInfo = new Map<string, { label: string; moduleId: string; moduleTitle: string; order: number }>();
  let order = 0;
  for (const m of cat?.modules ?? []) for (const s of m.skills) skillInfo.set(s.skill_id, { label: s.label, moduleId: m.module_id, moduleTitle: m.title, order: order++ });
  const items: Array<TrainingItem & { order: number }> = [];
  const seen = new Set<string>();
  for (const regApp of regAppsOf(app)) {
    for (const [round, def] of Object.entries(registry[regApp] ?? {})) {
      for (const level of def.levels) {
        const key = `${app}/${level}`;
        if (seen.has(key)) continue;
        const ov = OVERRIDES[app]?.[level];
        const skills = ov ? ov.skills : [level];
        const info = skillInfo.get(skills[0]) ?? skillInfo.get(level);
        const moduleId = ov?.moduleId || info?.moduleId || '';
        if (!townsOfSkill(app, skills[0], moduleId).includes(townKey)) continue;
        // 本番テスト・ボス・実力の階段の記録は 練習の項目にしない
        if (/^(mock|boss|trial)/.test(skills[0])) continue;
        seen.add(key);
        items.push({
          key, app, regApp, round, level,
          skills: [...new Set([...skills, ...(learned[key] ?? [])])],
          label: ov?.label || info?.label || level,
          moduleId,
          moduleTitle: ov?.moduleTitle || info?.moduleTitle || '',
          order: ov && !info ? 9999 : info?.order ?? 9998,
        });
      }
    }
  }
  return items.sort((a, b) => a.order - b.order).map(({ order: _o, ...it }) => it);
}

/* ---------------- きょうの分（サーバの sanmon_dojo_today） ---------------- */

export interface TrainingToday {
  /** "app|skill" → きょう スタミナに なった分（0〜5） */
  earned: Record<string, number>;
  /** 熟達した項目（"app|skill"。ここからは半分） */
  mastered: Set<string>;
  /** 1日1項目の上限（サーバの返事。無ければ DAILY_SKILL_CAP） */
  cap?: number;
}

/** その項目で きょう あと いくつ たまるか（項目に名前が いくつかあるときは、いちばん たまる名前で）。local＝画面の中だけの「さっき ためた分」 */
export function remainingToday(item: TrainingItem, today: TrainingToday | null, local: Record<string, number>): number {
  let best = 0;
  for (const sk of item.skills) {
    const k = `${item.app}|${sk}`;
    const got = (today?.earned[k] ?? 0) + (local[k] ?? 0);
    best = Math.max(best, (today?.cap ?? DAILY_SKILL_CAP) - got);
  }
  return Math.max(0, best);
}

export function isMasteredItem(item: TrainingItem, today: TrainingToday | null): boolean {
  return item.skills.some((sk) => today?.mastered.has(`${item.app}|${sk}`));
}

/**
 * 解いた1問ぶんの「さっき ためた分」（画面の中だけ。サーバが数えなおすまで 足して見せる）。
 * 数え方は サーバと同じ（1日1項目5まで・熟達した項目は半分）。決めるのは サーバで、これは 見せる数だけ。
 */
export function provisionalGain(item: TrainingItem, skillId: string, today: TrainingToday | null, local: Record<string, number>): number {
  const k = `${item.app}|${skillId}`;
  const already = (today?.earned[k] ?? 0) + (local[k] ?? 0);
  const w = today?.mastered.has(k) ? 0.5 : 1;
  return Math.max(0, Math.min(w, (today?.cap ?? DAILY_SKILL_CAP) - already));
}

/* ---------------- 端末の記録（単元アプリの progressStore と同じ数え方） ---------------- */

export interface Mastery { attempts: number; corrects: number; perfectStreak?: number }
export interface TrainingLog {
  id: string; ts: number; moduleId: string; skillId: string; label: string; correct: boolean;
  mistakes?: number; abandoned?: boolean; missType?: string; missAnswer?: string; detail?: unknown;
}
export interface TrainingState { logs: TrainingLog[]; mastery: Record<string, Mastery>; review: Record<string, ReviewState> }
/** 解答画面が 作る 記録（progressStore の recordResult に来るもの。id と ts は ここで 付ける） */
export type TrainingRecord = Omit<TrainingLog, 'id' | 'ts'>;

export const emptyState = (): TrainingState => ({ logs: [], mastery: {}, review: {} });

/** 端末に のこす 記録の数（kit が 送るのは この中の 送っていない分。名乗っていないときは 少なく） */
export const LOGS_CAP_CLASS = 200;
export const LOGS_CAP_LOCAL = 50;

/** サーバの記録（ほかの端末＝単元アプリでの つづけて正解・ふくしゅうの予定）。はじめて 解く項目は ここから つづける */
export type Seeds = ReadonlyMap<string, MySkillRow>;

/**
 * 解答画面が作った記録を 数える（単元アプリの progressStore.recordResult と同じ）。
 *  - とちゅうでやめた記録は のこすだけ（熟達・ふくしゅうは動かさない）
 *  - ノーミスで +1（5まで）、まちがいがあれば 0
 *  - ふくしゅうの予定は 本番テスト・ボス戦では動かさない
 */
export function applyRecord(app: string, st: TrainingState, rec: TrainingRecord, meta: { id: string; ts: number; cap: number }, seeds: Seeds = new Map()): TrainingState {
  const next: TrainingState = { logs: st.logs, mastery: { ...st.mastery }, review: { ...st.review } };
  const entry: TrainingLog = { ...rec, id: meta.id, ts: meta.ts };
  next.logs = [entry, ...st.logs].slice(0, meta.cap);
  if (rec.abandoned) return next;
  const seed = seeds.get(`${app}|${rec.skillId}`);
  const prev = next.mastery[rec.skillId] ?? { attempts: 0, corrects: 0, perfectStreak: Math.min(seed?.perfect_streak ?? 0, MASTERY_STREAK) };
  next.mastery[rec.skillId] = {
    attempts: prev.attempts + 1,
    corrects: prev.corrects + (rec.correct ? 1 : 0),
    perfectStreak: rec.correct ? Math.min((prev.perfectStreak ?? 0) + 1, MASTERY_STREAK) : 0,
  };
  if (rec.moduleId !== 'mock-test' && rec.moduleId !== 'boss-battle') {
    const prevReview = next.review[rec.skillId]
      ?? (seed && seed.box != null && seed.next_due_ts != null
        ? { box: seed.box, lastTs: seed.last_ts ?? 0, nextDueTs: seed.next_due_ts }
        : undefined);
    next.review[rec.skillId] = scheduleAfterResult(prevReview, rec.correct);
  }
  return next;
}

/** つづけてノーミスの数（0〜1。アプリの足場の出し分けに使う） */
export function masteryStreak(st: TrainingState, skillId: string, seed?: MySkillRow): number {
  const m = st.mastery[skillId];
  const n = m ? (m.perfectStreak ?? 0) : Math.min(seed?.perfect_streak ?? 0, MASTERY_STREAK);
  return Math.min(n / MASTERY_STREAK, 1);
}

/** きょう 端末で 正解した数（アプリの「きょうの数」の表示用） */
export function todayCorrectCount(st: TrainingState, skillId: string, now = new Date()): number {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  return st.logs.filter((l) => l.ts >= start.getTime() && l.correct && l.skillId === skillId).length;
}

/**
 * ふくしゅうの時期が来ている項目（サーバの記録＝単元アプリでも くんれんじょうでも、いちばん最近の予定）。
 * ここで解いた分は 端末の予定を優先する（サーバに届くまで 数秒かかるため）。
 */
export function dueItems(items: readonly TrainingItem[], rows: readonly MySkillRow[], stateOf: (app: string) => TrainingState, now = Date.now()): TrainingItem[] {
  const out: Array<{ it: TrainingItem; due: number }> = [];
  for (const it of items) {
    let due = Infinity;
    const local = stateOf(it.app);
    for (const sk of it.skills) {
      const loc = local.review[sk];
      const row = rows.find((r) => r.app_id === it.app && r.skill_id === sk);
      const latest = loc && (!row?.last_ts || loc.lastTs >= row.last_ts) ? loc.nextDueTs : row?.next_due_ts ?? null;
      if (latest != null && latest <= now) due = Math.min(due, latest);
    }
    if (due !== Infinity) out.push({ it, due });
  }
  return out.sort((a, b) => a.due - b.due).map((x) => x.it);
}

/** 端末の記録から「熟達した項目」（5れんぞくノーミスに 届いた名前）。おためし（サーバなし）で 星を出すため */
export function localMastered(items: readonly TrainingItem[], stateOf: (app: string) => TrainingState): Set<string> {
  const out = new Set<string>();
  for (const it of items) {
    const st = stateOf(it.app);
    for (const sk of it.skills) if ((st.mastery[sk]?.perfectStreak ?? 0) >= MASTERY_STREAK) out.add(`${it.app}|${sk}`);
  }
  return out;
}
