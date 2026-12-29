import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { act, createElement as h, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PRESET_THEMES } from '../shared/themes';
import type { MarathonState, StageSnapshot } from '../shared/liveStage';
import type { SingerProfile } from '../src/types';
import { useWakeLock } from '../studio/tools/useWakeLock';
import { useStage, type StageController } from '../studio/tools/useStage';
import { BingoBoard } from '../studio/tools/BingoBoard';
import { MarathonEditor } from '../studio/tools/MarathonEditor';
import { MarathonPrompt } from '../studio/tools/MarathonPrompt';
import { ReleaseReport } from '../studio/tools/ReleaseReport';
import { renderMarathonPosters, packMarathonPostersZip } from '../studio/tools/marathonCanvas';
import { openDialogSafely, closeDialogSafely } from '../studio/dialog';
import { readDraft, readRecoverable, workingKey, writeDraft } from '../studio/drafts';

const singer: SingerProfile = {
  id: 'studio-test', name: '小白/小昼', theme: PRESET_THEMES[0].theme,
  avatarFallbackText: '白', uid: '', englishTag: '', subtitle: '', bio: '', radioLabel: '',
  spaceUrl: '', announcement: '', copyPrefix: '点歌 ',
  songs: Array.from({ length: 12 }, (_, i) => ({
    id: 'track' + i, title: 'Track ' + i, lang: 'en', style: 'Pop',
  })),
};
const version = singer.id + '.3';
const shareUrl = 'https://example.test/';
const noop = () => {};
const props = { singer, shareUrl, onNotify: noop };

function setup(t: TestContext) {
  const dom = new JSDOM('<div id="root"></div>', { url: shareUrl, pretendToBeVisual: true });
  const w = dom.window;
  const d = w.document;
  const original = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    window: w, document: d, HTMLElement: w.HTMLElement, navigator: w.navigator,
    IS_REACT_ACT_ENVIRONMENT: true, fetch: globalThis.fetch,
  })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  w.confirm = () => true;
  const root = createRoot(d.getElementById('root')!);
  t.after(async () => {
    await act(async () => root.unmount());
    w.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const render = (view: ReactElement) => act(async () => root.render(view));
  const button = (text: string) => {
    const el = Array.from(d.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(text) || b.getAttribute('aria-label') === text);
    assert.ok(el, 'missing button ' + text);
    return el;
  };
  const click = (text: string) => act(async () => button(text).click());
  return { w, d, render, button, click };
}

function snapshot(): StageSnapshot {
  return { rev: 2, version, updatedAt: 0, state: { m: null, b: null } };
}

function stageStub(): StageController {
  const stage: StageController = {
    snapshot: snapshot(), status: 'saved', error: '', canSync: true, retry: noop,
    reload: async () => {},
    commit: (change) => {
      stage.snapshot = { ...stage.snapshot, state: change(stage.snapshot.state) };
    },
  };
  return stage;
}

function marathon(overrides: Partial<MarathonState> = {}): MarathonState {
  return { q: [0, 1, 2], i: 1, skip: [], start: 123, end: null, live: true, ...overrides };
}

test('useStage blocks blind writes while loading and after 409, and reports a newer catalog', async (t) => {
  const { render } = setup(t);
  const first = Promise.withResolvers<Response>();
  const versions: string[] = [];
  let stage!: StageController;
  let reads = 0, writes = 0;
  globalThis.fetch = async (_, init) => {
    if (init?.method === 'PUT') {
      writes++;
      return Response.json({ error: 'changed' }, { status: 409 });
    }
    if (!reads++) return first.promise;
    return Response.json({ ...snapshot(), version: singer.id + '.4' });
  };
  function Probe() {
    stage = useStage({ version, singerId: singer.id, canSync: true, getCsrf: () => 'token',
      onCatalogVersionChange: (v) => { versions.push(v); } });
    return null;
  }
  const write = () => act(async () => stage.commit((s) => ({ ...s, m: marathon() })));
  await render(h(Probe));
  assert.equal(stage.status, 'loading');
  await write();
  assert.equal(stage.snapshot.state.m, null);
  assert.equal(writes, 0);
  await act(async () => first.resolve(Response.json(snapshot())));
  assert.equal(stage.status, 'saved');
  await write();
  assert.equal(stage.status, 'conflict');
  await write();
  assert.equal(writes, 1);
  await act(async () => stage.reload());
  assert.deepEqual(versions, [singer.id + '.4']);
});

test('useStage serializes rapid updates and drops queued writes after a non-transient error', async (t) => {
  const { render } = setup(t);
  let stage!: StageController;
  const requests: { expectedRev: number }[] = [];
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  globalThis.fetch = async (_, init) => {
    if (init?.method !== 'PUT') return Response.json(snapshot());
    requests.push(JSON.parse(String(init.body)));
    return requests.length === 1 ? first.promise : second.promise;
  };
  function Probe() {
    stage = useStage({ version, singerId: singer.id, canSync: true, getCsrf: () => 'token' });
    return null;
  }
  await render(h(Probe));
  const update = (i: number) => stage.commit((s) => ({ ...s, m: marathon({ i }) }));
  await act(async () => { update(0); update(1); });
  assert.equal(requests.length, 1);
  await act(async () => first.resolve(Response.json({ ...snapshot(), rev: 3 })));
  assert.deepEqual(requests.map((r) => r.expectedRev), [2, 3]);
  await act(async () => update(2));
  await act(async () => second.resolve(Response.json({ error: 'bad' }, { status: 400 })));
  assert.equal(stage.status, 'error');
  assert.equal(requests.length, 2);
  await act(async () => stage.retry());
  assert.equal(requests.length, 2);
  assert.equal(stage.status, 'saved');
});

test('Bingo allows blind preset, starts private, excludes removed cells and offers error retry', async (t) => {
  const { d, render, button, click } = setup(t);
  const stage = stageStub();
  const show = () => render(h(BingoBoard, { ...props, stage }));
  await show();
  assert.doesNotMatch(d.body.textContent!, /排除 SC/);
  await click('盲盒翻牌');
  assert.equal(button('盲盒翻牌').getAttribute('aria-pressed'), 'true');
  await click('生成九宫格');
  const b = stage.snapshot.state.b!;
  assert.equal(b.mode, 'blind');
  assert.equal(b.live, false);
  b.q[0] = -1;
  b.mask = 7;
  let retries = 0;
  stage.status = 'error';
  stage.error = '断线';
  stage.retry = () => { retries++; };
  await show();
  assert.equal(button('曲目已移除').disabled, true);
  await click('曲目已移除');
  assert.equal(b.mask, 7);
  assert.equal(d.querySelector('.bingoCelebrateBanner'), null);
  assert.match(d.querySelector('[role=alert]')!.textContent!, /断线/);
  await click('重试同步');
  assert.equal(retries, 1);
});

test('MarathonEditor keeps an intentionally emptied one-song queue empty', async (t) => {
  const { d, render, click } = setup(t);
  const stage = stageStub();
  stage.snapshot.state.m = marathon({ q: [0], i: 0 });
  await render(h(MarathonEditor, { ...props, stage }));
  await click('移除第 1 首');
  assert.equal(d.querySelector('.marathonRow'), null);
  assert.doesNotMatch(d.body.textContent!, /排除 SC/);
  assert.deepEqual(stage.snapshot.state.m.q, [0]);
});

test('MarathonEditor follows clean rebases, locks past songs and continues after replacement', async (t) => {
  const { d, render, button, click } = setup(t);
  const stage = stageStub();
  stage.snapshot.state.m = marathon();
  const show = () => render(h(MarathonEditor, { ...props, stage }));
  await show();
  const saved = marathon({ q: [3, 4, 5], i: 2, skip: [0] });
  stage.snapshot = { ...snapshot(), rev: 3, state: { m: saved, b: null } };
  await show();
  assert.match(d.querySelector('.marathonRow')!.textContent!, /Track 3/);
  assert.equal(button('移除第 1 首').disabled, true);
  const replace = Array.from(d.querySelectorAll('button')).filter((b) => b.textContent === '换一首');
  assert.equal(replace[1].disabled, true);
  await act(async () => replace[2].click());
  await click('保存修改并继续进度');
  const next = stage.snapshot.state.m!;
  assert.notEqual(next.q[2], 5);
  assert.deepEqual(next, { ...saved, q: [3, 4, next.q[2]] });
});

test('MarathonPrompt confirms early end and clamps both end paths to start', async (t) => {
  const { w, d, render, click } = setup(t);
  const start = Date.now() + 60_000;
  const updates: MarathonState[] = [];
  const show = (state: MarathonState) => render(h(MarathonPrompt, {
    songs: singer.songs, state, syncStatus: 'saved', syncError: '', canSync: true,
    onUpdate: (next) => updates.push(next), onExit: noop, onRetrySync: noop, onReloadSync: noop,
  }));
  await show(marathon({ start }));
  w.confirm = () => false;
  await click('结束本场连唱');
  assert.equal(updates.length, 0);
  w.confirm = () => true;
  await click('结束本场连唱');
  assert.equal(updates[0].i, 1);
  assert.equal(updates[0].end, start);
  await show(updates[0]);
  assert.match(d.body.textContent!, /已提前结束/);
  assert.match(d.body.textContent!, /已唱 1 首/);
  await show(marathon({ i: 2, start }));
  await click('唱完下一首');
  assert.equal(updates[1].end, start);
});

test('MarathonPrompt blocks missing songs and guards shortcuts during dialog or conflict', async (t) => {
  const { w, d, render, button, click } = setup(t);
  const updates: MarathonState[] = [];
  const show = (state: MarathonState, syncStatus: 'saved' | 'conflict' = 'saved') =>
    render(h(MarathonPrompt, {
      songs: singer.songs, state, syncStatus, syncError: '', canSync: true,
      onUpdate: (next) => updates.push(next), onExit: noop, onRetrySync: noop, onReloadSync: noop,
    }));
  const key = () => act(async () => { w.dispatchEvent(new w.KeyboardEvent('keydown', { code: 'Space' })); });
  await show(marathon({ q: [0, -1, 2] }));
  assert.equal(button('唱完下一首').disabled, true);
  await click('唱完下一首');
  await key();
  assert.equal(updates.length, 0);
  await click('跳过这首');
  assert.deepEqual(updates[0].skip, [1]);
  await show(marathon(), 'conflict');
  await key();
  await show(marathon());
  const dialog = d.body.appendChild(d.createElement('dialog'));
  openDialogSafely(dialog);
  assert.ok(dialog.hasAttribute('open'));
  await key();
  assert.equal(updates.length, 1);
  closeDialogSafely(dialog);
  await key();
  assert.equal(updates.length, 2);
});

test('wake lock requests are serialized and a late sentinel is released after unmount', async (t) => {
  const { w, render } = setup(t);
  const pending = Promise.withResolvers<WakeLockSentinel>();
  let requests = 0, releases = 0;
  Object.defineProperty(w.navigator, 'wakeLock', {
    value: { request: () => { requests++; return pending.promise; } },
  });
  let wake!: ReturnType<typeof useWakeLock>;
  function Probe() {
    wake = useWakeLock();
    return null;
  }
  await render(h(Probe));
  const first = wake.acquire();
  await wake.acquire();
  assert.equal(requests, 1);
  await render(h('div'));
  pending.resolve({ release: async () => { releases++; } } as WakeLockSentinel);
  assert.equal(await first, false);
  assert.equal(releases, 1);
});

test('ReleaseReport ignores a late comparison and resets a pending cover on clear', async (t) => {
  const { w, d, render, click } = setup(t);
  const fonts = Promise.withResolvers<void>();
  let drawing = false;
  Object.defineProperty(d, 'fonts', {
    value: { load: () => { drawing = true; return fonts.promise; } },
  });
  const old = Promise.withResolvers<Response>();
  const requested = Promise.withResolvers<Response>();
  let signal: AbortSignal | null | undefined;
  globalThis.fetch = async (path, init) => {
    if (path === '/api/me/history') return Response.json([{ version: 2 }, { version: 1 }]);
    if (path === '/api/me/history/2') {
      signal = init?.signal;
      return old.promise;
    }
    return requested.promise;
  };
  await render(h(ReleaseReport, { ...props, apiPrefix: 'me/', currentVersion: 3 }));
  const select = d.querySelector('select')!;
  await act(async () => {
    select.value = '1';
    select.dispatchEvent(new w.Event('change', { bubbles: true }));
  });
  assert.ok(signal?.aborted);
  const response = (songs: SingerProfile['songs']) => Response.json({ profile: { ...singer, songs } });
  await act(async () => requested.resolve(response(singer.songs.slice(1))));
  await act(async () => old.resolve(response(singer.songs.slice(0, -1))));
  assert.equal(d.querySelectorAll('.releaseSongItem').length, 1);
  assert.match(d.querySelector('.releaseSongItem')!.textContent!, /Track 0/);
  assert.match(d.body.textContent!, /正在绘制封面/);
  await act(async () => delay(220));
  assert.equal(drawing, true);
  await click('清空');
  await act(async () => fonts.resolve());
  assert.doesNotMatch(d.body.textContent!, /正在绘制封面/);
  assert.match(d.body.textContent!, /勾选新歌以生成预览/);
});

test('a failed cover redraw clears the previous image and reports the error', async (t) => {
  const { w, d, render, click, button } = setup(t);
  globalThis.fetch = async () => Response.json([]);
  const current = { ...singer, songs: singer.songs.slice(0, 2).map((s) => ({ ...s, isNew: true })) };
  const original = URL.revokeObjectURL;
  const revoked: string[] = [];
  t.after(() => { URL.revokeObjectURL = original; });
  URL.revokeObjectURL = (url) => { revoked.push(url); original(url); };
  mockCanvas(w);
  await render(h(ReleaseReport, { ...props, singer: current, apiPrefix: 'me/', currentVersion: 1 }));
  await act(async () => delay(230));
  const image = d.querySelector('.releasePreviewImg')?.getAttribute('src');
  assert.ok(image);
  w.HTMLCanvasElement.prototype.getContext = () => null;
  await click('Track 0');
  await act(async () => delay(230));
  assert.ok(revoked.includes(image));
  assert.equal(d.querySelector('.releasePreviewImg'), null);
  assert.match(d.body.textContent!, /封面绘制失败/);
  assert.equal(button('下载封面 PNG').disabled, true);
});

test('ReleaseReport v1 describes missing history and missing new tags', async (t) => {
  const { d, render } = setup(t);
  globalThis.fetch = async () => Response.json([{ version: 1 }]);
  await render(h(ReleaseReport, { ...props, apiPrefix: 'me/', currentVersion: 1 }));
  assert.match(d.body.textContent!, /没有更早的历史版本.*没有标为「新学」/);
});

function mockCanvas(w: JSDOM['window']) {
  const ctx = new Proxy({
    roundRect: undefined,
    measureText: (text: string) => ({ width: text.length * 10 }),
    createRadialGradient: () => ({ addColorStop: noop }),
  }, { get: (target, name) => Reflect.has(target, name) ? Reflect.get(target, name) : noop });
  w.HTMLCanvasElement.prototype.getContext = () => ctx as unknown as CanvasRenderingContext2D;
  w.HTMLCanvasElement.prototype.toBlob = (callback) => callback(new Blob(['test']));
}

test('marathon PNG and ZIP names sanitize a slash, with optional browser canvas APIs absent', async (t) => {
  const { w } = setup(t);
  mockCanvas(w);
  const chunks = await renderMarathonPosters({ singer, songs: singer.songs, url: shareUrl });
  assert.equal(chunks[0].filename, '小白_小昼_连唱预告.png');
  const zip = await packMarathonPostersZip(chunks);
  const view = new DataView(await zip.arrayBuffer());
  const name = new TextDecoder().decode(new Uint8Array(view.buffer, 30, view.getUint16(26, true)));
  assert.equal(name, chunks[0].filename);
});

test('draft storage separates the current tab, preserves a stale base and rejects damaged profiles', (t) => {
  const { w } = setup(t);
  const key = 'daylight:studio-draft:' + singer.id;
  const old = { savedAt: 1000, profile: singer, baseVersion: 1 };
  w.localStorage.setItem(key, JSON.stringify(old));
  assert.equal(readRecoverable(singer.id)[0].baseVersion, 1);
  writeDraft({ profile: { ...singer, name: 'edited' }, baseVersion: 1, pendingAdoptedWishIds: { 7: 'track1' } });
  assert.equal(readDraft(singer.id, workingKey(singer.id))?.baseVersion, 1);
  assert.equal(readRecoverable(singer.id).length, 1);
  assert.equal(w.localStorage.getItem(key), JSON.stringify(old));
  for (const broken of [{ theme: {} }, { songs: {} }, { songs: [null] },
    { songs: [{ ...singer.songs[0], prices: [null] }] }, { dossier: { guardPerks: 'bad' } }]) {
    w.localStorage.setItem(key, JSON.stringify({ ...old, profile: { ...singer, ...broken } }));
    assert.equal(readDraft(singer.id, key), null);
  }
});
