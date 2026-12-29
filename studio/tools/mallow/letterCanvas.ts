import { createTimeoutSignal, safeLoadFonts } from '../../../shared/abort';
import { downloadBlob } from '../../../shared/canvasUtils';
import type { Letter } from '../../../shared/mallow';
import { badge, loadAvatar, palette, portrait, type AvatarRequest } from '../../../shared/qrArt';
import { songbookPng } from '../../../shared/songbookCanvas';
import type { SingerProfile } from '../../../src/types';

export const signature = (letter: Letter) => letter.author_name.trim() || '匿名';
const serif = '"Noto Serif SC", "Songti SC", SimSun, serif';
const width = 1080;
const inset = 100;

export function wrapLines(text: string, measure: (value: string) => number, max: number) {
  const segments = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n?|\n|\u2028|\u2029/)) {
    let line = '';
    // Prefer whole Latin words, falling back to graphemes for unbroken strings.
    for (const token of paragraph.split(/([a-zA-Z0-9'_’-]+)/)) {
      if (!token) continue;
      if (/^[a-zA-Z0-9]/.test(token) && measure(token) <= max) {
        if (line && measure(line + token) > max) { lines.push(line); line = ''; }
        line += token;
        continue;
      }
      const chars = segments ? Array.from(segments.segment(token), part => part.segment) : Array.from(token);
      for (const char of chars) {
        if (line && measure(line + char) > max) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function renderLetter(singer: SingerProfile, title: string, letter: Letter, requestAvatar?: AvatarRequest) {
  const p = palette(singer.theme);
  const { signal, cleanup } = createTimeoutSignal(6500);
  const fonts = safeLoadFonts(['500 40px "Noto Serif SC"', '600 50px "Noto Serif SC"'],
    [letter.body + signature(letter), title + singer.name]);
  const photo = await loadAvatar(singer, signal, requestAvatar);
  cleanup();
  await Promise.race([fonts, new Promise(resolve => setTimeout(resolve, 1500))]);
  const face = portrait(singer, p, photo);
  photo?.close();
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  if (!c) throw new Error('当前浏览器无法绘制图片');
  const inner = width - 2 * inset;
  const measure = (t: string) => c.measureText(t).width;
  c.font = '600 50px ' + serif;
  const heading = wrapLines(title, measure, inner);
  c.font = '500 40px ' + serif;
  const lines = wrapLines(letter.body, measure, inner);
  const top = 252 + heading.length * 72;
  const signY = top + lines.length * 76 + 48;
  const height = signY + 228;
  // Even 500 manual line breaks must fit within mobile canvas limits.
  const scale = Math.min(1, 15000 / height, Math.sqrt(15_000_000 / (width * height)));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  c.scale(scale, scale);
  const wash = c.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, p.washes[0]);
  wash.addColorStop(.42, '#fffdfa');
  wash.addColorStop(1, p.washes[2]);
  c.fillStyle = wash;
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#ffffffdb';
  c.fillRect(32, 32, width - 64, height - 64);
  c.strokeStyle = p.accent + '75';
  for (const margin of [42, 49]) c.strokeRect(margin, margin, width - margin * 2, height - margin * 2);
  c.fillStyle = p.accent;
  for (const x of [49, width - 49]) for (const y of [49, height - 49]) {
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 4);
    c.fillRect(-9, -9, 18, 18);
    c.restore();
  }
  badge(c, face, 140, 135, 46);
  c.textBaseline = 'middle';
  c.fillStyle = p.mid;
  c.font = '600 32px ' + serif;
  c.fillText('致 ' + singer.name, 214, 135, 500);
  c.textAlign = 'right';
  c.font = '24px Georgia, serif';
  c.fillText(new Date(letter.created_at * 1000).toLocaleDateString('zh-CN'), width - inset, 135, 235);
  c.fillStyle = p.dark;
  c.textAlign = 'left';
  c.font = '600 50px ' + serif;
  heading.forEach((line, i) => c.fillText(line, inset, 240 + i * 72, inner));
  c.font = '500 40px ' + serif;
  c.fillStyle = '#262637';
  lines.forEach((line, i) => {
    const y = top + i * 76;
    c.fillText(line, inset, y, inner);
    c.fillStyle = p.accent + '26';
    c.fillRect(inset, y + 37, inner, 1);
    c.fillStyle = '#262637';
  });
  c.textAlign = 'right';
  c.fillStyle = p.mid;
  c.font = '500 36px ' + serif;
  c.fillText('—— ' + signature(letter), width - inset, signY, inner);
  c.textAlign = 'center';
  c.fillStyle = p.accent;
  c.font = '22px Georgia, serif';
  c.fillText('白昼声场   ✧   棉花糖来信     /     DAYLIGHT RECORD', width / 2, height - 104, inner);
  return canvas;
}

export async function downloadLetter(singer: SingerProfile, title: string, letter: Letter, requestAvatar: AvatarRequest) {
  const canvas = await renderLetter(singer, title, letter, requestAvatar);
  const png = await songbookPng(canvas);
  if (letter.expires_at * 1000 <= Date.now()) throw new Error('这封来信已到期');
  downloadBlob(png, `${title} · 来信 ${letter.id}.png`);
}
