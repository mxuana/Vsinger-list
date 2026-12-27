import React from 'react';
import { BiliBadgeType, SongPriceTag } from '../types';

export const ALL_BADGE_TYPES: BiliBadgeType[] = [
  'blindbox_heart',
  'flower',
  'medal',
  'charge',
  'sc',
  'captain',
  'admiral',
  'governor',
];

export const BILI_BADGE_META: Record<
  BiliBadgeType,
  {
    name: string;
    iconSrc: string;
    color: string;
    bgTint: string;
  }
> = {
  blindbox_heart: {
    name: '心动盲盒',
    iconSrc: '/badges/blindbox_heart.png',
    color: '#D95488',
    bgTint: 'rgba(217, 84, 136, 0.09)',
  },
  flower: {
    name: '小花花',
    iconSrc: '/badges/flower.png',
    color: '#D4687A',
    bgTint: 'rgba(212, 104, 122, 0.09)',
  },
  medal: {
    name: '粉丝牌',
    iconSrc: '/badges/medal.png',
    color: '#4F7A9C',
    bgTint: 'rgba(79, 122, 156, 0.09)',
  },
  charge: {
    name: '充电',
    iconSrc: '/badges/charge.png',
    color: '#D65A86',
    bgTint: 'rgba(214, 90, 134, 0.09)',
  },
  sc: {
    name: 'SC',
    iconSrc: '/badges/sc.png',
    color: '#C2742B',
    bgTint: 'rgba(194, 116, 43, 0.09)',
  },
  captain: {
    name: '舰长',
    iconSrc: '/badges/captain.png',
    color: '#3B6FB6',
    bgTint: 'rgba(59, 111, 182, 0.09)',
  },
  admiral: {
    name: '提督',
    iconSrc: '/badges/admiral.png',
    color: '#7A54B8',
    bgTint: 'rgba(122, 84, 184, 0.09)',
  },
  governor: {
    name: '总督',
    iconSrc: '/badges/governor.png',
    color: '#B5473A',
    bgTint: 'rgba(181, 71, 58, 0.09)',
  },
};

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
