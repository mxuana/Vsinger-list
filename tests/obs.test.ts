import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  parseObsLayout,
  type ObsLayout,
  type PublicBingoState,
} from '../shared/liveStage';
import {
  parseTrioQuery,
  TRIO_WINDOW_MS,
  trioSlot,
} from '../shared/trio';
import { SINGERS } from '../src/data/singers';
import type { SingerProfile, SongItem } from '../src/types';
import {
  BingoWidget,
  diffBingoTransition,
  getVisibleBingoCell,
} from '../src/components/obs/BingoWidget';
import {
  deriveMarathonView,
  formatElapsedMs,
} from '../src/components/obs/MarathonWidget';
import {
  buildShowcaseQueue,
  SHOWCASE_INTERVAL_MS,
} from '../src/components/obs/ShowcaseWidget';
import {
  computeTrioClock,
  computeTrioRound,
} from '../src/components/obs/TrioWidget';
import {
  nextStageDelayMs,
  reconcileStageSnapshot,
  STAGE_BACKOFF_MS,
  STAGE_POLL_MS,
} from '../src/components/obs/usePublicStage';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) {
      return { format: 'module', source: 'export default "";', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const SAMPLE_SONGS: SongItem[] = [
  { id: 's1', title: '牵丝戏', artist: '银临', lang: 'zh', style: '古风', isFeatured: true },
  { id: 's2', title: '起风了', artist: '买辣椒也用券', lang: 'zh', style: '流行', isNew: true },
  { id: 's3', title: '天后', artist: '陈势安', lang: 'zh', style: '流行' },
  { id: 's4', title: '红昭愿', artist: '音阙诗听', lang: 'zh', style: '古风', isFeatured: true, price: { type: 'sc', label: 'SC ¥30' } },
  { id: 's5', title: '小幸运', artist: '田馥甄', lang: 'zh', style: '流行', isNew: true, price: { type: 'flower' } },
  { id: 's6', title: '稻香', artist: '周杰伦', lang: 'zh', style: '流行' },
  { id: 's7', title: '光年之外', artist: '邓紫棋', lang: 'zh', style: '流行' },
  { id: 's8', title: '孤勇者', artist: '陈奕迅', lang: 'zh', style: '流行' },
  { id: 's9', title: '平凡之路', artist: '朴树', lang: 'zh', style: '流行' },
];

const SAMPLE_SINGER: SingerProfile = {
  ...SINGERS[0],
  songs: SAMPLE_SONGS,
};

test('OBS layouts: all 6 layouts are valid, unknown layouts fall back to card, OBS_SIZES matches spec', async () => {
  const { OBS_SIZES } = await import('../src/components/ObsWidget');
  const expected: Record<ObsLayout, { width: number; height: number }> = {
    card: { width: 524, height: 210 },
    compact: { width: 276, height: 360 },
    showcase: { width: 560, height: 220 },
    trio: { width: 600, height: 320 },
    marathon: { width: 600, height: 200 },
    bingo: { width: 540, height: 600 },
  };
  for (const layout of Object.keys(expected) as ObsLayout[]) {
    assert.equal(parseObsLayout(layout), layout);
    assert.equal(parseObsLayout(` ${layout.toUpperCase()} `), layout);
    assert.deepEqual(OBS_SIZES[layout], expected[layout]);
  }
  assert.equal(parseObsLayout(null), 'card');
  assert.equal(parseObsLayout(''), 'card');
  assert.equal(parseObsLayout('unknown'), 'card');
  assert.equal(parseObsLayout('poster'), 'card');
});

test('ShowcaseWidget queue: 6s interval, interleaves pools, skips empty pools, avoids adjacent duplicates, falls back cleanly', () => {
  assert.equal(SHOWCASE_INTERVAL_MS, 6_000);

  // Full 3-pool catalog
  const full = buildShowcaseQueue(SAMPLE_SONGS);
  assert.ok(full.length >= 6);
  assert.equal(full[0].pool, 'featured');
  assert.equal(full[1].pool, 'new');
  assert.equal(full[2].pool, 'free');
  for (let i = 1; i < full.length; i++) {
    assert.notEqual(full[i].song.id, full[i - 1].song.id, 'no adjacent duplicate songs');
  }
  assert.notEqual(full[full.length - 1].song.id, full[0].song.id, 'no wrap-around adjacent duplicate');

  // Missing featured pool -> skips directly to new + free
  const noFeatured = SAMPLE_SONGS.map((s) => ({ ...s, isFeatured: false }));
  const qNoFeatured = buildShowcaseQueue(noFeatured);
  assert.ok(qNoFeatured.every((e) => e.pool !== 'featured'));
  assert.equal(qNoFeatured[0].pool, 'new');
  assert.equal(qNoFeatured[1].pool, 'free');

  // All three pools empty (all paid, neither featured nor new) -> fallback to full catalog
  const allPaid: SongItem[] = [
    { id: 'p1', title: '付费曲1', lang: 'zh', style: '流行', price: { type: 'captain' } },
    { id: 'p2', title: '付费曲2', lang: 'zh', style: '流行', price: { type: 'sc', label: 'SC ¥50' } },
  ];
  const qFallback = buildShowcaseQueue(allPaid);
  assert.ok(qFallback.length >= 2);
  assert.ok(qFallback.every((e) => e.pool === 'all'));
  assert.deepEqual(
    new Set(qFallback.map((e) => e.song.id)),
    new Set(['p1', 'p2'])
  );

  // Tiny catalogs: 0, 1, and 2 overlapping songs
  assert.deepEqual(buildShowcaseQueue([]), []);
  const oneSong = buildShowcaseQueue([
    { id: 'only', title: '唯一曲', lang: 'zh', style: '流行', isFeatured: true, isNew: true },
  ]);
  assert.equal(oneSong.length, 1);
  assert.equal(oneSong[0].song.id, 'only');

  const twoSongs = buildShowcaseQueue([
    { id: 'a', title: '曲A', lang: 'zh', style: '流行', isFeatured: true, isNew: true },
    { id: 'b', title: '曲B', lang: 'zh', style: '流行' },
  ]);
  assert.ok(twoSongs.length >= 2);
  for (let i = 1; i < twoSongs.length; i++) {
    assert.notEqual(twoSongs[i].song.id, twoSongs[i - 1].song.id);
  }
});

test('TrioWidget timing & round sync: 300s boundary, remaining clock, and QR payload match picked songs', () => {
  assert.equal(TRIO_WINDOW_MS, 300_000);

  const beforeBoundary = computeTrioClock(299_999);
  const atBoundary = computeTrioClock(300_000);
  assert.equal(beforeBoundary.slot, 0);
  assert.equal(beforeBoundary.remainingMs, 1);
  assert.equal(beforeBoundary.formatted, '00:01');
  assert.ok(beforeBoundary.ratio > 0 && beforeBoundary.ratio < 0.001);

  assert.equal(atBoundary.slot, 1);
  assert.equal(atBoundary.remainingMs, 300_000);
  assert.equal(atBoundary.formatted, '05:00');
  assert.equal(atBoundary.ratio, 1);

  const mid = computeTrioClock(300_000 + 125_000);
  assert.equal(mid.slot, 1);
  assert.equal(mid.formatted, '02:55');

  // Round songs & QR payload match strictly, and order of input songs does not alter picks
  const baseUrl = 'https://moxy.vsinglist.top/';
  const roundA = computeTrioRound('moxy', SAMPLE_SONGS, baseUrl, 600_123);
  const roundB = computeTrioRound('moxy', [...SAMPLE_SONGS].reverse(), baseUrl, 600_123);
  assert.equal(roundA.slot, trioSlot(600_123));
  assert.equal(roundA.songs.length, 3);
  assert.deepEqual(
    roundA.songs.map((s) => s.id),
    roundB.songs.map((s) => s.id)
  );
  assert.equal(roundA.qrUrl, roundB.qrUrl);

  const parsed = parseTrioQuery(new URL(roundA.qrUrl).searchParams.get('trio'));
  assert.ok(parsed);
  assert.equal(parsed.singerId, 'moxy');
  assert.equal(parsed.slot, roundA.slot);
  assert.deepEqual(
    parsed.ids,
    roundA.songs.map((s) => s.id)
  );

  // Under 3 songs -> never pads with duplicates
  const tiny = computeTrioRound('moxy', SAMPLE_SONGS.slice(0, 2), baseUrl, 600_123);
  assert.equal(tiny.songs.length, 2);
  assert.equal(new Set(tiny.songs.map((s) => s.id)).size, 2);
});

test('Bingo transition: no replay on initial load, single celebration per new line event, no repeat without new line', () => {
  // Initial hydration with existing completed lines must NOT celebrate or animate
  const initialWithLines = diffBingoTransition(null, 0b000111111);
  assert.equal(initialWithLines.shouldCelebrate, false);
  assert.deepEqual(initialWithLines.newlyCompletedLines, []);
  assert.deepEqual(initialWithLines.newlyStampedCells, []);

  // Stamp without completing a line
  const step1 = diffBingoTransition(0b000000001, 0b000000011);
  assert.equal(step1.shouldCelebrate, false);
  assert.deepEqual(step1.newlyStampedCells, [1]);

  // Same mask poll -> no animation, no celebration
  const same = diffBingoTransition(0b000000111, 0b000000111);
  assert.equal(same.shouldCelebrate, false);
  assert.deepEqual(same.newlyCompletedLines, []);

  // Single flip completing two lines at once (center cell 4 completes row 1 and col 1)
  const beforeDouble = 0b010101010; // cells 1, 3, 5, 7 stamped
  const afterDouble = 0b010111010; // cell 4 stamped -> row [3,4,5] + col [1,4,7]
  const doubleWin = diffBingoTransition(beforeDouble, afterDouble);
  assert.equal(doubleWin.shouldCelebrate, true);
  assert.equal(doubleWin.newlyCompletedLines.length, 2);
  assert.deepEqual(doubleWin.newlyStampedCells, [4]);

  // Unstamping or stamping non-line cell after already having a line -> no repeat celebration
  const extraNonLine = diffBingoTransition(0b000000111, 0b000001111);
  assert.equal(extraNonLine.shouldCelebrate, false);
});

test('Bingo blind-box spoiler protection: unrevealed cells leak ZERO song titles or artists in DOM and aria-label', () => {
  // Case 1: Server already masked unrevealed slots as null
  const maskedBingo: PublicBingoState = {
    q: [0, null, null, null, 4, null, null, null, null],
    mask: (1 << 0) | (1 << 4),
    mode: 'blind',
    live: true,
  };
  // Case 2: Defensive check even if raw indices were accidentally passed in preview
  const unmaskedDefensiveBingo: PublicBingoState = {
    q: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    mask: (1 << 0) | (1 << 4),
    mode: 'blind',
    live: true,
  };

  for (const bingo of [maskedBingo, unmaskedDefensiveBingo]) {
    // Cell helper check
    for (let i = 0; i < 9; i++) {
      const cell = getVisibleBingoCell(bingo, SAMPLE_SONGS, i);
      if (i === 0 || i === 4) {
        assert.equal(cell.revealed, true);
        assert.equal(cell.song?.id, SAMPLE_SONGS[i].id);
      } else {
        assert.equal(cell.revealed, false);
        assert.equal(cell.song, null);
      }
    }

    // Full rendered HTML + aria-label check
    const html = renderToStaticMarkup(
      React.createElement(BingoWidget, {
        singer: SAMPLE_SINGER,
        bingo,
        standalone: true,
      })
    );

    // Revealed cells ARE present
    assert.ok(html.includes(SAMPLE_SONGS[0].title));
    assert.ok(html.includes(SAMPLE_SONGS[4].title));

    // Unrevealed cells MUST NOT appear anywhere in HTML, text, data-*, or aria-label
    for (const hiddenIdx of [1, 2, 3, 5, 6, 7, 8]) {
      const hiddenSong = SAMPLE_SONGS[hiddenIdx];
      assert.equal(
        html.includes(hiddenSong.title),
        false,
        `Blind cell ${hiddenIdx + 1} leaked title "${hiddenSong.title}"`
      );
      if (hiddenSong.artist) {
        assert.equal(
          html.includes(hiddenSong.artist),
          false,
          `Blind cell ${hiddenIdx + 1} leaked artist "${hiddenSong.artist}"`
        );
      }
    }
    assert.ok(html.includes('盲盒 02 待揭晓'));
  }
});

test('Marathon view derivation & stage polling reconciliation helpers', () => {
  const start = 1_000_000;
  const view = deriveMarathonView(
    { q: [0, 1, -1, 3], i: 1, skip: [0], start, end: null, live: true },
    SAMPLE_SONGS,
    start + 125_000
  );
  assert.equal(view.doneCount, 1);
  assert.equal(view.total, 4);
  assert.equal(view.skippedCount, 1);
  assert.equal(view.sungCount, 0);
  assert.equal(view.currentSong?.title, '起风了');
  assert.equal(view.nextRemoved, true);
  assert.equal(view.nextSong, null);
  assert.equal(view.elapsedText, '02:05');
  assert.equal(formatElapsedMs(3_661_000), '1:01:01');

  // Polling backoff & rev monotonicity & version mismatch
  assert.equal(nextStageDelayMs(0), STAGE_POLL_MS);
  assert.equal(nextStageDelayMs(1), STAGE_BACKOFF_MS[0]);
  assert.equal(nextStageDelayMs(2), STAGE_BACKOFF_MS[1]);
  assert.equal(nextStageDelayMs(3), STAGE_BACKOFF_MS[2]);
  assert.equal(nextStageDelayMs(9), STAGE_BACKOFF_MS[2]);

  const snap5 = {
    version: 'moxy.10',
    rev: 5,
    updatedAt: 100,
    state: { m: null, b: null },
  };
  assert.equal(
    reconcileStageSnapshot(snap5, { ...snap5, rev: 4 }, 'moxy.10').kind,
    'ignore'
  );
  assert.equal(
    reconcileStageSnapshot(snap5, { ...snap5, rev: 6 }, 'moxy.10').kind,
    'accept'
  );
  assert.deepEqual(
    reconcileStageSnapshot(snap5, { ...snap5, version: 'moxy.11', rev: 6 }, 'moxy.10'),
    { kind: 'mismatch', serverVersion: 'moxy.11' }
  );
  // Standalone live OBS must NOT accept stage indices before authoritative catalog version arrives
  assert.deepEqual(
    reconcileStageSnapshot(null, snap5, '', true),
    { kind: 'mismatch', serverVersion: 'moxy.10' }
  );
});

test('Mix row layout: .mix-add-btn stays in-flow (no negative right overflow clipped by content-visibility)', () => {
  const mixCss = readFileSync(join(process.cwd(), 'src/components/mix/mix.css'), 'utf8');
  assert.equal(/\.mix-add-btn[\s\S]*?right\s*:\s*-/.test(mixCss), false, '.mix-add-btn must not use negative right offset');
});

test('Public bundle isolation: OBS source files contain zero forbidden keywords', () => {
  const forbidden =
    /studio|admin|login|editMode|selectMode|\/api\/password|__Host-vs_|X-CSRF-Token|\/api\/(me|session)|后台|登录|管理|工作台|保存并发布/i;
  const targets = [
    join(process.cwd(), 'src/components/ObsWidget.tsx'),
    ...readdirSync(join(process.cwd(), 'src/components/obs')).map((f) =>
      join(process.cwd(), 'src/components/obs', f)
    ),
  ];
  for (const file of targets) {
    const content = readFileSync(file, 'utf8');
    const hit = (file + '\n' + content).match(forbidden);
    assert.equal(hit, null, `${file} contains forbidden token: ${hit?.[0]}`);
  }
});
