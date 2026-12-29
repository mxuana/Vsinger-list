import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ArrowUpRight, Check, Copy, Pause, Play } from 'lucide-react';
import { copyToClipboard } from '../../shared/clipboard';
import { DossierCard } from './DossierCard';
import { SingerProfile } from '../types';
import type { SingerHeroMedia, SingerPresentation } from '../data/presentation';

function getSpaceCtaLabel(spaceUrl: string): string {
  const lower = spaceUrl.toLowerCase();
  if (lower.includes('space.bilibili.com')) return 'B站主页';
  if (lower.includes('live.bilibili.com')) return 'B站直播间';
  if (lower.includes('douyin.com') || lower.includes('iesdouyin.com')) return '抖音主页';
  if (lower.includes('weibo.com')) return '微博主页';
  if (lower.includes('music.163.com')) return '网易云主页';
  return '歌手主页';
}

interface DaylightVinylHeroProps {
  singer: SingerProfile;
  topBar: React.ReactNode;
  presentation?: SingerPresentation;
  reducedMotion?: boolean;
  pauseMedia?: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

const KineticTitle: React.FC<{ text: string; singerId: string }> = ({ text, singerId }) => {
  const chars = Array.from(text);
  const len = chars.length;
  const fontSizeStyle =
    len <= 6
      ? 'clamp(30px, 6vw, 52px)'
      : len <= 9
        ? 'clamp(24px, 4.6vw, 40px)'
        : 'clamp(20px, 3.6vw, 32px)';

  return (
    <AnimatePresence mode="wait">
      <motion.h1
        key={singerId}
        style={{ fontSize: fontSizeStyle }}
        className="font-display-serif flex flex-nowrap items-baseline justify-center whitespace-nowrap leading-[1.14] font-semibold tracking-[0.02em] text-[var(--text-primary)] sm:justify-start"
        initial="hidden"
        animate="visible"
        exit="exit"
      >
        {chars.map((ch, i) => (
          <motion.span
            key={`${singerId}-${i}-${ch}`}
            className="inline-block"
            variants={{
              hidden: { opacity: 0, y: 12 },
              visible: {
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.36,
                  delay: i * 0.022,
                  ease: [0.22, 1, 0.36, 1],
                },
              },
              exit: {
                opacity: 0,
                y: -8,
                transition: {
                  duration: 0.16,
                  delay: i * 0.01,
                  ease: [0.4, 0, 1, 1],
                },
              },
            }}
          >
            {ch === ' ' ? '\u00A0' : ch}
          </motion.span>
        ))}
      </motion.h1>
    </AnimatePresence>
  );
};

/**
 * Soft sunlit caustic water-light canvas (low-key ambient warmth)
 */
const SunlitCausticCanvas: React.FC<{ colors: [string, string, string] }> = ({ colors }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<[number, number, number][]>(colors.map(hexToRgb));
  const currentRef = useRef<[number, number, number][]>(colors.map(hexToRgb));

  useEffect(() => {
    targetRef.current = colors.map(hexToRgb);
  }, [colors]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const w = 320;
    const h = 180;
    canvas.width = w;
    canvas.height = h;

    const blobs = [
      { bx: 0.74, by: 0.44, rx: 125, spx: 0.22, spy: 0.17, ph: 0.0, ci: 0 },
      { bx: 0.85, by: 0.32, rx: 110, spx: 0.18, spy: 0.24, ph: 1.7, ci: 1 },
      { bx: 0.65, by: 0.78, rx: 130, spx: 0.2, spy: 0.15, ph: 3.1, ci: 2 },
      { bx: 0.18, by: 0.18, rx: 115, spx: 0.14, spy: 0.19, ph: 4.3, ci: 2 },
    ];

    const start = performance.now();
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    let inView = true;
    let lastFrame = 0;

    const paint = (now: number) => {
      const t = (now - start) / 1000;
      for (let i = 0; i < 3; i++) {
        for (let c = 0; c < 3; c++) {
          currentRef.current[i][c] = lerp(currentRef.current[i][c], targetRef.current[i][c], 0.06);
        }
      }

      ctx.clearRect(0, 0, w, h);

      for (const b of blobs) {
        const cx = (b.bx + Math.sin(t * b.spx + b.ph) * 0.07) * w;
        const cy = (b.by + Math.cos(t * b.spy + b.ph * 1.2) * 0.09) * h;
        const rad = b.rx * (0.92 + 0.1 * Math.sin(t * 0.4 + b.ph));
        const [r, g, bl] = currentRef.current[b.ci];

        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        grad.addColorStop(0, `rgba(${r | 0}, ${g | 0}, ${bl | 0}, 0.56)`);
        grad.addColorStop(0.55, `rgba(${r | 0}, ${g | 0}, ${bl | 0}, 0.2)`);
        grad.addColorStop(1, `rgba(${r | 0}, ${g | 0}, ${bl | 0}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const draw = (now: number) => {
      rafId = 0;
      if (!inView || document.visibilityState !== 'visible') return;
      if (now - lastFrame >= 42) {
        lastFrame = now;
        paint(now);
      }
      if (!reduceMotion) rafId = requestAnimationFrame(draw);
    };

    const resume = () => {
      if (reduceMotion) {
        paint(performance.now());
        return;
      }
      if (inView && document.visibilityState === 'visible' && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    paint(start);
    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            inView = entry?.isIntersecting ?? true;
            if (inView) resume();
            else if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
            }
          })
        : null;
    observer?.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    resume();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full scale-110 opacity-85 blur-[32px]"
    />
  );
};

/**
 * Overcast Rainy Windowpane Canvas ("下雨天阴沉沉的忧郁蓝色")
 * - Drifting misty slate-blue rainclouds
 * - 62 diagonal falling rain streaks with varying depth & cool silver-blue translucency
 * - Organic expanding concentric raindrop ripples across the misty glass
 */
const OvercastRainCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // 62 diagonal rain streaks
    const drops = Array.from({ length: 62 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 420,
      len: 16 + Math.random() * 28,
      speed: 3.2 + Math.random() * 4.4,
      opacity: 0.14 + Math.random() * 0.24,
      width: 0.7 + Math.random() * 0.7,
    }));

    // Subtle raindrop ripples on glass
    const ripples: Array<{ x: number; y: number; r: number; maxR: number; alpha: number }> = [];
    let lastRippleTime = 0;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    let inView = true;

    const paint = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      // Soft overcast cloud gradient wash
      const cloudGrad = ctx.createLinearGradient(0, 0, width, height);
      cloudGrad.addColorStop(0, 'rgba(130, 158, 194, 0.22)');
      cloudGrad.addColorStop(0.5, 'rgba(154, 178, 210, 0.14)');
      cloudGrad.addColorStop(1, 'rgba(116, 146, 186, 0.24)');
      ctx.fillStyle = cloudGrad;
      ctx.fillRect(0, 0, width, height);

      // Falling diagonal rain streaks (~12° wind angle) — zero per-frame gradient allocation
      ctx.lineCap = 'round';
      for (const d of drops) {
        if (!reduceMotion) {
          d.y += d.speed;
          d.x -= d.speed * 0.2;
          if (d.y - d.len > height) {
            d.y = -d.len - Math.random() * 40;
            d.x = Math.random() * (width + 120);
          }
          if (d.x < -40) {
            d.x = width + 40;
          }
        }

        ctx.strokeStyle = `rgba(90, 126, 174, ${d.opacity.toFixed(2)})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.len * 0.2, d.y - d.len);
        ctx.stroke();
      }

      if (!reduceMotion && now - lastRippleTime > 950 && ripples.length < 7) {
        lastRippleTime = now;
        ripples.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 2,
          maxR: 26 + Math.random() * 24,
          alpha: 0.26,
        });
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 0.45;
        rp.alpha *= 0.968;
        if (rp.r >= rp.maxR || rp.alpha < 0.01) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(92, 128, 178, ${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const draw = (now: number) => {
      rafId = 0;
      if (!inView || document.visibilityState !== 'visible') return;
      paint(now);
      if (!reduceMotion) rafId = requestAnimationFrame(draw);
    };

    const resume = () => {
      if (reduceMotion) {
        paint(performance.now());
        return;
      }
      if (inView && document.visibilityState === 'visible' && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    paint(performance.now());
    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            inView = entry?.isIntersecting ?? true;
            if (inView) resume();
            else if (rafId) {
              cancelAnimationFrame(rafId);
              rafId = 0;
            }
          })
        : null;
    observer?.observe(canvas);
    document.addEventListener('visibilitychange', resume);
    resume();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};

/**
 * 5-bar micro acoustic equalizer (replaces blinking red dot, reacts on hover)
 */
const MicroEqualizer: React.FC<{ active: boolean; color: string }> = ({ active, color }) => {
  const heights = [0.45, 0.9, 0.65, 1, 0.55];
  const delays = ['0s', '0.18s', '0.35s', '0.1s', '0.28s'];

  return (
    <span className="inline-flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className="w-[2px] rounded-full transition-all duration-300"
          style={{
            height: `${Math.round(h * 13)}px`,
            backgroundColor: color,
            opacity: active ? 0.95 : 0.55,
            animation: active ? `eqPulse ${0.65 + i * 0.12}s ease-in-out ${delays[i]} infinite` : 'none',
            transform: active ? undefined : `scaleY(${0.45 + (i % 2) * 0.25})`,
            transformOrigin: 'bottom center',
          }}
        />
      ))}
    </span>
  );
};

/**
 * V3 Unified Daylight Record Stage (日光唱片室)
 * - Hero + Iridescent Pearl CD + Silver Tonearm + Integrated Frosted Radio Glass Bar in ONE cohesive space
 * - Curved SVG inner-ring micro-engraving
 * - Top-left window light refraction & iridescent light spill down into the notice glass
 */
/**
 * 双体混排唱片签名艺术标题（仅当歌手名与专属样式匹配时启用，改名后自动回退常规标题）
 */
const SakuraSignatureTitle: React.FC<{
  text: string;
  singerId: string;
  fontFamily?: string;
}> = ({ text, singerId, fontFamily }) => {
  const dotIdx = text.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= text.length - 1) {
    return <KineticTitle text={text} singerId={singerId} />;
  }
  const latinPrefix = text.slice(0, dotIdx);
  const cjkMain = text.slice(dotIdx + 1);

  return (
    <AnimatePresence mode="wait">
      <motion.h1
        key={`art-${singerId}-${text}`}
        aria-label={text}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="inline-flex flex-wrap items-baseline justify-center leading-[1.08] sm:justify-start"
      >
        <span
          className="font-editorial italic"
          style={{
            fontSize: 'clamp(28px, 4.4vw, 44px)',
            fontWeight: 400,
            color: '#73576E',
            letterSpacing: '0.01em',
          }}
        >
          {latinPrefix}
        </span>
        <span
          aria-hidden="true"
          className="mx-1.5 inline-block h-[7px] w-[7px] translate-y-[-2px] rounded-full sm:h-[8px] sm:w-[8px]"
          style={{
            background: 'linear-gradient(135deg, #F089AF 0%, #C84D7B 100%)',
            boxShadow: '0 0 10px rgba(200, 77, 123, 0.36)',
          }}
        />
        <span
          style={{
            fontFamily: fontFamily || "'ZCOOL KuaiLe', 'LXGW WenKai TC', sans-serif",
            fontSize: 'clamp(42px, 6.2vw, 60px)',
            fontWeight: 400,
            letterSpacing: '0.04em',
            color: '#743252',
            textShadow: '0 4px 14px rgba(153, 56, 95, 0.14)',
          }}
        >
          {cjkMain}
        </span>
      </motion.h1>
    </AnimatePresence>
  );
};

const CatPawIcon: React.FC<{ className?: string }> = ({ className = 'h-3 w-3' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
    <ellipse cx="12" cy="15.2" rx="5.2" ry="4.3" />
    <circle cx="6.2" cy="10.2" r="2.1" />
    <circle cx="10" cy="7.3" r="2.2" />
    <circle cx="14.2" cy="7.3" r="2.2" />
    <circle cx="17.8" cy="10.2" r="2.1" />
  </svg>
);

const CatHeadIcon: React.FC<{ className?: string }> = ({ className = 'h-3.5 w-3.5' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
    <path d="M4.8 9.2 6.2 4.3c.2-.6 1-.8 1.5-.3l3 2.8c.8-.2 1.8-.2 2.6 0l3-2.8c.5-.5 1.3-.3 1.5.3l1.4 4.9c.7 1.1 1.1 2.4 1.1 3.7 0 4.1-3.7 7.1-8.3 7.1s-8.3-3-8.3-7.1c0-1.3.4-2.6 1.1-3.7Z" />
  </svg>
);

/**
 * 16:9 动态像素唱片封套 + 右侧微露旋转珍珠虹彩光盘
 * - 海报首帧秒出，视频加载完成后平滑淡入
 * - 离屏 / 切后台 / 弹窗打开自动暂停；用户手动暂停后不擅自恢复
 * - 减弱动效或省流量模式下保持静态高清海报
 */
const HeroMediaSleeve: React.FC<{
  media: SingerHeroMedia;
  singer: SingerProfile;
  engravingText: string;
  reducedMotion: boolean;
  externalPaused: boolean;
}> = ({ media, singer, engravingText, reducedMotion, externalPaused }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );
  const [videoReady, setVideoReady] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [actuallyPlaying, setActuallyPlaying] = useState(false);

  const saveData =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const allowVideo = !reducedMotion && !saveData;
  const shouldPlay = allowVideo && inView && tabVisible && !externalPaused && !userPaused;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.12 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !allowVideo) return;
    if (shouldPlay) {
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => setActuallyPlaying(false));
      }
    } else {
      v.pause();
    }
  }, [shouldPlay, allowVideo]);

  return (
    <div
      ref={wrapRef}
      className="sea-sleeve relative flex w-full max-w-[360px] items-center justify-center sm:max-w-[448px] sm:pr-6 md:max-w-[464px] md:pr-8 lg:max-w-[476px] lg:pr-10"
    >
      {/* Subtle twilight-sakura halo behind the sleeve */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-5 -top-4 -bottom-8 rounded-[32px] opacity-75 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at 65% 45%, rgba(132, 136, 206, 0.24) 0%, rgba(235, 166, 198, 0.26) 48%, transparent 78%)',
        }}
      />

      {/* Exposed Spinning Iridescent Pearl Disc peeking softly from the right edge of the sleeve */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-0 hidden h-[86%] aspect-square max-h-[232px] -translate-y-1/2 rounded-full sm:block"
        style={{
          boxShadow:
            '0 18px 42px rgba(102, 74, 114, 0.16), inset 0 0 0 1.5px rgba(255, 255, 255, 0.96)',
        }}
      >
        <div
          className={reducedMotion ? 'absolute inset-0 rounded-full' : 'cd-spin absolute inset-0 rounded-full'}
          style={{
            animationPlayState: inView && tabVisible && !externalPaused ? 'running' : 'paused',
            background:
              singer.theme.discGradient ||
              'conic-gradient(from 18deg, rgba(255,255,255,0.96) 0deg, rgba(255,214,228,0.94) 72deg, rgba(226,216,252,0.94) 152deg, rgba(255,238,218,0.94) 232deg, rgba(208,236,248,0.92) 304deg, rgba(255,255,255,0.96) 360deg)',
          }}
        />
        <div
          className="absolute inset-[6px] rounded-full opacity-55"
          style={{
            backgroundImage:
              'repeating-radial-gradient(circle at center, transparent 0px, transparent 3px, rgba(255,255,255,0.72) 3.5px, rgba(112,96,142,0.12) 4.5px)',
          }}
        />
        <svg
          viewBox="0 0 260 260"
          className={reducedMotion ? 'absolute inset-0 h-full w-full opacity-45' : 'cd-spin absolute inset-0 h-full w-full opacity-45'}
          style={{
            animationDuration: '18s',
            animationPlayState: inView && tabVisible && !externalPaused ? 'running' : 'paused',
          }}
        >
          <defs>
            <path
              id={`sleeve-ring-${singer.id}`}
              d="M 130, 130 m -106, 0 a 106,106 0 1,1 212,0 a 106,106 0 1,1 -212,0"
            />
          </defs>
          <text fill="#5E4F69" fontSize="7.2" letterSpacing="3.2" fontFamily="Inter, sans-serif">
            <textPath href={`#sleeve-ring-${singer.id}`} startOffset="0%">
              {engravingText.repeat(2)}
            </textPath>
          </text>
        </svg>
        <div className="absolute top-1/2 left-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 ring-1 ring-black/6" />
      </div>

      {/* 16:9 Glass-Rimmed Dynamic Record Sleeve */}
      <div
        className="relative z-10 aspect-video w-full overflow-hidden rounded-[20px] bg-[#666996]/15 ring-1 ring-white/90"
        style={{
          boxShadow:
            '0 22px 48px rgba(96, 68, 108, 0.18), 0 6px 18px rgba(35, 40, 52, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        }}
      >
        <img
          src={media.poster}
          alt={media.alt}
          width={media.width}
          height={media.height}
          className="h-full w-full object-cover"
          draggable={false}
        />

        {allowVideo && (
          <video
            ref={videoRef}
            src={media.src}
            poster={media.poster}
            muted
            loop
            playsInline
            autoPlay
            preload="metadata"
            aria-label={media.alt}
            onLoadedData={() => setVideoReady(true)}
            onPlay={() => {
              setVideoReady(true);
              setActuallyPlaying(true);
            }}
            onPause={() => setActuallyPlaying(false)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Delicate inner glass highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[20px]"
          style={{
            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.45)',
            background:
              'linear-gradient(145deg, rgba(255,255,255,0.14) 0%, transparent 32%, transparent 82%, rgba(36,28,54,0.12) 100%)',
          }}
        />

        {/* Low-key Pause / Play control — inspects real video.paused so rejected autoplay never pauses on first tap */}
        {allowVideo && (
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current;
              const isCurrentlyPaused = v ? v.paused : !actuallyPlaying || userPaused;
              if (isCurrentlyPaused) {
                setUserPaused(false);
                if (v) {
                  v.play()
                    .then(() => setActuallyPlaying(true))
                    .catch(() => setActuallyPlaying(false));
                }
              } else {
                setUserPaused(true);
                v?.pause();
                setActuallyPlaying(false);
              }
            }}
            aria-label={!actuallyPlaying || userPaused ? '播放封面动画' : '暂停封面动画'}
            title={!actuallyPlaying || userPaused ? '播放封面动画' : '暂停封面动画'}
            className="absolute bottom-2.5 left-2.5 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/32 text-white/95 backdrop-blur-md transition-colors duration-150 hover:bg-black/48 active:scale-95"
          >
            {!actuallyPlaying || userPaused ? (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
            ) : (
              <Pause className="h-3.5 w-3.5 fill-current" />
            )}
          </button>
        )}
      </div>
    </div>
  );
};

export const DaylightVinylHero: React.FC<DaylightVinylHeroProps> = ({
  singer,
  topBar,
  presentation,
  reducedMotion = false,
  pauseMedia = false,
}) => {
  const heroRef = useRef<HTMLElement | null>(null);
  const [discHovered, setDiscHovered] = useState(false);
  const [radioHovered, setRadioHovered] = useState(false);
  const [peekPinned, setPeekPinned] = useState(false);
  const [dossierHovered, setDossierHovered] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);
  const uidTimerRef = useRef<number | null>(null);
  const isMascotPeeking = radioHovered || dossierHovered || peekPinned;

  useEffect(() => () => {
    if (uidTimerRef.current) window.clearTimeout(uidTimerRef.current);
  }, []);

  // Dynamically load lightweight per-singer subset title font (0 bytes for other singers)
  useEffect(() => {
    const href = presentation?.titleFontUrl;
    if (!href || typeof document === 'undefined') return;
    if (document.querySelector(`link[data-singer-font="${singer.id}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-singer-font', singer.id);
    document.head.appendChild(link);
  }, [presentation?.titleFontUrl, singer.id]);

  const hasHeroMedia = Boolean(presentation?.heroMedia);

  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const smoothX = useSpring(mouseX, { stiffness: 140, damping: 20, mass: 0.5 });
  const smoothY = useSpring(mouseY, { stiffness: 140, damping: 20, mass: 0.5 });

  const rotateY = useTransform(smoothX, [0, 1], [-10, 10]);
  const rotateX = useTransform(smoothY, [0, 1], [10, -10]);
  const sheenRotate = useTransform(smoothX, [0, 1], [-48, 48]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect) return;
    mouseX.set(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
    mouseY.set(Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)));
  };

  const handlePointerLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
    setDiscHovered(false);
  };

  const engravingText = `${singer.name.toUpperCase()} · ${singer.englishTag} · `;

  return (
    <header
      ref={heroRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative overflow-hidden"
    >
      {/* Top-left subtle daylight window beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 h-[340px] w-[480px] rotate-12 opacity-60 blur-[70px]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(255,252,245,0.95) 0%, rgba(255,235,220,0.35) 55%, transparent 80%)',
        }}
      />

      {/* Ambient Canvas: calm static wash when heroMedia is active, else Rain / Sunlit Caustic */}
      {hasHeroMedia ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `
              radial-gradient(ellipse 68% 72% at 14% 22%, ${singer.theme.causticColors[0]}90 0%, transparent 66%),
              radial-gradient(ellipse 58% 68% at 86% 32%, rgba(146, 152, 214, 0.22) 0%, transparent 64%),
              radial-gradient(ellipse 64% 60% at 54% 96%, ${singer.theme.causticColors[2]}72 0%, transparent 68%)
            `,
          }}
        />
      ) : singer.theme.ambientEffect === 'rain' ? (
        <OvercastRainCanvas />
      ) : (
        <SunlitCausticCanvas colors={singer.theme.causticColors} />
      )}

      <div className="relative z-10 mx-auto max-w-[1160px] px-5 pt-5 pb-6 sm:px-8 sm:pt-7 sm:pb-8">
        {/* Top Navigation Row */}
        {topBar}

        {/* Album Stage: Left Editorial Identity (or Liquid Dewdrop Glass Card) + Right Disc / Sleeve */}
        <div
          className={
            hasHeroMedia
              ? 'sea-stage mt-6 sm:mt-8'
              : 'mt-6 flex flex-col-reverse items-center justify-between gap-6 sm:mt-8 sm:flex-row sm:items-center sm:gap-10'
          }
        >
          {presentation?.glassIdentityCard ? (
            <div className={hasHeroMedia ? 'sea-identity relative min-w-0 w-full' : 'relative w-full sm:w-[49%]'}>
              {/* Soft sakura + twilight-blue bokeh behind the frosted glass so transparency truly refracts */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-7 -left-7 h-40 w-44 rounded-full opacity-80 blur-2xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(255, 174, 208, 0.62) 0%, rgba(255, 214, 228, 0.24) 60%, transparent 78%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -bottom-6 h-40 w-48 rounded-full opacity-75 blur-2xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(154, 166, 240, 0.50) 0%, rgba(214, 184, 246, 0.24) 58%, transparent 78%)',
                }}
              />

              {/* Tiny refractive dewdrop beads (with subtle glass cat-ear silhouette!) echoing the sea bubbles */}
              {presentation.catMotifs ? (
                <svg
                  viewBox="0 0 42 36"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-3.5 right-7 z-20 h-7 w-8 drop-shadow-[0_4px_10px_rgba(164,96,142,0.22)]"
                >
                  <defs>
                    <radialGradient id="catDewGrad" cx="34%" cy="30%" r="72%">
                      <stop offset="0%" stopColor="rgba(255,255,255,0.98)" />
                      <stop offset="52%" stopColor="rgba(255,226,242,0.58)" />
                      <stop offset="100%" stopColor="rgba(196,178,242,0.34)" />
                    </radialGradient>
                  </defs>
                  <path
                    d="M8.5 15.5 11.2 6.8c.4-1.2 1.9-1.5 2.7-.5l4.4 4.3c1.8-.4 3.6-.4 5.4 0l4.4-4.3c.8-1 2.3-.7 2.7.5l2.7 8.7c1.4 2 2.1 4.2 2.1 6.5 0 6.8-6.5 11.5-14.6 11.5S6.4 28.8 6.4 22c0-2.3.7-4.5 2.1-6.5Z"
                    fill="url(#catDewGrad)"
                    stroke="rgba(255,255,255,0.94)"
                    strokeWidth="1.4"
                  />
                  <ellipse cx="15.5" cy="18.5" rx="3" ry="1.6" transform="rotate(-24 15.5 18.5)" fill="rgba(255,255,255,0.9)" />
                </svg>
              ) : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2.5 right-8 z-20 h-4 w-4 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle at 32% 30%, rgba(255,255,255,0.96) 0%, rgba(255,232,244,0.42) 48%, rgba(196,178,242,0.22) 100%)',
                    boxShadow:
                      'inset 0 1px 2px rgba(255,255,255,0.95), 0 4px 10px rgba(152,96,138,0.16)',
                    backdropFilter: 'blur(6px)',
                  }}
                />
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-3.5 z-20 h-2 w-2 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.98) 0%, rgba(255,220,238,0.45) 65%, transparent 100%)',
                  boxShadow: 'inset 0 0.5px 1px rgba(255,255,255,0.95), 0 2px 6px rgba(152,96,138,0.14)',
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-2 left-8 z-20 h-2.5 w-2.5 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle at 32% 30%, rgba(255,255,255,0.95) 0%, rgba(210,224,255,0.45) 62%, transparent 100%)',
                  boxShadow: 'inset 0 0.5px 1.5px rgba(255,255,255,0.95), 0 3px 8px rgba(124,114,176,0.16)',
                }}
              />

              {/* Liquid Dewdrop Frosted-Glass Calling Card */}
              <div
                className="relative z-10 overflow-hidden rounded-[28px] px-5 py-5 text-center sm:px-6 sm:py-6 md:text-left lg:px-7"
                style={{
                  background:
                    'linear-gradient(140deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 246, 250, 0.46) 54%, rgba(240, 240, 255, 0.42) 100%)',
                  backdropFilter: 'blur(16px) saturate(125%)',
                  WebkitBackdropFilter: 'blur(16px) saturate(125%)',
                  boxShadow:
                    '0 18px 44px rgba(138, 86, 124, 0.12), 0 4px 14px rgba(108, 100, 158, 0.07), inset 0 1.5px 1.5px rgba(255, 255, 255, 0.96), inset 1.5px 0 2px rgba(255, 255, 255, 0.72), inset 0 -10px 20px rgba(234, 166, 200, 0.11), inset -1.5px -1.5px 4px rgba(186, 178, 236, 0.2)',
                }}
              >
                {/* Curved liquid-meniscus top-left specular sheen */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -left-10 h-32 w-64 -rotate-12 rounded-full opacity-75 blur-xl"
                  style={{
                    background:
                      'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.25) 55%, transparent 78%)',
                  }}
                />
                {/* Crisp hairline glass rim sheen along upper edge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-6 top-0 h-[1.5px] rounded-full opacity-90"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.98) 28%, rgba(255,255,255,0.65) 72%, transparent 100%)',
                  }}
                />
                {/* Subtle bottom-right pearlescent caustic reflection */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -bottom-10 h-28 w-44 rounded-full opacity-60 blur-xl"
                  style={{
                    background:
                      'radial-gradient(ellipse at center, rgba(255, 255, 255, 0.85) 0%, rgba(206, 212, 255, 0.32) 55%, transparent 78%)',
                  }}
                />

                {/* Delicate etched sakura cat-pawprint trail inside the frosted glass */}
                {presentation.catMotifs && (
                  <svg
                    viewBox="0 0 140 96"
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 bottom-2 z-0 h-20 w-28 opacity-[0.09]"
                    style={{ color: 'var(--ty-rose, #99385F)' }}
                  >
                    <g transform="translate(10 56) rotate(-22) scale(0.76)">
                      <ellipse cx="14" cy="18" rx="9" ry="7.4" fill="currentColor" />
                      <circle cx="5" cy="9" r="3.4" fill="currentColor" />
                      <circle cx="11.5" cy="5.5" r="3.5" fill="currentColor" />
                      <circle cx="18.5" cy="6.2" r="3.4" fill="currentColor" />
                      <circle cx="24" cy="11" r="3.1" fill="currentColor" />
                    </g>
                    <g transform="translate(54 34) rotate(-8) scale(0.86)">
                      <ellipse cx="14" cy="18" rx="9" ry="7.4" fill="currentColor" />
                      <circle cx="5" cy="9" r="3.4" fill="currentColor" />
                      <circle cx="11.5" cy="5.5" r="3.5" fill="currentColor" />
                      <circle cx="18.5" cy="6.2" r="3.4" fill="currentColor" />
                      <circle cx="24" cy="11" r="3.1" fill="currentColor" />
                    </g>
                    <g transform="translate(96 10) rotate(14) scale(0.68)">
                      <ellipse cx="14" cy="18" rx="9" ry="7.4" fill="currentColor" />
                      <circle cx="5" cy="9" r="3.4" fill="currentColor" />
                      <circle cx="11.5" cy="5.5" r="3.5" fill="currentColor" />
                      <circle cx="18.5" cy="6.2" r="3.4" fill="currentColor" />
                      <circle cx="24" cy="11" r="3.1" fill="currentColor" />
                    </g>
                  </svg>
                )}

                <div className="relative z-10">
                  <div>
                    <SakuraSignatureTitle
                      text={singer.name}
                      singerId={singer.id}
                      fontFamily={presentation.titleFontFamily}
                    />
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.p
                      key={`bio-${singer.id}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.32 }}
                      className="mt-2.5 text-[14px] leading-relaxed text-[#46394E] sm:text-[15px]"
                    >
                      「{singer.bio}」
                    </motion.p>
                  </AnimatePresence>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[12px] text-[#5B4962] md:justify-start">
                    <span
                      className="font-mono-num inline-flex items-center gap-1.5 rounded-full bg-white/82 px-3 py-1 text-[11px] font-semibold tracking-[0.1em] uppercase ring-1 ring-white/90"
                      style={{ color: 'var(--ty-rose, #99385F)' }}
                    >
                      {presentation.catMotifs && <CatPawIcon className="h-3 w-3 opacity-85" />}
                      <span>{singer.songs.length} 首收录</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/64 px-3 py-1 text-[12px] text-[#4C3D54] ring-1 ring-white/85">
                      {presentation.catMotifs && <CatHeadIcon className="h-3 w-3 text-[#99385F]" />}
                      <span>{singer.subtitle}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`w-full text-center sm:text-left ${hasHeroMedia ? 'sm:w-[48%]' : 'sm:w-[54%]'}`}>
              {presentation?.titleStyle === 'sakura-signature' ? (
                <SakuraSignatureTitle
                  text={singer.name}
                  singerId={singer.id}
                  fontFamily={presentation.titleFontFamily}
                />
              ) : (
                <KineticTitle text={singer.name} singerId={singer.id} />
              )}

              <AnimatePresence mode="wait">
                <motion.p
                  key={`bio-${singer.id}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.32 }}
                  className="mt-3 text-[14.5px] leading-relaxed text-[var(--text-secondary)] sm:text-[15.5px]"
                >
                  「{singer.bio}」
                </motion.p>
              </AnimatePresence>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[12px] text-[var(--text-secondary)] sm:justify-start">
                <span
                  className="font-mono-num inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium tracking-[0.14em] uppercase"
                  style={{
                    backgroundColor: singer.theme.accentSoft,
                    color: singer.theme.accent,
                  }}
                >
                  {singer.songs.length} SONGS · REPERTOIRE
                </span>
                <span className="text-[12.5px]">{singer.subtitle}</span>
              </div>
            </div>
          )}

          {/* Right: Dynamic Record Sleeve (when heroMedia is present) or Pearl CD Disc */}
          {presentation?.heroMedia ? (
            <HeroMediaSleeve
              media={presentation.heroMedia}
              singer={singer}
              engravingText={engravingText}
              reducedMotion={reducedMotion}
              externalPaused={pauseMedia || dossierOpen}
            />
          ) : (
          <div
            className="relative flex shrink-0 items-center justify-center sm:pr-6"
            style={{ perspective: 900 }}
            onPointerEnter={() => setDiscHovered(true)}
            onPointerLeave={() => setDiscHovered(false)}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`disc-${singer.id}`}
                initial={{ opacity: 0, scale: 0.86, rotate: -24, x: 20 }}
                animate={{
                  opacity: 1,
                  scale: discHovered ? 1.035 : 1,
                  y: discHovered ? -4 : 0,
                  rotate: 0,
                  x: 0,
                }}
                exit={{ opacity: 0, scale: 0.88, rotate: 20, x: -20 }}
                transition={{ type: 'spring', stiffness: 230, damping: 24 }}
                style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
                className="relative flex h-[212px] w-[212px] items-center justify-center sm:h-[276px] sm:w-[276px]"
              >
                {/* Art-director detail #3: Iridescent glow spilling downward toward the notice glass */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-6 -top-4 -bottom-16 rounded-full opacity-75 blur-3xl transition-colors duration-700"
                  style={{ background: singer.theme.discTint }}
                />

                {/* Rotating 34s Iridescent Pearl CD */}
                <div
                  aria-hidden="true"
                  className="cd-spin absolute inset-0 rounded-full"
                  style={{
                    background:
                      singer.theme.discGradient ||
                      `
                      conic-gradient(
                        from 0deg,
                        rgba(255, 255, 255, 0.96) 0deg,
                        rgba(202, 229, 255, 0.92) 50deg,
                        rgba(227, 212, 255, 0.94) 100deg,
                        rgba(255, 216, 228, 0.94) 152deg,
                        rgba(255, 240, 206, 0.92) 204deg,
                        rgba(204, 242, 236, 0.92) 258deg,
                        rgba(222, 215, 255, 0.94) 312deg,
                        rgba(255, 255, 255, 0.96) 360deg
                      )
                    `,
                    boxShadow:
                      '0 24px 56px rgba(59, 94, 145, 0.18), 0 6px 18px rgba(35, 40, 52, 0.06), inset 0 0 0 1.5px rgba(255, 255, 255, 0.95)',
                  }}
                />

                {/* Concentric Optical Grooves */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[6px] rounded-full opacity-55"
                  style={{
                    backgroundImage:
                      'repeating-radial-gradient(circle at center, transparent 0px, transparent 3px, rgba(255,255,255,0.72) 3.5px, rgba(100,115,165,0.10) 4.5px)',
                  }}
                />

                {/* Art-director detail #1: Curved SVG Micro-Engraving around inner track */}
                <svg
                  viewBox="0 0 260 260"
                  aria-hidden="true"
                  className="cd-spin pointer-events-none absolute inset-0 h-full w-full opacity-45"
                  style={{ animationDuration: '20s' }}
                >
                  <defs>
                    <path
                      id={`ring-text-${singer.id}`}
                      d="M 130, 130 m -106, 0 a 106,106 0 1,1 212,0 a 106,106 0 1,1 -212,0"
                    />
                  </defs>
                  <text
                    fill="#4A5168"
                    fontSize="7.2"
                    letterSpacing="3.4"
                    fontFamily="Inter, sans-serif"
                  >
                    <textPath href={`#ring-text-${singer.id}`} startOffset="0%">
                      {engravingText.repeat(2)}
                    </textPath>
                  </text>
                </svg>

                {/* Reactive Specular Light Sweep */}
                <motion.div
                  aria-hidden="true"
                  style={{ rotate: sheenRotate }}
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-full opacity-80"
                >
                  <div
                    className="h-full w-full rounded-full"
                    style={{
                      background:
                        'conic-gradient(from 28deg, transparent 0deg, rgba(255,255,255,0.92) 22deg, rgba(255,255,255,0.18) 46deg, transparent 66deg, transparent 182deg, rgba(255,255,255,0.75) 206deg, transparent 234deg)',
                    }}
                  />
                </motion.div>

                {/* Translucent Glass Pressing Ring + Static Real Avatar */}
                <div
                  className="relative z-10 flex h-[142px] w-[142px] items-center justify-center rounded-full p-[6px] sm:h-[186px] sm:w-[186px]"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(255,255,255,0.96), rgba(255,255,255,0.52))',
                    boxShadow:
                      '0 12px 28px rgba(35, 40, 52, 0.13), inset 0 1px 2px rgba(255,255,255,0.98)',
                  }}
                >
                  <div className="relative h-full w-full overflow-hidden rounded-full ring-1 ring-black/5">
                    {singer.avatar ? (
                      <img
                        src={singer.avatar}
                        alt={singer.name}
                        className="h-full w-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <div
                        className="font-display-serif flex h-full w-full items-center justify-center text-3xl font-medium text-white"
                        style={{
                          background: `linear-gradient(135deg, ${singer.theme.accent}, ${singer.theme.causticColors[1]})`,
                        }}
                      >
                        {singer.avatarFallbackText}
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(255,255,255,0.34) 0%, transparent 48%)',
                      }}
                    />
                  </div>
                </div>

                {/* Ultra-Fine Silver Tonearm (swings gently 3.5° on hover) */}
                <motion.svg
                  viewBox="0 0 80 150"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 -right-6 z-20 hidden h-[146px] w-[76px] drop-shadow-[0_4px_10px_rgba(35,40,52,0.12)] sm:block"
                  style={{ transformOrigin: '54px 20px' }}
                  animate={{ rotate: discHovered ? 3.5 : 0 }}
                  transition={{ type: 'spring', stiffness: 180, damping: 20 }}
                >
                  {/* Pivot Base */}
                  <circle cx="54" cy="20" r="11" fill="url(#silverPivot)" stroke="rgba(255,255,255,0.9)" strokeWidth="1.2" />
                  <circle cx="54" cy="20" r="4" fill="#9DA3B4" />
                  {/* Slender Arm */}
                  <path
                    d="M54 20 L48 98 L30 124"
                    fill="none"
                    stroke="url(#silverArm)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Cartridge Head */}
                  <rect
                    x="22"
                    y="120"
                    width="11"
                    height="17"
                    rx="2.5"
                    transform="rotate(34 27 128)"
                    fill="#D8DCE6"
                    stroke="#FFFFFF"
                    strokeWidth="0.9"
                  />
                  <defs>
                    <linearGradient id="silverPivot" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="100%" stopColor="#CFD5E3" />
                    </linearGradient>
                    <linearGradient id="silverArm" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E4E7F0" />
                      <stop offset="50%" stopColor="#B8BFCE" />
                      <stop offset="100%" stopColor="#E9ECF4" />
                    </linearGradient>
                  </defs>
                </motion.svg>
              </motion.div>
            </AnimatePresence>
          </div>
          )}
        </div>

        {/* Integrated Frosted Warm-Glass Radio Strip (fused into the Hero stage, no separate box card!) */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`notice-${singer.id}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.35 }}
            onPointerEnter={() => setRadioHovered(true)}
            onPointerLeave={() => setRadioHovered(false)}
            className={`relative ${presentation?.mascot ? 'mt-9 md:mt-10 md:flex-row md:items-center md:px-5' : 'mt-7 sm:flex-row sm:items-center sm:px-5'} flex flex-col justify-between gap-3 rounded-2xl px-4 py-3 backdrop-blur-md transition-shadow duration-300`}
            style={{
              background: presentation?.mascot
                ? 'var(--ty-glass, rgba(255, 255, 255, 0.72))'
                : 'rgba(255, 255, 255, 0.56)',
              border: presentation?.mascot ? '1px solid var(--ty-line, rgba(112, 71, 99, 0.13))' : undefined,
              boxShadow: presentation?.mascot
                ? 'var(--ty-shadow-md), inset 0 1px 0 rgba(255, 255, 255, 0.94)'
                : '0 10px 32px rgba(98, 127, 206, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            }}
          >
            {/* Dedicated resident mascot seat fused into the left end of the radio bar (never collides with Hero card) */}
            <div className={`relative z-10 flex min-w-0 flex-1 flex-col items-start gap-2 ${presentation?.mascot ? 'md:flex-row md:items-center md:gap-3.5' : 'sm:flex-row sm:items-center sm:gap-3.5'}`}>
              {presentation?.mascot && (
                <button
                  type="button"
                  aria-pressed={peekPinned}
                  aria-label={peekPinned ? '收起土豆探头立绘' : '点击让土豆探头打招呼'}
                  onClick={() => setPeekPinned((v) => !v)}
                  data-peeking={isMascotPeeking ? 'true' : undefined}
                  className="sea-peek relative -mt-8 -mb-1 flex h-[74px] w-[82px] shrink-0 cursor-pointer items-end justify-center overflow-hidden rounded-b-xl border-0 bg-transparent p-0 select-none sm:-mt-8 sm:-mb-3 sm:h-[78px] sm:w-[86px]"
                >
                  <img
                    src={presentation.mascot.src}
                    alt={presentation.mascot.alt}
                    draggable={false}
                    className="w-full origin-bottom object-contain drop-shadow-[0_6px_12px_rgba(148,82,126,0.18)]"
                    style={{
                      transform: reducedMotion
                        ? 'translateY(8px)'
                        : isMascotPeeking
                          ? 'translateY(2px)'
                          : 'translateY(34px)',
                      transition: reducedMotion
                        ? 'none'
                        : isMascotPeeking
                          ? 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1)'
                          : 'transform 180ms cubic-bezier(0.23, 1, 0.32, 1)',
                    }}
                  />
                </button>
              )}

              <div className={`flex min-w-0 flex-1 flex-col items-start gap-2 ${presentation?.mascot ? 'lg:flex-row lg:items-center lg:gap-3' : 'sm:flex-row sm:items-center sm:gap-3'}`}>
                <div className="flex shrink-0 items-center gap-2 rounded-full bg-white/90 px-3 py-1 shadow-[0_2px_8px_rgba(35,40,52,0.05)] ring-1 ring-black/[0.04]">
                  <MicroEqualizer
                    active={!reducedMotion && (radioHovered || discHovered)}
                    color={singer.theme.eqColor || '#FB7299'}
                  />
                  {presentation?.catMotifs && (
                    <CatPawIcon className="h-3 w-3 text-[#99385F] opacity-85" />
                  )}
                  <span className="text-[12px] font-medium text-[#342C41]">
                    {singer.radioLabel}
                  </span>
                </div>
                <p className="text-balance text-[13px] leading-relaxed text-[#46394E] sm:text-[13.5px]">
                  {singer.announcement}
                </p>
              </div>
            </div>

            <div className={singer.dossier ? 'relative z-10 flex shrink-0 flex-wrap items-center gap-2 sm:max-lg:flex-col' : 'contents'}>
              {singer.dossier && (
                <DossierCard
                  key={singer.id}
                  singer={singer}
                  dossier={singer.dossier}
                  standingArt={presentation?.standingArt}
                  catMotifs={presentation?.catMotifs}
                  onOpenChange={setDossierOpen}
                  onTriggerHoverChange={setDossierHovered}
                />
              )}
              {singer.spaceUrl ? (
                <motion.a
                  href={singer.spaceUrl}
                  target="_blank"
                  rel="noreferrer"
                  whileHover={{ scale: 1.025 }}
                  whileTap={{ scale: 0.96 }}
                  className="inline-flex shrink-0 items-center justify-center gap-1 self-start rounded-full px-4 py-1.5 text-[12px] font-medium text-white shadow-[0_4px_14px_rgba(59,94,145,0.24)] sm:self-auto"
                  style={{
                    background:
                      singer.theme.ctaGradient || 'linear-gradient(90deg, #FF76A0 0%, #FB7299 100%)',
                  }}
                >
                  <span>{getSpaceCtaLabel(singer.spaceUrl)}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </motion.a>
              ) : singer.uid ? (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.025 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={async () => {
                    const ok = await copyToClipboard(singer.uid);
                    if (ok) {
                      setUidCopied(true);
                      if (uidTimerRef.current) window.clearTimeout(uidTimerRef.current);
                      uidTimerRef.current = window.setTimeout(() => setUidCopied(false), 2000);
                    }
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 self-start rounded-full px-4 py-1.5 text-[12px] font-medium text-white shadow-[0_4px_14px_rgba(59,94,145,0.24)] sm:self-auto"
                  style={{
                    background:
                      singer.theme.ctaGradient || 'linear-gradient(90deg, #FF76A0 0%, #FB7299 100%)',
                  }}
                >
                  {uidCopied ? (
                    <>
                      <Check className="check-pop h-3.5 w-3.5" />
                      <span>已复制 {singer.uid}</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {`${singer.subtitle}${singer.announcement}`.includes('抖音') ? '抖音号' : '主页号'}{' '}
                        {singer.uid}
                      </span>
                      <Copy className="h-3.5 w-3.5 opacity-90" />
                    </>
                  )}
                </motion.button>
              ) : null}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </header>
  );
};
