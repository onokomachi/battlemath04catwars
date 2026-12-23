/**
 * ホームの「きょうの 3つ」と 学級の もくひょう（2026-12-14。kit 0.47.0）。**名乗っている子だけ**（おためし・体験・デモは 何も出ない・通信 0件）。
 * 画面そのものは 小さいので ホームの 先に読む部品に 置く（HomeCards.tsx と同じ）。
 * - きょうの 3つ：portal/today3.ts が 決める（端末の中だけ・日本時間の日付で 入れかわる）。押すと そこへ行く（CatWars.tsx の onGo）。
 * - 学級の もくひょう：kit の ClassGoalMeter（水色＝このゲームの 行動の色）。学級みんなで 今週 まちがえずに といた数。だれが 何問かは 出ない。
 *   **週がわりの遠征の「学級の もくひょう」（遠征の 星の 合計）とは べつ**。
 */
import React, { useEffect, useMemo } from 'react';
import { ClassGoalMeter, useClassWeekGoal } from 'learning-app-kit/react';
import { PORTAL } from '../../portal/config';
import { usePortal } from '../../portal/usePortal';
import { useDue, dueInScope, readToday, writeToday } from '../../portal/due';
import { computeToday3, type Today3Go, type Today3Id } from '../../portal/today3';
import { useProgressStore } from '../../store/useProgressStore';
import { useCollectionStore } from '../../store/useCollectionStore';
import { useExpeditionStore } from '../../store/useExpeditionStore';
import { CAPSULE_RULES } from '../../collection/stickers';
import { weekStartOf } from '../../expedition/week';
import { Icon, Panel, SectionTitle } from '../ui';
import type { Tone } from '../ui';

const TONE: Record<Today3Id, Tone> = { review: 'growth', next: 'action', small: 'reward' };

interface TodayThreeProps {
  clearedChapters: number;
  totalChapters: number;
  nextChapterNo: number;
  nextChapterTitle: string;
  onGo: (go: Today3Go) => void;
  /** その行き先が 閉じているときの文（先生の開け閉め。開いていれば null） */
  lockOf?: (go: Today3Go) => string | null;
}

export const TodayThree: React.FC<TodayThreeProps> = ({ clearedChapters, totalChapters, nextChapterNo, nextChapterTitle, onGo, lockOf }) => {
  const student = usePortal((s) => s.student);
  const scope = usePortal((s) => s.scope);
  const scopeDown = usePortal((s) => s.scopeUnavailable);
  const due = useDue((s) => s.items);
  const dueKnown = useDue((s) => s.known);
  const todayAnswered = useProgressStore((s) => s.todayAnswered);
  const dailyGoal = useProgressStore((s) => s.dailyGoal);
  const coins = useCollectionStore((s) => s.coins);
  const pulls = useCollectionStore((s) => s.cap.pulls);
  const week = weekStartOf(Date.now());
  const stars = useExpeditionStore((s) => s.best[week] ?? null);

  const { cards, save } = useMemo(() => {
    const now = Date.now();
    const inScope = dueInScope(due, scope);
    return computeToday3(readToday(now), {
      now,
      dueKnown: dueKnown && scope !== null && !scopeDown,
      forgetting: inScope.filter((d) => d.kind === 'forgetting').length,
      weak: inScope.filter((d) => d.kind === 'weak').length,
      todayAnswered, dailyGoal, clearedChapters, totalChapters, nextChapterNo, nextChapterTitle,
      expeditionStars: stars, coins, capsuleCost: CAPSULE_RULES.cost, pulls,
    });
  }, [due, dueKnown, scope, scopeDown, todayAnswered, dailyGoal, clearedChapters, totalChapters, nextChapterNo, nextChapterTitle, stars, coins, pulls]);
  useEffect(() => { if (save) writeToday(save); }, [save]);

  if (!student) return null;
  const doneCount = cards.filter((c) => c.done).length;
  return (
    <section className="mt-3" aria-label="きょうの 3つ" data-testid="today3">
      <SectionTitle tone="action" right={<span data-testid="today3-count">{doneCount}/3 できた</span>}>きょうの 3つ</SectionTitle>
      <div className="grid grid-cols-3 gap-2 mt-2">
        {cards.map((c) => {
          const lock = lockOf?.(c.go) ?? null;
          return (
            <button key={c.id} type="button" onClick={() => onGo(c.go)} data-testid={`today3-${c.id}`} data-kind={c.kind} data-done={c.done ? '1' : '0'}
              aria-disabled={!!lock || undefined} aria-label={`${c.title}。${lock ?? c.sub}${c.done ? '。できた' : ''}`}
              className={`cw-card cw-press cw-tone-${c.done || lock ? 'neutral' : TONE[c.id]} flex flex-col items-start gap-0.5 p-2 min-h-[72px] min-w-0 text-left`}>
              <span className="flex items-center justify-between w-full">
                <Icon name={c.icon} size={24} />
                {c.done && <span className="cw-chip cw-tone-growth" aria-hidden><Icon name="check" size={16} />できた</span>}
              </span>
              <span className="block w-full text-cw-14 font-extrabold leading-tight" style={{ color: lock ? 'var(--cw-fg-2)' : 'var(--cw-fg)' }}>{c.title}</span>
              {lock ? (
                <span className="block w-full text-cw-12 leading-tight line-clamp-3" style={{ color: 'var(--cw-fg-3)' }} data-testid={`today3-${c.id}-lock`}>
                  <Icon name="lock" size={14} className="inline-block align-[-2px] mr-1" />{lock}
                </span>
              ) : (
                <span className="block w-full text-cw-12 leading-tight" style={{ color: c.done ? 'var(--cw-growth)' : 'var(--cw-fg-2)' }}>{c.sub}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};

/** 学級みんなの 今週の もくひょう（名乗っている子だけ。読めない・学級なしは 何も出ない） */
export const ClassGoalPanel: React.FC = () => {
  const student = usePortal((s) => s.student);
  const goal = useClassWeekGoal(PORTAL, student?.studentId ?? null);
  if (!student || !goal || !goal.ok || goal.goal <= 0) return null;
  return (
    <Panel pad={false} className="mt-3 px-2 py-1" data-testid="class-goal">
      <ClassGoalMeter goal={goal} accent="var(--cw-action)" doneColor="var(--cw-reward)" textColor="var(--cw-fg)" trackColor="var(--cw-line)" />
      <p className="px-3 pb-2 text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>
        これは 学級みんなの「まちがえずに とけた 数」。週がわりの 遠征の 学級の もくひょう（星）とは べつだよ。だれが 何問かは 出ないよ。
      </p>
    </Panel>
  );
};

