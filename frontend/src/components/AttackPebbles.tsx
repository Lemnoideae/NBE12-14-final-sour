import React, { useCallback, useEffect, useRef, useState } from 'react';

interface Pebble { id: number; x: number; y: number; fromX: number; fromY: number }
interface Chip { id: number; x: number; y: number; dx: number; dy: number; shade: string }

/** Fast tapping would fill the campus with stones: past this many in flight, a tap hits at once. */
const MAX_FLYING = 8;
const CHIPS_PER_HIT = 4;

/** Pebbles thrown from outside the campus at an attacked spot. Each one lands when its CSS flight ends and breaks into chips. */
export function useAttackPebbles() {
  const [items, setItems] = useState<Pebble[]>([]);
  const [chips, setChips] = useState<Chip[]>([]);
  const sequence = useRef(0);
  const inFlight = useRef(new Map<number, { x: number; y: number; land: () => void }>());
  const launch = useCallback((x: number, y: number, land: () => void) => {
    if (inFlight.current.size >= MAX_FLYING) {
      land();
      return false;
    }
    const id = ++sequence.current;
    // From above, left or right, far enough to start outside the visible campus.
    const side = Math.random() < 0.5 ? -1 : 1;
    inFlight.current.set(id, { x, y, land });
    setItems((prev) => [...prev, { id, x, y, fromX: side * (160 + Math.random() * 80), fromY: -(140 + Math.random() * 80) }]);
    return true;
  }, []);
  const landed = useCallback((id: number) => {
    const pebble = inFlight.current.get(id);
    inFlight.current.delete(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    if (!pebble) return;
    // Chips fan out upward from the hit and fall back a little.
    const burst = Array.from({ length: CHIPS_PER_HIT }, (_, index): Chip => {
      const angle = Math.PI * (1.1 + index * 0.27);
      const distance = 18 + Math.random() * 10;
      return { id: ++sequence.current, x: pebble.x, y: pebble.y, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance + 14, shade: index % 2 ? '#6b7280' : '#9ca3af' };
    });
    setChips((prev) => [...prev, ...burst]);
    pebble.land();
  }, []);
  const chipDone = useCallback((id: number) => setChips((prev) => prev.filter((chip) => chip.id !== id)), []);
  return { items, chips, launch, landed, chipDone };
}

export function AttackPebbles({ pebbles }: { pebbles: ReturnType<typeof useAttackPebbles> }) {
  return (
    <>
      {pebbles.items.map((pebble) => <FlyingPebble key={pebble.id} pebble={pebble} onLanded={pebbles.landed} />)}
      {pebbles.chips.map((chip) => <FlyingChip key={chip.id} chip={chip} onDone={pebbles.chipDone} />)}
    </>
  );
}

/**
 * Calls onEnd when this element's own CSS animation ends. The standard event, not React's onAnimationEnd: React listens
 * for webkitAnimationEnd where only the prefixed style exists (JSDOM). An inner animation's end bubbles here and is ignored.
 */
function useOwnAnimationEnd(onEnd: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const end = (event: Event) => { if (event.target === node) onEnd(); };
    node.addEventListener('animationend', end);
    return () => node.removeEventListener('animationend', end);
  }, [onEnd]);
  return ref;
}

function FlyingPebble({ pebble, onLanded }: { pebble: Pebble; onLanded: (id: number) => void }) {
  const ref = useOwnAnimationEnd(useCallback(() => onLanded(pebble.id), [onLanded, pebble.id]));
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

function FlyingChip({ chip, onDone }: { chip: Chip; onDone: (id: number) => void }) {
  const ref = useOwnAnimationEnd(useCallback(() => onDone(chip.id), [onDone, chip.id]));
  return (
    <div
      ref={ref}
      data-testid="attack-chip"
      className="attack-chip absolute pointer-events-none z-30 w-[5px] h-[5px] outline outline-1 outline-[#261608]"
      style={{ left: `${chip.x - 2.5}px`, top: `${chip.y - 2.5}px`, background: chip.shade, '--chip-dx': `${chip.dx}px`, '--chip-dy': `${chip.dy}px` } as React.CSSProperties}
    />
  );
}
