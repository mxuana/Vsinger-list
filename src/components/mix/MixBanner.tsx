import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Disc3, Plus, Sparkles, X } from 'lucide-react';
import { getUniversalGiftSignature, priceLabel, songPriceSignature } from '../../../shared/songs';
import { TRIO_WINDOW_MS, trioSlot } from '../../../shared/trio';
import type { SingerProfile, SongItem } from '../../types';

export type ActiveViewerIntent =
  | {
      kind: 'mix';
      singerId: string;
      ids: string[];
      note: string;
    }
  | {
      kind: 'trio';
      singerId: string;
      slot: number;
      ids: string[];
    };

interface MixBannerProps {
  singer: SingerProfile;
  intent: ActiveViewerIntent;
  mixIdSet: ReadonlySet<string>;
  onCopySong: (song: SongItem, event: React.MouseEvent<HTMLButtonElement>) => void;
  onImportMix: (songs: SongItem[], note: string) => void;
  onToggleMix: (song: SongItem) => void;
  onDismiss: () => void;
}

export const MixBanner: React.FC<MixBannerProps> = ({
  singer,
  intent,
  mixIdSet,
  onCopySong,
  onImportMix,
  onToggleMix,
  onDismiss,
}) => {
  const [nowSlot, setNowSlot] = useState(() => trioSlot(Date.now()));

  useEffect(() => {
    if (intent.kind !== 'trio') return;
    const now = Date.now();
    const cur = trioSlot(now);
    setNowSlot(cur);
    if (intent.slot < cur) return;
    const nextBoundary = (intent.slot + 1) * TRIO_WINDOW_MS;
    const delay = Math.max(250, nextBoundary - now + 100);
    const timer = window.setTimeout(() => {
      setNowSlot(trioSlot(Date.now()));
    }, Math.min(delay, TRIO_WINDOW_MS + 1000));
    return () => window.clearTimeout(timer);
  }, [intent]);

  const { resolvedSongs, missingCount } = useMemo(() => {
    const byId = new Map<string, SongItem>();
    for (const s of singer.songs) byId.set(s.id, s);
    const found: SongItem[] = [];
    let missing = 0;
    for (const id of intent.ids) {
      const hit = byId.get(id);
      if (hit) found.push(hit);
      else missing++;
    }
    return { resolvedSongs: found, missingCount: missing };
  }, [singer.songs, intent.ids]);

  const universalGiftSignature = useMemo(
    () => (singer.hideGiftIconsByDefault ? getUniversalGiftSignature(singer.songs) : null),
    [singer.hideGiftIconsByDefault, singer.songs]
  );

  const isStaleTrio = intent.kind === 'trio' && intent.slot < nowSlot;
  const brandColor = `var(--ty-rose, ${singer.theme.accent})`;

  return (
    <section
      aria-label={intent.kind === 'mix' ? '朋友分享的私藏磁带' : '今夜三选一推荐'}
      className="mix-banner mt-3.5"
      style={{
        background: singer.theme.noticeGradient,
        border: `1px solid ${singer.theme.noticeBorder}`,
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/85"
            style={{ color: brandColor }}
          >
            {intent.kind === 'mix' ? <Disc3 className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display-serif text-[15.5px] font-semibold text-[var(--text-primary)]">
                {intent.kind === 'mix'
                  ? `朋友安利的私藏磁带 · ${resolvedSongs.length} 首`
                  : '今夜三选一'}
              </h2>
              {isStaleTrio && (
                <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] ring-1 ring-black/8">
                  上一轮推荐
                </span>
              )}
              {missingCount > 0 && (
                <span className="text-[11.5px] text-[var(--text-secondary)]">
                  另有 {missingCount} 首已不在当前歌单
                </span>
              )}
            </div>

            {intent.kind === 'mix' && intent.note && (
              <p className="mt-1 text-[13px] text-[var(--text-primary)]/90">“{intent.note}”</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {intent.kind === 'mix' && resolvedSongs.length > 0 && (
            <button
              type="button"
              onClick={() => onImportMix(resolvedSongs, intent.note)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: brandColor }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>导入我的待点夹</span>
            </button>
          )}
          <button
            type="button"
            aria-label="关闭推荐条"
            onClick={onDismiss}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/80 text-[var(--text-secondary)] transition-colors hover:bg-white hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {resolvedSongs.length === 0 ? (
        <p className="mt-2.5 text-[12.5px] text-[var(--text-secondary)]">
          这份推荐里的曲目目前都已下架，试试从下方歌单里重新挑选吧。
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {resolvedSongs.map((song) => {
            const inMix = mixIdSet.has(song.id);
            const isUniversal = Boolean(
              universalGiftSignature && songPriceSignature(song) === universalGiftSignature
            );
            const tierLabel = isUniversal ? '' : priceLabel(song);
            return (
              <div
                key={song.id}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/92 py-1 pr-1.5 pl-3 text-[12.5px] shadow-[0_2px_8px_rgba(28,34,48,0.05)] ring-1 ring-black/[0.06]"
              >
                <button
                  type="button"
                  onClick={(e) => onCopySong(song, e)}
                  className="relative inline-flex min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-full text-left text-[var(--text-primary)] hover:text-[var(--accent)]"
                  title={`点击复制单首点歌指令：${song.title}`}
                >
                  <span className="truncate font-medium">{song.title}</span>
                  {song.artist && (
                    <span
                      className="truncate text-[11px]"
                      style={{ color: `var(--ty-sub, ${singer.theme.artistTint})` }}
                    >
                      {song.artist}
                    </span>
                  )}
                  {tierLabel && (
                    <span className="shrink-0 rounded-full bg-black/[0.05] px-1.5 py-[1px] text-[10px] text-[var(--text-secondary)]">
                      {tierLabel}
                    </span>
                  )}
                  <Copy className="h-3 w-3 shrink-0 opacity-60" />
                </button>

                <button
                  type="button"
                  aria-label={inMix ? `移出待点夹 ${song.title}` : `加入待点夹 ${song.title}`}
                  aria-pressed={inMix}
                  onClick={() => onToggleMix(song)}
                  className="ml-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors"
                  style={{
                    backgroundColor: inMix ? brandColor : singer.theme.accentSoft,
                    color: inMix ? '#FFFFFF' : brandColor,
                  }}
                >
                  <Plus className={`h-3 w-3 transition-transform ${inMix ? 'rotate-45' : ''}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
