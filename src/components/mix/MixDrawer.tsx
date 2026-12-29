import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import { copyToClipboard } from '../../../shared/clipboard';
import { buildMixUrl, MIX_MAX_NOTE_CHARS, MIX_MAX_SONGS } from '../../../shared/mixLink';
import { formatSongCommand } from '../../../shared/songs';
import { songbookUrl } from '../../../shared/singerUrl';
import type { SingerProfile, SongItem } from '../../types';
import type { MixEntry } from './useMix';

interface MixDrawerProps {
  open: boolean;
  singer: SingerProfile;
  slug: string;
  volume?: number;
  items: ReadonlyArray<{ entry: MixEntry; song: SongItem; index: number }>;
  note: string;
  onClose: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onRemove: (songId: string) => void;
  onToggleRequested: (songId: string) => void;
  onChangeNote: (note: string) => void;
  onClear: () => void;
  onNotify: (msg: string, kind?: 'song' | 'info') => void;
}

export const MixDrawer: React.FC<MixDrawerProps> = ({
  open,
  singer,
  slug,
  volume,
  items,
  note,
  onClose,
  onMove,
  onRemove,
  onToggleRequested,
  onChangeNote,
  onClear,
  onNotify,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<'list' | 'card'>('list');
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState(false);
  const [cardUrl, setCardUrl] = useState('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [qrNoteOmitted, setQrNoteOmitted] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        if (typeof el.showModal === 'function') el.showModal();
        else el.setAttribute('open', '');
      }
    } else if (el.open) {
      if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
      setTab('list');
    }
  }, [open]);

  // Render high-res 1440x1920 mixtape PNG when entering card tab (single Blob for preview + download + copy)
  useEffect(() => {
    if (!open || tab !== 'card' || items.length === 0) return;
    const controller = new AbortController();
    let objectUrl = '';
    setRendering(true);
    setRenderError(false);
    setCardBlob(null);
    setCardUrl('');
    setQrNoteOmitted(false);

    const songs = items.map((item) => item.song);
    const baseUrl = songbookUrl(singer.id, slug);

    import('../../../shared/mixCanvas')
      .then(({ renderMixtapeCard }) =>
        renderMixtapeCard({
          singer,
          songs,
          note,
          baseUrl,
          volume,
          signal: controller.signal,
        })
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(res.blob);
        setCardBlob(res.blob);
        setCardUrl(objectUrl);
        setQrNoteOmitted(res.qrNoteOmitted);
        setRendering(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setRenderError(true);
        setRendering(false);
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, tab, items, note, singer, slug, volume]);

  if (!open) return null;

  const noteLen = Array.from(note).length;
  const shareUrl = buildMixUrl(songbookUrl(singer.id, slug), {
    singerId: singer.id,
    ids: items.map((i) => i.song.id),
    note,
  });

  const handleCopyOne = async (song: SongItem) => {
    const cmd = formatSongCommand(singer.copyPrefix, song);
    const ok = await copyToClipboard(cmd, dialogRef.current);
    if (ok) {
      setCopiedId(song.id);
      onNotify(`已复制「${cmd}」`, 'song');
    } else {
      onNotify(`请手动复制：${cmd}`, 'info');
    }
  };

  const handleCopyShareLink = async () => {
    const ok = await copyToClipboard(shareUrl, dialogRef.current);
    onNotify(ok ? '已复制私藏磁带分享链接' : '复制失败，请稍后重试');
  };

  const handleCopyImage = async () => {
    if (!cardBlob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardBlob })]);
        onNotify('已复制高清磁带图片，可直接粘贴分享');
        return;
      }
    } catch {
      // Fallback hint
    }
    onNotify('当前浏览器不支持直接复制图片，请点击下载高清 PNG');
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mix-drawer-title"
      className="mix-modal dossier"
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
          <div className="min-w-0">
            <h2
              id="mix-drawer-title"
              className="font-display-serif truncate text-[19px] font-semibold text-[var(--text-primary)]"
            >
              {singer.name} · 待点夹
            </h2>
            <p className="font-mono-num mt-0.5 text-[12px] text-[var(--text-secondary)]">
              已收藏 {items.length} / {MIX_MAX_SONGS} 首 · 逐首单点复制指令
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  onClose();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>清空</span>
              </button>
            )}
            <button
              type="button"
              aria-label="关闭待点夹"
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/85 text-[var(--text-secondary)] ring-1 ring-black/8 transition-colors hover:bg-white hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {items.length > 0 && (
          <div className="flex items-center gap-1.5 px-5 pt-3">
            <div
              role="tablist"
              aria-label="待点夹视图"
              className="grid w-full grid-cols-2 rounded-full bg-black/[0.05] p-1 text-[13px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'list'}
                onClick={() => setTab('list')}
                className="cursor-pointer rounded-full py-1.5 font-medium transition-colors"
                style={{
                  backgroundColor: tab === 'list' ? '#FFFFFF' : 'transparent',
                  color: tab === 'list' ? singer.theme.accent : 'var(--text-secondary)',
                  boxShadow: tab === 'list' ? '0 2px 8px rgba(28,34,48,0.08)' : 'none',
                }}
              >
                曲目清单与寄语
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'card'}
                onClick={() => setTab('card')}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-1.5 font-medium transition-colors"
                style={{
                  backgroundColor: tab === 'card' ? '#FFFFFF' : 'transparent',
                  color: tab === 'card' ? singer.theme.accent : 'var(--text-secondary)',
                  boxShadow: tab === 'card' ? '0 2px 8px rgba(28,34,48,0.08)' : 'none',
                }}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>私藏安利磁带</span>
              </button>
            </div>
          </div>
        )}

        <div className="mix-modal-scroll flex-1 px-5 py-4">
          {items.length === 0 ? (
            <div className="py-12 text-center text-[13.5px] text-[var(--text-secondary)]">
              待点夹还是空的，点击歌名右侧加号即可收进磁带。
            </div>
          ) : tab === 'list' ? (
            <div className="space-y-4">
              <ul className="space-y-1.5">
                {items.map(({ entry, song, index }, pos) => {
                  const isCopied = copiedId === song.id;
                  return (
                    <li
                      key={song.id}
                      className="flex items-center gap-2 rounded-2xl bg-white/88 px-3 py-2 ring-1 ring-black/[0.06]"
                    >
                      <button
                        type="button"
                        aria-pressed={entry.requested}
                        aria-label={entry.requested ? `取消已点标记 ${song.title}` : `标记已点 ${song.title}`}
                        onClick={() => onToggleRequested(song.id)}
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors"
                        style={{
                          borderColor: entry.requested ? singer.theme.accent : 'rgba(35,40,52,0.2)',
                          backgroundColor: entry.requested ? singer.theme.accent : 'transparent',
                          color: entry.requested ? '#FFFFFF' : 'transparent',
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      <span className="font-mono-num w-5 shrink-0 text-[11.5px] text-[var(--text-secondary)]">
                        {String(pos + 1).padStart(2, '0')}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate text-[14px] font-medium ${
                            entry.requested ? 'line-through opacity-55' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {song.title}
                        </div>
                        {song.artist && (
                          <div className="truncate text-[11.5px]" style={{ color: singer.theme.artistTint }}>
                            {song.artist}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopyOne(song)}
                          aria-label={`复制单首点歌指令 ${song.title}`}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors"
                          style={{
                            backgroundColor: isCopied ? singer.theme.accent : singer.theme.accentSoft,
                            color: isCopied ? '#FFFFFF' : singer.theme.accent,
                          }}
                        >
                          {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          <span>复制</span>
                        </button>

                        <button
                          type="button"
                          disabled={pos === 0}
                          onClick={() => onMove(index, -1)}
                          aria-label={`上移 ${song.title}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/[0.05] disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={pos === items.length - 1}
                          onClick={() => onMove(index, 1)}
                          aria-label={`下移 ${song.title}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/[0.05] disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemove(song.id)}
                          aria-label={`移除 ${song.title}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/[0.05] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="rounded-2xl bg-white/82 p-3.5 ring-1 ring-black/[0.06]">
                <div className="mb-1.5 flex items-center justify-between text-[12px]">
                  <label htmlFor="mix-note-input" className="font-medium text-[var(--text-primary)]">
                    手写安利寄语（选填）
                  </label>
                  <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    {noteLen} / {MIX_MAX_NOTE_CHARS}
                  </span>
                </div>
                <textarea
                  id="mix-note-input"
                  rows={2}
                  value={note}
                  onChange={(e) => onChangeNote(e.target.value)}
                  placeholder="写一句安利给朋友的话，会印在磁带票根与分享链接里…"
                  className="w-full resize-none rounded-xl bg-[var(--bg-page)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:ring-1 focus:ring-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="mix-preview-stage" aria-busy={rendering}>
                {renderError ? (
                  <p role="alert" className="text-[13px] text-[var(--text-secondary)]">
                    磁带卡片绘制失败，请切回清单后重试
                  </p>
                ) : rendering || !cardUrl ? (
                  <p className="text-[13px] text-[var(--text-secondary)]">正在绘制 1440 × 1920 高清磁带票根…</p>
                ) : (
                  <img src={cardUrl} alt={`${singer.name} 私藏安利磁带票根卡`} />
                )}
              </div>

              <p className="text-center text-[12px] text-[var(--text-secondary)]">
                1440 × 1920 px · 扫码可直达这份私藏曲目清单
                {qrNoteOmitted ? '（二维码已自动精简以保证秒扫，完整寄语保留在卡面）' : ''}
              </p>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] bg-white/70 px-5 py-3.5">
            {tab === 'list' ? (
              <>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-[var(--text-primary)] ring-1 ring-black/10 transition-colors hover:bg-black/[0.02]"
                >
                  <Link2 className="h-4 w-4" />
                  <span>复制磁带链接</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('card')}
                  className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-92"
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>生成安利磁带 PNG</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!cardBlob}
                  onClick={handleCopyImage}
                  className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-medium text-[var(--text-primary)] ring-1 ring-black/10 transition-colors hover:bg-black/[0.02] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Copy className="h-4 w-4" />
                  <span>复制图片</span>
                </button>
                <a
                  href={cardUrl || undefined}
                  download={`${singer.id}_mixtape_${items.length}tracks.png`}
                  aria-disabled={!cardUrl}
                  className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-white transition-opacity ${
                    cardUrl ? 'cursor-pointer hover:opacity-92' : 'pointer-events-none opacity-45'
                  }`}
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  <Download className="h-4 w-4" />
                  <span>下载高清 PNG</span>
                </a>
              </>
            )}
          </footer>
        )}
      </div>
    </dialog>
  );
};
