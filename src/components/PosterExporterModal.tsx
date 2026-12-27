import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toBlob, toPng } from 'html-to-image';
import { X, Download, Copy, Check, Loader2, Radio, Shuffle, Sparkles } from 'lucide-react';
import { SingerProfile, SongItem } from '../types';
import { songBadges } from '../../shared/songs';
import { songbookUrl } from '../../shared/singerUrl';
import { renderTonightCard } from '../../shared/tonightCard';
import { SongBadges, BILI_BADGE_META } from './BiliBadge';
import { getStyleDotColor } from './SongRow';

interface PosterExporterModalProps {
  open: boolean;
  singer: SingerProfile;
  initialMode: 'length' | 'style';
  filteredSongs?: SongItem[];
  volume?: number;
  slug?: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type ExportKind = 'tonight' | 'full';
type TonightPreset = 'random' | 'filtered' | 'featured' | 'new';

const POSTER_WIDTH = 920;
// Thousands of nodes make copying every computed style and every CJK font subset prohibitively large.
const posterOptions = {
  pixelRatio: 2,
  width: POSTER_WIDTH,
  skipFonts: true,
  includeStyleProperties: [
    'display', 'position', 'inset', 'z-index', 'box-sizing', 'overflow', 'object-fit',
    'width', 'height', 'min-width', 'min-height', 'max-width', 'margin', 'padding',
    'grid-template-columns', 'gap', 'flex', 'flex-wrap', 'align-items', 'justify-content',
    'background', 'border-top', 'border-bottom', 'border-left', 'border-right', 'border-radius',
    'box-shadow', 'opacity', 'color', 'font-family', 'font-size', 'font-weight', 'line-height',
    'letter-spacing', 'text-transform', 'white-space', 'overflow-wrap', 'fill', 'stroke',
  ],
};

function sampleSongs(pool: SongItem[], count: number): SongItem[] {
  if (pool.length <= count) return pool;
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function defaultTonightTitle(singer: SingerProfile, preset: TonightPreset) {
  if (preset === 'featured') return '代表作小辑';
  if (preset === 'new') return '近期新学';
  if (preset === 'filtered') return '今夜精选';
  if (singer.theme.ambientEffect === 'rain') return '梅雨夜小辑';
  if (singer.theme.accent === '#A12E3D') return '赤月小辑';
  return '今夜歌册';
}

export const PosterExporterModal: React.FC<PosterExporterModalProps> = ({
  open,
  singer,
  initialMode,
  filteredSongs,
  volume,
  slug,
  onClose,
  onNotify,
}) => {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const [exportKind, setExportKind] = useState<ExportKind>('tonight');
  const [posterMode, setPosterMode] = useState<'length' | 'style'>(initialMode);
  const [columns, setColumns] = useState<3 | 4>(3);
  const [showNotice, setShowNotice] = useState(true);
  const [showArtist, setShowArtist] = useState(true);
  const [onlyNew, setOnlyNew] = useState(false);
  const [tonightPreset, setTonightPreset] = useState<TonightPreset>('random');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [exporting, setExporting] = useState<'download' | 'copy' | null>(null);
  const [copiedOk, setCopiedOk] = useState(false);

  const [previewScale, setPreviewScale] = useState(1);
  const [posterHeight, setPosterHeight] = useState(1200);

  // Canvas-rendered Tonight Pocket Card state (preview, copy, download all share the exact same Blob)
  const [cardResult, setCardResult] = useState<{
    url: string;
    blob: Blob;
    width: number;
    height: number;
  } | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState(false);
  const cardTaskRef = useRef(0);

  const featuredPool = useMemo(() => singer.songs.filter((s) => s.isFeatured), [singer.songs]);
  const newPool = useMemo(() => singer.songs.filter((s) => s.isNew), [singer.songs]);
  const filteredPool = filteredSongs && filteredSongs.length > 0 ? filteredSongs : singer.songs;

  const songs = useMemo(
    () => (onlyNew ? newPool : singer.songs),
    [singer.songs, newPool, onlyNew]
  );

  const tonightSongs = useMemo(() => {
    void shuffleSeed;
    if (tonightPreset === 'featured' && featuredPool.length) return featuredPool.slice(0, 12);
    if (tonightPreset === 'new' && newPool.length) return newPool.slice(0, 12);
    if (tonightPreset === 'filtered') return filteredPool.slice(0, 12);
    return sampleSongs(singer.songs, 12);
  }, [tonightPreset, featuredPool, newPool, filteredPool, singer.songs, shuffleSeed]);

  const shareUrl = useMemo(() => songbookUrl(singer.id, slug), [singer.id, slug]);
  const hostText = useMemo(() => {
    try {
      return new URL(shareUrl).host;
    } catch {
      return shareUrl;
    }
  }, [shareUrl]);

  const usedBadges = useMemo(() => songBadges(songs), [songs]);

  const styleGroups = useMemo(() => {
    if (exportKind !== 'full') return [];
    const map = new Map<string, SongItem[]>();
    for (const s of songs) {
      const list = map.get(s.style) || [];
      list.push(s);
      map.set(s.style, list);
    }
    return Array.from(map.entries());
  }, [exportKind, songs]);

  // Render Canvas Tonight Pocket Card cleanly (keeping previous preview visible during batch swaps)
  useEffect(() => {
    if (!open || exportKind !== 'tonight') return;
    const taskId = ++cardTaskRef.current;
    const controller = new AbortController();
    setCardBusy(true);
    setCardError(false);

    const tracks = tonightSongs.map((s) => ({ title: s.title, artist: s.artist }));
    const cardTitle = defaultTonightTitle(singer, tonightPreset);
    const cardSubtitle = `${singer.name} · 精选 ${tracks.length} 首 · ${hostText}`;

    renderTonightCard({
      singer,
      tracks,
      title: cardTitle,
      subtitle: cardSubtitle,
      url: shareUrl,
      volume,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted || cardTaskRef.current !== taskId) return;
        const nextUrl = URL.createObjectURL(res.blob);
        setCardResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { url: nextUrl, blob: res.blob, width: res.width, height: res.height };
        });
        setCardBusy(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || cardTaskRef.current !== taskId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCardError(true);
        setCardBusy(false);
      });

    return () => controller.abort();
  }, [open, exportKind, singer, tonightSongs, tonightPreset, shareUrl, hostText, volume]);

  // Cleanup Blob URL on unmount
  useEffect(
    () => () => {
      setCardResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
    },
    []
  );

  // Auto-fit full-catalog poster preview inside mobile / tablet / desktop viewport
  useEffect(() => {
    if (!open || exportKind !== 'full') return;
    const updateMetrics = () => {
      if (viewportRef.current) {
        const availW = viewportRef.current.clientWidth - 24;
        setPreviewScale(Math.min(1, Math.max(0.25, availW / POSTER_WIDTH)));
      }
      if (posterRef.current) {
        setPosterHeight(posterRef.current.scrollHeight);
      }
    };

    updateMetrics();
    const ro = new ResizeObserver(updateMetrics);
    if (viewportRef.current) ro.observe(viewportRef.current);
    if (posterRef.current) ro.observe(posterRef.current);
    const timer = window.setTimeout(updateMetrics, 120);

    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [open, exportKind, posterMode, columns, showNotice, showArtist, onlyNew, songs.length]);

  const handleDownload = async () => {
    if (exporting) return;
    if (exportKind === 'tonight') {
      if (!cardResult) return;
      const link = document.createElement('a');
      link.download = `${singer.name}_今夜小卡_${tonightSongs.length}首.png`;
      link.href = cardResult.url;
      link.click();
      onNotify(`今夜小卡已下载（${cardResult.width}×${cardResult.height} 圆角 PNG）`);
      return;
    }
    if (!posterRef.current) return;
    setExporting('download');
    try {
      const dataUrl = await toPng(posterRef.current, {
        ...posterOptions,
        backgroundColor: singer.theme.bgPage,
      });
      const link = document.createElement('a');
      const modeTag = posterMode === 'style' ? '风格版' : '字数版';
      link.download = `${singer.name}_歌单_${modeTag}_${songs.length}首.png`;
      link.href = dataUrl;
      link.click();
      onNotify(`歌单长图已下载（${songs.length} 首）`);
    } catch (err) {
      console.error(err);
      onNotify('图片生成失败，请重试');
    } finally {
      setExporting(null);
    }
  };

  const handleCopyImage = async () => {
    if (exporting) return;
    setExporting('copy');
    try {
      let blob: Blob | null = null;
      if (exportKind === 'tonight') {
        blob = cardResult?.blob ?? null;
      } else if (posterRef.current) {
        blob = await toBlob(posterRef.current, {
          ...posterOptions,
          backgroundColor: singer.theme.bgPage,
        });
      }
      if (!blob) throw new Error('Empty blob');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedOk(true);
      onNotify('图片已复制到剪贴板，可直接粘贴到 B 站动态 / QQ / 微信');
      window.setTimeout(() => setCopiedOk(false), 2000);
    } catch (err) {
      console.error(err);
      onNotify('当前浏览器限制剪贴板写入图片，请直接点击「下载 PNG」');
    } finally {
      setExporting(null);
    }
  };

  const renderSongCell = (song: SongItem) => {
    const dotColor = getStyleDotColor(song.style, singer.theme.accent);
    return (
      <div
        key={song.id}
        className="flex min-h-[34px] items-center justify-between border-b border-black/[0.05] px-1"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pr-1">
          <span
            className="h-[4.5px] w-[4.5px] shrink-0 rounded-full opacity-65"
            style={{ backgroundColor: dotColor }}
          />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
            <span className="wrap-anywhere text-[14px] font-medium text-[#232834]">
              {song.title}
            </span>
            {showArtist && song.artist && (
              <span
                className="min-w-0 wrap-anywhere text-[11px]"
                style={{ color: singer.theme.artistTint }}
              >
                {song.artist}
              </span>
            )}
          </div>
        </div>

        <div className="flex max-w-[46%] shrink-0 flex-wrap items-center justify-end gap-1">
          {song.isFeatured && (
            <span className="inline-flex items-center rounded-full bg-[#FFF4E0] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#B4690E]">
              ★代表作
            </span>
          )}
          {song.isNew && (
            <span className="inline-flex items-center rounded-full bg-[#E8F8F0] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#1D8A5E]">
              新学
            </span>
          )}
          <SongBadges song={song} poster />
        </div>
      </div>
    );
  };

  const actionDisabled = Boolean(exporting) || (exportKind === 'tonight' && !cardResult);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#191F2B]/38"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.975 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-[#FBF9F6] shadow-2xl ring-1 ring-black/10"
          >
            {/* Top Controls Bar (solid warm paper surface, zero backdrop-blur jank) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--hairline)] bg-white px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="inline-flex rounded-full bg-black/[0.06] p-0.5 text-[12px] font-medium">
                  <button
                    type="button"
                    onClick={() => setExportKind('tonight')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 transition-colors duration-150"
                    style={{
                      backgroundColor: exportKind === 'tonight' ? '#fff' : 'transparent',
                      color: exportKind === 'tonight' ? singer.theme.accent : 'var(--text-secondary)',
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>今夜小卡</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportKind('full')}
                    className="cursor-pointer rounded-full px-3 py-1 transition-colors duration-150"
                    style={{
                      backgroundColor: exportKind === 'full' ? '#fff' : 'transparent',
                      color: exportKind === 'full' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    完整长图
                  </button>
                </div>

                {exportKind === 'tonight' ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] sm:text-[12px]">
                    {(
                      [
                        { id: 'random' as TonightPreset, label: '随机 12 首', show: true },
                        { id: 'filtered' as TonightPreset, label: '当前筛选', show: true },
                        { id: 'featured' as TonightPreset, label: '代表作', show: featuredPool.length > 0 },
                        { id: 'new' as TonightPreset, label: '近期新学', show: newPool.length > 0 },
                      ]
                    )
                      .filter((p) => p.show)
                      .map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setTonightPreset(preset.id)}
                          className="cursor-pointer rounded-full px-2.5 py-1 transition-colors duration-150 active:scale-[0.97]"
                          style={{
                            backgroundColor:
                              tonightPreset === preset.id ? singer.theme.accent : 'rgba(35,40,52,0.06)',
                            color: tonightPreset === preset.id ? '#fff' : 'var(--text-primary)',
                            fontWeight: tonightPreset === preset.id ? 500 : 400,
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    {tonightPreset === 'random' && (
                      <button
                        type="button"
                        onClick={() => setShuffleSeed((n) => n + 1)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[var(--text-primary)] ring-1 ring-black/10 transition-colors hover:bg-black/[0.03] active:scale-[0.97]"
                      >
                        <Shuffle className="h-3 w-3" />
                        <span>换一批</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="inline-flex rounded-full bg-black/[0.045] p-0.5 text-[11.5px] sm:text-[12px]">
                      <button
                        type="button"
                        onClick={() => setPosterMode('length')}
                        className="cursor-pointer rounded-full px-2.5 py-1 transition-colors duration-150"
                        style={{
                          backgroundColor: posterMode === 'length' ? '#fff' : 'transparent',
                          color: posterMode === 'length' ? 'var(--text-primary)' : 'var(--text-secondary)',
                          fontWeight: posterMode === 'length' ? 500 : 400,
                        }}
                      >
                        字数排布版
                      </button>
                      <button
                        type="button"
                        onClick={() => setPosterMode('style')}
                        className="cursor-pointer rounded-full px-2.5 py-1 transition-colors duration-150"
                        style={{
                          backgroundColor: posterMode === 'style' ? '#fff' : 'transparent',
                          color: posterMode === 'style' ? 'var(--text-primary)' : 'var(--text-secondary)',
                          fontWeight: posterMode === 'style' ? 500 : 400,
                        }}
                      >
                        风格分类版
                      </button>
                    </div>

                    <div className="inline-flex rounded-full bg-black/[0.045] p-0.5 text-[11.5px] sm:text-[12px]">
                      {([3, 4] as const).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setColumns(col)}
                          className="cursor-pointer rounded-full px-2.5 py-1 transition-colors duration-150"
                          style={{
                            backgroundColor: columns === col ? '#fff' : 'transparent',
                            color: columns === col ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {col} 列
                        </button>
                      ))}
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-[var(--text-secondary)] sm:text-[12px]">
                      <input
                        type="checkbox"
                        checked={showNotice}
                        onChange={(e) => setShowNotice(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>公告与图例</span>
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-[var(--text-secondary)] sm:text-[12px]">
                      <input
                        type="checkbox"
                        checked={showArtist}
                        onChange={(e) => setShowArtist(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span>原唱/版本</span>
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] text-[#1D8A5E] sm:text-[12px]">
                      <input
                        type="checkbox"
                        checked={onlyNew}
                        onChange={(e) => setOnlyNew(e.target.checked)}
                        className="accent-[#1D8A5E]"
                      />
                      <span>仅导出新学</span>
                    </label>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actionDisabled}
                  onClick={handleCopyImage}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] shadow-xs ring-1 ring-black/10 transition-colors hover:bg-black/[0.02] active:scale-[0.97] disabled:opacity-50"
                >
                  {exporting === 'copy' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : copiedOk ? (
                    <Check className="h-3.5 w-3.5 text-[#1D8A5E]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedOk ? '已复制' : '复制图片'}</span>
                </button>

                <button
                  type="button"
                  disabled={actionDisabled}
                  onClick={handleDownload}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.97] disabled:opacity-50"
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  {exporting === 'download' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>下载 PNG</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭提取长图"
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Preview Viewport */}
            <div
              ref={viewportRef}
              className="flex-1 overflow-x-hidden overflow-y-auto bg-[#E6E5E0] p-4 sm:p-7"
            >
              {exportKind === 'tonight' ? (
                <div className="flex min-h-[340px] flex-col items-center justify-center gap-3">
                  <div className="relative flex items-center justify-center">
                    {cardResult ? (
                      <img
                        src={cardResult.url}
                        alt={`${singer.name} 今夜小卡预览`}
                        className="max-h-[68vh] w-auto max-w-full drop-shadow-[0_16px_38px_rgba(24,30,44,0.18)]"
                        style={{ opacity: cardBusy ? 0.72 : 1, transition: 'opacity 140ms ease' }}
                      />
                    ) : cardError ? (
                      <p role="alert" className="text-[13px] text-[#B93848]">
                        小卡绘制失败，请切换选项或重试
                      </p>
                    ) : (
                      <div className="flex items-center gap-2 rounded-full bg-white/90 px-4 py-2 text-[12.5px] text-[var(--text-secondary)] shadow-xs">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>正在绘制开源字体圆角小卡…</span>
                      </div>
                    )}
                  </div>
                  {cardResult && (
                    <p className="font-mono-num text-[11.5px] text-[#606778]">
                      {cardResult.width} × {cardResult.height} px · 透明圆角 PNG · 预览与导出完全一致
                    </p>
                  )}
                </div>
              ) : (
                <div
                  className="mx-auto overflow-hidden rounded-2xl shadow-[0_20px_54px_rgba(35,40,52,0.16)]"
                  style={{
                    width: `${Math.round(POSTER_WIDTH * previewScale)}px`,
                    height: `${Math.round(posterHeight * previewScale)}px`,
                  }}
                >
                  <div
                    style={{
                      width: `${POSTER_WIDTH}px`,
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    {/* === ACTUAL UNSCALED 920px EXPORTED FULL POSTER DOM (STATIC) === */}
                    <div
                      ref={posterRef}
                      className="song-poster"
                      style={{
                        width: `${POSTER_WIDTH}px`,
                        backgroundColor: singer.theme.bgPage,
                        color: '#232834',
                      }}
                    >
                      <div
                        className="relative overflow-hidden border-b border-black/[0.06] px-10 pt-9 pb-8"
                        style={{
                          background: `radial-gradient(circle at 82% 35%, ${singer.theme.causticColors[0]}95 0%, transparent 55%), radial-gradient(circle at 64% 80%, ${singer.theme.causticColors[1]}80 0%, transparent 55%), radial-gradient(circle at 92% 75%, ${singer.theme.causticColors[2]}85 0%, transparent 50%), ${singer.theme.bgPage}`,
                        }}
                      >
                        <div className="flex items-center justify-between gap-8">
                          <div>
                            <div className="flex items-center gap-2 text-[11px] tracking-[0.22em] text-[#6F7484] uppercase">
                              <span
                                className="inline-block h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: singer.theme.accent }}
                              />
                              <span>{singer.englishTag}</span>
                            </div>
                            <h1 className="font-display-serif mt-2.5 text-[46px] leading-[1.12] font-semibold tracking-[0.02em] text-[#232834]">
                              {singer.name}
                            </h1>
                            <p className="mt-2 text-[14.5px] text-[#6F7484]">「{singer.bio}」</p>
                            <div className="mt-3.5 flex items-center gap-3 text-[12px] text-[#6F7484]">
                              <span
                                className="font-mono-num rounded-full px-3 py-1 text-[11px] font-medium tracking-[0.12em] uppercase"
                                style={{
                                  backgroundColor: singer.theme.accentSoft,
                                  color: singer.theme.accent,
                                }}
                              >
                                {songs.length} SONGS · {posterMode === 'style' ? 'BY STYLE' : 'REPERTOIRE'}
                              </span>
                              <span>{singer.subtitle}</span>
                            </div>
                          </div>

                          <div className="relative flex h-[156px] w-[156px] shrink-0 items-center justify-center">
                            <div
                              className="absolute inset-0 rounded-full"
                              style={{
                                background:
                                  'conic-gradient(from 0deg, #fff 0deg, #CBE4FF 55deg, #E2D4FF 115deg, #FFD8E4 175deg, #FFF0D2 235deg, #CBEFE8 295deg, #fff 360deg)',
                                boxShadow:
                                  '0 14px 36px rgba(98,127,206,0.18), inset 0 0 0 1px rgba(255,255,255,0.9)',
                              }}
                            />
                            <div className="relative z-10 h-[112px] w-[112px] overflow-hidden rounded-full border-[4px] border-white/90 shadow-md">
                              {singer.avatar ? (
                                <img src={singer.avatar} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <div
                                  className="flex h-full w-full items-center justify-center text-3xl font-medium text-white"
                                  style={{ backgroundColor: singer.theme.accent }}
                                >
                                  {singer.avatarFallbackText}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {showNotice && (
                          <div className="mt-6 space-y-3">
                            <div
                              className="flex items-center gap-3 rounded-2xl px-4 py-2.5"
                              style={{
                                background: 'rgba(255,255,255,0.68)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9)',
                              }}
                            >
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11.5px] font-medium text-[#3B3345]">
                                <Radio className="h-3 w-3 text-[#FB7299]" />
                                <span>{singer.radioLabel}</span>
                              </span>
                              <span className="text-[12.5px] text-[#383C4A]">{singer.announcement}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#6F7484]">
                              <span className="mr-1">点歌标识：</span>
                              <span className="rounded-full bg-white px-2.5 py-0.5 text-[#232834] ring-1 ring-black/8">
                                无标 · 免费点歌
                              </span>
                              <span className="rounded-full bg-[#E8F8F0] px-2.5 py-0.5 font-medium text-[#1D8A5E]">
                                新学 · 近期新曲
                              </span>
                              {usedBadges.map((t) => {
                                const m = BILI_BADGE_META[t];
                                return (
                                  <span
                                    key={t}
                                    className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium ring-1 ring-black/8"
                                    style={{ color: m.color }}
                                  >
                                    <img src={m.iconSrc} alt="" className="h-3.5 w-3.5 object-contain" />
                                    <span>{m.name}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="px-10 py-7">
                        {posterMode === 'length' ? (
                          <div
                            className="grid gap-x-6"
                            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                          >
                            {songs.map(renderSongCell)}
                          </div>
                        ) : (
                          <div className="space-y-7">
                            {styleGroups.map(([styleName, list]) => (
                              <div key={styleName}>
                                <div className="mb-2 flex items-baseline justify-between border-b border-black/15 pb-1">
                                  <h2 className="font-display-serif text-[17px] font-medium text-[#232834]">
                                    {styleName}
                                  </h2>
                                  <span className="font-mono-num text-[10.5px] tracking-[0.14em] text-[#6F7484]">
                                    {list.length} TRACKS
                                  </span>
                                </div>
                                <div
                                  className="grid gap-x-6"
                                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                                >
                                  {list.map(renderSongCell)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-black/[0.07] px-10 py-5 text-[11px] tracking-[0.16em] text-[#747987] uppercase">
                        <span>DAYLIGHT RECORD · {singer.name}</span>
                        <span>
                          TOTAL {songs.length} SONGS · {singer.theme.seasonLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
