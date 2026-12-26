/**
 * Explanatory hints for the Custom Material editor (UI-15 S5b, CP3c): one shared tooltip, opened
 * and closed through react-tooltip's imperative API, as the material presets' tooltip is
 * (MaterialSelector), so the latest hover or keyboard focus always wins.
 *
 * - Each hint has a key and its text. Its hover area (a label with its info icon) opens it on
 *   hover; its control opens it on keyboard focus only (`:focus-visible`), so a click or tap on the
 *   control does not. Leaving one shows the other, if any, or closes the tooltip.
 * - The tooltip is placed against a decorative anchor (the info icon, or a button's own icon),
 *   never the control: react-tooltip describes its anchor by the tooltip while it is open, and the
 *   controls are already described by the same text, in the page, whether or not it is open.
 * - It never takes the pointer, so it cannot block the controls. It is positioned `fixed`, so the
 *   dialog's scrolling body and its overflow cannot clip it.
 * - Escape, while it is open, closes only the tooltip (approved in CP3c's preflight): its keydown
 *   is cancelled, in the capture phase, so the dialog it is in receives no close request, and a
 *   `cancel` the browser still fires for that key press is cancelled too. The next Escape reaches
 *   the dialog as usual.
 * - Focus the program moves, such as the dialog's initial focus, opens no hint when it is made
 *   with focusWithoutHint (CP3c remediation), so opening the dialog shows none and its first
 *   Escape cancels it. That focus is not remembered: only the user's own focus or hover shows one.
 * - One tooltip on the page at a time (UI-15 S7-CP2): each instance, and the material presets'
 *   tooltip, is an owner in the module-level coordinator below. Showing a tooltip claims it,
 *   dismissing the tooltip shown before, which then stays closed until its own next hover or focus;
 *   it is never restored when the newer one closes.
 * - A tooltip dismissed so (by another tooltip, or by a dialog opening over the page) is hidden at
 *   once, `visibility: hidden`, so it is neither painted nor exposed while the newer one fades in or
 *   the dialog opens (UI-15 S7-CP2 corrections). Its other closes keep react-tooltip's fade, until
 *   another tooltip is shown, or a dialog opens, while it is still fading: it is then hidden too.
 * - A tooltip opened again while its previous close is still fading is kept (UI-15 S7-CP2
 *   corrections): react-tooltip shows it 10 ms after open(), and an end of the old fade within
 *   those 10 ms makes it unmount the tooltip and drop the new content. Its afterHide, called after
 *   that unmount in the same update, opens it again, with the latest content, only while a hint is
 *   still meant to be shown and its owner still holds the claim: never after a dismissal, Escape,
 *   an ordinary close or an unmount.
 * - Opening a dialog over the page suppresses hover on the hover targets under the pointer
 *   (suppressHoverUnderPointer, UI-15 S7-CP2 corrections), so the browser's own hover events after
 *   the dialog closes, with the pointer still resting there, show no tooltip. A target stays
 *   suppressed until the pointer leaves it; its next real enter shows its tooltip as usual.
 * - Placed by TOOLTIP_MIDDLEWARES (UI-15 S7-CP2 corrections): above its anchor, below only when
 *   there is no room above, never beside it, and shifted sideways to stay on screen, clear of its
 *   control's focus ring.
 */
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { Tooltip, type TooltipRefProps } from 'react-tooltip';
import { flip, offset, shift, type Middleware } from '@floating-ui/dom';

/**
 * The tooltips' shared look: the inverse surface, as the material presets' tooltip. In forced-colours
 * mode (UI-15 S7-CP2 corrections), an opaque system-colour surface, text and border: shown at full
 * opacity, so nothing behind it shows through
 */
export const TOOLTIP_CLASS =
  'z-50 max-w-[min(24rem,calc(100vw-2rem))]! bg-inverse! text-on-inverse! text-sm! tabular-nums rounded! p-2! ' +
  'forced-colors:[--rt-opacity:1] forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[Canvas]! forced-colors:text-[CanvasText]!';

/**
 * The tooltips' arrow (react-tooltip's classNameArrow): in forced-colours mode, its two outer edges in
 * the border's colour, as react-tooltip borders them for its own border prop. The arrow is turned for
 * each placement, so these two edges always point away from the box. Without them, the arrow is the
 * page's colour on the page, and covers the box's border where it meets it. Its size counts its border
 * (border-box), so it neither grows nor moves
 */
export const TOOLTIP_ARROW_CLASS =
  'forced-colors:border-r forced-colors:border-b forced-colors:border-[CanvasText]';

/** The least gap between a tooltip's box and its anchor, as before the clearance (react-tooltip's offset) */
const BASE_OFFSET = 6;
/** How far the shared focus ring reaches beyond a control: its 2 px outline at a 2 px offset */
const FOCUS_RING = 4;
/**
 * The least gap between a tooltip's box and its control's focus-ring box. Its arrow reaches about
 * 4.66 px beyond the box, so the arrow's tip stays about 2.3 px clear of the ring
 */
const RING_GAP = 7;

/**
 * The focus-ring box of the control a tooltip's anchor belongs to, if it is marked: the nearest
 * `[data-tooltip-clearance]` element around the anchor (or the anchor itself). An empty value
 * means that element is the control; otherwise the value is a selector for the control inside it,
 * such as the switch in a switch's row. The control's box is grown by the focus ring
 */
function focusRingBox(anchor: Element) {
  const marker = anchor.closest('[data-tooltip-clearance]');
  if (!marker) return null;
  const selector = marker.getAttribute('data-tooltip-clearance');
  const controls = selector ? [...marker.querySelectorAll(selector)] : [marker];
  if (!controls.length) return null;
  const boxes = controls.map((control) => control.getBoundingClientRect());
  return {
    top: Math.min(...boxes.map((box) => box.top)) - FOCUS_RING,
    bottom: Math.max(...boxes.map((box) => box.bottom)) + FOCUS_RING,
  };
}

/**
 * The tooltips' placement (UI-15 S7-CP2 corrections), for react-tooltip's `middlewares`, which
 * replace its own offset, flip and shift (its arrow is still added after them):
 * - offset: on the side being tried, BASE_OFFSET from the anchor, and at least RING_GAP beyond the
 *   focus-ring box of its control (focusRingBox), wherever the shift then places it sideways.
 *   Recomputed for the bottom when flip falls back to it;
 * - flip: above, or below when there is no room above, never to a side, where it would cover the
 *   neighbouring control;
 * - shift: sideways, to stay 5 px inside the screen.
 */
export const TOOLTIP_MIDDLEWARES: Middleware[] = [
  offset(({ placement, elements: { reference } }) => {
    if (!(reference instanceof Element)) return BASE_OFFSET;
    const ring = focusRingBox(reference);
    if (!ring) return BASE_OFFSET;
    const anchor = reference.getBoundingClientRect();
    // How far the ring box reaches beyond the anchor, on this side
    const overshoot = placement.startsWith('bottom') ? ring.bottom - anchor.bottom : anchor.top - ring.top;
    return Math.max(BASE_OFFSET, RING_GAP + overshoot);
  }),
  flip({ crossAxis: false, fallbackPlacements: ['bottom'] }),
  shift({ padding: 5 }),
];

/** Whether an element's focus is shown (`:focus-visible`), as where the selector is unsupported */
export const isFocusVisible = (element: Element) => {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
};

/** Set only while focusWithoutHint is focusing: the focus events it causes run synchronously */
let focusingWithoutHint = false;

/**
 * Focuses an element without opening a hint for it: for focus the program moves, not the user,
 * such as a dialog's initial focus
 */
export function focusWithoutHint(element: HTMLElement) {
  focusingWithoutHint = true;
  try {
    element.focus();
  } finally {
    focusingWithoutHint = false;
  }
}

/**
 * A tooltip's part in the page-wide rule of one tooltip at a time (UI-15 S7-CP2): claimed before it
 * is shown, released once it is closed
 */
export interface TooltipOwner {
  /**
   * Makes this the shown tooltip, dismissing any other first. False, and nothing dismissed, for an
   * owner whose component has unmounted
   */
  claim(): boolean;
  /** Gives the claim up, if this owner still holds it: never another owner's */
  release(): void;
  /** Whether this owner holds the claim and its component is mounted (UI-15 S7-CP2 corrections) */
  isActive(): boolean;
}

interface RegisteredOwner extends TooltipOwner {
  /** Closes the tooltip and forgets its hover and focus, so no later event of its own reopens it */
  dismiss(): void;
  /** The mount effect: (re)enables the owner and returns its cleanup, which disables and releases it */
  connect(): () => void;
}

/** The owner whose tooltip is shown, if any */
let activeOwner: RegisteredOwner | null = null;
/**
 * The owner that last released the claim, whose tooltip may still be fading out after that ordinary
 * close (UI-15 S7-CP2 corrections): dismissed, so hidden at once, when another owner claims or all
 * are dismissed, so two tooltips are never painted together, as when Tab closes a hint by blur and
 * then shows a preset's tooltip
 */
let releasedOwner: RegisteredOwner | null = null;

function createOwner(onDismiss: () => void): RegisteredOwner {
  /** Set by the unmount cleanup; cleared again by the next setup, as StrictMode runs one after it */
  let disposed = false;
  const owner: RegisteredOwner = {
    claim() {
      if (disposed) return false;
      const previous = activeOwner;
      const fading = releasedOwner;
      activeOwner = owner;
      releasedOwner = null;
      if (previous && previous !== owner) previous.dismiss();
      if (fading && fading !== owner && fading !== previous) fading.dismiss();
      return true;
    },
    release() {
      if (activeOwner !== owner) return;
      activeOwner = null;
      releasedOwner = owner;
    },
    isActive() {
      return !disposed && activeOwner === owner;
    },
    dismiss() {
      if (!disposed) onDismiss();
    },
    connect() {
      disposed = false;
      return () => {
        disposed = true;
        owner.release();
      };
    },
  };
  return owner;
}

/**
 * A component's tooltip owner. `onDismiss` closes its tooltip and resets its hover, focus and shown
 * state: it is kept from the first render, so it must reach that state through refs only
 */
export function useTooltipOwner(onDismiss: () => void): TooltipOwner {
  const [owner] = useState(() => createOwner(onDismiss));
  useEffect(() => owner.connect(), [owner]);
  return owner;
}

/** Dismisses whichever tooltip is shown, such as before a dialog opens over the page */
export function dismissAllTooltips() {
  const owner = activeOwner;
  const fading = releasedOwner;
  activeOwner = null;
  releasedOwner = null;
  owner?.dismiss();
  if (fading !== owner) fading?.dismiss();
}

/** Marks an element whose hover shows a tooltip, for suppressHoverUnderPointer */
export const HOVER_TARGET = { 'data-hover-hint': '' } as const;

/** The hover targets under the pointer when a dialog opened, and whether it is still open */
interface HoverSuppression {
  targets: Set<Element>;
  dialogOpen: boolean;
}
let hoverSuppression: HoverSuppression | null = null;

/**
 * Suppresses hover on the hover targets (HOVER_TARGET) under the pointer, as a dialog opens over the
 * page (UI-15 S7-CP2 corrections): after it closes, the browser sends them an enter for a pointer
 * that has not moved, which would show a tooltip the user did not ask for. Returns the function to
 * call as the dialog closes.
 *
 * - While the dialog is open, their leave events (which the browser may send as the dialog
 *   covers them) do not end it. The pointer's last position is recorded.
 * - As the dialog closes, a target the pointer was moved away from, or one no longer in the page,
 *   is released at once; the others stay suppressed: their enter is ignored, and their next leave
 *   releases them, so the next real enter shows the tooltip.
 */
export function suppressHoverUnderPointer(): () => void {
  let targets: Element[] = [];
  try {
    targets = [...document.querySelectorAll(`[data-hover-hint]:hover`)];
  } catch {
    // No :hover support: nothing is suppressed
  }
  const session: HoverSuppression = { targets: new Set(targets), dialogOpen: true };
  hoverSuppression = session;
  let pointer: { x: number; y: number } | null = null;
  const track = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
  };
  window.addEventListener('pointermove', track, true);
  window.addEventListener('pointerdown', track, true);
  return () => {
    window.removeEventListener('pointermove', track, true);
    window.removeEventListener('pointerdown', track, true);
    if (hoverSuppression !== session) return;
    session.dialogOpen = false;
    const under = pointer && typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(pointer.x, pointer.y) : null;
    for (const target of session.targets) {
      if (!target.isConnected || (under && !under.includes(target))) session.targets.delete(target);
    }
    if (session.targets.size === 0) hoverSuppression = null;
  };
}

/**
 * Whether a hover target's enter or leave is to be ignored, as suppressed by
 * suppressHoverUnderPointer. A leave once the dialog has closed releases the target
 */
export function isHoverSuppressed(target: Element, event: 'enter' | 'leave') {
  const session = hoverSuppression;
  if (!session?.targets.has(target)) return false;
  if (event === 'leave' && !session.dialogOpen) {
    session.targets.delete(target);
    if (session.targets.size === 0) hoverSuppression = null;
  }
  return true;
}

interface ShownHint {
  key: string;
  content: ReactNode;
}

export interface HintAnchorProps {
  'data-tooltip-id': string;
  'data-hint-anchor': string;
}

export interface HintTooltip {
  /** For the decorative element the hint's tooltip is placed against */
  anchor(key: string): HintAnchorProps;
  /** For the area whose hover shows the hint: its label and info icon */
  hoverArea(
    key: string,
    content: ReactNode
  ): {
    onMouseEnter: (event: MouseEvent<HTMLElement>) => void;
    onMouseLeave: (event: MouseEvent<HTMLElement>) => void;
  } & typeof HOVER_TARGET;
  /** For the control whose keyboard focus shows the hint */
  focusTarget(key: string, content: ReactNode): { onFocus: (event: FocusEvent<HTMLElement>) => void; onBlur: () => void };
  /**
   * For a button whose activation (a click, Enter or Space) shows the hint: it shows it, never
   * toggles it, and it stays while the button keeps focus, as for keyboard focus (UI-15 S7-CP2)
   */
  clickTarget(key: string, content: ReactNode): { onClick: (event: MouseEvent<HTMLElement>) => void };
  /** The one tooltip, to render once */
  tooltip: ReactNode;
}

export function useHintTooltip(): HintTooltip {
  const tooltipId = useId();
  const tooltipRef = useRef<TooltipRefProps>(null);
  const hovered = useRef<ShownHint | null>(null);
  const focused = useRef<ShownHint | null>(null);
  /**
   * The hint last shown, null once closed: react-tooltip's own isOpen counts only content given as
   * its props or render function, never the content given to open(), as here
   */
  const shown = useRef<ShownHint | null>(null);
  /** Set by a dismissal, until this tooltip is shown again: it is hidden at once, not faded */
  const [dismissed, setDismissed] = useState(false);
  // Dismissed when another tooltip is shown: all three cleared, so this one stays closed
  const owner = useTooltipOwner(() => {
    hovered.current = null;
    focused.current = null;
    shown.current = null;
    setDismissed(true);
    tooltipRef.current?.close();
  });

  const openHint = useCallback(
    (hint: ShownHint) =>
      tooltipRef.current?.open({
        anchorSelect: `[data-tooltip-id="${tooltipId}"][data-hint-anchor="${hint.key}"]`,
        content: hint.content,
      }),
    [tooltipId]
  );

  /**
   * React-tooltip's afterHide, run once a close has unmounted the tooltip: if that unmount was the
   * end of an earlier fade, arriving after a newer open(), opens it again. Its updates follow the
   * unmount's in the same batch, so the tooltip stays mounted, with this content. Reads refs only
   */
  const recoverLostOpen = useCallback(() => {
    const hint = shown.current;
    if (!hint || !owner.isActive()) return;
    openHint(hint);
  }, [owner, openHint]);

  const show = (hint: ShownHint | null) => {
    if (hint) {
      if (!owner.claim()) return;
      shown.current = hint;
      setDismissed(false);
      openHint(hint);
    } else {
      shown.current = null;
      tooltipRef.current?.close();
      owner.release();
    }
  };

  useEffect(() => {
    /** Set by an Escape that closed the tooltip, until that key press has been handled */
    let consumed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !shown.current) return;
      hovered.current = null;
      focused.current = null;
      shown.current = null;
      tooltipRef.current?.close();
      owner.release();
      event.preventDefault();
      consumed = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        consumed = false;
      });
    };
    const keepDialogOpen = (event: Event) => {
      if (!consumed || (event.target as Element | null)?.tagName !== 'DIALOG') return;
      consumed = false;
      event.preventDefault();
    };
    window.addEventListener('keydown', closeOnEscape, true);
    // `cancel` does not bubble, but it passes the window in the capture phase
    window.addEventListener('cancel', keepDialogOpen, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', closeOnEscape, true);
      window.removeEventListener('cancel', keepDialogOpen, true);
    };
  }, [owner]);

  return {
    anchor: (key) => ({ 'data-tooltip-id': tooltipId, 'data-hint-anchor': key }),
    hoverArea: (key, content) => ({
      ...HOVER_TARGET,
      onMouseEnter: (event) => {
        if (isHoverSuppressed(event.currentTarget, 'enter')) return;
        hovered.current = { key, content };
        show(hovered.current);
      },
      onMouseLeave: (event) => {
        // A suppressed area's enter was ignored: its leave only releases it
        if (isHoverSuppressed(event.currentTarget, 'leave')) return;
        hovered.current = null;
        show(focused.current);
      },
    }),
    focusTarget: (key, content) => ({
      onFocus: (event) => {
        // Keyboard focus only: a click or tap focuses the control too, and its hint then follows
        // the pointer alone. The focused element itself, which may be inside the element handling it
        if (focusingWithoutHint || !isFocusVisible(event.target)) return;
        focused.current = { key, content };
        show(focused.current);
      },
      onBlur: () => {
        focused.current = null;
        show(hovered.current);
      },
    }),
    clickTarget: (key, content) => ({
      onClick: (event) => {
        const hint = { key, content };
        // Kept as focus is, until the button loses it; a click that does not focus the button (in
        // Safari) shows it as a hover does, until the pointer leaves
        if (event.currentTarget === document.activeElement) focused.current = hint;
        else hovered.current = hint;
        show(hint);
      },
    }),
    tooltip: (
      <Tooltip
        ref={tooltipRef}
        id={tooltipId}
        imperativeModeOnly
        positionStrategy="fixed"
        className={dismissed ? `${TOOLTIP_CLASS} invisible` : TOOLTIP_CLASS}
        classNameArrow={TOOLTIP_ARROW_CLASS}
        place="top"
        middlewares={TOOLTIP_MIDDLEWARES}
        afterHide={recoverLostOpen}
      />
    ),
  };
}
