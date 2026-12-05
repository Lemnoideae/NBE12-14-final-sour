export const BGM_CACHE_NAME = 'campus-bgm-v1';

export interface BgmCache {
  match(url: string): Promise<ArrayBuffer | null>;
  put(url: string, response: Response): Promise<void>;
  prune(validUrls: ReadonlySet<string>): Promise<void>;
}

/** Cache Storage is optional: private browsing and quota failures must never prevent playback. */
export function createBgmCache(storage?: CacheStorage | null, warn: (...args: unknown[]) => void = console.warn): BgmCache {
  const reported = new Set<string>();
  const report = (error: unknown) => {
    const key = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    if (reported.has(key)) return;
    reported.add(key);
    try { warn('BGM cache unavailable', error); } catch { /* Warnings must not break playback. */ }
  };
  const open = () => (storage === undefined ? (typeof globalThis.caches === 'undefined' ? null : globalThis.caches) : storage)?.open(BGM_CACHE_NAME);
  const normalize = (url: string) => new URL(url, typeof location === 'undefined' ? 'http://localhost' : location.href).href;
  return {
    async match(url) {
      try {
        const cache = await open();
        const response = await cache?.match(url);
        return response ? await response.arrayBuffer() : null;
      } catch (error) { report(error); return null; }
    },
    async put(url, response) {
      try { const cache = await open(); await cache?.put(url, response); }
      catch (error) { report(error); }
    },
    async prune(validUrls) {
      try {
        const cache = await open();
        if (!cache) return;
        const valid = new Set([...validUrls].map(normalize));
        for (const request of await cache.keys()) if (!valid.has(normalize(request.url))) await cache.delete(request);
      } catch (error) { report(error); }
    },
  };
}

export const defaultBgmCache = createBgmCache();
