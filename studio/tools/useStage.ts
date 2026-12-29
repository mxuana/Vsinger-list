import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveStage, StageSnapshot } from '../../shared/liveStage';

export type StageSyncStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'conflict' | 'error';

export interface UseStageOptions {
  singerId: string;
  version: string;
  canSync: boolean;
  getCsrf: () => string;
  onCatalogVersionChange?: (version: string) => Promise<void> | void;
}

export interface StageController {
  snapshot: StageSnapshot;
  status: StageSyncStatus;
  error: string;
  canSync: boolean;
  reload: () => Promise<void>;
  commit: (updater: (prev: LiveStage) => LiveStage) => void;
  retry: () => void;
}

function emptySnapshot(version: string): StageSnapshot {
  return {
    version,
    rev: 0,
    updatedAt: 0,
    state: { m: null, b: null },
  };
}

export function useStage({ singerId, version, canSync, getCsrf, onCatalogVersionChange }: UseStageOptions): StageController {
  const [snapshot, setSnapshot] = useState<StageSnapshot>(() => emptySnapshot(version));
  const [status, setStatus] = useState<StageSyncStatus>(canSync ? 'loading' : 'idle');
  const [error, setError] = useState('');

  const snapshotRef = useRef(snapshot);
  const catalogChange = useRef(onCatalogVersionChange);
  catalogChange.current = onCatalogVersionChange;
  const blocked = useRef(canSync);

  const versionRef = useRef(version);
  versionRef.current = version;

  const inFlightRef = useRef(false);
  const pendingStateRef = useRef<LiveStage | null>(null);
  const lastFailedStateRef = useRef<LiveStage | null>(null);
  const mountedRef = useRef(true);
  const epochRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const myEpoch = ++epochRef.current;
    blocked.current = canSync;
    inFlightRef.current = false;
    pendingStateRef.current = null;
    lastFailedStateRef.current = null;
    if (!canSync) {
      snapshotRef.current = emptySnapshot(versionRef.current);
      setSnapshot(snapshotRef.current);
      setStatus('idle');
      setError('');
      return;
    }
    setStatus('loading');
    setError('');
    try {
      const res = await fetch('/api/studio/stage', {
        method: 'GET',
        cache: 'no-store',
      });
      const data = (await res.json()) as StageSnapshot & { error?: string };
      if (!mountedRef.current || myEpoch !== epochRef.current) return;
      if (!res.ok) {
        setStatus('error');
        setError(data.error || '读取实时舞台失败');
        return;
      }
      if (data.version !== versionRef.current) {
        await catalogChange.current?.(data.version);
        if (!mountedRef.current || myEpoch !== epochRef.current) return;
        if (data.version !== versionRef.current) {
          setStatus('conflict');
          setError('曲库版本已变更，请重新载入最新进度');
          return;
        }
      }
      blocked.current = false;
      snapshotRef.current = data;
      setSnapshot(data);
      setStatus('saved');
    } catch {
      if (!mountedRef.current || myEpoch !== epochRef.current) return;
      setStatus('error');
      setError('网络异常，暂时无法连接实时舞台');
    }
  }, [canSync]);

  useEffect(() => {
    void reload();
  }, [singerId, version, reload]);

  const flush = useCallback(async () => {
    if (!canSync || inFlightRef.current) return;
    const nextState = pendingStateRef.current;
    if (!nextState) return;

    const myEpoch = epochRef.current;
    pendingStateRef.current = null;
    inFlightRef.current = true;
    setStatus('saving');
    setError('');

    try {
      const res = await fetch('/api/studio/stage', {
        method: 'PUT',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrf(),
        },
        body: JSON.stringify({
          expectedRev: snapshotRef.current.rev,
          version: versionRef.current,
          state: nextState,
        }),
      });
      const data = (res.ok ? await res.json() : await res.json().catch(() => ({}))) as StageSnapshot & { error?: string };
      if (!mountedRef.current || myEpoch !== epochRef.current) return;

      if (res.status === 409) {
        blocked.current = true;
        pendingStateRef.current = null;
        lastFailedStateRef.current = null;
        setStatus('conflict');
        setError(data.error || '舞台已在其他设备或随曲库更新，请刷新最新进度');
        return;
      }
      if (!res.ok) {
        blocked.current = res.status >= 400 && res.status < 500 && res.status !== 429;
        lastFailedStateRef.current = blocked.current ? null : pendingStateRef.current ?? nextState;
        pendingStateRef.current = null;
        setStatus('error');
        setError(data.error || '舞台同步失败，请稍后重试');
        return;
      }

      lastFailedStateRef.current = null;
      const merged: StageSnapshot = pendingStateRef.current
        ? { ...data, state: pendingStateRef.current }
        : data;
      snapshotRef.current = merged;
      setSnapshot(merged);
      if (!pendingStateRef.current) {
        setStatus('saved');
      }
    } catch {
      if (!mountedRef.current || myEpoch !== epochRef.current) return;
      lastFailedStateRef.current = pendingStateRef.current ?? nextState;
      pendingStateRef.current = null;
      setStatus('error');
      setError('网络连接中断，点击重试以重新同步');
    } finally {
      if (myEpoch !== epochRef.current) return;
      inFlightRef.current = false;
      if (mountedRef.current && pendingStateRef.current) {
        void flush();
      }
    }
  }, [canSync, getCsrf]);

  const commit = useCallback(
    (updater: (prev: LiveStage) => LiveStage) => {
      const current = snapshotRef.current;
      if (canSync && (blocked.current || current.version !== versionRef.current)) return;
      // Queued edits share the epoch of the outstanding PUT, including its rev.
      if (!inFlightRef.current) ++epochRef.current;
      const nextState = updater(current.state);
      const optimistic: StageSnapshot = {
        ...current,
        version: versionRef.current,
        state: nextState,
      };
      snapshotRef.current = optimistic;
      setSnapshot(optimistic);

      if (!canSync) {
        setStatus('idle');
        setError('');
        return;
      }

      pendingStateRef.current = nextState;
      void flush();
    },
    [canSync, flush]
  );

  const retry = useCallback(() => {
    if (!canSync) return;
    if (blocked.current) {
      void reload();
      return;
    }
    const target = lastFailedStateRef.current;
    if (!target) return;
    pendingStateRef.current = target;
    void flush();
  }, [canSync, flush, reload]);

  return {
    snapshot,
    status: snapshot.version !== version && status === 'saved' ? 'loading' : status,
    error,
    canSync,
    reload,
    commit,
    retry,
  };
}
