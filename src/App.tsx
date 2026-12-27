import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Search,
  Shuffle,
  ImageDown,
  Sparkles,
  X,
  SlidersHorizontal,
  Plus,
  FileText,
  UserCog,
  UserPlus,
  Download,
  Upload,
  RotateCcw,
  Link2,
  Lock,
  CheckSquare,
  Trash2,
} from 'lucide-react';
import { BiliBadgeType, SongItem } from './types';
import { useSingersStore } from './hooks/useSingersStore';
import { DaylightVinylHero } from './components/DaylightVinylHero';
import { getStyleDotColor, SongRow } from './components/SongRow';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from './components/BiliBadge';
import {
  BatchImportModal,
  SingerProfileModal,
  SongFormModal,
} from './components/SongEditorModal';
import { PosterExporterModal } from './components/PosterExporterModal';
import { AdminAuthModal } from './components/AdminAuthModal';

type ViewMode = 'length' | 'style';
type FilterMode = BiliBadgeType | 'free' | 'new' | null;

const ADMIN_SESSION_KEY = 'daylight_record_admin_unlocked';

function getSingerIdFromUrl(validIds: string[]): string {
  const params = new URLSearchParams(window.location.search);
  const byQuery = params.get('singer');
  if (byQuery && validIds.includes(byQuery)) return byQuery;

  const hashId = window.location.hash.replace(/^#\/?/, '').trim();
  if (hashId && validIds.includes(hashId)) return hashId;

  const pathId = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
  if (pathId && validIds.includes(pathId)) return pathId;

  return validIds[0];
}

export function App() {
  const {
    singers,
    lastDeleted,
    addSong,
    updateSong,
    deleteSong,
    batchUpdateSongs,
    batchDeleteSongs,
    undoDelete,
    batchImportSongs,
    updateSingerProfile,
    createSinger,
    deleteSinger,
    exportBackupJson,
    importBackupJson,
    resetToDefault,
  } = useSingersStore();

  const [singerId, setSingerId] = useState<string>(() =>
    getSingerIdFromUrl(singers.map((s) => s.id))
  );
  const [viewMode, setViewMode] = useState<ViewMode>('length');
  const [activeFilter, setActiveFilter] = useState<FilterMode>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredSongId, setHoveredSongId] = useState<string | null>(null);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; canUndo?: boolean } | null>(null);

  // Plan A: Admin Permission Lock (hidden from regular viewers)
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('admin') === '1' && sessionStorage.getItem(ADMIN_SESSION_KEY) !== '1';
  });
  const secretTapRef = useRef<{ count: number; timer?: number }>({ count: 0 });

  // Management & Modal States
  const [editMode, setEditMode] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchPanel, setBatchPanel] = useState<'badge' | 'style' | null>(null);
  const [songModalOpen, setSongModalOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<SongItem | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [singerModalMode, setSingerModalMode] = useState<'edit' | 'create' | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const singer = useMemo(
    () => singers.find((s) => s.id === singerId) || singers[0],
    [singers, singerId]
  );

  useEffect(() => {
    if (!singers.some((s) => s.id === singerId) && singers[0]) {
      setSingerId(singers[0].id);
    }
  }, [singers, singerId]);

  const newSongCount = useMemo(
    () => singer.songs.filter((s) => s.isNew).length,
    [singer.songs]
  );

  const existingStyles = useMemo(
    () => Array.from(new Set(singer.songs.map((s) => s.style))),
    [singer.songs]
  );

  // Only show badges that are ACTUALLY used in this singer's repertoire (keeps mobile filter bar super clean!)
  const activeSingerBadges = useMemo(() => {
    const present = new Set(singer.songs.map((s) => s.price?.type).filter(Boolean));
    return ALL_BADGE_TYPES.filter((t) => present.has(t));
  }, [singer.songs]);

  // Sync page theme tokens, document title, and per-Vsinger shareable URL
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bg-page', singer.theme.bgPage);
    root.style.setProperty('--accent', singer.theme.accent);
    document.title = `${singer.name} · 专属歌单`;

    const url = new URL(window.location.href);
    url.searchParams.set('singer', singer.id);
    window.history.replaceState(null, '', url.toString());
  }, [singer]);

  useEffect(() => {
    const onUrlChange = () => setSingerId(getSingerIdFromUrl(singers.map((s) => s.id)));
    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('hashchange', onUrlChange);
    const isLargeCatalog = filteredSongs.length > 260;

  return () => {
      window.removeEventListener('popstate', onUrlChange);
      window.removeEventListener('hashchange', onUrlChange);
    };
  }, [singers]);

  const showToast = (msg: string, canUndo = false) => {
    setToast({ msg, canUndo });
    window.clearTimeout((window as unknown as { __toastTimer?: number }).__toastTimer);
    (window as unknown as { __toastTimer?: number }).__toastTimer = window.setTimeout(() => {
      setToast(null);
    }, canUndo ? 4200 : 2200);
  };

  // Secret 5-tap unlock on top-left volume label
  const handleSecretVolumeTap = () => {
    if (isAdminUnlocked) return;
    const ref = secretTapRef.current;
    ref.count += 1;
    window.clearTimeout(ref.timer);
    if (ref.count >= 5) {
      ref.count = 0;
      setAuthModalOpen(true);
    } else {
      ref.timer = window.setTimeout(() => {
        ref.count = 0;
      }, 1500);
    }
  };

  const handleUnlockAdmin = () => {
    setIsAdminUnlocked(true);
    setEditMode(true);
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    } catch {
      // ignore
    }
    showToast('已解锁管理员模式，可自由增删改歌单');
  };

  const handleLockAdmin = () => {
    setEditMode(false);
    setIsAdminUnlocked(false);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('admin');
    window.history.replaceState(null, '', url.toString());
    showToast('已锁定管理权限，当前为纯净观众视角');
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleCopySong = useCallback(
    async (song: SongItem) => {
      const command = `${singer.copyPrefix}${song.title}`;
      await copyText(command);
      setCopiedId(song.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === song.id ? null : prev));
      }, 1300);
    },
    [singer.copyPrefix]
  );

  const handleSongSelect = useCallback(
    (song: SongItem) => {
      if (isAdminUnlocked && editMode && selectMode) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(song.id)) next.delete(song.id);
          else next.add(song.id);
          return next;
        });
        return;
      }
      if (isAdminUnlocked && editMode) {
        setEditingSong(song);
        setSongModalOpen(true);
      } else {
        handleCopySong(song);
      }
    },
    [isAdminUnlocked, editMode, selectMode, handleCopySong]
  );

  const handleCopyShareLink = async () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('admin');
    url.searchParams.set('singer', singer.id);
    await copyText(url.toString());
    showToast(`已复制「${singer.name}」的纯净观众直达链接！`);
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vsinger_songlist_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出全部歌手的 JSON 备份文件');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importBackupJson(String(reader.result || ''));
      showToast(ok ? '备份导入成功！' : '备份文件格式不正确');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return singer.songs.filter((song) => {
      if (activeFilter === 'free' && song.price) return false;
      if (activeFilter === 'new' && !song.isNew) return false;
      if (
        activeFilter &&
        activeFilter !== 'free' &&
        activeFilter !== 'new' &&
        song.price?.type !== activeFilter
      ) {
        return false;
      }
      if (!q) return true;
      const isLargeCatalog = filteredSongs.length > 260;

  return (
        song.title.toLowerCase().includes(q) ||
        (song.artist && song.artist.toLowerCase().includes(q)) ||
        song.style.toLowerCase().includes(q)
      );
    });
  }, [singer.songs, activeFilter, searchQuery]);

  useEffect(() => {
    const onScroll = () => setScrolledPastHero(window.scrollY > 260);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const isLargeCatalog = filteredSongs.length > 260;

  return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const hoveredSong = useMemo(
    () => (hoveredSongId ? singer.songs.find((s) => s.id === hoveredSongId) || null : null),
    [hoveredSongId, singer.songs]
  );

  const styleGroups = useMemo(() => {
    const map = new Map<string, SongItem[]>();
    for (const song of filteredSongs) {
      const list = map.get(song.style) || [];
      list.push(song);
      map.set(song.style, list);
    }
    return Array.from(map.entries());
  }, [filteredSongs]);

  const handleRandomPick = () => {
    if (filteredSongs.length === 0) return;
    let steps = 0;
    const maxSteps = 10;
    const interval = window.setInterval(() => {
      const pick = filteredSongs[Math.floor(Math.random() * filteredSongs.length)];
      setHighlightedId(pick.id);
      steps++;
      if (steps >= maxSteps) {
        window.clearInterval(interval);
        const el = document.querySelector(`[data-song-id="${pick.id}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        handleCopySong(pick);
        showToast(`随机抽中「${pick.title}」，已复制点歌指令！`);
        window.setTimeout(() => setHighlightedId(null), 2600);
      }
    }, 65);
  };

  const isLargeCatalog = filteredSongs.length > 260;

  return (
    <div className="relative min-h-screen w-full transition-colors duration-[650ms]">
      {/* ================= ZERO-BLUR GPU-FRIENDLY AMBIENT WATERCOLOR WASH ================= */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: `
            radial-gradient(circle at 6% 48%, ${singer.theme.causticColors[0]}48 0%, transparent 42%),
            radial-gradient(circle at 94% 62%, ${singer.theme.causticColors[2]}48 0%, transparent 44%),
            radial-gradient(circle at 46% 98%, ${singer.theme.causticColors[1]}42 0%, transparent 46%)
          `,
        }}
      />

      {/* ================= V3 UNIFIED DAYLIGHT RECORD STAGE ================= */}
      <DaylightVinylHero
        singer={singer}
        topBar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Secret 5-tap admin trigger on volume label */}
            <button
              type="button"
              onClick={handleSecretVolumeTap}
              className="flex cursor-default items-center gap-2 text-[11px] tracking-[0.2em] text-[var(--text-secondary)] uppercase select-none"
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full transition-colors duration-700"
                style={{ backgroundColor: singer.theme.accent }}
              />
              <span className="font-editorial">{singer.englishTag}</span>
            </button>

            <div className="flex items-center gap-4">
              <nav aria-label="切换歌手" className="no-scrollbar flex items-center gap-4 overflow-x-auto">
                {singers.map((item) => {
                  const active = item.id === singer.id;
                  const isLargeCatalog = filteredSongs.length > 260;

  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSingerId(item.id);
                        setActiveFilter(null);
                        setSearchQuery('');
                      }}
                      className="relative flex shrink-0 cursor-pointer items-center gap-2 pb-1 text-[13px] whitespace-nowrap tracking-wide transition-colors duration-300"
                      style={{
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        fontWeight: active ? 500 : 400,
                      }}
                    >
                      {item.avatar && (
                        <img
                          src={item.avatar}
                          alt=""
                          className="h-4 w-4 rounded-full object-cover ring-1 ring-black/10"
                        />
                      )}
                      <span>{item.name}</span>
                      {active && (
                        <motion.span
                          layoutId="singer-active-line"
                          className="absolute right-0 bottom-0 left-0 h-[1.5px]"
                          style={{ backgroundColor: item.theme.accent }}
                          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        />
                      )}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                onClick={handleCopyShareLink}
                title="复制当前歌手的专属直达链接"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] backdrop-blur-xs transition-colors hover:bg-white hover:text-[var(--text-primary)]"
              >
                <Link2 className="h-3 w-3" />
                <span className="hidden sm:inline">分享链接</span>
              </button>
            </div>
          </div>
        }
      />

      {/* ================= COMPACT 48PX TRULY-STICKY COMMAND BAR ================= */}
      <div className="sticky top-0 z-20 border-b border-[var(--hairline)] bg-[var(--bg-page)]/86 backdrop-blur-md transition-colors duration-[850ms]">
        <div className="mx-auto flex min-h-[48px] max-w-[1160px] flex-wrap items-center justify-between gap-3 px-5 py-2 sm:px-8">
          <div className="flex items-center gap-5">
            <AnimatePresence>
              {scrolledPastHero && (
                <motion.button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  initial={{ opacity: 0, width: 0, x: -8 }}
                  animate={{ opacity: 1, width: 'auto', x: 0 }}
                  exit={{ opacity: 0, width: 0, x: -8 }}
                  transition={{ duration: 0.25 }}
                  className="hidden cursor-pointer items-center gap-2 overflow-hidden pr-2 sm:inline-flex"
                  title="回到顶部"
                >
                  <span className="cd-spin h-6 w-6 shrink-0 overflow-hidden rounded-full ring-2 ring-white shadow-xs">
                    {singer.avatar ? (
                      <img src={singer.avatar} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span
                        className="flex h-full w-full items-center justify-center text-[10px] font-medium text-white"
                        style={{ backgroundColor: singer.theme.accent }}
                      >
                        {singer.avatarFallbackText}
                      </span>
                    )}
                  </span>
                  <span className="font-display-serif text-[13.5px] font-medium whitespace-nowrap text-[var(--text-primary)]">
                    {singer.name}
                  </span>
                  <span className="h-3 w-[1px] bg-[var(--hairline-strong)]" />
                </motion.button>
              )}
            </AnimatePresence>

            {[
              { id: 'length' as ViewMode, label: '全部歌单' },
              { id: 'style' as ViewMode, label: '按风格分类' },
            ].map((tab) => {
              const active = viewMode === tab.id;
              const isLargeCatalog = filteredSongs.length > 260;

  return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className="relative cursor-pointer py-1 text-[14px] tracking-wide transition-colors"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {tab.label}
                  {active && (
                    <motion.span
                      layoutId="view-mode-underline"
                      className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full"
                      style={{ backgroundColor: singer.theme.accent }}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3.5 sm:gap-5">
            <label className="relative flex items-center rounded-full bg-black/[0.035] px-3 py-1 transition-colors focus-within:bg-white focus-within:ring-1 focus-within:ring-[var(--accent)]/40">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜歌名 / 歌手 / 风格"
                className="w-28 bg-transparent pl-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none sm:w-40"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="cursor-pointer text-[var(--text-secondary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </label>

            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={handleRandomPick}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[var(--text-primary)] transition-colors hover:text-[var(--accent)]"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">随机一首</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setPosterOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium transition-opacity hover:opacity-75"
              style={{ color: singer.theme.accent }}
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>提取长图</span>
            </motion.button>

            {/* Plan A: Only visible after Admin Unlock! Completely hidden from regular viewers */}
            {isAdminUnlocked && (
              <div className="flex items-center gap-1.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setEditMode((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-all"
                  style={{
                    backgroundColor: editMode ? singer.theme.accent : 'rgba(35,40,52,0.06)',
                    color: editMode ? '#FFFFFF' : 'var(--text-primary)',
                  }}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>{editMode ? '完成管理' : '管理歌单'}</span>
                </motion.button>
                <button
                  type="button"
                  onClick={handleLockAdmin}
                  title="锁定管理模式，返回纯净观众视角"
                  className="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)]"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ================= TACTILE FILTERS & ADMIN BAR ================= */}
      <section className="relative z-10 mx-auto max-w-[1160px] px-5 pt-2 sm:px-8">
        {/* Responsive Wrapping Filter Chips (100% visible on mobile, ZERO horizontal cutoff!) */}
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 py-0.5 sm:gap-2">
          {newSongCount > 0 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setActiveFilter(activeFilter === 'new' ? null : 'new')}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all sm:px-3 sm:text-[12px]"
              style={{
                backgroundColor: activeFilter === 'new' ? '#1D8A5E' : '#ECFBF3',
                color: activeFilter === 'new' ? '#FFFFFF' : '#1D8A5E',
                opacity: activeFilter && activeFilter !== 'new' ? 0.45 : 1,
              }}
            >
              <Sparkles className="h-3 w-3" />
              <span>近期新学</span>
              <span className="font-mono-num text-[10.5px] opacity-80">{newSongCount}</span>
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => setActiveFilter(activeFilter === 'free' ? null : 'free')}
            className="inline-flex shrink-0 cursor-pointer items-center rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all sm:px-3 sm:text-[12px]"
            style={{
              backgroundColor: activeFilter === 'free' ? singer.theme.accent : 'rgba(35,40,52,0.045)',
              color: activeFilter === 'free' ? '#FFFFFF' : 'var(--text-primary)',
              opacity: activeFilter && activeFilter !== 'free' ? 0.45 : 1,
            }}
          >
            免费可点
          </motion.button>

          {activeSingerBadges.map((type) => {
            const meta = BILI_BADGE_META[type];
            const selected = activeFilter === type;
            const isLargeCatalog = filteredSongs.length > 260;

  return (
              <motion.button
                key={type}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setActiveFilter(selected ? null : type)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all sm:text-[12px]"
                style={{
                  color: meta.color,
                  backgroundColor: selected ? meta.bgTint : 'rgba(255,255,255,0.78)',
                  boxShadow: selected ? `inset 0 0 0 1.5px ${meta.color}` : '0 1px 4px rgba(35,40,52,0.04)',
                  opacity: activeFilter && !selected ? 0.45 : 1,
                }}
              >
                <img
                  src={meta.iconSrc}
                  alt={meta.name}
                  className="h-3.5 w-3.5 shrink-0 object-contain sm:h-4 sm:w-4"
                  draggable={false}
                />
                <span>{meta.name}</span>
              </motion.button>
            );
          })}

          {activeFilter && (
            <button
              type="button"
              onClick={() => setActiveFilter(null)}
              className="ml-1 inline-flex shrink-0 cursor-pointer items-center gap-0.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
              <span>全部</span>
            </button>
          )}
        </div>

        {/* Admin Management Toolbar (Only visible when unlocked + editMode ON) */}
        <AnimatePresence>
          {isAdminUnlocked && editMode && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -6 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -6 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              className="overflow-hidden"
            >
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/85 px-4 py-2.5 shadow-[0_6px_22px_rgba(35,40,52,0.04)] backdrop-blur-md">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSong(null);
                      setSongModalOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-white shadow-xs"
                    style={{ backgroundColor: singer.theme.accent }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>添加单曲</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((v) => {
                        if (v) {
                          setSelectedIds(new Set());
                          setBatchPanel(null);
                        }
                        return !v;
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor: selectMode ? '#232834' : 'rgba(35,40,52,0.055)',
                      color: selectMode ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    <span>{selectMode ? '退出批量多选' : '批量多选修改'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBatchModalOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/[0.045] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-black/[0.08]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>批量粘贴</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSingerModalMode('edit')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/[0.045] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-black/[0.08]"
                  >
                    <UserCog className="h-3.5 w-3.5" />
                    <span>歌手设置</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSingerModalMode('create')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/[0.045] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-black/[0.08]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>新增 Vsinger</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                  <span className="hidden md:inline">点击任意歌曲可编辑或删除</span>
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 hover:bg-black/5 hover:text-[var(--text-primary)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>备份</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 hover:bg-black/5 hover:text-[var(--text-primary)]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>导入</span>
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportBackup}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('确定恢复到初始默认歌单吗？当前本地修改将被重置。')) {
                        resetToDefault();
                        showToast('已恢复初始默认歌单');
                      }
                    }}
                    className="cursor-pointer rounded-full p-1 hover:bg-black/5 hover:text-[#C84B4B]"
                    title="恢复默认歌单"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* ================= V3 INSTRUMENT-GRADE MAGNETIC SONG INDEX ================= */}
      <main
        className="mx-auto max-w-[1160px] px-5 pt-5 pb-24 sm:px-8 sm:pt-6"
        onPointerLeave={() => setHoveredSongId(null)}
      >
        <LayoutGroup id={`songs-${singer.id}`}>
          {filteredSongs.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="py-20 text-center text-[14px] text-[var(--text-secondary)]"
            >
              没有找到匹配的曲目，换个关键词或重置筛选试试
            </motion.div>
          ) : viewMode === 'length' ? (
            /* Continuous Unbroken Character-Length Flow (60fps optimized for 1000+ songs!) */
            <div className="relative z-10 grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
              {isLargeCatalog ? (
                filteredSongs.map((song) => (
                  <SongRow
                    key={song.id}
                    song={song}
                    accent={singer.theme.accent}
                    accentSoft={singer.theme.accentSoft}
                    artistTint={singer.theme.artistTint}
                    isHovered={hoveredSongId === song.id}
                    isHighlighted={highlightedId === song.id}
                    isCopied={copiedId === song.id}
                    editMode={isAdminUnlocked && editMode && !selectMode}
                    selectMode={isAdminUnlocked && editMode && selectMode}
                    isSelected={selectedIds.has(song.id)}
                    disableLayoutAnim
                    onHover={setHoveredSongId}
                    onSelect={handleSongSelect}
                  />
                ))
              ) : (
                <AnimatePresence mode="popLayout">
                  {filteredSongs.map((song) => (
                    <SongRow
                      key={song.id}
                      song={song}
                      accent={singer.theme.accent}
                      accentSoft={singer.theme.accentSoft}
                      artistTint={singer.theme.artistTint}
                      isHovered={hoveredSongId === song.id}
                      isHighlighted={highlightedId === song.id}
                      isCopied={copiedId === song.id}
                      editMode={isAdminUnlocked && editMode && !selectMode}
                      selectMode={isAdminUnlocked && editMode && selectMode}
                      isSelected={selectedIds.has(song.id)}
                      onHover={setHoveredSongId}
                      onSelect={handleSongSelect}
                    />
                  ))}
                </AnimatePresence>
              )}
            </div>
          ) : (
            /* Style Chapters with Serif Headings + FLIP Recomposition */
            <div className="relative z-10 space-y-10">
              {styleGroups.map(([styleName, songs]) => (
                <motion.section
                  key={styleName}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="mb-3 flex items-baseline justify-between border-b border-[var(--hairline-strong)] pb-1.5">
                    <h2 className="font-display-serif text-[19px] font-medium tracking-[0.04em] text-[var(--text-primary)]">
                      {styleName}
                    </h2>
                    <span className="font-mono-num text-[11px] tracking-[0.14em] text-[var(--text-secondary)]">
                      {songs.length} TRACKS
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
                    {songs.map((song) => (
                      <SongRow
                        key={song.id}
                        song={song}
                        accent={singer.theme.accent}
                        accentSoft={singer.theme.accentSoft}
                        artistTint={singer.theme.artistTint}
                        isHovered={hoveredSongId === song.id}
                        isHighlighted={highlightedId === song.id}
                        isCopied={copiedId === song.id}
                        editMode={isAdminUnlocked && editMode && !selectMode}
                        selectMode={isAdminUnlocked && editMode && selectMode}
                        isSelected={selectedIds.has(song.id)}
                        disableLayoutAnim={isLargeCatalog}
                        onHover={setHoveredSongId}
                        onSelect={handleSongSelect}
                      />
                    ))}
                  </div>
                </motion.section>
              ))}
            </div>
          )}
        </LayoutGroup>
      </main>

      {/* ================= MINIMAL EDITORIAL FOOTER ================= */}
      <footer className="border-t border-[var(--hairline)] py-7 text-center text-[11px] tracking-[0.18em] text-[var(--text-secondary)] uppercase">
        DAYLIGHT RECORD · {singer.name} · {singer.theme.seasonLabel}
      </footer>

      {/* ================= MODALS ================= */}
      <AdminAuthModal
        open={authModalOpen}
        accent={singer.theme.accent}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleUnlockAdmin}
      />

      <SongFormModal
        open={songModalOpen}
        editingSong={editingSong}
        existingStyles={existingStyles}
        accent={singer.theme.accent}
        onClose={() => setSongModalOpen(false)}
        onSave={(data, existingId) => {
          if (existingId) {
            updateSong(singer.id, { ...data, id: existingId });
            showToast(`已更新「${data.title}」`);
          } else {
            addSong(singer.id, data);
            showToast(`已添加「${data.title}」并自动按字数归位`);
          }
        }}
        onDelete={(songId) => {
          const target = singer.songs.find((s) => s.id === songId);
          deleteSong(singer.id, songId);
          showToast(`已删除「${target?.title || '曲目'}」`, true);
        }}
      />

      <BatchImportModal
        open={batchModalOpen}
        existingStyles={existingStyles}
        accent={singer.theme.accent}
        onClose={() => setBatchModalOpen(false)}
        onImport={(rawText, style, markAsNew) => {
          const { added, skipped } = batchImportSongs(singer.id, rawText, style, markAsNew);
          showToast(
            skipped > 0
              ? `批量导入 ${added} 首新歌（已自动跳过 ${skipped} 首重复）`
              : `成功导入 ${added} 首新歌并自动按字数归位`
          );
        }}
      />

      <SingerProfileModal
        open={singerModalMode !== null}
        mode={singerModalMode || 'edit'}
        singer={singer}
        canDelete={singers.length > 1}
        onClose={() => setSingerModalMode(null)}
        onSaveEdit={(patch) => {
          updateSingerProfile(singer.id, patch);
          showToast('歌手资料与公告已保存');
        }}
        onCreateNew={(profile) => {
          const newId = createSinger(profile, []);
          setSingerId(newId);
          setActiveFilter(null);
          showToast(`已创建新歌手「${profile.name}」并生成专属链接`);
        }}
        onDeleteSinger={() => {
          deleteSinger(singer.id);
          showToast(`已移除歌手「${singer.name}」`);
        }}
      />

      <PosterExporterModal
        open={posterOpen}
        singer={singer}
        initialMode={viewMode}
        onClose={() => setPosterOpen(false)}
        onNotify={(msg) => showToast(msg)}
      />

      {/* ================= FLOATING BATCH EDIT DOCK (Multi-Select Mode) ================= */}
      <AnimatePresence>
        {isAdminUnlocked && editMode && selectMode && (
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="fixed right-3 bottom-4 left-3 z-40 mx-auto max-w-3xl rounded-2xl bg-white/96 p-3 shadow-[0_16px_48px_rgba(35,40,52,0.16)] ring-1 ring-black/10 backdrop-blur-md"
          >
            <AnimatePresence>
              {batchPanel === 'badge' && selectedIds.size > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-2.5 overflow-hidden border-b border-[var(--hairline)] pb-2.5"
                >
                  <div className="mb-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    选择要批量设置的 B 站礼物 / 档位（点击即生效）：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        batchUpdateSongs(singer.id, selectedIds, { price: null });
                        showToast(`已将 ${selectedIds.size} 首歌批量设为「无标免费」`);
                        setBatchPanel(null);
                      }}
                      className="cursor-pointer rounded-full bg-black/[0.05] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-black/10"
                    >
                      无标 · 免费
                    </button>
                    {ALL_BADGE_TYPES.map((t) => {
                      const m = BILI_BADGE_META[t];
                      const isLargeCatalog = filteredSongs.length > 260;

  return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            batchUpdateSongs(singer.id, selectedIds, {
                              price: { type: t, label: t === 'sc' ? 'SC ¥30' : m.name },
                            });
                            showToast(`已将 ${selectedIds.size} 首歌批量设为「${m.name}」`);
                            setBatchPanel(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-black/10 hover:bg-black/3"
                          style={{ color: m.color }}
                        >
                          <img src={m.iconSrc} alt="" className="h-3.5 w-3.5 object-contain" />
                          <span>{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {batchPanel === 'style' && selectedIds.size > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-2.5 overflow-hidden border-b border-[var(--hairline)] pb-2.5"
                >
                  <div className="mb-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    选择要批量归入的风格：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      new Set([
                        ...existingStyles,
                        '温柔抒情',
                        '流行热歌',
                        '古风国风',
                        '民谣故事',
                        '日系 ACG',
                        '欧美英文',
                        '红歌经典',
                      ])
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          batchUpdateSongs(singer.id, selectedIds, { style: st });
                          showToast(`已将 ${selectedIds.size} 首歌归入「${st}」`);
                          setBatchPanel(null);
                        }}
                        className="cursor-pointer rounded-full bg-black/[0.045] px-3 py-1 text-[12px] text-[var(--text-primary)] hover:bg-black/10"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2.5">
                <span className="font-medium text-[var(--text-primary)]">
                  已选 <strong style={{ color: singer.theme.accent }}>{selectedIds.size}</strong> 首
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.size === filteredSongs.length) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(filteredSongs.map((s) => s.id)));
                    }
                  }}
                  className="cursor-pointer text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
                >
                  {selectedIds.size === filteredSongs.length ? '取消全选' : '全选当前'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => setBatchPanel((p) => (p === 'badge' ? null : 'badge'))}
                  className="cursor-pointer rounded-full px-3 py-1.5 font-medium text-white disabled:opacity-40"
                  style={{ backgroundColor: singer.theme.accent }}
                >
                  批量改礼物/档位
                </button>
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => setBatchPanel((p) => (p === 'style' ? null : 'style'))}
                  className="cursor-pointer rounded-full bg-black/[0.06] px-3 py-1.5 font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  批量改风格
                </button>
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => {
                    batchUpdateSongs(singer.id, selectedIds, { isNew: true });
                    showToast(`已将 ${selectedIds.size} 首歌标为「新学」`);
                  }}
                  className="cursor-pointer rounded-full bg-[#E8F8F0] px-3 py-1.5 font-medium text-[#1D8A5E] disabled:opacity-40"
                >
                  标为新学
                </button>
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={() => {
                    if (window.confirm(`确定删除选中的 ${selectedIds.size} 首歌吗？`)) {
                      const count = selectedIds.size;
                      batchDeleteSongs(singer.id, selectedIds);
                      setSelectedIds(new Set());
                      setBatchPanel(null);
                      showToast(`已批量删除 ${count} 首歌`);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FDECEC] px-3 py-1.5 font-medium text-[#C84B4B] disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>删除</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= FLOATING "NOW AUDITIONING" LIVE PREVIEW PILL ================= */}
      <AnimatePresence>
        {hoveredSong && !toast && (
          <motion.div
            key="audition-pill"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-none fixed right-6 bottom-6 z-30 hidden items-center gap-2.5 rounded-full bg-white/88 px-4 py-2 text-[12.5px] text-[var(--text-primary)] shadow-[0_10px_30px_rgba(35,40,52,0.08)] ring-1 ring-black/6 backdrop-blur-md sm:flex"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: getStyleDotColor(hoveredSong.style, singer.theme.accent) }}
            />
            <span className="font-medium">{hoveredSong.title}</span>
            {hoveredSong.artist && (
              <span className="text-[11.5px] text-[var(--text-secondary)]">
                · {hoveredSong.artist}
              </span>
            )}
            <span className="rounded-full bg-black/[0.045] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
              {hoveredSong.style}
            </span>
            <span className="text-[11px] opacity-60">
              {isAdminUnlocked && editMode ? '点击编辑' : '点击复制点歌'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= FLOATING TOAST ================= */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-white/95 px-5 py-2.5 text-[13px] text-[var(--text-primary)] shadow-[0_12px_36px_rgba(35,40,52,0.1)] ring-1 ring-black/8 backdrop-blur-md"
          >
            <span>{toast.msg}</span>
            {toast.canUndo && lastDeleted && (
              <button
                type="button"
                onClick={() => {
                  if (undoDelete()) {
                    showToast('已撤销删除');
                  }
                }}
                className="cursor-pointer font-medium underline underline-offset-2"
                style={{ color: singer.theme.accent }}
              >
                撤销
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
