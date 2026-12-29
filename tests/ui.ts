import { JSDOM } from 'jsdom';
import { setTimeout as delay } from 'node:timers/promises';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { transformWithEsbuild } from 'vite';
import { SINGERS } from '../src/data/singers';

export async function until(condition: () => unknown, message: string) {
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

// JSDOM's eval cannot import ESM. Keep dynamic imports lazy and execute the real built chunks.
export async function runViewer(w: JSDOM['window']) {
  const files = readdirSync('dist/assets').filter((name) => name.endsWith('.js'));
  const code = new Map<string, string>();
  for (const file of files) {
    const source = readFileSync('dist/assets/' + file, 'utf8');
    const result = await transformWithEsbuild(source, file, {
      format: 'cjs', supported: { 'dynamic-import': false },
    });
    code.set('./' + file, result.code);
  }
  const modules = new Map<string, { exports: unknown }>();
  function load(file: string): unknown {
    if (!modules.has(file)) {
      assert.ok(code.has(file), file);
      const mod = { exports: {} };
      modules.set(file, mod);
      w.Function('module', 'exports', 'require', code.get(file)!)(mod, mod.exports, load);
    }
    return modules.get(file)!.exports;
  }
  load('./' + files.find((s) => /^index-.*\.js$/.test(s)));
  return () => Array.from(modules.keys()).filter((file) => file.includes('Songs-'));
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
    const requests: string[] = [];
    w.fetch = async (path: string) => {
      requests.push(path);
      return Response.json({ version: '', singers: [] });
    };
    try {
      const loadedSongs = await runViewer(w);
      await until(() => w.location.href === expected, 'clean Crimson Shrine URL');
      assert.deepEqual(requests, [new URL(url).hostname.startsWith('linsuyue.')
        ? '/api/catalog' : '/api/catalog?slug=linsuyue']);
      assert.equal(loadedSongs().length, 1);
      assert.match(loadedSongs()[0], /\/linsuyueSongs-/);
      assert.equal(w.document.title, '林粟月sky · 专属歌单');
      assert.equal(w.document.querySelectorAll('[data-song-id^="linsuyue-"]').length, 444);
      assert.equal(w.document.querySelectorAll('[data-song-id]').length, 444);
      assert.equal(w.document.querySelectorAll('.dossier dt svg').length, 6);
      // Lin Suyue defaults to simplified gift display: 0 noisy row icons, SC text still shown
      assert.equal(w.document.querySelectorAll('[data-song-id] img').length, 0);
      assert.ok(w.document.body.textContent?.includes('SC ¥30'));
      assert.ok(w.document.body.textContent?.includes('已隐藏通用礼物图标'));
      // Toggle back to full gift icons and verify filtering & all 834 icons
      const showIconsBtn = Array.from(w.document.querySelectorAll('button')).find(
        (b) => b.textContent === '显示礼物图标'
      )!;
      showIconsBtn.click();
      await until(() => w.document.querySelectorAll('[data-song-id] img').length === 861, 'show full gift icons');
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

export async function directoryUI() {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'http://localhost:8787/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  const requests: string[] = [];
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  w.fetch = async (path: string) => {
    requests.push(path);
    if (requests.length === 1) return pending; // Simulate a late response after changing routes.
    return Response.json({ version: '', singers: [] });
  };
  try {
    const loadedSongs = await runViewer(w);
    await until(() => w.document.querySelector('a[href="/moxy"]'), 'static directory');
    assert.deepEqual(requests, []);
    assert.deepEqual(loadedSongs(), []);
    w.document.querySelector<HTMLAnchorElement>('a[href="/moxy"]')!.click();
    await until(() => requests.length === 1, 'first singer requested');
    w.history.pushState(null, '', '/?singer=koi');
    w.dispatchEvent(new w.Event('popstate'));
    await until(() => w.document.title.includes('霖桑koi'), 'Koi fallback');
    assert.deepEqual(requests, ['/api/catalog?slug=moxy', '/api/catalog?slug=linsang']);
    assert.equal(w.location.pathname, '/linsang');
    assert.equal(w.document.querySelectorAll('[data-song-id^="koi-"]').length, 1004);
    finish(Response.json({ version: '', singers: [] }));
    await delay(30);
    assert.equal(loadedSongs().length, 1);
    assert.match(loadedSongs()[0], /\/koiSongs-/);
    w.history.pushState(null, '', '/#yogurt');
    w.dispatchEvent(new w.Event('popstate'));
    await until(() => w.document.title.includes('酸奶Moxy_'), 'Moxy fallback');
    assert.equal(w.location.pathname, '/moxy');
    assert.equal(w.document.querySelectorAll('[data-song-id]').length, 192);
    assert.equal(loadedSongs().length, 2);
    assert.match(loadedSongs()[1], /\/moxySongs-/);
  } finally {
    w.close();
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
    loads = 0,
    now = Date.now(),
    offline = false;
  w.Date.now = () => now;
  let poll: (() => Promise<void>) | undefined;
  const schedule = w.setInterval.bind(w);
  w.setInterval = (fn: any, ms: number) => {
    if (ms === 150_000) poll = fn;
    return schedule(fn, ms);
  };
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  w.fetch = async (path: string) => {
    if (path === '/api/version') {
      checks++;
      if (offline) throw new Error('offline');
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
    const loadedSongs = await runViewer(w);
    await until(() => d.title.includes('版本1'), 'viewer fetched catalog');
    assert.ok(poll);
    assert.deepEqual(loadedSongs(), []);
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
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(checks, 0);
    now += 150_000;
    Object.defineProperty(d, 'visibilityState', { configurable: true, value: 'hidden' });
    await poll();
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(checks, 0);
    Object.defineProperty(d, 'visibilityState', { configurable: true, value: 'visible' });
    d.dispatchEvent(new w.Event('visibilitychange'));
    w.dispatchEvent(new w.Event('focus'));
    await until(() => checks === 1, 'visibility version check');
    await delay(30);
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(checks, 1);
    assert.equal(loads, 1);
    offline = true;
    now += 150_000;
    await poll();
    now += 20_000;
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(checks, 2);
    now += 10_000;
    await poll();
    now += 30_000;
    await poll();
    assert.equal(checks, 3);
    assert.equal(loads, 1);
    assert.deepEqual(loadedSongs(), []);
    offline = false;
    now += 30_000;
    version++;
    w.dispatchEvent(new w.Event('focus'));
    await until(
      () => d.title.includes('版本2') && d.querySelector('[data-song-id=a]')?.textContent?.includes('画2'),
      'catalog refreshed'
    );
    assert.equal(d.querySelector('input')!.value, '画');
    assert.equal(d.querySelectorAll('[data-song-id]').length, 1);
    assert.equal(loads, 2);
    assert.deepEqual(loadedSongs(), []);
  } finally {
    w.close();
  }
}

export async function newFeaturesUI() {
  const customProfile = {
    ...SINGERS[0],
    songs: [
      { id: 'old-1', title: '天后', artist: '陈势安', lang: 'zh' as const, style: '流行' },
      { id: 'old-2', title: '牵丝戏', artist: '银临', lang: 'zh' as const, style: '古风', isFeatured: true },
      { id: 'new-3', title: '起风了', artist: '买辣椒也用券', lang: 'zh' as const, style: '流行', isNew: true },
    ],
  };

  // 1. Returning visitor: recent-added banner, featured pin, pinyin search, copy command with artist
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://moxy.vsinglist.top/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const d = w.document;
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  let copiedText = '';
  Object.defineProperty(w.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copiedText = text;
      },
    },
  });
  w.localStorage.setItem('daylight:seen:moxy', JSON.stringify({ ids: ['old-1', 'old-2'], updatedAt: 1 }));
  w.fetch = async (path: string) => {
    if (path === '/api/catalog') return Response.json({ version: 'moxy.2', volume: 1, singers: [customProfile] });
    return Response.json({ version: 'moxy.2', volume: 1 });
  };
  try {
    await runViewer(w);
    await until(() => d.querySelectorAll('[data-song-id]').length === 3, 'loaded custom songs');
    // Featured song is pinned first
    assert.equal(d.querySelector('[data-song-id]')?.getAttribute('data-song-id'), 'old-2');
    // Recent-added notice appears for returning visitor with 1 new song
    await until(() => d.body.textContent?.includes('又添了 1 首新曲'), 'recent-added notice');
    // Click song with artist copies "点歌 天后-陈势安" and leaves persistent 余韵印记
    d.querySelector<HTMLButtonElement>('[data-song-id="old-1"]')!.click();
    await until(() => copiedText === '点歌 天后-陈势安', 'copied command with artist');
    await until(
      () => d.querySelector('[data-song-id="old-1"]')?.getAttribute('data-last-copied') === 'true',
      'persistent signature mark'
    );
    // Pinyin initials search finds 天后 via "th" (with watercolor <mark>) and 陈势安 via "csa"
    const input = d.querySelector('input')!;
    const setInput = (val: string) => {
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(input, val);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    };
    setInput('th');
    await until(() => d.querySelectorAll('[data-song-id]').length === 1, 'pinyin title match');
    assert.equal(d.querySelector('[data-song-id]')?.getAttribute('data-song-id'), 'old-1');
    assert.equal(d.querySelector('[data-song-id="old-1"] mark')?.textContent, '天后');
    setInput('csa');
    await until(() => d.querySelectorAll('[data-song-id]').length === 1, 'pinyin artist match');
    assert.equal(d.querySelector('[data-song-id]')?.getAttribute('data-song-id'), 'old-1');
    // Cross-field pinyin search "thcs" matches "天后" + "陈势" and highlights both title and artist
    setInput('thcs');
    await until(
      () =>
        d.querySelectorAll('[data-song-id]').length === 1 &&
        d.querySelectorAll('[data-song-id="old-1"] mark').length === 2,
      'cross-field highlights both title and artist'
    );
    setInput('');
    await until(() => d.querySelectorAll('[data-song-id]').length === 3, 'clear search');
    // Dismiss recent notice updates localStorage
    Array.from(d.querySelectorAll('button')).find((b) => b.textContent === '知道了')!.click();
    await until(() => !d.body.textContent?.includes('又添了 1 首新曲'), 'dismissed recent notice');
    assert.ok(w.localStorage.getItem('daylight:seen:moxy')?.includes('new-3'));

    // Random pick modal opens, supports skip-to-reveal and copies command
    const pickBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent?.includes('随机一首'))!;
    pickBtn.click();
    await until(() => d.querySelector('[role="dialog"][aria-label="随机点歌"]'), 'open random modal');
    const skipBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent?.includes('直接揭晓'));
    if (skipBtn) skipBtn.click();
    await until(() => d.body.textContent?.includes('本次抽中'), 'random pick revealed');
    const copyWinnerBtn = Array.from(d.querySelectorAll('[role="dialog"] button')).find((b) =>
      b.textContent?.startsWith('复制「点歌 ')
    )!;
    copyWinnerBtn.click();
    await until(() => copiedText.startsWith('点歌 '), 'copied random winner');
    d.querySelector<HTMLButtonElement>('[aria-label="关闭随机点歌"]')!.click();
    await until(() => !d.querySelector('[role="dialog"][aria-label="随机点歌"]'), 'closed random modal');
  } finally {
    w.close();
  }

  // 2. OBS transparent widget route stays on /obs and renders widget without redirecting
  const obsDom = new JSDOM('<div id="root"></div>', {
    url: 'https://moxy.vsinglist.top/obs?layout=compact',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const ow = obsDom.window;
  ow.HTMLCanvasElement.prototype.getContext = () => null;
  ow.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  ow.fetch = async (path: string) => {
    if (path === '/api/catalog') return Response.json({ version: 'moxy.2', volume: 1, singers: [customProfile] });
    return Response.json({ version: 'moxy.2', volume: 1 });
  };
  try {
    await runViewer(ow);
    await until(() => ow.document.querySelector('aside[aria-label*="OBS"]'), 'OBS widget mounted');
    assert.equal(ow.location.pathname, '/obs');
    await until(() => ow.document.documentElement.style.background === 'transparent', 'OBS transparent background');
    assert.ok(ow.document.body.textContent?.includes('3 首曲目'));
    assert.ok(ow.document.body.textContent?.includes('1 首代表作'));
  } finally {
    ow.close();
  }
}
