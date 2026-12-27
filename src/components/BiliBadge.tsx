import React from 'react';
import { BiliBadgeType, SongItem, SongPriceTag } from '../types';

import { getSongPrices, priceLabel } from '../../shared/songs';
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

export function SongBadges({
  song,
  poster = false,
  visibleTypes,
}: {
  song: SongItem;
  poster?: boolean;
  visibleTypes?: ReadonlySet<BiliBadgeType>;
}) {
  const tags = visibleTypes
    ? getSongPrices(song).filter((tag) => visibleTypes.has(tag.type))
    : getSongPrices(song);
  if (!tags.length) return null;
  const title = priceLabel(song);
  return tags.map((tag) => {
    const meta = BILI_BADGE_META[tag.type];
    return (
      <span
        key={tag.type}
        className="inline-flex max-w-full items-center gap-0.5 rounded-full py-0.5"
        style={{ background: meta.bgTint, color: meta.color, paddingInline: poster ? 4 : 6 }}
        title={title}
      >
        <img
          src={meta.iconSrc}
          alt={meta.name}
          className="h-3.5 w-3.5 shrink-0 object-contain"
          loading={poster ? 'eager' : 'lazy'}
          draggable={false}
        />
        {tag.type === 'sc' && tag.label && (
          <span className="font-mono-num wrap-anywhere text-[10px] font-medium leading-none">
            {tag.label.replace(/^SC\s*/i, '')}
          </span>
        )}
      </span>
    );
  });
}
