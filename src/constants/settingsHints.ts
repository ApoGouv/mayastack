/**
 * The settings panel's explanations (UI-15 S7-CP2): each shown in the panel's hint tooltip and,
 * visually hidden, as its control's description. They describe existing behaviour only
 */
export const SETTINGS_HINTS = Object.freeze({
  material:
    'The glyph and background colours of the stela, in the viewer and in SVG and PNG exports. Choose a preset, or Custom to pick your own.',
  grid: 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.',
  placeTierGuides: 'Shades a card behind each place tier of the numeral.',
  tierHairlines: 'Draws a thin line between neighbouring place tiers.',
  tierAnnotations:
    "Shows each tier's power of 20 and, in Number mode, its digit. On narrow viewer widths, tier annotations are hidden.",
  /** The Viewer guides group's own hint, on its legend's information button (S7 follow-up) */
  viewerGuides: 'These guides appear in the viewer only and are never included in SVG or PNG exports.',
} as const);

export type SettingsHintKey = keyof typeof SETTINGS_HINTS;
