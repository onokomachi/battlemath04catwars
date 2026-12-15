/**
 * ホームに 出す カード（遠征・なかま・対戦）。2026-12-14：はじめの画面に 要る 小さな 部品だけを ここに 分けた。
 * 画面そのもの（ExpeditionScreen・FriendScreen・VersusScreen）は 重いので、ひらくときに はじめて 読みこむ（CatWars.tsx の lazyScreen）。
 * 見た目・文は 分ける前と おなじ。
 */
import React, { useEffect } from 'react';
import { useExpeditionStore } from '../../store/useExpeditionStore';
import { daysLeftInWeek } from '../../expedition/week';
import type { Expedition } from '../../expedition/expedition';
import { useClassExpedition, refreshClassExpedition, flushExpedition } from '../../portal/expeditionSync';
import { usePortal } from '../../portal/usePortal';
import { Card, Icon } from '../ui';

export const StarRow: React.FC<{ n: number | null | undefined; size?: number }> = ({ n, size = 14 }) => (
  <span aria-label={n == null ? 'まだ' : `ほし ${n}`} className="inline-flex gap-0.5 align-middle">
    {[1, 2, 3].map((i) => (
      <Icon key={i} name="star" size={Math.max(size, 16)} style={n != null && n >= i ? undefined : { filter: 'grayscale(1) brightness(0.55)', opacity: 0.7 }} />
    ))}
  </span>
);

/** 学級の合計を読む（ホーム・説明を開いたとき。名乗っていなければ 何もしない） */
export function useClassRefresh(): void {
  const student = usePortal((s) => s.student);
  useEffect(() => { void flushExpedition().finally(() => { void refreshClassExpedition(); }); }, [student?.studentId]);
}

/** ホームの 遠征のカード */
export const ExpeditionCard: React.FC<{ expedition: Expedition; locked?: string | null; onOpen: () => void }> = ({ expedition: e, locked, onOpen }) => {
  useClassRefresh();
  const mine = useExpeditionStore((s) => s.best[e.weekStart]);
  const left = daysLeftInWeek(Date.now());
  return (
    <Card icon="expedition" title="週がわりの 遠征" data-testid="expedition-card"
      sub={<>「{e.rule.name}」・あと {left}日で つぎの 遠征</>}
      right={<span className="hidden min-[480px]:flex flex-col items-end"><span className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>今週の きみ</span><StarRow n={mine ?? null} size={16} /></span>}
      lockReason={locked ?? undefined} locked={!!locked}
      onClick={onOpen} />
  );
};

/** 学級の もくひょうを たっせいしたときの ごほうび（ホームの カードの下） */
export const ExpeditionRewardNote: React.FC = () => {
  const reward = useClassExpedition((s) => s.reward);
  if (reward <= 0) return null;
  return (
    <p className="mt-2 text-center text-cw-14 font-bold" style={{ color: 'var(--cw-growth)' }} role="status" data-testid="expedition-reward">
      🎉 学級の もくひょう たっせいの ごほうび 🪙{reward} を もらったよ！
    </p>
  );
};

/** ホームの なかまの 基地の カード */
export const FriendCard: React.FC<{ locked?: string | null; onOpen: () => void }> = ({ locked, onOpen }) => (
  <Card icon="friend" title="なかまの 基地に いく" data-testid="friend-card"
    sub="同じ学級の なかまの 基地の 配置に せめこもう"
    lockReason={locked ?? undefined} locked={!!locked} onClick={onOpen} />
);

/** ホームの 月の ちずの カード（15区画。ひらく・戦う・主に ちょうせん・旗） */
export const TerritoryCard: React.FC<{ flags: number; locked?: string | null; onOpen: () => void }> = ({ flags, locked, onOpen }) => (
  <Card icon="ribbon" tone="growth" title="月の ちず" data-testid="territory-card"
    sub={flags > 0 ? `制圧の 旗 ${flags}/15。15の 区画を 制圧しよう` : '15の 区画。くんれんじょうで ひらいて 制圧しよう'}
    lockReason={locked ?? undefined} locked={!!locked} onClick={onOpen} />
);

/** ホームの 研究所の カード（制圧の 旗が 1つ できると 建つ。研究を すすめるのは まちがえずに とく 学習だけ） */
export const ResearchCard: React.FC<{ built: boolean; done: number; locked?: string | null; onOpen: () => void }> = ({ built, done, locked, onOpen }) => (
  <Card icon="bulb" tone="rare" title="研究所" data-testid="research-card"
    sub={built ? `研究 ${done}/15 かんせい。まちがえずに とくと すすむよ` : '月の ちずで 区画を 1つ 制圧すると 建つよ'}
    lockReason={locked ?? undefined} locked={!!locked} onClick={onOpen} />
);

export const VersusCard: React.FC<{ locked?: string | null; onOpen: () => void }> = ({ locked, onOpen }) => (
  <Card icon="versus" title="となりの 子と たいせん" data-testid="versus-card"
    sub="2人で 同時に。コンピュータとの れんしゅうも できる"
    lockReason={locked ?? undefined} locked={!!locked} onClick={onOpen} />
);


/** ホームの パトロールの カード（わすれかけを 3問の ミニ戦で まわる。きょうの ごほうびは 1回だけ） */
export const PatrolCard: React.FC<{ rewarded: boolean; locked?: string | null; onOpen: () => void }> = ({ rewarded, locked, onOpen }) => (
  <Card icon="helmet" tone="cat" title="パトロール" data-testid="patrol-card"
    sub={rewarded ? 'きょうの ごほうびは もらったよ。また あした' : 'わすれかけを 3問の ミニ戦で まわろう（きょう 1回の ごほうび）'}
    lockReason={locked ?? undefined} locked={!!locked} onClick={onOpen} />
);
