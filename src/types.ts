export type BiliBadgeType =
  | 'blindbox_heart'  // 心动盲盒
  | 'flower'          // 小花花
  | 'medal'           // 粉丝牌
  | 'charge'          // 充电
  | 'sc'              // 醒目留言 SC
  | 'captain'         // 舰长
  | 'admiral'         // 提督
  | 'governor';       // 总督

export interface SongPriceTag {
  type: BiliBadgeType;
  label?: string;
}

export interface SongItem {
  id: string;
  title: string;
  artist?: string;
  lang: 'zh' | 'ja' | 'en';
  style: string;
  price?: SongPriceTag;
  isNew?: boolean;
}

export interface SingerTheme {
  bgPage: string;
  accent: string;
  accentSoft: string;
  artistTint: string;
  causticColors: [string, string, string];
  noticeGradient: string;
  noticeBorder: string;
  discTint: string;
  seasonLabel: string;
  ambientEffect?: 'sunlit' | 'rain';
  ctaGradient?: string;
  eqColor?: string;
  discGradient?: string;
}

export interface SingerProfile {
  id: string;
  name: string;
  englishTag: string;
  avatar?: string;
  avatarFallbackText: string;
  bio: string;
  subtitle: string;
  uid: string;
  spaceUrl: string;
  radioLabel: string;
  announcement: string;
  copyPrefix: string;
  theme: SingerTheme;
  songs: SongItem[];
}
