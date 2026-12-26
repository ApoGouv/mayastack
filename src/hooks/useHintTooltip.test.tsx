// @vitest-environment happy-dom
import { StrictMode, useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissAllTooltips, TOOLTIP_ARROW_CLASS, TOOLTIP_MIDDLEWARES, useHintTooltip, useTooltipOwner, type TooltipOwner } from './useHintTooltip';

/*
 * The page-wide rule of one tooltip at a time (UI-15 S7-CP2): the coordinator in useHintTooltip,
 * through two hint tooltips (as the settings panel and the Custom Material dialog have) and bare
 * owners (as the material presets' tooltip is).
 */

afterEach(() => {
  cleanup();
  // The coordinator is module state: nothing may stay claimed between tests
  dismissAllTooltips();
});

/** A hint tooltip with one hint, `${name} hint`: a hover area with its anchor, a focus target and a button */
function Hints({ name }: { name: string }) {
  const hints = useHintTooltip();
  const text = `${name} hint`;
  return (
    <div>
      <span data-testid={`${name}-area`} {...hints.hoverArea('k', text)}>
        {name} label <span aria-hidden="true" {...hints.anchor('k')} />
      </span>
      <button type="button" data-testid={`${name}-control`} {...hints.focusTarget('k', text)}>
        {name} control
      </button>
      <button type="button" data-testid={`${name}-button`} {...hints.focusTarget('k', text)} {...hints.clickTarget('k', text)}>
        About {name}
      </button>
      {hints.tooltip}
    </div>
  );
}

/** A bare owner, handed over once mounted, with a spy for its dismissal */
function Owner({ onOwner, onDismiss }: { onOwner: (owner: TooltipOwner) => void; onDismiss: () => void }) {
  const owner = useTooltipOwner(onDismiss);
  useEffect(() => {
    onOwner(owner);
  }, [owner, onOwner]);
  return null;
}

function renderOwner(strict = false) {
  let owner!: TooltipOwner;
  const onDismiss = vi.fn();
  const element = <Owner onOwner={(o) => (owner = o)} onDismiss={onDismiss} />;
  const view = render(strict ? <StrictMode>{element}</StrictMode> : element);
  return { owner, onDismiss, unmount: view.unmount };
}

const el = (id: string) => screen.getByTestId(id);
/** The tooltips shown, by text: rendered and not closing */
const shownTexts = () =>
  screen
    .queryAllByRole('tooltip')
    .filter((tooltip) => tooltip.className.includes('react-tooltip__show'))
    .map((tooltip) => tooltip.textContent);
/** Waits until exactly these tooltips are shown */
const expectShown = (...texts: string[]) => vi.waitFor(() => expect(shownTexts()).toEqual(texts));

/** Whether any tooltip is shown: rendered with react-tooltip's show class, not closing */
const anyTooltipShown = () =>
  screen.queryAllByRole('tooltip').some((tooltip) => tooltip.classList.contains('react-tooltip__show'));
/**
 * Waits until no tooltip is rendered, and fails if one is shown again once none was. A tooltip
 * just closed may still be shown as this starts (react-tooltip drops its show class 10 ms after
 * close()), then fades as usual: that passes. One that stays shown fails on the timeout; one that
 * is shown again after it stopped being shown (a reopen, which renders it closing before showing
 * it) fails, however briefly it was shown. Once none is rendered, waits past react-tooltip's 10 ms
 * show timer, the only delayed step of an open, and checks none came back.
 */
const expectNoneShown = async () => {
  let closed = !anyTooltipShown();
  let reopened = false;
  const observer = new MutationObserver(() => {
    if (!anyTooltipShown()) closed = true;
    else if (closed) reopened = true;
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  try {
    await vi.waitFor(
      () => {
        expect(reopened, 'a tooltip was shown again after it closed').toBe(false);
        expect(screen.queryAllByRole('tooltip')).toEqual([]);
      },
      { timeout: 3000 }
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reopened, 'a tooltip was shown again after it closed').toBe(false);
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  } finally {
    observer.disconnect();
  }
};

describe('the tooltip coordinator (UI-15 S7-CP2)', () => {
  it('keeps an owner working after StrictMode’s setup, cleanup and second setup', async () => {
    // The cleanup disposes the owner; the second setup must enable it again
    const first = renderOwner(true);
    expect(first.owner.claim()).toBe(true);
    const second = renderOwner();
    second.owner.claim();
    expect(first.onDismiss).toHaveBeenCalledTimes(1);

    // And a hint tooltip under StrictMode still shows, and is still dismissed by another
    cleanup();
    render(
      <StrictMode>
        <Hints name="a" />
        <Hints name="b" />
      </StrictMode>
    );
    fireEvent.mouseEnter(el('a-area'));
    await expectShown('a hint');
    fireEvent.mouseEnter(el('b-area'));
    await expectShown('b hint');
  });

  it('dismisses the previous owner when another claims, and only that one', () => {
    const a = renderOwner();
    const b = renderOwner();
    const c = renderOwner();
    a.owner.claim();
    expect(a.onDismiss).not.toHaveBeenCalled();
    // Claiming again while holding it dismisses nothing
    a.owner.claim();
    expect(a.onDismiss).not.toHaveBeenCalled();
    b.owner.claim();
    expect(a.onDismiss).toHaveBeenCalledTimes(1);
    expect(b.onDismiss).not.toHaveBeenCalled();
    expect(c.onDismiss).not.toHaveBeenCalled();
  });

  it('dismisses the owner that last released, its tooltip maybe still fading, when another claims (UI-15 S7-CP2 corrections)', () => {
    const a = renderOwner();
    const b = renderOwner();
    const c = renderOwner();
    // a closes by itself, then claims again: never dismissed by its own claim
    a.owner.claim();
    a.owner.release();
    a.owner.claim();
    expect(a.onDismiss).not.toHaveBeenCalled();
    // a closes, then b is shown: a is dismissed, once
    a.owner.release();
    b.owner.claim();
    expect(a.onDismiss).toHaveBeenCalledTimes(1);
    // Forgotten once dismissed: c's claim dismisses b only
    c.owner.claim();
    expect(a.onDismiss).toHaveBeenCalledTimes(1);
    expect(b.onDismiss).toHaveBeenCalledTimes(1);
    // dismissAllTooltips dismisses a released owner too
    c.owner.release();
    dismissAllTooltips();
    expect(c.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('hides a hint still fading after its own close once another tooltip is shown (UI-15 S7-CP2 corrections)', async () => {
    render(
      <>
        <Hints name="a" />
        <Hints name="b" />
      </>
    );
    act(() => el('a-control').focus());
    await expectShown('a hint');
    // As Tab does: a's blur closes it (an ordinary close, fading), then b's focus shows b
    act(() => el('b-control').focus());
    const a = screen.queryAllByRole('tooltip').find((tooltip) => tooltip.textContent === 'a hint');
    expect(a?.classList.contains('invisible')).toBe(true);
    await expectShown('b hint');
  });

  it('never lets a stale owner release or dismiss the newer active one', () => {
    const a = renderOwner();
    const b = renderOwner();
    a.owner.claim();
    b.owner.claim();
    // a no longer holds the claim: its release leaves b's
    a.owner.release();
    dismissAllTooltips();
    expect(b.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('never lets an unmounted owner claim, release or be dismissed', () => {
    const old = renderOwner();
    const current = renderOwner();
    old.unmount();
    current.owner.claim();
    // Its handlers, should any still run, change nothing
    expect(old.owner.claim()).toBe(false);
    expect(current.onDismiss).not.toHaveBeenCalled();
    old.owner.release();
    dismissAllTooltips();
    expect(current.onDismiss).toHaveBeenCalledTimes(1);
    expect(old.onDismiss).not.toHaveBeenCalled();
  });

  it('releases an owner that unmounts while holding the claim, without dismissing it', () => {
    const a = renderOwner();
    const b = renderOwner();
    a.owner.claim();
    a.unmount();
    // Nothing holds the claim now: b's claim dismisses no one, a's dismissal never runs
    b.owner.claim();
    expect(a.onDismiss).not.toHaveBeenCalled();
    b.owner.release();
    dismissAllTooltips();
    // Changed deliberately in the S7-CP2 corrections (was: b not dismissed): b, released, may still
    // be fading out, so dismissAllTooltips hides it; a, unmounted, is still never dismissed
    expect(b.onDismiss).toHaveBeenCalledTimes(1);
    expect(a.onDismiss).not.toHaveBeenCalled();
  });

  it('dismissAllTooltips closes whichever tooltip is shown, and nothing once none is', async () => {
    render(
      <>
        <Hints name="a" />
        <Hints name="b" />
      </>
    );
    act(() => el('a-control').focus());
    await expectShown('a hint');
    act(() => dismissAllTooltips());
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    // Its state is forgotten: Escape is no longer taken by it
    expect(fireEvent.keyDown(el('a-control'), { key: 'Escape' })).toBe(true);

    fireEvent.mouseEnter(el('b-area'));
    await expectShown('b hint');
    act(() => dismissAllTooltips());
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(() => dismissAllTooltips()).not.toThrow();
  });
});

describe('two hint tooltips under the coordinator (UI-15 S7-CP2)', () => {
  const renderTwo = () =>
    render(
      <>
        <Hints name="a" />
        <Hints name="b" />
      </>
    );

  it('shows one at a time, and a displaced one stays closed when the newer one closes', async () => {
    renderTwo();
    // a by keyboard focus and hover, then b by hover
    act(() => el('a-control').focus());
    fireEvent.mouseEnter(el('a-area'));
    await expectShown('a hint');
    fireEvent.mouseEnter(el('b-area'));
    await expectShown('b hint');
    // b closes: a is not restored, though its control still has focus
    fireEvent.mouseLeave(el('b-area'));
    await expectNoneShown();
    // a's own stale events reopen nothing: it forgot its hover and focus when dismissed
    // (each checked on its own: leaving would fall back to the focused hint, which the blur then closes)
    fireEvent.mouseLeave(el('a-area'));
    await expectNoneShown();
    act(() => el('a-control').blur());
    await expectNoneShown();
    // Its next hover or focus shows it again
    act(() => el('a-control').focus());
    await expectShown('a hint');
  });

  it('works in both directions: focus displaced by hover, and hover displaced by focus', async () => {
    renderTwo();
    act(() => el('b-control').focus());
    await expectShown('b hint');
    fireEvent.mouseEnter(el('a-area'));
    await expectShown('a hint');
    fireEvent.mouseLeave(el('a-area'));
    await expectNoneShown();

    fireEvent.mouseEnter(el('b-area'));
    await expectShown('b hint');
    act(() => el('a-control').focus());
    await expectShown('a hint');
    act(() => el('a-control').blur());
    await expectNoneShown();
  });

  it('leaves the latest claim shown after rapid alternating hover and focus', async () => {
    renderTwo();
    act(() => {
      for (let i = 0; i < 10; i++) {
        fireEvent.mouseEnter(el('a-area'));
        el('b-control').focus();
        fireEvent.mouseLeave(el('a-area'));
        fireEvent.mouseEnter(el('a-area'));
      }
    });
    await expectShown('a hint');
    act(() => {
      for (let i = 0; i < 10; i++) {
        el('a-control').focus();
        el('b-control').focus();
      }
    });
    await expectShown('b hint');
  });

  /** A rendered tooltip by its text, shown or closing */
  const rendered = (text: string) => screen.queryAllByRole('tooltip').find((tooltip) => tooltip.textContent === text);
  const isHidden = (tooltip: Element | undefined) => Boolean(tooltip?.classList.contains('invisible'));

  it('hides a displaced tooltip at once, in the update that shows the newer one (UI-15 S7-CP2 corrections)', async () => {
    renderTwo();
    act(() => el('a-control').focus());
    await expectShown('a hint');
    fireEvent.mouseEnter(el('b-area'));
    // At once: not painted, and out of the accessibility tree, while b is not yet shown
    expect(isHidden(rendered('a hint'))).toBe(true);
    await expectShown('b hint');
    // Only b is exposed: every other tooltip still rendered is hidden
    const exposed = screen.queryAllByRole('tooltip').filter((tooltip) => !isHidden(tooltip));
    expect(exposed.map((tooltip) => tooltip.textContent)).toEqual(['b hint']);
    // a, shown again by its own next focus, is no longer hidden
    act(() => {
      el('a-control').blur();
      el('a-control').focus();
    });
    await expectShown('a hint');
    expect(isHidden(rendered('a hint'))).toBe(false);
  });

  it('hides a tooltip at once when dismissAllTooltips dismisses it (UI-15 S7-CP2 corrections)', async () => {
    renderTwo();
    fireEvent.mouseEnter(el('a-area'));
    await expectShown('a hint');
    act(() => dismissAllTooltips());
    expect(isHidden(rendered('a hint'))).toBe(true);
  });

  it.each([
    ['blur', () => act(() => el('a-control').blur())],
    ['Escape', () => fireEvent.keyDown(el('a-control'), { key: 'Escape' })],
    ['leaving its hover area', () => fireEvent.mouseLeave(el('a-area'))],
  ] as const)('keeps the fade for an ordinary close: %s (UI-15 S7-CP2 corrections)', async (name, close) => {
    // The fade lasts only until react-tooltip's fallback timer here: the fake clock stops in it
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      renderTwo();
      if (name === 'leaving its hover area') fireEvent.mouseEnter(el('a-area'));
      else act(() => el('a-control').focus());
      await advance(10);
      expect(shownTexts()).toEqual(['a hint']);
      close();
      await advance(10);
      expect(rendered('a hint')?.className).toContain('react-tooltip__closing');
      expect(isHidden(rendered('a hint'))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes Escape only while its own hint is shown, never once displaced', async () => {
    renderTwo();
    act(() => el('a-control').focus());
    await expectShown('a hint');
    fireEvent.mouseEnter(el('b-area'));
    await expectShown('b hint');
    // b's hint is shown: Escape closes it, cancelled
    expect(fireEvent.keyDown(el('a-control'), { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    // Neither is shown now: the next Escape passes through
    expect(fireEvent.keyDown(el('a-control'), { key: 'Escape' })).toBe(true);
  });
});

/*
 * React-tooltip's lost reopen (UI-15 S7-CP2 corrections): a tooltip closed, then opened again before
 * its fade has ended. open() makes it rendered with the new content at once and shows it 10 ms
 * later; if the old fade's end (`transitionend`, or react-tooltip's fallback timer, D + 25 ms after
 * the close) arrives inside those 10 ms, react-tooltip still sees it closed, unmounts it and drops
 * the new content. Timing is controlled with fake timeouts alone; the fade's end is dispatched.
 */

/** One hint tooltip with two hints, a and b, each with a focus target; and a hover area for a */
function TwoHints() {
  const hints = useHintTooltip();
  return (
    <div>
      <span data-testid="pair-area" {...hints.hoverArea('a', 'pair a hint')}>
        a <span aria-hidden="true" {...hints.anchor('a')} />
      </span>
      <span aria-hidden="true" {...hints.anchor('b')} />
      <button type="button" data-testid="pair-a" {...hints.focusTarget('a', 'pair a hint')}>
        a
      </button>
      <button type="button" data-testid="pair-b" {...hints.focusTarget('b', 'pair b hint')}>
        b
      </button>
      {hints.tooltip}
    </div>
  );
}

/** React-tooltip's fallback delay after a close, D + 25 ms, D computed as react-tooltip computes it */
function fallbackDelay() {
  const match = getComputedStyle(document.body).getPropertyValue('--rt-transition-show-delay').match(/^([\d.]+)(m?s)$/);
  const delay = match ? Number(match[1]) * (match[2] === 'ms' ? 1 : 1000) : 0;
  return delay + 25;
}

/** The end of a tooltip's opacity fade, as the browser reports it */
function endFade(tooltip: Element) {
  const event = new Event('transitionend', { bubbles: true });
  Object.defineProperty(event, 'propertyName', { value: 'opacity' });
  tooltip.dispatchEvent(event);
}

/**
 * Advances the fake clock. A state change made by a timer commits when the advance ends, so the
 * fallback timer react-tooltip starts on a close is due fallbackDelay() after the advance that
 * closed it
 */
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Runs every timer a close or open now pending starts: its show change, then its fallback */
const settle = async () => {
  await advance(10);
  await advance(fallbackDelay() + 10);
};
/** The one tooltip of the given text, rendered (shown or closing) */
const tooltipWith = (text: string) => screen.queryAllByRole('tooltip').find((tooltip) => tooltip.textContent === text);
const isShown = (tooltip: Element | undefined) => Boolean(tooltip?.className.includes('react-tooltip__show'));

describe('the lost reopen in react-tooltip (UI-15 S7-CP2 corrections)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Shows a by keyboard focus, then closes it by blur: its fade has started, the fallback timer is due */
  async function showThenClose() {
    render(
      <>
        <TwoHints />
        <Hints name="other" />
      </>
    );
    act(() => el('pair-a').focus());
    await advance(10);
    expect(isShown(tooltipWith('pair a hint'))).toBe(true);
    act(() => el('pair-a').blur());
    await advance(10);
    const closing = tooltipWith('pair a hint')!;
    expect(closing.className).toContain('react-tooltip__closing');
    return closing;
  }

  /** b must be shown, and still be after every timer of the old close has run */
  async function expectBShownAndKept() {
    expect(isShown(tooltipWith('pair b hint'))).toBe(true);
    await advance(fallbackDelay() + 10);
    expect(isShown(tooltipWith('pair b hint'))).toBe(true);
  }

  it('keeps a reopen whose open() is followed by the old fade’s transitionend within 10 ms', async () => {
    const closing = await showThenClose();
    act(() => {
      el('pair-b').focus();
      endFade(closing);
    });
    await advance(10);
    await expectBShownAndKept();
  });

  it('keeps a reopen whose open() is followed by react-tooltip’s fallback timer within 10 ms', async () => {
    await showThenClose();
    // The close's state commits as each advance ends: the fallback is due fallbackDelay() from here
    await advance(fallbackDelay() - 1);
    act(() => el('pair-b').focus());
    // The fallback runs now, then open()'s own timer 9 ms later
    await advance(1);
    await advance(9);
    await expectBShownAndKept();
  });

  it('reopens with the latest content: the same hint, reopened, is shown again', async () => {
    const closing = await showThenClose();
    act(() => {
      el('pair-a').focus();
      endFade(closing);
    });
    await advance(10);
    expect(isShown(tooltipWith('pair a hint'))).toBe(true);
    await advance(fallbackDelay() + 10);
    expect(isShown(tooltipWith('pair a hint'))).toBe(true);
  });

  it('never reopens a hint displaced by another tooltip before the fade’s end arrives', async () => {
    const closing = await showThenClose();
    act(() => {
      el('pair-b').focus();
      // Another tooltip claims the page, then the old fade ends
      el('other-control').focus();
      endFade(closing);
    });
    await settle();
    expect(tooltipWith('pair b hint')).toBeUndefined();
    expect(tooltipWith('pair a hint')).toBeUndefined();
    expect(isShown(tooltipWith('other hint'))).toBe(true);
  });

  it('never reopens a hint dismissed (as by opening a dialog) before the fade’s end arrives', async () => {
    const closing = await showThenClose();
    act(() => {
      el('pair-b').focus();
      dismissAllTooltips();
      endFade(closing);
    });
    await settle();
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  });

  it('never reopens a hint closed by Escape before the fade’s end arrives', async () => {
    const closing = await showThenClose();
    act(() => {
      el('pair-b').focus();
      fireEvent.keyDown(el('pair-b'), { key: 'Escape' });
      endFade(closing);
    });
    await settle();
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  });

  it('reopens nothing for a fade’s end after an ordinary close: the fade completes', async () => {
    const closing = await showThenClose();
    act(() => endFade(closing));
    await settle();
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  });

  it('reopens nothing, and throws nothing, once unmounted during the fade', async () => {
    await showThenClose();
    act(() => el('pair-b').focus());
    cleanup();
    await settle();
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  });

  it('shows a dismissed hint again on its own next focus, after its fade has ended', async () => {
    render(
      <>
        <TwoHints />
        <Hints name="other" />
      </>
    );
    act(() => el('pair-a').focus());
    await advance(10);
    act(() => el('other-control').focus());
    await settle();
    expect(tooltipWith('pair a hint')).toBeUndefined();
    act(() => el('pair-a').focus());
    await advance(10);
    expect(isShown(tooltipWith('pair a hint'))).toBe(true);
  });
});

describe('clickTarget (UI-15 S7-CP2)', () => {
  it('shows the hint on activation, never toggling it; Escape dismisses it, and activation shows it again', async () => {
    render(<Hints name="a" />);
    const button = el('a-button');
    act(() => button.focus());
    await expectShown('a hint');
    // Activation while shown keeps it shown
    fireEvent.click(button);
    fireEvent.click(button);
    await expectShown('a hint');
    expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    await expectShown('a hint');
    // Kept while the button has focus, closed as it loses it
    act(() => button.blur());
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('shows it, for a click that does not focus the button, until the pointer leaves', async () => {
    render(<Hints name="a" />);
    fireEvent.click(el('a-button'));
    await expectShown('a hint');
    fireEvent.mouseEnter(el('a-area'));
    fireEvent.mouseLeave(el('a-area'));
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });
});

/*
 * The tooltips' offset (UI-15 S7-CP2 corrections): run as Floating UI runs it, for the side tried,
 * with the anchor's and control's boxes given. The browser tests measure the real placements.
 */
describe('TOOLTIP_MIDDLEWARES: the offset clear of the control’s focus ring (UI-15 S7-CP2 corrections)', () => {
  /** Gives an element a box: top and bottom, 20 px wide */
  const place = (element: Element, top: number, bottom: number) =>
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 20, bottom - top));

  /** The gap the offset middleware leaves between the tooltip's box and the anchor, on a side */
  async function offsetFor(anchor: Element, placement: 'top' | 'bottom') {
    const floating = document.createElement('div');
    const result = await TOOLTIP_MIDDLEWARES[0].fn({
      x: 0,
      y: 0,
      initialPlacement: 'top',
      placement,
      strategy: 'fixed',
      middlewareData: {},
      rects: { reference: { x: 0, y: 0, width: 20, height: 14 }, floating: { x: 0, y: 0, width: 100, height: 30 } },
      elements: { reference: anchor, floating },
      platform: {} as never,
    });
    return Math.abs(result.y ?? 0);
  }

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('keeps 6 px from an anchor whose control is not marked', async () => {
    document.body.innerHTML = '<span id="anchor"></span>';
    const anchor = document.getElementById('anchor')!;
    place(anchor, 100, 114);
    expect(await offsetFor(anchor, 'top')).toBe(6);
    expect(await offsetFor(anchor, 'bottom')).toBe(6);
  });

  it('clears the focus-ring box of the control a selector marks, on the side tried', async () => {
    // A 14 px icon, centred beside a 24 px switch: the switch reaches 5 px beyond it on each side
    document.body.innerHTML = '<div data-tooltip-clearance=\'[role="switch"]\'><span id="anchor"></span><button role="switch"></button></div>';
    const anchor = document.getElementById('anchor')!;
    place(anchor, 100, 114);
    place(document.querySelector('[role="switch"]')!, 95, 119);
    // 7 px beyond the ring box, which reaches 5 + 4 px beyond the anchor
    expect(await offsetFor(anchor, 'top')).toBe(16);
    expect(await offsetFor(anchor, 'bottom')).toBe(16);
  });

  it('clears the anchor’s own ring when the anchor is the marked control, and an inset anchor’s control', async () => {
    document.body.innerHTML = '<label id="tile" data-tooltip-clearance=""></label><button id="custom" data-tooltip-clearance=""><span id="inner"></span></button>';
    const tile = document.getElementById('tile')!;
    place(tile, 100, 160);
    expect(await offsetFor(tile, 'top')).toBe(11);
    expect(await offsetFor(tile, 'bottom')).toBe(11);
    // Inset 6 px at the top and 30 px at the bottom of its button
    const inner = document.getElementById('inner')!;
    place(inner, 106, 142);
    place(document.getElementById('custom')!, 100, 172);
    expect(await offsetFor(inner, 'top')).toBe(17);
    expect(await offsetFor(inner, 'bottom')).toBe(41);
  });

  it('places tooltips above, falling back below only, never beside, and shifts them on screen', () => {
    expect(TOOLTIP_MIDDLEWARES.map((middleware) => middleware.name)).toEqual(['offset', 'flip', 'shift']);
    expect(TOOLTIP_MIDDLEWARES[1].options).toMatchObject({ crossAxis: false, fallbackPlacements: ['bottom'] });
    expect(TOOLTIP_MIDDLEWARES[2].options).toMatchObject({ padding: 5 });
  });
});

describe('TOOLTIP_ARROW_CLASS: the arrow in forced colours (UI-15 S7-CP2 corrections)', () => {
  it('borders the arrow’s two outer edges in CanvasText, in forced colours only', () => {
    expect(TOOLTIP_ARROW_CLASS).toBe('forced-colors:border-r forced-colors:border-b forced-colors:border-[CanvasText]');
  });

  it('is given to a hint tooltip’s arrow', async () => {
    render(<Hints name="a" />);
    fireEvent.mouseEnter(el('a-area'));
    await expectShown('a hint');
    const arrow = screen.getByRole('tooltip').querySelector<HTMLElement>('.react-tooltip-arrow')!;
    expect([...arrow.classList]).toEqual(expect.arrayContaining(['react-tooltip-arrow', ...TOOLTIP_ARROW_CLASS.split(' ')]));
  });
});
