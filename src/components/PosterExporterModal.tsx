import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toBlob, toPng } from 'html-to-image';
import qrcode from 'qrcode-generator';
import { X, Download, Copy, Check, Loader2, Radio, Shuffle, Sparkles } from 'lucide-react';
import { SingerProfile, SongItem } from '../types';
import { priceLabel, songBadges } from '../../shared/songs';
import { songbookUrl } from '../../shared/singerUrl';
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

type ExportKind = 'full' | 'tonight';
type TonightPreset = 'random' | 'filtered' | 'featured' | 'new';

const POSTER_WIDTH = 920;
const TONIGHT_WIDTH = 540;
// Thousands of nodes make copying every computed style and every CJK font subset prohibitively large.
const posterOptions = {
  pixelRatio: 2,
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

function buildQrSvgPath(url: string) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) parts.push(`M${c + 1} ${r + 1}h1v1h-1z`);
    }
  }
  return { size: n + 2, d: parts.join('') };
}

function defaultTonightTitle(singer: SingerProfile, preset: TonightPreset, count: number) {
  const n = count <= 12 ? `${count} 首` : '精选';
  if (preset === 'featured') return `${singer.name} · 代表作小辑`;
  if (preset === 'new') return `近期新学 · ${n}小辑`;
  if (preset === 'filtered') return `今夜精选 · ${n}`;
  if (singer.theme.ambientEffect === 'rain') return `梅雨夜的 ${n}`;
  if (singer.theme.accent === '#A12E3D') return `赤月小辑 · ${n}`;
  return `今夜想听的 ${n}`;
}

/**
 * 一键提取高清长图引擎 (2x Retina PNG)
 * - 支持「完整歌单长图（1840px 宽）」与「今夜歌页（1080px 宽轻量单页画册）」
 * - 预览窗自动按手机/平板/桌面屏幕宽度等比缩放，实际导出直接抓取未缩放原画 DOM @ 2x。
 */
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

  const [exportKind, setExportKind] = useState<ExportKind>('full');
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
  const qrSvg = useMemo(() => buildQrSvgPath(shareUrl), [shareUrl]);
  const activeWidth = exportKind === 'tonight' ? TONIGHT_WIDTH : POSTER_WIDTH;

  const usedBadges = useMemo(() => songBadges(songs), [songs]);

  const styleGroups = useMemo(() => {
    const map = new Map<string, SongItem[]>();
    for (const s of songs) {
      const list = map.get(s.style) || [];
      list.push(s);
      map.set(s.style, list);
    }
    return Array.from(map.entries());
  }, [songs]);

  // Auto-fit poster cleanly inside mobile / tablet / desktop preview viewport
  useEffect(() => {
    if (!open) return;
    const updateMetrics = () => {
      if (viewportRef.current) {
        const availW = viewportRef.current.clientWidth - 24;
        setPreviewScale(Math.min(1, Math.max(0.25, availW / activeWidth)));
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
  }, [open, exportKind, activeWidth, posterMode, columns, showNotice, showArtist, onlyNew, songs.length, tonightSongs.length, tonightPreset]);

  const handleDownload = async () => {
    if (!posterRef.current || exporting) return;
    setExporting('download');
    try {
      const dataUrl = await toPng(posterRef.current, {
        ...posterOptions,
        width: activeWidth,
        backgroundColor: singer.theme.bgPage,
      });
      const link = document.createElement('a');
      if (exportKind === 'tonight') {
        link.download = `${singer.name}_今夜歌页_${tonightSongs.length}首.png`;
      } else {
        const modeTag = posterMode === 'style' ? '风格版' : '字数版';
        link.download = `${singer.name}_歌单_${modeTag}_${songs.length}首.png`;
      }
      link.href = dataUrl;
      link.click();
      onNotify(
        exportKind === 'tonight'
          ? `今夜歌页已下载（2x 高清 PNG · ${tonightSongs.length} 首）`
          : `高清长图已下载（2x 超清 PNG · ${songs.length} 首）`
      );
    } catch (err) {
      console.error(err);
      onNotify('图片生成失败，请重试');
    } finally {
      setExporting(null);
    }
  };

  const handleCopyImage = async () => {
    if (!posterRef.current || exporting) return;
    setExporting('copy');
    try {
      const blob = await toBlob(posterRef.current, {
        ...posterOptions,
        width: activeWidth,
        backgroundColor: singer.theme.bgPage,
      });
      if (!blob) throw new Error('Empty blob');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedOk(true);
      onNotify('高清图片已复制到剪贴板，可直接粘贴到 B 站动态 / QQ / 微信！');
      window.setTimeout(() => setCopiedOk(false), 2000);
    } catch (err) {
      console.error(err);
      onNotify('当前浏览器限制剪贴板写入图片，请直接点击「下载高清 PNG」');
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

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1F2430]/35 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 340, damping: 28 }}
            className="relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-[#FBF9F6] shadow-2xl ring-1 ring-black/10"
          >
            {/* Top Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--hairline)] bg-white/85 px-4 py-3 backdrop-blur-md sm:px-5">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <div className="inline-flex rounded-full bg-black/[0.06] p-0.5 text-[12px] font-medium">
                  <button
                    type="button"
                    onClick={() => setExportKind('full')}
                    className="cursor-pointer rounded-full px-3 py-1 transition-all"
                    style={{
                      backgroundColor: exportKind === 'full' ? '#fff' : 'transparent',
                      color: exportKind === 'full' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    完整歌单长图
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportKind('tonight')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 transition-all"
                    style={{
                      backgroundColor: exportKind === 'tonight' ? '#fff' : 'transparent',
                      color: exportKind === 'tonight' ? singer.theme.accent : 'var(--text-secondary)',
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>今夜歌页</span>
                  </button>
                </div>

                {exportKind === 'full' ? (
                  <>
                    <div className="inline-flex rounded-full bg-black/[0.045] p-0.5 text-[11.5px] sm:text-[12px]">
                      <button
                        type="button"
                        onClick={() => setPosterMode('length')}
                        className="cursor-pointer rounded-full px-2.5 py-1 transition-all"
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
                        className="cursor-pointer rounded-full px-2.5 py-1 transition-all"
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
                          className="cursor-pointer rounded-full px-2.5 py-1 transition-all"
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
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] sm:text-[12px]">
                    {(
                      [
                        { id: 'random' as TonightPreset, label: '随机 12 首', show: true },
                        { id: 'filtered' as TonightPreset, label: '当前筛选', show: true },
                        { id: 'featured' as TonightPreset, label: '代表作小辑', show: featuredPool.length > 0 },
                        { id: 'new' as TonightPreset, label: '近期新学', show: newPool.length > 0 },
                      ]
                    )
                      .filter((p) => p.show)
                      .map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setTonightPreset(preset.id)}
                          className="cursor-pointer rounded-full px-2.5 py-1 transition-all"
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
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[var(--text-primary)] ring-1 ring-black/10 transition-transform hover:-translate-y-0.5 hover:bg-black/[0.03] active:scale-95"
                      >
                        <motion.span
                          key={shuffleSeed}
                          initial={{ rotate: 0 }}
                          animate={{ rotate: shuffleSeed ? 360 : 0 }}
                          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                          className="inline-flex"
                        >
                          <Shuffle className="h-3 w-3" />
                        </motion.span>
                        <span>换一批</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(exporting)}
                  onClick={handleCopyImage}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] shadow-xs ring-1 ring-black/10 hover:bg-black/2 disabled:opacity-50"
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
                  disabled={Boolean(exporting)}
                  onClick={handleDownload}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  {exporting === 'download' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>下载高清 PNG</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Responsive Auto-Scaled Live Poster Preview Viewport */}
            <div
              ref={viewportRef}
              className="flex-1 overflow-x-hidden overflow-y-auto bg-[#EAEAE4] p-3 sm:p-6"
            >
              <div
                className="mx-auto overflow-hidden rounded-2xl shadow-[0_20px_54px_rgba(35,40,52,0.16)]"
                style={{
                  width: `${Math.round(activeWidth * previewScale)}px`,
                  height: `${Math.round(posterHeight * previewScale)}px`,
                }}
              >
                <div
                  style={{
                    width: `${activeWidth}px`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  {exportKind === 'tonight' ? (
                    <motion.div
                      key={`tonight-${tonightPreset}-${shuffleSeed}`}
                      initial={{ opacity: 0, y: 8, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      ref={posterRef}
                      className="song-poster"
                      style={{
                        width: `${TONIGHT_WIDTH}px`,
                        minHeight: '720px',
                        padding: '34px 32px 28px',
                        color: '#232834',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        background: `radial-gradient(circle at 12% 10%, ${singer.theme.causticColors[0]}90 0%, transparent 46%), radial-gradient(circle at 90% 82%, ${singer.theme.causticColors[2]}85 0%, transparent 48%), radial-gradient(circle at 60% 18%, ${singer.theme.causticColors[1]}70 0%, transparent 44%), ${singer.theme.bgPage}`,
                      }}
                    >
                      <div>
                        <div className="flex items-center justify-between text-[11px] tracking-[0.2em] text-[#666D7E] uppercase">
                          <span>DAYLIGHT RECORD · TONIGHT&apos;S PAGE</span>
                          <span>{volume ? `VOL. ${String(volume).padStart(2, '0')}` : 'EDITION'}</span>
                        </div>

                        <div className="mt-5 flex items-center gap-4 border-b border-black/[0.09] pb-5">
                          <div className="h-[64px] w-[64px] shrink-0 overflow-hidden rounded-full border-[3px] border-white shadow-md">
                            {singer.avatar ? (
                              <img src={singer.avatar} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div
                                className="flex h-full w-full items-center justify-center text-xl font-medium text-white"
                                style={{ backgroundColor: singer.theme.accent }}
                              >
                                {singer.avatarFallbackText}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h1 className="font-display-serif text-[26px] leading-tight font-semibold tracking-[0.03em] text-[#232834]">
                              {defaultTonightTitle(singer, tonightPreset, tonightSongs.length)}
                            </h1>
                            <p className="mt-1 text-[13px] text-[#5F6677]">
                              {singer.name} · 共 {singer.songs.length} 首曲目 · 扫码直达点歌册
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 py-6">
                          {tonightSongs.map((song) => {
                            const dotColor = getStyleDotColor(song.style, singer.theme.accent);
                            const tagText = priceLabel(song);
                            return (
                              <div key={song.id} className="flex items-start gap-2 min-w-0">
                                <span
                                  className="mt-[7px] h-[5.5px] w-[5.5px] shrink-0 rounded-full"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="wrap-anywhere text-[15px] font-semibold text-[#232834]">
                                      {song.title}
                                    </span>
                                    {song.isFeatured && (
                                      <span className="rounded-full bg-[#FFF4E0] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#B4690E]">
                                        代表作
                                      </span>
                                    )}
                                    {song.isNew && (
                                      <span className="rounded-full bg-[#E8F8F0] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#1D8A5E]">
                                        新
                                      </span>
                                    )}
                                  </div>
                                  {(song.artist || tagText) && (
                                    <div
                                      className="mt-0.5 text-[11.5px]"
                                      style={{ color: singer.theme.artistTint }}
                                    >
                                      {[song.artist, tagText].filter(Boolean).join(' · ')}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-4 border-t border-black/[0.09] pt-5">
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-semibold text-[#232834]">
                            扫码翻阅完整 {singer.songs.length} 首专属歌单
                          </div>
                          <div className="mt-1 font-mono text-[11.5px] text-[#666D7E]">
                            {new URL(shareUrl).host} · {singer.copyPrefix.trim() || '点歌'} 歌名-原唱
                          </div>
                        </div>
                        <div className="h-[74px] w-[74px] shrink-0 rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-black/6">
                          <svg
                            viewBox={`0 0 ${qrSvg.size} ${qrSvg.size}`}
                            className="h-full w-full"
                            aria-hidden="true"
                          >
                            <rect width={qrSvg.size} height={qrSvg.size} fill="#ffffff" />
                            <path d={qrSvg.d} fill={singer.theme.accent} />
                          </svg>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                  /* === ACTUAL UNSCALED 920px EXPORTED HD POSTER DOM === */
                  <motion.div
                    key={`full-${posterMode}`}
                    initial={{ opacity: 0.4, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    ref={posterRef}
                    className="song-poster"
                    style={{
                      width: `${POSTER_WIDTH}px`,
                      backgroundColor: singer.theme.bgPage,
                      color: '#232834',
                    }}
                  >
                    {/* Poster Hero Header */}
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

                        {/* Pearl CD Disc + Real Avatar */}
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

                    {/* Poster Song List Body (Continuous Unbroken Length Sort!) */}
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

                    {/* Poster Editorial Footer */}
                    <div className="flex items-center justify-between border-t border-black/[0.07] px-10 py-5 text-[11px] tracking-[0.16em] text-[#747987] uppercase">
                      <span>DAYLIGHT RECORD · {singer.name}</span>
                      <span>
                        TOTAL {songs.length} SONGS · {singer.theme.seasonLabel}
                      </span>
                    </div>
                  </motion.div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
