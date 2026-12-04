import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCampusWideView } from './useCampusWideView';

/** One preference and one transition/focus policy for both campus screens. */
export function useCampusWideControls(enabled: boolean, visiting: boolean) {
  const { wide, setWide } = useCampusWideView();
  const applied = wide && enabled;
  const [hasRoom, setHasRoom] = useState(true);
  const [measurementPaused, setMeasurementPaused] = useState(false);
  const [animationContext, setAnimationContext] = useState<{ enabled: boolean; visiting: boolean } | null>(null);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animating = animationContext !== null && animationContext.enabled === enabled && animationContext.visiting === visiting;
  useLayoutEffect(() => {
    setAnimationContext(null);
    return () => { if (animationTimer.current !== null) clearTimeout(animationTimer.current); };
  }, [enabled, visiting]);
  const expandButton = useRef<HTMLButtonElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const focusButton = useRef(false);
  const onGrowthRoomChange = useCallback((room: boolean) => {
    if (applied || measurementPaused) return;
    if (!room && document.activeElement === expandButton.current) {
      const target = visiting
        ? document.querySelector<HTMLElement>('[data-visit-action]:not(:disabled)') ?? document.querySelector<HTMLElement>('[data-visit-frame]')
        : document.querySelector<HTMLElement>('[data-my-campus]');
      target?.focus({ preventScroll: true });
    }
    setHasRoom(room);
  }, [applied, measurementPaused, visiting]);
  useEffect(() => {
    if (!measurementPaused) return;
    const timer = setTimeout(() => setMeasurementPaused(false), 300);
    return () => clearTimeout(timer);
  }, [measurementPaused]);
  useLayoutEffect(() => {
    if (!focusButton.current) return;
    focusButton.current = false;
    (applied ? restoreButton : expandButton).current?.focus({ preventScroll: true });
  }, [applied]);
  const changeWide = (value: boolean) => {
    if (value !== wide) {
      if (animationTimer.current !== null) clearTimeout(animationTimer.current);
      // Establish the transition styles before React changes any child data-hidden attributes.
      const root = document.querySelector<HTMLElement>('[data-campus-animate]');
      if (root) {
        root.dataset.campusAnimate = 'true';
        root.querySelectorAll<HTMLElement>('.campus-collapse').forEach((element) => {
          void window.getComputedStyle(element).transitionProperty;
          if (element.firstElementChild) void window.getComputedStyle(element.firstElementChild).transitionProperty;
        });
      }
      setAnimationContext({ enabled, visiting });
      animationTimer.current = setTimeout(() => { animationTimer.current = null; setAnimationContext(null); }, 300);
    }
    focusButton.current = true;
    if (value) {
      const profile = document.querySelector<HTMLDetailsElement>('#campus-profile details.game-profile');
      if (profile) profile.open = false;
      setMeasurementPaused(false);
    } else setMeasurementPaused(true);
    setWide(value);
  };
  return { applied, animating, hasRoom, measurementPaused, expandButton, restoreButton, onGrowthRoomChange, changeWide };
}
