import { useCallback, useEffect, useState } from 'react';
import { SINGERS as DEFAULT_SINGERS } from '../data/singers';
import { SingerProfile, SingerTheme, SongItem } from '../types';

const STORAGE_KEY = 'daylight_record_singers_v2';

export const PRESET_THEMES: Array<{ id: string; name: string; theme: SingerTheme }> = [
  {
    id: 'glacier-pearl',
    name: '日光珠光蓝',
    theme: DEFAULT_SINGERS[0].theme,
  },
  {
    id: 'overcast-rain',
    name: '梅雨忧郁蓝',
    theme: DEFAULT_SINGERS[1].theme,
  },
  {
    id: 'sakura-mist',
    name: '晨曦樱雾粉',
    theme: {
      bgPage: '#FDF9FA',
      accent: '#D46A8E',
      accentSoft: 'rgba(212, 106, 142, 0.085)',
      artistTint: '#9C828E',
      causticColors: ['#FFD8E6', '#F2DCFF', '#FFE6D4'],
      noticeGradient: 'linear-gradient(105deg, #FFF2F6 0%, #FFF4F8 55%, #F8F0FF 100%)',
      noticeBorder: 'rgba(235, 178, 198, 0.48)',
      discTint: 'radial-gradient(circle, rgba(255,216,230,0.8) 0%, rgba(242,220,255,0.45) 60%, transparent 100%)',
      seasonLabel: '晨曦樱雾 · Sakura Mist',
    },
  },
  {
    id: 'celadon-mint',
    name: '青瓷薄荷绿',
    theme: {
      bgPage: '#F8FBF9',
      accent: '#2D8A73',
      accentSoft: 'rgba(45, 138, 115, 0.085)',
      artistTint: '#7A918B',
      causticColors: ['#C8F0E2', '#D8ECFF', '#FFF1D4'],
      noticeGradient: 'linear-gradient(105deg, #EFFAF5 0%, #F2F9FF 55%, #FBF8EC 100%)',
      noticeBorder: 'rgba(154, 214, 194, 0.48)',
      discTint: 'radial-gradient(circle, rgba(200,240,226,0.8) 0%, rgba(216,236,255,0.45) 60%, transparent 100%)',
      seasonLabel: '青瓷薄荷 · Celadon Mint',
    },
  },
];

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
  const cleaned = title
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[。，、,.\s～~!?！？]/g, '');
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

function loadInitialSingers(): SingerProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SINGERS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Remove legacy placeholder demo slot if present, and auto-merge newly added official singers (like koi)
      const cleaned = parsed.filter((s: SingerProfile) => s.id !== 'yayoi-demo');
      const existingIds = new Set(cleaned.map((s: SingerProfile) => s.id));
      for (const def of DEFAULT_SINGERS) {
        if (!existingIds.has(def.id)) {
          cleaned.push(def);
        }
      }
      return cleaned.length > 0 ? cleaned : DEFAULT_SINGERS;
    }
  } catch {
    // ignore corrupted localStorage
  }
  return DEFAULT_SINGERS;
}

export function useSingersStore() {
  const [singers, setSingers] = useState<SingerProfile[]>(loadInitialSingers);
  const [lastDeleted, setLastDeleted] = useState<{ singerId: string; song: SongItem } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(singers));
    } catch {
      // ignore storage quota errors
    }
  }, [singers]);

  const addSong = useCallback((singerId: string, songData: Omit<SongItem, 'id'>) => {
    setSingers((prev) =>
      prev.map((s) => {
        if (s.id !== singerId) return s;
        const newSong: SongItem = {
          ...songData,
          id: `${singerId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        };
        return {
          ...s,
          songs: sortSongsByLength([...s.songs, newSong]),
        };
      })
    );
  }, []);

  const updateSong = useCallback((singerId: string, updated: SongItem) => {
    setSingers((prev) =>
      prev.map((s) => {
        if (s.id !== singerId) return s;
        return {
          ...s,
          songs: sortSongsByLength(s.songs.map((item) => (item.id === updated.id ? updated : item))),
        };
      })
    );
  }, []);

  const deleteSong = useCallback((singerId: string, songId: string) => {
    setSingers((prev) =>
      prev.map((s) => {
        if (s.id !== singerId) return s;
        const target = s.songs.find((x) => x.id === songId);
        if (target) setLastDeleted({ singerId, song: target });
        return {
          ...s,
          songs: s.songs.filter((x) => x.id !== songId),
        };
      })
    );
  }, []);

  const batchUpdateSongs = useCallback(
    (
      singerId: string,
      songIds: Set<string>,
      patch: {
        price?: SongItem['price'] | null; // null means clear price (set to free)
        style?: string;
        isNew?: boolean;
      }
    ) => {
      setSingers((prev) =>
        prev.map((s) => {
          if (s.id !== singerId) return s;
          return {
            ...s,
            songs: s.songs.map((item) => {
              if (!songIds.has(item.id)) return item;
              const next = { ...item };
              if (patch.price === null) delete next.price;
              else if (patch.price !== undefined) next.price = patch.price;
              if (patch.style !== undefined) next.style = patch.style;
              if (patch.isNew !== undefined) next.isNew = patch.isNew || undefined;
              return next;
            }),
          };
        })
      );
    },
    []
  );

  const batchDeleteSongs = useCallback((singerId: string, songIds: Set<string>) => {
    setSingers((prev) =>
      prev.map((s) => {
        if (s.id !== singerId) return s;
        return {
          ...s,
          songs: s.songs.filter((x) => !songIds.has(x.id)),
        };
      })
    );
  }, []);

  const undoDelete = useCallback(() => {
    if (!lastDeleted) return false;
    const { singerId, song } = lastDeleted;
    setSingers((prev) =>
      prev.map((s) => {
        if (s.id !== singerId) return s;
        if (s.songs.some((x) => x.id === song.id)) return s;
        return {
          ...s,
          songs: sortSongsByLength([...s.songs, song]),
        };
      })
    );
    setLastDeleted(null);
    return true;
  }, [lastDeleted]);

  const batchImportSongs = useCallback(
    (
      singerId: string,
      rawText: string,
      defaultStyle: string,
      markAsNew: boolean
    ): { added: number; skipped: number } => {
      const tokens = rawText
        .split(/[\n,，、;；]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      let added = 0;
      let skipped = 0;

      setSingers((prev) =>
        prev.map((s) => {
          if (s.id !== singerId) return s;
          const existingTitles = new Set(s.songs.map((x) => x.title.toLowerCase()));
          const toAdd: SongItem[] = [];

          for (const token of tokens) {
            // Support "歌名 - 歌手" or "歌名 / 歌手" syntax
            const parts = token.split(/\s*[-—–/｜|]\s*/);
            const title = parts[0].trim();
            const artist = parts[1]?.trim() || undefined;
            if (!title) continue;

            if (existingTitles.has(title.toLowerCase())) {
              skipped++;
              continue;
            }
            existingTitles.add(title.toLowerCase());
            added++;
            toAdd.push({
              id: `${singerId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${added}`,
              title,
              artist,
              lang: detectLang(title),
              style: defaultStyle || '温柔抒情',
              isNew: markAsNew || undefined,
            });
          }

          return {
            ...s,
            songs: sortSongsByLength([...s.songs, ...toAdd]),
          };
        })
      );

      return { added, skipped };
    },
    []
  );

  const updateSingerProfile = useCallback(
    (singerId: string, patch: Partial<Omit<SingerProfile, 'id' | 'songs'>>) => {
      setSingers((prev) =>
        prev.map((s) => (s.id === singerId ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const createSinger = useCallback((profile: Omit<SingerProfile, 'songs'>, initialSongs: SongItem[] = []) => {
    const newProfile: SingerProfile = {
      ...profile,
      songs: sortSongsByLength(initialSongs),
    };
    setSingers((prev) => [...prev, newProfile]);
    return newProfile.id;
  }, []);

  const deleteSinger = useCallback((singerId: string) => {
    setSingers((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((s) => s.id !== singerId);
    });
  }, []);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(singers, null, 2);
  }, [singers]);

  const importBackupJson = useCallback((jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id && parsed[0].songs) {
        setSingers(parsed);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }, []);

  const resetToDefault = useCallback(() => {
    setSingers(DEFAULT_SINGERS);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  return {
    singers,
    lastDeleted,
    addSong,
    updateSong,
    deleteSong,
    batchUpdateSongs,
    batchDeleteSongs,
    undoDelete,
    batchImportSongs,
    updateSingerProfile,
    createSinger,
    deleteSinger,
    exportBackupJson,
    importBackupJson,
    resetToDefault,
  };
}
