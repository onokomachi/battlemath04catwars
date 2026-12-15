/**
 * ネコの 個体（救出・クセ）の 画面の 部品（2026-12-14 段階2。docs/REBUILD_SPEC.md §11）。
 * 色・字・大きさは トークンと 部品だけ（12px 未満なし・押せる所は 44px いじょう）。通信は しない。
 *   IndividualTile … 1匹の 札（系統の 絵＋区画の 色の わく＋クセの しるし。Lv4 は バイオレットの 光る わく）
 *   RescueChanceNote／RescueResultNote … 戦いの 前（作戦説明）と 結果の 画面の 救出の 文
 *   OddsNote … クセの 確率の 表（「？」）
 *   QuirkRecord … クセの 記録（見つけた しゅるい×Lv）
 *   IndividualTab … ネコ部隊の「個体」タブ（ならびかえ・にがす・クセの 説明）
 */
import React, { useMemo, useState } from 'react';
import { CHARACTER_BY_ID, getCharacterSprite, stageForLevel } from '../../data/characters';
import { useArmyStore } from '../../store/useArmyStore';
import { useIndividualStore } from '../../store/useIndividualStore';
import { REGION_BY_KEY, regionColor } from '../../territory/regions';
import {
  INDIVIDUAL_CAP, RESCUE_PCT, RESCUE_PITY, dayLabel, rescueChance, rescueChanceText, seenCount, seenKinds, sortIndividuals,
  type Individual, type SortMode,
} from '../../individuals/core';
import { QUIRKS, QUIRK_BY_ID, QUIRK_LV_ORDER, QUIRK_LV_RATE, QUIRK_PCT, quirkEffectText, quirkLvLabel, quirkText, type QuirkLv } from '../../individuals/quirks';
import { sfx } from '../../utils/audioEngine';
import { Button, Chip, ConfirmDialog, Disclosure, Icon, Notice, Panel, Segmented, SectionTitle } from '../ui';
import type { Tone } from '../ui';

/** クセの Lv の 色（Lv4 は めずらしい＝バイオレット） */
export const lvTone = (lv: number): Tone => (lv >= 4 ? 'rare' : lv === 3 ? 'reward' : lv === 2 ? 'growth' : 'neutral');

/** 系統の 絵の 段（そのネコ部隊の レベルで きまる） */
function useStage(fam: string): 1 | 2 | 3 {
  const lv = useArmyStore((s) => s.army[fam]?.level ?? 1);
  return stageForLevel(lv);
}

/** 1匹の 絵（区画の 色の わく。Lv4 は 光る） */
export const IndividualFace: React.FC<{ ind: Individual; size?: number }> = ({ ind, size = 56 }) => {
  const c = CHARACTER_BY_ID[ind.fam];
  const stage = useStage(ind.fam);
  const r = REGION_BY_KEY[ind.region];
  const glow = ind.lv >= 4;
  if (!c) return null;
  return (
    <span className="relative inline-flex items-center justify-center rounded-cw-md flex-shrink-0"
      data-testid="indiv-face" data-lv={ind.lv}
      style={{
        width: size + 8, height: size + 8, background: 'var(--cw-surface-strong)',
        boxShadow: `0 0 0 3px ${r ? regionColor(r) : 'var(--cw-line-strong)'}${glow ? ', 0 0 16px 4px var(--cw-rare)' : ''}`,
      }}>
      <img src={getCharacterSprite(c.spriteFamily, stage)} alt={c.displayName} draggable={false} style={{ width: size, height: size, objectFit: 'contain' }} />
      {ind.q && (
        <span className={`cw-chip cw-tone-${lvTone(ind.lv)} absolute -bottom-2 -right-2 inline-flex items-center gap-0.5 font-cw-num`}
          style={{ background: 'var(--cw-surface-strong)' }}>
          <Icon name={QUIRK_BY_ID[ind.q].icon} size={16} />{ind.lv}
        </span>
      )}
    </span>
  );
};

/** 1匹の 札（押せる。44px いじょう） */
export const IndividualTile: React.FC<{
  ind: Individual; onClick?: () => void; selected?: boolean; 'data-testid'?: string; compact?: boolean;
}> = ({ ind, onClick, selected, compact, ...rest }) => {
  const c = CHARACTER_BY_ID[ind.fam];
  const r = REGION_BY_KEY[ind.region];
  const body = (
    <>
      <IndividualFace ind={ind} size={compact ? 44 : 52} />
      <span className="min-w-0 text-left">
        <span className="block text-cw-14 font-extrabold leading-tight" style={{ color: 'var(--cw-fg)' }}>{c?.displayName}</span>
        <span className="block text-cw-12 leading-tight font-bold" style={{ color: ind.q ? `var(--cw-${lvTone(ind.lv) === 'neutral' ? 'fg-2' : lvTone(ind.lv)})` : 'var(--cw-fg-3)' }}>{quirkText(ind.q, ind.lv)}</span>
        <span className="block text-cw-12 leading-tight" style={{ color: 'var(--cw-fg-3)' }}>{r?.name ?? ''}</span>
      </span>
    </>
  );
  const cls = 'cw-card cw-press flex items-center gap-3 p-2 min-h-[72px] w-full';
  const sty: React.CSSProperties | undefined = selected ? { boxShadow: 'var(--cw-lit-growth), inset 0 2px 0 var(--cw-top-light)' } : undefined;
  return onClick
    ? <button type="button" onClick={onClick} className={cls} style={sty} aria-pressed={selected} {...rest}>{body}</button>
    : <div className={cls} style={sty} {...rest}>{body}</div>;
};

/** クセの 確率の 表（「？」）。画面の どこかに 確率を 出す きまり */
export const OddsNote: React.FC<{ defaultOpen?: boolean }> = ({ defaultOpen }) => (
  <Disclosure title="？ 救出と クセの かくりつ" icon="bulb" defaultOpen={defaultOpen} data-testid="indiv-odds">
    <p className="text-cw-14 leading-relaxed mb-2" style={{ color: 'var(--cw-fg-2)' }}>
      月の 区画の 戦い（主の 戦いも）に 勝って、まちがえずに 1問いじょう とくと 救出の チャンス！ 出る 確率は {RESCUE_PCT}％。
      救出できなかった 戦いが 4回 つづくと、{RESCUE_PITY}回めは かならず 救出できるよ（天井）。出る ネコは その 区画に ゆかりの ある 系統。
    </p>
    <ul className="grid grid-cols-5 gap-1.5 text-center" aria-label="クセの Lv の かくりつ">
      {QUIRK_LV_ORDER.map((lv) => (
        <li key={lv} className={`cw-tone-${lvTone(lv)} rounded-cw-sm px-1 py-1.5`} style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line)' }}>
          <div className="text-cw-12 font-bold" style={{ color: 'var(--cw-fg)' }}>{lv === 0 ? 'なし' : `Lv${lv}`}</div>
          <div className="text-cw-14 font-cw-num font-bold" style={{ color: 'var(--cw-fg)' }}>{QUIRK_LV_RATE[lv]}%</div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{lv === 0 ? '' : `+${QUIRK_PCT[lv]}%`}</div>
        </li>
      ))}
    </ul>
    <ul className="mt-2 flex flex-col gap-1">
      {QUIRKS.map((q) => (
        <li key={q.id} className="flex items-center gap-2 text-cw-12" style={{ color: 'var(--cw-fg-2)' }}>
          <Icon name={q.icon} size={20} /><span className="font-bold" style={{ color: 'var(--cw-fg)' }}>{q.name}</span>{q.desc}
        </li>
      ))}
    </ul>
    <p className="text-cw-12 mt-2" style={{ color: 'var(--cw-fg-3)' }}>クセは 6つの うち どれか 1つ（同じ確率）。強さは 系統の 強さに クセの ぶんが 足されるだけ（さいだい +25%）。</p>
  </Disclosure>
);

/** 戦いの 前（作戦説明）に 出す 1行 */
export const RescueChanceNote: React.FC = () => {
  const miss = useIndividualStore((s) => s.miss);
  const pending = useIndividualStore((s) => s.pending);
  const c = rescueChance({ miss, pending });
  return (
    <p className="cw-tone-growth flex items-start gap-2 text-cw-14 leading-snug p-3 rounded-cw-md mb-3" data-testid="rescue-chance"
      style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)', color: 'var(--cw-fg)' }}>
      <Icon name="cats" size={22} className="mt-0.5" />
      <span>{rescueChanceText(c)}<span className="block text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>まちがえずに 1問いじょう といて 勝つと 抽選</span></span>
    </p>
  );
};

/** 結果の 画面：救出の ようす（この戦いの 結果だけ） */
export const RescueResultNote: React.FC<{ battleId: string; win: boolean; perfect: number }> = ({ battleId, win, perfect }) => {
  const last = useIndividualStore((s) => s.last);
  const miss = useIndividualStore((s) => s.miss);
  const pending = useIndividualStore((s) => s.pending);
  const list = useIndividualStore((s) => s.list);
  const [swapOpen, setSwapOpen] = useState(false);
  const [ask, setAsk] = useState<Individual | null>(null);
  const res = last && last.battleId === battleId ? last.outcome : null;
  if (!win) return null;
  if (perfect <= 0 || !res) {
    return <p className="text-cw-12 text-center mb-3" data-testid="rescue-skip" style={{ color: 'var(--cw-fg-3)' }}>まちがえずに とけた 問題が ないと 救出の 抽選は できないよ</p>;
  }
  const next = rescueChance({ miss, pending });
  if (res.kind === 'none') {
    return (
      <Notice tone="neutral" icon="cats" className="mb-3" data-testid="rescue-none">
        救出は ならなかった…。{next.sure ? 'つぎの 戦いで かならず 救出できるよ！' : `あと ${next.left}回 までに かならず 救出できるよ。`}
      </Notice>
    );
  }
  if (res.kind === 'blocked') {
    return <Notice tone="neutral" icon="cats" className="mb-3" data-testid="rescue-blocked">まよい中の ネコが いるので 救出は おやすみ。ネコ部隊の「個体」で きめてね。</Notice>;
  }
  const ind = res.ind;
  const c = CHARACTER_BY_ID[ind.fam];
  return (
    <div className={`cw-panel cw-tone-${lvTone(ind.lv)} p-3 mb-3 flex flex-col gap-2`} data-testid="rescue-got" data-kind={res.kind}
      style={{ borderRadius: 'var(--cw-r-md)', background: 'var(--tone-bg)' }}>
      <div className="flex items-center gap-3">
        <IndividualFace ind={ind} size={56} />
        <div className="min-w-0 text-left">
          <div className="text-cw-16 font-extrabold leading-tight" style={{ color: 'var(--cw-fg)' }}>{res.kind === 'joined' ? '救出！ なかまに なった' : '救出！ でも いっぱいだよ'}</div>
          <div className="text-cw-14 leading-tight" style={{ color: 'var(--cw-fg-2)' }}>{c?.displayName}・{quirkText(ind.q, ind.lv)}</div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{quirkEffectText(ind.q, ind.lv)}</div>
        </div>
      </div>
      {res.kind === 'pending' && pending && (
        <div className="flex flex-col gap-2" data-testid="rescue-full">
          <p className="text-cw-14" style={{ color: 'var(--cw-fg)' }}>{INDIVIDUAL_CAP}匹 いっぱい！ にがすか、いまの 子と 入れかえよう（どちらも ばつは ないよ）。</p>
          <div className="flex gap-2 flex-wrap">
            <Button variant="secondary" size="sm" data-testid="rescue-release" onClick={() => { sfx.select(); useIndividualStore.getState().releaseNew(); }}>この子を にがす</Button>
            <Button variant="primary" size="sm" data-testid="rescue-swap" onClick={() => { sfx.select(); setSwapOpen((v) => !v); }}>入れかえる</Button>
          </div>
          {swapOpen && (
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 max-h-[40dvh] overflow-y-auto cw-scroll" data-testid="rescue-swap-list">
              {sortIndividuals(list, 'lv').reverse().map((i) => <IndividualTile key={i.n} ind={i} compact onClick={() => setAsk(i)} data-testid={`rescue-swap-${i.n}`} />)}
            </div>
          )}
        </div>
      )}
      <ConfirmDialog open={!!ask} variant="danger" title="入れかえる？" confirmLabel="入れかえる" cancelLabel="やめる"
        message={ask ? <>「{CHARACTER_BY_ID[ask.fam]?.displayName}・{quirkText(ask.q, ask.lv)}」は にげて、あたらしい 子が なかまに なるよ。</> : ''}
        onCancel={() => setAsk(null)} onConfirm={() => { if (ask) useIndividualStore.getState().swapNew(ask.n); setAsk(null); setSwapOpen(false); }} />
    </div>
  );
};

/** クセの 記録（見つけた しゅるい×Lv の 数）。ずかん・個体タブに 出す */
export const QuirkRecord: React.FC = () => {
  const seen = useIndividualStore((s) => s.seen);
  const kinds = seenKinds({ seen });
  return (
    <div data-testid="quirk-record">
      <div className="flex items-center justify-between mb-2">
        <SectionTitle tone="rare">クセの 記録</SectionTitle>
        <Chip tone="rare" data-testid="quirk-record-count">{kinds}/{QUIRKS.length * 4}</Chip>
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'minmax(0,1.6fr) repeat(4, minmax(0,1fr))' }}>
        {QUIRKS.map((q) => (
          <React.Fragment key={q.id}>
            <div className="flex items-center gap-1.5 text-cw-12 font-bold min-w-0" style={{ color: 'var(--cw-fg)' }}>
              <Icon name={q.icon} size={20} /><span className="truncate">{q.name}</span>
            </div>
            {[1, 2, 3, 4].map((lv) => {
              const n = seenCount({ seen }, q.id, lv);
              return (
                <div key={lv} data-testid={`quirk-${q.id}-${lv}`} data-have={n > 0 ? 1 : 0}
                  className={`cw-tone-${lvTone(lv)} text-center rounded-cw-sm py-1.5 text-cw-12 font-cw-num font-bold`}
                  style={{ background: n > 0 ? 'var(--tone-bg)' : 'var(--cw-surface-strong)', boxShadow: `inset 0 0 0 1px ${n > 0 ? 'var(--tone)' : 'var(--cw-line)'}`, color: n > 0 ? 'var(--cw-fg)' : 'var(--cw-fg-3)' }}>
                  Lv{lv}<span className="block">{n > 0 ? `×${n}` : '—'}</span>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

const SORTS: { value: SortMode; label: string }[] = [{ value: 'new', label: 'あたらしい' }, { value: 'lv', label: 'クセの Lv' }, { value: 'family', label: '系統' }];

/** ネコ部隊の「個体」タブ */
export const IndividualTab: React.FC = () => {
  const list = useIndividualStore((s) => s.list);
  const pending = useIndividualStore((s) => s.pending);
  const miss = useIndividualStore((s) => s.miss);
  const picks = useIndividualStore((s) => s.picks);
  const [sort, setSort] = useState<SortMode>('new');
  const [sel, setSel] = useState<Individual | null>(null);
  const [askRelease, setAskRelease] = useState(false);
  const [askSwap, setAskSwap] = useState(false);
  const sorted = useMemo(() => sortIndividuals(list, sort), [list, sort]);
  const chance = rescueChance({ miss, pending });
  const selR = sel ? REGION_BY_KEY[sel.region] : null;
  return (
    <div className="flex flex-col gap-3" data-testid="indiv-tab">
      <Panel className="!p-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-cw-16 font-extrabold" style={{ color: 'var(--cw-fg)' }}>個体 <span className="font-cw-num" data-testid="indiv-count">{list.length}/{INDIVIDUAL_CAP}</span></span>
          <Chip tone="growth" data-testid="indiv-chance"><Icon name="cats" size={16} />{rescueChanceText(chance)}</Chip>
        </div>
        <p className="text-cw-14 mt-1 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>
          月の ちずの 戦いで 救出すると 手に入る。「出撃メンバー」の 枠で 1つの 系統に 1匹 えらべるよ。
        </p>
      </Panel>

      {pending && (
        <Notice tone="reward" icon="warn" data-testid="indiv-pending">
          まよい中： <b>{CHARACTER_BY_ID[pending.fam]?.displayName}・{quirkText(pending.q, pending.lv)}</b>。{INDIVIDUAL_CAP}匹 いっぱいなので、にがす か 入れかえる を きめてね。
          <span className="flex gap-2 mt-2 flex-wrap">
            <Button variant="secondary" size="sm" data-testid="indiv-pending-release" onClick={() => { sfx.select(); useIndividualStore.getState().releaseNew(); }}>この子を にがす</Button>
            <span className="text-cw-12 self-center" style={{ color: 'var(--cw-fg-3)' }}>入れかえは、下の 子を えらんで「入れかえる」</span>
          </span>
        </Notice>
      )}

      <Segmented<SortMode> value={sort} onChange={setSort} label="ならびかえ" options={SORTS.map((s) => ({ value: s.value, label: s.label, attrs: { 'data-sort': s.value } }))} />

      {list.length === 0 ? (
        <Notice tone="neutral" icon="cats" data-testid="indiv-empty">まだ 個体は いないよ。月の ちずの 区画で 勝つと 救出の チャンス！</Notice>
      ) : (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 min-[900px]:grid-cols-3 gap-2" data-testid="indiv-list">
          {sorted.map((i) => (
            <IndividualTile key={i.n} ind={i} selected={sel?.n === i.n || picks[i.fam] === i.n} onClick={() => { sfx.tap(); setSel(i); }} data-testid={`indiv-${i.n}`} />
          ))}
        </div>
      )}

      {sel && (
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-3" style={{ background: 'rgba(10,5,32,0.78)' }} onClick={() => setSel(null)} data-testid="indiv-detail">
          <Panel strong className={`cw-enter w-full max-w-md cw-tone-${lvTone(sel.lv)}`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-3">
              <IndividualFace ind={sel} size={64} />
              <div className="min-w-0">
                <h3 className="text-cw-20 font-extrabold leading-tight" style={{ color: 'var(--cw-fg)' }}>{CHARACTER_BY_ID[sel.fam]?.displayName}</h3>
                <p className="text-cw-14" style={{ color: 'var(--cw-fg-2)' }}>{selR?.name}で 救出（{dayLabel(sel.day)}）</p>
              </div>
            </div>
            <div className="p-3 rounded-cw-md mb-3" style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)' }}>
              <div className="flex items-center gap-1.5 text-cw-16 font-extrabold" style={{ color: 'var(--cw-fg)' }}>
                {sel.q && <Icon name={QUIRK_BY_ID[sel.q].icon} size={24} />}{quirkText(sel.q, sel.lv)}
                {sel.q && <Chip tone={lvTone(sel.lv)}>{quirkLvLabel(sel.lv)}</Chip>}
              </div>
              <p className="text-cw-14 mt-1" style={{ color: 'var(--cw-fg-2)' }}>{sel.q ? QUIRK_BY_ID[sel.q].desc : 'この子は ふつうの 強さ。それでも 出撃の 枠に えらべるよ。'}</p>
              <p className="text-cw-14 mt-1 font-bold" style={{ color: 'var(--cw-growth)' }}>{quirkEffectText(sel.q, sel.lv)}</p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button variant="secondary" className="flex-1" onClick={() => setSel(null)} data-testid="indiv-close">とじる</Button>
              {pending && <Button variant="primary" className="flex-1" onClick={() => setAskSwap(true)} data-testid="indiv-swap">入れかえる</Button>}
              <Button variant="danger" className="flex-1" onClick={() => setAskRelease(true)} data-testid="indiv-release">にがす</Button>
            </div>
          </Panel>
        </div>
      )}
      <ConfirmDialog open={askRelease && !!sel} variant="danger" title="にがす？" confirmLabel="にがす" cancelLabel="やめる"
        message="この 子は 山へ かえるよ。ばつは ないけれど、もとには もどせないよ。"
        onCancel={() => setAskRelease(false)} onConfirm={() => { if (sel) useIndividualStore.getState().release(sel.n); setAskRelease(false); setSel(null); }} />
      <ConfirmDialog open={askSwap && !!sel && !!pending} variant="primary" title="入れかえる？" confirmLabel="入れかえる" cancelLabel="やめる"
        message={pending ? <>「{CHARACTER_BY_ID[pending.fam]?.displayName}・{quirkText(pending.q, pending.lv)}」と 入れかえるよ。</> : ''}
        onCancel={() => setAskSwap(false)} onConfirm={() => { if (sel) useIndividualStore.getState().swapNew(sel.n); setAskSwap(false); setSel(null); }} />

      <QuirkRecord />
      <OddsNote />
    </div>
  );
};

/** 出撃の 枠で 個体を えらぶ（FormationScreen）。その系統の 個体だけ・えらばなくても よい */
export const IndividualPicker: React.FC<{ fam: string; onClose: () => void }> = ({ fam, onClose }) => {
  const list = useIndividualStore((s) => s.list);
  const picked = useIndividualStore((s) => s.picks[fam]);
  const mine = useMemo(() => sortIndividuals(list.filter((i) => i.fam === fam), 'lv'), [list, fam]);
  const c = CHARACTER_BY_ID[fam];
  return (
    <Panel className="!p-3" data-testid="indiv-picker">
      <div className="flex items-center justify-between gap-2 mb-2">
        <SectionTitle tone="growth">{c?.displayName}の 個体を えらぶ</SectionTitle>
        <Button variant="secondary" size="sm" onClick={onClose} data-testid="indiv-picker-close">とじる</Button>
      </div>
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
        <button type="button" data-testid="indiv-pick-none" aria-pressed={picked === undefined}
          className="cw-card cw-press flex items-center gap-3 p-2 min-h-[72px] w-full text-left"
          style={picked === undefined ? { boxShadow: 'var(--cw-lit-growth), inset 0 2px 0 var(--cw-top-light)' } : undefined}
          onClick={() => { sfx.tap(); useIndividualStore.getState().pick(fam, null); onClose(); }}>
          <span className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg)' }}>えらばない（ふつうの 強さ）</span>
        </button>
        {mine.map((i) => (
          <IndividualTile key={i.n} ind={i} compact selected={picked === i.n} data-testid={`indiv-pick-${i.n}`}
            onClick={() => { sfx.select(); useIndividualStore.getState().pick(fam, i.n); onClose(); }} />
        ))}
      </div>
    </Panel>
  );
};
