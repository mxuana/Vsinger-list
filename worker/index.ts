import type { D1Database } from '@cloudflare/workers-types';
import type { SingerProfile } from '../src/types';
import { canonicalSlug, hostSlug, isViewerSlug, singerVolume } from '../shared/singerUrl';
import { avatarProxyUrl } from '../shared/canvasUtils';
import studio from './generated/studioBundle';
import { context, json, privateHeaders, type Context, type Session } from './auth';
import { blank, check, HttpError, normalize } from './profile';
import { digest, hashPassword, randomKey } from './security';
import { mallowSlug, type PublicBox } from '../shared/mallow';
import { cleanupMallow, privateMallow, publicMallow, publicMallowQuery } from './mallow';
import { proxyAvatar } from './avatar';
import { listStudioWishes, mutateStudioWish, submitPublicWish } from './wishes';
import { readPrivateStage, readPublicStage, writeStage } from './stage';

interface Env {
  DB?: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
interface Body {
  avatar: string;
  password: string;
  oldPassword: string;
  name: string;
  confirmName?: string;
  profile: SingerProfile;
  expectedVersion: number;
  version: number;
  wishId?: number;
  wishAction?: string;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function serveViewerHtml(request: Request, env: Env, url: URL) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const mallow = /^\/mallow(?:\/([^/]*))?\/?$/.exec(url.pathname);
  const slug = mallow ? mallowSlug(url) : hostSlug(url.hostname);
  const asset = () => env.ASSETS.fetch(new Request(new URL('/', request.url), { method: 'GET' }));
  const production = url.hostname.replace(/\.$/, '').endsWith('.vsinglist.top');
  if (!mallow && (!slug || (!env.DB && (!production || isViewerSlug(slug))))) return asset();
  const activity = mallow && slug && env.DB && /^[a-f0-9]{32}$/.test(mallow[1])
    ? await publicMallowQuery(env.DB, slug, mallow[1]).first<PublicBox>() : null;

  const meta = mallow ? {
    id: '', name: activity?.name || '白昼声场', subtitle: '', bio: '', avatar: '', songCount: 0,
  } : await env.DB?.prepare(
      `SELECT id,
        json_extract(profile,'$.name') AS name,
        json_extract(profile,'$.subtitle') AS subtitle,
        json_extract(profile,'$.bio') AS bio,
        json_extract(profile,'$.avatar') AS avatar,
        json_array_length(profile,'$.songs') AS songCount
      FROM singers WHERE slug=?`
    )
    .bind(slug)
    .first<{
      id: string;
      name: string | null;
      subtitle: string | null;
      bio: string | null;
      avatar: string | null;
      songCount: number | null;
    }>();
  if (!meta && production) {
    return new Response('<!doctype html><html lang="zh"><meta charset="utf-8"><title>歌单不存在</title><h1>未找到该歌单</h1></html>', {
      status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const assetRes = await asset();
  if (!meta?.name || !assetRes.ok || !assetRes.headers.get('content-type')?.includes('text/html')) {
    return assetRes;
  }
  const html = await assetRes.text();
  if (!html.includes('</head>')) {
    return new Response(html, { status: assetRes.status, headers: assetRes.headers });
  }

  const count = meta.songCount ?? 0;
  const pageTitle = mallow ? `${activity?.title ?? '棉花糖'} · ${meta.name}的收信箱` : `${meta.name} · 专属歌单`;
  const ogTitle = count > 0 ? `${meta.name} · 专属歌单（${count} 首）` : pageTitle;
  const descParts = [meta.subtitle, meta.bio].map((s) => s?.trim()).filter(Boolean);
  const description = mallow ? Array.from(activity?.description || '给主播写一封信，署名选填。').slice(0, 140).join('') : descParts.length
    ? Array.from(descParts.join(' · ')).slice(0, 140).join('')
    : `${meta.name} 的白昼声场专属歌单，点击歌名一键复制点歌指令。`;
  const canonicalUrl = url.origin + (mallow ? url.pathname : '/');
  const avatar = meta.avatar?.trim() || '';
  const ogImage = avatar.startsWith('/avatars/')
    ? `${url.origin}${avatar}`
    : /^https:\/\//i.test(avatar)
      ? `${url.origin}${avatarProxyUrl(meta.id, avatar)}`
      : '';

  const tags = [
    ...(mallow ? ['<meta name="robots" content="noindex, nofollow" />'] : []),
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="白昼声场" />`,
    `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    ...(ogImage ? [`<meta property="og:image" content="${escapeHtml(ogImage)}" />`] : []),
    `<meta name="twitter:card" content="summary" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
  ].join('\n    ');

  const injected = html
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(pageTitle)}</title>`)
    .replace('</head>', () => `    ${tags}\n  </head>`);

  const headers = new Headers(assetRes.headers);
  if (mallow) {
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    headers.set('Referrer-Policy', 'no-referrer');
  }
  headers.delete('content-length');
  headers.delete('etag');
  headers.delete('last-modified');
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'no-cache, no-store, must-revalidate');
  return new Response(injected, { status: assetRes.status, headers });
}

async function catalog(db: D1Database | undefined, url: URL) {
  const full = url.pathname === '/api/catalog';
  const empty = full ? { singers: [], version: '' } : { version: '' };
  if (!db) return json(empty);
  const host = hostSlug(url.hostname);
  const slug = host ?? canonicalSlug(url.searchParams.get('slug') || url.searchParams.get('singer') || 'moxy');
  const row = await db
    .prepare('SELECT rowid,id,version' + (full ? ',profile' : '') + ' FROM singers WHERE slug=?')
    .bind(slug)
    .first<{ rowid: number; id: string; version: number; profile: string }>();
  // A bound database is authoritative even for query-selected singers.
  if (!row) return json(empty, 404);
  const version = row.id + '.' + row.version;
  const volume = singerVolume(row.id, row.rowid);
  if (!full) return json({ version, volume });
  // D1 enforces json_valid(profile). Avoid a full parse and re-encode on every visit.
  return new Response(
    '{"version":' + JSON.stringify(version) + ',"volume":' + volume + ',"singers":[' + row.profile + ']}',
    {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }
  );
}

async function deleteSinger(c: Context, user: Session, id: string, confirmName: unknown) {
  const { sql, db } = c;
  // Re-evaluate both guards inside the same D1 transaction as every delete.
  // A concurrent rename or another deletion can therefore only cause a no-op.
  const target = `SELECT id FROM singers WHERE id=? AND json_extract(profile,'$.name')=?
    AND EXISTS (SELECT 1 FROM singers WHERE id<>?)`;
  const args = [id, typeof confirmName === 'string' ? confirmName : null, id] as const;
  const account = `SELECT id FROM accounts WHERE role='singer' AND singer_id=(${target})`;
  const results = await db.batch<{ total: number }>([
    sql(`SELECT (SELECT count(*) FROM singers) AS total FROM singers WHERE id=?`, id),
    sql(`DELETE FROM sessions WHERE account_id=(${account})`, ...args),
    sql(`DELETE FROM login_attempts WHERE account_id=(${account})`, ...args),
    sql(`DELETE FROM entry_keys WHERE account_id=(${account})`, ...args),
    sql(`DELETE FROM accounts WHERE role='singer' AND singer_id=(${target})`, ...args),
    sql(`DELETE FROM singer_versions WHERE singer_id=(${target})`, ...args),
    sql(`DELETE FROM song_wishes WHERE singer_id=(${target})`, ...args),
    sql(`DELETE FROM mallow_boxes WHERE singer_id=(${target})`, ...args),
    sql(`DELETE FROM live_stage WHERE singer_id=(${target})`, ...args),
    sql(`INSERT INTO audit_logs(actor,action,target) SELECT ?,'删除主播',? WHERE EXISTS (${target})`,
      user.id, id, ...args),
    sql(`DELETE FROM singers WHERE id=(${target})`, ...args),
  ]);
  const row = results[0].results[0];
  check(row, '主播不存在', 404);
  check(row.total > 1, '至少保留一位主播');
  check(results.at(-1)?.meta.changes === 1, '主播名称不匹配，请输入当前已发布的完整名称');
  return json({ ok: true });
}

async function accounts(c: Context, user: Session, path: string, write: boolean, body: Body) {
  const { sql, db, audit } = c;
  if (!write && path === '/api/admin/audit') {
    return json((await sql('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all()).results);
  }
  if (path === '/api/admin/singers') {
    if (!write)
      return json(
        (await sql("SELECT id,slug,json_extract(profile,'$.name') AS name FROM singers ORDER BY rowid").all())
          .results
      );
    const id = 'v-' + randomKey().slice(0, 10);
    const profile = blank(id, body.name);
    const host = id + '.vsinglist.top',
      password = randomKey().slice(0, 24),
      key = randomKey();
    await db.batch([
      sql(
        `INSERT INTO singers(rowid,id,slug,profile,actor,action)
         VALUES((SELECT max(4,coalesce(max(rowid),0))+1 FROM singers),?,?,?,?,'新增主播')`,
        id,
        id,
        JSON.stringify(profile),
        user.id
      ),
      sql("INSERT INTO accounts VALUES(?,'singer',?,?)", id, id, await hashPassword(password)),
      sql('INSERT INTO entry_keys VALUES(?,?,?)', await digest(key), id, host),
    ]);
    return json({ id, password, url: 'https://' + host + '/' + key });
  }
  const match = /^\/api\/admin\/singers\/([\w-]+)\/(reset|rotate)$/.exec(path);
  const self = path === '/api/admin/rotate';
  if (!write || (!match && !self)) return;
  const target = self ? user.id : match![1];
  const account = await sql(
    'SELECT a.id,e.host FROM accounts a JOIN entry_keys e ON a.id=e.account_id WHERE ' +
      (self ? 'a.id=?' : "a.singer_id=? AND a.role='singer'"),
    target
  ).first<{ id: string; host: string }>();
  check(account, '账号不存在', 404);
  const rotate = self || match![2] === 'rotate';
  const secret = randomKey().slice(0, rotate ? 32 : 24);
  const [updated] = await db.batch([
    rotate
      ? sql('UPDATE entry_keys SET digest=? WHERE account_id=?', await digest(secret), account.id)
      : sql('UPDATE accounts SET password_hash=? WHERE id=?', await hashPassword(secret), account.id),
    audit(user.id, rotate ? '轮换入口' : '重置密码', target),
    sql('DELETE FROM sessions WHERE account_id=? AND changes()>0', account.id),
    c.clearAttempts(account.id),
  ]);
  check(updated.meta.changes > 0, '账号不存在或入口已失效', 404);
  return json(rotate ? { url: 'https://' + account.host + '/' + secret } : { password: secret });
}

async function edit(c: Context, user: Session, id: string, action: string, write: boolean, body: Body) {
  const { sql } = c;
  if (!write && action === 'wishes') return listStudioWishes(c, id);
  if (write && action === 'wishes/action') return mutateStudioWish(c, user, id, body);
  if (!write && action === 'history') {
    return json(
      (
        await sql(
          `SELECT version,created_at,actor,action,json_array_length(profile,'$.songs') AS count
      FROM singer_versions WHERE singer_id=? ORDER BY version DESC`,
          id
        ).all()
      ).results
    );
  }
  const historical = /^history\/(\d+)$/.exec(action);
  if (!write && (action === 'profile' || historical)) {
    const row = await (
      historical
        ? sql(
            'SELECT profile,version FROM singer_versions WHERE singer_id=? AND version=?',
            id,
            Number(historical[1])
          )
        : sql('SELECT profile,version,slug,rowid FROM singers WHERE id=?', id)
    ).first<{ profile: string; version: number; slug?: string; rowid?: number }>();
    check(row, '未找到这个版本', 404);
    const { rowid, ...record } = row;
    return json({ ...record, profile: JSON.parse(row.profile), volume: rowid === undefined ? undefined : singerVolume(id, rowid) });
  }
  check(write && (action === 'profile' || action === 'restore'), '请求不存在', 404);
  check(Number.isSafeInteger(body.expectedVersion) && body.expectedVersion > 0, '缺少当前版本');
  const restore = action === 'restore';
  let data: string;
  if (restore) {
    check(Number.isSafeInteger(body.version));
    const snapshot = await sql(
      'SELECT profile FROM singer_versions WHERE singer_id=? AND version=?',
      id,
      body.version
    ).first<string>('profile');
    check(snapshot, '版本不存在', 404);
    data = snapshot;
  } else {
    data = normalize(body.profile, id);
  }
  const updated = await sql(
    `UPDATE singers SET profile=?,version=version+1,actor=?,action=?
    WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch())`,
    data,
    user.id,
    restore ? '恢复 v' + body.version : '发布',
    id,
    body.expectedVersion,
    user.digest
  ).run();
  if (!updated.meta.changes) {
    const alive = await sql(
      'SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch()',
      user.digest
    ).first();
    check(alive, '登录已过期，请重新打开入口', 401);
    check(false, '已有更新，请保留本地修改并重新载入最新版本', 409);
  }
  return json({ version: body.expectedVersion + 1, profile: JSON.parse(data) });
}

async function api(request: Request, c: Context, path: string) {
  const key = request.headers.get('X-Entry') ?? '';
  const write = request.method === 'POST';
  check(write || request.method === 'GET', '请求不存在', 404);
  let body = {} as Body;
  const signIn = path === '/api/session' && write;
  const user = signIn ? null : await c.session();
  if (write) {
    if (signIn) c.checkLoginOrigin();
    else c.csrf(user?.csrf);
    check(request.headers.get('Content-Type')?.split(';')[0] === 'application/json');
    const limit = signIn || path === '/api/avatar-preview' ? 4096 : 1800000;
    check(Number(request.headers.get('Content-Length')) <= limit, '请求过大', 413);
    const reader = request.body?.getReader();
    check(reader);
    const decoder = new TextDecoder();
    let raw = '',
      size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      check(size <= limit, '请求过大', 413);
      raw += decoder.decode(chunk.value, { stream: true });
    }
    body = JSON.parse(raw + decoder.decode());
    check(body && typeof body === 'object');
  }
  if (path === '/api/session') {
    if (signIn) return c.login(key, body.password);
    const account = await c.entry(key);
    check(account, '请重新打开入口', 401);
    if (user?.id === account.id) return json({ role: user.role, singerId: user.singer_id, csrf: user.csrf });
    const info = account.singer_id
      ? await c
          .sql(
            `SELECT json_extract(profile,'$.name') AS name,
      json_extract(profile,'$.avatar') AS avatar,json_extract(profile,'$.theme.accent') AS accent
      FROM singers WHERE id=?`,
            account.singer_id
          )
          .first()
      : { name: '白昼声场' };
    return json({ info, reauthenticate: user ? true : undefined });
  }
  check(user, '登录已过期，请重新打开入口', 401);
  if (write && path === '/api/avatar-preview') return proxyAvatar(body.avatar, true);
  if (write && path === '/api/logout') {
    await c.sql('DELETE FROM sessions WHERE digest=?', user.digest).run();
    return json({ ok: true }, 200, c.cookie('session', '', 0));
  }
  if (write && path === '/api/password') return c.changePassword(user, body.oldPassword, body.password);
  if (path.startsWith('/api/admin/')) {
    check(user.role === 'admin', '没有访问权限', 403);
    const deletion = /^\/api\/admin\/singers\/([\w-]+)\/delete$/.exec(path);
    if (write && deletion) return deleteSinger(c, user, deletion[1], body.confirmName);
    const result = await accounts(c, user, path, write, body);
    if (result) return result;
    const match = /^\/api\/admin\/singers\/([\w-]+)\/(.+)$/.exec(path);
    check(match, '请求不存在', 404);
    return edit(c, user, match[1], match[2], write, body);
  }
  check(path.startsWith('/api/me/') && user.role === 'singer' && user.singer_id, '没有访问权限', 403);
  return edit(c, user, user.singer_id, path.slice('/api/me/'.length), write, body);
}

export default {
  async scheduled(_event: unknown, env: Env) {
    if (env.DB) await env.DB.batch(cleanupMallow(env.DB));
  },
  async fetch(request: Request, env: Env) {
    const res = await route(request, env);
    return request.method === 'HEAD' ? new Response(null, res) : res;
  },
};

async function route(request: Request, env: Env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/')) {
    try {
      const avatar = /^\/api\/avatar\/([\w-]+)$/.exec(path);
      if (request.method === 'GET' && avatar) {
        // Bundled avatars are local assets and never need a proxy.
        const boundSlug = hostSlug(url.hostname);
        const src = boundSlug
          ? await env.DB?.prepare("SELECT json_extract(profile,'$.avatar') AS src FROM singers WHERE id=? AND slug=?")
              .bind(avatar[1], boundSlug)
              .first<string>('src')
          : await env.DB?.prepare("SELECT json_extract(profile,'$.avatar') AS src FROM singers WHERE id=?")
              .bind(avatar[1])
              .first<string>('src');
        check(src && !src.startsWith('/'), '没有外部头像', 404);
        return await proxyAvatar(src, false);
      }
      const read = request.method === 'GET' || request.method === 'HEAD';
      if (read && (path === '/api/catalog' || path === '/api/version')) {
        return await catalog(env.DB, url);
      }
      const mallow = /^\/api\/mallow\/([^/]+)$/.exec(path);
      if (mallow && (read || request.method === 'POST')) {
        check(env.DB, '暂时无法使用', 503);
        return await publicMallow(request, env.DB, url, mallow[1]);
      }
      if (path.startsWith('/api/studio/mallow/')) {
        check(env.DB, '暂时无法使用', 503);
        return await privateMallow(request, context(request, env.DB), url);
      }
      if (read && path === '/api/stage') {
        check(env.DB, '暂时无法使用', 503);
        return await readPublicStage(env.DB, url);
      }
      if ((request.method === 'GET' || request.method === 'PUT') && path === '/api/studio/stage') {
        check(env.DB, '暂时无法使用', 503);
        const c = context(request, env.DB);
        const user = await c.session();
        check(user, '登录已过期，请重新打开入口', 401);
        return request.method === 'GET'
          ? await readPrivateStage(c, user, url)
          : await writeStage(request, c, user, url);
      }
      if (request.method === 'POST' && path === '/api/wishes') {
        check(env.DB, '暂时无法使用', 503);
        return await submitPublicWish(request, env.DB, url);
      }
      check(env.DB, '暂时无法使用', 503);
      return await api(request, context(request, env.DB), path);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      if (e instanceof SyntaxError) return json({ error: '数据格式错误' }, 400);
      return json({ error: '暂时无法完成，请稍后再试' }, 503);
    }
  }
  if (env.DB && request.method === 'GET' && /^\/[a-f0-9]{32}$/.test(path)) {
    const c = context(request, env.DB);
    if (await c.entry(path.slice(1)).catch(() => null)) {
      const challenge = c.challenge();
      return new Response(studio.replace('__CHALLENGE__', challenge), {
        headers: {
          ...privateHeaders,
          'Content-Type': 'text/html; charset=utf-8',
          'Set-Cookie': c.cookie('challenge', challenge, 3600),
          'Content-Security-Policy':
            "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.loli.net; font-src https://gstatic.loli.net https://fonts.loli.net; img-src 'self' https: data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        },
      });
    }
  }
  // Serve the root asset directly (injecting per-singer OG metadata on bound subdomains).
  return serveViewerHtml(request, env, url);
}
