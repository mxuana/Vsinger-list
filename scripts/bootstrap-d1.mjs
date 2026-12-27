import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SINGERS } from '../src/data/singers.ts';
import { digest, hashPassword, randomKey } from '../worker/security.ts';

const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
const slug = (id) => (id === 'koi' ? 'linsang' : id);

export function catalogSQL() {
  const sql = ['CREATE TABLE IF NOT EXISTS seed_parts (i INTEGER PRIMARY KEY, part BLOB NOT NULL);'];
  for (const profile of SINGERS) {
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
        quote(slug(profile.id)) +
        ",group_concat(part,'') FROM (SELECT part FROM seed_parts ORDER BY i);"
    );
  }
  sql.push('DROP TABLE seed_parts;');
  return sql.join('\n');
}

export async function accountsSQL(adminHost = 'vsinglist.top') {
  const sql = [],
    credentials = [];
  for (const id of ['root', ...SINGERS.map((s) => s.id)]) {
    const admin = id === 'root';
    const host = admin ? adminHost : slug(id) + '.vsinglist.top';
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
  writeFileSync('.wrangler/catalog.sql', catalogSQL());
  console.info(SINGERS.map((s) => s.name + ' ' + s.songs.length + ' 首').join(' · '));
  if (process.argv.includes('--accounts')) {
    if (!process.stdout.isTTY) throw new Error('请在本地交互终端生成账号，禁止重定向输出');
    const hostArg = process.argv.find((a) => a.startsWith('--admin-host='));
    const adminHost = hostArg ? hostArg.slice('--admin-host='.length).trim().toLowerCase() : 'moxy.vsinglist.top';
    const { sql, credentials } = await accountsSQL(adminHost);
    writeFileSync('.wrangler/accounts.sql', sql, { flag: 'wx', mode: 0o600 });
    console.info('仅首次导入的新账号生效，请立即安全保存。');
    for (const item of credentials) console.info(item.id, item.url, item.password);
  }
}
