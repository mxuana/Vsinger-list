import { useEffect, useMemo, useRef, useState } from 'react';
import { BILI_BADGE_META } from '../../../shared/badges';
import type { AvatarRequest } from '../../../shared/qrArt';
import {
  getSongPrices,
  getUniversalGiftSignature,
  priceLabel,
  songPriceSignature,
} from '../../../shared/songs';
import {
  buildTrioUrl,
  pickTrio,
  TRIO_WINDOW_MS,
  trioSlot,
} from '../../../shared/trio';
import type { SingerProfile, SongItem } from '../../types';
import { QrArtBox } from './QrArtBox';

export interface TrioClock {
  slot: number;
  remainingMs: number;
  ratio: number;
  formatted: string;
}

export interface TrioRound {
  slot: number;
  remainingMs: number;
  ratio: number;
  formatted: string;
  songs: SongItem[];
  qrUrl: string;
}

const CHOICE_LABELS = ['A', 'B', 'C'] as const;

export function computeTrioClock(now: number): TrioClock {
  const slot = trioSlot(now);
  const nextBoundary = (slot + 1) * TRIO_WINDOW_MS;
  const remainingMs = Math.max(0, Math.min(TRIO_WINDOW_MS, nextBoundary - now));
  const ratio = remainingMs / TRIO_WINDOW_MS;
  const totalSeconds = Math.min(300, Math.max(0, Math.ceil(remainingMs / 1000)));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return { slot, remainingMs, ratio, formatted };
}

export function computeTrioRound(
  singerId: string,
  songs: readonly SongItem[],
  baseUrl: string,
  now: number
): TrioRound {
  const clock = computeTrioClock(now);
  const picked = pickTrio(singerId, songs, clock.slot);
  const qrUrl =
    picked.length > 0
      ? buildTrioUrl(baseUrl, {
          singerId,
          slot: clock.slot,
          ids: picked.map((s) => s.id),
        })
      : baseUrl;
  return { ...clock, songs: picked, qrUrl };
}

interface TrioCountdownProps {
  slot: number;
  accent: string;
  now: () => number;
  onSlotChange: (nextSlot: number) => void;
}

/**
 * Isolated countdown bar and MM:SS readout.
 * Updates DOM refs directly so QR code and song rows never re-render per tick.
 */
function TrioCountdown({ slot, accent, now, onSlotChange }: TrioCountdownProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const initialClock = computeTrioClock(now());
  const lastFormattedRef = useRef(initialClock.formatted);
  const onSlotChangeRef = useRef(onSlotChange);
  const nowRef = useRef(now);
  onSlotChangeRef.current = onSlotChange;
  nowRef.current = now;

  useEffect(() => {
    const sync = () => {
      const clock = computeTrioClock(nowRef.current());
      if (clock.slot !== slot) {
        onSlotChangeRef.current(clock.slot);
        return;
      }
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${clock.ratio.toFixed(5)})`;
      }
      if (textRef.current && clock.formatted !== lastFormattedRef.current) {
        lastFormattedRef.current = clock.formatted;
        textRef.current.textContent = clock.formatted;
      }
    };

    sync();

    const currentMs = nowRef.current();
    const untilNextSlot = Math.max(
      16,
      (slot + 1) * TRIO_WINDOW_MS - currentMs + 16
    );
    const boundaryTimer = setTimeout(sync, untilNextSlot);
    const tickTimer = setInterval(sync, 250);

    return () => {
      clearTimeout(boundaryTimer);
      clearInterval(tickTimer);
    };
  }, [slot]);

  return (
    <div style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span
            className="obs-serif"
            style={{
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: '0.03em',
              color: '#1F2430',
            }}
          >
            今夜三选一
          </span>
          <span style={{ fontSize: 12, color: '#535B6C' }}>每 5 分钟换一轮</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: '#535B6C' }}>本轮剩余</span>
          <span
            ref={textRef}
            data-trio-countdown="true"
            className="obs-tabular"
            style={{
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: accent,
              fontFamily: 'Inter, ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          >
            {initialClock.formatted}
          </span>
        </div>
      </div>

      <div
        className="obs-progress-track"
        aria-hidden="true"
        style={{ height: 5, marginTop: 8 }}
      >
        <div
          ref={barRef}
          data-trio-bar="true"
          className="obs-progress-fill obs-progress-fill-trio"
          style={{
            backgroundColor: accent,
            transform: `scaleX(${initialClock.ratio.toFixed(5)})`,
          }}
        />
      </div>
    </div>
  );
}

export interface TrioWidgetProps {
  singer: SingerProfile;
  volume?: number;
  url: string;
  requestAvatar?: AvatarRequest;
  now?: () => number;
}

export function TrioWidget({
  singer,
  volume,
  url,
  requestAvatar,
  now = Date.now,
}: TrioWidgetProps) {
  const [slot, setSlot] = useState(() => trioSlot(now()));

  const { picked, qrUrl } = useMemo(() => {
    const songs = pickTrio(singer.id, singer.songs, slot);
    const nextUrl =
      songs.length > 0
        ? buildTrioUrl(url, {
            singerId: singer.id,
            slot,
            ids: songs.map((s) => s.id),
          })
        : url;
    return { picked: songs, qrUrl: nextUrl };
  }, [singer.id, singer.songs, slot, url]);

  const universalGiftSignature = useMemo(
    () => (singer.hideGiftIconsByDefault ? getUniversalGiftSignature(singer.songs) : null),
    [singer.hideGiftIconsByDefault, singer.songs]
  );

  const [washA, washB, washC] = singer.theme.causticColors;
  const cardBackground = `
    radial-gradient(circle at 10% 14%, ${washA}94 0%, transparent 48%),
    radial-gradient(circle at 90% 88%, ${washC}8C 0%, transparent 52%),
    radial-gradient(circle at 58% 12%, ${washB}68 0%, transparent 44%),
    ${singer.theme.bgPage}EC
  `;

  return (
    <aside
      className="obs-widget-card"
      data-obs-layout="trio"
      data-trio-slot={slot}
      aria-label={`${singer.name} OBS 今夜三选一挂件`}
      style={{
        width: 576,
        minHeight: 296,
        maxWidth: '100%',
        padding: '16px 18px 16px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <TrioCountdown
        slot={slot}
        accent={singer.theme.accent}
        now={now}
        onSlotChange={setSlot}
      />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flex: 1,
          minHeight: 0,
        }}
      >
        <div
          key={slot}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          {picked.length > 0 ? (
            picked.map((song, idx) => {
              const tags = getSongPrices(song);
              const isUniversalGift = Boolean(
                universalGiftSignature && songPriceSignature(song) === universalGiftSignature
              );
              const giftText = isUniversalGift ? '' : priceLabel(song);
              const badgeMeta = tags.length > 0 ? BILI_BADGE_META[tags[0].type] : null;
              return (
                <div
                  key={song.id}
                  data-trio-song-id={song.id}
                  className="obs-trio-row"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 11,
                    padding: '9px 12px',
                    borderRadius: 14,
                    backgroundColor: 'rgba(255, 255, 255, 0.82)',
                    border: '1px solid rgba(31, 36, 48, 0.06)',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      flexShrink: 0,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#ffffff',
                      backgroundColor: singer.theme.accent,
                      boxShadow: '0 4px 10px rgba(31, 36, 48, 0.14)',
                    }}
                  >
                    {CHOICE_LABELS[idx]}
                  </span>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      className="obs-serif obs-truncate"
                      style={{
                        fontSize: 16,
                        fontWeight: 600,
                        color: '#1F2430',
                        lineHeight: 1.25,
                      }}
                    >
                      {song.title}
                    </div>
                    {song.artist && (
                      <div
                        className="obs-truncate"
                        style={{
                          fontSize: 11.5,
                          color: '#535B6C',
                          marginTop: 2,
                        }}
                      >
                        {song.artist}
                      </div>
                    )}
                  </div>

                  {giftText ? (
                    <span
                      style={{
                        flexShrink: 0,
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 999,
                        backgroundColor: badgeMeta?.bgTint ?? 'rgba(35, 40, 52, 0.08)',
                        color: badgeMeta?.color ?? '#384152',
                      }}
                    >
                      {giftText}
                    </span>
                  ) : tags.length === 0 ? (
                    <span
                      style={{
                        flexShrink: 0,
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 999,
                        backgroundColor: '#E9F7F0',
                        color: '#1B6F4B',
                      }}
                    >
                      免费
                    </span>
                  ) : null}
                </div>
              );
            })
          ) : (
            <div
              style={{
                padding: '18px 14px',
                borderRadius: 14,
                backgroundColor: 'rgba(255, 255, 255, 0.78)',
                fontSize: 13,
                color: '#495264',
                textAlign: 'center',
              }}
            >
              曲库暂未收录歌曲
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <QrArtBox
            singer={singer}
            url={qrUrl}
            size={152}
            volume={volume}
            requestAvatar={requestAvatar}
            borderRadius={16}
            padding={6}
          />
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 500,
              color: '#343C4E',
              textAlign: 'center',
              lineHeight: 1.35,
            }}
          >
            <div>扫码直达本轮三首</div>
            <div style={{ fontSize: 10.5, color: '#5C6475' }}>{singer.name}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
