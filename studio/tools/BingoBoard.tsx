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
import { getSongPrices } from '../../shared/songs';
import type { StageController } from './useStage';

export interface BingoBoardProps {
  singer: SingerProfile;
  stage: StageController;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

export function validBingoMask(b: BingoState) {
  return b.q.reduce((mask, index, i) => index < 0 ? mask & ~(1 << i) : mask, b.mask);
}

export function BingoBoard({ singer, stage, onNotify }: BingoBoardProps) {
  const songs = singer.songs;
  const board = stage.snapshot.state.b;

  const [freeOnly, setFreeOnly] = useState(false);
  const [excludeSc, setExcludeSc] = useState(true);
  const [excludeHighTier, setExcludeHighTier] = useState(true);
  const [preset, setPreset] = useState<BingoMode>('open');
  const locked = stage.status === 'loading' || stage.status === 'conflict' || stage.status === 'error';
  const hasPrices = songs.some((s) => getSongPrices(s).length > 0);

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

  const completedLines = useMemo(() => (board ? bingoLines(validBingoMask(board)) : []), [board]);
  const winningCells = useMemo(() => {
    let union = 0;
    for (const line of completedLines) union |= line;
    return union;
  }, [completedLines]);

  const changeBoard = (change: (b: BingoState) => BingoState) => {
    stage.commit((prev) => prev.b ? { ...prev, b: change(prev.b) } : prev);
  };

  const handleGenerate = () => {
    if (pool.length < 9) {
      onNotify(`符合当前筛选的歌曲只有 ${pool.length} 首，生成 3×3 宾果至少需要 9 首`, 'err');
      return;
    }
    const picked = generateBingo(pool);
    const indices = picked.map((s) => songIndexById.get(s.id)!);
    stage.commit((prev) => ({
      ...prev,
      b: { q: indices, mask: 0, mode: prev.b?.mode ?? preset, live: prev.b?.live ?? false },
    }));
    onNotify('已生成全新的 3×3 宾果盘面');
  };

  const handleToggleCell = (cellIndex: number) => {
    changeBoard((b) => b.q[cellIndex] < 0 ? b : {
      ...b, mask: validBingoMask(b) ^ (1 << cellIndex),
    });
  };

  const handleReplaceCell = (cellIndex: number) => {
    if (board?.live && !window.confirm('OBS 同步中，确定更换这首歌并清除该格打卡？')) return;
    changeBoard((b) => {
      const used = new Set(b.q);
      const candidates = pool.map((s) => songIndexById.get(s.id)!).filter((i) => !used.has(i));
      if (!candidates.length) {
        onNotify('当前筛选池中没有其他可替换曲目', 'err');
        return b;
      }
      const q = b.q.slice();
      q[cellIndex] = candidates[Math.floor(Math.random() * candidates.length)];
      return { ...b, q, mask: b.mask & ~(1 << cellIndex) };
    });
  };

  const handleModeChange = (mode: BingoMode) => {
    setPreset(mode);
    if (board) changeBoard((b) => ({ ...b, mode }));
  };

  const handleResetChecks = () => {
    changeBoard((b) => ({ ...b, mask: 0 }));
    onNotify('已重置全部打卡状态，保留当前九宫格曲目');
  };

  const handleToggleLive = () => changeBoard((b) => ({ ...b, live: !b.live }));
  const mask = board ? validBingoMask(board) : 0;
  const checkedCount = board
    ? Array.from({ length: 9 }, (_, i) => (mask >> i) & 1).reduce((a, b) => a + b, 0)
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
            支持明牌与盲盒两种玩法，开启 OBS 同步后，翻牌会实时更新挂件。盲盒模式下，未翻开的格子不会向公开接口暴露歌名。
          </p>
        </div>

        <div className="row">
          <button type="button" className="btn primary" disabled={locked} onClick={handleGenerate}>
            <Shuffle />
            {board ? '重新生成九宫格' : '生成九宫格'}
          </button>
          {board && (
            <button type="button" className="btn sm" disabled={locked} onClick={handleResetChecks}>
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

      {stage.status === 'error' && (
        <div className="toolErrorBanner" role="alert">
          <span>{stage.error}</span>
          <button type="button" className="btn sm" onClick={stage.retry}>重试同步</button>
        </div>
      )}

      <div className="bingoToolbar">
        {hasPrices && <div className="row">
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
        </div>}

        <div className="row">
          <div className="segSwitch" role="group" aria-label="宾果玩法模式">
            <button
              type="button"
              disabled={locked}
              aria-pressed={(board?.mode ?? preset) === 'open'}
              onClick={() => handleModeChange('open')}
            >
              <Eye style={{ width: 13, height: 13, marginRight: 4 }} />
              明牌展示
            </button>
            <button
              type="button"
              disabled={locked}
              aria-pressed={(board?.mode ?? preset) === 'blind'}
              onClick={() => handleModeChange('blind')}
            >
              <EyeOff style={{ width: 13, height: 13, marginRight: 4 }} />
              盲盒翻牌
            </button>
          </div>

          {board && <button
            disabled={locked}
            type="button"
            className={'btn sm' + (board.live ? ' primary' : '')}
            aria-pressed={board.live}
            onClick={handleToggleLive}
          >
            <Radio />
            {board.live ? 'OBS 同步：开' : 'OBS 同步：关'}
          </button>}
        </div>
      </div>

      {completedLines.length > 0 && (
        <div className="bingoCelebrateBanner" role="status">
          <Sparkles />
          <strong>BINGO! 已达成 {completedLines.length} 条连线</strong>
        </div>
      )}

      {!board ? (
        <div className="toolEmptyBox">
          <p>当前尚未生成宾果盘面。符合筛选的曲库共 {pool.length} 首。</p>
          <button
            type="button"
            className="btn primary"
            disabled={locked || pool.length < 9}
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
              const checked = ((mask >> cellIdx) & 1) === 1;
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
                    disabled={locked || !song}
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
                      disabled={locked}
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
