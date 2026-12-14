import React from 'react';
import { BuildingType } from '../../types';

/**
 * 施設の絵。陣地づくり・戦場・ホーム・ステージで 絵文字のかわりに使う。
 * 2026-12-14：先生の ポップな 新しい 絵（`public/assets/sprites/pop/facilities/fac-*.webp`。320×320・透過。`scripts/import-pop-sprites.mjs`）。
 * むかしの `public/assets/sprites/*.png` は 消さない（シール `collection/stickers.ts` が 読む）。同じ名前で 上書きしない。
 */
export const FACILITY_SPRITE: Record<BuildingType, string> = {
  [BuildingType.TOWN_HALL]: '/assets/sprites/pop/facilities/fac-core.webp',
  [BuildingType.GOLD_MINE]: '/assets/sprites/pop/facilities/fac-generator.webp',
  [BuildingType.BARRACKS]: '/assets/sprites/pop/facilities/fac-barracks.webp',
  [BuildingType.ARMY_CAMP]: '/assets/sprites/pop/facilities/fac-camp.webp',
  [BuildingType.WALL]: '/assets/sprites/pop/facilities/fac-wall.webp',
  [BuildingType.CANNON]: '/assets/sprites/pop/facilities/fac-turret.webp',
  [BuildingType.HIDDEN_TESLA]: '/assets/sprites/pop/facilities/fac-trap.webp',
};

export const FacilityImg: React.FC<{ type: BuildingType; size?: number; className?: string; style?: React.CSSProperties }> = ({ type, size = 28, className, style }) => (
  <img src={FACILITY_SPRITE[type]} alt="" draggable={false} width={size} height={size} className={className}
    style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, ...style }} />
);
