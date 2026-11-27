/**
 * UI-15 S4a: contrast regions and the hue-preserving, chroma-constrained nearest-valid-colour
 * adjustment, used by the Custom Material picker when its adjustment toggle is on.
 *
 * Validity is the production rule: a colour Q is valid against a reference R when
 * `meetsContrast(contrastRatio(Q, R), CUSTOM_MIN_CONTRAST)`, on the unrounded WCAG 2.x ratio. By
 * luminance alone, the valid colours form at most two regions: those dark enough and those light
 * enough (validLuminanceRegions).
 *
 * nearestValidColor(P, R) returns an integer sRGB colour Q that:
 * 1. meets the production 3:1 contrast check against R;
 * 2. lies within HUE_TOLERANCE of P's hue ray in OKLab a–b, with chroma at most HUE_TOLERANCE
 *    above P's (the admissible set; when P's own chroma is below HUE_TOLERANCE, the hue
 *    condition is dropped);
 * 3. is P itself (the same channels) when P already meets 3:1.
 * These hold on every conforming JavaScript engine, in this sense: (1) is the production contrast
 * check itself, and (2) is evaluated with this module's floating-point OKLab calculation (its
 * Math.cbrt included) on the executing engine. It is not a guarantee about exact OKLab values, the
 * same on every engine. A valid admissible colour always exists: black (exactly (0, 0, 0) in
 * OKLab, as Math.cbrt(+0) is +0) is valid whenever the reference is light enough, and white
 * otherwise; white is admissible unless Math.cbrt errs by more than about 6·10⁻⁴ near 1. Should
 * none be found, the function throws a plain Error (not a RangeError) rather than return a colour
 * that fails (1) or (2).
 *
 * In addition, Q minimises the module's floating-point OKLab distance (ΔE_OK, squared) to P over
 * all colours satisfying (1) and (2), ties going to the lowest packed RGB value. This minimality
 * is conditional: it assumes Math.cbrt is accurate to within 2047 ulp
 * (CUBE_ROOT_ASSUMED_MAX_ERROR_ULP). ECMAScript leaves Math.cbrt's accuracy to the
 * implementation. The engines' sources state correct rounding (llvm-libc, used by current V8) or
 * an error under 0.667 ulp (fdlibm, SpiderMonkey); JavaScriptCore uses the platform C library
 * and states no bound. If the assumption failed, Q would still satisfy (1)–(3) but might not be
 * the nearest such colour. Q is not the globally nearest valid colour: colours outside the hue
 * and chroma constraints are not considered.
 *
 * The search is a branch-and-bound over the integer RGB cube, with no slack:
 * - Every OKLab value, distance and admissibility test, for the proposal, the leaves and the
 *   bounds alike, is evaluated by the same expressions in the same order, with IEEE-754 binary64
 *   + − × / only (no exponentiation or Math.hypot). Those operations round monotonically, so a
 *   box's bounds computed from its corners contain the floating-point values of all its colours.
 *   The proposal's own chroma takes one Math.sqrt per call: it only sets the admissible set's
 *   constants, the same for every colour tested in that call.
 * - The cube root is the one exception: its interval is widened by 2⁻⁴⁰ on each side, which
 *   covers any implementation within 2047 ulp, monotone or not.
 * - A box is pruned, and the search stops, only when its lower bound is strictly greater than
 *   the best distance found, so a tie is never lost.
 * - A box whose darkest and lightest corners both fail the production contrast check holds no
 *   valid colour: luminance increases with each channel (the production `linear` is checked to
 *   be strictly increasing when this module loads), and the contrast ratio decreases towards the
 *   reference's luminance from either side. Should that check ever fail, this pruning is
 *   disabled, and a search then takes millions of boxes (seconds) instead of thousands. That
 *   fallback is partial: the box's OKLab bounds, and so the distance and chroma pruning, also
 *   assume that `linear` is increasing (the darkest and lightest corners bound every colour in the
 *   box). A result would still pass the production contrast check and the admissibility test,
 *   which every candidate undergoes, but disabling the feasibility pruning alone would not
 *   establish that it is the nearest such colour.
 */
import { contrastRatio, linear, relativeLuminance, type RgbColor } from '@utils/guideColors';
import { CUSTOM_MIN_CONTRAST, meetsContrast } from '@utils/materials';

/**
 * The admissible set's tolerance, in OKLab units: the greatest distance from the proposal's hue
 * ray in the a–b plane, and the greatest increase of chroma over the proposal's
 */
export const HUE_TOLERANCE = 0.003;
/** The Math.cbrt accuracy on which the minimal-distance guarantee (not the safety) depends */
export const CUBE_ROOT_ASSUMED_MAX_ERROR_ULP = 2047;

const HUE_TOLERANCE_SQUARED = HUE_TOLERANCE * HUE_TOLERANCE;
// 2⁻⁴⁰ exactly (a division by a power of two is exact), and the exact factors 1 ∓ 2⁻⁴⁰. Widening
// a cube root by them covers an error of up to 2047 ulp: 2 × 2047 × 2⁻⁵² ≤ 2⁻⁴⁰ − 2⁻⁵³
const TWO_TO_MINUS_40 = 1 / 1099511627776;
const WIDEN_DOWN = 1 - TWO_TO_MINUS_40;
const WIDEN_UP = 1 + TWO_TO_MINUS_40;

/** A colour in OKLab: lightness L, and the a–b plane whose angle is hue and radius chroma */
export interface Lab {
  L: number;
  a: number;
  b: number;
}

/** An inclusive box of integer sRGB colours: channels r0 to r1, g0 to g1 and b0 to b1 */
export interface ChannelBox {
  r0: number;
  r1: number;
  g0: number;
  g1: number;
  b0: number;
  b1: number;
}

/** A candidate's rank: its squared distance, then its packed RGB value */
export interface CandidateRank {
  distance: number;
  key: number;
}

// The production `linear`, for each channel value. Strictly increasing (checked below), so a
// box's darkest and lightest corners bound every colour in it
const LINEAR = Float64Array.from({ length: 256 }, (_, channel) => linear(channel));

/** Whether every value is greater than the one before it */
export function isStrictlyIncreasing(values: ArrayLike<number>): boolean {
  for (let i = 1; i < values.length; i++) if (!(values[i] > values[i - 1])) return false;
  return true;
}

const LINEAR_IS_INCREASING = isStrictlyIncreasing(LINEAR);

/** The packed RGB value that breaks ties: lower wins */
export const packedKey = (r: number, g: number, b: number) => r * 65536 + g * 256 + b;

/** Orders two candidates: negative when `a` is the better one (smaller distance, then key) */
export function compareCandidates(a: CandidateRank, b: CandidateRank): number {
  if (a.distance !== b.distance) return a.distance < b.distance ? -1 : 1;
  return a.key - b.key;
}

/**
 * Whether a box can be discarded: only when its lower bound is strictly greater than the best
 * distance found, so a box that might hold an equally near candidate (a tie) is kept
 */
export const shouldPrune = (lowerBound: number, best: number) => lowerBound > best;

// Ottosson's OKLab (2020): linear sRGB to LMS (all weights positive), then the cube root, then LMS
// to Lab. One function per row, used everywhere, so every evaluation rounds the same way
const lmsL = (r: number, g: number, b: number) => 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
const lmsM = (r: number, g: number, b: number) => 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
const lmsS = (r: number, g: number, b: number) => 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
// Rows of the second matrix, and which inputs each weighs negatively (for the sign-split bounds)
const LAB_ROWS = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
] as const;
type LabRow = (typeof LAB_ROWS)[number];
const labRow = (w: LabRow, l: number, m: number, s: number) => w[0] * l + w[1] * m + w[2] * s;
// The squared distance: the same expression, in the same order, for leaves and bounds
const sumOfSquares = (x: number, y: number, z: number) => x * x + y * y + z * z;

const isChannel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;

/**
 * Checks an opaque integer colour, rejecting rather than clamping, rounding or dropping anything
 *
 * @throws RangeError for a channel that is not a whole number from 0 to 255, an alpha other than
 * exactly 1, or any other field
 */
function assertIntegerColor(value: unknown, name: string): asserts value is RgbColor {
  const fail = () => new RangeError(`Invalid ${name}: ${JSON.stringify(value)}`);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw fail();
  const fields = Object.keys(value);
  if (!fields.every((field) => field === 'r' || field === 'g' || field === 'b' || field === 'a')) throw fail();
  const { r, g, b, a } = value as Record<string, unknown>;
  if (!isChannel(r) || !isChannel(g) || !isChannel(b)) throw fail();
  if (fields.includes('a') && a !== 1) throw fail();
}

/** Whether a colour passes the production contrast check against the reference */
const meetsMinimum = (color: RgbColor, reference: RgbColor) =>
  meetsContrast(contrastRatio(color, reference), CUSTOM_MIN_CONTRAST);

/** The luminance regions of the colours valid against a reference: display only (see below) */
export interface LuminanceRegions {
  /** The reference's relative luminance (WCAG 2.x) */
  referenceLuminance: number;
  /** Colours at or below this luminance are valid; null when no colour is dark enough */
  darkMax: number | null;
  /** Colours at or above this luminance are valid; null when no colour is light enough */
  lightMin: number | null;
}

/**
 * The luminance regions in which a colour meets the custom minimum against the reference: dark
 * enough (Y ≤ (Yr + 0.05) / 3 − 0.05) and light enough (Y ≥ 3 (Yr + 0.05) − 0.05). One or both
 * exist; both do when the reference's luminance is between about 0.1 and 0.3. A region exists
 * when black (dark) or white (light) passes the production check. The thresholds are for
 * display, such as the picker's overlay: they may differ from the production check in the last
 * floating-point digit, so decisions always use contrastRatio itself.
 */
export function validLuminanceRegions(reference: RgbColor): LuminanceRegions {
  assertIntegerColor(reference, 'reference');
  const y = relativeLuminance(reference);
  const darkExists = meetsMinimum({ r: 0, g: 0, b: 0 }, reference);
  const lightExists = meetsMinimum({ r: 255, g: 255, b: 255 }, reference);
  return {
    referenceLuminance: y,
    darkMax: darkExists ? (y + 0.05) / CUSTOM_MIN_CONTRAST - 0.05 : null,
    lightMin: lightExists ? CUSTOM_MIN_CONTRAST * (y + 0.05) - 0.05 : null,
  };
}

/**
 * A cube root, Math.cbrt by default; replaceable for tests only
 *
 * @internal Test-only: production code uses nearestValidColor and oklab.
 */
export type CubeRoot = (x: number) => number;

/**
 * Options for a test adjuster. Production always uses the defaults (Math.cbrt, all pruning on, the
 * cube root widened).
 *
 * @internal Test-only: production code uses nearestValidColor and oklab.
 */
export interface AdjusterOptions {
  cubeRoot?: CubeRoot;
  /**
   * Widen the cube-root bounds by 2⁻⁴⁰ (on by default). Tests only turn it off, to check that a
   * single colour's bounds equal its own values; without it, a cube root that is not monotone
   * could make the bounds unsound.
   */
  widenCubeRoot?: boolean;
  /** Discard boxes whose extreme corners both fail contrast; on unless `linear` is not increasing */
  feasibilityPruning?: boolean;
  /** Discard boxes whose least possible chroma exceeds the admissible maximum; on by default */
  chromaPruning?: boolean;
}

/** The admissible set for one proposal: its tests, in squared IEEE-only form */
export interface Admissibility {
  /** The greatest admissible squared chroma: (C_P + HUE_TOLERANCE)² */
  maxChromaSquared: number;
  /** Whether a colour with these OKLab a and b is admissible */
  admits(a: number, b: number): boolean;
}

export interface AdjustmentResult {
  color: RgbColor;
  /** Boxes taken from the queue: a deterministic measure of the search's work */
  nodes: number;
}

export interface ColorAdjuster {
  oklab(color: RgbColor): Lab;
  /**
   * OKLab (L, a, b) of channels already known to be whole numbers from 0 to 255, into `out`
   *
   * @internal Test-only (the exhaustive oracle): it does not validate its channels.
   */
  writeOklab(r: number, g: number, b: number, out: Float64Array): void;
  /** The squared OKLab distance, the objective, evaluated as everywhere in the search */
  squaredDistance(p: Lab, q: Lab): number;
  admissibility(proposal: Lab): Admissibility;
  /** A box's lower bound on the squared distance to `p`, as the search computes it */
  lowerBound(box: ChannelBox, p: Lab): number;
  nearest(proposal: RgbColor, reference: RgbColor): AdjustmentResult;
}

interface QueuedBox extends ChannelBox {
  bound: number;
}

/** A binary min-heap of boxes by lower bound */
class BoxQueue {
  private items: QueuedBox[] = [];

  get size() {
    return this.items.length;
  }

  push(item: QueuedBox) {
    const items = this.items;
    let i = items.length;
    items.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].bound <= item.bound) break;
      items[i] = items[parent];
      i = parent;
    }
    items[i] = item;
  }

  pop(): QueuedBox {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= items.length) break;
        if (child + 1 < items.length && items[child + 1].bound < items[child].bound) child++;
        if (items[child].bound >= last.bound) break;
        items[i] = items[child];
        i = child;
      }
      items[i] = last;
    }
    return top;
  }
}

/**
 * The adjustment engine. nearestValidColor and oklab use one fixed default instance (Math.cbrt,
 * all pruning, the cube root widened); tests create others, with a replaced cube root or without
 * a pruning rule.
 *
 * @internal Test-only: production code uses nearestValidColor and oklab, never this factory.
 */
export function createColorAdjuster(options: AdjusterOptions = {}): ColorAdjuster {
  const cbrt = options.cubeRoot ?? Math.cbrt;
  const feasibilityPruning = (options.feasibilityPruning ?? true) && LINEAR_IS_INCREASING;
  const chromaPruning = options.chromaPruning ?? true;
  const widenDown = (options.widenCubeRoot ?? true) ? WIDEN_DOWN : 1;
  const widenUp = (options.widenCubeRoot ?? true) ? WIDEN_UP : 1;

  // A colour's OKLab, written into `out` (L, a, b): the one evaluation used everywhere
  const labInto = (r: number, g: number, b: number, out: Float64Array) => {
    const lr = LINEAR[r];
    const lg = LINEAR[g];
    const lb = LINEAR[b];
    const l = cbrt(lmsL(lr, lg, lb));
    const m = cbrt(lmsM(lr, lg, lb));
    const s = cbrt(lmsS(lr, lg, lb));
    out[0] = labRow(LAB_ROWS[0], l, m, s);
    out[1] = labRow(LAB_ROWS[1], l, m, s);
    out[2] = labRow(LAB_ROWS[2], l, m, s);
  };

  const oklab = (color: RgbColor): Lab => {
    assertIntegerColor(color, 'colour');
    const out = new Float64Array(3);
    labInto(color.r, color.g, color.b, out);
    return { L: out[0], a: out[1], b: out[2] };
  };

  const squaredDistance = (p: Lab, q: Lab) => sumOfSquares(q.L - p.L, q.a - p.a, q.b - p.b);

  const admissibility = (p: Lab): Admissibility => {
    const proposalChroma = Math.sqrt(p.a * p.a + p.b * p.b);
    const cap = proposalChroma + HUE_TOLERANCE;
    const maxChromaSquared = cap * cap;
    // Below the tolerance, the proposal's hue is not meaningful: only the chroma cap applies
    if (proposalChroma < HUE_TOLERANCE) {
      return { maxChromaSquared, admits: (a, b) => a * a + b * b <= maxChromaSquared };
    }
    const ux = p.a / proposalChroma;
    const uy = p.b / proposalChroma;
    return {
      maxChromaSquared,
      admits: (a, b) => {
        const chromaSquared = a * a + b * b;
        if (chromaSquared > maxChromaSquared) return false;
        // Distance to the ray from the origin along the proposal's hue: across it where the
        // colour lies ahead of the origin, otherwise to the origin itself
        if (a * ux + b * uy >= 0) {
          const across = a * uy - b * ux;
          return across * across <= HUE_TOLERANCE_SQUARED;
        }
        return chromaSquared <= HUE_TOLERANCE_SQUARED;
      },
    };
  };

  // A box's OKLab bounds: the corners' LMS bound every colour's (positive weights, monotone
  // rounding), their cube roots widened by 2⁻⁴⁰, then each Lab row's least and greatest value by
  // choosing each input's end by the sign of its weight
  const lo = new Float64Array(3);
  const hi = new Float64Array(3);
  const boundsMin = new Float64Array(3);
  const boundsMax = new Float64Array(3);
  const labBounds = (box: ChannelBox) => {
    const r0 = LINEAR[box.r0], g0 = LINEAR[box.g0], b0 = LINEAR[box.b0];
    const r1 = LINEAR[box.r1], g1 = LINEAR[box.g1], b1 = LINEAR[box.b1];
    lo[0] = cbrt(lmsL(r0, g0, b0)) * widenDown;
    lo[1] = cbrt(lmsM(r0, g0, b0)) * widenDown;
    lo[2] = cbrt(lmsS(r0, g0, b0)) * widenDown;
    hi[0] = cbrt(lmsL(r1, g1, b1)) * widenUp;
    hi[1] = cbrt(lmsM(r1, g1, b1)) * widenUp;
    hi[2] = cbrt(lmsS(r1, g1, b1)) * widenUp;
    for (let k = 0; k < 3; k++) {
      const w = LAB_ROWS[k];
      boundsMin[k] = labRow(w, w[0] >= 0 ? lo[0] : hi[0], w[1] >= 0 ? lo[1] : hi[1], w[2] >= 0 ? lo[2] : hi[2]);
      boundsMax[k] = labRow(w, w[0] >= 0 ? hi[0] : lo[0], w[1] >= 0 ? hi[1] : lo[1], w[2] >= 0 ? hi[2] : lo[2]);
    }
  };

  // The least distance from a value to an interval, as a non-negative difference computed like a
  // leaf's (the same subtraction, so it never exceeds the leaf's)
  const gap = (value: number, min: number, max: number) =>
    value < min ? min - value : value > max ? value - max : 0;

  // After labBounds: the lower bound on the squared distance to p
  const boundFrom = (p: Lab) =>
    sumOfSquares(gap(p.L, boundsMin[0], boundsMax[0]), gap(p.a, boundsMin[1], boundsMax[1]), gap(p.b, boundsMin[2], boundsMax[2]));

  // After labBounds: the least squared chroma in the box, as a leaf computes a·a + b·b
  const leastChromaSquared = () => {
    const a = gap(0, boundsMin[1], boundsMax[1]);
    const b = gap(0, boundsMin[2], boundsMax[2]);
    return a * a + b * b;
  };

  const lowerBound = (box: ChannelBox, p: Lab) => {
    labBounds(box);
    return boundFrom(p);
  };

  const nearest = (proposal: RgbColor, reference: RgbColor): AdjustmentResult => {
    assertIntegerColor(proposal, 'proposal');
    assertIntegerColor(reference, 'reference');
    if (meetsMinimum(proposal, reference)) {
      return { color: { r: proposal.r, g: proposal.g, b: proposal.b }, nodes: 0 };
    }

    const p = oklab(proposal);
    const { maxChromaSquared, admits } = admissibility(p);
    const lab = new Float64Array(3);
    let bestDistance = Infinity;
    let bestKey = Infinity;

    // A single colour: taken if nearer, or as near with a lower key, and admissible and valid
    const consider = (r: number, g: number, b: number) => {
      labInto(r, g, b, lab);
      const distance = sumOfSquares(lab[0] - p.L, lab[1] - p.a, lab[2] - p.b);
      if (distance > bestDistance) return;
      const key = packedKey(r, g, b);
      if (distance === bestDistance && key >= bestKey) return;
      if (!admits(lab[1], lab[2])) return;
      if (!meetsMinimum({ r, g, b }, reference)) return;
      bestDistance = distance;
      bestKey = key;
    };

    // Warm start: the exact greys, an upper bound only (the result is the same without it)
    for (let v = 0; v < 256; v++) consider(v, v, v);

    const queue = new BoxQueue();
    const enqueue = (box: ChannelBox) => {
      if (
        feasibilityPruning &&
        !meetsMinimum({ r: box.r0, g: box.g0, b: box.b0 }, reference) &&
        !meetsMinimum({ r: box.r1, g: box.g1, b: box.b1 }, reference)
      ) {
        return;
      }
      labBounds(box);
      if (chromaPruning && leastChromaSquared() > maxChromaSquared) return;
      const bound = boundFrom(p);
      if (shouldPrune(bound, bestDistance)) return;
      queue.push({ ...box, bound });
    };

    enqueue({ r0: 0, r1: 255, g0: 0, g1: 255, b0: 0, b1: 255 });
    let nodes = 0;
    while (queue.size > 0) {
      const box = queue.pop();
      nodes++;
      if (shouldPrune(box.bound, bestDistance)) break;
      const spanR = box.r1 - box.r0;
      const spanG = box.g1 - box.g0;
      const spanB = box.b1 - box.b0;
      if (spanR === 0 && spanG === 0 && spanB === 0) {
        consider(box.r0, box.g0, box.b0);
        continue;
      }
      // Split the longest side at its middle: the lower half, then the upper half
      if (spanR >= spanG && spanR >= spanB) {
        const mid = (box.r0 + box.r1) >> 1;
        enqueue({ ...box, r1: mid });
        enqueue({ ...box, r0: mid + 1 });
      } else if (spanG >= spanB) {
        const mid = (box.g0 + box.g1) >> 1;
        enqueue({ ...box, g1: mid });
        enqueue({ ...box, g0: mid + 1 });
      } else {
        const mid = (box.b0 + box.b1) >> 1;
        enqueue({ ...box, b1: mid });
        enqueue({ ...box, b0: mid + 1 });
      }
    }

    if (bestKey === Infinity) {
      throw new Error('No admissible colour meets the contrast minimum (Math.cbrt far outside its expected accuracy)');
    }
    return { color: { r: Math.floor(bestKey / 65536), g: Math.floor(bestKey / 256) % 256, b: bestKey % 256 }, nodes };
  };

  return { oklab, writeOklab: labInto, squaredDistance, admissibility, lowerBound, nearest };
}

const DEFAULT_ADJUSTER = createColorAdjuster();

/** A colour in OKLab, as the adjustment evaluates it */
export const oklab = (color: RgbColor): Lab => DEFAULT_ADJUSTER.oklab(color);

/**
 * The colour to use in place of a proposal that fails the custom minimum against the other
 * colour: the hue-preserving, chroma-constrained nearest valid colour (see the module comment for
 * exactly what is guaranteed). A proposal that already passes is returned unchanged, as a copy.
 * The reference is never changed.
 *
 * Always: the result passes contrastRatio(result, reference) ≥ CUSTOM_MIN_CONTRAST, is admissible
 * (hue ray and chroma within HUE_TOLERANCE, as evaluated by this module's floating-point OKLab on
 * the executing engine), and is the proposal itself when that is valid.
 * Minimal ΔE_OK (float objective, ties to lowest packed RGB) only if Math.cbrt is accurate to
 * 2047 ulp: the cube-root bounds are widened by 2⁻⁴⁰ on that assumption, which ECMAScript does
 * not guarantee. Not the globally nearest valid colour.
 *
 * @throws RangeError for invalid input: a channel that is not a whole number from 0 to 255, an
 * alpha other than exactly 1, or any other field, in either colour
 * @throws Error (a plain Error, not a RangeError) when the search finds no admissible colour that
 * meets the contrast minimum. A valid input cannot cause this unless Math.cbrt errs enough to make
 * white inadmissible (roughly beyond 6·10⁻⁴ near 1, far outside the 2047-ulp assumption).
 */
export function nearestValidColor(proposal: RgbColor, reference: RgbColor): RgbColor {
  return DEFAULT_ADJUSTER.nearest(proposal, reference).color;
}
