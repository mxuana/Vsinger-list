import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 as referenceCrc } from 'node:zlib';
import { SINGERS } from '../src/data/singers';
import { paginateSongbook, songbookLayouts } from '../shared/songbookPagination';
import { crc32, MiniZip } from '../shared/miniZip';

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
  await assert.rejects(zip.add('../bad', new Blob()));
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
