import { throwIfSignalAborted, safeLoadFonts, createTimeoutSignal } from './abort';
import { drawRoundedRectPath, avatarProxyUrl } from './canvasUtils';
import qrcode from 'qrcode-generator';
import type { SingerProfile, SingerTheme } from '../src/types';

type Ctx = CanvasRenderingContext2D;
type Profile = Pick<SingerProfile, 'id' | 'avatar' | 'name' | 'theme' | 'songs'>;
export type AvatarRequest = (avatar: string, signal: AbortSignal) => Promise<Response>;
const size = 1200, W = 1080, H = 1440, tau = Math.PI * 2;
const serif = '"Noto Serif SC", "Songti SC", SimSun, serif';
const sans = '"Century Gothic", Arial, "Noto Sans SC", sans-serif';
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const rgb = (color: string) => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function tint(a: string, b: string, t: number) {
  const end = rgb(b);
  return '#' + rgb(a).map((v, i) => Math.round(mix(v, end[i], t)).toString(16).padStart(2, '0')).join('');
}

export function palette(theme: SingerTheme) {
  const { accent, causticColors: washes, bgPage } = theme;
  const rain = theme.ambientEffect === 'rain';
  const crimson = accent === '#A12E3D';
  const [title, label] = theme.seasonLabel.split(' · ');
  // Preserve the two original print palettes. Derive other inks from the
  // theme against a dark base, independent of the brightness of the photo.
  const inks = accent === '#627FCE' ? ['#283E75', '#4758A2', '#79528A', '#205B84']
    : accent === '#3B5E91' ? ['#142D57', '#215987', '#414789', '#22466C']
    : crimson ? ['#492031', '#792739', '#612B48', '#702E32']
    : [bgPage, ...washes].map((color, i) => tint(tint(accent, color, i * .075), '#10162e', [.57, .37, .46, .51][i]));
  return { accent, washes, rain, crimson, inks, bgPage,
    title: rain ? '梅雨蓝调' : title,
    label: rain ? 'OVERCAST RAINY BLUE' : accent === '#627FCE' ? 'DAYLIGHT RECORD' : (label || 'Daylight Record').toUpperCase(),
    dark: rain ? '#193356' : accent === '#627FCE' ? '#293A66' : inks[0],
    mid: rain ? '#314F77' : accent === '#627FCE' ? '#445B8B' : inks[1],
  };
}
type Palette = ReturnType<typeof palette>;

function surface(width: number, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  return c;
}

function circle(c: Ctx, x: number, y: number, radius: number, color: string, stroke = 0) {
  c.beginPath();
  c.arc(x, y, radius, 0, tau);
  if (stroke) {
    c.lineWidth = stroke;
    c.strokeStyle = color;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}

function spark(c: Ctx, x: number, y: number, r: number, color: string, ratio = .72) {
  c.beginPath();
  for (let i = 0; i < 72; i++) {
    const t = tau * i / 72;
    c.lineTo(x + r * ratio * Math.cos(t) ** 3, y + r * Math.sin(t) ** 3);
  }
  c.fillStyle = color;
  c.fill();
}

function flower(c: Ctx, x: number, y: number, r: number, color: string, core: string) {
  for (let i = 0; i < 5; i++) {
    const t = tau * i / 5 + .4;
    circle(c, x + r * .55 * Math.cos(t), y + r * .55 * Math.sin(t), r * .46, color);
  }
  circle(c, x, y, r * .29, core);
}

export async function loadAvatar(profile: Profile, signal: AbortSignal, request?: AvatarRequest) {
  const src = profile.avatar?.trim();
  if (!src) return;
  try {
    let res: Response;
    if (/^\/avatars\/[\w.-]+$/.test(src) && !src.includes('..')) {
      res = await fetch(src, { signal, mode: 'same-origin' });
    } else if (/^https:\/\//i.test(src)) {
      res = await (request ? request(src, signal)
        : fetch(avatarProxyUrl(profile.id, src), { signal, cache: 'no-cache' }));
    } else return;
    if (res.ok) return await createImageBitmap(await res.blob());
  } catch {
    // Missing, invalid and timed-out photos all use the initial medallion.
  }
}

function crop(photo: ImageBitmap, src: string | undefined, field: boolean, color: string) {
  const n = field ? size : 480;
  const c = surface(n);
  const { width, height } = photo;
  const side = Math.min(width, height);
  const [x, y, s] = src === '/avatars/koi.png' && width === 1000 && height === 1000
    ? (field ? [111, 263, 754] : [213, 339, 556])
    : src === '/avatars/linsuyue.jpg' && width === 258 && height === 258
      ? (field ? [0, 0, 225] : [24, 18, 170])
    : src === '/avatars/moxy.jpg' && width === 314 && height === 314
      ? (field ? [-3, 8, 315] : [-4, 18, 310])
      : [(width - side) / 2, (height - side) * .32, side];
  c.fillStyle = color;
  c.fillRect(0, 0, n, n);
  c.scale(n / s, n / s);
  c.drawImage(photo, -x, -y);
  if (x < 0) c.drawImage(photo, 0, 0, 1, height, 0, -y, -x, height);
  if (y + s > height) c.drawImage(photo, 0, height - 1, width, 1, -x, height - y, width, y + s - height);
  return c;
}

export function portrait(profile: Profile, p: Palette, photo?: ImageBitmap) {
  if (photo) return crop(photo, profile.avatar, false, p.washes[0]).canvas;
  const c = surface(480);
  const wash = c.createLinearGradient(60, 20, 420, 460);
  wash.addColorStop(0, p.accent);
  wash.addColorStop(1, p.inks[0]);
  c.fillStyle = wash;
  c.fillRect(0, 0, 480, 480);
  circle(c, 240, 240, 217, '#ffffff75', 3);
  spark(c, 240, 65, 26, '#fff');
  spark(c, 240, 415, 26, '#fff');
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '600 225px ' + serif;
  c.fillText(Array.from(profile.name.trim())[0] || '歌', 240, 250);
  return c.canvas;
}

export function badge(c: Ctx, face: HTMLCanvasElement, x: number, y: number, radius: number) {
  c.save();
  c.beginPath();
  c.arc(x, y, radius, 0, tau);
  c.clip();
  c.drawImage(face, x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

function dotMask(url: string) {
  const code = qrcode(0, 'H');
  code.addData(url);
  code.make();
  const n = code.getModuleCount(), unit = Math.floor(size / (n + 8));
  const margin = Math.floor((size - n * unit) / 2);
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
  const dark = (x: number, y: number) => x < n && y < n &&
    !(x < 7 && (y < 7 || y >= n - 7) || x >= n - 7 && y < 7) && code.isDark(y, x);
  const layer = surface(size);
  const r = .45 * unit;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!dark(i, j)) continue;
    const x = margin + (i + .5) * unit, y = margin + (j + .5) * unit;
    const right = dark(i + 1, j), down = dark(i, j + 1);
    if (right) layer.fillRect(x, y - r, unit, 2 * r);
    if (down) layer.fillRect(x - r, y, 2 * r, unit);
    if (right && down && dark(i + 1, j + 1)) layer.fillRect(x, y, unit, unit);
    layer.beginPath();
    drawRoundedRectPath(layer, x - r, y - r, 2 * r, 2 * r, .38 * unit);
    layer.fill();
  }
  const soft = surface(size);
  soft.filter = 'blur(' + .115 * unit + 'px)';
  soft.drawImage(layer.canvas, 0, 0);
  return { n, unit, margin, eyes, mask: soft.getImageData(0, 0, size, size) };
}

function eye(c: Ctx, x: number, y: number, unit: number, ink: string, accent: string) {
  c.save();
  c.translate(x + 3.5 * unit, y + 3.5 * unit);
  c.scale(unit, unit);
  for (const inset of [0, 1]) {
    c.beginPath();
    const edge = 3.5 - inset;
    drawRoundedRectPath(c, -edge, -edge, 2 * edge, 2 * edge, inset ? .42 : .23);
    c.fillStyle = inset ? '#fffeff' : ink;
    c.fill();
  }
  c.beginPath();
  drawRoundedRectPath(c, -1.5, -1.5, 3, 3, 1.15);
  c.fillStyle = ink;
  c.fill();
  for (const r of [1.13, 1.27, 1.40]) circle(c, 0, 0, r, tint(ink, '#ffffff', .22), .6 / unit);
  circle(c, 0, 0, .66, tint(ink, accent, .68));
  circle(c, 0, 0, .215, tint(ink, '#ffffff', .24));
  c.restore();
}

// Precompute separable Gaussian washes so the pixel loop needs no exponentials.
function wash(cx: number, cy: number, width: number) {
  const axis = (center: number) => Float32Array.from({ length: size },
    (_, i) => Math.exp(-((i / size - center) ** 2) / width));
  const xs = axis(cx), ys = axis(cy);
  return (x: number, y: number) => xs[x] * ys[y];
}

function artwork(p: Palette, url: string, face: HTMLCanvasElement, field?: Ctx) {
  const { n, unit, margin, eyes, mask } = dotMask(url);
  const { rain, accent, inks } = p;
  const [a, b, d] = p.washes.map(rgb), [base, ne, se, sw] = inks.map(rgb);
  const nwPaper = wash(.15, .1, .17), nePaper = wash(.9, .1, .17);
  const sePaper = wash(.85, .86, .17), swPaper = wash(.07, 1, .17);
  const neInk = wash(.87, .06, .32), swInk = wash(.06, .95, .32), seInk = wash(.91, .88, .32);
  const photo = field?.getImageData(0, 0, size, size).data;
  const strength = rain ? .25 : .49;
  const data = mask.data;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const edge = Math.min(x, y, size - x, size - y) / size;
    let fade = photo ? clamp((edge - .098) / .1) : 0;
    if (rain) fade *= clamp((y / size - .15 + .1 * (x / size - .5)) / .09);
    const alpha = clamp(((data[i + 3] - 111) * 9 + 127) / 255);
    const t1 = nwPaper(x, y) * strength, t2 = nePaper(x, y) * strength;
    const t3 = sePaper(x, y) * strength, t4 = swPaper(x, y) * strength;
    for (let k = 0; k < 3; k++) {
      const pixel = photo?.[i + k] ?? 205;
      let light = mix(mix(mix(mix(255, a[k], t1), d[k], t2), b[k], t3), d[k], t4);
      light = Math.max(180, mix(light, pixel, fade * (rain ? .265 : .39)));
      let ink = mix(mix(mix(base[k], ne[k], neInk(x, y)), sw[k], swInk(x, y)), se[k], seInk(x, y));
      ink += (pixel - 205) * fade * (rain ? .18 : .29);
      data[i + k] = mix(light, Math.max(12, Math.min(ink, k === 2 ? 166 : k === 1 ? 102 : 125)), alpha);
    }
    data[i + 3] = 255;
  }
  const c = surface(size);
  c.putImageData(mask, 0, 0);
  eyes.forEach(([x, y], i) => eye(c, margin + x * unit, margin + y * unit, unit, inks[[0, 1, 3][i]], accent));
  c.beginPath();
  drawRoundedRectPath(c, 23, 23, 1154, 1154, 83);
  c.strokeStyle = accent + '64';
  c.lineWidth = 2;
  c.stroke();
  for (const x of [72, 1128]) for (const y of [72, 1128]) {
    if (rain) {
      spark(c, x, y, 20, '#6B89B2');
      circle(c, x + 19, y - 13, 4, '#fff');
    } else flower(c, x, y, 20, '#EDA9A9', '#FFFAE5');
  }
  for (const y of [54, 1146]) for (const dx of [-28, 0, 28]) spark(c, 600 + dx, y, dx ? 7 : 15, accent);
  // Scale down the occlusion for short custom URLs and denser matrices.
  const radius = Math.round(unit * Math.min(n * .154, n > 41 ? 4 : 5.06));
  circle(c, 600, 600, radius, '#fff');
  circle(c, 600, 600, radius - 7, tint(accent, '#ffffff', .33), 2);
  badge(c, face, 600, 600, radius - 13);
  c.globalCompositeOperation = 'destination-in';
  c.beginPath();
  drawRoundedRectPath(c, 0, 0, size, size, 103);
  c.fill();
  return c.canvas;
}

function random(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function stock(c: Ctx, p: Palette, volume: number) {
  const rng = random(421 + volume);
  const noise = () => (rng() + rng() + rng() - 1.5) * 2;
  // Render the broad, irregular pools at half resolution, then add full-size paper grain.
  const w = W / 2, h = H / 2, layer = surface(w, h);
  const cloud = new Float32Array(w * h);
  for (const [step, weight] of [[48, .51], [19, .26], [7, .12], [3, .07], [1, .04]]) {
    const stride = Math.ceil(w / step) + 1;
    const grid = Float32Array.from({ length: stride * (Math.ceil(h / step) + 1) }, noise);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = Math.floor(y / step) * stride + Math.floor(x / step), t = x % step / step;
      cloud[y * w + x] += weight * mix(mix(grid[i], grid[i + 1], t),
        mix(grid[i + stride], grid[i + stride + 1], t), y % step / step);
    }
  }
  const paper = layer.createImageData(w, h);
  const base = [...rgb(p.bgPage), 255];
  for (let i = 0; i < paper.data.length; i += 4) paper.data.set(base, i);
  function pigment(cx: number, cy: number, rx: number, ry: number, color: string, alpha: number, edge = 0) {
    const ink = rgb(color);
    for (let y = Math.max(0, Math.floor(cy / 2 - ry)); y < Math.min(h, cy / 2 + ry); y++) {
      for (let x = Math.max(0, Math.floor(cx / 2 - rx)); x < Math.min(w, cx / 2 + rx); x++) {
        const i = y * w + x;
        const d = Math.sqrt(((2 * x - cx) / rx) ** 2 + ((2 * y - cy) / ry) ** 2) + cloud[i] * .105;
        const f = Math.exp(-d * d * 1.36) + edge * (.42 * Math.exp(-(((d - 1) / .038) ** 2)) + clamp((1 - d) * 18));
        for (let k = 0; k < 3; k++) paper.data[4 * i + k] = mix(paper.data[4 * i + k], ink[k], clamp(f) * alpha);
      }
    }
  }
  const [a, b, d] = p.washes;
  pigment(75, 50, 525, 540, a, .89, .14);
  pigment(800, 30, 466, 303, b, .86, .13);
  pigment(1090, 358, 334, 439, d, .98, .25);
  pigment(-20, 852, 375, 469, b, .99, .23);
  pigment(58, 1294, 409, 335, d, .94, .26);
  pigment(1000, 1350, 528, 470, a, .95, .30);
  pigment(529, 1050, 494, 535, '#FFFDF9', .79);
  pigment(420, 174, 398, 218, '#FFFFFF', .73);
  pigment(885, 247, 235, 212, '#FFFFFF', .52);
  pigment(60, 530, 286, 329, '#FFFFFF', .64);
  pigment(958, 890, 210, 343, '#FFFFFF', .60);
  for (let j = 0; j < 24; j++) {
    pigment(Math.round(rng()) * W + noise() * 72, rng() * H, 75 + rng() * 159, 70 + rng() * 165,
      [a, b, d, '#ffffff', p.accent][j % 5], j % 5 === 4 ? .12 : .24, .4);
  }
  layer.putImageData(paper, 0, 0);
  c.drawImage(layer.canvas, 0, 0, W, H);
  const grain = c.getImageData(0, 0, W, H);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    const value = cloud[(y >> 1) * w + (x >> 1)] * 2.4 + noise() * 3.1;
    for (let k = 0; k < 3; k++) grain.data[i + k] += value;
  }
  c.putImageData(grain, 0, 0);
}

function record(p: Palette, face: HTMLCanvasElement) {
  const r = 248, n = r * 2, c = surface(n);
  const disc = c.createImageData(n, n);
  const base = p.rain ? [16, 30, 57] : p.crimson ? [68, 23, 38] : [38, 43, 77];
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const dx = x - r + .5, dy = y - r + .5, dist = Math.hypot(dx, dy);
    if (dist > r) continue;
    const t = Math.atan2(dy, dx), a = Math.sin(t + .86);
    const shine = 72 * Math.exp(-((a / .29) ** 2)) + 25 * Math.exp(-((a / .056) ** 2))
      + 34 * Math.exp(-((Math.sin(t - .52) / .37) ** 2));
    const groove = 9 * Math.cos(dist * 1.73) + 3 * Math.sin(dist * 2.33) + 6 * Math.cos(dist * .28);
    for (let k = 0; k < 3; k++) disc.data[i + k] = base[k] + (shine + groove) * [.91, 1, 1.12][k];
    disc.data[i + 3] = 255;
  }
  c.putImageData(disc, 0, 0);
  for (const f of [1, .983, .936, .843, .767, .685, .613]) {
    circle(c, r, r, r * f - 2, '#15203A', 3);
    circle(c, r, r, r * f - 4, '#72819C', 1);
  }
  circle(c, r, r, r * .587, p.rain ? '#C0DCED' : '#E9D3A6');
  circle(c, r, r, r * .564, '#fff');
  badge(c, face, r, r, r * .538);
  return c.canvas;
}

function ornaments(c: Ctx, p: Palette, volume: number) {
  const { accent, rain } = p, rng = random(46 + volume);
  const pearl = '#ffffffce', gold = rain ? '#6585A5' : '#C79C68';
  const line = (x: number, y: number, a: number, b: number, color: string, width = 1) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(a, b);
    c.stroke();
  };
  if (p.crimson) {
    // A thin gold mirror rim and a crescent behind the record.
    circle(c, 840, 195, 158, '#D2545344');
    circle(c, 856, 184, 148, '#FFF4DE');
    circle(c, 840, 195, 161, '#BB854F99', 2);
    spark(c, 704, 253, 17, gold);
  }
  for (let j = 0; j < 6; j++) circle(c, 840, 195, 172 + 13 * j, '#ffffff' + (140 - 12 * j).toString(16), 1);
  for (const band of [0, 1]) for (let j = 0; j < 11; j++) {
    c.beginPath();
    for (let x = -2; x < W + 3; x += 3) {
      const y = band ? 1191 + 105 * Math.sin(.0055 * x + 1.15 + j * .082) + j * 6 - 68 * x / W
        : 354 + 99 * Math.sin(.005 * x + 1.63 + j * .074) + j * 5 - 18 * x / W;
      c.lineTo(x, y);
    }
    c.strokeStyle = j % 3 ? '#ffffffa5' : accent + '3b';
    c.stroke();
  }
  for (let i = 0; i < 86; i++) {
    const x = [rng() * 160, 925 + rng() * 155, rng() * W][i % 3], y = rng() * H;
    if ((x > 156 && x < 924 && y > 318 && y < 1090) || (x > 80 && x < 665 && y < 310)
      || (y > 1090 && x > 215 && x < 865)) continue;
    if (rain) {
      const len = 9 + rng() * 55;
      line(x, y, x - .42 * len, y + len, '#ffffff98', 1.5);
    } else circle(c, x, y, 1 + rng() * 4, '#ffffffc0');
  }
  for (const [x, y, r] of [[118, 367, 22], [968, 1053, 23], [691, 103, 14], [91, 1164, 11],
    [982, 123, 12], [876, 1245, 18], [116, 1056, 18], [961, 365, 18]]) {
    if (!rain && r > 20) flower(c, x, y, r, pearl, '#EAB978');
    else spark(c, x, y, r, pearl);
    spark(c, x + r, y - r, r * .44, gold);
  }
  for (const x of [36, W - 36]) line(x, 56, x, H - 56, accent + '85');
  for (const y of [36, H - 36]) {
    line(56, y, W - 56, y, accent + '85');
    for (const x of [36, W - 36]) spark(c, x, y, 14, accent, 1);
  }
  c.lineCap = 'round';
  [6, 12, 19, 14, 22, 15, 8].forEach((h, i) => line(104 + 7 * i, 104 - h / 2, 104 + 7 * i, 104 + h / 2, accent, 3));
  for (let j = -30; j <= 30; j++) {
    const bar = 1.6 + (3 + 14 * Math.cos(j * .44) ** 4 + 8 * Math.sin(j * 1.1) ** 2) * (1 - (j / 30) ** 2);
    line(963 - bar, 712 + j * 9, 963 + bar, 712 + j * 9, accent + 'b9', 3);
  }
  for (const x of [117, 963]) for (const y of [407, 1017]) spark(c, x, y, 9, accent);
  for (const [x, dir] of [[105, 1], [975, -1]]) {
    line(x, 1339, x + dir * 218, 1339, accent + '9a');
    spark(c, x + dir * 218, 1339, 8, gold, 1);
  }
}

function card(profile: Profile, p: Palette, url: string, face: HTMLCanvasElement, art: HTMLCanvasElement, volume: number, activity?: string) {
  const c = surface(W, H);
  stock(c, p, volume);
  ornaments(c, p, volume);
  function lettering(text: string, x: number, y: number, px: number, ink: string, spacing: number,
    family = serif, align: CanvasTextAlign = 'center', max = 900, weight = 600) {
    c.textAlign = align;
    c.fillStyle = ink;
    c.letterSpacing = spacing + 'px';
    c.font = weight + ' ' + px + 'px ' + family;
    const metrics = c.measureText(text);
    c.fillText(text, x, y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2, max);
  }
  function place(img: HTMLCanvasElement, x: number, y: number, side: number, blur: number, shade: string) {
    c.save();
    c.shadowColor = shade;
    c.shadowBlur = blur * 2;
    c.shadowOffsetY = 13;
    c.drawImage(img, x - side / 2, y - side / 2, side, side);
    c.restore();
  }
  lettering('DAYLIGHT SOUND FIELD', 169, 104, 19, p.mid, 4, sans, 'left');
  lettering(activity ? '棉花糖' : '白昼声场', 98, 191, 104, p.dark, 14, serif, 'left');
  lettering(activity ? '匿名收信箱 · 署名选填' : p.title + ' · 扫码打开' + (profile.songs.length >= 1000 ? '千首' : '专属') + '点歌册',
    101, 286, 29, p.mid, 3, serif, 'left', 550);
  place(record(p, face), 840, 195, 248, 15, '#25344e54');
  c.save();
  c.translate(117, 712);
  c.rotate(-Math.PI / 2);
  lettering('VOL.  ' + String(volume).padStart(2, '0') + '    /    ' + p.label, 0, 0, 19, p.mid, 4, sans, 'center', 555);
  c.restore();
  place(art, 540, 712, 748, 23, '#34497630');
  if (activity) {
    const chars = Array.from(activity);
    const split = chars.length > 20 ? Math.ceil(chars.length / 2) : chars.length;
    lettering(chars.slice(0, split).join(''), 540, chars.length > split ? 1144 : 1172, 54, p.dark, 2);
    if (chars.length > split) lettering(chars.slice(split).join(''), 540, 1208, 54, p.dark, 2);
    lettering('写给 ' + profile.name, 540, 1270, 34, p.mid, 2);
  } else {
    lettering(profile.name.trim() || '未命名', 540, 1162, 74, p.dark, 3);
    lettering(new URL(url).host, 540, 1242, 36, p.mid, 2, 'Baskerville, "Times New Roman", serif', 'center', 900, 400);
  }
  lettering(activity ? '扫码写一封信' : '扫码直达专属歌单', 540, 1339, 28, p.dark, 2, sans, 'center', 392, 500);
  return c.canvas;
}

export async function createQrArt(profile: Profile, options: {
  url: string; activity?: string; signal?: AbortSignal; requestAvatar?: AvatarRequest; volume?: number;
}) {
  const { url } = options;
  // The QR byte encoder expects ASCII. Preserve bare origins without an extra slash.
  const payload = /[^\x20-\x7e]/.test(url) ? new URL(url).href : url;
  const volume = options.volume ?? 1;
  throwIfSignalAborted(options.signal);
  const { signal, cleanup } = createTimeoutSignal(8500, options.signal);
  let photo: ImageBitmap | undefined;
  try {
    const fonts = safeLoadFonts(['600 48px "Noto Serif SC"', '500 28px "Noto Sans SC"'],
      [profile.name + (options.activity || ''), options.activity ? '扫码写一封信' : '扫码直达专属歌单']);
    const ready = Promise.race([fonts, new Promise(resolve => setTimeout(resolve, 1400))]);
    photo = await loadAvatar(profile, signal, options.requestAvatar);
    await ready;
    throwIfSignalAborted(options.signal);
    const p = palette(profile.theme);
    const face = portrait(profile, p, photo);
    const art = artwork(p, payload, face, photo && crop(photo, profile.avatar, true, p.washes[0]));
    let print: HTMLCanvasElement | undefined;
    return { art, card: () => print ??= card(profile, p, url, face, art, volume, options.activity) };
  } finally {
    cleanup();
    photo?.close();
  }
}
