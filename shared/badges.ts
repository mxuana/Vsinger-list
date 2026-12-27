import type { BiliBadgeType } from '../src/types';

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
    color: '#963359',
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
    color: '#844211',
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
