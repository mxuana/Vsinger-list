export function createTimeoutSignal(timeoutMs: number, external?: AbortSignal) {
  const controller = new AbortController();
  const timer = setTimeout(abort, timeoutMs);
  function cleanup() {
    clearTimeout(timer);
    external?.removeEventListener('abort', abort);
  }
  function abort() {
    cleanup();
    controller.abort();
  }
  if (external?.aborted) abort();
  else external?.addEventListener('abort', abort, { once: true });
  return { signal: controller.signal, cleanup };
}

export function throwIfSignalAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

// Optional samples select the appropriate unicode-range subsets of web fonts.
export async function safeLoadFonts(specs: string[], samples: string[] = []): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  await Promise.allSettled(specs.map(async (spec, i) => document.fonts.load(spec, samples[i])));
}
