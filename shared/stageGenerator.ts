import type { BiliBadgeType, SongItem } from '../src/types';
import { getSongPrices } from './songs';

export interface StagePoolOptions {
  styles: string[];
  freeOnly: boolean;
  excludeSc: boolean;
  excludeHighTier: boolean;
}

const HIGH_TIER_TYPES: ReadonlySet<BiliBadgeType> = new Set<BiliBadgeType>([
  'captain',
  'admiral',
  'governor',
]);

export function stagePool(
  songs: readonly SongItem[],
  options: StagePoolOptions
): SongItem[] {
  const styleSet = options.styles.length > 0 ? new Set(options.styles) : null;
  const result: SongItem[] = [];
  for (const song of songs) {
    if (styleSet && !styleSet.has(song.style)) continue;
    const prices = getSongPrices(song);
    if (options.freeOnly && prices.length > 0) continue;
    if (options.excludeSc && prices.some((tag) => tag.type === 'sc')) continue;
    if (options.excludeHighTier && prices.length > 0 && prices.every((tag) => HIGH_TIER_TYPES.has(tag.type))) continue;
    result.push(song);
  }
  return result;
}

function fisherYatesPick<T>(
  items: readonly T[],
  count: number,
  random: () => number
): T[] {
  const copy = items.slice();
  const limit = Math.min(Math.max(0, Math.floor(count)), copy.length);
  for (let i = 0; i < limit; i++) {
    const r = random();
    const clamped = Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999999) : 0;
    const j = i + Math.floor(clamped * (copy.length - i));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, limit);
}

export function generateMarathon(
  pool: readonly SongItem[],
  count: number,
  pinnedIds: readonly string[],
  random: () => number = Math.random
): SongItem[] {
  const target = Math.max(0, Math.floor(count));
  if (target === 0 || pool.length === 0) return [];

  const poolById = new Map<string, SongItem>();
  for (const song of pool) {
    if (!poolById.has(song.id)) poolById.set(song.id, song);
  }

  const pinned: SongItem[] = [];
  const usedIds = new Set<string>();
  for (const id of pinnedIds) {
    if (pinned.length >= target) break;
    if (usedIds.has(id)) continue;
    const found = poolById.get(id);
    if (found) {
      pinned.push(found);
      usedIds.add(id);
    }
  }

  const remainingNeeded = target - pinned.length;
  if (remainingNeeded <= 0) return pinned;

  const rest = pool.filter((song) => !usedIds.has(song.id));
  const picked = fisherYatesPick(rest, remainingNeeded, random);
  return [...pinned, ...picked];
}

export function generateBingo(
  pool: readonly SongItem[],
  random: () => number = Math.random
): SongItem[] {
  if (pool.length === 0) return [];
  const unique: SongItem[] = [];
  const seen = new Set<string>();
  for (const song of pool) {
    if (!seen.has(song.id)) {
      seen.add(song.id);
      unique.push(song);
    }
  }
  return fisherYatesPick(unique, 9, random);
}
