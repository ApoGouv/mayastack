// @vitest-environment happy-dom
import { StrictMode, useEffect, useLayoutEffect, useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import DisplaySettings from '@components/DisplaySettings';
import { ThemeSelector } from '@components/ThemeSelector';
import { useDisplaySettings } from '@/hooks/useDisplaySettings';
import type { RgbaColor } from '@/types/colors';
import type { Material } from '@utils/materials';
import type { DisplaySettingsContextType } from './DisplaySettingsContextTypes';
import { DisplaySettingsProvider } from './DisplaySettingsContext';

// The keys are written out here rather than imported, so a changed key fails these tests
const THEME_KEY = 'mayastack:theme';
const SHOW_GRID_KEY = 'mayastack:showGrid';
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';
const SHOW_PLACE_TIER_GUIDES_KEY = 'mayastack:showPlaceTierGuides';
const SHOW_TIER_HAIRLINES_KEY = 'mayastack:showTierHairlines';
const SHOW_TIER_ANNOTATIONS_KEY = 'mayastack:showTierAnnotations';

// Limestone, written out (#FAF8F5, #14171D): the pair that replaces a rejected saved pair
const LIMESTONE_BACKGROUND: RgbaColor = { r: 250, g: 248, b: 245, a: 1 };
const LIMESTONE_GLYPH: RgbaColor = { r: 20, g: 23, b: 29, a: 1 };
// The default colours, for users without saved colours, are Limestone too (UI-15 S2)
const DEFAULT_BACKGROUND: RgbaColor = LIMESTONE_BACKGROUND;
const DEFAULT_GLYPH: RgbaColor = LIMESTONE_GLYPH;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  storageSpies.splice(0).forEach((spy) => spy.mockRestore());
  localStorage.clear();
});

/** The error a browser throws for storage it blocks */
const blocked = () => {
  throw new DOMException('The operation is insecure.', 'SecurityError');
};

/** Storage methods made to throw, restored after each test */
const storageSpies: { mockRestore: () => void }[] = [];

/**
 * Makes a storage method throw. These spies are restored one by one, because
 * vi.restoreAllMocks() does not restore a spy on happy-dom's storage (a Proxy).
 */
function failStorage(method: 'getItem' | 'setItem' | 'removeItem', fail: () => never = blocked) {
  const spy = vi.spyOn(localStorage, method).mockImplementation(fail);
  storageSpies.push(spy);
  return spy;
}

/**
 * Records every write to storage, in order, while still making it: a value saved, or null for
 * a value removed. Returns the writes under a key, or all of them as [key, value] without one.
 * Call it once per test: a second spy on happy-dom's storage wraps the first, which then
 * records nothing.
 */
function watchWrites() {
  const setItem = vi.spyOn(localStorage, 'setItem');
  const removeItem = vi.spyOn(localStorage, 'removeItem');
  storageSpies.push(setItem, removeItem);

  // Both spies' calls, in the order they were made
  const all = (): [string, string | null][] =>
    [
      ...setItem.mock.calls.map(([key, value], i) => ({ order: setItem.mock.invocationCallOrder[i], key, value })),
      ...removeItem.mock.calls.map(([key], i) => ({ order: removeItem.mock.invocationCallOrder[i], key, value: null })),
    ]
      .sort((a, b) => a.order - b.order)
      .map(({ key, value }) => [key, value]);

  const writes = (key: string) => all().filter(([k]) => k === key).map(([, value]) => value);
  return Object.assign(writes, { all });
}

/**
 * Stands in for the OS colour-scheme query, starting light. Returns a function that changes
 * the scheme and tells the provider, as an OS change does.
 */
function fakeSystemScheme() {
  const listeners = new Set<() => void>();
  const query = {
    matches: false,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.spyOn(window, 'matchMedia').mockReturnValue(query as unknown as MediaQueryList);
  return (dark: boolean) => {
    query.matches = dark;
    act(() => listeners.forEach((listener) => listener()));
  };
}

/** Hands the settings, as components get them, to a test after every render */
function SettingsProbe({ onSettings }: { onSettings: (settings: DisplaySettingsContextType) => void }) {
  const settings = useDisplaySettings();
  useEffect(() => onSettings(settings));
  return null;
}

/**
 * Renders the provider with a probe, optionally in Strict Mode (which, in development, runs
 * effects twice on mount), and returns the latest settings and the render result
 */
function renderProbe({ strict = false } = {}) {
  const latest: { settings?: DisplaySettingsContextType } = {};
  const provider = (
    <DisplaySettingsProvider>
      <SettingsProbe onSettings={(settings) => { latest.settings = settings; }} />
    </DisplaySettingsProvider>
  );
  const result = render(strict ? <StrictMode>{provider}</StrictMode> : provider);
  return { ...result, settings: () => latest.settings! };
}

const stored = (key: string) => localStorage.getItem(key);
const storedColor = (key: string) => {
  const value = stored(key);
  return value === null ? null : JSON.parse(value);
};

/** Renders the theme selector and the display settings, and returns their controls */
function renderSettings() {
  render(
    <DisplaySettingsProvider>
      <ThemeSelector />
      <DisplaySettings />
    </DisplaySettingsProvider>
  );
  const themeButton = () => screen.getByRole('button', { name: /^Theme selector/ });
  const chooseTheme = (name: 'Light' | 'Dark' | 'System') => {
    fireEvent.click(themeButton());
    fireEvent.click(screen.getByRole('menuitem', { name }));
  };
  const gridSwitch = () => screen.getByRole('switch', { name: 'Show Grid:' });
  const themeClass = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  return { themeButton, chooseTheme, gridSwitch, themeClass };
}

/** Checks the defaults, then that the theme and grid can still be changed */
function expectDefaultsThatStillChange({ themeButton, chooseTheme, gridSwitch, themeClass }: ReturnType<typeof renderSettings>) {
  expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: system)');
  expect(gridSwitch().getAttribute('aria-checked')).toBe('false');

  chooseTheme('Dark');
  expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: dark)');
  expect(themeClass()).toBe('dark');
  chooseTheme('Light');
  expect(themeClass()).toBe('light');
  chooseTheme('System');
  expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: system)');

  fireEvent.click(gridSwitch());
  expect(gridSwitch().getAttribute('aria-checked')).toBe('true');
  fireEvent.click(gridSwitch());
  expect(gridSwitch().getAttribute('aria-checked')).toBe('false');
}

describe('DisplaySettingsProvider with working storage', () => {
  it.each([false, true])('saves nothing on mount with the defaults (Strict Mode: %s)', (strict) => {
    const writes = watchWrites();
    const { settings, unmount } = renderProbe({ strict });

    expect(settings().theme).toBe('system');
    expect(settings().showGrid).toBe(false);
    expect(settings().showPlaceTierGuides).toBe(false);
    expect(settings().showTierHairlines).toBe(false);
    expect(settings().showTierAnnotations).toBe(false);
    unmount();
    expect(writes.all()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it.each([false, true])('does not save the saved settings again on mount (Strict Mode: %s)', (strict) => {
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(SHOW_GRID_KEY, 'true');
    localStorage.setItem(SHOW_PLACE_TIER_GUIDES_KEY, 'true');
    localStorage.setItem(SHOW_TIER_HAIRLINES_KEY, 'true');
    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, 'true');
    localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":10,"g":20,"b":30,"a":1}');
    localStorage.setItem(GLYPH_COLOR_KEY, '{"r":200,"g":100,"b":0,"a":1}');
    const writes = watchWrites();
    const { settings, unmount } = renderProbe({ strict });

    expect(settings().backgroundColor).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(settings().glyphColor).toEqual({ r: 200, g: 100, b: 0, a: 1 });
    expect(settings().theme).toBe('dark');
    expect(settings().showGrid).toBe(true);
    expect(settings().showPlaceTierGuides).toBe(true);
    expect(settings().showTierHairlines).toBe(true);
    expect(settings().showTierAnnotations).toBe(true);
    unmount();
    expect(writes.all()).toEqual([]);
  });

  it('starts from the saved theme and grid visibility', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(SHOW_GRID_KEY, 'true');
    const { themeButton, gridSwitch, themeClass } = renderSettings();

    expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: dark)');
    expect(themeClass()).toBe('dark');
    expect(gridSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('ignores an invalid saved theme', () => {
    localStorage.setItem(THEME_KEY, 'purple');
    const { themeButton } = renderSettings();
    expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: system)');
  });

  it.each(['yes', 'TRUE', '1', ''])('ignores an invalid saved grid visibility (%j)', (value) => {
    localStorage.setItem(SHOW_GRID_KEY, value);
    const { gridSwitch } = renderSettings();
    expect(gridSwitch().getAttribute('aria-checked')).toBe('false');
  });

  it('saves theme and grid changes, and the system theme by removing the saved one', () => {
    const { chooseTheme, gridSwitch } = renderSettings();

    chooseTheme('Light');
    expect(stored(THEME_KEY)).toBe('light');
    chooseTheme('Dark');
    expect(stored(THEME_KEY)).toBe('dark');
    chooseTheme('System');
    expect(stored(THEME_KEY)).toBeNull();
    fireEvent.click(gridSwitch());
    expect(stored(SHOW_GRID_KEY)).toBe('true');
    fireEvent.click(gridSwitch());
    expect(stored(SHOW_GRID_KEY)).toBe('false');
  });

  it('saves each change exactly once, and nothing on mount, in Strict Mode too', () => {
    const writes = watchWrites();
    const { settings } = renderProbe({ strict: true });
    expect(writes.all()).toEqual([]);

    act(() => settings().setTheme('dark'));
    act(() => settings().toggleTheme());
    act(() => settings().setShowGrid(true));
    act(() => settings().setShowPlaceTierGuides(true));
    act(() => settings().setShowTierHairlines(true));
    act(() => settings().setShowPlaceTierGuides(false));
    act(() => settings().setShowTierHairlines(false));
    act(() => settings().setShowTierAnnotations(true));
    act(() => settings().setShowTierAnnotations(true)); // unchanged: not saved again
    act(() => settings().setShowTierAnnotations(false));
    expect(writes.all()).toEqual([
      [THEME_KEY, 'dark'],
      [THEME_KEY, null],
      [SHOW_GRID_KEY, 'true'],
      [SHOW_PLACE_TIER_GUIDES_KEY, 'true'],
      [SHOW_TIER_HAIRLINES_KEY, 'true'],
      [SHOW_PLACE_TIER_GUIDES_KEY, 'false'],
      [SHOW_TIER_HAIRLINES_KEY, 'false'],
      [SHOW_TIER_ANNOTATIONS_KEY, 'true'],
      [SHOW_TIER_ANNOTATIONS_KEY, 'false'],
    ]);
  });

  it('saves nothing when the OS colour scheme changes under the system theme', () => {
    const setSystemDark = fakeSystemScheme();
    const writes = watchWrites();
    const { settings } = renderProbe();
    expect(settings().resolvedTheme).toBe('light');

    setSystemDark(true);
    expect(settings().resolvedTheme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    setSystemDark(false);
    expect(settings().resolvedTheme).toBe('light');
    expect(writes.all()).toEqual([]);

    // A theme chosen afterwards is still saved
    act(() => settings().setTheme('dark'));
    expect(writes.all()).toEqual([[THEME_KEY, 'dark']]);
  });

  it('ignores the unprefixed keys used before, and leaves them as they are', () => {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('showGrid', 'true');
    const writes = watchWrites();
    const { themeButton, gridSwitch, themeClass, chooseTheme } = renderSettings();

    expect(themeButton().getAttribute('aria-label')).toBe('Theme selector (current: system)');
    expect(themeClass()).toBe('light');
    expect(gridSwitch().getAttribute('aria-checked')).toBe('false');
    expect(writes.all()).toEqual([]);

    // Changes are saved under the new keys only: the old ones are neither read, moved nor removed
    chooseTheme('Light');
    fireEvent.click(gridSwitch());
    expect(stored(THEME_KEY)).toBe('light');
    expect(stored(SHOW_GRID_KEY)).toBe('true');
    expect(stored('theme')).toBe('dark');
    expect(stored('showGrid')).toBe('true');
  });
});

describe('DisplaySettingsProvider colours', () => {
  it('starts from the default colours, and saves nothing until they change', () => {
    const writes = watchWrites();
    const { settings, unmount } = renderProbe();

    expect(settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
    expect(settings().glyphColor).toEqual(DEFAULT_GLYPH);
    expect(settings().unsupportedMaterialNotice).toBe(false);
    unmount();
    expect(writes(BACKGROUND_COLOR_KEY)).toEqual([]);
    expect(writes(GLYPH_COLOR_KEY)).toEqual([]);
  });

  // UI-15 S2: the default is Limestone, no longer white and black, and it is never saved by
  // itself, so it stays the default, silently, on every later load
  it('starts from Limestone without saved colours, silently, on every load, saving nothing', () => {
    const writes = watchWrites();
    for (let load = 0; load < 2; load++) {
      const { settings, unmount } = renderProbe();
      expect(settings().backgroundColor).toEqual({ r: 0xfa, g: 0xf8, b: 0xf5, a: 1 });
      expect(settings().glyphColor).toEqual({ r: 0x14, g: 0x17, b: 0x1d, a: 1 });
      expect(settings().unsupportedMaterialNotice).toBe(false);
      unmount();
    }
    expect(writes.all()).toEqual([]);
    expect(stored(BACKGROUND_COLOR_KEY)).toBeNull();
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();
  });

  it('starts from the saved colours, as an opaque pair', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":10,"g":20,"b":30,"a":1}');
    localStorage.setItem(GLYPH_COLOR_KEY, '{"r":200,"g":100,"b":0,"a":1}');
    const { settings } = renderProbe();

    expect(settings().backgroundColor).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(settings().glyphColor).toEqual({ r: 200, g: 100, b: 0, a: 1 });
    expect(settings().unsupportedMaterialNotice).toBe(false);
  });

  it.each([
    ['malformed JSON', '{"r":10'],
    ['a missing field', '{"r":10,"g":20,"b":30}'],
    ['an unexpected field', '{"r":10,"g":20,"b":30,"a":1,"x":0}'],
    ['an out-of-range channel', '{"r":300,"g":20,"b":30,"a":1}'],
    ['an out-of-range alpha', '{"r":10,"g":20,"b":30,"a":2}'],
    ['a non-finite value', '{"r":10,"g":20,"b":30,"a":1e999}'],
    ['a CSS colour', 'rgba(10, 20, 30, 1)'],
    ['a translucent colour', '{"r":10,"g":20,"b":30,"a":0.4}'],
  ])('uses Limestone, as a whole pair, instead of %s, and the other settings still load', (_name, value) => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, value);
    localStorage.setItem(GLYPH_COLOR_KEY, value);
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(SHOW_GRID_KEY, 'true');
    const { settings } = renderProbe();

    expect(settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
    expect(settings().glyphColor).toEqual(LIMESTONE_GLYPH);
    expect(settings().unsupportedMaterialNotice).toBe(true);
    expect(settings().theme).toBe('dark');
    expect(settings().showGrid).toBe(true);
    // The rejected pair is removed; the other settings are kept
    expect(stored(BACKGROUND_COLOR_KEY)).toBeNull();
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();
    expect(stored(THEME_KEY)).toBe('dark');
    expect(stored(SHOW_GRID_KEY)).toBe('true');
  });

  it('applies each change at once, and saves only the latest colour of each, 300 ms after the last change', () => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const backgroundWrites = () => writes(BACKGROUND_COLOR_KEY);
    const glyphWrites = () => writes(GLYPH_COLOR_KEY);
    const { settings } = renderProbe();

    // As while dragging a picker: many changes in quick succession
    for (let r = 1; r <= 5; r++) {
      act(() => settings().setBackgroundColor({ r, g: 0, b: 0, a: 1 }));
      expect(settings().backgroundColor).toEqual({ r, g: 0, b: 0, a: 1 });
      act(() => vi.advanceTimersByTime(100));
    }
    act(() => settings().setGlyphColor({ r: 9, g: 8, b: 7, a: 0.65 }));

    // Each change restarts the delay
    act(() => vi.advanceTimersByTime(299));
    expect(backgroundWrites()).toEqual([]);
    expect(glyphWrites()).toEqual([]);

    act(() => vi.advanceTimersByTime(1));
    expect(backgroundWrites()).toEqual(['{"r":5,"g":0,"b":0,"a":1}']);
    // The glyph key is removed first, then written last, completing the pair
    expect(glyphWrites()).toEqual([null, '{"r":9,"g":8,"b":7,"a":0.65}']);

    // Nothing more is saved later
    act(() => vi.advanceTimersByTime(1000));
    expect(backgroundWrites()).toHaveLength(1);
    expect(glyphWrites()).toHaveLength(2);
  });

  it('saves the latest colours at once when the provider unmounts, and not again later', () => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const { settings, unmount } = renderProbe();

    act(() => settings().setBackgroundColor({ r: 1, g: 2, b: 3, a: 1 }));
    act(() => settings().setBackgroundColor({ r: 4, g: 5, b: 6, a: 0.5 }));
    act(() => settings().setGlyphColor({ r: 7, g: 8, b: 9, a: 0.25 }));
    act(() => vi.advanceTimersByTime(50));
    unmount();

    expect(storedColor(BACKGROUND_COLOR_KEY)).toEqual({ r: 4, g: 5, b: 6, a: 0.5 });
    expect(storedColor(GLYPH_COLOR_KEY)).toEqual({ r: 7, g: 8, b: 9, a: 0.25 });
    vi.advanceTimersByTime(1000);
    expect(writes(BACKGROUND_COLOR_KEY)).toEqual(['{"r":4,"g":5,"b":6,"a":0.5}']);
  });

  it('saves the latest colour at once when the page is left (pagehide)', () => {
    vi.useFakeTimers();
    const { settings } = renderProbe();

    act(() => settings().setGlyphColor({ r: 1, g: 2, b: 3, a: 0.3 }));
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(storedColor(GLYPH_COLOR_KEY)).toEqual({ r: 1, g: 2, b: 3, a: 0.3 });
    // With the background, as a pair
    expect(storedColor(BACKGROUND_COLOR_KEY)).toEqual(DEFAULT_BACKGROUND);
  });

  it('saves the latest colour at once when the page is hidden, but not when it is shown', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const { settings } = renderProbe();

    act(() => settings().setBackgroundColor({ r: 1, g: 2, b: 3, a: 1 }));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stored(BACKGROUND_COLOR_KEY)).toBeNull();

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(storedColor(BACKGROUND_COLOR_KEY)).toEqual({ r: 1, g: 2, b: 3, a: 1 });
    expect(storedColor(GLYPH_COLOR_KEY)).toEqual(DEFAULT_GLYPH);
  });

  it('restores saved colours after the provider mounts again', () => {
    const first = renderProbe();
    act(() => first.settings().setBackgroundColor({ r: 11, g: 22, b: 33, a: 1 }));
    act(() => first.settings().setGlyphColor({ r: 55, g: 66, b: 77, a: 1 }));
    first.unmount();

    const second = renderProbe();
    expect(second.settings().backgroundColor).toEqual({ r: 11, g: 22, b: 33, a: 1 });
    expect(second.settings().glyphColor).toEqual({ r: 55, g: 66, b: 77, a: 1 });
    expect(second.settings().unsupportedMaterialNotice).toBe(false);
  });

  // Until the colour pickers become opaque-only (UI-15 S4/S5), a translucent colour still applies
  // for the visit, and is saved, but a translucent pair is not restored
  it('applies and saves a translucent colour for the visit, but replaces the pair with Limestone on the next load', () => {
    const first = renderProbe();
    act(() => first.settings().setBackgroundColor({ r: 11, g: 22, b: 33, a: 0.44 }));
    expect(first.settings().backgroundColor).toEqual({ r: 11, g: 22, b: 33, a: 0.44 });
    first.unmount();
    expect(storedColor(BACKGROUND_COLOR_KEY)).toEqual({ r: 11, g: 22, b: 33, a: 0.44 });
    expect(storedColor(GLYPH_COLOR_KEY)).toEqual(DEFAULT_GLYPH);

    const second = renderProbe();
    expect(second.settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
    expect(second.settings().glyphColor).toEqual(LIMESTONE_GLYPH);
    expect(second.settings().unsupportedMaterialNotice).toBe(true);
  });

  it('saves a colour chosen with the colour picker, alpha included, with the other colour', () => {
    vi.useFakeTimers();
    render(
      <DisplaySettingsProvider>
        <DisplaySettings />
      </DisplaySettingsProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Glyph color:' }));
    // react-colorful moves its sliders with the arrow keys: right (39) and left (37)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Color' }), { keyCode: 39 });
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Alpha' }), { keyCode: 37 });
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();

    act(() => vi.advanceTimersByTime(300));
    const saved = storedColor(GLYPH_COLOR_KEY);
    expect(saved.a).toBe(0.95);
    expect(Object.keys(saved).sort()).toEqual(['a', 'b', 'g', 'r']);
    // The background is saved with it, unchanged, so that the pair is complete
    expect(storedColor(BACKGROUND_COLOR_KEY)).toEqual(DEFAULT_BACKGROUND);
  });
});

// UI-15 S1: the background and glyph colours are read, applied and saved as one pair
describe('DisplaySettingsProvider colour pair', () => {
  const VALID_BG = '{"r":10,"g":20,"b":30,"a":1}';
  const VALID_GLYPH = '{"r":200,"g":100,"b":0,"a":1}';
  const DARK_STELA: Material = { background: { r: 0x1d, g: 0x20, b: 0x26 }, glyph: { r: 0xf2, g: 0xca, b: 0x50 } };
  const A: RgbaColor = { r: 1, g: 2, b: 3, a: 1 };
  const B: RgbaColor = { r: 4, g: 5, b: 6, a: 1 };

  /** Makes reading one key throw, while the other keys read as saved */
  function failReadOf(key: string) {
    const saved = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === key) blocked();
      return saved[k] ?? null;
    });
    storageSpies.push(spy);
  }

  /**
   * Renders the provider with a child that acts in a layout effect: after the first render, but
   * before the provider's effects run, as a change made before the saved pair's recovery
   */
  function renderWithEarlyAction(action: (settings: DisplaySettingsContextType) => void) {
    function EarlyAction() {
      const settings = useDisplaySettings();
      const done = useRef(false);
      useLayoutEffect(() => {
        if (done.current) return;
        done.current = true;
        action(settings);
      });
      return null;
    }
    const latest: { settings?: DisplaySettingsContextType } = {};
    const result = render(
      <DisplaySettingsProvider>
        <EarlyAction />
        <SettingsProbe onSettings={(settings) => { latest.settings = settings; }} />
      </DisplaySettingsProvider>
    );
    return { ...result, settings: () => latest.settings! };
  }

  describe.each([false, true])('on load (Strict Mode: %s)', (strict) => {
    it.each([
      ['a preset', '{"r":29,"g":32,"b":38,"a":1}', '{"r":242,"g":202,"b":80,"a":1}'],
      ['a custom pair', VALID_BG, VALID_GLYPH],
    ])('keeps %s as saved, writing nothing', (_name, background, glyph) => {
      localStorage.setItem(BACKGROUND_COLOR_KEY, background);
      localStorage.setItem(GLYPH_COLOR_KEY, glyph);
      const writes = watchWrites();
      const { settings, unmount } = renderProbe({ strict });

      expect(settings().backgroundColor).toEqual(JSON.parse(background));
      expect(settings().glyphColor).toEqual(JSON.parse(glyph));
      expect(settings().unsupportedMaterialNotice).toBe(false);
      unmount();
      expect(writes.all()).toEqual([]);
    });

    it.each([
      ['only a background', VALID_BG, null],
      ['only a glyph colour', null, VALID_GLYPH],
      ['a valid background and an invalid glyph colour', VALID_BG, '{"r":300,"g":0,"b":0,"a":1}'],
      ['a translucent glyph colour', VALID_BG, '{"r":200,"g":100,"b":0,"a":0.5}'],
      ['two invalid colours', 'x', 'y'],
    ])('replaces %s with Limestone, never a mixed pair, and removes what was rejected once', (_name, background, glyph) => {
      if (background !== null) localStorage.setItem(BACKGROUND_COLOR_KEY, background);
      if (glyph !== null) localStorage.setItem(GLYPH_COLOR_KEY, glyph);
      const writes = watchWrites();
      const { settings, unmount } = renderProbe({ strict });

      expect(settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
      expect(settings().glyphColor).toEqual(LIMESTONE_GLYPH);
      expect(settings().unsupportedMaterialNotice).toBe(true);
      unmount();
      // Removals only, once each, even when Strict Mode runs the effects twice; no colour written
      expect(writes.all()).toEqual([
        ...(background !== null ? [[BACKGROUND_COLOR_KEY, null]] : []),
        ...(glyph !== null ? [[GLYPH_COLOR_KEY, null]] : []),
      ]);
      expect(localStorage.length).toBe(0);
    });
  });

  it('keeps Limestone and the notice, without an error, when the rejected pair cannot be removed', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, VALID_BG);
    const removeItem = failStorage('removeItem');
    const { settings } = renderProbe();

    expect(removeItem).toHaveBeenCalledWith(BACKGROUND_COLOR_KEY);
    expect(settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
    expect(settings().unsupportedMaterialNotice).toBe(true);
    expect(stored(BACKGROUND_COLOR_KEY)).toBe(VALID_BG);
  });

  it('does not remove a pair chosen before the recovery runs, which is then saved instead', () => {
    vi.useFakeTimers();
    localStorage.setItem(BACKGROUND_COLOR_KEY, VALID_BG);
    localStorage.setItem(GLYPH_COLOR_KEY, 'x');
    const writes = watchWrites();
    const { settings } = renderWithEarlyAction((s) => s.setMaterial(DARK_STELA));

    expect(settings().backgroundColor).toEqual({ ...DARK_STELA.background, a: 1 });
    expect(settings().unsupportedMaterialNotice).toBe(true);
    expect(writes.all()).toEqual([]);
    act(() => vi.advanceTimersByTime(300));
    expect(writes.all()).toEqual([
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, '{"r":29,"g":32,"b":38,"a":1}'],
      [GLYPH_COLOR_KEY, '{"r":242,"g":202,"b":80,"a":1}'],
    ]);
  });

  it('removes only a key that still holds the rejected text, not one written since by someone else', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, VALID_BG);
    localStorage.setItem(GLYPH_COLOR_KEY, 'x');
    // As another tab saving a new background between the read and the recovery
    renderWithEarlyAction(() => localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":7,"g":7,"b":7,"a":1}'));

    expect(stored(BACKGROUND_COLOR_KEY)).toBe('{"r":7,"g":7,"b":7,"a":1}');
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();
  });

  describe('when the saved colours cannot be read', () => {
    it.each([
      ['both keys', null],
      ['the background key, beside a valid glyph colour', BACKGROUND_COLOR_KEY],
      ['the glyph key, beside a valid background', GLYPH_COLOR_KEY],
    ])('uses the defaults silently, removing nothing, when reading %s fails', (_name, key) => {
      localStorage.setItem(BACKGROUND_COLOR_KEY, VALID_BG);
      localStorage.setItem(GLYPH_COLOR_KEY, VALID_GLYPH);
      if (key === null) failStorage('getItem');
      else failReadOf(key);
      const writes = watchWrites();
      const { settings, unmount } = renderProbe();

      expect(settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
      expect(settings().glyphColor).toEqual(DEFAULT_GLYPH);
      expect(settings().unsupportedMaterialNotice).toBe(false);
      unmount();
      expect(writes.all()).toEqual([]);
    });

    it('ignores an invalid readable side too: no notice and no removal', () => {
      localStorage.setItem(GLYPH_COLOR_KEY, 'x');
      failReadOf(BACKGROUND_COLOR_KEY);
      const writes = watchWrites();
      const { settings, unmount } = renderProbe();

      expect(settings().glyphColor).toEqual(DEFAULT_GLYPH);
      expect(settings().unsupportedMaterialNotice).toBe(false);
      unmount();
      expect(writes.all()).toEqual([]);
    });

    it('uses the defaults silently when the storage itself is blocked', () => {
      vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
      const { settings } = renderProbe();

      expect(settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
      expect(settings().glyphColor).toEqual(DEFAULT_GLYPH);
      expect(settings().unsupportedMaterialNotice).toBe(false);
    });
  });

  it('dismisses the notice for the visit, writing nothing', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    const { settings } = renderProbe();
    expect(settings().unsupportedMaterialNotice).toBe(true);
    const writes = watchWrites();

    act(() => settings().dismissUnsupportedMaterialNotice());
    expect(settings().unsupportedMaterialNotice).toBe(false);
    expect(settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
    expect(writes.all()).toEqual([]);
  });

  it('applies a material at once, and saves both colours together with an alpha of 1', () => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const { settings } = renderProbe();

    act(() => settings().setMaterial(DARK_STELA));
    expect(settings().backgroundColor).toEqual({ ...DARK_STELA.background, a: 1 });
    expect(settings().glyphColor).toEqual({ ...DARK_STELA.glyph, a: 1 });
    act(() => vi.advanceTimersByTime(299));
    expect(writes.all()).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    expect(writes.all()).toEqual([
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, '{"r":29,"g":32,"b":38,"a":1}'],
      [GLYPH_COLOR_KEY, '{"r":242,"g":202,"b":80,"a":1}'],
    ]);
  });

  it.each([
    ['a fractional channel', { background: { r: 1.5, g: 0, b: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['an out-of-range channel', { background: { r: 0, g: 0, b: 0 }, glyph: { r: 256, g: 0, b: 0 } }],
    ['a missing channel', { background: { r: 0, g: 0 }, glyph: { r: 0, g: 0, b: 0 } }],
    ['a translucent background', { background: { r: 0x1d, g: 0x20, b: 0x26, a: 0.5 }, glyph: { r: 0xf2, g: 0xca, b: 0x50 } }],
    ['a transparent glyph colour', { background: { r: 0x1d, g: 0x20, b: 0x26 }, glyph: { r: 0xf2, g: 0xca, b: 0x50, a: 0 } }],
    ['an unexpected colour field', { background: { r: 0x1d, g: 0x20, b: 0x26, x: 1 }, glyph: { r: 0xf2, g: 0xca, b: 0x50 } }],
  ])('rejects a material with %s, changing and saving nothing', (_name, material) => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const { settings, unmount } = renderProbe();

    expect(() => settings().setMaterial(material as Material)).toThrow(RangeError);
    act(() => vi.advanceTimersByTime(1000));
    expect(settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
    expect(settings().glyphColor).toEqual(DEFAULT_GLYPH);
    unmount();
    expect(writes.all()).toEqual([]);
  });

  it.each([
    ['the background, then the glyph colour', (s: DisplaySettingsContextType) => { s.setBackgroundColor(A); s.setGlyphColor(B); }, A, B],
    ['the glyph colour, then the background', (s: DisplaySettingsContextType) => { s.setGlyphColor(B); s.setBackgroundColor(A); }, A, B],
    ['the background three times', (s: DisplaySettingsContextType) => { s.setBackgroundColor(B); s.setBackgroundColor(DEFAULT_GLYPH); s.setBackgroundColor(A); }, A, DEFAULT_GLYPH],
    ['a material, then the background', (s: DisplaySettingsContextType) => { s.setMaterial(DARK_STELA); s.setBackgroundColor(A); }, A, { ...DARK_STELA.glyph, a: 1 }],
    ['the glyph colour, then a material', (s: DisplaySettingsContextType) => { s.setGlyphColor(B); s.setMaterial(DARK_STELA); }, { ...DARK_STELA.background, a: 1 }, { ...DARK_STELA.glyph, a: 1 }],
  ])('keeps every change made in one event: %s', (_name, changes, background, glyph) => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const { settings } = renderProbe();

    act(() => changes(settings()));
    expect(settings().backgroundColor).toEqual(background);
    expect(settings().glyphColor).toEqual(glyph);
    act(() => vi.advanceTimersByTime(300));
    expect(writes.all()).toEqual([
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, JSON.stringify(background)],
      [GLYPH_COLOR_KEY, JSON.stringify(glyph)],
    ]);
  });

  it('saves the latest complete pair at each save, never an older colour beside a newer one', () => {
    vi.useFakeTimers();
    const writes = watchWrites();
    const { settings, unmount } = renderProbe();

    act(() => settings().setBackgroundColor(A));
    window.dispatchEvent(new Event('pagehide'));
    act(() => settings().setGlyphColor(B));
    act(() => vi.advanceTimersByTime(300));
    act(() => settings().setBackgroundColor(B));
    unmount();
    expect(writes.all()).toEqual([
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, JSON.stringify(A)],
      [GLYPH_COLOR_KEY, JSON.stringify(DEFAULT_GLYPH)],
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, JSON.stringify(A)],
      [GLYPH_COLOR_KEY, JSON.stringify(B)],
      [GLYPH_COLOR_KEY, null],
      [BACKGROUND_COLOR_KEY, JSON.stringify(B)],
      [GLYPH_COLOR_KEY, JSON.stringify(B)],
    ]);
  });

  it('recovers on the next load when only the first colour of a pair could be saved', () => {
    vi.useFakeTimers();
    const setItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === GLYPH_COLOR_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      setItem(key, value);
    });
    storageSpies.push(spy);
    const first = renderProbe();

    // The failed write is quiet: the pair still applies for the visit
    act(() => first.settings().setMaterial(DARK_STELA));
    expect(() => act(() => vi.advanceTimersByTime(300))).not.toThrow();
    expect(first.settings().glyphColor).toEqual({ ...DARK_STELA.glyph, a: 1 });
    expect(stored(BACKGROUND_COLOR_KEY)).toBe('{"r":29,"g":32,"b":38,"a":1}');
    expect(stored(GLYPH_COLOR_KEY)).toBeNull();
    first.unmount();

    // Only the background was saved: an incomplete pair, rejected and removed on the next load
    spy.mockRestore();
    const second = renderProbe();
    expect(second.settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
    expect(second.settings().glyphColor).toEqual(LIMESTONE_GLYPH);
    expect(second.settings().unsupportedMaterialNotice).toBe(true);
    expect(stored(BACKGROUND_COLOR_KEY)).toBeNull();
  });

  // A save removes the glyph key, then writes the background, then the glyph, each step only if
  // the one before worked: a failed save never leaves an old colour beside a new one
  describe('when a save fails part-way, over a saved pair', () => {
    const quotaExceeded = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };

    /** Makes writing one key fail, while the other keys are written as usual */
    function failSetItemFor(key: string) {
      const setItem = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, value: string) => {
        if (k === key) quotaExceeded();
        setItem(k, value);
      });
      storageSpies.push(spy);
      return spy;
    }

    /** Makes removing one key fail, while the other keys are removed as usual */
    function failRemoveItemFor(key: string) {
      const removeItem = localStorage.removeItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation((k: string) => {
        if (k === key) quotaExceeded();
        removeItem(k);
      });
      storageSpies.push(spy);
      return spy;
    }

    /** Chooses Dark Stela and lets its save run: quietly, the pair still applying for the visit */
    function chooseDarkStela() {
      vi.useFakeTimers();
      const first = renderProbe();
      act(() => first.settings().setMaterial(DARK_STELA));
      expect(() => act(() => vi.advanceTimersByTime(300))).not.toThrow();
      expect(first.settings().backgroundColor).toEqual({ ...DARK_STELA.background, a: 1 });
      expect(first.settings().glyphColor).toEqual({ ...DARK_STELA.glyph, a: 1 });
      expect(() => first.unmount()).not.toThrow();
    }

    beforeEach(() => {
      localStorage.setItem(BACKGROUND_COLOR_KEY, VALID_BG);
      localStorage.setItem(GLYPH_COLOR_KEY, VALID_GLYPH);
    });

    it('keeps the old pair as it was, writing neither new colour, when the glyph key cannot be removed', () => {
      const removeItem = failRemoveItemFor(GLYPH_COLOR_KEY);
      const setItem = vi.spyOn(localStorage, 'setItem');
      storageSpies.push(setItem);
      chooseDarkStela();

      expect(removeItem).toHaveBeenCalledWith(GLYPH_COLOR_KEY);
      expect(setItem).not.toHaveBeenCalledWith(BACKGROUND_COLOR_KEY, expect.anything());
      expect(setItem).not.toHaveBeenCalledWith(GLYPH_COLOR_KEY, expect.anything());
      expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual([VALID_BG, VALID_GLYPH]);

      // The next load restores the old pair, whole
      removeItem.mockRestore();
      const second = renderProbe();
      expect(second.settings().backgroundColor).toEqual(JSON.parse(VALID_BG));
      expect(second.settings().glyphColor).toEqual(JSON.parse(VALID_GLYPH));
      expect(second.settings().unsupportedMaterialNotice).toBe(false);
    });

    it('leaves the old background without a glyph colour when the new background cannot be written', () => {
      const setItem = failSetItemFor(BACKGROUND_COLOR_KEY);
      chooseDarkStela();

      expect(setItem).toHaveBeenCalledWith(BACKGROUND_COLOR_KEY, '{"r":29,"g":32,"b":38,"a":1}');
      expect(setItem).not.toHaveBeenCalledWith(GLYPH_COLOR_KEY, expect.anything());
      expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual([VALID_BG, null]);

      // An incomplete pair: rejected as a whole, and removed
      setItem.mockRestore();
      const second = renderProbe();
      expect(second.settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
      expect(second.settings().glyphColor).toEqual(LIMESTONE_GLYPH);
      expect(second.settings().unsupportedMaterialNotice).toBe(true);
      expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual([null, null]);
    });

    it('leaves the new background without a glyph colour when the new glyph colour cannot be written', () => {
      const setItem = failSetItemFor(GLYPH_COLOR_KEY);
      chooseDarkStela();

      expect(setItem).toHaveBeenCalledWith(GLYPH_COLOR_KEY, '{"r":242,"g":202,"b":80,"a":1}');
      expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual(['{"r":29,"g":32,"b":38,"a":1}', null]);

      // An incomplete pair: rejected as a whole, and removed
      setItem.mockRestore();
      const second = renderProbe();
      expect(second.settings().backgroundColor).toEqual(LIMESTONE_BACKGROUND);
      expect(second.settings().glyphColor).toEqual(LIMESTONE_GLYPH);
      expect(second.settings().unsupportedMaterialNotice).toBe(true);
      expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual([null, null]);
    });
  });

  it('saves nothing, and starts from the defaults next time, when the first colour of a first save cannot be written', () => {
    vi.useFakeTimers();
    const setItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BACKGROUND_COLOR_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      setItem(key, value);
    });
    storageSpies.push(spy);
    const first = renderProbe();

    act(() => first.settings().setMaterial(DARK_STELA));
    expect(() => act(() => vi.advanceTimersByTime(300))).not.toThrow();
    expect(first.settings().backgroundColor).toEqual({ ...DARK_STELA.background, a: 1 });
    expect(spy).not.toHaveBeenCalledWith(GLYPH_COLOR_KEY, expect.anything());
    expect([stored(BACKGROUND_COLOR_KEY), stored(GLYPH_COLOR_KEY)]).toEqual([null, null]);
    first.unmount();

    spy.mockRestore();
    const second = renderProbe();
    expect(second.settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
    expect(second.settings().glyphColor).toEqual(DEFAULT_GLYPH);
    expect(second.settings().unsupportedMaterialNotice).toBe(false);
  });
});

// The two screen-only guides: Place Tier Guides (shaded bands) and Dividing Hairlines
const TIER_GUIDE_SETTINGS = [
  {
    name: 'place tier guides',
    key: SHOW_PLACE_TIER_GUIDES_KEY,
    label: 'Show Place Tier Guides:',
    get: (s: DisplaySettingsContextType) => s.showPlaceTierGuides,
    set: (s: DisplaySettingsContextType) => s.setShowPlaceTierGuides,
  },
  {
    name: 'dividing hairlines',
    key: SHOW_TIER_HAIRLINES_KEY,
    label: 'Show Dividing Hairlines:',
    get: (s: DisplaySettingsContextType) => s.showTierHairlines,
    set: (s: DisplaySettingsContextType) => s.setShowTierHairlines,
  },
] as const;

describe.each(TIER_GUIDE_SETTINGS)('DisplaySettingsProvider $name visibility', ({ key, label, get, set }) => {
  const other = TIER_GUIDE_SETTINGS.find((setting) => setting.key !== key)!;

  // Changed deliberately in UI-09: each setting has its control, in the settings panel
  it('is off by default, as is its control in the app', () => {
    const { settings } = renderProbe();
    expect(get(settings())).toBe(false);

    cleanup();
    render(
      <DisplaySettingsProvider>
        <App />
      </DisplaySettingsProvider>
    );
    expect(screen.getByRole('switch', { name: label }).getAttribute('aria-checked')).toBe('false');
  });

  it('starts from the saved value, and ignores invalid or missing ones', () => {
    localStorage.setItem(key, 'true');
    expect(get(renderProbe().settings())).toBe(true);
    cleanup();

    for (const value of ['on', 'TRUE', '1', '']) {
      localStorage.setItem(key, value);
      expect(get(renderProbe().settings())).toBe(false);
      cleanup();
    }

    localStorage.removeItem(key);
    expect(get(renderProbe().settings())).toBe(false);
  });

  it('saves changes under its own key, independently of the other guide and the grid', () => {
    const { settings } = renderProbe();

    act(() => set(settings())(true));
    expect(get(settings())).toBe(true);
    expect(other.get(settings())).toBe(false);
    expect(settings().showGrid).toBe(false);
    expect(stored(key)).toBe('true');
    expect(stored(other.key)).toBeNull();
    expect(stored(SHOW_GRID_KEY)).toBeNull();

    act(() => set(settings())(false));
    expect(stored(key)).toBe('false');
    expect(stored(other.key)).toBeNull();
  });

  it('restores independently of the other guide', () => {
    localStorage.setItem(key, 'true');
    localStorage.setItem(other.key, 'false');
    const { settings } = renderProbe();
    expect(get(settings())).toBe(true);
    expect(other.get(settings())).toBe(false);
  });
});

describe('DisplaySettingsProvider tier guides together', () => {
  it('can show both guides at once, and restores both', () => {
    const { settings } = renderProbe();
    act(() => settings().setShowPlaceTierGuides(true));
    act(() => settings().setShowTierHairlines(true));
    expect(settings().showPlaceTierGuides).toBe(true);
    expect(settings().showTierHairlines).toBe(true);
    cleanup();

    const restored = renderProbe().settings();
    expect(restored.showPlaceTierGuides).toBe(true);
    expect(restored.showTierHairlines).toBe(true);
    expect(restored.showGrid).toBe(false);
  });

  it('ignores the key used before the guides were split (never released)', () => {
    localStorage.setItem('mayastack:showTierGuides', 'true');
    const { settings } = renderProbe();
    expect(settings().showPlaceTierGuides).toBe(false);
    expect(settings().showTierHairlines).toBe(false);
  });
});

describe('DisplaySettingsProvider tier annotations visibility', () => {
  it('is off by default, with nothing saved', () => {
    const writes = watchWrites();
    const { settings, unmount } = renderProbe();
    expect(settings().showTierAnnotations).toBe(false);
    unmount();
    expect(writes(SHOW_TIER_ANNOTATIONS_KEY)).toEqual([]);
  });

  it('restores a saved true and a saved false', () => {
    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, 'true');
    expect(renderProbe().settings().showTierAnnotations).toBe(true);
    cleanup();

    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, 'false');
    expect(renderProbe().settings().showTierAnnotations).toBe(false);
  });

  it.each(['on', 'TRUE', '1', '', 'null'])('ignores an invalid saved value (%j)', (value) => {
    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, value);
    expect(renderProbe().settings().showTierAnnotations).toBe(false);
  });

  it('saves changes as strings under its own key, independently of the other settings', () => {
    const writes = watchWrites();
    const { settings } = renderProbe();

    act(() => settings().setShowTierAnnotations(true));
    expect(settings().showTierAnnotations).toBe(true);
    expect(stored(SHOW_TIER_ANNOTATIONS_KEY)).toBe('true');
    expect(settings().showGrid).toBe(false);
    expect(settings().showPlaceTierGuides).toBe(false);
    expect(settings().showTierHairlines).toBe(false);
    expect(settings().theme).toBe('system');

    act(() => settings().setShowTierAnnotations(false));
    expect(stored(SHOW_TIER_ANNOTATIONS_KEY)).toBe('false');
    expect(writes.all()).toEqual([
      [SHOW_TIER_ANNOTATIONS_KEY, 'true'],
      [SHOW_TIER_ANNOTATIONS_KEY, 'false'],
    ]);
  });

  it('is not changed by, and does not change, the other settings', () => {
    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, 'true');
    const { settings } = renderProbe();

    act(() => settings().setShowGrid(true));
    act(() => settings().setShowPlaceTierGuides(true));
    act(() => settings().setShowTierHairlines(true));
    act(() => settings().setTheme('dark'));
    expect(settings().showTierAnnotations).toBe(true);
    expect(stored(SHOW_TIER_ANNOTATIONS_KEY)).toBe('true');
    cleanup();

    // The other settings restore alongside it, and turning it off leaves them on
    const second = renderProbe();
    expect(second.settings().showTierAnnotations).toBe(true);
    act(() => second.settings().setShowTierAnnotations(false));
    expect(second.settings().showGrid).toBe(true);
    expect(second.settings().showPlaceTierGuides).toBe(true);
    expect(second.settings().showTierHairlines).toBe(true);
    expect(stored(SHOW_GRID_KEY)).toBe('true');
  });

  it('ignores the same key without the prefix', () => {
    localStorage.setItem('showTierAnnotations', 'true');
    expect(renderProbe().settings().showTierAnnotations).toBe(false);
  });

  it('uses the default when the storage is blocked or cannot be read, and still changes', () => {
    localStorage.setItem(SHOW_TIER_ANNOTATIONS_KEY, 'true');
    failStorage('getItem');
    const { settings } = renderProbe();
    expect(settings().showTierAnnotations).toBe(false);
    act(() => settings().setShowTierAnnotations(true));
    expect(settings().showTierAnnotations).toBe(true);
  });

  it('keeps the change for the visit when the storage itself is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    const { settings } = renderProbe();
    act(() => settings().setShowTierAnnotations(true));
    expect(settings().showTierAnnotations).toBe(true);
  });

  it('keeps the change for the visit, unsaved, when it cannot be written', () => {
    const setItem = failStorage('setItem', () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    const { settings } = renderProbe();
    act(() => settings().setShowTierAnnotations(true));
    expect(settings().showTierAnnotations).toBe(true);
    expect(setItem).toHaveBeenCalledWith(SHOW_TIER_ANNOTATIONS_KEY, 'true');
    expect(stored(SHOW_TIER_ANNOTATIONS_KEY)).toBeNull();
  });
});

describe('DisplaySettingsProvider without usable storage', () => {
  it('uses the defaults and still changes settings when the storage itself is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    expectDefaultsThatStillChange(renderSettings());
  });

  it('uses the defaults and still changes settings when saved settings cannot be read', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(SHOW_GRID_KEY, 'true');
    localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":1,"g":2,"b":3,"a":1}');
    localStorage.setItem(SHOW_PLACE_TIER_GUIDES_KEY, 'true');
    localStorage.setItem(SHOW_TIER_HAIRLINES_KEY, 'true');
    failStorage('getItem');
    expectDefaultsThatStillChange(renderSettings());
    cleanup();

    const { settings } = renderProbe();
    expect(settings().backgroundColor).toEqual(DEFAULT_BACKGROUND);
    expect(settings().showPlaceTierGuides).toBe(false);
    expect(settings().showTierHairlines).toBe(false);
  });

  it('keeps colour and tier guide changes for the visit when the storage itself is blocked', () => {
    vi.useFakeTimers();
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    const { settings, unmount } = renderProbe();

    act(() => settings().setGlyphColor({ r: 1, g: 2, b: 3, a: 0.5 }));
    act(() => settings().setShowPlaceTierGuides(true));
    act(() => settings().setShowTierHairlines(true));
    expect(settings().glyphColor).toEqual({ r: 1, g: 2, b: 3, a: 0.5 });
    expect(settings().showPlaceTierGuides).toBe(true);
    expect(settings().showTierHairlines).toBe(true);
    // The delayed save, a page-lifecycle save and the save on unmount all fail quietly
    act(() => vi.advanceTimersByTime(300));
    act(() => settings().setGlyphColor({ r: 4, g: 5, b: 6, a: 1 }));
    window.dispatchEvent(new Event('pagehide'));
    expect(() => unmount()).not.toThrow();
  });

  it('keeps changes for the visit, unsaved, when settings cannot be written', () => {
    const setItem = failStorage('setItem', () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    const removeItem = failStorage('removeItem');
    const settings = renderSettings();

    expectDefaultsThatStillChange(settings);
    // Every change was attempted, and none was saved
    expect(setItem).toHaveBeenCalledWith(THEME_KEY, 'dark');
    expect(setItem).toHaveBeenCalledWith(SHOW_GRID_KEY, 'true');
    expect(removeItem).toHaveBeenCalledWith(THEME_KEY);
    expect(stored(THEME_KEY)).toBeNull();
    expect(stored(SHOW_GRID_KEY)).toBeNull();

    // A colour change is attempted when it is due, and fails quietly too: its first step, removing
    // the glyph key, fails, so neither colour is then written
    cleanup();
    const probe = renderProbe();
    act(() => probe.settings().setBackgroundColor({ r: 1, g: 2, b: 3, a: 1 }));
    expect(probe.settings().backgroundColor).toEqual({ r: 1, g: 2, b: 3, a: 1 });
    probe.unmount();
    expect(removeItem).toHaveBeenCalledWith(GLYPH_COLOR_KEY);
    expect(setItem).not.toHaveBeenCalledWith(BACKGROUND_COLOR_KEY, expect.anything());
    expect(setItem).not.toHaveBeenCalledWith(GLYPH_COLOR_KEY, expect.anything());
    expect(stored(BACKGROUND_COLOR_KEY)).toBeNull();
  });

  it('renders the whole app, which still converts numbers, when the storage is blocked', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    render(
      <DisplaySettingsProvider>
        <App />
      </DisplaySettingsProvider>
    );

    expect(screen.getByRole('heading', { name: /Convert to Mayan Numerals/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Decimal integer'), { target: { value: '123' } });
    expect(
      screen.getByRole('img', {
        name: 'Mayan numeral for 123: 2 stacked base-20 digits, highest place value at the top',
      })
    ).toBeTruthy();
  });
});
