/**
 * The Custom Material editor's explanations (UI-15 S5b, CP3c): each shown in a hint tooltip and,
 * visually hidden, as its control's description
 */

/**
 * The "Adjust to meet contrast" switch's. It applies to every way of choosing a colour (the colour
 * surface, a range or the hex input), not only a click on the surface
 */
export const ADJUST_HINT =
  'When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum.';

/** Random colours' */
export const RANDOM_HINT = 'Random glyph and background colours with at least 3:1 contrast.';

/** Each colour range's: what it changes, by its HSV channel */
export const CHANNEL_HINTS: Readonly<Record<'h' | 's' | 'v', string>> = Object.freeze({
  h: 'The colour itself, such as red, yellow, green or blue, as a position around the colour wheel.',
  s: 'How vivid the colour is, from grey to full colour.',
  v: 'How light or dark the colour is, from black to its brightest.',
});
