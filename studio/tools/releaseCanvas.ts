import qrcode from 'qrcode-generator';
import type { BiliBadgeType, SingerProfile, SongItem } from '../../src/types';
import { drawRoundedRectPath, sanitizeFilename } from '../../shared/canvasUtils';
import { safeLoadFonts } from '../../shared/abort';
import { MiniZip } from '../../shared/miniZip';
import {
  drawSongbookPage,
  loadSongbookAssets,
  songbookPng,
  type SongbookOptions,
} from '../../shared/songbookCanvas';
import { paginateSongbook } from '../../shared/songbookPagination';
import { formatSongCommand } from '../../shared/songs';
import { ALL_BADGE_TYPES } from '../../shared/badges';
import { drawAvatar, fitText, loadAvatarBitmap, mixHex } from '../../shared/tonightCard';

const LOGICAL_W = 900;
const LOGICAL_H = 1200;
const DPR = 2;

const SERIF = '"Noto Serif SC", "Songti SC", SimSun, serif';
const SANS = '"Noto Sans SC", "Inter", "Microsoft YaHei", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

export interface ReleaseCoverOptions {
  singer: SingerProfile;
  songs: SongItem[];
  url: string;
  volume?: number;
  dateLabel?: string;
  headline?: string;
  signal?: AbortSignal;
}

export interface ReleaseZipOptions extends ReleaseCoverOptions {
  copy: string;
  onProgress?: (step: string, current: number, total: number) => void;
}

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawCrispQrBox(
  ctx: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
  ink: string
) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const total = count + quiet * 2;
  const unit = Math.max(2, Math.floor(size / total));
  const drawn = total * unit;
  const pad = Math.floor((size - drawn) / 2);

  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, x, y, size, size, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(24, 30, 44, 0.1)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, x + 0.5, y + 0.5, size - 1, size - 1, 15.5);
  ctx.strokeStyle = 'rgba(35, 40, 52, 0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = ink;
  const ox = Math.round(x + pad + quiet * unit);
  const oy = Math.round(y + pad + quiet * unit);
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(ox + c * unit, oy + r * unit, unit, unit);
      }
    }
  }
  ctx.restore();
}

async function waitCoverFonts(singer: SingerProfile, songs: SongItem[]) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const sample =
    singer.name +
    '新歌到货首新曲入册' +
    songs
      .slice(0, 10)
      .map((s) => s.title + (s.artist ?? ''))
      .join('');
  const jobs = safeLoadFonts([
    '600 64px "Noto Serif SC"',
    '500 26px "Noto Sans SC"',
    '500 24px "IBM Plex Mono"',
  ], [sample, sample, '0123456789.-/']);
  await Promise.race([jobs, new Promise((resolve) => setTimeout(resolve, 1500))]);
}

export async function renderReleaseCover(options: ReleaseCoverOptions): Promise<{
  blob: Blob;
  width: number;
  height: number;
}> {
  const { singer, songs, url, volume, signal } = options;
  const { theme } = singer;
  const dateText =
    options.dateLabel ||
    new Date().toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

  const [avatar] = await Promise.all([
    loadAvatarBitmap(singer, signal),
    waitCoverFonts(singer, songs),
  ]);
  try {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const canvas = document.createElement('canvas');
    canvas.width = LOGICAL_W * DPR;
    canvas.height = LOGICAL_H * DPR;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const ink = '#1F2430';
    const muted = '#4F5769';
    const deepAccent = mixHex(theme.accent, '#151B2B', 0.34);
    const [washA, washB, washC] = theme.causticColors;

    // Base editorial paper
    ctx.fillStyle = theme.bgPage;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const wash = (cx: number, cy: number, r: number, color: string, alpha: number) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(color, alpha));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    };
    wash(LOGICAL_W * 0.88, 90, 440, washA, 0.52);
    wash(LOGICAL_W * 0.14, 1080, 460, washC, 0.44);
    wash(LOGICAL_W * 0.52, 460, 380, washB, 0.25);

    const px = 64;
    const innerW = LOGICAL_W - px * 2;

    // Top editorial frame line
    ctx.fillStyle = rgba(theme.accent, 0.28);
    ctx.fillRect(px, 52, innerW, 1.5);

    // Header metadata row (volume + date)
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `500 18px ${MONO}`;
    ctx.fillStyle = muted;
    const volText = volume ? `VOL. ${String(volume).padStart(2, '0')}` : 'DAYLIGHT RECORD';
    ctx.fillText(`${volText}  ·  ${theme.seasonLabel}`, px, 86);

    ctx.textAlign = 'right';
    ctx.fillText(dateText, LOGICAL_W - px, 86);

    // Main headline + singer portrait medallion
    const avatarSize = 112;
    drawAvatar(ctx, singer, avatar, LOGICAL_W - px - avatarSize, 126, avatarSize);

    const titleMaxW = innerW - avatarSize - 32;
    ctx.textAlign = 'left';
    const headline = options.headline?.trim() || '新歌到货';
    const fittedTitle = fitText(ctx, headline, titleMaxW, `600 74px ${SERIF}`, `600 56px ${SERIF}`);
    ctx.font = fittedTitle.font;
    ctx.fillStyle = ink;
    ctx.fillText(fittedTitle.text, px, 198);

    const subLine = `${singer.name} · 歌单新增 ${songs.length} 首曲目`;
    const fittedSub = fitText(ctx, subLine, titleMaxW, `500 24px ${SANS}`, `500 20px ${SANS}`);
    ctx.font = fittedSub.font;
    ctx.fillStyle = deepAccent;
    ctx.fillText(fittedSub.text, px, 246);

    // Divider rule
    ctx.fillStyle = rgba(ink, 0.12);
    ctx.fillRect(px, 286, innerW, 1);

    // Featured picks showcase card (up to 8 songs)
    const picks = songs.slice(0, 8);
    const listTop = 326;
    const rowH = 74;

    ctx.font = `600 20px ${SERIF}`;
    ctx.fillStyle = muted;
    ctx.fillText(
      songs.length > picks.length ? `精选曲目抢先看（共 ${songs.length} 首）` : `本次上新曲目（${songs.length} 首）`,
      px,
      listTop
    );

    const startY = listTop + 26;
    picks.forEach((song, idx) => {
      const y = startY + idx * rowH;
      const midY = y + rowH / 2 + 6;

      if (idx > 0) {
        ctx.fillStyle = rgba(ink, 0.08);
        ctx.fillRect(px, y, innerW, 1);
      }

      ctx.textAlign = 'left';
      ctx.font = `500 20px ${MONO}`;
      ctx.fillStyle = rgba(theme.accent, 0.84);
      ctx.fillText(String(idx + 1).padStart(2, '0'), px, midY);

      let artistW = 0;
      if (song.artist?.trim()) {
        const fittedArtist = fitText(
          ctx,
          song.artist.trim(),
          innerW * 0.34,
          `400 22px ${SANS}`,
          `400 18px ${SANS}`
        );
        ctx.font = fittedArtist.font;
        artistW = ctx.measureText(fittedArtist.text).width + 24;
        ctx.fillStyle = mixHex(theme.artistTint, ink, 0.34);
        ctx.textAlign = 'right';
        ctx.fillText(fittedArtist.text, LOGICAL_W - px, midY);
      }

      const fittedSong = fitText(
        ctx,
        song.title,
        innerW - 56 - artistW,
        `500 28px ${SANS}`,
        `500 23px ${SANS}`
      );
      ctx.font = fittedSong.font;
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.fillText(fittedSong.text, px + 52, midY);
    });

    if (songs.length > picks.length) {
      const moreY = startY + picks.length * rowH + 22;
      ctx.textAlign = 'left';
      ctx.font = `500 20px ${SANS}`;
      ctx.fillStyle = muted;
      ctx.fillText(`完整 ${songs.length} 首新歌清单见后续分页歌单`, px, moreY);
    }

    // Footer with crisp QR and domain
    const footerTop = LOGICAL_H - 210;
    ctx.fillStyle = rgba(ink, 0.14);
    ctx.fillRect(px, footerTop, innerW, 1);

    const qrSize = 148;
    const qrX = LOGICAL_W - px - qrSize;
    const qrY = footerTop + 26;
    drawCrispQrBox(ctx, url, qrX, qrY, qrSize, deepAccent);

    const footTextW = innerW - qrSize - 28;
    ctx.textAlign = 'left';
    const fittedName = fitText(ctx, `${singer.name} · 专属点歌册`, footTextW, `600 30px ${SERIF}`);
    ctx.font = fittedName.font;
    ctx.fillStyle = ink;
    ctx.fillText(fittedName.text, px, footerTop + 78);

    let hostText = url;
    try {
      hostText = new URL(url).host;
    } catch {
      // Keep raw url fallback.
    }
    const fittedHost = fitText(ctx, hostText, footTextW, `500 21px ${MONO}`);
    ctx.font = fittedHost.font;
    ctx.fillStyle = deepAccent;
    ctx.fillText(fittedHost.text, px, footerTop + 118);

    const cmdSample = formatSongCommand(singer.copyPrefix, { title: '歌名', artist: '原唱' });
    const fittedCmd = fitText(ctx, `扫码直达完整歌单 · 直播间发送「${cmdSample}」`, footTextW, `400 18px ${SANS}`);
    ctx.font = fittedCmd.font;
    ctx.fillStyle = muted;
    ctx.fillText(fittedCmd.text, px, footerTop + 154);

    const blob = await songbookPng(canvas);
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    avatar?.close();
  }
}

export function buildReleaseCopy(
  singer: SingerProfile,
  songs: readonly SongItem[],
  url: string
): string {
  const preview = songs
    .slice(0, 12)
    .map((s, idx) => `${String(idx + 1).padStart(2, '0')}. ${s.title}${s.artist ? ` - ${s.artist}` : ''}`)
    .join('\n');
  const more = songs.length > 12 ? `\n……等共 ${songs.length} 首新曲目` : '';
  const command = formatSongCommand(singer.copyPrefix, songs[0] ?? { title: '歌名' });

  return [
    `${singer.name} 歌单上新啦！本次共新增 ${songs.length} 首曲目：`,
    '',
    preview + more,
    '',
    `完整歌单：${url}`,
    `直播间发送「${command}」即可点播，欢迎来听歌。`,
  ].join('\n');
}

export async function exportReleaseZip(options: ReleaseZipOptions): Promise<Blob> {
  const { singer, songs, url, volume, copy, onProgress, signal } = options;
  if (songs.length === 0) {
    throw new Error('请至少勾选一首新歌');
  }

  const songbookOptions: SongbookOptions = {
    singer,
    songs: [...songs],
    format: '3:4',
    mode: 'style',
    showNotice: false,
    visibleBadges: new Set<BiliBadgeType>(singer.hideGiftIconsByDefault ? [] : ALL_BADGE_TYPES),
    showArtist: true,
    showNewTag: true,
    showFeaturedTag: true,
    legendNote: '', // Required by SongbookOptions. No extra legend for release pages.
    volume,
  };

  const pages = paginateSongbook(songbookOptions.songs, songbookOptions);
  const totalSteps = 1 + pages.length + 1;

  onProgress?.('正在绘制「新歌到货」封面…', 0, totalSteps);
  const cover = await renderReleaseCover({
    singer,
    songs: songbookOptions.songs,
    url,
    volume,
    dateLabel: options.dateLabel,
    headline: options.headline,
    signal,
  });
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const zip = new MiniZip();
  await zip.add('00-新歌到货.png', cover.blob);
  onProgress?.('正在载入分页歌单素材…', 1, totalSteps);

  let assets: Awaited<ReturnType<typeof loadSongbookAssets>> | undefined;
  const assetController = new AbortController();
  const forwardAbort = () => assetController.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });
  try {
    assets = await loadSongbookAssets(
      { ...singer, songs: songbookOptions.songs },
      url,
      assetController.signal
    );
    const canvas = document.createElement('canvas');
    for (let i = 0; i < pages.length; i++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      onProgress?.(`正在绘制第 ${i + 1} / ${pages.length} 页新歌单…`, 1 + i, totalSteps);
      drawSongbookPage(canvas, songbookOptions, pages, i, assets);
      const png = await songbookPng(canvas);
      await zip.add(sanitizeFilename(`${String(i + 1).padStart(2, '0')}-新歌单.png`), png);
    }
  } finally {
    assets?.avatar?.close();
    signal?.removeEventListener('abort', forwardAbort);
  }

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  onProgress?.('正在写入动态文案并打包 ZIP…', 1 + pages.length, totalSteps);
  await zip.add('动态文案.txt', new Blob([copy], { type: 'text/plain;charset=utf-8' }));
  onProgress?.('打包完成', totalSteps, totalSteps);
  return zip.finish();
}
