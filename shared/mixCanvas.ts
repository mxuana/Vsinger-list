import qrcode from 'qrcode-generator';
import type { SingerProfile, SongItem } from '../src/types';
import { drawAvatar, fitText, loadAvatarBitmap, mixHex } from './tonightCard';
import { buildMixQrUrl } from './mixLink';

const FONT_SERIF = '"Noto Serif SC", "Songti SC", Georgia, serif';
const FONT_KAI = '"LXGW WenKai TC", "Noto Serif SC", "Kaiti SC", serif';
const FONT_SANS = '"Noto Sans SC", "Inter", system-ui, sans-serif';
const FONT_EDITORIAL = '"Bodoni Moda", Georgia, serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, monospace';

type CardSinger = Pick<SingerProfile, 'id' | 'name' | 'avatar' | 'avatarFallbackText' | 'theme'>;

export interface MixtapeCardOptions {
  singer: CardSinger;
  songs: readonly SongItem[];
  note: string;
  baseUrl: string;
  volume?: number;
  signal?: AbortSignal;
}

export interface MixtapeCardResult {
  canvas: HTMLCanvasElement;
  blob: Blob;
  width: number;
  height: number;
  qrUrl: string;
  qrNoteOmitted: boolean;
}

export interface MatchCardOptions {
  singer: CardSinger;
  exactSongs: readonly SongItem[];
  possibleCount: number;
  inputCount: number;
  url: string;
  volume?: number;
  signal?: AbortSignal;
}

export interface MatchCardResult {
  canvas: HTMLCanvasElement;
  blob: Blob;
  width: number;
  height: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [98, 127, 206];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

async function waitForFonts(sampleText: string) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const jobs = [
    document.fonts.load(`600 58px "Noto Serif SC"`, sampleText || '私藏磁带声场契合'),
    document.fonts.load(`500 32px "Noto Sans SC"`, sampleText || '歌单曲目'),
    document.fonts.load(`400 28px "LXGW WenKai TC"`, sampleText || '手写寄语'),
    document.fonts.load(`500 24px "IBM Plex Mono"`, '0123456789%/.VOLSIDEA'),
    document.fonts.load(`italic 500 26px "Bodoni Moda"`, 'DAYLIGHT VOL.0123456789%'),
  ].map((p) => p.catch(() => []));
  await Promise.race([Promise.all(jobs), new Promise((resolve) => setTimeout(resolve, 1400))]);
}

function drawWatercolorBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  singer: CardSinger
) {
  ctx.fillStyle = singer.theme.bgPage;
  ctx.fillRect(0, 0, w, h);

  const [washA, washB, washC] = singer.theme.causticColors;
  const drawWash = (cx: number, cy: number, radius: number, color: string, alpha: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, rgba(color, alpha));
    grad.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  };
  drawWash(w * 0.12, h * 0.08, w * 0.56, washA, 0.36);
  drawWash(w * 0.88, h * 0.86, w * 0.58, washC, 0.32);
  drawWash(w * 0.72, h * 0.24, w * 0.44, washB, 0.2);
}

function drawHighContrastQr(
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
  const unit = Math.max(2, Math.floor(boxSize / totalModules));
  const qrPixels = totalModules * unit;
  const offset = Math.floor((boxSize - qrPixels) / 2);

  // Clean pure-white card substrate with subtle offset shadow
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, boxSize, boxSize, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(28, 34, 48, 0.09)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, boxSize - 1, boxSize - 1, 19.5);
  ctx.strokeStyle = 'rgba(35, 40, 52, 0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim());
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
        current = '';
        break;
      }
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawCassetteShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  singer: CardSinger,
  trackCount: number,
  volLabel: string
) {
  const ink = '#1F2430';
  const accent = singer.theme.accent;
  const deepAccent = mixHex(accent, '#141926', 0.42);
  const softPaper = mixHex(singer.theme.bgPage, '#FFFFFF', 0.65);

  ctx.save();
  // Outer cassette shell with refined depth shadow
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 30);
  ctx.fillStyle = softPaper;
  ctx.shadowColor = 'rgba(26, 32, 46, 0.1)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 29);
  ctx.strokeStyle = rgba(accent, 0.24);
  ctx.lineWidth = 2;
  ctx.stroke();

  // Four precision corner screws
  const screwPad = 24;
  const screwCoords = [
    [x + screwPad, y + screwPad],
    [x + w - screwPad, y + screwPad],
    [x + screwPad, y + h - screwPad],
    [x + w - screwPad, y + h - screwPad],
  ];
  for (const [sx, sy] of screwCoords) {
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fillStyle = rgba(ink, 0.08);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx - 4, sy - 4);
    ctx.lineTo(sx + 4, sy + 4);
    ctx.strokeStyle = rgba(ink, 0.26);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Inner printed label face
  const lx = x + 46;
  const ly = y + 32;
  const lw = w - 92;
  const lh = h - 98;
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, lh, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = rgba(ink, 0.08);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top color ribbon inside label
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lx, ly, lw, lh, 18);
  ctx.clip();
  ctx.fillStyle = rgba(accent, 0.14);
  ctx.fillRect(lx, ly, lw, 68);
  ctx.fillStyle = accent;
  ctx.fillRect(lx, ly + 66, lw, 4);
  ctx.restore();

  // Label top metadata
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `600 22px ${FONT_MONO}`;
  ctx.fillStyle = deepAccent;
  ctx.fillText(`SIDE A  ·  ${String(trackCount).padStart(2, '0')} TRACKS`, lx + 28, ly + 35);

  ctx.textAlign = 'right';
  ctx.font = `italic 500 22px ${FONT_EDITORIAL}`;
  ctx.fillStyle = deepAccent;
  ctx.fillText(volLabel, lx + lw - 28, ly + 35);

  // Center magnetic tape window
  const winW = lw * 0.64;
  const winH = 114;
  const winX = lx + (lw - winW) / 2;
  const winY = ly + 92;

  ctx.beginPath();
  ctx.roundRect(winX, winY, winW, winH, 57);
  ctx.fillStyle = mixHex(accent, '#1B202E', 0.72);
  ctx.fill();

  // Inner clear window slit between reels
  const slitW = winW * 0.34;
  const slitH = 54;
  const slitX = winX + (winW - slitW) / 2;
  const slitY = winY + (winH - slitH) / 2;
  ctx.beginPath();
  ctx.roundRect(slitX, slitY, slitW, slitH, 10);
  ctx.fillStyle = rgba('#FFFFFF', 0.16);
  ctx.fill();

  // Tape supply roll arcs visible inside slit
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(slitX, slitY, slitW, slitH, 10);
  ctx.clip();
  ctx.fillStyle = rgba('#0F131C', 0.55);
  ctx.beginPath();
  ctx.arc(winX + 94, winY + winH / 2, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(winX + winW - 94, winY + winH / 2, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Twin precision reels
  const reelY = winY + winH / 2;
  const leftReelX = winX + 94;
  const rightReelX = winX + winW - 94;
  const drawReel = (cx: number, cy: number, angleOffset: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fillStyle = '#F7F5F1';
    ctx.fill();
    ctx.strokeStyle = rgba(ink, 0.25);
    ctx.lineWidth = 2;
    ctx.stroke();

    // Six spokes
    ctx.strokeStyle = mixHex(accent, '#1B202E', 0.6);
    ctx.lineWidth = 5;
    for (let s = 0; s < 6; s++) {
      const a = angleOffset + (s * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
      ctx.lineTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = mixHex(accent, '#1B202E', 0.65);
    ctx.fill();
  };
  drawReel(leftReelX, reelY, 0.2);
  drawReel(rightReelX, reelY, 0.72);

  // Subtle decorative horizontal ruled lines on sides of window
  ctx.strokeStyle = rgba(accent, 0.22);
  ctx.lineWidth = 1.5;
  for (let row = 0; row < 3; row++) {
    const ry = winY + 32 + row * 25;
    ctx.beginPath();
    ctx.moveTo(lx + 24, ry);
    ctx.lineTo(winX - 24, ry);
    ctx.moveTo(winX + winW + 24, ry);
    ctx.lineTo(lx + lw - 24, ry);
    ctx.stroke();
  }

  // Bottom trapezoid tape head bay
  const bayTopW = w * 0.44;
  const bayBotW = w * 0.52;
  const bayH = 44;
  const bayY = y + h - bayH;
  ctx.beginPath();
  ctx.moveTo(x + (w - bayBotW) / 2, y + h);
  ctx.lineTo(x + (w - bayTopW) / 2, bayY);
  ctx.lineTo(x + (w + bayTopW) / 2, bayY);
  ctx.lineTo(x + (w + bayBotW) / 2, y + h);
  ctx.closePath();
  ctx.fillStyle = rgba(ink, 0.055);
  ctx.fill();
  ctx.strokeStyle = rgba(ink, 0.12);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Guide holes inside head bay
  for (const offset of [-130, -52, 52, 130]) {
    ctx.beginPath();
    ctx.arc(x + w / 2 + offset, bayY + 23, offset === -52 || offset === 52 ? 7 : 10, 0, Math.PI * 2);
    ctx.fillStyle = rgba(ink, 0.16);
    ctx.fill();
  }
  ctx.restore();
}

function drawPerforationLine(
  ctx: CanvasRenderingContext2D,
  w: number,
  y: number,
  accent: string
) {
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(56, y);
  ctx.lineTo(w - 56, y);
  ctx.strokeStyle = rgba(accent, 0.3);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  // Left & right ticket stub cutouts
  const notchR = 24;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(0, y, notchR, 0, Math.PI * 2);
  ctx.arc(w, y, notchR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle rim along cutouts
  ctx.save();
  ctx.strokeStyle = rgba(accent, 0.22);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, y, notchR, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w, y, notchR, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.stroke();
  ctx.restore();
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png');
  });
}

/**
 * Render 1440 × 1920 私藏安利磁带票根卡 (Private Mixtape Ticket Card)
 */
export async function renderMixtapeCard(options: MixtapeCardOptions): Promise<MixtapeCardResult> {
  const W = 1440;
  const H = 1920;
  const PX = 88;
  const { singer, note, baseUrl, volume, signal } = options;
  const songs = options.songs.slice(0, 12);

  const { url: qrUrl, noteOmitted } = buildMixQrUrl(baseUrl, {
    singerId: singer.id,
    ids: songs.map((s) => s.id),
    note,
  });

  const sample = `${singer.name}${note}${songs.map((s) => s.title + (s.artist ?? '')).join('')}`;
  const [avatarBitmap] = await Promise.all([
    loadAvatarBitmap(singer, signal),
    waitForFonts(sample),
  ]);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const inkPrimary = '#1F2430';
  const inkMuted = mixHex(singer.theme.accent, '#3F4657', 0.65);
  const qrInk = mixHex(singer.theme.accent, '#121726', 0.6);
  const volLabel = volume ? `DAYLIGHT VOL. ${String(volume).padStart(2, '0')}` : 'DAYLIGHT RECORD';

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 42);
  ctx.clip();

  drawWatercolorBackdrop(ctx, W, H, singer);

  // ===== HEADER: Avatar + Display Title + Edition =====
  const headerY = 74;
  drawAvatar(ctx, singer, avatarBitmap, PX, headerY, 108);

  const textX = PX + 138;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const fittedName = fitText(
    ctx,
    `${singer.name} · 私藏磁带`,
    W - PX - textX,
    `600 54px ${FONT_SERIF}`,
    `600 42px ${FONT_SERIF}`
  );
  ctx.font = fittedName.font;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(fittedName.text, textX, headerY + 56);

  const today = new Date();
  const dateStr = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  ctx.font = `400 24px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText(`${volLabel}  ·  ${dateStr}`, textX, headerY + 98);

  // ===== CASSETTE VISUAL =====
  const tapeY = 230;
  const tapeH = 344;
  drawCassetteShell(ctx, PX, tapeY, W - PX * 2, tapeH, singer, songs.length, volLabel);

  // ===== TRACKLIST =====
  const listTop = tapeY + tapeH + 56;
  const stubY = 1528;
  const hasNote = Boolean(note.trim());
  const noteAreaH = hasNote ? 184 : 0;
  const listAvailH = stubY - listTop - noteAreaH - 36;

  const twoCol = songs.length > 6;
  const contentW = W - PX * 2;

  if (!twoCol) {
    const rowH = Math.min(116, Math.floor(listAvailH / Math.max(1, songs.length)));
    songs.forEach((song, idx) => {
      const ry = listTop + idx * rowH;
      const midY = ry + rowH * 0.56;
      if (idx > 0) {
        ctx.beginPath();
        ctx.moveTo(PX, ry);
        ctx.lineTo(W - PX, ry);
        ctx.strokeStyle = 'rgba(35, 40, 52, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `500 26px ${FONT_MONO}`;
      ctx.fillStyle = rgba(singer.theme.accent, 0.85);
      ctx.fillText(String(idx + 1).padStart(2, '0'), PX, midY);

      let artistW = 0;
      if (song.artist?.trim()) {
        const fittedArtist = fitText(
          ctx,
          song.artist.trim(),
          contentW * 0.34,
          `400 28px ${FONT_KAI}`,
          `400 23px ${FONT_KAI}`
        );
        ctx.font = fittedArtist.font;
        artistW = ctx.measureText(fittedArtist.text).width + 28;
        ctx.fillStyle = singer.theme.artistTint;
        ctx.textAlign = 'right';
        ctx.fillText(fittedArtist.text, W - PX, midY);
      }

      const fittedTitle = fitText(
        ctx,
        song.title,
        contentW - 64 - artistW,
        `500 38px ${FONT_SANS}`,
        `500 30px ${FONT_SANS}`
      );
      ctx.font = fittedTitle.font;
      ctx.fillStyle = inkPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(fittedTitle.text, PX + 64, midY);
    });
  } else {
    const rows = Math.ceil(songs.length / 2);
    const colGap = 54;
    const colW = (contentW - colGap) / 2;
    const rowH = Math.min(118, Math.floor(listAvailH / rows));

    songs.forEach((song, idx) => {
      const col = idx < rows ? 0 : 1;
      const row = col === 0 ? idx : idx - rows;
      const cx = PX + col * (colW + colGap);
      const ry = listTop + row * rowH;

      if (row > 0) {
        ctx.beginPath();
        ctx.moveTo(cx, ry);
        ctx.lineTo(cx + colW, ry);
        ctx.strokeStyle = 'rgba(35, 40, 52, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      const hasArtist = Boolean(song.artist?.trim());
      const titleY = hasArtist ? ry + rowH * 0.44 : ry + rowH * 0.58;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `500 23px ${FONT_MONO}`;
      ctx.fillStyle = rgba(singer.theme.accent, 0.85);
      ctx.fillText(String(idx + 1).padStart(2, '0'), cx, titleY);

      const titleX = cx + 52;
      const maxTitleW = colW - 56;
      const fittedTitle = fitText(
        ctx,
        song.title,
        maxTitleW,
        `500 34px ${FONT_SANS}`,
        `500 28px ${FONT_SANS}`
      );
      ctx.font = fittedTitle.font;
      ctx.fillStyle = inkPrimary;
      ctx.fillText(fittedTitle.text, titleX, titleY);

      if (hasArtist) {
        const fittedArtist = fitText(
          ctx,
          song.artist!.trim(),
          maxTitleW,
          `400 25px ${FONT_KAI}`,
          `400 21px ${FONT_KAI}`
        );
        ctx.font = fittedArtist.font;
        ctx.fillStyle = singer.theme.artistTint;
        ctx.fillText(fittedArtist.text, titleX, ry + rowH * 0.78);
      }
    });
  }

  // ===== HANDWRITTEN NOTE CARD (Full subtle border, zero one-sided bar) =====
  if (hasNote) {
    const noteY = stubY - noteAreaH - 18;
    const noteH = noteAreaH - 16;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PX, noteY, contentW, noteH, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.fill();
    ctx.strokeStyle = rgba(singer.theme.accent, 0.2);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `400 31px ${FONT_KAI}`;
    ctx.fillStyle = inkPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lines = wrapLines(ctx, `“${note.trim()}”`, contentW - 76, 3);
    const lineH = 44;
    const startY = noteY + noteH / 2 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => {
      ctx.fillText(line, PX + 38, startY + i * lineH);
    });
    ctx.restore();
  }

  // ===== TICKET STUB PERFORATION & BOTTOM STUB WITH QR =====
  drawPerforationLine(ctx, W, stubY, singer.theme.accent);

  const qrSize = 264;
  const qrX = W - PX - qrSize;
  const qrY = stubY + Math.floor((H - stubY - qrSize) / 2);
  drawHighContrastQr(ctx, qrUrl, qrX, qrY, qrSize, qrInk);

  const stubTextMaxW = qrX - PX - 44;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const stubHeading = fitText(
    ctx,
    '扫码试听这份私藏点歌单',
    stubTextMaxW,
    `600 38px ${FONT_SERIF}`,
    `600 32px ${FONT_SERIF}`
  );
  ctx.font = stubHeading.font;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(stubHeading.text, PX, stubY + 126);

  ctx.font = `400 25px ${FONT_SANS}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText(`一键点亮 ${songs.length} 首精选曲目 · 打开即可逐首复制点歌`, PX, stubY + 178);

  let hostLabel = baseUrl;
  try {
    hostLabel = new URL(baseUrl).host;
  } catch {
    // keep raw
  }
  ctx.font = `500 23px ${FONT_MONO}`;
  ctx.fillStyle = rgba(singer.theme.accent, 0.92);
  ctx.fillText(hostLabel, PX, stubY + 236);

  if (noteOmitted) {
    ctx.font = `400 20px ${FONT_SANS}`;
    ctx.fillStyle = inkMuted;
    ctx.fillText('二维码采用短链直达 · 完整寄语已珍藏于卡面', PX, stubY + 282);
  }

  // Crisp outer hairline
  ctx.beginPath();
  ctx.roundRect(1, 1, W - 2, H - 2, 41);
  ctx.strokeStyle = rgba(singer.theme.accent, 0.18);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  const blob = await canvasToPngBlob(canvas);
  return { canvas, blob, width: W, height: H, qrUrl, qrNoteOmitted: noteOmitted };
}

/**
 * Render 1080 × 1440 声场契合度小卡 (Soundfield Match Card)
 */
export async function renderMatchCard(options: MatchCardOptions): Promise<MatchCardResult> {
  const W = 1080;
  const H = 1440;
  const PX = 72;
  const { singer, exactSongs, possibleCount, inputCount, url, volume, signal } = options;
  const topFive = exactSongs.slice(0, 5);
  const reliableRatio = inputCount > 0;
  const pct = reliableRatio ? Math.min(100, Math.round((exactSongs.length / inputCount) * 100)) : null;

  const sample = `${singer.name}声场契合度共同收录${topFive.map((s) => s.title + (s.artist ?? '')).join('')}`;
  const [avatarBitmap] = await Promise.all([
    loadAvatarBitmap(singer, signal),
    waitForFonts(sample),
  ]);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const inkPrimary = '#1F2430';
  const inkMuted = mixHex(singer.theme.accent, '#42495A', 0.65);
  const qrInk = mixHex(singer.theme.accent, '#121726', 0.6);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 38);
  ctx.clip();

  drawWatercolorBackdrop(ctx, W, H, singer);

  // Subtle concentric vinyl resonance rings behind centerpiece
  const centerX = W / 2;
  const centerY = 398;
  ctx.save();
  for (const r of [140, 190, 240, 290]) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(singer.theme.accent, r === 190 ? 0.14 : 0.08);
    ctx.lineWidth = r === 190 ? 2 : 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // ===== HEADER =====
  drawAvatar(ctx, singer, avatarBitmap, PX, 64, 88);
  const titleX = PX + 114;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const fittedHead = fitText(
    ctx,
    `我与 ${singer.name} 的歌单契合度`,
    W - PX - titleX,
    `600 40px ${FONT_SERIF}`,
    `600 32px ${FONT_SERIF}`
  );
  ctx.font = fittedHead.font;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(fittedHead.text, titleX, 110);

  const volStr = volume ? `DAYLIGHT VOL. ${String(volume).padStart(2, '0')}` : 'DAYLIGHT RECORD';
  ctx.font = `400 20px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText(`${volStr}  ·  歌单碰一碰`, titleX, 144);

  // ===== CENTERPIECE METRIC MEDALLION =====
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PX, 214, W - PX * 2, 332, 30);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.shadowColor = 'rgba(26, 32, 46, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(PX + 0.5, 214.5, W - PX * 2 - 1, 331, 29.5);
  ctx.strokeStyle = rgba(singer.theme.accent, 0.22);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (pct !== null) {
    ctx.font = `600 132px ${FONT_EDITORIAL}`;
    ctx.fillStyle = singer.theme.accent;
    ctx.fillText(`${pct}%`, centerX, 408);

    ctx.font = `500 28px ${FONT_SANS}`;
    ctx.fillStyle = inkPrimary;
    const summaryText =
      possibleCount > 0
        ? `精准命中 ${exactSongs.length} 首（共解析 ${inputCount} 首 · 另有 ${possibleCount} 首疑似版本）`
        : `精准命中 ${exactSongs.length} 首 · 共解析 ${inputCount} 首曲目`;
    const fittedSum = fitText(ctx, summaryText, W - PX * 2 - 64, `500 27px ${FONT_SANS}`, `500 22px ${FONT_SANS}`);
    ctx.font = fittedSum.font;
    ctx.fillText(fittedSum.text, centerX, 474);
  } else {
    ctx.font = `600 108px ${FONT_EDITORIAL}`;
    ctx.fillStyle = singer.theme.accent;
    ctx.fillText(`${exactSongs.length}`, centerX, 396);

    ctx.font = `500 30px ${FONT_SERIF}`;
    ctx.fillStyle = inkPrimary;
    ctx.fillText(
      possibleCount > 0 ? `首共同收录曲目 · 另有 ${possibleCount} 首疑似版本` : '首共同收录曲目',
      centerX,
      468
    );
  }

  // ===== TOP 5 SHARED TRACKS =====
  const listTop = 594;
  const contentW = W - PX * 2;
  ctx.textAlign = 'left';
  ctx.font = `600 26px ${FONT_SERIF}`;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(topFive.length ? '共同喜欢的曲目' : '暂未命中相同曲目', PX, listTop);

  if (exactSongs.length > 5) {
    ctx.textAlign = 'right';
    ctx.font = `500 21px ${FONT_MONO}`;
    ctx.fillStyle = inkMuted;
    ctx.fillText(`TOP 5 / ${exactSongs.length}`, W - PX, listTop);
  }

  const rowStart = listTop + 26;
  const rowH = 88;
  topFive.forEach((song, idx) => {
    const ry = rowStart + idx * rowH;
    const midY = ry + rowH * 0.58;

    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(PX, ry);
      ctx.lineTo(W - PX, ry);
      ctx.strokeStyle = 'rgba(35, 40, 52, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.fillStyle = rgba(singer.theme.accent, 0.85);
    ctx.fillText(String(idx + 1).padStart(2, '0'), PX, midY);

    let artistW = 0;
    if (song.artist?.trim()) {
      const fa = fitText(
        ctx,
        song.artist.trim(),
        contentW * 0.34,
        `400 24px ${FONT_KAI}`,
        `400 20px ${FONT_KAI}`
      );
      ctx.font = fa.font;
      artistW = ctx.measureText(fa.text).width + 24;
      ctx.fillStyle = singer.theme.artistTint;
      ctx.textAlign = 'right';
      ctx.fillText(fa.text, W - PX, midY);
    }

    const ft = fitText(
      ctx,
      song.title,
      contentW - 54 - artistW,
      `500 32px ${FONT_SANS}`,
      `500 26px ${FONT_SANS}`
    );
    ctx.font = ft.font;
    ctx.fillStyle = inkPrimary;
    ctx.textAlign = 'left';
    ctx.fillText(ft.text, PX + 54, midY);
  });

  if (exactSongs.length > 5) {
    ctx.textAlign = 'left';
    ctx.font = `400 22px ${FONT_SANS}`;
    ctx.fillStyle = inkMuted;
    ctx.fillText(`还有其余 ${exactSongs.length - 5} 首共同曲目，都在歌单里等你点亮`, PX, rowStart + 5 * rowH + 26);
  }

  // ===== BOTTOM QR FOOTER =====
  const footerY = 1130;
  drawPerforationLine(ctx, W, footerY, singer.theme.accent);

  const qrSize = 216;
  const qrX = W - PX - qrSize;
  const qrY = footerY + Math.floor((H - footerY - qrSize) / 2);
  drawHighContrastQr(ctx, url, qrX, qrY, qrSize, qrInk);

  const footerTextW = qrX - PX - 36;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const footTitle = fitText(
    ctx,
    `扫码测测你与 ${singer.name} 的契合度`,
    footerTextW,
    `600 32px ${FONT_SERIF}`,
    `600 26px ${FONT_SERIF}`
  );
  ctx.font = footTitle.font;
  ctx.fillStyle = inkPrimary;
  ctx.fillText(footTitle.text, PX, footerY + 108);

  ctx.font = `400 22px ${FONT_SANS}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText('粘贴你的常用歌单 · 毫秒级本地比对', PX, footerY + 154);

  let hostText = url;
  try {
    hostText = new URL(url).host;
  } catch {
    // keep raw
  }
  ctx.font = `500 21px ${FONT_MONO}`;
  ctx.fillStyle = rgba(singer.theme.accent, 0.92);
  ctx.fillText(hostText, PX, footerY + 204);

  // Outer hairline
  ctx.beginPath();
  ctx.roundRect(1, 1, W - 2, H - 2, 37);
  ctx.strokeStyle = rgba(singer.theme.accent, 0.18);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  const blob = await canvasToPngBlob(canvas);
  return { canvas, blob, width: W, height: H };
}
