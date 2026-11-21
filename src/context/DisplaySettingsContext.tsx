import React, { useState, useEffect, useMemo, useRef, useCallback, useSyncExternalStore } from 'react';
import { DisplaySettingsContext } from '@/context/display-settings-context-value';
import type { RgbaColor, ColorTheme } from '@/types/colors';
import { serializeRgbaColor } from '@utils/colors';
import {
  assertMaterial,
  LIMESTONE,
  readSavedMaterial,
  toStoredColor,
  type Material,
  type SavedMaterialRead,
  type StoredRead,
} from '@utils/materials';

const THEMES: ColorTheme[] = ['light', 'dark', 'system'];
const DARK_QUERY = '(prefers-color-scheme: dark)';

// Each preference has its own key. The prefix keeps them apart from other sites on the same
// origin (apogouv.github.io). The unprefixed keys used before ('theme', 'showGrid') are ignored.
// index.html reads the theme key too, to apply the theme before the first paint.
const THEME_KEY = 'mayastack:theme';
const SHOW_GRID_KEY = 'mayastack:showGrid';
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';
const SHOW_PLACE_TIER_GUIDES_KEY = 'mayastack:showPlaceTierGuides';
const SHOW_TIER_HAIRLINES_KEY = 'mayastack:showTierHairlines';
const SHOW_TIER_ANNOTATIONS_KEY = 'mayastack:showTierAnnotations';

// Colours change continuously while a picker is dragged, so a colour is saved only once it
// has stayed the same this long (ms)
const COLOR_SAVE_DELAY_MS = 300;

// Browser storage may be unavailable: when a browser blocks site data, even reading
// `localStorage` throws, and a write can also fail (e.g. when storage is full). Settings are
// then not saved: they start from their defaults and still change for the current visit.

// A saved setting, or null if there is none or storage can't be read
const readStored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

// A saved setting, keeping a failed read apart from a missing setting, which readStored does not:
// the colours are judged as a pair, and a pair that could not be read must not be judged at all
const tryReadStored = (key: string): StoredRead => {
  try {
    return { readable: true, text: localStorage.getItem(key) };
  } catch {
    return { readable: false };
  }
};

// Saves a setting, or removes it for null, and tells whether that worked: the colour pair needs
// to know, to stop before it could leave an old colour beside a new one
const tryWriteStored = (key: string, value: string | null): boolean => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    // Not saved: the setting still applies until the page is reloaded
    return false;
  }
};

// Saves a setting, or removes it for null; if storage can't be written, it is simply not saved
const writeStored = (key: string, value: string | null): void => {
  tryWriteStored(key, value);
};

// Read the saved theme once, on first render (ignore invalid values)
const readSavedTheme = (): ColorTheme => {
  const saved = readStored(THEME_KEY) as ColorTheme | null;
  return saved && THEMES.includes(saved) ? saved : 'system';
};

// Read a saved on/off setting once, on first render: 'true' or 'false', otherwise the default
const readSavedBoolean = (key: string, fallback: boolean): boolean => {
  const saved = readStored(key);
  return saved === 'true' ? true : saved === 'false' ? false : fallback;
};

// The system theme is the default, so it is saved by removing any saved theme
const saveTheme = (theme: ColorTheme) => writeStored(THEME_KEY, theme !== 'system' ? theme : null);
const saveShowGrid = (show: boolean) => writeStored(SHOW_GRID_KEY, String(show));
const saveShowPlaceTierGuides = (show: boolean) => writeStored(SHOW_PLACE_TIER_GUIDES_KEY, String(show));
const saveShowTierHairlines = (show: boolean) => writeStored(SHOW_TIER_HAIRLINES_KEY, String(show));
const saveShowTierAnnotations = (show: boolean) => writeStored(SHOW_TIER_ANNOTATIONS_KEY, String(show));

// Saves a setting each time it changes, but not on first render: a setting is saved when it
// is changed, not just because the app was opened. The ref holds the value last started from
// or saved, so React Strict Mode running the effect twice on mount saves nothing either.
const useSaveOnChange = <T,>(value: T, save: (value: T) => void) => {
  const savedValue = useRef(value);
  useEffect(() => {
    if (Object.is(value, savedValue.current)) return;
    savedValue.current = value;
    save(value);
  }, [value, save]);
};

// Subscribe to OS dark-mode changes (used by useSyncExternalStore)
const subscribeToSystemTheme = (onChange: () => void) => {
  const mediaQuery = window.matchMedia(DARK_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => mediaQuery.removeEventListener('change', onChange);
};

const getSystemPrefersDark = () => window.matchMedia(DARK_QUERY).matches;

// The background and glyph colours, always applied and saved together, as one pair
type ColorPair = { background: RgbaColor; glyph: RgbaColor };

// Default color values: a white background and black glyphs, for users without saved colours
const defaultColors = (): ColorPair => ({
  background: { r: 255, g: 255, b: 255, a: 1 },
  glyph: { r: 0, g: 0, b: 0, a: 1 },
});

const materialColors = (material: Material): ColorPair => ({
  background: toStoredColor(material.background),
  glyph: toStoredColor(material.glyph),
});

// The colours to start from: a saved pair as it is; Limestone, the whole pair, in place of a
// rejected one; the defaults when nothing is saved or the saved pair could not be read
const initialColors = (saved: SavedMaterialRead): ColorPair => {
  switch (saved.status) {
    case 'saved':
      return materialColors(saved.material);
    case 'unsupported':
      return materialColors(LIMESTONE);
    case 'none':
    case 'unavailable':
      return defaultColors();
  }
};

const defaultShowGrid = false; // Hide grid by default
const defaultShowPlaceTierGuides = false; // Hide the place tier guides by default
const defaultShowTierHairlines = false; // Hide the dividing hairlines by default
const defaultShowTierAnnotations = false; // Hide the tier annotations by default

/**
 * Provides shared display settings state to the application via React Context.
 * Includes color themes, color settings, and other display preferences.
 */
export const DisplaySettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [theme, setTheme] = useState<ColorTheme>(readSavedTheme);

  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemTheme,
    getSystemPrefersDark
  );

  // The saved colours, read once, on first render, as one pair (src/utils/materials.ts)
  const [savedMaterial] = useState<SavedMaterialRead>(() =>
    readSavedMaterial(tryReadStored(BACKGROUND_COLOR_KEY), tryReadStored(GLYPH_COLOR_KEY))
  );
  const [colors, setColors] = useState<ColorPair>(() => initialColors(savedMaterial));
  // A rejected saved pair is reported for this visit only: dismissing it is not remembered
  const [unsupportedMaterialNotice, setUnsupportedMaterialNotice] = useState(
    () => savedMaterial.status === 'unsupported'
  );

  const [showGrid, setShowGrid] = useState<boolean>(() =>
    readSavedBoolean(SHOW_GRID_KEY, defaultShowGrid)
  );
  const [showPlaceTierGuides, setShowPlaceTierGuides] = useState<boolean>(() =>
    readSavedBoolean(SHOW_PLACE_TIER_GUIDES_KEY, defaultShowPlaceTierGuides)
  );
  const [showTierHairlines, setShowTierHairlines] = useState<boolean>(() =>
    readSavedBoolean(SHOW_TIER_HAIRLINES_KEY, defaultShowTierHairlines)
  );
  const [showTierAnnotations, setShowTierAnnotations] = useState<boolean>(() =>
    readSavedBoolean(SHOW_TIER_ANNOTATIONS_KEY, defaultShowTierAnnotations)
  );

  // The latest colours, updated at the moment each change is made, before React renders it: the
  // next change, even within the same event, builds its pair from these, never from an older one
  const latestColors = useRef(colors);
  // The pair waiting to be saved, always complete, and the timer that saves it
  const pendingColors = useRef<ColorPair | null>(null);
  const colorSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Whether the colours have been changed in this visit, which stops the recovery below
  const colorsChanged = useRef(false);
  const recoveryAttempted = useRef(false);

  // Saves the waiting pair now, with the glyph key as its commit marker: the glyph key is removed
  // first, then the background is written, and the glyph last, which completes the pair. Each
  // step runs only if the one before it worked, so a failed save never leaves an old colour beside
  // a new one:
  // - removing the glyph key fails: nothing is written, and the old pair stays as it was
  // - writing the background fails: no glyph is saved, so the next load finds no pair, or an
  //   incomplete one, which it rejects as a whole (Limestone, with the notice)
  // - writing the glyph fails: the new background is saved alone, an incomplete pair, rejected
  //   in the same way
  // Each storage operation is assumed to change nothing when it fails. The steps are not one
  // atomic operation, so another tab writing the same keys between them is not ruled out. A
  // failed save is not retried or reported, as for every setting; the colours still apply for
  // the visit.
  const saveColors = useCallback(() => {
    if (colorSaveTimer.current !== null) {
      clearTimeout(colorSaveTimer.current);
      colorSaveTimer.current = null;
    }
    const pair = pendingColors.current;
    pendingColors.current = null;
    if (pair === null) return;
    const background = serializeRgbaColor(pair.background);
    const glyph = serializeRgbaColor(pair.glyph);
    if (!tryWriteStored(GLYPH_COLOR_KEY, null)) return;
    if (!tryWriteStored(BACKGROUND_COLOR_KEY, background)) return;
    tryWriteStored(GLYPH_COLOR_KEY, glyph);
  }, []);

  // Applies a complete pair at once, and saves it once it has stayed the same for
  // COLOR_SAVE_DELAY_MS
  const changeColors = useCallback(
    (next: ColorPair) => {
      latestColors.current = next;
      colorsChanged.current = true;
      setColors(next);
      pendingColors.current = next;
      if (colorSaveTimer.current !== null) clearTimeout(colorSaveTimer.current);
      colorSaveTimer.current = setTimeout(saveColors, COLOR_SAVE_DELAY_MS);
    },
    [saveColors]
  );

  // A rejected saved pair is removed once, after the first render, so that it is not reported
  // again on later visits; nothing is written in its place. This is best-effort, and never
  // removes a newer choice: it stops once the colours have been changed in this visit, whose
  // pair then replaces the saved one, and it removes a key only if it still holds the text that
  // was rejected. Storage offers no atomic compare-and-remove, so another tab writing between
  // that check and the removal is not ruled out. Refs survive Strict Mode's second run of the
  // effect, so it is attempted once. If a removal fails, the pair is rejected again next time.
  useEffect(() => {
    if (savedMaterial.status !== 'unsupported' || recoveryAttempted.current || colorsChanged.current) return;
    recoveryAttempted.current = true;
    const rejected: [string, string | null][] = [
      [BACKGROUND_COLOR_KEY, savedMaterial.texts.background],
      [GLYPH_COLOR_KEY, savedMaterial.texts.glyph],
    ];
    for (const [key, text] of rejected) {
      if (text === null) continue;
      const current = tryReadStored(key);
      if (current.readable && current.text === text) writeStored(key, null);
    }
  }, [savedMaterial]);

  const dismissUnsupportedMaterialNotice = useCallback(() => setUnsupportedMaterialNotice(false), []);

  // A waiting colour is saved at once when the page is hidden or left, and when the provider
  // unmounts, so the latest choice is never lost to the delay
  useEffect(() => {
    const saveIfHidden = () => {
      if (document.visibilityState === 'hidden') saveColors();
    };
    window.addEventListener('pagehide', saveColors);
    document.addEventListener('visibilitychange', saveIfHidden);
    return () => {
      window.removeEventListener('pagehide', saveColors);
      document.removeEventListener('visibilitychange', saveIfHidden);
      saveColors();
    };
  }, [saveColors]);

  // Each colour alone, with the other kept as it is, still applied and saved as a pair. Any
  // colour is accepted here, translucent ones too, as the colour pickers produce them; a
  // translucent pair is then rejected when it is read again, on the next load.
  const setBackgroundColor = useCallback(
    (color: RgbaColor) => changeColors({ ...latestColors.current, background: color }),
    [changeColors]
  );

  const setGlyphColor = useCallback(
    (color: RgbaColor) => changeColors({ ...latestColors.current, glyph: color }),
    [changeColors]
  );

  // A material: both colours, opaque, saved with an alpha of 1
  // (throws a RangeError for an invalid material, before anything changes)
  const setMaterial = useCallback(
    (material: Material) => {
      assertMaterial(material);
      changeColors(materialColors(material));
    },
    [changeColors]
  );

  // Calculate resolved theme (actual theme being used)
  const resolvedTheme = useMemo(() => {
    if (theme === 'system') {
      return systemPrefersDark ? 'dark' : 'light';
    }
    return theme;
  }, [theme, systemPrefersDark]);

  // Apply theme class to document root
  useEffect(() => {
    const html = document.documentElement;
    // Remove all theme classes first
    html.classList.remove('light', 'dark');

    // Add the current resolved theme class
    html.classList.add(resolvedTheme);

    // Also add a class indicating if we're using system preference
    html.classList.toggle('using-system', theme === 'system');
  }, [theme, resolvedTheme]);

  // Persist the chosen theme, grid and tier guide visibility when they change. The theme saved
  // is the one chosen, so an OS colour-scheme change under the system theme saves nothing.
  useSaveOnChange(theme, saveTheme);
  useSaveOnChange(showGrid, saveShowGrid);
  useSaveOnChange(showPlaceTierGuides, saveShowPlaceTierGuides);
  useSaveOnChange(showTierHairlines, saveShowTierHairlines);
  useSaveOnChange(showTierAnnotations, saveShowTierAnnotations);

  const toggleTheme = () => {
    setTheme(prev => {
      if (prev === 'light') return 'dark';
      if (prev === 'dark') return 'system';
      return 'light';
    });
  };

  return (
    <DisplaySettingsContext.Provider
      value={{
        backgroundColor: colors.background,
        setBackgroundColor,
        glyphColor: colors.glyph,
        setGlyphColor,
        setMaterial,
        unsupportedMaterialNotice,
        dismissUnsupportedMaterialNotice,
        theme,
        resolvedTheme,
        toggleTheme,
        setTheme,
        showGrid,
        setShowGrid,
        showPlaceTierGuides,
        setShowPlaceTierGuides,
        showTierHairlines,
        setShowTierHairlines,
        showTierAnnotations,
        setShowTierAnnotations
      }}
    >
      {children}
    </DisplaySettingsContext.Provider>
  );
};
