import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 as referenceCrc } from 'node:zlib';
import { SINGERS } from '../src/data/singers';
import { paginateSongbook, songbookLayouts } from '../shared/songbookPagination';
import { crc32, MiniZip } from '../shared/miniZip';
import { drawSongbookPage, loadSongbookAssets } from '../shared/songbookCanvas';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from '../shared/badges';
import { avatarProxyUrl, drawRoundedRectPath, sanitizeFilename } from '../shared/canvasUtils';
import { createTimeoutSignal, safeLoadFonts, throwIfSignalAborted } from '../shared/abort';

for (const singer of SINGERS) {
  test(`songbook preserves ${singer.name} tracks, order, chapters and footer space in both formats`, () => {
    const { songs } = singer;
    assert.equal(songs.length, { moxy: 192, tangyu: 376, linsuyue: 444, koi: 1004 }[singer.id]);
    const styles = [...new Set(songs.map(s => s.style))];
    const grouped = styles.flatMap(style => songs.filter(s => s.style === style));
    for (const mode of ['length', 'style'] as const) {
      for (const format of ['3:4', '16:9'] as const) {
        for (const showNotice of [true, false]) {
          const l = songbookLayouts[format];
          const pages = paginateSongbook(songs, { format, mode, showNotice });
          const seen = new Set<string>();
          const ids: string[] = [];
          assert.ok(pages.length > 1);
          for (const [i, p] of pages.entries()) {
            assert.equal(p.top, i ? l.continuation : l.cover + (showNotice ? l.notice : 0));
            assert.equal(p.start, ids.length + 1);
            let used = 0;
            for (const section of p.sections) {
              const { style, rows } = section;
              assert.ok(rows.length > 0);
              if (mode === 'style') {
                assert.ok(style);
                assert.equal(section.continued, seen.has(style));
                seen.add(style);
                assert.ok(rows.flat().every(s => s.style === style));
                used += l.heading;
                assert.ok(p.top + used + 2 * l.row <= l.height - l.footer);
                if (songs.filter(s => s.style === style).length > l.columns) assert.ok(rows.length >= 2);
              } else {
                assert.equal(style, null);
                assert.equal(section.continued, false);
              }
              for (const row of rows) {
                assert.ok(row.length >= 1 && row.length <= l.columns);
                used += l.row;
                ids.push(...row.map(s => s.id));
              }
            }
            assert.equal(p.end, ids.length);
            assert.equal(p.used, used);
            assert.ok(p.top + used <= l.height - l.footer);
          }
          assert.deepEqual(ids, (mode === 'length' ? songs : grouped).map(s => s.id));
          assert.equal(new Set(ids).size, songs.length);
          assert.ok(pages.at(-1)!.used >= (l.height - l.footer - l.continuation) / 2);
        }
      }
    }
  });
}

test('boundary breaks move whole short chapters and rebalance a one-song tail', () => {
  const options = { mode: 'style', format: '3:4', showNotice: true } as const;
  const tracks = Array.from({ length: 46 }, (_, i) => ({
    ...SINGERS[0].songs[i], title: '极长歌名'.repeat(50), style: i < 39 ? 'A' : 'B',
  }));
  assert.deepEqual(paginateSongbook([], options), []);
  const single = paginateSongbook(tracks.slice(0, 1), options);
  assert.equal(single.length, 1);
  assert.equal(single[0].end, 1);
  const chapters = paginateSongbook(tracks, options);
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].sections.length, 1);
  assert.equal(chapters[1].sections.at(-1)!.style, 'B');
  assert.equal(chapters[1].sections.at(-1)!.rows.length, 3);
  const balanced = paginateSongbook(tracks, { ...options, mode: 'length' });
  assert.equal(balanced.length, 2);
  assert.ok(balanced[0].end >= 18 && balanced[0].end <= 24);
  assert.equal(balanced[1].end, 46);
});

test('short genres and long continuations respect the two-row threshold at every boundary', () => {
  for (const format of ['3:4', '16:9'] as const) {
    const layout = songbookLayouts[format];
    for (let length = 1; length <= 120; length++) {
      const songs = Array.from({ length }, (_, i) => ({
        ...SINGERS[0].songs[i], style: i < 4 ? 'short' + i : i < length - 1 ? 'long' : 'last',
      }));
      const pages = paginateSongbook(songs, { format, mode: 'style', showNotice: true });
      assert.deepEqual(pages.flatMap(p => p.sections.flatMap(s => s.rows.flat())), songs);
      for (const page of pages) {
        let y = page.top;
        for (const section of page.sections) {
          y += layout.heading;
          assert.ok(y + 2 * layout.row <= layout.height - layout.footer);
          if (section.continued) assert.ok(section.rows.length >= 2);
          y += section.rows.length * layout.row;
        }
        assert.ok(y <= layout.height - layout.footer);
      }
    }
  }
});

test('Store ZIP local entries, directory, CRC32, UTF-8 and offsets interoperate', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
  const zip = new MiniZip();
  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(zip.add('cancelled', new Blob(), cancelled.signal), { name: 'AbortError' });
  await assert.rejects(zip.add('界'.repeat(22000), new Blob()));
  const entries = [
    ['酸奶_歌单套图_01of02.png', Buffer.from([137, 80, 78, 71, 0, 255])],
    ['霖桑🎵_歌单套图_02of02.png', Buffer.from('另一张图片')],
  ] as const;
  for (const [name, bytes] of entries) await zip.add(name, new Blob([bytes]));
  const file = zip.finish();
  assert.equal(file.type, 'application/zip');
  const data = Buffer.from(await file.arrayBuffer());
  const end = data.length - 22;
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  assert.equal(data.readUInt16LE(end + 10), entries.length);
  const directory = data.readUInt32LE(end + 16);
  assert.equal(directory + data.readUInt32LE(end + 12), end);
  let local = 0, central = directory;
  for (const [name, bytes] of entries) {
    assert.equal(data.readUInt32LE(local), 0x04034b50);
    assert.equal(data.readUInt32LE(central), 0x02014b50);
    assert.equal(data.readUInt32LE(central + 42), local);
    assert.equal(data.readUInt16LE(local + 6), 0x0800);
    assert.equal(data.readUInt16LE(local + 8), 0);
    assert.equal(data.readUInt32LE(local + 14), referenceCrc(bytes));
    assert.equal(data.readUInt32LE(local + 18), bytes.length);
    assert.equal(data.readUInt32LE(local + 22), bytes.length);
    assert.deepEqual(data.subarray(local + 4, local + 30), data.subarray(central + 6, central + 32));
    const size = data.readUInt16LE(local + 26);
    assert.equal(data.toString('utf8', local + 30, local + 30 + size), name);
    assert.equal(data.toString('utf8', central + 46, central + 46 + size), name);
    local += 30 + size;
    assert.deepEqual(data.subarray(local, local + bytes.length), bytes);
    local += bytes.length;
    central += 46 + size;
  }
  assert.equal(local, directory);
  assert.equal(central, end);
});

test('unsafe export names become flat ZIP entries and avatar keys change without leaking URLs', async () => {
  assert.equal(sanitizeFilename(' .歌/手\\名:*?"<>|\x00\x1f. '), '歌_手_名_________');
  for (const raw of ['.', '..', '', '   . . ']) assert.equal(sanitizeFilename(raw, '歌曲'), '歌曲');
  const zip = new MiniZip();
  await zip.add('../歌:手.png', new Blob());
  const bytes = Buffer.from(await zip.finish().arrayBuffer());
  assert.equal(bytes.toString('utf8', 30, 30 + bytes.readUInt16LE(26)), '_歌_手.png');
  const url = avatarProxyUrl('a/b', 'https://cdn.example/a');
  assert.match(url, /^\/api\/avatar\/a%2Fb\?v=[0-9a-f]{8}$/);
  assert.notEqual(url, avatarProxyUrl('a/b', 'https://cdn.example/b'));
});

test('portable timeout, cancellation, font fallback and rounded corners work without modern helpers', async () => {
  const external = new AbortController();
  const active = createTimeoutSignal(1000, external.signal);
  const detached = createTimeoutSignal(1, external.signal);
  detached.cleanup();
  external.abort();
  assert.throws(() => throwIfSignalAborted(active.signal), { name: 'AbortError' });
  assert.ok(createTimeoutSignal(1000, external.signal).signal.aborted);
  const timed = createTimeoutSignal(1);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(timed.signal.aborted);
  assert.equal(detached.signal.aborted, false);
  await safeLoadFonts(['500 14px sans-serif']);
  const radii: number[] = [];
  const ctx = {
    moveTo() {}, closePath() {},
    arcTo(...args: number[]) { radii.push(args[4]); },
  } as CanvasRenderingContext2D;
  drawRoundedRectPath(ctx, 0, 0, 100, 40, [1, 2, 3, 4]);
  drawRoundedRectPath(ctx, 0, 0, 100, 40, 50);
  assert.deepEqual(radii, [2, 3, 4, 1, 20, 20, 20, 20]);
});

test('songbook keeps seven-digit SC, all legend icons and the full note inside both formats', async () => {
  const songs = [{
    ...SINGERS[0].songs[0], isNew: true, isFeatured: true,
    prices: ALL_BADGE_TYPES.map(type => ({ type, label: type === 'sc' ? 'SC ¥9999999' : undefined })),
  }];
  const singer = { ...SINGERS[0], avatar: '', songs };
  const assets = await loadSongbookAssets(singer, 'https://example.org', new AbortController().signal);
  assert.ok(assets.qr.getModuleCount() > 0);
  for (const type of ALL_BADGE_TYPES) assets.icons.set(type, {} as HTMLImageElement);
  for (const format of ['3:4', '16:9'] as const) {
    const options = {
      format, mode: 'length' as const, singer, songs, showNotice: true, showArtist: true,
      visibleBadges: new Set(ALL_BADGE_TYPES), showNewTag: true, showFeaturedTag: true,
      legendNote: '仅展示部分礼物标识，点歌条件以直播间公告为准。'.repeat(3),
    };
    const pages = paginateSongbook(songs, options);
    const layout = songbookLayouts[format];
    const margin = format === '3:4' ? 38 : 48;
    const right = layout.width - margin;
    const texts: string[] = [];
    let icons = 0;
    const gradient = () => ({ addColorStop() {} });
    const ctx = {
      setTransform() {}, fillRect() {}, beginPath() {}, save() {}, restore() {}, arc() {}, clip() {}, fill() {},
      createLinearGradient: gradient, createRadialGradient: gradient,
      measureText: (s: string) => ({ width: Array.from(s).length * 15 }),
      fillText(text: string, x: number, y: number, width: number) {
        if (y > layout.cover + 40 && y < pages[0].top || text.startsWith('¥')) {
          assert.ok(x >= margin && width > 0 && x + width <= right + 0.01, text);
          texts.push(text);
        }
      },
      drawImage(_icon: unknown, x: number, y: number, w: number) {
        assert.ok(x >= margin && x + w <= right + 0.01);
        if (y < pages[0].top) icons++;
      },
    };
    drawSongbookPage({ getContext: () => ctx } as unknown as HTMLCanvasElement, options, pages, 0, assets);
    assert.equal(icons, ALL_BADGE_TYPES.length);
    assert.ok(texts.includes('¥9999999'));
    assert.ok(texts.includes(options.legendNote));
    for (const type of ALL_BADGE_TYPES) assert.ok(texts.includes(BILI_BADGE_META[type].name));
  }
});
