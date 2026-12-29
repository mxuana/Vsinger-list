import { safeLoadFonts, throwIfSignalAborted } from './abort';
import qrcode from 'qrcode-generator';
import type { BiliBadgeType, SingerProfile, SongItem } from '../src/types';
import { BILI_BADGE_META } from './badges';
import { getSongPrices, songBadges } from './songs';
import { drawAvatar, fitText, loadAvatarBitmap, mixHex } from './tonightCard';
import { songbookLayouts, type PaginationOptions, type SongbookPage } from './songbookPagination';

export interface SongbookOptions extends PaginationOptions {
  singer: SingerProfile;
  songs: SongItem[];
  visibleBadges: ReadonlySet<BiliBadgeType>;
  showArtist: boolean;
  showNewTag: boolean;
  showFeaturedTag: boolean;
  legendNote: string;
  volume?: number;
}

const ratio = 2;
const serif = '"Noto Serif SC", "Songti SC", SimSun, serif';
const sans = '"Noto Sans SC", "Microsoft YaHei", sans-serif';
const numerals = '"IBM Plex Mono", monospace';
const ink = '#202635';
const muted = '#485264';
const pad = (n: number) => String(n).padStart(2, '0');

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export async function loadSongbookAssets(singer: SingerProfile, url: string, signal: AbortSignal) {
  throwIfSignalAborted(signal);
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const icons = new Map<BiliBadgeType, HTMLImageElement>();
  const badges = songBadges(singer.songs).map(async type => {
    const icon = await loadImage(BILI_BADGE_META[type].iconSrc).catch(() => null);
    if (icon) icons.set(type, icon);
  });
  const titles = singer.songs.map(s => s.title + (s.artist ?? '')).join('');
  const fonts = safeLoadFonts([
    '600 44px "Noto Serif SC"', '500 21px "Noto Sans SC"', '500 20px "IBM Plex Mono"',
  ], [singer.name + singer.bio + singer.songs.map(s => s.style).join(''), titles + singer.announcement, '0123456789 /']);
  const [avatar] = await Promise.all([
    loadAvatarBitmap(singer, signal),
    Promise.race([Promise.allSettled([fonts, ...badges]), new Promise(resolve => setTimeout(resolve, 1800))]),
  ]);
  try {
    throwIfSignalAborted(signal);
    // The caller owns the bitmap across pages. Freeze icons for the entire batch.
    return { qr, avatar, icons: new Map(icons), artistInk: mixHex(singer.theme.artistTint, ink, 0.38) };
  } catch (error) {
    avatar?.close();
    throw error;
  }
}

type Assets = Awaited<ReturnType<typeof loadSongbookAssets>>;
type Context = CanvasRenderingContext2D;

function line(c: Context, text: string, x: number, y: number, width: number, font: string, color: string) {
  if (!text || width < 12) return;
  const fitted = fitText(c, text, width, font);
  c.fillStyle = color;
  c.fillText(fitted.text, x, y, width);
}

function wrap(c: Context, text: string, width: number, font: string) {
  c.font = font;
  if (c.measureText(text).width <= width) return [text, ''];
  const chars = Array.from(text);
  let n = 1;
  while (n < chars.length && c.measureText(chars.slice(0, n + 1).join('')).width <= width) n++;
  const space = chars.lastIndexOf(' ', n);
  if (space > n * 0.6) n = space;
  return [chars.slice(0, n).join(''), chars.slice(n).join('').trimStart()];
}

function drawTrack(c: Context, song: SongItem, x: number, y: number, width: number, height: number,
  options: SongbookOptions, assets: Assets) {
  const tags = getSongPrices(song).filter(t => options.visibleBadges.has(t.type));
  const artist = options.showArtist ? song.artist : '';
  const featured = options.showFeaturedTag && song.isFeatured;
  const fresh = options.showNewTag && song.isNew;
  const titleFont = '500 21px ' + sans;
  const [first, second] = wrap(c, song.title, width, titleFont);
  const details = second || options.showArtist || featured || fresh || tags.length;
  line(c, first, x, y + (details ? height / 2 - 10 : height / 2), width, titleFont, ink);

  // Keep all annotations on a separate baseline. Reserve the right side first
  // so neither a long title nor an artist can obscure a gift requirement.
  const baseline = y + height / 2 + 13;
  let right = x + width;
  const compact = tags.length > 4;
  const iconSize = compact ? 14 : 18;
  const label = (text: string, color: string, max: number) => {
    if (right - x < 14) return;
    const font = (compact ? '500 12px ' : '500 14px ') + sans;
    c.font = font;
    const w = Math.min(max, right - x, c.measureText(text).width);
    right -= w;
    line(c, text, right, baseline, w + 1, font, color);
    right -= compact ? 2 : 5;
  };
  for (const t of tags.slice().reverse()) {
    const icon = assets.icons.get(t.type);
    const meta = BILI_BADGE_META[t.type];
    if (t.type === 'sc' && t.label) {
      const amount = t.label.replace(/^SC\s*/i, '');
      c.font = (compact ? '500 12px ' : '500 14px ') + sans;
      const amountWidth = Math.min(c.measureText(amount).width, width * 0.36);
      c.fillStyle = meta.color;
      right -= amountWidth;
      c.fillText(amount, right, baseline, amountWidth);
      right -= 2;
    }
    if (icon) {
      right -= iconSize;
      c.drawImage(icon, right, baseline - iconSize / 2, iconSize, iconSize);
      right -= compact ? 1 : 3;
    } else label(compact ? meta.name.slice(0, 1) : meta.name, meta.color, 60);
  }
  if (fresh) label('新学', '#176B50', 30);
  if (featured) label('代表作', '#914C09', 44);
  if (second) {
    const font = '500 17px ' + sans;
    const available = right - x;
    c.font = font;
    const w = Math.min(c.measureText(second).width, available * (artist ? 0.72 : 1));
    line(c, second, x, baseline, w + 1, font, ink);
    x += w + 8;
  }
  if (artist) {
    line(c, artist, x, baseline, right - x, '400 16px ' + sans, assets.artistInk);
  }
}

// SongbookStyle (atelier / nocturne / editorial / prism) can dispatch here
// using this signature. Keep layout budgets, PNG encoding and ZIP outside it.
export function drawSongbookPage(canvas: HTMLCanvasElement, options: SongbookOptions,
  pages: SongbookPage[], index: number, assets: Assets) {
  const { singer, format, songs, showNotice, mode, volume } = options;
  const { theme } = singer;
  const page = pages[index];
  const l = songbookLayouts[format];
  const { width, height } = l;
  const wide = format === '16:9';
  const margin = wide ? 48 : 38;
  const right = width - margin;
  const inner = right - margin;
  const gap = 26;
  const cellWidth = (inner - gap * (l.columns - 1)) / l.columns;
  if (canvas.width !== width * ratio) canvas.width = width * ratio;
  if (canvas.height !== height * ratio) canvas.height = height * ratio;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas unavailable');
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.fillStyle = theme.bgPage;
  c.fillRect(0, 0, width, height);
  const wash = (x: number, y: number, r: number, color: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color + '99');
    g.addColorStop(1, color + '00');
    c.fillStyle = g;
    c.fillRect(0, 0, width, height);
  };
  wash(width * 0.86, 20, 440, theme.causticColors[0]);
  wash(width * 0.54, -80, 360, theme.causticColors[1]);
  wash(margin, height, 390, theme.causticColors[2]);
  const rule = (x: number, y: number, w: number, color = '#22283A20') => {
    c.fillStyle = color;
    c.fillRect(x, y, w, 1);
  };
  const edition = singer.englishTag || (volume ? 'VOL. ' + pad(volume) : theme.seasonLabel);
  const progress = pad(index + 1) + ' / ' + pad(pages.length);
  if (index === 0) {
    const mid = l.cover / 2;
    const radius = wide ? 52 : 60;
    const cx = right - radius;
    const disc = c.createLinearGradient(cx - radius, 0, cx + radius, mid * 2);
    [theme.causticColors[0], '#FFFFFF', theme.causticColors[1], theme.causticColors[2], '#FFFFFF']
      .forEach((color, i) => disc.addColorStop(i / 4, color));
    c.fillStyle = disc;
    c.beginPath();
    c.arc(cx, mid, radius, 0, 2 * Math.PI);
    c.fill();
    const r = radius - 13;
    drawAvatar(c, singer, assets.avatar, cx - r, mid - r, r * 2);
    const titleWidth = inner - 2 * radius - 24;
    line(c, singer.name, margin, mid - 32, titleWidth, '600 46px ' + serif, ink);
    line(c, singer.bio, margin, mid + 12, titleWidth, '400 20px ' + serif, muted);
    const version = mode === 'length' ? '字数排布' : '风格分类';
    line(c, `${songs.length} 首  /  ${version}     ·     ${theme.seasonLabel}`, margin, mid + 45,
      titleWidth, '500 16px ' + sans, muted);
    if (showNotice) {
      const font = '400 16px ' + sans;
      const [first, second] = wrap(c, singer.announcement, inner, font);
      const top = l.cover + 13;
      line(c, first, margin, top, inner, font, ink);
      line(c, second, margin, top + 21, inner, font, ink);
      const entries: { text: string; color: string; icon?: HTMLImageElement }[] = [];
      if (options.showFeaturedTag && songs.some(s => s.isFeatured)) entries.push({ text: '代表作', color: '#914C09' });
      if (options.showNewTag && songs.some(s => s.isNew)) entries.push({ text: '新学', color: '#176B50' });
      for (const type of songBadges(songs)) {
        if (options.visibleBadges.has(type)) {
          entries.push({ text: BILI_BADGE_META[type].name, color: muted, icon: assets.icons.get(type) });
        }
      }
      c.font = '500 15px ' + sans;
      const widths = entries.map(e => c.measureText(e.text).width + (e.icon ? 21 : 0) + 16);
      const total = widths.reduce((sum, w) => sum + w, 0);
      const separate = total + c.measureText(options.legendNote).width > inner && !!options.legendNote;
      const legendY = page.top - (separate ? (wide ? 21 : 36) : (wide ? 15 : 22));
      const scale = Math.min(1, inner / Math.max(1, total), separate && wide ? 0.76 : 1);
      c.font = `500 ${15 * scale}px ${sans}`;
      let x = margin;
      entries.forEach(({ text, color, icon }, i) => {
        const end = Math.min(right, x + widths[i] * scale);
        if (icon && x + 18 * scale <= end) {
          c.drawImage(icon, x, legendY - 9 * scale, 18 * scale, 18 * scale);
          x += 21 * scale;
        }
        c.fillStyle = color;
        if (x < end) c.fillText(text, x, legendY, end - x);
        x = end;
      });
      if (options.legendNote) {
        c.fillStyle = muted;
        const start = separate ? margin : x;
        c.fillText(options.legendNote, start, separate ? page.top - (wide ? 7 : 14) : legendY, right - start);
      }
    }
  } else {
    const mid = page.top / 2;
    const nameWidth = Math.min(inner * 0.44, 410);
    const nameFont = '600 29px ' + serif;
    line(c, singer.name, margin, mid, nameWidth, nameFont, ink);
    const x = margin + Math.min(nameWidth, c.measureText(singer.name).width) + 22;
    line(c, edition, x, mid + 2, right - x - 140, '500 16px ' + sans, muted);
    c.textAlign = 'right';
    line(c, progress, right, mid, 130, '500 20px ' + numerals, muted);
    c.textAlign = 'left';
    rule(margin, page.top - 3, inner, theme.accentSoft);
    rule(margin, page.top - 3, Math.round(inner * (index + 1) / pages.length), theme.accent);
  }

  const bottom = height - l.footer;
  const count = page.sections.reduce((sum, s) => sum + s.rows.length, 0);
  const rowHeight = l.row + Math.min(12, Math.floor((bottom - page.top - page.used) / count));
  let y = page.top;
  for (const section of page.sections) {
    if (section.style !== null) {
      const title = section.style + (section.continued ? '（续）' : '');
      line(c, title, margin, y + l.heading / 2 + 2, inner, '600 22px ' + serif, mixHex(theme.accent, ink, 0.3));
      rule(margin, y + l.heading - 1, inner);
      y += l.heading;
    }
    for (const row of section.rows) {
      row.forEach((song, col) => {
        const x = margin + col * (cellWidth + gap);
        drawTrack(c, song, x, y, cellWidth, rowHeight, options, assets);
        if (y + rowHeight < bottom - 2) rule(x, y + rowHeight, cellWidth, '#22283A13');
      });
      y += rowHeight;
    }
  }
  rule(margin, bottom, inner, '#22283A30');
  const mid = bottom + l.footer / 2;
  line(c, 'DAYLIGHT RECORD · ' + singer.name, margin, mid - 13, inner - 260, '500 16px ' + sans, muted);
  line(c, `第 ${page.start}–${page.end} 首  /  共 ${songs.length} 首`,
    margin, mid + 14, inner - 260, '500 18px ' + sans, ink);
  // Integer device pixels per module with four quiet modules on each side.
  const countQr = assets.qr.getModuleCount();
  const unit = Math.max(1, Math.floor(160 / (countQr + 8))) / ratio;
  const size = (countQr + 8) * unit;
  c.textAlign = 'right';
  line(c, progress, right - size - 22, mid, 178, '500 26px ' + numerals, ink);
  const top = Math.round((mid - size / 2) * ratio) / ratio;
  c.fillStyle = '#FFFFFF';
  c.fillRect(right - size, top, size, size);
  c.fillStyle = ink;
  for (let r = 0; r < countQr; r++) {
    for (let col = 0; col < countQr; col++) {
      if (assets.qr.isDark(r, col)) c.fillRect(right - size + (col + 4) * unit, top + (r + 4) * unit, unit, unit);
    }
  }
}

export function songbookPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
  });
}
