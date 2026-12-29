import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  bingoLines,
  resolveStageSong,
  type PublicBingoState,
} from '../../../shared/liveStage';
import type { SingerProfile, SongItem } from '../../types';

export interface BingoTransition {
  newlyStampedCells: number[];
  newlyCompletedLines: number[];
  shouldCelebrate: boolean;
}

export function diffBingoTransition(
  prevMask: number | null,
  nextMask: number
): BingoTransition {
  const cleanNext = Number.isInteger(nextMask) ? nextMask & 0x1ff : 0;
  // First hydration renders existing board statically without replaying historical animations.
  if (prevMask === null) {
    return {
      newlyStampedCells: [],
      newlyCompletedLines: [],
      shouldCelebrate: false,
    };
  }
  const cleanPrev = Number.isInteger(prevMask) ? prevMask & 0x1ff : 0;
  const newlyStampedCells: number[] = [];
  for (let i = 0; i < 9; i++) {
    const wasOn = ((cleanPrev >> i) & 1) === 1;
    const isOn = ((cleanNext >> i) & 1) === 1;
    if (!wasOn && isOn) {
      newlyStampedCells.push(i);
    }
  }
  const prevLines = new Set(bingoLines(cleanPrev));
  const nextLines = bingoLines(cleanNext);
  const newlyCompletedLines = nextLines.filter((line) => !prevLines.has(line));
  return {
    newlyStampedCells,
    newlyCompletedLines,
    shouldCelebrate: newlyCompletedLines.length > 0,
  };
}

export interface VisibleBingoCell {
  index: number;
  code: string;
  stamped: boolean;
  revealed: boolean;
  song: SongItem | null;
  removed: boolean;
}

/**
 * Strictly guards blind-box spoilers: when mode === 'blind' and the cell is
 * not stamped, NEVER resolves or returns song metadata even if raw indices exist.
 */
export function getVisibleBingoCell(
  bingo: PublicBingoState,
  songs: readonly SongItem[],
  cellIndex: number
): VisibleBingoCell {
  const code = String(cellIndex + 1).padStart(2, '0');
  const stamped = ((bingo.mask >> cellIndex) & 1) === 1;
  const revealed = bingo.mode === 'open' || stamped;
  if (!revealed) {
    return {
      index: cellIndex,
      code,
      stamped: false,
      revealed: false,
      song: null,
      removed: false,
    };
  }
  const rawIdx = bingo.q[cellIndex] ?? null;
  const removed = rawIdx === -1;
  const song = removed ? null : resolveStageSong(songs, rawIdx);
  return {
    index: cellIndex,
    code,
    stamped,
    revealed: true,
    song,
    removed,
  };
}

function WatercolorStamp({ accent, animate }: { accent: string; animate: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={animate ? 'obs-bingo-stamp obs-bingo-stamp-animate' : 'obs-bingo-stamp'}
      style={{
        position: 'absolute',
        right: 6,
        bottom: 6,
        width: 46,
        height: 46,
        pointerEvents: 'none',
        opacity: 0.9,
      }}
    >
      <svg viewBox="0 0 64 64" width="46" height="46" fill="none">
        <circle cx="32" cy="32" r="28" fill={`${accent}1E`} stroke={accent} strokeWidth="2.4" />
        <circle
          cx="32"
          cy="32"
          r="22.5"
          stroke={accent}
          strokeWidth="1.2"
          strokeDasharray="3 2.5"
        />
        <text
          x="32"
          y="36"
          textAnchor="middle"
          fill={accent}
          fontSize="15"
          fontWeight="700"
          fontFamily='"Noto Serif SC", "Songti SC", Georgia, serif'
        >
          已唱
        </text>
      </svg>
    </div>
  );
}

function BlindStarOrnament({ accent }: { accent: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 36"
      width="22"
      height="22"
      fill="none"
      style={{ opacity: 0.72 }}
    >
      <path
        d="M18 3C18.9 11.4 24.6 17.1 33 18C24.6 18.9 18.9 24.6 18 33C17.1 24.6 11.4 18.9 3 18C11.4 17.1 17.1 11.4 18 3Z"
        fill={`${accent}30`}
        stroke={accent}
        strokeWidth="1.4"
      />
    </svg>
  );
}

export interface BingoWidgetProps {
  singer: SingerProfile;
  bingo: PublicBingoState | null;
  standalone: boolean;
  versionMismatch?: boolean;
}

export function BingoWidget({
  singer,
  bingo,
  standalone,
  versionMismatch = false,
}: BingoWidgetProps) {
  const prevMaskRef = useRef<number | null>(null);
  const celebrateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [animatedCells, setAnimatedCells] = useState<Set<number>>(() => new Set());
  const [celebrationCount, setCelebrationCount] = useState(0);
  const [celebratingLines, setCelebratingLines] = useState<number[]>([]);
  const [showCelebration, setShowCelebration] = useState(false);

  const active = Boolean(!versionMismatch && bingo && bingo.live);
  const currentMask = active && bingo ? bingo.mask & 0x1ff : null;

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current !== null) {
        clearTimeout(celebrateTimerRef.current);
        celebrateTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (currentMask === null) {
      prevMaskRef.current = null;
      if (celebrateTimerRef.current !== null) {
        clearTimeout(celebrateTimerRef.current);
        celebrateTimerRef.current = null;
      }
      setAnimatedCells(new Set());
      setCelebratingLines([]);
      setShowCelebration(false);
      return;
    }

    const transition = diffBingoTransition(prevMaskRef.current, currentMask);
    prevMaskRef.current = currentMask;

    if (currentMask === 0) {
      setAnimatedCells(new Set());
    } else if (transition.newlyStampedCells.length > 0) {
      setAnimatedCells(new Set(transition.newlyStampedCells));
    }

    if (transition.shouldCelebrate) {
      setCelebratingLines(transition.newlyCompletedLines);
      setCelebrationCount((c) => c + 1);
      setShowCelebration(true);
      if (celebrateTimerRef.current !== null) {
        clearTimeout(celebrateTimerRef.current);
      }
      celebrateTimerRef.current = setTimeout(() => {
        celebrateTimerRef.current = null;
        setShowCelebration(false);
      }, 2800);
    }
  }, [currentMask]);

  if (versionMismatch) {
    return null;
  }

  if (!active || !bingo) {
    if (standalone) return null;

    const [washA, , washC] = singer.theme.causticColors;
    return (
      <aside
        className="obs-widget-card"
        data-obs-layout="bingo"
        data-obs-empty="true"
        aria-label={`${singer.name} OBS 宾果翻牌挂件预览`}
        style={{
          width: 516,
          minHeight: 576,
          maxWidth: '100%',
          padding: 22,
          background: `radial-gradient(circle at 14% 12%, ${washA}7A 0%, transparent 50%), radial-gradient(circle at 86% 88%, ${washC}7A 0%, transparent 50%), ${singer.theme.bgPage}EC`,
          border: `1px solid ${singer.theme.noticeBorder}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 10,
        }}
      >
        <div className="obs-serif" style={{ fontSize: 21, fontWeight: 600, color: '#1F2430' }}>
          歌回宾果 3×3 · 待同步
        </div>
        <div style={{ fontSize: 13, color: '#535B6C', maxWidth: 340, lineHeight: 1.5 }}>
          开启宾果同步后，OBS 挂件将实时呈现明牌盖章或盲盒 01–09 翻牌；未开启时保持全透明隐藏。
        </div>
      </aside>
    );
  }

  const completedLines = bingoLines(bingo.mask);
  const completedLineMask = completedLines.reduce((acc, line) => acc | line, 0);
  const newlyWonLineMask = celebratingLines.reduce((acc, line) => acc | line, 0);
  let stampedCount = 0;
  for (let i = 0; i < 9; i++) {
    if (((bingo.mask >> i) & 1) === 1) stampedCount++;
  }

  const [washA, washB, washC] = singer.theme.causticColors;
  const cardBackground = `
    radial-gradient(circle at 12% 10%, ${washA}94 0%, transparent 46%),
    radial-gradient(circle at 90% 90%, ${washC}8E 0%, transparent 50%),
    radial-gradient(circle at 60% 18%, ${washB}66 0%, transparent 42%),
    ${singer.theme.bgPage}EE
  `;

  return (
    <aside
      className="obs-widget-card"
      data-obs-layout="bingo"
      data-bingo-mode={bingo.mode}
      data-bingo-lines={completedLines.length}
      data-bingo-celebrating={showCelebration ? 'true' : 'false'}
      data-bingo-celebrations={celebrationCount}
      aria-label={`${singer.name} OBS 歌回宾果挂件`}
      style={{
        width: 516,
        minHeight: 576,
        maxWidth: '100%',
        padding: '16px 18px 18px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 13,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="obs-serif"
              style={{
                fontSize: 21,
                fontWeight: 600,
                letterSpacing: '0.03em',
                color: '#1F2430',
              }}
            >
              歌回宾果
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 9px',
                borderRadius: 999,
                backgroundColor: 'rgba(255, 255, 255, 0.84)',
                color: singer.theme.accent,
              }}
            >
              {bingo.mode === 'blind' ? '盲盒翻牌' : '明牌挑战'}
            </span>
          </div>
          <div
            className="obs-truncate"
            style={{ fontSize: 11.5, color: '#535B6C', marginTop: 2 }}
          >
            {singer.name}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {completedLines.length > 0 && (
            <span
              className="obs-tabular"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11.5,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                backgroundColor: singer.theme.accent,
                color: '#ffffff',
              }}
            >
              <Sparkles style={{ width: 11, height: 11 }} />
              BINGO ×{completedLines.length}
            </span>
          )}
          <span
            className="obs-tabular"
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: '#1F2430',
              padding: '3px 10px',
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.84)',
              fontFamily: 'Inter, ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          >
            {stampedCount} / 9
          </span>
        </div>
      </div>

      {/* Silent shimmer celebration banner on newly completed line(s) */}
      {showCelebration && (
        <div
          key={celebrationCount}
          role="status"
          data-bingo-banner="true"
          className="obs-bingo-celebration"
          style={{
            position: 'absolute',
            top: 14,
            left: '50%',
            marginLeft: -104,
            width: 208,
            zIndex: 6,
            padding: '7px 14px',
            borderRadius: 999,
            backgroundColor: singer.theme.accent,
            color: '#ffffff',
            boxShadow: '0 10px 24px rgba(24, 30, 44, 0.24)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            fontSize: 13.5,
            fontWeight: 700,
            letterSpacing: '0.08em',
            pointerEvents: 'none',
          }}
        >
          <Sparkles style={{ width: 14, height: 14 }} />
          <span>BINGO!</span>
        </div>
      )}

      {/* 3x3 Album Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(3, 152px)',
          gap: 10,
          flex: 1,
        }}
      >
        {Array.from({ length: 9 }, (_, cellIdx) => {
          const cell = getVisibleBingoCell(bingo, singer.songs, cellIdx);
          const inWinLine = ((completedLineMask >> cellIdx) & 1) === 1;
          const inNewWinLine = showCelebration && ((newlyWonLineMask >> cellIdx) & 1) === 1;
          const shouldAnimateCell = animatedCells.has(cellIdx);

          if (bingo.mode === 'blind') {
            return (
              <div
                key={cell.code}
                className="obs-bingo-cell"
                data-bingo-cell={cell.code}
                data-bingo-stamped={cell.stamped ? 'true' : 'false'}
                data-bingo-animated={shouldAnimateCell ? 'true' : 'false'}
                aria-label={
                  cell.revealed && cell.song
                    ? `格 ${cell.code} ${cell.song.title} 已揭晓`
                    : cell.revealed && cell.removed
                      ? `格 ${cell.code} 曲目已下架`
                      : `盲盒 ${cell.code} 待揭晓`
                }
              >
                <div
                  className={[
                    'obs-bingo-flip-inner',
                    shouldAnimateCell ? 'obs-bingo-flip-animate' : '',
                    cell.stamped ? 'obs-bingo-flipped' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {/* Unrevealed cover (never contains song title or artist) */}
                  <div
                    className="obs-bingo-face"
                    style={{
                      background: `radial-gradient(circle at 22% 20%, ${washA}90 0%, transparent 62%), rgba(255, 255, 255, 0.84)`,
                      border: `1px solid ${singer.theme.noticeBorder}`,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      padding: 10,
                    }}
                  >
                    <BlindStarOrnament accent={singer.theme.accent} />
                    <span
                      className="obs-tabular"
                      style={{
                        fontSize: 24,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        color: singer.theme.accent,
                        fontFamily: 'Inter, ui-monospace, SFMono-Regular, Menlo, monospace',
                      }}
                    >
                      {cell.code}
                    </span>
                    <span style={{ fontSize: 11, color: '#5C6475', letterSpacing: '0.08em' }}>
                      待揭晓
                    </span>
                  </div>

                  {/* Revealed back face — ONLY populated when cell.revealed === true */}
                  <div
                    className={[
                      'obs-bingo-face obs-bingo-face-back',
                      inNewWinLine ? 'obs-bingo-win-ring' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{
                      background: inWinLine
                        ? `linear-gradient(155deg, #ffffff 0%, ${washA}64 100%)`
                        : 'rgba(255, 255, 255, 0.94)',
                      border: inWinLine
                        ? `1.5px solid ${singer.theme.accent}`
                        : `1px solid ${singer.theme.noticeBorder}`,
                      padding: '10px 11px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      boxSizing: 'border-box',
                    }}
                  >
                    {cell.revealed && (
                      <>
                        <div
                          className="obs-tabular"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: singer.theme.accent,
                            letterSpacing: '0.06em',
                          }}
                        >
                          {cell.code}
                        </div>
                        <div style={{ minWidth: 0, paddingRight: 10 }}>
                          <div
                            className="obs-serif obs-clamp-2"
                            style={{
                              fontSize: 15,
                              fontWeight: 600,
                              color: '#1F2430',
                              lineHeight: 1.3,
                            }}
                          >
                            {cell.removed
                              ? '曲目已下架'
                              : cell.song?.title ?? '已揭晓'}
                          </div>
                          {cell.song?.artist && (
                            <div
                              className="obs-truncate"
                              style={{ fontSize: 11, color: '#535B6C', marginTop: 3 }}
                            >
                              {cell.song.artist}
                            </div>
                          )}
                        </div>
                        <div style={{ height: 10 }} />
                        <WatercolorStamp
                          accent={singer.theme.accent}
                          animate={shouldAnimateCell}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          // Open mode cell
          return (
            <div
              key={cell.code}
              className={['obs-bingo-cell', inNewWinLine ? 'obs-bingo-win-ring' : '']
                .filter(Boolean)
                .join(' ')}
              data-bingo-cell={cell.code}
              data-bingo-stamped={cell.stamped ? 'true' : 'false'}
              data-bingo-animated={shouldAnimateCell ? 'true' : 'false'}
              aria-label={
                cell.song
                  ? `格 ${cell.code} ${cell.song.title}${cell.stamped ? ' 已唱' : ''}`
                  : `格 ${cell.code}`
              }
              style={{
                borderRadius: 16,
                padding: '10px 11px',
                background: cell.stamped
                  ? inWinLine
                    ? `linear-gradient(155deg, #ffffff 0%, ${washA}70 100%)`
                    : `linear-gradient(155deg, rgba(255,255,255,0.95) 0%, ${washA}44 100%)`
                  : 'rgba(255, 255, 255, 0.86)',
                border: inWinLine
                  ? `1.5px solid ${singer.theme.accent}`
                  : cell.stamped
                    ? `1px solid ${singer.theme.accent}88`
                    : '1px solid rgba(31, 36, 48, 0.08)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
              }}
            >
              <div
                className="obs-tabular"
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: cell.stamped ? singer.theme.accent : '#6B7280',
                  letterSpacing: '0.06em',
                }}
              >
                {cell.code}
              </div>

              <div style={{ minWidth: 0 }}>
                <div
                  className="obs-serif obs-clamp-2"
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: '#1F2430',
                    lineHeight: 1.3,
                  }}
                >
                  {cell.removed ? '曲目已下架' : cell.song?.title ?? '空槽位'}
                </div>
                {cell.song?.artist && (
                  <div
                    className="obs-truncate"
                    style={{ fontSize: 11, color: '#535B6C', marginTop: 3 }}
                  >
                    {cell.song.artist}
                  </div>
                )}
              </div>

              <div style={{ height: 10 }} />

              {cell.stamped && (
                <WatercolorStamp
                  accent={singer.theme.accent}
                  animate={shouldAnimateCell}
                />
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
