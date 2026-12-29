import { Sparkles, Star } from 'lucide-react';
import type { AvatarRequest } from '../../../shared/qrArt';
import { formatSongCommand } from '../../../shared/songs';
import type { SingerProfile } from '../../types';
import { QrArtBox } from './QrArtBox';

export interface CardWidgetProps {
  singer: SingerProfile;
  volume?: number;
  url: string;
  compact: boolean;
  requestAvatar?: AvatarRequest;
}

export function CardWidget({
  singer,
  volume,
  url,
  compact,
  requestAvatar,
}: CardWidgetProps) {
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
  const copyPrefix = singer.copyPrefix || '点歌 ';
  const copyExample = formatSongCommand(copyPrefix, { title: '歌名', artist: '歌手' });

  const cardBackground = `
    radial-gradient(circle at 10% 15%, ${washA}90 0%, transparent 48%),
    radial-gradient(circle at 92% 86%, ${washC}88 0%, transparent 50%),
    radial-gradient(circle at 60% 12%, ${washB}68 0%, transparent 44%),
    ${singer.theme.bgPage}E8
  `;

  return (
    <aside
      className="obs-widget-card"
      data-obs-layout={compact ? 'compact' : 'card'}
      aria-label={`${singer.name} OBS 透明水彩挂件`}
      style={{
        width: compact ? 248 : 496,
        maxWidth: '100%',
        padding: compact ? '16px 16px 14px' : '16px 20px 16px 16px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        display: 'flex',
        flexDirection: compact ? 'column' : 'row',
        alignItems: 'center',
        gap: compact ? 12 : 18,
        textAlign: compact ? 'center' : 'left',
      }}
    >
      {compact && (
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
              className="soft-pulse obs-live-dot"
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
            className="obs-serif obs-truncate"
            style={{
              fontSize: 21,
              fontWeight: 600,
              letterSpacing: '0.04em',
              marginTop: 4,
              color: '#1F2430',
            }}
          >
            {singer.name}
          </div>
        </div>
      )}

      <QrArtBox
        singer={singer}
        url={url}
        size={compact ? 176 : 148}
        volume={volume}
        requestAvatar={requestAvatar}
      />

      <div style={{ minWidth: 0, flex: 1, width: compact ? '100%' : undefined }}>
        {!compact && (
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
                className="soft-pulse obs-live-dot"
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
              className="obs-serif obs-truncate"
              style={{
                fontSize: 25,
                fontWeight: 600,
                letterSpacing: '0.03em',
                marginTop: 4,
                lineHeight: 1.2,
                color: '#1F2430',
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
            justifyContent: compact ? 'center' : 'flex-start',
            gap: 6,
            marginTop: compact ? 0 : 8,
          }}
        >
          <span
            className="obs-tabular"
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
              className="obs-tabular"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 999,
                backgroundColor: '#FFF4E0',
                color: '#A15B09',
              }}
            >
              <Star style={{ width: 10, height: 10, fill: 'currentColor' }} />
              {featuredCount} 首代表作
            </span>
          )}
          {!compact && newCount > 0 && (
            <span
              className="obs-tabular"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 999,
                backgroundColor: '#E8F8F0',
                color: '#177550',
              }}
            >
              <Sparkles style={{ width: 10, height: 10 }} />
              {newCount} 首新学
            </span>
          )}
        </div>

        <div
          style={{
            marginTop: compact ? 6 : 10,
            padding: compact ? '5px 8px' : '7px 11px',
            borderRadius: 12,
            backgroundColor: 'rgba(255, 255, 255, 0.76)',
            fontSize: compact ? 11 : 12,
            color: '#2F3646',
            lineHeight: 1.45,
          }}
        >
          <div style={{ fontWeight: 500 }}>扫码翻阅专属歌单</div>
          <div
            className="obs-truncate"
            style={{ fontSize: 11, color: '#535B6C', marginTop: 1 }}
          >
            弹幕发送「{copyExample}」
          </div>
        </div>

        <div
          className="obs-truncate"
          style={{
            marginTop: compact ? 6 : 8,
            fontSize: 10.5,
            letterSpacing: '0.06em',
            color: '#5C6475',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          }}
        >
          {hostText}
        </div>
      </div>
    </aside>
  );
}
