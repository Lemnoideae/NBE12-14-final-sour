import { useEffect, type RefObject } from 'react';
import { hasCampusGrowthRoom } from '../utils/campusWideView';

export function useCampusGrowthRoom(frameRef: RefObject<HTMLDivElement | null>, onChange?: (room: boolean) => void, paused = false, ready = true) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!ready || !frame || !onChange || paused || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { width, height } = frame.getBoundingClientRect();
      if (width > 0 && height > 0) onChange(hasCampusGrowthRoom(width, height));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    measure();
    return () => observer.disconnect();
  }, [frameRef, onChange, paused, ready]);
}
