import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Copy, FastForward, RotateCw, Shuffle, X } from 'lucide-react';
import { copyToClipboard } from '../../shared/clipboard';
import { formatSongCommand, getSongPrices } from '../../shared/songs';
import type { SingerProfile, SongItem } from '../types';
import { SongBadges } from './BiliBadge';

interface RandomPickModalProps {
  open: boolean;
  singer: SingerProfile;
  pool: SongItem[];
  reducedMotion: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const REEL_TOTAL = 37;
const REEL_START_INDEX = 2;
const REEL_WINNER_INDEX = 34;
const REEL_ROW_H = 56;
const REEL_DURATION = 2400;

function pickWinner(pool: SongItem[], lastWinnerId: string | null): SongItem {
  const candidates =
    pool.length > 1 && lastWinnerId ? pool.filter((s) => s.id !== lastWinnerId) : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function sampleUnique(pool: SongItem[], maxCount: number, mustInclude: SongItem): SongItem[] {
  const others = pool.filter((s) => s.id !== mustInclude.id);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const chosen = [mustInclude, ...others.slice(0, Math.max(0, maxCount - 1))];
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }
  return chosen;
}

function buildReelItems(pool: SongItem[], winner: SongItem): SongItem[] {
  const result: SongItem[] = new Array(REEL_TOTAL);
  const nonWinners = pool.filter((s) => s.id !== winner.id);
  const source = nonWinners.length ? nonWinners : pool;
  let prevId = '';
  for (let i = 0; i < REEL_TOTAL; i++) {
    if (i === REEL_WINNER_INDEX) {
      result[i] = winner;
      prevId = winner.id;
      continue;
    }
    let pick = source[Math.floor(Math.random() * source.length)];
    if (source.length > 1 && (pick.id === prevId || (i === REEL_WINNER_INDEX - 1 && pick.id === winner.id))) {
      const alt = source.find((s) => s.id !== prevId && s.id !== winner.id) ?? source[0];
      pick = alt;
    }
    result[i] = pick;
    prevId = pick.id;
  }
  return result;
}

function computeDesktopLayout(vw: number, vh: number): { cols: number; rows: number } {
  const cols = vw >= 1060 ? 8 : vw >= 900 ? 7 : 6;
  // Reserve space for header (~82px), result dock (~168px), paddings (~96px)
  const availH = Math.max(220, vh * 0.92 - 356);
  const maxRows = Math.max(6, Math.min(12, Math.floor(availH / 38)));
  return { cols, rows: maxRows };
}

function buildSerpentineOrder(total: number, cols: number): number[] {
  const order: number[] = [];
  const rows = Math.ceil(total / cols);
  for (let r = 0; r < rows; r++) {
    const start = r * cols;
    const end = Math.min(total, start + cols);
    if (r % 2 === 0) {
      for (let idx = start; idx < end; idx++) order.push(idx);
    } else {
      for (let idx = end - 1; idx >= start; idx--) order.push(idx);
    }
  }
  return order;
}

function buildDesktopChasePath(total: number, cols: number, winnerGridIndex: number): {
  path: number[];
  cumTimes: number[];
} {
  const serp = buildSerpentineOrder(total, cols);
  const winnerPos = Math.max(0, serp.indexOf(winnerGridIndex));
  const hops = total <= 5 ? Math.max(8, total * 3) : 40;
  const dir = Math.random() < 0.5 ? 1 : -1;

  // Walk backward from winnerPos to find exact starting index along serpentine / ping-pong
  const path: number[] = [];
  if (total <= 2) {
    for (let s = 0; s <= hops; s++) {
      const idx = (winnerPos + (hops - s)) % total;
      path.push(serp[idx]);
    }
  } else {
    // Use ping-pong traversal when pool is small so light never teleports across grid ends
    const usePingPong = total <= 18;
    const period = usePingPong ? (total - 1) * 2 : total;
    const targetPhase = winnerPos;
    const startPhase = (((targetPhase - dir * hops) % period) + period) % period;
    for (let s = 0; s <= hops; s++) {
      const raw = (((startPhase + dir * s) % period) + period) % period;
      const pos = usePingPong && raw >= total ? period - raw : raw;
      path.push(serp[pos]);
    }
    // Guarantee exact landing on winnerGridIndex
    path[path.length - 1] = winnerGridIndex;
  }

  // Sharp mechanical deceleration curve: 33ms fast chase -> 333ms final beats (~2.94s for 40 hops)
  const cumTimes: number[] = [0];
  let acc = 0;
  const denom = Math.max(1, hops - 1);
  for (let i = 0; i < hops; i++) {
    const interval = total <= 5
      ? 55 + 220 * Math.pow(i / denom, 4)
      : 33 + 300 * Math.pow(i / denom, 7);
    acc += interval;
    cumTimes.push(acc);
  }
  return { path, cumTimes };
}

type RoundState = {
  runId: number;
  winner: SongItem;
  mode: 'mobile' | 'desktop';
  reelItems: SongItem[];
  gridItems: SongItem[];
  gridCols: number;
  winnerGridIndex: number;
};

export function RandomPickModal({
  open,
  singer,
  pool,
  reducedMotion,
  onClose,
  onNotify,
}: RandomPickModalProps) {
  const [round, setRound] = useState<RoundState | null>(null);
  const [phase, setPhase] = useState<'spinning' | 'revealed'>('spinning');
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'manual'>('idle');
  const [shortScreen, setShortScreen] = useState(false);

  const lastWinnerRef = useRef<string | null>(null);
  const runIdRef = useRef(0);
  const spinningLockRef = useRef(false);
  const reelTrackRef = useRef<HTMLDivElement | null>(null);
  const waapiRef = useRef<Animation | null>(null);
  const rafRef = useRef<number>(0);
  const trailTimerRef = useRef<number | undefined>(undefined);
  const tileRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeTilesRef = useRef<number[]>([]);
  const modalBoxRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const stopAnimations = useCallback(() => {
    if (waapiRef.current) {
      try {
        waapiRef.current.cancel();
      } catch {
        // Ignore cancelled WAAPI handle
      }
      waapiRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    window.clearTimeout(trailTimerRef.current);
  }, []);

  const clearTileHighlights = useCallback(() => {
    for (const idx of activeTilesRef.current) {
      const el = tileRefs.current[idx];
      if (el) el.removeAttribute('data-lit');
    }
    activeTilesRef.current = [];
  }, []);

  const finishRound = useCallback(
    (targetRound: RoundState) => {
      stopAnimations();
      spinningLockRef.current = false;
      if (targetRound.mode === 'mobile' && reelTrackRef.current) {
        const finalOffset = -(REEL_WINNER_INDEX - REEL_START_INDEX) * REEL_ROW_H;
        reelTrackRef.current.style.transform = `translate3d(0, ${finalOffset}px, 0)`;
      }
      if (targetRound.mode === 'desktop') {
        clearTileHighlights();
        const winEl = tileRefs.current[targetRound.winnerGridIndex];
        if (winEl) {
          winEl.setAttribute('data-lit', 'win');
          activeTilesRef.current = [targetRound.winnerGridIndex];
        }
      }
      setPhase('revealed');
    },
    [stopAnimations, clearTileHighlights]
  );

  const startRound = useCallback(() => {
    if (!pool.length) return;
    stopAnimations();
    clearTileHighlights();

    const nextRunId = ++runIdRef.current;
    const winner = pickWinner(pool, lastWinnerRef.current);
    lastWinnerRef.current = winner.id;
    setCopyState('idle');

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const mode: 'mobile' | 'desktop' = vw < 768 || vh < 560 ? 'mobile' : 'desktop';
    setShortScreen(vh < 640);

    let reelItems: SongItem[] = [];
    let gridItems: SongItem[] = [];
    let gridCols = 8;
    let winnerGridIndex = 0;

    if (mode === 'mobile') {
      reelItems = buildReelItems(pool, winner);
    } else {
      const layout = computeDesktopLayout(vw, vh);
      gridCols = layout.cols;
      const cap = layout.cols * layout.rows;
      gridItems = sampleUnique(pool, Math.min(cap, pool.length), winner);
      if (gridItems.length < gridCols) gridCols = Math.max(1, gridItems.length);
      winnerGridIndex = Math.max(0, gridItems.findIndex((s) => s.id === winner.id));
    }

    const nextRound: RoundState = {
      runId: nextRunId,
      winner,
      mode,
      reelItems,
      gridItems,
      gridCols,
      winnerGridIndex,
    };

    const instant = reducedMotion || pool.length === 1;
    spinningLockRef.current = !instant;
    setRound(nextRound);
    setPhase(instant ? 'revealed' : 'spinning');
  }, [pool, reducedMotion, stopAnimations, clearTileHighlights]);

  // Open / close lifecycle & focus management
  useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      startRound();
    } else {
      stopAnimations();
      spinningLockRef.current = false;
      setRound(null);
      returnFocusRef.current?.focus?.();
    }
    return () => stopAnimations();
  }, [open]);

  // Close when singer changes
  useEffect(() => {
    lastWinnerRef.current = null;
  }, [singer.id]);

  // Invalidate active round if catalog hot-reloads and removes the winner (or empties the pool)
  useEffect(() => {
    if (!open || !round) return;
    const valid = pool.some((s) => s.id === round.winner.id);
    if (!valid) {
      stopAnimations();
      clearTileHighlights();
      spinningLockRef.current = false;
      if (pool.length === 0) {
        setRound(null);
        onClose();
      } else {
        startRound();
      }
    }
  }, [open, pool, round, stopAnimations, clearTileHighlights, startRound, onClose]);

  // Esc key closes modal + lock background scroll
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  // Reveal immediately if orientation/viewport crosses breakpoint mid-spin
  useEffect(() => {
    if (!open || !round || phase !== 'spinning') return;
    const onResize = () => {
      const nextMode = window.innerWidth < 768 || window.innerHeight < 560 ? 'mobile' : 'desktop';
      if (nextMode !== round.mode) finishRound(round);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, round, phase, finishRound]);

  // Drive WAAPI mobile reel or rAF desktop serpentine light-chaser
  useEffect(() => {
    if (!open || !round) return;
    const currentRun = round.runId;

    if (phase === 'revealed') {
      // Ensure final settled visual state when starting instantaneously (1 song or reducedMotion)
      if (round.mode === 'mobile' && reelTrackRef.current) {
        const finalOffset = -(REEL_WINNER_INDEX - REEL_START_INDEX) * REEL_ROW_H;
        reelTrackRef.current.style.transform = `translate3d(0, ${finalOffset}px, 0)`;
      }
      if (round.mode === 'desktop') {
        clearTileHighlights();
        const winEl = tileRefs.current[round.winnerGridIndex];
        if (winEl) {
          winEl.setAttribute('data-lit', 'win');
          activeTilesRef.current = [round.winnerGridIndex];
        }
      }
      return;
    }

    if (round.mode === 'mobile') {
      const track = reelTrackRef.current;
      if (!track || typeof track.animate !== 'function') {
        finishRound(round);
        return;
      }
      track.style.transform = 'translate3d(0, 0, 0)';
      const midY = -16 * REEL_ROW_H;
      const endY = -(REEL_WINNER_INDEX - REEL_START_INDEX) * REEL_ROW_H;

      const anim = track.animate(
        [
          { transform: 'translate3d(0, 0, 0)', offset: 0, easing: 'linear' },
          {
            transform: `translate3d(0, ${midY}px, 0)`,
            offset: 1 / 3,
            easing: 'cubic-bezier(0.333333, 0.666667, 0.666667, 1)',
          },
          { transform: `translate3d(0, ${endY}px, 0)`, offset: 1 },
        ],
        { duration: REEL_DURATION, fill: 'forwards' }
      );
      waapiRef.current = anim;
      anim.onfinish = () => {
        if (runIdRef.current !== currentRun) return;
        track.style.transform = `translate3d(0, ${endY}px, 0)`;
        try {
          anim.cancel();
        } catch {
          // Ignore
        }
        waapiRef.current = null;
        spinningLockRef.current = false;
        setPhase('revealed');
      };
      return () => {
        try {
          anim.cancel();
        } catch {
          // Ignore
        }
      };
    }

    // Desktop serpentine grid chaser (0 React re-renders during chase)
    const { path, cumTimes } = buildDesktopChasePath(
      round.gridItems.length,
      round.gridCols,
      round.winnerGridIndex
    );
    const totalSteps = path.length - 1;
    const startTime = performance.now();
    let lastStep = -1;

    const paintStep = (step: number) => {
      clearTileHighlights();
      const touched: number[] = [];
      const curIdx = path[step];
      const curEl = tileRefs.current[curIdx];
      if (curEl) {
        curEl.setAttribute('data-lit', step === totalSteps ? 'win' : 'now');
        touched.push(curIdx);
      }
      if (step > 0 && path[step - 1] !== curIdx) {
        const t1 = tileRefs.current[path[step - 1]];
        if (t1) {
          t1.setAttribute('data-lit', 'trail1');
          touched.push(path[step - 1]);
        }
      }
      if (step > 1 && path[step - 2] !== curIdx && path[step - 2] !== path[step - 1]) {
        const t2 = tileRefs.current[path[step - 2]];
        if (t2) {
          t2.setAttribute('data-lit', 'trail2');
          touched.push(path[step - 2]);
        }
      }
      activeTilesRef.current = touched;
    };

    const tick = (now: number) => {
      if (runIdRef.current !== currentRun) return;
      const elapsed = now - startTime;
      let step = lastStep < 0 ? 0 : lastStep;
      while (step < totalSteps && cumTimes[step + 1] <= elapsed) {
        step++;
      }
      if (step !== lastStep) {
        lastStep = step;
        paintStep(step);
      }
      if (step >= totalSteps) {
        rafRef.current = 0;
        // Fade out residual trails cleanly by real clock time after landing
        trailTimerRef.current = window.setTimeout(() => {
          if (runIdRef.current !== currentRun) return;
          clearTileHighlights();
          const winEl = tileRefs.current[round.winnerGridIndex];
          if (winEl) {
            winEl.setAttribute('data-lit', 'win');
            activeTilesRef.current = [round.winnerGridIndex];
          }
        }, 140);
        spinningLockRef.current = false;
        setPhase('revealed');
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      window.clearTimeout(trailTimerRef.current);
    };
  }, [open, round, phase, finishRound, clearTileHighlights]);

  const command = useMemo(
    () => (round ? formatSongCommand(singer.copyPrefix, round.winner) : ''),
    [round, singer.copyPrefix]
  );

  async function handleCopyWinner() {
    if (!round) return;
    const activeRunId = round.runId;
    const cmdToCopy = command;
    const ok = await copyToClipboard(cmdToCopy, modalBoxRef.current);
    if (runIdRef.current !== activeRunId) return;
    if (ok) {
      setCopyState('done');
      onNotify(`已复制「${cmdToCopy}」`);
    } else {
      setCopyState('manual');
    }
  }

  const visibleRows = shortScreen ? 3 : 5;
  const reelViewportH = visibleRows * REEL_ROW_H;
  const centerOffsetY = ((visibleRows - 1) / 2 - REEL_START_INDEX) * REEL_ROW_H;

  return (
    <AnimatePresence>
      {open && round && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#191F2B]/38"
          />

          <motion.div
            ref={modalBoxRef}
            role="dialog"
            aria-modal="true"
            aria-label="随机点歌"
            initial={{ opacity: 0, scale: 0.975 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.975 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className={`sea-dialog relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-3xl bg-[#FBF9F6] shadow-2xl ring-1 ring-black/10 ${
              round.mode === 'mobile' ? 'max-w-[420px]' : 'max-w-[1120px]'
            }`}
            style={{ backgroundColor: singer.theme.bgPage }}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] bg-white/85 px-5 py-3.5">
              <div>
                <h2 className="font-display-serif flex items-center gap-2 text-[17px] font-semibold text-[var(--text-primary)]">
                  <Shuffle className="h-4 w-4" style={{ color: `var(--ty-rose, ${singer.theme.accent})` }} />
                  <span>随机点歌</span>
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                  从当前筛选的 <span className="font-mono-num">{pool.length}</span> 首歌曲中抽取
                  {round.mode === 'desktop' && pool.length > round.gridItems.length
                    ? ` · 本轮上盘 ${round.gridItems.length} 首`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭随机点歌"
                className="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Stage */}
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {round.mode === 'mobile' ? (
                <div className="relative mx-auto w-full overflow-hidden rounded-2xl border border-black/[0.06] bg-white/70" style={{ height: reelViewportH }}>
                  {/* Central fixed lens highlight */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-3 top-1/2 z-10 flex h-[56px] -translate-y-1/2 items-center justify-between rounded-xl px-2.5 transition-colors duration-200"
                    style={{
                      backgroundColor: phase === 'revealed' ? `${singer.theme.accent}1A` : singer.theme.accentSoft,
                      boxShadow: `inset 0 0 0 ${phase === 'revealed' ? '1.5px' : '1px'} ${singer.theme.accent}${phase === 'revealed' ? 'AA' : '44'}`,
                    }}
                  >
                    <ChevronRight className="h-4 w-4" style={{ color: `var(--ty-rose, ${singer.theme.accent})` }} />
                    <ChevronLeft className="h-4 w-4" style={{ color: `var(--ty-rose, ${singer.theme.accent})` }} />
                  </div>

                  {/* Single GPU-translated reel track */}
                  <div
                    key={round.runId}
                    ref={reelTrackRef}
                    style={{
                      paddingTop: Math.max(0, centerOffsetY),
                      marginTop: Math.min(0, centerOffsetY),
                    }}
                  >
                    {round.reelItems.map((song, idx) => (
                      <div
                        key={`${round.runId}-${idx}`}
                        className="flex items-center justify-center px-10 text-center"
                        style={{ height: REEL_ROW_H }}
                      >
                        <span
                          className="truncate text-[17px] font-medium tracking-wide"
                          style={{
                            color:
                              phase === 'revealed' && idx === REEL_WINNER_INDEX
                                ? singer.theme.accent
                                : 'var(--text-primary)',
                            fontWeight: phase === 'revealed' && idx === REEL_WINNER_INDEX ? 600 : 500,
                          }}
                        >
                          {song.title}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Top & bottom warm-paper fade masks */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-20 h-16"
                    style={{
                      background: `linear-gradient(to bottom, ${singer.theme.bgPage} 12%, transparent 100%)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16"
                    style={{
                      background: `linear-gradient(to top, ${singer.theme.bgPage} 12%, transparent 100%)`,
                    }}
                  />
                </div>
              ) : (
                <div
                  className="mx-auto grid gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${round.gridCols}, minmax(0, 1fr))`,
                    maxWidth: round.gridCols < 6 ? `${round.gridCols * 180}px` : undefined,
                  }}
                >
                  {round.gridItems.map((song, idx) => (
                    <div
                      key={`${round.runId}-${song.id}`}
                      ref={(el) => {
                        tileRefs.current[idx] = el;
                      }}
                      className="lottery-tile flex h-[34px] items-center justify-center px-2 text-center select-none"
                    >
                      <span className="relative z-10 truncate text-[12.5px] font-medium">
                        {song.title}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pre-reserved Result & Action Footer (prevents height jump on reveal) */}
            <div className="min-h-[156px] border-t border-[var(--hairline)] bg-white/90 px-5 py-4">
              {phase === 'spinning' ? (
                <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-3 text-center">
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    正在从歌单中挑选这一首…
                  </p>
                  <button
                    type="button"
                    onClick={() => finishRound(round)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/[0.05] px-4 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-black/[0.09] active:scale-[0.97]"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    <span>直接揭晓</span>
                  </button>
                </div>
              ) : (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex flex-col items-center justify-center text-center"
                >
                  <span
                    className="text-[10.5px] font-medium tracking-[0.2em] uppercase"
                    style={{ color: singer.theme.accent }}
                  >
                    本次抽中
                  </span>
                  <h3 className="font-display-serif mt-1 max-w-full wrap-anywhere text-[21px] font-semibold text-[var(--text-primary)]">
                    {round.winner.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
                    {round.winner.artist && <span>{round.winner.artist}</span>}
                    {getSongPrices(round.winner).length > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <SongBadges song={round.winner} />
                      </span>
                    ) : (
                      <span className="rounded-full bg-black/[0.045] px-2 py-0.5 text-[11px]">
                        免费可点
                      </span>
                    )}
                  </div>

                  {copyState === 'manual' ? (
                    <div className="mt-3 flex w-full max-w-[340px] flex-col items-center gap-1">
                      <input
                        readOnly
                        autoFocus
                        value={command}
                        onFocus={(e) => e.target.select()}
                        aria-label="请手动复制点歌指令"
                        className="w-full rounded-full border border-black/15 bg-white px-3.5 py-1.5 text-center text-[13px] text-[var(--text-primary)]"
                      />
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        请长按或手动复制上方点歌指令
                      </span>
                    </div>
                  ) : (
                    <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleCopyWinner}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-medium text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.97]"
                        style={{ backgroundColor: singer.theme.accent }}
                      >
                        {copyState === 'done' ? (
                          <>
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            <span>已复制「{command}」</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制「{command}」</span>
                          </>
                        )}
                      </button>

                      {pool.length > 1 && (
                        <button
                          type="button"
                          disabled={spinningLockRef.current}
                          onClick={startRound}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/[0.055] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-black/[0.09] active:scale-[0.97] disabled:opacity-45"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          <span>再抽一次</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
