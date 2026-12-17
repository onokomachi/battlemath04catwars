import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CAMPAIGN, assistLevelForLosses, tierKey, type ChapterTier } from '../data/campaign';
import { SAVE_KEYS } from '../portal/saveKeys';
import { isDemo } from '../portal/demoMode';
import { chapterMastery, masteryProgress, regionProgress, readMasteryInput, useMasterySource, type ChapterMastery } from '../learn/chapterMastery';
import { useStudyStore } from './useStudyStore';

interface CampaignStore {
  /** クリアずみの章ID（**ふつう だけ**。章の開放・「n/8章クリア」に使う） */
  clearedChapters: string[];
  /** ふつう いがいの段のクリア（`tierKey(章ID, 段)`＝「ch3:hard」など） */
  tierCleared: string[];
  /** 連敗数（鍵は tierKey。勝つと0にもどる）。サポートモードの判定に使う */
  lossStreak: Record<string, number>;
  /** 挑戦回数（鍵は tierKey。記録・分析用） */
  attempts: Record<string, number>;
  /** 星（1〜3。いちばんよかったとき。鍵は tierKey）。まちがえずに解けた割合で決まる */
  stars: Record<string, 1 | 2 | 3>;
  /**
   * 学習の条件（ひらいている単元の項目を熟達。learn/chapterMastery.ts）を **一度 満たした章**（sticky）。
   * まちがえても・先生が単元を ふやして 割合が 下がっても 閉じなおさない。サーバのセーブに入る。
   */
  masteryMet: string[];
  /** 最後に選んだ章（つづきから遊べるように） */
  lastChapterId: string;
  /**
   * 結果を入れた いちばん新しい戦闘の id（出撃ごとに1つ。CatWars.tsx の battleTicket）。
   * 勝ち負けが決まった瞬間に1回だけ 結果（章・★・連敗・💠）を入れるための しるし（二重に入れない）。
   */
  settledBattleId: string | null;

  /** 章が開いているか（前の章をクリア ＋ 学習の条件。クリアずみ・デモは かならず開いている） */
  isUnlocked: (chapterId: string) => boolean;
  /** 前の章を クリアしているか（学習の条件は 見ない。第1章は かならず true） */
  isPrevCleared: (chapterId: string) => boolean;
  /** その章の 学習の条件の いまのようす（sticky の 満たしずみも met に ふくむ） */
  masteryFor: (chapterId: string) => ChapterMastery;
  /** いま 条件を 満たしている章を masteryMet に 残す（変わるときだけ書く。ストア・サーバの記録が かわったときに 自動で 呼ぶ） */
  noteMastery: () => void;
  isCleared: (chapterId: string) => boolean;
  /** その段をクリアしたか */
  isTierCleared: (chapterId: string, tier: ChapterTier) => boolean;
  /** その段が開いているか（ふつう＝章が開いている／むずかしい＝ふつうをクリア／げきむず＝むずかしいをクリア） */
  isTierUnlocked: (chapterId: string, tier: ChapterTier) => boolean;
  /** その段の星（まだなら 0） */
  starsFor: (chapterId: string, tier: ChapterTier) => 0 | 1 | 2 | 3;
  assistLevelFor: (chapterId: string, tier?: ChapterTier) => 0 | 1 | 2;
  recordAttempt: (chapterId: string, tier?: ChapterTier) => void;
  recordResult: (chapterId: string, win: boolean, stars?: 1 | 2 | 3, tier?: ChapterTier) => void;
  /** その戦闘の結果を まだ入れていなければ入れる（入れたら true。同じ battleId は2回目から false） */
  settleResult: (battleId: string, chapterId: string, win: boolean, stars?: 1 | 2 | 3, tier?: ChapterTier) => boolean;
  /** まだクリアしていない最初の章（全クリアなら最終章） */
  nextChapterId: () => string;
  setLastChapter: (chapterId: string) => void;
  reset: () => void;
}

type ResultState = Pick<CampaignStore, 'stars' | 'clearedChapters' | 'tierCleared' | 'lossStreak'>;

/** 章の結果（★・クリア・連敗）を入れたあとの値 */
function resultPatch(s: ResultState, chapterId: string, win: boolean, stars: 1 | 2 | 3 | undefined, tier: ChapterTier): ResultState {
  const k = tierKey(chapterId, tier);
  const prevStars = s.stars ?? {};
  const cleared = s.clearedChapters ?? [];
  const tierCleared = s.tierCleared ?? [];
  const loss = s.lossStreak ?? {};
  return {
    stars: win && stars && stars > (prevStars[k] ?? 0) ? { ...prevStars, [k]: stars } : prevStars,
    clearedChapters: win && tier === 'normal' && !cleared.includes(chapterId) ? [...cleared, chapterId] : cleared,
    tierCleared: win && tier !== 'normal' && !tierCleared.includes(k) ? [...tierCleared, k] : tierCleared,
    // 勝ったら連敗リセット（＝サポートモードも解除）。負けたら+1。段ごとに数える
    lossStreak: { ...loss, [k]: win ? 0 : (loss[k] ?? 0) + 1 },
  };
}

/** 学習の条件より前の セーブで すでに 遊べていた 章（クリアずみの章と、その次の1つ） */
export function grandfatheredChapters(cleared: readonly string[]): string[] {
  const last = Math.max(-1, ...CAMPAIGN.map((c, i) => (cleared.includes(c.id) ? i : -1)));
  return CAMPAIGN.slice(0, Math.min(CAMPAIGN.length, last + 2)).map(c => c.id);
}

export const useCampaignStore = create<CampaignStore>()(
  persist(
    (set, get) => ({
      clearedChapters: [],
      tierCleared: [],
      lossStreak: {},
      attempts: {},
      stars: {},
      masteryMet: [],
      lastChapterId: CAMPAIGN[0].id,
      settledBattleId: null,

      // 第1章は常に開放。以降は「前の章をクリア」＋「ひらいている単元の項目を熟達（learn/chapterMastery.ts）」で開放（線形進行）。
      // 進行を1本にすることで「どこまで来たか」が子どもにも一目でわかる。クリアずみの章・一度 条件を満たした章は 閉じなおさない。
      isUnlocked: (chapterId) => {
        // デモモード（紹介用）は 全部の章を えらべる（portal/demoMode.ts）
        if (isDemo()) return CAMPAIGN.some(c => c.id === chapterId);
        const idx = CAMPAIGN.findIndex(c => c.id === chapterId);
        if (idx <= 0) return idx === 0;
        if ((get().clearedChapters ?? []).includes(chapterId)) return true;
        return get().isPrevCleared(chapterId) && get().masteryFor(chapterId).met;
      },

      isPrevCleared: (chapterId) => {
        const idx = CAMPAIGN.findIndex(c => c.id === chapterId);
        if (idx <= 0) return idx === 0;
        return (get().clearedChapters ?? []).includes(CAMPAIGN[idx - 1].id);
      },

      masteryFor: (chapterId) => {
        const ch = CAMPAIGN.find(c => c.id === chapterId);
        const no = ch?.no ?? 1;
        const inp = readMasteryInput(useStudyStore.getState().perfect);
        const m = chapterMastery(no, masteryProgress(inp), regionProgress(inp));
        // 一度 満たした章は 満たしたまま（読めない・ふえた・まちがえた でも 閉じない）
        if (!m.met && (get().masteryMet ?? []).includes(chapterId)) return { ...m, met: true, remaining: 0, regionRemaining: 0, regionMet: true, masteryMet: true };
        return m;
      },

      noteMastery: () => {
        const have = get().masteryMet ?? [];
        const inp = readMasteryInput(useStudyStore.getState().perfect);   // 1回だけ 数える
        const p = masteryProgress(inp);
        const rp = regionProgress(inp);
        const add = CAMPAIGN.filter(c => !have.includes(c.id) && chapterMastery(c.no, p, rp).sticky).map(c => c.id);
        if (add.length > 0) set({ masteryMet: [...have, ...add] });
      },

      isCleared: (chapterId) => (get().clearedChapters ?? []).includes(chapterId),

      isTierCleared: (chapterId, tier) => tier === 'normal'
        ? (get().clearedChapters ?? []).includes(chapterId)
        : (get().tierCleared ?? []).includes(tierKey(chapterId, tier)),

      isTierUnlocked: (chapterId, tier) => {
        if (isDemo()) return get().isUnlocked(chapterId);   // デモは 3つの段とも
        if (tier === 'normal') return get().isUnlocked(chapterId);
        if (tier === 'hard') return get().isTierCleared(chapterId, 'normal');
        return get().isTierCleared(chapterId, 'hard');
      },

      starsFor: (chapterId, tier) => (get().stars ?? {})[tierKey(chapterId, tier)] ?? 0,

      assistLevelFor: (chapterId, tier = 'normal') =>
        assistLevelForLosses((get().lossStreak ?? {})[tierKey(chapterId, tier)] ?? 0),

      recordAttempt: (chapterId, tier = 'normal') =>
        set(s => {
          const k = tierKey(chapterId, tier);
          const attempts = s.attempts ?? {};
          return { attempts: { ...attempts, [k]: (attempts[k] ?? 0) + 1 }, lastChapterId: chapterId };
        }),

      recordResult: (chapterId, win, stars, tier = 'normal') => set(s => resultPatch(s, chapterId, win, stars, tier)),

      settleResult: (battleId, chapterId, win, stars, tier = 'normal') => {
        if (!battleId || get().settledBattleId === battleId) return false;
        set(s => ({ ...resultPatch(s, chapterId, win, stars, tier), settledBattleId: battleId }));
        return true;
      },

      nextChapterId: () => {
        const cleared = get().clearedChapters ?? [];
        const next = CAMPAIGN.find(c => !cleared.includes(c.id));
        return (next ?? CAMPAIGN[CAMPAIGN.length - 1]).id;
      },

      setLastChapter: (chapterId) => set({ lastChapterId: chapterId }),

      reset: () => set({ clearedChapters: [], tierCleared: [], lossStreak: {}, attempts: {}, stars: {}, masteryMet: [], lastChapterId: CAMPAIGN[0].id, settledBattleId: null }),
    }),
    {
      name: SAVE_KEYS.campaign,
      // 連敗が 0 の 項目は のこさない（鍵が 無い＝0。読む所は ぜんぶ `?? 0`）。2026-12-15（セーブの 大きさ）
      partialize: (s) => ({
        clearedChapters: s.clearedChapters, tierCleared: s.tierCleared,
        lossStreak: Object.fromEntries(Object.entries(s.lossStreak ?? {}).filter(([, n]) => n > 0)),
        attempts: s.attempts, stars: s.stars, masteryMet: s.masteryMet, lastChapterId: s.lastChapterId, settledBattleId: s.settledBattleId,
      }) as unknown as CampaignStore,
      // 古いセーブ（段の無いころ）に新しい項目が無くても落ちないように
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<CampaignStore>;
        const cleared = p.clearedChapters ?? [];
        return {
          ...current, ...p,
          // 学習の条件（2026-12-11）より前の セーブ（masteryMet が まだ無い）：いま 遊べている 章（クリアずみ＋次の1つ）は そのまま 開けておく
          masteryMet: Array.isArray(p.masteryMet) ? p.masteryMet : (persisted ? grandfatheredChapters(cleared) : []),
          clearedChapters: cleared,
          tierCleared: p.tierCleared ?? [],
          lossStreak: p.lossStreak ?? {},
          attempts: p.attempts ?? {},
          stars: p.stars ?? {},
          settledBattleId: typeof p.settledBattleId === 'string' ? p.settledBattleId : null,
        };
      },
    }
  )
);

// ── 学習の条件を 満たした章を 自動で のこす（sticky）──────────────────────────
// 熟達の記録（端末・サーバ）・開いている単元・名乗りが かわるたびに 見る。画面を ひらかなくても のこる。
// 満たしていて 変わるときだけ 書く（noteMastery）。読めていないとき・項目が 0 のときは のこさない（chapterMastery の sticky）。
if (typeof window !== 'undefined') {
  const note = () => { try { useCampaignStore.getState().noteMastery(); } catch { /* noop */ } };
  useStudyStore.subscribe(note);
  useMasterySource.subscribe(note);
}
