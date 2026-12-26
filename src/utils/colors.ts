import type { RgbaColor } from '@/types/colors';

export function rgbaToCss({ r, g, b, a }: RgbaColor): string {
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** The fields of a stored colour: exactly these, no more and no fewer */
const RGBA_FIELDS = ['r', 'g', 'b', 'a'] as const;

const isChannel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;

const isAlpha = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

/**
 * Writes a colour as stored: JSON with its four fields, e.g. {"r":255,"g":255,"b":255,"a":1}
 */
export function serializeRgbaColor({ r, g, b, a }: RgbaColor): string {
  return JSON.stringify({ r, g, b, a });
}

/**
 * Reads a stored colour, or returns null if it is not exactly a valid one: JSON for an object
 * with only the fields r, g and b, integers from 0 to 255, and a, a number from 0 to 1: the stored
 * format. Any alpha is read, so that a translucent pair saved by an earlier version, when the
 * colour pickers could set one, is recognised and rejected as a pair (readSavedMaterial). Anything
 * else is rejected rather than clamped or rounded.
 *
 * @param stored - The stored text, or null if nothing is stored
 */
export function parseRgbaColor(stored: string | null): RgbaColor | null {
  if (stored === null) return null;

  let value: unknown;
  try {
    // A number too large for a double, such as 1e999, is parsed as Infinity and rejected below
    value = JSON.parse(stored);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const fields = Object.keys(value);
  if (fields.length !== RGBA_FIELDS.length || !RGBA_FIELDS.every((field) => fields.includes(field))) {
    return null;
  }

  const { r, g, b, a } = value as Record<string, unknown>;
  if (!isChannel(r) || !isChannel(g) || !isChannel(b) || !isAlpha(a)) return null;
  return { r, g, b, a };
}
