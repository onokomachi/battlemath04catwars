import React, { useMemo, useState } from 'react';
import { PACK_UNITS } from '../../learn/gradePack';
import { usePortal } from '../../portal/usePortal';
import { NO_UNITS_MESSAGE, SCOPE_UNAVAILABLE_MESSAGE } from '../../portal/scope';
import { Button, Icon, Notice, ScreenBackdrop, TitleBar } from '../ui';

interface Props {
  onBack: () => void;
  /** えらんだ単元の鍵 */
  onConfirm: (unitKeys: string[]) => void;
  /** つぎへ の ボタンの文（週がわりの遠征では 出撃メンバーへ） */
  nextLabel?: string;
  /** つぎへ を おしたあと 待っているあいだの 字（同時対戦：へやを 用意する・スタミナを 使う）。あれば ボタンを 止める */
  busyLabel?: string | null;
}

/**
 * 出撃前の「出題範囲」選択（スピードモードと同じ発想）。
 * ここで選んだ単元の問題が、戦闘中にランダム出題され、正解すると ⚡エナジー を稼げる。
 * 既定は開いている全単元。単元(ワールド)単位でオン/オフを切り替える簡潔なUI。
 * **先生が SOL で 閉じている単元・体験版に 出していない単元は 出さない**（2026-12-09。portal/scope.ts。
 * 範囲は 出撃の はじめに 1回だけ 読む。まだ読めていないときは 全部の単元。
 * **名乗っていて 読めなくて きょうの覚えも 無いときは 何も 出さず「つうしんが うまく いかないよ」**（2026-12-10）。
 */
export const RangeSelect: React.FC<Props> = ({ onBack, onConfirm, nextLabel, busyLabel }) => {
  const scope = usePortal((s) => s.scope);
  /** 名乗っていて 単元の 開け閉めが 読めない（きょうの覚えも 無い）：何も 出さない・出撃も 関門で 止まる（2026-12-10） */
  const down = usePortal((s) => s.scopeUnavailable);
  // 単元アプリのある単元（SOL の単元アプリと同じ問題を出す）。閉じている単元は出さない
  const openCategories = useMemo(
    () => (down ? [] : PACK_UNITS.filter(c => !scope || scope.includes(c.key))),
    [scope, down],
  );
  const [selected, setSelected] = useState<Set<string>>(new Set(PACK_UNITS.map(c => c.key)));

  const toggle = (key: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) { if (next.size > 1) next.delete(key); }
      else next.add(key);
      return next;
    });

  const allOn = openCategories.every(c => selected.has(c.key));
  /** えらんだ単元の鍵（gradePack の PackUnit.key）。あとから 閉じた単元は 入らない */
  const chosenSubtopics = openCategories.filter(c => selected.has(c.key)).map(c => c.key);
  const noneOpen = openCategories.length === 0;

  return (
    <div className="cw-screen h-[100dvh] flex flex-col overflow-hidden" data-testid="range-screen">
      <ScreenBackdrop name="stage" />
      <TitleBar title="出題範囲をえらぶ" onBack={onBack}
        right={
          <Button variant="secondary" size="sm"
            disabled={noneOpen}
            onClick={() => setSelected(allOn ? new Set([openCategories[0].key]) : new Set(openCategories.map(c => c.key)))}>
            {allOn ? 'ぜんぶ外す' : 'ぜんぶ選ぶ'}
          </Button>
        } />

      <div className="flex-1 overflow-y-auto cw-scroll px-4 py-3 cw-enter">
        <div className="mx-auto max-w-[980px]">
          <p className="text-cw-14 leading-relaxed mb-3 phone:hidden" style={{ color: 'var(--cw-fg-2)' }}>
            えらんだ単元の問題（SOL のアプリと同じ問題）が、<b style={{ color: 'var(--cw-reward)' }}>戦闘中にランダム出題</b>されます。
            正解すると <b style={{ color: 'var(--cw-reward)' }}>⚡エナジー</b> が手に入り、ネコをどんどん出撃させられる！
          </p>
          {/* スマホ縦：せつめいは たたんで 1行（ひらくと 同じ文）。単元の 一覧を 大きく するため（docs/UI_STYLE.md §12） */}
          <div className="hidden phone:block mb-2">
            <Notice tone="neutral" icon="bulb" fold>
            えらんだ単元の問題（SOL のアプリと同じ問題）が、<b style={{ color: 'var(--cw-reward)' }}>戦闘中にランダム出題</b>されます。
            正解すると <b style={{ color: 'var(--cw-reward)' }}>⚡エナジー</b> が手に入り、ネコをどんどん出撃させられる！
          </Notice>
          </div>
          {noneOpen && !down && <Notice tone="reward" icon="lock" className="mb-3"><span data-testid="range-none">{NO_UNITS_MESSAGE}</span></Notice>}
          {down && <Notice tone="reward" icon="lock" className="mb-3"><span data-testid="range-unavailable">{SCOPE_UNAVAILABLE_MESSAGE}</span></Notice>}
          <div className="grid grid-cols-2 min-[900px]:grid-cols-3 gap-2.5" data-guide="range-units">
            {openCategories.map(c => {
              const on = selected.has(c.key);
              return (
                <button key={c.key} type="button" onClick={() => toggle(c.key)} aria-pressed={on}
                  className={`cw-card cw-press cw-tone-growth flex items-center gap-3 px-3 min-h-[60px] ${on ? 'cw-card-on' : ''}`}
                  style={{ background: on ? 'var(--tone-bg)' : undefined }}>
                  {on
                    ? <Icon name="check" size={28} />
                    : <span aria-hidden className="w-7 h-7 rounded-full flex-shrink-0" style={{ boxShadow: 'inset 0 0 0 2px var(--cw-line-strong)' }} />}
                  <span className="text-cw-14 font-bold leading-tight" style={{ color: on ? 'var(--cw-fg)' : 'var(--cw-fg-2)' }}>{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex-shrink-0 px-4 pt-3 relative z-10"
        style={{ background: 'var(--cw-surface-strong)', borderTop: '3px solid var(--cw-ink)', boxShadow: '0 -4px 0 var(--cw-ink)', paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
        <div className="mx-auto max-w-[980px]">
          <Button variant="primary" size="xl" fullWidth disabled={chosenSubtopics.length === 0 || !!busyLabel} data-testid="range-next"
            onClick={() => onConfirm(chosenSubtopics)}>
            {busyLabel ?? nextLabel ?? 'この範囲で ステージえらびへ →'}
          </Button>
        </div>
      </div>
    </div>
  );
};
