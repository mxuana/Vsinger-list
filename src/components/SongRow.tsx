import React from 'react';
import { motion } from 'framer-motion';
import { Check, Pencil } from 'lucide-react';
import { SongItem } from '../types';
import { BILI_BADGE_META } from './BiliBadge';

export const STYLE_DOT_COLOR: Record<string, string> = {
  温柔抒情: '#7B9CE8',
  流行: '#6388C4',
  流行热歌: '#F28BA8',
  古风: '#4BAFA0',
  古风国风: '#4BAFA0',
  古风戏腔: '#4BAFA0',
  民谣: '#D99B58',
  民谣故事: '#E5A45C',
  日系: '#A688E8',
  '日系 ACG': '#A688E8',
  '动漫 ACG': '#9682DE',
  游戏: '#528BC9',
  V家: '#63B5C9',
  童年回忆: '#E3A468',
  欧美英文: '#5AAED8',
  红歌经典: '#E06D6D',
  空灵治愈: '#84B8E8',
  粤语经典: '#C9846B',
};

export function getStyleDotColor(style: string, fallback: string): string {
  return STYLE_DOT_COLOR[style] || fallback;
}

interface SongRowProps {
  song: SongItem;
  accent: string;
  accentSoft: string;
  artistTint: string;
  isHovered: boolean;
  isHighlighted: boolean;
  isCopied: boolean;
  editMode?: boolean;
  selectMode?: boolean;
  isSelected?: boolean;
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
    editMode = false,
    selectMode = false,
    isSelected = false,
    disableLayoutAnim = false,
    onHover,
    onSelect,
  }) => {
    const badgeMeta = song.price ? BILI_BADGE_META[song.price.type] : null;
    const dotColor = getStyleDotColor(song.style, accent);

    const innerContent = (
      <>
        {/* Magnetic Shared-Layout Spotlight Pill (small catalogs) OR instant CSS glow (1000+ catalogs) */}
        {!disableLayoutAnim && (isHovered || isHighlighted || isSelected) && (
          <motion.span
            layoutId={isSelected ? undefined : 'song-magnetic-pill'}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{
              backgroundColor: isSelected
                ? `${accent}1A`
                : isHighlighted
                  ? `${accent}20`
                  : accentSoft,
              boxShadow:
                isSelected || isHighlighted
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

        {/* Left: Multi-Select Checkbox OR Delicate Style Jewel Dot + Title + Artist */}
        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2 pr-1.5">
          {selectMode ? (
            <span
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors"
              style={{
                backgroundColor: isSelected ? accent : '#FFFFFF',
                borderColor: isSelected ? accent : 'rgba(35,40,52,0.22)',
              }}
            >
              {isSelected && <Check className="h-3 w-3 stroke-[2.6] text-white" />}
            </span>
          ) : (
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
          )}

          <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span
              className="shrink-0 truncate text-[15px] font-medium tracking-[0.01em] transition-colors duration-150"
              style={{
                maxWidth: song.artist ? '72%' : '100%',
                color: isHovered || isHighlighted ? accent : 'var(--text-primary)',
              }}
            >
              {song.title}
            </span>

            {song.artist && (
              <span
                className="min-w-0 truncate text-[12px] font-normal transition-opacity duration-150"
                style={{
                  color: artistTint,
                  opacity: isHovered ? 0.94 : 0.68,
                }}
              >
                {song.artist}
              </span>
            )}
          </div>
        </div>

        {/* Right: Optical-calibrated Badges / Micro Equalizer → Check */}
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {isCopied ? (
            <span
              className="inline-flex items-center gap-1 text-[11.5px] font-medium"
              style={{ color: accent }}
            >
              <Check className="h-3.5 w-3.5 stroke-[2.4]" />
            </span>
          ) : (
            <>
              {song.isNew && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#E8F8F0] px-1.5 py-[2px] text-[10px] font-semibold tracking-wide text-[#1D8A5E]"
                  title="近期新学曲目"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#24B47E]" />
                  <span>新学</span>
                </span>
              )}

              {badgeMeta && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5"
                  style={{
                    backgroundColor: badgeMeta.bgTint,
                    color: badgeMeta.color,
                  }}
                  title={song.price?.label || badgeMeta.name}
                >
                  <img
                    src={badgeMeta.iconSrc}
                    alt={badgeMeta.name}
                    className="h-3.5 w-3.5 shrink-0 object-contain"
                    loading="lazy"
                    draggable={false}
                  />
                  {song.price?.type === 'sc' && song.price.label && (
                    <span className="font-mono-num text-[10px] font-medium leading-none">
                      {song.price.label.replace(/^SC\s*/i, '')}
                    </span>
                  )}
                </span>
              )}

              {!editMode && isHovered && !badgeMeta && !song.isNew && (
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

              {editMode && (
                <Pencil
                  className="ml-0.5 h-3 w-3 opacity-40 transition-opacity group-hover:opacity-100"
                  style={{ color: accent }}
                />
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
          className="song-cell-opt group relative flex h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-2.5 text-left outline-none select-none transition-colors duration-150 active:scale-[0.985]"
          style={{
            backgroundColor: isSelected
              ? `${accent}1A`
              : isHighlighted
                ? `${accent}20`
                : isHovered
                  ? accentSoft
                  : 'transparent',
            boxShadow:
              isSelected || isHighlighted ? `inset 0 0 0 1.5px ${accent}66` : 'none',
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
        className="group relative flex h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-2.5 text-left outline-none select-none"
      >
        {innerContent}
      </motion.button>
    );
  }
);
