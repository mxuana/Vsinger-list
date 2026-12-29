import type { D1Database } from '@cloudflare/workers-types';
import { boxStates, deliveryIssue, mallowSlug, plainText, type BoxFields, type PublicBox } from '../shared/mallow';
import { json, type Context } from './auth';
import { check } from './profile';
import { digest, randomKey } from './security';
import { readLimitedJson } from './request';

export function cleanupMallow(db: D1Database) {
  return [
    db.prepare('DELETE FROM mallow_letters WHERE expires_at <= unixepoch()'),
    db.prepare('DELETE FROM mallow_rate_limits WHERE expires_at <= unixepoch()'),
  ];
}

function text(value: unknown, limit: number, label: string, multiline = false, required = false) {
  check(typeof value === 'string' && plainText(value, multiline), label + '请使用纯文本');
  const clean = value.replace(/\r\n?|\u2028|\u2029/g, '\n').trim();
  check(!required || clean, '请填写' + label);
  check(Array.from(clean).length <= limit, `${label}最多 ${limit} 字`);
  return clean;
}

const publicFrom = `FROM mallow_boxes b JOIN singers s ON b.singer_id=s.id
  WHERE b.public_code=? AND s.slug=? AND b.status<>'draft'`;
const full = '(SELECT count(*) FROM mallow_letters WHERE box_id=b.id AND expires_at > unixepoch()) >= 2000';
export function publicMallowQuery(db: D1Database, slug: string, code: string) {
  return db.prepare(`SELECT b.title,b.description,b.status,b.deadline,b.max_length,
    json_extract(s.profile,'$.name') AS name,
    b.deadline IS NOT NULL AND b.deadline<=unixepoch() AS expired, ${full} AS full
    ${publicFrom}`).bind(code, slug);
}

export async function publicMallow(request: Request, db: D1Database, url: URL, code: string) {
  const slug = mallowSlug(url);
  const missing = '收信链接已失效，请向主播索取新链接。';
  check(slug && /^[a-f0-9]{32}$/.test(code), missing, 404);
  const query = publicMallowQuery(db, slug, code);
  const batch = [...cleanupMallow(db), query];
  const post = request.method === 'POST';
  let length = 0;
  if (post) {
    check(request.headers.get('Origin') === url.origin, '来源校验未通过', 403);
    const input = await readLimitedJson(request, 4096);
    const body = text(input.body, 500, '正文', true, true);
    const author = text(input.author_name === undefined ? '' : input.author_name, 24, '署名');
    length = Array.from(body).length;
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const hash = await digest(slug + ':' + ip);
    // Reserve only eligible slots. The adjacent INSERT sees this transaction's
    // reservation via changes(), even if many requests compete for the last slot.
    batch.push(
      db.prepare(`INSERT INTO mallow_rate_limits(box_id,source_hash,expires_at)
        SELECT b.id,?,unixepoch()+3600 ${publicFrom}
        AND b.status='open' AND (b.deadline IS NULL OR b.deadline>unixepoch())
        AND b.max_length>=? AND NOT (${full})
        AND (SELECT count(*) FROM mallow_rate_limits
          WHERE box_id=b.id AND source_hash=? AND expires_at > unixepoch()) < 5`)
        .bind(hash, code, slug, length, hash),
      db.prepare(`INSERT INTO mallow_letters(box_id,body,author_name)
        SELECT b.id,?,? ${publicFrom} AND changes()=1`).bind(body, author, code, slug)
    );
  }
  const [, , info, , delivery] = await db.batch<PublicBox>(batch);
  const box = info.results[0];
  check(box, missing, 404);
  if (!post) return json(box);
  if (delivery.meta.changes === 1) return json({ ok: true });
  const issue = deliveryIssue(box);
  check(!issue, issue, box.full ? 429 : 409);
  check(length <= box.max_length, `正文最多 ${box.max_length} 字`);
  return json({ error: '每小时最多投递 5 封，请稍后再来。' }, 429);
}

function fields(body: Record<string, unknown>, previous?: BoxFields) {
  const {
    title, description = '', status = 'draft', deadline = null, max_length = 500,
  } = { ...previous, ...body };
  check(typeof status === 'string' && Object.hasOwn(boxStates, status), '无效的收信状态');
  check(deadline === null || (typeof deadline === 'number' && Number.isSafeInteger(deadline)
    && deadline > 0 && deadline <= 253402300799), '截止时间有误');
  check(typeof max_length === 'number' && Number.isInteger(max_length) && max_length >= 1 && max_length <= 500,
    '单封字数上限应为 1 至 500');
  return [text(title, 48, '活动标题', false, true), text(description, 1000, '活动描述', true),
    status, deadline, max_length];
}

const filters = {
  all: '1', unread: 'is_read=0', read: 'is_read=1', featured: 'featured=1',
  archived: 'archived=1', picks: 'featured=1 AND archived=0',
};
const updates = {
  read: 'is_read=1', unread: 'is_read=0', feature: 'featured=1', unfeature: 'featured=0',
  archive: 'archived=1', unarchive: 'archived=0',
};
const alive = 'EXISTS(SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch())';
const owned = `id=? AND singer_id=? AND ${alive}`;
const stale = '活动或来信已变化，请刷新后重试';

export async function privateMallow(request: Request, c: Context, url: URL) {
  const user = await c.session();
  check(user, '登录已过期，请重新打开入口', 401);
  const { sql, db } = c;
  const singer = user.singer_id;
  check(user.role === 'singer' && singer && await sql('SELECT 1 FROM singers WHERE id=? AND slug=?',
    singer, mallowSlug(url)).first(), '仅主播本人可使用收信箱', 403);
  const match = /^\/api\/studio\/mallow\/boxes(?:\/([1-9]\d*)(\/letters(?:\/action)?)?)?$/.exec(url.pathname);
  const write = request.method === 'POST';
  check(match && (write || request.method === 'GET'), '请求不存在', 404);
  const [, rawId, path] = match;
  if (write) c.csrf(user.csrf);
  const input = write ? await readLimitedJson(request, 16384) : {};
  const clean = cleanupMallow(db);
  if (!rawId) {
    if (!write) {
      const [, , boxes] = await db.batch([...clean, sql(`SELECT b.*,count(l.id) AS total,
        coalesce(sum(1-l.is_read),0) AS unread,coalesce(sum(l.featured),0) AS featured
        FROM mallow_boxes b LEFT JOIN mallow_letters l ON l.box_id=b.id AND l.expires_at > unixepoch()
        WHERE singer_id=? AND ${alive} GROUP BY b.id ORDER BY b.id DESC`, singer, user.digest)]);
      return json({ boxes: boxes.results });
    }
    const [, , created] = await db.batch([...clean, sql(`INSERT INTO mallow_boxes
      (singer_id,public_code,title,description,status,deadline,max_length)
      SELECT ?,?,?,?,?,?,? WHERE ${alive} RETURNING *`, singer, randomKey(), ...fields(input), user.digest)]);
    check(created.results.length, '登录已过期', 401);
    return json({ box: created.results[0] });
  }

  const id = Number(rawId);
  check(Number.isSafeInteger(id), '活动不存在', 404);
  const owner = [id, singer, user.digest];
  const getBox = sql(`SELECT * FROM mallow_boxes WHERE ${owned}`, ...owner);
  if (!write) {
    check(path === '/letters', '请求不存在', 404);
    const params = url.searchParams;
    const filter = params.get('filter') || 'all';
    const q = (params.get('q') || '').trim();
    const letterId = Number(params.get('id') ?? 0);
    check(Number.isSafeInteger(letterId) && letterId >= 0);
    const before = Number(params.get('before') || Number.MAX_SAFE_INTEGER);
    check(Object.hasOwn(filters, filter) && q.length <= 500 && Number.isSafeInteger(before) && before > 0);
    const [, , box, rows] = await db.batch<{ rev: number }>([...clean, getBox,
      sql(`SELECT * FROM mallow_letters WHERE box_id=(SELECT id FROM mallow_boxes WHERE ${owned})
        AND expires_at > unixepoch() AND (?=0 OR id=?) AND id<? AND ${filters[filter as keyof typeof filters]}
        AND (instr(lower(body),lower(?)) OR instr(lower(author_name),lower(?)))
        ORDER BY id DESC LIMIT 31`, ...owner, letterId, letterId, before, q, q)]);
    check(box.results.length, '活动不存在', 404);
    return json({ rev: box.results[0].rev, letters: rows.results.slice(0, 30), more: rows.results.length > 30 });
  }

  const box = await getBox.first<BoxFields & { rev: number }>();
  check(box, '活动不存在', 404);
  const rev = input.rev;
  check(typeof rev === 'number' && Number.isSafeInteger(rev) && rev > 0, '缺少活动版本');
  const guard = `${owned} AND rev=?`;
  const args = [...owner, rev];
  const action = input.action;
  if (path === '/letters/action') {
    const ids = input.ids;
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= 2000
      && ids.every(i => Number.isSafeInteger(i) && i > 0), '请选择来信');
    check(typeof action === 'string' && (action === 'delete' || Object.hasOwn(updates, action)), '无效操作');
    const targets = 'box_id=? AND expires_at > unixepoch() AND id IN (SELECT value FROM json_each(?))';
    const selection = [id, JSON.stringify(ids)];
    const op = action === 'delete' ? 'DELETE FROM mallow_letters'
      : 'UPDATE mallow_letters SET ' + updates[action as keyof typeof updates];
    // One revision covers the entire batch. Refuse stale/foreign selections as a unit.
    const [, , changed, letters] = await db.batch<{ rev: number }>([...clean,
      sql(`UPDATE mallow_boxes SET rev=rev+1 WHERE ${guard}
        AND (SELECT count(*) FROM mallow_letters WHERE ${targets})=? RETURNING rev`, ...args, ...selection, ids.length),
      sql(`${op} WHERE changes()=1 AND ${targets}`, ...selection)]);
    check(changed.results.length && letters.meta.changes === ids.length, stale, 409);
    return json({ rev: changed.results[0].rev });
  }
  check(!path, '请求不存在', 404);
  check(action === undefined || action === 'update' || action === 'reset' || action === 'delete', '无效操作');
  if (action === 'delete') check(input.confirmTitle === box.title, '请输入完整活动标题');
  const mutation = action === 'delete'
    ? sql(`DELETE FROM mallow_boxes WHERE ${guard} AND title=? RETURNING id`, ...args, box.title)
    : action === 'reset'
      ? sql(`UPDATE mallow_boxes SET public_code=?,rev=rev+1 WHERE ${guard} RETURNING *`, randomKey(), ...args)
      : sql(`UPDATE mallow_boxes SET title=?,description=?,status=?,deadline=?,max_length=?,rev=rev+1
          WHERE ${guard} RETURNING *`, ...fields(input, box), ...args);
  const [, , result] = await db.batch([...clean, mutation]);
  check(result.results.length, stale, 409);
  return json(action === 'delete' ? { ok: true } : { box: result.results[0] });
}
