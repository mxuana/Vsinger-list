import type { SingerProfile, SongItem } from '../src/types';
import { PRESET_THEMES } from '../shared/themes';
import { ALL_BADGE_TYPES } from '../shared/badges';
import { sortSongsByLength } from '../shared/songs';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
export function check(ok: unknown, message = '请检查输入内容', status = 400): asserts ok {
  if (!ok) throw new HttpError(status, message);
}
export function field(value: unknown, max = 200, required = false) {
  check(typeof value === 'string' && value.length <= max && (!required || value.trim()));
  return value;
}

function link(value: string, avatar = false) {
  const url = field(value, 1000).trim();
  if (!url) return '';
  if (avatar && /^\/avatars\/[\w.-]+$/.test(url) && !url.includes('..')) return url;
  check(
    (avatar ? /^https:\/\//i : /^https?:\/\//i).test(url) &&
      !/[\s\\]/.test(url) &&
      URL.canParse(url) &&
      !new URL(url).username &&
      !new URL(url).password,
    avatar ? '头像仅支持 /avatars/ 下的文件或 HTTPS 图片' : '主页请填写完整的 HTTP 或 HTTPS 链接'
  );
  return url;
}

export function blank(id: string, name: string): SingerProfile {
  return {
    id,
    name: field(name, 60, true).trim(),
    englishTag: 'DAYLIGHT RECORD',
    uid: '',
    avatarFallbackText: Array.from(name.trim())[0],
    bio: '',
    subtitle: '',
    announcement: '',
    radioLabel: '小广播',
    spaceUrl: 'https://space.bilibili.com/',
    copyPrefix: '点歌 ',
    theme: PRESET_THEMES[0].theme,
    songs: [],
  };
}

export function normalize(input: SingerProfile, id: string) {
  check(input && Array.isArray(input.songs) && input.songs.length <= 5000, '每份歌单最多 5000 首');
  const theme = PRESET_THEMES.find((t) => t.theme.accent === input.theme?.accent)?.theme;
  check(theme, '请选择预设主题');
  const ids = new Set<string>();
  const songs = input.songs.map((s): SongItem => {
    check(
      s && typeof s.id === 'string' && /^[\w-]{1,100}$/.test(s.id) && !ids.has(s.id),
      '曲目编号无效或重复'
    );
    ids.add(s.id);
    check(['zh', 'ja', 'en'].includes(s.lang));
    const song: SongItem = {
      id: s.id,
      title: field(s.title, 200, true).trim(),
      lang: s.lang,
      artist: field(s.artist ?? '').trim() || undefined,
      style: field(s.style, 60, true).trim(),
      isNew: s.isNew === true || undefined,
    };
    if (s.price) {
      check(ALL_BADGE_TYPES.includes(s.price.type));
      const label = field(s.price.label ?? '', 40);
      if (s.price.type === 'sc') check(/^SC ¥[1-9]\d{0,6}$/.test(label), 'SC 金额应为正整数，最多七位');
      song.price = { type: s.price.type, label: label || undefined };
    }
    return song;
  });
  const profile: SingerProfile = {
    ...blank(id, input.name),
    theme,
    songs: sortSongsByLength(songs),
    avatar: link(input.avatar ?? '', true),
    spaceUrl: link(input.spaceUrl),
    avatarFallbackText: field(input.avatarFallbackText, 8),
    uid: field(input.uid, 40),
    englishTag: field(input.englishTag),
    bio: field(input.bio, 1000),
    subtitle: field(input.subtitle),
    radioLabel: field(input.radioLabel),
    announcement: field(input.announcement, 2000),
    copyPrefix: field(input.copyPrefix, 100),
  };
  const json = JSON.stringify(profile);
  check(new TextEncoder().encode(json).length <= 1500000, '歌单内容过长');
  return json;
}
