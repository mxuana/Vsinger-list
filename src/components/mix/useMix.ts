import { useCallback, useMemo, useRef, useState } from 'react';
import { MIX_MAX_NOTE_CHARS, MIX_MAX_SONGS, truncateUnicode } from '../../../shared/mixLink';
import type { SongItem } from '../../types';

export interface MixEntry {
  id: string;
  requested: boolean;
}

export interface MixState {
  entries: MixEntry[];
  note: string;
}

const VALID_ID_RE = /^[\w-]{1,100}$/;

function storageKey(singerId: string): string {
  return `daylight:mix:v1:${singerId}`;
}

export function normalizeMixState(raw: unknown): MixState {
  if (!raw || typeof raw !== 'object') return { entries: [], note: '' };
  const obj = raw as { entries?: unknown; note?: unknown };
  const entries: MixEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(obj.entries)) {
    for (const item of obj.entries) {
      if (!item || typeof item !== 'object') continue;
      const id = (item as { id?: unknown }).id;
      if (typeof id !== 'string' || !VALID_ID_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      entries.push({ id, requested: Boolean((item as { requested?: unknown }).requested) });
      if (entries.length >= MIX_MAX_SONGS) break;
    }
  }
  const note = typeof obj.note === 'string' ? truncateUnicode(obj.note, MIX_MAX_NOTE_CHARS) : '';
  return { entries, note };
}

export function readMixState(singerId: string): MixState {
  if (!singerId) return { entries: [], note: '' };
  try {
    const raw = window.localStorage.getItem(storageKey(singerId));
    if (!raw) return { entries: [], note: '' };
    return normalizeMixState(JSON.parse(raw));
  } catch {
    return { entries: [], note: '' };
  }
}

export function writeMixState(singerId: string, state: MixState): boolean {
  if (!singerId) return false;
  try {
    if (state.entries.length === 0 && !state.note) {
      window.localStorage.removeItem(storageKey(singerId));
    } else {
      window.localStorage.setItem(storageKey(singerId), JSON.stringify(state));
    }
    return true;
  } catch {
    return false;
  }
}

export function toggleMixEntry(
  prev: MixState,
  songId: string
): { next: MixState; action: 'added' | 'removed' | 'full' } {
  const exists = prev.entries.some((e) => e.id === songId);
  if (exists) {
    return {
      next: { ...prev, entries: prev.entries.filter((e) => e.id !== songId) },
      action: 'removed',
    };
  }
  if (prev.entries.length >= MIX_MAX_SONGS) {
    return { next: prev, action: 'full' };
  }
  return {
    next: { ...prev, entries: [...prev.entries, { id: songId, requested: false }] },
    action: 'added',
  };
}

export function addManyMixEntries(
  prev: MixState,
  songIds: readonly string[],
  adoptNote?: string
): { next: MixState; added: number; skippedExisting: number; overflow: number } {
  const seen = new Set(prev.entries.map((e) => e.id));
  const nextEntries = [...prev.entries];
  let added = 0;
  let skippedExisting = 0;
  let overflow = 0;

  for (const id of songIds) {
    if (!VALID_ID_RE.test(id)) continue;
    if (seen.has(id)) {
      skippedExisting++;
      continue;
    }
    if (nextEntries.length >= MIX_MAX_SONGS) {
      overflow++;
      continue;
    }
    seen.add(id);
    nextEntries.push({ id, requested: false });
    added++;
  }

  const nextNote =
    !prev.note && adoptNote?.trim()
      ? truncateUnicode(adoptNote, MIX_MAX_NOTE_CHARS)
      : prev.note;

  return {
    next: { entries: nextEntries, note: nextNote },
    added,
    skippedExisting,
    overflow,
  };
}

export function moveMixEntry(prev: MixState, index: number, delta: -1 | 1): MixState {
  const target = index + delta;
  if (index < 0 || target < 0 || index >= prev.entries.length || target >= prev.entries.length) {
    return prev;
  }
  const nextEntries = [...prev.entries];
  const tmp = nextEntries[index];
  nextEntries[index] = nextEntries[target];
  nextEntries[target] = tmp;
  return { ...prev, entries: nextEntries };
}

export function toggleMixRequested(prev: MixState, songId: string): MixState {
  return {
    ...prev,
    entries: prev.entries.map((e) => (e.id === songId ? { ...e, requested: !e.requested } : e)),
  };
}

export function useMix(singerId: string, songs: readonly SongItem[]) {
  const [loadedId, setLoadedId] = useState(singerId);
  const [state, setState] = useState<MixState>(() => readMixState(singerId));
  const stateRef = useRef<MixState>(state);

  if (loadedId !== singerId) {
    const next = readMixState(singerId);
    setLoadedId(singerId);
    setState(next);
    stateRef.current = next;
  } else {
    stateRef.current = state;
  }

  const songById = useMemo(() => {
    const map = new Map<string, SongItem>();
    for (const s of songs) map.set(s.id, s);
    return map;
  }, [songs]);

  const commit = useCallback(
    (updater: (prev: MixState) => MixState) => {
      const prev = stateRef.current;
      const next = updater(prev);
      if (next !== prev) {
        stateRef.current = next;
        setState(next);
        writeMixState(singerId, next);
      }
    },
    [singerId]
  );

  const toggle = useCallback(
    (songId: string): 'added' | 'removed' | 'full' => {
      const prev = stateRef.current;
      const res = toggleMixEntry(prev, songId);
      if (res.next !== prev) {
        stateRef.current = res.next;
        setState(res.next);
        writeMixState(singerId, res.next);
      }
      return res.action;
    },
    [singerId]
  );

  const addMany = useCallback(
    (songIds: readonly string[], adoptNote?: string) => {
      const prev = stateRef.current;
      const res = addManyMixEntries(prev, songIds, adoptNote);
      if (res.next !== prev) {
        stateRef.current = res.next;
        setState(res.next);
        writeMixState(singerId, res.next);
      }
      return {
        added: res.added,
        skippedExisting: res.skippedExisting,
        overflow: res.overflow,
      };
    },
    [singerId]
  );

  const remove = useCallback(
    (songId: string) => {
      commit((prev) => ({ ...prev, entries: prev.entries.filter((e) => e.id !== songId) }));
    },
    [commit]
  );

  const move = useCallback(
    (index: number, delta: -1 | 1) => {
      commit((prev) => moveMixEntry(prev, index, delta));
    },
    [commit]
  );

  const toggleRequested = useCallback(
    (songId: string) => {
      commit((prev) => toggleMixRequested(prev, songId));
    },
    [commit]
  );

  const setNote = useCallback(
    (note: string) => {
      const cleaned = truncateUnicode(note, MIX_MAX_NOTE_CHARS);
      commit((prev) => (prev.note === cleaned ? prev : { ...prev, note: cleaned }));
    },
    [commit]
  );

  const clear = useCallback(() => {
    commit(() => ({ entries: [], note: '' }));
  }, [commit]);

  const resolvedEntries = useMemo(() => {
    const list: Array<{ entry: MixEntry; song: SongItem; index: number }> = [];
    state.entries.forEach((entry, index) => {
      const song = songById.get(entry.id);
      if (song) list.push({ entry, song, index });
    });
    return list;
  }, [state.entries, songById]);

  const idSet = useMemo(() => new Set(state.entries.map((e) => e.id)), [state.entries]);
  const requestedCount = useMemo(
    () => resolvedEntries.filter((r) => r.entry.requested).length,
    [resolvedEntries]
  );

  return {
    entries: state.entries,
    resolvedEntries,
    note: state.note,
    idSet,
    count: resolvedEntries.length,
    requestedCount,
    toggle,
    addMany,
    remove,
    move,
    toggleRequested,
    setNote,
    clear,
  };
}
