import { describe, expect, it } from 'vitest';
import type { RgbaColor } from '@/types/colors';
import { parseRgbaColor } from './colors';
import { contrastRatio, type RgbColor } from './guideColors';
import {
  assertMaterial,
  classifyMaterial,
  CUSTOM_MIN_CONTRAST,
  findMaterialPreset,
  formatContrastRatio,
  formatHexColor,
  isMaterial,
  LIMESTONE,
  MATERIAL_PRESETS,
  materialContrast,
  meetsContrast,
  parseHexColor,
  PRESET_MIN_CONTRAST,
  readSavedMaterial,
  serializeMaterial,
  toOpaqueColor,
  toStoredColor,
  type Material,
  type StoredRead,
} from './materials';

/** #rrggbb as a colour, written out here so the catalogue is checked against the approved hex */
const hex = (value: string): RgbColor => ({
  r: parseInt(value.slice(1, 3), 16),
  g: parseInt(value.slice(3, 5), 16),
  b: parseInt(value.slice(5, 7), 16),
});

const APPROVED = [
  ['limestone', 'Limestone', '#FAF8F5', '#14171D', '16.93'],
  ['dark-stela', 'Dark Stela', '#1D2026', '#F2CA50', '10.36'],
  ['obsidian-basalt', 'Obsidian Basalt', '#090B0E', '#E8DFD1', '14.92'],
  ['weathered-limestone', 'Weathered Limestone', '#C7BC9F', '#101319', '9.84'],
] as const;

const WHITE_BLACK: Material = { background: { r: 255, g: 255, b: 255 }, glyph: { r: 0, g: 0, b: 0 } };

const read = (text: string | null): StoredRead => ({ readable: true, text });
const UNREADABLE: StoredRead = { readable: false };
const stored = (c: RgbColor, a = 1) => JSON.stringify({ ...c, a });

describe('MATERIAL_PRESETS', () => {
  it('holds exactly the four approved presets, in order, with their approved colours', () => {
    expect(MATERIAL_PRESETS.map((p) => [p.id, p.name, p.background, p.glyph])).toEqual(
      APPROVED.map(([id, name, background, glyph]) => [id, name, hex(background), hex(glyph)])
    );
    expect(LIMESTONE).toBe(MATERIAL_PRESETS[0]);
    expect(LIMESTONE.id).toBe('limestone');
  });

  it('has whole channels from 0 to 255 in every preset', () => {
    for (const p of MATERIAL_PRESETS) {
      expect(isMaterial(p), p.id).toBe(true);
      for (const c of [p.background, p.glyph]) {
        expect(Object.keys(c).sort(), p.id).toEqual(['b', 'g', 'r']);
      }
    }
  });

  it('cannot be changed: the list, the presets and their colours are frozen', () => {
    expect(Object.isFrozen(MATERIAL_PRESETS)).toBe(true);
    for (const p of MATERIAL_PRESETS) {
      expect(Object.isFrozen(p)).toBe(true);
      expect(Object.isFrozen(p.background)).toBe(true);
      expect(Object.isFrozen(p.glyph)).toBe(true);
    }
    expect(() => {
      (LIMESTONE.background as { r: number }).r = 0;
    }).toThrow(TypeError);
  });

  it('gives every preset at least 7:1, shown truncated', () => {
    for (const [index, p] of MATERIAL_PRESETS.entries()) {
      const ratio = materialContrast(p);
      expect(ratio, p.id).toBeGreaterThanOrEqual(PRESET_MIN_CONTRAST);
      expect(meetsContrast(ratio, PRESET_MIN_CONTRAST), p.id).toBe(true);
      expect(formatContrastRatio(ratio), p.id).toBe(APPROVED[index][4]);
    }
  });
});

describe('formatHexColor', () => {
  it('writes each preset colour as its approved uppercase six-digit hex', () => {
    expect(MATERIAL_PRESETS.map((p) => [p.id, formatHexColor(p.background), formatHexColor(p.glyph)])).toEqual(
      APPROVED.map(([id, , background, glyph]) => [id, background, glyph])
    );
  });

  it('zero-pads every channel, as in Obsidian Basalt’s background', () => {
    expect(formatHexColor({ r: 9, g: 11, b: 14 })).toBe('#090B0E');
    expect(formatHexColor({ r: 0, g: 0, b: 0 })).toBe('#000000');
    expect(formatHexColor({ r: 255, g: 255, b: 255 })).toBe('#FFFFFF');
  });

  it('rejects a channel it would otherwise have to clamp or round', () => {
    for (const color of [{ r: 256, g: 0, b: 0 }, { r: -1, g: 0, b: 0 }, { r: 0, g: 1.5, b: 0 }, { r: 0, g: 0, b: NaN }]) {
      expect(() => formatHexColor(color), JSON.stringify(color)).toThrow(RangeError);
    }
  });
});

describe('parseHexColor', () => {
  it.each([
    ['#090B0E', { r: 9, g: 11, b: 14 }],
    ['090B0E', { r: 9, g: 11, b: 14 }],
    ['#f2ca50', { r: 242, g: 202, b: 80 }],
    ['f2CA50', { r: 242, g: 202, b: 80 }],
    ['#000000', { r: 0, g: 0, b: 0 }],
    ['FFFFFF', { r: 255, g: 255, b: 255 }],
  ])('reads %s as its colour', (text, color) => {
    expect(parseHexColor(text)).toEqual(color);
  });

  it('reads every preset colour back from its formatted hex', () => {
    for (const p of MATERIAL_PRESETS) {
      expect(parseHexColor(formatHexColor(p.background))).toEqual(p.background);
      expect(parseHexColor(formatHexColor(p.glyph))).toEqual(p.glyph);
    }
  });

  it.each([
    ['empty', ''],
    ['a lone #', '#'],
    ['three digits', '#FFF'],
    ['three digits without #', 'FFF'],
    ['five digits', '#FFFFF'],
    ['seven digits', '#FFFFFFF'],
    ['eight digits (alpha)', '#FFFFFF80'],
    ['a doubled #', '##FFFFFF'],
    ['# at the end', 'FFFFFF#'],
    ['a leading space', ' #FFFFFF'],
    ['a trailing space', '#FFFFFF '],
    ['an inner space', '#FF FFFF'],
    ['a trailing newline', '#FFFFFF\n'],
    ['a tab', '\t#FFFFFF'],
    ['a non-hex letter', '#FFFFFG'],
    ['a 0x prefix', '0xFFFFFF'],
    ['a fullwidth digit', '#FFFFF１'],
    ['an rgb() value', 'rgb(255,255,255)'],
    ['a colour name', 'white'],
  ])('rejects %s rather than trimming, stripping or completing it', (_, text) => {
    expect(parseHexColor(text)).toBeNull();
  });
});

describe('findMaterialPreset and classifyMaterial', () => {
  it('find each preset, also from a copy of its colours', () => {
    for (const p of MATERIAL_PRESETS) {
      expect(findMaterialPreset(p)).toBe(p);
      const copy: Material = { background: { ...p.background }, glyph: { ...p.glyph } };
      expect(findMaterialPreset(copy)).toBe(p);
      expect(classifyMaterial(copy)).toEqual({ kind: 'preset', preset: p });
    }
  });

  it('treat the swapped colours of a preset as Custom', () => {
    for (const p of MATERIAL_PRESETS) {
      const swapped: Material = { background: { ...p.glyph }, glyph: { ...p.background } };
      expect(findMaterialPreset(swapped), p.id).toBeNull();
      expect(classifyMaterial(swapped), p.id).toEqual({ kind: 'custom' });
    }
  });

  it('treat a difference of one in any one channel as Custom: no approximate matching', () => {
    for (const p of MATERIAL_PRESETS) {
      for (const side of ['background', 'glyph'] as const) {
        for (const channel of ['r', 'g', 'b'] as const) {
          for (const delta of [-1, 1]) {
            const value = p[side][channel] + delta;
            if (value < 0 || value > 255) continue;
            const near: Material = { background: { ...p.background }, glyph: { ...p.glyph } };
            near[side] = { ...near[side], [channel]: value };
            expect(classifyMaterial(near), `${p.id} ${side}.${channel}${delta > 0 ? '+' : ''}${delta}`).toEqual({
              kind: 'custom',
            });
          }
        }
      }
    }
  });

  it('treat white and black, which is not a preset, as Custom', () => {
    expect(classifyMaterial(WHITE_BLACK)).toEqual({ kind: 'custom' });
  });
});

describe('isMaterial and assertMaterial', () => {
  it.each([
    ['a fractional channel', { background: { r: 1.5, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a negative channel', { background: { r: 0, g: 0, b: 0 }, glyph: { r: -1, g: 0, b: 0 } }],
    ['a channel above 255', { background: { r: 256, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['NaN', { background: { r: NaN, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['Infinity', { background: { r: 0, g: 0, b: 0 }, glyph: { r: Infinity, g: 0, b: 0 } }],
    ['a missing channel', { background: { r: 0, g: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a channel as text', { background: { r: '0', g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a missing colour', { background: { r: 0, g: 0, b: 0 } }],
    ['null', null],
    ['a translucent background', { background: { r: 0, g: 0, b: 0, a: 0.5 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a transparent glyph colour', { background: { r: 0, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0, a: 0 } }],
    ['an alpha as text', { background: { r: 0, g: 0, b: 0, a: '1' }, glyph: { r: 0, g: 0, b: 0 } }],
    ['an alpha of null', { background: { r: 0, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0, a: null } }],
    ['an alpha just below 1', { background: { r: 0, g: 0, b: 0, a: 0.999 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['an unexpected colour field', { background: { r: 0, g: 0, b: 0, x: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a colour as an array', { background: [0, 0, 0], glyph: { r: 0, g: 0, b: 0 } }],
    ['a colour as text', { background: '#000000', glyph: { r: 0, g: 0, b: 0 } }],
  ])('reject %s, without clamping, rounding or dropping anything', (_name, value) => {
    expect(isMaterial(value)).toBe(false);
    expect(() => assertMaterial(value)).toThrow(RangeError);
    expect(() => serializeMaterial(value as Material)).toThrow(RangeError);
    expect(() => classifyMaterial(value as Material)).toThrow(RangeError);
    expect(() => materialContrast(value as Material)).toThrow(RangeError);
    expect(findMaterialPreset(value as Material)).toBeNull();
  });

  it('accept opaque colours with whole channels from 0 to 255, the extremes included', () => {
    expect(isMaterial(WHITE_BLACK)).toBe(true);
    expect(() => assertMaterial(WHITE_BLACK)).not.toThrow();
  });

  it('accept an alpha of exactly 1, which is opaque', () => {
    const material = { background: { r: 0, g: 0, b: 0, a: 1 }, glyph: { r: 255, g: 255, b: 255, a: 1 } };
    expect(isMaterial(material)).toBe(true);
    expect(materialContrast(material)).toBe(21);
    expect(serializeMaterial(material)).toEqual({ background: '{"r":0,"g":0,"b":0,"a":1}', glyph: '{"r":255,"g":255,"b":255,"a":1}' });
  });

  it('accept the presets, with their id and name beside the colours', () => {
    for (const p of MATERIAL_PRESETS) {
      expect(isMaterial(p), p.id).toBe(true);
      expect(() => assertMaterial(p), p.id).not.toThrow();
    }
  });

  it('never match a preset with a translucent colour, or one with any other field', () => {
    for (const p of MATERIAL_PRESETS) {
      for (const [name, change] of [
        ['translucent background', { background: { ...p.background, a: 0.5 } }],
        ['transparent glyph colour', { glyph: { ...p.glyph, a: 0 } }],
        ['extra colour field', { glyph: { ...p.glyph, x: 1 } }],
      ] as const) {
        const changed = { background: { ...p.background }, glyph: { ...p.glyph }, ...change } as unknown as Material;
        expect(findMaterialPreset(changed), `${p.id}: ${name}`).toBeNull();
        expect(() => classifyMaterial(changed), `${p.id}: ${name}`).toThrow(RangeError);
      }
      // With an alpha of exactly 1, it is still the preset
      const withAlpha = { background: { ...p.background, a: 1 }, glyph: { ...p.glyph, a: 1 } } as Material;
      expect(findMaterialPreset(withAlpha), p.id).toBe(p);
    }
  });
});

describe('toStoredColor, toOpaqueColor and serializeMaterial', () => {
  it('store an opaque colour with an alpha of exactly 1', () => {
    expect(toStoredColor({ r: 1, g: 2, b: 3 })).toEqual({ r: 1, g: 2, b: 3, a: 1 });
  });

  it('reject an invalid colour instead of storing it', () => {
    expect(() => toStoredColor({ r: 1.25, g: 2, b: 3 })).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: 300, b: 3 })).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: NaN, b: 3 })).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: 2, b: Infinity })).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: 2 } as RgbColor)).toThrow(RangeError);
  });

  it('reject a translucent colour, or one with another field, instead of storing it as opaque', () => {
    expect(() => toStoredColor({ r: 1, g: 2, b: 3, a: 0.5 } as RgbColor)).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: 2, b: 3, a: 0 } as RgbColor)).toThrow(RangeError);
    expect(() => toStoredColor({ r: 1, g: 2, b: 3, x: 0 } as RgbColor)).toThrow(RangeError);
    expect(toStoredColor({ r: 1, g: 2, b: 3, a: 1 } as RgbColor)).toEqual({ r: 1, g: 2, b: 3, a: 1 });
  });

  it('read only a fully opaque stored colour as an opaque one', () => {
    expect(toOpaqueColor({ r: 1, g: 2, b: 3, a: 1 })).toEqual({ r: 1, g: 2, b: 3 });
    expect(toOpaqueColor({ r: 1, g: 2, b: 3, a: 0.999 })).toBeNull();
    expect(toOpaqueColor({ r: 1, g: 2, b: 3, a: 0 })).toBeNull();
    expect(toOpaqueColor({ r: 1.5, g: 2, b: 3, a: 1 })).toBeNull();
    expect(toOpaqueColor({ r: 1, g: 2, b: 3, a: 1, x: 0 } as RgbaColor)).toBeNull();
  });

  it('write a material in the existing JSON RGBA format, which reads back with an alpha of 1', () => {
    const saved = serializeMaterial(LIMESTONE);
    expect(saved).toEqual({
      background: '{"r":250,"g":248,"b":245,"a":1}',
      glyph: '{"r":20,"g":23,"b":29,"a":1}',
    });
    expect(parseRgbaColor(saved.background)).toEqual({ ...LIMESTONE.background, a: 1 });
    expect(parseRgbaColor(saved.glyph)).toEqual({ ...LIMESTONE.glyph, a: 1 });
    expect(readSavedMaterial(read(saved.background), read(saved.glyph))).toEqual({
      status: 'saved',
      material: { background: { ...LIMESTONE.background }, glyph: { ...LIMESTONE.glyph } },
    });
  });
});

describe('readSavedMaterial', () => {
  const VALID = stored({ r: 10, g: 20, b: 30 });

  it('reads nothing saved as none', () => {
    expect(readSavedMaterial(read(null), read(null))).toEqual({ status: 'none' });
  });

  it('keeps a valid, opaque saved pair exactly, a preset or a custom one', () => {
    const custom: Material = { background: { r: 10, g: 20, b: 30 }, glyph: { r: 200, g: 100, b: 0 } };
    for (const material of [custom, WHITE_BLACK, ...MATERIAL_PRESETS]) {
      const result = readSavedMaterial(read(stored(material.background)), read(stored(material.glyph)));
      expect(result).toEqual({
        status: 'saved',
        material: { background: { ...material.background }, glyph: { ...material.glyph } },
      });
    }
  });

  it.each([
    ['the glyph colour missing', VALID, null],
    ['the background colour missing', null, VALID],
    ['malformed JSON', '{"r":10', VALID],
    ['a missing field', '{"r":10,"g":20,"b":30}', VALID],
    ['an unexpected field', '{"r":10,"g":20,"b":30,"a":1,"x":0}', VALID],
    ['an out-of-range channel', VALID, '{"r":300,"g":20,"b":30,"a":1}'],
    ['a fractional channel', VALID, '{"r":1.5,"g":20,"b":30,"a":1}'],
    ['an out-of-range alpha', VALID, '{"r":10,"g":20,"b":30,"a":2}'],
    ['a non-finite value', '{"r":10,"g":20,"b":30,"a":1e999}', VALID],
    ['a CSS colour', 'rgba(10, 20, 30, 1)', VALID],
    ['an empty text', '', VALID],
    ['a translucent background', stored({ r: 10, g: 20, b: 30 }, 0.4), VALID],
    ['a translucent glyph colour', VALID, stored({ r: 10, g: 20, b: 30 }, 0.999)],
    ['a transparent glyph colour', VALID, stored({ r: 10, g: 20, b: 30 }, 0)],
    ['both colours invalid', 'x', 'y'],
  ])('rejects the whole pair, never mixing it, for %s', (_name, background, glyph) => {
    const result = readSavedMaterial(read(background), read(glyph));
    expect(result).toEqual({ status: 'unsupported', texts: { background, glyph } });
    expect(result).not.toHaveProperty('material');
  });

  it.each([
    ['a valid', VALID],
    ['an invalid', 'x'],
    ['no', null],
  ])('does not judge the pair when one key cannot be read, whatever %s other side holds', (_name, other) => {
    expect(readSavedMaterial(UNREADABLE, read(other))).toEqual({ status: 'unavailable' });
    expect(readSavedMaterial(read(other), UNREADABLE)).toEqual({ status: 'unavailable' });
  });

  it('does not judge the pair when neither key can be read', () => {
    expect(readSavedMaterial(UNREADABLE, UNREADABLE)).toEqual({ status: 'unavailable' });
  });
});

describe('contrast', () => {
  it('measures the unrounded background-to-glyph ratio', () => {
    expect(materialContrast(WHITE_BLACK)).toBe(21);
    expect(materialContrast(LIMESTONE)).toBe(contrastRatio(LIMESTONE.background, LIMESTONE.glyph));
    expect(CUSTOM_MIN_CONTRAST).toBe(3);
    expect(PRESET_MIN_CONTRAST).toBe(7);
  });

  it('decides on the unrounded ratio: a minimum passes exactly, and fails just below', () => {
    expect(meetsContrast(3, CUSTOM_MIN_CONTRAST)).toBe(true);
    expect(meetsContrast(7, PRESET_MIN_CONTRAST)).toBe(true);
    expect(meetsContrast(3 - 1e-12, CUSTOM_MIN_CONTRAST)).toBe(false);
    expect(meetsContrast(2.996, CUSTOM_MIN_CONTRAST)).toBe(false);
    expect(meetsContrast(7 - 1e-12, PRESET_MIN_CONTRAST)).toBe(false);
  });

  it.each([
    [2.996, '2.99'],
    [2.999999, '2.99'],
    [3 - 2 * Number.EPSILON, '2.99'],
    [3, '3.00'],
    [1, '1.00'],
    [21, '21.00'],
    [4.5, '4.50'],
    [16.931211936288403, '16.93'],
  ])('shows %s truncated as %s, never rounded up', (ratio, shown) => {
    expect(formatContrastRatio(ratio)).toBe(shown);
  });

  it('never shows a value greater than the ratio, so a failing ratio never reads as passing', () => {
    for (let i = 0; i <= 20000; i++) {
      const ratio = 1 + i / 1000 + (i % 7) * 1e-13;
      const shown = formatContrastRatio(ratio);
      expect(Number(shown), `${ratio}`).toBeLessThanOrEqual(ratio);
      expect(ratio - Number(shown), `${ratio}`).toBeLessThan(0.01 + 1e-9);
    }
    for (const below of [3, 4.5, 7]) {
      const ratio = below - Number.EPSILON * below;
      expect(Number(formatContrastRatio(ratio)), `${ratio}`).toBeLessThan(below);
    }
  });
});
