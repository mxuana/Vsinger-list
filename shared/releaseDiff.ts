import type { SongItem } from '../src/types';

export function addedSongs(
  before: readonly SongItem[],
  after: readonly SongItem[]
): SongItem[] {
  const beforeIds = new Set<string>();
  for (const song of before) {
    beforeIds.add(song.id);
  }
  const seenAfter = new Set<string>();
  const added: SongItem[] = [];
  for (const song of after) {
    if (beforeIds.has(song.id) || seenAfter.has(song.id)) continue;
    seenAfter.add(song.id);
    added.push(song);
  }
  return added;
}
