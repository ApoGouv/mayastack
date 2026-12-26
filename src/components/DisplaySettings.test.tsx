// @vitest-environment happy-dom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DisplaySettingsProvider } from '@/context/DisplaySettingsContext';
import DisplaySettings from './DisplaySettings';

// The keys are written out here rather than imported, so a changed key fails these tests
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';

const NOTICE_TEXT = 'Your saved colours couldn’t be used, so the Limestone material has been restored.';

/** Storage spies, restored one by one: vi.restoreAllMocks() does not restore happy-dom's storage */
const storageSpies: { mockRestore: () => void }[] = [];

beforeEach(() => localStorage.clear());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  storageSpies.splice(0).forEach((spy) => spy.mockRestore());
  localStorage.clear();
});

const renderPanel = () =>
  render(
    <DisplaySettingsProvider>
      <DisplaySettings />
    </DisplaySettingsProvider>
  );

const panel = () => screen.getByRole('group', { name: 'Stela Material & Glyph Settings' });
const notice = () => screen.queryByText(NOTICE_TEXT);
const dismissButton = () => screen.queryByRole('button', { name: 'Dismiss notice' });

/** Whether any tooltip is shown: rendered with react-tooltip's show class, not closing */
const anyTooltipShown = () =>
  screen.queryAllByRole('tooltip').some((tooltip) => tooltip.classList.contains('react-tooltip__show'));
/**
 * Waits until no tooltip is rendered, and fails if one is shown again once none was. A tooltip
 * just closed may still be shown as this starts (react-tooltip drops its show class 10 ms after
 * close()), then fades as usual: that passes. One that stays shown fails on the timeout; one that
 * is shown again after it stopped being shown (a reopen, which renders it closing before showing
 * it) fails, however briefly it was shown. Once none is rendered, waits past react-tooltip's 10 ms
 * show timer, the only delayed step of an open, and checks none came back.
 */
const noneShown = async () => {
  let closed = !anyTooltipShown();
  let reopened = false;
  const observer = new MutationObserver(() => {
    if (!anyTooltipShown()) closed = true;
    else if (closed) reopened = true;
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  try {
    await vi.waitFor(
      () => {
        expect(reopened, 'a tooltip was shown again after it closed').toBe(false);
        expect(screen.queryAllByRole('tooltip')).toEqual([]);
      },
      { timeout: 3000 }
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(reopened, 'a tooltip was shown again after it closed').toBe(false);
    expect(screen.queryAllByRole('tooltip')).toEqual([]);
  } finally {
    observer.disconnect();
  }
};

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

describe('DisplaySettings heading (UI-15 S7-CP1)', () => {
  it('begins with the card heading, an h2 in the heading font after a decorative icon, in place of a legend', () => {
    renderPanel();
    const heading = screen.getByRole('heading', { level: 2, name: 'Stela Material & Glyph Settings' });
    expect(heading.className).toMatch(/(^| )font-heading( |$)/);
    // The icon: in the accent ink, hidden from assistive technology, before the title
    const icon = heading.querySelector('svg')!;
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.getAttribute('class')).toMatch(/(^| )text-accent-fg( |$)/);
    expect(heading.firstElementChild).toBe(icon);
    expect(heading.textContent).toBe('Stela Material & Glyph Settings');
    // Just before the panel, outside it, so the panel's parent stays the card
    expect(heading.nextElementSibling).toBe(panel());
    expect(panel().contains(heading)).toBe(false);
  });

  it('names the panel by the heading alone: the same group name, with no legend of its own', () => {
    renderPanel();
    const heading = screen.getByRole('heading', { level: 2, name: 'Stela Material & Glyph Settings' });
    expect(panel().getAttribute('aria-labelledby')).toBe(heading.id);
    // The panel's own legend is gone; its two groups keep theirs
    expect(panel().querySelector(':scope > legend')).toBeNull();
    expect(screen.getAllByText('Stela Material & Glyph Settings')).toEqual([heading]);
    // Still a script-only focus target, with the shared focus ring
    expect(panel().tabIndex).toBe(-1);
    expect(panel().className).toMatch(/(^| )focus-ring( |$)/);
  });
});

describe('DisplaySettings grouping (UI-15 S7-CP3)', () => {
  /** Whether a class list holds this exact class */
  const hasClass = (element: Element, name: string) => element.classList.contains(name);
  const groups = () => [
    within(panel()).getByRole('group', { name: 'Exported appearance' }),
    within(panel()).getByRole('group', { name: 'Viewer guides' }),
  ];

  it('draws no frame around the panel itself, which keeps its name, focus target and focus ring', () => {
    renderPanel();
    const heading = screen.getByRole('heading', { level: 2, name: 'Stela Material & Glyph Settings' });
    expect(panel().tagName).toBe('FIELDSET');
    expect(panel().getAttribute('aria-labelledby')).toBe(heading.id);
    expect(panel().tabIndex).toBe(-1);
    expect(hasClass(panel(), 'focus-ring')).toBe(true);
    // No border and no padding of its own: its groups are the visible containers
    expect([...panel().classList].filter((name) => /^(border|p[xytrbl]?-)/.test(name))).toEqual([]);
  });

  it('frames its two groups alike, each a bordered fieldset whose legend names it, in the same order', () => {
    renderPanel();
    const [exported, guides] = groups();
    // The panel's own groups, in order: exported appearance first, then the screen-only guides
    expect([...panel().querySelectorAll(':scope > fieldset')]).toEqual([exported, guides]);
    for (const group of [exported, guides]) {
      expect(group.tagName).toBe('FIELDSET');
      for (const name of ['border', 'border-line', 'rounded-md']) expect(hasClass(group, name), name).toBe(true);
      // The legend is the group's first child, so it is the rendered legend, set in the border
      expect(group.firstElementChild!.tagName).toBe('LEGEND');
    }
    // One style for both: the same frame and the same legend
    expect(exported.className).toBe(guides.className);
    expect(exported.firstElementChild!.className).toBe(guides.firstElementChild!.className);
    // The legend's side padding opens the border's gap; its own small bottom margin, in place of
    // the one `space-y` would give it; one size up from the controls' labels (S7-CP3 follow-up)
    const legend = exported.firstElementChild!;
    for (const name of ['px-1.5', '-ms-1.5', 'mb-1', 'text-base', 'font-semibold', 'text-fg-muted']) {
      expect(hasClass(legend, name), name).toBe(true);
    }
    expect(hasClass(legend, 'text-sm')).toBe(false);
    // Each group's controls are unchanged
    expect(within(exported).getByRole('group', { name: 'Material' })).toBeTruthy();
    expect(within(exported).getAllByRole('switch')).toHaveLength(1);
    expect(within(guides).getAllByRole('switch')).toHaveLength(3);
    expect(guides.getAttribute('aria-describedby')).toBe(
      within(guides).getByText('Shown on screen only, not included in exports.', { exact: false }).id
    );
  });

  it('keeps the hint descriptions and the hints’ tooltip after the panel, outside its spacing, each control still described (S7-CP3 follow-up)', async () => {
    renderPanel();
    const [, guides] = groups();
    // The panel ends with Viewer guides: nothing after it takes `space-y`'s gap
    expect(panel().lastElementChild).toBe(guides);
    const descriptions = document.querySelector<HTMLElement>('[data-purpose="settings-hint-descriptions"]')!;
    expect(panel().nextElementSibling).toBe(descriptions);
    expect(panel().contains(descriptions)).toBe(false);
    expect(hasClass(descriptions, 'sr-only')).toBe(true);
    // Its six descriptions, each the one its control refers to, with the hint's text (the sixth,
    // the Viewer guides legend's button, added in the S7 follow-up)
    const described = [
      within(panel()).getByRole('button', { name: 'About Material' }),
      ...['Show Grid:', 'Show Place Tier Guides:', 'Show Dividing Hairlines:', 'Show Tier Annotations:'].map((name) =>
        within(panel()).getByRole('switch', { name })
      ),
      within(panel()).getByRole('button', { name: 'About Viewer guides' }),
    ];
    const paragraphs = [...descriptions.children];
    expect(paragraphs).toHaveLength(described.length);
    described.forEach((control, i) => {
      const ids = control.getAttribute('aria-describedby')!.split(' ');
      expect(ids).toHaveLength(1);
      expect(document.getElementById(ids[0])).toBe(paragraphs[i]);
      expect(paragraphs[i].tagName).toBe('P');
    });
    // The hints' tooltip, shown, is outside the panel too
    act(() => within(panel()).getByRole('switch', { name: 'Show Grid:' }).focus());
    await vi.waitFor(() => expect(screen.getByRole('tooltip').textContent).toBe(paragraphs[1].textContent));
    expect(panel().contains(screen.getByRole('tooltip'))).toBe(false);
    expect(panel().lastElementChild).toBe(guides);
  });
});

describe('DisplaySettings exported appearance (UI-15 S5b, CP4)', () => {
  it('has no colour pickers: the material is chosen in the material selector, and Show Grid follows it', () => {
    renderPanel();
    const exported = within(panel()).getByRole('group', { name: 'Exported appearance' });
    // The two colour pickers, and their popover, are gone
    expect(within(panel()).queryByRole('button', { name: 'Background color:' })).toBeNull();
    expect(within(panel()).queryByRole('button', { name: 'Glyph color:' })).toBeNull();
    expect(panel().querySelector('.react-colorful, .color-preview, [aria-haspopup="dialog"]:not([data-material-tile="custom"])')).toBeNull();
    // What remains: the material selector, with its Custom button, then Show Grid
    const material = within(exported).getByRole('group', { name: 'Material' });
    const custom = within(material).getByRole('button', { name: /^Custom/ });
    const grid = within(exported).getByRole('switch', { name: 'Show Grid:' });
    expect(material.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The only buttons in it are the Custom button and, changed deliberately in UI-15 S7-CP2, the
    // Material hint's information button before it; the switches are Show Grid alone
    const about = within(material).getByRole('button', { name: 'About Material' });
    expect(within(exported).getAllByRole('button')).toEqual([about, custom]);
    expect(within(exported).getAllByRole('switch')).toEqual([grid]);
  });
});

describe('DisplaySettings unsupported material notice (UI-15 S2)', () => {
  it('is not shown without saved colours', () => {
    renderPanel();
    expect(notice()).toBeNull();
    expect(dismissButton()).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is not shown for a valid, opaque saved pair, whether a preset or not', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":255,"g":255,"b":255,"a":1}');
    localStorage.setItem(GLYPH_COLOR_KEY, '{"r":0,"g":0,"b":0,"a":1}');
    renderPanel();
    expect(notice()).toBeNull();
  });

  it.each([
    ['a translucent pair', '{"r":10,"g":20,"b":30,"a":0.5}', '{"r":0,"g":0,"b":0,"a":1}'],
    ['an invalid colour', 'x', '{"r":0,"g":0,"b":0,"a":1}'],
    ['an incomplete pair', '{"r":10,"g":20,"b":30,"a":1}', null],
  ])('is shown in the panel, as a status message, for %s', (_name, background, glyph) => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, background);
    if (glyph !== null) localStorage.setItem(GLYPH_COLOR_KEY, glyph);
    renderPanel();

    const status = within(panel()).getByRole('status');
    expect(status.textContent).toBe(NOTICE_TEXT);
    // Before the panel's controls, which stay available: the notice blocks nothing. The first
    // control is the material selector's first preset (UI-15 S3)
    const firstControl = within(panel()).getAllByRole('radio')[0];
    expect(firstControl).toBe(within(panel()).getByRole('radio', { name: 'Limestone' }));
    expect(status.compareDocumentPosition(firstControl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dismissButton()!.getAttribute('type')).toBe('button');
  });

  // fireEvent.click never moves focus here, so focus is set first: on the button for a keyboard
  // dismissal (or a click in a browser that focuses the button), elsewhere for one that does not
  it('is dismissed for the visit, moving focus to the panel when the button had it, and writing nothing', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    renderPanel();
    const writes = watchWrites();

    dismissButton()!.focus();
    expect(document.activeElement).toBe(dismissButton());
    fireEvent.click(dismissButton()!);
    expect(notice()).toBeNull();
    expect(dismissButton()).toBeNull();
    expect(document.activeElement).toBe(panel());
    expect(writes).toEqual([]);
  });

  it('is dismissed leaving focus on another control that had it, writing nothing', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    renderPanel();
    const writes = watchWrites();

    // Changed in UI-15 S5b CP4: another control of the panel, now that its colour pickers are gone
    const gridSwitch = within(panel()).getByRole('switch', { name: 'Show Grid:' });
    gridSwitch.focus();
    fireEvent.click(dismissButton()!);
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(gridSwitch);
    expect(writes).toEqual([]);
  });

  it('is dismissed without focusing the panel when nothing had focus (a click in Safari)', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    renderPanel();
    const writes = watchWrites();

    expect(document.activeElement).toBe(document.body);
    fireEvent.click(dismissButton()!);
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(document.activeElement).not.toBe(panel());
    expect(writes).toEqual([]);
  });

  it('keeps the panel focusable by script only, never an ordinary tab stop', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    renderPanel();
    expect(panel().getAttribute('tabindex')).toBe('-1');
    expect(panel().tabIndex).toBe(-1);

    dismissButton()!.focus();
    fireEvent.click(dismissButton()!);
    expect(panel().tabIndex).toBe(-1);
  });

  it('does not appear again on the next load, once the rejected pair has been removed', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, '{"r":10,"g":20,"b":30,"a":0.5}');
    localStorage.setItem(GLYPH_COLOR_KEY, '{"r":0,"g":0,"b":0,"a":1}');
    const first = renderPanel();
    expect(notice()).not.toBeNull();
    expect(localStorage.getItem(BACKGROUND_COLOR_KEY)).toBeNull();
    expect(localStorage.getItem(GLYPH_COLOR_KEY)).toBeNull();
    first.unmount();

    renderPanel();
    expect(notice()).toBeNull();
  });

  it('appears again on the next load when the rejected pair could not be removed', () => {
    localStorage.setItem(BACKGROUND_COLOR_KEY, 'x');
    storageSpies.push(
      vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      })
    );
    const first = renderPanel();
    expect(notice()).not.toBeNull();
    act(() => fireEvent.click(dismissButton()!));
    first.unmount();

    renderPanel();
    expect(notice()).not.toBeNull();
  });
});

describe('DisplaySettings hint tooltips (UI-15 S7-CP2)', () => {
  // The approved texts, written out rather than imported, so a changed text fails these tests
  const MATERIAL_HINT =
    'The glyph and background colours of the stela, in the viewer and in SVG and PNG exports. Choose a preset, or Custom to pick your own.';
  const SWITCH_HINTS = [
    ['Show Grid:', 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.'],
    ['Show Place Tier Guides:', 'Shades a card behind each place tier of the numeral.'],
    ['Show Dividing Hairlines:', 'Draws a thin line between neighbouring place tiers.'],
    // Changed deliberately in the S7 follow-up: the narrow-width note, moved from the Viewer guides paragraph
    [
      'Show Tier Annotations:',
      "Shows each tier's power of 20 and, in Number mode, its digit. On narrow viewer widths, tier annotations are hidden.",
    ],
  ] as const;
  const GRID_HINT = SWITCH_HINTS[0][1];
  const DARK_STELA_COLOURS = 'Glyphs: #F2CA50 Background: #1D2026';
  const INVITATION = 'Create your own stela colours';

  const materialGroup = () => within(panel()).getByRole('group', { name: 'Material' });
  const aboutMaterial = () => within(panel()).getByRole('button', { name: 'About Material' });
  const toggle = (name: string) => within(panel()).getByRole('switch', { name });
  const labelOf = (name: string) => within(panel()).getByText(name, { selector: 'label' });
  const iconOf = (name: string) => toggle(name).parentElement!.querySelector<Element>('[data-hint-icon]')!;
  const radio = (name: string) => within(materialGroup()).getByRole<HTMLInputElement>('radio', { name });
  const tileOf = (name: string) => radio(name).closest('label')!;
  const customButton = () => within(panel()).getByRole('button', { name: /^Custom/ });
  const dialog = () => document.querySelector('dialog')!;

  /** A tooltip's text: its colour lines as a screen reader hears them, or its text */
  const textOf = (element: Element) => {
    const lines = [...element.querySelectorAll('[data-material-colour]')];
    return lines.length ? lines.map((line) => line.textContent).join(' ') : element.textContent;
  };
  /** The tooltips shown on the page, by text: rendered and not closing */
  const shownTexts = () =>
    screen
      .queryAllByRole('tooltip')
      .filter((tooltip) => tooltip.className.includes('react-tooltip__show'))
      .map(textOf);
  /** Waits until this tooltip, and only this one, is shown */
  const shownAlone = (text: string) => vi.waitFor(() => expect(shownTexts()).toEqual([text]));
  /** Escape as the browser handles it in a modal dialog: `cancel`, then close unless prevented */
  const pressEscape = () =>
    act(() => {
      if (dialog().dispatchEvent(new Event('cancel', { cancelable: true }))) dialog().close();
    });

  it.each(SWITCH_HINTS)('describes the %s switch by its hint, keeping its name', (name, hint) => {
    renderPanel();
    // Name and description both matched in full, as computed for assistive technology
    const control = within(panel()).getByRole('switch', { name, description: hint });
    const description = document.getElementById(control.getAttribute('aria-describedby')!)!;
    expect(description.closest('.sr-only')).not.toBeNull();
    expect(description.closest('label')).toBeNull();
    // Its information icon: decorative, after the label, never focusable, outside the label
    const icon = iconOf(name);
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.hasAttribute('tabindex')).toBe(false);
    expect(labelOf(name).contains(icon)).toBe(false);
    expect(labelOf(name).nextElementSibling).toBe(icon);
  });

  it('keeps the Material group’s name exactly "Material", and adds the About Material button, described by its hint', () => {
    renderPanel();
    const group = materialGroup();
    // The exact name: the button's name is not part of it
    expect(within(panel()).getAllByRole('group', { name: /Material/ })).toEqual([group]);
    expect(group.getAttribute('aria-labelledby')).toBe(within(group).getByText('Material', { exact: true }).id);
    const button = within(group).getByRole('button', { name: 'About Material', description: MATERIAL_HINT });
    expect(button).toBe(aboutMaterial());
    expect(button.getAttribute('type')).toBe('button');
    expect(button.closest('legend')).not.toBeNull();
    // Described once, by its own description, in the page; its icon, the tooltip's anchor, is
    // hidden from assistive technology
    expect(button.getAttribute('aria-describedby')!.split(' ')).toHaveLength(1);
    expect(document.getElementById(button.getAttribute('aria-describedby')!)!.closest('.sr-only')).not.toBeNull();
    const icon = button.querySelector('[data-hint-icon]')!;
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    // One Tab stop, before the radios
    expect(button.compareDocumentPosition(radio('Limestone')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(SWITCH_HINTS)('shows the %s switch’s hint on its keyboard focus and on hovering its label or icon, never the switch itself', async (name, hint) => {
    renderPanel();
    act(() => toggle(name).focus());
    await shownAlone(hint);
    act(() => toggle(name).blur());
    await noneShown();

    fireEvent.mouseEnter(labelOf(name));
    await shownAlone(hint);
    fireEvent.mouseLeave(labelOf(name));
    await noneShown();
    fireEvent.mouseEnter(iconOf(name));
    await shownAlone(hint);
    fireEvent.mouseLeave(iconOf(name));
    await noneShown();

    fireEvent.mouseEnter(toggle(name));
    await noneShown();
  });

  it('closes a hint with Escape only, leaving focus and the setting as they were', async () => {
    renderPanel();
    act(() => toggle('Show Grid:').focus());
    await shownAlone(GRID_HINT);
    expect(fireEvent.keyDown(toggle('Show Grid:'), { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(document.activeElement).toBe(toggle('Show Grid:'));
    expect(toggle('Show Grid:').getAttribute('aria-checked')).toBe('false');
    // Nothing shown: the next Escape is left alone
    expect(fireEvent.keyDown(toggle('Show Grid:'), { key: 'Escape' })).toBe(true);
  });

  it('shows the Material hint on the button’s keyboard focus and activation, never toggling; Escape dismisses it', async () => {
    renderPanel();
    act(() => aboutMaterial().focus());
    await shownAlone(MATERIAL_HINT);
    fireEvent.click(aboutMaterial());
    fireEvent.click(aboutMaterial());
    await shownAlone(MATERIAL_HINT);
    expect(fireEvent.keyDown(aboutMaterial(), { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(document.activeElement).toBe(aboutMaterial());
    // Activation shows it again, without moving focus
    fireEvent.click(aboutMaterial());
    await shownAlone(MATERIAL_HINT);
    // Hovering the label shows it too
    act(() => aboutMaterial().blur());
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    fireEvent.mouseEnter(within(materialGroup()).getByText('Material', { exact: true }));
    await shownAlone(MATERIAL_HINT);
  });

  it('places the Material hint on the button’s hidden icon, so the button keeps its one description', async () => {
    renderPanel();
    const describedBy = aboutMaterial().getAttribute('aria-describedby');
    act(() => aboutMaterial().focus());
    await shownAlone(MATERIAL_HINT);
    const tooltip = screen.getByRole('tooltip');
    const icon = aboutMaterial().querySelector('[data-hint-icon]')!;
    await vi.waitFor(() => expect(icon.getAttribute('aria-describedby')).toBe(tooltip.id));
    // react-tooltip's association is on the hidden icon only: the button's is unchanged, and no
    // other element refers to the tooltip
    expect(aboutMaterial().getAttribute('aria-describedby')).toBe(describedBy);
    expect([...document.querySelectorAll(`[aria-describedby~="${tooltip.id}"]`)]).toEqual([icon]);
    expect(within(panel()).getByRole('button', { name: 'About Material', description: MATERIAL_HINT })).toBe(aboutMaterial());
  });

  it('never shows the Material hint from the radios, which keep their colour tooltips', async () => {
    renderPanel();
    act(() => radio('Dark Stela').focus());
    await shownAlone(DARK_STELA_COLOURS);
    act(() => radio('Limestone').focus());
    await shownAlone('Glyphs: #14171D Background: #FAF8F5');
    fireEvent.mouseEnter(tileOf('Dark Stela'));
    await shownAlone(DARK_STELA_COLOURS);
  });

  it('shows one tooltip when a hint is hovered over a focused preset, and does not restore the preset’s', async () => {
    renderPanel();
    act(() => radio('Dark Stela').focus());
    await shownAlone(DARK_STELA_COLOURS);
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    await noneShown();
    // The preset's own next focus shows it again
    act(() => radio('Dark Stela').blur());
    act(() => radio('Dark Stela').focus());
    await shownAlone(DARK_STELA_COLOURS);
  });

  it('shows one tooltip when a preset is hovered over a focused switch’s hint, and does not restore the hint', async () => {
    renderPanel();
    act(() => toggle('Show Place Tier Guides:').focus());
    await shownAlone(SWITCH_HINTS[1][1]);
    fireEvent.mouseEnter(tileOf('Dark Stela'));
    await shownAlone(DARK_STELA_COLOURS);
    fireEvent.mouseLeave(tileOf('Dark Stela'));
    await noneShown();
    // The Custom tile's tooltip displaces the Material hint the same way
    act(() => aboutMaterial().focus());
    await shownAlone(MATERIAL_HINT);
    fireEvent.mouseEnter(customButton());
    await shownAlone(INVITATION);
    fireEvent.mouseLeave(customButton());
    await noneShown();
  });

  it.each([
    ['', false],
    [' under StrictMode', true],
  ])('closes a hint left open as Custom opens, so the first Escape closes the dialog, and none comes back%s', async (_, strict) => {
    const panelElement = (
      <DisplaySettingsProvider>
        <DisplaySettings />
      </DisplaySettingsProvider>
    );
    render(strict ? <StrictMode>{panelElement}</StrictMode> : panelElement);
    // Custom has keyboard focus; the pointer then rests on a hint area, as a hover the inert page
    // would not end once the dialog opens
    act(() => customButton().focus());
    await shownAlone(INVITATION);
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);

    // Opened from the keyboard (Enter's click): every tooltip is dismissed at once
    fireEvent.click(customButton());
    expect(dialog().open).toBe(true);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    // The first Escape is the dialog's: not taken by the hint, its `cancel` not cancelled
    expect(fireEvent.keyDown(document.activeElement!, { key: 'Escape' })).toBe(true);
    pressEscape();
    expect(dialog().open).toBe(false);
    expect(document.activeElement).toBe(customButton());
    // Neither the hint nor the Custom tile's tooltip comes back
    await noneShown();
    // Both work again for the user's own next hover and focus
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
  });
});

describe('DisplaySettings group descriptions and the Viewer guides hint (S7 follow-up)', () => {
  // Written out, so a changed text fails these tests
  const EXPORTED_NOTE = 'Included in SVG and PNG exports.';
  const GUIDES_NOTE = 'Shown on screen only, not included in exports.';
  const GUIDES_HINT = 'These guides appear in the viewer only and are never included in SVG or PNG exports.';

  const guides = () => within(panel()).getByRole('group', { name: 'Viewer guides' });
  const aboutGuides = () => within(panel()).getByRole('button', { name: 'About Viewer guides' });
  const shownTexts = () =>
    screen
      .queryAllByRole('tooltip')
      .filter((tooltip) => tooltip.className.includes('react-tooltip__show'))
      .map((tooltip) => tooltip.textContent);
  const shownAlone = (text: string) => vi.waitFor(() => expect(shownTexts()).toEqual([text]));

  it('describes Exported appearance by a visible line under its legend, adding no button to it', () => {
    renderPanel();
    const group = within(panel()).getByRole('group', { name: 'Exported appearance', description: EXPORTED_NOTE });
    const note = within(group).getByText(EXPORTED_NOTE, { exact: true });
    expect(note.tagName).toBe('P');
    expect(group.getAttribute('aria-describedby')).toBe(note.id);
    // Styled as the Viewer guides paragraph, right after the legend, visible
    expect(note.className).toBe(within(guides()).getByText(GUIDES_NOTE, { exact: true }).className);
    expect(group.firstElementChild!.tagName).toBe('LEGEND');
    expect(group.firstElementChild!.nextElementSibling).toBe(note);
    expect(note.closest('.sr-only')).toBeNull();
    expect(within(group.querySelector('legend')!).queryAllByRole('button')).toEqual([]);
  });

  it('keeps the Viewer guides paragraph to its first sentence, still the group’s description', () => {
    renderPanel();
    const group = within(panel()).getByRole('group', { name: 'Viewer guides', description: GUIDES_NOTE });
    expect(group.getAttribute('aria-describedby')).toBe(within(group).getByText(GUIDES_NOTE, { exact: true }).id);
    // The narrow-width note is no longer in the panel's visible text
    expect(within(panel()).queryByText(/narrow viewer widths/)).toBeNull();
  });

  it('names the Viewer guides group exactly, and adds the About Viewer guides button in its legend, described by its hint', () => {
    renderPanel();
    // The exact name: the button's name is not part of it
    expect(within(panel()).getAllByRole('group', { name: /Viewer guides/ })).toEqual([guides()]);
    expect(guides().getAttribute('aria-labelledby')).toBe(within(guides()).getByText('Viewer guides', { exact: true }).id);
    const button = within(guides()).getByRole('button', { name: 'About Viewer guides', description: GUIDES_HINT });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.closest('legend')).toBe(guides().querySelector('legend'));
    // Described once, by its hidden description; its icon, the tooltip's anchor, is hidden
    expect(button.getAttribute('aria-describedby')!.split(' ')).toHaveLength(1);
    expect(document.getElementById(button.getAttribute('aria-describedby')!)!.closest('[data-purpose="settings-hint-descriptions"]')).not.toBeNull();
    expect(button.querySelector('[data-hint-icon]')!.getAttribute('aria-hidden')).toBe('true');
    // One new Tab stop, between Show Grid and the first guide switch
    const order = [
      within(panel()).getByRole('switch', { name: 'Show Grid:' }),
      button,
      within(panel()).getByRole('switch', { name: 'Show Place Tier Guides:' }),
    ];
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.tabIndex).toBe(0);
  });

  it('shows the Viewer guides hint on the button’s keyboard focus, activation and hover of the legend, and Escape closes it', async () => {
    renderPanel();
    act(() => aboutGuides().focus());
    await shownAlone(GUIDES_HINT);
    // Activation shows it, never toggles it
    fireEvent.click(aboutGuides());
    fireEvent.click(aboutGuides());
    await shownAlone(GUIDES_HINT);
    expect(fireEvent.keyDown(aboutGuides(), { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(document.activeElement).toBe(aboutGuides());
    act(() => aboutGuides().blur());
    // Hovering the legend's text shows it, leaving closes it
    const label = within(guides()).getByText('Viewer guides', { exact: true });
    fireEvent.mouseEnter(label);
    await shownAlone(GUIDES_HINT);
    fireEvent.mouseLeave(label);
    await noneShown();
  });

  it('shows one tooltip at a time with the switches’ hints and the presets’ tooltip', async () => {
    renderPanel();
    const gridLabel = within(panel()).getByText('Show Grid:', { selector: 'label' });
    const darkStelaTile = within(panel()).getByRole('radio', { name: 'Dark Stela' }).closest('label')!;
    act(() => aboutGuides().focus());
    await shownAlone(GUIDES_HINT);
    // Another hint of the panel's own tooltip: hovering shows it, and leaving returns to the focused
    // button's hint, as between the switches (useHintTooltip)
    fireEvent.mouseEnter(gridLabel);
    await shownAlone('Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.');
    fireEvent.mouseLeave(gridLabel);
    await shownAlone(GUIDES_HINT);
    // The presets' tooltip, another owner, displaces it, and it is not restored
    fireEvent.mouseEnter(darkStelaTile);
    await shownAlone('Glyphs: #F2CA50 Background: #1D2026');
    fireEvent.mouseLeave(darkStelaTile);
    await noneShown();
  });

  it('renders its tooltip outside the panel, which keeps the same children while it is shown, and anchors it on the hidden icon', async () => {
    renderPanel();
    const childrenBefore = [...panel().children];
    act(() => aboutGuides().focus());
    await shownAlone(GUIDES_HINT);
    const tooltip = screen.getByRole('tooltip');
    expect(panel().contains(tooltip)).toBe(false);
    expect([...panel().children]).toEqual(childrenBefore);
    expect(panel().lastElementChild).toBe(guides());
    // React-tooltip's association is on the hidden icon only; the button keeps its one description
    const icon = aboutGuides().querySelector('[data-hint-icon]')!;
    await vi.waitFor(() => expect(icon.getAttribute('aria-describedby')).toBe(tooltip.id));
    expect([...document.querySelectorAll(`[aria-describedby~="${tooltip.id}"]`)]).toEqual([icon]);
    // Its hint keeps clear of the button's focus ring
    expect(aboutGuides().hasAttribute('data-tooltip-clearance')).toBe(true);
  });

  it('keeps every aria-describedby in the panel resolving to an element with text', () => {
    renderPanel();
    const referrers = [...panel().querySelectorAll('[aria-describedby]')];
    // The two groups, the two information buttons, the four switches and the radios and Custom
    expect(referrers.length).toBeGreaterThanOrEqual(8);
    for (const element of referrers) {
      for (const id of element.getAttribute('aria-describedby')!.split(' ')) {
        expect(document.getElementById(id)?.textContent?.trim(), id).toBeTruthy();
      }
    }
  });
});

/*
 * React-tooltip's lost reopen, through the panel's hint tooltip (UI-15 S7-CP2 corrections): a hint
 * closed, then another shown before the first's fade has ended, while the fade's end (its
 * `transitionend`, or react-tooltip's fallback timer) arrives within the 10 ms before open() shows
 * it. Timing is controlled with fake timeouts alone; the fade's end is dispatched.
 */
describe('DisplaySettings hint tooltips: a reopen during a fade (UI-15 S7-CP2 corrections)', () => {
  const GRID_HINT = 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.';
  const GUIDES_HINT = 'Shades a card behind each place tier of the numeral.';
  const toggle = (name: string) => within(panel()).getByRole('switch', { name });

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
  const tooltipWith = (text: string) => screen.queryAllByRole('tooltip').find((tooltip) => tooltip.textContent === text);
  const isShown = (tooltip: Element | undefined) => Boolean(tooltip?.className.includes('react-tooltip__show'));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  /** Show Grid's hint shown by keyboard focus, then closed by blur: its fade has started */
  async function showGridThenClose() {
    renderPanel();
    act(() => toggle('Show Grid:').focus());
    await advance(10);
    expect(isShown(tooltipWith(GRID_HINT))).toBe(true);
    act(() => toggle('Show Grid:').blur());
    await advance(10);
    const closing = tooltipWith(GRID_HINT)!;
    expect(closing.className).toContain('react-tooltip__closing');
    return closing;
  }

  async function expectGuidesShownAndKept() {
    expect(isShown(tooltipWith(GUIDES_HINT))).toBe(true);
    await advance(fallbackDelay() + 10);
    expect(isShown(tooltipWith(GUIDES_HINT))).toBe(true);
  }

  it('keeps Show Place Tier Guides’ hint when Show Grid’s fade ends (transitionend) within 10 ms of its open()', async () => {
    const closing = await showGridThenClose();
    act(() => {
      toggle('Show Place Tier Guides:').focus();
      endFade(closing);
    });
    await advance(10);
    await expectGuidesShownAndKept();
  });

  it('keeps Show Place Tier Guides’ hint when react-tooltip’s fallback timer runs within 10 ms of its open()', async () => {
    await showGridThenClose();
    await advance(fallbackDelay() - 1);
    act(() => toggle('Show Place Tier Guides:').focus());
    await advance(1);
    await advance(9);
    await expectGuidesShownAndKept();
  });

  it('never reopens a hint displaced by the presets’ tooltip before the fade’s end arrives', async () => {
    const closing = await showGridThenClose();
    act(() => {
      toggle('Show Place Tier Guides:').focus();
      fireEvent.mouseEnter(screen.getByRole('radio', { name: 'Dark Stela' }).closest('label')!);
      endFade(closing);
    });
    await advance(10);
    await advance(fallbackDelay() + 10);
    expect(tooltipWith(GUIDES_HINT)).toBeUndefined();
    expect(tooltipWith(GRID_HINT)).toBeUndefined();
  });
});

/*
 * Opening Custom hides every tooltip at once and suppresses hover on the hover targets under the
 * pointer (UI-15 S7-CP2 corrections): the browser's enter after the dialog closes, for a pointer that
 * has not moved, shows nothing; a leave and a real enter show the tooltip again. This test DOM has
 * no :hover and no elementsFromPoint, so both are given here: what the browser reports.
 */
describe('DisplaySettings: hover after the Custom dialog (UI-15 S7-CP2 corrections)', () => {
  const GRID_HINT = 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.';
  const INVITATION = 'Create your own stela colours';
  const labelOf = (name: string) => within(panel()).getByText(name, { selector: 'label' });
  const areaOf = (name: string) => labelOf(name).closest('[data-hover-hint]')!;
  const customButton = () => within(panel()).getByRole('button', { name: /^Custom/ });
  const dialog = () => document.querySelector('dialog')!;
  const shownTexts = () =>
    screen
      .queryAllByRole('tooltip')
      .filter((tooltip) => tooltip.className.includes('react-tooltip__show'))
      .map((tooltip) => tooltip.textContent);
  const shownAlone = (text: string) => vi.waitFor(() => expect(shownTexts()).toEqual([text]));
  /** Escape as the browser handles it in a modal dialog: `cancel`, then close unless prevented */
  const pressEscape = () =>
    act(() => {
      if (dialog().dispatchEvent(new Event('cancel', { cancelable: true }))) dialog().close();
    });

  const restorers: (() => void)[] = [];
  afterEach(() => {
    restorers.splice(0).forEach((restore) => restore());
  });
  /** The elements the browser reports under the pointer, for :hover */
  function hovering(...elements: Element[]) {
    const original = document.querySelectorAll.bind(document);
    const spy = vi.spyOn(document, 'querySelectorAll').mockImplementation(((selector: string) =>
      selector === '[data-hover-hint]:hover' ? elements : original(selector)) as typeof document.querySelectorAll);
    restorers.push(() => spy.mockRestore());
  }
  /** The elements the browser reports at a point, for elementsFromPoint */
  function atPoint(elements: () => Element[]) {
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => elements() });
    restorers.push(() => delete (document as { elementsFromPoint?: unknown }).elementsFromPoint);
  }
  const movePointer = (x: number, y: number) => fireEvent.pointerMove(document.body, { clientX: x, clientY: y });

  it('hides every tooltip at once as Custom opens', async () => {
    renderPanel();
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
    fireEvent.click(customButton());
    expect(dialog().open).toBe(true);
    // In the same update: whatever is still rendered is hidden, not painted or exposed
    const rendered = screen.queryAllByRole('tooltip');
    expect(rendered.length).toBeGreaterThan(0);
    for (const tooltip of rendered) expect(tooltip.classList.contains('invisible')).toBe(true);
  });

  it('shows no hint for a pointer resting on a hint area as Custom closes, until it leaves and enters again', async () => {
    renderPanel();
    // Custom opened from the keyboard, the pointer resting on Show Grid's label
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
    hovering(areaOf('Show Grid:'));
    act(() => customButton().focus());
    await shownAlone(INVITATION);
    fireEvent.click(customButton());
    // The browser may report a leave as the dialog covers the page: it does not end the suppression
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    pressEscape();
    expect(dialog().open).toBe(false);
    expect(document.activeElement).toBe(customButton());
    // The browser's enter for the resting pointer shows nothing
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await noneShown();
    // A real leave and enter shows it, and hover then works as usual
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    await noneShown();
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
  });

  it('shows no tooltip for a pointer resting on the Custom tile as the dialog closes, until it leaves and enters again', async () => {
    renderPanel();
    fireEvent.mouseEnter(customButton());
    await shownAlone(INVITATION);
    hovering(customButton());
    fireEvent.click(customButton());
    pressEscape();
    fireEvent.mouseEnter(customButton());
    await noneShown();
    fireEvent.mouseLeave(customButton());
    fireEvent.mouseEnter(customButton());
    await shownAlone(INVITATION);
  });

  it('releases a hint area the pointer was moved away from while the dialog was open', async () => {
    renderPanel();
    hovering(areaOf('Show Grid:'));
    atPoint(() => [document.body, document.documentElement]);
    fireEvent.click(customButton());
    movePointer(5, 5);
    pressEscape();
    // Its next enter is a real one: shown at once, with no leave first
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
  });

  it('keeps suppressed a hint area the pointer is over again as the dialog closes', async () => {
    renderPanel();
    hovering(areaOf('Show Grid:'));
    atPoint(() => [labelOf('Show Grid:'), areaOf('Show Grid:'), document.body, document.documentElement]);
    fireEvent.click(customButton());
    movePointer(5, 5);
    pressEscape();
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await noneShown();
    fireEvent.mouseLeave(labelOf('Show Grid:'));
    fireEvent.mouseEnter(labelOf('Show Grid:'));
    await shownAlone(GRID_HINT);
  });

  it('suppresses nothing but the targets under the pointer: other hint areas show their hints after the dialog', async () => {
    renderPanel();
    hovering(areaOf('Show Grid:'));
    fireEvent.click(customButton());
    pressEscape();
    fireEvent.mouseEnter(labelOf('Show Dividing Hairlines:'));
    await shownAlone('Draws a thin line between neighbouring place tiers.');
  });
});
