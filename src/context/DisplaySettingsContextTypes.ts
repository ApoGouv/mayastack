import type { RgbaColor, ColorTheme } from '@/types/colors';
import type { Material } from '@utils/materials';

/**
 * Describes the shape of the ColorContext, including current
 * background and glyph colors, along with their setters.
 */
export interface DisplaySettingsContextType {
  // Color settings: the applied material's colours, always opaque (an alpha of 1). They start
  // from a material and change only through setMaterial (UI-15 S5c)
  backgroundColor: RgbaColor;
  glyphColor: RgbaColor;
  // Both colours as one opaque material, saved with an alpha of 1. Throws a RangeError for an
  // invalid material (a channel that is not a whole number from 0 to 255), changing nothing.
  setMaterial: (material: Material) => void;

  // Whether the saved colours were rejected as a pair on load and replaced by Limestone. For
  // this visit only: dismissing it is not remembered, and the rejected pair is removed.
  unsupportedMaterialNotice: boolean;
  dismissUnsupportedMaterialNotice: () => void;

  // Theme settings
  theme: ColorTheme;
  resolvedTheme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: ColorTheme) => void;

  // Grid visibility setting
  showGrid: boolean;
  setShowGrid: (show: boolean) => void;

  // Screen-only tier guide visibility settings, each independent and off by default:
  // shaded bands, one per tier (Place Tier Guides), and lines between tiers (Dividing Hairlines)
  showPlaceTierGuides: boolean;
  setShowPlaceTierGuides: (show: boolean) => void;
  showTierHairlines: boolean;
  setShowTierHairlines: (show: boolean) => void;

  // Screen-only tier annotations visibility, off by default
  showTierAnnotations: boolean;
  setShowTierAnnotations: (show: boolean) => void;
}
