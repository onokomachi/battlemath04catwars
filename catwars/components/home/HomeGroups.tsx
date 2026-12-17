/**
 * ホームの 4つの 大きな ボタン・「つぎに やること」・ボタンの 中の 画面（2026-12-15。docs/UI_STYLE.md §11）。
 * たたかう（出撃・月の ちず・パトロール・遠征）／そだてる（ネコ・基地・研究所・くんれんじょう）／あつめる（図鑑・カプセル・シール）／なかま（なかまの 基地・対戦）。
 * 押すと その中の 項目の 画面（今までの カードを ならべたもの）。小さな 部品だけ（重い 画面は CatWars.tsx の lazyScreen）。
 */
import React from 'react';
import { Icon, ScreenBackdrop, TitleBar, type IconName, type Tone } from '../ui';
import type { NextStep } from '../../utils/nextStep';

export type HomeGroup = 'fight' | 'grow' | 'collect' | 'friend';

export interface BigItem {
  id: HomeGroup;
  title: string;
  sub: string;
  icon: IconName;
  tone: Tone;
  /** 体験版で 使えない（🔒・押しても ひらかない） */
  lockReason?: string;
  /** 右上の 小さな 札（カプセルを まわせる など） */
  badge?: string;
}

/** ホームの 4つの 大きな ボタン（スマホは 2×2・iPad 横は 4つ よこならび） */
export const BigButtons: React.FC<{ items: BigItem[]; onOpen: (g: HomeGroup) => void }> = ({ items, onOpen }) => (
  <div className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-3 mt-3 phone:gap-2 phone:mt-2" data-testid="home-groups">
    {items.map((it) => {
      const off = !!it.lockReason;
      return (
        <button key={it.id} type="button" data-testid={`hub-${it.id}`} data-guide={`hub-${it.id}`} aria-disabled={off || undefined}
          onClick={() => { if (!off) onOpen(it.id); }}
          className={`cw-card cw-press cw-tone-${it.tone} relative flex flex-col items-center justify-center gap-1.5 px-2 py-3 min-h-[136px] min-[900px]:min-h-[150px] phone:min-h-[104px] phone:py-2 phone:gap-0.5 text-center`}>
          <span className="cw-card-icon !w-[64px] !h-[64px] phone:!w-[48px] phone:!h-[48px] phone:[&>*]:scale-75"><Icon name={it.icon} size={46} /></span>
          <span className="block text-cw-20 phone:text-cw-16 font-cw-pop leading-tight" style={{ color: off ? 'var(--cw-fg-2)' : 'var(--cw-fg)' }}>{it.title}</span>
          <span className="block text-cw-12 leading-snug" style={{ color: 'var(--cw-fg-3)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {off ? <><Icon name="lock" size={14} className="inline-block align-[-2px] mr-1" />{it.lockReason}</> : it.sub}
          </span>
          {it.badge && !off && <span className="cw-chip cw-tone-reward absolute top-2 right-2">{it.badge}</span>}
        </button>
      );
    })}
  </div>
);

/** 「つぎに やること」1まい（いちばん すすめたい 1つ。押すと そこへ） */
export const NextStepCard: React.FC<{ step: NextStep; onGo: () => void; lockReason?: string }> = ({ step, onGo, lockReason }) => (
  <button type="button" data-testid="next-step" data-guide="home-next" data-step={step.id} aria-disabled={!!lockReason || undefined} onClick={onGo}
    className="cw-card cw-press cw-tone-action cw-card-on flex items-center gap-3 p-3 min-h-[88px] phone:min-h-[68px] phone:p-2 phone:gap-2 w-full mt-3 phone:mt-2 text-left">
    <span className="cw-card-icon phone:!w-[44px] phone:!h-[44px] phone:[&>*]:scale-75"><Icon name={step.icon} size={38} /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-cw-12 font-bold" style={{ color: 'var(--cw-action)' }}>つぎに やること</span>
      <span className="block text-cw-16 font-cw-pop leading-tight" style={{ color: 'var(--cw-fg)' }}>{step.title}</span>
      <span className="block text-cw-12 mt-0.5 phone:line-clamp-1" style={{ color: 'var(--cw-fg-2)' }}>
        {lockReason ? <><Icon name="lock" size={14} className="inline-block align-[-2px] mr-1" />{lockReason}</> : step.sub}
      </span>
    </span>
    <Icon name="chevron" size={28} style={{ transform: 'rotate(-90deg)' }} />
  </button>
);

/** ボタンの 中の 画面（たたかう・そだてる・なかま）。上の帯＋ カードを ならべる（iPad 横は 2〜3列） */
export const GroupScreen: React.FC<{ title: string; onBack: () => void; children: React.ReactNode; testid: string }> = ({ title, onBack, children, testid }) => (
  <div className="fixed inset-0 z-[120] flex flex-col" data-testid={testid}
    style={{ fontFamily: 'var(--cw-font)', color: 'var(--cw-fg)', background: 'linear-gradient(180deg, var(--cw-bg-0), var(--cw-bg-1))' }}>
    <ScreenBackdrop name="home" />
    <TitleBar title={title} onBack={onBack} backTestId="group-back" />
    <div className="flex-1 overflow-y-auto cw-scroll p-4 cw-enter relative">
      <div className="mx-auto w-full max-w-[1100px] grid grid-cols-1 min-[640px]:grid-cols-2 min-[1000px]:grid-cols-3 gap-3 content-start">
        {children}
      </div>
    </div>
  </div>
);
