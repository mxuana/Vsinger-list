import type { SingerProfile, SongPriceTag } from '../src/types';
import { ALL_BADGE_TYPES } from '../shared/badges';
import { PRESET_THEMES } from '../shared/themes';

// Link each wish to its draft song so that removing the song cancels adoption.
export type Adoptions = Record<number, string>;
export type Draft = {
  profile: SingerProfile;
  baseVersion: number;
  pendingAdoptedWishIds: Adoptions;
};
export type SavedDraft = Draft & { savedAt: number; key: string };

const prefix = 'daylight:studio-draft:';
const session = Date.now() + '-' + Math.random().toString(36).slice(2);
export const workingKey = (id: string) => prefix + id + ':' + session;

export function belongsToSinger(key: string, id: string) {
  return key === prefix + id || key.startsWith(prefix + id + ':');
}

function validPrice(tag: SongPriceTag) {
  return tag && ALL_BADGE_TYPES.includes(tag.type) &&
    (tag.label === undefined || typeof tag.label === 'string');
}

export function readDraft(id: string, key: string): SavedDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw || !belongsToSinger(key, id)) return null;
    const { profile, baseVersion, savedAt, pendingAdoptedWishIds = {} } = JSON.parse(raw) as SavedDraft;
    if (!Number.isSafeInteger(baseVersion) || baseVersion < 1 || !Number.isFinite(savedAt) ||
        profile?.id !== id || typeof profile.name !== 'string' ||
        typeof profile.theme?.accent !== 'string' || !Array.isArray(profile.songs)) return null;
    const theme = PRESET_THEMES.find((preset) => preset.theme.accent === profile.theme.accent)?.theme;
    if (!theme) return null;
    for (const field of ['bio', 'uid', 'englishTag', 'avatar', 'subtitle', 'radioLabel', 'spaceUrl',
      'announcement', 'copyPrefix', 'avatarFallbackText', 'wishNote'] as const) {
      if (profile[field] !== undefined && typeof profile[field] !== 'string') return null;
    }
    if ((profile.wishEnabled !== undefined && typeof profile.wishEnabled !== 'boolean') ||
        (profile.hideGiftIconsByDefault !== undefined && typeof profile.hideGiftIconsByDefault !== 'boolean')) return null;
    const ids = new Set<string>();
    for (const song of profile.songs) {
      if (!song || typeof song.id !== 'string' || !song.id || ids.has(song.id) ||
          typeof song.title !== 'string' || !song.title.trim() || typeof song.style !== 'string' || !song.style.trim() ||
          (song.isNew !== undefined && typeof song.isNew !== 'boolean') ||
          (song.isFeatured !== undefined && typeof song.isFeatured !== 'boolean') ||
          !['zh', 'ja', 'en'].includes(song.lang) ||
          (song.artist !== undefined && typeof song.artist !== 'string') ||
          (song.price !== undefined && !validPrice(song.price)) ||
          (song.prices !== undefined && (!Array.isArray(song.prices) || !song.prices.every(validPrice)))) return null;
      ids.add(song.id);
    }
    const dossier = profile.dossier;
    if (dossier !== undefined) {
      if (!dossier || typeof dossier !== 'object' || Array.isArray(dossier)) return null;
      for (const field of ['fanGroup', 'musicAccount', 'lore', 'bonusTitle', 'bonusNote'] as const) {
        if (dossier[field] !== undefined && typeof dossier[field] !== 'string') return null;
      }
      for (const field of ['profileFacts', 'guardPerks', 'bonusItems'] as const) {
        const rows = dossier[field];
        if (rows !== undefined && (!Array.isArray(rows) || !rows.every((row) =>
          row && typeof row === 'object' && Object.values(row).every((v) => typeof v === 'string')))) return null;
      }
    }
    if (!pendingAdoptedWishIds || typeof pendingAdoptedWishIds !== 'object' ||
        Array.isArray(pendingAdoptedWishIds) || Object.entries(pendingAdoptedWishIds).some(
          ([wishId, songId]) => !/^[1-9]\d*$/.test(wishId) || !ids.has(songId))) return null;
    return { key, profile: { ...profile, theme }, baseVersion, savedAt, pendingAdoptedWishIds };
  } catch {
    return null;
  }
}

export function readRecoverable(id: string) {
  try {
    return Object.keys(window.localStorage)
      .filter((key) => belongsToSinger(key, id) && key !== workingKey(id))
      .map((key) => readDraft(id, key))
      .filter((draft): draft is SavedDraft => draft !== null)
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function writeDraft(draft: Draft, key = workingKey(draft.profile.id)) {
  try {
    window.localStorage.setItem(key, JSON.stringify({
      profile: draft.profile, baseVersion: draft.baseVersion,
      pendingAdoptedWishIds: draft.pendingAdoptedWishIds, savedAt: Date.now(),
    }));
    return true;
  } catch {
    return false;
  }
}

export function removeDraft(id: string, saved?: SavedDraft) {
  try {
    if (saved && readDraft(id, saved.key)?.savedAt !== saved.savedAt) return;
    window.localStorage.removeItem(saved?.key ?? workingKey(id));
  } catch {
    // Storage can be disabled independently of the studio session.
  }
}

export function clearDeletedSinger(id: string) {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (belongsToSinger(key, id)) window.localStorage.removeItem(key);
    }
  } catch {
    // Private mode can block access.
  }
}
