import React, { useCallback, useEffect, useRef, useState } from 'react';

interface Pebble { id: number; x: number; y: number; fromX: number; fromY: number }

/** Fast tapping would fill the campus with stones: past this many in flight, a tap hits at once. */
const MAX_FLYING = 8;

/** Pebbles thrown from outside the campus at an attacked spot. Each one lands when its CSS flight ends. */
export function useAttackPebbles() {
  const [items, setItems] = useState<Pebble[]>([]);
  const sequence = useRef(0);
  const onLand = useRef(new Map<number, () => void>());
  const launch = useCallback((x: number, y: number, land: () => void) => {
    if (onLand.current.size >= MAX_FLYING) {
      land();
      return;
    }
    const id = ++sequence.current;
    // From above, left or right, far enough to start outside the visible campus.
    const side = Math.random() < 0.5 ? -1 : 1;
    onLand.current.set(id, land);
    setItems((prev) => [...prev, { id, x, y, fromX: side * (160 + Math.random() * 80), fromY: -(140 + Math.random() * 80) }]);
  }, []);
  const landed = useCallback((id: number) => {
    const land = onLand.current.get(id);
    onLand.current.delete(id);
    setItems((prev) => prev.filter((pebble) => pebble.id !== id));
    land?.();
  }, []);
  return { items, launch, landed };
}

export function AttackPebbles({ pebbles }: { pebbles: ReturnType<typeof useAttackPebbles> }) {
  return <>{pebbles.items.map((pebble) => <FlyingPebble key={pebble.id} pebble={pebble} onLanded={pebbles.landed} />)}</>;
}

function FlyingPebble({ pebble, onLanded }: { pebble: Pebble; onLanded: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // The standard event, not React's onAnimationEnd: React listens for webkitAnimationEnd where only the prefixed
    // style exists (JSDOM). The inner fall ends at the same time and bubbles here: only the outer flight lands it.
    const end = (event: Event) => { if (event.target === node) onLanded(pebble.id); };
    node.addEventListener('animationend', end);
    return () => node.removeEventListener('animationend', end);
  }, [pebble.id, onLanded]);
  return (
    <div
      ref={ref}
      data-testid="attack-pebble"
      className="attack-pebble-x absolute pointer-events-none z-30"
      style={{ left: `${pebble.x}px`, top: `${pebble.y}px`, '--pebble-from-x': `${pebble.fromX}px`, '--pebble-from-y': `${pebble.fromY}px` } as React.CSSProperties}
    >
      <div className="attack-pebble-y absolute -left-[9px] -top-[9px] w-[18px] h-[18px]">
        <svg width="18" height="18" viewBox="0 0 6 6" shapeRendering="crispEdges" aria-hidden="true">
          <path fill="#261608" d="M2 0h2v1h1v1h1v2H5v1H4v1H2V5H1V4H0V2h1V1h1Z" />
          <path fill="#9ca3af" d="M2 1h2v1h1v2H4v1H2V4H1V2h1Z" />
          <path fill="#d1d5db" d="M2 1h1v1H2Z" />
          <path fill="#6b7280" d="M3 4h1v1H3Z" />
        </svg>
      </div>
    </div>
  );
}
