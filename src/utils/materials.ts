/**
 * UI-15's materials: a background and a glyph colour chosen together, both opaque.
 *
 * - Four presets, shared by the light and dark themes. A pair is a preset only when all six of
 *   its channels equal the preset's exactly; any other valid pair is a Custom material.
 * - Materials are saved under the existing colour keys, in the existing JSON RGBA format
 *   (serializeRgbaColor and parseRgbaColor), with an alpha of exactly 1.
 * - The two saved colours are read as one pair: a pair is kept only when both colours are valid
 *   and opaque, and is otherwise rejected as a whole, never mixed with a default colour.
 * - Background-to-glyph contrast (WCAG 2.x, contrastRatio): presets target at least 7:1, custom
 *   materials need at least 3:1. Decisions use the unrounded ratio; the ratio is shown truncated
 *   to two decimal places, never rounded up.
 */
import type { RgbaColor } from '@/types/colors';
import { parseRgbaColor, serializeRgbaColor } from '@utils/colors';
import { contrastRatio, type RgbColor } from '@utils/guideColors';

/** An opaque background and glyph colour, with whole channels from 0 to 255 */
export interface Material {
  background: RgbColor;
  glyph: RgbColor;
}

export type MaterialPresetId = 'limestone' | 'dark-stela' | 'obsidian-basalt' | 'weathered-limestone';

export interface MaterialPreset extends Material {
  id: MaterialPresetId;
  name: string;
}

const preset = (id: MaterialPresetId, name: string, background: RgbColor, glyph: RgbColor): MaterialPreset =>
  Object.freeze({ id, name, background: Object.freeze({ ...background }), glyph: Object.freeze({ ...glyph }) });

/** The four presets, in their approved order */
export const MATERIAL_PRESETS: readonly MaterialPreset[] = Object.freeze([
  preset('limestone', 'Limestone', { r: 0xfa, g: 0xf8, b: 0xf5 }, { r: 0x14, g: 0x17, b: 0x1d }), // #FAF8F5, #14171D
  preset('dark-stela', 'Dark Stela', { r: 0x1d, g: 0x20, b: 0x26 }, { r: 0xf2, g: 0xca, b: 0x50 }), // #1D2026, #F2CA50
  preset('obsidian-basalt', 'Obsidian Basalt', { r: 0x09, g: 0x0b, b: 0x0e }, { r: 0xe8, g: 0xdf, b: 0xd1 }), // #090B0E, #E8DFD1
  preset('weathered-limestone', 'Weathered Limestone', { r: 0xc7, g: 0xbc, b: 0x9f }, { r: 0x10, g: 0x13, b: 0x19 }), // #C7BC9F, #101319
]);

/** The material used in place of a rejected saved pair */
export const LIMESTONE: MaterialPreset = MATERIAL_PRESETS[0];

const isChannel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;

const OPAQUE_FIELDS = ['r', 'g', 'b'] as const;

/**
 * Whether a value is exactly an opaque colour: own fields r, g and b, whole numbers from 0 to 255,
 * and nothing else, except an alpha `a` of exactly 1. A translucent colour, or one with any other
 * field, is rejected rather than read as opaque: its alpha would otherwise be silently dropped.
 */
const isOpaqueColor = (value: unknown): value is RgbColor => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const fields = Object.keys(value);
  if (!fields.every((field) => field === 'a' || (OPAQUE_FIELDS as readonly string[]).includes(field))) return false;
  const { r, g, b } = value as Record<string, unknown>;
  if (!isChannel(r) || !isChannel(g) || !isChannel(b)) return false;
  return !fields.includes('a') || (value as Record<string, unknown>).a === 1;
};

/**
 * Whether a value is a material: two colours, each exactly opaque (isOpaqueColor). Other fields
 * of the material itself are allowed, as a preset's id and name.
 */
export function isMaterial(value: unknown): value is Material {
  if (typeof value !== 'object' || value === null) return false;
  const { background, glyph } = value as Record<string, unknown>;
  return isOpaqueColor(background) && isOpaqueColor(glyph);
}

/**
 * Checks a material, rejecting rather than clamping, rounding or dropping anything
 *
 * @throws RangeError for a missing, fractional, non-finite or out-of-range channel, an alpha
 * other than exactly 1, or any other field in a colour
 */
export function assertMaterial(value: unknown): asserts value is Material {
  if (!isMaterial(value)) throw new RangeError(`Invalid material: ${JSON.stringify(value)}`);
}

const assertOpaqueColor = (value: unknown): RgbColor => {
  if (!isOpaqueColor(value)) throw new RangeError(`Invalid opaque colour: ${JSON.stringify(value)}`);
  return value;
};

/**
 * An opaque colour as uppercase six-digit hex with a leading `#`, each channel zero-padded: e.g.
 * `#090B0E`. Only for display: what is saved stays the JSON RGBA format.
 *
 * @throws RangeError for a channel that is not a whole number from 0 to 255: never clamped or
 * rounded into a different colour
 */
export function formatHexColor(color: RgbColor): string {
  const { r, g, b } = color;
  if (!isChannel(r) || !isChannel(g) || !isChannel(b)) throw new RangeError(`Invalid colour: ${JSON.stringify(color)}`);
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Exactly six hexadecimal digits, with or without one leading `#`, in either case */
const HEX_COLOR = /^#?([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/;

/**
 * The colour typed as six-digit hex (`#RRGGBB` or `RRGGBB`, in either case), or null for
 * anything else. The text is never trimmed, stripped or completed: surrounding spaces, three or
 * eight digits, a doubled `#` or any other character make it invalid, so it is never read as a
 * different colour.
 */
export function parseHexColor(text: string): RgbColor | null {
  const match = HEX_COLOR.exec(text);
  if (!match) return null;
  return { r: parseInt(match[1], 16), g: parseInt(match[2], 16), b: parseInt(match[3], 16) };
}

const sameColor = (a: RgbColor, b: RgbColor) => a.r === b.r && a.g === b.g && a.b === b.b;

/**
 * The preset whose colours equal the material's exactly, channel by channel, or null; null too
 * for anything that is not a valid material (isMaterial), so a translucent colour never matches
 */
export function findMaterialPreset(material: Material): MaterialPreset | null {
  if (!isMaterial(material)) return null;
  return (
    MATERIAL_PRESETS.find((p) => sameColor(p.background, material.background) && sameColor(p.glyph, material.glyph)) ??
    null
  );
}

export type MaterialClassification = { kind: 'preset'; preset: MaterialPreset } | { kind: 'custom' };

/**
 * A material is a preset only on an exact match; any other material is Custom
 *
 * @throws RangeError for an invalid material (assertMaterial)
 */
export function classifyMaterial(material: Material): MaterialClassification {
  assertMaterial(material);
  const found = findMaterialPreset(material);
  return found ? { kind: 'preset', preset: found } : { kind: 'custom' };
}

/**
 * An opaque colour in the stored RGBA shape, with an alpha of exactly 1
 *
 * @throws RangeError for an invalid opaque colour (isOpaqueColor): never converts a translucent one
 */
export function toStoredColor(color: RgbColor): RgbaColor {
  const { r, g, b } = assertOpaqueColor(color);
  return { r, g, b, a: 1 };
}

/** A stored colour as an opaque one, or null unless its alpha is exactly 1 */
export function toOpaqueColor(color: RgbaColor): RgbColor | null {
  if (color.a !== 1 || !isOpaqueColor(color)) return null;
  return { r: color.r, g: color.g, b: color.b };
}

/**
 * A material as stored: each colour in the existing JSON RGBA format, with an alpha of 1
 *
 * @throws RangeError for an invalid material
 */
export function serializeMaterial(material: Material): { background: string; glyph: string } {
  assertMaterial(material);
  return {
    background: serializeRgbaColor(toStoredColor(material.background)),
    glyph: serializeRgbaColor(toStoredColor(material.glyph)),
  };
}

/** The result of reading one stored key: its text (null if absent), or a failed read */
export type StoredRead = { readable: true; text: string | null } | { readable: false };

/**
 * The saved material, read as one pair:
 * - none: both keys were read and neither is saved, the normal first use
 * - saved: both keys were read and hold valid, opaque colours
 * - unsupported: both keys were read, but the pair is incomplete, invalid or translucent; the
 *   texts read are kept, so that recovery removes only what was rejected
 * - unavailable: a key could not be read, so the pair is not judged at all
 */
export type SavedMaterialRead =
  | { status: 'none' }
  | { status: 'saved'; material: Material }
  | { status: 'unsupported'; texts: { background: string | null; glyph: string | null } }
  | { status: 'unavailable' };

/**
 * Reads the saved background and glyph colours as one pair, never mixing a saved colour with a
 * default one. A failed read on either side makes the whole pair unavailable, whatever the other
 * side holds.
 */
export function readSavedMaterial(background: StoredRead, glyph: StoredRead): SavedMaterialRead {
  if (!background.readable || !glyph.readable) return { status: 'unavailable' };
  if (background.text === null && glyph.text === null) return { status: 'none' };

  const parse = (text: string | null) => {
    const color = parseRgbaColor(text);
    return color ? toOpaqueColor(color) : null;
  };
  const savedBackground = parse(background.text);
  const savedGlyph = parse(glyph.text);
  if (!savedBackground || !savedGlyph) {
    return { status: 'unsupported', texts: { background: background.text, glyph: glyph.text } };
  }
  return { status: 'saved', material: { background: savedBackground, glyph: savedGlyph } };
}

/** The least contrast a preset targets */
export const PRESET_MIN_CONTRAST = 7;
/** The least contrast a custom material needs */
export const CUSTOM_MIN_CONTRAST = 3;

/**
 * The material's background-to-glyph contrast ratio (WCAG 2.x), unrounded, from 1 to 21
 *
 * @throws RangeError for an invalid material (assertMaterial): a translucent colour is not
 * measured as if it were opaque
 */
export function materialContrast(material: Material): number {
  assertMaterial(material);
  return contrastRatio(material.background, material.glyph);
}

/** Whether a contrast ratio reaches a minimum, judged on the unrounded ratio */
export function meetsContrast(ratio: number, minimum: number): boolean {
  return ratio >= minimum;
}

/**
 * A contrast ratio for display, truncated to two decimal places and never rounded up: the value
 * shown is never greater than the ratio, so a failing ratio never reads as a passing one
 */
export function formatContrastRatio(ratio: number): string {
  let truncated = Math.floor(ratio * 100) / 100;
  // ratio * 100 can round up to the next whole number, e.g. (3 − 2ε) × 100 gives exactly 300
  if (truncated > ratio) truncated = (Math.floor(ratio * 100) - 1) / 100;
  return truncated.toFixed(2);
}
