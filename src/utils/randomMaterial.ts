/**
 * A random custom material (UI-15 S5b, CP3c): two opaque colours whose contrast meets the custom
 * minimum (CUSTOM_MIN_CONTRAST, 3:1, unrounded), for the Custom Material dialog's Random colours.
 *
 * The background is uniformly random. The glyph is the first of at most RANDOM_GLYPH_ATTEMPTS
 * uniformly random colours that meets the minimum against it. Should none, the last is mixed in
 * sRGB toward black or white, whichever contrasts more with the background, in FALLBACK_STEPS
 * equal steps, and the first mix that meets the minimum is taken. The last step is that extreme
 * itself, which always meets it: the contrasts of white and of black against any colour multiply to
 * (1 + 0.05) / (0 + 0.05) = 21, so the greater is at least √21 ≈ 4.58.
 *
 * Bounded: at most 3 + 3 × RANDOM_GLYPH_ATTEMPTS draws (39) and RANDOM_GLYPH_ATTEMPTS +
 * FALLBACK_STEPS + 2 contrast ratios (22): one per glyph candidate, two to choose the extreme, one
 * per mix before the extreme itself (FALLBACK_STEPS − 1), and the final check. The
 * nearest-valid-colour search (nearestValidColor) is never used.
 */
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { assertMaterial, CUSTOM_MIN_CONTRAST, materialContrast, meetsContrast, type Material } from '@utils/materials';
import { cryptoRandomBelow, type RandomBelow } from '@utils/randomNumber';

export const RANDOM_GLYPH_ATTEMPTS = 12;
export const FALLBACK_STEPS = 8;

const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const WHITE: RgbColor = { r: 255, g: 255, b: 255 };

const randomColor = (randomBelow: RandomBelow): RgbColor => ({ r: randomBelow(256), g: randomBelow(256), b: randomBelow(256) });

const meets = (color: RgbColor, reference: RgbColor) => meetsContrast(contrastRatio(color, reference), CUSTOM_MIN_CONTRAST);

/** The channel `t` of the way from `from` to `to`, whole: exactly `to` at t = 1 */
const mixChannel = (from: number, to: number, t: number) => Math.round(from + (to - from) * t);

/** The first of FALLBACK_STEPS mixes of `color` toward the extreme that contrasts more, the extreme itself last */
function towardExtreme(color: RgbColor, background: RgbColor): RgbColor {
  const extreme = contrastRatio(WHITE, background) >= contrastRatio(BLACK, background) ? WHITE : BLACK;
  for (let step = 1; step < FALLBACK_STEPS; step++) {
    const t = step / FALLBACK_STEPS;
    const mixed = {
      r: mixChannel(color.r, extreme.r, t),
      g: mixChannel(color.g, extreme.g, t),
      b: mixChannel(color.b, extreme.b, t),
    };
    if (meets(mixed, background)) return mixed;
  }
  return { ...extreme };
}

/**
 * A random opaque material meeting the custom minimum
 *
 * @param randomBelow - A uniformly random integer from 0 to n - 1 (cryptoRandomBelow by default)
 * @throws Error if the result were not a valid material meeting the minimum, which the fallback
 * makes unreachable: it is never returned
 */
export function randomMaterial(randomBelow: RandomBelow = cryptoRandomBelow): Material {
  const background = randomColor(randomBelow);
  let glyph = randomColor(randomBelow);
  for (let attempt = 1; attempt < RANDOM_GLYPH_ATTEMPTS && !meets(glyph, background); attempt++) {
    glyph = randomColor(randomBelow);
  }
  if (!meets(glyph, background)) glyph = towardExtreme(glyph, background);

  const material = { background, glyph };
  assertMaterial(material);
  if (!meetsContrast(materialContrast(material), CUSTOM_MIN_CONTRAST)) {
    throw new Error(`randomMaterial: below the custom minimum: ${JSON.stringify(material)}`);
  }
  return material;
}
