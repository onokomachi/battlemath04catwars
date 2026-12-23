/**
 * パトロールの 画面（2026-12-15 段階5。docs/REBUILD_SPEC.md §14）。わすれかけ（期限が来た 項目）を 3問の ミニ戦で まわる。
 *
 *  名乗っている子：わすれかけ → にがて から 3つ。0 のときは「きょうは パトロール なし」（戦わせない）。読めなくて 覚えも 無いときは 閉じる。
 *  おためし・体験・デモ：端末の まちがえた 項目、無ければ ひらいている たんげんから 3つ。通信は しない。
 *  ごほうびは まちがえずに 1問いじょう とけて 勝ったとき きょう 1回だけ（💠 と 研究 +1）。
 */
import React, { useEffect, useMemo } from 'react';
import { training } from '../../portal/training';
import { usePortal, ensureScope } from '../../portal/usePortal';
import { isDemo } from '../../portal/demoMode';
import { useDue, FORGETTING_LABEL, WEAK_LABEL } from '../../portal/due';
import { useReviewStore } from '../../store/useReviewStore';
import { usePatrolStore } from '../../store/usePatrolStore';
import { researchDay } from '../../research/core';
import { regionUnitName } from '../../territory/regions';
import { PATROL_CARDS, PATROL_CREDITS, planPatrol, rewardedToday, type PatrolItem, type PatrolPlan } from '../../patrol/core';
import { LOCK_UNAVAILABLE } from '../../territory/core';
import { Button, Chip, Icon, Notice, Panel, ScreenBackdrop, TitleBar } from '../ui';

interface Props {
  /** パトロールが 閉じているときの 文（名乗っている子の モード cw_patrol・全体）。出るボタンが 押せない */
  locked?: string | null;
  /** くんれんじょう（cw_training）が 閉じているときの 文 */
  dojoLock?: string | null;
  onBack: () => void;
  /** パトロールに 出る（出撃メンバーの 画面へ） */
  onStart: (plan: PatrolPlan) => void;
  /** 「くんれんじょうへ」 */
  onDojo: () => void;
}

/** いまの 出題の 範囲（名乗っている子は 読めるまで 閉じる） */
function useScopeView(): { open: string[] | null; down: boolean; pending: boolean } {
  const scope = usePortal((s) => s.scope);
  const down = usePortal((s) => s.scopeUnavailable);
  const mode = training.mode();
  if (mode === 'demo' || isDemo()) return { open: null, down: false, pending: false };
  if (mode === 'class') {
    if (down) return { open: [], down: true, pending: false };
    if (scope === null) return { open: [], down: true, pending: true };
    return { open: scope, down: false, pending: false };
  }
  return { open: scope, down: false, pending: false };
}

const kindChip = (it: PatrolItem): React.ReactNode => (
  <Chip tone="cat">{it.kind === 'forgetting' ? FORGETTING_LABEL : it.kind === 'weak' ? WEAK_LABEL : '✏️ まちがえた'}</Chip>
);

export const PatrolScreen: React.FC<Props> = ({ locked, dojoLock, onBack, onStart, onDojo }) => {
  const mode = training.mode();
  const due = useDue((s) => s.items);
  const known = useDue((s) => s.known);
  const misses = useReviewStore((s) => s.misses);
  const lastDay = usePatrolStore((s) => s.l);
  const { open, down, pending } = useScopeView();
  useEffect(() => { void ensureScope(); }, []);
  const day = researchDay(Date.now());
  const rewarded = rewardedToday({ l: lastDay }, day);
  const res = useMemo(
    () => planPatrol({ mode, due, known, scope: { open, down }, day, misses }),
    [mode, due, known, open, down, day, misses],
  );
  const dojoOk = training.available();
  return (
    <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="patrol-screen">
      <ScreenBackdrop name="expedition" />
      <TitleBar title="パトロール" onBack={onBack}
        subtitle={<span data-testid="patrol-summary">{rewarded ? 'きょうの ごほうびは もらったよ' : 'きょうの ごほうびは まだ'}</span>} />
      <div className="flex-1 overflow-y-auto cw-scroll px-4 py-3 cw-enter">
        <div className="max-w-3xl w-full mx-auto space-y-3">
          <Notice tone="action" icon="bulb" fold data-testid="patrol-note">
            わすれかけの 項目を {PATROL_CARDS}問だけ とく ミニ戦だよ。問題カードは {PATROL_CARDS}まい。
            まちがえずに 1問 とけて 勝つと、きょう 1回だけ 💠{PATROL_CREDITS} と 研究 +1（その 単元の 研究が ひらいていれば）。
            速さや 勝った 数は かんけい ないよ。
          </Notice>
          {locked && <p className="flex items-center justify-center gap-1.5 text-cw-14 font-bold text-center" style={{ color: 'var(--cw-danger)' }}><Icon name="lock" size={18} />{locked}</p>}
          {pending && <p className="text-cw-14 text-center py-2" style={{ color: 'var(--cw-fg-2)' }} data-testid="patrol-loading">しらべているよ…</p>}
          {pending ? null : res.ok === false ? (
            <Panel className="flex flex-col items-center gap-3 text-center" data-testid="patrol-none" data-reason={res.reason}>
              <Icon name="helmet" size={56} />
              <p className="text-cw-16 font-bold" style={{ color: 'var(--cw-fg)' }}>
                {res.reason === 'none' ? 'きょうは パトロール なし' : res.reason === 'unavailable' ? LOCK_UNAVAILABLE : 'せんせいが たんげんを ひらくまで まってね'}
              </p>
              {res.reason === 'none' && (
                <>
                  <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>わすれかけの 項目が ないよ。くんれんじょうで れんしゅうして みよう。</p>
                  <Button variant="reward" size="md" onClick={onDojo} disabled={!dojoOk} locked={!dojoOk || !!dojoLock} lockReason={dojoLock ?? undefined} data-testid="patrol-to-dojo">
                    <Icon name="energy" size={22} />くんれんじょうへ
                  </Button>
                </>
              )}
            </Panel>
          ) : (
            <Panel className="flex flex-col gap-3" data-testid="patrol-plan" data-source={res.plan.source}>
              <div className="flex items-center gap-2">
                <Icon name="helmet" size={32} />
                <span className="text-cw-16 font-cw-pop" style={{ color: 'var(--cw-fg)' }}>
                  {res.plan.source === 'due' ? 'きょう まわる わすれかけ' : res.plan.source === 'review' ? 'きょう まわる まちがえた 項目' : 'きょう まわる たんげん'}
                </span>
              </div>
              <ul className="flex flex-col gap-2" data-testid="patrol-items">
                {res.plan.source === 'units'
                  ? res.plan.units.map((u) => (
                      <li key={u} className="flex items-center gap-2 text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }} data-testid="patrol-item">{regionUnitName(u)}</li>
                    ))
                  : res.plan.items.map((it) => (
                      <li key={`${it.unitKey}|${it.skillId}`} className="flex items-center gap-2 flex-wrap text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }} data-testid="patrol-item" data-kind={it.kind}>
                        {kindChip(it)}<span>{regionUnitName(it.unitKey)}</span>
                      </li>
                    ))}
              </ul>
              <p className="text-cw-12" style={{ color: 'var(--cw-fg-2)' }} data-testid="patrol-reward-note">
                {rewarded ? 'きょうの ごほうびは もらったよ。パトロールは なんどでも できるよ（ごほうびは 1日 1回）。' : `きょう はじめての 勝ちで 💠${PATROL_CREDITS} と 研究 +1`}
              </p>
              <Button variant="primary" size="lg" onClick={() => onStart(res.plan)} locked={!!locked} lockReason={locked ?? undefined} data-testid="patrol-start" className="self-start">
                <Icon name="sortie" size={24} />パトロールに でる
              </Button>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
};

/** 結果画面に 足す 小さな 表示（きょうの ごほうび） */
export const PatrolResultNote: React.FC<{ battleId: string; win: boolean; perfect: number }> = ({ battleId, win, perfect }) => {
  const last = usePatrolStore((s) => s.last);
  const mine = last?.battleId === battleId ? last : null;
  return (
    <div className="cw-panel cw-tone-growth px-3 py-2.5 mb-3 text-cw-14 leading-snug" style={{ borderRadius: 'var(--cw-r-md)', color: 'var(--cw-fg-2)', background: 'var(--tone-bg)' }} data-testid="patrol-result-note">
      <div className="flex items-center gap-2 font-bold flex-wrap" style={{ color: 'var(--cw-fg)' }}>
        <Icon name="helmet" size={22} />パトロール
        {mine?.rewarded && <Chip tone="reward" data-testid="patrol-rewarded">きょうの ごほうび 💠{mine.credits}{mine.research ? `・研究 +1（${regionUnitName(mine.research)}）` : ''}</Chip>}
      </div>
      <p className="mt-1">
        {mine?.rewarded ? 'ごほうびを もらったよ。つぎは あした！'
          : !win ? 'まけても なんどでも ちょうせん できるよ。'
          : perfect <= 0 ? 'まちがえずに とけた 問題が 1つも ないときは ごほうびは なし。ヒントで さいごまで とけたら もういちど！'
          : 'きょうの ごほうびは もう もらっているよ（1日 1回）。'}
      </p>
    </div>
  );
};
