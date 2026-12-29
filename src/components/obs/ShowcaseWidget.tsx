import { useEffect, useMemo, useState } from 'react';
import { Disc3, Sparkles, Star } from 'lucide-react';
import { BILI_BADGE_META } from '../../../shared/badges';
import type { AvatarRequest } from '../../../shared/qrArt';
import {
  formatSongCommand,
  getSongPrices,
  getUniversalGiftSignature,
  priceLabel,
  songPriceSignature,
} from '../../../shared/songs';
import type { SingerProfile, SongItem } from '../../types';
import { QrArtBox } from './QrArtBox';

export type ShowcasePoolKind = 'featured' | 'new' | 'free' | 'all';

export interface ShowcaseEntry {
  song: SongItem;
  pool: ShowcasePoolKind;
  poolLabel: string;
}

export const SHOWCASE_INTERVAL_MS = 6_000;

interface PoolBucket {
  pool: ShowcasePoolKind;
  poolLabel: string;
  items: SongItem[];
  cursor: number;
}

function deterministicShuffle(items: readonly SongItem[]): SongItem[] {
  if (items.length <= 2) return [...items];
  const scored = items.map((song, idx) => {
    let h = 0x811c9dc5 ^ idx;
    for (let i = 0; i < song.id.length; i++) {
      h = Math.imul(h ^ song.id.charCodeAt(i), 0x01000193);
    }
    return { song, key: h >>> 0 };
  });
  scored.sort((a, b) => a.key - b.key);
  return scored.map((entry) => entry.song);
}

/**
 * Builds an interleaved showcase rotation across Featured / New / Free pools.
 * - Skips empty pools automatically.
 * - Deterministically shuffles each pool so large catalogs rotate beyond short titles.
 * - Falls back to the full catalog when all three pools are empty.
 * - Avoids placing the same song in adjacent slots (including wrap-around).
 */
export function buildShowcaseQueue(songs: readonly SongItem[]): ShowcaseEntry[] {
  if (songs.length === 0) return [];

  const uniqueCount = new Set(songs.map((s) => s.id)).size;

  const rawBuckets: PoolBucket[] = [
    {
      pool: 'featured',
      poolLabel: '代表作',
      items: deterministicShuffle(songs.filter((s) => Boolean(s.isFeatured))),
      cursor: 0,
    },
    {
      pool: 'new',
      poolLabel: '新学',
      items: deterministicShuffle(songs.filter((s) => Boolean(s.isNew))),
      cursor: 0,
    },
    {
      pool: 'free',
      poolLabel: '免费可点',
      items: deterministicShuffle(songs.filter((s) => getSongPrices(s).length === 0)),
      cursor: 0,
    },
  ];

  const active = rawBuckets.filter((b) => b.items.length > 0);
  if (active.length === 0) {
    active.push({
      pool: 'all',
      poolLabel: '歌单推荐',
      items: deterministicShuffle(songs),
      cursor: 0,
    });
  }

  if (uniqueCount <= 1) {
    return [
      {
        song: active[0].items[0],
        pool: active[0].pool,
        poolLabel: active[0].poolLabel,
      },
    ];
  }

  const maxBucketLen = Math.max(...active.map((b) => b.items.length));
  const targetSteps = Math.min(Math.max(maxBucketLen * active.length, active.length * 2), 2_400);
  const queue: ShowcaseEntry[] = [];

  for (let step = 0; step < targetSteps; step++) {
    const bucket = active[step % active.length];
    const prevId = queue.length > 0 ? queue[queue.length - 1].song.id : null;
    let chosen: SongItem | null = null;
    for (let offset = 0; offset < bucket.items.length; offset++) {
      const idx = (bucket.cursor + offset) % bucket.items.length;
      const candidate = bucket.items[idx];
      if (candidate.id !== prevId) {
        chosen = candidate;
        bucket.cursor = (idx + 1) % bucket.items.length;
        break;
      }
    }
    if (chosen) {
      queue.push({
        song: chosen,
        pool: bucket.pool,
        poolLabel: bucket.poolLabel,
      });
    }
  }

  // Prevent wrap-around adjacent duplicate when looping back to index 0
  if (queue.length > 1 && queue[queue.length - 1].song.id === queue[0].song.id) {
    queue.pop();
  }

  return queue;
}

export interface ShowcaseWidgetProps {
  singer: SingerProfile;
  volume?: number;
  url: string;
  requestAvatar?: AvatarRequest;
  intervalMs?: number;
}

function poolPillStyle(pool: ShowcasePoolKind, accent: string) {
  if (pool === 'featured') {
    return { backgroundColor: '#FFF3DC', color: '#9D5708' };
  }
  if (pool === 'new') {
    return { backgroundColor: '#E6F7EF', color: '#16724D' };
  }
  if (pool === 'free') {
    return { backgroundColor: 'rgba(255, 255, 255, 0.88)', color: accent };
  }
  return { backgroundColor: 'rgba(255, 255, 255, 0.86)', color: '#384152' };
}

export function ShowcaseWidget({
  singer,
  volume,
  url,
  requestAvatar,
  intervalMs = SHOWCASE_INTERVAL_MS,
}: ShowcaseWidgetProps) {
  const queue = useMemo(() => buildShowcaseQueue(singer.songs), [singer.songs]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [queue]);

  useEffect(() => {
    if (queue.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % queue.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [queue.length, intervalMs]);

  const current = queue.length > 0 ? queue[index % queue.length] : null;
  const [washA, washB, washC] = singer.theme.causticColors;
  const cardBackground = `
    radial-gradient(circle at 8% 18%, ${washA}96 0%, transparent 48%),
    radial-gradient(circle at 92% 84%, ${washC}8E 0%, transparent 50%),
    radial-gradient(circle at 54% 10%, ${washB}6E 0%, transparent 44%),
    ${singer.theme.bgPage}EC
  `;

  const universalGiftSignature = useMemo(
    () => (singer.hideGiftIconsByDefault ? getUniversalGiftSignature(singer.songs) : null),
    [singer.hideGiftIconsByDefault, singer.songs]
  );
  const tags = current ? getSongPrices(current.song) : [];
  const isUniversalGift = Boolean(
    current && universalGiftSignature && songPriceSignature(current.song) === universalGiftSignature
  );
  const giftText = current && !isUniversalGift ? priceLabel(current.song) : '';
  const showFreePill = Boolean(current && tags.length === 0 && current.pool !== 'free');
  const firstBadgeMeta = tags.length > 0 ? BILI_BADGE_META[tags[0].type] : null;
  const copyPrefix = singer.copyPrefix || '点歌 ';
  const commandText = current
    ? formatSongCommand(copyPrefix, current.song)
    : `${copyPrefix}歌名`;

  return (
    <aside
      className="obs-widget-card"
      data-obs-layout="showcase"
      data-showcase-index={index}
      aria-label={`${singer.name} OBS 轮播橱窗挂件`}
      style={{
        width: 536,
        minHeight: 196,
        maxWidth: '100%',
        padding: '16px 18px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        display: 'flex',
        alignItems: 'center',
        gap: 16,
      }}
    >
      {/* Pearl vinyl disc */}
      <div
        aria-hidden="true"
        style={{
          width: 92,
          height: 92,
          flexShrink: 0,
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <div
          className="obs-vinyl-disc"
          style={{
            width: 92,
            height: 92,
            borderRadius: '50%',
            background: `
              repeating-radial-gradient(
                circle at center,
                rgba(255, 255, 255, 0.08) 0px,
                rgba(255, 255, 255, 0.08) 1px,
                transparent 1px,
                transparent 4.5px
              ),
              conic-gradient(
                from 35deg,
                #252c3f,
                #3a435d 18%,
                #1f2536 38%,
                #434e6b 58%,
                #202738 78%,
                #252c3f 100%
              )
            `,
            boxShadow:
              '0 10px 22px rgba(24, 30, 44, 0.24), inset 0 0 0 1.5px rgba(255, 255, 255, 0.28)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: `radial-gradient(circle at 30% 30%, #ffffff, ${washA} 60%, ${singer.theme.accent})`,
              border: '2px solid rgba(255, 255, 255, 0.9)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: '#1f2430',
                boxShadow: '0 0 0 2px rgba(255, 255, 255, 0.85)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Song info column */}
      <div style={{ minWidth: 0, flex: 1 }}>
        {current ? (
          <div key={`${current.pool}:${current.song.id}:${index}`} className="obs-showcase-enter">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
              }}
            >
              <span
                data-showcase-pool={current.pool}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 9px',
                  borderRadius: 999,
                  ...poolPillStyle(current.pool, singer.theme.accent),
                }}
              >
                {current.pool === 'featured' && (
                  <Star style={{ width: 10, height: 10, fill: 'currentColor' }} />
                )}
                {current.pool === 'new' && <Sparkles style={{ width: 10, height: 10 }} />}
                {current.pool !== 'featured' && current.pool !== 'new' && (
                  <Disc3 style={{ width: 10, height: 10 }} />
                )}
                {current.poolLabel}
              </span>

              {giftText ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 999,
                    backgroundColor: firstBadgeMeta?.bgTint ?? 'rgba(35, 40, 52, 0.08)',
                    color: firstBadgeMeta?.color ?? '#384152',
                  }}
                >
                  {giftText}
                </span>
              ) : showFreePill ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 999,
                    backgroundColor: 'rgba(255, 255, 255, 0.78)',
                    color: '#2B6E52',
                  }}
                >
                  免费
                </span>
              ) : null}
            </div>

            <div
              className="obs-serif obs-clamp-2"
              data-showcase-title={current.song.title}
              style={{
                fontSize: 22,
                fontWeight: 600,
                lineHeight: 1.24,
                letterSpacing: '0.02em',
                color: '#1F2430',
                marginTop: 8,
              }}
            >
              {current.song.title}
            </div>

            <div
              className="obs-truncate"
              style={{
                fontSize: 13,
                fontWeight: 500,
                color: '#495264',
                marginTop: 4,
              }}
            >
              {current.song.artist ? `原唱 · ${current.song.artist}` : singer.name}
            </div>

            <div
              className="obs-truncate"
              style={{
                marginTop: 10,
                padding: '5px 10px',
                borderRadius: 10,
                backgroundColor: 'rgba(255, 255, 255, 0.76)',
                fontSize: 11.5,
                color: '#343C4E',
              }}
            >
              弹幕发送「{commandText}」
            </div>
          </div>
        ) : (
          <div style={{ color: '#495264', fontSize: 13 }}>
            <div className="obs-serif" style={{ fontSize: 19, fontWeight: 600, color: '#1F2430' }}>
              {singer.name}
            </div>
            <div style={{ marginTop: 6 }}>歌单筹备中，扫码查看最新曲目</div>
          </div>
        )}
      </div>

      {/* Stable QR code (does not redraw on song switch) */}
      <QrArtBox
        singer={singer}
        url={url}
        size={134}
        volume={volume}
        requestAvatar={requestAvatar}
        borderRadius={16}
        padding={6}
      />
    </aside>
  );
}
