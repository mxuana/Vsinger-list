import { useEffect, useRef, useState } from 'react';
import type { PublicStageSnapshot } from '../../../shared/liveStage';

export const STAGE_POLL_MS = 3_000;
export const STAGE_BACKOFF_MS = [6_000, 12_000, 30_000] as const;
export const STAGE_TIMEOUT_MS = 8_000;
export const MISMATCH_RETRY_MS = 10_000;

export type StageReconcileOutcome =
  | { kind: 'accept'; snapshot: PublicStageSnapshot }
  | { kind: 'ignore' }
  | { kind: 'mismatch'; serverVersion: string };

export function isPublicStageSnapshot(value: unknown): value is PublicStageSnapshot {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.version !== 'string') return false;
  if (typeof obj.rev !== 'number' || !Number.isInteger(obj.rev) || obj.rev < 0) return false;
  if (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt)) return false;
  if (!obj.state || typeof obj.state !== 'object') return false;
  const state = obj.state as Record<string, unknown>;
  if (!('m' in state) || !('b' in state)) return false;
  return true;
}

export function reconcileStageSnapshot(
  current: PublicStageSnapshot | null,
  incoming: unknown,
  catalogVersion?: string,
  requireCatalogVersion = false
): StageReconcileOutcome {
  if (!isPublicStageSnapshot(incoming)) {
    return { kind: 'ignore' };
  }
  if (
    incoming.version &&
    ((catalogVersion && incoming.version !== catalogVersion) ||
      (requireCatalogVersion && !catalogVersion))
  ) {
    return { kind: 'mismatch', serverVersion: incoming.version };
  }
  if (current && current.version === incoming.version && incoming.rev < current.rev) {
    return { kind: 'ignore' };
  }
  return { kind: 'accept', snapshot: incoming };
}

export function nextStageDelayMs(failureCount: number): number {
  if (failureCount <= 0) return STAGE_POLL_MS;
  const idx = Math.min(failureCount - 1, STAGE_BACKOFF_MS.length - 1);
  return STAGE_BACKOFF_MS[idx];
}

export function usePublicStage(
  enabled: boolean,
  catalogVersion?: string,
  onCatalogMismatch?: () => void,
  requireCatalogVersion = false
): PublicStageSnapshot | null {
  const [snapshot, setSnapshot] = useState<PublicStageSnapshot | null>(null);
  const currentRef = useRef<PublicStageSnapshot | null>(null);
  const catalogVersionRef = useRef(catalogVersion);
  const requireVersionRef = useRef(requireCatalogVersion);
  const mismatchCallbackRef = useRef(onCatalogMismatch);
  const lastMismatchRef = useRef<{ version: string; at: number } | null>(null);
  const prevCatalogVersionRef = useRef(catalogVersion);
  const triggerPollRef = useRef<(() => void) | null>(null);

  catalogVersionRef.current = catalogVersion;
  requireVersionRef.current = requireCatalogVersion;
  mismatchCallbackRef.current = onCatalogMismatch;

  useEffect(() => {
    if (!enabled) {
      currentRef.current = null;
      lastMismatchRef.current = null;
      setSnapshot(null);
      return;
    }

    let disposed = false;
    let inFlight = false;
    let rerunRequested = false;
    let failureCount = 0;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const clearPollTimer = () => {
      if (pollTimer !== null) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const isHidden = () =>
      typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const scheduleNext = (delayMs: number) => {
      clearPollTimer();
      if (disposed || isHidden()) return;
      pollTimer = setTimeout(() => {
        pollTimer = null;
        void runOnce();
      }, delayMs);
    };

    const runOnce = async () => {
      if (disposed || isHidden()) return;
      if (inFlight) {
        rerunRequested = true;
        return;
      }
      clearPollTimer();
      inFlight = true;
      rerunRequested = false;

      const controller = new AbortController();
      activeController = controller;
      const timeoutId = setTimeout(() => controller.abort(), STAGE_TIMEOUT_MS);

      try {
        const response = await fetch('/api/stage', {
          method: 'GET',
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`stage_http_${response.status}`);
        }
        const data: unknown = await response.json();
        if (disposed || controller.signal.aborted) return;

        failureCount = 0;
        const outcome = reconcileStageSnapshot(
          currentRef.current,
          data,
          catalogVersionRef.current,
          requireVersionRef.current
        );
        if (outcome.kind === 'mismatch') {
          if (currentRef.current !== null) {
            currentRef.current = null;
            setSnapshot(null);
          }
          const now = Date.now();
          const last = lastMismatchRef.current;
          if (!last || last.version !== outcome.serverVersion || now - last.at >= MISMATCH_RETRY_MS) {
            lastMismatchRef.current = { version: outcome.serverVersion, at: now };
            mismatchCallbackRef.current?.();
          }
        } else if (outcome.kind === 'accept') {
          lastMismatchRef.current = null;
          const prev = currentRef.current;
          currentRef.current = outcome.snapshot;
          if (
            !prev ||
            prev.version !== outcome.snapshot.version ||
            prev.rev !== outcome.snapshot.rev ||
            prev.updatedAt !== outcome.snapshot.updatedAt
          ) {
            setSnapshot(outcome.snapshot);
          }
        }
      } catch {
        if (!disposed) {
          failureCount += 1;
        }
      } finally {
        clearTimeout(timeoutId);
        if (activeController === controller) {
          activeController = null;
        }
        inFlight = false;
        if (!disposed) {
          if (rerunRequested && !isHidden()) {
            rerunRequested = false;
            void runOnce();
          } else {
            scheduleNext(nextStageDelayMs(failureCount));
          }
        }
      }
    };

    triggerPollRef.current = () => {
      if (disposed || isHidden()) return;
      if (inFlight) {
        rerunRequested = true;
      } else {
        void runOnce();
      }
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (isHidden()) {
        clearPollTimer();
        return;
      }
      if (!inFlight) {
        void runOnce();
      } else {
        rerunRequested = true;
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    if (!isHidden()) {
      void runOnce();
    }

    return () => {
      disposed = true;
      triggerPollRef.current = null;
      clearPollTimer();
      activeController?.abort();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [enabled]);

  // When catalogVersion refreshes after a mismatch, clear stale mismatch lock and fetch immediately.
  useEffect(() => {
    const prevVersion = prevCatalogVersionRef.current;
    prevCatalogVersionRef.current = catalogVersion;
    if (!enabled || prevVersion === catalogVersion) return;
    lastMismatchRef.current = null;
    if (
      currentRef.current &&
      catalogVersion &&
      currentRef.current.version !== catalogVersion
    ) {
      currentRef.current = null;
      setSnapshot(null);
    }
    triggerPollRef.current?.();
  }, [enabled, catalogVersion]);

  return snapshot;
}
