import type { CampusSnapshot, CampusSnapshotPart } from '../api/campus';

const TICK_MS = 1000;
const DETAIL_MS = 5000;
/** Carry detail on an activity request; if activity stays fresh, fetch detail alone after 6s. */
const DETAIL_FALLBACK_MS = DETAIL_MS + TICK_MS;
/** Interval callbacks can arrive a few milliseconds before the wall-clock boundary. */
const TICK_JITTER_MS = 5;
const MAX_BACKOFF_MS = 10_000;

interface CampusPollerOptions {
  now: () => number;
  isHidden: () => boolean;
  isFresh: () => boolean;
  interval: (callback: () => void, ms: number) => () => void;
  request: (parts: readonly CampusSnapshotPart[], signal: AbortSignal) => Promise<CampusSnapshot>;
  receive: (snapshot: CampusSnapshot, parts: readonly CampusSnapshotPart[], receivedAt: number) => void;
}

/** One owner per signed-in campus; callers stop it when the last view disappears. */
export function createCampusPoller(options: CampusPollerOptions) {
  let running = false;
  let first = true;
  let detailAt = -Infinity;
  let failures = 0;
  let nextAttempt = 0;
  let inflight: AbortController | null = null;
  let cancelInterval: (() => void) | undefined;

  async function tick() {
    const now = options.now();
    if (!running || options.isHidden() || inflight || now < nextAttempt) return;
    const parts: CampusSnapshotPart[] = first ? ['activity', 'detail', 'effect'] : [];
    if (!first) {
      const activityNeeded = !options.isFresh();
      const elapsed = now - detailAt;
      if (activityNeeded) parts.push('activity');
      if (elapsed >= (activityNeeded ? DETAIL_MS : DETAIL_FALLBACK_MS) - TICK_JITTER_MS) parts.push('detail');
    }
    if (!parts.length) return;
    const controller = new AbortController();
    inflight = controller;
    try {
      const result = await options.request(parts, controller.signal);
      if (!running || controller.signal.aborted) return;
      const receivedAt = options.now();
      failures = 0;
      nextAttempt = 0;
      first = false;
      if (parts.includes('detail') && !result.failed.includes('detail') && result.detail !== null) detailAt = now;
      options.receive(result, parts, receivedAt);
    } catch {
      if (!running || controller.signal.aborted) return;
      failures++;
      nextAttempt = options.now() + Math.min(TICK_MS * 2 ** failures, MAX_BACKOFF_MS);
    } finally {
      if (inflight === controller) inflight = null;
    }
  }
  return {
    start() {
      if (running) return;
      running = true;
      cancelInterval = options.interval(() => { void tick(); }, TICK_MS);
      void tick();
    },
    stop() {
      running = false;
      cancelInterval?.();
      inflight?.abort();
    },
  };
}
