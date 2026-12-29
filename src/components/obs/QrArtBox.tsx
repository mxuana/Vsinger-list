import { useEffect, useRef, useState } from 'react';
import type { AvatarRequest } from '../../../shared/qrArt';
import type { SingerProfile } from '../../types';

interface QrArtBoxProps {
  singer: SingerProfile;
  url: string;
  size: number;
  volume?: number;
  requestAvatar?: AvatarRequest;
  borderRadius?: number;
  padding?: number;
}

/**
 * Renders watercolor QR art into an isolated container.
 * Only redraws when singer identity/theme, target URL, or volume changes.
 * Degrades gracefully when Canvas 2D is unavailable.
 */
export function QrArtBox({
  singer,
  url,
  size,
  volume,
  requestAvatar,
  borderRadius = 16,
  padding = 6,
}: QrArtBoxProps) {
  const qrHostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryNonce, setRetryNonce] = useState(0);

  const singerRef = useRef(singer);
  singerRef.current = singer;

  const themeKey = [
    singer.id,
    singer.name,
    singer.avatar ?? '',
    singer.theme.accent,
    singer.theme.bgPage,
    singer.theme.causticColors.join(','),
    singer.theme.ambientEffect ?? '',
  ].join('|');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    // Immediately remove previous QR art so a failed redraw can never expose a stale target.
    qrHostRef.current?.replaceChildren();

    async function drawFallbackQr(targetUrl: string): Promise<HTMLCanvasElement> {
      const qrcode = (await import('qrcode-generator')).default;
      const qr = qrcode(0, 'M');
      qr.addData(targetUrl);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 3;
      const total = count + quiet * 2;
      const px = Math.max(240, size * 2);
      const canvas = document.createElement('canvas');
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas_unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, px, px);
      const unit = Math.max(1, Math.floor(px / total));
      const offset = Math.floor((px - unit * total) / 2);
      ctx.fillStyle = '#1f2430';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(offset + (c + quiet) * unit, offset + (r + quiet) * unit, unit, unit);
          }
        }
      }
      return canvas;
    }

    const mountArt = (node: HTMLElement) => {
      node.style.width = '100%';
      node.style.height = '100%';
      node.style.display = 'block';
      node.style.borderRadius = `${Math.max(8, borderRadius - 4)}px`;
      qrHostRef.current?.replaceChildren(node);
      setStatus('ready');
    };

    import('../../../shared/qrArt')
      .then(({ createQrArt }) =>
        createQrArt(singerRef.current, { url, signal, requestAvatar, volume })
      )
      .then((result) => {
        if (signal.aborted || !qrHostRef.current) return;
        mountArt(result.art);
      })
      .catch(async () => {
        if (signal.aborted || !qrHostRef.current) return;
        try {
          const fallback = await drawFallbackQr(url);
          if (signal.aborted || !qrHostRef.current) return;
          mountArt(fallback);
        } catch {
          if (!signal.aborted) setStatus('error');
        }
      });
    return () => controller.abort();
  }, [themeKey, url, requestAvatar, volume, borderRadius, size, retryNonce]);

  return (
    <div
      data-qr-url={url}
      data-qr-status={status}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius,
        padding,
        background: 'rgba(255, 255, 255, 0.92)',
        boxShadow: '0 6px 20px rgba(31, 36, 48, 0.08)',
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        boxSizing: 'border-box',
      }}
    >
      <div ref={qrHostRef} style={{ width: '100%', height: '100%' }} />
      {status === 'loading' && (
        <span
          style={{
            position: 'absolute',
            fontSize: 11,
            color: '#5C6475',
            letterSpacing: '0.04em',
          }}
        >
          绘制中…
        </span>
      )}
      {status === 'error' && (
        <button
          type="button"
          onClick={() => setRetryNonce((n) => n + 1)}
          style={{
            position: 'absolute',
            fontSize: 11,
            color: '#9F2D49',
            background: 'rgba(255,255,255,0.92)',
            border: '1px solid rgba(159,45,73,0.25)',
            borderRadius: 999,
            padding: '4px 10px',
            cursor: 'pointer',
          }}
        >
          二维码重试
        </button>
      )}
    </div>
  );
}
