/**
 * 出撃の関門（CW-5a・2026-11-16）。**戦闘は かならず ここを通って始める**（CatWars.tsx の `battleTicket` は ここの成功でしか できない）。
 *
 * - ポータルにつないでいないビルド・デモ：スタミナを使わずに通す。
 * - おためし・体験版（学級コードなし）：**端末のスタミナ**（portal/trialStamina.ts。くんれんじょうの 正解で たまる）を使う（2026-12-15）。
 *   たりなければ 名乗っている子と おなじ 文で 止める。通信 0件。
 * - 学級：サーバ（kit の spendStamina＝sanmon_spend）で 出撃1回ぶんのスタミナを使う。数は サーバが決める。
 *   reason は `catwars@<町の key>`（サーバが 町 → 共通 の順に使う）。
 *   eventId は 1出撃に1つ。通らなかった（通信が切れた・たりない）ときは 同じ eventId のまま やりなおす＝二重に引かれない。
 *   通ったら 次の出撃は 新しい eventId。
 * - **出題の範囲**（2026-12-09）：スタミナを使う前に 開いている単元を 読む（portal/scope.ts）。1つも無ければ 出撃させない
 *   （「せんせいが たんげんを ひらくまで まってね」）。読めなかったときは 制限しない。通ったときの結果に `units`（開いている単元。制限なしは null）。
 * - ことわられた：
 *     たりない            → やさしい案内（「単元アプリで れんしゅうすると たまるよ」）
 *     モードが閉じている   → kit の modeLockMessage（先生が閉じた・じゅぎょうの じかん）／番号ごとの停止は「せんせいと おはなししてね」
 *     通信できない         → 出撃しない（SANMON と同じ：sanmon_spend に とどかないと バトルは始まらない）
 *     返事が おそい       → 10秒（NET.spendTimeout）で 打ち切って「サーバが こんでいるよ。もういちど おしてね」。**eventId は そのまま**。
 *                            打ち切ったあとに とどいた返事は すてる（pending を 消さない・戦闘も はじめない）。もういちど おすと 同じ eventId で
 *                            サーバが「もう 引いた」と 返すので 二重に 引かれず 出撃できる。
 *   読み取り（モード・範囲）の 待ちも 上限つき（NET.gateReadTimeout）。2026-12-21（学級で サーバが こんで、返事に 36秒 かかり 待ちつづけた）。
 * サーバの関数は deps で差しかえられる（scripts/portalTest.ts）。
 */
import { isModeOpen, isSchoolHoursLocked, modeLockMessage, MODES_UNAVAILABLE_MESSAGE, type SanmonModes, type SanmonStatus } from 'learning-app-kit/sanmon';
import { CATWARS_MODE_KEY, CATWARS_SPEND_REASON } from './config';
import { sortieStamina, shortageMessage, candidateTowns } from './stamina';
import { NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE, SCOPE_ALL, type UnitScope } from './scope';
import { NET } from './netPolicy';

export const STUDENT_LOCK_MESSAGE = 'せんせいと おはなししてね';
export const OFFLINE_MESSAGE = 'がっきゅうポータルに つながらないので、いまは 出撃できないよ。ネットに つながったら もういちど おしてね';
export const BUSY_MESSAGE = 'サーバが こんでいるよ。もういちど おしてね';

const TIMED_OUT = Symbol('timeout');
/** p を ms まで 待つ。すぎたら TIMED_OUT（p は そのまま すすむが、返事は 使わない） */
function within<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(TIMED_OUT), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

type SpendResult = { ok: true; stamina: number } | { ok: false; stamina: number | null; message?: string };
type ModesResult = { ok: true; modes: SanmonModes; offline?: boolean } | { ok: false; message?: string };

export interface GateDeps {
  /** ポータルにつないだビルドか（環境変数がある） */
  configured: () => boolean;
  /** 名乗っている子の id（おためし・体験版は null） */
  studentId: () => string | null;
  spend: (studentId: string, eventId: string, amount: number, reason: string) => Promise<SpendResult>;
  fetchModes: (studentId: string) => Promise<ModesResult>;
  newEventId: () => string;
  /** 出題の範囲（portal/scope.ts の UnitScope）。無ければ 制限しない */
  unitScope?: () => Promise<UnitScope>;
  /** デモモードか（デモは スタミナを 使わない）。無ければ デモではない */
  demo?: () => boolean;
  /** おためし・体験の 端末のスタミナ（portal/trialStamina.ts）。無ければ おためしも スタミナを 使わない */
  local?: {
    status: () => Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'>;
    spend: (townKey: string | null, cost: number) => boolean;
  };
  /** 待ちの 上限（試験の 差しかえ。無ければ NET の 数） */
  timeouts?: { spend?: number; read?: number; recheck?: number };
}

export type GateResult =
  | { ok: true; spent: false; units: string[] | null; local?: { townKey: string | null; cost: number } }
  | { ok: true; spent: true; eventId: string; townKey: string | null; stamina: number; units: string[] | null }
  | { ok: false; kind: 'stamina' | 'mode' | 'offline' | 'busy' | 'scope' | 'unavailable'; message: string; modes?: SanmonModes };

/** 番号ごとの停止（PRISM で先生が番号を押す。サーバの sanmon_modes が _student_lock を付ける）。理由は出さない */
export const studentLocked = (modes: SanmonModes | null | undefined): boolean =>
  !!modes && !isModeOpen(modes, CATWARS_MODE_KEY) && (modes as SanmonModes & { _student_lock?: boolean })._student_lock === true;

/** 閉じているときの文（開いていれば null） */
export function lockMessage(modes: SanmonModes | null | undefined): string | null {
  if (studentLocked(modes)) return STUDENT_LOCK_MESSAGE;
  return modeLockMessage(modes, CATWARS_MODE_KEY);
}

/**
 * 遊んでいる とちゅう（出撃の準備・戦闘）で モードが閉じたときの やさしい1行（開いていれば null）。CW-5b。
 * SANMON と同じく、閉じたら すぐ ホームに もどす（CatWars.tsx）。その戦闘の勝ちの ごほうび・章の記録は 無し・
 * 出撃で使った スタミナは もどらない（SANMON の ぼうけんも同じ）。それまでに 解いた問題の ごほうび（💠・⚡・XP・コイン）と記録は のこる。
 */
export function closedWhilePlayingMessage(modes: SanmonModes | null | undefined): string | null {
  if (isModeOpen(modes, CATWARS_MODE_KEY)) return null;
  // 読めなくて 閉じているのは 先生が 閉じたのではない（kit の _unavailable）
  if (modes?._unavailable) return MODES_UNAVAILABLE_MESSAGE;
  if (studentLocked(modes)) return STUDENT_LOCK_MESSAGE;
  const sh = modes?._school_hours;
  if (isSchoolHoursLocked(modes, CATWARS_MODE_KEY) && (!sh?.base || isModeOpen(sh.base, CATWARS_MODE_KEY))) {
    return `じゅぎょうの じかんに なったよ。つづきは ${sh!.end}から あそべるよ`;
  }
  return '先生が CAT-WARS を とじたよ。つづきは また こんどね';
}

export interface SortieInput {
  formation: readonly string[];
  /** この戦いで 出る 単元（区画・パトロール・伝説）。無ければ 出題の範囲の 単元ぜんぶ（＝どの町でも 使える） */
  units?: readonly string[];
  /** いま読めている スタミナ（町をえらぶのに使う。読めていなければ null） */
  status: Pick<SanmonStatus, 'stamina' | 'towns' | 'apps'> | null;
  /** いま読めている モードの開け閉め（読めていなければ null） */
  modes: SanmonModes | null;
}

export function createSortieGate(deps: GateDeps) {
  /** まだ通っていない出撃の eventId（やりなおしでも同じものを使う） */
  let pending: string | null = null;
  let inflight: Promise<GateResult> | null = null;

  async function run(input: SortieInput): Promise<GateResult> {
    const sid = deps.configured() ? deps.studentId() : null;
    // 名乗っている子で モードが まだ 読めていない（アプリを 開いた直後）：読む（kit の覚えで 通信は 30秒に 1回まで）。
    // 読めないときは kit が 閉じた モード（_unavailable）を 返す。
    // 出題の範囲（スタミナを使う前に。開いている単元が 1つも無ければ 出撃させない）。
    // 2つは いっしょに 読み、あわせて NET.gateReadTimeout まで 待つ
    const readMs = deps.timeouts?.read ?? NET.gateReadTimeout;
    const needModes = !!sid && !input.modes;
    const [m, sc] = await Promise.all([
      needModes ? within(deps.fetchModes(sid!), readMs) : null,
      deps.unitScope ? within(deps.unitScope(), readMs) : null,
    ]);
    // 待ちきれなかった：名乗っている子は 閉じる（使わずに もういちど）。おためし・体験は 読めないときと 同じ（制限しない）
    if (sid && (m === TIMED_OUT || sc === TIMED_OUT)) return { ok: false, kind: 'busy', message: BUSY_MESSAGE };
    if (m && m !== TIMED_OUT && m.ok) input = { ...input, modes: m.modes };
    const scope = sc === TIMED_OUT ? SCOPE_ALL : sc;
    const units = scope ? scope.open : null;
    if (sid && scope?.unavailable) {
      // 読めなくて 単元の 開け閉めが 分からない：スタミナを 使う前に 止める（閉じているモードの文が あれば それを先に）
      const lock = lockMessage(input.modes);
      return lock ? { ok: false, kind: 'mode', message: lock, modes: input.modes ?? undefined } : { ok: false, kind: 'unavailable', message: SCOPE_UNAVAILABLE_MESSAGE };
    }
    if (units && units.length === 0) {
      // おためし・体験版でも 学級でも 同じ（名乗っている子は 閉じているモードの文を 先に出す）
      const lock = sid ? lockMessage(input.modes) : null;
      return lock ? { ok: false, kind: 'mode', message: lock, modes: input.modes ?? undefined } : { ok: false, kind: 'scope', message: NO_UNITS_MESSAGE };
    }
    // スタミナを使える町：この戦いの 単元 ∩ 出題の範囲。1つも無ければ スタミナを 使う前に 止める（区画の単元が 閉じている など）
    const towns = candidateTowns(input.units, units);
    if (towns.length === 0 && (deps.configured() && !deps.demo?.())) return { ok: false, kind: 'scope', message: NO_UNITS_MESSAGE };
    if (!sid) {
      // デモ・ポータルにつないでいないビルド：スタミナは使わない
      if (!deps.configured() || deps.demo?.() || !deps.local) return { ok: true, spent: false, units };
      // おためし・体験：端末のスタミナ（通信 0件）。たりなければ 名乗っている子と おなじ 文で 止める
      const lst = sortieStamina(towns, deps.local.status());
      if (!lst.enough || !deps.local.spend(lst.townKey, lst.cost)) return { ok: false, kind: 'stamina', message: shortageMessage(lst) };
      return { ok: true, spent: false, units, local: { townKey: lst.townKey, cost: lst.cost } };
    }
    // 先に分かっている「閉じている」は サーバに聞かずに出す
    const pre = lockMessage(input.modes);
    if (pre) return { ok: false, kind: 'mode', message: pre, modes: input.modes ?? undefined };

    const st = sortieStamina(towns, input.status);
    const eventId = (pending ??= deps.newEventId());
    const reason = st.townKey ? `${CATWARS_SPEND_REASON}@${st.townKey}` : CATWARS_SPEND_REASON;
    const r = await within(deps.spend(sid, eventId, st.cost, reason), deps.timeouts?.spend ?? NET.spendTimeout);
    // 打ち切り：pending は のこす（同じ eventId で やりなおす）。あとで とどく 返事は 使わない
    if (r === TIMED_OUT) return { ok: false, kind: 'busy', message: BUSY_MESSAGE };
    if (r.ok) {
      pending = null;
      return { ok: true, spent: true, eventId, townKey: st.townKey, stamina: r.stamina, units };
    }
    if (r.stamina == null) {
      // サーバに ことわられた（モードが閉じた）か、とどかなかった。モードを読みなおして見分ける
      const m = await within(deps.fetchModes(sid), deps.timeouts?.recheck ?? NET.gateRecheckTimeout);
      if (m !== TIMED_OUT && m.ok) {
        const lock = lockMessage(m.modes);
        if (lock) return { ok: false, kind: 'mode', message: lock, modes: m.modes };
      }
      return { ok: false, kind: 'offline', message: OFFLINE_MESSAGE };
    }
    // たりない（サーバの数で出しなおす）
    return { ok: false, kind: 'stamina', message: shortageMessage({ ...st, common: r.stamina }) };
  }

  return {
    /** 出撃してよいか（スタミナを使う）。同時に2回おしても 1回ぶんだけ */
    startBattle(input: SortieInput): Promise<GateResult> {
      inflight ??= run(input).finally(() => { inflight = null; });
      return inflight;
    },
    /** いまの まだ通っていない eventId（試験用） */
    pendingEventId: () => pending,
  };
}

export type SortieGate = ReturnType<typeof createSortieGate>;
