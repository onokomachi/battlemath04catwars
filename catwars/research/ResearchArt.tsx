/**
 * 研究所・研究の 施設の 絵（2026-12-15 段階3）。絵は 先生の ポップな 新しい絵 `public/assets/sprites/pop/facilities/fac-<id>.webp`
 * （別の担当が あとから 置く）。**無ければ 研究所の 絵 → コアの 絵で かわり**（同じ名前で 上書きしない）。
 */
import React from 'react';
import { useOptionalImage } from '../components/ui/useOptionalImage';
import type { ResearchFacilityId } from './core';

const DIR = '/assets/sprites/pop/facilities';
const LAB = `${DIR}/fac-lab.webp`;
const CORE = `${DIR}/fac-core.webp`;

/** 絵の 候補（先頭から 読めたものを 出す） */
export const researchSpriteUrls = (id: ResearchFacilityId | 'lab'): string[] =>
  id === 'lab' ? [LAB, CORE] : id === 'launcher' ? [`${DIR}/fac-launcher.webp`, `${DIR}/fac-turret.webp`, LAB, CORE] : [`${DIR}/fac-${id === 'radar' ? 'radar' : id === 'satellite' ? 'satellite' : id === 'dome' ? 'dome' : 'crystal'}.webp`, LAB, CORE];

export const ResearchImg: React.FC<{ id: ResearchFacilityId | 'lab'; size?: number; style?: React.CSSProperties }> = ({ id, size = 48, style }) => {
  const urls = researchSpriteUrls(id);
  const src = useOptionalImage(urls) ?? urls[urls.length - 1];
  return <img src={src} alt="" draggable={false} width={size} height={size} data-testid={`research-img-${id}`} style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, ...style }} />;
};
