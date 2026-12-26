// @vitest-environment happy-dom
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DisplaySettingsProvider } from '@/context/DisplaySettingsContext';
import type { DisplaySettingsContextType } from '@/context/DisplaySettingsContextTypes';
import { useDisplaySettings } from '@/hooks/useDisplaySettings';
import DisplaySettings from './DisplaySettings';

// The keys and colours are written out here rather than imported, so a changed key, preset colour
// or preset order fails these tests
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';

const PRESETS = [
  { name: 'Limestone', background: '{"r":250,"g":248,"b":245,"a":1}', glyph: '{"r":20,"g":23,"b":29,"a":1}' },
  { name: 'Dark Stela', background: '{"r":29,"g":32,"b":38,"a":1}', glyph: '{"r":242,"g":202,"b":80,"a":1}' },
  { name: 'Obsidian Basalt', background: '{"r":9,"g":11,"b":14,"a":1}', glyph: '{"r":232,"g":223,"b":209,"a":1}' },
  { name: 'Weathered Limestone', background: '{"r":199,"g":188,"b":159,"a":1}', glyph: '{"r":16,"g":19,"b":25,"a":1}' },
] as const;

/** Each preset's colours as its tooltip and description write them, in the order of PRESETS */
const PRESET_COLOURS = [
  'Glyphs: #14171D Background: #FAF8F5',
  'Glyphs: #F2CA50 Background: #1D2026',
  'Glyphs: #E8DFD1 Background: #090B0E',
  'Glyphs: #101319 Background: #C7BC9F',
] as const;

const NOTICE_TEXT = 'Your saved colours couldn’t be used, so the Limestone material has been restored.';

/** Storage spies, restored one by one: vi.restoreAllMocks() does not restore happy-dom's storage */
const storageSpies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  storageSpies.splice(0).forEach((spy) => spy.mockRestore());
  localStorage.clear();
});

/** The settings, handed over after every render, for changes made from outside the panel */
let settings: DisplaySettingsContextType;
function SettingsProbe({ onSettings }: { onSettings: (latest: DisplaySettingsContextType) => void }) {
  const latest = useDisplaySettings();
  useEffect(() => {
    onSettings(latest);
  });
  return null;
}

const renderPanel = () =>
  render(
    <DisplaySettingsProvider>
      <SettingsProbe onSettings={(latest) => (settings = latest)} />
      <DisplaySettings />
    </DisplaySettingsProvider>
  );

const savePair = (background: string, glyph: string) => {
  localStorage.setItem(BACKGROUND_COLOR_KEY, background);
  localStorage.setItem(GLYPH_COLOR_KEY, glyph);
};

const panel = () => screen.getByRole('group', { name: 'Stela Material & Glyph Settings' });
const materialGroup = () => screen.getByRole('group', { name: 'Material' });
const radios = () => within(materialGroup()).getAllByRole<HTMLInputElement>('radio');
const checkedNames = () => radios().filter((radio) => radio.checked).map((radio) => radio.labels?.[0]?.textContent);
const customTile = () => document.querySelector<HTMLElement>('[data-material-tile="custom"]')!;
const isCustomCurrent = () => customTile().hasAttribute('data-material-current');

/** Records every write to storage, as [key, value], value null for a removal */
function watchWrites() {
  const writes: [string, string | null][] = [];
  const setItem = localStorage.setItem.bind(localStorage);
  const removeItem = localStorage.removeItem.bind(localStorage);
  storageSpies.push(
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      writes.push([key, value]);
      setItem(key, value);
    }),
    vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      writes.push([key, null]);
      removeItem(key);
    })
  );
  return writes;
}

describe('MaterialSelector (UI-15 S3)', () => {
  it('offers exactly the four presets as native radios, in the approved order, in "Exported appearance"', () => {
    renderPanel();
    const exported = screen.getByRole('group', { name: 'Exported appearance' });
    expect(exported.contains(materialGroup())).toBe(true);
    expect(materialGroup().tagName).toBe('FIELDSET');
    expect(radios().map((radio) => radio.tagName)).toEqual(['INPUT', 'INPUT', 'INPUT', 'INPUT']);
    expect(radios().map((radio) => radio.labels?.[0]?.textContent)).toEqual(PRESETS.map((p) => p.name));
    for (const { name } of PRESETS) expect(within(materialGroup()).getByRole('radio', { name })).not.toBeNull();
    // One group: arrow keys move between these four only
    expect(new Set(radios().map((radio) => radio.name)).size).toBe(1);
    // Before Show Grid (changed in UI-15 S5b CP4: the colour pickers that followed it are gone)
    const grid = within(exported).getByRole('switch', { name: 'Show Grid:' });
    expect(materialGroup().compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(exported).queryByRole('button', { name: 'Background color:' })).toBeNull();
  });

  // Changed deliberately in UI-15 S5b (CP1): the status-only tile is now the dialog's button
  it('makes Custom a native button that opens a dialog: not a radio, outside the radio group', () => {
    renderPanel();
    const tile = customTile();
    expect(tile.tagName).toBe('BUTTON');
    expect(tile.getAttribute('type')).toBe('button');
    expect(tile.getAttribute('aria-haspopup')).toBe('dialog');
    expect(tile.hasAttribute('aria-pressed')).toBe(false);
    expect(tile.getAttribute('role')).toBeNull();
    expect(screen.getByRole('button', { name: 'Custom' })).toBe(tile);
    expect(within(materialGroup()).queryByRole('radio', { name: /Custom/ })).toBeNull();
    expect(tile.querySelector('input')).toBeNull();
    // In the material group, after the four radios, and the next focusable control after them,
    // so Tab from the checked radio reaches it (checked with real keys in the browser tests)
    expect(materialGroup().contains(tile)).toBe(true);
    const focusables = [...panel().querySelectorAll<HTMLElement>('input, button')];
    const lastRadio = radios()[radios().length - 1];
    expect(focusables[focusables.indexOf(lastRadio) + 1]).toBe(tile);
    // The shared focus ring, apart from the selected treatment
    expect(tile.className).toMatch(/(^| )focus-ring( |$)/);
  });

  it('keeps the Custom button’s current-material treatment and name suffix when the pair is Custom', () => {
    savePair('{"r":255,"g":255,"b":255,"a":1}', '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(screen.getByRole('button', { name: 'Custom (current material)' })).toBe(customTile());
    expect(customTile().className).toContain('ring-accent-fg');
    expect(customTile().className).toContain('forced-colors:border-[Highlight]');
  });

  it('never opens the dialog from the radios: choosing presets and arrow keys leave it closed', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    renderPanel();
    const [, darkStela] = radios();
    fireEvent.keyDown(darkStela, { key: 'ArrowRight' });
    fireEvent.click(darkStela);
    fireEvent.keyDown(darkStela, { key: 'ArrowLeft' });
    expect(showModal).not.toHaveBeenCalled();
    expect(document.querySelector('dialog')!.open).toBe(false);
    showModal.mockRestore();
  });

  it('selects Limestone when nothing is saved, and does not mark Custom', () => {
    renderPanel();
    expect(checkedNames()).toEqual(['Limestone']);
    expect(isCustomCurrent()).toBe(false);
    expect(customTile().textContent).toBe('Custom');
  });

  it.each(PRESETS)('selects $name for its saved pair', ({ name, background, glyph }) => {
    savePair(background, glyph);
    renderPanel();
    expect(checkedNames()).toEqual([name]);
    expect(isCustomCurrent()).toBe(false);
    // The selected tile shows a check, besides its accent treatment, never colour alone
    const tile = within(materialGroup()).getByRole('radio', { name }).closest('label')!;
    expect(tile.querySelector('[data-material-check]')).not.toBeNull();
    expect(materialGroup().querySelectorAll('[data-material-check]')).toHaveLength(1);
  });

  it('shows a saved pair that matches no preset as Custom, with no preset checked', () => {
    savePair('{"r":255,"g":255,"b":255,"a":1}', '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(checkedNames()).toEqual([]);
    expect(isCustomCurrent()).toBe(true);
    expect(customTile().querySelector('[data-material-check]')).not.toBeNull();
    // Told to assistive technology in text, not only by the check
    expect(customTile().querySelector('.sr-only')?.textContent).toBe(' (current material)');
  });

  it('shows a pair one channel away from a preset as Custom: matching is exact', () => {
    // Obsidian Basalt's glyph #E8DFD1, with its blue one higher
    savePair(PRESETS[2].background, '{"r":232,"g":223,"b":210,"a":1}');
    renderPanel();
    expect(checkedNames()).toEqual([]);
    expect(isCustomCurrent()).toBe(true);
  });

  it('selecting a preset applies and saves both its colours, in the existing format with a:1', () => {
    vi.useFakeTimers();
    renderPanel();
    fireEvent.click(within(materialGroup()).getByRole('radio', { name: 'Weathered Limestone' }));
    expect(checkedNames()).toEqual(['Weathered Limestone']);
    expect(settings.backgroundColor).toEqual({ r: 199, g: 188, b: 159, a: 1 });
    expect(settings.glyphColor).toEqual({ r: 16, g: 19, b: 25, a: 1 });

    act(() => vi.advanceTimersByTime(300));
    expect(localStorage.getItem(BACKGROUND_COLOR_KEY)).toBe(PRESETS[3].background);
    expect(localStorage.getItem(GLYPH_COLOR_KEY)).toBe(PRESETS[3].glyph);

    // And back from a preset to another
    fireEvent.click(within(materialGroup()).getByRole('radio', { name: 'Dark Stela' }));
    act(() => vi.advanceTimersByTime(300));
    expect(checkedNames()).toEqual(['Dark Stela']);
    expect(localStorage.getItem(BACKGROUND_COLOR_KEY)).toBe(PRESETS[1].background);
    expect(localStorage.getItem(GLYPH_COLOR_KEY)).toBe(PRESETS[1].glyph);
  });

  // Changed in UI-15 S5c: the colour is changed with setMaterial (setBackgroundColor was removed),
  // Limestone's glyph kept beside a background no preset has
  it('becomes Custom when one colour is changed to match no preset, and a preset can be chosen again', () => {
    renderPanel();
    act(() => settings.setMaterial({ background: { r: 255, g: 255, b: 255 }, glyph: settings.glyphColor }));
    expect(checkedNames()).toEqual([]);
    expect(isCustomCurrent()).toBe(true);

    fireEvent.click(within(materialGroup()).getByRole('radio', { name: 'Limestone' }));
    expect(checkedNames()).toEqual(['Limestone']);
    expect(isCustomCurrent()).toBe(false);
  });

  // Retired in UI-15 S5c: "shows translucent runtime colours as Custom, without throwing": no
  // colour can be set translucent any more (setBackgroundColor and setGlyphColor were removed)

  it('keeps the selection, and writes no colour, when the theme changes', () => {
    savePair(PRESETS[1].background, PRESETS[1].glyph);
    renderPanel();
    const writes = watchWrites();
    for (const theme of ['dark', 'light', 'system'] as const) {
      act(() => settings.setTheme(theme));
      expect(checkedNames()).toEqual(['Dark Stela']);
    }
    expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
    expect(writes.filter(([key]) => key === BACKGROUND_COLOR_KEY || key === GLYPH_COLOR_KEY)).toEqual([]);
    expect(localStorage.getItem(BACKGROUND_COLOR_KEY)).toBe(PRESETS[1].background);
    expect(localStorage.getItem(GLYPH_COLOR_KEY)).toBe(PRESETS[1].glyph);
  });

  it('selects Limestone, beside the recovery notice, when the saved pair is unsupported', () => {
    savePair('{"r":10,"g":20,"b":30,"a":0.5}', '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(screen.getByRole('status').textContent).toBe(NOTICE_TEXT);
    expect(checkedNames()).toEqual(['Limestone']);
    expect(isCustomCurrent()).toBe(false);
  });
});

describe('MaterialSelector: the presets’ colour tooltips (UI-15 S3)', () => {
  const radio = (name: string) => within(materialGroup()).getByRole<HTMLInputElement>('radio', { name });
  const tileOf = (name: string) => radio(name).closest('label')!;
  /** The tooltip's two lines, joined as a screen reader hears them */
  const tooltipText = (tooltip: HTMLElement) =>
    [...tooltip.querySelectorAll('[data-material-colour]')].map((line) => line.textContent).join(' ');

  it.each(PRESETS.map((p, index) => [p.name, PRESET_COLOURS[index]] as const))(
    'describes %s’s radio by its exact colours, keeping its name the preset’s alone',
    (name, colours) => {
      renderPanel();
      // Both matched in full, as computed for assistive technology
      const input = within(materialGroup()).getByRole<HTMLInputElement>('radio', { name, description: colours });
      // Present while no tooltip is open, and outside the label, so not part of the name
      expect(screen.queryByRole('tooltip')).toBeNull();
      const description = document.getElementById(input.getAttribute('aria-describedby')!)!;
      expect(description.closest('label')).toBeNull();
      expect(description.className).toBe('sr-only');
      expect(materialGroup().contains(description)).toBe(true);
    }
  );

  // Each preset's colours as #rrggbb, glyph then background, written out here, in the order of PRESETS
  const PRESET_HEX = [
    ['#14171D', '#FAF8F5'],
    ['#F2CA50', '#1D2026'],
    ['#E8DFD1', '#090B0E'],
    ['#101319', '#C7BC9F'],
  ] as const;
  /** #RRGGBB as the rgb() a browser reports for it */
  const rgb = (hex: string) =>
    `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

  it.each(PRESETS.map((p, index) => [p.name, index] as const))(
    'shows a decorative swatch of each of %s’s colours before its value in the tooltip',
    async (name, index) => {
      renderPanel();
      fireEvent.mouseEnter(tileOf(name));
      await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip'))).toBe(PRESET_COLOURS[index]));
      const tooltip = screen.getByRole('tooltip');
      const lines = [...tooltip.querySelectorAll<HTMLElement>('[data-material-colour]')];
      // Glyphs first, as in the tile's swatch, whose glyph triangle is the upper left
      expect(lines.map((line) => line.getAttribute('data-material-colour'))).toEqual(['glyph', 'background']);
      lines.forEach((line, part) => {
        // One swatch per line, first, in that colour exactly
        const swatches = line.querySelectorAll<HTMLElement>('[data-material-colour-swatch]');
        expect(swatches).toHaveLength(1);
        expect(line.firstElementChild).toBe(swatches[0]);
        expect([rgb(PRESET_HEX[index][part]), PRESET_HEX[index][part].toLowerCase()]).toContain(
          swatches[0].style.backgroundColor.toLowerCase()
        );
        // Decorative: hidden from assistive technology, with no text of its own
        expect(swatches[0].getAttribute('aria-hidden')).toBe('true');
        expect(swatches[0].textContent).toBe('');
      });
      // The radio's name and description are unchanged by the swatches
      expect(within(materialGroup()).getByRole('radio', { name, description: PRESET_COLOURS[index] })).not.toBeNull();
    }
  );

  it('opens the tooltip with the focused preset’s colours on keyboard focus, and closes it with Escape', async () => {
    renderPanel();
    act(() => radio('Obsidian Basalt').focus());
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltipText(tooltip)).toBe(PRESET_COLOURS[2]);
    // Its anchor is the tile, which the focused radio is inside
    await vi.waitFor(() => expect(tileOf('Obsidian Basalt').getAttribute('aria-describedby')).toBe(tooltip.id));

    // Focus moving to another preset moves the tooltip with it
    act(() => radio('Dark Stela').focus());
    await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip'))).toBe(PRESET_COLOURS[1]));

    fireEvent.keyDown(radio('Dark Stela'), { key: 'Escape' });
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    // Escape closes only the tooltip: focus and the selection stay
    expect(document.activeElement).toBe(radio('Dark Stela'));
    expect(checkedNames()).toEqual(['Limestone']);
  });

  it('always shows the latest focused or hovered preset, however fast focus and the pointer move', async () => {
    // react-tooltip's own listeners ignored a change within 50 ms of the previous one, leaving the
    // previous preset's colours beside the focused one
    renderPanel();
    act(() => {
      radio('Limestone').focus();
      radio('Dark Stela').focus();
      radio('Obsidian Basalt').focus();
    });
    await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip'))).toBe(PRESET_COLOURS[2]));
    await vi.waitFor(() => expect(tileOf('Obsidian Basalt').getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id));

    // The pointer: the latest tile entered wins over focus; leaving it shows the focused one again
    act(() => {
      fireEvent.mouseEnter(tileOf('Limestone'));
      fireEvent.mouseLeave(tileOf('Limestone'));
      fireEvent.mouseEnter(tileOf('Weathered Limestone'));
    });
    await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip'))).toBe(PRESET_COLOURS[3]));
    fireEvent.mouseLeave(tileOf('Weathered Limestone'));
    await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip'))).toBe(PRESET_COLOURS[2]));

    // With neither, it closes
    act(() => radio('Obsidian Basalt').blur());
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });

  it('opens the tooltip with the hovered preset’s colours on hover', async () => {
    renderPanel();
    for (const [index, { name }] of PRESETS.entries()) {
      fireEvent.mouseEnter(tileOf(name));
      await vi.waitFor(() => expect(tooltipText(screen.getByRole('tooltip')), name).toBe(PRESET_COLOURS[index]));
      fireEvent.mouseLeave(tileOf(name));
    }
  });

  it('still selects a preset when its tile is clicked while its tooltip is open', async () => {
    renderPanel();
    fireEvent.mouseEnter(tileOf('Weathered Limestone'));
    await screen.findByRole('tooltip');
    fireEvent.click(tileOf('Weathered Limestone'));
    expect(checkedNames()).toEqual(['Weathered Limestone']);
    expect(settings.backgroundColor).toEqual({ r: 199, g: 188, b: 159, a: 1 });
    // Not clickable: it never takes the pointer from the tiles
    expect(screen.getByRole('tooltip').className).not.toMatch(/clickable/);
  });

  // Changed deliberately in UI-15 S5b (CP3c): the Custom tile now has the shared tooltip and a
  // description (it had neither, as "gives the Custom button no tooltip and no description")
  // Changed deliberately in UI-15 S7-CP2: the group also holds the Material hint's icon, an anchor
  // of the panel's hint tooltip, not of this one, so the anchors are found by this tooltip's id
  it('anchors the shared tooltip on the four preset tiles and inside the Custom tile, adding no Tab stop', () => {
    renderPanel();
    const tooltipId = tileOf('Limestone').getAttribute('data-tooltip-id')!;
    const anchors = [...materialGroup().querySelectorAll(`[data-tooltip-id="${tooltipId}"]`)];
    expect(anchors.map((el) => el.getAttribute('data-material-tooltip-anchor'))).toEqual([
      'limestone',
      'dark-stela',
      'obsidian-basalt',
      'weathered-limestone',
      'custom',
    ]);
    const customAnchor = anchors[4];
    expect(customTile().contains(customAnchor)).toBe(true);
    expect(customAnchor).not.toBe(customTile());
    expect(customAnchor.getAttribute('aria-hidden')).toBe('true');
    for (const element of customTile().querySelectorAll('*')) expect(element.hasAttribute('tabindex')).toBe(false);
  });
});

describe('MaterialSelector: the Custom tile’s tooltip and description (UI-15 S5b, CP3c)', () => {
  const INVITATION = 'Create your own stela colours';
  const tooltip = () => screen.queryByRole('tooltip');
  /**
   * Waits until the tooltip is shown with this text, not only rendered: react-tooltip shows it 10 ms
   * after rendering it, and a close before then can leave it rendered, closing, in this test DOM
   */
  const shownWith = (text: string) =>
    vi.waitFor(() => {
      expect(textOf(tooltip()!)).toBe(text);
      expect(tooltip()!.className).toContain('react-tooltip__show');
    });
  /** Its colour lines joined as a screen reader hears them, or its text */
  const textOf = (element: HTMLElement) => {
    const lines = [...element.querySelectorAll('[data-material-colour]')];
    return lines.length ? lines.map((line) => line.textContent).join(' ') : element.textContent;
  };
  const description = () => document.getElementById(customTile().getAttribute('aria-describedby')!)!;
  const customAnchor = () => customTile().querySelector<HTMLElement>('[data-material-tooltip-anchor="custom"]')!;

  it('shows and describes the applied custom pair, glyph first, keeping the name and treatment', async () => {
    savePair('{"r":0,"g":0,"b":0,"a":1}', '{"r":255,"g":255,"b":255,"a":1}');
    renderPanel();
    // The name is unchanged; the description is the pair, from the applied colours
    expect(screen.getByRole('button', { name: 'Custom (current material)', description: 'Glyphs: #FFFFFF Background: #000000' })).toBe(
      customTile()
    );
    expect(description().className).toBe('sr-only');
    expect(customTile().contains(description())).toBe(false);
    expect([...description().querySelectorAll('[data-material-colour]')].map((l) => l.getAttribute('data-material-colour'))).toEqual([
      'glyph',
      'background',
    ]);

    fireEvent.mouseEnter(customTile());
    await shownWith('Glyphs: #FFFFFF Background: #000000');
    const lines = [...tooltip()!.querySelectorAll('[data-material-colour]')];
    expect(lines.map((l) => l.getAttribute('data-material-colour'))).toEqual(['glyph', 'background']);
    expect(lines.every((l) => l.querySelector('[data-material-colour-swatch]'))).toBe(true);
    // Placed on the inner anchor, so the button is described once, by its own description
    await vi.waitFor(() => expect(customAnchor().getAttribute('aria-describedby')).toBe(tooltip()!.id));
    expect(customTile().getAttribute('aria-describedby')).toBe(description().id);
    expect(customTile().querySelector('[data-material-check]')).not.toBeNull();
    expect(customTile().className).toContain('ring-accent-fg');

    fireEvent.mouseLeave(customTile());
    await vi.waitFor(() => expect(tooltip()).toBeNull());
  });

  it('invites a custom material while a preset is current, by hover and keyboard focus', async () => {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Custom', description: INVITATION })).toBe(customTile());
    fireEvent.mouseEnter(customTile());
    await shownWith(INVITATION);
    fireEvent.mouseLeave(customTile());
    await vi.waitFor(() => expect(tooltip()).toBeNull());

    act(() => customTile().focus());
    await shownWith(INVITATION);
    fireEvent.keyDown(customTile(), { key: 'Escape' });
    await vi.waitFor(() => expect(tooltip()).toBeNull());
    expect(document.activeElement).toBe(customTile());
  });

  // Changed in UI-15 S5c: after the preset, another custom pair, in place of translucent colours,
  // which can no longer be set (their "Custom colours with transparency" text was removed)
  it('follows the applied colours: a preset chosen, then another custom pair', async () => {
    savePair('{"r":0,"g":0,"b":0,"a":1}', '{"r":255,"g":255,"b":255,"a":1}');
    renderPanel();
    fireEvent.click(within(materialGroup()).getByRole('radio', { name: 'Dark Stela' }));
    expect(textOf(description())).toBe(INVITATION);
    act(() => settings.setMaterial({ background: { r: 20, g: 40, b: 90 }, glyph: { r: 255, g: 255, b: 255 } }));
    expect(isCustomCurrent()).toBe(true);
    expect(textOf(description())).toBe('Glyphs: #FFFFFF Background: #14285A');
    fireEvent.mouseEnter(customTile());
    await shownWith('Glyphs: #FFFFFF Background: #14285A');
  });

  it('keeps the presets’ tooltips beside it: the latest hover wins', async () => {
    renderPanel();
    fireEvent.mouseEnter(customTile());
    await shownWith(INVITATION);
    const darkStela = within(materialGroup()).getByRole('radio', { name: 'Dark Stela' }).closest('label')!;
    fireEvent.mouseEnter(darkStela);
    await shownWith(PRESET_COLOURS[1]);
    fireEvent.mouseLeave(darkStela);
    fireEvent.mouseLeave(customTile());
    await vi.waitFor(() => expect(tooltip()).toBeNull());
  });
});

describe('MaterialSelector: the Custom tile’s swatch of the applied custom pair (UI-15 S5b, CP3b)', () => {
  /** A swatch's colours as written: the glyph's triangle upper left, the background's lower right */
  const split = (glyph: string, background: string) =>
    `linear-gradient(to bottom right, rgb(${glyph}) 50%, rgb(${background}) 50%)`;
  /** A saved colour, as written above, in a swatch's form: "r g b" */
  const channels = (saved: string) => {
    const { r, g, b } = JSON.parse(saved) as { r: number; g: number; b: number };
    return `${r} ${g} ${b}`;
  };
  const customSwatch = () => customTile().querySelector<HTMLElement>('[data-material-swatch]');
  const customPlaceholder = () => customTile().querySelector('.border-dashed');
  const presetSwatch = (name: string) =>
    within(materialGroup()).getByRole('radio', { name }).closest('label')!.querySelector<HTMLElement>('[data-material-swatch]')!;

  it('shows a saved custom pair on the Custom tile: the glyph upper left, the background lower right', () => {
    savePair('{"r":255,"g":255,"b":255,"a":1}', '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(customSwatch()!.style.backgroundImage).toBe(split('0 0 0', '255 255 255'));
    expect(customPlaceholder()).toBeNull();
    // Decorative, as on the presets: the tile's name, its current-material text, check, ring and
    // focus treatment are unchanged, and it is still the dialog's button
    expect(customSwatch()!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Custom (current material)' })).toBe(customTile());
    expect(customTile().getAttribute('aria-haspopup')).toBe('dialog');
    expect(customTile().querySelector('[data-material-check]')).not.toBeNull();
    expect(customTile().className).toContain('ring-accent-fg');
    expect(customTile().className).toMatch(/(^| )focus-ring( |$)/);
    // Changed deliberately in CP3c: described by the applied pair (it had no description)
    expect(screen.getByRole('button', { name: 'Custom (current material)', description: 'Glyphs: #000000 Background: #FFFFFF' })).toBe(
      customTile()
    );
  });

  it('shows a pair one channel away from a preset as Custom, with that pair', () => {
    // Obsidian Basalt's glyph #E8DFD1, with its blue one higher
    savePair(PRESETS[2].background, '{"r":232,"g":223,"b":210,"a":1}');
    renderPanel();
    expect(isCustomCurrent()).toBe(true);
    expect(customSwatch()!.style.backgroundImage).toBe(split('232 223 210', channels(PRESETS[2].background)));
  });

  it.each(PRESETS)('keeps the placeholder on the Custom tile for $name, whose own swatch is unchanged', (preset) => {
    savePair(preset.background, preset.glyph);
    renderPanel();
    expect(customSwatch()).toBeNull();
    expect(customPlaceholder()).not.toBeNull();
    expect(presetSwatch(preset.name).style.backgroundImage).toBe(split(channels(preset.glyph), channels(preset.background)));
    expect(presetSwatch(preset.name).getAttribute('aria-hidden')).toBe('true');
  });

  it('returns to the placeholder when a preset is chosen after a custom pair', () => {
    savePair('{"r":255,"g":255,"b":255,"a":1}', '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(customSwatch()).not.toBeNull();
    fireEvent.click(within(materialGroup()).getByRole('radio', { name: 'Dark Stela' }));
    expect(checkedNames()).toEqual(['Dark Stela']);
    expect(isCustomCurrent()).toBe(false);
    expect(customSwatch()).toBeNull();
    expect(customPlaceholder()).not.toBeNull();
  });

  // Retired in UI-15 S5c: "keeps the placeholder for translucent runtime colours, which are Custom
  // but no material": no colour can be set translucent any more, so Custom is always a material
});

/*
 * React-tooltip's lost reopen, through the presets' tooltip (UI-15 S7-CP2 corrections): closed,
 * then opened again before its fade has ended, while the fade's end (its `transitionend`, or
 * react-tooltip's fallback timer) arrives within the 10 ms before open() shows it. Timing is
 * controlled with fake timeouts alone; the fade's end is dispatched.
 */
describe('MaterialSelector: a reopen during the tooltip’s fade (UI-15 S7-CP2 corrections)', () => {
  const radio = (name: string) => within(materialGroup()).getByRole<HTMLInputElement>('radio', { name });
  /** React-tooltip's fallback delay after a close, D + 25 ms, D computed as react-tooltip computes it */
  const fallbackDelay = () => {
    const match = getComputedStyle(document.body).getPropertyValue('--rt-transition-show-delay').match(/^([\d.]+)(m?s)$/);
    return (match ? Number(match[1]) * (match[2] === 'ms' ? 1 : 1000) : 0) + 25;
  };
  const endFade = (tooltip: Element) => {
    const event = new Event('transitionend', { bubbles: true });
    Object.defineProperty(event, 'propertyName', { value: 'opacity' });
    tooltip.dispatchEvent(event);
  };
  /** A timer's state change commits as the advance ends */
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** The presets' tooltip, by the colours it shows, rendered (shown or closing) */
  const tooltipWith = (colours: string) =>
    screen
      .queryAllByRole('tooltip')
      .find((tooltip) => [...tooltip.querySelectorAll('[data-material-colour]')].map((line) => line.textContent).join(' ') === colours);
  const isShown = (tooltip: Element | undefined) => Boolean(tooltip?.className.includes('react-tooltip__show'));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  /** Limestone's tooltip shown by keyboard focus, then closed, by blur or by Escape: its fade has started */
  async function showLimestoneThenClose(close: 'blur' | 'Escape') {
    renderPanel();
    act(() => radio('Limestone').focus());
    await advance(10);
    expect(isShown(tooltipWith(PRESET_COLOURS[0]))).toBe(true);
    if (close === 'blur') act(() => radio('Limestone').blur());
    else fireEvent.keyDown(radio('Limestone'), { key: 'Escape' });
    await advance(10);
    const closing = tooltipWith(PRESET_COLOURS[0])!;
    expect(closing.className).toContain('react-tooltip__closing');
    return closing;
  }

  async function expectDarkStelaShownAndKept() {
    expect(isShown(tooltipWith(PRESET_COLOURS[1]))).toBe(true);
    await advance(fallbackDelay() + 10);
    expect(isShown(tooltipWith(PRESET_COLOURS[1]))).toBe(true);
  }

  it.each(['blur', 'Escape'] as const)(
    'keeps Dark Stela’s tooltip when the fade after a %s ends (transitionend) within 10 ms of its open()',
    async (close) => {
      const closing = await showLimestoneThenClose(close);
      act(() => {
        radio('Dark Stela').focus();
        endFade(closing);
      });
      await advance(10);
      await expectDarkStelaShownAndKept();
    }
  );

  it.each(['blur', 'Escape'] as const)(
    'keeps Dark Stela’s tooltip when react-tooltip’s fallback timer after a %s runs within 10 ms of its open()',
    async (close) => {
      await showLimestoneThenClose(close);
      await advance(fallbackDelay() - 1);
      act(() => radio('Dark Stela').focus());
      await advance(1);
      await advance(9);
      await expectDarkStelaShownAndKept();
    }
  );

  it('never reopens a tooltip displaced by a settings hint before the fade’s end arrives', async () => {
    const closing = await showLimestoneThenClose('blur');
    act(() => {
      radio('Dark Stela').focus();
      fireEvent.mouseEnter(within(panel()).getByText('Show Grid:', { selector: 'label' }));
      endFade(closing);
    });
    await advance(10);
    await advance(fallbackDelay() + 10);
    expect(tooltipWith(PRESET_COLOURS[1])).toBeUndefined();
    expect(tooltipWith(PRESET_COLOURS[0])).toBeUndefined();
  });

  it('never reopens a tooltip closed by Escape before the fade’s end arrives', async () => {
    const closing = await showLimestoneThenClose('blur');
    act(() => {
      radio('Dark Stela').focus();
      fireEvent.keyDown(radio('Dark Stela'), { key: 'Escape' });
      endFade(closing);
    });
    await advance(10);
    await advance(fallbackDelay() + 10);
    expect(tooltipWith(PRESET_COLOURS[1])).toBeUndefined();
  });

  it('reopens nothing, and throws nothing, once unmounted during the fade', async () => {
    await showLimestoneThenClose('blur');
    act(() => radio('Dark Stela').focus());
    cleanup();
    await advance(10);
    await advance(fallbackDelay() + 10);
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  });
});

describe('the tooltips’ arrow in forced colours (UI-15 S7-CP2 corrections)', () => {
  // Written out, as the other values here: the arrow's two outer edges in the border's colour
  const ARROW_CLASSES = ['forced-colors:border-r', 'forced-colors:border-b', 'forced-colors:border-[CanvasText]'];
  /** The arrow of the tooltip shown with this text */
  const arrowOf = (text: string) => {
    const tooltip = screen.getAllByRole('tooltip').find((candidate) => candidate.textContent?.includes(text));
    return tooltip?.querySelector<HTMLElement>('.react-tooltip-arrow') ?? null;
  };

  it('gives the presets’ tooltip and the settings hints the same arrow class', async () => {
    renderPanel();
    const tile = within(materialGroup()).getByRole('radio', { name: 'Limestone' }).closest('label')!;
    fireEvent.mouseEnter(tile);
    await vi.waitFor(() => expect(arrowOf(PRESET_COLOURS[0])).not.toBeNull());
    const presetArrow = [...arrowOf(PRESET_COLOURS[0])!.classList];
    fireEvent.mouseLeave(tile);

    fireEvent.mouseEnter(within(panel()).getByText('Show Grid:', { selector: 'label' }));
    const hint = 'Draws a grid behind the numeral';
    await vi.waitFor(() => expect(arrowOf(hint)).not.toBeNull());
    const hintArrow = [...arrowOf(hint)!.classList];

    for (const classes of [presetArrow, hintArrow]) {
      expect(classes).toContain('react-tooltip-arrow');
      expect(classes).toEqual(expect.arrayContaining(ARROW_CLASSES));
    }
    // Shared: the same classes beyond react-tooltip's own
    const added = (classes: string[]) => classes.filter((name) => name.startsWith('forced-colors:'));
    expect(added(presetArrow)).toEqual(ARROW_CLASSES);
    expect(added(hintArrow)).toEqual(ARROW_CLASSES);
  });
});
