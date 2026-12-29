import { useCallback, useEffect, useRef, useState } from 'react';
import { createTimeoutSignal } from '../shared/abort';
import { singerSlug, singerVolume } from '../shared/singerUrl';
import { loadFallback } from './data/profiles';
import type { SingerProfile } from './types';

const POLL_MS = 150_000;
const MIN_CHECK_MS = 20_000;
const FORCE_COOLDOWN_MS = 3_000;
const MAX_BACKOFF_MS = 600_000;

type Catalog = { singer: SingerProfile | null; volume?: number; version: string };

export function useCatalog(slug: string, lockedByHost: boolean) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const triggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const suffix = lockedByHost ? '' : '?slug=' + encodeURIComponent(slug);
    let version = '';
    let loading = false;
    let pendingForce = false;
    let nextCheck = 0;
    let nextForceAt = 0;
    let backoff = 0;
    let allowFallback = true;
    let retryTimer: number | null = null;
    let forceTimer: number | null = null;

    function clearRetryTimer() {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    }

    function clearForceTimer() {
      if (forceTimer !== null) {
        window.clearTimeout(forceTimer);
        forceTimer = null;
      }
    }

    function scheduleForceSync(delayMs: number) {
      clearForceTimer();
      if (controller.signal.aborted) return;
      forceTimer = window.setTimeout(() => {
        forceTimer = null;
        void sync(true);
      }, Math.max(0, delayMs));
    }

    async function read(path: string) {
      const { signal, cleanup } = createTimeoutSignal(10_000, controller.signal);
      try {
        const response = await fetch(path + suffix, {
          cache: 'no-store',
          credentials: 'omit',
          signal,
        });
        // A missing D1 record is authoritative. Static hosts may return HTML instead.
        if (response.status === 404 && response.headers.get('content-type')?.includes('application/json')) {
          return null;
        }
        if (!response.ok) throw new Error();
        return await response.json();
      } finally {
        cleanup();
      }
    }

    async function fetchCatalog() {
      if (version) {
        const current = await read('/api/version');
        if (controller.signal.aborted) return;
        if (!current) return missing();
        if (!current.version) throw new Error();
        if (String(current.version) === version) return;
      }
      const data = await read('/api/catalog');
      if (controller.signal.aborted) return;
      if (!data) return missing();
      if (data.missing === true || (Array.isArray(data.singers) && data.singers.length === 0 && data.version)) {
        return missing();
      }
      const singer: SingerProfile = data.singers?.[0];
      if (
        !data.version || data.singers?.length !== 1 || !singer?.theme?.causticColors ||
        singerSlug(singer.id) !== slug || !Array.isArray(singer.songs)
      ) throw new Error();
      version = String(data.version);
      setCatalog({ singer, volume: data.volume ?? singerVolume(singer.id, 1), version });
    }

    function missing() {
      version = '';
      allowFallback = false;
      clearRetryTimer();
      setCatalog({ singer: null, version: '' });
    }

    async function sync(force = false) {
      if (controller.signal.aborted) return;
      if (!force && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (loading) {
        if (force) pendingForce = true;
        return;
      }
      if (force) {
        if (now < nextForceAt) {
          pendingForce = true;
          scheduleForceSync(nextForceAt - now);
          return;
        }
      } else if (now < nextCheck) {
        return;
      }

      clearForceTimer();
      loading = true;
      pendingForce = false;
      let failed = false;
      try {
        await fetchCatalog();
        backoff = 0;
        clearRetryTimer();
      } catch {
        if (controller.signal.aborted) return;
        failed = true;
        backoff = Math.min(backoff ? backoff * 2 : 30_000, MAX_BACKOFF_MS);
        // Preserve the last online profile across transient refresh failures.
        if (!version && allowFallback) {
          const singer = await loadFallback(slug).catch(() => null);
          if (controller.signal.aborted) return;
          allowFallback = !singer;
          setCatalog({ singer, volume: singer ? singerVolume(singer.id, 1) : undefined, version: '' });
        }
        clearRetryTimer();
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          void sync(false);
        }, backoff);
      } finally {
        const doneAt = Date.now();
        nextCheck = doneAt + (backoff || MIN_CHECK_MS);
        nextForceAt = doneAt + (backoff || FORCE_COOLDOWN_MS);
        loading = false;
      }

      if (pendingForce && !controller.signal.aborted && !failed) {
        pendingForce = false;
        const waitMs = nextForceAt - Date.now();
        if (waitMs <= 0) {
          void sync(true);
        } else {
          scheduleForceSync(waitMs);
        }
      }
    }

    const onPassive = () => sync(false);

    triggerRef.current = () => {
      void sync(true);
    };

    void sync(false);
    const timer = window.setInterval(onPassive, POLL_MS);
    document.addEventListener('visibilitychange', onPassive);
    window.addEventListener('focus', onPassive);
    return () => {
      triggerRef.current = null;
      controller.abort();
      clearRetryTimer();
      clearForceTimer();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onPassive);
      window.removeEventListener('focus', onPassive);
    };
  }, [slug, lockedByHost]);

  const refresh = useCallback(() => {
    triggerRef.current?.();
  }, []);

  return {
    singer: catalog?.singer ?? null,
    volume: catalog?.volume,
    ready: catalog !== null,
    version: catalog?.version ?? '',
    isLive: Boolean(catalog?.version),
    refresh,
  };
}
