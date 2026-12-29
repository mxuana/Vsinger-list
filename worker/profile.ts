import type { SingerDossier, SingerProfile, SongItem } from '../src/types';
import { PRESET_THEMES } from '../shared/themes';
import { ALL_BADGE_TYPES } from '../shared/badges';
import { dossierLimits as limits } from '../shared/dossier';
import { getSongPrices, priceFields, sortSongsByLength } from '../shared/songs';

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

export function isAvatarTarget(url: URL) {
  return url.protocol === 'https:' && !url.port && !url.username && !url.password;
}

function link(value: string, avatar = false) {
  const url = field(value, 1000).trim();
  if (!url) return '';
  if (avatar && /^\/avatars\/[\w.-]+$/.test(url) && !url.includes('..')) return url;
  check(
    (avatar ? /^https:\/\//i : /^https?:\/\//i).test(url) &&
      !/[\s\\]/.test(url) &&
      URL.canParse(url) &&
      (avatar ? isAvatarTarget(new URL(url)) : !new URL(url).username && !new URL(url).password),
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

function normalizeDossier(raw: SingerDossier) {
  check(raw && typeof raw === 'object' && !Array.isArray(raw), '角色档案格式有误');
  function text(value: unknown, max: number) {
    if (value === undefined) return '';
    check(typeof value === 'string' && value.length <= max, '档案内容格式有误或超过字数限制');
    check(!/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value), '档案请使用纯文本，不能包含尖括号或控制字符');
    return value.trim();
  }
  function pairs<K extends string, V extends string>(
    rows: unknown, left: K, right: V, bounds: Record<K | V | 'count', number>
  ) {
    if (rows === undefined) return [];
    check(Array.isArray(rows) && rows.length <= bounds.count, '档案条目格式或数量有误');
    return rows.flatMap((row) => {
      check(row && typeof row === 'object' && !Array.isArray(row), '档案条目格式有误');
      const key = text(row[left], bounds[left]);
      const value = text(row[right], bounds[right]);
      if (!key && !value) return [];
      check(key && value, '请完整填写档案条目，或清空这一行');
      return [{ [left]: key, [right]: value } as Record<K | V, string>];
    });
  }
  const data: SingerDossier = {};
  for (const key of ['fanGroup', 'musicAccount', 'lore', 'bonusTitle', 'bonusNote'] as const) {
    const value = text(raw[key], limits[key]);
    if (value) data[key] = value;
  }
  const facts = pairs(raw.profileFacts, 'label', 'value', limits.profileFacts);
  const perks = pairs(raw.guardPerks, 'tier', 'items', limits.guardPerks);
  const rewards = pairs(raw.bonusItems, 'label', 'reward', limits.bonusItems);
  if (facts.length) data.profileFacts = facts;
  if (perks.length) data.guardPerks = perks;
  if (rewards.length) data.bonusItems = rewards;
  return Object.keys(data).length ? data : undefined;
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
      isFeatured: s.isFeatured === true || undefined,
    };
    if (s.prices !== undefined) check(Array.isArray(s.prices) && s.prices.length <= ALL_BADGE_TYPES.length);
    const tags = getSongPrices(s).map((tag) => {
      check(tag && ALL_BADGE_TYPES.includes(tag.type), '点歌礼物类型有误');
      const label = field(tag.label ?? '', 40);
      if (tag.type === 'sc') check(/^SC ¥[1-9]\d{0,6}$/.test(label), 'SC 金额应为正整数，最多七位');
      return { type: tag.type, label: label || undefined };
    });
    Object.assign(song, priceFields(tags));
    return song;
  });
  const profile: SingerProfile = {
    ...blank(id, input.name),
    dossier: input.dossier === undefined ? undefined : normalizeDossier(input.dossier),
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
    wishEnabled: input.wishEnabled === true || undefined,
    hideGiftIconsByDefault: input.hideGiftIconsByDefault === true || undefined,
    wishNote: (() => {
      if (input.wishEnabled !== true || input.wishNote === undefined) return undefined;
      const v = field(input.wishNote, 160).trim();
      check(!/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v), '许愿池寄语请使用纯文本');
      return v || undefined;
    })(),
  };
  const json = JSON.stringify(profile);
  check(new TextEncoder().encode(json).length <= 1500000, '歌单内容过长');
  return json;
}
