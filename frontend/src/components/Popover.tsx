import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface PopoverProps {
  /** Whether the panel is shown. The parent owns it so only one popover in a list is open at a time. */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Content of the trigger button. */
  readonly trigger: ReactNode;
  readonly triggerLabel?: string;
  readonly triggerClassName?: string;
  readonly disabled?: boolean;
  /** Accessible name and heading of the panel. */
  readonly title: string;
  /** Rendered only while open, so a closed popover fetches nothing. */
  readonly children: ReactNode;
  readonly className?: string;
}

/** Gap between the trigger and the panel, and the panel and the viewport edge. */
const GAP = 8;

/** The panel is never narrower than this (or the viewport), even when its card is half the list wide. */
const MIN_WIDTH = 300;

/**
 * Where the panel goes: above the trigger when it fits, otherwise below; if neither fits, the roomier side with a scroll.
 * As wide as the popover's wrapper but at least MIN_WIDTH, centred on it and kept inside the viewport.
 */
export function placePopover(anchor: DOMRect, trigger: DOMRect, panelHeight: number, viewportHeight: number, viewportWidth: number): CSSProperties {
  const above = trigger.top - GAP * 2;
  const below = viewportHeight - trigger.bottom - GAP * 2;
  const up = panelHeight <= above || (panelHeight > below && above >= below);
  const room = Math.max(0, up ? above : below);
  const height = Math.min(panelHeight, room);
  const width = Math.min(Math.max(anchor.width, MIN_WIDTH), viewportWidth - GAP * 2);
  const left = Math.min(Math.max(anchor.left + (anchor.width - width) / 2, GAP), viewportWidth - GAP - width);
  return {
    position: 'fixed', left, width,
    top: up ? trigger.top - GAP - height : trigger.bottom + GAP,
    maxHeight: room, overflowY: 'auto', overscrollBehavior: 'contain',
  };
}

/**
 * Non-modal popover anchored above (or, without room, below) its trigger button.
 *
 * The panel is portaled to <body> with fixed positioning, so a scrolling list cannot clip it and it covers the
 * tabs above. Closes on Escape (returning focus to the trigger), on pointer down outside and when the page scrolls. The rest of the page
 * stays interactive.
 */
export function Popover({ open, onOpenChange, trigger, triggerLabel, triggerClassName, disabled, title, children, className = '' }: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const [place, setPlace] = useState<CSSProperties>({ position: 'fixed' });
  // The latest callback, so the outside-click listener is not re-added on every render
  const change = useRef(onOpenChange);
  change.current = onOpenChange;

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !rootRef.current?.contains(target) && !panelRef.current?.contains(target)) change.current(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  // Follow the trigger when the window resizes or the content loads; scrolling the page closes it instead,
  // since the fixed panel would otherwise float over whatever scrolls under it
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const root = rootRef.current, button = triggerRef.current, panel = panelRef.current;
      if (!root || !button || !panel) return;
      setPlace(placePopover(root.getBoundingClientRect(), button.getBoundingClientRect(), panel.scrollHeight, window.innerHeight, window.innerWidth));
    };
    update();
    window.addEventListener('resize', update);
    const closeOnScroll = (event: Event) => {
      // Scrolling inside the panel itself (when it is taller than the room) keeps it open
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      change.current(false);
    };
    window.addEventListener('scroll', closeOnScroll, true);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (panelRef.current?.firstElementChild) resize?.observe(panelRef.current.firstElementChild);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', closeOnScroll, true);
      resize?.disconnect();
    };
  }, [open]);

  return <div ref={rootRef} className={`relative flex flex-col ${className}`}
    // React bubbles key events from the portaled panel up to here
    onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation();
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    }}>
    <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={panelId} aria-label={triggerLabel}
      disabled={disabled} className={triggerClassName} onClick={() => onOpenChange(!open)}>
      {trigger}
    </button>
    {createPortal(
      <div ref={panelRef} id={panelId} role="dialog" aria-labelledby={titleId} tabIndex={-1} hidden={!open}
        style={{ ...place, zIndex: 9999 }}
        className="border-2 border-[#261608] bg-[#fffbeb] text-left font-pixel text-xs text-[#261608] shadow-[3px_3px_0px_#261608] focus:outline-none">
        <div className="flex flex-col gap-2 px-3 pt-2 pb-4">
          <h3 id={titleId} className="text-sm font-black">{title}</h3>
          {open && children}
        </div>
      </div>,
      document.body,
    )}
  </div>;
}
