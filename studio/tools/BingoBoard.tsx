import { useMemo, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Grid3x3,
  Radio,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type { SingerProfile } from '../../src/types';
import {
  bingoLines,
  resolveStageSong,
  type BingoMode,
  type BingoState,
} from '../../shared/liveStage';
import { generateBingo, stagePool } from '../../shared/stageGenerator';
import type { StageController } from './useStage';

export interface BingoBoardProps {
  singer: SingerProfile;
  stage: StageController;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

export function BingoBoard({ singer, stage, onNotify }: BingoBoardProps) {
  const songs = singer.songs;
  const board = stage.snapshot.state.b;

  const [freeOnly, setFreeOnly] = useState(false);
  const [excludeSc, setExcludeSc] = useState(true);
  const [excludeHighTier, setExcludeHighTier] = useState(true);
  const [celebrateText, setCelebrateText] = useState('');

  const songIndexById = useMemo(() => {
    const map = new Map<string, number>();
    songs.forEach((s, idx) => map.set(s.id, idx));
    return map;
  }, [songs]);

  const pool = useMemo(
    () =>
      stagePool(songs, {
        styles: [],
        freeOnly,
        excludeSc,
        excludeHighTier,
      }),
    [songs, freeOnly, excludeSc, excludeHighTier]
  );

  const completedLines = useMemo(() => (board ? bingoLines(board.mask) : []), [board]);
  const winningCells = useMemo(() => {
    let union = 0;
    for (const line of completedLines) union |= line;
    return union;
  }, [completedLines]);

  const commitBoard = (next: BingoState | null) => {
    stage.commit((prev) => ({ ...prev, b: next }));
  };

  const handleGenerate = () => {
    if (pool.length < 9) {
      onNotify(`符合当前筛选的歌曲只有 ${pool.length} 首，生成 3×3 宾果至少需要 9 首`, 'err');
      return;
    }
    const picked = generateBingo(pool);
    const indices = picked.map((s) => songIndexById.get(s.id)!);
    setCelebrateText('');
    commitBoard({
      q: indices,
      mask: 0,
      mode: board?.mode ?? 'open',
      live: board?.live ?? true,
    });
    onNotify('已生成全新的 3×3 宾果盘面');
  };

  const handleToggleCell = (cellIndex: number) => {
    if (!board) return;
    const prevLines = bingoLines(board.mask);
    const nextMask = board.mask ^ (1 << cellIndex);
    const nextLines = bingoLines(nextMask);
    const newlyCompleted = nextLines.filter((line) => !prevLines.includes(line));

    if (newlyCompleted.length > 0) {
      setCelebrateText(
        newlyCompleted.length > 1
          ? `BINGO! 本次同时达成 ${newlyCompleted.length} 条连线（共 ${nextLines.length} 条）`
          : `BINGO! 达成第 ${nextLines.length} 条连线`
      );
    } else if (nextLines.length === 0) {
      setCelebrateText('');
    }

    commitBoard({ ...board, mask: nextMask });
  };

  const handleReplaceCell = (cellIndex: number) => {
    if (!board) return;
    const used = new Set(board.q);
    const candidates = pool.filter((s) => {
      const idx = songIndexById.get(s.id);
      return idx !== undefined && !used.has(idx);
    });
    if (candidates.length === 0) {
      onNotify('当前筛选池中没有其他可替换曲目', 'err');
      return;
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const chosenIdx = songIndexById.get(chosen.id)!;
    const nextQ = board.q.slice();
    nextQ[cellIndex] = chosenIdx;
    // Clear check mark on the replaced cell.
    const nextMask = board.mask & ~(1 << cellIndex);
    setCelebrateText('');
    commitBoard({ ...board, q: nextQ, mask: nextMask });
  };

  const handleModeChange = (mode: BingoMode) => {
    if (!board || board.mode === mode) return;
    commitBoard({ ...board, mode });
  };

  const handleResetChecks = () => {
    if (!board) return;
    setCelebrateText('');
    commitBoard({ ...board, mask: 0 });
    onNotify('已重置全部打卡状态，保留当前九宫格曲目');
  };

  const handleToggleLive = () => {
    if (!board) return;
    commitBoard({ ...board, live: !board.live });
  };

  const checkedCount = board
    ? Array.from({ length: 9 }, (_, i) => (board.mask >> i) & 1).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <section className="sheet toolWorkspace">
      <div className="toolHeader">
        <div>
          <h2 className="row" style={{ gap: 8 }}>
            <Grid3x3 />
            <span>3×3 点歌宾果翻牌台</span>
          </h2>
          <p className="toolLead">
            支持明牌与盲盒两种玩法，翻牌自动同步至 OBS 挂件。盲盒模式下，未翻开的格子不会向公开接口暴露歌名。
          </p>
        </div>

        <div className="row">
          <button type="button" className="btn primary" onClick={handleGenerate}>
            <Shuffle />
            {board ? '重新生成九宫格' : '生成九宫格'}
          </button>
          {board && (
            <button type="button" className="btn sm" onClick={handleResetChecks}>
              <RotateCcw />
              重置打卡
            </button>
          )}
        </div>
      </div>

      {!stage.canSync && (
        <div className="toolInfoBanner" role="status">
          当前为管理员跨主播预览视图，可在本地测试翻牌与连线；真实 OBS 同步需在绑定主播专属入口操作。
        </div>
      )}

      {stage.status === 'conflict' && (
        <div className="toolErrorBanner" role="alert">
          <span>{stage.error}</span>
          <button type="button" className="btn sm primary" onClick={() => void stage.reload()}>
            <RefreshCw />
            载入最新盘面
          </button>
        </div>
      )}

      <div className="bingoToolbar">
        <div className="row">
          <button
            type="button"
            className="btn sm"
            aria-pressed={freeOnly}
            onClick={() => setFreeOnly((v) => !v)}
          >
            仅免费曲目
          </button>
          <button
            type="button"
            className="btn sm"
            aria-pressed={excludeSc}
            disabled={freeOnly}
            onClick={() => setExcludeSc((v) => !v)}
          >
            排除 SC
          </button>
          <button
            type="button"
            className="btn sm"
            aria-pressed={excludeHighTier}
            disabled={freeOnly}
            onClick={() => setExcludeHighTier((v) => !v)}
          >
            排除舰长 / 提督 / 总督
          </button>
        </div>

        {board && (
          <div className="row">
            <div className="segSwitch" role="group" aria-label="宾果玩法模式">
              <button
                type="button"
                aria-pressed={board.mode === 'open'}
                onClick={() => handleModeChange('open')}
              >
                <Eye style={{ width: 13, height: 13, marginRight: 4 }} />
                明牌展示
              </button>
              <button
                type="button"
                aria-pressed={board.mode === 'blind'}
                onClick={() => handleModeChange('blind')}
              >
                <EyeOff style={{ width: 13, height: 13, marginRight: 4 }} />
                盲盒翻牌
              </button>
            </div>

            <button
              type="button"
              className={'btn sm' + (board.live ? ' primary' : '')}
              aria-pressed={board.live}
              onClick={handleToggleLive}
            >
              <Radio />
              {board.live ? 'OBS 同步：开' : 'OBS 同步：关'}
            </button>
          </div>
        )}
      </div>

      {celebrateText && (
        <div className="bingoCelebrateBanner" role="status">
          <Sparkles />
          <strong>{celebrateText}</strong>
        </div>
      )}

      {!board ? (
        <div className="toolEmptyBox">
          <p>当前尚未生成宾果盘面。符合筛选的曲库共 {pool.length} 首。</p>
          <button
            type="button"
            className="btn primary"
            disabled={pool.length < 9}
            onClick={handleGenerate}
          >
            <Shuffle />
            生成 3×3 宾果盘
          </button>
        </div>
      ) : (
        <>
          <div className="line" style={{ fontSize: 13, color: 'var(--muted)' }}>
            <span>
              已翻牌 <strong>{checkedCount} / 9</strong> · 已达成连线{' '}
              <strong>{completedLines.length}</strong> 条
            </span>
            <span>
              {board.mode === 'blind'
                ? '盲盒模式：工作台为主播透视视角，观众 OBS 仅显示已翻开曲目'
                : '明牌模式：观众 OBS 可直接看到全部九首曲目'}
            </span>
          </div>

          <div className="bingoGrid" role="grid" aria-label="3×3 宾果九宫格">
            {board.q.map((songIdx, cellIdx) => {
              const song = resolveStageSong(songs, songIdx);
              const checked = ((board.mask >> cellIdx) & 1) === 1;
              const inWinLine = ((winningCells >> cellIdx) & 1) === 1;
              const num = String(cellIdx + 1).padStart(2, '0');
              return (
                <div
                  key={cellIdx}
                  role="gridcell"
                  className={
                    'bingoCell' +
                    (checked ? ' checked' : '') +
                    (inWinLine ? ' winning' : '') +
                    (board.mode === 'blind' && !checked ? ' blindCell' : '')
                  }
                >
                  <button
                    type="button"
                    className="bingoCellMain"
                    aria-pressed={checked}
                    onClick={() => handleToggleCell(cellIdx)}
                  >
                    <span className="bingoCellHead">
                      <span className="bingoCellNum">{num}</span>
                      {checked && (
                        <span className="bingoStamp" aria-label="已翻牌">
                          <Check />
                        </span>
                      )}
                    </span>

                    <strong className="bingoCellTitle">
                      {song ? song.title : '曲目已移除'}
                    </strong>
                    <small className="bingoCellArtist">
                      {song
                        ? song.artist || song.style
                        : '点击下方换歌'}
                    </small>
                    {board.mode === 'blind' && !checked && (
                      <span className="bingoBlindHint">观众端隐藏中</span>
                    )}
                  </button>

                  <div className="bingoCellFoot">
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => handleReplaceCell(cellIdx)}
                    >
                      <RefreshCw />
                      换歌
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
