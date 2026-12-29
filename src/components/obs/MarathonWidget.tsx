import { useEffect, useState } from 'react';
import { Clock, Music2, SkipForward } from 'lucide-react';
import {
  resolveStageSong,
  type MarathonState,
} from '../../../shared/liveStage';
import type { SingerProfile, SongItem } from '../../types';

export interface MarathonView {
  total: number;
  doneCount: number;
  sungCount: number;
  skippedCount: number;
  progressRatio: number;
  isFinished: boolean;
  endedEarly: boolean;
  currentIndex: number | null;
  currentSong: SongItem | null;
  currentRemoved: boolean;
  nextIndex: number | null;
  nextSong: SongItem | null;
  nextRemoved: boolean;
  elapsedText: string;
}

export function formatElapsedMs(ms: number): string {
  const safeSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safeSeconds / 3600);
  const mins = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function deriveMarathonView(
  marathon: MarathonState,
  songs: readonly SongItem[],
  now: number
): MarathonView {
  const total = marathon.q.length;
  const doneCount = Math.min(total, Math.max(0, marathon.i));
  const validSkips = new Set(
    marathon.skip.filter(
      (idx) => Number.isInteger(idx) && idx >= 0 && idx < doneCount
    )
  );
  const skippedCount = validSkips.size;
  const sungCount = Math.max(0, doneCount - skippedCount);
  const progressRatio = total > 0 ? Math.min(1, doneCount / total) : 0;
  const endedEarly = total > 0 && marathon.end !== null && doneCount < total;
  const isFinished = total > 0 && (doneCount >= total || marathon.end !== null);

  const currentIndex = isFinished ? null : (marathon.q[doneCount] ?? null);
  const currentRemoved = !isFinished && currentIndex === -1;
  const currentSong = currentRemoved ? null : resolveStageSong(songs, currentIndex);

  const nextIndex =
    !isFinished && doneCount + 1 < total ? (marathon.q[doneCount + 1] ?? null) : null;
  const nextRemoved = !isFinished && doneCount + 1 < total && nextIndex === -1;
  const nextSong = nextRemoved ? null : resolveStageSong(songs, nextIndex);

  let elapsedMs = 0;
  if (marathon.start > 0) {
    const endAt =
      marathon.end !== null && marathon.end >= marathon.start
        ? marathon.end
        : now;
    elapsedMs = Math.max(0, endAt - marathon.start);
  }

  return {
    total,
    doneCount,
    sungCount,
    skippedCount,
    progressRatio,
    isFinished,
    endedEarly,
    currentIndex,
    currentSong,
    currentRemoved,
    nextIndex,
    nextSong,
    nextRemoved,
    elapsedText: formatElapsedMs(elapsedMs),
  };
}

export interface MarathonWidgetProps {
  singer: SingerProfile;
  marathon: MarathonState | null;
  standalone: boolean;
  versionMismatch?: boolean;
  now?: () => number;
}

export function MarathonWidget({
  singer,
  marathon,
  standalone,
  versionMismatch = false,
  now = Date.now,
}: MarathonWidgetProps) {
  const [tick, setTick] = useState(() => now());

  const isRunning = Boolean(
    !versionMismatch &&
      marathon &&
      marathon.live &&
      marathon.start > 0 &&
      marathon.end === null
  );

  useEffect(() => {
    if (!isRunning) return;
    setTick(now());
    const timer = setInterval(() => {
      setTick(now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isRunning, now, marathon?.start]);

  if (versionMismatch) {
    return null;
  }

  const active = Boolean(marathon && marathon.live);
  if (!active || !marathon) {
    if (standalone) return null;

    const [washA, , washC] = singer.theme.causticColors;
    return (
      <aside
        className="obs-widget-card"
        data-obs-layout="marathon"
        data-obs-empty="true"
        aria-label={`${singer.name} OBS 连唱进度挂件预览`}
        style={{
          width: 576,
          minHeight: 176,
          maxWidth: '100%',
          padding: '20px 22px',
          background: `radial-gradient(circle at 12% 18%, ${washA}7A 0%, transparent 50%), radial-gradient(circle at 90% 85%, ${washC}7A 0%, transparent 50%), ${singer.theme.bgPage}EC`,
          border: `1px solid ${singer.theme.noticeBorder}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        <div className="obs-serif" style={{ fontSize: 19, fontWeight: 600, color: '#1F2430' }}>
          连唱实时进度 · 待同步
        </div>
        <div style={{ fontSize: 12.5, color: '#535B6C' }}>
          开启连唱同步后，OBS 透明挂件将自动展示进度、正在演唱与下一首预告；未开启时保持全透明隐藏。
        </div>
      </aside>
    );
  }

  const view = deriveMarathonView(marathon, singer.songs, tick);
  const [washA, washB, washC] = singer.theme.causticColors;
  const cardBackground = `
    radial-gradient(circle at 8% 16%, ${washA}92 0%, transparent 48%),
    radial-gradient(circle at 92% 88%, ${washC}88 0%, transparent 52%),
    radial-gradient(circle at 56% 12%, ${washB}66 0%, transparent 44%),
    ${singer.theme.bgPage}EC
  `;

  return (
    <aside
      className="obs-widget-card"
      data-obs-layout="marathon"
      data-marathon-progress={`${view.doneCount}/${view.total}`}
      aria-label={`${singer.name} OBS 连唱实时进度挂件`}
      style={{
        width: 576,
        minHeight: 176,
        maxWidth: '100%',
        padding: '15px 18px 16px',
        background: cardBackground,
        border: `1px solid ${singer.theme.noticeBorder}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
      }}
    >
      {/* Top bar: title + progress count + elapsed time */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            className="obs-live-dot"
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: singer.theme.accent,
              flexShrink: 0,
            }}
          />
          <span
            className="obs-serif obs-truncate"
            style={{ fontSize: 16, fontWeight: 600, color: '#1F2430' }}
          >
            {view.isFinished ? '连唱达成' : '连唱挑战'} · {singer.name}
          </span>
          {view.skippedCount > 0 && (
            <span
              className="obs-tabular"
              style={{
                fontSize: 11,
                fontWeight: 500,
                padding: '1px 7px',
                borderRadius: 999,
                backgroundColor: 'rgba(255, 255, 255, 0.78)',
                color: '#535B6C',
                flexShrink: 0,
              }}
            >
              跳过 {view.skippedCount}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <span
            className="obs-tabular"
            data-marathon-elapsed="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 600,
              padding: '3px 9px',
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.82)',
              color: '#384152',
            }}
          >
            <Clock style={{ width: 12, height: 12, color: singer.theme.accent }} />
            {view.elapsedText}
          </span>
          <span
            className="obs-tabular"
            style={{
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.02em',
              color: singer.theme.accent,
              fontFamily: 'Inter, ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          >
            {view.doneCount} / {view.total}
          </span>
        </div>
      </div>

      {/* Progress track */}
      <div className="obs-progress-track" aria-hidden="true" style={{ height: 6 }}>
        <div
          className="obs-progress-fill obs-progress-fill-marathon"
          style={{
            backgroundColor: singer.theme.accent,
            transform: `scaleX(${view.progressRatio.toFixed(5)})`,
          }}
        />
      </div>

      {/* Current & next song */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 1fr)',
          gap: 12,
          flex: 1,
        }}
      >
        {/* Current */}
        <div
          key={`cur:${view.doneCount}:${view.currentSong?.id ?? 'none'}`}
          className="obs-showcase-enter"
          style={{
            padding: '10px 13px',
            borderRadius: 15,
            backgroundColor: 'rgba(255, 255, 255, 0.84)',
            border: '1px solid rgba(31, 36, 48, 0.06)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 600,
              color: singer.theme.accent,
            }}
          >
            <Music2 style={{ width: 12, height: 12 }} />
            <span>{view.isFinished ? (view.endedEarly ? '本场收尾' : '圆满收官') : '正在演唱'}</span>
          </div>

          {view.isFinished ? (
            <>
              <div
                className="obs-serif obs-truncate"
                style={{ fontSize: 20, fontWeight: 600, color: '#1F2430', marginTop: 4 }}
              >
                {view.endedEarly ? '本场连唱已结束' : '本场连唱全部完成'}
              </div>
              <div style={{ fontSize: 12, color: '#535B6C', marginTop: 2 }}>
                实际完成 {view.sungCount} 首{view.endedEarly ? ` / 共 ${view.total} 首` : ''} · 用时 {view.elapsedText}
              </div>
            </>
          ) : view.currentRemoved ? (
            <div
              className="obs-serif obs-truncate"
              style={{ fontSize: 18, fontWeight: 600, color: '#535B6C', marginTop: 4 }}
            >
              该槽位曲目已下架
            </div>
          ) : view.currentSong ? (
            <>
              <div
                className="obs-serif obs-truncate"
                data-marathon-current={view.currentSong.title}
                style={{
                  fontSize: 21,
                  fontWeight: 600,
                  color: '#1F2430',
                  marginTop: 4,
                  lineHeight: 1.24,
                }}
              >
                {view.currentSong.title}
              </div>
              <div
                className="obs-truncate"
                style={{ fontSize: 12, color: '#535B6C', marginTop: 2 }}
              >
                {view.currentSong.artist || '原唱未标'}
              </div>
            </>
          ) : (
            <div
              className="obs-serif obs-truncate"
              style={{ fontSize: 18, fontWeight: 600, color: '#535B6C', marginTop: 4 }}
            >
              等待下一首曲目
            </div>
          )}
        </div>

        {/* Next preview */}
        <div
          style={{
            padding: '10px 13px',
            borderRadius: 15,
            backgroundColor: 'rgba(255, 255, 255, 0.64)',
            border: '1px solid rgba(31, 36, 48, 0.05)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              color: '#535B6C',
            }}
          >
            <SkipForward style={{ width: 11, height: 11 }} />
            <span>下一首预告</span>
          </div>

          {view.isFinished ? (
            <div style={{ fontSize: 13, color: '#535B6C', marginTop: 6 }}>
              感谢陪伴本场歌回
            </div>
          ) : view.nextRemoved ? (
            <div style={{ fontSize: 13.5, color: '#535B6C', marginTop: 6 }}>
              该槽位曲目已下架
            </div>
          ) : view.nextSong ? (
            <>
              <div
                className="obs-serif obs-truncate"
                data-marathon-next={view.nextSong.title}
                style={{
                  fontSize: 15.5,
                  fontWeight: 600,
                  color: '#2B3242',
                  marginTop: 5,
                  lineHeight: 1.25,
                }}
              >
                {view.nextSong.title}
              </div>
              <div
                className="obs-truncate"
                style={{ fontSize: 11.5, color: '#5C6475', marginTop: 2 }}
              >
                {view.nextSong.artist || '原唱未标'}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: '#535B6C', marginTop: 6 }}>
              已是本场压轴曲目
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
