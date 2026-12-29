import { PRESET_THEMES } from '../../shared/themes';
import type { SingerProfile } from '../types';

export const PROFILES = {
  moxy: {
    id: 'moxy',
    name: '酸奶Moxy_',
    englishTag: 'VOL. 01 · DAYLIGHT RECORD',
    avatar: '/avatars/moxy.jpg',
    avatarFallbackText: 'M',
    bio: '如果注定要相忘，不如好好道别',
    subtitle: '温柔歌 · 抒情治愈与跨语种歌回',
    uid: '402217359',
    spaceUrl: 'https://space.bilibili.com/402217359',
    radioLabel: 'Moxy 的小广播',
    announcement: '每周三 / 五 / 日晚 20:00 歌回直播 · 点击任意歌名即可复制点歌指令，去直播间直接粘贴！',
    copyPrefix: '点歌 ',
    theme: PRESET_THEMES[0].theme,
  },
  koi: {
    id: 'koi',
    name: '霖桑koi',
    englishTag: 'VOL. 02 · OVERCAST RAINY BLUE',
    avatar: '/avatars/koi.png',
    avatarFallbackText: '霖',
    bio: '在微雨阴天的窗边，把一千零四首歌轻轻唱给你听',
    subtitle: '梅雨蓝调 · 流行 / 古风 / 跨语种千曲库',
    uid: '3632313095162072',
    spaceUrl: 'https://space.bilibili.com/3632313095162072',
    radioLabel: '霖桑的雨天电台',
    announcement: '收录 1004 首全免费点歌曲目 · 点击任意歌名即可复制点歌指令，去直播间直接粘贴！',
    copyPrefix: '点歌 ',
    theme: PRESET_THEMES[1].theme,
  },
  linsuyue: {
    id: 'linsuyue',
    name: '林粟月sky',
    englishTag: 'VOL. 03 · CRIMSON SHRINE',
    avatar: '/avatars/linsuyue.jpg',
    avatarFallbackText: '粟',
    bio: '在遥远的遗迹呼唤你，愿歌声穿过灵镜',
    subtitle: '赤月神社的智械精灵 · 流行 / 古风 / 日英翻唱',
    uid: '3690982660901802',
    spaceUrl: 'https://space.bilibili.com/3690982660901802',
    radioLabel: '灵镜来信',
    announcement: '普通点歌凭心动盲盒 1 个或人气票 150 张，首次亮牌送一首，舰长不限免费点唱。提督免 30 SC，总督免全部 SC。',
    copyPrefix: '点歌 ',
    hideGiftIconsByDefault: true,
    theme: PRESET_THEMES[4].theme,
    dossier: {
      fanGroup: '1091135509',
      musicAccount: '木木西米月',
      profileFacts: [
        { label: '品类', value: '智械精灵' },
        { label: '身长', value: '162 cm' },
        { label: '应援色', value: '赤红' },
      ],
      lore: '“在遥远的遗迹呼唤你。”\n由远古未知文明制造，生活在未知之境的神社，通过一面灵镜窥探众生万象，与大家建立链接。“到底怎样才能让大家都幸福呢？”红发机器人总在思考这个问题。',
      guardPerks: [
        { tier: '舰长', items: '不限免费点唱 · 弹簧摇摇乐 · 舰限音声 mp3 · 配音桌宠 · 输入法 · 鼠标指针 · 手机壁纸' },
        { tier: '提督', items: '定制 CD · 联合投稿（同步网易云）· 定制针织人偶' },
      ],
      bonusTitle: '日常爆船摇骰奖励',
      bonusNote: '长期有效，非周五活动。自行摇骰，按点数领取对应奖励。',
      bonusItems: [
        { label: '1 点', reward: '等身抱枕' },
        { label: '2 点', reward: '粘土豆丁球' },
        { label: '3 点', reward: '针织团子头' },
        { label: '4 点', reward: '20cm 布偶' },
        { label: '5 点', reward: '棉花努努' },
        { label: '6 点', reward: '300 元现金红包' },
      ],
    },
  },
  tangyu: {
    id: 'tangyu',
    name: 'Ym.土豆',
    englishTag: 'VOL. 04 · SAKURA MIST',
    avatar: '/avatars/tangyu.jpg',
    avatarFallbackText: '土',
    bio: '只要勇敢向前，前面的路一定是繁花盛开',
    subtitle: '抖音 @月满🌙点唱厅 · 接档 8:00–22:00',
    uid: '81424109071',
    spaceUrl: '',
    radioLabel: '土豆的点唱电台',
    announcement: '现驻抖音 @月满🌙点唱厅 · 接档时间：不出意外 8:00–22:00 · 点击任意歌名即可复制点歌指令，去直播间直接粘贴！',
    copyPrefix: '点歌 ',
    theme: PRESET_THEMES[2].theme,
    dossier: {
      profileFacts: [
        { label: '平台', value: '抖音' },
        { label: '抖音号', value: '81424109071' },
        { label: '所属厅', value: '月满🌙点唱厅' },
        { label: '接档时间', value: '不出意外 8:00–22:00' },
      ],
      lore: '只要勇敢向前，前面的路一定是繁花盛开。\n现驻抖音 @月满🌙点唱厅 唱歌接档，期待你在直播间一起听歌唠嗑～',
    },
  },
} satisfies Record<string, Omit<SingerProfile, 'songs'>>;

export const DIRECTORY = [
  { ...PROFILES.moxy, songCount: 192 },
  { ...PROFILES.koi, songCount: 1004 },
  { ...PROFILES.linsuyue, songCount: 444 },
  { ...PROFILES.tangyu, songCount: 376 },
];

export async function loadFallback(slug: string): Promise<SingerProfile | null> {
  switch (slug) {
    case 'moxy':
      return { ...PROFILES.moxy, songs: (await import('./moxySongs')).MOXY_SONGS };
    case 'linsang':
      return { ...PROFILES.koi, songs: (await import('./koiSongs')).KOI_SONGS };
    case 'linsuyue':
      return { ...PROFILES.linsuyue, songs: (await import('./linsuyueSongs')).LINSUYUE_SONGS };
    case 'tangyu':
      return { ...PROFILES.tangyu, songs: (await import('./tangyuSongs')).TANGYU_SONGS };
    default:
      return null;
  }
}
