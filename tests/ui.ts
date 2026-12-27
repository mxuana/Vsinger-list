import { JSDOM } from 'jsdom';
import { setTimeout as delay } from 'node:timers/promises';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SINGERS } from '../src/data/singers';

async function until(condition: () => unknown, message: string) {
  for (let i = 0; i < 160; i++) {
    if (condition()) return;
    await delay(30);
  }
  assert.fail(message);
}
export async function loginUI(mf: any, credential: { url: string; password: string }, admin = false) {
  const { origin } = new URL(credential.url);
  const page = await mf.dispatchFetch(credential.url);
  let cookie = page.headers.get('set-cookie').split(';')[0];
  const dom = new JSDOM(await page.text(), {
    url: credential.url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w: any) {
      w.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      w.fetch = async (path: string, options: any) => {
        const res = await mf.dispatchFetch(origin + path, {
          ...options,
          headers: { ...options.headers, Origin: origin, Cookie: cookie },
        });
        if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
        return res;
      };
    },
  });
  const { document, Event } = dom.window;
  try {
    await until(() => document.querySelector('input[type=password]'), 'password form');
    assert.equal(document.querySelectorAll('input').length, 1);
    document.querySelector('input')!.value = credential.password;
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await until(() => document.querySelector('.track'), 'song list');
    assert.equal(document.querySelectorAll('.track').length, 100);
    assert.equal(Boolean(document.querySelector('[aria-label=切换主播]')), admin);
    if (admin) {
      const select = document.querySelector('[aria-label=切换主播]')!;
      select.value = 'koi';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => document.querySelector('h1')?.textContent === '霖桑koi', 'switch singer');
      assert.equal(document.querySelector('main')!.style.getPropertyValue('--accent'), '#3B5E91');
      select.value = 'linsuyue';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => document.querySelector('h1')?.textContent === '林粟月sky', 'switch to Crimson Shrine');
      assert.equal(document.querySelector('main')!.style.getPropertyValue('--accent'), '#A12E3D');
    } else {
      const button = (text: string, root: ParentNode = document) =>
        Array.from(root.querySelectorAll('button')).find((b: any) => b.textContent === text)!;
      button('新增曲目').click();
      await until(() => document.querySelector('dialog input[name=title]'), 'open song form');
      const dlg = document.querySelector('dialog')!;
      dlg.querySelector<HTMLInputElement>('input[name=title]')!.value = '测试歌曲';
      button('SC', dlg).click();
      await until(() => dlg.querySelector('input[name=amount]'), 'SC amount field');
      dlg.querySelector<HTMLInputElement>('input[name=amount]')!.value = '85';
      button('应用到草稿', dlg).click();
      await until(() => document.querySelector('h2 small')?.textContent === '193', 'draft add song');
      const search = document.querySelector('input[type=search]')!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
        search,
        '测试歌曲'
      );
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await until(() => document.querySelector('.gift')?.textContent === 'SC ¥85', 'custom price');
      assert.equal(document.querySelectorAll('.track').length, 1);
      assert.equal(button('保存并发布').disabled, false);
      button('批量修改').click();
      await until(() => document.querySelector('.batchItem'), 'batch mode');
      button('全选本页').click();
      await until(() => document.querySelector('.batchDock'), 'batch toolbar');
      button('批量改档位 / 风格 / 语言').click();
      await until(() => document.querySelector('dialog'), 'batch form');
      const batch = document.querySelector('dialog')!;
      assert.equal(button('保持原样', batch).getAttribute('aria-pressed'), 'true');
      button('舰长', batch).click();
      button('心动盲盒', batch).click();
      await until(() => batch.querySelectorAll('.giftChoices [aria-pressed=true]').length === 2, 'two selected');
      button('应用到草稿', batch).click();
      const icons = () => Array.from(document.querySelectorAll('.trackRight .gift img'), (i) => i.getAttribute('alt'));
      await until(() => icons().length === 2, 'batch applied');
      assert.deepEqual(icons(), ['心动盲盒', '舰长']);
      button('全选本页').click();
      await until(() => document.querySelector('.batchDock'), 'reselect');
      button('设免费').click();
      await until(() => !document.querySelector('.gift'), 'clear both badges');
    }
  } finally {
    dom.window.close();
  }
}

function viewerScript() {
  const script = readdirSync('dist/assets').find((s) => /^index-.*\.js$/.test(s))!;
  return readFileSync('dist/assets/' + script, 'utf8');
}

export async function crimsonRoutesUI() {
  for (const [url, expected] of [
    ['https://linsuyue.vsinglist.top/moxy?singer=koi#koi', 'https://linsuyue.vsinglist.top/'],
    ['https://vsinglist.top/linsuyue/extra?singer=moxy#koi', 'https://vsinglist.top/linsuyue'],
  ]) {
    const dom = new JSDOM('<div id="root"></div>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.HTMLCanvasElement.prototype.getContext = () => null;
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    w.fetch = async () => Response.json({ version: '', singers: [] });
    try {
      w.eval(viewerScript());
      await until(() => w.location.href === expected, 'clean Crimson Shrine URL');
      assert.equal(w.document.title, '林粟月sky · 专属歌单');
      assert.equal(w.document.querySelectorAll('[data-song-id^="linsuyue-"]').length, 444);
      assert.equal(w.document.querySelectorAll('[data-song-id]').length, 444);
      assert.equal(w.document.querySelectorAll('.dossier dt svg').length, 6);
      for (const [name, count] of [['舰长', 417], ['SC', 27], ['心动盲盒', 417]] as const) {
        const chip = Array.from(w.document.querySelectorAll('button')).find((b) => b.textContent === name)!;
        chip.click();
        await until(() => w.document.querySelectorAll('[data-song-id]').length === count, 'filter ' + name);
        if (name !== 'SC') assert.equal(w.document.querySelectorAll('[data-song-id] img').length, 834);
      }
    } finally {
      w.close();
    }
  }
}

export async function viewerUI() {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://moxy.vsinglist.top/xxx?singer=koi',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    d = w.document;
  let version = 1,
    checks = 0,
    loads = 0;
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  w.fetch = async (path: string) => {
    if (path === '/api/version') {
      checks++;
      return Response.json({ version });
    }
    loads++;
    const profile = {
      ...SINGERS[0],
      name: '版本' + version,
      songs: [
        { id: 'a', title: '画' + version, lang: 'zh', style: '流行' },
        { id: 'b', title: '画收费', lang: 'zh', style: '流行', price: { type: 'flower' } },
        { id: 'c', title: '其他', lang: 'zh', style: '流行' },
      ],
    };
    return Response.json({ version, singers: [profile] });
  };
  try {
    w.eval(viewerScript());
    await until(() => d.title.includes('版本1'), 'viewer fetched catalog');
    assert.equal(w.location.href, 'https://moxy.vsinglist.top/');
    assert.equal(d.querySelector('.dossier'), null);
    const input = d.querySelector('input')!;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(input, '画');
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    Array.from(d.querySelectorAll('button'))
      .find((b: any) => b.textContent === '免费可点')!
      .click();
    await until(() => d.querySelectorAll('[data-song-id]').length === 1, 'search and free filter');
    d.dispatchEvent(new w.Event('visibilitychange'));
    await until(() => checks === 1, 'visibility version check');
    await delay(30);
    assert.equal(loads, 1);
    version++;
    d.dispatchEvent(new w.Event('visibilitychange'));
    await until(
      () => d.title.includes('版本2') && d.querySelector('[data-song-id=a]')?.textContent?.includes('画2'),
      'catalog refreshed'
    );
    assert.equal(d.querySelector('input')!.value, '画');
    assert.equal(d.querySelectorAll('[data-song-id]').length, 1);
    assert.equal(loads, 2);
  } finally {
    w.close();
  }
}
