import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Search,
  Shuffle,
  ImageDown,
  QrCode,
  Sparkles,
  X,
  Link2,
  ArrowUpRight,
} from 'lucide-react';
import { BiliBadgeType, SingerProfile, SongItem } from './types';
import { useCatalog } from './useCatalog';
import { DaylightVinylHero } from './components/DaylightVinylHero';
import { getStyleDotColor, SongRow } from './components/SongRow';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from './components/BiliBadge';
import { PosterExporterModal } from './components/PosterExporterModal';
import { QrShareModal } from './components/QrShareModal';
import { singerSlug } from '../shared/singerUrl';

type ViewMode = 'length' | 'style';
type FilterMode = BiliBadgeType | 'free' | 'new' | null;

// Subdomain / path / query aliases -> singer.id
const SINGER_ALIASES: Record<string, string> = {
  suannai: 'moxy',
  yogurt: 'moxy',
  linsangkoi: 'koi',
};

function resolveAlias(raw: string | null | undefined, validIds: string[]): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  const canonical = validIds.find((id) => key === id || key === singerSlug(id));
  if (canonical) return canonical;
  const mapped = SINGER_ALIASES[key];
  if (mapped && validIds.includes(mapped)) return mapped;
  return null;
}

function resolveSingerFromLocation(validIds: string[]): {
  singerId: string | null;
  lockedByHost: boolean;
} {
  // Dedicated hosts (e.g. linsuyue.vsinglist.top) take priority over any path or query.
  const hostParts = window.location.hostname.toLowerCase().split('.');
  if (hostParts.length >= 3 || hostParts[1] === 'localhost') {
    const bySubdomain = resolveAlias(hostParts[0], validIds);
    if (bySubdomain) {
      return { singerId: bySubdomain, lockedByHost: true };
    }
  }

  // Pathname (e.g. /linsuyue, /linsang, /koi, /moxy)
  const firstSegment = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  const byPath = resolveAlias(firstSegment, validIds);
  if (byPath) {
    return { singerId: byPath, lockedByHost: false };
  }

  // Query param or hash (e.g. ?singer=koi, #linsang)
  const params = new URLSearchParams(window.location.search);
  const byQuery = resolveAlias(params.get('singer'), validIds);
  if (byQuery) {
    return { singerId: byQuery, lockedByHost: false };
  }

  const hashId = window.location.hash.replace(/^#\/?/, '').trim();
  const byHash = resolveAlias(hashId, validIds);
  if (byHash) {
    return { singerId: byHash, lockedByHost: false };
  }

  return { singerId: null, lockedByHost: false };
}

function SingerDirectory({
  singers,
  onOpenSinger,
}: {
  singers: SingerProfile[];
  onOpenSinger: (singer: SingerProfile) => void;
}) {
  useEffect(() => {
    document.title = '白昼声场 · Vsinger 专属歌单';
    document.documentElement.style.setProperty('--bg-page', '#FBF9F6');
    document.documentElement.style.setProperty('--accent', '#627FCE');
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center px-5 py-16">
      <div className="w-full max-w-[760px]">
        <div className="mb-10 text-center">
          <p className="font-editorial text-[11px] tracking-[0.24em] text-[var(--text-secondary)] uppercase">
            DAYLIGHT RECORD · DIRECTORY
          </p>
          <h1 className="font-display-serif mt-2 text-[28px] font-medium tracking-[0.06em] text-[var(--text-primary)] sm:text-[34px]">
            选择歌手专属歌单
          </h1>
          <p className="mt-2 text-[13.5px] text-[var(--text-secondary)]">
            每位歌手均拥有独立歌单页与专属链接
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {singers.map((item) => {
            const slug = singerSlug(item.id);
            return (
              <motion.a
                key={item.id}
                href={`/${slug}`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenSinger(item);
                }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex items-center gap-4 overflow-hidden rounded-3xl bg-white/85 p-5 shadow-[0_10px_30px_rgba(35,40,52,0.05)] ring-1 ring-black/6 backdrop-blur-md transition-shadow hover:shadow-[0_16px_40px_rgba(35,40,52,0.09)]"
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-45"
                  style={{ background: item.theme.noticeGradient }}
                />
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full ring-2 ring-white shadow-sm">
                  {item.avatar ? (
                    <img
                      src={item.avatar}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-full w-full items-center justify-center text-[20px] font-medium text-white"
                      style={{ backgroundColor: item.theme.accent }}
                    >
                      {item.avatarFallbackText}
                    </span>
                  )}
                </div>
                <div className="relative min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display-serif truncate text-[19px] font-medium text-[var(--text-primary)]">
                      {item.name}
                    </h2>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      style={{ color: item.theme.accent }}
                    />
                  </div>
                  <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                    {item.subtitle}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: item.theme.accent }}
                    />
                    <span className="font-mono-num">{item.songs.length} 首曲目</span>
                    <span className="whitespace-nowrap">· /{slug}</span>
                  </div>
                </div>
              </motion.a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function App() {
  const { singers, ready } = useCatalog();
  const validIds = useMemo(() => singers.map((s) => s.id), [singers]);

  const [routeState, setRouteState] = useState<{
    singerId: string | null;
    lockedByHost: boolean;
  }>(() => resolveSingerFromLocation(validIds));

  const [viewMode, setViewMode] = useState<ViewMode>('length');
  const [activeFilter, setActiveFilter] = useState<FilterMode>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredSongId, setHoveredSongId] = useState<string | null>(null);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const singer = useMemo(
    () => (routeState.singerId ? singers.find((s) => s.id === routeState.singerId) || null : null),
    [singers, routeState.singerId]
  );

  useEffect(() => {
    const onUrlChange = () => setRouteState(resolveSingerFromLocation(validIds));
    onUrlChange();
    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('hashchange', onUrlChange);
    return () => {
      window.removeEventListener('popstate', onUrlChange);
      window.removeEventListener('hashchange', onUrlChange);
    };
  }, [validIds]);

  // Sync page theme tokens, document title, and enforce clean canonical URL
  useEffect(() => {
    if (!singer) {
      if (ready && !resolveSingerFromLocation(validIds).singerId && (location.pathname !== '/' || location.search || location.hash)) {
        window.history.replaceState(null, '', '/');
      }
      return;
    }
    const root = document.documentElement;
    root.style.setProperty('--bg-page', singer.theme.bgPage);
    root.style.setProperty('--accent', singer.theme.accent);
    document.title = `${singer.name} · 专属歌单`;

    if (routeState.lockedByHost) {
      if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
        window.history.replaceState(null, '', '/');
      }
    } else if (location.pathname !== `/${singerSlug(singer.id)}` || location.search || location.hash) {
      const slug = singerSlug(singer.id);
      window.history.replaceState(null, '', `/${slug}`);
    }
  }, [singer, routeState.lockedByHost, validIds, ready]);

  useEffect(() => {
    const onScroll = () => setScrolledPastHero(window.scrollY > 260);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout((window as unknown as { __toastTimer?: number }).__toastTimer);
    (window as unknown as { __toastTimer?: number }).__toastTimer = window.setTimeout(() => {
      setToast(null);
    }, 2200);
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
      if (!singer) return;
      const command = `${singer.copyPrefix}${song.title}`;
      await copyText(command);
      setCopiedId(song.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === song.id ? null : prev));
      }, 1300);
    },
    [singer]
  );

  const handleCopyShareLink = async () => {
    if (!singer) return;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    if (routeState.lockedByHost) {
      url.pathname = '/';
    } else {
      const slug = singerSlug(singer.id);
      url.pathname = `/${slug}`;
    }
    await copyText(url.toString());
    showToast(`已复制「${singer.name}」的专属歌单链接！`);
  };

  const newSongCount = useMemo(
    () => (singer ? singer.songs.filter((s) => s.isNew).length : 0),
    [singer]
  );

  const hasFreeSongs = useMemo(() => singer?.songs.some((song) => !song.price), [singer]);
  const activeSingerBadges = useMemo(() => {
    if (!singer) return [];
    const present = new Set(singer.songs.map((s) => s.price?.type).filter(Boolean));
    return ALL_BADGE_TYPES.filter((t) => present.has(t));
  }, [singer]);

  const filteredSongs = useMemo(() => {
    if (!singer) return [];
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
      return (
        song.title.toLowerCase().includes(q) ||
        (song.artist && song.artist.toLowerCase().includes(q)) ||
        song.style.toLowerCase().includes(q)
      );
    });
  }, [singer, activeFilter, searchQuery]);

  const hoveredSong = useMemo(
    () =>
      singer && hoveredSongId
        ? singer.songs.find((s) => s.id === hoveredSongId) || null
        : null,
    [hoveredSongId, singer]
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

  if (!singer) {
    return (
      <SingerDirectory
        singers={singers}
        onOpenSinger={(target) => {
          const slug = singerSlug(target.id);
          window.history.pushState(null, '', `/${slug}`);
          setActiveFilter(null);
          setSearchQuery('');
          setRouteState({ singerId: target.id, lockedByHost: false });
        }}
      />
    );
  }

  const isLargeCatalog = filteredSongs.length > 260;
  // Leave room for the badge in every cell of a fully tiered songbook.
  const songGrid = hasFreeSongs
    ? 'grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5'
    : 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-x-4 gap-y-0.5 sm:gap-x-5';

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

      {/* ================= UNIFIED DAYLIGHT RECORD STAGE (DEDICATED SINGER) ================= */}
      <DaylightVinylHero
        singer={singer}
        topBar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] tracking-[0.2em] text-[var(--text-secondary)] uppercase select-none">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full transition-colors duration-700"
                style={{ backgroundColor: singer.theme.accent }}
              />
              <span className="font-editorial">{singer.englishTag}</span>
            </div>

            <button
              type="button"
              onClick={handleCopyShareLink}
              title="复制当前歌手的专属直达链接"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] backdrop-blur-xs transition-colors hover:bg-white hover:text-[var(--text-primary)]"
            >
              <Link2 className="h-3 w-3" />
              <span>分享链接</span>
            </button>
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

          <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-5">
            <label className="relative flex min-w-0 flex-1 items-center rounded-full bg-black/[0.035] px-2 py-1 transition-colors focus-within:bg-white focus-within:ring-1 focus-within:ring-[var(--accent)]/40 sm:px-3">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜歌"
                aria-label="搜歌名、歌手或风格"
                className="min-w-0 w-full bg-transparent pl-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none sm:w-40"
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
            <motion.button
              type="button"
              aria-haspopup="dialog"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setQrOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium transition-opacity hover:opacity-75"
              style={{ color: singer.theme.accent }}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>专属二维码</span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* ================= TACTILE FILTERS ================= */}
      <section className="relative z-10 mx-auto max-w-[1160px] px-5 pt-2 sm:px-8">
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

          {(hasFreeSongs || activeFilter === 'free') && (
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
          )}

          {activeSingerBadges.map((type) => {
            const meta = BILI_BADGE_META[type];
            const selected = activeFilter === type;
            return (
              <motion.button
                key={type}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setActiveFilter(selected ? null : type)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-all sm:px-3 sm:text-[12px]"
                style={{
                  color: meta.color,
                  backgroundColor: selected ? meta.bgTint : 'rgba(255,255,255,0.78)',
                  boxShadow: selected
                    ? `inset 0 0 0 1.5px ${meta.color}`
                    : '0 1px 4px rgba(35,40,52,0.04)',
                  fontWeight: selected ? 600 : 500,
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
      </section>

      {/* ================= MAGNETIC SONG INDEX ================= */}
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
            <div className={`relative z-10 ${songGrid}`}>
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
                    disableLayoutAnim
                    onHover={setHoveredSongId}
                    onSelect={handleCopySong}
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
                      onHover={setHoveredSongId}
                      onSelect={handleCopySong}
                    />
                  ))}
                </AnimatePresence>
              )}
            </div>
          ) : (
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
                  <div className={songGrid}>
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
                        disableLayoutAnim={isLargeCatalog}
                        onHover={setHoveredSongId}
                        onSelect={handleCopySong}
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

      {/* ================= POSTER EXPORTER MODAL ================= */}
      {qrOpen && <QrShareModal singer={singer} volume={singers.indexOf(singer) + 1} onClose={() => setQrOpen(false)} />}
      <PosterExporterModal
        open={posterOpen}
        singer={singer}
        initialMode={viewMode}
        onClose={() => setPosterOpen(false)}
        onNotify={(msg) => showToast(msg)}
      />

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
            <span className="text-[11px] text-[var(--text-secondary)]">点击复制点歌</span>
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
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;

