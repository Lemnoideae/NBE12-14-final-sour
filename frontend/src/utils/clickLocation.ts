import type { ClickCoordinates } from '../api/clicks';

export const LOCATION_MAX_AGE_MS = 30_000;
export const LOCATION_MAX_ACCURACY_METERS = 100;
export type LocationStatus = 'idle' | 'locating' | 'ready' | 'denied' | 'unavailable' | 'timeout' | 'inaccurate' | 'expired' | 'unsupported' | 'insecure';
export interface ClickLocationSnapshot { status: LocationStatus; accuracy: number | null; enabled: boolean; epoch: number; coordinates?: ClickCoordinates }
export interface LocationFix { timestamp: number; coords: ClickCoordinates & { accuracy: number } }
interface LocationReader {
  watchPosition(success: (position: LocationFix) => void, error: (error: { code: number }) => void, options: PositionOptions): number;
  clearWatch(id: number): void;
}
interface LocationOptions {
  geolocation?: () => LocationReader | undefined;
  isSecure?: () => boolean;
  now?: () => number;
  schedule?: (run: () => void, delay: number) => () => void;
}

/** Consent and coordinates live only in memory; watch only while explicitly enabled and active. */
export function createClickLocation(options: LocationOptions = {}) {
  const now = options.now ?? Date.now;
  const geolocation = options.geolocation ?? (() => globalThis.navigator?.geolocation);
  const secure = options.isSecure ?? (() => globalThis.isSecureContext === true);
  const schedule = options.schedule ?? ((run, delay) => { const timer = setTimeout(run, delay); return () => clearTimeout(timer); });
  const listeners = new Set<() => void>();
  let enabled = false, active = false, denied = false, generation = 0, capturedAt = 0, epoch = 0;
  let reader: LocationReader | undefined, watchId: number | undefined;
  let coordinates: ClickCoordinates | undefined;
  let cancelExpiry: (() => void) | undefined;
  let state: ClickLocationSnapshot = { status: 'idle', accuracy: null, enabled: false, epoch: 0 };
  const publish = (status: LocationStatus, accuracy: number | null = null) => {
    state = { status, accuracy, enabled, epoch, ...(coordinates ? { coordinates: { ...coordinates } } : {}) };
    for (const listener of [...listeners]) listener();
  };
  const clearFix = (invalidate = true) => { if (invalidate) epoch++; cancelExpiry?.(); cancelExpiry = undefined; coordinates = undefined; capturedAt = 0; };
  const stop = () => {
    generation++;
    if (watchId !== undefined) reader?.clearWatch(watchId);
    watchId = undefined; reader = undefined; clearFix();
  };
  const fresh = () => now() >= capturedAt && now() - capturedAt < LOCATION_MAX_AGE_MS;
  function start() {
    if (!enabled || !active || denied || reader) return;
    if (!secure()) { publish('insecure'); return; }
    const candidate = geolocation();
    if (!candidate) { publish('unsupported'); return; }
    reader = candidate;
    const version = ++generation;
    publish('locating');
    try {
      const id = candidate.watchPosition((fix) => {
        if (version !== generation) return;
        clearFix(false);
        const { latitude, longitude, accuracy } = fix.coords;
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
          || !Number.isFinite(accuracy) || accuracy < 0 || !Number.isFinite(fix.timestamp)) { clearFix(); publish('unavailable'); return; }
        if (accuracy > LOCATION_MAX_ACCURACY_METERS) { clearFix(); publish('inaccurate'); return; }
        capturedAt = fix.timestamp;
        if (!fresh()) { clearFix(); publish('expired'); return; }
        coordinates = { latitude, longitude };
        cancelExpiry = schedule(() => { if (version === generation) { clearFix(); publish('expired'); } }, LOCATION_MAX_AGE_MS - (now() - capturedAt));
        publish('ready', accuracy);
      }, (error) => {
        if (version !== generation) return;
        clearFix();
        if (error.code === 1) { denied = true; stop(); publish('denied'); }
        else publish(error.code === 3 ? 'timeout' : 'unavailable');
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
      if (version !== generation) candidate.clearWatch(id);
      else watchId = id;
    } catch { if (version === generation) { stop(); publish('unavailable'); } }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      if (!value) { denied = false; stop(); publish('idle'); }
      else { publish('idle'); start(); }
    },
    setActive(value: boolean) {
      if (active === value) return;
      active = value;
      if (!value) { stop(); publish(denied ? 'denied' : 'idle'); }
      else start();
    },
    clear() { enabled = false; active = false; denied = false; stop(); publish('idle'); },
    getCoordinates(): ClickCoordinates | undefined {
      if (!coordinates) return undefined;
      if (!fresh()) { clearFix(); publish('expired'); return undefined; }
      return { ...coordinates };
    },
  };
}
export type ClickLocation = ReturnType<typeof createClickLocation>;
