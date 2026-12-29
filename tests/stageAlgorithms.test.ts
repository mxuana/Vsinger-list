import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SINGERS } from '../src/data/singers';
import type { SongItem } from '../src/types';
import {
  BINGO_LINES,
  bingoLines,
  parseObsLayout,
  publicStage,
  resolveStageSong,
  type StageSnapshot,
} from '../shared/liveStage';
import {
  TRIO_WINDOW_MS,
  buildTrioUrl,
  parseTrioQuery,
  pickTrio,
  trioSlot,
} from '../shared/trio';
import {
  generateBingo,
  generateMarathon,
  stagePool,
} from '../shared/stageGenerator';
import { addedSongs } from '../shared/releaseDiff';
import { paginateSongbook } from '../shared/songbookPagination';
import { MiniZip } from '../shared/miniZip';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('marathon generator supports 30/50/100/custom counts with zero duplicates and honest shortage cap', () => {
  const pool = SINGERS[1].songs; // koi: 1004 songs
  for (const count of [1, 30, 50, 100, 150, 200]) {
    const picked = generateMarathon(pool, count, [], seededRandom(100 + count));
    assert.equal(picked.length, count);
    assert.equal(new Set(picked.map((s) => s.id)).size, count);
  }

  // Never duplicates when pool is smaller than requested count
  const smallPool = SINGERS[0].songs.slice(0, 12);
  const capped = generateMarathon(smallPool, 50, [], seededRandom(42));
  assert.equal(capped.length, 12);
  assert.equal(new Set(capped.map((s) => s.id)).size, 12);
});

test('stagePool keeps all 417 ordinary Linsuyue songs and excludes captain-only Moxy tracks', () => {
  const options = { styles: [], freeOnly: false, excludeSc: true, excludeHighTier: true };
  const moon = SINGERS.find(s => s.id === 'linsuyue')!.songs;
  assert.equal(moon.length, 444);
  assert.equal(stagePool(moon, options).length, 417);
  const moxy = SINGERS.find(s => s.id === 'moxy')!.songs;
  const captain = moxy.filter(s => s.price?.type === 'captain' && !s.prices);
  assert.ok(captain.length);
  assert.deepEqual(stagePool(captain, options), []);
});

test('stagePool filters styles, free-only, SC and high-tier multi-badge songs strictly; pinned songs stay on top', () => {
  const customSongs: SongItem[] = [
    { id: 'free-pop', title: '免费流行', lang: 'zh', style: '流行' },
    { id: 'flower-pop', title: '小花花流行', lang: 'zh', style: '流行', price: { type: 'flower' } },
    { id: 'sc-pop', title: 'SC曲', lang: 'zh', style: '流行', price: { type: 'sc', label: 'SC ¥30' } },
    {
      id: 'multi-captain',
      title: '多标签含舰长',
      lang: 'zh',
      style: '流行',
      price: { type: 'flower' },
      prices: [{ type: 'flower' }, { type: 'captain' }],
    },
    {
      id: 'multi-sc-admiral',
      title: 'SC加提督',
      lang: 'zh',
      style: '古风',
      price: { type: 'sc', label: 'SC ¥50' },
      prices: [{ type: 'sc', label: 'SC ¥50' }, { type: 'admiral' }],
    },
    { id: 'gov-gf', title: '总督古风', lang: 'zh', style: '古风', price: { type: 'governor' } },
    { id: 'free-gf', title: '免费古风', lang: 'zh', style: '古风' },
  ];

  const freeOnly = stagePool(customSongs, {
    styles: [],
    freeOnly: true,
    excludeSc: false,
    excludeHighTier: false,
  });
  assert.deepEqual(
    freeOnly.map((s) => s.id),
    ['free-pop', 'free-gf']
  );

  const noScOrHigh = stagePool(customSongs, {
    styles: [],
    freeOnly: false,
    excludeSc: true,
    excludeHighTier: true,
  });
  assert.deepEqual(
    noScOrHigh.map((s) => s.id),
    ['free-pop', 'flower-pop', 'multi-captain', 'free-gf']
  );

  const onlyPopNoHigh = stagePool(customSongs, {
    styles: ['流行'],
    freeOnly: false,
    excludeSc: false,
    excludeHighTier: true,
  });
  assert.deepEqual(
    onlyPopNoHigh.map((s) => s.id),
    ['free-pop', 'flower-pop', 'sc-pop', 'multi-captain']
  );

  // Pinned songs are deduplicated, kept in order at the top, and out-of-pool pins are skipped
  const generated = generateMarathon(
    onlyPopNoHigh,
    3,
    ['sc-pop', 'gov-gf', 'sc-pop', 'flower-pop'],
    seededRandom(7)
  );
  assert.deepEqual(
    generated.map((s) => s.id),
    ['sc-pop', 'flower-pop', 'free-pop']
  );

  // generateBingo picks 9 unique songs when pool >= 9
  const bingo9 = generateBingo(SINGERS[0].songs, seededRandom(99));
  assert.equal(bingo9.length, 9);
  assert.equal(new Set(bingo9.map((s) => s.id)).size, 9);
});

test('bingoLines matches all 8 winning lines across all 512 bitmasks (0..511)', () => {
  assert.equal(BINGO_LINES.length, 8);
  const expectedLineMasks = [
    0b000000111,
    0b000111000,
    0b111000000,
    0b001001001,
    0b010010010,
    0b100100100,
    0b100010001,
    0b001010100,
  ];
  for (let mask = 0; mask < 512; mask++) {
    const ref = expectedLineMasks.filter((line) => (mask & line) === line);
    assert.deepEqual(bingoLines(mask), ref, `mask=${mask}`);
  }
  assert.equal(bingoLines(0).length, 0);
  assert.equal(bingoLines(0b111111111).length, 8);
});

test('publicStage hides non-live modes and redacts unrevealed blind bingo cells', () => {
  const snapshot: StageSnapshot = {
    version: 'koi.5',
    rev: 4,
    updatedAt: 1700000000,
    state: {
      m: { q: [1, 2, 3], i: 1, skip: [], start: 1000, end: null, live: false },
      b: { q: [10, 11, 12, 13, 14, 15, 16, 17, 18], mask: 0b000010101, mode: 'blind', live: true },
    },
  };
  const pub = publicStage(snapshot);
  assert.equal(pub.state.m, null);
  assert.ok(pub.state.b);
  assert.deepEqual(pub.state.b.q, [10, null, 12, null, 14, null, null, null, null]);

  assert.equal(parseObsLayout(null), 'card');
  assert.equal(parseObsLayout('BINGO'), 'bingo');
  assert.equal(parseObsLayout('unknown'), 'card');
  assert.equal(resolveStageSong(SINGERS[0].songs, null), null);
  assert.equal(resolveStageSong(SINGERS[0].songs, -1), null);
  assert.equal(resolveStageSong(SINGERS[0].songs, 0)?.id, SINGERS[0].songs[0].id);
});

test('trio selection is deterministic regardless of input order and splits windows at 300,000ms', () => {
  assert.equal(TRIO_WINDOW_MS, 300_000);
  assert.equal(trioSlot(0), 0);
  assert.equal(trioSlot(299_999), 0);
  assert.equal(trioSlot(300_000), 1);

  const songs = SINGERS[1].songs;
  const reversed = songs.slice().reverse();
  const a = pickTrio('koi', songs, 12345);
  const b = pickTrio('koi', reversed, 12345);
  assert.equal(a.length, 3);
  assert.deepEqual(
    a.map((s) => s.id),
    b.map((s) => s.id)
  );
  assert.equal(new Set(a.map((s) => s.id)).size, 3);

  // Small catalog (<3 songs) does not duplicate
  assert.equal(pickTrio('tiny', songs.slice(0, 2), 99).length, 2);

  // URL roundtrip & invalid rejection
  const url = buildTrioUrl('https://linsang.vsinglist.top/', {
    singerId: 'koi',
    slot: 12345,
    ids: a.map((s) => s.id),
  });
  const parsed = parseTrioQuery(new URL(url).searchParams.get('trio'));
  assert.deepEqual(parsed, {
    singerId: 'koi',
    slot: 12345,
    ids: a.map((s) => s.id),
  });
  assert.equal(parseTrioQuery('2.koi.1.a'), null);
  assert.equal(parseTrioQuery('1.koi.-1.a'), null);
  assert.equal(parseTrioQuery('1.koi.1'), null);
});

test('addedSongs uses stable song ID diff and ignores renames, price edits and reordering', () => {
  const before: SongItem[] = [
    { id: 's1', title: '旧歌名', artist: 'A', lang: 'zh', style: '流行' },
    { id: 's2', title: '保持不变', artist: 'B', lang: 'zh', style: '古风', price: { type: 'flower' } },
    { id: 's3', title: '即将移除', lang: 'zh', style: '民谣' },
  ];
  const after: SongItem[] = [
    { id: 's2', title: '保持不变', artist: 'B', lang: 'zh', style: '古风', price: { type: 'captain' } },
    { id: 's4', title: '新歌一号', artist: 'C', lang: 'zh', style: '流行', isNew: true },
    { id: 's1', title: '改过名字的旧歌', artist: 'A新', lang: 'zh', style: '流行' },
    { id: 's5', title: '新歌二号', lang: 'ja', style: '动漫' },
  ];
  assert.deepEqual(
    addedSongs(before, after).map((s) => s.id),
    ['s4', 's5']
  );
});

test('release report pagination covers every selected song without loss and MiniZip bundles cover, pages and UTF-8 copy', async () => {
  const selected = SINGERS[2].songs.slice(0, 65);
  const pages = paginateSongbook(selected, {
    format: '3:4',
    mode: 'style',
    showNotice: false,
  });
  const flattened = pages.flatMap((p) => p.sections.flatMap((s) => s.rows.flat()));
  assert.equal(flattened.length, selected.length);
  assert.equal(new Set(flattened.map((s) => s.id)).size, selected.length);

  const zip = new MiniZip();
  await zip.add('00-新歌到货.png', new Blob([new Uint8Array([137, 80, 78, 71])]));
  for (let i = 0; i < pages.length; i++) {
    await zip.add(`${String(i + 1).padStart(2, '0')}-新歌单.png`, new Blob([new Uint8Array([1, 2, i])]));
  }
  const copy = '林粟月sky 歌单上新啦！本次共新增 65 首曲目。';
  await zip.add('动态文案.txt', new Blob([copy], { type: 'text/plain;charset=utf-8' }));

  const archive = Buffer.from(await zip.finish().arrayBuffer());
  const expectedNames = [
    '00-新歌到货.png',
    ...pages.map((_, i) => `${String(i + 1).padStart(2, '0')}-新歌单.png`),
    '动态文案.txt',
  ];
  for (const name of expectedNames) {
    assert.ok(archive.includes(Buffer.from(name, 'utf8')), `missing entry ${name}`);
  }
  assert.ok(archive.includes(Buffer.from(copy, 'utf8')));
});
