import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { buildMixUrl } from '../shared/mixLink';
import { buildTrioUrl, trioSlot } from '../shared/trio';
import { SINGERS } from '../src/data/singers';
import { runViewer, until } from './ui';

function setupDom(url: string, options?: { brokenStorage?: boolean }) {
  const dom = new JSDOM('<div id="root"></div>', {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = () => null;
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} }) as unknown as MediaQueryList;
  if (w.HTMLDialogElement) {
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  }
  const copied: string[] = [];
  Object.defineProperty(w.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });
  if (options?.brokenStorage) {
    Object.defineProperty(w, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('Storage disabled');
      },
    });
  }
  return { dom, w, d: w.document, copied };
}

test('mix share link cleans URL while keeping banner/highlights, preserves local mix, and keeps + vs title buttons isolated', async () => {
  const customProfile = {
    ...SINGERS[0],
    songs: [
      { id: 'm1', title: '天后', artist: '陈势安', lang: 'zh' as const, style: '流行' },
      { id: 'm2', title: '牵丝戏', artist: '银临', lang: 'zh' as const, style: '古风', isFeatured: true },
      { id: 'm3', title: '起风了', artist: '买辣椒也用券', lang: 'zh' as const, style: '流行', isNew: true },
      { id: 'm4', title: '泡沫', artist: '邓紫棋', lang: 'zh' as const, style: '流行' },
    ],
  };

  const shareUrl = buildMixUrl('https://moxy.vsinglist.top/', {
    singerId: 'moxy',
    ids: ['m1', 'm3', 'deleted-id'],
    note: '晚风里的私藏安利✨',
  });

  const { w, d, copied } = setupDom(shareUrl);
  // Pre-seed user's own local mix to confirm friend's mix NEVER auto-overwrites it
  w.localStorage.setItem(
    'daylight:mix:v1:moxy',
    JSON.stringify({ entries: [{ id: 'm4', requested: false }], note: '我自己的磁带' })
  );
  w.fetch = async (path: string) => {
    if (path === '/api/catalog') return Response.json({ version: 'moxy.10', volume: 1, singers: [customProfile] });
    return Response.json({ version: 'moxy.10', volume: 1 });
  };

  try {
    await runViewer(w);
    // MixBanner and song highlights survive refresh (hash retained until dismissed)
    await until(() => d.querySelector('[aria-label="朋友分享的私藏磁带"]'), 'mix banner visible');
    assert.ok(w.location.hash.startsWith('#mix='), 'mix hash retained before dismiss');
    assert.ok(d.body.textContent?.includes('晚风里的私藏安利✨'));
    assert.ok(d.body.textContent?.includes('另有 1 首已不在当前歌单'));
    assert.equal(d.querySelector('[data-song-id="m1"]')?.getAttribute('data-highlighted'), 'true');
    assert.equal(d.querySelector('[data-song-id="m3"]')?.getAttribute('data-highlighted'), 'true');
    assert.equal(d.querySelector('[data-song-id="m2"]')?.getAttribute('data-highlighted'), null);

    // Local mix untouched until explicit import click
    assert.ok(d.querySelector('[aria-label="打开待点夹，已选 1 首"]'));
    assert.equal(JSON.parse(w.localStorage.getItem('daylight:mix:v1:moxy')!).entries.length, 1);

    // Clicking '+' button adds song to mix WITHOUT copying command
    const addM2 = d.querySelector<HTMLButtonElement>('button[aria-label="加入待点夹 牵丝戏"]')!;
    assert.ok(addM2);
    addM2.click();
    await until(() => d.querySelector('[aria-label="打开待点夹，已选 2 首"]'), 'added via + button');
    assert.equal(copied.length, 0, '+ button must not copy song command');

    // Clicking song title still strictly copies single song command
    d.querySelector<HTMLButtonElement>('[data-song-id="m1"]')!.click();
    await until(() => copied.length === 1 && copied[0] === '点歌 天后-陈势安', 'title click copies single command');

    // Explicitly importing friend's mix appends valid songs without losing existing local mix
    const importBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent?.includes('导入我的待点夹'))!;
    importBtn.click();
    await until(() => d.querySelector('[aria-label="打开待点夹，已选 4 首"]'), 'imported friend mix');

    // Dismissing banner cleans the #mix= URL cleanly
    d.querySelector<HTMLButtonElement>('button[aria-label="关闭推荐条"]')!.click();
    await until(
      () => w.location.href === 'https://moxy.vsinglist.top/' && !d.querySelector('[aria-label="朋友分享的私藏磁带"]'),
      'mix URL cleaned on dismiss'
    );

    // Normal search, pinyin, and filter continue working cleanly
    const searchInput = d.querySelector('input')!;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!.call(searchInput, 'th');
    searchInput.dispatchEvent(new w.Event('input', { bubbles: true }));
    await until(() => d.querySelectorAll('[data-song-id]').length === 1, 'pinyin search works');
    assert.equal(d.querySelector('[data-song-id]')?.getAttribute('data-song-id'), 'm1');
  } finally {
    w.close();
  }
});

test('trio QR deep link renders original 3 songs even across stale slot boundary and copies single song', async () => {
  const customProfile = {
    ...SINGERS[0],
    songs: [
      { id: 't1', title: '天后', artist: '陈势安', lang: 'zh' as const, style: '流行' },
      { id: 't2', title: '大鱼', artist: '周深', lang: 'zh' as const, style: '古风' },
      { id: 't3', title: '后来', artist: '刘若英', lang: 'zh' as const, style: '流行' },
      { id: 't4', title: '泡沫', artist: '邓紫棋', lang: 'zh' as const, style: '流行' },
    ],
  };

  const staleSlot = Math.max(0, trioSlot(Date.now()) - 2);
  const trioUrl = buildTrioUrl('https://moxy.vsinglist.top/', {
    singerId: 'moxy',
    slot: staleSlot,
    ids: ['t1', 't2', 't3'],
  });

  const { w, d, copied } = setupDom(trioUrl);
  w.fetch = async (path: string) => {
    if (path === '/api/catalog') return Response.json({ version: 'moxy.11', volume: 1, singers: [customProfile] });
    return Response.json({ version: 'moxy.11', volume: 1 });
  };

  try {
    await runViewer(w);
    await until(() => d.querySelector('[aria-label="今夜三选一推荐"]'), 'trio banner visible');
    assert.ok(w.location.search.includes('trio='), 'trio query retained before dismiss');
    const banner = d.querySelector('[aria-label="今夜三选一推荐"]')!;
    assert.ok(banner.textContent?.includes('上一轮推荐'), 'stale slot labeled 上一轮推荐');
    assert.ok(banner.textContent?.includes('天后'));
    assert.ok(banner.textContent?.includes('大鱼'));
    assert.ok(banner.textContent?.includes('后来'));
    assert.ok(!banner.textContent?.includes('泡沫'), 'never silently replaces original 3 songs');

    // Click individual trio song copies single command
    const copyDayu = Array.from(banner.querySelectorAll('button')).find((b) => b.textContent?.includes('大鱼'))!;
    copyDayu.click();
    await until(() => copied[0] === '点歌 大鱼-周深', 'trio single song copy');

    // Dismissing banner cleans ?trio= query
    d.querySelector<HTMLButtonElement>('button[aria-label="关闭推荐条"]')!.click();
    await until(
      () => w.location.href === 'https://moxy.vsinglist.top/' && !d.querySelector('[aria-label="今夜三选一推荐"]'),
      'trio URL cleaned on dismiss'
    );
  } finally {
    w.close();
  }
});

test('degrades gracefully when localStorage throws, and preserves exact [data-song-id] counts on 444 & 1,004 songbooks', async () => {
  // 1. Broken localStorage still allows adding to mix in-memory
  const broken = setupDom('https://linsuyue.vsinglist.top/', { brokenStorage: true });
  broken.w.fetch = async () => Response.json({ version: '', singers: [] });
  try {
    await runViewer(broken.w);
    await until(() => broken.d.querySelectorAll('[data-song-id]').length === 444, 'linsuyue 444 [data-song-id]');
    assert.equal(broken.d.querySelector('[aria-label^="打开待点夹"]'), null, 'dock hidden when empty');
    const firstAdd = broken.d.querySelector<HTMLButtonElement>('button[aria-label^="加入待点夹"]')!;
    firstAdd.click();
    await until(() => broken.d.querySelector('[aria-label="打开待点夹，已选 1 首"]'), 'in-memory mix works');
  } finally {
    broken.w.close();
  }

  // 2. Koi 1,004 songs preserves exact [data-song-id] count and ignores cross-singer mix link
  const crossMix = buildMixUrl('https://linsang.vsinglist.top/', {
    singerId: 'moxy',
    ids: ['moxy-1'],
    note: '跨主播链接',
  });
  const koiDom = setupDom(crossMix);
  koiDom.w.fetch = async () => Response.json({ version: '', singers: [] });
  try {
    await runViewer(koiDom.w);
    await until(() => koiDom.d.querySelectorAll('[data-song-id]').length === 1004, 'koi 1004 [data-song-id]');
    await until(() => koiDom.w.location.href === 'https://linsang.vsinglist.top/', 'cross-singer URL cleaned');
    assert.equal(koiDom.d.querySelector('[aria-label="朋友分享的私藏磁带"]'), null, 'cross-singer mix discarded');
  } finally {
    koiDom.w.close();
  }
});

test('useMix prunes removed ghost IDs once authoritative catalog loads, and MatchDialog resets pasted input on close', async () => {
  const customProfile = {
    ...SINGERS[0],
    songs: [
      { id: 'live-1', title: '天后', artist: '陈势安', lang: 'zh' as const, style: '流行' },
      { id: 'live-2', title: '牵丝戏', artist: '银临', lang: 'zh' as const, style: '古风' },
    ],
  };

  const { w, d } = setupDom('https://moxy.vsinglist.top/');
  // Pre-seed 12 ghost IDs that were deleted from the singer's songbook
  w.localStorage.setItem(
    'daylight:mix:v1:moxy',
    JSON.stringify({
      entries: Array.from({ length: 12 }, (_, i) => ({ id: `ghost-${i}`, requested: false })),
      note: '',
    })
  );
  w.fetch = async (path: string) => {
    if (path === '/api/catalog') return Response.json({ version: 'moxy.12', volume: 1, singers: [customProfile] });
    return Response.json({ version: 'moxy.12', volume: 1 });
  };

  try {
    await runViewer(w);
    await until(() => d.querySelectorAll('[data-song-id]').length === 2, 'catalog loaded');
    // Ghost IDs are auto-pruned so adding a real song succeeds instead of hitting 12/12 full error
    await until(() => {
      const saved = JSON.parse(w.localStorage.getItem('daylight:mix:v1:moxy') || '{"entries":[]}');
      return saved.entries.length === 0;
    }, 'ghost mix entries pruned');
    const addBtn = d.querySelector<HTMLButtonElement>('button[aria-label="加入待点夹 天后"]')!;
    addBtn.click();
    await until(() => d.querySelector('[aria-label="打开待点夹，已选 1 首"]'), 'can add real song after ghost prune');

    // Open MatchDialog, type text, close it, reopen -> textarea must be empty
    const matchBtn = Array.from(d.querySelectorAll('button')).find((b) => b.textContent?.includes('歌单碰一碰'))!;
    matchBtn.click();
    await until(() => d.querySelector('dialog textarea'), 'match dialog opened');
    const ta = d.querySelector<HTMLTextAreaElement>('dialog textarea')!;
    Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, '天后 - 陈势安');
    ta.dispatchEvent(new w.Event('input', { bubbles: true }));
    await until(() => ta.value === '天后 - 陈势安', 'textarea filled');
    d.querySelector<HTMLButtonElement>('button[aria-label="关闭歌单碰一碰"]')!.click();
    await until(() => !d.querySelector('dialog[open] textarea'), 'match dialog closed');
    matchBtn.click();
    await until(() => d.querySelector('dialog[open] textarea'), 'match dialog reopened');
    assert.equal(d.querySelector<HTMLTextAreaElement>('dialog[open] textarea')!.value, '', 'MatchDialog input cleared on close');
  } finally {
    w.close();
  }
});
