import type { SongItem } from '../src/types';

export const TRIO_WINDOW_MS = 300_000;

export interface TrioPayload {
  singerId: string;
  slot: number;
  ids: string[];
}

const VALID_ID_RE = /^[\w-]{1,100}$/;

export function trioSlot(now: number): number {
  return Math.floor(now / TRIO_WINDOW_MS);
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickTrio(
  singerId: string,
  songs: readonly SongItem[],
  slot: number
): SongItem[] {
  if (!songs.length) return [];
  const sorted = [...songs].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );
  const count = Math.min(3, sorted.length);
  const rand = mulberry32(hashSeed(`daylight.trio.v1|${singerId}|${slot}`));
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rand() * (sorted.length - i));
    const tmp = sorted[i];
    sorted[i] = sorted[j];
    sorted[j] = tmp;
  }
  return sorted.slice(0, count);
}

export function buildTrioUrl(baseUrl: string, payload: TrioPayload): string {
  const safeIds = payload.ids.filter((id) => VALID_ID_RE.test(id)).slice(0, 3);
  if (!VALID_ID_RE.test(payload.singerId) || !Number.isInteger(payload.slot) || payload.slot < 0 || safeIds.length === 0) {
    return baseUrl;
  }
  const encoded = `1.${payload.singerId}.${payload.slot}.${safeIds.join('.')}`;
  try {
    const u = new URL(baseUrl);
    u.searchParams.set('trio', encoded);
    u.hash = '';
    return u.toString();
  } catch {
    const cleanBase = baseUrl.split('#')[0].split('?')[0];
    return `${cleanBase}?trio=${encodeURIComponent(encoded)}`;
  }
}

export function parseTrioQuery(raw: string | null): TrioPayload | null {
  if (!raw || raw.length > 420) return null;
  const parts = raw.trim().split('.');
  if (parts.length < 4 || parts.length > 6) return null;
  const [ver, singerId, slotStr, ...rawIds] = parts;
  if (ver !== '1') return null;
  if (!VALID_ID_RE.test(singerId)) return null;
  if (!/^\d{1,12}$/.test(slotStr)) return null;
  const slot = Number(slotStr);
  if (!Number.isSafeInteger(slot) || slot < 0) return null;
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const id of rawIds) {
    if (!VALID_ID_RE.test(id)) return null;
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  if (ids.length === 0 || ids.length > 3) return null;
  return { singerId, slot, ids };
}
