import React, { type CSSProperties } from 'react';
import { Check, Star } from 'lucide-react';
import { SongItem } from '../types';
import { SongBadges } from './BiliBadge';
import { STYLE_DOT_COLOR, getStyleDotColor } from '../../shared/styles';

export { STYLE_DOT_COLOR, getStyleDotColor };

interface SongRowProps {
  song: SongItem;
  accent: string;
  accentSoft: string;
  artistTint: string;
  isHighlighted: boolean;
  isCopied: boolean;
  onSelect: (song: SongItem) => void;
}

/**
 * 统一轻量原生按钮曲目行：
 * - Hover 高亮完全交给纯 CSS ::before，鼠标快速扫过千首曲库 0 次 React 重渲染
 * - 复制反馈采用绝对定位覆盖，不改变徽章宽度、不引起歌名重新换行或 Grid 跳动
 */
export const SongRow: React.FC<SongRowProps> = React.memo(
  ({ song, accent, accentSoft, artistTint, isHighlighted, isCopied, onSelect }) => {
    const dotColor = getStyleDotColor(song.style, accent);

    return (
      <button
        data-song-id={song.id}
        data-highlighted={isHighlighted ? 'true' : undefined}
        type="button"
        onClick={() => onSelect(song)}
        className="song-cell-opt song-row group flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1 text-left outline-none select-none"
        style={{ '--row-soft': accentSoft } as CSSProperties}
      >
        {/* Left: Style Dot + Title + Artist */}
        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2 pr-1.5">
          <span
            aria-hidden="true"
            className="song-row-dot h-[5px] w-[5px] shrink-0 rounded-full opacity-50 transition-opacity duration-150"
            style={{ backgroundColor: dotColor }}
          />

          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
            <span className="song-row-title wrap-anywhere text-[15px] font-medium tracking-[0.01em] text-[var(--text-primary)] transition-colors duration-150">
              {song.title}
            </span>

            {song.artist && (
              <span
                className="min-w-0 wrap-anywhere text-[12px] font-normal"
                style={{ color: artistTint }}
              >
                {song.artist}
              </span>
            )}
          </div>
        </div>

        {/* Right: Stable badge slot; copied pill overlays without altering layout width */}
        <div className="relative z-10 flex max-w-[46%] shrink-0 flex-wrap items-center justify-end gap-1">
          <span className={`inline-flex flex-wrap items-center justify-end gap-1 transition-opacity duration-150 ${isCopied ? 'opacity-0' : 'opacity-100'}`}>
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

            <SongBadges song={song} />
          </span>

          {isCopied && (
            <span
              className="check-pop pointer-events-none absolute right-0 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-[2px] text-[11px] font-medium whitespace-nowrap shadow-xs ring-1 ring-black/6"
              style={{ color: accent }}
            >
              <Check className="h-3 w-3 stroke-[2.5]" />
              <span>已复制</span>
            </span>
          )}
        </div>
      </button>
    );
  }
);
