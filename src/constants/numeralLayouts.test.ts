import { describe, expect, it } from 'vitest';
import { NUMERAL_LAYOUTS } from './numeralLayouts';

describe('NUMERAL_LAYOUTS', () => {
  it('keeps the existing layout of each mode, and no other mode or field', () => {
    expect(NUMERAL_LAYOUTS).toStrictEqual({
      number: { heightPerGlyphStack: 80, widthPerGroup: 350, spacing: 25 },
      date: { heightPerGlyphStack: 80, widthPerGroup: 100, spacing: 25 },
    });
    expect(Object.keys(NUMERAL_LAYOUTS)).toEqual(['number', 'date']);
  });

  it('is frozen, with each layout frozen too', () => {
    expect(Object.isFrozen(NUMERAL_LAYOUTS)).toBe(true);
    expect(Object.isFrozen(NUMERAL_LAYOUTS.number)).toBe(true);
    expect(Object.isFrozen(NUMERAL_LAYOUTS.date)).toBe(true);
  });
});

// Compile-time only, checked by `tsc -b` and never called: the layouts are read-only in type too
export function assertNumeralLayoutsReadonly() {
  // @ts-expect-error a layout's values cannot be assigned
  NUMERAL_LAYOUTS.number.spacing = 0;
  // @ts-expect-error a mode's layout cannot be replaced
  NUMERAL_LAYOUTS.date = NUMERAL_LAYOUTS.number;
}
