import { viewerUI, loginUI } from './ui';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { pbkdf2Sync } from 'node:crypto';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { catalogSQL, accountsSQL } from '../scripts/bootstrap-d1.mjs';
import { SINGERS } from '../src/data/singers';
import { previewImport, sortSongsByLength, getEffectiveLength } from '../shared/songs';
import { hashPassword, randomKey, verifyPassword } from '../worker/security';

const fixture = {
  modules: true,
  scriptPath: '.wrangler/test/index.js',
  compatibilityDate: '2026-01-01',
  serviceBindings: { ASSETS: (r: Request) => new Response('viewer ' + new URL(r.url).pathname) },
};
const mf = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases: ['DB'] }));
const origin = 'https://vsinglist.top';
const query = async (sql: string) => {
  const db = await mf.getD1Database('DB');
  return db.batch(
    sql
      .trim()
      .split(/;\r?\n(?!END)(?=[A-Z-]|\r?\n)/)
      .map((s) => db.prepare(s.trim()))
  );
};
type Credential = { url: string; password: string; id: string };
let root: Credential, moxy: Credential, koi: Credential;

async function client(credential: Credential, url = credential.url) {
  const { origin, pathname } = new URL(url);
  const response = await mf.dispatchFetch(url);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes('创作者工作台'));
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
    const res = await mf.dispatchFetch(host + '/api/' + path, {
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
    const data = (await res.json()) as any;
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
  const seed = catalogSQL();
  assert.ok(seed.split('\n').every((line) => Buffer.byteLength(line) < 100000));
  await query(seed);
  const { credentials, sql } = await accountsSQL();
  [root, moxy, koi] = credentials;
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
    '画，星空 - 周杰伦、Hello / Adele;HELLO；雨が降る\n海',
    SINGERS[0].songs.slice(0, 1)
  );
  assert.equal(result.skipped, 2);
  assert.equal(result.songs[1].artist, 'Adele');
  assert.equal(getEffectiveLength('星空（现场）！'), 2);
  const songs = previewImport('My Day,夜空（版本）！,あの,我,Something,君が好き,她,Go', []).songs;
  assert.deepEqual(
    sortSongsByLength(songs.map((s, i) => ({ ...s, id: String(i), style: '流行' }))).map((s) => s.title),
    ['我', '她', '夜空（版本）！', 'あの', '君が好き', 'Go', 'Something', 'My Day']
  );
});

test('absent or empty D1 keeps viewer available', async () => {
  for (const d1Databases of [[], ['DB']]) {
    const empty = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases }));
    try {
      if (d1Databases.length)
        await (await empty.getD1Database('DB')).exec('CREATE TABLE singers(id,version,profile)');
      const result = await empty.dispatchFetch(origin + '/api/catalog');
      assert.deepEqual(await result.json(), { version: '', singers: [] });
      assert.equal(await (await empty.dispatchFetch(root.url)).text(), 'viewer /');
    } finally {
      await empty.dispose();
    }
  }
});

test('public catalog matches both source profiles and never exposes credentials', async () => {
  const result = await mf.dispatchFetch(origin + '/api/catalog');
  const data = (await result.json()) as any;
  assert.deepEqual(data.singers, JSON.parse(JSON.stringify(SINGERS)));
  assert.deepEqual(
    data.singers.map((s: any) => s.songs.length),
    [192, 1004]
  );
  assert.ok(JSON.stringify(data).includes('三Z-STUDIO/HOYO-MiX'));
  assert.deepEqual(await (await mf.dispatchFetch(origin + '/api/version')).json(), { version: data.version });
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

test('built login, singer workbench and themed admin switch run in DOM', async () => {
  await loginUI(mf, moxy);
  await loginUI(mf, root, true);
});
test('viewer cleans URLs, checks versions and retains search and filter state', viewerUI);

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
  assert.equal((await a('admin/singers')).data.length, 2);
  const full = (await a('admin/singers/koi/profile')).data;
  assert.equal(
    (await a('admin/singers/koi/profile', { profile: full.profile, expectedVersion: 1 })).status,
    200
  );
  const newSinger = (await a('admin/singers', { name: '测试新歌手' })).data;
  const path = 'admin/singers/' + newSinger.id + '/';
  const c = await client(newSinger);
  await c.login();
  assert.equal((await c.api('me/profile')).data.profile.name, '测试新歌手');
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
