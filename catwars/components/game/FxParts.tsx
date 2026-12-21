import React from 'react';
import { GRID_W, GRID_H } from '../../types';
import { Icon, type IconName } from '../ui';
import { CHARACTER_BY_ID } from '../../data/characters';
import { ENEMY_COUNTER_LINE, spotsText, type FxDef } from '../../data/gimmicks';
import type { EnemyUnitKind } from '../../data/campaign';
import type { FxState } from '../../sim/types';
import { msToTicks } from '../../sim/types';

/**
 * ステージの しかけ・ボスの スキルの 画面（2026-12-17。docs/REBUILD_SPEC.md §15）。
 * ・FxLayer：戦場に 重ねる 予告の 印（赤い わく＋アイコン。ふくらんで 満ちる）と、続いている ぬま・どく・通行止め・あらし。
 *   マス 40px の ものさしは 流星（BattleScene）と 同じ。点滅は しない（満ちる だけ）。
 * ・FxBriefing：開戦ブリーフィングの「この たたかいの しかけ」。アイコン＋短い文＋こたえの ヒント。
 * 色は トークン（役目の色）だけ。文字は 12px いじょう。
 */

const CELL = 40;

const iconFor = (d: FxDef): IconName => d.icon as IconName;

/** しかけの 役目の色（ネコに 悪い＝danger／敵の 強化・あらし＝rare／ワープ＝action／かそくタイル＝action） */
const toneOf = (d: FxDef): string => {
  if (d.kind === 'warp' || (d.kind === 'zone' && (d.slow ?? 1) > 1)) return 'var(--cw-action)';
  if (d.kind === 'haste' || d.kind === 'storm') return 'var(--cw-rare)';
  return 'var(--cw-danger)';
};

interface Box { left: number; top: number; width: number; height: number; round: boolean }

/** しかけの 範囲の 長方形（円は 外がわの 正方形＋まる）。warp の x,y は 2×2 の 左上＝中心を ずらす */
function boxOf(d: FxDef, x: number, y: number): Box {
  if (d.area.kind === 'all') return { left: 0, top: 0, width: GRID_W * CELL, height: GRID_H * CELL, round: false };
  // warp の x,y は 2×2 の 左上（中心は 1ます ぶん 右下）。ほかは その ますの 中心
  const cx = d.kind === 'warp' ? (x + 1) * CELL : x * CELL + CELL / 2;
  const cy = d.kind === 'warp' ? (y + 1) * CELL : y * CELL + CELL / 2;
  if (d.area.kind === 'circle') {
    const s = d.area.r * 2 * CELL;
    return { left: cx - s / 2, top: cy - s / 2, width: s, height: s, round: true };
  }
  const w = d.area.w * CELL, h = d.area.h * CELL;
  return { left: cx - w / 2, top: cy - h / 2, width: w, height: h, round: false };
}

/** 戦場に 重ねる 予告と 続いている しかけ（pointer-events なし） */
export const FxLayer: React.FC<{ defs: FxDef[]; fx: FxState; tick: number }> = ({ defs, fx, tick }) => {
  if (fx.pending.length === 0 && fx.active.length === 0) return null;
  const find = (id: string) => defs.find(d => d.id === id);
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 57 }} data-testid="fx-layer" aria-hidden="true">
      {fx.active.map(a => {
        const d = find(a.defId);
        if (!d) return null;
        const tone = toneOf(d);
        if (d.kind === 'block' && a.cells) {
          return (
            <React.Fragment key={`a-${a.defId}-${a.startTick}`}>
              {a.cells.map(k => {
                const [cx, cy] = k.split(',').map(Number);
                return <div key={k} style={{ position: 'absolute', left: cx * CELL + 2, top: cy * CELL + 2, width: CELL - 4, height: CELL - 4, borderRadius: 8, background: tone, opacity: 0.55, boxShadow: 'inset 0 0 0 2px var(--cw-ink)' }} />;
              })}
              <div style={{ position: 'absolute', left: a.x * CELL + 4, top: a.y * CELL + 4, opacity: 0.95 }}><Icon name={iconFor(d)} size={36} /></div>
            </React.Fragment>
          );
        }
        const b = boxOf(d, a.x, a.y);
        const all = d.area.kind === 'all';
        return (
          <div key={`a-${a.defId}-${a.startTick}`} style={{ position: 'absolute', left: b.left, top: b.top, width: b.width, height: b.height, borderRadius: b.round ? '50%' : all ? 0 : 10, boxShadow: `inset 0 0 0 ${all ? 4 : 3}px ${tone}` }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', background: tone, opacity: all ? 0.06 : 0.22 }} />
            <div style={{ position: 'absolute', left: all ? '50%' : '50%', top: all ? 10 : '50%', transform: all ? 'translateX(-50%)' : 'translate(-50%,-50%)', opacity: 0.9 }}><Icon name={iconFor(d)} size={all ? 40 : 36} /></div>
          </div>
        );
      })}
      {fx.pending.map(p => {
        const d = find(p.defId);
        if (!d) return null;
        const tone = toneOf(d);
        const b = boxOf(d, p.x, p.y);
        const total = Math.max(1, msToTicks(d.warnMs));
        const prog = Math.max(0, Math.min(1, 1 - (p.impactTick - tick) / total));
        const all = d.area.kind === 'all';
        return (
          <div key={`p-${p.defId}-${p.n}`} data-testid="fx-warn-mark" data-fx={p.defId} style={{ position: 'absolute', left: b.left, top: b.top, width: b.width, height: b.height, borderRadius: b.round ? '50%' : all ? 0 : 10, border: `3px dashed ${tone}` }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', left: '50%', top: '50%', width: '100%', height: '100%', borderRadius: b.round ? '50%' : 8, background: tone, opacity: 0.12 + prog * 0.22, transform: `translate(-50%,-50%) scale(${Math.max(0.05, prog)})` }} />
            </div>
            <div style={{ position: 'absolute', left: '50%', top: all ? 56 : '50%', transform: 'translate(-50%,-50%)' }}><Icon name={iconFor(d)} size={all ? 44 : 40} /></div>
          </div>
        );
      })}
    </div>
  );
};

const FAMILY_NAME = (id: string): string => CHARACTER_BY_ID[id]?.displayName ?? id;

/** はじめの 説明（ブリーフィング）に 出す「この たたかいの しかけ」。無ければ 何も 出さない */
export const FxBriefing: React.FC<{ defs: FxDef[]; unitPool: EnemyUnitKind[] }> = ({ defs: all, unitPool }) => {
  // 章ボスの 2だんめ（phase2）の スキルは 変身するまで 見せない（変身の ことだけ 1行で つたえる）
  const defs = all.filter(d => !d.phase2);
  const hasPhase2 = all.some(d => d.phase2);
  if (defs.length === 0) return null;
  const traits = (['flyer', 'guard', 'medic', 'kamikaze'] as EnemyUnitKind[]).filter(k => unitPool.includes(k));
  const counters = Array.from(new Set(defs.flatMap(d => d.counter ?? [])));
  return (
    <div className="cw-tone-danger mb-3 rounded-cw-md" style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }} data-testid="briefing-fx">
      <div className="px-3 pt-3 text-cw-14 font-extrabold" style={{ color: 'var(--cw-danger)' }}>この たたかいの しかけ</div>
      <ul className="p-3 pt-2 flex flex-col gap-3">
        {defs.map(d => {
          const sp = spotsText(d);
          return (
            <li key={d.id} className="flex items-start gap-2.5" data-testid="briefing-fx-row">
              <Icon name={iconFor(d)} size={36} />
              <div className="min-w-0">
                <div className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg)' }}>
                  {d.name}
                  <span className="ml-2 text-cw-12 font-bold px-1.5 py-0.5 rounded-cw-sm align-middle" style={{ background: 'var(--cw-surface-strong)', color: d.source === 'boss' ? 'var(--cw-rare)' : 'var(--cw-danger)' }}>
                    {d.source === 'boss' ? 'ボスの スキル' : 'ステージ'}
                  </span>
                </div>
                <p className="text-cw-14 leading-relaxed" style={{ color: 'var(--cw-fg-2)' }}>{d.brief}</p>
                {sp && <p className="text-cw-12 leading-relaxed" style={{ color: 'var(--cw-fg-3)' }}>{sp}</p>}
                <p className="text-cw-14 leading-relaxed" style={{ color: 'var(--cw-reward)' }}>▸ {d.tip}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {hasPhase2 && (
        <p className="px-3 pb-3 text-cw-14 leading-relaxed" style={{ color: 'var(--cw-rare)' }} data-testid="briefing-fx-phase2">
          <Icon name="rage" size={20} className="inline-block align-[-4px] mr-1" />ボスの HP が はんぶんに なると「ほんき」に なって、あたらしい スキルが ふえるよ。
        </p>
      )}
      {(traits.length > 0 || counters.length > 0) && (
        <div className="px-3 pb-3 text-cw-14 leading-relaxed" style={{ color: 'var(--cw-growth)' }} data-testid="briefing-fx-hint">
          {counters.length > 0 && <p><Icon name="bulb" size={20} className="inline-block align-[-4px] mr-1" />よく きく ネコ：{counters.map(FAMILY_NAME).join('・')}</p>}
          {traits.map(k => <p key={k}><Icon name="bulb" size={20} className="inline-block align-[-4px] mr-1" />{ENEMY_COUNTER_LINE[k]}</p>)}
        </div>
      )}
    </div>
  );
};
