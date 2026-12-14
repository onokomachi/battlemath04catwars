/**
 * 区画の 主の 絵（2026-12-14）。先生が あとで 描く：`public/assets/sprites/pop/rivals/<区画の key>.webp` が あれば それを 出す。
 * 無いあいだは その区画の 戦場の 章の ボスの絵を 色ちがい（hue-rotate）で 出す。同じ名前で 上書きしない（新しい名前で足して ここを書きかえる）。
 */
import React from 'react';
import { bossSprite } from '../data/enemySprites';
import { useOptionalImage } from '../components/ui/useOptionalImage';
import { REGION_BY_KEY } from './regions';
import { chapterOfRegion } from './setup';

export const rivalArtUrl = (key: string): string => `/assets/sprites/pop/rivals/${key}.webp`;

export const BossArt: React.FC<{ regionKey: string; size: number; dim?: boolean }> = ({ regionKey, size, dim }) => {
  const own = useOptionalImage([rivalArtUrl(regionKey)]);
  const r = REGION_BY_KEY[regionKey];
  if (!r) return null;
  const src = own ?? bossSprite(chapterOfRegion(r).id);
  if (!src) return null;
  const filter = [own ? '' : `hue-rotate(${r.hue}deg)`, dim ? 'grayscale(1) opacity(.6)' : 'drop-shadow(0 0 4px var(--cw-danger))'].filter(Boolean).join(' ');
  return (
    <img src={src} alt="" draggable={false} data-testid={`boss-art-${regionKey}`} data-own={own ? '1' : '0'}
      style={{ width: size, height: size, objectFit: 'contain', flexShrink: 0, filter }} />
  );
};
