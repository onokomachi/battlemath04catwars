/**
 * 月の ちず（15区画）の 画面（2026-12-14 先生と決めた。docs/REBUILD_SPEC.md §10）。
 *
 *  月を 15の 区画に わけた（区画＝単元）。**ひらく 条件は SANMON の 町と 同じ 4つ**（れんしゅう・テスト・かいだん・ねばり。kit の sanmonUnits＝territory/core.ts）。
 *  閉じた 区画の「くんれんじょうで ひらく」を おすと その単元の 道場へ（れんしゅう・ほんばんテスト・じつりょくの かいだんで 条件を ためる）。
 *  ひらいた 区画では 戦える（出る 問題は その単元だけ）。3回 勝つと 区画の 主に ちょうせん → たおすと 制圧の 旗。
 *  数字は サーバの status（名乗っている子）／端末の 記録（おためし・体験）。ここでは 数を 決めない。通信は しない（開いたときだけ スタミナの status を 間かくを まもって 読みなおす）。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { training } from '../../portal/training';
import { usePortal, beginScope, refreshStatusSoft, markOpenedRegions } from '../../portal/usePortal';
import { isDemo } from '../../portal/demoMode';
import { useTerritoryStore } from '../../store/useTerritoryStore';
import { REGIONS, regionUnitName, type RegionDef } from '../../territory/regions';
import {
  WINS_FOR_BOSS, hasFlag, regionLockOf, lockParts, lockShort, winsOf, bossReady, flagCount, LOCK_UNAVAILABLE,
  type RegionLock, type ScopeView,
} from '../../territory/core';
import { currentRegionGate } from '../../territory/status';
import { BossArt } from '../../territory/BossArt';
import { RescueChanceNote } from '../individuals/IndividualParts';
import { LegendSection } from '../legends/LegendParts';
import type { LegendId } from '../../legends/core';
import { Button, Chip, Icon, Notice, Panel, ProgressBar, ScreenBackdrop, TitleBar } from '../ui';

interface Props {
  /** 出撃が 閉じているときの 文（名乗っている子の モード）。閉じていても 画面は 開く（戦うボタンだけ 押せない） */
  locked?: string | null;
  onBack: () => void;
  /** 区画の 戦い／主の 戦いを はじめる */
  onFight: (key: string, boss: boolean) => void;
  /** 閉じた 区画の「くんれんじょうで ひらく」：その単元の 道場へ */
  onDojo: (key: string) => void;
  /** 伝説の 撃退戦（trial=false）・試練（trial=true）を はじめる（2026-12-15 段階4） */
  onFightLegend: (id: LegendId, trial: boolean) => void;
}

/** いまの 出題の 範囲（名乗っている子は 読めるまで 閉じる）→ 判定の 材料 */
function useScopeView(): { view: ScopeView; pending: boolean } {
  const scope = usePortal((s) => s.scope);
  const down = usePortal((s) => s.scopeUnavailable);
  const mode = training.mode();
  if (mode === 'demo' || isDemo()) return { view: { open: null, down: false }, pending: false };
  if (mode === 'class') {
    if (down) return { view: { open: [], down: true }, pending: false };
    if (scope === null) return { view: { open: [], down: true }, pending: true };
    return { view: { open: scope, down: false }, pending: false };
  }
  return { view: { open: scope, down: false }, pending: false };
}

/** 4つの 条件の メーター（子どもの 言葉） */
const Parts: React.FC<{ lock: RegionLock }> = ({ lock }) => (
  <ul className="flex flex-wrap gap-1.5 mt-2" data-testid="region-parts">
    {lockParts(lock).map((p) => (
      <li key={p.key}>
        <Chip tone={p.done ? 'growth' : 'neutral'} data-testid={`part-${p.key}`}>
          {p.done && <Icon name="check" size={14} />}<span style={{ color: 'var(--cw-fg)' }}>{p.label} {p.text}</span>
        </Chip>
      </li>
    ))}
  </ul>
);

const RegionCard: React.FC<{
  r: RegionDef; lock: RegionLock; wins: number; flag: boolean; ready: boolean; fightLocked: boolean; fightReason?: string;
  onFight: (boss: boolean) => void; onDojo: () => void;
}> = ({ r, lock, wins, flag, ready, fightLocked, fightReason, onFight, onDojo }) => {
  const closed = !!lock;
  return (
    <Panel className="flex flex-col gap-2" data-testid={`region-${r.key}`} data-lock={lock ? lock.kind : 'open'}>
      <div className="flex items-start gap-3">
        <BossArt regionKey={r.key} size={56} dim={closed} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-cw-16 font-cw-pop leading-tight" style={{ color: closed ? 'var(--cw-fg-2)' : 'var(--cw-fg)' }} data-testid="region-name">{r.name}</span>
            {flag && <Chip tone="reward" data-testid="region-flag"><Icon name="ribbon" size={16} />制圧の 旗</Chip>}
          </div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{regionUnitName(r.key)}</div>
        </div>
        {closed && <Icon name="lock" size={24} />}
      </div>

      {closed ? (
        <>
          {lock!.kind === 'town' && <Parts lock={lock} />}
          <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }} data-testid="region-lock-text">
            {lock!.kind === 'town' ? 'SANMON の 町と おなじ 4つが そろうと ひらくよ' : lock!.kind === 'unavailable' ? LOCK_UNAVAILABLE : lockShort(lock)}
          </p>
          {lock!.kind === 'town' && (
            <Button variant="reward" size="sm" onClick={onDojo} data-testid={`region-dojo-${r.key}`} className="self-start">
              <Icon name="energy" size={22} />くんれんじょうで ひらく
            </Button>
          )}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3" data-testid="region-wins">
            <span className="text-cw-12 font-bold font-cw-num flex-shrink-0" style={{ color: 'var(--cw-fg-2)' }}>勝ち {wins}/{WINS_FOR_BOSS}</span>
            <ProgressBar value={wins / WINS_FOR_BOSS} tone="growth" label={`${r.name}の 勝ち`} className="flex-1" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => onFight(false)} data-testid={`region-fight-${r.key}`} locked={fightLocked} lockReason={fightReason}>
              <Icon name="sortie" size={22} />たたかう
            </Button>
            <Button variant={flag ? 'secondary' : 'reward'} size="sm" onClick={() => onFight(true)} data-testid={`region-boss-${r.key}`}
              locked={fightLocked || !ready} lockReason={fightReason ?? (ready ? undefined : `あと ${WINS_FOR_BOSS - wins}回 勝つと`)} disabled={!ready}>
              <Icon name="crown" size={22} />{r.boss}に {flag ? 'もういちど' : 'ちょうせん'}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
};

export const TerritoryScreen: React.FC<Props> = ({ locked, onBack, onFight, onDojo, onFightLegend }) => {
  const save = useTerritoryStore();
  const { view: scope, pending } = useScopeView();
  const status = usePortal((s) => s.status);
  /** いちど ひらいた 区画（サーバの 一覧 ∪ 端末の 覚え。portal/openedTowns.ts）。通信障害でも ひらいた 区画は 閉じない */
  const opened = usePortal((s) => s.opened);
  /** 開いたとき・タブに もどったときだけ 数えなおす（固定の setInterval は 使わない） */
  const [tick, setTick] = useState(0);
  useEffect(() => {
    void beginScope();
    void refreshStatusSoft();
    const onVis = () => { if (!document.hidden) { void refreshStatusSoft(); setTick((n) => n + 1); } };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const gate = useMemo(() => currentRegionGate(), [status, tick, save.open.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const locks = useMemo(
    () => Object.fromEntries(REGIONS.map((r) => [r.key, regionLockOf(r.key, scope, gate, save, opened)])) as Record<string, RegionLock>,
    [scope, gate, save.open, opened],   // eslint-disable-line react-hooks/exhaustive-deps
  );
  // いちど ひらいた 区画は 閉じなおさない（セーブに のこす。デモ・読めないときは 足さない）
  useEffect(() => {
    if (gate.kind === 'all' || scope.down) return;
    const now = REGIONS.filter((r) => regionLockOf(r.key, scope, gate, { open: [] }, opened) === null).map((r) => r.key);
    if (now.length > 0) useTerritoryStore.getState().noteOpen(now);
    // サーバの「ひらいた 一覧」にも 足す（名乗っている子だけ。サーバが まだ 知らない 区画だけ 1回で あずける。失敗しても つづける）
    const saved = useTerritoryStore.getState().open.filter((k) => !scope.open || scope.open.includes(k));
    // はじめから ひらいている 区画（always。アプリの 無い 町）は あずけない（kit の fetchSanmonStatus と同じ）
    const keep = [...new Set([...now, ...saved])].filter((k) => !(gate.kind === 'class' && gate.towns[k]?.always));
    if (keep.length > 0) void markOpenedRegions(keep);
  }, [gate, scope, opened]);

  const flags = flagCount(save);
  const openCount = REGIONS.filter((r) => !locks[r.key]).length;
  return (
    <div className="cw-screen min-h-[100dvh] h-[100dvh] flex flex-col" data-testid="territory-screen">
      <ScreenBackdrop name="expedition" />
      <TitleBar title="月の ちず" onBack={onBack}
        subtitle={<span data-testid="territory-summary">ひらいた {openCount}/{REGIONS.length}・制圧の 旗 {flags}/{REGIONS.length}</span>} />
      <div className="flex-1 overflow-y-auto cw-scroll px-4 py-3 cw-enter">
        <div className="max-w-3xl w-full mx-auto space-y-3">
          <Notice tone="action" icon="bulb" fold data-testid="territory-note">
            月を 15の 区画に わけたよ。区画の 条件は SANMON の 町と おなじ。「くんれんじょう」で れんしゅう・ほんばんテスト・じつりょくの かいだんを すすめると ひらく。
            ひらいた 区画では その 単元の もんだいだけで 戦える。3回 勝つと 区画の 主に ちょうせん できるよ。
          </Notice>
          <RescueChanceNote />
          <LegendSection locked={locked} onFight={onFightLegend} />
          {pending && <p className="text-cw-14 text-center py-2" style={{ color: 'var(--cw-fg-2)' }} data-testid="territory-loading">区画を しらべているよ…</p>}
          {locked && <p className="flex items-center justify-center gap-1.5 text-cw-14 font-bold text-center" style={{ color: 'var(--cw-danger)' }}><Icon name="lock" size={18} />{locked}</p>}
          <div className="grid grid-cols-1 min-[760px]:grid-cols-2 gap-3 pb-4">
            {REGIONS.map((r) => (
              <RegionCard key={r.key} r={r} lock={locks[r.key]} wins={winsOf(save, r.key)} flag={hasFlag(save, r.key)} ready={bossReady(save, r.key)}
                fightLocked={!!locked} fightReason={locked ?? undefined}
                onFight={(boss) => onFight(r.key, boss)} onDojo={() => onDojo(r.key)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 区画の 戦いの 結果画面に 足す 小さな 表示（その区画の 勝ち・主の 旗）。結果を 入れたあとの 数を 出す */
export const TerritoryResultNote: React.FC<{ regionKey: string; boss: boolean; perfect: number }> = ({ regionKey, boss, perfect }) => {
  const save = useTerritoryStore();
  const r = REGIONS.find((x) => x.key === regionKey);
  if (!r) return null;
  const wins = winsOf(save, regionKey);
  const flag = hasFlag(save, regionKey);
  return (
    <div className="cw-panel cw-tone-growth px-3 py-2.5 mb-3 text-cw-14 leading-snug" style={{ borderRadius: 'var(--cw-r-md)', color: 'var(--cw-fg-2)', background: 'var(--tone-bg)' }} data-testid="territory-result-note">
      <div className="flex items-center gap-2 font-bold" style={{ color: 'var(--cw-fg)' }}>
        <Icon name="ribbon" size={22} />{r.name}
        {boss ? (flag ? <Chip tone="reward">制圧の 旗が たったよ</Chip> : null) : <Chip tone="growth">勝ち {wins}/{WINS_FOR_BOSS}</Chip>}
      </div>
      <p className="mt-1">
        {perfect > 0
          ? (boss ? '主に はじめて 勝つと 旗が たつよ（ごほうびは 1回だけ）。' : wins >= WINS_FOR_BOSS ? `${r.boss}に ちょうせん できるよ！` : 'まちがえずに とけた 問題が あるときだけ 勝ちに 数えるよ。')
          : 'まちがえずに とけた 問題が 1つも ないときは 勝ちに 数えないよ。ヒントで さいごまで とけたら もういちど！'}
      </p>
    </div>
  );
};
