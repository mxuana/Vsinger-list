export interface SingerHeroMedia {
  src: string;
  poster: string;
  width: number;
  height: number;
  alt: string;
}

export interface SingerVisualAsset {
  src: string;
  alt: string;
}

export type SignatureMarkKind = 'sun' | 'rain' | 'moon' | 'paw' | 'note';

export interface SingerPresentation {
  heroMedia?: SingerHeroMedia;
  mascot?: SingerVisualAsset;
  standingArt?: SingerVisualAsset;
  glassIdentityCard?: boolean;
  catMotifs?: boolean;
  signatureMark?: SignatureMarkKind;
  titleStyle?: 'sakura-signature';
  titleFontUrl?: string;
  titleFontFamily?: string;
}

/**
 * 前端独立视觉增强配置（按稳定 singer.id 索引）
 * 避免受线上 D1 profile 字段白名单覆盖，也便于按主播扩展专属动图、彩蛋与立绘。
 */
export const SINGER_PRESENTATION: Partial<Record<string, SingerPresentation>> = {
  moxy: {
    signatureMark: 'sun',
  },
  koi: {
    signatureMark: 'rain',
  },
  linsuyue: {
    signatureMark: 'moon',
  },
  tangyu: {
    heroMedia: {
      src: '/media/tangyu/hero.mp4',
      poster: '/media/tangyu/hero-poster.webp',
      width: 960,
      height: 540,
      alt: 'Ym.土豆 海边像素唱歌动图',
    },
    mascot: {
      src: '/media/tangyu/peek-bust.webp',
      alt: 'Ym.土豆 探头立绘',
    },
    standingArt: {
      src: '/media/tangyu/standing.webp',
      alt: 'Ym.土豆 全身立绘',
    },
    glassIdentityCard: true,
    catMotifs: true,
    signatureMark: 'paw',
    titleStyle: 'sakura-signature',
    titleFontUrl: 'https://fonts.loli.net/css2?family=ZCOOL+KuaiLe&display=swap',
    titleFontFamily: "'ZCOOL KuaiLe', 'LXGW WenKai TC', sans-serif",
  },
};

export function getSignatureMark(singerId: string): SignatureMarkKind {
  return SINGER_PRESENTATION[singerId]?.signatureMark ?? 'note';
}
