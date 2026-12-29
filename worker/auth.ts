import type { D1Database } from '@cloudflare/workers-types';
import { digest, hashPassword, randomKey, verifyPassword } from './security';
import { check, field } from './profile';

export type Account = {
  id: string;
  role: 'admin' | 'singer';
  singer_id: string | null;
  password_hash: string;
};
export type Session = Account & { csrf: string; digest: string };
export const privateHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
};
export function json(value: unknown, status = 200, cookie?: string) {
  return Response.json(value, {
    status,
    headers: { ...privateHeaders, ...(cookie && { 'Set-Cookie': cookie }) },
  });
}

export function context(request: Request, db: D1Database) {
  const url = new URL(request.url);
  const local = url.protocol === 'http:' && /^(?:[a-z0-9-]+\.)?localhost$|^127\.0\.0\.1$/.test(url.hostname);
  const host = local ? url.hostname.replace(/localhost$|127\.0\.0\.1$/, 'vsinglist.top') : url.hostname;
  const prefix = local ? 'vs_' : '__Host-vs_';
  const cookie = (key: string, value: string, age: number) =>
    prefix +
    key +
    '=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    age +
    (local ? '' : '; Secure');
  const read = (key: string) =>
    request.headers
      .get('Cookie')
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(prefix + key + '='))
      ?.split('=')[1];
  const sql = (query: string, ...args: unknown[]) => db.prepare(query).bind(...args);
  // Must immediately follow the guarded write in the same batch.
  const audit = (actor: string, action: string, target: string) =>
    sql('INSERT INTO audit_logs(actor,action,target) SELECT ?,?,? WHERE changes()>0', actor, action, target);

  async function entry(key: string) {
    if (!/^[a-f0-9]{32}$/.test(key) || (!local && url.protocol !== 'https:')) return null;
    return sql(
      'SELECT a.* FROM entry_keys e JOIN accounts a ON a.id=e.account_id WHERE e.digest=? AND e.host=?',
      await digest(key),
      host
    ).first<Account>();
  }
  async function session() {
    const key = read('session');
    if (!key || (!local && url.protocol !== 'https:')) return null;
    return sql(
      'SELECT a.*,s.csrf,s.digest FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=? AND s.host=? AND s.expires>unixepoch()',
      await digest(key),
      host
    ).first<Session>();
  }
  function csrf(expected?: string) {
    check(
      expected &&
        request.headers.get('Origin') === url.origin &&
        request.headers.get('X-CSRF-Token') === expected,
      '请求已失效，请重新打开入口',
      403
    );
  }
  function checkLoginOrigin() {
    csrf(read('challenge'));
  }
  function challenge() {
    const previous = read('challenge');
    return previous && /^[a-f0-9]{32}$/.test(previous) ? previous : randomKey();
  }
  async function verify(account: Account, password: string) {
    const denied = '密码错误或暂时无法登录，请稍后再试';
    const blocked = await sql(
      'SELECT 1 FROM login_attempts WHERE account_id=? AND retry_at>unixepoch()',
      account.id
    ).first();
    check(!blocked, denied, 429);
    if (!(await verifyPassword(field(password, 256), account.password_hash))) {
      await sql(
        `INSERT INTO login_attempts VALUES(?,1,0) ON CONFLICT(account_id) DO UPDATE SET
        failures=failures+1, retry_at=CASE WHEN failures>=4 THEN unixepoch() + (30 << min(failures-4,7)) ELSE 0 END`,
        account.id
      ).run();
      check(false, denied, 401);
    }
  }
  const clearAttempts = (id: string) => sql('DELETE FROM login_attempts WHERE account_id=?', id);
  async function login(key: string, password: string) {
    const account = await entry(key);
    check(account, '密码错误或暂时无法登录，请稍后再试', 401);
    await verify(account, password);
    const token = randomKey(),
      nonce = randomKey();
    // Recheck credentials atomically in case a reset or rotation finished during PBKDF2.
    const result = await db.batch([
      sql(
        `INSERT INTO sessions(digest,account_id,host,csrf,expires)
        SELECT ?,a.id,e.host,?,unixepoch()+43200 FROM accounts a JOIN entry_keys e ON a.id=e.account_id
        WHERE a.id=? AND a.password_hash=? AND e.digest=? AND e.host=?`,
        await digest(token),
        nonce,
        account.id,
        account.password_hash,
        await digest(key),
        host
      ),
      audit(account.id, '登录', account.id),
      clearAttempts(account.id),
      sql('DELETE FROM sessions WHERE expires<=unixepoch()'),
    ]);
    check(result[0].meta.changes, '请重新打开入口', 401);
    return json(
      { role: account.role, singerId: account.singer_id, csrf: nonce },
      200,
      cookie('session', token, 43200)
    );
  }
  async function changePassword(user: Session, old: string, next: string) {
    const clean = field(next, 256);
    check(clean.trim().length >= 12 && clean === clean.trim() && clean !== old, '新密码至少 12 位、不能含首尾空格，且需与原密码不同');
    await verify(user, old);
    const hash = await hashPassword(clean);
    const [updated] = await db.batch([
      sql(
        'UPDATE accounts SET password_hash=? WHERE id=? AND password_hash=? AND EXISTS(SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch())',
        hash,
        user.id,
        user.password_hash,
        user.digest
      ),
      audit(user.id, '修改密码', user.id),
      sql(
        'DELETE FROM sessions WHERE account_id=? AND digest<>? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND password_hash=?)',
        user.id,
        user.digest,
        user.id,
        hash
      ),
      clearAttempts(user.id),
    ]);
    check(updated.meta.changes, '请重新登录', 401);
    return json({ ok: true });
  }
  return {
    db,
    sql,
    audit,
    entry,
    session,
    login,
    csrf,
    cookie,
    challenge,
    checkLoginOrigin,
    changePassword,
    clearAttempts,
  };
}
export type Context = ReturnType<typeof context>;
