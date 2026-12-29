import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { PublicStageSnapshot } from '../shared/liveStage';
import { SINGERS } from '../src/data/singers';
import type { SingerProfile } from '../src/types';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) {
      return { format: 'module', source: 'export default "";', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

async function until(condition: () => unknown, message: string, attempts = 120) {
  for (let i = 0; i < attempts; i++) {
    if (condition()) return;
    await delay(20);
  }
  assert.fail(message);
}

const TEST_PROFILE: SingerProfile = {
  ...SINGERS[0],
  songs: [
    { id: 's0', title: '牵丝戏', artist: '银临', lang: 'zh', style: '古风', isFeatured: true },
    { id: 's1', title: '起风了', artist: '买辣椒也用券', lang: 'zh', style: '流行', isNew: true },
    { id: 's2', title: '天后', artist: '陈势安', lang: 'zh', style: '流行' },
    { id: 's3', title: '红昭愿', artist: '音阙诗听', lang: 'zh', style: '古风' },
    { id: 's4', title: '小幸运', artist: '田馥甄', lang: 'zh', style: '流行' },
    { id: 's5', title: '稻香', artist: '周杰伦', lang: 'zh', style: '流行' },
    { id: 's6', title: '光年之外', artist: '邓紫棋', lang: 'zh', style: '流行' },
    { id: 's7', title: '孤勇者', artist: '陈奕迅', lang: 'zh', style: '流行' },
    { id: 's8', title: '平凡之路', artist: '朴树', lang: 'zh', style: '流行' },
  ],
};

interface DomHarness {
  dom: JSDOM;
  container: HTMLDivElement;
  root: Root;
  render: (el: React.ReactElement) => void;
  unmount: () => void;
  cleanup: () => Promise<void>;
}

function createDomHarness(options: { reducedMotion?: boolean; initialBg?: string } = {}): DomHarness {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://moxy.vsinglist.top/obs',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    SVGElement: globalThis.SVGElement,
    HTMLCanvasElement: globalThis.HTMLCanvasElement,
    matchMedia: globalThis.matchMedia,
    fetch: globalThis.fetch,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };

  if (options.initialBg) {
    w.document.documentElement.style.background = options.initialBg;
    w.document.body.style.background = options.initialBg;
  }
  w.document.title = 'Original Page Title';

  // Simulate JSDOM without Canvas 2D context
  w.HTMLCanvasElement.prototype.getContext = () => null;
  const matchMediaMock = (query: string) => ({
    matches: Boolean(options.reducedMotion && query.includes('prefers-reduced-motion')),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  w.matchMedia = matchMediaMock as unknown as typeof window.matchMedia;

  (globalThis as unknown as Record<string, unknown>).window = w;
  (globalThis as unknown as Record<string, unknown>).document = w.document;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: w.navigator,
  });
  (globalThis as unknown as Record<string, unknown>).HTMLElement = w.HTMLElement;
  (globalThis as unknown as Record<string, unknown>).Node = w.Node;
  (globalThis as unknown as Record<string, unknown>).SVGElement = w.SVGElement;
  (globalThis as unknown as Record<string, unknown>).HTMLCanvasElement = w.HTMLCanvasElement;
  (globalThis as unknown as Record<string, unknown>).matchMedia = matchMediaMock;
  (globalThis as unknown as Record<string, unknown>).requestAnimationFrame =
    w.requestAnimationFrame.bind(w);
  (globalThis as unknown as Record<string, unknown>).cancelAnimationFrame =
    w.cancelAnimationFrame.bind(w);

  const container = w.document.getElementById('root') as HTMLDivElement;
  const root = createRoot(container);
  let unmounted = false;

  return {
    dom,
    container,
    root,
    render(el: React.ReactElement) {
      flushSync(() => {
        root.render(el);
      });
    },
    unmount() {
      if (!unmounted) {
        unmounted = true;
        flushSync(() => {
          root.unmount();
        });
      }
    },
    async cleanup() {
      if (!unmounted) {
        unmounted = true;
        flushSync(() => {
          root.unmount();
        });
      }
      await delay(15);
      w.close();
      (globalThis as unknown as Record<string, unknown>).window = prevGlobals.window;
      (globalThis as unknown as Record<string, unknown>).document = prevGlobals.document;
      if (prevGlobals.navigator) {
        Object.defineProperty(globalThis, 'navigator', prevGlobals.navigator);
      }
      (globalThis as unknown as Record<string, unknown>).HTMLElement = prevGlobals.HTMLElement;
      (globalThis as unknown as Record<string, unknown>).Node = prevGlobals.Node;
      (globalThis as unknown as Record<string, unknown>).SVGElement = prevGlobals.SVGElement;
      (globalThis as unknown as Record<string, unknown>).HTMLCanvasElement =
        prevGlobals.HTMLCanvasElement;
      (globalThis as unknown as Record<string, unknown>).matchMedia = prevGlobals.matchMedia;
      (globalThis as unknown as Record<string, unknown>).fetch = prevGlobals.fetch;
      (globalThis as unknown as Record<string, unknown>).requestAnimationFrame =
        prevGlobals.requestAnimationFrame;
      (globalThis as unknown as Record<string, unknown>).cancelAnimationFrame =
        prevGlobals.cancelAnimationFrame;
    },
  };
}

test('OBS UI: compact regression, standalone transparent background restore, embedded preview isolation, zero Canvas safe degradation', async () => {
  const { ObsWidget } = await import('../src/components/ObsWidget');
  const h = createDomHarness({ initialBg: 'rgb(251, 249, 246)', reducedMotion: true });
  const stageCalls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    stageCalls.push(String(input));
    return Response.json({});
  }) as typeof fetch;

  try {
    // 1. Embedded preview (!standalone) must NEVER pollute html/body background or title
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        volume: 1,
        layout: 'compact',
        standalone: false,
      })
    );
    await until(() => h.container.querySelector('aside[aria-label*="OBS"]'), 'compact preview mounted');
    assert.equal(h.dom.window.document.documentElement.style.background, 'rgb(251, 249, 246)');
    assert.equal(h.dom.window.document.body.style.background, 'rgb(251, 249, 246)');
    assert.equal(h.dom.window.document.title, 'Original Page Title');
    assert.ok(h.container.textContent?.includes('9 首曲目'));
    assert.ok(h.container.textContent?.includes('1 首代表作'));
    assert.ok(h.container.textContent?.includes('点歌 歌名-歌手'));

    // 2. Standalone mode sets transparent background & restores on unmount
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        volume: 1,
        layout: 'compact',
        standalone: true,
      })
    );
    await until(
      () => h.dom.window.document.documentElement.style.background === 'transparent',
      'standalone transparent html background'
    );
    assert.equal(h.dom.window.document.body.style.background, 'transparent');
    assert.equal(h.dom.window.document.documentElement.dataset.obsStandalone, 'true');
    assert.equal(h.dom.window.document.title, `${TEST_PROFILE.name} · OBS 挂件`);

    h.unmount();
    await until(
      () => h.dom.window.document.documentElement.style.background === 'rgb(251, 249, 246)',
      'unmount restores html background'
    );
    assert.equal(h.dom.window.document.body.style.background, 'rgb(251, 249, 246)');
    assert.equal(h.dom.window.document.documentElement.dataset.obsStandalone, undefined);
    assert.equal(h.dom.window.document.title, 'Original Page Title');

    // No /api/stage requests for compact
    assert.equal(
      stageCalls.filter((u) => u.includes('/api/stage')).length,
      0
    );
  } finally {
    await h.cleanup();
  }
});

test('OBS UI: card, compact, showcase, and trio never call /api/stage', async () => {
  const { ObsWidget } = await import('../src/components/ObsWidget');
  for (const layout of ['card', 'compact', 'showcase', 'trio'] as const) {
    const h = createDomHarness();
    const stageRequests: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/stage')) stageRequests.push(url);
      return Response.json({});
    }) as typeof fetch;

    try {
      h.render(
        React.createElement(ObsWidget, {
          singer: TEST_PROFILE,
          volume: 1,
          layout,
          standalone: true,
        })
      );
      await until(
        () => h.container.querySelector(`[data-obs-layout="${layout}"]`),
        `mounted ${layout}`
      );
      await delay(60);
      assert.deepEqual(stageRequests, [], `${layout} must not request /api/stage`);
    } finally {
      await h.cleanup();
    }
  }
});

test('OBS UI: marathon polling uses public GET, no overlap, ignores stale rev, pauses on hidden, resumes on visible, blocks version mismatch', async () => {
  const { ObsWidget } = await import('../src/components/ObsWidget');
  const h = createDomHarness();

  const fetchCalls: Array<{ url: string; method?: string; credentials?: string; cache?: string }> = [];
  let inFlight = 0;
  let maxOverlap = 0;
  let abortedCount = 0;
  let nextResponseFactory: (signal?: AbortSignal | null) => Promise<Response> = async () =>
    Response.json({
      version: 'moxy.1',
      rev: 5,
      updatedAt: 100,
      state: {
        m: { q: [0, 1, 2], i: 1, skip: [], start: Date.now() - 65_000, end: null, live: true },
        b: null,
      },
    } satisfies PublicStageSnapshot);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    fetchCalls.push({
      url,
      method: init?.method,
      credentials: init?.credentials,
      cache: init?.cache,
    });
    inFlight++;
    maxOverlap = Math.max(maxOverlap, inFlight);
    init?.signal?.addEventListener('abort', () => {
      abortedCount++;
    });
    try {
      return await nextResponseFactory(init?.signal);
    } finally {
      inFlight--;
    }
  }) as typeof fetch;

  let mismatchCount = 0;

  try {
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        layout: 'marathon',
        standalone: true,
        catalogVersion: 'moxy.1',
        onCatalogMismatch: () => {
          mismatchCount++;
        },
      })
    );

    await until(
      () => h.container.querySelector('[data-marathon-current="起风了"]'),
      'marathon rendered rev 5 song'
    );
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, '/api/stage');
    assert.equal(fetchCalls[0].method, 'GET');
    assert.equal(fetchCalls[0].credentials, 'omit');
    assert.equal(fetchCalls[0].cache, 'no-store');
    assert.equal(maxOverlap, 1);
    assert.ok(h.container.textContent?.includes('1 / 3'));
    assert.ok(h.container.textContent?.includes('天后'));

    // Hide page -> pause polling; prepare stale rev 3 response to verify anti-rollback
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    const countWhenHidden = fetchCalls.length;
    await delay(80);
    assert.equal(fetchCalls.length, countWhenHidden, 'paused while hidden');

    // Return stale rev 3 when visible -> must NOT roll back from song index 1 ("起风了") to 0 ("牵丝戏")
    nextResponseFactory = async () =>
      Response.json({
        version: 'moxy.1',
        rev: 3,
        updatedAt: 90,
        state: {
          m: { q: [0, 1, 2], i: 0, skip: [], start: Date.now() - 10_000, end: null, live: true },
          b: null,
        },
      } satisfies PublicStageSnapshot);

    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    await until(() => fetchCalls.length === countWhenHidden + 1, 'resumed immediately on visible');
    await delay(40);
    assert.ok(
      h.container.querySelector('[data-marathon-current="起风了"]'),
      'stale rev must not roll back displayed song'
    );

    // Next visibility trigger returns a newer catalog version -> must NOT render wrong song index and MUST invoke onCatalogMismatch
    nextResponseFactory = async () =>
      Response.json({
        version: 'moxy.2',
        rev: 6,
        updatedAt: 120,
        state: {
          m: { q: [8, 7, 6], i: 0, skip: [], start: Date.now(), end: null, live: true },
          b: null,
        },
      } satisfies PublicStageSnapshot);

    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));

    await until(() => mismatchCount === 1, 'catalog mismatch callback triggered');
    assert.equal(
      h.container.querySelector('[data-marathon-current="平凡之路"]'),
      null,
      'must not interpret new version indices with stale catalog'
    );

    // Update catalogVersion to moxy.2 -> immediately fetches and renders new song
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        layout: 'marathon',
        standalone: true,
        catalogVersion: 'moxy.2',
        onCatalogMismatch: () => {
          mismatchCount++;
        },
      })
    );
    await until(
      () => h.container.querySelector('[data-marathon-current="平凡之路"]'),
      'synced after catalogVersion updated'
    );

    // Verify in-flight request is aborted cleanly on unmount & never overlaps
    nextResponseFactory = (signal) =>
      new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });

    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));

    await until(() => inFlight === 1, 'slow request in flight');
    assert.equal(maxOverlap, 1);
    h.unmount();
    await until(() => abortedCount >= 1, 'unmount aborted in-flight stage request');
  } finally {
    await h.cleanup();
  }
});

test('OBS UI: bingo initial hydration does not replay animations, subsequent new line celebrates once, inactive live stays hidden', async () => {
  const { ObsWidget } = await import('../src/components/ObsWidget');
  const h = createDomHarness();

  let currentSnapshot: PublicStageSnapshot = {
    version: 'moxy.1',
    rev: 1,
    updatedAt: 100,
    state: {
      m: null,
      b: {
        q: [0, 1, 2, null, null, null, null, null, null],
        mask: 0b000000111, // top row already completed on initial load
        mode: 'blind',
        live: true,
      },
    },
  };

  globalThis.fetch = (async () => Response.json(currentSnapshot)) as typeof fetch;

  try {
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        layout: 'bingo',
        standalone: true,
        catalogVersion: 'moxy.1',
      })
    );

    await until(() => h.container.querySelector('[data-obs-layout="bingo"]'), 'bingo mounted');
    const board = h.container.querySelector('[data-obs-layout="bingo"]')!;
    assert.equal(board.getAttribute('data-bingo-lines'), '1');
    assert.equal(board.getAttribute('data-bingo-celebrating'), 'false');
    assert.equal(board.getAttribute('data-bingo-celebrations'), '0');
    assert.equal(h.container.querySelector('[data-bingo-banner="true"]'), null);
    // No historical cell animation on first hydration
    assert.equal(h.container.querySelectorAll('[data-bingo-animated="true"]').length, 0);
    // Unrevealed blind cell 04 does not leak song title
    assert.equal(h.container.textContent?.includes('红昭愿'), false);

    // Poll update: complete second row (cells 3, 4, 5) -> triggers celebration ONCE
    currentSnapshot = {
      version: 'moxy.1',
      rev: 2,
      updatedAt: 105,
      state: {
        m: null,
        b: {
          q: [0, 1, 2, 3, 4, 5, null, null, null],
          mask: 0b000111111,
          mode: 'blind',
          live: true,
        },
      },
    };
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));

    await until(
      () =>
        h.container
          .querySelector('[data-obs-layout="bingo"]')
          ?.getAttribute('data-bingo-celebrations') === '1',
      'celebration triggered once for new line'
    );
    assert.ok(h.container.querySelector('[data-bingo-banner="true"]'));
    assert.ok(h.container.textContent?.includes('红昭愿'));

    // Poll update: live turned off (b becomes null) -> standalone widget hides completely
    currentSnapshot = {
      version: 'moxy.1',
      rev: 3,
      updatedAt: 110,
      state: { m: null, b: null },
    };
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));
    Object.defineProperty(h.dom.window.document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    h.dom.window.document.dispatchEvent(new h.dom.window.Event('visibilitychange'));

    await until(
      () => h.container.querySelector('[data-obs-layout="bingo"]') === null,
      'standalone bingo hides completely when live is off'
    );
  } finally {
    await h.cleanup();
  }
});

test('OBS UI: embedded previewStage renders marathon and bingo without polling /api/stage or touching document background', async () => {
  const { ObsWidget } = await import('../src/components/ObsWidget');
  const h = createDomHarness({ initialBg: 'rgb(250, 248, 245)' });
  const stageCalls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/stage')) stageCalls.push(url);
    return Response.json({});
  }) as typeof fetch;

  const previewStage: PublicStageSnapshot = {
    version: 'moxy.1',
    rev: 1,
    updatedAt: 100,
    state: {
      m: { q: [0, 1, 2], i: 0, skip: [], start: Date.now() - 30_000, end: null, live: true },
      b: {
        q: [0, null, null, null, null, null, null, null, null],
        mask: 1,
        mode: 'blind',
        live: true,
      },
    },
  };

  try {
    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        layout: 'marathon',
        standalone: false,
        catalogVersion: 'moxy.1',
        previewStage,
      })
    );
    await until(() => h.container.querySelector('[data-marathon-current="牵丝戏"]'), 'marathon preview');
    assert.equal(h.dom.window.document.documentElement.style.background, 'rgb(250, 248, 245)');

    h.render(
      React.createElement(ObsWidget, {
        singer: TEST_PROFILE,
        layout: 'bingo',
        standalone: false,
        catalogVersion: 'moxy.1',
        previewStage,
      })
    );
    await until(() => h.container.querySelector('[data-obs-layout="bingo"]'), 'bingo preview');
    assert.ok(h.container.textContent?.includes('牵丝戏'));
    assert.equal(h.container.textContent?.includes('起风了'), false);
    assert.equal(h.dom.window.document.documentElement.style.background, 'rgb(250, 248, 245)');
    await delay(50);
    assert.deepEqual(stageCalls, []);
  } finally {
    await h.cleanup();
  }
});
