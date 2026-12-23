/**
 * 伝説の 宇宙ネコ（6体）の 画面の 部品（2026-12-15 段階4。docs/REBUILD_SPEC.md §13）。
 * 色・字・大きさは トークンと 部品だけ（12px 未満なし・押せる所は 44px いじょう）。通信は しない。
 *
 * **出会うまで 名前・すがた・絵の URL を 出さない**：
 *   - 絵は `LegendArt` だけが 読みこむ（ストアの 段階が 出会った いじょう のときだけ。そうでなければ 形だけの かげ＝SVG）。
 *   - 名前は `legendNameOf`（出会うまで「？？？」）。data-testid・aria-label にも 伝説の id を 入れない（出会う前は 番号だけ）。
 *
 *   LegendSection … 月の ちずの 上に 出す（うわさ／撃退戦／試練／仲間）
 *   LegendEncounter … 出会いの 演出（画面が 暗くなり 光る → 名前と すがた）
 *   LegendPlanNote … 作戦説明（開戦ブリーフィング）に 足す 作戦
 *   LegendResultNote … 結果画面に 足す（撃退 n/3・仲間に なった）
 *   LegendPicker … 出撃メンバーの 画面で 伝説を 1匹 えらぶ
 *   LegendDex … ずかんの「伝説」
 */
import React, { useEffect, useState } from 'react';
import { CHARACTER_BY_ID, getCharacterSprite, stageForLevel } from '../../data/characters';
import { RarityChip } from '../army/RarityChip';
import { useArmyStore } from '../../store/useArmyStore';
import { useLegendStore } from '../../store/useLegendStore';
import { useTerritoryStore } from '../../store/useTerritoryStore';
import { REGION_BY_KEY } from '../../territory/regions';
import {
  ENCOUNTER_PCT, JOIN_CREDITS, LEGENDS, LEGEND_BY_ID, LEGEND_IDS, LEGEND_QUIRK_PCT, REPEL_CREDITS, REPEL_WINS,
  isJoined, isMet, joinedCount, legendArtUrl, legendNameOf, metCount, phaseOf, repelWins, stageOf,
  type LegendDef, type LegendId,
} from '../../legends/core';
import { QUIRK_BY_ID } from '../../individuals/quirks';
import { sfx } from '../../utils/audioEngine';
import { Button, Chip, Icon, Notice, Panel, ProgressBar, SectionTitle } from '../ui';

const quirkNames = (d: LegendDef): string => d.quirks.map((q) => QUIRK_BY_ID[q].name).join('・');
const quirkEffects = (d: LegendDef): string => d.quirks.map((q) => `${QUIRK_BY_ID[q].stat} +${LEGEND_QUIRK_PCT}%`).join('／');

/** 形だけの かげ（SVG）。伝説の すがたを 読みこまない。長押しで 本物が 見られない */
export const LegendSilhouette: React.FC<{ size?: number; dim?: boolean }> = ({ size = 64, dim }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden focusable="false" data-testid="legend-silhouette" style={{ flexShrink: 0, opacity: dim ? 0.6 : 1 }}>
    <path d="M16 30 L15 10 L27 20 Q32 18.5 37 20 L49 10 L48 30 Q53 38 49 46 Q45 56 32 56 Q19 56 15 46 Q11 38 16 30 Z"
      fill="var(--cw-ink)" stroke="var(--cw-rare)" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M49 50 Q62 48 59 35" fill="none" stroke="var(--cw-rare)" strokeWidth="5" strokeLinecap="round" />
    <path d="M49 50 Q62 48 59 35" fill="none" stroke="var(--cw-ink)" strokeWidth="2.5" strokeLinecap="round" />
    <text x="32" y="42" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--cw-rare)">?</text>
  </svg>
);

/** 伝説の 絵。出会った あとだけ 本物を 読みこむ（ストアの 段階で 決める＝呼ぶ側が 間ちがえても 出ない） */
export const LegendArt: React.FC<{ id: LegendId; size?: number; dim?: boolean }> = ({ id, size = 64, dim }) => {
  const met = useLegendStore((s) => isMet(s, id));
  if (!met) return <LegendSilhouette size={size} dim={dim} />;
  return (
    <img src={legendArtUrl(id)} alt="" draggable={false} data-testid={`legend-art-${id}`}
      style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, filter: dim ? 'grayscale(1) opacity(.6)' : 'drop-shadow(0 0 6px var(--cw-rare))' }} />
  );
};

const famName = (fam: string): string => CHARACTER_BY_ID[fam]?.displayName ?? fam;

// ── 月の ちずの 伝説の 一覧 ─────────────────────────────────
/** うわさ（？？？の けはい）：名前・すがた・戦いの 中身は ひみつ。どこで 会えるかだけ 出す */
const RumorCard: React.FC<{ def: LegendDef; index: number }> = ({ def, index }) => (
  <Panel className="flex items-center gap-3 !p-3" data-testid="legend-rumor" data-slot={index}>
    <LegendSilhouette size={64} />
    <div className="min-w-0 flex-1">
      <div className="text-cw-16 font-cw-pop leading-tight" style={{ color: 'var(--cw-rare)' }}>？？？の けはい</div>
      <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>
        ふしぎな うわさが 月に ひろがっている。{def.regions.map((k) => REGION_BY_KEY[k]?.name ?? k).join('・')}で たたかうと、
        {ENCOUNTER_PCT}％の かくりつで 会えるかも…！
      </p>
    </div>
  </Panel>
);

const LegendCard: React.FC<{ def: LegendDef; locked: boolean; lockReason?: string; onFight: (id: LegendId, trial: boolean) => void }> = ({ def, locked, lockReason, onFight }) => {
  const st = useLegendStore((s) => stageOf(s, def.id));
  const wins = useLegendStore((s) => repelWins(s, def.id));
  return (
    <Panel className="flex flex-col gap-2 !p-3" data-testid={`legend-${def.id}`} data-stage={st}>
      <div className="flex items-start gap-3">
        <LegendArt id={def.id} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-cw-16 font-cw-pop leading-tight" style={{ color: 'var(--cw-fg)' }} data-testid="legend-name">{def.name}</span>
            <RarityChip rarity="legend" />
            {st === 3 && <Chip tone="reward" data-testid="legend-joined"><Icon name="star" size={16} />なかま</Chip>}
          </div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{def.tagline}</div>
          <div className="text-cw-12 mt-0.5" style={{ color: 'var(--cw-fg-2)' }}>{famName(def.fam)}・{quirkNames(def)}</div>
        </div>
      </div>
      {st === 3 ? (
        <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>
          仲間に なったよ！ 出撃メンバーの 画面で えらぶと、{famName(def.fam)}の 枠で 出られる（{quirkEffects(def)}）。
        </p>
      ) : (
        <>
          <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>
            <span className="font-bold" style={{ color: 'var(--cw-fg)' }}>{def.plan.title}</span>：{def.plan.desc}
          </p>
          <div className="flex items-center gap-3" data-testid="legend-wins">
            <span className="text-cw-12 font-bold font-cw-num flex-shrink-0" style={{ color: 'var(--cw-fg-2)' }}>げきたい {wins}/{REPEL_WINS}</span>
            <ProgressBar value={wins / REPEL_WINS} tone="rare" label={`${def.name}の げきたい`} className="flex-1" />
          </div>
          <div className="flex flex-wrap gap-2">
            {st === 1 && (
              <Button variant="primary" size="sm" data-testid={`legend-fight-${def.id}`} locked={locked} lockReason={lockReason} onClick={() => onFight(def.id, false)}>
                <Icon name="sortie" size={22} />げきたい戦（{REPEL_CREDITS}💠）
              </Button>
            )}
            {st === 2 && (
              <Button variant="reward" size="sm" data-testid={`legend-trial-${def.id}`} locked={locked} lockReason={lockReason} onClick={() => onFight(def.id, true)}>
                <Icon name="crown" size={22} />しれんに ちょうせん（{JOIN_CREDITS}💠）
              </Button>
            )}
          </div>
        </>
      )}
    </Panel>
  );
};

/** 月の ちずの 上に 出す 伝説の まとまり。何も 見せるものが 無いあいだは 何も 出さない */
export const LegendSection: React.FC<{ locked?: string | null; onFight: (id: LegendId, trial: boolean) => void }> = ({ locked, onFight }) => {
  const legends = useLegendStore();
  const terr = useTerritoryStore();
  const shown = LEGENDS.map((def, i) => ({ def, i, phase: phaseOf(legends, def, terr) })).filter((x) => x.phase !== 'hidden');
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" data-testid="legend-section" aria-label="伝説の 宇宙ネコ">
      <SectionTitle tone="rare" right={`出会った ${metCount(legends)}/${LEGENDS.length}・仲間 ${joinedCount(legends)}/${LEGENDS.length}`}>伝説の 宇宙ネコ</SectionTitle>
      {locked && (
        <p className="flex items-center gap-1.5 text-cw-14 font-bold" style={{ color: 'var(--cw-danger)' }} data-testid="legend-lock">
          <Icon name="lock" size={18} />{locked}
        </p>
      )}
      <div className="grid grid-cols-1 min-[760px]:grid-cols-2 gap-3">
        {shown.map(({ def, i, phase }) => (phase === 'rumor'
          ? <RumorCard key={`r${i}`} def={def} index={i} />
          : <LegendCard key={def.id} def={def} locked={!!locked} lockReason={locked ?? undefined} onFight={onFight} />))}
      </div>
    </section>
  );
};

// ── 出会いの 演出 ─────────────────────────────────────────
const reducedMotion = (): boolean => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** 出会い：画面が 暗くなり → 光 → 名前と すがた。「うごきを へらす」では すぐ 名前と すがた */
export const LegendEncounter: React.FC<{ id: LegendId; onContinue: () => void }> = ({ id, onContinue }) => {
  const def = LEGEND_BY_ID[id];
  const [phase, setPhase] = useState<0 | 1 | 2>(() => (reducedMotion() ? 2 : 0));
  useEffect(() => {
    if (phase >= 2) return;
    const t = window.setTimeout(() => setPhase((p) => (p === 0 ? 1 : 2)), phase === 0 ? 900 : 1100);
    return () => window.clearTimeout(t);
  }, [phase]);
  useEffect(() => { if (phase === 1) sfx.select(); }, [phase]);
  return (
    <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center px-6 text-center overflow-hidden" data-testid="legend-encounter" data-phase={phase}
      style={{ background: 'var(--cw-ink)', fontFamily: 'var(--cw-font)' }} onClick={() => phase < 2 && setPhase(2)} role="dialog" aria-modal="true" aria-label="伝説の 宇宙ネコに 出会った">
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 42%, var(--cw-rare) 0%, transparent 62%)',
          opacity: phase === 0 ? 0 : phase === 1 ? 0.95 : 0.4, transform: `scale(${phase === 0 ? 0.3 : phase === 1 ? 1.35 : 1})`,
          transition: reducedMotion() ? 'none' : 'opacity 900ms ease-out, transform 1100ms ease-out',
        }} />
      <div className="relative flex flex-col items-center gap-3 max-w-md w-full">
        {phase < 2 ? (
          <p className="text-cw-20 font-cw-pop" style={{ color: 'var(--cw-fg)' }} data-testid="legend-encounter-hint">{phase === 0 ? 'あたりが しずかに なった…' : 'まぶしい ひかりが…！'}</p>
        ) : (
          <>
            <p className="text-cw-14 font-bold" style={{ color: 'var(--cw-rare)' }}>LEGEND</p>
            <div style={{ filter: 'drop-shadow(0 0 16px var(--cw-rare))' }}>
              <img src={legendArtUrl(id)} alt="" draggable={false} data-testid="legend-encounter-art" style={{ width: 168, height: 168, objectFit: 'contain' }} />
            </div>
            <h2 className="text-cw-28 font-cw-pop" style={{ color: 'var(--cw-fg)' }} data-testid="legend-encounter-name">{def.name}</h2>
            <p className="text-cw-16 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>{def.tagline}</p>
            <p className="text-cw-14 leading-snug" style={{ color: 'var(--cw-fg-2)' }}>
              伝説の 宇宙ネコに 出会った！ 月の ちずで げきたい戦に {REPEL_WINS}回 勝つと、しれんに 挑めるよ。
            </p>
            <Button variant="primary" size="lg" data-testid="legend-encounter-continue" onClick={(e) => { e.stopPropagation(); onContinue(); }}>つづける<span aria-hidden>→</span></Button>
          </>
        )}
      </div>
    </div>
  );
};

// ── 戦いの 前（作戦）・後（結果） ───────────────────────────
/** 作戦説明に 足す：この 伝説の 作戦 */
export const LegendPlanNote: React.FC<{ id: LegendId; trial: boolean }> = ({ id, trial }) => {
  const def = LEGEND_BY_ID[id];
  const wins = useLegendStore((s) => repelWins(s, id));
  return (
    <div className="cw-tone-rare flex items-start gap-2 text-cw-14 leading-snug p-3 rounded-cw-md mb-3" data-testid="legend-plan"
      style={{ background: 'var(--tone-bg)', boxShadow: 'inset 0 0 0 1px var(--cw-line-strong)', color: 'var(--cw-fg)' }}>
      <Icon name="crown" size={22} className="mt-0.5" />
      <span>
        <span className="font-bold">{def.name}の {trial ? 'しれん' : `げきたい戦（${wins}/${REPEL_WINS}）`}：{def.plan.title}</span>
        <span className="block text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>{def.plan.hint}</span>
        <span className="block text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>まちがえずに 1問いじょう といて 勝つと {trial ? '仲間に なるよ' : '勝ちに 数えるよ'}</span>
      </span>
    </div>
  );
};

/** 結果画面：撃退 n/3・仲間に なった（この戦いの 結果だけ） */
export const LegendResultNote: React.FC<{ battleId: string; id: LegendId; trial: boolean; win: boolean; perfect: number }> = ({ battleId, id, trial, win, perfect }) => {
  const last = useLegendStore((s) => s.last);
  const wins = useLegendStore((s) => repelWins(s, id));
  const def = LEGEND_BY_ID[id];
  const res = last && last.battleId === battleId ? last.outcome : null;
  if (!win) return null;
  if (perfect <= 0 || !res || res.kind === 'none') {
    return <p className="text-cw-12 text-center mb-3" data-testid="legend-skip" style={{ color: 'var(--cw-fg-3)' }}>まちがえずに とけた 問題が ないと 勝ちに 数えないよ。ヒントで さいごまで とけたら もういちど！</p>;
  }
  if (res.kind === 'joined') {
    return (
      <div className="cw-panel cw-tone-reward p-3 mb-3 flex items-center gap-3" data-testid="legend-got" style={{ borderRadius: 'var(--cw-r-md)', background: 'var(--tone-bg)' }}>
        <LegendArt id={id} size={64} />
        <div className="min-w-0 text-left">
          <div className="text-cw-16 font-extrabold leading-tight" style={{ color: 'var(--cw-fg)' }}>{def.name}が なかまに なった！</div>
          <div className="text-cw-14 leading-tight" style={{ color: 'var(--cw-fg-2)' }}>{famName(def.fam)}の 特別な 個体（{quirkEffects(def)}）</div>
          <div className="text-cw-12" style={{ color: 'var(--cw-fg-3)' }}>出撃メンバーの 画面で えらぶと 出られるよ（伝説は 1匹まで）</div>
        </div>
      </div>
    );
  }
  return (
    <Notice tone="rare" icon="crown" className="mb-3" data-testid="legend-repel">
      {trial ? 'しれんは まだ…。もういちど ちょうせん できるよ。' : (
        <>げきたい {wins}/{REPEL_WINS}。{wins >= REPEL_WINS ? `${def.name}の しれんに 挑めるよ！` : `あと ${REPEL_WINS - wins}回 げきたいすると しれんに 挑めるよ。`}</>
      )}
    </Notice>
  );
};

// ── 出撃メンバーで えらぶ ─────────────────────────────────
/** 出撃の 画面：仲間に なった 伝説を 1匹 えらぶ（なければ 何も 出さない）。系統の 枠に 入っているときだけ 出られる */
export const LegendPicker: React.FC<{ formation: readonly string[] }> = ({ formation }) => {
  const legends = useLegendStore();
  const joined = LEGENDS.filter((d) => isJoined(legends, d.id));
  if (joined.length === 0) return null;
  const chosen = legends.deployed >= 0 ? LEGEND_IDS[legends.deployed] : null;
  return (
    <Panel className="!p-3" data-testid="legend-picker">
      <SectionTitle tone="rare" right="1匹まで">伝説の ネコ</SectionTitle>
      <div className="mt-2 grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
        <button type="button" data-testid="legend-pick-none" aria-pressed={chosen === null}
          className="cw-card cw-press flex items-center gap-3 p-2 min-h-[72px] w-full text-left"
          style={chosen === null ? { boxShadow: 'var(--cw-lit-rare), inset 0 2px 0 var(--cw-top-light)' } : undefined}
          onClick={() => { sfx.tap(); useLegendStore.getState().deploy(null); }}>
          <span className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg)' }}>つれていかない</span>
        </button>
        {joined.map((d) => {
          const on = chosen === d.id;
          const inForm = formation.includes(d.fam);
          return (
            <button key={d.id} type="button" data-testid={`legend-pick-${d.id}`} aria-pressed={on} data-inform={inForm ? 1 : 0}
              className="cw-card cw-press flex items-center gap-3 p-2 min-h-[72px] w-full text-left"
              style={on ? { boxShadow: 'var(--cw-lit-rare), inset 0 2px 0 var(--cw-top-light)' } : undefined}
              onClick={() => { sfx.select(); useLegendStore.getState().deploy(d.id); }}>
              <LegendArt id={d.id} size={52} />
              <span className="min-w-0">
                <span className="block text-cw-14 font-extrabold leading-tight" style={{ color: 'var(--cw-fg)' }}>{d.name}</span>
                <span className="block text-cw-12 leading-tight" style={{ color: 'var(--cw-fg-2)' }}>{famName(d.fam)}・{quirkEffects(d)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {chosen && (
        <p className="text-cw-12 mt-2 leading-snug" data-testid="legend-pick-note" style={{ color: formation.includes(LEGEND_BY_ID[chosen].fam) ? 'var(--cw-growth)' : 'var(--cw-reward)' }}>
          {formation.includes(LEGEND_BY_ID[chosen].fam)
            ? `${LEGEND_BY_ID[chosen].name}が ${famName(LEGEND_BY_ID[chosen].fam)}の 枠で 出撃するよ（その系統の ふつうの 個体の えらびは つかわないよ）`
            : `${famName(LEGEND_BY_ID[chosen].fam)}を 出撃メンバーに 入れると ${LEGEND_BY_ID[chosen].name}が 出られるよ`}
        </p>
      )}
    </Panel>
  );
};

/** 出撃の 枠の 下に 小さく：この枠は 伝説が 出る */
export const LegendSlotMark: React.FC<{ fam: string }> = ({ fam }) => {
  const deployed = useLegendStore((s) => s.deployed);
  const stage = useLegendStore((s) => s.stage);
  if (deployed < 0) return null;
  const id = LEGEND_IDS[deployed];
  if (!id || stage[deployed] !== 3 || LEGEND_BY_ID[id].fam !== fam) return null;
  return <span className="cw-chip cw-tone-rare text-cw-12 justify-center" data-testid={`slot-legend-${fam}`}><Icon name="star" size={14} />伝説</span>;
};

// ── ずかん ─────────────────────────────────────────────
export const LegendDex: React.FC = () => {
  const legends = useLegendStore();
  const terr = useTerritoryStore();
  const army = useArmyStore((s) => s.army);
  return (
    <div data-testid="legend-dex">
      <p className="text-cw-12 mb-2" style={{ color: 'var(--cw-fg-3)' }}>
        関係する 区画を ぜんぶ 制圧すると うわさが ひろがり、その 区画の 戦いで ときどき 会える。会うと すがたと 名前が のるよ。
      </p>
      <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-2">
        {LEGENDS.map((d, i) => {
          const phase = phaseOf(legends, d, terr);
          const met = phase === 'met' || phase === 'ready' || phase === 'joined';
          const lv = army[d.fam]?.level ?? 1;
          return (
            <div key={d.id} className="cw-card flex gap-3 p-3" data-found={met ? 1 : 0} data-joined={phase === 'joined' ? 1 : 0} data-slot={i} data-testid="legend-dex-item"
              style={{ boxShadow: phase === 'joined' ? '0 0 0 3px var(--cw-reward), var(--cw-hard)' : met ? '0 0 0 3px var(--cw-rare), var(--cw-hard)' : undefined, background: met ? undefined : 'rgba(10,5,32,0.45)' }}>
              <LegendArt id={d.id} size={64} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-cw-14 font-extrabold" style={{ color: 'var(--cw-fg)' }}>{legendNameOf(legends, d.id)}</span>
                  {met && <RarityChip rarity="legend" />}
                  {phase === 'joined' ? <Chip tone="reward">なかま</Chip> : met ? <Chip tone="rare">出会った</Chip> : null}
                </div>
                {met ? (
                  <>
                    <div className="text-cw-12 leading-snug mt-0.5" style={{ color: 'var(--cw-fg-2)' }}>{d.tagline}</div>
                    <div className="text-cw-12 leading-snug mt-0.5" style={{ color: 'var(--cw-fg-3)' }}>
                      <img src={getCharacterSprite(CHARACTER_BY_ID[d.fam].spriteFamily, stageForLevel(lv))} alt="" draggable={false} className="inline-block align-middle mr-1" style={{ width: 20, height: 20, objectFit: 'contain' }} />
                      {famName(d.fam)}・{quirkEffects(d)}
                    </div>
                  </>
                ) : (
                  <div className="text-cw-12 leading-snug mt-0.5" style={{ color: phase === 'rumor' ? 'var(--cw-rare)' : 'var(--cw-fg-3)' }}>
                    {phase === 'rumor' ? '？？？の けはい… 制圧した 区画の 戦いで 会えるかも' : 'まだ ひみつ'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
