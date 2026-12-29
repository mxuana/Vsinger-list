import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Radio,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Square,
  Sun,
  Undo2,
} from 'lucide-react';
import type { SongItem } from '../../src/types';
import { resolveStageSong, type MarathonState } from '../../shared/liveStage';
import type { StageSyncStatus } from './useStage';
import { useWakeLock } from './useWakeLock';

export interface MarathonPromptProps {
  songs: readonly SongItem[];
  state: MarathonState;
  syncStatus: StageSyncStatus;
  syncError: string;
  canSync: boolean;
  onUpdate: (next: MarathonState) => void;
  onRetrySync: () => void;
  onReloadSync: () => void;
  onExit: () => void;
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function MarathonPrompt({
  songs,
  state,
  syncStatus,
  syncError,
  canSync,
  onUpdate,
  onRetrySync,
  onReloadSync,
  onExit,
}: MarathonPromptProps) {
  const wakeLock = useWakeLock();
  const [now, setNow] = useState(() => Date.now());
  const [reSingNotice, setReSingNotice] = useState(false);

  const noticeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const locked = syncStatus === 'loading' || syncStatus === 'conflict' || syncStatus === 'error';
  const total = state.q.length;
  const finished = state.end !== null || state.i >= total;
  const currentIdx = finished ? null : state.q[state.i];
  const nextIdx = state.i + 1 < total ? state.q[state.i + 1] : null;
  const currentSong = resolveStageSong(songs, currentIdx);
  const nextSong = resolveStageSong(songs, nextIdx);

  const skippedCount = state.skip.length;
  const sungCount = Math.max(0, state.i - skippedCount);

  useEffect(() => {
    void wakeLock.acquire();
    return () => {
      void wakeLock.release();
    };
  }, [wakeLock.acquire, wakeLock.release]);

  useEffect(() => {
    if (state.start <= 0 || state.end !== null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.start, state.end]);

  const elapsedMs = useMemo(() => {
    if (state.start <= 0) return 0;
    const endPoint = state.end ?? now;
    return Math.max(0, endPoint - state.start);
  }, [state.start, state.end, now]);

  const advance = useCallback(
    (asSkip: boolean) => {
      if (locked || finished || (!asSkip && !currentSong)) return;
      const nowMs = Date.now();
      const start = state.start > 0 ? state.start : nowMs;
      const nextI = state.i + 1;
      const nextSkip = asSkip ? [...state.skip, state.i].sort((a, b) => a - b) : state.skip;
      const nextEnd = nextI >= state.q.length ? Math.max(start, nowMs) : null;
      setReSingNotice(false);
      onUpdate({
        ...state,
        i: nextI,
        skip: nextSkip,
        start,
        end: nextEnd,
      });
    },
    [state, onUpdate, locked, finished, currentSong]
  );

  const goPrev = useCallback(() => {
    if (finished && state.i < total) {
      onUpdate({ ...state, end: null });
      return;
    }
    if (state.i <= 0) return;
    const prevI = state.i - 1;
    const repairedSkip = state.skip.filter((pos) => pos < prevI);
    setReSingNotice(false);
    onUpdate({
      ...state,
      i: prevI,
      skip: repairedSkip,
      end: null,
    });
  }, [state, onUpdate, finished, total]);

  const reSing = useCallback(() => {
    setReSingNotice(true);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setReSingNotice(false), 1800);
  }, []);

  const toggleLive = useCallback(() => {
    onUpdate({
      ...state,
      live: !state.live,
    });
  }, [state, onUpdate]);

  const finishNow = useCallback(() => {
    if (finished || !window.confirm('确定提前结束本场连唱？未唱曲目不会计入已唱。')) return;
    const nowMs = Date.now();
    const start = state.start > 0 ? state.start : nowMs;
    onUpdate({ ...state, start, end: Math.max(start, nowMs) });
  }, [finished, state, onUpdate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (locked || document.querySelector('dialog[open]') || isEditableElement(e.target)) return;
      if (e.code === 'Space' && e.target instanceof HTMLElement && e.target.closest('button')) return;
      if (e.code === 'Space' || e.key === 'ArrowRight') {
        if (!finished) {
          e.preventDefault();
          advance(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advance, finished, locked]);

  const syncLabel = !canSync
    ? '本地预览'
    : syncStatus === 'saving'
      ? '同步中…'
      : syncStatus === 'saved'
        ? '已同步'
        : syncStatus === 'conflict'
          ? '检测到版本冲突'
          : syncStatus === 'error'
            ? '同步失败'
            : '待同步';

  const progressPct = total > 0 ? Math.min(100, Math.round((state.i / total) * 100)) : 0;

  return (
    <section className="promptDeck" aria-label="连唱大字提词台">
      <div className="promptTopBar">
        <button type="button" className="btn sm" onClick={onExit}>
          <ArrowLeft />
          返回编辑歌单
        </button>

        <div className="promptStatusCluster">
          <span className={'promptChip' + (wakeLock.active ? ' ok' : '')}>
            <Sun />
            {wakeLock.active ? '屏幕常亮中' : '防熄屏未锁定'}
          </span>

          <span
            className={
              'promptChip' +
              (syncStatus === 'conflict' || syncStatus === 'error'
                ? ' err'
                : syncStatus === 'saved'
                  ? ' ok'
                  : '')
            }
          >
            {syncLabel}
          </span>

          {syncStatus === 'conflict' && (
            <button type="button" className="btn sm primary" onClick={onReloadSync}>
              <RefreshCw />
              载入最新
            </button>
          )}
          {syncStatus === 'error' && (
            <button type="button" className="btn sm" onClick={onRetrySync}>
              <RefreshCw />
              重试同步
            </button>
          )}
        </div>
      </div>

      {wakeLock.message && (
        <div className="toolInfoBanner" role="status">
          {wakeLock.message}
        </div>
      )}

      {syncError && (
        <div className="toolErrorBanner" role="alert">
          <span>{syncError}</span>
        </div>
      )}

      <div className="promptMeterRow">
        <div className="promptCounter">
          <span className="promptIndexNum">
            {finished ? state.i : state.i + 1} / {total}
          </span>
          <span className="promptStats">
            已唱 {sungCount} · 跳过 {skippedCount}
          </span>
        </div>
        <div className="promptClock" aria-label="累计时长">
          {formatDuration(elapsedMs)}
        </div>
      </div>

      <div className="promptProgressTrack" aria-hidden="true">
        <div className="promptProgressFill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="promptStageCard">
        {finished ? (
          <div className="promptFinished">
            <h2>{state.i < total ? '本场连唱已提前结束' : '本场连唱已完成'}</h2>
            <p>
              共 {total} 首曲目 · 已唱 {sungCount} 首 · 跳过 {skippedCount} 首 · 用时{' '}
              {formatDuration(elapsedMs)}
            </p>
            <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
              <button type="button" className="btn" disabled={locked} onClick={goPrev}>
                <Undo2 />
                {state.i < total ? '继续本场连唱' : '回到最后一首'}
              </button>
              <button type="button" className="btn primary" onClick={onExit}>
                返回歌单编排
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="promptCurrentLabel">
              第 {String(state.i + 1).padStart(2, '0')} 首
              {reSingNotice && <span className="promptReSingTag">重唱当前曲目（不增加计数）</span>}
            </div>
            <h1 className="promptSongTitle">
              {currentSong ? currentSong.title : '此槽位曲目已从曲库移除'}
            </h1>
            <p className="promptSongArtist">
              {currentSong
                ? currentSong.artist || currentSong.style
                : '请点击「跳过这首」或返回歌单替换'}
            </p>

            <div className="promptNextRow">
              <span className="promptNextTag">下一首</span>
              <span className="promptNextTitle">
                {nextSong
                  ? `${nextSong.title}${nextSong.artist ? ` · ${nextSong.artist}` : ''}`
                  : state.i + 1 >= total
                    ? '这已是最后一首'
                    : '曲目已从曲库移除'}
              </span>
            </div>
          </>
        )}
      </div>

      {!finished && (
        <div className="promptControls">
          <button
            type="button"
            className="btn primary promptPrimaryBtn"
            disabled={locked || !currentSong} onClick={() => advance(false)}
          >
            <Check />
            <span>唱完下一首</span>
            <kbd className="promptKbd">Space / →</kbd>
          </button>

          <div className="promptSecondaryGrid">
            <button
              type="button"
              className="btn promptTouchBtn"
              disabled={locked} onClick={() => advance(true)}
            >
              <SkipForward />
              跳过这首
            </button>

            <button
              type="button"
              className="btn promptTouchBtn"
              disabled={locked || !currentSong} onClick={reSing}
            >
              <RotateCcw />
              重唱当前
            </button>

            <button
              type="button"
              className="btn promptTouchBtn"
              disabled={locked || state.i <= 0}
              onClick={goPrev}
            >
              <Undo2 />
              回退上一首
            </button>
          </div>
        </div>
      )}

      <div className="promptFooterRow">
        <button
          type="button"
          className={'btn sm' + (state.live ? ' primary' : '')}
          aria-pressed={state.live}
          disabled={locked} onClick={toggleLive}
        >
          <Radio />
          {state.live ? 'OBS 实时同步：已开启' : 'OBS 实时同步：已暂停'}
        </button>

        {!finished && (
          <button type="button" className="btn ghost danger sm" disabled={locked} onClick={finishNow}>
            <Square />
            结束本场连唱
          </button>
        )}
      </div>
    </section>
  );
}
