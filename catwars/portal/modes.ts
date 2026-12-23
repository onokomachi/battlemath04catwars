/**
 * CAT-WARS の 開け閉めの きまりを 1か所に（2026-12-23。先生が PRISM の CAT-WARS タブで 1つずつ 開け閉めする）。ぜんぶ 純粋な関数。
 *
 * - **全体の鍵 `catwars` を 先に見て、次に 1つずつの鍵 `cw_*`**（kit の CATWARS_MODES）。全体が 閉じていれば サーバは cw_* も ぜんぶ false で返す。
 * - 鍵を見るのは **名乗っている子だけ**（childLock）。おためし・体験版・デモは モードを 読まないので、何も 閉じない。
 * - 開いているか・子どもの文は kit の isModeOpen・modeLockMessage（どちらの 平日モードを 見るかも kit が決める）。ここで 独自に 判定しない。
 * - 番号ごとの停止は `_catwars_student_lock`（SANMON の `_student_lock` は もう CAT-WARS を 止めない）。
 * サーバは 同時対戦・なかま・遠征の 関数でも その cw_* を 確かめる（MODE_CLOSED）。出撃の スタミナ（sanmon_spend）が 見るのは 全体の鍵だけなので、
 * 1つずつの鍵は 画面の 入口と 出撃の関門（portal/gate.ts）で 止める。
 */
import {
  CATWARS_MODES, isModeOpen, isSchoolHoursLocked, modeLockMessage, schoolHoursOf, MODES_UNAVAILABLE_MESSAGE,
  type CatwarsModeKey, type SanmonModeKey, type SanmonModes,
} from 'learning-app-kit/sanmon';
import { CATWARS_MODE_KEY } from './config';

export const STUDENT_LOCK_MESSAGE = 'せんせいと おはなししてね';

// ── 画面・戦いの種類 → 鍵 ─────────────────────────────

/** いまの出撃が 何の戦いかを 決める もの（CatWars.tsx の えらんだもの／戦闘の きっぷ）。どれも 無ければ 章 */
export interface FightPicks {
  patrol?: unknown;
  territory?: { legend?: unknown } | null;
  friend?: unknown;
  expeditionWeek?: number | null;
}

/** 戦いの種類 → 鍵。パトロール → 伝説 → 区画（主）→ なかまの基地 → 遠征 → それ以外は 章（同時対戦は 画面の中で cw_versus を 直接わたす） */
export function fightModeOf(p: FightPicks): CatwarsModeKey {
  if (p.patrol) return 'cw_patrol';
  if (p.territory) return p.territory.legend ? 'cw_legend' : 'cw_territory';
  if (p.friend) return 'cw_friend';
  if (p.expeditionWeek != null) return 'cw_expedition';
  return 'cw_chapter';
}

/** 画面（CatWars.tsx の view）→ 鍵。ホーム・ネコ部隊・図鑑など どの鍵にも 入らない画面は null（研究所は 月の ちずと 同じ） */
export function modeKeyOfView(view: string, picks: FightPicks = {}): CatwarsModeKey | null {
  switch (view) {
    case 'training': return 'cw_training';
    case 'territory': case 'research': return 'cw_territory';
    case 'patrol': return 'cw_patrol';
    case 'stage': return 'cw_chapter';
    case 'expedition': return 'cw_expedition';
    case 'friend': return 'cw_friend';
    case 'versus': return 'cw_versus';
    // 出撃の じゅんび〜戦闘：何の戦いかで きまる
    case 'range': case 'formation': case 'prep': case 'battle': return fightModeOf(picks);
    default: return null;
  }
}

/** 「つぎに やること」「きょうの 3つ」の 行き先 → 鍵（図鑑は どの鍵にも 入らない） */
export const GO_MODE = {
  sortie: 'cw_chapter', territory: 'cw_territory', patrol: 'cw_patrol', expedition: 'cw_expedition', training: 'cw_training', collection: null,
} as const satisfies Record<string, CatwarsModeKey | null>;

/** とちゅうで閉じたときに 子どもに出す 名前（画面の ことばと 同じ） */
export const MODE_NAMES: Record<CatwarsModeKey, string> = {
  cw_chapter: '章の 出撃',
  cw_territory: '月の ちず',
  cw_expedition: '週がわりの 遠征',
  cw_patrol: 'パトロール',
  cw_legend: '伝説の 戦い',
  cw_friend: 'なかまの 基地',
  cw_versus: 'たいせん',
  cw_training: 'くんれんじょう',
};

// ── 鍵 → 閉じていれば その文 ───────────────────────────

/** むかしの サーバの 形（cw_* を 1つも 返さない）。きょうの 覚えに のこっていることがある */
const isOldShape = (modes: SanmonModes): boolean => CATWARS_MODES.every((m) => modes[m.key] === undefined);

/**
 * 番号ごとの停止（PRISM で先生が番号を押す）。理由は出さない。CAT-WARS の停止は `_catwars_student_lock`。
 * むかしの サーバの覚え（cw_* が 無い）で `_student_lock` だけ あって 全体が 閉じているときは、今までどおり 停止の文。
 * いまの サーバの `_student_lock` は SANMON だけ（CAT-WARS が 閉じていても 停止の文には しない）。
 */
export const studentLocked = (modes: SanmonModes | null | undefined): boolean =>
  !!modes && !isModeOpen(modes, CATWARS_MODE_KEY)
  && (modes._catwars_student_lock === true || (modes._student_lock === true && isOldShape(modes)));

/** 全体の鍵が 閉じているときの文（開いていれば null） */
export function lockMessage(modes: SanmonModes | null | undefined): string | null {
  if (studentLocked(modes)) return STUDENT_LOCK_MESSAGE;
  return modeLockMessage(modes, CATWARS_MODE_KEY);
}

/** その鍵が 閉じているときの文（先に 全体、次に cw_*。開いていれば null）。key なし＝全体だけ */
export function modeLock(modes: SanmonModes | null | undefined, key?: CatwarsModeKey | null): string | null {
  const whole = lockMessage(modes);
  if (whole || !key) return whole;
  return modeLockMessage(modes, key);
}

/** 画面の 🔒。**名乗っていない子（おためし・体験版・デモ）は いつも null**（modes が null でも 閉じない） */
export const childLock = (named: boolean, modes: SanmonModes | null | undefined, key?: CatwarsModeKey | null): string | null =>
  (named ? modeLock(modes, key) : null);

/**
 * 遊んでいる とちゅう（出撃の準備・戦闘・その画面）で 閉じたときの やさしい1行（開いていれば null）。CW-5b。
 * key は いま 遊んでいる画面の鍵（modeKeyOfView）。**べつの鍵が 閉じても null**（開いている モードで 遊んでいる子は もどさない）。
 * SANMON と同じく、閉じたら すぐ ホームに もどす（CatWars.tsx）。その戦闘の勝ちの ごほうび・章の記録は 無し・
 * 出撃で使った スタミナは もどらない（SANMON の ぼうけんも同じ）。それまでに 解いた問題の ごほうび（💠・⚡・XP・コイン）と記録は のこる。
 */
export function closedWhilePlayingMessage(modes: SanmonModes | null | undefined, key?: CatwarsModeKey | null): string | null {
  const whole = !isModeOpen(modes, CATWARS_MODE_KEY);
  if (!whole && (!key || isModeOpen(modes, key))) return null;
  // 読めなくて 閉じているのは 先生が 閉じたのではない（kit の _unavailable）
  if (modes?._unavailable) return MODES_UNAVAILABLE_MESSAGE;
  if (studentLocked(modes)) return STUDENT_LOCK_MESSAGE;
  const k: SanmonModeKey = whole ? CATWARS_MODE_KEY : key!;
  const sh = schoolHoursOf(modes, k);
  const base = sh?.base;
  // 先生が もともと 開けていて、授業の時間に なった
  if (isSchoolHoursLocked(modes, k) && (!base || (isModeOpen(base, CATWARS_MODE_KEY) && isModeOpen(base, k)))) {
    return `じゅぎょうの じかんに なったよ。つづきは ${sh!.end}から あそべるよ`;
  }
  return `先生が ${whole ? 'CAT-WARS' : MODE_NAMES[key!]} を とじたよ。つづきは また こんどね`;
}

/** 閉じた入口を 押したとき サーバに のこす鍵（平日モードで 閉じているときだけ。なければ null） */
export function lockHitKey(modes: SanmonModes | null | undefined, key?: CatwarsModeKey | null): SanmonModeKey | null {
  if (!isModeOpen(modes, CATWARS_MODE_KEY)) return isSchoolHoursLocked(modes, CATWARS_MODE_KEY) ? CATWARS_MODE_KEY : null;
  return key && !isModeOpen(modes, key) && isSchoolHoursLocked(modes, key) ? key : null;
}
