import assert from 'node:assert/strict';
import { test } from 'node:test';
import { performance } from 'node:perf_hooks';
import {
  buildMixQrUrl,
  buildMixUrl,
  MIX_MAX_NOTE_CHARS,
  MIX_MAX_SONGS,
  parseMixHash,
  truncateUnicode,
  sanitizeMixNoteInput,
} from '../shared/mixLink';
import { buildSongMatchIndex } from '../shared/songMatch';
import {
  addManyMixEntries,
  moveMixEntry,
  normalizeMixState,
  toggleMixEntry,
  toggleMixRequested,
  type MixState,
} from '../src/components/mix/useMix';
import { KOI_SONGS } from '../src/data/koiSongs';
import type { SongItem } from '../src/types';

test('mix state supports 1–12 boundary, dedupe, remove, reorder, and requested toggle', () => {
  let state: MixState = { entries: [], note: '' };

  for (let i = 1; i <= MIX_MAX_SONGS; i++) {
    const res = toggleMixEntry(state, `song-${i}`);
    assert.equal(res.action, 'added');
    state = res.next;
  }
  assert.equal(state.entries.length, 12);

  // 13th entry rejected cleanly
  const overflow = toggleMixEntry(state, 'song-13');
  assert.equal(overflow.action, 'full');
  assert.equal(overflow.next.entries.length, 12);

  // Toggle existing removes it
  const removed = toggleMixEntry(state, 'song-2');
  assert.equal(removed.action, 'removed');
  state = removed.next;
  assert.equal(state.entries.length, 11);
  assert.ok(!state.entries.some((e) => e.id === 'song-2'));

  // Reorder up & down with bounds clamping
  state = moveMixEntry(state, 0, -1);
  assert.equal(state.entries[0].id, 'song-1');
  state = moveMixEntry(state, 0, 1);
  assert.equal(state.entries[0].id, 'song-3');
  assert.equal(state.entries[1].id, 'song-1');

  // Toggle requested mark
  state = toggleMixRequested(state, 'song-1');
  assert.equal(state.entries.find((e) => e.id === 'song-1')?.requested, true);
  state = toggleMixRequested(state, 'song-1');
  assert.equal(state.entries.find((e) => e.id === 'song-1')?.requested, false);

  // addMany dedupes existing, respects 12-cap, and reports overflow accurately
  const batch = addManyMixEntries(state, ['song-1', 'song-new-1', 'song-new-2', 'song-new-3'], '给朋友的磁带');
  assert.equal(batch.added, 1);
  assert.equal(batch.skippedExisting, 1);
  assert.equal(batch.overflow, 2);
  assert.equal(batch.next.entries.length, 12);
  assert.equal(batch.next.note, '给朋友的磁带');

  // normalizeMixState deduplicates & enforces bounds
  const normalized = normalizeMixState({
    entries: [
      { id: 'a', requested: true },
      { id: 'a', requested: false },
      { id: 'bad id with space', requested: false },
      ...Array.from({ length: 15 }, (_, idx) => ({ id: `k-${idx}`, requested: false })),
    ],
    note: '🎵'.repeat(80),
  });
  assert.equal(normalized.entries.length, 12);
  assert.equal(normalized.entries[0].id, 'a');
  assert.equal(normalized.entries[0].requested, true);
  assert.equal(Array.from(normalized.note).length, MIX_MAX_NOTE_CHARS);
});

test('mixLink round-trips Chinese, English, Japanese, and Emoji notes up to 60 Unicode chars', () => {
  const note = '下雨天最爱的歌单🌧️✨ Daylight Mix · 君の名は 🎶';
  const url = buildMixUrl('https://linsang.vsinglist.top/', {
    singerId: 'koi',
    ids: ['koi-1', 'koi-2', 'koi-1', 'koi-3'],
    note,
  });
  const parsedUrl = new URL(url);
  assert.equal(parsedUrl.origin, 'https://linsang.vsinglist.top');
  assert.equal(parsedUrl.search, '');
  assert.ok(parsedUrl.hash.startsWith('#mix=1.koi.koi-1,koi-2,koi-3.'));

  const payload = parseMixHash(parsedUrl.hash);
  assert.deepEqual(payload, {
    singerId: 'koi',
    ids: ['koi-1', 'koi-2', 'koi-3'],
    note,
  });

  // Exact 60-character Unicode boundary including surrogate-pair emoji
  const sixtyEmoji = '🎧'.repeat(60);
  const url60 = buildMixUrl('https://moxy.vsinglist.top', {
    singerId: 'moxy',
    ids: ['moxy-1'],
    note: sixtyEmoji + '多余字符',
  });
  const parsed60 = parseMixHash(new URL(url60).hash);
  assert.ok(parsed60);
  assert.equal(parsed60.note, sixtyEmoji);
  assert.equal(Array.from(parsed60.note).length, 60);

  // Empty note omits 4th segment cleanly and round-trips
  const noNoteUrl = buildMixUrl('https://moxy.vsinglist.top/', {
    singerId: 'moxy',
    ids: ['moxy-1'],
    note: '   ',
  });
  assert.equal(new URL(noNoteUrl).hash, '#mix=1.moxy.moxy-1');
  assert.deepEqual(parseMixHash(new URL(noNoteUrl).hash), {
    singerId: 'moxy',
    ids: ['moxy-1'],
    note: '',
  });

  // QR short URL drops note only when full URL exceeds QR capacity
  const longIds = Array.from({ length: 12 }, (_, i) => `12345678-1234-4123-8123-1234567890${String(i).padStart(2, '0')}`);
  const qrCompact = buildMixQrUrl('https://linsang.vsinglist.top/', {
    singerId: 'koi',
    ids: longIds,
    note: '一首首轻轻唱给你听，愿微雨阴天的窗边也有温暖回响。',
  });
  assert.equal(qrCompact.noteOmitted, true);
  const parsedQr = parseMixHash(new URL(qrCompact.url).hash);
  assert.deepEqual(parsedQr?.ids, longIds);
  assert.equal(parsedQr?.note, '');
});

test('parseMixHash safely rejects malformed encoding, over-limit payloads, unknown versions, and invalid IDs', () => {
  // Unknown version
  assert.equal(parseMixHash('#mix=2.koi.koi-1'), null);
  // Empty or non-mix hash
  assert.equal(parseMixHash(''), null);
  assert.equal(parseMixHash('#poster=1'), null);
  assert.equal(parseMixHash('#koi'), null);
  // Too many IDs (> 12)
  const thirteenIds = Array.from({ length: 13 }, (_, i) => `id-${i}`).join(',');
  assert.equal(parseMixHash(`#mix=1.koi.${thirteenIds}`), null);
  // Invalid ID characters
  assert.equal(parseMixHash('#mix=1.koi.bad id,ok-1'), null);
  assert.equal(parseMixHash('#mix=1.koi.ok-1,../hack'), null);
  assert.equal(parseMixHash('#mix=1.bad/singer.ok-1'), null);
  // Malformed base64url characters or invalid length (mod 4 === 1)
  assert.equal(parseMixHash('#mix=1.koi.koi-1.!!!invalid!!!'), null);
  assert.equal(parseMixHash('#mix=1.koi.koi-1.a'), null);
  // Invalid UTF-8 byte sequence (0xFF 0xFE -> /+4 -> _-4 in base64url)
  assert.equal(parseMixHash('#mix=1.koi.koi-1.__4'), null);
  // Over-limit note (> 60 chars encoded directly)
  const overNoteB64 = Buffer.from('a'.repeat(61), 'utf8').toString('base64url');
  assert.equal(parseMixHash(`#mix=1.koi.koi-1.${overNoteB64}`), null);
  // Over-limit total hash length
  assert.equal(parseMixHash('#mix=1.koi.' + 'a'.repeat(2000)), null);
  // Helper check
  assert.equal(truncateUnicode('hello\u0000world', 60), 'helloworld');
});

test('songMatch handles NetEase/QQ/numbered/slash/bookmark/mixed text accurately', () => {
  const catalog: SongItem[] = [
    { id: 's1', title: '天后', artist: '陈势安', lang: 'zh', style: '流行' },
    { id: 's2', title: '想你', artist: '吴亦凡/赵丽颖', lang: 'zh', style: '流行' },
    { id: 's3', title: '后来', artist: '刘若英', lang: 'zh', style: '流行' },
    { id: 's4', title: 'Love Story', artist: 'Taylor Swift', lang: 'en', style: '英文' },
    { id: 's5', title: '青花瓷', artist: '周杰伦', lang: 'zh', style: '古风' },
    { id: 's6', title: '泡沫', artist: 'G.E.M.邓紫棋', lang: 'zh', style: '流行' },
    { id: 's7', title: '追', artist: '陈壹千', lang: 'zh', style: '流行' },
    { id: 's8', title: '追', artist: '张靓颖', lang: 'zh', style: '流行' },
    { id: 's9', title: 'Love', artist: 'Keyshia Cole', lang: 'en', style: '英文' },
    { id: 's10', title: '起风了', artist: '买辣椒也用券', lang: 'zh', style: '流行' },
  ];

  const index = buildSongMatchIndex(catalog);

  // 1. Numbered + 《》 + artist
  const r1 = index.match('01.《天后》- 陈势安');
  assert.deepEqual(r1.exact.map((h) => h.song.id), ['s1']);
  assert.equal(r1.possible.length, 0);

  // 2. Artist / Title slash format
  const r2 = index.match('陈势安 / 天后');
  assert.deepEqual(r2.exact.map((h) => h.song.id), ['s1']);
  assert.equal(r2.possible.length, 0);

  // 3. NetEase share copy with URL
  const r3 = index.match('网易云音乐分享《天后》 https://music.163.com/song?id=12345');
  assert.deepEqual(r3.exact.map((h) => h.song.id), ['s1']);

  // 4. QQ Music mixed multi-line share
  const r4 = index.match(
    '分享周杰伦的单曲《青花瓷》 https://y.qq.com/n/ryqq/songDetail/001 来自QQ音乐\n' +
    '2、泡沫 - 邓紫棋 [FLAC] 04:18\n' +
    '3) 起风了 / 买辣椒也用券'
  );
  assert.deepEqual(r4.exact.map((h) => h.song.id), ['s5', 's6', 's10']);
  assert.equal(r4.inputCount, 3);

  // 5. Ultra-short 1–2 char titles MUST NOT false-match inside prose sentences
  const rProse1 = index.match('今天后来下了一场雨');
  assert.equal(rProse1.exact.length, 0, 'Must not match 天后 or 后来 inside 今天后来下了一场雨');
  assert.equal(rProse1.possible.length, 0);

  const rShortStandalone = index.match('想你');
  assert.deepEqual(rShortStandalone.exact.map((h) => h.song.id), ['s2']);

  const rShortInSentence = index.match('我真的很想你啊');
  assert.equal(rShortInSentence.exact.length, 0, 'Must not match 想你 inside 我真的很想你啊');
  assert.equal(rShortInSentence.possible.length, 0);

  // 6. English word boundary check
  const rWordBound = index.match('Beloved Clover');
  assert.equal(rWordBound.exact.length, 0);
  assert.equal(rWordBound.possible.length, 0);

  // 7. Live / Cover version tags classified into possible ('version')
  const rLive = index.match('Love Story (Live)');
  assert.equal(rLive.exact.length, 0);
  assert.equal(rLive.possible.length, 1);
  assert.equal(rLive.possible[0].song.id, 's4');
  assert.equal(rLive.possible[0].reason, 'version');

  const rCover = index.match('《青花瓷》翻唱版');
  assert.equal(rCover.exact.length, 0);
  assert.equal(rCover.possible.length, 1);
  assert.equal(rCover.possible[0].song.id, 's5');
  assert.equal(rCover.possible[0].reason, 'version');

  // 8. Same title, different artist: disambiguated with artist, ambiguous without artist
  const rDisambig = index.match('追 - 张靓颖');
  assert.deepEqual(rDisambig.exact.map((h) => h.song.id), ['s8']);
  assert.equal(rDisambig.possible.length, 0);

  const rAmbig = index.match('《追》');
  assert.equal(rAmbig.exact.length, 0);
  assert.deepEqual(
    rAmbig.possible.map((h) => h.song.id).sort(),
    ['s7', 's8']
  );
  assert.ok(rAmbig.possible.every((h) => h.reason === 'ambiguous'));

  // 9. Explicit conflicting artist classifies single match as possible ('artist')
  const rWrongArtist = index.match('天后 - 完全不同的歌手');
  assert.equal(rWrongArtist.exact.length, 0);
  assert.equal(rWrongArtist.possible.length, 1);
  assert.equal(rWrongArtist.possible[0].song.id, 's1');
  assert.equal(rWrongArtist.possible[0].reason, 'artist');

  // 10. Unstructured long prose yields inputCount = 0 (no fake percentage)
  const rLongProse = index.match(
    '今天晚上突然很想听点老歌但是又不知道具体该点哪几首随便打一段很长的句子测试一下会不会制造虚假的契合度百分比'
  );
  assert.equal(rLongProse.inputCount, 0);
});

test('mix note editing preserves whitespace until serialization and truncates by code point', () => {
  assert.equal(sanitizeMixNoteInput(' 你好 \n 💛 \x00'), ' 你好 \n 💛 ');
  assert.equal(sanitizeMixNoteInput('🎵'.repeat(61)), '🎵'.repeat(60));
  const link = buildMixUrl('https://example.org', { singerId: 'koi', ids: ['a'], note: ' 你好 \n 💛 ' });
  assert.equal(parseMixHash(new URL(link).hash)?.note, '你好 \n 💛');
});

test('real catalog short, numeric, comma, shared and quoted titles preserve boundaries', () => {
  const index = buildSongMatchIndex(KOI_SONGS);
  const titles = (text: string) => index.match(text).exact.map(h => h.song.title);
  assert.deepEqual(titles('晴天 周杰伦\n笼 张碧晨'), ['晴天', '笼']);
  assert.deepEqual(titles('9420 - 麦小兜'), ['9420']);
  assert.deepEqual(titles('晴天，笼,明天，你好'), ['晴天', '笼', '明天，你好']);
  assert.equal(index.match('晴天，笼,明天，你好').inputCount, 3);
  for (const kind of ['单曲', '歌曲']) {
    const result = index.match(`分享张靓颖的${kind}《追》`);
    assert.deepEqual(result.exact.map(h => h.song.artist), ['张靓颖']);
    assert.deepEqual(result.possible, []);
  }
  assert.equal(index.match('分享张靓颖的歌单《追》').exact.length, 0);
  const extra = buildSongMatchIndex([...KOI_SONGS,
    { ...KOI_SONGS[0], id: 'en', title: 'Hello, World' },
    { ...KOI_SONGS[0], id: 'duet', title: '晴天 / 笼' },
  ]);
  const result = extra.match('《晴天 / 笼》,Hello, World');
  assert.deepEqual(result.exact.map(h => h.song.id), ['duet', 'en']);
  assert.deepEqual(result.possible, []);
  assert.equal(result.inputCount, 2);
  const prose = index.match('云裳羽衣曲 明天，你好');
  assert.ok(prose.inputCount >= prose.exact.length);
});

test('songMatch real koi 1,004 songs × 5,000-char sample meets P95 < 10 ms performance budget', () => {
  assert.equal(KOI_SONGS.length, 1004);

  // Report initial index build time separately
  const tBuild0 = performance.now();
  const index = buildSongMatchIndex(KOI_SONGS);
  const buildMs = performance.now() - tBuild0;

  // Construct deterministic 5,000+ char mixed playlist sample (real songs + non-matching tracks + platform noise + prose)
  const lines: string[] = [];
  let idx = 1;
  for (let i = 0; i < 60; i++) {
    const s = KOI_SONGS[(i * 17) % KOI_SONGS.length];
    if (i % 4 === 0) {
      lines.push(`${String(idx++).padStart(2, '0')}.《${s.title}》- ${s.artist ?? '未知'} [FLAC] 04:12`);
    } else if (i % 4 === 1) {
      lines.push(`网易云音乐分享 ${s.artist ?? ''} / ${s.title} https://music.163.com/song?id=${100000 + i}`);
    } else if (i % 4 === 2) {
      lines.push(`${idx++}、${s.title} (Live) - ${s.artist ?? ''}`);
    } else {
      lines.push(`分享${s.artist ?? '歌手'}的单曲《${s.title}》 来自QQ音乐 https://y.qq.com/n/ryqq/songDetail/${i}`);
    }
    // Interleave non-matching tracks & decoy sentences to simulate real playlists
    lines.push(`${idx++}. 不存在的测试曲目编号${i} - 路人歌手${i}`);
    lines.push(`今天后来下了一场雨我真的很想你啊顺便写点长句测试误命中边界编号${i}`);
  }
  let sample = lines.join('\n');
  while (sample.length < 5000) {
    sample += `\n${idx++}. 额外填充测试曲目名称示例 - 示例原唱歌手`;
  }
  sample = sample.slice(0, 5050);
  assert.ok(sample.length >= 5000, `Expected >= 5000 chars, got ${sample.length}`);

  // Warmup
  for (let w = 0; w < 5; w++) {
    index.match(sample);
  }

  // Timed runs
  const runs = 40;
  const times: number[] = [];
  let lastResult = index.match(sample);
  for (let r = 0; r < runs; r++) {
    const t0 = performance.now();
    lastResult = index.match(sample);
    times.push(performance.now() - t0);
  }

  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)];
  const p95 = times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)];

  console.log(
    `[songMatch benchmark] songs=${KOI_SONGS.length}, sampleChars=${sample.length}, buildMs=${buildMs.toFixed(2)}, P50=${p50.toFixed(2)}ms, P95=${p95.toFixed(2)}ms, exact=${lastResult.exact.length}, possible=${lastResult.possible.length}`
  );

  assert.ok(lastResult.exact.length >= 30, `Expected >= 30 exact matches, got ${lastResult.exact.length}`);
  assert.ok(lastResult.possible.length >= 10, `Expected >= 10 possible matches, got ${lastResult.possible.length}`);
  assert.ok(p95 < 10, `Expected P95 < 10ms, got ${p95.toFixed(2)}ms`);
});
