// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { RgbColor } from '@utils/guideColors';
import { invalidRegionGrid } from '@utils/hsv';
import ValidRegionOverlay, { OVERLAY_GRID_SIZE } from './ValidRegionOverlay';

vi.mock('@utils/hsv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/hsv')>();
  return { ...actual, invalidRegionGrid: vi.fn(actual.invalidRegionGrid) };
});
const gridSpy = vi.mocked(invalidRegionGrid);

const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const MID_GREY: RgbColor = { r: 119, g: 119, b: 119 };
const LIGHT_INKS = { fg: '#1e1a14', raised: '#ffffff' };
const DARK_INKS = { fg: '#e8dfd1', raised: '#232730' };

// --- Test doubles -------------------------------------------------------------------------------

/** A ResizeObserver that reports only when told to, as a browser does after a layout */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.observed.push(target);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
    this.observed = [];
  }
  static report() {
    for (const o of FakeResizeObserver.instances) {
      if (o.observed.length) o.callback([], o as unknown as ResizeObserver);
    }
  }
}

/** A media query list whose matching (live, from the test's state) and change events the test controls */
class FakeQuery {
  listeners = new Set<() => void>();
  media: string;
  constructor(media: string) {
    this.media = media;
  }
  get matches() {
    return this.media === '(forced-colors: active)' ? forced : this.media === `(resolution: ${ratio}dppx)`;
  }
  addEventListener(_: string, listener: () => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_: string, listener: () => void) {
    this.listeners.delete(listener);
  }
  fire() {
    for (const listener of [...this.listeners]) listener();
  }
}

/** One draw, as recorded by the fake 2D context */
interface Draw {
  transforms: number[][];
  cleared: number[] | null;
  rects: number[][];
  fill: { style: string; alpha: number } | null;
  clipped: boolean;
  lines: number;
  stroke: { style: string; alpha: number; width: number } | null;
}

function makeContext() {
  const draws: Draw[] = [];
  const current = () => draws[draws.length - 1];
  const context = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    save() {
      draws.push({ transforms: [], cleared: null, rects: [], fill: null, clipped: false, lines: 0, stroke: null });
    },
    restore() {},
    setTransform(...args: number[]) {
      current().transforms.push(args);
    },
    clearRect(...args: number[]) {
      current().cleared = args;
    },
    beginPath() {},
    rect(...args: number[]) {
      current().rects.push(args);
    },
    fill() {
      current().fill = { style: context.fillStyle, alpha: context.globalAlpha };
    },
    clip() {
      current().clipped = true;
    },
    moveTo() {
      current().lines++;
    },
    lineTo() {},
    stroke() {
      current().stroke = { style: context.strokeStyle, alpha: context.globalAlpha, width: context.lineWidth };
    },
  };
  return { context, draws };
}

let cssSize = { width: 0, height: 0 };
let ratio = 1;
let forced = false;
let queries: FakeQuery[] = [];
let fake = makeContext();
let contextAvailable = true;
const spies: MockInstance[] = [];

const query = (media: string) => queries.find((q) => q.media === media);
const setInks = (inks: { fg: string; raised: string }) => {
  document.documentElement.style.setProperty('--color-fg', inks.fg);
  document.documentElement.style.setProperty('--color-surface-raised', inks.raised);
};
/** Lets the MutationObserver deliver its records */
const flushMutations = () => act(async () => {});

beforeEach(() => {
  cssSize = { width: 64, height: 64 };
  ratio = 1;
  forced = false;
  queries = [];
  fake = makeContext();
  contextAvailable = true;
  FakeResizeObserver.instances = [];
  gridSpy.mockClear();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  document.documentElement.className = 'light';
  setInks(LIGHT_INKS);
  spies.push(
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, cssSize.width, cssSize.height),
    ),
    vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation((() => (contextAvailable ? fake.context : null)) as unknown as HTMLCanvasElement['getContext']),
    // One live list per query, as the browser's state is shared by every list for it
    vi.spyOn(window, 'matchMedia').mockImplementation((media: string) => {
      let list = queries.find((q) => q.media === media);
      if (!list) {
        list = new FakeQuery(media);
        queries.push(list);
      }
      return list as unknown as MediaQueryList;
    }),
  );
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => ratio });
});

afterEach(() => {
  cleanup();
  spies.splice(0).forEach((spy) => spy.mockRestore());
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
  document.documentElement.className = '';
});

const canvas = () => document.querySelector<HTMLCanvasElement>('[data-valid-region-overlay]');

/** The device pixels the last draw's rectangles cover, as "x,y" keys */
const coveredPixels = (draw: Draw) => {
  const covered = new Set<string>();
  for (const [x, y, w, h] of draw.rects) {
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) covered.add(`${i},${j}`);
  }
  return covered;
};
let actualGrid: typeof invalidRegionGrid;
beforeAll(async () => {
  actualGrid = (await vi.importActual<typeof import('@utils/hsv')>('@utils/hsv')).invalidRegionGrid;
});
/** The invalid cells of a grid, as "col,row" keys (from the real utility, not the counted spy) */
const invalidCells = (hue: number, reference: RgbColor) => {
  const grid = actualGrid(hue, reference, OVERLAY_GRID_SIZE, OVERLAY_GRID_SIZE);
  const keys = new Set<string>();
  grid.cells.forEach((cell, index) => {
    if (cell) keys.add(`${index % grid.cols},${Math.floor(index / grid.cols)}`);
  });
  return keys;
};

// --- Tests --------------------------------------------------------------------------------------

describe('ValidRegionOverlay: element', () => {
  it('is a canvas hidden from assistive technology, not focusable or interactive, with its data attributes', () => {
    render(<ValidRegionOverlay hue={240} reference={{ r: 10, g: 171, b: 0 }} />);
    const element = canvas()!;
    expect(element.tagName).toBe('CANVAS');
    expect(element.getAttribute('aria-hidden')).toBe('true');
    expect(element.hasAttribute('role')).toBe(false);
    expect(element.hasAttribute('tabindex')).toBe(false);
    expect(element.tabIndex).toBe(-1);
    expect(element.classList.contains('pointer-events-none')).toBe(true);
    expect(element.getAttribute('data-hue')).toBe('240');
    expect(element.getAttribute('data-reference')).toBe('#0AAB00');
  });
});

describe('ValidRegionOverlay: drawing', () => {
  it('fills exactly the invalid cells of the grid for its hue and reference, with the wash and the clipped hatch', () => {
    render(<ValidRegionOverlay hue={200} reference={MID_GREY} />);
    expect(gridSpy).toHaveBeenCalledWith(200, MID_GREY, OVERLAY_GRID_SIZE, OVERLAY_GRID_SIZE);
    expect(fake.draws).toHaveLength(1);
    const [draw] = fake.draws;
    // 64 × 64 CSS px at ratio 1: one device pixel per cell
    expect(draw.cleared).toEqual([0, 0, 64, 64]);
    const expected = invalidCells(200, MID_GREY);
    expect(expected.size).toBeGreaterThan(0);
    expect(coveredPixels(draw)).toEqual(expected);
    expect(draw.fill).toEqual({ style: LIGHT_INKS.raised, alpha: expect.any(Number) });
    expect(draw.fill!.alpha).toBeLessThan(0.5);
    expect(draw.clipped).toBe(true);
    expect(draw.lines).toBeGreaterThan(0);
    expect(draw.stroke).toMatchObject({ style: LIGHT_INKS.fg, width: 1 });
    expect(draw.stroke!.alpha).toBeLessThan(0.5);
  });

  it('merges neighbouring invalid cells into row runs whose edges meet exactly', () => {
    cssSize = { width: 100, height: 70 }; // cells of fractional size: 1.5625 × 1.09375 device px
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    const [draw] = fake.draws;
    // Every rectangle has whole-pixel edges, and no two overlap
    const seen = new Set<string>();
    for (const [x, y, w, h] of draw.rects) {
      for (const value of [x, y, w, h]) expect(Number.isInteger(value)).toBe(true);
      for (let i = x; i < x + w; i++) {
        for (let j = y; j < y + h; j++) {
          expect(seen.has(`${i},${j}`)).toBe(false);
          seen.add(`${i},${j}`);
        }
      }
    }
    // Fewer rectangles than invalid cells: runs were merged
    expect(draw.rects.length).toBeLessThan(invalidCells(0, BLACK).size);
  });

  it('sizes the backing store at the device-pixel ratio, and hatches in CSS px', () => {
    ratio = 2;
    cssSize = { width: 200, height: 100 };
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect([canvas()!.width, canvas()!.height]).toEqual([400, 200]);
    const [draw] = fake.draws;
    expect(draw.transforms[0]).toEqual([1, 0, 0, 1, 0, 0]); // the cells and the clip: device px
    expect(draw.transforms[1]).toEqual([2, 0, 0, 2, 0, 0]); // the hatch: CSS px
    expect(draw.transforms).toHaveLength(2);
  });

  it('rounds the backing size at a fractional ratio', () => {
    ratio = 1.5;
    cssSize = { width: 201, height: 101 };
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect([canvas()!.width, canvas()!.height]).toEqual([302, 152]);
  });
});

describe('ValidRegionOverlay: redrawing', () => {
  it('redraws at the new size after a resize', () => {
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(fake.draws).toHaveLength(1);
    cssSize = { width: 128, height: 32 };
    act(() => FakeResizeObserver.report());
    expect([canvas()!.width, canvas()!.height]).toEqual([128, 32]);
    expect(fake.draws).toHaveLength(2);
    expect(fake.draws[1].cleared).toEqual([0, 0, 128, 32]);
    // A report without a change of size draws nothing more
    act(() => FakeResizeObserver.report());
    expect(fake.draws).toHaveLength(2);
  });

  it('recomputes and redraws for a new hue or reference, and not for a re-render with the same values', () => {
    const { rerender } = render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(gridSpy).toHaveBeenCalledTimes(1);
    expect(fake.draws).toHaveLength(1);

    rerender(<ValidRegionOverlay hue={0} reference={{ ...BLACK }} />); // an equal reference, a new object
    expect(gridSpy).toHaveBeenCalledTimes(1);
    expect(fake.draws).toHaveLength(1);

    rerender(<ValidRegionOverlay hue={120} reference={BLACK} />);
    expect(gridSpy).toHaveBeenCalledTimes(2);
    expect(gridSpy).toHaveBeenLastCalledWith(120, BLACK, OVERLAY_GRID_SIZE, OVERLAY_GRID_SIZE);
    expect(fake.draws).toHaveLength(2);
    expect(coveredPixels(fake.draws[1])).toEqual(invalidCells(120, BLACK));
    expect(canvas()!.getAttribute('data-hue')).toBe('120');

    rerender(<ValidRegionOverlay hue={120} reference={WHITE} />);
    expect(gridSpy).toHaveBeenCalledTimes(3);
    expect(fake.draws).toHaveLength(3);
    expect(coveredPixels(fake.draws[2])).toEqual(invalidCells(120, WHITE));
    expect(canvas()!.getAttribute('data-reference')).toBe('#FFFFFF');
  });

  it('redraws in the new inks when the theme class changes, and not when the inks stay the same', async () => {
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(fake.draws).toHaveLength(1);

    document.documentElement.classList.add('using-system'); // a class change, the same inks
    await flushMutations();
    expect(fake.draws).toHaveLength(1);

    setInks(DARK_INKS); // as the stylesheet's .dark values would apply
    document.documentElement.classList.replace('light', 'dark');
    await flushMutations();
    expect(fake.draws).toHaveLength(2);
    expect(fake.draws[1].fill!.style).toBe(DARK_INKS.raised);
    expect(fake.draws[1].stroke!.style).toBe(DARK_INKS.fg);
  });

  it('redraws at a new device-pixel ratio, listening for the new ratio and no longer the old one', () => {
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    const first = query('(resolution: 1dppx)')!;
    expect(first.listeners.size).toBe(1);

    ratio = 2;
    act(() => first.fire());
    expect([canvas()!.width, canvas()!.height]).toEqual([128, 128]);
    expect(fake.draws).toHaveLength(2);
    expect(fake.draws[1].transforms[1]).toEqual([2, 0, 0, 2, 0, 0]);
    expect(first.listeners.size).toBe(0);
    expect(query('(resolution: 2dppx)')!.listeners.size).toBe(1);
  });
});

describe('ValidRegionOverlay: nothing to draw', () => {
  it.each([
    ['no fg ink', { fg: '', raised: '#ffffff' }],
    ['no raised ink', { fg: '#1e1a14', raised: '' }],
  ])('draws nothing with %s: no fallback colour', (_, inks) => {
    setInks(inks);
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(fake.draws).toHaveLength(0);
  });

  it('draws nothing, and does not throw, at zero size', () => {
    cssSize = { width: 0, height: 0 };
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(fake.draws).toHaveLength(0);
    expect([canvas()!.width, canvas()!.height]).toEqual([0, 0]);
    cssSize = { width: 64, height: 0 };
    act(() => FakeResizeObserver.report());
    expect(fake.draws).toHaveLength(0);
  });

  it('draws nothing, and does not throw, without a 2D context', () => {
    contextAvailable = false;
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(canvas()).not.toBeNull();
    expect(fake.draws).toHaveLength(0);
  });
});

describe('ValidRegionOverlay: forced colours', () => {
  it('renders nothing from the first render, computes no grid and observes nothing', () => {
    forced = true;
    const { container } = render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(container.innerHTML).toBe('');
    expect(gridSpy).not.toHaveBeenCalled();
    expect(FakeResizeObserver.instances).toHaveLength(0);
    expect(fake.draws).toHaveLength(0);
  });

  it('disappears when forced colours start, and draws again when they end', () => {
    render(<ValidRegionOverlay hue={0} reference={BLACK} />);
    expect(canvas()).not.toBeNull();
    const forcedQuery = query('(forced-colors: active)')!;
    expect(forcedQuery.listeners.size).toBe(1);
    forced = true;
    act(() => forcedQuery.fire());
    expect(canvas()).toBeNull();

    forced = false;
    act(() => forcedQuery.fire());
    expect(canvas()).not.toBeNull();
    expect(fake.draws.length).toBeGreaterThanOrEqual(2);
    expect(coveredPixels(fake.draws.at(-1)!)).toEqual(invalidCells(0, BLACK));
  });
});

describe('ValidRegionOverlay: cleanup', () => {
  it('disconnects its observers and removes its media listener on unmount', () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    try {
      const { unmount } = render(<ValidRegionOverlay hue={0} reference={BLACK} />);
      const resolution = query('(resolution: 1dppx)')!;
      expect(resolution.listeners.size).toBe(1);
      unmount();
      expect(FakeResizeObserver.instances.every((o) => o.disconnected)).toBe(true);
      expect(disconnect).toHaveBeenCalled();
      expect(resolution.listeners.size).toBe(0);
    } finally {
      disconnect.mockRestore();
    }
  });
});
