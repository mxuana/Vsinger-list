import type { SongItem, SongPriceTag } from '../src/types';
import { ALL_BADGE_TYPES, BILI_BADGE_META } from './badges';

type Pricing = Pick<SongItem, 'price' | 'prices'>;

// The array is authoritative. Old profiles and snapshots only contain price.
export function getSongPrices(song: Pricing): SongPriceTag[] {
  return song.prices ?? (song.price ? [song.price] : []);
}

export function priceFields(tags: SongPriceTag[]): Pricing {
  const sorted = ALL_BADGE_TYPES.flatMap((type) => tags.find((tag) => tag.type === type) ?? []);
  // Both keys must be present when spreading a patch over a previous multi-tag song.
  return { price: sorted[0], prices: sorted.length > 1 ? sorted : undefined };
}

export function priceLabel(song: Pricing) {
  return getSongPrices(song).map((tag) => tag.label || BILI_BADGE_META[tag.type].name).join(' / ');
}

export function formatSongCommand(copyPrefix: string, song: Pick<SongItem, 'title' | 'artist'>) {
  const artist = song.artist?.trim();
  return artist ? `${copyPrefix}${song.title}-${artist}` : `${copyPrefix}${song.title}`;
}

export function songBadges(songs: SongItem[]) {
  const present = new Set(songs.flatMap(getSongPrices).map((tag) => tag.type));
  return ALL_BADGE_TYPES.filter((type) => present.has(type));
}

export function matchesPrice(song: Pricing, filter: string) {
  const tags = getSongPrices(song);
  return filter === 'free' ? !tags.length : tags.some((tag) => tag.type === filter);
}

/**
 * Detect song language automatically for batch imports
 */
export function detectLang(title: string): 'zh' | 'ja' | 'en' {
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(title)) return 'ja';
  if (/^[A-Za-z0-9\s.,'’!?&()\-~]+$/.test(title.trim())) return 'en';
  return 'zh';
}

/**
 * Compute effective character length (excluding parenthetical notes & trailing punctuation)
 */
export function getEffectiveLength(title: string): number {
  const cleaned = title.replace(/[（(][^）)]*[）)]/g, '').replace(/[。，、,.\s～~!?！？]/g, '');
  return Array.from(cleaned).length || Array.from(title).length;
}

/**
 * Canonical sort: Featured songs pinned first -> Chinese (by char length) -> Japanese -> English
 */
export function sortSongsByLength(songs: SongItem[]): SongItem[] {
  const langRank: Record<'zh' | 'ja' | 'en', number> = { zh: 0, ja: 1, en: 2 };
  return [...songs].sort((a, b) => {
    const featDiff = (a.isFeatured ? 0 : 1) - (b.isFeatured ? 0 : 1);
    if (featDiff !== 0) return featDiff;
    const lr = langRank[a.lang] - langRank[b.lang];
    if (lr !== 0) return lr;
    if (a.lang === 'en') {
      const wa = a.title.trim().split(/\s+/).length;
      const wb = b.title.trim().split(/\s+/).length;
      if (wa !== wb) return wa - wb;
    }
    const lenDiff = getEffectiveLength(a.title) - getEffectiveLength(b.title);
    if (lenDiff !== 0) return lenDiff;
    return 0;
  });
}

export function previewImport(text: string, existing: SongItem[]) {
  const seen = new Set(existing.map((s) => s.title.trim().toLowerCase()));
  const songs: Pick<SongItem, 'title' | 'artist' | 'lang'>[] = [];
  let skipped = 0;
  for (const token of text.split(/[\n,，、;；]+/)) {
    const [title, artist] = token.trim().split(/\s*[-—–/｜|]\s*/);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    songs.push({ title, artist: artist || undefined, lang: detectLang(title) });
  }
  return { songs, skipped };
}
