import React from 'react';
import { SongPriceTag } from '../types';

import { BILI_BADGE_META } from '../../shared/badges';
export { ALL_BADGE_TYPES, BILI_BADGE_META } from '../../shared/badges';

interface BiliBadgeProps {
  price: SongPriceTag;
  compact?: boolean;
}

export const BiliBadge: React.FC<BiliBadgeProps> = ({ price, compact = false }) => {
  const meta = BILI_BADGE_META[price.type];
  if (!meta) return null;
  const displayLabel = price.label || meta.name;

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full transition-opacity duration-200"
      style={{
        color: meta.color,
        backgroundColor: meta.bgTint,
        padding: compact ? '2px 7px 2px 4px' : '3px 9px 3px 5px',
        fontSize: compact ? '11px' : '12px',
        lineHeight: 1.2,
      }}
      title={displayLabel}
    >
      <img
        src={meta.iconSrc}
        alt={meta.name}
        className="h-4 w-4 shrink-0 object-contain"
        loading="lazy"
        draggable={false}
      />
      <span className="font-medium tracking-wide">{displayLabel}</span>
    </span>
  );
};
