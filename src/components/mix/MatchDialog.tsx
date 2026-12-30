import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Plus, Sparkles, X } from 'lucide-react';
import { sanitizeFilename } from '../../../shared/canvasUtils';
import { copyToClipboard } from '../../../shared/clipboard';
import { formatSongCommand } from '../../../shared/songs';
import { songbookUrl } from '../../../shared/singerUrl';
import type { MatchResult, SongMatchIndex } from '../../../shared/songMatch';
import type { SingerProfile, SongItem } from '../../types';
import { closeModalDialog, openModalDialog } from '../../utils/dialog';
import { MatchResults } from './MatchResults';

export interface ImportResultSummary {
  added: number;
  overflow: number;
  skippedExisting: number;
  addedIds?: string[];
}

interface MatchDialogProps {
  open: boolean;
  singer: SingerProfile;
  slug: string;
  volume?: number;
  onClose: () => void;
  onImportToMix: (songIds: string[]) => ImportResultSummary | void;
  onNotify: (msg: string, kind?: 'song' | 'info') => void;
}

export const MatchDialog: React.FC<MatchDialogProps> = ({
  open,
  singer,
  slug,
  volume,
  onClose,
  onImportToMix,
  onNotify,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const indexCacheRef = useRef<{ songs: readonly SongItem[]; index: SongMatchIndex } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const [rawText, setRawText] = useState('');
  const [matching, setMatching] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cardCopied, setCardCopied] = useState(false);
  const [localNotice, setLocalNotice] = useState('');

  const [cardMode, setCardMode] = useState(false);
  const [cardRendering, setCardRendering] = useState(false);
  const [cardError, setCardError] = useState(false);
  const [cardUrl, setCardUrl] = useState('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);

  const flashNotice = (msg: string) => {
    setLocalNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setLocalNotice('');
      setCardCopied(false);
    }, 2400);
  };

  useEffect(
    () => () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    },
    []
  );

  // Open / close native dialog, and wipe pasted text from memory on close BEFORE ref check.
  useEffect(() => {
    if (!open) {
      closeModalDialog(dialogRef.current);
      setRawText('');
      setResult(null);
      setSelectedIds(new Set());
      setCopiedId(null);
      setCardCopied(false);
      setLocalNotice('');
      setCardMode(false);
      return;
    }
    openModalDialog(dialogRef.current);
  }, [open]);

  // Invalidate stale match results if catalog songs hot-reload while the dialog stays open.
  useEffect(() => {
    if (!result) return;
    const validIds = new Set(singer.songs.map((s) => s.id));
    const nextExact = result.exact.filter((h) => validIds.has(h.song.id));
    const nextPossible = result.possible.filter((h) => validIds.has(h.song.id));
    if (nextExact.length !== result.exact.length || nextPossible.length !== result.possible.length) {
      setResult({ ...result, exact: nextExact, possible: nextPossible });
      setSelectedIds((prev) => {
        const filtered = new Set<string>();
        for (const id of prev) {
          if (validIds.has(id)) filtered.add(id);
        }
        return filtered;
      });
    }
  }, [singer.songs, result]);

  // Render 1080×1440 compatibility card on demand (single Blob shared across preview/copy/download)
  useEffect(() => {
    if (!open || !cardMode || !result) return;
    const controller = new AbortController();
    let objectUrl = '';
    setCardRendering(true);
    setCardError(false);
    setCardBlob(null);
    setCardUrl('');

    import('../../../shared/mixCanvas')
      .then(({ renderMatchCard }) =>
        renderMatchCard({
          singer,
          exactSongs: result.exact.map((h) => h.song),
          possibleCount: result.possible.length,
          inputCount: result.inputCount,
          url: songbookUrl(singer.id, slug),
          volume,
          signal: controller.signal,
        })
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(res.blob);
        setCardBlob(res.blob);
        setCardUrl(objectUrl);
        setCardRendering(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setCardError(true);
        setCardRendering(false);
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, cardMode, result, singer, slug, volume]);

  if (!open) return null;

  const handleRunMatch = async () => {
    const text = rawText.trim();
    if (!text) return;
    setMatching(true);
    try {
      let index: SongMatchIndex;
      if (indexCacheRef.current && indexCacheRef.current.songs === singer.songs) {
        index = indexCacheRef.current.index;
      } else {
        const { buildSongMatchIndex } = await import('../../../shared/songMatch');
        index = buildSongMatchIndex(singer.songs);
        indexCacheRef.current = { songs: singer.songs, index };
      }
      const next = index.match(text);
      setResult(next);
      setSelectedIds(new Set(next.exact.map((h) => h.song.id)));
      setCardMode(false);
    } finally {
      setMatching(false);
    }
  };

  const handleToggleSelect = (songId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) next.delete(songId);
      else next.add(songId);
      return next;
    });
  };

  const handleSelectAllExact = () => {
    if (!result) return;
    setSelectedIds(new Set(result.exact.map((h) => h.song.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleCopySong = async (song: SongItem) => {
    const cmd = formatSongCommand(singer.copyPrefix, song);
    const ok = await copyToClipboard(cmd, dialogRef.current);
    if (ok) {
      setCopiedId(song.id);
      flashNotice(`已复制「${cmd}」`);
      onNotify(`已复制「${cmd}」`, 'song');
    } else {
      flashNotice(`请手动复制：${cmd}`);
      onNotify(`请手动复制：${cmd}`, 'info');
    }
  };

  const handleImportSelected = () => {
    if (!result) return;
    const validIds = new Set(singer.songs.map((s) => s.id));
    const orderedIds = [...result.exact, ...result.possible]
      .map((h) => h.song.id)
      .filter((id) => selectedIds.has(id) && validIds.has(id));
    if (!orderedIds.length) return;
    const summary = onImportToMix(orderedIds);
    if (summary && summary.overflow > 0) {
      if (summary.addedIds && summary.addedIds.length > 0) {
        const addedSet = new Set(summary.addedIds);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of addedSet) next.delete(id);
          return next;
        });
      }
      flashNotice(
        summary.added > 0
          ? `已导入 ${summary.added} 首，待点夹已满 12 首，另有 ${summary.overflow} 首留在下方`
          : `待点夹已满 12 首，另有 ${summary.overflow} 首未导入`
      );
    }
  };

  const handleCopyCardImage = async () => {
    if (!cardBlob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardBlob })]);
        setCardCopied(true);
        const msg = '已复制契合度小卡，可直接粘贴分享';
        flashNotice(msg);
        onNotify(msg);
        return;
      }
    } catch {
      // Fallback
    }
    const msg = '当前浏览器不支持直接复制图片，请点击下载高清 PNG';
    flashNotice(msg);
    onNotify(msg);
  };

  const hasAnyHits = Boolean(result && (result.exact.length > 0 || result.possible.length > 0));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="match-dialog-title"
      className="mix-modal mix-modal--wide sea-dialog sb-panel dossier"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="mix-modal-inner sea-dialog-inner">
        <header className="sb-panel-head">
          <div className="flex min-w-0 items-center gap-2.5">
            {cardMode && (
              <button
                type="button"
                aria-label="返回匹配结果"
                onClick={() => setCardMode(false)}
                className="sb-round"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="match-dialog-title"
                className="font-display-serif truncate text-[19px] font-semibold text-[var(--sb-ink,var(--text-primary))]"
              >
                {cardMode ? '声场契合度小卡' : `歌单碰一碰 · ${singer.name}`}
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--sb-sub,var(--text-secondary))]">
                {cardMode
                  ? '1080 × 1440 px 高清分享卡片'
                  : '粘贴网易云 / QQ音乐分享文案或歌名列表，纯本地即时比对，不上传原文'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="关闭歌单碰一碰"
            onClick={onClose}
            className="sb-round"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="mix-modal-scroll flex-1 space-y-4 px-5 py-4">
          {localNotice && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-1.5 sb-chip sb-emphasis px-3.5 py-1.5 text-[12px] font-medium"
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{localNotice}</span>
            </div>
          )}

          {cardMode ? (
            <div className="space-y-3">
              <div className="mix-preview-stage" aria-busy={cardRendering}>
                {cardError ? (
                  <p role="alert" className="text-[13px] text-[var(--sb-sub,var(--text-secondary))]">
                    契合度小卡绘制失败，请返回重试
                  </p>
                ) : cardRendering || !cardUrl ? (
                  <p className="text-[13px] text-[var(--sb-sub,var(--text-secondary))]">正在绘制契合度小卡…</p>
                ) : (
                  <img src={cardUrl} alt={`与 ${singer.name} 的声场契合度小卡`} />
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <textarea
                  rows={5}
                  maxLength={50_000}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  aria-label="粘贴你的歌单文本"
                  placeholder={'粘贴歌单或分享文本，例如：\n01.《天后》- 陈势安\n周杰伦 / 花海\n网易云音乐分享《泡沫》 https://...'}
                  className="sb-field w-full resize-y px-3.5 py-3 text-[16px] leading-relaxed sm:text-[13.5px]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] text-[var(--sb-sub,var(--text-secondary))]">
                    关闭弹窗后自动清空输入，绝不保存或上传
                  </span>
                  <div className="flex items-center gap-2">
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => {
                          setRawText('');
                          setResult(null);
                          setSelectedIds(new Set());
                        }}
                        className="cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] text-[var(--sb-sub,var(--text-secondary))] sb-quiet"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!rawText.trim() || matching}
                      onClick={handleRunMatch}
                      className="sb-primary min-h-10 px-4 text-[13px]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{matching ? '比对中…' : '开始碰一碰'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {result && (
                <MatchResults
                  singer={singer}
                  result={result}
                  selectedIds={selectedIds}
                  copiedId={copiedId}
                  onToggleSelect={handleToggleSelect}
                  onSelectAllExact={handleSelectAllExact}
                  onClearSelection={handleClearSelection}
                  onCopySong={handleCopySong}
                  onOpenCard={() => setCardMode(true)}
                />
              )}
            </>
          )}
        </div>

        {cardMode ? (
          <footer className="sb-panel-foot">
            <button
              type="button"
              disabled={!cardBlob}
              onClick={handleCopyCardImage}
              className="sb-secondary flex-1"
            >
              {cardCopied ? <Check className="h-4 w-4 sb-emphasis" /> : <Copy className="h-4 w-4" />}
              <span>{cardCopied ? '已复制小卡' : '复制图片'}</span>
            </button>
            <a
              href={cardUrl || undefined}
              download={`${sanitizeFilename(singer.id, 'match')}_match_card.png`}
              aria-disabled={!cardUrl}
              className="sb-primary flex-1"
            >
              <Download className="h-4 w-4" />
              <span>下载高清 PNG</span>
            </a>
          </footer>
        ) : hasAnyHits ? (
          <footer className="sb-panel-foot">
            <span className="sb-tag px-2.5 py-1 text-[12px]">
              已选 <strong className="font-mono-num text-[var(--sb-ink,var(--text-primary))]">{selectedIds.size}</strong> 首
            </span>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleImportSelected}
              className="sb-primary"
            >
              <Plus className="h-4 w-4" />
              <span>导入选中 {selectedIds.size} 首到待点夹</span>
            </button>
          </footer>
        ) : null}
      </div>
    </dialog>
  );
};
