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
 */
import { useEffect, useId, useRef, type FocusEvent, type ReactNode } from 'react';
import { Tooltip, type TooltipRefProps } from 'react-tooltip';

/** The tooltips' shared look: the inverse surface, as the material presets' tooltip */
export const TOOLTIP_CLASS = 'z-50 max-w-[min(24rem,calc(100vw-2rem))]! bg-inverse! text-on-inverse! text-sm! tabular-nums rounded! p-2!';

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
  hoverArea(key: string, content: ReactNode): { onMouseEnter: () => void; onMouseLeave: () => void };
  /** For the control whose keyboard focus shows the hint */
  focusTarget(key: string, content: ReactNode): { onFocus: (event: FocusEvent<HTMLElement>) => void; onBlur: () => void };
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

  const show = (hint: ShownHint | null) => {
    shown.current = hint;
    if (hint) {
      tooltipRef.current?.open({
        anchorSelect: `[data-tooltip-id="${tooltipId}"][data-hint-anchor="${hint.key}"]`,
        content: hint.content,
      });
    } else tooltipRef.current?.close();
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
  }, []);

  return {
    anchor: (key) => ({ 'data-tooltip-id': tooltipId, 'data-hint-anchor': key }),
    hoverArea: (key, content) => ({
      onMouseEnter: () => {
        hovered.current = { key, content };
        show(hovered.current);
      },
      onMouseLeave: () => {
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
    tooltip: (
      <Tooltip
        ref={tooltipRef}
        id={tooltipId}
        imperativeModeOnly
        positionStrategy="fixed"
        className={TOOLTIP_CLASS}
        place="top"
        offset={6}
      />
    ),
  };
}
