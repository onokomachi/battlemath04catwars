/**
 * いちど ひらいた 町（区画）の 一覧を 読む・足す（2026-12-15。docs/PORTAL.md「いちど ひらいた 区画」）。
 *
 * 3つの ゲーム（SANMON・CAT-WARS・ムシカードバトル）は サーバの 表 sanmon_town_open（足すだけ）の 1つの 一覧を 読む。
 * 読む・足す 関数は kit（learning-app-kit/sanmon の loadOpenedTowns・markOpenedTowns・openedTownsOnDevice。kit 0.48.0〜）。
 * **このアプリの kit が まだ 0.48.0 より 古くても 動く**：関数が 無ければ 何も しない（通信 0 件・今までの 判定のまま）。
 * 区画の 判定は 今の 判定に「または 一覧に ある」を OR で 足すだけ（territory/core.ts の regionLockOf）。先生が 閉じた 単元は 先に 見て 閉じる。
 *
 * 名乗っている子だけ（おためし・体験・デモは 呼ばない＝通信 0 件）。kit が openCache の きまり（60秒は 通信しない・失敗は 間を のばす・8秒で 打ち切り）で 読む。
 */
import * as sanmonKit from 'learning-app-kit/sanmon';
import { PORTAL } from './config';

interface OpenedRead { towns: string[]; ok: boolean; retryInMs: number }
interface OpenedKit {
  loadOpenedTowns?: (config: typeof PORTAL, studentId: string | null | undefined, opts?: { force?: boolean }) => Promise<OpenedRead>;
  markOpenedTowns?: (config: typeof PORTAL, studentId: string | null | undefined, keys: readonly string[]) => Promise<boolean>;
  openedTownsOnDevice?: (studentId: string | null | undefined) => string[];
}
/** 文字の 鍵で 引く（kit が 古くて 無い名前でも ビルドが 止まらない） */
const kit = (): OpenedKit => sanmonKit as unknown as OpenedKit;

export interface OpenedDeps {
  load: (studentId: string) => Promise<OpenedRead | null>;
  mark: (studentId: string, keys: readonly string[]) => Promise<boolean>;
  onDevice: (studentId: string) => string[];
}

export const realOpenedDeps: OpenedDeps = {
  load: async (id) => { const f = kit().loadOpenedTowns; return f ? f(PORTAL, id) : null; },
  mark: async (id, keys) => { const f = kit().markOpenedTowns; return f ? f(PORTAL, id, keys) : false; },
  onDevice: (id) => kit().openedTownsOnDevice?.(id) ?? [],
};

/** 一覧を 読む。kit が 古い・読めない ときは 端末の 覚え（無ければ 空）。空 ＝ 4つの 条件で 決める */
export async function readOpened(studentId: string | null | undefined, deps: OpenedDeps = realOpenedDeps): Promise<{ towns: string[]; ok: boolean; retryInMs: number }> {
  if (!studentId) return { towns: [], ok: false, retryInMs: 0 };
  try {
    const r = await deps.load(studentId);
    if (r) return { towns: [...new Set([...r.towns, ...deps.onDevice(studentId)])], ok: r.ok, retryInMs: r.retryInMs };
  } catch { /* 読めない：端末の 覚えだけ */ }
  return { towns: deps.onDevice(studentId), ok: false, retryInMs: 0 };
}

/** 「この区画は ひらいた」を サーバの 一覧に 足す（足すだけ・失敗しても つづける）。名乗っていなければ 何も しない */
export async function markOpened(studentId: string | null | undefined, keys: readonly string[], deps: OpenedDeps = realOpenedDeps): Promise<boolean> {
  if (!studentId || keys.length === 0) return false;
  try { return await deps.mark(studentId, keys); } catch { return false; }
}
