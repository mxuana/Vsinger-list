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
  const [qrReady, setQrReady] = useState(false);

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
    setQrReady(false);
    import('../../../shared/qrArt')
      .then(({ createQrArt }) =>
        createQrArt(singerRef.current, { url, signal, requestAvatar, volume })
      )
      .then((result) => {
        if (signal.aborted || !qrHostRef.current) return;
        result.art.style.width = '100%';
        result.art.style.height = '100%';
        result.art.style.display = 'block';
        result.art.style.borderRadius = `${Math.max(8, borderRadius - 4)}px`;
        qrHostRef.current.replaceChildren(result.art);
        setQrReady(true);
      })
      .catch(() => {
        if (!signal.aborted) setQrReady(false);
      });
    return () => controller.abort();
  }, [themeKey, url, requestAvatar, volume, borderRadius]);

  return (
    <div
      data-qr-url={url}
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
      {!qrReady && (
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
    </div>
  );
}
