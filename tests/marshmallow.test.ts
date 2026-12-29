import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { accountsSQL, catalogSQL } from '../scripts/bootstrap-d1.mjs';
import { SINGERS } from '../src/data/singers';
import type { Box, Letter } from '../shared/mallow';
import { renderLetter, signature, wrapLines } from '../studio/tools/mallow/letterCanvas';
import { runViewer, until } from './ui';
import { connect, workerScript } from './stage.test';

describe('棉花糖', () => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: workerScript, compatibilityDate: '2026-01-01', d1Databases: ['DB'],
    serviceBindings: { ASSETS: () => new Response('<html><head><title>歌单</title></head><body></body></html>',
      { headers: { 'content-type': 'text/html' } }) },
  }));
  const base = 'studio/mallow/boxes';
  type Client = Awaited<ReturnType<typeof connect>>;
  let db: Awaited<ReturnType<typeof mf.getD1Database>>;
  let moxy: Client, koi: Client, root: Client;
  before(async () => {
    db = await mf.getD1Database('DB');
    const { credentials, sql } = await accountsSQL('moxy.vsinglist.top');
    const migrations = ['0001_init', '0002_retention', '0003_wishes', '0004_live_stage', '0005_marshmallow'];
    for (const source of [...migrations.map(m => readFileSync(`migrations/${m}.sql`, 'utf8')), catalogSQL(), sql]) {
      await db.batch(source.trim().split(/;\r?\n(?!END)(?=[A-Z-]|\r?\n)/).map(s => db.prepare(s.trim())));
    }
    [root, moxy, koi] = await Promise.all(credentials.slice(0, 3).map(c => connect(c, mf)));
  });
  after(() => mf.dispose());

  const add = async (data = {}, client = moxy): Promise<Box> => {
    const res = await client.req('POST', base, { title: '满月', status: 'open', ...data });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return res.data.box;
  };
  const path = (b: Box) => base + '/' + b.id;
  const letters = (b: Box) => path(b) + '/letters';
  const submit = (b: Box, data: object = { body: '一封来信' }, origin = moxy.origin, ip = '192.0.2.1', source = origin) =>
    mf.dispatchFetch(origin + '/api/mallow/' + b.public_code, {
      method: 'POST', headers: { Origin: source, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify(data),
    });
  const get = (b: Box, origin = moxy.origin, query = '') => mf.dispatchFetch(origin + '/api/mallow/' + b.public_code + query);
  const list = async (b: Box, params = '') => (await moxy.req('GET', letters(b) + params)).data;
  const stats = async (b: Box) => (await moxy.req('GET', base)).data.boxes.find((r: Box) => r.id === b.id);
  const count = (table: string, id: number) => db.prepare(`SELECT count(*) AS n FROM ${table} WHERE box_id=?`).bind(id).first('n');
  const act = (b: Box, ids: number[], action: string, rev = b.rev) =>
    moxy.req('POST', letters(b) + '/action', { ids, action, rev });

  test('域名锁定、霖桑映射、独立 OG 与投递回执均不泄漏内部字段', async () => {
    const b = await add({ title: '生日 & 百舰', description: '写给我 "一封信"' }, koi);
    assert.match(b.public_code, /^[a-f0-9]{32}$/);
    for (const origin of [moxy.origin, 'https://vsinglist.top', 'https://koi.vsinglist.top', 'https://unknown.vsinglist.top']) {
      assert.equal((await get(b, origin, '?slug=linsang')).status, 404);
      assert.equal((await submit(b, undefined, origin)).status, 404);
    }
    for (const origin of [koi.origin, 'http://linsang.localhost:8787', 'http://localhost:8787', 'http://127.0.0.1:8787']) {
      const res = await get(b, origin, '?slug=koi');
      assert.equal(res.status, 200);
      const data = await res.json() as any;
      assert.equal(data.name, SINGERS[1].name);
      assert.deepEqual(Object.keys(data).sort(), ['deadline','description','expired','full','max_length','name','status','title']);
    }
    const html = await mf.dispatchFetch(koi.origin + '/mallow/' + b.public_code);
    assert.match(html.headers.get('x-robots-tag')!, /noindex/);
    const body = await html.text();
    assert.match(body, /<title>生日 &amp; 百舰 · 霖桑koi的收信箱/);
    assert.match(body, /og:description" content="写给我 &quot;一封信&quot;/);
    assert.match(body, /name="robots" content="noindex/);
    assert.deepEqual(await (await submit(b, { body: '不会公开的信' }, koi.origin)).json(), { ok: true });
    assert.doesNotMatch(await (await get(b, koi.origin)).text(), /不会公开的信/);
    assert.doesNotMatch(JSON.stringify((await root.req('GET', 'admin/audit')).data), /不会公开的信/);
    assert.equal((await moxy.req('GET', letters(b))).status, 404);
    assert.equal((await moxy.req('POST', path(b), { rev: b.rev, title: '越权' })).status, 404);
  });

  test('状态、截止时间、字数、编辑不换码、重置与整箱确认删除', async () => {
    let b = await add({ status: 'draft' });
    const old = b;
    assert.equal((await get(b)).status, 404);
    assert.equal((await submit(b)).status, 404);
    for (const patch of [{ status: 'paused' }, { status: 'ended' }, { status: 'archived' },
      { status: 'open', deadline: 1 }, { deadline: null, max_length: 2, title: '周年', description: '写信' }]) {
      b = (await moxy.req('POST', path(b), { rev: b.rev, ...patch })).data.box;
      assert.equal(b.public_code, old.public_code);
      assert.equal((await submit(b)).status, 'max_length' in patch ? 400 : 409);
    }
    assert.equal(await count('mallow_rate_limits', b.id), 0);
    assert.equal((await submit(b, { body: '🌸好' })).status, 200);
    b = (await moxy.req('POST', path(b), { rev: b.rev, action: 'reset' })).data.box;
    assert.notEqual(b.public_code, old.public_code);
    assert.equal((await get(old)).status, 404);
    assert.equal((await submit(old)).status, 404);
    assert.equal((await get(b)).status, 200);
    assert.equal((await stats(b)).total, 1);
    for (const confirmTitle of ['错误', b.title]) {
      const res = await moxy.req('POST', path(b), { rev: b.rev, action: 'delete', confirmTitle });
      assert.equal(res.status, confirmTitle === b.title ? 200 : 400);
      assert.equal(await count('mallow_letters', b.id), confirmTitle === b.title ? 0 : 1);
    }
    assert.equal(await count('mallow_rate_limits', b.id), 0);
    assert.equal((await get(b)).status, 404);
  });

  test('署名选填、纯文本、同源、4 KB 和匿名数据边界', async () => {
    const b = await add();
    for (const body of ['', '  ', '啊'.repeat(501), '<img>', 'a\u0000', 'a\u202e', 'a\u007f', 123]) {
      assert.equal((await submit(b, { body })).status, 400);
    }
    for (const author_name of ['名'.repeat(25), '<html>', 'a\nb', '\u0001', '\u202d', 11]) {
      assert.equal((await submit(b, { body: 'hello', author_name })).status, 400);
    }
    for (const source of ['', koi.origin]) assert.equal((await submit(b, {}, moxy.origin, '192.0.2.2', source)).status, 403);
    assert.equal((await submit(b, { body: 'hi', extra: '中'.repeat(1400) })).status, 413);
    for (const author_name of [undefined, '   ', ' 星光 ']) {
      assert.equal((await submit(b, { body: 'hello\n🌸', author_name })).status, 200);
    }
    const { letters: rows } = await list(b);
    assert.deepEqual(rows.map((l: Letter) => l.author_name), ['星光', '', '']);
    assert.equal(rows[0].body, 'hello\n🌸');
    assert.equal(rows[0].expires_at - rows[0].created_at, 7776000);
    assert.equal(signature(rows[1]), '匿名');
    assert.doesNotMatch(JSON.stringify(rows), /source_hash|192\.0|device|user_agent/);
    assert.deepEqual((await list(b, '?id=' + rows[1].id)).letters, [rows[1]]);
    assert.equal((await list(b, '?q=星光')).letters.length, 1);
    assert.equal((await list(b, '?q=HELLO')).letters.length, 3);
  });

  test('每活动滚动限流与最后一个空位在并发下仍精确，不合并同文', async () => {
    const b = await add();
    const burst = await Promise.all(Array.from({ length: 10 }, () => submit(b)));
    assert.equal(burst.filter(r => r.status === 200).length, 5);
    assert.equal(burst.filter(r => r.status === 429).length, 5);
    assert.equal(await count('mallow_letters', b.id), 5);
    assert.equal(await count('mallow_rate_limits', b.id), 5);
    assert.equal((await submit(await add())).status, 200);
    await db.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1994)
      INSERT INTO mallow_letters(box_id,body) SELECT ?,'并发' FROM n`).bind(b.id).run();
    const final = await Promise.all([2, 3, 4].map(i => submit(b, undefined, moxy.origin, '192.0.2.' + i)));
    assert.deepEqual(final.map(r => r.status).sort(), [200, 429, 429]);
    assert.equal((await stats(b)).total, 2000);
    assert.equal((await (await get(b)).json() as any).full, 1);
    const page = await list(b);
    assert.equal(page.letters.length, 30);
    assert.equal(page.more, true);
    const cursor = page.letters.at(-1).id;
    assert.ok((await list(b, '?before=' + cursor)).letters[0].id < cursor);
  });

  test('超过 90 天在各入口物理清理，过期记录不计入容量和操作', async () => {
    const b = await add();
    for (const method of ['list','stats','post','action','cron']) {
      const expired = await db.prepare(`INSERT INTO mallow_letters(box_id,body,created_at,expires_at)
        VALUES(?,'已过期',unixepoch()-7776000,unixepoch()) RETURNING id`).bind(b.id).first<number>('id');
      await db.prepare("INSERT INTO mallow_rate_limits VALUES(?,'expired',0)").bind(b.id).run();
      if (method === 'list') assert.deepEqual((await list(b)).letters, []);
      if (method === 'stats') assert.equal((await stats(b)).total, 0);
      if (method === 'post') assert.equal((await submit(b)).status, 200);
      if (method === 'action') assert.equal((await act(b, [expired!], 'read')).status, 409);
      if (method === 'cron') await (await mf.getWorker()).scheduled({ cron: '17 * * * *' });
      assert.equal(await db.prepare('SELECT 1 FROM mallow_letters WHERE id=?').bind(expired).first(), null);
      assert.equal(await db.prepare("SELECT 1 FROM mallow_rate_limits WHERE source_hash='expired'").first(), null);
    }
    assert.equal((await stats(b)).total, 1);
    assert.equal((await list(b)).letters.length, 1);
  });

  test('本人、会话、Origin、CSRF 与活动和批量操作的版本冲突', async () => {
    const b = await add();
    assert.equal((await mf.dispatchFetch(moxy.origin + '/api/' + base)).status, 401);
    for (const [method, url] of [['GET', base], ['POST', base], ['GET', letters(b)], ['POST', path(b)], ['POST', letters(b) + '/action']] as const) {
      assert.equal((await root.req(method, url, method === 'POST' ? {} : undefined)).status, 403);
    }
    for (const headers of [{ Origin: koi.origin }, { 'X-CSRF-Token': 'wrong' }]) {
      assert.equal((await moxy.req('POST', base, { title: '安全' }, headers)).status, 403);
    }
    assert.equal((await moxy.req('GET', base, undefined, {}, koi.origin)).status, 401);
    const race = await Promise.all(['甲','乙'].map(title => moxy.req('POST', path(b), { title, rev: b.rev })));
    assert.deepEqual(race.map(r => r.status).sort(), [200,409]);
    await submit(b);
    await submit(b);
    const ids = (await list(b)).letters.map((r: Letter) => r.id);
    assert.equal((await act(b, ids, 'read')).status, 409);
    assert.equal((await act(b, [...ids, 999999], 'read', 2)).status, 409);
    assert.equal((await stats(b)).unread, 2);
    const marks = await Promise.all([0,1].map(() => act(b, ids, 'feature', 2)));
    assert.deepEqual(marks.map(m => m.status).sort(), [200,409]);
    assert.equal((await act(b, [ids[0]], 'archive', 3)).status, 200);
    assert.equal((await act(b, ids, 'read', 4)).status, 200);
    assert.equal((await list(b, '?filter=picks')).letters.length, 1);
    assert.equal((await list(b, '?filter=featured')).letters.length, 2);
    assert.equal((await list(b, '?filter=archived')).letters[0].is_read, 1);
    assert.equal((await act(b, ids, 'unread', 5)).status, 200);
    assert.equal((await list(b, '?filter=unread')).letters.length, 2);
    assert.equal((await act(b, ids, 'delete', 6)).status, 200);
    assert.equal((await stats(b)).total, 0);
  });

  test('发布与历史恢复不改来信，主播删除名称不匹配时保留全部数据，正确时级联清理', async () => {
    const b = await add({}, koi);
    await submit(b, undefined, koi.origin);
    const before = (await koi.req('GET', letters(b))).data;
    const record = (await koi.req('GET', 'me/profile')).data;
    assert.equal((await koi.req('POST', 'me/profile', {
      profile: { ...record.profile, songs: [] }, expectedVersion: record.version,
    })).status, 200);
    assert.equal((await koi.req('POST', 'me/restore', { version: 1, expectedVersion: 2 })).status, 200);
    assert.deepEqual((await koi.req('GET', letters(b))).data, before);
    for (const confirmName of ['错误名称', record.profile.name]) {
      const ok = confirmName === record.profile.name;
      assert.equal((await root.req('POST', 'admin/singers/koi/delete', { confirmName })).status, ok ? 200 : 400);
      assert.equal(await count('mallow_letters', b.id), ok ? 0 : 1);
      assert.equal(await count('mallow_rate_limits', b.id), ok ? 0 : 1);
      assert.equal((await get(b, koi.origin)).status, ok ? 404 : 200);
      assert.equal((await koi.req('GET', letters(b))).status, ok ? 401 : 200);
      assert.equal((await koi.req('POST', base, { title:'登录已失效' })).status, ok ? 401 : 200);
    }
  });

  test('投递页仅请求活动、无曲库或视频，提交失败保留输入，成功可以再写', async () => {
    const b = await add();
    const dom = new JSDOM('<div id="root"></div>', {
      url: 'https://tangyu.vsinglist.top/mallow/' + b.public_code, runScripts: 'outside-only', pretendToBeVisual: true,
    });
    const w = dom.window;
    const d = w.document;
    const requests: string[] = [];
    let attempts = 0;
    w.fetch = async (url: string, init: any) => {
      requests.push(url);
      if (!init?.body) return Response.json({ ...b, name: 'Ym.土豆' });
      assert.deepEqual(JSON.parse(init.body), { body: '明天见🌸', author_name: '' });
      return ++attempts === 1 ? Response.json({ error: '稍后再来' }, { status: 429 }) : Response.json({ ok:true });
    };
    try {
      const chunks = await runViewer(w);
      await until(() => d.querySelector('textarea'), '投递页');
      assert.match(d.body.textContent!, /90 天后自动删除/);
      assert.equal(d.querySelector('video'), null);
      assert.deepEqual(chunks(), []);
      const area = d.querySelector('textarea')!;
      Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value')!.set!.call(area, '明天见🌸');
      area.dispatchEvent(new w.Event('input', { bubbles:true }));
      await until(() => d.body.textContent?.includes('4 / 500'), 'Unicode 字数');
      d.querySelector('button')!.click();
      await until(() => d.querySelector('[role=alert]'), '失败反馈');
      assert.equal(area.value, '明天见🌸');
      d.querySelector('button')!.click();
      await until(() => d.body.textContent?.includes('信已送达'), '回执');
      d.querySelector('button')!.click();
      await until(() => d.querySelector('textarea')?.value === '', '继续投递');
      assert.ok(requests.every(url => url === '/api/mallow/' + b.public_code));
    } finally { w.close(); }
  });

  test('信纸画布保留换行、混排与落款，长信动态高度，头像失败回退', async () => {
    const measure = (s: string) => Array.from(s).length;
    assert.deepEqual(wrapLines('你好 World\n\n🌸a\r\nend', measure, 5), ['你好 ', 'World', '', '🌸a', 'end']);
    assert.deepEqual(wrapLines('abcdefgh', measure, 3), ['abc','def','gh']);
    const prior = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const texts: Array<[string, number]> = [];
    const canvas = () => {
      const el = { width:0, height:0, getContext: () => ctx };
      const ctx = new Proxy({
        canvas: el, createLinearGradient: () => ({ addColorStop() {} }),
        measureText: (s: string) => ({ width: measure(s) * 40 }),
        fillText: (s: string, _x: number, y: number) => texts.push([s, y]),
      }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
      return el;
    };
    Object.defineProperty(globalThis, 'document', { configurable:true, value:{ createElement: canvas } });
    try {
      const singer = { ...SINGERS[0], avatar: 'https://cdn.example/pic' };
      const row = { author_name: ' ', body: '春天', created_at: 1 } as Letter;
      const failedPhoto = async () => new Response('', { status:404 });
      const short = await renderLetter(singer, '满月', row, failedPhoto);
      assert.ok(texts.some(([s]) => s === '—— 匿名'));
      assert.ok(texts.some(([s]) => s === '酸'));
      texts.length = 0;
      const body = '你好Hello'.repeat(70) + '\n最后一行';
      const long = await renderLetter(singer, '周年', { ...row, body, author_name:'雨声' }, failedPhoto);
      assert.equal(long.width, 1080);
      assert.ok(long.height > short.height);
      const start = texts.findIndex(([s]) => s === '周年') + 1;
      const end = texts.findIndex(([s]) => s === '—— 雨声');
      assert.equal(texts.slice(start, end).map(([s]) => s).join(''), body.replace('\n', ''));
      assert.ok(texts[end][1] > texts[end-1][1] && texts.at(-1)![1] < long.height);
    } finally {
      if (prior) Object.defineProperty(globalThis, 'document', prior);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  });

  test('构建后的工作台可读信、切换范围和字号，旧活动异步二维码不能覆盖新活动', async () => {
    const first = await add({ title: '新年' });
    const second = await add({ title: '春节' });
    await submit(second, { body: '第一封', author_name: '树' });
    await submit(second, { body: '第二封' });
    const pending: Array<() => void> = [];
    const generated = (await import('../worker/generated/studioBundle')).default;
    const dom = new JSDOM(generated, {
      url: moxy.origin + '/test', runScripts: 'dangerously', pretendToBeVisual:true,
      beforeParse(w: any) {
        w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
        w.URL.createObjectURL = (blob: any) => 'blob:' + blob.name;
        w.URL.revokeObjectURL = () => {};
        w.HTMLCanvasElement.prototype.toBlob = function (cb: any) {
          const name = 'png-' + pending.length;
          pending.push(() => cb({ name }));
        };
        w.HTMLCanvasElement.prototype.getContext = function () {
          const el = this;
          return new Proxy({
            canvas: el, getImageData: () => ({ data: new Uint8ClampedArray(1200*1200*4) }),
            createLinearGradient: () => ({ addColorStop() {} }),
          }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
        };
        w.fetch = async (url: string, init: any) => {
          if (url === '/api/session') return Response.json({ role: 'singer', singerId: 'moxy', csrf: moxy.getCsrf() });
          if (url.startsWith('/avatars')) return new Response('', { status:404 });
          return mf.dispatchFetch(moxy.origin + url, {
            ...init, signal: undefined, headers: { ...init?.headers, Cookie:moxy.getCookie(), Origin:moxy.origin },
          });
        };
      },
    });
    const w = dom.window, d = w.document;
    const button = (text: string, root: ParentNode = d) =>
      Array.from(root.querySelectorAll('button')).find(el => el.textContent === text)!;
    try {
      await until(() => button('工具箱'), '工具箱');
      button('工具箱').click();
      await until(() => button('打开收信箱'), '收信箱入口');
      button('打开收信箱').click();
      await until(() => d.querySelectorAll('.mallowRow').length === 2, '读取两封信');
      button('预览读信').click();
      await until(() => d.querySelector('.mallowReader[open]'), '预览');
      const dialog = d.querySelector('dialog')!;
      assert.match(d.querySelector('style')!.textContent!, /\.mallowReader[^{}]*\{[^}]*width:\s*50vw/);
      assert.ok(dialog.textContent!.includes('匿名'));
      assert.equal(dialog.querySelector('.readerBody')!.textContent, '第二封');
      button('A+', dialog).click();
      await until(() => dialog.querySelector<HTMLElement>('.readerBody')?.style.fontSize === '26px', '调节字号');
      w.dispatchEvent(new w.KeyboardEvent('keydown', { key:'ArrowRight' }));
      await until(() => dialog.textContent!.includes('第一封'), '下一封');
      button('精选', dialog).click();
      await until(() => button('取消精选', dialog), '标记精选');
      w.dispatchEvent(new w.KeyboardEvent('keydown', { key:'ArrowLeft' }));
      await until(() => dialog.textContent!.includes('第二封'), '上一封');
      button('仅精选未归档', dialog).click();
      await until(() => dialog.textContent!.includes('第一封'), '精选范围');
      assert.equal(dialog.textContent!.includes('第二封'), false);
      assert.ok(button('导出图片', dialog));
      w.dispatchEvent(new w.KeyboardEvent('keydown', { key:'Escape' }));
      await until(() => !d.querySelector('dialog') && d.querySelectorAll('.mallowRow').length === 2, '关闭读信');
      button('下载二维码 / 宣传卡').click();
      await until(() => pending.length === 1, '第一份二维码');
      d.querySelector<HTMLButtonElement>('[aria-label=关闭二维码]')!.click();
      await until(() => !d.querySelector('dialog'), '关闭二维码');
      const selector = d.querySelector<HTMLSelectElement>('[aria-label=切换活动]')!;
      selector.value = String(first.id);
      selector.dispatchEvent(new w.Event('change', { bubbles:true }));
      await until(() => selector.value === String(first.id) && !d.querySelector('.mallowRow'), '切换活动');
      button('下载二维码 / 宣传卡').click();
      await until(() => pending.length === 2, '第二份二维码');
      const link = d.querySelector<HTMLAnchorElement>('.qr-actions a')!;
      assert.equal(link.hasAttribute('href'), false);
      pending[1]();
      await until(() => link.getAttribute('href') === 'blob:png-1', '新图');
      pending[0]();
      await new Promise(r => setTimeout(r, 30));
      assert.equal(link.getAttribute('href'), 'blob:png-1');
      assert.match(link.download, /新年/);
    } finally { w.close(); }
  });
});
