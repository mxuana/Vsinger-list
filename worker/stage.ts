import type { D1Database } from '@cloudflare/workers-types';
import {
  publicStage,
  type BingoMode,
  type BingoState,
  type LiveStage,
  type MarathonState,
  type StageSnapshot,
} from '../shared/liveStage';
import { hostSlug } from '../shared/singerUrl';
import { json, type Context, type Session } from './auth';
import { check } from './profile';

const MAX_REQUEST_BYTES = 4096;
const MAX_STATE_BYTES = 2048;
const MAX_MARATHON_LEN = 200;
const MAX_TIMESTAMP_MS = 9_999_999_999_999;

interface SingerMetaRow {
  id: string;
  version: number;
  songCount: number;
}

interface StageRow {
  rev: number;
  state: string;
  updated_at: number;
}

function emptyStage(): LiveStage {
  return { m: null, b: null };
}

function parseStoredStage(raw: string | undefined): LiveStage {
  if (!raw) return emptyStage();
  try {
    const parsed = JSON.parse(raw) as Partial<LiveStage>;
    return {
      m: parsed?.m ?? null,
      b: parsed?.b ?? null,
    };
  } catch {
    return emptyStage();
  }
}

async function readSingerByHost(db: D1Database, url: URL): Promise<SingerMetaRow | null> {
  const slug = hostSlug(url.hostname);
  if (!slug) return null;
  const row = await db
    .prepare(
      `SELECT id, version, json_array_length(profile, '$.songs') AS songCount
       FROM singers WHERE slug=?`
    )
    .bind(slug)
    .first<SingerMetaRow>();
  return row ?? null;
}

async function readStageRow(db: D1Database, singerId: string): Promise<StageRow | null> {
  const row = await db
    .prepare('SELECT rev, state, updated_at FROM live_stage WHERE singer_id=?')
    .bind(singerId)
    .first<StageRow>();
  return row ?? null;
}

function buildSnapshot(singer: SingerMetaRow, row: StageRow | null): StageSnapshot {
  return {
    version: `${singer.id}.${singer.version}`,
    rev: row?.rev ?? 0,
    updatedAt: row?.updated_at ?? 0,
    state: parseStoredStage(row?.state),
  };
}

async function readLimitedJson(request: Request, limit: number): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  check(contentType === 'application/json', '请求格式有误', 400);
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null) {
    const parsedLen = Number(contentLength);
    check(Number.isFinite(parsedLen) && parsedLen >= 0 && parsedLen <= limit, '请求过大', 413);
  }
  const reader = request.body?.getReader();
  check(reader, '请求内容为空', 400);
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    check(size <= limit, '请求过大', 413);
    raw += decoder.decode(chunk.value, { stream: true });
  }
  const parsed = JSON.parse(raw + decoder.decode());
  check(parsed && typeof parsed === 'object' && !Array.isArray(parsed), '请求格式有误', 400);
  return parsed as Record<string, unknown>;
}

function validateMarathon(
  raw: unknown,
  songCount: number,
  prev: MarathonState | null
): MarathonState | null {
  if (raw === null || raw === undefined) return null;
  check(typeof raw === 'object' && !Array.isArray(raw), '连唱状态格式有误', 400);
  const obj = raw as Record<string, unknown>;
  check(Array.isArray(obj.q), '连唱歌单格式有误', 400);
  check(obj.q.length >= 1 && obj.q.length <= MAX_MARATHON_LEN, '连唱曲目数量需在 1–200 首之间', 400);

  const prevMissingCount = prev ? prev.q.filter((v) => v === -1).length : 0;
  let missingCount = 0;
  const seen = new Set<number>();
  const q: number[] = [];
  for (const item of obj.q) {
    check(typeof item === 'number' && Number.isSafeInteger(item), '连唱曲目索引无效', 400);
    if (item === -1) {
      missingCount++;
      check(missingCount <= prevMissingCount, '不能新增已删除曲目占位', 400);
      q.push(-1);
    } else {
      check(item >= 0 && item < songCount, '连唱曲目索引超出范围', 400);
      check(!seen.has(item), '连唱曲目不能重复', 400);
      seen.add(item);
      q.push(item);
    }
  }

  check(typeof obj.i === 'number' && Number.isSafeInteger(obj.i) && obj.i >= 0 && obj.i <= q.length, '连唱进度索引无效', 400);

  check(Array.isArray(obj.skip), '跳过列表格式有误', 400);
  const skipSeen = new Set<number>();
  const skip: number[] = [];
  for (const pos of obj.skip) {
    check(
      typeof pos === 'number' && Number.isSafeInteger(pos) && pos >= 0 && pos < obj.i && !skipSeen.has(pos),
      '跳过位置无效',
      400
    );
    skipSeen.add(pos);
    skip.push(pos);
  }
  skip.sort((a, b) => a - b);

  check(
    typeof obj.start === 'number' &&
      Number.isSafeInteger(obj.start) &&
      obj.start >= 0 &&
      obj.start <= MAX_TIMESTAMP_MS,
    '开始时间无效',
    400
  );
  let end: number | null = null;
  if (obj.end !== null && obj.end !== undefined) {
    check(
      typeof obj.end === 'number' &&
        Number.isSafeInteger(obj.end) &&
        obj.start > 0 &&
        obj.end >= obj.start &&
        obj.end <= MAX_TIMESTAMP_MS,
      '结束时间无效',
      400
    );
    end = obj.end;
  }

  check(typeof obj.live === 'boolean', 'OBS 同步开关格式有误', 400);

  return {
    q,
    i: obj.i,
    skip,
    start: obj.start,
    end,
    live: obj.live,
  };
}

function validateBingo(
  raw: unknown,
  songCount: number,
  prev: BingoState | null
): BingoState | null {
  if (raw === null || raw === undefined) return null;
  check(typeof raw === 'object' && !Array.isArray(raw), '宾果状态格式有误', 400);
  const obj = raw as Record<string, unknown>;
  check(Array.isArray(obj.q) && obj.q.length === 9, '宾果盘必须固定为 9 首曲目', 400);

  const seen = new Set<number>();
  const q: number[] = [];
  for (let idx = 0; idx < 9; idx++) {
    const item = obj.q[idx];
    check(typeof item === 'number' && Number.isSafeInteger(item), '宾果曲目索引无效', 400);
    if (item === -1) {
      check(prev?.q?.[idx] === -1, '不能新增已删除曲目占位', 400);
      q.push(-1);
    } else {
      check(item >= 0 && item < songCount, '宾果曲目索引超出范围', 400);
      check(!seen.has(item), '宾果盘曲目不能重复', 400);
      seen.add(item);
      q.push(item);
    }
  }

  check(
    typeof obj.mask === 'number' && Number.isSafeInteger(obj.mask) && obj.mask >= 0 && obj.mask <= 511,
    '宾果掩码无效',
    400
  );
  // Rebase preserves previous progress. A removed slot cannot earn a new mark.
  const addedMarks = obj.mask & ~(prev?.mask ?? 0);
  check(q.every((v, i) => v !== -1 || !(addedMarks & (1 << i))), '已删除曲目不能新增打卡', 400);
  check(obj.mode === 'open' || obj.mode === 'blind', '宾果玩法模式无效', 400);
  check(typeof obj.live === 'boolean', 'OBS 同步开关格式有误', 400);

  return {
    q,
    mask: obj.mask,
    mode: obj.mode as BingoMode,
    live: obj.live,
  };
}

export async function readPublicStage(db: D1Database, url: URL): Promise<Response> {
  const singer = await readSingerByHost(db, url);
  check(singer, '未找到对应舞台', 404);
  const row = await readStageRow(db, singer.id);
  const snapshot = buildSnapshot(singer, row);
  return json(publicStage(snapshot));
}

export async function readPrivateStage(
  c: Context,
  user: Session,
  url: URL
): Promise<Response> {
  check(user.role === 'singer' && user.singer_id, '仅绑定主播可访问实时舞台', 403);
  const singer = await readSingerByHost(c.db, url);
  check(singer && singer.id === user.singer_id, '当前主机与登录主播不匹配', 403);
  const row = await readStageRow(c.db, singer.id);
  return json(buildSnapshot(singer, row));
}

export async function writeStage(
  request: Request,
  c: Context,
  user: Session,
  url: URL
): Promise<Response> {
  c.csrf(user.csrf);
  check(user.role === 'singer' && user.singer_id, '仅绑定主播可写入实时舞台', 403);
  const singer = await readSingerByHost(c.db, url);
  check(singer && singer.id === user.singer_id, '当前主机与登录主播不匹配', 403);

  const body = await readLimitedJson(request, MAX_REQUEST_BYTES);
  const expectedRev = body.expectedRev;
  check(
    typeof expectedRev === 'number' && Number.isSafeInteger(expectedRev) && expectedRev >= 0,
    '缺少有效的舞台版本号',
    400
  );
  const version = body.version;
  check(typeof version === 'string' && version.length > 0 && version.length <= 120, '缺少曲库版本号', 400);
  const currentVersion = `${singer.id}.${singer.version}`;
  check(version === currentVersion, '曲库版本已更新，请重新载入后再同步舞台', 409);

  const rawState = body.state;
  check(rawState && typeof rawState === 'object' && !Array.isArray(rawState), '舞台状态格式有误', 400);
  const stateObj = rawState as Record<string, unknown>;

  const existingRow = await readStageRow(c.db, singer.id);
  check((existingRow?.rev ?? 0) === expectedRev, '舞台已在其他设备更新，请重新载入最新进度', 409);
  const prevState = parseStoredStage(existingRow?.state);
  const songCount = singer.songCount ?? 0;

  const normalized: LiveStage = {
    m: validateMarathon(stateObj.m, songCount, prevState.m),
    b: validateBingo(stateObj.b, songCount, prevState.b),
  };

  const encodedState = JSON.stringify(normalized);
  check(new TextEncoder().encode(encodedState).byteLength <= MAX_STATE_BYTES, '舞台数据超出 2KB 容量上限，请精简曲目数量', 413);

  let savedRow: StageRow | null;
  if (expectedRev === 0) {
    savedRow = await c
      .sql(
        `INSERT OR IGNORE INTO live_stage(singer_id, rev, state, updated_at)
         SELECT s.id, 1, ?, unixepoch()
         FROM singers s
         WHERE s.id=? AND s.version=?
           AND NOT EXISTS (SELECT 1 FROM live_stage WHERE singer_id=s.id)
           AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch())
         RETURNING rev, state, updated_at`,
        encodedState,
        singer.id,
        singer.version,
        user.digest
      )
      .first<StageRow>();
  } else {
    savedRow = await c
      .sql(
        `UPDATE live_stage
         SET rev = rev + 1, state = ?, updated_at = unixepoch()
         WHERE singer_id=? AND rev=?
           AND EXISTS (SELECT 1 FROM singers WHERE id=? AND version=?)
           AND EXISTS (SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch())
         RETURNING rev, state, updated_at`,
        encodedState,
        singer.id,
        expectedRev,
        singer.id,
        singer.version,
        user.digest
      )
      .first<StageRow>();
  }

  if (!savedRow) {
    const stillValid = await c
      .sql('SELECT 1 FROM sessions WHERE digest=? AND expires>unixepoch()', user.digest)
      .first();
    check(stillValid, '登录已过期，请重新打开入口', 401);
    check(false, '舞台已在其他设备更新，请重新载入最新进度', 409);
  }

  return json(buildSnapshot(singer, savedRow));
}
