import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Search,
  Shuffle,
  ImageDown,
  QrCode,
  Sparkles,
  Star,
  Feather,
  X,
  Link2,
  ArrowUpRight,
  Eye,
  EyeOff,
  ChevronDown,
  Check,
  Disc3,
  ListChecks,
} from 'lucide-react';
import { BiliBadgeType, SongItem } from './types';
import { MallowPage } from './components/MallowPage';
import { useCatalog } from './useCatalog';
import { DaylightVinylHero } from './components/DaylightVinylHero';
import { SongRow } from './components/SongRow';
import { formatSongCommand, getUniversalGiftSignature, matchesPrice, songBadges } from '../shared/songs';
import { getStyleDotColor } from '../shared/styles';
import { copyToClipboard } from '../shared/clipboard';
import { isAsciiInitialsQuery, matchesPinyinSlots, toPinyinSlots, type PinyinSlots } from '../shared/pinyin';
import { parseObsLayout, type ObsLayout } from '../shared/liveStage';
import { parseMixHash } from '../shared/mixLink';
import { parseTrioQuery } from '../shared/trio';
import { BILI_BADGE_META } from './components/BiliBadge';
import { PosterExporterModal, type ExportKind } from './components/PosterExporterModal';
import { QrShareModal } from './components/QrShareModal';
import { ObsWidget } from './components/ObsWidget';
import { WishModal } from './components/WishModal';
import { RandomPickModal } from './components/RandomPickModal';
import { useMix } from './components/mix/useMix';
import { MixDock } from './components/mix/MixDock';
import { MixDrawer } from './components/mix/MixDrawer';
import { MixBanner, type ActiveViewerIntent } from './components/mix/MixBanner';
import { MatchDialog } from './components/mix/MatchDialog';
import './components/mix/mix.css';
import { canonicalSlug, hostSlug, isViewerSlug, singerSlug, songbookUrl } from '../shared/singerUrl';
import { DIRECTORY } from './data/profiles';
import { getSignatureMark, SINGER_PRESENTATION } from './data/presentation';

type ViewMode = 'length' | 'style';
type FilterMode = BiliBadgeType | 'free' | 'new' | 'featured' | 'recent' | null;

export type ViewerIntent =
  | {
      kind: 'mix';
      singerId: string;
      ids: string[];
      note: string;
    }
  | {
      kind: 'trio';
      singerId: string;
      slot: number;
      ids: string[];
    }
  | { kind: 'poster'; exportKind?: ExportKind }
  | null;

interface ViewerRoute {
  slug: string;
  lockedByHost: boolean;
  obsLayout: ObsLayout | null;
  intent: ViewerIntent;
}

function safeReplaceHistory(url: string) {
  try {
    window.history.replaceState(null, '', url);
  } catch {
    // Ignore SecurityError in sandboxed iframes or Safari rate limits.
  }
}

function safePushHistory(url: string) {
  try {
    window.history.pushState(null, '', url);
  } catch {
    // Ignore SecurityError in sandboxed iframes.
  }
}

function parseViewerIntent(params: URLSearchParams, hash: string): ViewerIntent {
  const mix = parseMixHash(hash);
  if (mix) {
    return { kind: 'mix', singerId: mix.singerId, ids: mix.ids, note: mix.note };
  }
  const trio = parseTrioQuery(params.get('trio'));
  if (trio) {
    return { kind: 'trio', singerId: trio.singerId, slot: trio.slot, ids: trio.ids };
  }
  const trimmedHash = hash.trim();
  if (trimmedHash === '#poster=1' || trimmedHash === '#poster=pages') {
    return { kind: 'poster', exportKind: 'pages' };
  }
  if (trimmedHash === '#poster=full') {
    return { kind: 'poster', exportKind: 'full' };
  }
  if (trimmedHash === '#poster=tonight') {
    return { kind: 'poster', exportKind: 'tonight' };
  }
  return null;
}

function readSeenSongIds(singerId: string): Set<string> | null {
  try {
    const raw = window.localStorage.getItem('daylight:seen:' + singerId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const ids = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.ids) ? parsed.ids : null;
    if (!ids || !ids.length) return null;
    return new Set(ids.filter((id: unknown): id is string => typeof id === 'string'));
  } catch {
    return null;
  }
}

function writeSeenSongIds(singerId: string, songs: SongItem[]) {
  if (!songs.length) return;
  try {
    window.localStorage.setItem(
      'daylight:seen:' + singerId,
      JSON.stringify({ ids: songs.map((s) => s.id), updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota / private mode restrictions.
  }
}

function resolveSingerFromLocation(): ViewerRoute | null {
  const params = new URLSearchParams(location.search);
  const obsLayout = parseObsLayout(params.get('layout'));
  const segments = location.pathname.split('/').filter(Boolean);

  const host = hostSlug(location.hostname);
  if (host !== null) {
    const isObs = segments.length === 1 && segments[0].toLowerCase() === 'obs';
    return {
      slug: host,
      lockedByHost: true,
      obsLayout: isObs ? obsLayout : null,
      intent: isObs ? null : parseViewerIntent(params, location.hash),
    };
  }

  const candidates = [
    segments[0],
    params.get('slug'),
    params.get('singer'),
    location.hash.replace(/^#\/?/, ''),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const slug = canonicalSlug(candidate);
    if (isViewerSlug(slug)) {
      const isObs =
        segments.length === 2 &&
        canonicalSlug(segments[0]) === slug &&
        segments[1].toLowerCase() === 'obs';
      return {
        slug,
        lockedByHost: false,
        obsLayout: isObs ? obsLayout : null,
        intent: isObs ? null : parseViewerIntent(params, location.hash),
      };
    }
  }
  return null;
}

function SingerDirectory({ onOpenSinger }: { onOpenSinger: (slug: string) => void }) {
  useEffect(() => {
    if (location.pathname !== '/' || location.search || location.hash) safeReplaceHistory('/');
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
          {DIRECTORY.map((item) => {
            const slug = singerSlug(item.id);
            return (
              <motion.a
                key={item.id}
                href={`/${slug}`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenSinger(slug);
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
                    <span className="font-mono-num">{item.songCount} 首曲目</span>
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

function useSafeReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, []);
  return reduced;
}

export function App() {
  const [route, setRoute] = useState<ViewerRoute | null>(resolveSingerFromLocation);
  const [intentSeq, setIntentSeq] = useState(0);
  const reducedMotion = useSafeReducedMotion();

  useEffect(() => {
    const onUrlChange = () => {
      const next = resolveSingerFromLocation();
      setRoute(next);
      if (next?.intent) {
        setIntentSeq((n) => n + 1);
      }
    };
    window.addEventListener('popstate', onUrlChange);
    window.addEventListener('hashchange', onUrlChange);
    return () => {
      window.removeEventListener('popstate', onUrlChange);
      window.removeEventListener('hashchange', onUrlChange);
    };
  }, []);

  if (/^\/mallow(?:\/|$)/.test(location.pathname)) {
    return <MallowPage key={location.pathname + location.search} url={new URL(location.href)} />;
  }
  if (!route) {
    return (
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
        <SingerDirectory
          onOpenSinger={(slug) => {
            safePushHistory('/' + slug);
            setRoute({ slug, lockedByHost: false, obsLayout: null, intent: null });
          }}
        />
      </MotionConfig>
    );
  }
  if (route.obsLayout) {
    return (
      <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
        <ObsWidgetPage
          key={route.slug + ':' + route.obsLayout}
          slug={route.slug}
          lockedByHost={route.lockedByHost}
          layout={route.obsLayout}
        />
      </MotionConfig>
    );
  }
  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <Songbook
        key={route.slug}
        slug={route.slug}
        lockedByHost={route.lockedByHost}
        initialIntent={route.intent}
        intentSeq={intentSeq}
        reducedMotion={reducedMotion}
      />
    </MotionConfig>
  );
}

function ObsWidgetPage({
  slug,
  lockedByHost,
  layout,
}: {
  slug: string;
  lockedByHost: boolean;
  layout: ObsLayout;
}) {
  const { singer, volume, version, refresh } = useCatalog(slug, lockedByHost);
  if (!singer) return null;
  return (
    <ObsWidget
      singer={singer}
      volume={volume}
      url={songbookUrl(singer.id, slug)}
      layout={layout}
      standalone
      hostLocked={lockedByHost}
      catalogVersion={version}
      onCatalogMismatch={refresh}
    />
  );
}

const TANGYU_STYLE_ORDER = ['Emo的歌', '甜甜的歌', '古风', '晚安必点', '热门歌单'];

function Songbook({
  slug,
  lockedByHost,
  initialIntent,
  intentSeq,
  reducedMotion,
}: {
  slug: string;
  lockedByHost: boolean;
  initialIntent: ViewerIntent;
  intentSeq: number;
  reducedMotion: boolean;
}) {
  const { singer, volume, ready, isLive } = useCatalog(slug, lockedByHost);
  const [viewMode, setViewMode] = useState<ViewMode>('length');
  const [activeFilter, setActiveFilter] = useState<FilterMode>(null);
  const [activeStyle, setActiveStyle] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [baselineSeenIds, setBaselineSeenIds] = useState<Set<string> | null>(null);
  const [dismissedRecent, setDismissedRecent] = useState(false);
  const seenInitRef = useRef<string>('');
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    kind: 'song' | 'info' | 'manual';
    manualText?: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterInitialKind, setPosterInitialKind] = useState<ExportKind>('tonight');
  const [qrOpen, setQrOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const [wishPrefill, setWishPrefill] = useState('');
  const [randomOpen, setRandomOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [mixDrawerOpen, setMixDrawerOpen] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  const [activeIntent, setActiveIntent] = useState<ActiveViewerIntent | null>(null);
  const handledIntentRef = useRef<string>('');
  const [giftPref, setGiftPref] = useState<'hide' | 'show' | null>(null);
  const [giftMenuOpen, setGiftMenuOpen] = useState(false);
  const [activeChapter, setActiveChapter] = useState('');
  const [tocOpen, setTocOpen] = useState(false);
  const tocContainerRef = useRef<HTMLDivElement | null>(null);

  const mix = useMix(singer?.id ?? '', singer?.songs ?? [], isLive || ready);

  // Capture & validate deep-link intent once singer catalog is ready (never crosses singers)
  useEffect(() => {
    if (!singer || !initialIntent) return;
    const key = `${singer.id}:${intentSeq}:${initialIntent.kind}`;
    if (handledIntentRef.current === key) return;
    handledIntentRef.current = key;

    if (initialIntent.kind === 'poster') {
      setPosterInitialKind(initialIntent.exportKind ?? 'pages');
      setPosterOpen(true);
      const path = lockedByHost ? '/' : '/' + slug;
      if (location.hash) safeReplaceHistory(path + location.search);
      return;
    }
    if (initialIntent.singerId === singer.id) {
      setActiveIntent(initialIntent);
    }
  }, [singer, initialIntent, intentSeq, lockedByHost, slug]);

  // Close WishModal cleanly if remote singer config disables wishes while open (keeps Hero media unblocked)
  useEffect(() => {
    if (singer && !singer.wishEnabled && wishOpen) {
      setWishOpen(false);
    }
  }, [singer, wishOpen]);

  // Close TOC dropdown on outside pointerdown or Escape
  useEffect(() => {
    if (!tocOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (tocContainerRef.current && !tocContainerRef.current.contains(e.target as Node)) {
        setTocOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTocOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [tocOpen]);

  // Refs for zero-re-render DOM FX (shared glass-key glider, needle progress bar, flip-side anchor)
  const gridRef = useRef<HTMLDivElement | null>(null);
  const gliderRef = useRef<HTMLDivElement | null>(null);
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const progressTrackRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const progressPearlRef = useRef<HTMLSpanElement | null>(null);
  const gliderStateRef = useRef<{
    row: HTMLElement | null;
    x: number;
    y: number;
    w: number;
    h: number;
    visible: boolean;
    raf: number;
    dwellTimer: number;
  }>({ row: null, x: 0, y: 0, w: 0, h: 0, visible: false, raf: 0, dwellTimer: 0 });
  const flipAnchorRef = useRef<{ id: string; top: number } | null>(null);
  const anchorTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!singer) return;
    setGiftMenuOpen(false);
    setTocOpen(false);
    setLastCopiedId(null);
    setActiveStyle(null);
    const key = `daylight:gift-icons:${singer.id}`;
    const readPref = () => {
      try {
        const saved = window.localStorage.getItem(key);
        setGiftPref(saved === 'hide' || saved === 'show' ? saved : null);
      } catch {
        setGiftPref(null);
      }
    };
    readPref();
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) readPref();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [singer?.id]);

  const hideGlider = useCallback(() => {
    const st = gliderStateRef.current;
    st.row = null;
    st.visible = false;
    window.clearTimeout(st.dwellTimer);
    if (st.raf) {
      window.cancelAnimationFrame(st.raf);
      st.raf = 0;
    }
    const el = gliderRef.current;
    if (el) {
      el.style.opacity = '0';
      el.removeAttribute('data-dwell');
    }
  }, []);

  const handleGridPointerOver = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch') return;
      const el = e.target as HTMLElement | null;
      const directRow = el?.closest<HTMLElement>('[data-song-id]');
      const siblingRow =
        !directRow && el?.closest('.mix-row')
          ? el.closest<HTMLElement>('.mix-row')?.querySelector<HTMLElement>('[data-song-id]') ?? null
          : null;
      const target = directRow ?? siblingRow;
      const st = gliderStateRef.current;
      if (!target || !gridRef.current?.contains(target)) {
        if (st.visible) hideGlider();
        return;
      }
      if (target === st.row && st.visible) return;
      st.row = target;
      window.clearTimeout(st.dwellTimer);
      const glider = gliderRef.current;
      if (!glider) return;
      glider.removeAttribute('data-dwell');

      if (st.raf) window.cancelAnimationFrame(st.raf);
      st.raf = window.requestAnimationFrame(() => {
        st.raf = 0;
        const row = st.row;
        const g = gliderRef.current;
        const grid = gridRef.current;
        if (!row || !g || !grid) return;
        const rowRect = row.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        const x = rowRect.left - gridRect.left;
        const y = rowRect.top - gridRect.top;
        const w = rowRect.width;
        const h = rowRect.height;
        const dx = Math.abs(x - st.x);
        const dy = Math.abs(y - st.y);
        // Snap cleanly across columns or long jumps so glider never drags across unrelated titles.
        const snap = reducedMotion || !st.visible || dx > 12 || dy > 180;
        g.style.transition = snap
          ? 'opacity 95ms ease-out'
          : 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1), opacity 100ms ease-out';
        if (Math.abs(w - st.w) > 0.5) {
          g.style.width = `${w}px`;
          st.w = w;
        }
        if (Math.abs(h - st.h) > 0.5) {
          g.style.height = `${h}px`;
          st.h = h;
        }
        g.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        g.style.opacity = '1';
        const isLastCopied = row.getAttribute('data-last-copied') === 'true';
        g.setAttribute('data-hide-wave', isLastCopied ? 'true' : 'false');
        st.x = x;
        st.y = y;
        st.visible = true;

        if (!reducedMotion && !isLastCopied) {
          st.dwellTimer = window.setTimeout(() => {
            if (st.row === row && gliderRef.current) {
              gliderRef.current.setAttribute('data-dwell', 'true');
            }
          }, 140);
        }
      });
    },
    [reducedMotion, hideGlider]
  );

  useEffect(
    () => () => {
      window.clearTimeout(anchorTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      hideGlider();
    },
    [hideGlider]
  );

  const defaultHideGiftIcons = Boolean(singer?.hideGiftIconsByDefault);
  const hideGiftIcons = giftPref ? giftPref === 'hide' : defaultHideGiftIcons;
  const toggleGiftIcons = () => {
    if (!singer) return;
    const next: 'hide' | 'show' = hideGiftIcons ? 'show' : 'hide';
    setGiftPref(next);
    setGiftMenuOpen(false);
    try {
      window.localStorage.setItem(`daylight:gift-icons:${singer.id}`, next);
    } catch {
      // ignore storage failure
    }
  };
  const resetGiftIconsPref = () => {
    if (!singer) return;
    setGiftPref(null);
    setGiftMenuOpen(false);
    try {
      window.localStorage.removeItem(`daylight:gift-icons:${singer.id}`);
    } catch {
      // ignore storage failure
    }
  };

  // Track songs added since the visitor's previous visit (never triggers on first visit).
  useEffect(() => {
    if (!singer || !singer.songs.length) return;
    if (seenInitRef.current !== singer.id) {
      seenInitRef.current = singer.id;
      const previous = readSeenSongIds(singer.id);
      if (previous) {
        setBaselineSeenIds(previous);
        setDismissedRecent(false);
      } else {
        setBaselineSeenIds(null);
        writeSeenSongIds(singer.id, singer.songs);
      }
    }
    const persist = () => writeSeenSongIds(singer.id, singer.songs);
    window.addEventListener('pagehide', persist);
    return () => window.removeEventListener('pagehide', persist);
  }, [singer]);

  useEffect(() => {
    if (!singer) return;
    const root = document.documentElement;
    root.style.setProperty('--bg-page', singer.theme.bgPage);
    root.style.setProperty('--accent', singer.theme.accent);
    document.title = `${singer.name} · 专属歌单`;

    // Preserve active deep-link (?trio= / #mix=) so reload or "Open in Browser" keeps the banner.
    const keepDeepLink =
      activeIntent !== null ||
      (initialIntent !== null &&
        initialIntent.kind !== 'poster' &&
        initialIntent.singerId === singer.id);
    if (!keepDeepLink) {
      const path = lockedByHost ? '/' : '/' + slug;
      if (location.pathname !== path || location.search || location.hash) {
        safeReplaceHistory(path);
      }
    }
  }, [singer, lockedByHost, slug, intentSeq, activeIntent, initialIntent]);

  const dismissActiveIntent = useCallback(() => {
    setActiveIntent(null);
    const path = lockedByHost ? '/' : '/' + slug;
    if (location.pathname !== path || location.search || location.hash) {
      safeReplaceHistory(path);
    }
  }, [lockedByHost, slug]);

  useEffect(() => {
    let raf = 0;
    const syncScroll = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolledPastHero(y > 260);
      hideGlider();
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(1, y / maxScroll));
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${pct})`;
      }
      if (progressPearlRef.current) {
        const trackW = progressTrackRef.current?.clientWidth ?? 0;
        if (trackW > 12) {
          const travel = Math.max(0, trackW - 10);
          progressPearlRef.current.style.transform = `translate3d(${(5 + pct * travel).toFixed(1)}px, -50%, 0)`;
          progressPearlRef.current.style.left = '0px';
        } else {
          progressPearlRef.current.style.left = `${(pct * 100).toFixed(2)}%`;
        }
        progressPearlRef.current.style.opacity = pct > 0.015 ? '1' : '0';
      }
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(syncScroll);
    };
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [hideGlider, viewMode, activeFilter, activeStyle, deferredQuery]);

  const showToast = useCallback(
    (message: string, kind: 'song' | 'info' | 'manual' = 'info', manualText?: string) => {
      setToast({ message, kind, manualText });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (kind !== 'manual') {
        toastTimerRef.current = window.setTimeout(() => {
          toastTimerRef.current = null;
          setToast(null);
        }, kind === 'song' ? 2500 : 2200);
      }
    },
    []
  );

  const spawnClickFX = useCallback(
    (btn: HTMLButtonElement, clientX: number, clientY: number, accent: string, accentSoft: string, isPaw: boolean) => {
      if (reducedMotion || typeof btn.animate !== 'function') return;
      const rect = btn.getBoundingClientRect();
      const x = clientX ? clientX - rect.left : rect.width * 0.35;
      const y = clientY ? clientY - rect.top : rect.height * 0.5;

      // Remove any previous in-flight ripple on the same row to prevent accumulation on rapid clicks.
      btn.querySelectorAll('[data-click-ripple="true"]').forEach((node) => node.remove());

      // 1. Single delicate watercolor ripple ring (250ms)
      const ripple = document.createElement('span');
      ripple.setAttribute('aria-hidden', 'true');
      ripple.setAttribute('data-click-ripple', 'true');
      const size = Math.max(rect.width, 120) * 1.1;
      ripple.style.cssText = `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;border-radius:999px;pointer-events:none;z-index:2;background:radial-gradient(circle, ${accentSoft} 0%, transparent 72%);`;
      btn.appendChild(ripple);
      const rAnim = ripple.animate(
        [
          { transform: 'scale(0.12)', opacity: 0.76 },
          { transform: 'scale(1.12)', opacity: 0 },
        ],
        { duration: 250, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
      );
      const cleanupRipple = () => ripple.remove();
      rAnim.onfinish = cleanupRipple;
      rAnim.oncancel = cleanupRipple;

      // 2. For Tangyu (paw), the unique row-head paw stamp is the single authored mark — omit redundant flying second paw.
      if (isPaw) return;

      const grid = gridRef.current;
      if (!grid) return;
      const gRect = grid.getBoundingClientRect();
      const motif = document.createElement('span');
      motif.setAttribute('aria-hidden', 'true');
      motif.style.cssText = `position:absolute;left:${rect.left - gRect.left + 10}px;top:${rect.top - gRect.top + 6}px;pointer-events:none;z-index:25;color:${accent};font-size:13px;line-height:1;`;
      motif.textContent = '♪';
      grid.appendChild(motif);
      const mAnim = motif.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(0.75)', opacity: 0.9 },
          { transform: 'translate3d(4px, -22px, 0) scale(1.08)', opacity: 0 },
        ],
        { duration: 480, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
      );
      const cleanupMotif = () => motif.remove();
      mAnim.onfinish = cleanupMotif;
      mAnim.oncancel = cleanupMotif;
    },
    [reducedMotion]
  );

  const handleCopySong = useCallback(
    async (song: SongItem, event: React.MouseEvent<HTMLButtonElement>) => {
      if (!singer) return;
      const btn = event.currentTarget;
      const { clientX, clientY } = event;
      const command = formatSongCommand(singer.copyPrefix, song);
      const ok = await copyToClipboard(command);
      if (ok) {
        setLastCopiedId(song.id);
        if (gliderStateRef.current.row === btn && gliderRef.current) {
          gliderRef.current.setAttribute('data-hide-wave', 'true');
          gliderRef.current.removeAttribute('data-dwell');
        }
        showToast(`已复制「${command}」`, 'song');
        spawnClickFX(
          btn,
          clientX,
          clientY,
          singer.theme.accent,
          singer.theme.accentSoft,
          getSignatureMark(singer.id) === 'paw'
        );
      } else {
        showToast('自动复制受限，请点选下方指令手动复制', 'manual', command);
      }
    },
    [singer, showToast, spawnClickFX]
  );

  const handleCopyShareLink = async () => {
    if (!singer) return;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.pathname = lockedByHost ? '/' : '/' + slug;
    const ok = await copyToClipboard(url.toString());
    showToast(ok ? `已复制「${singer.name}」的专属歌单链接！` : '复制失败，请从地址栏复制链接');
  };

  const orderedSongs = useMemo(() => {
    if (!singer) return [];
    const featured: SongItem[] = [];
    const rest: SongItem[] = [];
    for (const song of singer.songs) (song.isFeatured ? featured : rest).push(song);
    return featured.length ? [...featured, ...rest] : singer.songs;
  }, [singer]);

  const featuredCount = useMemo(
    () => orderedSongs.filter((s) => s.isFeatured).length,
    [orderedSongs]
  );

  const newSongCount = useMemo(
    () => orderedSongs.filter((s) => s.isNew).length,
    [orderedSongs]
  );

  const recentAddedIds = useMemo(() => {
    if (!singer || !baselineSeenIds || dismissedRecent) return new Set<string>();
    const added = new Set<string>();
    for (const song of orderedSongs) {
      if (!baselineSeenIds.has(song.id)) added.add(song.id);
    }
    return added;
  }, [singer, orderedSongs, baselineSeenIds, dismissedRecent]);

  const dismissRecentBanner = useCallback(() => {
    if (singer) writeSeenSongIds(singer.id, singer.songs);
    setDismissedRecent(true);
    setActiveFilter((prev) => (prev === 'recent' ? null : prev));
  }, [singer]);

  const hasFreeSongs = useMemo(() => orderedSongs.some((song) => matchesPrice(song, 'free')), [orderedSongs]);
  const activeSingerBadges = useMemo(() => songBadges(orderedSongs), [orderedSongs]);
  const universalGiftSignature = useMemo(() => getUniversalGiftSignature(orderedSongs), [orderedSongs]);
  const presentation = singer ? SINGER_PRESENTATION[singer.id] : undefined;

  const pinyinIndex = useMemo(() => {
    if (!orderedSongs.length) return null;
    const map = new Map<string, { title: PinyinSlots; artist: PinyinSlots; combined: PinyinSlots }>();
    for (const song of orderedSongs) {
      const title = toPinyinSlots(song.title);
      const artist = song.artist ? toPinyinSlots(song.artist) : [];
      const combined = artist.length ? [...title, ...artist] : title;
      map.set(song.id, { title, artist, combined });
    }
    return map;
  }, [orderedSongs]);

  const baseFilteredSongs = useMemo(() => {
    if (!singer) return [];
    const q = deferredQuery.trim().toLowerCase();
    const compactQ = q.replace(/\s+/g, '');
    const tryPinyin = Boolean(compactQ) && isAsciiInitialsQuery(compactQ) && Boolean(pinyinIndex);
    return orderedSongs.filter((song) => {
      if (activeFilter) {
        if (activeFilter === 'new' && !song.isNew) return false;
        if (activeFilter === 'featured' && !song.isFeatured) return false;
        if (activeFilter === 'recent' && !recentAddedIds.has(song.id)) return false;
        if (
          activeFilter !== 'new' &&
          activeFilter !== 'featured' &&
          activeFilter !== 'recent' &&
          !matchesPrice(song, activeFilter)
        ) {
          return false;
        }
      }
      if (!q) return true;
      if (
        song.title.toLowerCase().includes(q) ||
        (song.artist && song.artist.toLowerCase().includes(q)) ||
        song.style.toLowerCase().includes(q)
      ) {
        return true;
      }
      if (tryPinyin && pinyinIndex) {
        const entry = pinyinIndex.get(song.id);
        if (
          entry &&
          (matchesPinyinSlots(entry.title, compactQ) ||
            matchesPinyinSlots(entry.artist, compactQ) ||
            matchesPinyinSlots(entry.combined, compactQ))
        ) {
          return true;
        }
      }
      return false;
    });
  }, [singer, orderedSongs, activeFilter, deferredQuery, pinyinIndex, recentAddedIds]);

  const isTangyu = singer?.id === 'tangyu';

  const tangyuStylePills = useMemo(() => {
    if (!isTangyu || !singer) return [];
    const counts = new Map<string, number>();
    for (const song of baseFilteredSongs) {
      counts.set(song.style, (counts.get(song.style) ?? 0) + 1);
    }
    const allNames = new Set<string>();
    for (const song of orderedSongs) allNames.add(song.style);
    const orderedNames = [
      ...TANGYU_STYLE_ORDER.filter((name) => allNames.has(name)),
      ...Array.from(allNames).filter((name) => !TANGYU_STYLE_ORDER.includes(name)),
    ];
    return orderedNames.map((name) => ({
      name,
      count: counts.get(name) ?? 0,
      color: getStyleDotColor(name, singer.theme.accent),
    }));
  }, [isTangyu, singer, baseFilteredSongs, orderedSongs]);

  const filteredSongs = useMemo(() => {
    if (!activeStyle || viewMode === 'style') return baseFilteredSongs;
    return baseFilteredSongs.filter((song) => song.style === activeStyle);
  }, [baseFilteredSongs, activeStyle, viewMode]);

  const styleGroups = useMemo(() => {
    const groups = new Map<string, SongItem[]>();
    for (const song of filteredSongs) {
      const list = groups.get(song.style) || [];
      list.push(song);
      groups.set(song.style, list);
    }
    const accent = singer?.theme.accent || '#627FCE';
    const entries = Array.from(groups.entries());
    if (isTangyu) {
      entries.sort(([a], [b]) => {
        const ia = TANGYU_STYLE_ORDER.indexOf(a);
        const ib = TANGYU_STYLE_ORDER.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return 0;
      });
    }
    return entries.map(([name, songs]) => ({
      name,
      songs,
      count: songs.length,
      color: getStyleDotColor(name, accent),
    }));
  }, [filteredSongs, singer?.theme.accent, isTangyu]);

  const flatGridItems = useMemo(() => {
    if (viewMode === 'length') {
      return filteredSongs.map((song) => ({ kind: 'song' as const, song }));
    }
    const items: Array<
      | { kind: 'heading'; name: string; count: number; color: string; first: boolean }
      | { kind: 'song'; song: SongItem }
    > = [];
    styleGroups.forEach((group, idx) => {
      items.push({ kind: 'heading', name: group.name, count: group.count, color: group.color, first: idx === 0 });
      for (const song of group.songs) items.push({ kind: 'song', song });
    });
    return items;
  }, [filteredSongs, viewMode, styleGroups]);

  // Track active visible style chapter via lightweight IntersectionObserver on headings only
  useEffect(() => {
    if (viewMode !== 'style' || !styleGroups.length) {
      setActiveChapter('');
      setTocOpen(false);
      return;
    }
    setActiveChapter((prev) => (styleGroups.some((g) => g.name === prev) ? prev : styleGroups[0].name));
    if (typeof IntersectionObserver === 'undefined') return;
    const headings = Array.from(document.querySelectorAll<HTMLElement>('[data-chapter-heading]'));
    if (!headings.length) return;
    const stickyH = stickyBarRef.current?.offsetHeight ?? 56;
    const visibleMap = new Map<Element, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visibleMap.set(e.target, e.boundingClientRect.top);
          else visibleMap.delete(e.target);
        }
        if (visibleMap.size > 0) {
          let bestEl: Element | null = null;
          let bestTop = Infinity;
          for (const [node, top] of visibleMap.entries()) {
            if (top < bestTop) {
              bestTop = top;
              bestEl = node;
            }
          }
          const name = bestEl?.getAttribute('data-chapter-heading');
          if (name) setActiveChapter(name);
        }
      },
      { rootMargin: `-${stickyH + 8}px 0px -65% 0px`, threshold: 0 }
    );
    headings.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [viewMode, styleGroups]);

  // Reset glass-key glider whenever filter / query / view changes
  useEffect(() => {
    hideGlider();
  }, [viewMode, activeFilter, activeStyle, deferredQuery, hideGlider]);

  // 「唱片翻面」: anchor a visible song before flipping between length <-> style views
  const handleSwitchViewMode = useCallback(
    (nextMode: ViewMode) => {
      if (nextMode === viewMode) return;
      hideGlider();
      setTocOpen(false);
      const grid = gridRef.current;
      if (grid && window.scrollY > 180) {
        const stickyH = stickyBarRef.current?.offsetHeight ?? 52;
        const rows = Array.from(grid.querySelectorAll<HTMLElement>('[data-song-id]'));
        let anchor: HTMLElement | null = null;
        if (lastCopiedId) {
          const copiedEl = rows.find((el) => el.getAttribute('data-song-id') === lastCopiedId);
          if (copiedEl) {
            const r = copiedEl.getBoundingClientRect();
            if (r.top >= stickyH && r.bottom <= window.innerHeight) anchor = copiedEl;
          }
        }
        if (!anchor) {
          anchor =
            rows.find((el) => {
              const r = el.getBoundingClientRect();
              return r.top >= stickyH + 8 && r.top <= window.innerHeight * 0.65;
            }) ?? null;
        }
        if (anchor) {
          const id = anchor.getAttribute('data-song-id');
          if (id) flipAnchorRef.current = { id, top: anchor.getBoundingClientRect().top };
        }
      }
      setViewMode(nextMode);
    },
    [viewMode, lastCopiedId, hideGlider]
  );

  useLayoutEffect(() => {
    const saved = flipAnchorRef.current;
    if (!saved) return;
    flipAnchorRef.current = null;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-song-id="${CSS.escape ? CSS.escape(saved.id) : saved.id}"]`);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const delta = rect.top - saved.top;
    if (Math.abs(delta) > 2) {
      window.scrollBy(0, delta);
    }
    if (!reducedMotion) {
      el.setAttribute('data-anchored', 'true');
      window.clearTimeout(anchorTimerRef.current);
      anchorTimerRef.current = window.setTimeout(() => {
        el.removeAttribute('data-anchored');
      }, 420);
    }
  }, [viewMode, reducedMotion]);

  const scrollToChapter = useCallback((name: string) => {
    setTocOpen(false);
    setActiveChapter(name);
    const headings = document.querySelectorAll<HTMLElement>('[data-chapter-heading]');
    let el: HTMLElement | null = null;
    for (const node of headings) {
      if (node.getAttribute('data-chapter-heading') === name) {
        el = node;
        break;
      }
    }
    if (!el) return;
    const stickyH = stickyBarRef.current?.offsetHeight ?? 56;
    const targetTop = Math.max(0, window.scrollY + el.getBoundingClientRect().top - stickyH - 14);
    window.scrollTo({ top: targetTop, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [reducedMotion]);

  const toggleMix = mix.toggle;
  const addManyMix = mix.addMany;

  const handleToggleMix = useCallback(
    (song: SongItem) => {
      const action = toggleMix(song.id);
      if (action === 'added') {
        showToast(`已将《${song.title}》收入待点夹`);
      } else if (action === 'removed') {
        showToast(`已从待点夹移出《${song.title}》`);
      } else {
        showToast('待点夹最多收藏 12 首，可先打开清理后再添加');
      }
    },
    [toggleMix, showToast]
  );

  const handleImportToMix = useCallback(
    (songIds: readonly string[], adoptNote?: string) => {
      const res = addManyMix(songIds, adoptNote);
      const { added, overflow, skippedExisting } = res;
      if (added > 0 && overflow > 0) {
        showToast(`已导入 ${added} 首到待点夹，达到 12 首上限，另有 ${overflow} 首未导入`);
      } else if (added > 0) {
        showToast(`已导入 ${added} 首到待点夹`);
      } else if (overflow > 0) {
        showToast(`待点夹已满 12 首，另有 ${overflow} 首未能导入`);
      } else if (skippedExisting > 0) {
        showToast('这些曲目已在你的待点夹中');
      }
      return res;
    },
    [addManyMix, showToast]
  );

  const highlightedIntentIds = useMemo(() => {
    if (!activeIntent) return new Set<string>();
    return new Set(activeIntent.ids);
  }, [activeIntent]);

  const handleRandomPick = () => {
    if (filteredSongs.length === 0 || !singer) {
      showToast('当前筛选下没有可抽取的曲目');
      return;
    }
    setRandomOpen(true);
  };

  if (!singer) {
    return (
      <main role="status" className="grid min-h-screen place-items-center text-sm text-[var(--text-secondary)]">
        {ready ? '暂时无法打开这份歌单' : '正在加载歌单…'}
      </main>
    );
  }

  // Leave room for the badge in every cell of a fully tiered songbook.
  const songGrid = hasFreeSongs
    ? isTangyu
      ? 'grid grid-cols-2 gap-x-2.5 gap-y-0.5 sm:grid-cols-3 sm:gap-x-3.5 lg:grid-cols-4 xl:grid-cols-5'
      : 'grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5'
    : 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-x-3 gap-y-0.5 sm:gap-x-4';

  const brandAccent = `var(--ty-rose, ${singer.theme.accent})`;
  const dockActive = mix.count > 0 || picking;

  return (
    <div
      data-singer-theme={singer.id}
      data-picking={picking ? 'true' : undefined}
      className="relative min-h-screen w-full overflow-x-clip transition-colors duration-[650ms]"
    >
      {/* ================= ZERO-BLUR GPU-FRIENDLY AMBIENT WATERCOLOR WASH ================= */}
      <div
        aria-hidden="true"
        className="sea-paper pointer-events-none fixed inset-0 z-0"
        style={
          isTangyu
            ? undefined
            : {
                background: `
                  radial-gradient(circle at 6% 48%, ${singer.theme.causticColors[0]}48 0%, transparent 42%),
                  radial-gradient(circle at 94% 62%, ${singer.theme.causticColors[2]}48 0%, transparent 44%),
                  radial-gradient(circle at 46% 98%, ${singer.theme.causticColors[1]}42 0%, transparent 46%)
                `,
              }
        }
      />

      {/* ================= UNIFIED DAYLIGHT RECORD STAGE (DEDICATED SINGER) ================= */}
      <DaylightVinylHero
        singer={singer}
        presentation={presentation}
        reducedMotion={reducedMotion}
        pauseMedia={qrOpen || posterOpen || randomOpen || wishOpen || mixDrawerOpen || matchOpen}
        topBar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] tracking-[0.2em] text-[var(--text-secondary)] uppercase select-none">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full transition-colors duration-700"
                style={{ backgroundColor: brandAccent }}
              />
              <span className="font-editorial">{singer.englishTag}</span>
            </div>

            <button
              type="button"
              onClick={handleCopyShareLink}
              title="复制当前歌手的专属直达链接"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/75 px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] ring-1 ring-white/80 backdrop-blur-xs transition-colors hover:bg-white hover:text-[var(--text-primary)]"
            >
              <Link2 className="h-3 w-3" />
              <span>分享链接</span>
            </button>
          </div>
        }
      />

      {/* ================= COMPACT 48PX TRULY-STICKY COMMAND BAR + NEEDLE PROGRESS ================= */}
      <div
        ref={stickyBarRef}
        className="sea-toolbar sticky top-0 z-20 border-b border-[var(--hairline)] bg-[var(--bg-page)]/96 transition-colors duration-300"
      >
        <div className="mx-auto flex min-h-[48px] max-w-[1160px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-5">
            {scrolledPastHero && (
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
                className="inline-flex cursor-pointer items-center gap-2 pr-0.5 transition-opacity duration-150 hover:opacity-80 active:scale-95 sm:pr-1"
                title="回到顶部"
                aria-label="回到顶部"
              >
                <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full ring-2 ring-white shadow-xs">
                  {singer.avatar ? (
                    <img src={singer.avatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span
                      className="flex h-full w-full items-center justify-center text-[10px] font-medium text-white"
                      style={{ backgroundColor: brandAccent }}
                    >
                      {singer.avatarFallbackText}
                    </span>
                  )}
                </span>
                <span className="font-display-serif hidden text-[13.5px] font-medium whitespace-nowrap text-[var(--text-primary)] sm:inline">
                  {singer.name}
                </span>
                <span className="hidden h-3 w-[1px] bg-[var(--hairline-strong)] sm:inline-block" />
              </button>
            )}

            {[
              { id: 'length' as ViewMode, label: '全部歌单' },
              { id: 'style' as ViewMode, label: '按风格分类' },
            ].map((tab) => {
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchViewMode(tab.id)}
                  className="relative cursor-pointer py-1 text-[13.5px] tracking-wide whitespace-nowrap transition-colors duration-150 sm:text-[14px]"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {tab.label}
                  {active && (
                    <motion.span
                      layoutId="view-mode-underline"
                      className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full"
                      style={{ backgroundColor: brandAccent }}
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    />
                  )}
                </button>
              );
            })}

            {/* Living Chapter Pill + Lightweight TOC Dropdown (in style mode) */}
            {viewMode === 'style' && styleGroups.length > 1 && (
              <div ref={tocContainerRef} className="relative">
                <button
                  type="button"
                  aria-expanded={tocOpen}
                  aria-label="切换风格章节目录"
                  onClick={() => setTocOpen((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/88 px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] shadow-[0_1px_6px_rgba(35,40,52,0.05)] ring-1 ring-black/[0.06] transition-colors hover:bg-white active:scale-[0.97]"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        styleGroups.find((g) => g.name === activeChapter)?.color || singer.theme.accent,
                    }}
                  />
                  <span className="max-w-[84px] truncate sm:max-w-[140px]">
                    {activeChapter || styleGroups[0].name}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 text-[var(--text-secondary)] transition-transform duration-150 ${
                      tocOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {tocOpen && (
                  <div
                    role="menu"
                    className="check-pop absolute top-full right-0 z-30 mt-2 w-52 max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-white/95 bg-white/96 p-1.5 shadow-[0_14px_36px_rgba(35,40,52,0.12)] backdrop-blur-md sm:right-auto sm:left-0"
                  >
                    {styleGroups.map((group) => {
                      const isCur = group.name === activeChapter;
                      return (
                        <button
                          key={group.name}
                          type="button"
                          role="menuitem"
                          onClick={() => scrollToChapter(group.name)}
                          className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-black/[0.04]"
                          style={{
                            backgroundColor: isCur ? singer.theme.accentSoft : undefined,
                            color: isCur ? brandAccent : 'var(--text-primary)',
                            fontWeight: isCur ? 600 : 400,
                          }}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: group.color }}
                            />
                            <span className="truncate">{group.name}</span>
                          </span>
                          <span className="font-mono-num text-[11px] opacity-65">{group.count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-1.5 lg:w-auto lg:flex-nowrap lg:gap-3.5">
            <label className="sea-search relative flex min-h-[36px] min-w-[130px] flex-1 items-center rounded-full bg-black/[0.04] px-3 py-1 transition-colors duration-150 focus-within:bg-white focus-within:ring-1 focus-within:ring-[var(--accent)]/40 sm:w-52 sm:flex-initial">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜歌 / 首字母"
                aria-label="搜歌名、歌手、首字母或风格"
                className="min-w-0 w-full bg-transparent pr-14 pl-2 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none sm:text-[13px]"
              />
              {searchQuery.trim() && (
                <span
                  aria-live="polite"
                  className="font-mono-num pointer-events-none absolute right-7 rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold"
                  style={{ backgroundColor: singer.theme.accentSoft, color: brandAccent }}
                >
                  {filteredSongs.length}
                </span>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清空搜索"
                  className="absolute right-2.5 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>

            <div className="sea-tool-group flex flex-wrap items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="歌单碰一碰"
                onClick={() => setMatchOpen(true)}
                className="sea-tool-btn inline-flex min-h-[34px] min-w-[34px] shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2 text-[12.5px] whitespace-nowrap text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--accent)] active:scale-[0.97] sm:text-[13px]"
                title="粘贴你的歌单，看看和主播有多少共同曲目"
              >
                <Disc3 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">歌单碰一碰</span>
              </button>

              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="随机一首"
                disabled={filteredSongs.length === 0}
                onClick={handleRandomPick}
                className="sea-tool-btn inline-flex min-h-[34px] min-w-[34px] shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2 text-[12.5px] whitespace-nowrap text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--accent)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:text-[13px]"
              >
                <Shuffle className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">随机一首</span>
              </button>

              <button
                type="button"
                aria-label="提取长图"
                onClick={() => {
                  setPosterInitialKind('tonight');
                  setPosterOpen(true);
                }}
                className="sea-tool-btn inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 px-2 text-[12px] font-medium whitespace-nowrap transition-opacity duration-150 hover:opacity-80 active:scale-[0.97] sm:gap-1.5 sm:text-[13px]"
                style={{ color: brandAccent }}
              >
                <ImageDown className="h-3.5 w-3.5 shrink-0" />
                <span>提取长图</span>
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="专属二维码"
                onClick={() => setQrOpen(true)}
                className="sea-tool-btn inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 px-2 text-[12px] font-medium whitespace-nowrap transition-opacity duration-150 hover:opacity-80 active:scale-[0.97] sm:gap-1.5 sm:text-[13px]"
                style={{ color: brandAccent }}
              >
                <QrCode className="h-3.5 w-3.5 shrink-0" />
                <span>专属二维码</span>
              </button>
              {singer.wishEnabled && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label="许愿笺"
                  onClick={() => {
                    setWishPrefill('');
                    setWishOpen(true);
                  }}
                  className="sea-tool-btn inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 px-2 text-[12.5px] font-medium whitespace-nowrap transition-opacity duration-150 hover:opacity-80 active:scale-[0.97] sm:text-[13px]"
                  style={{ color: brandAccent }}
                >
                  <Feather className="h-3.5 w-3.5 shrink-0" />
                  <span>许愿笺</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 1.5px Needle Progress Track along bottom rim of sticky bar */}
        <div
          ref={progressTrackRef}
          aria-hidden="true"
          className="pointer-events-none relative h-[2px] w-full overflow-visible bg-black/[0.03]"
        >
          {viewMode === 'style' && styleGroups.length > 1 && filteredSongs.length > 0 ? (
            <div className="flex h-full w-full opacity-35">
              {styleGroups.map((g) => (
                <span
                  key={g.name}
                  style={{
                    width: `${(g.count / filteredSongs.length) * 100}%`,
                    backgroundColor: g.color,
                  }}
                />
              ))}
            </div>
          ) : null}
          <div
            ref={progressBarRef}
            className="sea-needle absolute inset-0 origin-left will-change-transform"
            style={{
              transform: 'scaleX(0)',
              background: `linear-gradient(90deg, ${singer.theme.accent}70 0%, ${singer.theme.accent} 100%)`,
            }}
          />
          <span
            ref={progressPearlRef}
            className="sea-pearl absolute top-1/2 h-[6px] w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0 transition-opacity duration-200 will-change-transform"
            style={{
              left: '0%',
              backgroundColor: '#FFFFFF',
              boxShadow: `0 0 0 1.5px ${singer.theme.accent}, 0 0 8px ${singer.theme.accent}`,
            }}
          />
        </div>
      </div>

      {/* ================= TACTILE FILTERS ================= */}
      <section className="relative z-10 mx-auto max-w-[1160px] px-5 pt-2 sm:px-8">
        {activeIntent && (
          <MixBanner
            singer={singer}
            intent={activeIntent}
            mixIdSet={mix.idSet}
            onCopySong={handleCopySong}
            onImportMix={(songs, note) => handleImportToMix(songs.map((s) => s.id), note)}
            onToggleMix={handleToggleMix}
            onDismiss={dismissActiveIntent}
          />
        )}

        {recentAddedIds.size > 0 && (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-[12.5px]"
            style={{
              background: singer.theme.noticeGradient,
              border: `1px solid ${singer.theme.noticeBorder}`,
            }}
          >
            <div className="flex items-center gap-2 text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: singer.theme.accent }} />
              <span>
                上次翻开这本歌册之后，又添了{' '}
                <strong className="font-mono-num font-semibold" style={{ color: singer.theme.accent }}>
                  {recentAddedIds.size}
                </strong>{' '}
                首新曲
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveFilter(activeFilter === 'recent' ? null : 'recent')}
                className="cursor-pointer rounded-full bg-white/90 px-2.5 py-0.5 text-[11.5px] font-medium transition-colors duration-150 hover:bg-white active:scale-[0.97]"
                style={{ color: singer.theme.accent }}
              >
                {activeFilter === 'recent' ? '查看全部' : '看看新曲'}
              </button>
              <button
                type="button"
                onClick={dismissRecentBanner}
                className="cursor-pointer text-[11.5px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                知道了
              </button>
            </div>
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 py-0.5 sm:gap-2">
          {isTangyu && tangyuStylePills.length > 1 && (
            <>
              <button
                type="button"
                aria-pressed={viewMode === 'length' && activeStyle === null}
                onClick={() => {
                  setActiveStyle(null);
                  if (viewMode === 'style') {
                    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
                  }
                }}
                className="sea-style-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium active:scale-[0.97]"
              >
                <span>全部</span>
                <span className="font-mono-num text-[11px] opacity-75">{baseFilteredSongs.length}</span>
              </button>
              {tangyuStylePills.map((pill) => {
                const selected =
                  viewMode === 'length' ? activeStyle === pill.name : activeChapter === pill.name;
                return (
                  <button
                    key={pill.name}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (viewMode === 'style') {
                        scrollToChapter(pill.name);
                      } else {
                        setActiveStyle((prev) => (prev === pill.name ? null : pill.name));
                      }
                    }}
                    className="sea-style-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium active:scale-[0.97]"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: pill.color }}
                    />
                    <span>{pill.name}</span>
                    <span className="font-mono-num text-[11px] opacity-70">{pill.count}</span>
                  </button>
                );
              })}
            </>
          )}

          {featuredCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter(activeFilter === 'featured' ? null : 'featured')}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-opacity duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
              style={{
                backgroundColor: activeFilter === 'featured' ? '#B4690E' : '#FFF6E5',
                color: activeFilter === 'featured' ? '#FFFFFF' : '#B4690E',
                boxShadow:
                  activeFilter === 'featured' ? 'none' : 'inset 0 0 0 1px rgba(233,185,73,0.4)',
                opacity: activeFilter && activeFilter !== 'featured' ? 0.45 : 1,
              }}
            >
              <Star className="h-3 w-3 fill-current" />
              <span>代表作</span>
              <span className="font-mono-num text-[10.5px] opacity-80">{featuredCount}</span>
            </button>
          )}

          {recentAddedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter(activeFilter === 'recent' ? null : 'recent')}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-opacity duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
              style={{
                backgroundColor: activeFilter === 'recent' ? singer.theme.accent : 'rgba(255,255,255,0.88)',
                color: activeFilter === 'recent' ? '#FFFFFF' : singer.theme.accent,
                boxShadow:
                  activeFilter === 'recent' ? 'none' : `inset 0 0 0 1px ${singer.theme.accent}40`,
                opacity: activeFilter && activeFilter !== 'recent' ? 0.45 : 1,
              }}
            >
              <Sparkles className="h-3 w-3" />
              <span>本次上新</span>
              <span className="font-mono-num text-[10.5px] opacity-80">{recentAddedIds.size}</span>
            </button>
          )}

          {newSongCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter(activeFilter === 'new' ? null : 'new')}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-opacity duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
              style={{
                backgroundColor: activeFilter === 'new' ? '#1D8A5E' : '#ECFBF3',
                color: activeFilter === 'new' ? '#FFFFFF' : '#1D8A5E',
                opacity: activeFilter && activeFilter !== 'new' ? 0.45 : 1,
              }}
            >
              <Sparkles className="h-3 w-3" />
              <span>近期新学</span>
              <span className="font-mono-num text-[10.5px] opacity-80">{newSongCount}</span>
            </button>
          )}

          {((hasFreeSongs && activeSingerBadges.length > 0) || activeFilter === 'free') && (
            <button
              type="button"
              onClick={() => setActiveFilter(activeFilter === 'free' ? null : 'free')}
              className="inline-flex shrink-0 cursor-pointer items-center rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-opacity duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
              style={{
                backgroundColor: activeFilter === 'free' ? singer.theme.accent : 'rgba(35,40,52,0.045)',
                color: activeFilter === 'free' ? '#FFFFFF' : 'var(--text-primary)',
                opacity: activeFilter && activeFilter !== 'free' ? 0.45 : 1,
              }}
            >
              免费可点
            </button>
          )}

          {activeSingerBadges.length > 0 && !hideGiftIcons &&
            activeSingerBadges.map((type) => {
              const meta = BILI_BADGE_META[type];
              const selected = activeFilter === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setActiveFilter(selected ? null : type)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-opacity duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
                  style={{
                    color: meta.color,
                    backgroundColor: selected ? meta.bgTint : 'rgba(255,255,255,0.88)',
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
                </button>
              );
            })}

          {activeSingerBadges.length > 0 && hideGiftIcons && (
            <>
              <button
                type="button"
                aria-expanded={giftMenuOpen}
                onClick={() => setGiftMenuOpen((v) => !v)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
                style={{
                  backgroundColor:
                    activeFilter && activeSingerBadges.includes(activeFilter as BiliBadgeType)
                      ? singer.theme.accentSoft
                      : 'rgba(255,255,255,0.84)',
                  color:
                    activeFilter && activeSingerBadges.includes(activeFilter as BiliBadgeType)
                      ? singer.theme.accent
                      : 'var(--text-secondary)',
                  boxShadow: '0 1px 4px rgba(35,40,52,0.04)',
                }}
              >
                <span>
                  点歌条件
                  {activeFilter && activeSingerBadges.includes(activeFilter as BiliBadgeType)
                    ? ` · ${BILI_BADGE_META[activeFilter as BiliBadgeType].name}`
                    : ''}
                </span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-150 ${giftMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {giftMenuOpen &&
                activeSingerBadges.map((type) => {
                  const meta = BILI_BADGE_META[type];
                  const selected = activeFilter === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setActiveFilter(selected ? null : type)}
                      className="inline-flex shrink-0 cursor-pointer items-center rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors duration-150 active:scale-[0.97] sm:px-3 sm:text-[12px]"
                      style={{
                        color: meta.color,
                        backgroundColor: selected ? meta.bgTint : 'rgba(255,255,255,0.88)',
                        boxShadow: selected
                          ? `inset 0 0 0 1.5px ${meta.color}`
                          : '0 1px 4px rgba(35,40,52,0.04)',
                        fontWeight: selected ? 600 : 500,
                      }}
                    >
                      <span>{meta.name}</span>
                    </button>
                  );
                })}
            </>
          )}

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

          <div className="ml-auto flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
            <button
              type="button"
              aria-pressed={picking}
              onClick={() => setPicking((v) => !v)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors duration-150 active:scale-[0.97] sm:px-3"
              style={{
                backgroundColor: picking ? brandAccent : isTangyu ? 'rgba(255,255,255,0.72)' : 'transparent',
                color: picking ? '#FFFFFF' : 'var(--text-secondary)',
                boxShadow: picking
                  ? undefined
                  : isTangyu
                    ? 'inset 0 0 0 1px var(--ty-line)'
                    : undefined,
              }}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>{picking ? '完成挑歌' : '挑歌做磁带'}</span>
            </button>

            {activeSingerBadges.length > 0 && (
              <>
                <button
                  type="button"
                  aria-pressed={hideGiftIcons}
                  onClick={toggleGiftIcons}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11.5px] whitespace-nowrap text-[var(--text-secondary)] transition-colors duration-150 hover:bg-black/[0.04] hover:text-[var(--text-primary)] active:scale-[0.97] sm:px-2.5"
                >
                  {hideGiftIcons ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{hideGiftIcons ? '显示礼物图标' : '隐藏礼物图标'}</span>
                </button>
                {giftPref !== null && hideGiftIcons !== defaultHideGiftIcons && (
                  <button
                    type="button"
                    onClick={resetGiftIconsPref}
                    className="inline-flex shrink-0 cursor-pointer items-center rounded-full px-2 py-1 text-[11px] whitespace-nowrap text-[var(--text-secondary)] underline decoration-dotted underline-offset-2 transition-colors hover:text-[var(--text-primary)]"
                  >
                    跟随主播默认
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {picking && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-[12px] text-[var(--text-secondary)]"
            style={{
              background: isTangyu ? 'var(--ty-glass-soft)' : 'rgba(255,255,255,0.72)',
              border: `1px solid ${isTangyu ? 'var(--ty-line)' : 'var(--hairline)'}`,
            }}
          >
            <span>
              正在挑歌（<strong className="font-mono-num" style={{ color: brandAccent }}>{mix.count}/12</strong>）· 点歌名复制点歌指令，点行尾 <strong className="font-mono-num">+</strong> 号收进待点夹
            </span>
            <button
              type="button"
              onClick={() => setPicking(false)}
              className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] font-medium text-white"
              style={{ backgroundColor: brandAccent }}
            >
              完成挑歌
            </button>
          </div>
        )}

        {activeSingerBadges.length > 0 && hideGiftIcons && universalGiftSignature && (
          <p className="mt-1.5 text-[11.5px] text-[var(--text-secondary)] opacity-85">
            已隐藏通用礼物图标，未标金额的曲目按普通点歌规则，具体权益见上方公告。
          </p>
        )}
      </section>

      {/* ================= FLAT ZERO-REMOUNT SONG INDEX ================= */}
      <main className="mx-auto max-w-[1160px] px-4 pt-5 pb-20 sm:px-8 sm:pt-6">
        {filteredSongs.length === 0 ? (
          <div className="py-20 text-center text-[14px] text-[var(--text-secondary)]">
            <p>
              {singer.songs.length === 0
                ? '歌单正在筹备中，敬请期待'
                : '没有找到匹配的曲目，换个关键词或重置筛选试试'}
            </p>
            {(activeFilter || activeStyle || searchQuery.trim()) && singer.songs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveFilter(null);
                  setActiveStyle(null);
                  setSearchQuery('');
                }}
                className="mt-3 inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/90 px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] ring-1 ring-black/8 hover:bg-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>重置筛选</span>
              </button>
            )}
            {singer.wishEnabled && (
              <button
                type="button"
                onClick={() => {
                  setWishPrefill(searchQuery.trim());
                  setWishOpen(true);
                }}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-4 py-2 text-[13px] font-medium shadow-xs ring-1 ring-black/8 transition-transform duration-150 active:scale-[0.97]"
                style={{ color: singer.theme.accent }}
              >
                <Feather className="h-3.5 w-3.5" />
                <span>
                  {searchQuery.trim()
                    ? `没找到《${searchQuery.trim()}》？递一张想听许愿笺`
                    : `给 ${singer.name} 递一张想听许愿笺`}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div
            ref={gridRef}
            onPointerOver={handleGridPointerOver}
            onPointerLeave={hideGlider}
            className={`relative z-10 ${songGrid}`}
          >
            {/* Shared Single-Node 「玻璃琴键」 Glider + 3-bar Micro Soundwave (0 per-row React re-renders) */}
            <div
              ref={gliderRef}
              aria-hidden="true"
              className="glass-key-glider pointer-events-none absolute top-0 left-0 z-0 hidden rounded-xl opacity-0 will-change-transform sm:block"
              style={{
                background: `linear-gradient(135deg, rgba(255,255,255,0.82) 0%, ${singer.theme.accentSoft} 100%)`,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.92), 0 4px 14px rgba(35,40,52,0.04)',
              }}
            >
              <span
                className="absolute top-1/2 left-[11px] flex h-3 -translate-y-1/2 items-end gap-[2px] transition-opacity duration-150 [[data-hide-wave='true']>&]:opacity-0"
                style={{ color: singer.theme.accent }}
              >
                <span className="glass-key-wave-bar h-[8px] w-[2px] rounded-full bg-current" />
                <span className="glass-key-wave-bar h-[12px] w-[2px] rounded-full bg-current" />
                <span className="glass-key-wave-bar h-[9px] w-[2px] rounded-full bg-current" />
              </span>
            </div>

            {flatGridItems.map((item) =>
              item.kind === 'heading' ? (
                isTangyu ? (
                  <div
                    key={`group:${item.name}`}
                    data-chapter-heading={item.name}
                    className={`sea-chapter col-span-full ${item.first ? 'mb-2.5' : 'mt-9 mb-2.5'}`}
                    style={{ '--chapter-color': item.color } as React.CSSProperties}
                  >
                    <span className="sea-chapter-dot" aria-hidden="true" />
                    <h2 className="font-display-serif text-[20px] font-semibold tracking-[0.04em] text-[var(--text-primary)]">
                      {item.name}
                    </h2>
                    <span className="sea-chapter-line" aria-hidden="true">
                      <svg
                        viewBox="0 0 64 8"
                        width="56"
                        height="8"
                        className="shrink-0 opacity-65"
                        style={{ color: item.color }}
                      >
                        <path
                          d="M0 4 C12 4 13 2.5 24 3.5 S40 5.5 52 4 S60 4 64 4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <span className="sea-chapter-count font-mono-num">{item.count} 首</span>
                  </div>
                ) : (
                  <div
                    key={`group:${item.name}`}
                    data-chapter-heading={item.name}
                    className={`col-span-full mb-2.5 flex items-baseline justify-between border-b pb-2 ${
                      item.first ? '' : 'mt-9'
                    }`}
                    style={{ borderColor: `${item.color}38` }}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: item.color,
                          boxShadow: `0 0 0 4px ${item.color}22`,
                        }}
                      />
                      <h2 className="font-display-serif text-[19px] font-medium tracking-[0.04em] text-[var(--text-primary)]">
                        {item.name}
                      </h2>
                    </div>
                    <span className="font-mono-num text-[11px] tracking-[0.14em] text-[var(--text-secondary)]">
                      {item.count} TRACKS
                    </span>
                  </div>
                )
              ) : (
                <SongRow
                  key={item.song.id}
                  song={item.song}
                  accent={singer.theme.accent}
                  accentSoft={singer.theme.accentSoft}
                  artistTint={singer.theme.artistTint}
                  isHighlighted={highlightedIntentIds.has(item.song.id)}
                  isLastCopied={lastCopiedId === item.song.id}
                  markKind={getSignatureMark(singer.id)}
                  highlightQuery={deferredQuery.trim()}
                  hideGiftIcons={hideGiftIcons}
                  universalGiftSignature={universalGiftSignature}
                  inMix={mix.idSet.has(item.song.id)}
                  pickEnabled={picking}
                  onSelect={handleCopySong}
                  onToggleMix={handleToggleMix}
                />
              )
            )}
          </div>
        )}
      </main>

      {/* ================= EDITORIAL / ALBUM COLOPHON FOOTER ================= */}
      {isTangyu ? (
        <footer
          className={`sea-footer px-5 pt-12 text-center ${
            dockActive
              ? 'pb-[calc(6rem+env(safe-area-inset-bottom,0px))]'
              : 'pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]'
          }`}
        >
          <div className="mx-auto max-w-[540px]">
            <div className="mb-5 flex items-center justify-center gap-3.5 text-[#99385F]/75">
              <span className="sea-footer-rule" aria-hidden="true" />
              <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M18.4 14.2A7 7 0 0 1 9.8 5.6a7.2 7.2 0 1 0 8.6 8.6Z" />
                </svg>
                <svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor">
                  <ellipse cx="12" cy="15.2" rx="5.2" ry="4.3" />
                  <circle cx="6.2" cy="10.2" r="2.1" />
                  <circle cx="10" cy="7.3" r="2.2" />
                  <circle cx="14.2" cy="7.3" r="2.2" />
                  <circle cx="17.8" cy="10.2" r="2.1" />
                </svg>
              </span>
              <span className="sea-footer-rule" aria-hidden="true" />
            </div>

            <p className="font-display-serif text-[15.5px] leading-[1.85] text-[var(--text-primary)]">
              {singer.bio}
            </p>
            <p className="mt-2.5 text-[12.5px] text-[var(--text-secondary)]">
              {singer.name} · {singer.subtitle}
            </p>
            <p className="font-editorial mt-3 text-[10.5px] tracking-[0.16em] text-[var(--text-secondary)]/80 uppercase">
              DAYLIGHT RECORD · {singer.englishTag}
            </p>
          </div>
        </footer>
      ) : (
        <footer
          className={`border-t border-[var(--hairline)] pt-7 text-center text-[11px] tracking-[0.18em] text-[var(--text-secondary)] uppercase ${
            dockActive
              ? 'pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))]'
              : 'pb-7'
          }`}
        >
          DAYLIGHT RECORD · {singer.name} · {singer.theme.seasonLabel}
        </footer>
      )}

      {/* ================= FLOATING MIX DOCK & MODALS ================= */}
      <MixDock
        count={mix.count}
        requestedCount={mix.requestedCount}
        accent={singer.theme.accent}
        accentSoft={singer.theme.accentSoft}
        picking={picking}
        onExitPicking={() => setPicking(false)}
        onOpen={() => setMixDrawerOpen(true)}
      />
      <MixDrawer
        open={mixDrawerOpen}
        singer={singer}
        slug={slug}
        volume={volume}
        items={mix.resolvedEntries}
        note={mix.note}
        onClose={() => setMixDrawerOpen(false)}
        onMove={mix.move}
        onRemove={mix.remove}
        onToggleRequested={mix.toggleRequested}
        onChangeNote={mix.setNote}
        onClear={mix.clear}
        onNotify={showToast}
      />
      <MatchDialog
        open={matchOpen}
        singer={singer}
        slug={slug}
        volume={volume}
        onClose={() => setMatchOpen(false)}
        onImportToMix={(ids) => {
          const summary = handleImportToMix(ids);
          if (!summary || summary.overflow === 0) {
            setMatchOpen(false);
          }
          return summary;
        }}
        onNotify={showToast}
      />
      {qrOpen && <QrShareModal singer={singer} volume={volume} onClose={() => setQrOpen(false)} />}
      <RandomPickModal
        open={randomOpen}
        singer={singer}
        pool={filteredSongs}
        reducedMotion={reducedMotion}
        onClose={() => setRandomOpen(false)}
        onNotify={(msg) => showToast(msg)}
      />
      <PosterExporterModal
        open={posterOpen}
        singer={singer}
        initialMode={viewMode}
        initialExportKind={posterInitialKind}
        filteredSongs={filteredSongs}
        volume={volume}
        slug={slug}
        onClose={() => setPosterOpen(false)}
        onNotify={(msg) => showToast(msg)}
      />
      {singer.wishEnabled && (
        <WishModal
          open={wishOpen}
          singer={singer}
          slug={slug}
          lockedByHost={lockedByHost}
          initialTitle={wishPrefill}
          onClose={() => setWishOpen(false)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* ================= FLOATING PEARL VINYL / INFO / MANUAL-COPY TOAST ================= */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.kind + ':' + toast.message}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="fixed left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full bg-white/95 px-4 py-2 text-[13px] text-[var(--text-primary)] shadow-[0_14px_34px_rgba(35,40,52,0.14)] ring-1 ring-black/8 backdrop-blur-md"
            style={{
              bottom: dockActive
                ? 'calc(80px + env(safe-area-inset-bottom, 0px))'
                : 'calc(24px + env(safe-area-inset-bottom, 0px))',
            }}
          >
            {toast.kind === 'manual' && toast.manualText ? (
              <>
                <span className="shrink-0 text-[12px] text-[var(--text-secondary)]">手动复制</span>
                <input
                  type="text"
                  readOnly
                  aria-label="请手动复制点歌指令"
                  value={toast.manualText}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                  className="min-w-[140px] max-w-[52vw] rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[12.5px] font-medium text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="关闭提示"
                  onClick={() => setToast(null)}
                  className="cursor-pointer rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                {toast.kind === 'song' && (
                  <span
                    className={`${reducedMotion ? '' : 'cd-spin'} relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full p-[2px] ring-1 ring-black/8`}
                    style={{
                      background:
                        singer.theme.discGradient ||
                        `conic-gradient(from 0deg, #fff, ${singer.theme.accentSoft}, #fff)`,
                    }}
                  >
                    {singer.avatar ? (
                      <img src={singer.avatar} alt="" className="h-full w-full rounded-full object-cover" />
                    ) : (
                      <span
                        className="flex h-full w-full items-center justify-center rounded-full text-[9px] font-medium text-white"
                        style={{ backgroundColor: brandAccent }}
                      >
                        {singer.avatarFallbackText}
                      </span>
                    )}
                  </span>
                )}
                <span className="truncate">{toast.message}</span>
                {toast.kind === 'song' && (
                  <Check className="check-pop h-3.5 w-3.5 shrink-0 stroke-[2.5]" style={{ color: brandAccent }} />
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;

