import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { accountsSQL, catalogSQL } from '../scripts/bootstrap-d1.mjs';

import { build } from 'vite';

// Bundle current sources in memory so local tests never run stale build output.
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false, target: 'es2022', minify: false,
    lib: { entry: 'worker/index.ts', formats: ['es'], fileName: 'index' },
  },
});
export const workerScript = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

const fixture = {
  modules: true,
  script: workerScript,
  compatibilityDate: '2026-01-01',
  serviceBindings: { ASSETS: (r: Request) => new Response('viewer ' + new URL(r.url).pathname) },
};

const mf = new Miniflare(convertV4MiniflareOptions({ ...fixture, d1Databases: ['DB'] }));

async function query(sql: string, instance = mf) {
  const db = await instance.getD1Database('DB');
  return db.batch(
    sql
      .trim()
      .split(/;\r?\n(?!END)(?=[A-Z-]|\r?\n)/)
      .map((s) => db.prepare(s.trim()))
  );
}

type Credential = { url: string; password: string; id: string };
let root: Credential, moxy: Credential, koi: Credential;

export async function connect(credential: Credential, instance = mf) {
  const { origin, pathname } = new URL(credential.url);
  const page = await instance.dispatchFetch(credential.url);
  assert.equal(page.status, 200);
  const html = await page.text();
  let csrf = html.match(/name="challenge" content="(\w+)"/)![1];
  let cookie = page.headers.get('set-cookie')!.split(';')[0];

  async function req(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    host = origin
  ) {
    const res = await instance.dispatchFetch(host + '/api/' + path, {
      method,
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
        'X-Entry': pathname.slice(1),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const data = (await res.json()) as any;
    return { status: res.status, data, headers: res.headers };
  }

  const loginRes = await req('POST', 'session', { password: credential.password });
  assert.equal(loginRes.status, 200);
  csrf = loginRes.data.csrf;
  cookie = loginRes.headers.get('set-cookie')!.split(';')[0];
  return { req, origin, getCookie: () => cookie, getCsrf: () => csrf };
}

before(async () => {
  for (const m of ['0001_init', '0002_retention', '0003_wishes', '0004_live_stage', '0005_marshmallow']) {
    await query(readFileSync(`migrations/${m}.sql`, 'utf8'));
  }
  await query(catalogSQL());
  const { credentials, sql } = await accountsSQL();
  [root, moxy, koi] = credentials;
  await query(sql);
});

after(() => mf.dispose());

test('live_stage initializes at rev=0, upserts single row per singer, and enforces auth/CSRF/origin/host isolation', async () => {
  const db = await mf.getD1Database('DB');

  // Unknown host & bare root host return 404 even with conflicting ?singer= / ?slug=
  for (const url of [
    'https://unknown.vsinglist.top/api/stage?singer=moxy&slug=moxy',
    'https://vsinglist.top/api/stage?singer=moxy&slug=moxy',
  ]) {
    const res = await mf.dispatchFetch(url);
    assert.equal(res.status, 404);
  }

  // Initial public GET returns rev=0, no-store, no cookie, and creates zero rows or audit logs
  const auditsBefore = await db.prepare('SELECT COUNT(*) AS n FROM audit_logs').first<number>('n');
  const pubInit = await mf.dispatchFetch('https://moxy.vsinglist.top/api/stage?singer=koi&slug=linsang');
  assert.equal(pubInit.status, 200);
  assert.equal(pubInit.headers.get('cache-control'), 'no-store');
  assert.equal(pubInit.headers.get('set-cookie'), null);
  assert.deepEqual(await pubInit.json(), {
    version: 'moxy.1',
    rev: 0,
    updatedAt: 0,
    state: { m: null, b: null },
  });
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM live_stage').first<number>('n'), 0);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM audit_logs').first<number>('n'), auditsBefore);

  // Unauthenticated private GET/PUT rejected with 401
  assert.equal((await mf.dispatchFetch('https://moxy.vsinglist.top/api/studio/stage')).status, 401);
  assert.equal(
    (
      await mf.dispatchFetch('https://moxy.vsinglist.top/api/studio/stage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: 'https://moxy.vsinglist.top' },
        body: '{}',
      })
    ).status,
    401
  );

  const moxyClient = await connect(moxy);
  const koiClient = await connect(koi);
  const adminClient = await connect(root);

  // Admin cannot read/write /api/studio/stage (restricted to bound singer host)
  assert.equal((await adminClient.req('GET', 'studio/stage')).status, 403);
  assert.equal(
    (
      await adminClient.req('PUT', 'studio/stage', {
        expectedRev: 0,
        version: 'moxy.1',
        state: { m: null, b: null },
      })
    ).status,
    403
  );

  // Cross-subdomain cookie rejected
  assert.equal(
    (await moxyClient.req('GET', 'studio/stage', undefined, {}, 'https://linsang.vsinglist.top')).status,
    401
  );

  // Initial private GET returns rev=0
  const privInit = await moxyClient.req('GET', 'studio/stage');
  assert.equal(privInit.status, 200);
  assert.equal(privInit.data.rev, 0);
  assert.equal(privInit.data.version, 'moxy.1');

  const validPayload = {
    expectedRev: 0,
    version: 'moxy.1',
    state: {
      m: { q: [0, 1, 2, 3], i: 1, skip: [], start: 1700000000000, end: null, live: false },
      b: { q: [0, 1, 2, 3, 4, 5, 6, 7, 8], mask: 0b000000101, mode: 'blind', live: true },
    },
  };

  // Bad Origin / CSRF rejected with 403
  assert.equal(
    (await moxyClient.req('PUT', 'studio/stage', validPayload, { Origin: 'https://evil.example' })).status,
    403
  );
  assert.equal(
    (await moxyClient.req('PUT', 'studio/stage', validPayload, { 'X-CSRF-Token': 'wrong' })).status,
    403
  );

  // Concurrent rev=0 writes: exactly one succeeds (200), the other conflicts (409)
  const race = await Promise.all([
    moxyClient.req('PUT', 'studio/stage', validPayload),
    moxyClient.req('PUT', 'studio/stage', validPayload),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM live_stage').first<number>('n'), 1);

  // Private GET restores non-live marathon and full unredacted blind bingo
  const privAfter = await moxyClient.req('GET', 'studio/stage');
  assert.equal(privAfter.status, 200);
  assert.equal(privAfter.data.rev, 1);
  assert.deepEqual(privAfter.data.state.m.q, [0, 1, 2, 3]);
  assert.deepEqual(privAfter.data.state.b.q, [0, 1, 2, 3, 4, 5, 6, 7, 8]);

  // Public GET hides live:false marathon and redacts unrevealed blind bingo cells to null
  const pubAfter = await (await mf.dispatchFetch('https://moxy.vsinglist.top/api/stage')).json() as any;
  assert.equal(pubAfter.rev, 1);
  assert.equal(pubAfter.state.m, null);
  assert.deepEqual(pubAfter.state.b.q, [0, null, 2, null, null, null, null, null, null]);

  // Repeated update keeps exactly one row and bumps rev to 2
  const update2 = await moxyClient.req('PUT', 'studio/stage', {
    expectedRev: 1,
    version: 'moxy.1',
    state: {
      m: { q: [0, 1, 2, 3], i: 2, skip: [1], start: 1700000000000, end: null, live: true },
      b: { q: [0, 1, 2, 3, 4, 5, 6, 7, 8], mask: 0b000000111, mode: 'blind', live: true },
    },
  });
  assert.equal(update2.status, 200);
  assert.equal(update2.data.rev, 2);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM live_stage WHERE singer_id="moxy"').first<number>('n'), 1);

  // Catalog version & snapshots are untouched by stage operations
  const singerVer = await db.prepare('SELECT version FROM singers WHERE id="moxy"').first<number>('version');
  const snapCount = await db
    .prepare('SELECT COUNT(*) AS n FROM singer_versions WHERE singer_id="moxy"')
    .first<number>('n');
  assert.equal(singerVer, 1);
  assert.equal(snapCount, 1);

  // Koi's stage stays completely isolated
  const koiPub = await (await mf.dispatchFetch('https://linsang.vsinglist.top/api/stage')).json() as any;
  assert.equal(koiPub.version, 'koi.1');
  assert.equal(koiPub.rev, 0);
  assert.equal((await koiClient.req('GET', 'studio/stage')).data.rev, 0);
});

test('PUT /api/studio/stage rejects invalid indices, duplicates, invalid mask, wrong bingo length and oversized payloads', async () => {
  const moxyClient = await connect(moxy);
  const current = (await moxyClient.req('GET', 'studio/stage')).data;
  const base = { expectedRev: current.rev, version: current.version };

  const invalidStates = [
    // Out of bounds index
    { m: { q: [9999], i: 0, skip: [], start: 0, end: null, live: true }, b: null },
    // Injecting -1 when server has no -1 slot
    { m: { q: [-1, 0], i: 0, skip: [], start: 0, end: null, live: true }, b: null },
    // Duplicate marathon indices
    { m: { q: [1, 1], i: 0, skip: [], start: 0, end: null, live: true }, b: null },
    // Invalid skip >= i
    { m: { q: [1, 2], i: 1, skip: [1], start: 0, end: null, live: true }, b: null },
    // Wrong bingo length (8 instead of 9)
    { m: null, b: { q: [0, 1, 2, 3, 4, 5, 6, 7], mask: 0, mode: 'open', live: true } },
    // Duplicate bingo indices
    { m: null, b: { q: [0, 0, 2, 3, 4, 5, 6, 7, 8], mask: 0, mode: 'open', live: true } },
    // Invalid mask > 511
    { m: null, b: { q: [0, 1, 2, 3, 4, 5, 6, 7, 8], mask: 512, mode: 'open', live: true } },
    // Invalid mask < 0
    { m: null, b: { q: [0, 1, 2, 3, 4, 5, 6, 7, 8], mask: -1, mode: 'open', live: true } },
  ];

  for (const state of invalidStates) {
    const res = await moxyClient.req('PUT', 'studio/stage', { ...base, state });
    assert.equal(res.status, 400, JSON.stringify(state));
  }

  const stale = await moxyClient.req('PUT', 'studio/stage', {
    ...base, expectedRev: current.rev + 1, state: invalidStates[1],
  });
  assert.equal(stale.status, 409);

  // Oversized request (> 4096 bytes) rejected with 413
  const huge = JSON.stringify({ ...base, pad: 'x'.repeat(4200), state: { m: null, b: null } });
  const oversized = await moxyClient.req('PUT', 'studio/stage', huge);
  assert.equal(oversized.status, 413);
});

test('stage_rebase trigger remaps song indices on reorder/delete/restore and deleteSinger cascades live_stage', async () => {
  const moxyClient = await connect(moxy);
  const db = await mf.getD1Database('DB');
  const profRes = await moxyClient.req('GET', 'me/profile');
  const profile = profRes.data.profile;
  const origSongs = profile.songs;

  // Pick 3 known songs in marathon & 9 in bingo
  const trackedIds = [origSongs[5].id, origSongs[10].id, origSongs[15].id];
  const currentStage = (await moxyClient.req('GET', 'studio/stage')).data;
  const save1 = await moxyClient.req('PUT', 'studio/stage', {
    expectedRev: currentStage.rev,
    version: currentStage.version,
    state: {
      m: { q: [5, 10, 15], i: 1, skip: [], start: 1700000000000, end: null, live: true },
      b: { q: [0, 1, 2, 3, 4, 5, 10, 15, 20], mask: 0b000000001, mode: 'open', live: true },
    },
  });
  assert.equal(save1.status, 200);

  // Publish catalog change: remove trackedIds[1] (origSongs[10]), promote trackedIds[2] to isFeatured (changes sort order!)
  const nextSongs = origSongs
    .filter((s: any) => s.id !== trackedIds[1])
    .map((s: any) => (s.id === trackedIds[2] ? { ...s, isFeatured: true } : s));

  const pubRes = await moxyClient.req('POST', 'me/profile', {
    expectedVersion: profRes.data.version,
    profile: { ...profile, songs: nextSongs },
  });
  assert.equal(pubRes.status, 200);
  const updatedSongs = pubRes.data.profile.songs;

  const afterRebase = (await moxyClient.req('GET', 'studio/stage')).data;
  assert.equal(afterRebase.version, `moxy.${pubRes.data.version}`);
  assert.equal(afterRebase.rev, save1.data.rev + 1);

  // Verify remapped indices point to exact original song IDs, and deleted song became -1
  assert.equal(updatedSongs[afterRebase.state.m.q[0]].id, trackedIds[0]);
  assert.equal(afterRebase.state.m.q[1], -1);
  assert.equal(updatedSongs[afterRebase.state.m.q[2]].id, trackedIds[2]);
  assert.equal(afterRebase.state.b.q[6], -1);
  assert.equal(updatedSongs[afterRebase.state.b.q[7]].id, trackedIds[2]);

  const markMissing = await moxyClient.req('PUT', 'studio/stage', {
    expectedRev: afterRebase.rev, version: afterRebase.version,
    state: { ...afterRebase.state, b: { ...afterRebase.state.b, mask: 1 | (1 << 6) } },
  });
  assert.equal(markMissing.status, 400);

  // Server allows preserving existing -1 slot while advancing marathon progress
  const keepMissing = await moxyClient.req('PUT', 'studio/stage', {
    expectedRev: afterRebase.rev,
    version: afterRebase.version,
    state: {
      ...afterRebase.state,
      m: { ...afterRebase.state.m, i: 2, skip: [1] },
    },
  });
  assert.equal(keepMissing.status, 200);

  // Restore to v1 -> stage_rebase runs again (previously deleted slot stays -1, surviving slots remap back to v1)
  const restored = await moxyClient.req('POST', 'me/restore', {
    expectedVersion: pubRes.data.version,
    version: 1,
  });
  assert.equal(restored.status, 200);
  const afterRestore = (await moxyClient.req('GET', 'studio/stage')).data;
  assert.equal(afterRestore.version, `moxy.${restored.data.version}`);
  assert.equal(restored.data.profile.songs[afterRestore.state.m.q[0]].id, trackedIds[0]);
  assert.equal(afterRestore.state.m.q[1], -1);
  assert.equal(restored.data.profile.songs[afterRestore.state.m.q[2]].id, trackedIds[2]);

  // Admin creates a temporary singer, writes a live_stage row, then deletes singer -> live_stage row is removed
  const adminClient = await connect(root);
  const created = (await adminClient.req('POST', 'admin/singers', { name: '舞台级联测试主播' })).data;
  const tempClient = await connect(created);
  const tempProf = (await tempClient.req('GET', 'me/profile')).data;
  const tempPub = await tempClient.req('POST', 'me/profile', {
    expectedVersion: tempProf.version,
    profile: {
      ...tempProf.profile,
      songs: [{ id: 't1', title: '测试曲', lang: 'zh', style: '流行' }],
    },
  });
  assert.equal(tempPub.status, 200);
  const tempStage = await tempClient.req('PUT', 'studio/stage', {
    expectedRev: 0,
    version: `${created.id}.${tempPub.data.version}`,
    state: { m: { q: [0], i: 0, skip: [], start: 0, end: null, live: true }, b: null },
  });
  assert.equal(tempStage.status, 200);
  assert.equal(
    await db.prepare('SELECT COUNT(*) AS n FROM live_stage WHERE singer_id=?').bind(created.id).first<number>('n'),
    1
  );

  const empty = await tempClient.req('POST', 'me/profile', {
    expectedVersion: tempPub.data.version, profile: { ...tempPub.data.profile, songs: [] },
  });
  assert.equal(empty.status, 200);
  const rebased = (await tempClient.req('GET', 'studio/stage')).data;
  assert.deepEqual(rebased.state.m.q, [-1]);
  assert.equal(rebased.state.b, null);
  const cleared = await tempClient.req('PUT', 'studio/stage', {
    expectedRev: rebased.rev, version: rebased.version, state: { m: null, b: null },
  });
  assert.equal(cleared.status, 200);
  assert.equal((await tempClient.req('POST', 'me/profile', {
    expectedVersion: empty.data.version, profile: tempPub.data.profile,
  })).status, 200);
  assert.deepEqual((await tempClient.req('GET', 'studio/stage')).data.state, { m: null, b: null });

  const delRes = await adminClient.req('POST', `admin/singers/${created.id}/delete`, {
    confirmName: '舞台级联测试主播',
  });
  assert.equal(delRes.status, 200);
  assert.equal(
    await db.prepare('SELECT COUNT(*) AS n FROM live_stage WHERE singer_id=?').bind(created.id).first<number>('n'),
    0
  );
});

test('a stage writer returns its own snapshot even when a second update immediately follows', async () => {
  const { req } = await connect(koi);
  const db = await mf.getD1Database('DB');
  const current = (await req('GET', 'studio/stage')).data;
  const state = { m: { q: [0], i: 0, skip: [], start: 0, end: null, live: true }, b: null };
  // Force a deterministic intervening revision before a separate SELECT could run.
  await db.prepare(`CREATE TRIGGER overwrite_stage AFTER INSERT ON live_stage WHEN NEW.singer_id='koi'
    BEGIN UPDATE live_stage SET rev=rev+1, state='{"m":null,"b":null}', updated_at=1 WHERE singer_id='koi'; END`).run();
  try {
    const result = await req('PUT', 'studio/stage', { expectedRev: current.rev, version: current.version, state });
    assert.equal(result.status, 200);
    assert.equal(result.data.rev, current.rev + 1);
    assert.deepEqual(result.data.state, state);
    assert.ok(result.data.updatedAt > 1);
    const next = (await req('GET', 'studio/stage')).data;
    assert.equal(next.rev, current.rev + 2);
    assert.equal(next.state.m, null);
    const writers = await Promise.all([0, 1].map(i => req('PUT', 'studio/stage', {
      expectedRev: next.rev, version: next.version, state: { ...state, m: { ...state.m, i } },
    })));
    assert.deepEqual(writers.map(w => w.status).sort(), [200, 409]);
    const winner = writers.findIndex(w => w.status === 200);
    assert.equal(writers[winner].data.state.m.i, winner);
    assert.equal(writers[winner].data.rev, next.rev + 1);
  } finally {
    await db.exec('DROP TRIGGER overwrite_stage');
  }
});
