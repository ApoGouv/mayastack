import type { RenderMode } from '@components/inputs/RenderModeSelector';
import type { NumeralLayout } from '@utils/tierGuides';

/**
 * The numeral's layout in each mode, shared by the renderer and the tier guides over it, and by
 * any other renderer that must lay the numeral out the same way
 */
export const NUMERAL_LAYOUTS: Readonly<Record<RenderMode, Readonly<NumeralLayout>>> = Object.freeze({
  number: Object.freeze({ heightPerGlyphStack: 80, widthPerGroup: 350, spacing: 25 }),
  date: Object.freeze({ heightPerGlyphStack: 80, widthPerGroup: 100, spacing: 25 }),
});
