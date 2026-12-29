import { throwIfSignalAborted, safeLoadFonts, createTimeoutSignal } from './abort';
import { drawRoundedRectPath, avatarProxyUrl } from './canvasUtils';
import qrcode from 'qrcode-generator';
import type { SingerProfile } from '../src/types';

export interface TonightTrack {
  title: string;
  artist?: string;
}

export interface TonightCardOptions {
  singer: Pick<SingerProfile, 'id' | 'name' | 'avatar' | 'avatarFallbackText' | 'theme'>;
  tracks: TonightTrack[];
  title: string;
  subtitle: string;
  url: string;
  volume?: number;
  signal?: AbortSignal;
}

const W = 960;
const RADIUS = 36;
const PX = 44;
const HEADER_BOTTOM = 194;
const ROW_H_DOUBLE = 80;
const ROW_H_SINGLE = 70;
const BOTTOM_PAD = 24;

const FONT_SERIF = '"Noto Serif SC", "Songti SC", Georgia, serif';
const FONT_KAI = '"LXGW WenKai TC", "Noto Serif SC", "Kaiti SC", serif';
const FONT_SANS = '"Noto Sans SC", "Inter", system-ui, sans-serif';
const FONT_EDITORIAL = '"Bodoni Moda", Georgia, serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, monospace';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export async function loadAvatarBitmap(
  singer: TonightCardOptions['singer'],
  signal?: AbortSignal
): Promise<ImageBitmap | null> {
  const src = singer.avatar?.trim();
  if (!src || signal?.aborted) return null;
  const timeout = createTimeoutSignal(5000, signal);
  try {
    const target =
      /^\/avatars\/[\w.-]+$/.test(src) && !src.includes('..')
        ? src
        : /^https:\/\//i.test(src)
          ? avatarProxyUrl(singer.id, src)
          : '';
    if (!target) return null;
    const res = await fetch(target, { signal: timeout.signal });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  } finally {
    timeout.cleanup();
  }
}

export async function drawCardAvatar(
  ctx: CanvasRenderingContext2D, singer: TonightCardOptions['singer'],
  x: number, y: number, size: number, signal: AbortSignal | undefined, fonts: Promise<void>
) {
  const avatarBitmap = await loadAvatarBitmap(singer, signal);
  try {
    await fonts;
    throwIfSignalAborted(signal);
    drawAvatar(ctx, singer, avatarBitmap, x, y, size);
  } finally {
    avatarBitmap?.close();
  }
}

async function waitForCardFonts(title: string, subtitle: string, tracks: TonightTrack[]) {
  const trackText = tracks.map((t) => `${t.title}${t.artist ?? ''}`).join('');
  const kaiText = `${subtitle}${tracks.map((t) => t.artist ?? '').join('')}`;
  const fonts = safeLoadFonts([
    `600 44px "Noto Serif SC"`,
    `500 30px "Noto Sans SC"`,
    `400 22px "LXGW WenKai TC"`,
    `italic 400 20px "Bodoni Moda"`,
    `500 20px "IBM Plex Mono"`,
  ], [title, trackText || '歌单', kaiText || '精选', "Tonight's Picks VOL.0123456789", '0123456789']);
  await Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1400))]);
}

export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
  minFont?: string
): { text: string; font: string } {
  ctx.font = font;
  if (ctx.measureText(text).width <= maxWidth) return { text, font };
  if (minFont) {
    ctx.font = minFont;
    if (ctx.measureText(text).width <= maxWidth) return { text, font: minFont };
  }
  const activeFont = minFont || font;
  ctx.font = activeFont;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = chars.slice(0, mid).join('') + '…';
    if (ctx.measureText(candidate).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return { text: chars.slice(0, Math.max(1, low)).join('') + '…', font: activeFont };
}

function drawCrispQr(
  ctx: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  boxSize: number,
  inkColor: string
) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const totalModules = count + quiet * 2;
  const unit = Math.max(1, Math.floor(boxSize / totalModules));
  const qrPixels = totalModules * unit;
  const offset = Math.floor((boxSize - qrPixels) / 2);

  // Pure white rounded substrate with subtle hairline border
  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, x, y, boxSize, boxSize, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(28, 34, 48, 0.08)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, x + 0.5, y + 0.5, boxSize - 1, boxSize - 1, 15.5);
  ctx.strokeStyle = 'rgba(35, 40, 52, 0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Integer-aligned dark modules (zero subpixel blur)
  ctx.fillStyle = inkColor;
  const originX = Math.round(x + offset + quiet * unit);
  const originY = Math.round(y + offset + quiet * unit);
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(originX + c * unit, originY + r * unit, unit, unit);
      }
    }
  }
  ctx.restore();
}

export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  singer: TonightCardOptions['singer'],
  bitmap: ImageBitmap | null,
  x: number,
  y: number,
  size: number
) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(28, 34, 48, 0.12)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (bitmap) {
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) * 0.28;
    ctx.drawImage(bitmap, sx, sy, side, side, x, y, size, size);
  } else {
    ctx.fillStyle = singer.theme.accent;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${Math.round(size * 0.45)}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(singer.avatarFallbackText || singer.name.slice(0, 1), cx, cy + 2);
  }
  ctx.restore();
}

/**
 * Render a compact, museum-grade rounded PNG pocket album card (960 × 720 for 12 tracks).
 * Strictly strips all gift/badge clutter and draws real open-source fonts + true transparent rounded corners.
 */
export async function renderTonightCard(options: TonightCardOptions): Promise<{
  canvas: HTMLCanvasElement;
  blob: Blob;
  width: number;
  height: number;
}> {
  const { singer, title, subtitle, url, volume, signal } = options;
  const tracks = options.tracks.slice(0, 12);
  const singleCol = tracks.length <= 4;
  const rows = singleCol ? Math.max(1, tracks.length) : Math.ceil(tracks.length / 2);
  const rowH = singleCol ? ROW_H_SINGLE : ROW_H_DOUBLE;
  const height = HEADER_BOTTOM + 22 + rows * rowH + BOTTOM_PAD;

  throwIfSignalAborted(signal);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const inkPrimary = '#1F2430';
  const inkMuted = '#5B6273';
  const qrInk = mixHex(singer.theme.accent, '#121726', 0.56);
  const [washA, washB, washC] = singer.theme.causticColors;

  // Clip entire card to true transparent rounded corners (Alpha = 0 outside radius)
  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, 0, 0, W, height, RADIUS);
  ctx.clip();

  // Warm paper base
  ctx.fillStyle = singer.theme.bgPage;
  ctx.fillRect(0, 0, W, height);

  // Subtle restrained watercolor washes (clean paper center, airy corners)
  const drawWash = (cx: number, cy: number, radius: number, color: string, alpha: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, rgba(color, alpha));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, height);
  };
  drawWash(W * 0.1, height * 0.08, 380, washA, 0.34);
  drawWash(W * 0.92, height * 0.92, 420, washC, 0.28);
  drawWash(W * 0.56, height * 0.04, 300, washB, 0.18);

  // ===== HEADER: Avatar + Typography + Integrated Crisp QR =====
  const qrSize = 148;
  const qrX = W - PX - qrSize;
  const qrY = 26;
  await drawCardAvatar(ctx, singer, PX, 48, 86, signal, waitForCardFonts(title, subtitle, tracks));

  const textX = PX + 106;
  const textMaxW = qrX - textX - 24;

  // Italic editorial label + edition
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `italic 500 20px ${FONT_EDITORIAL}`;
  ctx.fillStyle = rgba(singer.theme.accent, 0.88);
  const volText = volume ? `  ·  VOL. ${String(volume).padStart(2, '0')}` : '';
  ctx.fillText(`Tonight's Picks${volText}`, textX, 62);

  // Main serif display title
  const fittedTitle = fitText(
    ctx,
    title,
    textMaxW,
    `600 44px ${FONT_SERIF}`,
    `600 34px ${FONT_SERIF}`
  );
  ctx.font = fittedTitle.font;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(fittedTitle.text, textX, 112);

  // Literary subtitle (Kai + Sans)
  const fittedSub = fitText(
    ctx,
    subtitle,
    textMaxW,
    `400 22px ${FONT_KAI}`,
    `400 19px ${FONT_KAI}`
  );
  ctx.font = fittedSub.font;
  ctx.fillStyle = inkMuted;
  ctx.fillText(fittedSub.text, textX, 148);

  // Crisp integer-module QR in header (eliminating bloated footer)
  drawCrispQr(ctx, url, qrX, qrY, qrSize, qrInk);

  // Subtle horizontal editorial rule
  ctx.beginPath();
  ctx.moveTo(PX, HEADER_BOTTOM);
  ctx.lineTo(W - PX, HEADER_BOTTOM);
  ctx.strokeStyle = 'rgba(35, 40, 52, 0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // ===== TRACKLIST: Pure Title + Artist (ZERO Gift / Badge Clutter) =====
  const listTop = HEADER_BOTTOM + 22;

  if (singleCol) {
    const colW = W - PX * 2;
    tracks.forEach((track, i) => {
      const rowY = listTop + i * rowH;
      const midY = rowY + rowH / 2 + 8;

      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(PX, rowY);
        ctx.lineTo(W - PX, rowY);
        ctx.strokeStyle = 'rgba(35, 40, 52, 0.065)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Track number
      ctx.font = `500 20px ${FONT_MONO}`;
      ctx.fillStyle = rgba(singer.theme.accent, 0.72);
      ctx.textAlign = 'left';
      ctx.fillText(String(i + 1).padStart(2, '0'), PX, midY);

      // Artist right-aligned
      let artistW = 0;
      if (track.artist) {
        const fittedArtist = fitText(
          ctx,
          track.artist,
          colW * 0.36,
          `400 23px ${FONT_KAI}`,
          `400 20px ${FONT_KAI}`
        );
        ctx.font = fittedArtist.font;
        artistW = ctx.measureText(fittedArtist.text).width + 20;
        ctx.fillStyle = singer.theme.artistTint;
        ctx.textAlign = 'right';
        ctx.fillText(fittedArtist.text, W - PX, midY);
      }

      // Song title
      const fittedSong = fitText(
        ctx,
        track.title,
        colW - 46 - artistW,
        `500 30px ${FONT_SANS}`,
        `500 26px ${FONT_SANS}`
      );
      ctx.font = fittedSong.font;
      ctx.fillStyle = inkPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(fittedSong.text, PX + 46, midY);
    });
  } else {
    const colGap = 36;
    const colW = (W - PX * 2 - colGap) / 2;
    const leftCount = rows; // Read top-to-bottom on left (01-06), then right (07-12)

    tracks.forEach((track, i) => {
      const col = i < leftCount ? 0 : 1;
      const row = col === 0 ? i : i - leftCount;
      const colX = PX + col * (colW + colGap);
      const rowY = listTop + row * rowH;

      if (row > 0) {
        ctx.beginPath();
        ctx.moveTo(colX, rowY);
        ctx.lineTo(colX + colW, rowY);
        ctx.strokeStyle = 'rgba(35, 40, 52, 0.065)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const numStr = String(i + 1).padStart(2, '0');
      const hasArtist = Boolean(track.artist?.trim());
      const titleY = hasArtist ? rowY + 34 : rowY + 48;

      // Monospace index 01-12
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `500 20px ${FONT_MONO}`;
      ctx.fillStyle = rgba(singer.theme.accent, 0.7);
      ctx.fillText(numStr, colX, titleY);

      // Song title (clean, bold sans)
      const contentX = colX + 42;
      const contentW = colW - 44;
      const fittedSong = fitText(
        ctx,
        track.title,
        contentW,
        `500 29px ${FONT_SANS}`,
        `500 25px ${FONT_SANS}`
      );
      ctx.font = fittedSong.font;
      ctx.fillStyle = inkPrimary;
      ctx.fillText(fittedSong.text, contentX, titleY);

      // Artist (literary kai/sans, single crisp line)
      if (hasArtist) {
        const fittedArtist = fitText(
          ctx,
          track.artist!.trim(),
          contentW,
          `400 21px ${FONT_KAI}`,
          `400 18px ${FONT_KAI}`
        );
        ctx.font = fittedArtist.font;
        ctx.fillStyle = singer.theme.artistTint;
        ctx.fillText(fittedArtist.text, contentX, rowY + 64);
      }
    });
  }

  // Crisp inner hairline border so rounded card reads cleanly even on pure white chat backgrounds
  ctx.beginPath();
  drawRoundedRectPath(ctx, 1, 1, W - 2, height - 2, RADIUS - 1);
  ctx.strokeStyle = rgba(singer.theme.accent, 0.16);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas toBlob failed'))), 'image/png');
  });

  return { canvas, blob, width: W, height };
}
