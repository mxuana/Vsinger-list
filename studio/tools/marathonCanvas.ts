import qrcode from 'qrcode-generator';
import type { SingerProfile, SongItem } from '../../src/types';
import { drawRoundedRectPath, sanitizeFilename } from '../../shared/canvasUtils';
import { safeLoadFonts } from '../../shared/abort';
import { MiniZip } from '../../shared/miniZip';
import { drawAvatar, fitText, loadAvatarBitmap, mixHex } from '../../shared/tonightCard';

const POSTER_W = 1440;
const CHUNK_LIMIT = 100; // Keep each canvas well within safe GPU height limits (~5,000px max).
const SERIF = '"Noto Serif SC", "Songti SC", SimSun, serif';
const SANS = '"Noto Sans SC", "Inter", "Microsoft YaHei", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

export interface MarathonPosterChunk {
  filename: string;
  blob: Blob;
  width: number;
  height: number;
  startIndex: number;
  endIndex: number;
}

export interface MarathonPosterOptions {
  singer: SingerProfile;
  songs: readonly SongItem[];
  title?: string;
  subtitle?: string;
  url: string;
  volume?: number;
  signal?: AbortSignal;
}

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function drawQr(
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
  const px = total * unit;
  const offset = Math.floor((size - px) / 2);

  ctx.save();
  ctx.beginPath();
  drawRoundedRectPath(ctx, x, y, size, size, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(35, 40, 52, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = ink;
  const ox = Math.round(x + offset + quiet * unit);
  const oy = Math.round(y + offset + quiet * unit);
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(ox + c * unit, oy + r * unit, unit, unit);
      }
    }
  }
  ctx.restore();
}

async function waitFonts(singer: SingerProfile, songs: readonly SongItem[]) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const sample =
    singer.name +
    '连唱歌单预告' +
    songs
      .slice(0, 40)
      .map((s) => s.title + (s.artist ?? ''))
      .join('');
  const jobs = safeLoadFonts([
    '600 58px "Noto Serif SC"',
    '500 28px "Noto Sans SC"',
    '500 22px "IBM Plex Mono"',
  ], [sample, sample, '0123456789.-/']);
  await Promise.race([jobs, new Promise((resolve) => setTimeout(resolve, 1400))]);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 导出失败'))), 'image/png');
  });
}

export async function renderMarathonPosters(
  options: MarathonPosterOptions
): Promise<MarathonPosterChunk[]> {
  const { singer, songs, url, volume, signal } = options;
  if (songs.length === 0) {
    throw new Error('连唱歌单为空，无法生成预告长图');
  }

  const [avatar] = await Promise.all([
    loadAvatarBitmap(singer, signal),
    waitFonts(singer, songs),
  ]);
  try {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const chunks: Array<{ start: number; list: SongItem[] }> = [];
    for (let i = 0; i < songs.length; i += CHUNK_LIMIT) {
      chunks.push({ start: i, list: songs.slice(i, i + CHUNK_LIMIT) });
    }

    const { theme } = singer;
    const ink = '#1F2430';
    const muted = '#4F5769';
    const deepAccent = mixHex(theme.accent, '#141A29', 0.34);
    const artistInk = mixHex(theme.artistTint, ink, 0.32);
    const [washA, washB, washC] = theme.causticColors;

    const px = 72;
    const colGap = 52;
    const innerW = POSTER_W - px * 2;
    const colW = (innerW - colGap) / 2;
    const rowH = 82;
    const headerH = 264;
    const footerH = 196;

    const canvas = document.createElement('canvas');
    const results: MarathonPosterChunk[] = [];

    for (let pageIdx = 0; pageIdx < chunks.length; pageIdx++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const chunk = chunks[pageIdx];
      const rows = Math.ceil(chunk.list.length / 2);
      const height = headerH + rows * rowH + footerH;

      canvas.width = POSTER_W;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Paper base + airy watercolor washes
      ctx.fillStyle = theme.bgPage;
      ctx.fillRect(0, 0, POSTER_W, height);

      const wash = (cx: number, cy: number, r: number, color: string, alpha: number) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, rgba(color, alpha));
        g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, POSTER_W, height);
      };
      wash(POSTER_W * 0.9, 120, 560, washA, 0.44);
      wash(POSTER_W * 0.12, height - 180, 560, washC, 0.38);
      wash(POSTER_W * 0.52, height * 0.48, 520, washB, 0.16);

      // Header
      const qrSize = 152;
      const qrX = POSTER_W - px - qrSize;
      const qrY = 56;
      drawAvatar(ctx, singer, avatar, px, 64, 112);
      drawQr(ctx, url, qrX, qrY, qrSize, deepAccent);

      const titleX = px + 140;
      const titleMaxW = qrX - titleX - 32;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      const mainTitle = options.title?.trim() || `${singer.name} · ${songs.length} 首连唱预告`;
      const fittedTitle = fitText(ctx, mainTitle, titleMaxW, `600 50px ${SERIF}`, `600 38px ${SERIF}`);
      ctx.font = fittedTitle.font;
      ctx.fillStyle = ink;
      ctx.fillText(fittedTitle.text, titleX, 122);

      const partTag =
        chunks.length > 1
          ? `第 ${chunk.start + 1}–${chunk.start + chunk.list.length} 首（${pageIdx + 1} / ${chunks.length}）`
          : `共 ${songs.length} 首完整曲目顺序`;
      const subText = options.subtitle?.trim() || `${partTag}  ·  ${theme.seasonLabel}`;
      const fittedSub = fitText(ctx, subText, titleMaxW, `500 24px ${SANS}`, `500 20px ${SANS}`);
      ctx.font = fittedSub.font;
      ctx.fillStyle = deepAccent;
      ctx.fillText(fittedSub.text, titleX, 166);

      const volText = volume ? `VOL. ${String(volume).padStart(2, '0')}  ·  ` : '';
      ctx.font = `500 19px ${MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(`${volText}DAYLIGHT RECORD`, titleX, 204);

      ctx.fillStyle = rgba(ink, 0.14);
      ctx.fillRect(px, headerH - 22, innerW, 1.5);

      // Track list: left column top-to-bottom, then right column
      const leftCount = rows;
      chunk.list.forEach((song, localIdx) => {
        const col = localIdx < leftCount ? 0 : 1;
        const row = col === 0 ? localIdx : localIdx - leftCount;
        const x = px + col * (colW + colGap);
        const y = headerH + row * rowH;

        if (row > 0) {
          ctx.fillStyle = rgba(ink, 0.08);
          ctx.fillRect(x, y, colW, 1);
        }

        const seq = String(chunk.start + localIdx + 1).padStart(songs.length >= 100 ? 3 : 2, '0');
        const hasArtist = Boolean(song.artist?.trim());
        const titleY = hasArtist ? y + 36 : y + 49;

        ctx.textAlign = 'left';
        ctx.font = `500 21px ${MONO}`;
        ctx.fillStyle = rgba(theme.accent, 0.85);
        ctx.fillText(seq, x, titleY);

        const contentX = x + (songs.length >= 100 ? 58 : 48);
        const contentW = colW - (songs.length >= 100 ? 60 : 50);

        const fittedSong = fitText(ctx, song.title, contentW, `500 27px ${SANS}`, `500 22px ${SANS}`);
        ctx.font = fittedSong.font;
        ctx.fillStyle = ink;
        ctx.fillText(fittedSong.text, contentX, titleY);

        if (hasArtist) {
          const fittedArtist = fitText(
            ctx,
            song.artist!.trim(),
            contentW,
            `400 20px ${SANS}`,
            `400 17px ${SANS}`
          );
          ctx.font = fittedArtist.font;
          ctx.fillStyle = artistInk;
          ctx.fillText(fittedArtist.text, contentX, y + 66);
        }
      });

      // Footer
      const footerY = height - footerH + 34;
      ctx.fillStyle = rgba(ink, 0.14);
      ctx.fillRect(px, footerY, innerW, 1.5);

      let host = url;
      try {
        host = new URL(url).host;
      } catch {
        // Keep fallback.
      }
      ctx.textAlign = 'left';
      ctx.font = `600 26px ${SERIF}`;
      ctx.fillStyle = ink;
      ctx.fillText(`${singer.name} · 直播连唱歌单`, px, footerY + 62);

      ctx.font = `400 20px ${SANS}`;
      ctx.fillStyle = muted;
      ctx.fillText(`扫码打开线上实时歌单：${host}`, px, footerY + 102);

      ctx.textAlign = 'right';
      ctx.font = `500 24px ${MONO}`;
      ctx.fillStyle = deepAccent;
      ctx.fillText(
        `${String(chunk.start + 1).padStart(2, '0')}–${String(chunk.start + chunk.list.length).padStart(2, '0')} / ${songs.length}`,
        POSTER_W - px,
        footerY + 84
      );

      const blob = await canvasToBlob(canvas);
      const suffix = chunks.length > 1 ? `_${String(pageIdx + 1).padStart(2, '0')}of${String(chunks.length).padStart(2, '0')}` : '';
      results.push({
        filename: sanitizeFilename(`${singer.name}_连唱预告${suffix}.png`),
        blob,
        width: POSTER_W,
        height,
        startIndex: chunk.start + 1,
        endIndex: chunk.start + chunk.list.length,
      });
    }
    return results;
  } finally {
    avatar?.close();
  }
}

export async function packMarathonPostersZip(chunks: readonly MarathonPosterChunk[]): Promise<Blob> {
  const zip = new MiniZip();
  for (const chunk of chunks) {
    await zip.add(sanitizeFilename(chunk.filename), chunk.blob);
  }
  return zip.finish();
}
