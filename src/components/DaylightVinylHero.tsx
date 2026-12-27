import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { DossierCard } from './DossierCard';
import { SingerProfile } from '../types';

interface DaylightVinylHeroProps {
  singer: SingerProfile;
  topBar: React.ReactNode;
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
export const DaylightVinylHero: React.FC<DaylightVinylHeroProps> = ({ singer, topBar }) => {
  const heroRef = useRef<HTMLElement | null>(null);
  const [discHovered, setDiscHovered] = useState(false);
  const [radioHovered, setRadioHovered] = useState(false);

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

      {/* Ambient Canvas: Overcast Rain vs Sunlit Caustic */}
      {singer.theme.ambientEffect === 'rain' ? (
        <OvercastRainCanvas />
      ) : (
        <SunlitCausticCanvas colors={singer.theme.causticColors} />
      )}

      <div className="relative z-10 mx-auto max-w-[1160px] px-5 pt-5 pb-6 sm:px-8 sm:pt-7 sm:pb-8">
        {/* Top Navigation Row */}
        {topBar}

        {/* Album Stage: Left Editorial Identity + Right Floating Pearl CD with Silver Tonearm */}
        <div className="mt-6 flex flex-col-reverse items-center justify-between gap-6 sm:mt-8 sm:flex-row sm:items-center sm:gap-12">
          <div className="w-full text-center sm:w-[54%] sm:text-left">
            <KineticTitle text={singer.name} singerId={singer.id} />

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

          {/* Right: Pearl CD Disc + Curved Micro-Engraving + Ultra-Fine Silver Tonearm */}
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
                  style={{ animationDuration: '52s' }}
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
            className="mt-7 flex flex-col justify-between gap-3 rounded-2xl px-4 py-3 backdrop-blur-md transition-shadow duration-300 sm:flex-row sm:items-center sm:px-5"
            style={{
              background: 'rgba(255, 255, 255, 0.56)',
              boxShadow:
                '0 10px 32px rgba(98, 127, 206, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            }}
          >
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex shrink-0 items-center gap-2 rounded-full bg-white/85 px-3 py-1 shadow-[0_2px_8px_rgba(35,40,52,0.04)]">
                <MicroEqualizer
                  active={radioHovered || discHovered}
                  color={singer.theme.eqColor || '#FB7299'}
                />
                <span className="text-[12px] font-medium text-[#343846]">
                  {singer.radioLabel}
                </span>
              </div>
              <p className="text-balance text-[13px] leading-relaxed text-[#3B3F4D] sm:text-[13.5px]">
                {singer.announcement}
              </p>
            </div>

            <div className={singer.dossier ? 'flex shrink-0 flex-wrap items-center gap-2 sm:max-lg:flex-col' : 'contents'}>
              {singer.dossier && <DossierCard key={singer.id} singer={singer} dossier={singer.dossier} />}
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
                <span>{singer.spaceUrl.startsWith('https://space.bilibili.com/') ? 'B站主页' : 'B站直播间'}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </motion.a>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </header>
  );
};
