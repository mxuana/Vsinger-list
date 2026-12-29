import './songbook.test';
import './stageAlgorithms.test';
import './studioTools.test';
import { workerScript } from './stage.test';
import './mix.test';
import './mixUI.test';
import './obs.test';
import './marshmallow.test';
import './obsUI.test';
import { crimsonRoutesUI, directoryUI, viewerUI, loginUI, newFeaturesUI } from './ui';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { pbkdf2Sync } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { catalogSQL, accountsSQL } from '../scripts/bootstrap-d1.mjs';
import { SINGERS } from '../src/data/singers';
import { normalize, HttpError } from '../worker/profile';
import { formatSongCommand, getSongPrices, getUniversalGiftSignature, matchesPrice, songBadges, priceFields, previewImport, sortSongsByLength, getEffectiveLength } from '../shared/songs';
import { findHighlightRanges, findSongHighlightRanges, matchesPinyinSlots, toPinyinSlots } from '../shared/pinyin';
import { hashPassword, randomKey, verifyPassword } from '../worker/security';

const fixture = {
  modules: true,
  script: workerScript,
  compatibilityDate: '2026-01-01',
  outboundService: async (req: Request) => {
    const url = new URL(req.url);
    if (url.hostname === 'cloudflare-dns.com') {
      const v6 = url.searchParams.get('type') === 'AAAA';
      const privateHost = url.searchParams.get('name') === 'mixed.example';
      return Response.json({ Status: 0, Answer: [
        { type: v6 ? 28 : 1, data: v6 ? (privateHost ? 'fd00::1' : '2606:4700::1111') : '1.1.1.1' },
      ] });
    }
    if (url.hostname !== 'cdn.example' || req.headers.has('Cookie') || req.headers.has('X-CSRF-Token'))
      return new Response('Unexpected destination or leaked headers', { status: 500 });
    if (url.pathname === '/redirect') return Response.redirect('https://169.254.169.254/avatar');
    if (url.pathname === '/alias') return Response.redirect('https://cdn.example/pic');
    if (url.pathname === '/text') return new Response('not a photo');
    if (url.pathname === '/fake') return new Response('<html>', { headers: { 'Content-Type': 'image/png' } });
    if (url.pathname === '/large') return new Response(new ReadableStream({
      start(controller) {
        for (let i = 0; i < 6; i++) controller.enqueue(new Uint8Array(1024 * 1024));
        controller.close();
      },
    }), { headers: { 'Content-Type': 'image/png' } });
    return new Response(readFileSync('public/avatars/moxy.jpg'), { headers: { 'Content-Type': 'image/jpeg' } });
  },
  serviceBindings: { ASSETS: (r: Request) => new Response('viewer ' + new URL(r.url).pathname) },
};
const mf = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases: ['DB'] }));
const origin = 'https://vsinglist.top';
const query = async (sql: string, instance = mf) => {
  const db = await instance.getD1Database('DB');
  return db.batch(
    sql
      .trim()
      .split(/;\r?\n(?!END)(?=[A-Z-]|\r?\n)/)
      .map((s) => db.prepare(s.trim()))
  );
};
type Credential = { url: string; password: string; id: string };
let root: Credential, moxy: Credential, koi: Credential, linsuyue: Credential, tangyu: Credential;

async function client(credential: Credential, url = credential.url, instance = mf) {
  const { origin, pathname } = new URL(url);
  const response = await instance.dispatchFetch(url);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes('创作者工作台'));
  assert.match(response.headers.get('content-security-policy')!, /img-src [^;]*blob:/);
  for (const [header, value] of Object.entries({
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex, nofollow',
    'x-frame-options': 'DENY',
  }))
    assert.equal(response.headers.get(header), value);
  assert.ok(!html.includes(pathname.slice(1)));
  let csrf = html.match(/name="challenge" content="(\w+)"/)![1];
  let cookie = response.headers.get('set-cookie')!.split(';')[0];
  async function api(path: string, body?: object, headers: Record<string, string> = {}, host = origin) {
    const res = await instance.dispatchFetch(host + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
        'X-Entry': pathname.slice(1),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
    const data = res.headers.get('content-type')?.startsWith('image/')
      ? await res.arrayBuffer() : (await res.json()) as any;
    return { data, status: res.status, set: res.headers.get('set-cookie') };
  }
  async function login() {
    const result = await api('session', { password: credential.password });
    assert.equal(result.status, 200, JSON.stringify(result.data.error));
    csrf = result.data.csrf;
    cookie = result.set!.split(';')[0];
    return result.set!;
  }
  return { api, login };
}
const viewer = async (url: string) => {
  const result = await mf.dispatchFetch(url);
  assert.equal(result.status, 200);
  assert.equal(await result.text(), 'viewer /');
  assert.equal(result.headers.get('set-cookie'), null);
};

before(async () => {
  await query(readFileSync('migrations/0001_init.sql', 'utf8'));
  await query(readFileSync('migrations/0002_retention.sql', 'utf8'));
  await query(readFileSync('migrations/0003_wishes.sql', 'utf8'));
  await query(readFileSync('migrations/0004_live_stage.sql', 'utf8'));
  await query(readFileSync('migrations/0005_marshmallow.sql', 'utf8'));
  const seed = catalogSQL();
  assert.ok(seed.split('\n').every((line) => Buffer.byteLength(line) < 100000));
  await query(seed);
  const { credentials, sql } = await accountsSQL();
  [root, moxy, koi, linsuyue, tangyu] = credentials;
  for (const item of credentials) {
    assert.ok(!sql.includes(item.password));
    assert.ok(!sql.includes(new URL(item.url).pathname.slice(1)));
  }
  await query(sql);
  await query(sql);
});
after(() => mf.dispose());

test('PBKDF2-SHA256 interoperates with Node and uses unique 16-byte salts', async () => {
  const password = randomKey(),
    hash = await hashPassword(password);
  const [salt, result] = hash.split(':');
  assert.equal(salt.length, 32);
  assert.equal(result, pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex'));
  assert.notEqual(await hashPassword(password), hash);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword(password + 'x', hash), false);
});

test('preview deduplicates against existing songs and imported rows, sorting is stable', () => {
  const result = previewImport(
    '追 - 陈壹千\n追 - 张靓颖\n追 — 张靓颖\n明天，你好\t牛奶咖啡\n失恋无罪-A-Lin\nA-Lin - 原唱 - 现场\nHello / Adele\nHELLO – adele\nA-Lin',
    [{ ...SINGERS[0].songs[0], title: '追', artist: '陈壹千' }]
  );
  assert.equal(result.skipped, 3);
  assert.deepEqual(result.songs.map(s => [s.title, s.artist]), [
    ['追', '张靓颖'], ['明天，你好', '牛奶咖啡'], ['失恋无罪', 'A-Lin'],
    ['A-Lin', '原唱 - 现场'], ['Hello', 'Adele'], ['A-Lin', undefined],
  ]);
  const long = '歌'.repeat(201);
  const over = previewImport(`${long}\n曲名 - ${long}`, []);
  assert.deepEqual(over.invalid, [{ line: 1, field: 'title' }, { line: 2, field: 'artist' }]);
  assert.equal(over.songs.length, 0);
  assert.equal(getEffectiveLength('星空（现场）！'), 2);
  const songs = previewImport('My Day\n夜空（版本）！\nあの\n我\nSomething\n君が好き\n她\nGo', []).songs;
  assert.deepEqual(
    sortSongsByLength(songs.map((s, i) => ({ ...s, id: String(i), style: '流行' }))).map((s) => s.title),
    ['我', '她', '夜空（版本）！', 'あの', '君が好き', 'Go', 'Something', 'My Day']
  );
});

test('pricing keeps legacy snapshots, canonicalizes mixed tags and clears old batch fields', () => {
  const song = SINGERS[2].songs[0];
  const saved = (changes: object) => JSON.parse(normalize({
    ...SINGERS[0], songs: [{ ...song, prices: undefined, ...changes }],
  }, 'test')).songs[0];
  const legacy = saved({ price: { type: 'flower' } });
  assert.deepEqual(getSongPrices(legacy), [{ type: 'flower' }]);
  assert.equal(legacy.prices, undefined);
  const sc = { type: 'sc', label: 'SC ¥30' };
  const captain = { type: 'captain' };
  const multi = saved({ prices: [captain, sc, captain] });
  assert.deepEqual(multi.price, sc);
  assert.deepEqual(multi.prices, [sc, captain]);
  assert.deepEqual(songBadges([multi, legacy]), ['flower', 'sc', 'captain']);
  assert.ok(matchesPrice(multi, 'captain') && matchesPrice(multi, 'sc'));
  assert.ok(!matchesPrice(multi, 'free') && !matchesPrice(multi, 'flower'));
  assert.ok(matchesPrice({ ...multi, ...priceFields([]) }, 'free'));
  assert.deepEqual(getSongPrices({ ...multi, ...priceFields([{ type: 'medal' }]) }), [{ type: 'medal' }]);
  assert.deepEqual(getSongPrices(saved({ prices: [] })), []);
  for (const prices of [null, {}, [null], [captain, { type: 'sc', label: 'SC ¥0' }],
    [captain, { type: 'fake' }], Array(9).fill(captain)]) {
    assert.throws(() => saved({ prices }), HttpError);
  }
});

test('optional dossier normalizes plain text, drops blank fields and validates rows', () => {
  const save = (dossier: unknown) => JSON.parse(normalize({ ...SINGERS[0], dossier } as any, 'test'));
  assert.deepEqual(save(SINGERS[2].dossier).dossier, SINGERS[2].dossier);
  assert.ok(!('dossier' in save(undefined)));
  assert.ok(!('dossier' in save({ lore: '  ', profileFacts: [{ label: '', value: '' }], guardPerks: [] })));
  assert.deepEqual(save({ fanGroup: ' 123 ', extra: 'ignore', bonusItems: [
    { label: ' 2 ', reward: ' 礼物 ', html: '<bad>' },
  ] }).dossier, { fanGroup: '123', bonusItems: [{ label: '2', reward: '礼物' }] });
  for (const bad of [null, [], 3, { lore: '<script>alert(1)</script>' }, { lore: 'a'.repeat(2001) },
    { fanGroup: 12 }, { musicAccount: [] }, { profileFacts: {} }, { guardPerks: [null] },
    { guardPerks: [{ tier: '舰长', items: '' }] }, { bonusItems: Array(25).fill({}) },
    { bonusItems: [{ label: '1', reward: '<img onerror=x>' }] }]) {
    assert.throws(() => save(bad), HttpError);
  }
});

test('absent or empty D1 keeps viewer available', async () => {
  for (const d1Databases of [[], ['DB']]) {
    const empty = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases }));
    try {
      if (d1Databases.length)
        await (await empty.getD1Database('DB')).exec('CREATE TABLE singers(id,slug,version,profile)');
      const result = await empty.dispatchFetch(origin + '/api/catalog');
      assert.equal(result.status, d1Databases.length ? 404 : 200);
      assert.deepEqual(await result.json(), { version: '', singers: [] });
      assert.equal(await (await empty.dispatchFetch(root.url)).text(), 'viewer /');
    } finally {
      await empty.dispose();
    }
  }
});

test('catalog and version are locked to one published host, including conflicting query selectors', async () => {
  for (const [index, slug] of ['moxy', 'linsang', 'linsuyue', 'tangyu'].entries()) {
    const singer = SINGERS[index];
    const base = 'https://' + slug + '.vsinglist.top/api/';
    const meta = { version: singer.id + '.1', volume: index + 1 };
    assert.equal(singer.songs.length, [192, 1004, 444, 376][index]);
    for (const suffix of ['', index === 0 ? '?slug=linsang&singer=koi' : '?slug=moxy&singer=moxy']) {
      const result = await mf.dispatchFetch(base + 'catalog' + suffix);
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await result.json(), { ...meta, singers: [JSON.parse(JSON.stringify(singer))] });
      assert.deepEqual(await (await mf.dispatchFetch(base + 'version' + suffix)).json(), meta);
    }
  }
  assert.ok(JSON.stringify(SINGERS[1]).includes('三Z-STUDIO/HOYO-MiX'));
});

test('unknown production hosts stay isolated and development routes accept a single slug or alias', async () => {
  for (const path of ['catalog', 'version', 'stage']) {
    const res = await mf.dispatchFetch('https://moxy.vsinglist.top/api/' + path, { method: 'HEAD' });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '');
    if (path !== 'stage') {
      assert.equal((await mf.dispatchFetch('https://preview.example/api/' + path + '?slug=absent')).status, 404);
    }
  }
  for (const host of ['unknown.vsinglist.top', 'moxy.other.vsinglist.top']) {
    for (const endpoint of ['catalog', 'version']) {
      const res = await mf.dispatchFetch('https://' + host + '/api/' + endpoint + '?slug=moxy&singer=koi');
      assert.equal(res.status, 404);
      assert.deepEqual(await res.json(), endpoint === 'catalog' ? { version: '', singers: [] } : { version: '' });
    }
  }
  for (const [base, suffix, id, volume] of [
    [origin, '', 'moxy', 1],
    ['http://localhost:8787', '?slug=linsang', 'koi', 2],
    ['http://127.0.0.1:8787', '?singer=koi', 'koi', 2],
    ['https://preview.example', '?slug=linsuyue', 'linsuyue', 3],
    ['https://preview.example', '?slug=tangyu', 'tangyu', 4],
    ['http://linsang.localhost:8787', '?slug=moxy', 'koi', 2],
    ['http://tangyu.localhost:8787', '?slug=moxy', 'tangyu', 4],
  ] as const) {
    const data = await (await mf.dispatchFetch(base + '/api/catalog' + suffix)).json() as any;
    assert.deepEqual(data.singers.map((s: any) => s.id), [id]);
    assert.equal(data.volume, volume);
    assert.deepEqual(await (await mf.dispatchFetch(base + '/api/version' + suffix)).json(), {
      version: id + '.1', volume,
    });
  }
});

test('Crimson Shrine seed preserves song tiers, versions, credentials and host isolation', async () => {
  const db = await mf.getD1Database('DB');
  const state = () => db.prepare(`
    SELECT s.id, s.profile, s.version, a.password_hash, e.digest, e.host
    FROM singers s JOIN accounts a ON a.singer_id=s.id JOIN entry_keys e ON e.account_id=a.id
    ORDER BY s.id`).all();
  const previous = await state();
  const delta = await accountsSQL(undefined, 'linsuyue');
  assert.deepEqual(delta.credentials.map((c) => c.id), ['linsuyue']);
  assert.throws(() => catalogSQL('unknown'));
  const catalog = catalogSQL('linsuyue');
  assert.doesNotMatch(catalog + delta.sql, /'moxy'|'koi'|'root'/);
  await query(catalog);
  await query(delta.sql);
  assert.deepEqual((await state()).results, previous.results);
  assert.equal(new URL(linsuyue.url).origin, 'https://linsuyue.vsinglist.top');
  await viewer(linsuyue.url.replace('linsuyue.', 'moxy.'));
  const c = await client(linsuyue);
  await c.login();
  const { profile, volume, slug } = (await c.api('me/profile?singerId=moxy')).data;
  assert.equal(slug, 'linsuyue');
  assert.equal(volume, 3);
  assert.equal(profile.theme.seasonLabel, '赤月绯红 · Crimson Shrine');
  const songs: typeof SINGERS[number]['songs'] = profile.songs;
  assert.deepEqual(sortSongsByLength(songs), songs);
  assert.deepEqual(['zh', 'ja', 'en'].map(lang => songs.filter(s => s.lang === lang).length), [409, 21, 14]);
  assert.deepEqual(['SC ¥30', 'SC ¥50'].map(label => songs.filter(s => s.price?.label === label).length), [13, 14]);
  const regular = songs.filter((s) => matchesPrice(s, 'blindbox_heart'));
  assert.equal(regular.length, 417);
  assert.equal(songs.filter((s) => matchesPrice(s, 'captain')).length, 417);
  assert.ok(regular.every((s) => s.price?.type === 'blindbox_heart' && s.prices?.length === 2 &&
    s.prices[1].type === 'captain'));
  assert.deepEqual(profile.dossier, SINGERS[2].dossier);
  assert.equal(songs.filter(s => s.title === '赤伶').length, 2);
  assert.equal(songs.filter(s => s.title === '放空').length, 1);
  assert.equal(songs.some(s => s.isNew), false);
  const version = async (host: string) =>
    (await mf.dispatchFetch('https://' + host + '.vsinglist.top/api/version')).json();
  const before = await version('moxy');
  assert.equal((await c.api('me/profile', { profile, expectedVersion: 1 })).status, 200);
  assert.deepEqual(await version('linsuyue'), { version: 'linsuyue.2', volume: 3 });
  assert.deepEqual(await version('moxy'), before);
});

test('Sakura Mist seed (tangyu) stays isolated, preserves counts and volume 4', async () => {
  const delta = await accountsSQL(undefined, 'tangyu');
  assert.deepEqual(delta.credentials.map((c) => c.id), ['tangyu']);
  const catalog = catalogSQL('tangyu');
  assert.doesNotMatch(catalog + delta.sql, /'moxy'|'koi'|'linsuyue'|'root'/);
  await query(catalog);
  await query(delta.sql);
  assert.equal(new URL(tangyu.url).origin, 'https://tangyu.vsinglist.top');
  await viewer(tangyu.url.replace('tangyu.', 'moxy.'));
  const c = await client(tangyu);
  await c.login();
  const { profile, volume, slug } = (await c.api('me/profile?singerId=moxy')).data;
  assert.equal(slug, 'tangyu');
  assert.equal(volume, 4);
  assert.equal(profile.theme.seasonLabel, '晨曦樱雾 · Sakura Mist');
  const songs: typeof SINGERS[number]['songs'] = profile.songs;
  assert.equal(songs.length, 376);
  assert.deepEqual(sortSongsByLength(songs), songs);
  assert.deepEqual(
    ['Emo的歌', '甜甜的歌', '古风', '晚安必点', '热门歌单'].map((st) => songs.filter((s) => s.style === st).length),
    [133, 83, 99, 31, 30]
  );
});

test('only exact hidden paths on the bound host return the editor, including localhost compatibility', async () => {
  for (const path of ['/', '/admin', '/login', '/xxx', '/' + randomKey(), new URL(moxy.url).pathname])
    await viewer(origin + path);
  await viewer(moxy.url + '/');
  await viewer(moxy.url.replace('moxy', 'linsang'));
  const c = await client(moxy);
  assert.equal((await c.api('session')).data.info.name, SINGERS[0].name);
  const cookie = await c.login();
  assert.match(cookie, /^__Host-vs_session=/);
  for (const part of ['Secure', 'SameSite=Strict', 'HttpOnly', 'Path=/']) assert.ok(cookie.includes(part));
  assert.doesNotMatch(cookie, /Domain/i);
  const local = await client(root, root.url.replace(origin, 'http://localhost:8787'));
  assert.match(await local.login(), /^vs_session=/);
});

test('failed conditional session and password writes leave no success audit', async () => {
  const db = await mf.getD1Database('DB');
  const c = await client(moxy);
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM audit_logs').first('n');
  const beforeLogin = await count();
  await db.exec('CREATE TRIGGER skip_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(IGNORE); END;');
  try {
    assert.equal((await c.api('session', { password: moxy.password })).status, 401);
    assert.equal(await count(), beforeLogin);
  } finally {
    await db.exec('DROP TRIGGER skip_session');
  }
  await c.login();
  assert.equal(await count(), Number(beforeLogin) + 1);
  await db.exec('CREATE TRIGGER skip_password BEFORE UPDATE ON accounts BEGIN SELECT RAISE(IGNORE); END;');
  try {
    assert.equal((await c.api('password', { oldPassword: moxy.password, password: randomKey() })).status, 401);
    assert.equal(await count(), Number(beforeLogin) + 1);
  } finally {
    await db.exec('DROP TRIGGER skip_password');
  }
});

test('same-host cookie must match the selected entry before returning a session', async () => {
  const db = await mf.getD1Database('DB');
  const singer = await client(moxy);
  await singer.login();
  await db.exec("UPDATE entry_keys SET host='moxy.vsinglist.top' WHERE account_id='root'");
  try {
    const mismatch = await singer.api('session', undefined, { 'X-Entry': new URL(root.url).pathname.slice(1) });
    assert.equal(mismatch.data.reauthenticate, true);
    assert.equal(mismatch.data.info.name, '白昼声场');
    assert.equal(mismatch.data.csrf, undefined);
    assert.equal(mismatch.data.role, undefined);
    assert.equal((await singer.api('session')).data.role, 'singer');
    assert.equal((await singer.api('session', undefined, { 'X-Entry': '' })).status, 401);
  } finally {
    await db.exec("UPDATE entry_keys SET host='vsinglist.top' WHERE account_id='root'");
  }
});

test('built login, singer workbench and themed admin switch run in DOM', async () => {
  await loginUI(mf, moxy);
  await loginUI(mf, root, true);
});
test('Crimson Shrine host and path stay isolated and canonical offline', crimsonRoutesUI);
test('local directory loads only selected fallback chunks and ignores stale requests', directoryUI);
test('viewer cleans URLs, checks versions and retains search and filter state', viewerUI);

test('command formatting, featured pinning and Chinese pinyin initials matching work cleanly', () => {
  assert.equal(formatSongCommand('点歌 ', { title: '天后', artist: '陈势安' }), '点歌 天后-陈势安');
  assert.equal(formatSongCommand('点歌 ', { title: '天后', artist: '  ' }), '点歌 天后');
  assert.equal(formatSongCommand('点歌 ', { title: '群青' }), '点歌 群青');

  const songs = [
    { id: '1', title: '画', lang: 'zh' as const, style: '流行' },
    { id: '2', title: '牵丝戏', artist: '银临', lang: 'zh' as const, style: '古风', isFeatured: true },
    { id: '3', title: '天后', artist: '陈势安', lang: 'zh' as const, style: '流行' },
  ];
  const saved = JSON.parse(normalize({ ...SINGERS[0], songs, hideGiftIconsByDefault: true }, 'moxy'));
  assert.equal(saved.songs[0].id, '2');
  assert.equal(saved.songs[0].isFeatured, true);
  assert.equal(saved.songs[1].isFeatured, undefined);
  assert.equal(saved.hideGiftIconsByDefault, true);
  assert.equal(JSON.parse(normalize({ ...SINGERS[0], songs, hideGiftIconsByDefault: false }, 'moxy')).hideGiftIconsByDefault, undefined);

  assert.equal(
    getUniversalGiftSignature(SINGERS[2].songs),
    'blindbox_heart:心动盲盒 ×1 或人气票 ×150|captain:舰长'
  );
  assert.equal(getUniversalGiftSignature(SINGERS[0].songs), null);
  assert.equal(getUniversalGiftSignature(SINGERS[3].songs), null);

  for (const [text, query] of [['张靓颖', 'zly'], ['参商', 'ss'], ['云裳羽衣曲', 'ycyyq'], ['Lao乾妈', 'laogm']]) {
    assert.ok(matchesPinyinSlots(toPinyinSlots(text), query), text);
  }
  assert.deepEqual(findSongHighlightRanges('笼', '张碧晨', 'lzbc'), { title: [[0, 1]], artist: [[0, 3]] });
  assert.equal(matchesPinyinSlots(toPinyinSlots('天后'), 'th'), true);
  assert.equal(matchesPinyinSlots(toPinyinSlots('陈势安'), 'csa'), true);
  assert.equal(matchesPinyinSlots(toPinyinSlots('起风了'), 'qfl'), true);
  assert.equal(matchesPinyinSlots(toPinyinSlots('音乐'), 'yy'), true);
  assert.equal(matchesPinyinSlots(toPinyinSlots('快乐'), 'kl'), true);
  assert.equal(matchesPinyinSlots(toPinyinSlots('天后'), 'zz'), false);
  assert.deepEqual(findHighlightRanges('起风了', 'qfl'), [[0, 3]]);
  assert.deepEqual(findHighlightRanges('陈势安', 'csa'), [[0, 3]]);
  assert.deepEqual(findHighlightRanges('p.s我爱你', 'pswan'), [[0, 1], [2, 6]]);
  assert.deepEqual(findHighlightRanges('遗失的美好', '美好'), [[3, 5]]);
  assert.deepEqual(findHighlightRanges('天后', 'zz'), []);
});

test('viewer supports recent-new notice, pinyin search, artist copy, featured pin and OBS route', newFeaturesUI);

test('Origin + CSRF required at login and on write, singer cannot access admin or change another singer', async () => {
  const c = await client(moxy);
  for (const headers of [{ 'X-CSRF-Token': '' }, { Origin: 'https://other.vsinglist.top' }])
    assert.equal((await c.api('session', { password: moxy.password }, headers)).status, 403);
  await c.login();
  assert.equal((await c.api('admin/audit')).status, 403);
  assert.equal((await c.api('admin/singers/koi/reset', {})).status, 403);
  assert.equal((await c.api('admin/singers/koi/profile', {})).status, 403);
  assert.equal((await c.api('me/profile', undefined, {}, origin)).status, 401);
  const data = (await c.api('me/profile?singerId=koi')).data;
  assert.equal(data.profile.id, 'moxy');
  const body = {
    profile: { ...data.profile, id: 'koi', name: '更新测试' },
    singerId: 'koi',
    expectedVersion: data.version,
  };
  for (const headers of [{ 'X-CSRF-Token': '' }, { Origin: 'https://other.vsinglist.top' }])
    assert.equal((await c.api('me/profile', body, headers)).status, 403);
  for (const patch of [
    { avatar: '//evil.example' },
    { avatar: '/avatars/../index.html' },
    { spaceUrl: 'javascript:alert(1)' },
    { avatar: 'http://example.org/p.jpg' },
  ])
    assert.equal(
      (await c.api('me/profile', { ...body, profile: { ...body.profile, ...patch } })).status,
      400
    );
  const writes = await Promise.all([c.api('me/profile', body), c.api('me/profile', body)]);
  assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
  assert.equal(writes.find((r) => r.status === 200)!.data.profile.id, 'moxy');
  await query(catalogSQL());
  assert.equal((await c.api('me/profile')).data.profile.name, '更新测试');
  const other = await client(koi);
  await other.login();
  assert.equal((await other.api('me/profile')).data.profile.name, SINGERS[1].name);
  assert.equal((await other.api('me/history/2')).status, 404);
  assert.equal((await other.api('me/restore', { expectedVersion: 1, version: 2 })).status, 404);
  assert.equal((await c.api('me/history')).data.length, 2);
  const restore = await c.api('me/restore', { version: 1, expectedVersion: 2 });
  assert.equal(restore.data.version, 3);
  assert.deepEqual(restore.data.profile, data.profile);
  assert.equal((await c.api('me/restore', { version: 2, expectedVersion: 2 })).status, 409);
  assert.equal((await c.api('me/restore', { version: 2, expectedVersion: 3 })).data.profile.name, '更新测试');
  assert.equal((await c.api('me/history')).data.length, 4);
});

test('avatar proxy only reads the stored target and checks DNS, redirects, MIME and streamed size', async () => {
  const db = await mf.getD1Database('DB');
  const get = () => mf.dispatchFetch(origin + '/api/avatar/test-qr?url=https://cdn.example/pic');
  assert.equal((await get()).status, 404);
  const set = async (avatar: string) => {
    await db.prepare("INSERT INTO singers(id,slug,profile) VALUES('test-qr','test-qr',?) ON CONFLICT(id) DO UPDATE SET profile=excluded.profile,version=version+1")
      .bind(JSON.stringify({ id: 'test-qr', avatar, songs: [] })).run();
    return get();
  };
  try {
    for (const host of ['localhost.', 'local.localhost', '127.1', '0x7f000001', '10.1.2.3', '172.20.1.2',
      '192.168.0.1', '100.64.1.2', '[::1]', '[::ffff:127.0.0.1]', '[fe80::1]', 'mixed.example', 'user@cdn.example'])
      assert.equal((await set('https://' + host + '/pic')).status, 400, host);
    assert.equal((await set('http://cdn.example/pic')).status, 400);
    assert.equal((await set('https://cdn.example:8443/pic')).status, 400);
    assert.throws(() => normalize({ ...SINGERS[0], avatar: 'https://cdn.example:8443/pic' }, 'moxy'), HttpError);
    const normalized = normalize({ ...SINGERS[0], avatar: 'https://cdn.example:443/pic',
      wishEnabled: false, wishNote: '<hidden>' }, 'moxy');
    assert.equal(JSON.parse(normalized).wishNote, undefined);
    assert.equal((await set('https://cdn.example/redirect')).status, 400);
    assert.equal((await set('https://cdn.example/text')).status, 415);
    assert.equal((await set('https://cdn.example/fake')).status, 415);
    assert.equal((await set('https://cdn.example/large')).status, 413);
    const res = await set('https://cdn.example/alias');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'public, max-age=3600');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), readFileSync('public/avatars/moxy.jpg'));
  } finally {
    await db.prepare("DELETE FROM singer_versions WHERE singer_id='test-qr'").run();
    await db.prepare("DELETE FROM singers WHERE id='test-qr'").run();
  }
});

test('draft avatar requires a session, origin and CSRF, and uses the same target checks', async () => {
  const c = await client(moxy);
  const draft = { avatar: 'https://cdn.example/pic' };
  assert.equal((await c.api('avatar-preview', draft)).status, 403);
  await c.login();
  for (const headers of [{ 'X-CSRF-Token': '' }, { Origin: 'https://other.vsinglist.top' }])
    assert.equal((await c.api('avatar-preview', draft, headers)).status, 403);
  assert.equal((await c.api('avatar-preview', { avatar: 'https://127.0.0.1/pic' })).status, 400);
  const res = await c.api('avatar-preview', draft);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(res.data), readFileSync('public/avatars/moxy.jpg'));
});

test('account cooldown after 5 failures and exponential backoff after retry', async () => {
  const c = await client(koi);
  for (let i = 0; i < 5; i++) assert.equal((await c.api('session', { password: 'wrong' })).status, 401);
  assert.equal((await c.api('session', { password: koi.password })).status, 429);
  const db = await mf.getD1Database('DB');
  await db.prepare("UPDATE login_attempts SET retry_at=0 WHERE account_id='koi'").run();
  await c.api('session', { password: 'wrong' });
  const row = await db
    .prepare("SELECT retry_at-unixepoch() AS wait FROM login_attempts WHERE account_id='koi'")
    .first();
  assert.ok(Number(row!.wait) > 50);
  await db.prepare("DELETE FROM login_attempts WHERE account_id='koi'").run();
});

test('password change requires old password, revokes other sessions, logout revokes current', async () => {
  const a = await client(moxy),
    b = await client(moxy);
  await a.login();
  await b.login();
  const password = randomKey();
  assert.equal((await a.api('password', { oldPassword: 'wrong', password })).status, 401);
  assert.equal((await a.api('password', { oldPassword: moxy.password, password })).status, 200);
  assert.equal((await b.api('me/profile')).status, 401);
  assert.equal((await a.api('me/profile')).status, 200);
  assert.equal((await a.api('logout', {})).status, 200);
  assert.equal((await a.api('me/profile')).status, 401);
  const fresh = await client(moxy);
  assert.equal((await fresh.api('session', { password: moxy.password })).status, 401);
  assert.equal((await fresh.api('session', { password })).status, 200);
});

test('admin publishes full 1004-song catalog, creates singer, resets password, rotates entry and audits safely', async () => {
  const admin = await client(root);
  await admin.login();
  const a = admin.api;
  assert.equal((await a('admin/singers')).data.length, 4);
  const full = (await a('admin/singers/koi/profile')).data;
  assert.equal(
    (await a('admin/singers/koi/profile', { profile: full.profile, expectedVersion: 1 })).status,
    200
  );
  const newSinger = (await a('admin/singers', { name: '测试新歌手' })).data;
  const path = 'admin/singers/' + newSinger.id + '/';
  const c = await client(newSinger);
  await c.login();
  const created = (await c.api('me/profile')).data;
  assert.equal(created.profile.name, '测试新歌手');
  assert.equal(created.slug, newSinger.id);
  assert.equal(created.volume, 5);
  const publicUrl = new URL(newSinger.url).origin + '/api/catalog?slug=moxy';
  assert.deepEqual(await (await mf.dispatchFetch(publicUrl)).json(), {
    version: newSinger.id + '.1', volume: 5, singers: [created.profile],
  });
  const db = await mf.getD1Database('DB');
  for (const [action, table, column] of [['reset', 'accounts', 'id'], ['rotate', 'entry_keys', 'account_id']]) {
    const before = (await a('admin/audit')).data;
    await db.exec(`CREATE TRIGGER skip_write BEFORE UPDATE ON ${table} WHEN OLD.${column}='${newSinger.id}' BEGIN SELECT RAISE(IGNORE); END;`);
    try {
      assert.equal((await a(path + action, {})).status, 404);
      assert.deepEqual((await a('admin/audit')).data, before);
      assert.equal((await c.api('me/profile')).status, 200);
    } finally {
      await db.exec('DROP TRIGGER skip_write');
    }
  }
  const reset = (await a(path + 'reset', {})).data;
  assert.equal((await c.api('me/profile')).status, 401);
  const d = await client({ ...newSinger, ...reset });
  assert.equal((await d.api('session', { password: newSinger.password })).status, 401);
  await d.login();
  const rotated = (await a(path + 'rotate', {})).data;
  await viewer(newSinger.url);
  assert.equal((await d.api('me/profile')).status, 401);
  await (await client({ ...newSinger, ...reset, ...rotated })).login();
  const logs = (await a('admin/audit')).data;
  for (const action of ['重置密码', '轮换入口', '新增主播', '发布', '恢复'])
    assert.ok(logs.some((r: any) => r.action.startsWith(action)));
  for (const secret of [reset.password, newSinger.password, new URL(rotated.url).pathname.slice(1)])
    assert.ok(!JSON.stringify(logs).includes(secret));
  const own = (await a('admin/rotate', {})).data;
  await viewer(root.url);
  assert.equal((await a('admin/audit')).status, 401);
  await (await client({ ...root, ...own })).login();
});

test('admin deletes only the named singer atomically, preserves root and cannot delete the last singer', async () => {
  const instance = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases: ['DB'] }));
  try {
    for (const migration of ['0001_init', '0002_retention', '0003_wishes', '0004_live_stage', '0005_marshmallow'])
      await query(readFileSync('migrations/' + migration + '.sql', 'utf8'), instance);
    await query(catalogSQL(), instance);
    // Root deliberately shares the host of a singer who will be deleted.
    const { sql, credentials } = await accountsSQL('moxy.vsinglist.top');
    await query(sql, instance);
    const db = await instance.getD1Database('DB');
    const connect = async (cred: Credential) => {
      const c = await client(cred, cred.url, instance);
      await c.login();
      return c.api;
    };
    const admin = await connect(credentials[0]);
    const rootState = () => db.prepare(`SELECT a.*, e.digest, e.host FROM accounts a
      JOIN entry_keys e ON e.account_id=a.id WHERE a.id='root'`).first();
    const rootBefore = await rootState();
    assert.ok(rootBefore);
    const name = '临时主播 Sky';
    const temp = (await admin('admin/singers', { name })).data;
    const own = await connect(temp);
    const path = 'admin/singers/' + temp.id + '/delete';
    const body = { confirmName: name };
    assert.equal((await own(path, body)).status, 403);
    assert.equal((await admin(path, body, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await admin(path, body, { Origin: 'https://other.example' })).status, 403);
    assert.equal((await admin(path)).status, 404);
    assert.equal((await admin('admin/singers/missing/delete', body)).status, 404);
    for (const confirmName of [undefined, name.toLowerCase(), name + ' ', 42])
      assert.equal((await admin(path, { confirmName })).status, 400);
    assert.equal((await own('me/profile')).status, 200);
    await db.prepare('INSERT INTO login_attempts VALUES(?,1,0)').bind(temp.id).run();
    const linked = async () => {
      const tables = ['sessions', 'entry_keys', 'login_attempts', 'accounts', 'singer_versions', 'singers'];
      const columns = ['account_id', 'account_id', 'account_id', 'singer_id', 'singer_id', 'id'];
      return Promise.all(tables.map((table, i) =>
        db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${columns[i]}=?`).bind(temp.id).first('n')));
    };
    assert.deepEqual(await linked(), [1, 1, 1, 1, 1, 1]);
    // A failure at the last statement must roll back even the account and audit changes.
    await db.exec("CREATE TRIGGER fail_delete BEFORE DELETE ON singers BEGIN SELECT RAISE(ABORT,'test'); END;");
    assert.equal((await admin(path, body)).status, 503);
    await db.exec('DROP TRIGGER fail_delete');
    assert.deepEqual(await linked(), [1, 1, 1, 1, 1, 1]);
    assert.equal((await admin(path, body)).status, 200);
    assert.deepEqual(await linked(), [0, 0, 0, 0, 0, 0]);
    assert.equal((await own('me/profile')).status, 401);
    assert.equal((await admin(path, body)).status, 404);
    const logs = (await admin('admin/audit')).data.filter((r: any) => r.action === '删除主播');
    assert.equal(logs.length, 1);
    assert.equal(logs[0].actor, 'root');
    assert.equal(logs[0].target, temp.id);

    const remove = (s: typeof SINGERS[number]) => admin('admin/singers/' + s.id + '/delete', { confirmName: s.name });
    assert.equal((await remove(SINGERS[0])).status, 200);
    assert.equal((await admin('admin/singers/koi/profile')).data.volume, 2);
    assert.equal((await admin('admin/singers/linsuyue/profile')).data.volume, 3);
    assert.equal((await admin('admin/singers/tangyu/profile')).data.volume, 4);
    assert.deepEqual(await (await instance.dispatchFetch('https://linsang.vsinglist.top/api/version')).json(),
      { version: 'koi.1', volume: 2 });
    assert.equal((await instance.dispatchFetch('https://moxy.vsinglist.top/api/catalog?slug=linsang')).status, 404);
    assert.equal((await remove(SINGERS[1])).status, 200);
    const lastTwo = await Promise.all(SINGERS.slice(2).map(remove));
    assert.deepEqual(lastTwo.map(r => r.status).sort(), [200, 400]);
    assert.equal(lastTwo.find(r => r.status === 400)!.data.error, '至少保留一位主播');
    assert.equal((await admin('admin/singers')).data.length, 1);
    assert.deepEqual(await rootState(), rootBefore);
    await connect(credentials[0]);
  } finally {
    await instance.dispose();
  }
});

test('subdomain HTML injects per-singer OpenGraph metadata and escapes HTML safely', async () => {
  const htmlInstance = new Miniflare(
    convertV4MiniflareOptions({
      ...fixture,
      d1Databases: ['DB'],
      serviceBindings: {
        ASSETS: () =>
          new Response(
            '<!doctype html><html><head><title>白昼声场</title></head><body><div id="root"></div></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"static"', 'Last-Modified': 'Sun, 01 Jan 2023 00:00:00 GMT' } }
          ),
      },
    })
  );
  try {
    for (const m of ['0001_init', '0002_retention', '0003_wishes', '0004_live_stage', '0005_marshmallow'])
      await query(readFileSync('migrations/' + m + '.sql', 'utf8'), htmlInstance);
    await query(catalogSQL(), htmlInstance);
    const res = await htmlInstance.dispatchFetch('https://linsuyue.vsinglist.top/');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-cache, no-store, must-revalidate');
    const html = await res.text();
    assert.ok(html.includes('<title>林粟月sky · 专属歌单</title>'));
    assert.ok(html.includes('og:title" content="林粟月sky · 专属歌单（444 首）"'));
    assert.ok(html.includes('og:image" content="https://linsuyue.vsinglist.top/avatars/linsuyue.jpg"'));
    assert.ok(html.includes('rel="canonical" href="https://linsuyue.vsinglist.top/"'));

    const tangyuRes = await htmlInstance.dispatchFetch('https://tangyu.vsinglist.top/');
    assert.equal(tangyuRes.status, 200);
    const tangyuHtml = await tangyuRes.text();
    assert.ok(tangyuHtml.includes('<title>Ym.土豆 · 专属歌单</title>'));
    assert.ok(tangyuHtml.includes('og:title" content="Ym.土豆 · 专属歌单（376 首）"'));
    assert.ok(tangyuHtml.includes('og:image" content="https://tangyu.vsinglist.top/avatars/tangyu.jpg"'));

    const unknown = await htmlInstance.dispatchFetch('https://unknown.vsinglist.top/');
    assert.equal(unknown.status, 404);
    assert.match(unknown.headers.get('content-type')!, /text\/html/);
    assert.match(await unknown.text(), /未找到该歌单/);
    const url = 'https://linsuyue.vsinglist.top/';
    const head = await htmlInstance.dispatchFetch(url, { method: 'HEAD' });
    assert.equal(head.status, res.status);
    assert.equal(await head.text(), '');
    assert.equal(head.headers.get('cache-control'), res.headers.get('cache-control'));
    for (const r of [head, res]) {
      assert.equal(r.headers.get('etag'), null);
      assert.equal(r.headers.get('last-modified'), null);
    }
    const post = await htmlInstance.dispatchFetch(url, { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');
    const db = await htmlInstance.getD1Database('DB');
    const bio = '声'.repeat(139) + '🎵';
    await db.prepare(`UPDATE singers SET version=version+1,
      profile=json_set(profile,'$.name',?,'$.subtitle',?,'$.avatar',?) WHERE id='linsuyue'`)
      .bind('$$<星>', bio + '尾', 'https://cdn.example/pic').run();
    const escaped = await (await htmlInstance.dispatchFetch(url)).text();
    assert.ok(escaped.includes('<title>$$&lt;星&gt; · 专属歌单</title>'));
    assert.ok(escaped.includes(`og:description" content="${bio}"`));
    assert.match(escaped, /\/api\/avatar\/linsuyue\?v=[a-f0-9]{8}/);
    assert.ok(!escaped.includes('cdn.example'));
  } finally {
    await htmlInstance.dispose();
  }
});

test('wish pool is disabled by default, enforces toggle/dedup/rate-limit, and is manageable in studio', async () => {
  const postWish = (host: string, body: object, ip = '203.0.113.10') =>
    mf.dispatchFetch(`https://${host}.vsinglist.top/api/wishes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `https://${host}.vsinglist.top`,
        'CF-Connecting-IP': ip,
      },
      body: JSON.stringify(body),
    });

  // Disabled by default for every singer
  assert.equal((await postWish('moxy', { title: '群青' })).status, 403);

  // Enable wish pool for linsuyue in Studio
  const c = await client(linsuyue);
  await c.login();
  const current = (await c.api('me/profile')).data;
  const enabled = await c.api('me/profile', {
    expectedVersion: current.version,
    profile: { ...current.profile, wishEnabled: true, wishNote: '欢迎点播想听的新歌' },
  });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.data.profile.wishEnabled, true);

  // Already in songbook -> 409
  assert.equal((await postWish('linsuyue', { title: '赤伶' })).status, 409);

  // Valid submission + duplicate vote merge
  const first = await postWish('linsuyue', { title: '测试许愿曲', artist: '某歌手', note: '超想听' }, '203.0.113.1');
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, merged: false, title: '测试许愿曲', votes: 1 });

  const second = await postWish('linsuyue', { title: '测试许愿曲', note: '我也想听' }, '203.0.113.2');
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, merged: true, title: '测试许愿曲', votes: 2 });

  // Rate limit: 5 per hour per IP
  for (let i = 0; i < 4; i++) {
    assert.equal((await postWish('linsuyue', { title: `限流测试${i}` }, '203.0.113.1')).status, 200);
  }
  assert.equal((await postWish('linsuyue', { title: '超限歌曲' }, '203.0.113.1')).status, 429);

  // Studio lists and manages wishes
  const listed = (await c.api('me/wishes')).data;
  assert.equal(listed.wishes[0].title, '测试许愿曲');
  assert.equal(listed.wishes[0].votes, 2);
  assert.equal((await c.api('me/wishes/action', { wishId: listed.wishes[0].id, wishAction: 'done' })).status, 200);
  assert.equal((await c.api('me/wishes/action', { wishAction: 'clear_all' })).status, 200);
  assert.equal((await c.api('me/wishes')).data.wishes.length, 0);

  const db = await mf.getD1Database('DB');
  await db.exec("INSERT INTO wish_rate_limits VALUES('expired',5,0)");
  const burst = await Promise.all(Array.from({ length: 10 }, () =>
    postWish('linsuyue', { title: '并发测试' }, '203.0.113.20')));
  assert.equal(burst.filter(r => r.status === 200).length, 5);
  assert.equal(burst.filter(r => r.status === 429).length, 5);
  assert.equal(await db.prepare("SELECT count FROM wish_rate_limits WHERE key='expired'").first(), null);
  const voted = (await c.api('me/wishes')).data.wishes[0];
  assert.equal(voted.votes, 5);
  assert.equal((await c.api('me/wishes/action', { wishId: voted.id, wishAction: 'done' })).status, 200);
  await db.prepare(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<199)
    INSERT INTO song_wishes(singer_id,norm_key,title) SELECT 'linsuyue','song'||x,'song'||x FROM n`).run();
  const finalSlot = await Promise.all([1, 2, 3].map(i =>
    postWish('linsuyue', { title: '争抢最后一位' + i }, '203.0.113.3' + i)));
  assert.deepEqual(finalSlot.map(r => r.status).sort(), [200, 429, 429]);
  assert.equal((await postWish('linsuyue', { title: '并发测试' }, '203.0.113.40')).status, 429);
  assert.equal((await c.api('me/wishes/action', { wishId: voted.id, wishAction: 'reopen' })).status, 429);
  assert.equal((await postWish('linsuyue', { title: 'song1' }, '203.0.113.41')).status, 200);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM song_wishes WHERE singer_id='linsuyue' AND status='open'").first('n'), 200);
  assert.equal((await c.api('me/wishes/action', { wishAction: 'clear_all' })).status, 200);

  // Restore linsuyue back to wishEnabled: undefined
  assert.equal(
    (
      await c.api('me/profile', {
        expectedVersion: enabled.data.version,
        profile: { ...enabled.data.profile, wishEnabled: undefined, wishNote: undefined },
      })
    ).status,
    200
  );
});
