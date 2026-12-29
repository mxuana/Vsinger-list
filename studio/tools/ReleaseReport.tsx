import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { SingerProfile, SongItem } from '../../src/types';
import { sanitizeFilename } from '../../shared/canvasUtils';
import { copyToClipboard } from '../../shared/clipboard';
import { addedSongs } from '../../shared/releaseDiff';
import { paginateSongbook } from '../../shared/songbookPagination';
import {
  buildReleaseCopy,
  exportReleaseZip,
  renderReleaseCover,
} from './releaseCanvas';

export interface HistoryMetaRow {
  version: number;
  created_at: number;
  actor: string;
  action: string;
  count: number;
}

export interface JustPublishedDiff {
  singerId: string;
  fromVersion: number;
  toVersion: number;
  added: SongItem[];
}

export interface ReleaseReportProps {
  singer: SingerProfile;
  currentVersion: number;
  volume?: number;
  shareUrl: string;
  apiPrefix: string;
  justPublished?: JustPublishedDiff | null;
  onNotify: (msg: string, kind?: 'ok' | 'err') => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ReleaseReport({
  singer,
  currentVersion,
  volume,
  shareUrl,
  apiPrefix,
  justPublished,
  onNotify,
}: ReleaseReportProps) {
  const [history, setHistory] = useState<HistoryMetaRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diffError, setDiffError] = useState('');
  const [diffSongs, setDiffSongs] = useState<SongItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [copyText, setCopyText] = useState('');
  const [copyEdited, setCopyEdited] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const [coverUrl, setCoverUrl] = useState('');
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverLoading, setCoverLoading] = useState(false);

  const [zipProgress, setZipProgress] = useState<{ step: string; current: number; total: number } | null>(null);
  const zipAbortRef = useRef<AbortController | null>(null);
  const coverAbortRef = useRef<AbortController | null>(null);

  const diffAbort = useRef<AbortController | null>(null);
  const diffSequence = useRef(0);
  const copiedTimer = useRef<number | undefined>(undefined);
  const [coverError, setCoverError] = useState('');

  const availableBaseVersions = useMemo(
    () => history.filter((row) => row.version < currentVersion),
    [history, currentVersion]
  );

  const loadSnapshotDiff = useCallback(
    async (version: number) => {
      diffAbort.current?.abort();
      const controller = new AbortController();
      diffAbort.current = controller;
      const seq = ++diffSequence.current;
      const stale = () => controller.signal.aborted || seq !== diffSequence.current;
      setDiffSongs([]);
      setSelectedIds(new Set());
      setLoadingDiff(true);
      setDiffError('');
      try {
        const res = await fetch(`/api/${apiPrefix}history/${version}`, {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
        });
        const data = (await res.json()) as { profile?: SingerProfile; error?: string };
        if (stale()) return;
        if (!res.ok || !data.profile) {
          setDiffSongs([]);
          setSelectedIds(new Set());
          setDiffError(data.error || `历史版本 v${version} 已不可用，请选择其他保留的历史快照`);
          return;
        }
        const added = addedSongs(data.profile.songs, singer.songs);
        setDiffSongs(added);
        setSelectedIds(new Set(added.map((s) => s.id)));
        setCopyEdited(false);
      } catch {
        if (!stale()) setDiffError('载入历史快照失败，请检查网络或重新选择版本');
      } finally {
        if (!stale()) setLoadingDiff(false);
      }
    },
    [apiPrefix, singer.songs]
  );

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    setLoadingDiff(false);
    setDiffSongs([]);
    setSelectedIds(new Set());
    setDiffError('');
    fetch(`/api/${apiPrefix}history`, { method: 'GET', cache: 'no-store' })
      .then((res) => res.json())
      .then((rows: HistoryMetaRow[] | { error?: string }) => {
        if (!active) return;
        if (!Array.isArray(rows)) {
          setHistory([]);
          setDiffError((rows as { error?: string }).error || '无法读取历史版本列表');
          setLoadingHistory(false);
          return;
        }
        setHistory(rows);
        setLoadingHistory(false);

        const prevCandidates = rows.filter((r) => r.version < currentVersion);
        if (
          justPublished &&
          justPublished.singerId === singer.id &&
          justPublished.toVersion === currentVersion
        ) {
          setBaseVersion(justPublished.fromVersion);
          setDiffSongs(justPublished.added);
          setSelectedIds(new Set(justPublished.added.map((s) => s.id)));
          setCopyEdited(false);
          return;
        }

        const latestPrev = prevCandidates[0];
        if (latestPrev) {
          setBaseVersion(latestPrev.version);
          void loadSnapshotDiff(latestPrev.version);
        } else {
          setBaseVersion(null);
          // Fallback: songs marked as isNew if this is v1 with no previous history.
          const fallbackNew = singer.songs.filter((s) => s.isNew);
          setDiffSongs(fallbackNew);
          setSelectedIds(new Set(fallbackNew.map((s) => s.id)));
          setCopyEdited(false);
        }
      })
      .catch(() => {
        if (!active) return;
        setLoadingHistory(false);
        setDiffError('无法获取历史版本，请稍后重试');
      });

    return () => {
      active = false;
      diffAbort.current?.abort();
    };
  }, [apiPrefix, currentVersion, justPublished, singer.id, singer.songs, loadSnapshotDiff]);

  const selectedSongs = useMemo(
    () => diffSongs.filter((s) => selectedIds.has(s.id)),
    [diffSongs, selectedIds]
  );

  const pageCount = useMemo(() => {
    if (selectedSongs.length === 0) return 0;
    return paginateSongbook(selectedSongs, {
      format: '3:4',
      mode: 'style',
      showNotice: false,
    }).length;
  }, [selectedSongs]);

  useEffect(() => {
    if (!copyEdited) {
      setCopyText(selectedSongs.length > 0 ? buildReleaseCopy(singer, selectedSongs, shareUrl) : '');
    }
  }, [singer, selectedSongs, shareUrl, copyEdited]);

  // Live preview of the 00-新歌到货.png cover
  useEffect(() => {
    coverAbortRef.current?.abort();
    setCoverBlob(null);
    setCoverUrl('');
    setCoverError('');
    if (selectedSongs.length === 0) {
      setCoverLoading(false);
      return;
    }

    const controller = new AbortController();
    coverAbortRef.current = controller;
    setCoverLoading(true);

    const timer = window.setTimeout(() => {
      renderReleaseCover({
        singer,
        songs: selectedSongs,
        url: shareUrl,
        volume,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          const nextUrl = URL.createObjectURL(res.blob);
          setCoverBlob(res.blob);
          setCoverUrl(nextUrl);
          setCoverLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setCoverLoading(false);
          setCoverError('封面绘制失败，请重新勾选曲目重试');
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [singer, selectedSongs, shareUrl, volume]);

  useEffect(() => {
    return () => {
      window.clearTimeout(copiedTimer.current);
      zipAbortRef.current?.abort();
      coverAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => () => {
    if (coverUrl) URL.revokeObjectURL(coverUrl);
  }, [coverUrl]);

  const toggleSong = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadCover = () => {
    if (!coverBlob) return;
    downloadBlob(coverBlob, '00-新歌到货.png');
    onNotify('已下载「00-新歌到货.png」');
  };

  const handleCopyText = async () => {
    if (!copyText.trim()) return;
    const ok = await copyToClipboard(copyText);
    if (ok) {
      setCopiedText(true);
      onNotify('动态文案已复制到剪贴板');
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedText(false), 2000);
    } else {
      onNotify('自动复制失败，请手动全选文本框复制', 'err');
    }
  };

  const handleExportZip = async () => {
    if (selectedSongs.length === 0) {
      onNotify('请至少勾选一首新增曲目', 'err');
      return;
    }
    zipAbortRef.current?.abort();
    const controller = new AbortController();
    zipAbortRef.current = controller;
    try {
      const zipBlob = await exportReleaseZip({
        singer,
        songs: selectedSongs,
        url: shareUrl,
        volume,
        copy: copyText || buildReleaseCopy(singer, selectedSongs, shareUrl),
        signal: controller.signal,
        onProgress: (step, current, total) => setZipProgress({ step, current, total }),
      });
      if (controller.signal.aborted) return;
      downloadBlob(zipBlob, `${singer.name}_上新战报_v${currentVersion}.zip`);
      onNotify(`已打包导出封面 + ${pageCount} 页新歌单 + 动态文案`);
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        onNotify(e instanceof Error ? e.message : 'ZIP 导出失败，请重试', 'err');
      }
    } finally {
      setZipProgress(null);
    }
  };

  return (
    <section className="sheet toolWorkspace">
      <div className="toolHeader">
        <div>
          <h2 className="row" style={{ gap: 8 }}>
            <Sparkles />
            <span>新歌上新战报</span>
          </h2>
          <p className="toolLead">
            按稳定曲目编号自动对比历史版本，剔除改名与改价干扰，一键生成「新歌到货」封面、3:4 分页新歌单与动态文案 ZIP。
          </p>
        </div>
      </div>

      <div className="releaseCompareBar">
        <label className="field" style={{ flex: '1 1 260px' }}>
          对比基准版本（当前线上版：v{currentVersion}）
          <select
            disabled={loadingHistory || availableBaseVersions.length === 0}
            value={baseVersion ?? ''}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isInteger(v) && v > 0) {
                setBaseVersion(v);
                void loadSnapshotDiff(v);
              }
            }}
          >
            {availableBaseVersions.length === 0 ? (
              <option value="">暂无更早版本（已自动筛选标为「新学」的曲目）</option>
            ) : (
              availableBaseVersions.map((row) => (
                <option key={row.version} value={row.version}>
                  v{row.version} · {row.action}（{row.count} 首 ·{' '}
                  {new Date(row.created_at * 1000).toLocaleDateString('zh-CN')}）
                </option>
              ))
            )}
          </select>
        </label>

        {baseVersion !== null && (
          <button
            type="button"
            className="btn sm"
            style={{ alignSelf: 'flex-end' }}
            disabled={loadingDiff}
            onClick={() => void loadSnapshotDiff(baseVersion)}
          >
            <RefreshCw />
            重新对比
          </button>
        )}
      </div>

      {diffError && (
        <div className="toolErrorBanner" role="alert">
          <span>{diffError}</span>
        </div>
      )}

      {loadingHistory || loadingDiff ? (
        <div className="toolEmptyBox">
          <p>正在比对版本曲目差异…</p>
        </div>
      ) : diffSongs.length === 0 ? (
        <div className="toolEmptyBox">
          <p>
            {diffError ? '暂时无法完成版本对比。' : baseVersion === null
              ? '没有更早的历史版本，当前歌单也没有标为「新学」的曲目。'
              : '与所选基准版本相比，没有检测到新增曲目（修改歌名、原唱、礼物档位或顺序不计为新增）。'}
          </p>
          {availableBaseVersions.length > 1 && (
            <small>你可以在上方下拉菜单选择更早的历史快照进行对比。</small>
          )}
        </div>
      ) : (
        <div className="releaseGrid">
          {/* Left: Song selection & copy */}
          <div className="releaseColumn">
            <div className="line">
              <h3>
                新增曲目 · {selectedSongs.length} / {diffSongs.length} 首
              </h3>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setSelectedIds(new Set(diffSongs.map((s) => s.id)))}
                >
                  全选
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setSelectedIds(new Set())}
                >
                  清空
                </button>
              </div>
            </div>

            <div className="releaseSongList">
              {diffSongs.map((song) => {
                const checked = selectedIds.has(song.id);
                return (
                  <button
                    key={song.id}
                    type="button"
                    className={'releaseSongItem' + (checked ? ' selected' : '')}
                    aria-pressed={checked}
                    onClick={() => toggleSong(song.id)}
                  >
                    <span className="checkDot">{checked && <Check />}</span>
                    <span className="releaseSongText">
                      <strong>{song.title}</strong>
                      {song.artist && <small>{song.artist}</small>}
                    </span>
                    <span className="diffTag">{song.style}</span>
                  </button>
                );
              })}
            </div>

            <label className="field" style={{ marginTop: 14 }}>
              动态宣传文案（将作为「动态文案.txt」一并打包）
              <textarea
                rows={7}
                value={copyText}
                onChange={(e) => {
                  setCopyText(e.target.value);
                  setCopyEdited(true);
                }}
              />
            </label>

            <div className="row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn sm"
                disabled={!copyText.trim()}
                onClick={() => void handleCopyText()}
              >
                {copiedText ? <Check /> : <Copy />}
                {copiedText ? '已复制文案' : '复制文案'}
              </button>
              {copyEdited && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setCopyEdited(false)}
                >
                  恢复默认文案
                </button>
              )}
            </div>
          </div>

          {/* Right: Live cover preview & ZIP export */}
          <div className="releaseColumn">
            <div className="line">
              <h3>封面预览 · 1800 × 2400</h3>
              <small>预计生成封面 + {pageCount} 页新歌单 + 文案</small>
            </div>

            <div className="releasePreviewBox">
              {coverUrl ? (
                <img src={coverUrl} alt="新歌到货封面预览" className="releasePreviewImg" />
              ) : (
                <div className="releasePreviewPlaceholder">
                  <ImageIcon />
                  {coverError ? <span role="alert">{coverError}</span> :
                    <span>{coverLoading ? '正在绘制封面…' : '勾选新歌以生成预览'}</span>}
                </div>
              )}
            </div>

            {zipProgress && (
              <div className="toolInfoBanner" role="status" style={{ marginTop: 12 }}>
                <span>
                  {zipProgress.step}（{zipProgress.current}/{zipProgress.total}）
                </span>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => zipAbortRef.current?.abort()}
                >
                  <X />
                  取消
                </button>
              </div>
            )}

            <div className="row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn"
                disabled={!coverBlob || coverLoading}
                onClick={handleDownloadCover}
              >
                <Download />
                下载封面 PNG
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={selectedSongs.length === 0 || Boolean(zipProgress)}
                onClick={() => void handleExportZip()}
              >
                <FileArchive />
                {zipProgress ? '打包中…' : '一键导出战报 ZIP'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
