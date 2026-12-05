import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_GAUGE_CPS = 12;
export const CPS_WINDOW_MS = 1000;

const TICK_INTERVAL_MS = 50;
const RISE_TAU_MS = 140;
const FALL_TAU_MS = 220;
const IDLE_THRESHOLD = 0.05;

type Rgb = readonly [number, number, number];

const COLOR_LOW: Rgb = [34, 197, 94]; // #22c55e
const COLOR_MID: Rgb = [250, 204, 21]; // #facc15
const COLOR_HIGH: Rgb = [239, 68, 68]; // #ef4444

export interface GaugeState {
  cps: number;
  fillRatio: number;
  color: string;
  label: string;
  active: boolean;
}

function mixChannel(from: number, to: number, t: number): number {
  return Math.round(from + (to - from) * t);
}

function toHexChannel(value: number): string {
  return Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0');
}

function lerpRgb(from: Rgb, to: Rgb, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const r = toHexChannel(mixChannel(from[0], to[0], clamped));
  const g = toHexChannel(mixChannel(from[1], to[1], clamped));
  const b = toHexChannel(mixChannel(from[2], to[2], clamped));
  return `#${r}${g}${b}`;
}

/** Linearly interpolates green -> yellow -> red across [0, 1]. */
export function interpolateGaugeColor(fillRatio: number): string {
  const ratio = Number.isFinite(fillRatio) ? Math.max(0, Math.min(1, fillRatio)) : 0;
  if (ratio <= 0.5) return lerpRgb(COLOR_LOW, COLOR_MID, ratio * 2);
  return lerpRgb(COLOR_MID, COLOR_HIGH, (ratio - 0.5) * 2);
}

/** Derives normalized fill ratio, color, and label for the 12 CPS gauge. */
export function computeGaugeState(displayCps: number, maxCps = MAX_GAUGE_CPS): GaugeState {
  const safeMax = Number.isFinite(maxCps) && maxCps > 0 ? maxCps : MAX_GAUGE_CPS;
  const safeCps = Number.isFinite(displayCps) && displayCps > 0 ? displayCps : 0;
  const fillRatio = Math.max(0, Math.min(1, safeCps / safeMax));
  const rounded = Math.round(safeCps);
  const label = rounded > safeMax ? `${safeMax}+` : `${rounded}`;
  return {
    cps: safeCps,
    fillRatio,
    color: interpolateGaugeColor(fillRatio),
    label,
    active: safeCps >= IDLE_THRESHOLD,
  };
}

function pruneExpiredTimestamps(timestamps: number[], now: number): void {
  const cutoff = now - CPS_WINDOW_MS;
  while (timestamps.length > 0 && timestamps[0] <= cutoff) {
    timestamps.shift();
  }
}

/** Measures 1s sliding-window CPS with smooth EMA smoothing and auto-stopping idle timer. */
export function useClickRateGauge(maxCps = MAX_GAUGE_CPS) {
  const [displayCps, setDisplayCps] = useState(0);
  const timestampsRef = useRef<number[]>([]);
  const displayCpsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickRef = useRef(0);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const step = useCallback((now: number, forceElapsedMs?: number) => {
    const timestamps = timestampsRef.current;
    pruneExpiredTimestamps(timestamps, now);
    const rawCps = timestamps.length;
    const prev = displayCpsRef.current;
    const elapsed = forceElapsedMs ?? Math.max(1, now - lastTickRef.current);
    lastTickRef.current = now;

    const tau = rawCps >= prev ? RISE_TAU_MS : FALL_TAU_MS;
    const alpha = 1 - Math.exp(-elapsed / tau);
    let next = prev + (rawCps - prev) * alpha;

    if (timestamps.length === 0 && next < IDLE_THRESHOLD) {
      next = 0;
      displayCpsRef.current = 0;
      setDisplayCps(0);
      stopTimer();
      return;
    }

    displayCpsRef.current = next;
    setDisplayCps(next);
  }, [stopTimer]);

  const recordClick = useCallback(() => {
    const now = Date.now();
    timestampsRef.current.push(now);
    if (timerRef.current === null) {
      lastTickRef.current = now;
      step(now, TICK_INTERVAL_MS);
      timerRef.current = setInterval(() => step(Date.now()), TICK_INTERVAL_MS);
      return;
    }
    step(now, Math.max(TICK_INTERVAL_MS, now - lastTickRef.current));
  }, [step]);

  useEffect(() => stopTimer, [stopTimer]);

  return {
    ...computeGaugeState(displayCps, maxCps),
    displayCps,
    recordClick,
  };
}
