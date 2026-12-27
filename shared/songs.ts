import type { SongItem } from '../src/types';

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
 * Canonical sort: Chinese (by char length) -> Japanese (by char length) -> English (by word/char length)
 */
export function sortSongsByLength(songs: SongItem[]): SongItem[] {
  const langRank: Record<'zh' | 'ja' | 'en', number> = { zh: 0, ja: 1, en: 2 };
  return [...songs].sort((a, b) => {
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
