/**
 * 研究所の 画面（2026-12-15 段階3。docs/REBUILD_SPEC.md §12）。15の 研究の カード。
 *
 *  区画を 制圧すると その区画の 研究が ひらく。研究を すすめるのは **まちがえずに といた 学習だけ**：
 *  その区画の 単元の 問題を まちがえずに 3問 といた 日を 1回と 数え、ちがう日に 3回で 完成（1日に 何問 といても 1回）。
 *  💠・待つ・放置では すすまない。数えるのは その区画の 戦い・くんれんじょうの れんしゅう。通信は しない（端末の セーブ）。
 */
import React, { useMemo } from 'react';
import { useResearchStore } from '../../store/useResearchStore';
import { useTerritoryStore } from '../../store/useTerritoryStore';
import { useDue, dueInScope, FORGETTING_LABEL } from '../../portal/due';
import { training } from '../../portal/training';
import { REGION_BY_KEY, regionUnitName } from '../../territory/regions';
import { flagCount } from '../../territory/core';
import {
  DAYS_TO_COMPLETE, PERFECT_PER_DAY, RESEARCH, completeCount, countedToday, daysOf, dotsText, labBuilt, researchDay, researchOpen, todayCount,
  type ResearchDef,
} from '../../research/core';
import { ResearchImg } from '../../research/ResearchArt';
import { BUILDING_STATS } from '../../constants';
import { Button, Chip, FacilityImg, Icon, Notice, Panel, ScreenBackdrop, TitleBar } from '../ui';

interface Props {
  onBack: () => void;
  /** 「くんれんじょうで すすめる」：その単元の くんれんじょうへ */
  onDojo: (key: string) => void;
  /** 「区画で たたかう」：その区画の 戦い（ふつうの 戦い）へ */
  onFight: (key: string) => void;
  /** 月の ちずへ（制圧して 研究を ひらく） */
  onTerritory: () => void;
  /** 区画の 戦いが 閉じているときの 文（戦うボタンが 押せない） */
  locked?: string | null;
  /** くんれんじょう（cw_training）が 閉じているときの 文 */
  dojoLock?: string | null;
}

const ResearchCard: React.FC<{
  d: ResearchDef; open: boolean; days: number; today: number; countedNow: boolean; forgetting: number; locked?: string | null; dojoLock?: string | null; dojoOk: boolean;
  onDojo: () => void; onFight: () => void; onTerritory: () => void;
}> = ({ d, open, days, today, countedNow, forgetting, locked, dojoLock, dojoOk, onDojo, onFight, onTerritory }) => {
  const r = REGION_BY_KEY[d.key];
  const done = days >= DAYS_TO_COMPLETE;
  return (
    <Panel className="flex flex-col gap-2" data-testid={`research-${d.key}`} data-state={done ? 'done' : open ? 'open' : 'closed'}>
      <div className="flex items-start gap-3">
        <span className="flex-shrink-0 grid place-items-center" style={{ width: 56, height: 56, opacity: open ? 1 : 0.45, filter: open ? undefined : 'grayscale(1)' }}>
          {d.kind === 'facility' && d.facility
            ? <ResearchImg id={d.facility} size={52} />
            : d.target ? <FacilityImg type={d.target} size={48} /> : <Icon name="bulb" size={40} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-cw-16 font-cw-pop leading-tight" style={{ color: open ? 'var(--cw-fg)' : 'var(--cw-fg-2)' }} data-testid="research-name">{d.name}</span>
            <Chip tone={d.kind === 'facility' ? 'rare' : 'action'}>{d.kind === 'facility' ? '新しい 施設' : `改造：${d.target ? BUILDING_STATS[d.target].name : ''}`}</Chip>
            {done && <Chip tone="growth" data-testid="research-done"><Icon name="check" size={14} />かんせい</Chip>}
          </div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{r?.name}（{regionUnitName(d.key)}）</div>
        </div>
        {!open && <Icon name="lock" size={24} />}
      </div>
      <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }} data-testid="research-effect">{d.effect}</p>

      {!open ? (
        <>
          <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>この 区画の 主に はじめて 勝って 制圧すると ひらくよ</p>
          <Button variant="secondary" size="sm" className="self-start" onClick={onTerritory} data-testid={`research-territory-${d.key}`}>
            <Icon name="ribbon" size={22} />月の ちずへ
          </Button>
        </>
      ) : done ? (
        <p className="text-cw-14 font-bold" style={{ color: 'var(--cw-growth)' }}>
          {d.kind === 'facility' ? '陣地づくりで 使えるよ（きょうから ずっと はたらく）' : '陣地づくりの その施設の カードに しるしが つくよ'}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="research-progress">
            <span className="text-cw-14 font-bold" style={{ color: 'var(--cw-fg)' }}>まちがえずに {PERFECT_PER_DAY}問 × ちがう日 <span className="font-cw-num tracking-widest" style={{ color: 'var(--cw-growth)' }} data-testid="research-dots">{dotsText(days)}</span></span>
            <span className="text-cw-12 font-bold font-cw-num" style={{ color: countedNow ? 'var(--cw-growth)' : 'var(--cw-fg-2)' }} data-testid="research-today">
              {countedNow ? 'きょうは 1回 数えたよ' : `きょう ${Math.min(PERFECT_PER_DAY, today)}/${PERFECT_PER_DAY}問`}
            </span>
            {forgetting > 0 && <Chip tone="cat"><span data-testid={`research-due-${d.key}`}>{FORGETTING_LABEL} {forgetting}</span></Chip>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="reward" size="sm" onClick={onDojo} data-testid={`research-dojo-${d.key}`} disabled={!dojoOk} locked={!dojoOk || !!dojoLock} lockReason={dojoLock ?? undefined}>
              <Icon name="energy" size={22} />くんれんじょうで すすめる
            </Button>
            <Button variant="primary" size="sm" onClick={onFight} data-testid={`research-fight-${d.key}`} locked={!!locked} lockReason={locked ?? undefined}>
              <Icon name="sortie" size={22} />区画で たたかう
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
};

export const ResearchScreen: React.FC<Props> = ({ onBack, onDojo, onFight, onTerritory, locked, dojoLock }) => {
  const rows = useResearchStore((s) => s.r);
  const flagList = useTerritoryStore((s) => s.flags);
  const dueItems = useDue((s) => s.items);
  const save = useMemo(() => ({ r: rows }), [rows]);
  const flags = flagCount({ flags: flagList });
  const built = labBuilt(flags);
  const today = researchDay(Date.now());
  const dojoOk = training.available();
  const forgettingOf = (key: string): number => dueInScope(dueItems, [key]).filter((x) => x.kind === 'forgetting').length;
  const done = completeCount(save);
  return (
    <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="research-screen">
      <ScreenBackdrop name="expedition" />
      <TitleBar title="研究所" onBack={onBack}
        right={<ResearchImg id="lab" size={44} />}
        subtitle={<span data-testid="research-summary">{built ? `研究 ${done}/${RESEARCH.length} かんせい` : 'まだ 建っていないよ'}</span>} />
      <div className="flex-1 overflow-y-auto cw-scroll px-4 py-3 cw-enter">
        <div className="max-w-3xl w-full mx-auto space-y-3">
          <Notice tone="action" icon="bulb" fold data-testid="research-note">
            区画を 制圧すると、その区画の 研究が ひらくよ。研究を すすめるのは <b>まちがえずに とく ことだけ</b>：
            その区画の 単元の 問題を まちがえずに {PERFECT_PER_DAY}問 とくと その日は 1回。ちがう日に {DAYS_TO_COMPLETE}回で かんせい！
            💠や 待つことでは すすまないよ。
          </Notice>
          {locked && <p className="flex items-center justify-center gap-1.5 text-cw-14 font-bold text-center" style={{ color: 'var(--cw-danger)' }}><Icon name="lock" size={18} />{locked}</p>}
          {!built ? (
            <Panel className="flex flex-col items-center gap-3 text-center" data-testid="research-nolab">
              <ResearchImg id="lab" size={72} style={{ filter: 'grayscale(1)', opacity: 0.6 }} />
              <p className="text-cw-16 font-bold" style={{ color: 'var(--cw-fg)' }}>研究所は まだ 建っていないよ</p>
              <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>月の ちずで 区画の 主に 勝って 制圧の 旗を 1つ たてると、研究所が 建つよ（💠は かからない）。</p>
              <Button variant="primary" size="md" onClick={onTerritory} data-testid="research-to-territory"><Icon name="ribbon" size={22} />月の ちずへ</Button>
            </Panel>
          ) : (
            <div className="grid grid-cols-1 min-[760px]:grid-cols-2 gap-3 pb-4">
              {RESEARCH.map((d) => (
                <ResearchCard key={d.key} d={d} open={researchOpen(flagList, d.key)} days={daysOf(save, d.key)} today={todayCount(save, d.key, today)}
                  countedNow={countedToday(save, d.key, today)} forgetting={forgettingOf(d.key)} locked={locked} dojoLock={dojoLock} dojoOk={dojoOk}
                  onDojo={() => onDojo(d.key)} onFight={() => onFight(d.key)} onTerritory={onTerritory} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

