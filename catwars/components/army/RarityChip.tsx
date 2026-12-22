import React from 'react';
import { Chip, type Tone } from '../ui';
import { RARITY_LABEL, type Rarity } from '../../collection/rareUnlock';

/** めずらしさの 札の 色（役目の色。docs/UI_STYLE.md）。色だけに たよらず 字でも わかる */
const TONE: Record<Rarity, Tone> = { common: 'neutral', rare: 'rare', super: 'reward', legend: 'cat' };

export const RarityChip: React.FC<{ rarity: Rarity; className?: string }> = ({ rarity, className = '' }) => (
  <Chip tone={TONE[rarity]} className={`shrink-0 ${className}`} data-testid={`rarity-${rarity}`}>{RARITY_LABEL[rarity]}</Chip>
);
