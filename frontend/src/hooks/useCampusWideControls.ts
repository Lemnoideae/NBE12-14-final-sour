import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCampusWideView } from './useCampusWideView';

/** One preference and one transition/focus policy for both campus screens. */
export function useCampusWideControls(enabled: boolean, visiting: boolean) {
  const { wide, setWide } = useCampusWideView();
  const applied = wide && enabled;
  const [hasRoom, setHasRoom] = useState(true);
  const [measurementPaused, setMeasurementPaused] = useState(false);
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
    focusButton.current = true;
    if (value) {
      const profile = document.querySelector<HTMLDetailsElement>('#campus-profile details.game-profile');
      if (profile) profile.open = false;
      setMeasurementPaused(false);
    } else setMeasurementPaused(true);
    setWide(value);
  };
  return { applied, hasRoom, measurementPaused, expandButton, restoreButton, onGrowthRoomChange, changeWide };
}
