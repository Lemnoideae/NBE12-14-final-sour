import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import type { MapRegion } from '../data/schoolMapLayout';
import { mapRegionMotion } from '../utils/mapRegionMotion';

/** Keep the scene between the widest and tallest tested map aspects. Its parent is a query container. */
const MAP_AREA_HEIGHT = 'flex-1 min-h-[calc(100cqw*466/382)] max-h-[calc(100cqw*466/336)]';

/** Two taps this close in time and place count as a double tap; browsers do not all send dblclick for touch. */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_PX = 24;

const onControl = (target: EventTarget | null) => {
  const element = target as Element | null;
  return typeof element?.closest === 'function' && element.closest('button, a, [role="button"]') !== null;
};

/**
 * `onEmptyDoubleActivate` runs on a double click (mouse) or double tap (touch, pen) on a spot that is not a control, so a
 * marker, bubble or card keeps its own handling. The caller decides whether it applies to the current region.
 */
export function MapSceneViewport({ region, animated, onEmptyDoubleActivate, children, fit }: {
  region: MapRegion; animated: boolean; onEmptyDoubleActivate?: () => void; children: ReactNode; fit?: 'panel';
}) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const lastRegion = useRef(region);
  const pointerType = useRef('mouse');
  const lastTap = useRef<{ time: number; x: number; y: number } | undefined>(undefined);

  const tap = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' || onControl(event.target)) { lastTap.current = undefined; return; }
    const now = performance.now();
    const previous = lastTap.current;
    if (previous && now - previous.time <= DOUBLE_TAP_MS && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= DOUBLE_TAP_PX) {
      lastTap.current = undefined;
      onEmptyDoubleActivate?.();
      return;
    }
    lastTap.current = { time: now, x: event.clientX, y: event.clientY };
  };

  useLayoutEffect(() => {
    const previous = lastRegion.current;
    lastRegion.current = region;
    const scene = sceneRef.current;
    if (!animated || !scene?.animate || !window.matchMedia) return;
    const motion = mapRegionMotion(previous, region);
    if (!motion) return;
    const preference = window.matchMedia('(prefers-reduced-motion: no-preference)');
    if (!preference.matches) return;

    // Animate only the live scene; controls and the list take the new region immediately.
    const animation = scene.animate([
      { translate: `${motion.x}% ${motion.y}%`, scale: motion.scale, opacity: .82 },
      { translate: '0% 0%', scale: 1, opacity: 1 },
    ], { id: 'map-region-motion', duration: 300, easing: 'cubic-bezier(.2,.65,.3,1)' });
    const stopOnPreferenceChange = () => { if (!preference.matches) animation.cancel(); };
    preference.addEventListener('change', stopOnPreferenceChange);
    return () => {
      animation.cancel();
      preference.removeEventListener('change', stopOnPreferenceChange);
    };
  }, [animated, region]);

  // touch-action keeps a double tap from zooming the page; pinch zoom still works.
  const area = <div className={`${fit === 'panel' ? 'game-map-panel-area' : MAP_AREA_HEIGHT} relative overflow-hidden isolate bg-[#38bdf8] select-none touch-manipulation`} data-testid="map-area" data-region={region}
    onPointerDown={(event) => { pointerType.current = event.pointerType; }}
    onPointerUp={onEmptyDoubleActivate && tap}
    // A touch double tap is judged above, whether or not the browser also sends dblclick for it.
    onDoubleClick={onEmptyDoubleActivate && ((event) => { if (pointerType.current === 'mouse' && !onControl(event.target)) onEmptyDoubleActivate(); })}>
    {animated ? <div ref={sceneRef} className="absolute inset-0" data-map-scene>{children}</div> : children}
  </div>;
  return fit === 'panel' ? <div className="game-map-panel-viewport">{area}</div> : area;
}
