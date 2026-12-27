import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { singerHost, singerSlug } from '../shared/singerUrl.ts';
import { SINGERS } from '../src/data/singers.ts';
import { digest, hashPassword, randomKey } from '../worker/security.ts';

const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
function profiles(only) {
  if (only === undefined) return SINGERS;
  const match = SINGERS.find((s) => s.id === only);
  if (!match) throw new Error('未知主播 ID');
  return [match];
}

export function catalogSQL(only) {
  const sql = ['CREATE TABLE IF NOT EXISTS seed_parts (i INTEGER PRIMARY KEY, part BLOB NOT NULL);'];
  for (const profile of profiles(only)) {
    sql.push('DELETE FROM seed_parts;');
    const data = Buffer.from(JSON.stringify(profile));
    for (let i = 0; i < data.length; i += 32000) {
      const chunk = data.subarray(i, i + 32000).toString('hex');
      sql.push('INSERT INTO seed_parts VALUES(' + i + ",X'" + chunk + "');");
    }
    sql.push(
      'INSERT OR IGNORE INTO singers(id,slug,profile) SELECT ' +
        quote(profile.id) +
        ',' +
        quote(singerSlug(profile.id)) +
        ",group_concat(part,'') FROM (SELECT part FROM seed_parts ORDER BY i);"
    );
  }
  sql.push('DROP TABLE seed_parts;');
  return sql.join('\n');
}

export async function accountsSQL(adminHost = 'vsinglist.top', only) {
  const sql = [],
    credentials = [];
  const ids = profiles(only).map((s) => s.id);
  if (only === undefined) ids.unshift('root');
  for (const id of ids) {
    const admin = id === 'root';
    const host = admin ? adminHost : singerHost(id);
    const password = randomKey().slice(0, 24),
      entry = randomKey();
    const values = [
      quote(id),
      quote(admin ? 'admin' : 'singer'),
      admin ? 'NULL' : quote(id),
      quote(await hashPassword(password)),
    ];
    sql.push(
      'INSERT OR IGNORE INTO accounts(id,role,singer_id,password_hash) VALUES(' + values.join(',') + ');'
    );
    sql.push(
      'INSERT OR IGNORE INTO entry_keys(digest,account_id,host) VALUES(' +
        [await digest(entry), id, host].map(quote).join(',') +
        ');'
    );
    credentials.push({ id, password, url: 'https://' + host + '/' + entry });
  }
  return { sql: sql.join('\n'), credentials };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.wrangler', { recursive: true });
  const { values } = parseArgs({
    options: { only: { type: 'string' }, accounts: { type: 'boolean' }, 'admin-host': { type: 'string' } },
  });
  const { only } = values;
  const selected = profiles(only);
  const suffix = only ? '-' + only : '';
  writeFileSync(`.wrangler/catalog${suffix}.sql`, catalogSQL(only));
  console.info(selected.map((s) => s.name + ' ' + s.songs.length + ' 首').join(' · '));
  if (values.accounts) {
    if (!process.stdout.isTTY) throw new Error('请在本地交互终端生成账号，禁止重定向输出');
    const adminHost = values['admin-host']?.trim().toLowerCase() ?? 'moxy.vsinglist.top';
    const { sql, credentials } = await accountsSQL(adminHost, only);
    writeFileSync(`.wrangler/accounts${suffix}.sql`, sql, { flag: 'wx', mode: 0o600 });
    console.info('仅首次导入的新账号生效，请立即安全保存。');
    for (const item of credentials) console.info(item.id, item.url, item.password);
  }
}
