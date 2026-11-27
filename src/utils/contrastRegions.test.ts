import { describe, expect, it } from 'vitest';
import { contrastRatio, linear, relativeLuminance, type RgbColor } from './guideColors';
import { CUSTOM_MIN_CONTRAST, LIMESTONE, MATERIAL_PRESETS, meetsContrast } from './materials';
import {
  compareCandidates,
  createColorAdjuster,
  HUE_TOLERANCE,
  isStrictlyIncreasing,
  nearestValidColor,
  oklab,
  packedKey,
  shouldPrune,
  validLuminanceRegions,
  type ChannelBox,
  type ColorAdjuster,
  type CubeRoot,
} from './contrastRegions';

const rgb = (r: number, g: number, b: number): RgbColor => ({ r, g, b });
const grey = (v: number) => rgb(v, v, v);
const BLACK = grey(0);
const WHITE = grey(255);
// Greys whose luminance (about 0.10, 0.18 and 0.30) leaves both a dark and a light valid region
const GREY_5A = grey(0x5a);
const GREY_77 = grey(0x77);
const GREY_94 = grey(0x94);
const DARK_STELA = MATERIAL_PRESETS[1];
const WEATHERED = MATERIAL_PRESETS[3];

/** The production rule: at least 3:1 on the unrounded WCAG 2.x ratio */
const isValid = (color: RgbColor, reference: RgbColor) =>
  meetsContrast(contrastRatio(color, reference), CUSTOM_MIN_CONTRAST);
const chroma = (color: RgbColor, adjuster: ColorAdjuster = DEFAULT) => {
  const { a, b } = adjuster.oklab(color);
  return Math.hypot(a, b);
};

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32) */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randomColor = (random: () => number) =>
  rgb(Math.floor(random() * 256), Math.floor(random() * 256), Math.floor(random() * 256));

const DEFAULT = createColorAdjuster();

// ---------------------------------------------------------------------------------------------
// The independent oracle: every one of the 2²⁴ colours, with no heap, bounds, warm start or
// pruning. It shares only the definition of the problem with the module (its OKLab evaluation,
// pinned below against published values, its admissibility test, and the production contrast
// check), and ranks candidates with its own comparison: smaller distance, then lower packed RGB.
// ---------------------------------------------------------------------------------------------

interface Found {
  color: RgbColor;
  distance: number;
  key: number;
  /** How many admissible valid colours share this distance */
  ties: number;
}

function exhaustive(adjuster: ColorAdjuster, proposal: RgbColor, reference: RgbColor) {
  const p = adjuster.oklab(proposal);
  const { admits } = adjuster.admissibility(p);
  const referenceLuminance = relativeLuminance(reference);
  const lab = new Float64Array(3);
  // The best colour on each side of the reference's luminance: darker, then lighter
  const sides: [Found | null, Found | null] = [null, null];
  const worst = () => Math.max(sides[0]?.distance ?? Infinity, sides[1]?.distance ?? Infinity);
  for (let r = 0; r < 256; r++) {
    for (let g = 0; g < 256; g++) {
      for (let b = 0; b < 256; b++) {
        adjuster.writeOklab(r, g, b, lab);
        const dL = lab[0] - p.L;
        const da = lab[1] - p.a;
        const db = lab[2] - p.b;
        const distance = dL * dL + da * da + db * db;
        if (distance > worst()) continue;
        if (!admits(lab[1], lab[2])) continue;
        const color = rgb(r, g, b);
        if (!isValid(color, reference)) continue;
        const side = relativeLuminance(color) < referenceLuminance ? 0 : 1;
        const found = sides[side];
        const key = r * 65536 + g * 256 + b;
        if (found === null || distance < found.distance) sides[side] = { color, distance, key, ties: 1 };
        else if (distance === found.distance) found.ties++; // a higher key: ascending order
      }
    }
  }
  const [dark, light] = sides;
  const best =
    dark === null ? light
    : light === null ? dark
    : dark.distance < light.distance || (dark.distance === light.distance && dark.key < light.key) ? dark
    : light;
  return { best, dark, light };
}

/** The largest grey valid against the reference on its dark side */
const lastValidDarkGrey = (reference: RgbColor) => {
  let v = 0;
  while (isValid(grey(v + 1), reference) && relativeLuminance(grey(v + 1)) < relativeLuminance(reference)) v++;
  return v;
};
const BOUNDARY_GREY = lastValidDarkGrey(GREY_94);

const ORACLE_CASES: [string, RgbColor, RgbColor, 'dark-only' | 'light-only' | 'both'][] = [
  ['a mid grey against a mid grey (two regions)', grey(120), GREY_77, 'both'],
  ['a light grey against Limestone’s background (dark only)', grey(200), LIMESTONE.background, 'dark-only'],
  ['a dark bluish grey against Limestone’s glyphs (light only)', rgb(60, 60, 70), LIMESTONE.glyph, 'light-only'],
  ['a saturated blue against a mid grey (two regions)', rgb(40, 60, 220), GREY_77, 'both'],
  ['a yellow against Limestone’s background', rgb(240, 220, 60), LIMESTONE.background, 'dark-only'],
  ['near black against black (light only)', grey(10), BLACK, 'light-only'],
  ['near white against white (dark only)', grey(245), WHITE, 'dark-only'],
  ['a dim gold against Dark Stela’s background', rgb(90, 70, 20), DARK_STELA.background, 'light-only'],
  ['pure red, a gamut corner, against a mid grey', rgb(255, 0, 0), GREY_77, 'both'],
  ['cyan, a gamut corner, against Weathered Limestone', rgb(0, 255, 255), WEATHERED.background, 'dark-only'],
  ['a barely chromatic grey against #5A5A5A', rgb(121, 120, 119), GREY_5A, 'both'],
  ['the grey one step past the 3:1 boundary of #949494', grey(BOUNDARY_GREY + 1), GREY_94, 'both'],
];

describe('OKLab evaluation', () => {
  it('matches Ottosson’s published values for white, red, green and blue', () => {
    const close = (color: RgbColor, L: number, a: number, b: number) => {
      const lab = oklab(color);
      expect(lab.L).toBeCloseTo(L, 5);
      expect(lab.a).toBeCloseTo(a, 5);
      expect(lab.b).toBeCloseTo(b, 5);
    };
    close(WHITE, 1, 0, 0);
    close(rgb(255, 0, 0), 0.627955, 0.224863, 0.125846);
    close(rgb(0, 255, 0), 0.86644, -0.233888, 0.179498);
    close(rgb(0, 0, 255), 0.452014, -0.032457, -0.311528);
  });

  it('gives black exactly (0, 0, 0), and every grey a chroma within the tolerance', () => {
    expect(oklab(BLACK)).toEqual({ L: 0, a: 0, b: 0 });
    for (let v = 0; v < 256; v++) expect(chroma(grey(v))).toBeLessThanOrEqual(HUE_TOLERANCE);
  });

  it('computes the same distance as the oracle’s own expression', () => {
    const random = seeded(11);
    const lab = new Float64Array(3);
    for (let i = 0; i < 200; i++) {
      const p = oklab(randomColor(random));
      const q = randomColor(random);
      DEFAULT.writeOklab(q.r, q.g, q.b, lab);
      const dL = lab[0] - p.L, da = lab[1] - p.a, db = lab[2] - p.b;
      expect(DEFAULT.squaredDistance(p, oklab(q))).toBe(dL * dL + da * da + db * db);
    }
  });
});

describe('premises of the search', () => {
  it('relies on the production linear function being strictly increasing, which it is', () => {
    expect(isStrictlyIncreasing(Array.from({ length: 256 }, (_, channel) => linear(channel)))).toBe(true);
  });

  it('detects a table that is not strictly increasing', () => {
    expect(isStrictlyIncreasing([])).toBe(true);
    expect(isStrictlyIncreasing([0.5])).toBe(true);
    expect(isStrictlyIncreasing([0, 1, 1])).toBe(false);
    expect(isStrictlyIncreasing([0, 2, 1])).toBe(false);
    expect(isStrictlyIncreasing([0, Number.NaN])).toBe(false);
  });

  it('has a valid colour for every reference: black or white', () => {
    for (let v = 0; v < 256; v++) {
      expect(isValid(BLACK, grey(v)) || isValid(WHITE, grey(v))).toBe(true);
    }
    for (const preset of MATERIAL_PRESETS) {
      for (const reference of [preset.background, preset.glyph]) {
        expect(isValid(BLACK, reference) || isValid(WHITE, reference)).toBe(true);
      }
    }
  });
});

describe('the admissible set’s geometry (admits, tested directly, not through the oracle)', () => {
  // Proposals given directly in OKLab, so the boundaries are placed exactly: chroma 0.1 along +a,
  // and the same chroma along the hue (0.6, 0.8)
  const along = DEFAULT.admissibility({ L: 0.5, a: 0.1, b: 0 });
  const rotated = DEFAULT.admissibility({ L: 0.5, a: 0.06, b: 0.08 });

  it('rejects the opposite hue', () => {
    expect(along.admits(-0.1, 0)).toBe(false);
    expect(along.admits(-0.05, 0)).toBe(false);
    expect(rotated.admits(-0.06, -0.08)).toBe(false);
  });

  it('accepts a sideways offset of 0.0029 from the hue ray and rejects 0.0031', () => {
    for (const side of [1, -1]) {
      expect(along.admits(0.05, side * 0.0029)).toBe(true);
      expect(along.admits(0.05, side * 0.0031)).toBe(false);
      // Ahead along (0.6, 0.8) by 0.05, offset along the perpendicular (0.8, −0.6)
      expect(rotated.admits(0.03 + side * 0.8 * 0.0029, 0.04 - side * 0.6 * 0.0029)).toBe(true);
      expect(rotated.admits(0.03 + side * 0.8 * 0.0031, 0.04 - side * 0.6 * 0.0031)).toBe(false);
    }
  });

  it('accepts a colour behind the origin only within a chroma of 0.003', () => {
    expect(along.admits(-0.002, 0.002)).toBe(true); // chroma about 0.0028
    expect(along.admits(-0.0029, 0)).toBe(true);
    expect(along.admits(-0.0031, 0)).toBe(false);
    expect(along.admits(-0.0025, 0.0025)).toBe(false); // chroma about 0.0035
    expect(rotated.admits(-0.0012, -0.0016)).toBe(true); // chroma 0.002, opposite hue
  });

  it('caps chroma at 0.003 above the proposal’s, even on its hue ray', () => {
    expect(along.admits(0.1029, 0)).toBe(true);
    expect(along.admits(0.1031, 0)).toBe(false);
  });

  it('ignores the hue for a proposal below a chroma of 0.003, keeping only the chroma cap', () => {
    const lowChroma = DEFAULT.admissibility({ L: 0.5, a: 0.002, b: 0 });
    // Opposite hue and sideways, at chroma 0.004: rejected by the hue rule for a chromatic proposal
    expect(lowChroma.admits(-0.004, 0)).toBe(true);
    expect(lowChroma.admits(0, 0.0049)).toBe(true);
    expect(along.admits(-0.004, 0)).toBe(false);
    // The cap: chroma at most 0.002 + 0.003
    expect(lowChroma.admits(-0.0051, 0)).toBe(false);
    expect(lowChroma.admits(0, 0.0051)).toBe(false);
  });
});

describe('validLuminanceRegions', () => {
  it('finds only a dark region against Limestone’s background, only a light one against its glyphs', () => {
    const paper = validLuminanceRegions(LIMESTONE.background);
    expect(paper.darkMax).toBeCloseTo(0.2802, 4);
    expect(paper.lightMin).toBeNull();
    const ink = validLuminanceRegions(LIMESTONE.glyph);
    expect(ink.darkMax).toBeNull();
    expect(ink.lightMin).toBeCloseTo(0.1255, 4);
  });

  it('finds both regions, either side of the reference, for a mid grey', () => {
    const { referenceLuminance, darkMax, lightMin } = validLuminanceRegions(GREY_77);
    expect(darkMax).not.toBeNull();
    expect(lightMin).not.toBeNull();
    expect(darkMax!).toBeLessThan(referenceLuminance);
    expect(lightMin!).toBeGreaterThan(referenceLuminance);
  });

  it('agrees with the production contrast check away from its thresholds', () => {
    const random = seeded(5);
    for (const reference of [GREY_5A, GREY_77, GREY_94, LIMESTONE.background, LIMESTONE.glyph, BLACK, WHITE]) {
      const { darkMax, lightMin } = validLuminanceRegions(reference);
      for (let i = 0; i < 300; i++) {
        const color = randomColor(random);
        const y = relativeLuminance(color);
        if ((darkMax !== null && Math.abs(y - darkMax) < 1e-9) || (lightMin !== null && Math.abs(y - lightMin) < 1e-9)) continue;
        const inRegion = (darkMax !== null && y <= darkMax) || (lightMin !== null && y >= lightMin);
        expect(inRegion).toBe(isValid(color, reference));
      }
    }
  });
});

describe('nearestValidColor: exact agreement with the exhaustive oracle', () => {
  it.each(ORACLE_CASES)('%s', (_, proposal, reference, regions) => {
    expect(isValid(proposal, reference)).toBe(false);
    const { best, dark, light } = exhaustive(DEFAULT, proposal, reference);
    expect(best).not.toBeNull();
    expect(DEFAULT.nearest(proposal, reference).color).toEqual(best!.color);
    expect(nearestValidColor(proposal, reference)).toEqual(best!.color);

    // Which regions the reference leaves, and that the side chosen is not beaten by the other
    expect(dark !== null).toBe(regions !== 'light-only');
    expect(light !== null).toBe(regions !== 'dark-only');
    if (dark !== null && light !== null) {
      const [chosen, other] = best === dark ? [dark, light] : [light, dark];
      expect(compareCandidates(other, chosen)).toBeGreaterThan(0);
    }
  }, 60_000);
});

describe('nearestValidColor: properties over a seeded corpus', () => {
  const REFERENCES = [
    GREY_5A, GREY_77, GREY_94, BLACK, WHITE,
    ...MATERIAL_PRESETS.flatMap((preset) => [preset.background, preset.glyph]),
  ];
  const random = seeded(2026);
  const CORPUS = Array.from({ length: 300 }, (_, i) => ({
    proposal: randomColor(random),
    reference: i % 4 === 3 ? randomColor(random) : REFERENCES[i % REFERENCES.length],
  }));

  it('returns valid proposals unchanged, as a copy, without searching', () => {
    let validCount = 0;
    for (const { proposal, reference } of CORPUS) {
      if (!isValid(proposal, reference)) continue;
      validCount++;
      const { color, nodes } = DEFAULT.nearest(proposal, reference);
      expect(color).toEqual(proposal);
      expect(color).not.toBe(proposal);
      expect(nodes).toBe(0);
    }
    expect(validCount).toBeGreaterThan(20);
  });

  it('returns a valid, admissible, deterministic and locally optimal colour for the others', () => {
    let adjusted = 0;
    let maxNodes = 0;
    let totalNodes = 0;
    for (const { proposal, reference } of CORPUS) {
      if (isValid(proposal, reference)) continue;
      adjusted++;
      const { color, nodes } = DEFAULT.nearest(proposal, reference);
      maxNodes = Math.max(maxNodes, nodes);
      totalNodes += nodes;
      // Valid on the emitted integer colour, by the production check
      expect(isValid(color, reference)).toBe(true);
      // Admissible, by the module's test and by an independent check of the chroma cap
      const p = oklab(proposal);
      const q = oklab(color);
      const { admits } = DEFAULT.admissibility(p);
      expect(admits(q.a, q.b)).toBe(true);
      expect(Math.hypot(q.a, q.b)).toBeLessThanOrEqual(Math.hypot(p.a, p.b) + HUE_TOLERANCE + 1e-12);
      // Deterministic
      expect(DEFAULT.nearest(proposal, reference)).toEqual({ color, nodes });
      // Locally optimal: no valid, admissible colour within two steps per channel ranks better
      const rank = { distance: DEFAULT.squaredDistance(p, q), key: packedKey(color.r, color.g, color.b) };
      for (let dr = -2; dr <= 2; dr++) {
        for (let dg = -2; dg <= 2; dg++) {
          for (let db = -2; db <= 2; db++) {
            const n = rgb(color.r + dr, color.g + dg, color.b + db);
            if ((dr === 0 && dg === 0 && db === 0) || [n.r, n.g, n.b].some((c) => c < 0 || c > 255)) continue;
            const nq = oklab(n);
            if (!admits(nq.a, nq.b) || !isValid(n, reference)) continue;
            const neighbour = { distance: DEFAULT.squaredDistance(p, nq), key: packedKey(n.r, n.g, n.b) };
            expect(compareCandidates(neighbour, rank)).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(adjusted).toBeGreaterThan(150);
    // A deterministic measure of the work, not a timing: Math.cbrt within an ulp or so gives the
    // same counts on any engine, give or take near-ties
    expect(maxNodes).toBeLessThanOrEqual(MAX_NODES_PER_ADJUSTMENT);
    expect(totalNodes).toBeLessThanOrEqual(MAX_TOTAL_NODES);
  }, 120_000);

  it('keeps an achromatic proposal near neutral, within twice the tolerance', () => {
    for (let v = 0; v <= 255; v += 17) {
      for (const reference of REFERENCES) {
        if (isValid(grey(v), reference)) continue;
        const color = nearestValidColor(grey(v), reference);
        expect(chroma(color)).toBeLessThanOrEqual(2 * HUE_TOLERANCE);
        expect(nearestValidColor(grey(v), reference)).toEqual(color);
      }
    }
  });

  it('finds the same colours without the chroma pruning', () => {
    const noChroma = createColorAdjuster({ chromaPruning: false });
    for (const { proposal, reference } of CORPUS.slice(0, 40)) {
      if (isValid(proposal, reference)) continue;
      expect(noChroma.nearest(proposal, reference).color).toEqual(DEFAULT.nearest(proposal, reference).color);
    }
  }, 60_000);

  it('finds the same colour without the feasibility pruning, which saves almost all the work', () => {
    // One case only: without this pruning a search takes millions of boxes (seconds), which is
    // also what the module falls back to should `linear` ever not be strictly increasing
    const proposal = rgb(158, 38, 56);
    const pruned = DEFAULT.nearest(proposal, GREY_77);
    const unpruned = createColorAdjuster({ feasibilityPruning: false }).nearest(proposal, GREY_77);
    expect(unpruned.color).toEqual(pruned.color);
    expect(unpruned.nodes).toBeGreaterThan(100 * pruned.nodes);
  }, 60_000);
});

describe('nearestValidColor: boundary and input handling', () => {
  it('keeps a grey just meeting 3:1 and adjusts the next one, which just fails', () => {
    const passing = grey(BOUNDARY_GREY);
    const failing = grey(BOUNDARY_GREY + 1);
    expect(contrastRatio(passing, GREY_94)).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
    expect(contrastRatio(failing, GREY_94)).toBeLessThan(CUSTOM_MIN_CONTRAST);
    expect(nearestValidColor(passing, GREY_94)).toEqual(passing);
    const adjusted = nearestValidColor(failing, GREY_94);
    expect(adjusted).not.toEqual(failing);
    expect(isValid(adjusted, GREY_94)).toBe(true);
  });

  it('never changes the reference, and accepts frozen colours', () => {
    const proposal = Object.freeze(rgb(120, 120, 120));
    const reference = Object.freeze({ ...GREY_77 });
    nearestValidColor(proposal, reference);
    expect(reference).toEqual(GREY_77);
    expect(proposal).toEqual(rgb(120, 120, 120));
  });

  it('accepts an alpha of exactly 1 and rejects anything else, rather than clamping or rounding', () => {
    expect(nearestValidColor({ r: 120, g: 120, b: 120, a: 1 } as RgbColor, GREY_77)).toEqual(
      nearestValidColor(grey(120), GREY_77),
    );
    const invalid: unknown[] = [
      { r: 1.5, g: 0, b: 0 },
      { r: 256, g: 0, b: 0 },
      { r: -1, g: 0, b: 0 },
      { r: Number.NaN, g: 0, b: 0 },
      { r: 0, g: 0 },
      { r: 0, g: 0, b: 0, a: 0.5 },
      { r: 0, g: 0, b: 0, extra: 1 },
      [0, 0, 0],
      null,
    ];
    for (const value of invalid) {
      expect(() => nearestValidColor(value as RgbColor, GREY_77)).toThrow(RangeError);
      expect(() => nearestValidColor(grey(120), value as RgbColor)).toThrow(RangeError);
      expect(() => validLuminanceRegions(value as RgbColor)).toThrow(RangeError);
      expect(() => oklab(value as RgbColor)).toThrow(RangeError);
    }
  });
});

describe('the search’s pruning rules', () => {
  const randomBox = (random: () => number, maxSide: number): ChannelBox => {
    const side = () => 1 + Math.floor(random() * maxSide);
    const sr = side(), sg = side(), sb = side();
    const r0 = Math.floor(random() * (257 - sr)), g0 = Math.floor(random() * (257 - sg)), b0 = Math.floor(random() * (257 - sb));
    return { r0, r1: r0 + sr - 1, g0, g1: g0 + sg - 1, b0, b1: b0 + sb - 1 };
  };
  const colorsIn = function* (box: ChannelBox) {
    for (let r = box.r0; r <= box.r1; r++) for (let g = box.g0; g <= box.g1; g++) for (let b = box.b0; b <= box.b1; b++) yield rgb(r, g, b);
  };

  /** Lower bounds against every colour of random boxes, with no slack: violations and colours seen */
  const checkBounds = (adjuster: ColorAdjuster, seed: number, boxes: number, maxSide: number) => {
    const random = seeded(seed);
    let violations = 0;
    let colours = 0;
    for (let i = 0; i < boxes; i++) {
      const p = adjuster.oklab(randomColor(random));
      const box = randomBox(random, maxSide);
      const bound = adjuster.lowerBound(box, p);
      for (const color of colorsIn(box)) {
        colours++;
        if (adjuster.squaredDistance(p, adjuster.oklab(color)) < bound) violations++;
      }
    }
    return { violations, colours };
  };

  it('never bounds above any colour in a box (zero slack)', () => {
    const { violations, colours } = checkBounds(DEFAULT, 1, 1500, 8);
    expect(colours).toBeGreaterThan(50_000);
    expect(violations).toBe(0);
  });

  it('bounds a single colour by exactly its own distance when the cube root is not widened', () => {
    // The same expressions, in the same order, for leaves and bounds: no rounding apart
    const unwidened = createColorAdjuster({ widenCubeRoot: false });
    const random = seeded(2);
    for (let i = 0; i < 2000; i++) {
      const p = unwidened.oklab(randomColor(random));
      const color = randomColor(random);
      const box = { r0: color.r, r1: color.r, g0: color.g, g1: color.g, b0: color.b, b1: color.b };
      expect(unwidened.lowerBound(box, p)).toBe(unwidened.squaredDistance(p, unwidened.oklab(color)));
    }
    expect(checkBounds(unwidened, 3, 500, 6).violations).toBe(0);
  });

  it('prunes only on a strictly greater bound, and ranks ties by packed RGB', () => {
    expect(shouldPrune(0.5, 0.5)).toBe(false);
    expect(shouldPrune(0.4, 0.5)).toBe(false);
    expect(shouldPrune(0.5000000000000001, 0.5)).toBe(true);
    expect(compareCandidates({ distance: 1, key: 9 }, { distance: 2, key: 0 })).toBeLessThan(0);
    expect(compareCandidates({ distance: 1, key: 3 }, { distance: 1, key: 4 })).toBeLessThan(0);
    expect(compareCandidates({ distance: 1, key: 4 }, { distance: 1, key: 3 })).toBeGreaterThan(0);
    expect(compareCandidates({ distance: 1, key: 4 }, { distance: 1, key: 4 })).toBe(0);
    expect(packedKey(1, 2, 3)).toBe(0x010203);
  });

  it('never discards a box holding a valid colour: both corners fail only when every colour does', () => {
    const random = seeded(4);
    let infeasible = 0;
    let feasible = 0;
    for (const reference of [GREY_5A, GREY_77, GREY_94, LIMESTONE.background, LIMESTONE.glyph, BLACK, WHITE]) {
      for (let i = 0; i < 300; i++) {
        const box = randomBox(random, 6);
        const cornersFail = !isValid(rgb(box.r0, box.g0, box.b0), reference) && !isValid(rgb(box.r1, box.g1, box.b1), reference);
        const anyValid = [...colorsIn(box)].some((color) => isValid(color, reference));
        if (cornersFail) {
          infeasible++;
          expect(anyValid).toBe(false);
        } else if (anyValid) feasible++;
      }
    }
    expect(infeasible).toBeGreaterThan(100);
    expect(feasible).toBeGreaterThan(100);
  });

  it('keeps ties: with a coarse monotone cube root, the lowest packed RGB of many equal minimisers wins', () => {
    // The largest multiple of 1/64 whose cube does not exceed x: exactly monotone by construction
    // (integer cubes against x · 64³), and coarse enough that many colours share a distance
    const lattice: CubeRoot = (x) => {
      const scaled = x * 262144;
      let k = Math.floor(Math.cbrt(scaled));
      while (k > 0 && k * k * k > scaled) k--;
      while ((k + 1) * (k + 1) * (k + 1) <= scaled) k++;
      return k / 64;
    };
    const coarse = createColorAdjuster({ cubeRoot: lattice });
    const { best } = exhaustive(coarse, grey(120), GREY_77);
    expect(best!.ties).toBeGreaterThan(1);
    expect(coarse.nearest(grey(120), GREY_77).color).toEqual(best!.color);
  }, 120_000);
});

describe('the cube-root assumption', () => {
  // Math.cbrt scaled by a deterministic factor 1 + u·2⁻⁵²·maxError, u in [−1, 1) from the input's
  // bits: an error of up to about 2 × maxError ulp beyond Math.cbrt's own, jumping up and down
  // between neighbouring inputs (not monotone)
  const view = new Float64Array(1);
  const words = new Uint32Array(view.buffer);
  const perturbed =
    (maxError: number): CubeRoot =>
    (x) => {
      const y = Math.cbrt(x);
      if (y === 0) return 0;
      view[0] = x;
      const u = ((Math.imul(words[0] ^ words[1], 2654435761) >>> 0) / 4294967296) * 2 - 1;
      return y * (1 + u * maxError * 2 ** -52);
    };
  // About 2000 ulp at most: within the 2047 the widening covers
  const withinBound = createColorAdjuster({ cubeRoot: perturbed(1000) });
  // About 2·10⁶ ulp: far outside it
  const outsideBound = createColorAdjuster({ cubeRoot: perturbed(1e6) });

  it('perturbs the cube root non-monotonically (so the following tests mean something)', () => {
    const f = perturbed(1000);
    let decreases = 0;
    for (let i = 0; i < 1000; i++) if (f(0.5 + (i + 1) * 2 ** -50) < f(0.5 + i * 2 ** -50)) decreases++;
    expect(decreases).toBeGreaterThan(100);
  });

  it('keeps the bounds sound for a non-monotone cube root within the assumed error', () => {
    expect(checkBoundsWith(withinBound)).toBe(0);
  });

  it.each([
    ['a saturated blue against a mid grey', rgb(40, 60, 220), GREY_77],
    ['a light grey against Limestone’s background', grey(200), LIMESTONE.background],
  ])('still finds the oracle’s colour for %s with that cube root', (_, proposal, reference) => {
    const { best } = exhaustive(withinBound, proposal, reference);
    expect(withinBound.nearest(proposal, reference).color).toEqual(best!.color);
  }, 60_000);

  // With the assumption deliberately broken, only the unconditional guarantees are checked:
  // minimality is not, as it is not claimed
  it('stays safe with a cube root far outside the assumed error: valid, admissible, unchanged when valid', () => {
    const random = seeded(77);
    const references = [GREY_5A, GREY_77, GREY_94, LIMESTONE.background, LIMESTONE.glyph, BLACK, WHITE];
    for (let i = 0; i < 60; i++) {
      const proposal = randomColor(random);
      const reference = references[i % references.length];
      const { color } = outsideBound.nearest(proposal, reference);
      expect(isValid(color, reference)).toBe(true);
      if (isValid(proposal, reference)) {
        expect(color).toEqual(proposal);
      } else {
        const q = outsideBound.oklab(color);
        expect(outsideBound.admissibility(outsideBound.oklab(proposal)).admits(q.a, q.b)).toBe(true);
      }
    }
  }, 60_000);

  it('throws a plain Error, not a RangeError, when no admissible colour meets the contrast minimum', () => {
    // The injected cube root is finite and strictly monotone; scaling by an exact power of two keeps
    // it so. Black has zero chroma, so an admissible candidate must have a chroma of at most 0.003.
    // An exhaustive check of all 2^24 integer sRGB colours (Node 22 / V8) found that, under this
    // cube root, every colour meeting 3:1 against black has a chroma above that limit, so no
    // candidate is accepted and the real search reaches its no-result Error. That scan is evidence
    // from the tested engine, not an engine-independent proof
    const cubeRoot = (x: number) => Math.cbrt(x) * 2 ** 20;
    let thrown: unknown;
    try {
      createColorAdjuster({ cubeRoot }).nearest(BLACK, BLACK);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(RangeError);
    expect((thrown as Error).message).toBe(
      'No admissible colour meets the contrast minimum (Math.cbrt far outside its expected accuracy)',
    );
  });

  function checkBoundsWith(adjuster: ColorAdjuster) {
    const random = seeded(9);
    let violations = 0;
    for (let i = 0; i < 1000; i++) {
      const p = adjuster.oklab(randomColor(random));
      const r0 = Math.floor(random() * 250), g0 = Math.floor(random() * 250), b0 = Math.floor(random() * 250);
      const box = { r0, r1: r0 + 5, g0, g1: g0 + 5, b0, b1: b0 + 5 };
      const bound = adjuster.lowerBound(box, p);
      for (let r = r0; r <= r0 + 5; r++) {
        for (let g = g0; g <= g0 + 5; g++) {
          for (let b = b0; b <= b0 + 5; b++) {
            if (adjuster.squaredDistance(p, adjuster.oklab(rgb(r, g, b))) < bound) violations++;
          }
        }
      }
    }
    return violations;
  }
});

// The work ceilings for the seeded corpus, with headroom over the counts measured in S4a under
// Node 22 (V8 12.4): 153 adjusted proposals, at most 17,133 boxes for one, 486,973 in all
const MAX_NODES_PER_ADJUSTMENT = 25_000;
const MAX_TOTAL_NODES = 700_000;
