import React, { type CSSProperties } from 'react';
import { Check, Plus, Star } from 'lucide-react';
import { SongItem } from '../types';
import { BILI_BADGE_META, SongBadges } from './BiliBadge';
import { getSongPrices, songPriceSignature } from '../../shared/songs';
import { findSongHighlightRanges } from '../../shared/pinyin';
import { STYLE_DOT_COLOR, getStyleDotColor } from '../../shared/styles';
import type { SignatureMarkKind } from '../data/presentation';

export { STYLE_DOT_COLOR, getStyleDotColor };

const SignatureMarkIcon: React.FC<{ kind: SignatureMarkKind; color: string }> = ({ kind, color }) => {
  switch (kind) {
    case 'paw':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mark-pop h-3.5 w-3.5 shrink-0" style={{ color }} fill="currentColor">
          <ellipse cx="12" cy="15.2" rx="5.2" ry="4.3" />
          <circle cx="6.2" cy="10.2" r="2.1" />
          <circle cx="10" cy="7.3" r="2.2" />
          <circle cx="14.2" cy="7.3" r="2.2" />
          <circle cx="17.8" cy="10.2" r="2.1" />
        </svg>
      );
    case 'sun':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mark-pop h-3.5 w-3.5 shrink-0" style={{ color }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />
          <path d="M12 2.8v2.4M12 18.8v2.4M4.8 12H2.4M21.6 12h-2.4M6.9 6.9 5.2 5.2M18.8 18.8l-1.7-1.7M17.1 6.9l1.7-1.7M5.2 18.8l1.7-1.7" />
        </svg>
      );
    case 'rain':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mark-pop h-3.5 w-3.5 shrink-0" style={{ color }} fill="currentColor">
          <path d="M12 3.2C9.2 7.5 6.4 10.9 6.4 14.3a5.6 5.6 0 1 0 11.2 0c0-3.4-2.8-6.8-5.6-11.1Z" />
        </svg>
      );
    case 'moon':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mark-pop h-3.5 w-3.5 shrink-0" style={{ color }} fill="currentColor">
          <path d="M19.2 14.7A7.4 7.4 0 0 1 9.3 4.8a7.6 7.6 0 1 0 9.9 9.9Z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="mark-pop h-3.5 w-3.5 shrink-0" style={{ color }} fill="currentColor">
          <path d="M10 17.5a3 3 0 1 1-2-2.83V6.8l10-2.1v8.8a3 3 0 1 1-2-2.83V7.3l-6 1.26v8.94Z" />
        </svg>
      );
  }
};

function renderHighlightedRanges(
  text: string,
  ranges: ReadonlyArray<[number, number]>,
  accentSoft: string
) {
  if (!ranges.length) return text;
  const out: React.ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < ranges.length; i++) {
    const [start, end] = ranges[i];
    if (start > cursor) out.push(text.slice(cursor, start));
    out.push(
      <mark
        key={i}
        className="rounded-[4px] px-[1.5px] text-inherit"
        style={{ backgroundColor: accentSoft }}
      >
        {text.slice(start, end)}
      </mark>
    );
    cursor = end;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

interface SongRowProps {
  song: SongItem;
  accent: string;
  accentSoft: string;
  artistTint: string;
  isHighlighted: boolean;
  isLastCopied: boolean;
  markKind?: SignatureMarkKind;
  highlightQuery?: string;
  hideGiftIcons?: boolean;
  universalGiftSignature?: string | null;
  inMix?: boolean;
  pickEnabled?: boolean;
  onSelect: (song: SongItem, event: React.MouseEvent<HTMLButtonElement>) => void;
  onToggleMix?: (song: SongItem) => void;
}

/**
 * 统一轻量双同级按钮曲目行：
 * - [data-song-id] 严格保留在原复制按钮上，绝不嵌套按钮
 * - Hover 高亮由共享玻璃琴键光斑（桌面）或纯 CSS 按下态（触控）承接，零列表级 React 重渲染
 * - 复制成功后行首留下唯一的主播「余韵印记」（小太阳 / 梅雨滴 / 新月 / 小猫爪），右侧徽章始终清晰不被遮挡
 * - 支持水彩搜歌静态高亮（兼容中文原文与拼音首字母）及零侵入待点夹加入按钮
 */
export const SongRow: React.FC<SongRowProps> = React.memo(
  ({
    song,
    accent,
    accentSoft,
    artistTint,
    isHighlighted,
    isLastCopied,
    markKind = 'note',
    highlightQuery = '',
    hideGiftIcons = false,
    universalGiftSignature = null,
    inMix = false,
    pickEnabled = false,
    onSelect,
    onToggleMix,
  }) => {
    const dotColor = getStyleDotColor(song.style, accent);
    const prices = getSongPrices(song);
    const isUniversalGift =
      hideGiftIcons &&
      Boolean(universalGiftSignature) &&
      songPriceSignature(song) === universalGiftSignature;
    const showPlainPrices = hideGiftIcons && !isUniversalGift && prices.length > 0;
    const showIconPrices = !hideGiftIcons && prices.length > 0;
    const hasRightBadges = Boolean(song.isFeatured || song.isNew || showPlainPrices || showIconPrices);
    const hl = highlightQuery
      ? findSongHighlightRanges(song.title, song.artist ?? '', highlightQuery)
      : null;
    const markColor = `var(--ty-rose, ${accent})`;

    return (
      <div
        className="mix-row song-cell-opt"
        data-picking={pickEnabled ? 'true' : undefined}
        data-in-mix={inMix ? 'true' : undefined}
      >
        <button
          data-song-id={song.id}
          data-highlighted={isHighlighted ? 'true' : undefined}
          data-last-copied={isLastCopied ? 'true' : undefined}
          type="button"
          onClick={(e) => onSelect(song, e)}
          className="song-row group relative flex min-h-[40px] w-full cursor-pointer items-center justify-between overflow-hidden rounded-xl px-2.5 py-1 text-left outline-none select-none"
          style={{ '--row-soft': accentSoft } as CSSProperties}
        >
          {/* Left: Style Dot (or unique 余韵印记 after copy) + Title + Artist */}
          <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2 pr-1.5">
            <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
              {isLastCopied ? (
                <SignatureMarkIcon kind={markKind} color={markColor} />
              ) : (
                <span
                  aria-hidden="true"
                  className="song-row-dot h-[5px] w-[5px] rounded-full opacity-60 transition-opacity duration-150"
                  style={{ backgroundColor: dotColor }}
                />
              )}
            </span>

            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
              <span className="song-row-title wrap-anywhere text-[15px] font-medium tracking-[0.01em] text-[var(--text-primary)] transition-colors duration-150">
                {hl ? renderHighlightedRanges(song.title, hl.title, accentSoft) : song.title}
              </span>

              {song.artist && (
                <span
                  className="min-w-0 wrap-anywhere text-[12px] font-normal"
                  style={{ color: `var(--ty-sub, ${artistTint})` }}
                >
                  {hl ? renderHighlightedRanges(song.artist, hl.artist, accentSoft) : song.artist}
                </span>
              )}
            </div>
          </div>

          {/* Right: Always-readable badges (never obscured by copy feedback) */}
          {hasRightBadges && (
            <div className="relative z-10 flex max-w-[46%] shrink-0 flex-wrap items-center justify-end gap-1">
              {song.isFeatured && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4E0] px-1.5 py-[2px] text-[10px] font-semibold tracking-wide text-[#B4690E] ring-1 ring-[#E9B949]/35"
                  title="主播代表作"
                >
                  <Star className="h-2.5 w-2.5 fill-current" />
                  <span>代表作</span>
                </span>
              )}

              {song.isNew && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#E8F8F0] px-1.5 py-[2px] text-[10px] font-semibold tracking-wide text-[#1D8A5E]"
                  title="近期新学曲目"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#24B47E]" />
                  <span>新学</span>
                </span>
              )}

              {showIconPrices && <SongBadges song={song} />}

              {showPlainPrices &&
                prices.map((tag) => {
                  const meta = BILI_BADGE_META[tag.type];
                  const text = tag.label || meta.name;
                  return (
                    <span
                      key={tag.type}
                      className="font-mono-num inline-flex items-center rounded-md px-1.5 py-[1px] text-[10.5px] font-medium whitespace-nowrap"
                      style={{
                        color: meta.color,
                        backgroundColor: meta.bgTint,
                      }}
                    >
                      {text}
                    </span>
                  );
                })}
            </div>
          )}
        </button>

        {onToggleMix && (
          <button
            type="button"
            aria-label={inMix ? `移出待点夹 ${song.title}` : `加入待点夹 ${song.title}`}
            aria-pressed={inMix}
            onClick={() => onToggleMix(song)}
            className="mix-add-btn"
            style={{ '--mix-accent': accent, '--mix-soft': accentSoft } as CSSProperties}
          >
            {inMix ? <Check className="h-3 w-3 stroke-[2.6]" /> : <Plus className="h-3 w-3 stroke-[2.4]" />}
          </button>
        )}
      </div>
    );
  }
);
