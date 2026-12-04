import React, { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
  /** Shown at the right end of the title row */
  readonly titleAside?: ReactNode;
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
 * The floating part of a popover: a dialog portaled to <body> with fixed positioning, placed above (or, without room,
 * below) `triggerRef` and as wide as `anchorRef` (at least MIN_WIDTH). A scrolling list cannot clip it and it covers
 * the tabs above. Closes on Escape (returning focus to the trigger), on pointer down outside the anchor and the panel,
 * and when the page scrolls. The rest of the page stays interactive.
 */
export function PopoverPanel({ open, onClose, anchorRef, triggerRef, id, title, titleAside, hideTitle = false, children, autoFocus = true, onMouseEnter, onMouseLeave }: {
  open: boolean; onClose: () => void;
  /** Sets the width, and clicks inside it do not count as outside */
  anchorRef: React.RefObject<HTMLElement | null>;
  /** What the panel sits above, and where focus returns on Escape */
  triggerRef: React.RefObject<HTMLElement | null>;
  id?: string; title: string;
  /** Shown at the right end of the title row (a status badge) */
  titleAside?: ReactNode;
  /** Keep the title for screen readers only, when the content starts with its own heading */
  hideTitle?: boolean;
  /** Rendered only while open, so a closed popover fetches nothing. */
  children: ReactNode;
  /** Move focus into the panel when it opens. Off for hover previews, which must not take focus. */
  autoFocus?: boolean;
  /** Hover previews keep the panel open while the pointer is over it */
  onMouseEnter?: () => void; onMouseLeave?: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [place, setPlace] = useState<CSSProperties>({ position: 'fixed' });
  // The latest callback, so the listeners are not re-added on every render
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    if (autoFocus) panelRef.current?.focus({ preventScroll: true });
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !anchorRef.current?.contains(target) && !panelRef.current?.contains(target)) close.current();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      close.current();
      triggerRef.current?.focus();
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Follow the trigger when the window resizes or the content loads; scrolling the page closes it instead,
  // since the fixed panel would otherwise float over whatever scrolls under it
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current, trigger = triggerRef.current, panel = panelRef.current;
      if (!anchor || !trigger || !panel) return;
      setPlace(placePopover(anchor.getBoundingClientRect(), trigger.getBoundingClientRect(), panel.scrollHeight, window.innerHeight, window.innerWidth));
    };
    update();
    window.addEventListener('resize', update);
    const closeOnScroll = (event: Event) => {
      // Scrolling inside the panel itself (when it is taller than the room) keeps it open
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      close.current();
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

  return createPortal(
    <div ref={panelRef} id={id} role="dialog" aria-labelledby={titleId} tabIndex={-1} hidden={!open}
      style={{ ...place, zIndex: 9999 }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}
      className="border-2 border-[#261608] bg-[#fffbeb] text-left font-pixel text-xs text-[#261608] shadow-[3px_3px_0px_#261608] focus:outline-none">
      <div className="flex flex-col gap-2 px-3 pt-2 pb-4">
        <div className={hideTitle ? 'sr-only' : 'flex items-center justify-between gap-2'}>
          <h3 id={titleId} className="text-sm font-black">{title}</h3>
          {open && titleAside}
        </div>
        {open && children}
      </div>
    </div>,
    document.body,
  );
}

/** A trigger button with a PopoverPanel above it, as wide as the wrapper. */
export function Popover({ open, onOpenChange, trigger, triggerLabel, triggerClassName, disabled, title, titleAside, children, className = '' }: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  return <div ref={rootRef} className={`relative flex flex-col ${className}`}>
    <button ref={triggerRef} type="button" aria-expanded={open} aria-controls={panelId} aria-label={triggerLabel}
      disabled={disabled} className={triggerClassName} onClick={() => onOpenChange(!open)}>
      {trigger}
    </button>
    <PopoverPanel open={open} onClose={() => onOpenChange(false)} anchorRef={rootRef} triggerRef={triggerRef} id={panelId} title={title} titleAside={titleAside}>
      {children}
    </PopoverPanel>
  </div>;
}
