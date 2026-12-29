import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike extends EventTarget {
  released: boolean;
  release(): Promise<void>;
}

interface WakeLockNav {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

export interface WakeLockController {
  supported: boolean;
  active: boolean;
  message: string;
  acquire: () => Promise<boolean>;
  release: () => Promise<void>;
}

export function useWakeLock(): WakeLockController {
  const supported =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as unknown as WakeLockNav).wakeLock?.request);

  const [active, setActive] = useState(false);
  const [message, setMessage] = useState('');
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const requesting = useRef(false);
  const desiredRef = useRef(false);

  const acquire = useCallback(async () => {
    desiredRef.current = true;
    if (!supported) {
      setActive(false);
      setMessage('当前浏览器不支持防熄屏，建议手动调长系统息屏时间');
      return false;
    }
    if (requesting.current) return false;
    requesting.current = true;
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setActive(true);
        return true;
      }
      const nav = navigator as unknown as WakeLockNav;
      const sentinel = await nav.wakeLock!.request('screen');
      if (!desiredRef.current) {
        await sentinel.release();
        return false;
      }
      sentinelRef.current = sentinel;
      setActive(true);
      setMessage('');
      const onRelease = () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setActive(false);
        }
      };
      sentinel.addEventListener('release', onRelease, { once: true });
      return true;
    } catch {
      if (!desiredRef.current) return false;
      setActive(false);
      setMessage('未能启用防熄屏（可能处于省电模式或后台），提词功能不受影响');
      return false;
    } finally {
      requesting.current = false;
    }
  }, [supported]);

  const release = useCallback(async () => {
    desiredRef.current = false;
    const current = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore already released sentinel errors.
      }
    }
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && desiredRef.current) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void release();
    };
  }, [acquire, release]);

  return { supported, active, message, acquire, release };
}
