import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppRoundHost } from '../../learn/AppRoundHost';
import { loadUnits, rewardWeight, PACK_UNITS, type PackRound, type Pack } from '../../learn/gradePack';
import { NET } from '../../portal/netPolicy';
import { sfx } from '../../utils/audioEngine';
import { useReviewStore } from '../../store/useReviewStore';
import { guideArt } from '../../guide/guides';
import { swapEnemyCount } from '../../learn/swap';
import { pickWeighted, itemMastered, weightOfItem } from '../../learn/weakFirst';
import { readMasteryInput } from '../../learn/chapterMastery';
import { useStudyStore } from '../../store/useStudyStore';
import { useDue, dueKey, FORGETTING_LABEL, WEAK_LABEL } from '../../portal/due';
import { Button, Chip, Icon, Panel, PhraseText } from '../ui';
import type { Tone } from '../ui';

/**
 * 問題カード（戦闘の主役の操作。2026-11-15）。
 *
 * 戦闘のエナジーは自動ではたまらない。**手札の3枚から1枚をえらんで解くと、エナジーが手に入る**。
 * - 手札は「やさしい・ふつう・むずかしい」を1枚ずつ（えらんだ単元の中から）。むずかしいほど ⚡ が多い。自分でえらべる
 * - 問題は SOL の単元アプリと同じ問題・同じ答え方（AppRoundHost）。解いている間、戦闘は止まる
 * - 一度もまちがえずに解くと ⚡。まちがえても罰はない（ヒントで最後まで解ける。その問題の ⚡ は無し・連続は切れる）
 * - 連続でまちがえずに解くと ×1.2、×1.4 …（さいだい ×2.0）
 * - 解いたカードは、新しいカードに入れかわる
 * - ボスにシールドがあるときは、手札の上に 4枚めの「🛡️ シールドを わる（ふくしゅう）」カードが出る（2026-11-15）。
 *   中身は その子が まちがえた項目（useReviewStore。ポータルにつなぐ前の「復習の時期が来た項目」の代わり）。
 *   無ければ「むずかしい」帯から。まちがえずに解けたら シールドが1枚われて、ふつうの ⚡ も入る。まちがえても罰はない
 * - げきむず だけ、1戦で引ける カードの まいすうに上限がある（cardLimit。2026-11-15 CW-4b）。答えを出した カードを1まい と数える
 *  （「やめて もどる」で答えずに閉じたものは数えない。シールドの カードは数えない）。まちがえずに解くほど ⚡ が多く入る＝正確さへの ごほうび。
 *   使いきると 手札は出なくなり、のこりの ⚡ と 盤上のネコで たたかう
 * - **「🍂 ひさしぶり」**（2026-12-14。kit 0.47.0・portal/due.ts）：名乗っている子で、復習の期限が来た項目（わすれかけ）の カードには しるし。
 *   手札を 引くとき、えらんだ 単元の中に 期限が来た項目が あれば すこし（`DUE_PICK_RATE`）そちらへ よせる。**問題の 作り方・記録の道・⚡の数は 変えない**
 *   （戦闘の記録は app_id catwars のまま）。解いたら しるしは 消える（bridge.ts の grantStudyReward → markDone）。
 * - **「べつの もんだい」**（2026-12-09。learn/swap.ts）：ひらいた 問題が 解けないとき、答えを出す前なら 何度でも べつの 問題に 入れかえられる。
 *   まちがいには 数えない・記録も 送らない。ペナルティは 敵が すこし 出ること（1回め 1たい・2回めから 2たい）。出すのは 戦闘の sim（onSwap）
 */
interface Props {
  /** 出撃前にえらんだ単元の鍵 */
  unitKeys: string[];
  /** むずかしさ3の問題を、まちがえずに解いたときの基準エナジー */
  baseReward: number;
  /** いまエナジーが足りない（カードを目立たせる） */
  poor: boolean;
  /** 解きはじめた・戦場にもどった（戦闘を止める・動かす） */
  onOpenChange: (open: boolean) => void;
  onReward: (energy: number) => void;
  /** 1問ごとの結果。perfect＝一度もまちがえなかった */
  onAnswered: (item: PackRound, perfect: boolean) => void;
  /** いま盤上にいる敵の シールドの合計（0 なら シールドのカードは出ない） */
  shieldLayers?: number;
  /** シールドのカードを まちがえずに解けた（シールドを1枚わる） */
  onShieldBreak?: () => void;
  /** 1戦で引ける カードの まいすう（げきむず だけ。null・無しは 上限なし） */
  cardLimit?: number | null;
  /** 「べつの もんだい」を おした（その戦闘で nth回め）。敵を 出すのは 受けとった側（sim の PENALTY_SPAWN）。無ければ ボタンを 出さない */
  onSwap?: (nth: number) => void;
  /**
   * スマホ縦（2026-12-13）：手札を 戦場に かさねず、戦場の 下に 流れの中で よこ1列（3まい 同じ はば）に 置く。
   * むずかしさは カードの 上の 色つきの 横長ラベル・⚡は 大きく・単元名／項目名は 2行まで（ことばの きれめで）。押したあとの 動きは 今までどおり
   */
  strip?: boolean;
  /** 1問も ひらいていない まま 15びょう：やさしい カードを 光らせて 案内役が「まず 1もん とこう」（札の 中身を かえるだけ） */
  firstNudge?: boolean;
  /**
   * パトロール（2026-12-15）：この項目（dueKey 形式「appId|skillId」）の 問題だけを 出す。解いた カードは 引きなおさない（1項目 1まい）。
   * 無ければ いつもどおり。しぼった 結果が 空なら 単元の 問題ぜんぶ。
   */
  focus?: readonly string[];
  /** 章の 戦い（2026-12-17）：まだ 熟達していない 項目を 多めに 引く（learn/weakFirst.ts の 重み。単元は 月の ちずで ひらいた 区画から 自動） */
  weakFirst?: boolean;
}

/** 手札の中で シールドのカードを指す番号 */
const SHIELD_IDX = 3;

/** 3まいの 色：やさしい＝成長（ミント）・ふつう＝行動（シアン）・むずかしい＝めずらしい（バイオレット） */
type Band = 'easy' | 'mid' | 'hard';
const BANDS: { band: Band; label: string; tone: Tone; match: (d: number) => boolean }[] = [
  { band: 'easy', label: 'やさしい', tone: 'growth', match: (d) => d <= 2 },
  { band: 'mid', label: 'ふつう', tone: 'action', match: (d) => d === 3 },
  { band: 'hard', label: 'むずかしい', tone: 'rare', match: (d) => d >= 4 },
];
const UNIT_NAME: Record<string, string> = Object.fromEntries(PACK_UNITS.map((u) => [u.key, u.name]));
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
/** 手札を 引くとき、期限が来た項目が 候補に あれば そちらを えらぶ 割合（すこしだけ よせる） */
export const DUE_PICK_RATE = 0.4;
/** 連続でまちがえずに解くと増える。上限 ×2.0 */
export const comboMultiplier = (n: number): number => Math.min(2.0, 1 + (Math.max(1, n) - 1) * 0.2);

export const ProblemCards: React.FC<Props> = ({
  unitKeys, baseReward, poor, onOpenChange, onReward, onAnswered, shieldLayers = 0, onShieldBreak, cardLimit = null, onSwap, strip = false, focus, weakFirst = false, firstNudge = false,
}) => {
  /** 答えを出した カードの数（シールドの カードは数えない） */
  const [usedCards, setUsedCards] = useState(0);
  const cardsLeft = cardLimit == null ? null : Math.max(0, cardLimit - usedCards);
  const outOfCards = cardsLeft === 0;
  const addMiss = useReviewStore((s) => s.addMiss);
  const clearOne = useReviewStore((s) => s.clearOne);
  // この戦いで 出る 単元の ぶんだけ 読む。ぜんぶ 決まってから 手札を 配る（はやい 単元に かたよらせない）。
  // 読めなかった単元は のぞく。全部 だめなら 知らせて「もういちど」
  const [pack, setPack] = useState<Pack | null>(null);
  const [packFailed, setPackFailed] = useState(false);
  const [packTry, setPackTry] = useState(0);
  const unitSig = unitKeys.join(',');
  useEffect(() => {
    let on = true;
    setPackFailed(false);
    void loadUnits(unitKeys, NET.packWait).then((p) => {
      if (!on) return;
      if (p.rounds.length === 0 && p.failed.length > 0) setPackFailed(true);
      else setPack(p);
    });
    return () => { on = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitSig, packTry]);
  const packWaiting = !pack && !packFailed;
  const retryPack = () => { sfx.tap?.(); setPackTry((n) => n + 1); };

  const pool = useMemo(() => {
    if (!pack) return [];
    const inUnits = pack.rounds.filter((r) => unitKeys.includes(r.unitKey));
    if (!focus || focus.length === 0) return inUnits;
    const only = inUnits.filter((r) => focus.includes(dueKey(r.appId, r.skillId)));
    return only.length > 0 ? only : inUnits;
  }, [pack, unitKeys, focus]);
  const focused = !!focus && focus.length > 0;
  /** 期限が来た項目（わすれかけ・にがて）。名乗っていない子は 空。解いたら 消える */
  const dueKinds = useDue((s) => s.kinds);
  const dueRef = useRef(dueKinds);
  dueRef.current = dueKinds;
  const dueOf = (r: PackRound): 'forgetting' | 'weak' | null => dueKinds[dueKey(r.appId, r.skillId)] ?? null;
  /** その帯のカードを1枚引く（いま手札にある項目は さける。帯に無ければ全体から） */
  const draw = useCallback((band: Band, avoid: PackRound[]): PackRound | null => {
    if (pool.length === 0) return null;
    const def = BANDS.find((b) => b.band === band)!;
    const fresh = pool.filter((r) => !avoid.some((a) => a.unitKey === r.unitKey && a.skillId === r.skillId));
    const inBand = fresh.filter((r) => def.match(r.difficulty));
    const cand = inBand.length ? inBand : fresh.length ? fresh : pool;
    // 期限が来た項目（わすれかけ → にがて）が あれば すこし よせる（無ければ いつもどおり）
    const kinds = dueRef.current;
    const dueC = cand.filter((r) => kinds[dueKey(r.appId, r.skillId)] === 'forgetting');
    const dueW = cand.filter((r) => kinds[dueKey(r.appId, r.skillId)] === 'weak');
    const dueAll = dueC.length ? dueC : dueW;
    if (dueAll.length && Math.random() < DUE_PICK_RATE) return pick(dueAll);
    if (weakFirst) {
      // 章：まだ 熟達していない 項目を 多めに（得意な 項目だけで 進めない。見分けられないときは かたよらせない）
      const inp = readMasteryInput(useStudyStore.getState().perfect);
      return pickWeighted(cand, (r) => weightOfItem(itemMastered(inp, r.unitKey, r.appId, r.skillId)), Math.random);
    }
    return pick(cand);
  }, [pool, weakFirst]);

  const [hand, setHand] = useState<(PackRound | null)[]>([null, null, null]);
  useEffect(() => {
    if (pool.length === 0) return;
    const h: PackRound[] = [];
    for (const b of BANDS) { const c = draw(b.band, h); if (c) h.push(c); }
    setHand(h);
  // 範囲が決まったときに1回だけ配る
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool]);

  /** シールドを わる カード：まちがえた項目（えらんだ単元のもの）から。無ければ「むずかしい」帯から */
  const drawReview = useCallback((avoid?: PackRound | null): PackRound | null => {
    const misses = useReviewStore.getState().misses;
    const cand = pool.filter((r) => misses.some((m) => m.unitKey === r.unitKey && m.skillId === r.skillId));
    const fresh = cand.filter((r) => !(avoid && avoid.unitKey === r.unitKey && avoid.skillId === r.skillId));
    if (fresh.length) return pick(fresh);
    if (cand.length) return pick(cand);
    return draw('hard', avoid ? [avoid] : []);
  }, [pool, draw]);
  const [shieldCard, setShieldCard] = useState<PackRound | null>(null);
  useEffect(() => {
    if (shieldLayers > 0 && !shieldCard && pool.length > 0) setShieldCard(drawReview());
  }, [shieldLayers, shieldCard, pool, drawReview]);

  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const comboRef = useRef(0);
  const [result, setResult] = useState<'perfect' | 'missed' | null>(null);
  const [solved, setSolved] = useState(false);
  const [gained, setGained] = useState(0);
  /** 同じカードを開きなおしても 同じ問題にならないよう、開くたびに変える */
  const [serial, setSerial] = useState(0);
  /** この戦闘で「べつの もんだい」を おした回数・いま ひらいている問題を 入れかえた直後の ひとこと */
  const [swapsUsed, setSwapsUsed] = useState(0);
  const [swapNote, setSwapNote] = useState<number | null>(null);

  const isShield = openIdx === SHIELD_IDX;
  const item = openIdx === null ? null : isShield ? shieldCard : hand[openIdx];
  const rewardOf = (r: PackRound) => Math.round(baseReward * rewardWeight(r.difficulty));

  const open = (i: number) => {
    if (i === SHIELD_IDX ? !shieldCard : !hand[i]) return;
    sfx.tap?.();
    setResult(null); setSolved(false); setGained(0); setSerial((n) => n + 1); setSwapNote(null);
    setOpenIdx(i); onOpenChange(true);
  };

  /** 「べつの もんだい」：答えを出す前なら、同じ 手札の 場所の 問題を べつの 問題に 入れかえる（まちがいに 数えない・記録しない）。敵が すこし 出る */
  const swap = () => {
    if (openIdx === null || result !== null || !onSwap || !item) return;
    const nth = swapsUsed + 1;
    setSwapsUsed(nth);
    onSwap(nth);
    sfx.tap?.();
    if (openIdx === SHIELD_IDX) setShieldCard(drawReview(shieldCard));
    else {
      const i = openIdx;
      setHand((h) => { const next = h.slice(); next[i] = draw(BANDS[i].band, h.filter((x): x is PackRound => !!x)); return next; });
    }
    setSwapNote(swapEnemyCount(nth));
    setSerial((n) => n + 1);
  };

  const onFirstResult = useCallback((perfect: boolean) => {
    if (!item) return;
    if (!isShield) setUsedCards((n) => n + 1);
    onAnswered(item, perfect);
    if (perfect) {
      const n = comboRef.current + 1;
      comboRef.current = n; setCombo(n);
      const total = Math.round(rewardOf(item) * comboMultiplier(n));
      setGained(total); setResult('perfect'); sfx.correct(); onReward(total);
      // ふくしゅうで まちがえずに解けた：シールドを1枚わって、その項目は ふくしゅうから はずす
      if (isShield) { onShieldBreak?.(); clearOne(item); }
    } else {
      comboRef.current = 0; setCombo(0);
      setResult('missed'); sfx.incorrect();
      // まちがえた項目は ふくしゅうに回す（シールドのカードに出る）
      addMiss(item);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, isShield, baseReward, onReward, onAnswered, onShieldBreak]);

  /** 答えの出たカードを入れかえて、戦場へもどる */
  const close = () => {
    if (openIdx !== null && result !== null) {
      const i = openIdx;
      if (i === SHIELD_IDX) setShieldCard(shieldLayers > 0 ? drawReview(shieldCard) : null);
      else setHand((h) => { const next = h.slice(); next[i] = focused ? null : draw(BANDS[i].band, h.filter((x, k): x is PackRound => !!x && k !== i)); return next; });
    }
    setOpenIdx(null); onOpenChange(false);
  };

  return (
    <>
      {strip ? (
      /* 手札（スマホ縦）：戦場の 下に 流れの中で よこ1列。かさならない。ひとことの 札（といて⚡／れんぞく／のこり）は 戦場の すみに うかべる（高さを とらない） */
      <div className="relative flex-shrink-0 px-2 pt-1.5 pb-1.5 z-[60]" data-testid="hand" data-guide="cards"
        style={{ order: 2, background: 'var(--cw-surface-strong)', borderTop: '3px solid var(--cw-ink)', boxShadow: '0 -4px 0 var(--cw-ink)' }}>
        {/* 右の すみの「ぜんたいを 見る」（PinchZoomLayer）と かさならないよう 右を あけ、はみ出す ときは 上へ 折りかえす */}
        <div className="absolute left-2 right-[136px] bottom-full mb-1 flex flex-wrap-reverse items-center gap-1.5 pointer-events-none z-[70]">
          {firstNudge ? <FirstNudge /> : (
          <span className="cw-chip" style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-fg)', minHeight: 28 }}>
            といて <Icon name="energy" size={16} /> を ためよう{combo >= 1 && <><Icon name="streak" size={16} /><b className="font-cw-num">{combo}</b></>}
          </span>
          )}
          {cardsLeft !== null && (
            <span data-testid="cards-left" className="cw-chip cw-tone-danger" style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-danger)', minHeight: 28 }}>
              <span>のこり {cardsLeft} まい</span>
              <span style={{ color: 'var(--cw-fg-2)' }}>/ {cardLimit}</span>
            </span>
          )}
        </div>
        {outOfCards && (
          <div data-testid="cards-out" className="cw-panel cw-panel-strong rounded-cw-md px-3 py-2 text-cw-14 font-bold leading-snug"
            style={{ color: 'var(--cw-reward)' }}>
            カードを つかいきった！ いまの ネコで がんばれ
          </div>
        )}
        {shieldLayers > 0 && shieldCard && (
          <button data-testid="shield-card" type="button" onClick={() => open(SHIELD_IDX)}
            className="cw-card cw-press cw-tone-action cw-card-on cw-nudge w-full mb-1.5 px-3 py-1 min-h-[48px] flex items-center gap-2">
            <Icon name="target" size={22} />
            <span className="min-w-0 flex-1">
              <span className="block text-cw-14 font-extrabold" style={{ color: 'var(--cw-action)' }}>シールドを わる ×{shieldLayers}</span>
              <PhraseText text={shieldCard.label} lines={1} className="text-cw-12" style={{ color: 'var(--cw-fg)' }} />
            </span>
          </button>
        )}
        {packWaiting && <div className="cw-panel rounded-cw-md px-3 py-2 text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>よみこみ中…</div>}
        {packFailed && <PackFailed onRetry={retryPack} />}
        {pack && pool.length === 0 && <div className="cw-panel rounded-cw-md px-3 py-2 text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>出せる問題がありません</div>}
        {!outOfCards && (
          <div className="grid grid-cols-3 gap-1.5">
            {hand.map((c, i) => c && (
              <button key={`${i}-${c.unitKey}-${c.skillId}`} type="button" onClick={() => open(i)}
                data-band={BANDS[i].band} data-unit={c.unitKey}
                data-nudge={firstNudge && i === 0 ? '1' : undefined}
                className={`cw-card cw-press cw-tone-${BANDS[i].tone} ${poor ? 'cw-card-on cw-nudge' : ''} ${firstNudge && i === 0 ? 'cw-first-nudge' : ''} flex flex-col overflow-hidden min-w-0 min-h-[104px]`}>
                {/* 上の 色つきの 横長ラベル（むずかしさ。横書き 1行） */}
                <span className="block w-full px-1 py-1 text-cw-12 font-extrabold text-center whitespace-nowrap"
                  style={{ background: 'var(--tone-bg)', color: 'var(--tone)', boxShadow: 'inset 0 -1px 0 var(--cw-line)' }}>{BANDS[i].label}</span>
                {dueOf(c) && <DueChip kind={dueOf(c)!} className="w-full justify-center !rounded-none" />}
                {/* ⚡の数は 大きく */}
                <span className="flex items-center justify-center gap-0.5 font-cw-num text-cw-20 font-black pt-1 whitespace-nowrap" style={{ color: 'var(--cw-reward)' }}>
                  +{Math.round(rewardOf(c) * comboMultiplier(combo + 1))}<Icon name="energy" size={20} />
                </span>
                <PhraseText text={c.label} lines={2} className="px-1.5 pt-0.5 text-cw-14 font-bold leading-tight" style={{ color: 'var(--cw-fg)' }} />
                <PhraseText text={UNIT_NAME[c.unitKey] ?? ''} lines={2} className="px-1.5 pb-1.5 text-cw-12 leading-tight" style={{ color: 'var(--cw-fg-2)' }} />
              </button>
            ))}
          </div>
        )}
      </div>
      ) : (
      /* 手札（下の操作の列の すぐ上に 横ならび）。エナジーが足りないときは 光る */
      <div className="absolute z-[60] flex flex-col gap-1.5 pointer-events-none" data-testid="hand" data-guide="cards"
        style={{ left: 10, right: 72, bottom: 'calc(var(--cw-hotbar-h, 150px) + 10px)' }}>
        <div className="flex items-stretch gap-1.5 flex-wrap pointer-events-auto">
          {firstNudge ? <FirstNudge className="self-center" /> : (
          <span className="cw-chip self-center" style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-fg)', minHeight: 28 }}>
            といて <Icon name="energy" size={16} /> を ためよう{combo >= 1 && <><Icon name="streak" size={16} /><b className="font-cw-num">{combo}</b></>}
          </span>
          )}
          {cardsLeft !== null && (
            <span data-testid="cards-left" className="cw-chip cw-tone-danger self-center" style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-danger)', minHeight: 28 }}>
              <span>のこり {cardsLeft} まい</span>
              <span style={{ color: 'var(--cw-fg-2)' }}>/ {cardLimit}</span>
            </span>
          )}
          {outOfCards && (
            <div data-testid="cards-out" className="cw-panel cw-panel-strong rounded-cw-md px-3 py-2 text-cw-14 font-bold leading-snug"
              style={{ color: 'var(--cw-reward)' }}>
              カードを つかいきった！ いまの ネコで がんばれ
            </div>
          )}
          {shieldLayers > 0 && shieldCard && (
            <button data-testid="shield-card" type="button" onClick={() => open(SHIELD_IDX)}
              className="cw-card cw-press cw-tone-action cw-card-on cw-nudge text-left px-3 py-1.5 min-h-[56px] min-w-[200px] max-w-[300px] flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-cw-14 font-extrabold flex items-center gap-1.5" style={{ color: 'var(--cw-action)' }}><Icon name="target" size={20} />シールドを わる</span>
                <span className="text-cw-14 font-black font-cw-num" style={{ color: 'var(--cw-fg)' }}>×{shieldLayers}</span>
              </span>
              <span className="block text-cw-14 font-bold leading-tight truncate" style={{ color: 'var(--cw-fg)' }}>{shieldCard.label}</span>
              <span className="block text-cw-12 truncate" style={{ color: 'var(--cw-fg-2)' }}>ふくしゅう・{UNIT_NAME[shieldCard.unitKey] ?? ''}</span>
            </button>
          )}
        </div>
        {packWaiting && <div className="cw-panel rounded-cw-md px-3 py-2 text-cw-14 pointer-events-auto self-start" style={{ color: 'var(--cw-fg-2)' }}>よみこみ中…</div>}
        {packFailed && <div className="pointer-events-auto self-start"><PackFailed onRetry={retryPack} /></div>}
        {pack && pool.length === 0 && <div className="cw-panel rounded-cw-md px-3 py-2 text-cw-14 pointer-events-auto self-start" style={{ color: 'var(--cw-fg-2)' }}>出せる問題がありません</div>}
        <div className="flex gap-1.5 pointer-events-auto">
          {!outOfCards && hand.map((c, i) => c && (
            <button key={`${i}-${c.unitKey}-${c.skillId}`} type="button" onClick={() => open(i)}
              data-band={BANDS[i].band} data-unit={c.unitKey}
              data-nudge={firstNudge && i === 0 ? '1' : undefined}
              className={`cw-card cw-press cw-tone-${BANDS[i].tone} ${poor ? 'cw-card-on cw-nudge' : ''} ${firstNudge && i === 0 ? 'cw-first-nudge' : ''} text-left px-3 py-1.5 min-h-[60px] flex-1 min-w-0 max-w-[260px]`}>
              <span className="flex items-center justify-between gap-2">
                <span className="text-cw-12 font-extrabold" style={{ color: 'var(--tone)' }}>{BANDS[i].label}</span>
                {dueOf(c) && <DueChip kind={dueOf(c)!} />}
                <span className="flex items-center gap-0.5 font-cw-num text-cw-14 font-black" style={{ color: 'var(--cw-reward)' }}>
                  +{Math.round(rewardOf(c) * comboMultiplier(combo + 1))}<Icon name="energy" size={16} />
                </span>
              </span>
              <span className="block text-cw-14 font-bold leading-tight truncate" style={{ color: 'var(--cw-fg)' }}>{c.label}</span>
              <span className="block text-cw-12 truncate" style={{ color: 'var(--cw-fg-2)' }}>{UNIT_NAME[c.unitKey] ?? ''}</span>
            </button>
          ))}
        </div>
      </div>
      )}

      {/* 解く画面（戦闘は止まっている） */}
      {item && pack && (
        <div className="fixed inset-0 z-[140] flex flex-col" data-testid="quiz-overlay" style={{ background: 'rgba(10,5,32,0.5)', backdropFilter: 'blur(2px)' }}>
          <div className="flex items-center gap-2 px-3 py-2 flex-wrap" data-testid="quiz-header"
            style={{ background: 'var(--cw-surface-strong)', borderBottom: '3px solid var(--cw-ink)', boxShadow: '0 4px 0 var(--cw-ink)' }}>
            {isShield
              ? <span className="font-extrabold text-cw-16 flex items-center gap-1.5" style={{ color: 'var(--cw-action)' }}><Icon name="target" size={24} />シールドブレイク</span>
              : <span className="font-extrabold text-cw-16 flex items-center gap-1.5" style={{ color: 'var(--cw-reward)' }}><Icon name="energy" size={24} />エナジーチャージ</span>}
            <Chip tone="action">
              {item.label}　+{Math.round(rewardOf(item) * comboMultiplier(comboRef.current + (result === 'perfect' ? 0 : 1)))}<Icon name="energy" size={14} />
            </Chip>
            {combo >= 2 && <Chip tone="reward"><Icon name="streak" size={16} />{combo}れんぞく</Chip>}
            {onSwap && result === null && (
              <Button variant="secondary" size="sm" className="ml-auto" onClick={swap} data-testid="swap" data-guide="swap">
                <Icon name="chevron" size={18} />べつの もんだい
                <Chip tone="danger" className="!min-h-0 !py-0.5">てき +{swapEnemyCount(swapsUsed + 1)}</Chip>
              </Button>
            )}
            <Button variant="secondary" size="sm" className={onSwap && result === null ? '' : 'ml-auto'} onClick={close}>
              {result === null ? 'やめて もどる' : '戦場へもどる'}<Icon name="back" size={18} className="rotate-180" />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto cw-scroll p-3 flex flex-col items-center">
            <div className="w-full max-w-2xl">
              {swapNote !== null && result === null && (
                <Panel strong pad={false} className="text-center mb-2 rounded-cw-md py-2 px-3 text-cw-14 font-bold" role="status" data-testid="swap-note" style={{ color: 'var(--cw-fg)' }}>
                  べつの もんだいに かえたよ（まちがいには ならないよ）。てきが {swapNote}たい でたよ！
                </Panel>
              )}
              {result === 'perfect' && (
                <Panel strong pad={false} className="cw-reward-pop text-center mb-2 rounded-cw-md py-2 px-3 font-black text-cw-16" role="status"
                  style={{ color: 'var(--cw-growth)', boxShadow: 'var(--cw-lit-growth)' }}>
                  <Icon name="check" size={24} className="inline-block align-[-6px] mr-1" />せいかい！ {isShield ? 'シールドが われた！ ' : ''}+{gained}⚡{combo >= 2 ? `　${combo}れんぞく ×${comboMultiplier(combo).toFixed(1)}` : ''}
                </Panel>
              )}
              {result === 'missed' && (
                <Panel strong pad={false} className="text-center mb-2 rounded-cw-md py-2 px-3 text-cw-14 font-bold" role="status" style={{ color: 'var(--cw-fg)' }}>
                  {isShield
                    ? (solved ? 'さいごまで とけたね。シールドは つぎの カードで わろう！' : 'ヒントを見て、さいごまで といてみよう（シールドは つぎの カードで）')
                    : (solved ? 'さいごまで とけたね。つぎの カードで ⚡ を とろう！' : 'ヒントを見て、さいごまで といてみよう（⚡ は つぎの カードで）')}
                </Panel>
              )}
              <AppRoundHost key={serial} registry={pack.registry} item={item} onFirstResult={onFirstResult} onSolved={() => setSolved(true)} />
              {(result === 'perfect' || solved) && (
                <Button variant="success" size="lg" fullWidth className="mt-3" onClick={close}>
                  戦場へもどる<Icon name="back" size={22} className="rotate-180" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/** 問題の部品が 1つも 読めなかった（回線）：もういちど。何度 やっても だめなら「たいきゃく」で もどれる */
const PackFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="cw-panel rounded-cw-md px-3 py-2 flex items-center gap-2 flex-wrap" data-testid="pack-failed" role="status">
    <span className="text-cw-14 font-bold leading-snug" style={{ color: 'var(--cw-fg)' }}>もんだいを よみこめなかったよ</span>
    <Button variant="primary" size="sm" className="min-h-[44px]" data-testid="pack-retry" onClick={onRetry}>もういちど</Button>
  </div>
);

/** 期限が来た項目の しるし（戦闘の問題カード）。12px・色は ネコの側（オレンジ） */
const DueChip: React.FC<{ kind: 'forgetting' | 'weak'; className?: string }> = ({ kind, className = '' }) => (
  <span className={`cw-chip cw-tone-cat ${className}`} data-testid="due-chip" data-kind={kind} style={{ padding: '2px 8px' }}>
    {kind === 'forgetting' ? FORGETTING_LABEL : WEAK_LABEL}
  </span>
);

/** 星（★1〜3）は data/rewards.ts（進み方の計算と同じもの） */
export { starsFor } from '../../data/rewards';

/** 案内役の ひとこと「まず 1もん とこう」。「といて ⚡ を ためよう」の 札の 場所に 出す（新しい 帯を 足さない） */
const FirstNudge: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [src, fallback] = guideArt('smile');
  return (
    <span data-testid="first-nudge" role="status" className={`cw-chip cw-enter pointer-events-none ${className}`}
      style={{ background: 'var(--cw-surface-strong)', color: 'var(--cw-fg)', minHeight: 36, boxShadow: '0 0 0 3px var(--cw-growth)' }}>
      <img src={src} alt="スケにゃん" draggable={false} width={32} height={32} style={{ width: 32, height: 32, objectFit: 'contain' }}
        onError={(ev) => { const el = ev.currentTarget; if (!el.dataset.fallback) { el.dataset.fallback = '1'; el.src = fallback; } }} />
      まず 1もん とこう
    </span>
  );
};
