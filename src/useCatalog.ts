import { useEffect, useState } from 'react';
import { SINGERS } from './data/singers';
import type { SingerProfile } from './types';

export function useCatalog() {
  const [singers, setSingers] = useState(SINGERS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let version = '',
      loading = false;
    const controller = new AbortController();
    async function read(path: string) {
      const response = await fetch(path, {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      });
      if (!response.ok) throw new Error();
      return response.json();
    }
    async function sync() {
      if (loading || controller.signal.aborted) return;
      loading = true;
      try {
        if (version && (await read('/api/version')).version === version) return;
        const data = await read('/api/catalog');
        if (
          !controller.signal.aborted &&
          data.version &&
          Array.isArray(data.singers) &&
          data.singers.length &&
          data.singers.every((s: SingerProfile) => s?.theme?.causticColors && Array.isArray(s.songs))
        ) {
          version = data.version;
          setSingers(data.singers);
        }
      } catch {
        // Keep the bundled catalog or last successful refresh while offline.
      } finally {
        if (!controller.signal.aborted) setReady(true);
        loading = false;
      }
    }
    const check = () => {
      if (!document.hidden) void sync();
    };
    void sync();
    const timer = window.setInterval(check, 45000);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return { singers, ready };
}
