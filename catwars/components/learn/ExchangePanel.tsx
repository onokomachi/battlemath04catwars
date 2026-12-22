import React, { useState } from 'react';
import { useProgressStore } from '../../store/useProgressStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useCampaignStore } from '../../store/useCampaignStore';
import { useTerritoryStore } from '../../store/useTerritoryStore';
import { CHARACTERS, CHARACTER_BY_ID, getCharacterSprite } from '../../data/characters';
import { RARE_RULE_BY_ID, rareStatus, type RareRule, type RareInput } from '../../collection/rareUnlock';
import { useChapterRegions } from '../../territory/chapterRegions';
import { currentOpenRegions } from '../../territory/status';
import { flagCount } from '../../territory/core';
import { isDemo } from '../../portal/demoMode';
import { sfx } from '../../utils/audioEngine';
import { RarityChip } from '../army/RarityChip';
import { Button, Card, Chip, ConfirmDialog, Icon, Notice, Panel } from '../ui';

/** いまの 値から 判定の 入力を つくる（買う 直前にも もういちど 読む） */
function inputNow(id: string): RareInput {
  const r = currentOpenRegions();
  return {
    owned: useProgressStore.getState().permanentUnlocks.includes(id),
    demo: isDemo(),
    clearedChapters: useCampaignStore.getState().clearedChapters ?? [],
    flags: flagCount(useTerritoryStore.getState()),
    available: r.known ? r.available : null,
    credits: usePlayerStore.getState().resources.gold,
  };
}

/** ボスの 宇宙ネコ（スーパーレア）を なかまに よぶ。条件は collection/rareUnlock.ts の 1か所（章クリア＋区画の せいあつ＋💠） */
export const ExchangePanel: React.FC = () => {
  const permanentUnlocks = useProgressStore((s) => s.permanentUnlocks);
  const addPermanentUnlock = useProgressStore((s) => s.addPermanentUnlock);
  const gold = usePlayerStore((s) => s.resources.gold);
  const spendResources = usePlayerStore((s) => s.spendResources);
  const clearedChapters = useCampaignStore((s) => s.clearedChapters);
  const flags = useTerritoryStore(flagCount);
  const regions = useChapterRegions();
  const demo = isDemo();
  const credits = Math.floor(gold);
  const [flash, setFlash] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: string; cost: number } | null>(null);

  // ふつうの系統は 兵舎の数で開く（基地の 兵舎）。ここは ボスの系統だけ（2026-11-15 CW-4a）
  const rares = CHARACTERS.filter(c => !!RARE_RULE_BY_ID[c.id]);
  const statusOf = (rule: RareRule) => rareStatus(rule, {
    owned: permanentUnlocks.includes(rule.id), demo, clearedChapters: clearedChapters ?? [],
    flags, available: regions.known ? regions.available : null, credits,
  });

  const confirmBuy = () => {
    const p = pending;
    setPending(null);
    if (!p) return;
    const st = rareStatus(RARE_RULE_BY_ID[p.id], inputNow(p.id));
    if (!st.canBuy || !spendResources(st.cost)) { sfx.incorrect(); return; }
    addPermanentUnlock(p.id);
    sfx.correct();
    setFlash(p.id);
    setTimeout(() => setFlash(null), 600);
  };

  return (
    <div className="w-full max-w-md mx-auto space-y-3" data-testid="exchange-panel">
      <Panel className="cw-tone-action">
        <div className="flex items-center gap-3">
          <Icon name="credit" size={44} />
          <div>
            <div className="font-cw-num font-black text-cw-40 leading-none" style={{ color: 'var(--cw-action)' }}>{credits}</div>
            <div className="text-cw-14 mt-1" style={{ color: 'var(--cw-fg-2)' }}>クレジット（永続）</div>
          </div>
        </div>
      </Panel>
      <Notice tone="neutral" icon="bulb">
        ボスの 宇宙ネコは <b style={{ color: 'var(--cw-reward)' }}>スーパーレア</b>。章と 区画を すすめて クレジットを ためると、
        <b style={{ color: 'var(--cw-growth)' }}>ずっと</b> なかまに できるよ。ほかの系統は、兵舎を ふやすと ひらく。
      </Notice>

      <div className="flex flex-col gap-2.5">
        {rares.map((c) => {
          const rule = RARE_RULE_BY_ID[c.id];
          const st = statusOf(rule);
          return (
            <Card key={c.id} tone={st.owned ? 'growth' : 'rare'} data-testid={`exchange-${c.id}`}
              className={flash === c.id ? 'cw-reward-pop' : ''}
              icon={<img src={getCharacterSprite(c.spriteFamily, 1)} alt="" draggable={false} className="w-14 h-14 object-contain" />}
              title={<span className="flex items-center gap-1.5 flex-wrap">{c.forms[0].name}<Chip tone="danger">BOSS</Chip><RarityChip rarity="super" /></span>}
              sub={c.role}
              right={st.owned ? (
                <Chip tone="growth"><Icon name="check" size={18} />解放ずみ</Chip>
              ) : (
                <Button variant={st.canBuy ? 'primary' : 'secondary'} size="md" disabled={!st.canBuy} onClick={() => setPending({ id: c.id, cost: st.cost })} className="min-w-[96px]" data-testid={`exchange-buy-${c.id}`}>
                  <span className="font-cw-num font-black">{st.cost}</span><Icon name="credit" size={22} />
                </Button>
              )}>
              {st.conditions.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-1" data-testid={`rare-cond-${c.id}`}>
                  {st.conditions.map((x) => (
                    <li key={x.key} data-key={x.key} data-ok={x.ok} className="flex items-start gap-1 text-cw-12 font-bold leading-snug" style={{ color: x.ok ? 'var(--cw-growth)' : 'var(--cw-fg-2)' }}>
                      <Icon name={x.ok ? 'check' : 'lock'} size={14} className="shrink-0 mt-px" />
                      <span>{x.label}{x.now ? `（${x.now}）` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>

      <p className="text-cw-14 text-center mt-4" style={{ color: 'var(--cw-fg-2)' }}>
        もんだいを といて クレジットを あつめよう！
      </p>

      <ConfirmDialog
        open={pending !== null}
        variant="primary"
        title="クレジットを つかう？"
        message={pending ? (
          <>クレジット <b style={{ color: 'var(--cw-action)' }}>{pending.cost}</b> をつかって<br />
            「{CHARACTER_BY_ID[pending.id]?.forms[0].name}」を <b style={{ color: 'var(--cw-growth)' }}>ずっと</b> 解放します。いい？</>
        ) : ''}
        confirmLabel="解放する"
        onConfirm={confirmBuy}
        onCancel={() => setPending(null)}
      />
    </div>
  );
};
