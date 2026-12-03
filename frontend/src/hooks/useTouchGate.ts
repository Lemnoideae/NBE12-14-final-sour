import { useEffect, useRef } from 'react';
import { createTouchGate } from '../utils/touchGate';

/** One gate per interactive surface; capture ensures releases outside the surface are observed. */
export function useTouchGate(enabled = true) {
  const gate = useRef(createTouchGate());
  useEffect(() => {
    const clear = () => gate.current.clear();
    const onVisibility = () => { if (document.hidden) clear(); };
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', onVisibility);
    if (!enabled) clear();
    return () => {
      clear();
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);
  return gate.current;
}
