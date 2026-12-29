import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  GripVertical,
  ListMusic,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { SingerProfile, SongItem } from '../../src/types';
import { resolveStageSong, type MarathonState } from '../../shared/liveStage';
import { getSongPrices } from '../../shared/songs';
import { sanitizeFilename } from '../../shared/canvasUtils';
import { generateMarathon, stagePool } from '../../shared/stageGenerator';
import { packMarathonPostersZip, renderMarathonPosters } from './marathonCanvas';
import { MarathonPrompt } from './MarathonPrompt';
import type { StageController } from './useStage';

const PRESET_COUNTS = [30, 50, 100] as const;

export interface MarathonEditorProps {
  singer: SingerProfile;
  volume?: number;
  shareUrl: string;
  stage: StageController;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function MarathonEditor({
  singer,
  volume,
  shareUrl,
  stage,
  onNotify,
}: MarathonEditorProps) {
  const songs = singer.songs;
  const savedMarathon = stage.snapshot.state.m;

  const [mode, setMode] = useState<'edit' | 'prompt'>('edit');
  const [targetCount, setTargetCount] = useState(100);
  const [selectedStyles, setSelectedStyles] = useState<string[]>([]);
  const [freeOnly, setFreeOnly] = useState(false);
  const [excludeSc, setExcludeSc] = useState(true);
  const [excludeHighTier, setExcludeHighTier] = useState(true);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [pinQuery, setPinQuery] = useState('');
  const [queueIndices, setQueueIndices] = useState<number[]>(() => savedMarathon?.q ?? []);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => exportAbortRef.current?.abort();
  }, []);

  const initialized = useRef(false);
  const previous = useRef({ ...stage.snapshot, songs });
  const [queueDirty, setQueueDirty] = useState(false);
  const [freshQueue, setFreshQueue] = useState(false);
  const { version, rev } = stage.snapshot;
  const locked = stage.status === 'loading' || stage.status === 'conflict' || stage.status === 'error';
  const running = savedMarathon && savedMarathon.end === null && savedMarathon.i < savedMarathon.q.length
    ? savedMarathon : null;
  const lockedCount = freshQueue ? 0 : running?.i ?? 0;
  const canContinue = running && !freshQueue && queueIndices.length > running.i &&
    running.q.slice(0, running.i).every((idx, i) => queueIndices[i] === idx);

  useEffect(() => {
    if (locked) return;
    const old = previous.current;
    const changed = old.version !== version || old.rev !== rev;
    if (!queueDirty && (!initialized.current || changed || old.state.m !== savedMarathon)) {
      setQueueIndices(savedMarathon?.q ?? []);
      setFreshQueue(false);
    } else if (queueDirty && old.version !== version) {
      // A draft holds indices in the old catalog. Translate by stable song ID.
      const byId = new Map(songs.map((song, idx) => [song.id, idx]));
      setQueueIndices((q) => q.map((idx) => byId.get(old.songs[idx]?.id) ?? -1));
    }
    initialized.current = true;
    previous.current = { ...stage.snapshot, songs };
  }, [locked, queueDirty, version, rev, savedMarathon, songs, stage.snapshot]);

  const songIndexById = useMemo(() => {
    const map = new Map<string, number>();
    songs.forEach((s, idx) => map.set(s.id, idx));
    return map;
  }, [songs]);

  const allStyles = useMemo(
    () => Array.from(new Set(songs.map((s) => s.style).filter(Boolean))),
    [songs]
  );

  const filteredPool = useMemo(
    () =>
      stagePool(songs, {
        styles: selectedStyles,
        freeOnly,
        excludeSc,
        excludeHighTier,
      }),
    [songs, selectedStyles, freeOnly, excludeSc, excludeHighTier]
  );

  const filteredPoolIds = useMemo(() => new Set(filteredPool.map((s) => s.id)), [filteredPool]);

  const ineligiblePins = useMemo(
    () =>
      pinnedIds
        .filter((id) => !filteredPoolIds.has(id))
        .map((id) => songs.find((s) => s.id === id))
        .filter((s): s is SongItem => Boolean(s)),
    [pinnedIds, filteredPoolIds, songs]
  );

  const pinCandidates = useMemo(() => {
    const q = pinQuery.trim().toLowerCase();
    if (!q) return [];
    return songs
      .filter(
        (s) =>
          !pinnedIds.includes(s.id) &&
          (s.title.toLowerCase().includes(q) || (s.artist ?? '').toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [pinQuery, songs, pinnedIds]);

  const activeQueueSongs = useMemo(
    () => queueIndices.map((idx) => resolveStageSong(songs, idx)),
    [queueIndices, songs]
  );

  const toggleStyle = (style: string) => {
    setSelectedStyles((prev) =>
      prev.includes(style) ? prev.filter((item) => item !== style) : [...prev, style]
    );
  };

  const applyCount = (n: number) => {
    const clamped = Math.max(1, Math.min(200, Math.floor(n || 1)));
    setTargetCount(clamped);
  };

  const handleGenerate = () => {
    if (pinnedIds.length > targetCount) {
      onNotify('必唱曲数量超过目标首数，请提高目标或移除部分必唱曲', 'err');
      return;
    }
    if (filteredPool.length === 0) {
      onNotify('当前筛选条件下没有可用歌曲，请放宽风格或礼物限制', 'err');
      return;
    }
    const picked = generateMarathon(filteredPool, targetCount, pinnedIds);
    const indices = picked
      .map((s) => songIndexById.get(s.id))
      .filter((idx): idx is number => idx !== undefined);
    setQueueDirty(true);
    setFreshQueue(true);
    setQueueIndices(indices);
    if (picked.length < targetCount) {
      onNotify(
        `当前符合筛选的曲库共 ${filteredPool.length} 首，已生成全部 ${picked.length} 首（不重复补足）`
      );
    } else {
      onNotify(`已生成 ${picked.length} 首连唱歌单`);
    }
  };

  const moveItem = (from: number, to: number) => {
    if (from < lockedCount || to < lockedCount || to >= queueIndices.length || from === to) return;
    setQueueDirty(true);
    setQueueIndices((prev) => {
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const replaceItem = (pos: number) => {
    if (pos < lockedCount) return;
    const used = new Set(queueIndices);
    const candidates = filteredPool.filter((s) => {
      const idx = songIndexById.get(s.id);
      return idx !== undefined && !used.has(idx);
    });
    if (candidates.length === 0) {
      onNotify('筛选池内已无其他可替换曲目', 'err');
      return;
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const chosenIdx = songIndexById.get(chosen.id)!;
    setQueueDirty(true);
    setQueueIndices((prev) => prev.map((val, i) => (i === pos ? chosenIdx : val)));
  };

  const removeItem = (pos: number) => {
    if (pos < lockedCount) return;
    setQueueDirty(true);
    setQueueIndices((prev) => prev.filter((_, i) => i !== pos));
  };

  const startPrompt = (live: boolean) => {
    if (queueIndices.length === 0) {
      onNotify('请先生成连唱歌单', 'err');
      return;
    }
    if (locked || (running && !window.confirm('确定重新从第 1 首开唱？本场已有进度将被重置。'))) return;
    setQueueDirty(false);
    setFreshQueue(false);
    const nextState: MarathonState = {
      q: queueIndices,
      i: 0,
      skip: [],
      start: Date.now(),
      end: null,
      live,
    };
    stage.commit((prev) => ({ ...prev, m: nextState }));
    setMode('prompt');
  };

  const resumeSaved = () => {
    if (locked || !savedMarathon) return;
    if (queueDirty && !window.confirm('放弃本地编排修改，恢复已保存进度？')) return;
    setQueueDirty(false);
    setFreshQueue(false);
    setQueueIndices(savedMarathon.q);
    setMode('prompt');
  };

  const saveAndContinue = () => {
    if (locked || !canContinue) return;
    stage.commit((prev) => prev.m ? { ...prev, m: { ...prev.m, q: queueIndices } } : prev);
    setQueueDirty(false);
    setMode('prompt');
  };

  const clearSaved = () => {
    if (locked || !window.confirm('确定清空连唱进度和当前编排？')) return;
    setQueueDirty(false);
    setFreshQueue(false);
    stage.commit((prev) => ({ ...prev, m: null }));
    setQueueIndices([]);
    onNotify('已清空连唱舞台进度');
  };

  const handleExportPoster = async () => {
    const validSongs = activeQueueSongs.filter((s): s is SongItem => Boolean(s));
    if (validSongs.length === 0) {
      onNotify('请先生成有效曲目后再导出预告长图', 'err');
      return;
    }
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    try {
      const chunks = await renderMarathonPosters({
        singer,
        songs: validSongs,
        url: shareUrl,
        volume,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (chunks.length === 1) {
        triggerDownload(chunks[0].blob, chunks[0].filename);
        onNotify(`已导出 ${validSongs.length} 首连唱预告长图`);
      } else {
        const zip = await packMarathonPostersZip(chunks);
        if (controller.signal.aborted) return;
        triggerDownload(zip, sanitizeFilename(`${singer.name}_连唱预告_${validSongs.length}首.zip`));
        onNotify(`曲目较长，已自动拆分为 ${chunks.length} 张高清长图并打包下载`);
      }
    } catch (e) {
      if (!controller.signal.aborted && (e as Error)?.name !== 'AbortError') {
        onNotify(e instanceof Error ? e.message : '长图导出失败，请稍后重试', 'err');
      }
    } finally {
      if (!controller.signal.aborted) setExporting(false);
    }
  };

  if (mode === 'prompt' && savedMarathon) {
    return (
      <MarathonPrompt
        songs={songs}
        state={savedMarathon}
        syncStatus={stage.status}
        syncError={stage.error}
        canSync={stage.canSync}
        onUpdate={(next) => stage.commit((prev) => ({ ...prev, m: next }))}
        onRetrySync={stage.retry}
        onReloadSync={() => void stage.reload()}
        onExit={() => setMode('edit')}
      />
    );
  }

  return (
    <section className="sheet toolWorkspace">
      <div className="toolHeader">
        <div>
          <h2 className="row" style={{ gap: 8 }}>
            <ListMusic />
            <span>百首连唱编排与提词台</span>
          </h2>
          <p className="toolLead">
            从已发布曲库中按条件无重复抽取 1–200 首曲目，支持导出完整预告长图、手机防熄屏大字提词与 OBS 实时进度同步。
          </p>
        </div>

        {savedMarathon && (
          <div className="row">
            <button type="button" className="btn primary" disabled={locked} onClick={resumeSaved}>
              <Play />
              {savedMarathon.end !== null
                ? '查看已结束场次（已唱 ' + (savedMarathon.i - savedMarathon.skip.length) + ' 首）'
                : '恢复进度（' + Math.min(savedMarathon.i + 1, savedMarathon.q.length) + '/' + savedMarathon.q.length + '）'}
            </button>
            <button type="button" className="btn ghost danger sm" disabled={locked} onClick={clearSaved}>
              清空进度
            </button>
          </div>
        )}
      </div>

      {!stage.canSync && (
        <div className="toolInfoBanner" role="status">
          当前为管理员跨主播视角，可完整体验生成、编排与导出预告长图；OBS 实时舞台同步需由绑定主播在专属主机开启。
        </div>
      )}

      {stage.status === 'conflict' && (
        <div className="toolErrorBanner" role="alert">
          <span>{stage.error}</span>
          <button type="button" className="btn sm primary" onClick={() => void stage.reload()}>
            <RefreshCw />
            载入最新进度
          </button>
        </div>
      )}

      {stage.status === 'error' && (
        <div className="toolErrorBanner" role="alert">
          <span>{stage.error}</span>
          <button type="button" className="btn sm" onClick={stage.retry}>重试同步</button>
        </div>
      )}

      {/* Generator Controls */}
      <div className="marathonConfig">
        <div className="configRow">
          <span className="configLabel">目标曲目数</span>
          <div className="row">
            {PRESET_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                className="btn sm"
                aria-pressed={targetCount === n}
                onClick={() => applyCount(n)}
              >
                {n} 首
              </button>
            ))}
            <label className="inlineNumField">
              <span>自定义</span>
              <input
                type="number"
                min={1}
                max={200}
                value={targetCount}
                onChange={(e) => applyCount(e.target.valueAsNumber)}
              />
            </label>
          </div>
        </div>

        {songs.some((song) => getSongPrices(song).length > 0) && <div className="configRow">
          <span className="configLabel">点歌档位限制</span>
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
        </div>}

        {allStyles.length > 0 && (
          <div className="configRow">
            <span className="configLabel">
              风格筛选{selectedStyles.length ? `（已选 ${selectedStyles.length}）` : '（全部风格）'}
            </span>
            <div className="chipBar" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={'filterChip' + (selectedStyles.length === 0 ? ' active' : '')}
                onClick={() => setSelectedStyles([])}
              >
                全部
              </button>
              {allStyles.map((style) => (
                <button
                  key={style}
                  type="button"
                  className={'filterChip' + (selectedStyles.includes(style) ? ' active' : '')}
                  onClick={() => toggleStyle(style)}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="configRow">
          <span className="configLabel">必唱曲置顶（选填）</span>
          <div className="pinBox">
            <div className="searchBox" style={{ maxWidth: 360 }}>
              <Search />
              <input
                type="search"
                placeholder="搜索歌名或原唱，加入必唱置顶…"
                value={pinQuery}
                onChange={(e) => setPinQuery(e.target.value)}
              />
            </div>

            {pinCandidates.length > 0 && (
              <div className="pinDropdown">
                {pinCandidates.map((song) => (
                  <button
                    key={song.id}
                    type="button"
                    className="pinCandidateBtn"
                    onClick={() => {
                      setPinnedIds((prev) => [...prev, song.id]);
                      setPinQuery('');
                    }}
                  >
                    <span>
                      <strong>{song.title}</strong>
                      {song.artist ? ` · ${song.artist}` : ''}
                    </span>
                    <Plus />
                  </button>
                ))}
              </div>
            )}

            {pinnedIds.length > 0 && (
              <div className="row" style={{ marginTop: 8 }}>
                {pinnedIds.map((id) => {
                  const song = songs.find((s) => s.id === id);
                  if (!song) return null;
                  const outOfPool = !filteredPoolIds.has(id);
                  return (
                    <span
                      key={id}
                      className={'pinTag' + (outOfPool ? ' warn' : '')}
                      title={outOfPool ? '不符合当前筛选条件，生成时将被跳过' : undefined}
                    >
                      {song.title}
                      {outOfPool && '（不符筛选）'}
                      <button
                        type="button"
                        aria-label={`移除必唱 ${song.title}`}
                        onClick={() => setPinnedIds((prev) => prev.filter((item) => item !== id))}
                      >
                        <X />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {ineligiblePins.length > 0 && (
              <small style={{ color: '#a62c3c', display: 'block', marginTop: 6 }}>
                提示：{ineligiblePins.map((s) => `《${s.title}》`).join('、')} 不符合当前风格或档位筛选，生成时不会置顶。
              </small>
            )}
          </div>
        </div>

        <div className="line" style={{ paddingTop: 6 }}>
          <span className="poolCountText">
            当前符合条件的曲库：<strong>{filteredPool.length}</strong> 首
            {filteredPool.length < targetCount && `（不足 ${targetCount} 首，将最多抽取 ${filteredPool.length} 首）`}
          </span>
          <button
            type="button"
            className="btn primary"
            disabled={locked || filteredPool.length === 0}
            onClick={handleGenerate}
          >
            <Shuffle />
            生成连唱歌单
          </button>
        </div>
      </div>

      {/* Generated Queue */}
      {queueIndices.length > 0 && (
        <div className="marathonQueueSection">
          <div className="line" style={{ marginBottom: 10 }}>
            <h3>
              待唱歌单 · {queueIndices.length} 首
            </h3>
            <div className="row">
              <button
                type="button"
                className="btn sm"
                disabled={exporting}
                onClick={() => void handleExportPoster()}
              >
                <Download />
                {exporting ? '绘制长图中…' : '导出预告长图'}
              </button>
              {canContinue && (
                <button type="button" className="btn primary sm" disabled={locked} onClick={saveAndContinue}>
                  保存修改并继续进度
                </button>
              )}
              <button
                type="button"
                className="btn sm"
                disabled={locked}
                onClick={() => startPrompt(false)}
              >
                <Play />
                {running ? '重新从第 1 首开唱' : '仅提词台开唱'}
              </button>
              <button
                type="button"
                className="btn primary sm"
                disabled={locked}
                onClick={() => startPrompt(true)}
              >
                <Radio />
                {running ? '重新开唱并同步 OBS' : '开启 OBS 同步并提词'}
              </button>
            </div>
          </div>

          <div className="marathonList" role="list">
            {queueIndices.map((songIdx, pos) => {
              const song = resolveStageSong(songs, songIdx);
              return (
                <div
                  key={`${pos}-${songIdx}`}
                  role="listitem"
                  className={'marathonRow' + (dragIndex === pos ? ' dragging' : '')}
                  draggable={pos >= lockedCount}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', String(pos));
                    setDragIndex(pos);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null) moveItem(dragIndex, pos);
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                >
                  <div className="marathonRowMain">
                    <GripVertical className="dragHandle" aria-hidden="true" />
                    <span className="marathonSeq">{String(pos + 1).padStart(2, '0')}</span>
                    <div className="marathonTrackInfo">
                      <strong>{song ? song.title : '已从曲库移除的曲目'}</strong>
                      {song?.artist && <small>{song.artist}</small>}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn ghost iconOnly"
                      aria-label={`上移第 ${pos + 1} 首`}
                      disabled={pos <= lockedCount}
                      onClick={() => moveItem(pos, pos - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      type="button"
                      className="btn ghost iconOnly"
                      aria-label={`下移第 ${pos + 1} 首`}
                      disabled={pos < lockedCount || pos === queueIndices.length - 1}
                      onClick={() => moveItem(pos, pos + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={pos < lockedCount}
                      onClick={() => replaceItem(pos)}
                    >
                      <RefreshCw />
                      换一首
                    </button>
                    <button
                      type="button"
                      className="btn ghost danger iconOnly"
                      aria-label={`移除第 ${pos + 1} 首`}
                      disabled={pos < lockedCount}
                      onClick={() => removeItem(pos)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
