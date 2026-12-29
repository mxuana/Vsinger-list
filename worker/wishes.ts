import type { D1Database } from '@cloudflare/workers-types';
import type { SingerProfile } from '../src/types';
import { canonicalSlug, hostSlug } from '../shared/singerUrl';
import { json, type Context, type Session } from './auth';
import { check } from './profile';
import { digest } from './security';

const RATE_WINDOW_SEC = 3600;
const RATE_MAX = 5;
const MAX_OPEN_WISHES = 200;
const poolFull = '许愿池暂时装满啦，等主播整理后再来投递吧';
const hasRoom = "(SELECT COUNT(*) FROM song_wishes WHERE singer_id=? AND status='open') < ?";

export interface WishRow {
  id: number;
  title: string;
  artist: string;
  note: string;
  votes: number;
  status: 'open' | 'done' | 'hidden';
  created_at: number;
  updated_at: number;
}

function cleanPlainText(value: unknown, max: number, required = false, label = '内容') {
  if (value === undefined || value === null) {
    check(!required, `请填写${label}`);
    return '';
  }
  check(typeof value === 'string', `${label}格式有误`);
  const trimmed = value.trim();
  check(!required || trimmed.length > 0, `请填写${label}`);
  check(trimmed.length <= max, `${label}最多 ${max} 字`);
  check(!/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(trimmed), `${label}请使用纯文本`);
  return trimmed;
}

export function normalizeWishKey(title: string) {
  return title
    .trim()
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s\-—–_·.,，。!?！？'"“”‘’《》【】\[\]~～]+/g, '') || title.trim().toLowerCase();
}

async function readSmallJson(request: Request, limit = 2048): Promise<Record<string, unknown>> {
  check(request.headers.get('Content-Type')?.split(';')[0] === 'application/json', '请求格式有误');
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null) check(Number(contentLength) <= limit, '请求过大', 413);
  const reader = request.body?.getReader();
  check(reader, '请求内容为空');
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    check(size <= limit, '请求过大', 413);
    raw += decoder.decode(chunk.value, { stream: true });
  }
  const parsed = JSON.parse(raw + decoder.decode());
  check(parsed && typeof parsed === 'object' && !Array.isArray(parsed), '请求格式有误');
  return parsed as Record<string, unknown>;
}

export async function submitPublicWish(request: Request, db: D1Database, url: URL) {
  // Basic same-origin check so third-party sites cannot submit wishes cross-origin.
  const origin = request.headers.get('Origin');
  if (origin) check(origin === url.origin, '来源校验未通过', 403);

  const body = await readSmallJson(request);
  const title = cleanPlainText(body.title, 60, true, '想听的歌名');
  const artist = cleanPlainText(body.artist, 60, false, '原唱/版本');
  const note = cleanPlainText(body.note, 100, false, '寄语');

  const host = hostSlug(url.hostname);
  const slug = host ?? canonicalSlug(url.searchParams.get('slug') || url.searchParams.get('singer') || 'moxy');
  const row = await db
    .prepare('SELECT id, profile FROM singers WHERE slug=?')
    .bind(slug)
    .first<{ id: string; profile: string }>();
  check(row, '未找到对应歌单', 404);

  const profile = JSON.parse(row.profile) as SingerProfile;
  check(profile.wishEnabled === true, '该主播暂未开启想听许愿池', 403);

  const normKey = normalizeWishKey(title);
  const alreadyInCatalog = profile.songs.find((s) => normalizeWishKey(s.title) === normKey);
  check(!alreadyInCatalog, `《${alreadyInCatalog?.title}》已经在歌单里啦，可以直接搜索点歌哦`, 409);

  // Privacy-safe per-visitor rate limit (stores only SHA-256 hash of IP + singerId).
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'local';
  const rateKey = await digest(`${row.id}:${ip}`);
  const now = Math.floor(Date.now() / 1000);
  const [, rate, wish] = await db.batch<{ title: string; votes: number }>([
    db.prepare('DELETE FROM wish_rate_limits WHERE reset_at<=?').bind(now),
    db.prepare(
      `INSERT INTO wish_rate_limits(key, count, reset_at) VALUES(?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
       WHERE reset_at <= ? OR count < ?`
    ).bind(rateKey, now + RATE_WINDOW_SEC, now, now, now + RATE_WINDOW_SEC, now, RATE_MAX),
    // changes() gates this statement on the preceding rate reservation.
    // An open wish can still receive votes at capacity, without consuming a slot.
    db.prepare(
      `INSERT INTO song_wishes(singer_id, norm_key, title, artist, note, votes, status, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, 1, 'open', unixepoch(), unixepoch()
       WHERE changes()=1 AND EXISTS (SELECT 1 FROM singers WHERE id=?)
         AND (EXISTS (SELECT 1 FROM song_wishes WHERE singer_id=? AND norm_key=? AND status='open')
              OR ${hasRoom})
       ON CONFLICT(singer_id, norm_key) DO UPDATE SET
         votes = CASE WHEN song_wishes.status = 'open' THEN song_wishes.votes + 1 ELSE 1 END,
         artist = CASE WHEN song_wishes.artist = '' THEN excluded.artist ELSE song_wishes.artist END,
         note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE song_wishes.note END,
         status = 'open',
         updated_at = unixepoch()
       RETURNING title, votes`
    ).bind(row.id, normKey, title, artist, note, row.id, row.id, normKey, row.id, MAX_OPEN_WISHES),
  ]);
  check(rate.meta.changes === 1, '投递太频繁啦，一小时后再来许愿吧', 429);
  const saved = wish.results[0];
  if (!saved) {
    check(await db.prepare('SELECT 1 FROM singers WHERE id=?').bind(row.id).first(), '未找到对应歌单', 404);
    check(false, poolFull, 429);
  }
  return json({ ok: true, merged: saved.votes > 1, title: saved.title, votes: saved.votes });
}

export async function listStudioWishes(c: Context, singerId: string) {
  const { results } = await c
    .sql(
      `SELECT id, title, artist, note, votes, status, created_at, updated_at
       FROM song_wishes
       WHERE singer_id=? AND status <> 'hidden'
       ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, votes DESC, updated_at DESC
       LIMIT 200`,
      singerId
    )
    .all<WishRow>();
  return json({ wishes: results });
}

export async function mutateStudioWish(
  c: Context,
  _user: Session,
  singerId: string,
  body: { wishId?: unknown; wishAction?: unknown }
) {
  const action = body.wishAction;
  if (action === 'clear_all') {
    await c.sql('DELETE FROM song_wishes WHERE singer_id=?', singerId).run();
    return json({ ok: true });
  }
  const id = Number(body.wishId);
  check(Number.isSafeInteger(id) && id > 0, '无效的许愿记录');
  if (action === 'delete') {
    const res = await c.sql('DELETE FROM song_wishes WHERE id=? AND singer_id=?', id, singerId).run();
    check(res.meta.changes === 1, '许愿记录不存在', 404);
    return json({ ok: true });
  }
  check(action === 'done' || action === 'reopen' || action === 'hide', '不支持的操作');
  const nextStatus = action === 'done' ? 'done' : action === 'reopen' ? 'open' : 'hidden';
  const res = await c.sql(
    `UPDATE song_wishes SET status=?, updated_at=unixepoch()
     WHERE id=? AND singer_id=? AND EXISTS (SELECT 1 FROM singers WHERE id=?)
       AND (? <> 'open' OR status='open' OR ${hasRoom})`,
    nextStatus, id, singerId, singerId, nextStatus, singerId, MAX_OPEN_WISHES
  ).run();
  if (!res.meta.changes && action === 'reopen') {
    const exists = await c.sql(
      'SELECT 1 FROM song_wishes w JOIN singers s ON s.id=w.singer_id WHERE w.id=? AND w.singer_id=?',
      id, singerId
    ).first();
    check(!exists, poolFull, 429);
  }
  check(res.meta.changes === 1, '许愿记录不存在', 404);
  return json({ ok: true });
}
