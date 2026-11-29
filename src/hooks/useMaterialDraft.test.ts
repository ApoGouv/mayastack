// @vitest-environment happy-dom
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement, useLayoutEffect } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { nearestValidColor } from '@utils/contrastRegions';
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import type { Material } from '@utils/materials';
import {
  useMaterialDraft,
  type DraftStatus,
  type MaterialDraftEditor,
  type ProposalTicket,
  type SettledDraft,
  type Settlement,
} from './useMaterialDraft';

vi.mock('@utils/contrastRegions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/contrastRegions')>();
  return { ...actual, nearestValidColor: vi.fn(actual.nearestValidColor) };
});

const adjuster = vi.mocked(nearestValidColor);
let actualNearestValidColor: typeof nearestValidColor;
beforeAll(async () => {
  actualNearestValidColor = (await vi.importActual<typeof import('@utils/contrastRegions')>('@utils/contrastRegions'))
    .nearestValidColor;
});

// Colours, each checked against the 3:1 minimum in the first test
const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const INITIAL: Material = { background: WHITE, glyph: BLACK };
const BG_VALID: RgbColor = { r: 200, g: 200, b: 200 }; // against black: meets 3:1
const BG_LOW: RgbColor = { r: 20, g: 20, b: 20 }; // against black: below
const BG_LOW_2: RgbColor = { r: 25, g: 25, b: 25 }; // against black: below
const BG_LOW_3: RgbColor = { r: 30, g: 30, b: 30 }; // against black: below
const BG_ADJUSTED: RgbColor = { r: 120, g: 120, b: 120 }; // against black: meets 3:1
const GLYPH_VALID: RgbColor = { r: 60, g: 60, b: 60 }; // against white: meets 3:1
const GLYPH_LOW: RgbColor = { r: 240, g: 240, b: 240 }; // against white: below
const GLYPH_ADJUSTED: RgbColor = { r: 100, g: 100, b: 100 }; // against white: meets 3:1
const OTHER_MATERIAL: Material = { background: { r: 10, g: 20, b: 30 }, glyph: { r: 240, g: 230, b: 220 } };

// A manual frame queue: every scheduled callback is kept with its handle, and a cancelled one
// can still be invoked by hand, as a late or mocked callback might be
interface QueuedFrame {
  handle: number;
  callback: FrameRequestCallback;
  cancelled: boolean;
  ran: boolean;
}
let frames: QueuedFrame[] = [];
const requestFrame = vi.fn((callback: FrameRequestCallback) => {
  const handle = frames.length + 1;
  frames.push({ handle, callback, cancelled: false, ran: false });
  return handle;
});
const cancelFrame = vi.fn((handle: number) => {
  const frame = frames.find((f) => f.handle === handle);
  if (frame) frame.cancelled = true;
});

/** Runs every frame that is neither cancelled nor run yet, as the browser would */
const flushFrames = () =>
  act(() => {
    for (const frame of frames.filter((f) => !f.cancelled && !f.ran)) {
      frame.ran = true;
      frame.callback(0);
    }
  });
/** Invokes a frame's callback whatever its state */
const invoke = (frame: QueuedFrame) => act(() => frame.callback(0));
const liveFrames = () => frames.filter((f) => !f.cancelled && !f.ran);

beforeEach(() => {
  frames = [];
  requestFrame.mockClear();
  cancelFrame.mockClear();
  vi.stubGlobal('requestAnimationFrame', requestFrame);
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
  adjuster.mockReset();
  adjuster.mockImplementation(actualNearestValidColor);
});

afterEach(() => {
  cleanup(); // unmount while the frame stubs are still in place
  vi.unstubAllGlobals();
});

const setup = (initial: Material = INITIAL) =>
  renderHook((props: { initial: Material }) => useMaterialDraft(props.initial), { initialProps: { initial } });

const turnOnAdjustment = (editor: () => MaterialDraftEditor) => act(() => editor().setAdjust(true));

const propose = (
  editor: () => MaterialDraftEditor,
  ...args: Parameters<MaterialDraftEditor['propose']>
): ProposalTicket => {
  let ticket: ProposalTicket | undefined;
  act(() => {
    ticket = editor().propose(...args);
  });
  return ticket!;
};

/** Records the draft at every committed render */
function useLoggedDraft(initial: Material, log: Material[]) {
  const editor = useMaterialDraft(initial);
  useLayoutEffect(() => {
    log.push(editor.draft);
  });
  return editor;
}

describe('test colours', () => {
  it('sit on the intended side of 3:1', () => {
    for (const c of [BG_VALID, BG_ADJUSTED]) expect(contrastRatio(c, BLACK)).toBeGreaterThanOrEqual(3);
    for (const c of [BG_LOW, BG_LOW_2, BG_LOW_3]) expect(contrastRatio(c, BLACK)).toBeLessThan(3);
    for (const c of [GLYPH_VALID, GLYPH_ADJUSTED]) expect(contrastRatio(c, WHITE)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(GLYPH_LOW, WHITE)).toBeLessThan(3);
  });
});

describe('useMaterialDraft: initial state', () => {
  it('starts from the given material, with adjustment off, no status and replacement 0', () => {
    const { result } = setup();
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.baseline).toEqual(INITIAL);
    expect(result.current.adjust).toBe(false);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(0);
  });

  it('takes a frozen copy as the baseline and ignores later changes to the argument', () => {
    const initial = { background: { ...WHITE }, glyph: { ...BLACK } };
    const { result, rerender } = setup(initial);
    const { baseline } = result.current;
    expect(Object.isFrozen(baseline)).toBe(true);
    expect(Object.isFrozen(baseline.background)).toBe(true);
    expect(Object.isFrozen(baseline.glyph)).toBe(true);

    initial.background.r = 1; // the caller's object changes
    rerender({ initial: OTHER_MATERIAL }); // and so does the argument
    expect(result.current.baseline).toBe(baseline);
    expect(result.current.baseline).toEqual(INITIAL);
    expect(result.current.draft).toEqual(INITIAL);
  });

  it('copies only the colours of a preset-like material', () => {
    const { result } = setup({ id: 'x', name: 'X', background: { ...WHITE, a: 1 }, glyph: BLACK } as Material);
    expect(result.current.baseline).toEqual(INITIAL);
  });

  it('rejects an invalid initial material with a RangeError', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => setup({ background: { r: 1.5, g: 0, b: 0 }, glyph: BLACK })).toThrow(RangeError);
      expect(() => setup({ background: { ...WHITE, a: 0.5 }, glyph: BLACK } as Material)).toThrow(RangeError);
    } finally {
      quiet.mockRestore();
    }
  });
});

describe('useMaterialDraft: proposals', () => {
  it('accepts a valid proposal synchronously, without the utility or a frame', () => {
    const { result } = setup();
    const ticket = propose(() => result.current, 'background', BG_VALID, 'range');
    expect(ticket).toEqual({
      id: 1,
      outcome: 'accepted',
      settlement: { id: 1, role: 'background', source: 'range', outcome: 'accepted', proposal: BG_VALID, result: BG_VALID },
    });
    expect(result.current.draft).toEqual({ background: BG_VALID, glyph: BLACK });
    expect(result.current.status.background).toEqual(ticket.outcome === 'accepted' ? ticket.settlement : null);
    expect(result.current.status.glyph).toBeNull();
    expect(adjuster).not.toHaveBeenCalled();
    expect(requestFrame).not.toHaveBeenCalled();
  });

  it('rejects a low proposal synchronously in reject mode, without the utility, keeping the draft', () => {
    const { result } = setup();
    const ticket = propose(() => result.current, 'glyph', GLYPH_LOW, 'hex');
    expect(ticket).toEqual({
      id: 1,
      outcome: 'rejected',
      settlement: { id: 1, role: 'glyph', source: 'hex', outcome: 'rejected', proposal: GLYPH_LOW },
    });
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.glyph?.outcome).toBe('rejected');
    expect(adjuster).not.toHaveBeenCalled();
    expect(requestFrame).not.toHaveBeenCalled();
  });

  it('does not copy the caller’s colour object into the draft', () => {
    const { result } = setup();
    const color = { ...BG_VALID };
    propose(() => result.current, 'background', color, 'range');
    color.r = 0;
    expect(result.current.draft.background).toEqual(BG_VALID);
    expect(Object.isFrozen(result.current.draft.background)).toBe(true);
  });

  it('in adjust mode, changes nothing before the frame, then commits the adjusted colour', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    const ticket = propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);

    expect(ticket).toEqual({ id: 1, outcome: 'pending' });
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.background).toBeNull();
    expect(adjuster).not.toHaveBeenCalled();
    expect(onSettle).not.toHaveBeenCalled();
    expect(liveFrames()).toHaveLength(1);

    flushFrames();
    const expected = { id: 1, role: 'background', source: 'surface', outcome: 'adjusted', proposal: BG_LOW, result: BG_ADJUSTED };
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledWith(BG_LOW, BLACK);
    expect(result.current.draft).toEqual({ background: BG_ADJUSTED, glyph: BLACK });
    expect(result.current.status.background).toEqual(expected);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledWith(expected);
  });

  it('with the real utility, commits a colour that meets 3:1 against the other colour', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range');
    flushFrames();
    expect(result.current.status.glyph?.outcome).toBe('adjusted');
    expect(contrastRatio(result.current.draft.glyph, WHITE)).toBeGreaterThanOrEqual(3);
    expect(result.current.draft.background).toEqual(WHITE);
  });

  it('still accepts a valid proposal synchronously in adjust mode, without the utility', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const ticket = propose(() => result.current, 'glyph', GLYPH_VALID, 'range');
    expect(ticket.outcome).toBe('accepted');
    expect(result.current.draft.glyph).toEqual(GLYPH_VALID);
    expect(adjuster).not.toHaveBeenCalled();
    expect(requestFrame).not.toHaveBeenCalled();
  });

  it('processes only the latest of three proposals in one frame, with one utility call', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settles = [vi.fn(), vi.fn(), vi.fn()];
    act(() => {
      result.current.propose('background', BG_LOW, 'surface', settles[0]);
      result.current.propose('background', BG_LOW_2, 'surface', settles[1]);
      result.current.propose('background', BG_LOW_3, 'surface', settles[2]);
    });
    expect(liveFrames()).toHaveLength(1);
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledWith(BG_LOW_3, BLACK);
    expect(settles[0]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'superseded' }));
    expect(settles[1]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'superseded' }));
    expect(settles[2]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 3, outcome: 'adjusted' }));
    expect(result.current.status.background?.id).toBe(3);
  });

  it('measures each colour against the other: background against glyph, glyph against background', () => {
    // The hook passes frozen copies, so the proposal is recognised by value
    adjuster.mockImplementation((proposal) => (proposal.r === BG_LOW.r ? BG_ADJUSTED : GLYPH_ADJUSTED));
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'background', BG_LOW, 'range');
    flushFrames();
    expect(adjuster).toHaveBeenLastCalledWith(expect.objectContaining(BG_LOW), BLACK);
    // The glyph is now measured against the committed background
    propose(() => result.current, 'glyph', { r: 110, g: 110, b: 110 }, 'range'); // below 3:1 against BG_ADJUSTED
    flushFrames();
    expect(adjuster).toHaveBeenLastCalledWith({ r: 110, g: 110, b: 110 }, BG_ADJUSTED);
  });

  it('measures a waiting proposal against the counterpart committed before it was made', () => {
    adjuster.mockReturnValue(WHITE);
    const { result } = setup();
    propose(() => result.current, 'glyph', GLYPH_VALID, 'range'); // committed before the proposal waits
    turnOnAdjustment(() => result.current);
    const low = { r: 70, g: 70, b: 70 }; // below 3:1 against GLYPH_VALID
    expect(contrastRatio(low, GLYPH_VALID)).toBeLessThan(3);
    propose(() => result.current, 'background', low, 'range');
    flushFrames();
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(low, GLYPH_VALID);
    expect(result.current.draft).toEqual({ background: WHITE, glyph: GLYPH_VALID });
  });

  it('settles failed and keeps the draft when the utility throws', () => {
    adjuster.mockImplementation(() => {
      throw new Error('no colour');
    });
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'range', onSettle);
    flushFrames();
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.background).toEqual({ id: 1, role: 'background', source: 'range', outcome: 'failed', proposal: BG_LOW });
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'failed' }));
  });

  it.each([
    ['a colour still below 3:1', BG_LOW_3],
    ['an invalid colour', { r: 255.5, g: 255, b: 255 }],
  ])('settles failed and keeps the draft when the utility returns %s', (_, returned) => {
    adjuster.mockReturnValue(returned);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'range', onSettle);
    flushFrames();
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.background?.outcome).toBe('failed');
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'failed' }));
  });

  it.each([
    ['an unknown role', ['border', BG_VALID, 'range']],
    ['an unknown source', ['background', BG_VALID, 'keyboard']],
    ['a fractional channel', ['background', { r: 200.5, g: 200, b: 200 }, 'range']],
    ['a translucent colour', ['background', { ...BG_VALID, a: 0.5 }, 'range']],
    ['a colour with another field', ['background', { ...BG_VALID, x: 1 }, 'range']],
  ])('rejects %s with a RangeError, changing nothing and keeping a waiting proposal', (_, args) => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range', onSettle);
    act(() => {
      expect(() => (result.current.propose as (...a: unknown[]) => unknown)(...args)).toThrow(RangeError);
    });
    expect(onSettle).not.toHaveBeenCalled();
    expect(cancelFrame).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    // The waiting proposal is still the one processed, and the next id was not used up
    adjuster.mockReturnValue(GLYPH_ADJUSTED);
    flushFrames();
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'adjusted' }));
    expect(propose(() => result.current, 'background', BG_VALID, 'range').id).toBe(2);
  });
});

describe('useMaterialDraft: synchronous proposals never call onSettle', () => {
  it.each([
    ['acceptance', 'background', BG_VALID, 'accepted'],
    ['rejection', 'glyph', GLYPH_LOW, 'rejected'],
  ] as const)('%s returns its settlement in the ticket, and the callback is never called', (_, role, color, outcome) => {
    const { result } = setup();
    const onSettle = vi.fn();
    const ticket = propose(() => result.current, role, color, 'range', onSettle);
    expect(ticket.outcome).toBe(outcome);
    expect(ticket.outcome !== 'pending' && ticket.settlement).toEqual(expect.objectContaining({ id: 1, role, outcome }));
    flushFrames();
    expect(onSettle).not.toHaveBeenCalled();
    // Nor by any later activity: a pending proposal, its frame, a replacement
    act(() => result.current.setAdjust(true));
    propose(() => result.current, role === 'background' ? 'glyph' : 'background', role === 'background' ? GLYPH_LOW : BG_LOW, 'range');
    flushFrames();
    act(() => result.current.resetToBaseline());
    expect(onSettle).not.toHaveBeenCalled();
  });
});

describe('useMaterialDraft: frame ownership', () => {
  it('a cancelled callback invoked late cannot take a newer proposal, which is processed exactly once', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn();
    const settleB = vi.fn();

    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    const frameA = frames[0];
    propose(() => result.current, 'background', BG_LOW_2, 'surface', settleB);
    const frameB = frames[1];
    expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(frameA.handle);
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'superseded' }));

    // A's callback runs anyway: it touches nothing
    invoke(frameA);
    expect(adjuster).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.background).toBeNull();
    expect(settleB).not.toHaveBeenCalled();
    expect(frameB.cancelled).toBe(false); // B is still waiting, with its own frame

    // B's own frame processes it exactly once
    invoke(frameB);
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(BG_LOW_2, BLACK);
    expect(settleB).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'adjusted' }));

    // Both callbacks again: still one call each
    invoke(frameA);
    invoke(frameB);
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(settleA).toHaveBeenCalledTimes(1);
    expect(settleB).toHaveBeenCalledTimes(1);
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);
  });

  it('a late callback cannot take a proposal made after its own was superseded by the other field', () => {
    adjuster.mockReturnValue(GLYPH_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'background', BG_LOW, 'surface');
    const frameA = frames[0];
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range');
    invoke(frameA);
    expect(adjuster).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(INITIAL);
    flushFrames();
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(GLYPH_LOW, WHITE);
  });
});

describe('useMaterialDraft: adjustment switched off while a proposal waits', () => {
  it('cancels its frame, settles it rejected once, records the status, and a late callback does nothing', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    const frame = frames[0];

    act(() => result.current.setAdjust(false));
    const expected = { id: 1, role: 'background', source: 'surface', outcome: 'rejected', proposal: BG_LOW };
    expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(frame.handle);
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expected);
    expect(result.current.status.background).toEqual(expected);
    expect(result.current.adjust).toBe(false);
    expect(result.current.draft).toEqual(INITIAL);

    invoke(frame);
    expect(adjuster).not.toHaveBeenCalled();
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status.background).toEqual(expected);
  });

  it('never changes the draft, and writes nothing to storage', () => {
    localStorage.clear();
    sessionStorage.clear();
    const { result } = setup();
    act(() => result.current.setAdjust(true));
    expect(result.current.adjust).toBe(true);
    act(() => result.current.setAdjust(false));
    act(() => result.current.setAdjust(false));
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('useMaterialDraft: supersession', () => {
  it('within one field: the older proposal is told superseded, never commits and never enters status', () => {
    adjuster.mockReturnValue(GLYPH_ADJUSTED);
    const { result } = setup();
    propose(() => result.current, 'glyph', GLYPH_VALID, 'range'); // status before: id 1
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'surface', settleA);
    propose(() => result.current, 'glyph', { r: 50, g: 50, b: 50 }, 'surface'); // valid: accepted at once
    expect(settleA).toHaveBeenCalledExactlyOnceWith({ id: 2, role: 'glyph', source: 'surface', outcome: 'superseded', proposal: GLYPH_LOW });
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
    expect(result.current.draft.glyph).toEqual({ r: 50, g: 50, b: 50 });
    expect(result.current.status.glyph?.id).toBe(3);
  });

  // Each colour is chosen for the counterpart it meets at that step; the test checks the "low" ones
  it.each([
    ['background then glyph', 'background', BG_LOW, BG_VALID, 'glyph', GLYPH_VALID, GLYPH_LOW, GLYPH_ADJUSTED, { r: 110, g: 110, b: 110 }, WHITE],
    ['glyph then background', 'glyph', GLYPH_LOW, GLYPH_VALID, 'background', BG_VALID, BG_LOW, WHITE, GLYPH_LOW, GLYPH_ADJUSTED],
  ] as const)(
    'across fields, %s: the waiting proposal is superseded, its status kept, and its field can propose again',
    (_, first, firstLow, firstValid, second, secondValid, secondLow, secondAdjusted, laterLow, laterAdjusted) => {
      adjuster.mockImplementation(() => secondAdjusted);
      const { result } = setup();
      // An earlier settled status for the first field
      const earlier = propose(() => result.current, first, firstValid, 'range');
      const earlierStatus = result.current.status[first];
      expect(earlierStatus?.id).toBe(earlier.id);

      turnOnAdjustment(() => result.current);
      const settleFirst = vi.fn<(s: Settlement) => void>();
      const pending = propose(() => result.current, first, firstLow, 'surface', settleFirst);
      expect(pending.outcome).toBe('pending');

      // The other field proposes, synchronously valid
      const other = propose(() => result.current, second, secondValid, 'range');
      expect(other.outcome).toBe('accepted');
      expect(settleFirst).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: pending.id, outcome: 'superseded' }));
      expect(result.current.status[first]).toBe(earlierStatus);
      expect(result.current.draft[first]).toEqual(firstValid);
      flushFrames();
      expect(adjuster).not.toHaveBeenCalled();
      expect(settleFirst).toHaveBeenCalledTimes(1);

      // The same with a pending proposal from the other field
      const settleAgain = vi.fn();
      propose(() => result.current, first, firstLow, 'surface', settleAgain);
      const settleSecond = vi.fn();
      propose(() => result.current, second, secondLow, 'range', settleSecond);
      expect(settleAgain).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'superseded' }));
      flushFrames();
      expect(settleSecond).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'adjusted', result: secondAdjusted }));
      expect(result.current.status[first]).toBe(earlierStatus);
      expect(result.current.draft[first]).toEqual(firstValid);

      // The superseded field proposes again: synchronously, then pending and flushed
      const sync = propose(() => result.current, first, firstValid, 'hex');
      expect(sync.outcome).toBe('accepted');
      expect(result.current.status[first]?.id).toBe(sync.id);

      adjuster.mockImplementation(() => laterAdjusted);
      expect(contrastRatio(laterLow, result.current.draft[second])).toBeLessThan(3);
      const settleLater = vi.fn();
      const later = propose(() => result.current, first, laterLow, 'surface', settleLater);
      expect(later.outcome).toBe('pending');
      flushFrames();
      expect(settleLater).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id: later.id, outcome: 'adjusted', result: laterAdjusted }),
      );
      expect(result.current.status[first]?.id).toBe(later.id);
      expect(result.current.draft[first]).toEqual(laterAdjusted);
    },
  );
});

describe('useMaterialDraft: status ordering', () => {
  it('keeps the highest id per role after mixed proposals in one act', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settled: Settlement[] = [];
    act(() => {
      result.current.propose('background', BG_VALID, 'range'); // 1 accepted
      result.current.propose('background', BG_LOW, 'surface', (s) => settled.push(s)); // 2 pending
      result.current.propose('glyph', GLYPH_VALID, 'range'); // 3 accepted; supersedes 2
      result.current.propose('background', BG_LOW_2, 'surface', (s) => settled.push(s)); // 4 pending
      result.current.propose('glyph', { r: 50, g: 50, b: 50 }, 'hex'); // 5 accepted; supersedes 4
      result.current.setAdjust(false);
      result.current.propose('background', BG_LOW_3, 'range'); // 6 rejected
    });
    flushFrames();
    expect(settled.map((s) => [s.id, s.outcome])).toEqual([
      [2, 'superseded'],
      [4, 'superseded'],
    ]);
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 6, outcome: 'rejected' }));
    expect(result.current.status.glyph).toEqual(expect.objectContaining({ id: 5, outcome: 'accepted' }));
    expect(result.current.draft).toEqual({ background: BG_VALID, glyph: { r: 50, g: 50, b: 50 } });
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('a cancelled callback invoked after a newer settlement changes neither status nor draft', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'background', BG_LOW, 'surface'); // 1 pending
    const frameA = frames[0];
    propose(() => result.current, 'background', BG_VALID, 'range'); // 2 accepted
    const newer = result.current.status.background;
    expect(newer?.id).toBe(2);
    invoke(frameA);
    expect(result.current.status.background).toBe(newer);
    expect(result.current.draft.background).toEqual(BG_VALID);
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('a later rejection replaces an earlier acceptance in the status, while the draft keeps the accepted colour', () => {
    const { result } = setup();
    propose(() => result.current, 'background', BG_VALID, 'range');
    propose(() => result.current, 'background', BG_LOW, 'range');
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 2, outcome: 'rejected' }));
    expect(result.current.draft.background).toEqual(BG_VALID);
  });
});

describe('useMaterialDraft: replacement and reset', () => {
  it('resetToBaseline restores both colours in one committed render', () => {
    const log: Material[] = [];
    const { result } = renderHook(() => useLoggedDraft(INITIAL, log));
    propose(() => result.current, 'background', BG_VALID, 'range');
    propose(() => result.current, 'glyph', GLYPH_VALID, 'range');
    expect(result.current.draft).toEqual({ background: BG_VALID, glyph: GLYPH_VALID });

    const before = log.length;
    act(() => result.current.resetToBaseline());
    expect(log.slice(before)).toEqual([INITIAL]); // one commit, never one colour restored alone
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(1);
  });

  it('replaceDraft replaces both colours in one committed render, frozen, clearing the status', () => {
    const log: Material[] = [];
    const { result } = renderHook(() => useLoggedDraft(INITIAL, log));
    propose(() => result.current, 'background', BG_VALID, 'range');
    const before = log.length;
    act(() => result.current.replaceDraft(OTHER_MATERIAL));
    expect(log.slice(before)).toEqual([OTHER_MATERIAL]);
    expect(Object.isFrozen(result.current.draft.background)).toBe(true);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(1);
    // Proposals are now measured against the replaced pair
    const ticket = propose(() => result.current, 'glyph', { r: 20, g: 30, b: 40 }, 'range');
    expect(ticket.outcome).toBe('rejected');
  });

  it('reset while a proposal waits: it is superseded, and its late callback cannot overwrite the restored pair', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    propose(() => result.current, 'glyph', GLYPH_VALID, 'range');
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', { r: 70, g: 70, b: 70 }, 'surface', onSettle);
    const frame = frames[0];

    act(() => result.current.resetToBaseline());
    expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(frame.handle);
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'superseded' }));
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(1);
    expect(result.current.adjust).toBe(true); // reset keeps the toggle

    invoke(frame);
    expect(adjuster).not.toHaveBeenCalled();
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
  });

  it('replaceDraft while a proposal waits: superseded, and the late callback commits nothing', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range', onSettle);
    const frame = frames[0];
    act(() => result.current.replaceDraft(OTHER_MATERIAL));
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'superseded' }));
    invoke(frame);
    expect(adjuster).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(OTHER_MATERIAL);
  });

  it.each([
    ['a fractional channel', { background: { r: 1.5, g: 0, b: 0 }, glyph: BLACK }],
    ['a translucent colour', { background: WHITE, glyph: { ...BLACK, a: 0.5 } }],
    ['a missing colour', { background: WHITE }],
    ['a colour with another field', { background: { ...WHITE, x: 1 }, glyph: BLACK }],
  ])('an invalid replacement (%s) throws a RangeError and changes nothing', (_, material) => {
    const { result } = setup();
    propose(() => result.current, 'background', BG_VALID, 'range');
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range', onSettle);
    const draft = result.current.draft;
    const status = result.current.status;

    act(() => {
      expect(() => result.current.replaceDraft(material as Material)).toThrow(RangeError);
    });
    expect(result.current.draft).toBe(draft);
    expect(result.current.status).toBe(status);
    expect(result.current.replacementId).toBe(0);
    expect(onSettle).not.toHaveBeenCalled();
    expect(cancelFrame).not.toHaveBeenCalled();
    expect(liveFrames()).toHaveLength(1); // the waiting proposal is untouched
  });
});

describe('useMaterialDraft: unmount', () => {
  it('cancels a waiting proposal without any callback, and its late callback commits nothing', () => {
    const { result, unmount } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    const frame = frames[0];
    const last = result.current;

    unmount();
    expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(frame.handle);
    expect(onSettle).not.toHaveBeenCalled();

    invoke(frame);
    expect(adjuster).not.toHaveBeenCalled();
    expect(onSettle).not.toHaveBeenCalled();
    expect(result.current).toBe(last); // no render after unmount
    expect(result.current.draft).toEqual(INITIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
  });

  it('works under Strict Mode: nothing is dropped by the simulated remount', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = renderHook(() => useMaterialDraft(INITIAL), { reactStrictMode: true });
    expect(cancelFrame).not.toHaveBeenCalled();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    flushFrames();
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'adjusted' }));
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);
  });
});

describe('useMaterialDraft: fresh sessions', () => {
  function SessionEditor({ applied, onRender }: { applied: Material; onRender: (editor: MaterialDraftEditor) => void }) {
    onRender(useMaterialDraft(applied));
    return null;
  }
  function Session({ open, applied, onRender }: { open: boolean; applied: Material; onRender: (editor: MaterialDraftEditor) => void }) {
    return open ? createElement(SessionEditor, { applied, onRender }) : null;
  }

  it('takes the pair applied at each opening as the baseline, with adjustment off again', () => {
    let editor: MaterialDraftEditor | null = null;
    const onRender = (e: MaterialDraftEditor) => {
      editor = e;
    };
    const current = () => editor as unknown as MaterialDraftEditor;
    const view = render(createElement(Session, { open: true, applied: INITIAL, onRender }));
    act(() => current().setAdjust(true));
    propose(current, 'background', BG_VALID, 'range');
    expect(current().draft.background).toEqual(BG_VALID);

    view.rerender(createElement(Session, { open: false, applied: INITIAL, onRender }));
    view.rerender(createElement(Session, { open: true, applied: OTHER_MATERIAL, onRender }));
    expect(current().baseline).toEqual(OTHER_MATERIAL);
    expect(current().draft).toEqual(OTHER_MATERIAL);
    expect(current().adjust).toBe(false);
    expect(current().status).toEqual({ background: null, glyph: null });
    expect(current().replacementId).toBe(0);
  });
});

describe('useMaterialDraft: callbacks re-entering the editor (Checkpoint 2a)', () => {
  /** Records ticket returns and callbacks, so a callback before its own ticket can be detected */
  const eventLog = () => {
    const events: string[] = [];
    return {
      events,
      ticket: (t: ProposalTicket) => {
        events.push(`ticket:${t.id}`);
        return t;
      },
      settled: (s: Settlement) => {
        events.push(`settle:${s.id}:${s.outcome}`);
      },
      /** Every settlement comes after its own ticket */
      assertTicketsFirst: () => {
        events.forEach((event, index) => {
          const match = /^settle:(\d+):/.exec(event);
          if (match) expect(events.slice(0, index)).toContain(`ticket:${match[1]}`);
        });
      },
    };
  };

  it('propose from a superseded callback: the nested waiting proposal is superseded once, and the outer one wins', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const log = eventLog();
    const settleC = vi.fn(log.settled);
    let ticketC: ProposalTicket | undefined;
    const settleA = vi.fn((s: Settlement) => {
      log.settled(s);
      if (s.outcome === 'superseded') ticketC = log.ticket(result.current.propose('background', BG_LOW_3, 'surface', settleC));
    });
    const settleB = vi.fn(log.settled);

    log.ticket(propose(() => result.current, 'background', BG_LOW, 'surface', settleA));
    const ticketB = log.ticket(propose(() => result.current, 'background', BG_LOW_2, 'surface', settleB));

    expect(ticketC).toEqual({ id: 2, outcome: 'pending' });
    expect(ticketB).toEqual({ id: 3, outcome: 'pending' });
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'superseded' }));
    expect(settleC).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'superseded' }));
    expect(liveFrames()).toHaveLength(1);

    flushFrames();
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(BG_LOW_2, BLACK);
    expect(settleB).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 3, outcome: 'adjusted' }));
    expect(settleA).toHaveBeenCalledTimes(1);
    expect(settleC).toHaveBeenCalledTimes(1);
    expect(result.current.status.background?.id).toBe(3);
    expect(result.current.draft).toEqual({ background: BG_ADJUSTED, glyph: BLACK });
    log.assertTicketsFirst();
  });

  it('propose from a superseded callback, synchronous for the other colour: the outer proposal is measured against it', () => {
    adjuster.mockReturnValue(WHITE);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    let nested: ProposalTicket | undefined;
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome === 'superseded') nested = result.current.propose('glyph', GLYPH_VALID, 'range');
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    const low = { r: 70, g: 70, b: 70 }; // below 3:1 against both BLACK and GLYPH_VALID, so it waits either way
    const ticketB = propose(() => result.current, 'background', low, 'surface');

    expect(nested).toEqual(expect.objectContaining({ id: 2, outcome: 'accepted' }));
    expect(ticketB).toEqual({ id: 3, outcome: 'pending' });
    flushFrames();
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(low, GLYPH_VALID); // the nested colour, not BLACK
    expect(result.current.draft).toEqual({ background: WHITE, glyph: GLYPH_VALID });
    expect(result.current.status.glyph).toEqual(expect.objectContaining({ id: 2, outcome: 'accepted' }));
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 3, outcome: 'adjusted' }));
  });

  it('propose from a callback during replaceDraft: the replacement still supersedes it and applies last', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleNested = vi.fn();
    const nested: ProposalTicket[] = [];
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome !== 'superseded') return;
      nested.push(result.current.propose('glyph', GLYPH_VALID, 'range')); // synchronous
      nested.push(result.current.propose('background', BG_LOW, 'surface', settleNested)); // waits
    });
    propose(() => result.current, 'glyph', GLYPH_LOW, 'surface', settleA);

    act(() => result.current.replaceDraft(OTHER_MATERIAL));
    expect(nested.map((t) => t.outcome)).toEqual(['accepted', 'pending']);
    expect(settleA).toHaveBeenCalledTimes(1);
    expect(settleNested).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: nested[1].id, outcome: 'superseded' }));
    expect(liveFrames()).toHaveLength(0);
    expect(result.current.draft).toEqual(OTHER_MATERIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(1);
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(OTHER_MATERIAL);
  });

  it('replaceDraft from a superseded callback: the outer proposal is measured against the replaced pair', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome === 'superseded') result.current.replaceDraft(OTHER_MATERIAL);
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    // White glyphs fail against the white background, and pass against the replaced dark one
    const ticket = propose(() => result.current, 'glyph', WHITE, 'hex');
    expect(ticket.outcome).toBe('accepted');
    expect(result.current.replacementId).toBe(1);
    expect(result.current.draft).toEqual({ background: OTHER_MATERIAL.background, glyph: WHITE });
    expect(result.current.status).toEqual({
      background: null,
      glyph: expect.objectContaining({ id: ticket.id, outcome: 'accepted' }),
    });
    expect(liveFrames()).toHaveLength(0);
  });

  it('setAdjust(false) from a superseded callback: the outer low proposal is rejected and never waits', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome === 'superseded') result.current.setAdjust(false);
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    const ticket = propose(() => result.current, 'background', BG_LOW_2, 'surface');
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'superseded' }));
    expect(ticket).toEqual(expect.objectContaining({ id: 2, outcome: 'rejected' }));
    expect(result.current.adjust).toBe(false);
    expect(liveFrames()).toHaveLength(0);
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 2, outcome: 'rejected' }));
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('setAdjust(false) switches adjustment off before the rejected callback, so proposals made there cannot wait', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const nested: ProposalTicket[] = [];
    const outcomes: string[] = [];
    const settleA = vi.fn((s: Settlement) => {
      outcomes.push(s.outcome);
      nested.push(result.current.propose('glyph', GLYPH_LOW, 'range')); // low: rejected, not waiting
      nested.push(result.current.propose('glyph', GLYPH_VALID, 'range')); // valid: accepted
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);

    act(() => result.current.setAdjust(false));
    expect(outcomes).toEqual(['rejected']);
    expect(nested.map((t) => [t.id, t.outcome])).toEqual([
      [2, 'rejected'],
      [3, 'accepted'],
    ]);
    expect(liveFrames()).toHaveLength(0);
    expect(result.current.adjust).toBe(false);
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 1, outcome: 'rejected' }));
    expect(result.current.status.glyph).toEqual(expect.objectContaining({ id: 3, outcome: 'accepted' }));
    expect(result.current.draft).toEqual({ background: WHITE, glyph: GLYPH_VALID });
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('a nested setAdjust(true) in the rejected callback wins, and a proposal made after it waits and settles once', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleNested = vi.fn();
    let nested: ProposalTicket | undefined;
    const settleA = vi.fn(() => {
      result.current.setAdjust(true);
      nested = result.current.propose('background', BG_LOW_2, 'surface', settleNested);
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);

    act(() => result.current.setAdjust(false));
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'rejected' }));
    expect(nested).toEqual({ id: 2, outcome: 'pending' });
    expect(result.current.adjust).toBe(true);
    expect(liveFrames()).toHaveLength(1);
    expect(settleNested).not.toHaveBeenCalled();

    flushFrames();
    expect(settleNested).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'adjusted' }));
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);
  });

  it('propose from a frame callback: the slot is already empty, and the new proposal works normally', () => {
    // The hook passes frozen copies, so proposals are recognised by value
    adjuster.mockImplementation((proposal) => (proposal.r === BG_LOW.r ? BG_ADJUSTED : WHITE));
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleNested = vi.fn();
    let nested: ProposalTicket | undefined;
    const grey = { r: 150, g: 150, b: 150 }; // below 3:1 against BG_ADJUSTED
    expect(contrastRatio(grey, BG_ADJUSTED)).toBeLessThan(3);
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome === 'adjusted') nested = result.current.propose('glyph', grey, 'range', settleNested);
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    flushFrames();
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'adjusted' }));
    expect(nested).toEqual({ id: 2, outcome: 'pending' });
    flushFrames();
    expect(settleNested).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'adjusted' }));
    expect(result.current.draft).toEqual({ background: BG_ADJUSTED, glyph: WHITE });
  });

  it('replaceDraft from a frame callback: the replacement applies after the settlement', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn(() => result.current.replaceDraft(OTHER_MATERIAL));
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    flushFrames();
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'adjusted' }));
    expect(result.current.draft).toEqual(OTHER_MATERIAL);
    expect(result.current.status).toEqual({ background: null, glyph: null });
    expect(result.current.replacementId).toBe(1);
  });
});

describe('useMaterialDraft: callback exceptions (Checkpoint 2a)', () => {
  it('a throwing superseded callback is reported; the drain and the outer proposal still complete', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const failure = new Error('callback failed');
    const settleC = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', (s) => {
      if (s.outcome !== 'superseded') return;
      result.current.propose('background', BG_LOW_2, 'surface', settleC); // a second waiting proposal for the same drain
      throw failure;
    });

    let ticket: ProposalTicket | undefined;
    expect(() => {
      ticket = propose(() => result.current, 'background', BG_LOW_3, 'surface');
    }).not.toThrow();
    expect(ticket).toEqual({ id: 3, outcome: 'pending' });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(settleC).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'superseded' }));
    expect(liveFrames()).toHaveLength(1);
  });

  it('a throwing callback in a frame is reported after the commit and status are applied', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const failure = new Error('callback failed');
    propose(() => result.current, 'background', BG_LOW, 'surface', () => {
      throw failure;
    });
    expect(() => flushFrames()).not.toThrow();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 1, outcome: 'adjusted' }));
    expect(propose(() => result.current, 'glyph', BLACK, 'range').outcome).toBe('accepted'); // meets 3:1 against BG_ADJUSTED
  });

  it('a throwing rejected callback in setAdjust(false) is reported; adjustment is off and the status recorded', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const failure = new Error('callback failed');
    propose(() => result.current, 'background', BG_LOW, 'surface', () => {
      throw failure;
    });
    expect(() => act(() => result.current.setAdjust(false))).not.toThrow();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(result.current.adjust).toBe(false);
    expect(result.current.status.background).toEqual(expect.objectContaining({ id: 1, outcome: 'rejected' }));
    expect(liveFrames()).toHaveLength(0);
  });

  it('without reportError, the exception is rethrown asynchronously, not from the operation', () => {
    vi.stubGlobal('reportError', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const { result } = setup();
      turnOnAdjustment(() => result.current);
      const failure = new Error('callback failed');
      propose(() => result.current, 'background', BG_LOW, 'surface', () => {
        throw failure;
      });
      let ticket: ProposalTicket | undefined;
      expect(() => {
        ticket = propose(() => result.current, 'background', BG_LOW_2, 'surface');
      }).not.toThrow();
      expect(ticket).toEqual({ id: 2, outcome: 'pending' });
      expect(() => vi.runAllTimers()).toThrow(failure);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useMaterialDraft: after unmount (Checkpoint 2a)', () => {
  it('every operation throws a plain Error, scheduling, changing and calling nothing', () => {
    const { result, unmount } = setup();
    act(() => result.current.setAdjust(true));
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    const stale = result.current;
    unmount();
    expect(onSettle).not.toHaveBeenCalled();
    const requested = requestFrame.mock.calls.length;

    const calls: [string, () => unknown][] = [
      ['propose (low)', () => stale.propose('background', BG_LOW_2, 'surface', onSettle)],
      ['propose (valid)', () => stale.propose('background', BG_VALID, 'range', onSettle)],
      ['replaceDraft', () => stale.replaceDraft(OTHER_MATERIAL)],
      ['resetToBaseline', () => stale.resetToBaseline()],
      ['setAdjust(false)', () => stale.setAdjust(false)],
      ['setAdjust(true)', () => stale.setAdjust(true)],
    ];
    for (const [name, call] of calls) {
      let thrown: unknown;
      try {
        call();
      } catch (error) {
        thrown = error;
      }
      expect(thrown, name).toBeInstanceOf(Error);
      expect(thrown, name).not.toBeInstanceOf(RangeError);
      expect((thrown as Error).message, name).toBe('useMaterialDraft: used after unmount');
    }
    expect(requestFrame.mock.calls.length).toBe(requested);
    expect(onSettle).not.toHaveBeenCalled();
    for (const frame of frames) invoke(frame);
    expect(onSettle).not.toHaveBeenCalled();
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('invalid arguments after unmount still throw the plain disposed Error, not a RangeError', () => {
    const { result, unmount } = setup();
    const calls: [string, (editor: MaterialDraftEditor) => unknown][] = [
      ['propose: unknown role', (e) => (e.propose as (...a: unknown[]) => unknown)('border', BG_VALID, 'range')],
      ['propose: unknown source', (e) => (e.propose as (...a: unknown[]) => unknown)('background', BG_VALID, 'keyboard')],
      ['propose: fractional channel', (e) => e.propose('background', { r: 200.5, g: 200, b: 200 }, 'range')],
      ['replaceDraft: invalid material', (e) => e.replaceDraft({ background: WHITE } as Material)],
      ['setAdjust: not a boolean', (e) => (e.setAdjust as (on: unknown) => void)('yes')],
    ];
    // While mounted, each is a RangeError, as before
    for (const [name, call] of calls) {
      act(() => {
        expect(() => call(result.current), name).toThrow(RangeError);
      });
    }

    const stale = result.current;
    unmount();
    const requested = requestFrame.mock.calls.length;
    for (const [name, call] of calls) {
      let thrown: unknown;
      try {
        call(stale);
      } catch (error) {
        thrown = error;
      }
      expect(thrown, name).toBeInstanceOf(Error);
      expect(thrown, name).not.toBeInstanceOf(RangeError);
      expect((thrown as Error).message, name).toBe('useMaterialDraft: used after unmount');
    }
    expect(requestFrame.mock.calls.length).toBe(requested);
  });

  it('under Strict Mode, the simulated cleanup and setup leave the hook usable, and a real unmount disposes it', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result, unmount } = renderHook(() => useMaterialDraft(INITIAL), { reactStrictMode: true });
    act(() => result.current.setAdjust(true));
    propose(() => result.current, 'background', BG_LOW, 'surface');
    flushFrames();
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);

    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW_2, 'surface', onSettle);
    const frame = frames.at(-1)!;
    const stale = result.current;
    unmount();
    expect(cancelFrame).toHaveBeenLastCalledWith(frame.handle);
    expect(onSettle).not.toHaveBeenCalled();
    invoke(frame);
    expect(onSettle).not.toHaveBeenCalled();
    expect(() => stale.propose('background', BG_VALID, 'range')).toThrow('useMaterialDraft: used after unmount');
  });

  it('a callback that unmounts the hook makes the outer operation throw, scheduling nothing', () => {
    const { result, unmount } = setup();
    act(() => result.current.setAdjust(true));
    const settleA = vi.fn((s: Settlement) => {
      if (s.outcome === 'superseded') unmount();
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', settleA);
    const requested = requestFrame.mock.calls.length;
    const stale = result.current;

    // Called outside act, so the unmount inside the callback is the outermost act and completes at once
    expect(() => stale.propose('background', BG_LOW_2, 'surface')).toThrow('useMaterialDraft: used after unmount');
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, outcome: 'superseded' }));
    expect(requestFrame.mock.calls.length).toBe(requested);
    expect(liveFrames()).toHaveLength(0);
  });
});

describe('useMaterialDraft: withdraw (Checkpoint 3, item 5)', () => {
  const withdraw = (editor: () => MaterialDraftEditor, id: number) => {
    let withdrawn: boolean | undefined;
    act(() => {
      withdrawn = editor().withdraw(id);
    });
    return withdrawn!;
  };

  it('withdraws the waiting proposal: true, superseded once, no commit, status unchanged, its frame inert', () => {
    const { result } = setup();
    propose(() => result.current, 'background', BG_VALID, 'range'); // an earlier status
    const status = result.current.status;
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    const ticket = propose(() => result.current, 'background', BG_LOW, 'hex', onSettle);
    const frame = frames.at(-1)!;

    expect(withdraw(() => result.current, ticket.id)).toBe(true);
    expect(onSettle).toHaveBeenCalledExactlyOnceWith({ id: 2, role: 'background', source: 'hex', outcome: 'superseded', proposal: BG_LOW });
    expect(cancelFrame).toHaveBeenCalledExactlyOnceWith(frame.handle);
    expect(result.current.draft).toEqual({ background: BG_VALID, glyph: BLACK });
    expect(result.current.status).toBe(status);

    invoke(frame);
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toEqual({ background: BG_VALID, glyph: BLACK });
    expect(result.current.status).toBe(status);
    // Withdrawing it again finds nothing
    expect(withdraw(() => result.current, ticket.id)).toBe(false);
  });

  it('returns false for an unknown id, with or without a waiting proposal, which it leaves alone', () => {
    const { result } = setup();
    expect(withdraw(() => result.current, 1)).toBe(false);
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    for (const id of [0, -1, 2, 999]) expect(withdraw(() => result.current, id)).toBe(false);
    expect(onSettle).not.toHaveBeenCalled();
    expect(cancelFrame).not.toHaveBeenCalled();
    expect(liveFrames()).toHaveLength(1);
  });

  it('returns false for a proposal already settled, synchronously or in its frame', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    const sync = propose(() => result.current, 'background', BG_VALID, 'range');
    expect(withdraw(() => result.current, sync.id)).toBe(false);
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    const later = propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    flushFrames();
    expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'adjusted' }));
    expect(withdraw(() => result.current, later.id)).toBe(false);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(result.current.draft.background).toEqual(BG_ADJUSTED);
  });

  it('returns false for a superseded proposal, and the newer one still settles', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleA = vi.fn();
    const settleB = vi.fn();
    const a = propose(() => result.current, 'background', BG_LOW, 'hex', settleA);
    propose(() => result.current, 'background', BG_LOW_2, 'surface', settleB);
    expect(withdraw(() => result.current, a.id)).toBe(false);
    expect(settleA).toHaveBeenCalledTimes(1); // superseded by B, not again
    expect(settleB).not.toHaveBeenCalled();
    expect(liveFrames()).toHaveLength(1);
    flushFrames();
    expect(settleB).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ outcome: 'adjusted' }));
  });

  it("withdrawing one colour's superseded proposal leaves the other colour's waiting proposal alone", () => {
    adjuster.mockReturnValue(GLYPH_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const background = propose(() => result.current, 'background', BG_LOW, 'hex');
    const settleGlyph = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'range', settleGlyph); // supersedes the background's
    expect(withdraw(() => result.current, background.id)).toBe(false);
    expect(cancelFrame).toHaveBeenCalledTimes(1); // only the background's frame, by the glyph proposal
    expect(liveFrames()).toHaveLength(1);
    flushFrames();
    expect(settleGlyph).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ role: 'glyph', outcome: 'adjusted' }));
    expect(result.current.draft).toEqual({ background: WHITE, glyph: GLYPH_ADJUSTED });
  });

  it('the withdrawn callback may re-enter: a proposal it makes is newer, stays waiting and settles normally', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const settleC = vi.fn();
    let nested: ProposalTicket | undefined;
    const settleA = vi.fn(() => {
      nested = result.current.propose('background', BG_LOW_3, 'surface', settleC);
    });
    const a = propose(() => result.current, 'background', BG_LOW, 'hex', settleA);
    expect(withdraw(() => result.current, a.id)).toBe(true);
    expect(settleA).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: a.id, outcome: 'superseded' }));
    expect(nested).toEqual({ id: 2, outcome: 'pending' });
    expect(liveFrames()).toHaveLength(1);
    flushFrames();
    expect(settleC).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 2, outcome: 'adjusted' }));
    expect(settleA).toHaveBeenCalledTimes(1);
  });

  it('a throwing withdrawn callback is reported; withdraw still returns true', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const failure = new Error('callback failed');
    const a = propose(() => result.current, 'background', BG_LOW, 'hex', () => {
      throw failure;
    });
    expect(withdraw(() => result.current, a.id)).toBe(true);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(liveFrames()).toHaveLength(0);
  });

  it('rejects an id that is not a safe integer with a RangeError, leaving the waiting proposal', () => {
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    for (const id of [1.5, Number.NaN, Number.POSITIVE_INFINITY, '1' as unknown as number]) {
      act(() => {
        expect(() => result.current.withdraw(id)).toThrow(RangeError);
      });
    }
    expect(onSettle).not.toHaveBeenCalled();
    expect(liveFrames()).toHaveLength(1);
  });

  it('after unmount, throws the disposed Error whatever the id', () => {
    const { result, unmount } = setup();
    const stale = result.current;
    unmount();
    for (const id of [1, 1.5, '1' as unknown as number]) {
      let thrown: unknown;
      try {
        stale.withdraw(id);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect(thrown).not.toBeInstanceOf(RangeError);
      expect((thrown as Error).message).toBe('useMaterialDraft: used after unmount');
    }
  });
});

describe('useMaterialDraft: settleNow (UI-15 S5b, CP2)', () => {
  /** Calls settleNow inside act, also returning the draft and status as rendered during the call */
  const settle = (editor: () => MaterialDraftEditor) => {
    let returned: SettledDraft | undefined;
    let rendered: { draft: Material; status: DraftStatus } | undefined;
    act(() => {
      returned = editor().settleNow();
      rendered = { draft: editor().draft, status: editor().status }; // not rendered again yet
    });
    return { returned: returned!, rendered: rendered! };
  };

  it('with nothing waiting, returns the current draft and status, scheduling, cancelling and calling nothing', () => {
    const { result } = setup();
    propose(() => result.current, 'background', BG_VALID, 'range');
    const { returned } = settle(() => result.current);
    expect(returned.draft).toBe(result.current.draft);
    expect(returned.draft).toEqual({ background: BG_VALID, glyph: BLACK });
    expect(returned.status).toBe(result.current.status);
    expect(returned.status.background?.outcome).toBe('accepted');
    expect(returned.status.glyph).toBeNull();
    expect(requestFrame).not.toHaveBeenCalled();
    expect(cancelFrame).not.toHaveBeenCalled();
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('settles a waiting proposal as its frame would, once, returning the draft and status before they are rendered', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    const [frame] = liveFrames();

    const { returned, rendered } = settle(() => result.current);
    const expected = { id: 1, role: 'background', source: 'surface', outcome: 'adjusted', proposal: BG_LOW, result: BG_ADJUSTED };
    expect(returned.draft).toEqual({ background: BG_ADJUSTED, glyph: BLACK });
    expect(returned.status).toEqual({ background: expected, glyph: null });
    expect(rendered.draft).toEqual(INITIAL);
    expect(rendered.status).toEqual({ background: null, glyph: null });
    expect(result.current.draft).toBe(returned.draft);
    expect(result.current.status).toBe(returned.status);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledWith(expected);
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledWith(BG_LOW, BLACK);
    expect(cancelFrame).toHaveBeenCalledWith(frame.handle);
    expect(liveFrames()).toEqual([]);

    // The cancelled frame, run anyway, finds nothing of its own to do
    invoke(frame);
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(result.current.draft).toBe(returned.draft);
    // A second call has nothing left to settle
    const again = settle(() => result.current).returned;
    expect(again.draft).toBe(returned.draft);
    expect(again.status).toBe(returned.status);
    expect(onSettle).toHaveBeenCalledTimes(1);
  });

  it('gives the same draft, status and settlement as the frame itself', () => {
    adjuster.mockReturnValue(BG_ADJUSTED);
    const byFrame = setup();
    turnOnAdjustment(() => byFrame.result.current);
    const frameSettle = vi.fn();
    propose(() => byFrame.result.current, 'background', BG_LOW, 'hex', frameSettle);
    flushFrames();

    const byCall = setup();
    turnOnAdjustment(() => byCall.result.current);
    const callSettle = vi.fn();
    propose(() => byCall.result.current, 'background', BG_LOW, 'hex', callSettle);
    const { returned } = settle(() => byCall.result.current);

    expect(returned.draft).toEqual(byFrame.result.current.draft);
    expect(returned.status).toEqual(byFrame.result.current.status);
    expect(byCall.result.current.draft).toEqual(byFrame.result.current.draft);
    expect(byCall.result.current.status).toEqual(byFrame.result.current.status);
    expect(callSettle.mock.calls).toEqual(frameSettle.mock.calls);
  });

  it('settles a proposal whose adjustment fails as failed, keeping the draft, and returns that status at once', () => {
    adjuster.mockImplementation(() => {
      throw new Error('no colour');
    });
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'glyph', GLYPH_LOW, 'hex', onSettle);
    const { returned, rendered } = settle(() => result.current);
    expect(returned.draft).toEqual(INITIAL);
    expect(returned.status.glyph).toMatchObject({ id: 1, outcome: 'failed', proposal: GLYPH_LOW });
    expect(rendered.status.glyph).toBeNull(); // the render has not caught up during the call
    expect(result.current.status.glyph?.outcome).toBe('failed');
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(onSettle.mock.calls[0][0]).toMatchObject({ id: 1, outcome: 'failed', proposal: GLYPH_LOW });
    expect(liveFrames()).toEqual([]);
  });

  it('settles as failed an adjusted colour that does not pass the check again', () => {
    adjuster.mockReturnValue(BG_LOW_2); // still below 3:1 against black
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'background', BG_LOW, 'surface');
    const { returned } = settle(() => result.current);
    expect(returned.draft).toEqual(INITIAL);
    expect(returned.status.background?.outcome).toBe('failed');
    expect(result.current.status.background?.outcome).toBe('failed');
  });

  it('returns the status of a proposal its frame settled before the call, not yet rendered', () => {
    adjuster.mockImplementation(() => {
      throw new Error('no colour');
    });
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    propose(() => result.current, 'background', BG_LOW, 'surface');
    const [frame] = liveFrames();
    let returned: SettledDraft | undefined;
    let renderedStatus: DraftStatus | undefined;
    act(() => {
      frame.callback(0); // the frame runs; React has not rendered its outcome yet
      renderedStatus = result.current.status;
      returned = result.current.settleNow();
    });
    expect(renderedStatus!.background).toBeNull();
    expect(returned!.status.background?.outcome).toBe('failed');
    expect(adjuster).toHaveBeenCalledTimes(1);
  });

  it('also settles a proposal that a settlement callback leaves waiting, each with one callback', () => {
    // Lightens a low grey by 100 per channel: enough against black
    adjuster.mockImplementation((p: RgbColor) => ({ r: p.r + 100, g: p.g + 100, b: p.b + 100 }));
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const second = vi.fn();
    const first = vi.fn((settlement: Settlement) => {
      if (settlement.outcome !== 'superseded') result.current.propose('background', BG_LOW_2, 'surface', second);
    });
    propose(() => result.current, 'background', BG_LOW, 'surface', first);

    const { returned } = settle(() => result.current);
    expect(first).toHaveBeenCalledTimes(1);
    expect(first.mock.calls[0][0]).toMatchObject({ id: 1, outcome: 'adjusted', result: { r: 120, g: 120, b: 120 } });
    expect(second).toHaveBeenCalledTimes(1);
    expect(second.mock.calls[0][0]).toMatchObject({ id: 2, outcome: 'adjusted', result: { r: 125, g: 125, b: 125 } });
    expect(returned.draft).toEqual({ background: { r: 125, g: 125, b: 125 }, glyph: BLACK });
    // The status is the newest outcome: the re-entrant proposal's
    expect(returned.status.background).toMatchObject({ id: 2, outcome: 'adjusted' });
    expect(liveFrames()).toEqual([]);
    // Every frame scheduled was cancelled, so none runs later
    expect(frames.every((f) => f.cancelled)).toBe(true);
  });

  it('reports a settlement callback’s exception and still returns the settled draft and status', () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    adjuster.mockReturnValue(BG_ADJUSTED);
    const { result } = setup();
    turnOnAdjustment(() => result.current);
    const failure = new Error('callback failed');
    propose(() => result.current, 'background', BG_LOW, 'surface', () => {
      throw failure;
    });
    const { returned } = settle(() => result.current);
    expect(reportError).toHaveBeenCalledWith(failure);
    expect(returned.draft).toEqual({ background: BG_ADJUSTED, glyph: BLACK });
    expect(returned.status.background?.outcome).toBe('adjusted');
  });

  it('throws after unmount, settling and calling nothing', () => {
    const { result, unmount } = setup();
    turnOnAdjustment(() => result.current);
    const onSettle = vi.fn();
    propose(() => result.current, 'background', BG_LOW, 'surface', onSettle);
    const stale = result.current;
    unmount();
    const cancelled = cancelFrame.mock.calls.length;
    expect(() => stale.settleNow()).toThrow(new Error('useMaterialDraft: used after unmount'));
    expect(onSettle).not.toHaveBeenCalled();
    expect(adjuster).not.toHaveBeenCalled();
    expect(cancelFrame.mock.calls.length).toBe(cancelled);
  });
});
