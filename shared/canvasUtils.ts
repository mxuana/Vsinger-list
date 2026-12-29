export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const [a = 0, b = a, c = a, d = b] = Array.isArray(r) ? r : [r];
  const scale = Math.min(1, w / (a + b), w / (c + d),
    h / (a + d), h / (b + c));
  ctx.moveTo(x + a * scale, y);
  ctx.arcTo(x + w, y, x + w, y + h, b * scale);
  ctx.arcTo(x + w, y + h, x, y + h, c * scale);
  ctx.arcTo(x, y + h, x, y, d * scale);
  ctx.arcTo(x, y, x + w, y, a * scale);
  ctx.closePath();
}

export function sanitizeFilename(raw: string, fallback = 'export'): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  return clean(raw) || clean(fallback) || 'export';
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function avatarProxyUrl(singerId: string, avatarUrl?: string): string {
  const path = '/api/avatar/' + encodeURIComponent(singerId);
  if (!avatarUrl) return path;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(avatarUrl)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return path + '?v=' + (hash >>> 0).toString(16).padStart(8, '0');
}
