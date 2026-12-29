import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, Download, Sparkles, X } from 'lucide-react';
import { copyToClipboard } from '../../../shared/clipboard';
import { formatSongCommand } from '../../../shared/songs';
import { songbookUrl } from '../../../shared/singerUrl';
import type { MatchResult, SongMatchIndex } from '../../../shared/songMatch';
import type { SingerProfile, SongItem } from '../../types';
import { MatchResults } from './MatchResults';

interface MatchDialogProps {
  open: boolean;
  singer: SingerProfile;
  slug: string;
  volume?: number;
  onClose: () => void;
  onImportToMix: (songIds: string[]) => void;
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

  const [rawText, setRawText] = useState('');
  const [matching, setMatching] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [cardMode, setCardMode] = useState(false);
  const [cardRendering, setCardRendering] = useState(false);
  const [cardError, setCardError] = useState(false);
  const [cardUrl, setCardUrl] = useState('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);

  // Open / close native dialog, and wipe pasted text from memory on close
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
    } else {
      if (el.open) {
        if (typeof el.close === 'function') el.close();
        else el.removeAttribute('open');
      }
      setRawText('');
      setResult(null);
      setSelectedIds(new Set());
      setCardMode(false);
    }
  }, [open]);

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

  const handleCopySong = async (song: SongItem) => {
    const cmd = formatSongCommand(singer.copyPrefix, song);
    const ok = await copyToClipboard(cmd, dialogRef.current);
    onNotify(ok ? `已复制「${cmd}」` : `请手动复制：${cmd}`, ok ? 'song' : 'info');
  };

  const handleImportSelected = () => {
    if (!result) return;
    const orderedIds = [...result.exact, ...result.possible]
      .map((h) => h.song.id)
      .filter((id) => selectedIds.has(id));
    if (!orderedIds.length) return;
    onImportToMix(orderedIds);
  };

  const handleCopyCardImage = async () => {
    if (!cardBlob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardBlob })]);
        onNotify('已复制契合度小卡，可直接粘贴分享');
        return;
      }
    } catch {
      // Fallback
    }
    onNotify('当前浏览器不支持直接复制图片，请点击下载高清 PNG');
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="match-dialog-title"
      className="mix-modal mix-modal--wide dossier"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="mix-modal-inner" style={{ background: singer.theme.noticeGradient }}>
        <header className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {cardMode && (
              <button
                type="button"
                aria-label="返回匹配结果"
                onClick={() => setCardMode(false)}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/85 text-[var(--text-primary)] ring-1 ring-black/8 hover:bg-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="match-dialog-title"
                className="font-display-serif truncate text-[19px] font-semibold text-[var(--text-primary)]"
              >
                {cardMode ? '声场契合度小卡' : `歌单碰一碰 · ${singer.name}`}
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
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
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/85 text-[var(--text-secondary)] ring-1 ring-black/8 hover:bg-white hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="mix-modal-scroll flex-1 space-y-4 px-5 py-4">
          {cardMode ? (
            <div className="space-y-3">
              <div className="mix-preview-stage" aria-busy={cardRendering}>
                {cardError ? (
                  <p role="alert" className="text-[13px] text-[var(--text-secondary)]">
                    契合度小卡绘制失败，请返回重试
                  </p>
                ) : cardRendering || !cardUrl ? (
                  <p className="text-[13px] text-[var(--text-secondary)]">正在绘制契合度小卡…</p>
                ) : (
                  <img src={cardUrl} alt={`与 ${singer.name} 的声场契合度小卡`} />
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-white/86 p-3.5 ring-1 ring-black/[0.06]">
                <textarea
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  aria-label="粘贴你的歌单文本"
                  placeholder={'粘贴歌单或分享文本，例如：\n01.《天后》- 陈势安\n周杰伦 / 花海\n网易云音乐分享《泡沫》 https://...'}
                  className="w-full resize-y rounded-xl bg-[var(--bg-page)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:ring-1 focus:ring-[var(--accent)] focus:outline-none"
                />
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] text-[var(--text-secondary)]">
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
                        className="cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!rawText.trim() || matching}
                      onClick={handleRunMatch}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium text-white transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-40"
                      style={{ backgroundColor: singer.theme.accent }}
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
                  onToggleSelect={handleToggleSelect}
                  onCopySong={handleCopySong}
                  onImportSelected={handleImportSelected}
                  onOpenCard={() => setCardMode(true)}
                />
              )}
            </>
          )}
        </div>

        {cardMode && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] bg-white/70 px-5 py-3.5">
            <button
              type="button"
              disabled={!cardBlob}
              onClick={handleCopyCardImage}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-[var(--text-primary)] ring-1 ring-black/10 transition-colors hover:bg-black/[0.02] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Copy className="h-4 w-4" />
              <span>复制图片</span>
            </button>
            <a
              href={cardUrl || undefined}
              download={`${singer.id}_match_card.png`}
              aria-disabled={!cardUrl}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-white transition-opacity ${
                cardUrl ? 'cursor-pointer hover:opacity-92' : 'pointer-events-none opacity-45'
              }`}
              style={{ backgroundColor: singer.theme.accent }}
            >
              <Download className="h-4 w-4" />
              <span>下载高清 PNG</span>
            </a>
          </footer>
        )}
      </div>
    </dialog>
  );
};
