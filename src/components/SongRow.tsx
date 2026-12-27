import React from 'react';
import { motion } from 'framer-motion';
import { Check, Star } from 'lucide-react';
import { SongItem } from '../types';
import { getSongPrices } from '../../shared/songs';
import { SongBadges } from './BiliBadge';
import { STYLE_DOT_COLOR, getStyleDotColor } from '../../shared/styles';

export { STYLE_DOT_COLOR, getStyleDotColor };

interface SongRowProps {
  song: SongItem;
  accent: string;
  accentSoft: string;
  artistTint: string;
  isHovered: boolean;
  isHighlighted: boolean;
  isCopied: boolean;
  disableLayoutAnim?: boolean;
  onHover: (id: string | null) => void;
  onSelect: (song: SongItem) => void;
}

/**
 * React.memo 极致优化的歌曲行：
 * - 普通歌单（≤260 首）：完整 Framer Motion 磁吸光斑 + FLIP 重排动画
 * - 千首大曲库（>260 首）：零 JS 负担原生按钮 + content-visibility 虚拟化 + 仅重绘变化的 2 行，全程丝滑 60fps
 */
export const SongRow: React.FC<SongRowProps> = React.memo(
  ({
    song,
    accent,
    accentSoft,
    artistTint,
    isHovered,
    isHighlighted,
    isCopied,
    disableLayoutAnim = false,
    onHover,
    onSelect,
  }) => {
    const dotColor = getStyleDotColor(song.style, accent);

    const innerContent = (
      <>
        {isCopied && (
          <span
            aria-hidden="true"
            className="copy-sweep pointer-events-none absolute inset-0 rounded-xl"
            style={{
              backgroundColor: `${accent}24`,
              boxShadow: `inset 0 0 0 1px ${accent}55`,
            }}
          />
        )}

        {/* Magnetic Shared-Layout Spotlight Pill (small catalogs) OR instant CSS glow (1000+ catalogs) */}
        {!disableLayoutAnim && (isHovered || isHighlighted) && (
          <motion.span
            layoutId={'song-magnetic-pill'}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{
              backgroundColor: isHighlighted ? `${accent}20` : accentSoft,
              boxShadow: isHighlighted
                ? `inset 0 0 0 1.5px ${accent}66`
                : '0 3px 12px rgba(35, 40, 52, 0.04)',
            }}
            transition={{
              type: 'spring',
              stiffness: 480,
              damping: 36,
              mass: 0.6,
            }}
          />
        )}

        {/* Left: Delicate Style Jewel Dot + Title + Artist */}
        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2 pr-1.5">
          <span
            aria-hidden="true"
            className="h-[5px] w-[5px] shrink-0 rounded-full transition-transform duration-150"
            style={{
              backgroundColor: dotColor,
              opacity: isHovered || isHighlighted ? 1 : 0.48,
              transform: isHovered || isHighlighted ? 'scale(1.35)' : 'scale(1)',
              boxShadow: isHovered || isHighlighted ? `0 0 8px ${dotColor}99` : 'none',
            }}
          />

          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
            <span
              className="wrap-anywhere text-[15px] font-medium tracking-[0.01em] transition-colors duration-150"
              style={{
                color: isHovered || isHighlighted ? accent : 'var(--text-primary)',
              }}
            >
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

        {/* Right: Optical-calibrated Badges / Micro Equalizer → Check */}
        <div className="relative z-10 flex max-w-[46%] shrink-0 flex-wrap items-center justify-end gap-1">
          {isCopied ? (
            <span
              className="check-pop inline-flex items-center gap-1 rounded-full px-1.5 py-[2px] text-[11px] font-medium"
              style={{ color: accent, backgroundColor: `${accent}16` }}
            >
              <Check className="h-3 w-3 stroke-[2.6]" />
              <span>已复制</span>
            </span>
          ) : (
            <>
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

              {isHovered && !getSongPrices(song).length && !song.isNew && !song.isFeatured && (
                <span className="inline-flex h-3 items-end gap-[2px] pr-0.5" aria-hidden="true">
                  {[0.5, 1, 0.7].map((h, i) => (
                    <span
                      key={i}
                      className="eq-bar w-[2px] rounded-full"
                      style={{
                        height: `${Math.round(h * 11)}px`,
                        backgroundColor: dotColor,
                        animationDelay: `${i * 0.14}s`,
                        animationDuration: '0.68s',
                      }}
                    />
                  ))}
                </span>
              )}
            </>
          )}
        </div>
      </>
    );

    if (disableLayoutAnim) {
      return (
        <button
          data-song-id={song.id}
          type="button"
          onClick={() => onSelect(song)}
          onPointerEnter={() => onHover(song.id)}
          onPointerLeave={() => onHover(null)}
          className="song-cell-opt group relative flex min-h-[40px] w-full py-1 cursor-pointer items-center justify-between rounded-xl px-2.5 text-left outline-none select-none transition-all duration-150 hover:translate-x-[2px] active:scale-[0.98]"
          style={{
            backgroundColor: isHighlighted ? `${accent}20` : isHovered ? accentSoft : 'transparent',
            boxShadow: isHighlighted ? `inset 0 0 0 1.5px ${accent}66` : 'none',
          }}
        >
          {innerContent}
        </button>
      );
    }

    return (
      <motion.button
        data-song-id={song.id}
        layoutId={song.id}
        layout="position"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
        whileTap={{ scale: 0.982 }}
        transition={{
          layout: { type: 'spring', stiffness: 300, damping: 32, mass: 0.78 },
          opacity: { duration: 0.18 },
        }}
        type="button"
        onClick={() => onSelect(song)}
        onPointerEnter={() => onHover(song.id)}
        onPointerLeave={() => onHover(null)}
        className="group relative flex min-h-[40px] w-full py-1 cursor-pointer items-center justify-between rounded-xl px-2.5 text-left outline-none select-none"
      >
        {innerContent}
      </motion.button>
    );
  }
);
