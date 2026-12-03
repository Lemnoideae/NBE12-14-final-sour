export const TOUCH_CLICK_DELAY_MS = 700;

/** Tracks accepted contacts separately from ignored contacts; an ignored fourth contact never starts a tap. */
export function createTouchGate() {
  const active = new Set<number>();
  let lastTouch = -Infinity;
  return {
    down(pointerId: number, now: number): boolean {
      lastTouch = now;
      if (active.has(pointerId) || active.size >= 3) return false;
      active.add(pointerId);
      return true;
    },
    release(pointerId: number) { active.delete(pointerId); },
    clear() { active.clear(); },
    shouldClick(pointerType: string | undefined, now: number): boolean {
      if (pointerType === 'touch') return false;
      if (pointerType) return true;
      return now - lastTouch >= TOUCH_CLICK_DELAY_MS;
    },
  };
}
