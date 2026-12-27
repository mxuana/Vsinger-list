import type { SingerTheme } from '../src/types';

export const PRESET_THEMES: Array<{ id: string; name: string; theme: SingerTheme }> = [
  {
    id: 'glacier-pearl',
    name: '日光珠光蓝',
    theme: {
      bgPage: '#FBF9F6',
      accent: '#627FCE',
      accentSoft: 'rgba(98, 127, 206, 0.085)',
      artistTint: '#8B87A1',
      causticColors: ['#CBE5FF', '#E5DCFF', '#FFE2D4'],
      noticeGradient: 'linear-gradient(105deg, #FFF5EC 0%, #FFF0F5 52%, #F3F0FF 100%)',
      noticeBorder: 'rgba(232, 184, 198, 0.45)',
      discTint:
        'radial-gradient(circle, rgba(229,220,255,0.75) 0%, rgba(255,226,212,0.45) 60%, transparent 100%)',
      seasonLabel: '日光珠光 · Daylight Pearl',
      ambientEffect: 'sunlit',
    },
  },
  {
    id: 'overcast-rain',
    name: '梅雨忧郁蓝',
    theme: {
      bgPage: '#E5ECF3',
      accent: '#3B5E91',
      accentSoft: 'rgba(59, 94, 145, 0.105)',
      artistTint: '#60738F',
      causticColors: ['#B3C6DD', '#C1CFE2', '#9FB5D1'],
      noticeGradient: 'linear-gradient(105deg, rgba(236,242,249,0.78) 0%, rgba(225,234,245,0.72) 100%)',
      noticeBorder: 'rgba(130, 158, 196, 0.35)',
      discTint:
        'radial-gradient(circle, rgba(154,182,218,0.85) 0%, rgba(188,206,228,0.45) 60%, transparent 100%)',
      seasonLabel: '梅雨忧郁蓝 · Overcast Rain',
      ambientEffect: 'rain',
      ctaGradient: 'linear-gradient(90deg, #567CB3 0%, #3E6196 100%)',
      eqColor: '#4B72AA',
      discGradient: `
        conic-gradient(
          from 0deg,
          rgba(236, 243, 251, 0.96) 0deg,
          rgba(182, 206, 235, 0.94) 55deg,
          rgba(202, 214, 236, 0.94) 115deg,
          rgba(166, 192, 224, 0.94) 175deg,
          rgba(218, 229, 243, 0.94) 235deg,
          rgba(176, 202, 230, 0.94) 295deg,
          rgba(236, 243, 251, 0.96) 360deg
        )
      `,
    },
  },
  {
    id: 'sakura-mist',
    name: '晨曦樱雾粉',
    theme: {
      bgPage: '#FDF9FA',
      accent: '#D46A8E',
      accentSoft: 'rgba(212, 106, 142, 0.085)',
      artistTint: '#9C828E',
      causticColors: ['#FFD8E6', '#F2DCFF', '#FFE6D4'],
      noticeGradient: 'linear-gradient(105deg, #FFF2F6 0%, #FFF4F8 55%, #F8F0FF 100%)',
      noticeBorder: 'rgba(235, 178, 198, 0.48)',
      discTint:
        'radial-gradient(circle, rgba(255,216,230,0.8) 0%, rgba(242,220,255,0.45) 60%, transparent 100%)',
      seasonLabel: '晨曦樱雾 · Sakura Mist',
    },
  },
  {
    id: 'celadon-mint',
    name: '青瓷薄荷绿',
    theme: {
      bgPage: '#F8FBF9',
      accent: '#2D8A73',
      accentSoft: 'rgba(45, 138, 115, 0.085)',
      artistTint: '#7A918B',
      causticColors: ['#C8F0E2', '#D8ECFF', '#FFF1D4'],
      noticeGradient: 'linear-gradient(105deg, #EFFAF5 0%, #F2F9FF 55%, #FBF8EC 100%)',
      noticeBorder: 'rgba(154, 214, 194, 0.48)',
      discTint:
        'radial-gradient(circle, rgba(200,240,226,0.8) 0%, rgba(216,236,255,0.45) 60%, transparent 100%)',
      seasonLabel: '青瓷薄荷 · Celadon Mint',
    },
  },
  {
    id: 'crimson-shrine',
    name: '赤月绯红',
    theme: {
      bgPage: '#FFF9F5',
      accent: '#A12E3D',
      accentSoft: 'rgba(161, 46, 61, 0.085)',
      artistTint: '#694753',
      causticColors: ['#F4B8B1', '#DADBEA', '#F7D9AA'],
      noticeGradient: 'linear-gradient(108deg, #FFECE6, #FFF5E5 53%, #F4EFF6)',
      noticeBorder: 'rgba(167, 60, 62, 0.28)',
      discTint: 'radial-gradient(circle, #F5B0A8B8, #F6CF9E61 58%, transparent 72%)',
      seasonLabel: '赤月绯红 · Crimson Shrine',
      ambientEffect: 'sunlit',
      ctaGradient: 'linear-gradient(98deg, #B43740, #912A40)',
      eqColor: '#B43740',
      discGradient:
        'conic-gradient(from 32deg, #FFF6E1, #EDADA6 16%, #F8D9D3 27%, #D6D7E9 45%, #FFF2CD 60%, #ECA39F 77%, #F5DCDB 90%, #FFF6E1)',
    },
  },
];
