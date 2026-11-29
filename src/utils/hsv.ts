/**
 * HSV for the material colour picker (UI-15 S4b): hue in degrees, saturation and brightness
 * (value) as percentages from 0 to 100. The picker's hue range runs from 0 to 359; hsvToRgb also
 * accepts a hue of 360, as the same hue as 0.
 *
 * The draft colour is always an integer sRGB colour: HSV is only how the picker's controls
 * present it. hsvToRgb rounds each channel to the nearest whole number, so a position on the
 * controls always proposes a valid colour; rgbToHsv is exact up to floating point. Invalid input
 * throws a RangeError rather than being clamped or wrapped into a different colour.
 *
 * It also provides invalidRegionGrid, the grid of saturation and brightness positions below the
 * custom minimum contrast that the picker's valid-region overlay draws.
 */
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { CUSTOM_MIN_CONTRAST, isMaterial, meetsContrast } from '@utils/materials';

export interface Hsv {
  /** Degrees, 0 to 360 (360 is the same hue as 0) */
  h: number;
  /** Percent, 0 to 100 */
  s: number;
  /** Brightness (value), percent, 0 to 100 */
  v: number;
}

const isChannel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;

const inRange = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;

/**
 * A colour's hue, saturation and brightness. Achromatic colours (greys, black and white) have no
 * hue and report 0; black also reports a saturation of 0. The picker keeps its own memory of
 * the hue and saturation for those colours, so the controls do not jump.
 *
 * An alpha `a` may be present only as exactly 1 (opaque): HSV has no alpha, so a translucent
 * colour is rejected rather than having its transparency silently dropped.
 *
 * @throws RangeError for a channel that is not a whole number from 0 to 255, or an alpha
 * supplied as anything other than 1
 */
export function rgbToHsv(color: RgbColor): Hsv {
  const { r, g, b } = color;
  if (!isChannel(r) || !isChannel(g) || !isChannel(b)) throw new RangeError(`Invalid colour: ${JSON.stringify(color)}`);
  if ('a' in color && (color as { a?: unknown }).a !== 1) {
    throw new RangeError(`Not an opaque colour: ${JSON.stringify(color)}`);
  }

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s: max === 0 ? 0 : (delta / max) * 100, v: (max / 255) * 100 };
}

/**
 * The integer sRGB colour at a hue, saturation and brightness, each channel rounded to the
 * nearest whole number
 *
 * @throws RangeError for a hue outside 0 to 360, or a saturation or brightness outside 0 to 100,
 * or any value that is not a finite number
 */
export function hsvToRgb(hsv: Hsv): RgbColor {
  const { h, s, v } = hsv;
  if (!inRange(h, 360) || !inRange(s, 100) || !inRange(v, 100)) throw new RangeError(`Invalid HSV: ${JSON.stringify(hsv)}`);

  const saturation = s / 100;
  const value = v / 100;
  // The standard piecewise form: each channel's distance k around the hue circle, in sixths
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (value - value * saturation * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { r: channel(5), g: channel(3), b: channel(1) };
}

/**
 * Which saturation and brightness positions at one hue fall below the custom minimum contrast
 * against a reference colour: a grid sampled at its cells' centres, for the picker's valid-region
 * overlay. `cells` is row-major, `cells[row * cols + col]`; row 0 is the top (brightness near 100)
 * and column 0 the left (saturation near 0); 1 marks an invalid cell, 0 a valid one. Treat it as
 * read-only.
 */
export interface InvalidRegionGrid {
  cols: number;
  rows: number;
  cells: Uint8Array;
}

/**
 * A ceiling on a grid's cells, so a mistaken size cannot allocate or evaluate without bound (the
 * overlay uses 64 × 64 = 4,096)
 */
export const MAX_GRID_CELLS = 1 << 20;

/**
 * The invalid region of the saturation and brightness plane at `hue`: each cell's centre,
 * s = (col + 0.5) / cols × 100 and v = 100 − (row + 0.5) / rows × 100, converted with hsvToRgb, is
 * invalid when it does not meet the custom minimum (CUSTOM_MIN_CONTRAST, unrounded) against
 * `reference`: the same check as the draft's proposals. Deterministic; the reference is not
 * changed.
 *
 * @throws RangeError for a hue that is not finite or outside [0, 360); a column or row count that
 * is not a positive safe integer, or more cells than MAX_GRID_CELLS; or a reference that is not an
 * opaque integer RGB colour (the materials module's strict check)
 */
export function invalidRegionGrid(hue: number, reference: RgbColor, cols: number, rows: number): InvalidRegionGrid {
  if (typeof hue !== 'number' || !Number.isFinite(hue) || hue < 0 || hue >= 360) {
    throw new RangeError(`Invalid hue: ${String(hue)}`);
  }
  if (!Number.isSafeInteger(cols) || cols < 1 || !Number.isSafeInteger(rows) || rows < 1) {
    throw new RangeError(`Invalid grid size: ${String(cols)} × ${String(rows)}`);
  }
  const count = cols * rows;
  if (!Number.isSafeInteger(count) || count > MAX_GRID_CELLS) {
    throw new RangeError(`Too many grid cells: ${String(cols)} × ${String(rows)}`);
  }
  // The materials module's strict opaque-colour check, applied to one colour
  if (!isMaterial({ background: reference, glyph: reference })) {
    throw new RangeError(`Invalid reference colour: ${JSON.stringify(reference)}`);
  }

  const cells = new Uint8Array(count);
  for (let row = 0; row < rows; row++) {
    const v = 100 - ((row + 0.5) / rows) * 100;
    for (let col = 0; col < cols; col++) {
      const s = ((col + 0.5) / cols) * 100;
      const candidate = hsvToRgb({ h: hue, s, v });
      if (!meetsContrast(contrastRatio(candidate, reference), CUSTOM_MIN_CONTRAST)) cells[row * cols + col] = 1;
    }
  }
  return { cols, rows, cells };
}
