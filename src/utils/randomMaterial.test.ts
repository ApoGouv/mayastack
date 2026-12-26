import { afterEach, describe, expect, it, vi } from 'vitest';
import { nearestValidColor } from '@utils/contrastRegions';
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { CUSTOM_MIN_CONTRAST, isMaterial, materialContrast } from '@utils/materials';
import type { RandomBelow } from '@utils/randomNumber';
import { FALLBACK_STEPS, RANDOM_GLYPH_ATTEMPTS, randomMaterial } from './randomMaterial';

vi.mock('@utils/contrastRegions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/contrastRegions')>();
  return { ...actual, nearestValidColor: vi.fn(actual.nearestValidColor) };
});
// The real contrast ratio, counted
vi.mock('@utils/guideColors', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/guideColors')>();
  return { ...actual, contrastRatio: vi.fn(actual.contrastRatio) };
});
const ratioSpy = vi.mocked(contrastRatio);

afterEach(() => vi.clearAllMocks());

/** A deterministic uniform source (mulberry32), as randomBelow, with every call recorded */
function seeded(seed: number) {
  let state = seed >>> 0;
  const calls: number[] = [];
  const randomBelow: RandomBelow = (n) => {
    calls.push(n);
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
  };
  return { randomBelow, calls };
}

/** A source that returns these values in turn, recording each call */
function scripted(values: number[]) {
  const calls: number[] = [];
  const randomBelow: RandomBelow = (n) => {
    calls.push(n);
    if (calls.length > values.length) throw new Error('scripted source exhausted');
    return values[calls.length - 1];
  };
  return { randomBelow, calls };
}

const MAX_DRAWS = 3 + 3 * RANDOM_GLYPH_ATTEMPTS;
/** 12 candidates, 2 to choose the extreme, 7 mixes before it, 1 final check: 22 */
const MAX_RATIOS = RANDOM_GLYPH_ATTEMPTS + FALLBACK_STEPS + 2;
const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };

describe('randomMaterial (UI-15 S5b, CP3c)', () => {
  it('always returns an opaque material meeting 3:1 unrounded, within the bounded draws, for many seeds', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const { randomBelow, calls } = seeded(seed);
      ratioSpy.mockClear();
      const material = randomMaterial(randomBelow);
      // Counted at once, before this test's own contrast check below
      const ratios = ratioSpy.mock.calls.length;
      expect(isMaterial(material), `seed ${seed}`).toBe(true);
      expect(Object.keys(material.background).sort()).toEqual(['b', 'g', 'r']);
      expect(Object.keys(material.glyph).sort()).toEqual(['b', 'g', 'r']);
      expect(materialContrast(material), `seed ${seed}`).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
      expect(calls.length).toBeLessThanOrEqual(MAX_DRAWS);
      expect(calls.every((n) => n === 256)).toBe(true);
      expect(ratios).toBeLessThanOrEqual(MAX_RATIOS);
    }
    expect(nearestValidColor).not.toHaveBeenCalled();
  });

  it('is deterministic for a deterministic source', () => {
    expect(randomMaterial(seeded(42).randomBelow)).toEqual(randomMaterial(seeded(42).randomBelow));
    expect(randomMaterial(seeded(42).randomBelow)).not.toEqual(randomMaterial(seeded(43).randomBelow));
  });

  it('takes the first glyph that meets 3:1: the background, then glyph candidates, three channels each', () => {
    // A background of black; a first glyph candidate of black (1:1), then white (21:1)
    const { randomBelow, calls } = scripted([0, 0, 0, 0, 0, 0, 255, 255, 255]);
    expect(randomMaterial(randomBelow)).toEqual({ background: BLACK, glyph: WHITE });
    expect(calls).toHaveLength(9);
  });

  it('falls back, bounded, when every candidate fails: still meeting 3:1, with no adjustment search', () => {
    // A mid grey, where black and white contrast about equally (about 4.6:1), and every glyph
    // candidate that same grey (1:1): the most draws there can be
    const grey = 118;
    const { randomBelow, calls } = scripted(Array<number>(MAX_DRAWS).fill(grey));
    ratioSpy.mockClear();
    const material = randomMaterial(randomBelow);
    expect(ratioSpy.mock.calls.length).toBeLessThanOrEqual(MAX_RATIOS);
    expect(calls).toHaveLength(MAX_DRAWS);
    expect(material.background).toEqual({ r: grey, g: grey, b: grey });
    expect(materialContrast(material)).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
    // A mix of the grey toward an extreme: still a grey
    expect(material.glyph.r).toBe(material.glyph.g);
    expect(material.glyph.g).toBe(material.glyph.b);
    expect(nearestValidColor).not.toHaveBeenCalled();
  });

  it('reaches exactly the bound of contrast checks when every mix but the last before the extreme fails', () => {
    // A #707070 background, and every glyph candidate #282828 (below 3:1 against it). White
    // contrasts more, so the last candidate is mixed toward white: the first six mixes, darker
    // than or too near the background, fail; the seventh, #E4E4E4, meets 3:1. Every check is made:
    // 12 candidates, 2 to choose the extreme, 7 mixes, 1 final check
    const { randomBelow, calls } = scripted([112, 112, 112, ...Array<number>(3 * RANDOM_GLYPH_ATTEMPTS).fill(40)]);
    ratioSpy.mockClear();
    const material = randomMaterial(randomBelow);
    // Counted at once, before this test's own contrast check below
    const ratios = ratioSpy.mock.calls.length;
    expect(ratios).toBe(MAX_RATIOS);
    expect(MAX_RATIOS).toBe(22);
    expect(calls).toHaveLength(MAX_DRAWS);
    expect(material).toEqual({ background: { r: 112, g: 112, b: 112 }, glyph: { r: 228, g: 228, b: 228 } });
    expect(materialContrast(material)).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
    expect(nearestValidColor).not.toHaveBeenCalled();
  });

  it.each([
    ['black', 0],
    ['white', 255],
    ['a dark grey', 40],
    ['a light grey', 200],
  ])('falls back against %s as well', (_, level) => {
    const { randomBelow } = scripted(Array<number>(MAX_DRAWS).fill(level));
    const material = randomMaterial(randomBelow);
    expect(materialContrast(material)).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
  });

  it('can always fall back: black or white meets 3:1 against every colour (at least √21:1)', () => {
    // The guarantee the fallback rests on, checked on a lattice of colours and every grey
    const colours: RgbColor[] = [];
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) colours.push({ r, g, b });
    for (let v = 0; v <= 255; v++) colours.push({ r: v, g: v, b: v });
    for (const colour of colours) {
      const best = Math.max(contrastRatio(WHITE, colour), contrastRatio(BLACK, colour));
      expect(best).toBeGreaterThanOrEqual(Math.sqrt(21) - 1e-9);
    }
  });
});
