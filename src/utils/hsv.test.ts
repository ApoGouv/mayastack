import { describe, expect, it } from 'vitest';
import { contrastRatio, type RgbColor } from './guideColors';
import { hsvToRgb, invalidRegionGrid, MAX_GRID_CELLS, rgbToHsv, type Hsv } from './hsv';
import { CUSTOM_MIN_CONTRAST, LIMESTONE, meetsContrast } from './materials';

const isWholeChannel = (n: number) => Number.isInteger(n) && n >= 0 && n <= 255;

describe('rgbToHsv', () => {
  it.each([
    ['red', { r: 255, g: 0, b: 0 }, { h: 0, s: 100, v: 100 }],
    ['yellow', { r: 255, g: 255, b: 0 }, { h: 60, s: 100, v: 100 }],
    ['green', { r: 0, g: 255, b: 0 }, { h: 120, s: 100, v: 100 }],
    ['cyan', { r: 0, g: 255, b: 255 }, { h: 180, s: 100, v: 100 }],
    ['blue', { r: 0, g: 0, b: 255 }, { h: 240, s: 100, v: 100 }],
    ['magenta', { r: 255, g: 0, b: 255 }, { h: 300, s: 100, v: 100 }],
    ['white', { r: 255, g: 255, b: 255 }, { h: 0, s: 0, v: 100 }],
  ] as const)('gives %s its exact hue, saturation and brightness', (_, rgb, hsv) => {
    expect(rgbToHsv(rgb)).toEqual(hsv);
  });

  it('gives every grey no hue and no saturation, and its brightness', () => {
    for (let g = 0; g <= 255; g++) {
      expect(rgbToHsv({ r: g, g, b: g })).toEqual({ h: 0, s: 0, v: (g / 255) * 100 });
    }
  });

  it('gives black a brightness and saturation of 0', () => {
    expect(rgbToHsv({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, v: 0 });
  });

  it('keeps the hue in [0, 360) for a colour just short of red, on either side', () => {
    const below = rgbToHsv({ r: 255, g: 0, b: 1 }); // magenta side: just under 360
    expect(below.h).toBeGreaterThan(359);
    expect(below.h).toBeLessThan(360);
    expect(rgbToHsv({ r: 255, g: 1, b: 0 }).h).toBeCloseTo(60 / 255, 12); // yellow side
  });

  it.each([
    { r: 1.5, g: 0, b: 0 },
    { r: -1, g: 0, b: 0 },
    { r: 0, g: 256, b: 0 },
    { r: 0, g: 0, b: Number.NaN },
    { r: 0, g: 0, b: Number.POSITIVE_INFINITY },
    { r: 0, g: 0 },
  ])('rejects %j with a RangeError rather than clamping or rounding', (color) => {
    expect(() => rgbToHsv(color as RgbColor)).toThrow(RangeError);
  });

  it('accepts an alpha of exactly 1, which is opaque, with the same result as no alpha', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0, a: 1 } as RgbColor)).toEqual({ h: 0, s: 100, v: 100 });
  });

  it.each([
    { r: 255, g: 0, b: 0, a: 0.5 },
    { r: 255, g: 0, b: 0, a: 0 },
    { r: 255, g: 0, b: 0, a: 0.999 },
    { r: 255, g: 0, b: 0, a: '1' },
    { r: 255, g: 0, b: 0, a: null },
    { r: 255, g: 0, b: 0, a: undefined },
  ])('rejects a supplied alpha other than 1, %j, rather than dropping it', (color) => {
    expect(() => rgbToHsv(color as unknown as RgbColor)).toThrow(RangeError);
  });
});

describe('hsvToRgb', () => {
  it.each([
    [{ h: 0, s: 100, v: 100 }, { r: 255, g: 0, b: 0 }],
    [{ h: 120, s: 100, v: 100 }, { r: 0, g: 255, b: 0 }],
    [{ h: 240, s: 100, v: 100 }, { r: 0, g: 0, b: 255 }],
    [{ h: 360, s: 100, v: 100 }, { r: 255, g: 0, b: 0 }], // 360 is the same hue as 0
    [{ h: 210, s: 0, v: 50 }, { r: 128, g: 128, b: 128 }], // no saturation: a grey, whatever the hue
    [{ h: 210, s: 70, v: 0 }, { r: 0, g: 0, b: 0 }], // no brightness: black, whatever the rest
  ] as const)('converts %j to %j', (hsv, rgb) => {
    expect(hsvToRgb(hsv)).toEqual(rgb);
  });

  it('treats a hue of 360 exactly as a hue of 0, across a grid of saturations and brightnesses', () => {
    for (let s = 0; s <= 100; s += 5) {
      for (let v = 0; v <= 100; v += 5) {
        const at360 = hsvToRgb({ h: 360, s, v });
        const at0 = hsvToRgb({ h: 0, s, v });
        if (at360.r !== at0.r || at360.g !== at0.g || at360.b !== at0.b) {
          throw new Error(`s ${s}, v ${v}: hue 360 gave ${JSON.stringify(at360)}, hue 0 gave ${JSON.stringify(at0)}`);
        }
      }
    }
  });

  it('returns whole channels from 0 to 255 for every whole hue, at saturations and brightnesses in steps of 5', () => {
    for (let h = 0; h <= 360; h += 1) {
      for (let s = 0; s <= 100; s += 5) {
        for (let v = 0; v <= 100; v += 5) {
          const { r, g, b } = hsvToRgb({ h, s, v });
          if (!isWholeChannel(r) || !isWholeChannel(g) || !isWholeChannel(b)) {
            throw new Error(`hsvToRgb(${h}, ${s}, ${v}) = ${r}, ${g}, ${b}`);
          }
        }
      }
    }
  });

  it('accepts fractional positions, as a pointer gives, and still returns whole channels', () => {
    const { r, g, b } = hsvToRgb({ h: 123.456, s: 33.3, v: 66.6 });
    expect([r, g, b].every(isWholeChannel)).toBe(true);
  });

  // Each case rounds differently from the nearest whole-number position, so it shows the
  // fractional part is used rather than truncated or rounded away before conversion
  it('uses a fractional brightness: v 0.2 gives r 1, where v 0 would give 0', () => {
    expect(hsvToRgb({ h: 0, s: 100, v: 0.2 }).r).toBe(1);
  });

  it('uses a fractional saturation: s 0.3 gives g and b 254, where s 0 would give 255', () => {
    const { g, b } = hsvToRgb({ h: 0, s: 0.3, v: 100 });
    expect(g).toBe(254);
    expect(b).toBe(254);
  });

  it('uses a fractional hue: h 0.3 gives g 1, where h 0 would give 0', () => {
    expect(hsvToRgb({ h: 0.3, s: 100, v: 100 }).g).toBe(1);
  });

  it.each([
    { h: -1, s: 0, v: 0 },
    { h: 360.5, s: 0, v: 0 },
    { h: 0, s: 100.1, v: 0 },
    { h: 0, s: 0, v: -0.1 },
    { h: Number.NaN, s: 0, v: 0 },
    { h: 0, s: Number.POSITIVE_INFINITY, v: 0 },
    { h: 0, s: 0 },
  ])('rejects %j with a RangeError rather than clamping or wrapping', (hsv) => {
    expect(() => hsvToRgb(hsv as Hsv)).toThrow(RangeError);
  });
});

describe('round trip', () => {
  it('returns every colour of a grid over the RGB cube, and its corners, exactly', () => {
    const steps = [...Array.from({ length: 52 }, (_, i) => i * 5), 254]; // 0, 5, …, 255, plus 254
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const color = { r, g, b };
          const back = hsvToRgb(rgbToHsv(color));
          if (back.r !== r || back.g !== g || back.b !== b) {
            throw new Error(`${JSON.stringify(color)} came back as ${JSON.stringify(back)}`);
          }
        }
      }
    }
  });

  it('returns every grey exactly', () => {
    for (let g = 0; g <= 255; g++) expect(hsvToRgb(rgbToHsv({ r: g, g, b: g }))).toEqual({ r: g, g, b: g });
  });
});

describe('invalidRegionGrid', () => {
  const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
  const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
  const MID_GREY: RgbColor = { r: 119, g: 119, b: 119 };
  /** The production check, as the draft applies it: 1 where the colour fails the custom minimum */
  const expectedCell = (hue: number, s: number, v: number, reference: RgbColor) =>
    meetsContrast(contrastRatio(hsvToRgb({ h: hue, s, v }), reference), CUSTOM_MIN_CONTRAST) ? 0 : 1;
  /** The expected grid, cell by cell, from each centre */
  const expectedGrid = (hue: number, reference: RgbColor, cols: number, rows: number) => {
    const cells = new Uint8Array(cols * rows);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        cells[row * cols + col] = expectedCell(hue, ((col + 0.5) / cols) * 100, 100 - ((row + 0.5) / rows) * 100, reference);
      }
    }
    return cells;
  };

  it.each([
    ['black', BLACK],
    ['white', WHITE],
    ['mid grey', MID_GREY],
    ['the Limestone background', LIMESTONE.background],
    ['the Limestone glyph colour', LIMESTONE.glyph],
  ] as const)('agrees with the production contrast check at every cell centre, against %s', (_, reference) => {
    for (const hue of [0, 60, 120.25, 240, 359.5]) {
      const grid = invalidRegionGrid(hue, reference, 64, 64);
      expect(grid.cols).toBe(64);
      expect(grid.rows).toBe(64);
      expect(grid.cells).toHaveLength(4096);
      expect(grid.cells).toEqual(expectedGrid(hue, reference, 64, 64));
      // Not vacuous: each of these references has both valid and invalid positions
      expect(grid.cells.includes(0)).toBe(true);
      expect(grid.cells.includes(1)).toBe(true);
    }
  });

  it('is row-major from the top-left: row 0 is the brightest, column 0 the least saturated', () => {
    // 2 × 2 against black at hue 0: centres (s, v) = (25, 75), (75, 75) on top; (25, 25), (75, 25) below
    const expected = Uint8Array.from([
      expectedCell(0, 25, 75, BLACK),
      expectedCell(0, 75, 75, BLACK),
      expectedCell(0, 25, 25, BLACK),
      expectedCell(0, 75, 25, BLACK),
    ]);
    expect(expected).toEqual(Uint8Array.from([0, 0, 1, 1])); // the bright row passes, the dark row fails
    expect(invalidRegionGrid(0, BLACK, 2, 2).cells).toEqual(expected);
    // A non-square grid: 3 columns × 5 rows, each cell at its own centre
    const grid = invalidRegionGrid(200, MID_GREY, 3, 5);
    expect([grid.cols, grid.rows, grid.cells.length]).toEqual([3, 5, 15]);
    expect(grid.cells).toEqual(expectedGrid(200, MID_GREY, 3, 5));
  });

  it('marks a cell exactly where the production check flips, across a reference boundary', () => {
    // A 1 × 1 grid samples (50, 50) at hue 0: #804040. Find the adjacent greys between which its
    // contrast crosses the minimum, by the production functions
    const sample = hsvToRgb({ h: 0, s: 50, v: 50 });
    const meets = (g: number) => meetsContrast(contrastRatio(sample, { r: g, g, b: g }), CUSTOM_MIN_CONTRAST);
    let flip = -1;
    for (let g = 0; g < 255; g++) {
      if (meets(g) !== meets(g + 1)) {
        flip = g;
        break;
      }
    }
    expect(flip).toBeGreaterThan(-1);
    for (const g of [flip, flip + 1]) {
      expect(invalidRegionGrid(0, { r: g, g, b: g }, 1, 1).cells[0]).toBe(meets(g) ? 0 : 1);
    }
    expect(invalidRegionGrid(0, { r: flip, g: flip, b: flip }, 1, 1).cells[0]).not.toBe(
      invalidRegionGrid(0, { r: flip + 1, g: flip + 1, b: flip + 1 }, 1, 1).cells[0],
    );
  });

  it('is deterministic, returns a fresh grid each time, and leaves the reference as it was', () => {
    const reference = Object.freeze({ ...LIMESTONE.glyph });
    const a = invalidRegionGrid(33.3, reference, 64, 64);
    const b = invalidRegionGrid(33.3, reference, 64, 64);
    expect(a).toEqual(b);
    expect(a.cells).not.toBe(b.cells);
    expect(reference).toEqual(LIMESTONE.glyph);
  });

  it.each([-1, -0.0001, 360, 360.5, NaN, Infinity, -Infinity, '0' as unknown as number])('rejects the hue %j', (hue) => {
    expect(() => invalidRegionGrid(hue, BLACK, 4, 4)).toThrow(RangeError);
  });

  it.each([0, -1, 1.5, NaN, Infinity, 2 ** 53, '4' as unknown as number])('rejects the column or row count %j', (n) => {
    expect(() => invalidRegionGrid(0, BLACK, n, 4)).toThrow(RangeError);
    expect(() => invalidRegionGrid(0, BLACK, 4, n)).toThrow(RangeError);
  });

  it('rejects a cell count that is not a safe integer or exceeds the ceiling, before allocating', () => {
    expect(() => invalidRegionGrid(0, BLACK, 2 ** 30, 2 ** 30)).toThrow(RangeError); // 2^60: not safe
    expect(() => invalidRegionGrid(0, BLACK, 2048, 1024)).toThrow(RangeError); // 2^21 > 2^20
    expect(MAX_GRID_CELLS).toBe(2 ** 20);
    expect(invalidRegionGrid(0, BLACK, 1024, 1).cells).toHaveLength(1024);
  });

  it.each([
    ['a fractional channel', { r: 1.5, g: 0, b: 0 }],
    ['an out-of-range channel', { r: 256, g: 0, b: 0 }],
    ['a missing channel', { r: 0, g: 0 }],
    ['a translucent alpha', { r: 0, g: 0, b: 0, a: 0.5 }],
    ['another field', { r: 0, g: 0, b: 0, x: 1 }],
    ['null', null],
  ])('rejects a reference with %s', (_, reference) => {
    expect(() => invalidRegionGrid(0, reference as unknown as RgbColor, 4, 4)).toThrow(RangeError);
  });

  it('accepts an opaque reference written with an alpha of exactly 1', () => {
    const withAlpha = { r: 0, g: 0, b: 0, a: 1 } as RgbColor;
    expect(invalidRegionGrid(0, withAlpha, 8, 8).cells).toEqual(invalidRegionGrid(0, BLACK, 8, 8).cells);
  });
});
