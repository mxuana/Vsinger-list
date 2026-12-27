import { useEffect, useRef, useState } from 'react';
import { Sparkles, Star } from 'lucide-react';
import type { AvatarRequest } from '../../shared/qrArt';
import { songbookUrl } from '../../shared/singerUrl';
import type { SingerProfile } from '../types';

export type ObsLayout = 'card' | 'compact';

interface ObsWidgetProps {
  singer: SingerProfile;
  volume?: number;
  url?: string;
  layout?: ObsLayout;
  requestAvatar?: AvatarRequest;
  standalone?: boolean;
}

export function ObsWidget({
  singer,
  volume,
  url = songbookUrl(singer.id),
  layout = 'card',
  requestAvatar,
  standalone = false,
}: ObsWidgetProps) {
  const qrHostRef = useRef<HTMLDivElement>(null);
  const [qrReady, setQrReady] = useState(false);

  useEffect(() => {
    if (!standalone) return;
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.title = `${singer.name} · OBS 挂件`;
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, [standalone, singer.name]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setQrReady(false);
    import('../../shared/qrArt')
      .then(({ createQrArt }) => createQrArt(singer, { url, signal, requestAvatar, volume }))
      .then((result) => {
        if (signal.aborted || !qrHostRef.current) return;
        result.art.style.width = '100%';
        result.art.style.height = '100%';
        result.art.style.display = 'block';
        result.art.style.borderRadius = '12px';
        qrHostRef.current.replaceChildren(result.art);
        setQrReady(true);
      })
      .catch(() => {
        if (!signal.aborted) setQrReady(false);
      });
    return () => controller.abort();
  }, [singer, url, requestAvatar, volume]);

  const featuredCount = singer.songs.filter((s) => s.isFeatured).length;
  const newCount = singer.songs.filter((s) => s.isNew).length;
  const [washA, washB, washC] = singer.theme.causticColors;
  const hostText = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();
  const volLabel = volume ? `VOL. ${String(volume).padStart(2, '0')}` : 'DAYLIGHT';
  const copyExample = `${singer.copyPrefix.trim() || '点歌'} 歌名-歌手`;

  const cardBackground = `
    radial-gradient(circle at 10% 15%, ${washA}90 0%, transparent 48%),
    radial-gradient(circle at 92% 86%, ${washC}88 0%, transparent 50%),
    radial-gradient(circle at 60% 12%, ${washB}68 0%, transparent 44%),
    ${singer.theme.bgPage}E8
  `;

  const isCompact = layout === 'compact';

  const card = (
    <aside
      aria-label={`${singer.name} OBS 透明水彩挂件`}
      className={standalone ? 'obs-float subtle-enter' : 'subtle-enter'}
      style={{
        width: isCompact ? 248 : 496,
        maxWidth: '100%',
        borderRadius: 24,
        padding: isCompact ? '16px 16px 14px' : '16px 20px 16px 16px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        boxShadow: '0 14px 36px rgba(24, 30, 44, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        color: '#232834',
        display: 'flex',
        flexDirection: isCompact ? 'column' : 'row',
        alignItems: 'center',
        gap: isCompact ? 12 : 18,
        textAlign: isCompact ? 'center' : 'left',
        fontFamily: '"Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      {isCompact && (
        <div style={{ width: '100%' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: 10,
              letterSpacing: '0.2em',
              color: '#5C6475',
              textTransform: 'uppercase',
            }}
          >
            <span
              className="soft-pulse"
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: singer.theme.accent,
                display: 'inline-block',
              }}
            />
            <span>{volLabel}</span>
          </div>
          <div
            style={{
              fontFamily: '"Noto Serif SC", "Songti SC", Georgia, serif',
              fontSize: 21,
              fontWeight: 600,
              letterSpacing: '0.04em',
              marginTop: 4,
              color: '#1F2430',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {singer.name}
          </div>
        </div>
      )}

      <div
        style={{
          width: isCompact ? 176 : 148,
          height: isCompact ? 176 : 148,
          flexShrink: 0,
          borderRadius: 16,
          padding: 6,
          background: 'rgba(255, 255, 255, 0.92)',
          boxShadow: '0 6px 20px rgba(31, 36, 48, 0.08)',
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <div ref={qrHostRef} style={{ width: '100%', height: '100%' }} />
        {!qrReady && (
          <span
            style={{
              position: 'absolute',
              fontSize: 11,
              color: '#7A8191',
            }}
          >
            绘制中…
          </span>
        )}
      </div>

      <div style={{ minWidth: 0, flex: 1, width: isCompact ? '100%' : undefined }}>
        {!isCompact && (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 10,
                letterSpacing: '0.2em',
                color: '#5C6475',
                textTransform: 'uppercase',
              }}
            >
              <span
                className="soft-pulse"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  backgroundColor: singer.theme.accent,
                  display: 'inline-block',
                }}
              />
              <span>DAYLIGHT RECORD · {volLabel}</span>
            </div>

            <div
              style={{
                fontFamily: '"Noto Serif SC", "Songti SC", Georgia, serif',
                fontSize: 25,
                fontWeight: 600,
                letterSpacing: '0.03em',
                marginTop: 4,
                lineHeight: 1.2,
                color: '#1F2430',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {singer.name}
            </div>
          </>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: isCompact ? 'center' : 'flex-start',
            gap: 6,
            marginTop: isCompact ? 0 : 8,
          }}
        >
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              padding: '2px 9px',
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              color: singer.theme.accent,
            }}
          >
            {singer.songs.length} 首曲目
          </span>
          {featuredCount > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 999,
                backgroundColor: '#FFF4E0',
                color: '#B4690E',
              }}
            >
              <Star style={{ width: 10, height: 10, fill: 'currentColor' }} />
              {featuredCount} 首代表作
            </span>
          )}
          {!isCompact && newCount > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 999,
                backgroundColor: '#E8F8F0',
                color: '#1D8A5E',
              }}
            >
              <Sparkles style={{ width: 10, height: 10 }} />
              {newCount} 首新学
            </span>
          )}
        </div>

        <div
          style={{
            marginTop: isCompact ? 6 : 10,
            padding: isCompact ? '5px 8px' : '7px 11px',
            borderRadius: 12,
            backgroundColor: 'rgba(255, 255, 255, 0.72)',
            fontSize: isCompact ? 11 : 12,
            color: '#3A4050',
            lineHeight: 1.45,
          }}
        >
          <div style={{ fontWeight: 500 }}>扫码翻阅专属歌单</div>
          <div style={{ fontSize: 11, color: '#636A7B', marginTop: 1 }}>
            弹幕发送「{copyExample}」
          </div>
        </div>

        <div
          style={{
            marginTop: isCompact ? 6 : 8,
            fontSize: 10.5,
            letterSpacing: '0.06em',
            color: '#6C7384',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          }}
        >
          {hostText}
        </div>
      </div>
    </aside>
  );

  if (!standalone) return card;

  return (
    <div
      style={{
        minHeight: '100vh',
        padding: 12,
        background: 'transparent',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
      }}
    >
      {card}
    </div>
  );
}
