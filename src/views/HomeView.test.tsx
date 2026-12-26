// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DisplaySettingsProvider } from '@/context/DisplaySettingsContext';
import type { DisplaySettingsContextType } from '@/context/DisplaySettingsContextTypes';
import { useDisplaySettings } from '@/hooks/useDisplaySettings';
import { MAX_DIGITS_IN_FILENAME, prepareSvgCloneForExport } from '@utils/exportUtils';
import { toBase20, toBase20Formula } from '@utils/base20';
import { ANNOTATION_LABEL_INKS, getAnnotationLabelColors, getGuideColors, VIEWER_BACKDROP } from '@utils/guideColors';
import { rgbaToCss } from '@utils/colors';
import { spokenText, visibleText } from '@/test/text';
import { stubStickyViewer } from '@/test/stickyViewer';
import HomeView from './HomeView';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Hands the display settings, as components get them, to a test on every render */
function SettingsCapture({ onSettings }: { onSettings: (settings: DisplaySettingsContextType) => void }) {
  onSettings(useDisplaySettings());
  return null;
}

/**
 * Renders the home view; with `onSettings`, also hands the test the display settings, e.g. to
 * set a translucent colour for the visit (only opaque colour pairs are restored from storage)
 */
const renderHomeView = (onSettings?: (settings: DisplaySettingsContextType) => void) => {
  const { container } = render(
    <DisplaySettingsProvider>
      <HomeView />
      {onSettings && <SettingsCapture onSettings={onSettings} />}
    </DisplaySettingsProvider>
  );
  const input = screen.getByLabelText('Decimal integer') as HTMLInputElement;
  const enter = (text: string) => fireEvent.change(input, { target: { value: text } });
  /** The base-10 place value (digit × 20^exponent) of each rendered digit stack */
  const renderedPlaceValues = () =>
    [...container.querySelectorAll('svg.mep-svg g[data-digit-index]')].map((group) => {
      const digit = BigInt(group.getAttribute('data-digit-value') ?? '');
      const exponent = BigInt(group.getAttribute('data-digit-exponent') ?? '');
      return (digit * 20n ** exponent).toString();
    });

  /** The rendered numeral SVG, the source of SVG and PNG export */
  const numeralSvg = () => container.querySelector('svg.mep-svg') as SVGSVGElement;

  /** Presses a key in the number input, as the arrow keys are pressed */
  const press = (key: string) => fireEvent.keyDown(input, { key });
  const clear = () => fireEvent.click(screen.getByRole('button', { name: 'Clear input' }));
  const zero = () => fireEvent.click(screen.getByRole('button', { name: 'Zero' }));
  const step = (amount: string) => fireEvent.click(screen.getByRole('button', { name: amount }));

  return { input, enter, press, clear, zero, step, renderedPlaceValues, numeralSvg };
};

/**
 * A workspace card, from its heading: the nearest card around it (the viewer's heading is in its
 * header row since UI-13's slice 5a, not directly in the card)
 */
const card = (heading: string) => screen.getByRole('heading', { level: 2, name: heading }).closest<HTMLElement>('.rounded-lg')!;

/** The whole text of a workspace card, from its heading */
const cardText = (heading: string) => card(heading).textContent;

/** What a screen reader reads in the base-20 card: exponents as "to the power of" */
const spokenBase20 = () => spokenText(card('Base-20 Representation'));

/** The Number-mode formula in the base-20 card, as a screen reader reads it */
const spokenFormula = () => spokenBase20().match(/Copy Formula(.*)Analytical breakdown$/)?.[1];

/** The export clone of an SVG at its logical size, serialized as an exported file would be */
const exportedMarkup = (svg: SVGSVGElement) => {
  const placeholder = document.createElement('div');
  const clone = prepareSvgCloneForExport(
    svg,
    Number(svg.getAttribute('width')),
    Number(svg.getAttribute('height')),
    placeholder
  );
  return new XMLSerializer().serializeToString(clone as SVGSVGElement);
};

describe('HomeView number mode', () => {
  // Changed deliberately in UI-05 (roadmap G §4.1): the input starts at 0 instead of empty
  it('starts at 0 with the zero glyph, and renders no glyphs while the input is emptied', () => {
    const { input, enter, renderedPlaceValues, numeralSvg } = renderHomeView();
    expect(input.value).toBe('0');
    expect(renderedPlaceValues()).toEqual(['0']);
    // The existing zero digit stack: one shell, no dots or bars
    const stack = numeralSvg().querySelector('g[data-digit-index]')!;
    expect(stack.getAttribute('data-digit-value')).toBe('0');
    expect(stack.getAttribute('data-digit-exponent')).toBe('0');
    expect(spokenFormula()).toBe('0 × 20 to the power of 0');

    enter('42');
    enter('');
    expect(renderedPlaceValues()).toEqual([]);
  });

  it('renders the glyphs of a valid integer', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    enter('123');
    expect(renderedPlaceValues()).toEqual(['120', '3']);
  });

  it('converts leading zeros to the same value', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    enter('007');
    expect(renderedPlaceValues()).toEqual(['7']);
  });

  it('renders no glyphs for invalid input instead of converting a different number', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    for (const text of ['12.5', '-3', '1e5', '12abc']) {
      enter(text);
      expect(renderedPlaceValues()).toEqual([]);
    }
  });

  it('renders very large integers exactly', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    enter('123456789012345678901234567890');

    // The rendered place values add up to exactly the entered number
    const total = renderedPlaceValues().reduce((sum, value) => sum + BigInt(value), 0n);
    expect(total).toBe(123456789012345678901234567890n);
  });

  it('renders the largest integer within the 128-digit limit exactly', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    const maxDigits = '9'.repeat(128);
    enter(maxDigits);

    const placeValues = renderedPlaceValues();
    expect(placeValues).toHaveLength(99);
    expect(placeValues.reduce((sum, value) => sum + BigInt(value), 0n)).toBe(BigInt(maxDigits));
  });

  it('renders no glyphs for integers beyond the limits', () => {
    const { enter, renderedPlaceValues } = renderHomeView();
    for (const text of ['9'.repeat(129), '0'.repeat(1001)]) {
      enter(text);
      expect(renderedPlaceValues()).toEqual([]);
    }
  });
});

describe('HomeView numeral viewport', () => {
  it('describes a short number in full as one image', () => {
    const { enter } = renderHomeView();
    enter('123');
    expect(
      screen.getByRole('img', {
        name: 'Mayan numeral for 123: 2 stacked base-20 digits, highest place value at the top',
      })
    ).toBeTruthy();
  });

  it('describes a single-digit number in the singular', () => {
    const { enter } = renderHomeView();
    enter('7');
    expect(
      screen.getByRole('img', {
        name: 'Mayan numeral for 7: 1 stacked base-20 digit, highest place value at the top',
      })
    ).toBeTruthy();
  });

  it('marks the viewer card, and only it, and leaves the exported SVG without the viewer’s DOM names (UI-13)', () => {
    const { enter, numeralSvg } = renderHomeView();
    // Marked with or without a result, as the card is always there
    const marked = () => [...document.querySelectorAll<HTMLElement>('[data-viewer-card]')];
    expect(marked()).toEqual([card('Mayan Numeral Stack')]);
    enter('8000');
    expect(marked()).toEqual([card('Mayan Numeral Stack')]);
    const [viewerCard] = marked();
    expect(viewerCard.contains(screen.getByRole('group', { name: 'Numeral viewer' }))).toBe(true);
    expect(viewerCard.contains(screen.getByRole('heading', { level: 2, name: 'Base-20 Representation' }))).toBe(false);
    // The SVG artwork keeps its own markup: none of the viewer's data attributes, nor any ARIA
    const svg = numeralSvg();
    expect(svg.parentElement!.hasAttribute('data-numeral-image')).toBe(true);
    expect([...svg.attributes].map((a) => a.name).filter((name) => name.startsWith('data-') || name.startsWith('aria-') || name === 'role')).toEqual([]);
  });

  it('makes the viewer card, and only it, sticky on tall desktop screens, with or without a result (UI-13, slice 5e)', () => {
    const { enter } = renderHomeView();
    const viewerCard = () => document.querySelector<HTMLElement>('[data-viewer-card]')!;
    const stickyClasses = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => /(^|:)(sticky|top-\d)/.test(c));
    for (const input of ['', '8000', '9'.repeat(128)]) {
      enter(input);
      // Only under the `sticky-viewer` variant (src/index.css: lg and at least 40rem tall), never
      // unconditionally or from a width alone
      expect(stickyClasses(viewerCard()), input).toEqual(['sticky-viewer:sticky', 'sticky-viewer:top-4']);
      // Its sibling cards in the workspace grid, and nothing else on the page, take no sticky class
      const others = [...document.querySelectorAll('[class]')].filter((el) => el !== viewerCard());
      expect(others.filter((el) => stickyClasses(el).some((c) => c.startsWith('sticky-viewer:'))), input).toEqual([]);
      const siblings = [...viewerCard().parentElement!.children].filter((el) => el !== viewerCard());
      expect(siblings.length, input).toBe(3);
      for (const sibling of siblings) expect(stickyClasses(sibling), input).toEqual([]);
    }
  });

  it('describes the largest number by its length, inside the bounded viewer', () => {
    const { enter } = renderHomeView();
    enter('9'.repeat(128));

    const image = screen.getByRole('img', {
      name: 'Mayan numeral for a 128-digit number: 99 stacked base-20 digits, highest place value at the top',
    });
    const viewer = screen.getByRole('group', { name: 'Numeral viewer' });
    expect(viewer.contains(image)).toBe(true);
    // Changed deliberately in UI-13: bounded by the stage's height for the screen, not 480 px
    expect(viewer.className.split(' ')).toContain('numeral-stage-height');
    // The numeral's width, 1 CSS px per SVG unit at 100%
    expect(image.style.width).toBe('350px');
  });

  // Changed deliberately in UI-05 (roadmap G §4.1): the initial 0 is a result, so Export is offered at once
  it('offers Export exactly while there is a result to export', () => {
    const { enter, clear, zero } = renderHomeView();
    const exportButton = () => screen.queryByRole('button', { name: '📦 Export' });

    expect(exportButton()).not.toBeNull();
    enter('');
    expect(exportButton()).toBeNull();
    enter('9'.repeat(128));
    expect(exportButton()).not.toBeNull();
    enter('12.5');
    expect(exportButton()).toBeNull();
    zero();
    expect(exportButton()).not.toBeNull();
    clear();
    expect(exportButton()).toBeNull();
  });

  // Changed deliberately in UI-05: starts at 0 instead of empty. Changed in UI-06: Zero returns
  // to 0, and Clear empties the field
  it('keeps every workspace card in place for empty, invalid and valid input, without stale results', () => {
    const { input, enter, clear, zero, renderedPlaceValues } = renderHomeView();
    const expectNoResult = (viewer: string, base20: string) => {
      // Changed deliberately in UI-13: "Mayan Numeral Stack", the same heading as with a result
      expect(cardText('Mayan Numeral Stack')).toBe(`Mayan Numeral Stack${viewer}`);
      expect(cardText('Base-20 Representation')).toBe(`Base-20 Representation${base20}`);
      expect(screen.getByRole('group', { name: 'Stela Material & Glyph Settings' })).not.toBeNull();
      expect(renderedPlaceValues()).toEqual([]);
    };

    expect(input.value).toBe('0');
    expect(renderedPlaceValues()).toEqual(['0']);
    enter('');
    expectNoResult('Enter a whole number to see its Mayan numeral.', 'Enter a whole number to see it in base 20.');
    enter('123');
    expect(spokenFormula()).toBe('6 × 20 to the power of 1 + 3 × 20 to the power of 0');
    expect(renderedPlaceValues()).toEqual(['120', '3']);
    // Invalid after a valid number: nothing of 123 is left
    enter('12.5');
    expectNoResult('Correct the number to see its Mayan numeral.', 'Correct the number to see it in base 20.');
    zero();
    expect(renderedPlaceValues()).toEqual(['0']);
    clear();
    expect(input.value).toBe('');
    expectNoResult('Enter a whole number to see its Mayan numeral.', 'Enter a whole number to see it in base 20.');
    enter('123');
    enter('');
    expectNoResult('Enter a whole number to see its Mayan numeral.', 'Enter a whole number to see it in base 20.');
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    expectNoResult('Choose a date to see its Mayan numerals.', 'Choose a date to see it in base 20.');
  });

  // UI-13, slice 5a: the heading leads the viewer's header row, beside the zoom controls. Its icon
  // is Layers (stacked tiers), and the base-20 card's is Functions (Σ, the positional sum)
  it('names the viewer "Mayan Numeral Stack", with its own decorative icon, with and without a result', () => {
    // Where Export floats (UI-11): where the viewer sticks, it joins the zoom controls in a group
    stubStickyViewer(false);
    const { enter } = renderHomeView();
    const heading = () => screen.getByRole('heading', { level: 2, name: 'Mayan Numeral Stack' });
    const base20Heading = () => screen.getByRole('heading', { level: 2, name: 'Base-20 Representation' });
    const iconPath = (h: HTMLElement) => h.querySelector('svg[aria-hidden="true"] > path')?.getAttribute('d');

    for (const text of ['123', '', '12.5', '7']) {
      enter(text);
      const result = text === '123' || text === '7';
      expect(heading().textContent, text).toBe('Mayan Numeral Stack');
      expect(iconPath(heading()), text).toMatch(/^m11\.99 18\.54/);
      expect(iconPath(base20Heading()), text).toMatch(/^M18 4H6/);
      // With a result, in the same row as the zoom controls; without one, there are none.
      // Changed deliberately in UI-13 (slice 5b): in the row's heading cluster, beside the tier
      // indicator, rather than directly in the row
      const controls = screen.queryByRole('group', { name: 'Zoom controls' });
      if (result) expect(heading().parentElement!.parentElement, text).toBe(controls!.parentElement);
      else expect(controls, text).toBeNull();
      expect(card('Mayan Numeral Stack').contains(heading())).toBe(true);
    }
  });

  // UI-13, slice 5b: the tier-direction indicator beside the heading
  describe('tier-direction indicator', () => {
    const heading = () => screen.getByRole('heading', { level: 2, name: 'Mayan Numeral Stack' });
    /** The indicator in the viewer card, found by its visible text, or null */
    const indicator = () =>
      within(card('Mayan Numeral Stack')).queryByText(/^(Top: 20|1 tier · 20⁰$)/)?.parentElement ?? null;

    it('shows the numeral’s orientation beside the heading, outside it and outside the numeral', () => {
      // Where Export floats (UI-11): where the viewer sticks, it joins the zoom controls in a group
      stubStickyViewer(false);
      const { enter, numeralSvg } = renderHomeView();
      for (const [text, shown, spoken] of [
        ['7', '1 tier · 20⁰', 'One tier, 20 to the power of 0'],
        ['123', 'Top: 20¹ ↓ Bottom: 20⁰', 'Top tier 20 to the power of 1, down to the bottom tier, 20 to the power of 0'],
        ['9'.repeat(128), 'Top: 20⁹⁸ ↓ Bottom: 20⁰', 'Top tier 20 to the power of 98, down to the bottom tier, 20 to the power of 0'],
      ]) {
        enter(text);
        expect(visibleText(indicator()!), text).toBe(shown);
        expect(spokenText(indicator()!), text).toBe(spoken);
        // The heading's name is unchanged; the indicator is in the header, not the numeral or its export
        expect(heading().textContent, text).toBe('Mayan Numeral Stack');
        expect(heading().contains(indicator()), text).toBe(false);
        expect(numeralSvg().contains(indicator()), text).toBe(false);
        expect(screen.getByRole('group', { name: 'Numeral viewer' }).contains(indicator()), text).toBe(false);
        expect(exportedMarkup(numeralSvg()), text).not.toMatch(/Top:|tier/);
        // The heading cluster, before the zoom controls in the header row
        const cluster = heading().parentElement!;
        expect([...cluster.children], text).toEqual([heading(), indicator()]);
        expect(cluster.nextElementSibling, text).toBe(screen.getByRole('group', { name: 'Zoom controls' }));
      }
    });

    it('follows the tallest group in Date mode', () => {
      renderHomeView();
      fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
      fireEvent.click(screen.getByLabelText('Date input'));
      fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

      // Day 15 and the month have one tier each; every year from 400 to 7999 has three
      expect(visibleText(indicator()!)).toBe('Top: 20² ↓ Bottom: 20⁰');
      expect(spokenText(indicator()!)).toBe('Top tier 20 to the power of 2, down to the bottom tier, 20 to the power of 0');
    });

    it('is not shown without a result, where the heading stands alone', () => {
      const { enter } = renderHomeView();
      for (const text of ['', '12.5']) {
        enter(text);
        expect(indicator(), text).toBeNull();
        expect(cardText('Mayan Numeral Stack'), text).not.toMatch(/tier|Top:/);
      }
      fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
      expect(indicator()).toBeNull();
    });

    it('leaves the base-20 card’s heading and ascending tier badge unchanged', () => {
      const { enter } = renderHomeView();
      enter('123');
      const base20 = card('Base-20 Representation');
      expect(within(base20).getByRole('heading', { level: 2 }).textContent).toBe('Base-20 Representation');
      expect(visibleText(base20)).toContain('2 tiers · 20⁰–20¹');
      expect(spokenText(base20)).toContain('2 tiers, powers of 20 from 0 to 1');
      expect(visibleText(base20)).not.toMatch(/Top:|↓/);
    });
  });

  // UI-13, slice 5c: the glyph key under the stage
  describe('glyph key', () => {
    const key = () => screen.queryByRole('list', { name: 'Glyph key' });
    const viewer = () => screen.getByRole('group', { name: 'Numeral viewer' });

    it('lists the glyphs under the stage, in the viewer card, outside the numeral and its export', () => {
      const { enter, numeralSvg } = renderHomeView();
      for (const text of ['0', '26', '9'.repeat(128)]) {
        enter(text);
        const list = key()!;
        expect(within(list).getAllByRole('listitem').map((item) => item.textContent), text).toEqual(['Shell = 0', 'Dot = 1', 'Bar = 5']);
        // Directly under the stage, in the same card, never in the header row
        expect(viewer().nextElementSibling, text).toBe(list);
        expect(card('Mayan Numeral Stack').contains(list), text).toBe(true);
        expect(screen.getByRole('group', { name: 'Zoom controls' }).parentElement!.contains(list), text).toBe(false);
        // Outside the viewer and the numeral's SVG, the source of SVG and PNG export
        expect(viewer().contains(list), text).toBe(false);
        expect(numeralSvg().contains(list), text).toBe(false);
        expect(list.closest('svg'), text).toBeNull();
        expect(exportedMarkup(numeralSvg()), text).not.toMatch(/Shell|Dot|Bar|Glyph key/);
      }
    });

    it('adds no glyphs to the numeral or its export', () => {
      const { enter, numeralSvg } = renderHomeView();
      // 26 = 1 × 20¹ + 6 × 20⁰: a dot, then a bar and a dot. The key draws one more dot, outside
      enter('26');
      const exported = exportedMarkup(numeralSvg());
      expect(exported.match(/<circle/g)).toHaveLength(2);
      expect(numeralSvg().querySelectorAll('circle')).toHaveLength(2);
      expect(key()!.querySelectorAll('circle')).toHaveLength(1);
      expect(exported).toContain('width="350" height="160" viewBox="0 0 350 160"');
      // 0: the one shell, its five paths; the key's shell is outside the SVG
      enter('0');
      expect(numeralSvg().querySelectorAll('path')).toHaveLength(5);
      expect(exportedMarkup(numeralSvg())).toContain('width="350" height="80" viewBox="0 0 350 80"');
    });

    it('stays in Date mode, and is not shown without a result', () => {
      const { enter } = renderHomeView();
      for (const text of ['', '12.5']) {
        enter(text);
        expect(key(), text).toBeNull();
        expect(cardText('Mayan Numeral Stack'), text).not.toMatch(/Shell|Dot|Bar/);
      }
      fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
      expect(key()).toBeNull();
      fireEvent.click(screen.getByLabelText('Date input'));
      fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);
      expect(viewer().nextElementSibling).toBe(key());
      expect(within(key()!).getAllByRole('listitem')).toHaveLength(3);
    });

    it('is never focusable, so the viewer card’s tab order is unchanged', () => {
      // Changed deliberately in UI-11: where the viewer sticks, Export follows Reset in the header
      for (const [sticky, order] of [
        [false, ['Zoom out', 'Zoom in', 'Reset', 'Numeral viewer']],
        [true, ['Zoom out', 'Zoom in', 'Reset', '📦 Export', 'Numeral viewer']],
      ] as const) {
        stubStickyViewer(sticky);
        renderHomeView();
        expect(key()!.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0);
        const focusable = [...card('Mayan Numeral Stack').querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
        expect(focusable.slice(0, order.length).map((el) => el.getAttribute('aria-label') ?? el.textContent), String(sticky))
          .toEqual(order);
        cleanup();
        vi.restoreAllMocks();
      }
    });
  });

  it('exports the same complete SVG before and after zooming and scrolling', () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('9'.repeat(128));
    const before = exportedMarkup(numeralSvg());

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    screen.getByRole('group', { name: 'Numeral viewer' }).scrollTop = 4000;
    const after = exportedMarkup(numeralSvg());

    expect(after).toBe(before);
    // The full logical drawing: 99 stacks of 80 units, 350 units wide
    expect(after).toContain('width="350" height="7920" viewBox="0 0 350 7920"');
    expect(after.match(/data-digit-index=/g)).toHaveLength(99);
  });
});

describe('HomeView date mode', () => {
  it('describes the date numerals in the viewer', () => {
    renderHomeView();
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

    const image = screen.getByRole('img', { name: /^Mayan numerals for day 15, month \d{1,2} and year \d{4}$/ });
    expect(screen.getByRole('group', { name: 'Numeral viewer' }).contains(image)).toBe(true);
  });

  // UI-13: the same zoom levels in both modes; Date mode's three groups are 350 units wide too
  it('zooms the date numerals through 125% and 150% at exact widths', () => {
    renderHomeView();
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

    const image = screen.getByRole('img', { name: /^Mayan numerals for day 15, month \d{1,2} and year \d{4}$/ });
    const zoomText = () => screen.getByRole('group', { name: 'Zoom controls' }).textContent;
    expect([zoomText(), image.style.width]).toEqual(['−100%+Reset', '350px']);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([zoomText(), image.style.width]).toEqual(['−125%+Reset', '437.5px']);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([zoomText(), image.style.width]).toEqual(['−150%+Reset', '525px']);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect([zoomText(), image.style.width]).toEqual(['−100%+Reset', '350px']);
  });

  it('shows the base-20 representation of the day, month and year', () => {
    renderHomeView();
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

    // Day 15 is the single base-20 digit 15; month and year follow in their own groups
    for (const label of ['Day', 'Month', 'Year']) expect(screen.getByText(label)).toBeTruthy();
    const day = screen.getByText('Day').nextElementSibling as HTMLElement;
    expect(day.innerHTML).toBe('15 × 20<sup>0</sup>');
    expect(screen.queryByRole('region', { name: /in base 20, expanded form/ })).toBeNull();
  });

  // UI-07 changes Number mode only: Date mode keeps its expanded forms, "•" and tooltips
  it('keeps the date representation without the Number-mode expansion, badge or breakdown', () => {
    renderHomeView();
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

    // Every year from 400 to 7999 has three base-20 digits
    const year = screen.getByText('Year').nextElementSibling as HTMLElement;
    expect(year.innerHTML).toMatch(/^\d+ × 20<sup>2<\/sup> • \d+ × 20<sup>1<\/sup> • \d+ × 20<sup>0<\/sup>$/);
    for (const label of ['Day', 'Month', 'Year']) {
      expect((screen.getByText(label).nextElementSibling as HTMLElement).hasAttribute('data-tooltip-id')).toBe(true);
    }
    const base20 = card('Base-20 Representation');
    expect(base20.textContent).not.toMatch(/tiers?|Positional Sum Formula/);
    expect(screen.queryByRole('button', { name: 'Copy Formula' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analytical breakdown' })).toBeNull();
  });
});

describe('HomeView base-20 expansion', () => {
  const badge = () => visibleText(card('Base-20 Representation')).match(/^Base-20 Representation(.*)Positional Sum Formula/)?.[1];
  const breakdownRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
  /** Each breakdown row's cells as a screen reader reads them: tier, multiplier ("20ⁿ"), digit, subtotal */
  const breakdownCells = () => breakdownRows().map((row) => [...row.children].map(spokenText));
  const toggle = () => screen.getByRole('button', { name: 'Analytical breakdown' });
  const chooseMode = (mode: 'Number (Decimal)' | 'Date') => fireEvent.click(screen.getByRole('radio', { name: mode }));

  it('marks the heading with a decorative icon, keeping its name', () => {
    renderHomeView();
    const heading = screen.getByRole('heading', { level: 2, name: 'Base-20 Representation' });

    expect(heading.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(heading.textContent!.trim()).toBe('Base-20 Representation');
  });

  it('shows the tier badge for the current number only', () => {
    const { enter } = renderHomeView();
    expect(badge()).toBe('1 tier · 20⁰');
    enter('20');
    expect(badge()).toBe('2 tiers · 20⁰–20¹');
    expect(spokenBase20()).toContain('2 tiers, powers of 20 from 0 to 1');
    enter('9'.repeat(128));
    expect(badge()).toBe('99 tiers · 20⁰–20⁹⁸');
    expect(spokenBase20()).toContain('99 tiers, powers of 20 from 0 to 98');

    for (const text of ['', '12.5', '9'.repeat(129)]) {
      enter(text);
      expect(cardText('Base-20 Representation')).not.toMatch(/tiers?/);
      expect(screen.queryByRole('button', { name: 'Copy Formula' })).toBeNull();
    }
  });

  it('shows the formula without the notation tooltip', () => {
    const { enter } = renderHomeView();
    enter('1202');
    expect(spokenFormula()).toBe('3 × 20 to the power of 2 + 0 × 20 to the power of 1 + 2 × 20 to the power of 0');
    expect(card('Base-20 Representation').querySelector('[data-tooltip-id]')).toBeNull();
  });

  it('keeps an open breakdown in step with every change to the number', () => {
    const { enter, step, zero } = renderHomeView();
    enter('1202');
    fireEvent.click(screen.getByRole('button', { name: 'Analytical breakdown' }));
    expect(breakdownCells()).toEqual([
      ['Tier 2', '20 to the power of 2', '3', '1,200'],
      ['Tier 1', '20 to the power of 1', '0', '0'],
      ['Tier 0', '20 to the power of 0', '2', '2'],
    ]);

    step('+400');
    expect(breakdownCells()).toEqual([
      ['Tier 2', '20 to the power of 2', '4', '1,600'],
      ['Tier 1', '20 to the power of 1', '0', '0'],
      ['Tier 0', '20 to the power of 0', '2', '2'],
    ]);
    zero();
    expect(breakdownCells()).toEqual([['Tier 0', '20 to the power of 0', '0', '0']]);
    // 30 nines: 24 tiers (the 128-digit table is checked in Base20Expansion.test.tsx)
    enter('9'.repeat(30));
    expect(breakdownRows()).toHaveLength(24);
  });

  it('keeps the breakdown open through Clear, invalid input and Date mode, showing it only for a valid number', () => {
    const { enter, clear } = renderHomeView();
    enter('1202');
    fireEvent.click(toggle());
    expect(breakdownRows()).toHaveLength(3);

    // Clear: no number, so no breakdown; the next number shows it open again
    clear();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analytical breakdown' })).toBeNull();
    enter('20');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(breakdownCells()).toEqual([
      ['Tier 1', '20 to the power of 1', '1', '20'],
      ['Tier 0', '20 to the power of 0', '0', '0'],
    ]);

    // Invalid input, then a valid number
    enter('12.5');
    expect(screen.queryByRole('table')).toBeNull();
    enter('400');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(breakdownRows()).toHaveLength(3);

    // Date mode and back
    chooseMode('Date');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analytical breakdown' })).toBeNull();
    chooseMode('Number (Decimal)');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(breakdownRows()).toHaveLength(3);
  });

  it('keeps a closed breakdown closed through the same changes', () => {
    const { enter, clear } = renderHomeView();
    enter('1202');
    clear();
    enter('20');
    enter('12.5');
    enter('400');
    chooseMode('Date');
    chooseMode('Number (Decimal)');

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('stays closed when Clear or a switch to Date mode comes before the fade-out ends', () => {
    const { enter, clear } = renderHomeView();

    for (const interrupt of [clear, () => chooseMode('Date')]) {
      enter('1202');
      if (toggle().getAttribute('aria-expanded') === 'false') fireEvent.click(toggle());
      expect(screen.getByRole('table')).toBeTruthy();

      // Closed, still fading out, when the breakdown is removed
      fireEvent.click(toggle());
      expect(screen.getByRole('table')).toBeTruthy();
      interrupt();
      expect(screen.queryByRole('table')).toBeNull();

      chooseMode('Number (Decimal)');
      enter('1202');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('table')).toBeNull();
    }
  });

  it('copies the formula of the current number after a step, Zero and Random', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      const { input, enter, step, zero } = renderHomeView();
      const copyFormula = async () => {
        writeText.mockClear();
        fireEvent.click(screen.getByRole('button', { name: 'Copy Formula' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
        return writeText.mock.calls[0][0] as string;
      };

      enter('1202');
      step('+400');
      expect(await copyFormula()).toBe('4 × 20² + 0 × 20¹ + 2 × 20⁰ = 1602');
      zero();
      expect(await copyFormula()).toBe('0 × 20⁰ = 0');
      fireEvent.click(screen.getByRole('button', { name: 'Random number' }));
      expect(await copyFormula()).toBe(toBase20Formula(toBase20(BigInt(input.value))));
    } finally {
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });
});

// UI-11: Export in the viewer's header where the viewer sticks, floating in the corner elsewhere
describe('HomeView Export placement', () => {
  const exportTriggers = () => screen.queryAllByRole('button', { name: '📦 Export' });
  const headerRow = () => screen.getByRole('heading', { level: 2, name: 'Mayan Numeral Stack' }).parentElement!.parentElement!;

  it('puts the one Export control after the zoom controls in the viewer’s header where the viewer sticks', () => {
    stubStickyViewer(true);
    const { enter } = renderHomeView();
    for (const text of ['0', '123', '', '9'.repeat(128)]) {
      enter(text);
      if (text === '') {
        expect(exportTriggers(), 'empty').toEqual([]);
        continue;
      }
      expect(exportTriggers(), text).toHaveLength(1);
      const [trigger] = exportTriggers();
      const controls = screen.getByRole('group', { name: 'Zoom controls' });
      // In the header row, grouped with the zoom controls, right after them; never fixed
      expect(controls.parentElement!.parentElement, text).toBe(headerRow());
      expect(controls.nextElementSibling, text).toBe(trigger.parentElement);
      expect(trigger.closest('.fixed'), text).toBeNull();
      expect(card('Mayan Numeral Stack').contains(trigger), text).toBe(true);
    }
  });

  it('keeps the one Export control floating, outside the header, below the sticky-viewer layout', () => {
    stubStickyViewer(false);
    const { enter } = renderHomeView();
    for (const text of ['0', '123', '9'.repeat(128)]) {
      enter(text);
      expect(exportTriggers(), text).toHaveLength(1);
      const [trigger] = exportTriggers();
      expect(headerRow().contains(trigger), text).toBe(false);
      expect(trigger.parentElement!.className, text).toBe('fixed bottom-4 sm:bottom-16 right-4 z-50 ');
    }
  });

  it('moves Export between the header and the corner as the screen crosses the threshold, keeping one', () => {
    const setSticky = stubStickyViewer(false);
    const { enter } = renderHomeView();
    enter('26');
    for (const sticky of [true, false, true]) {
      setSticky(sticky);
      expect(exportTriggers(), String(sticky)).toHaveLength(1);
      expect(headerRow().contains(exportTriggers()[0]), String(sticky)).toBe(sticky);
    }
  });

  it('exports the same SVG markup with Export in either place', () => {
    const markup: Record<string, string[]> = {};
    for (const sticky of [false, true]) {
      stubStickyViewer(sticky);
      const { enter, numeralSvg } = renderHomeView();
      markup[String(sticky)] = ['0', '26', '9'.repeat(128)].map((text) => {
        enter(text);
        return exportedMarkup(numeralSvg());
      });
      cleanup();
      vi.restoreAllMocks();
    }
    expect(markup.true).toEqual(markup.false);
    expect(markup.true.every((m) => m.startsWith('<svg') && m.includes('mep-svg'))).toBe(true);
  });
});

describe('HomeView export filenames', () => {
  /** Exports an SVG through the Export menu and returns the name of the file downloaded */
  async function exportedSvgName() {
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' }));
    fireEvent.click(screen.getByRole('button', { name: /^Export SVG image/ }));
    await waitFor(() => expect(names).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' })); // close the menu
    vi.mocked(HTMLAnchorElement.prototype.click).mockRestore();
    return names[0];
  }

  it('names an export after the number, abbreviating only long numbers', async () => {
    const { enter } = renderHomeView();

    enter('123');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-123.svg');
    enter('007');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-7.svg');
    enter('9'.repeat(128));
    expect(await exportedSvgName()).toBe('mayan-numeral-number-9999999999...9999999999-128-digits.svg');
  });

  it('exports the complete numeral of the largest number under its short filename', async () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('9'.repeat(128));

    await exportedSvgName();
    expect(numeralSvg().querySelectorAll('g[data-digit-index]')).toHaveLength(99);
    expect(exportedMarkup(numeralSvg())).toContain('width="350" height="7920" viewBox="0 0 350 7920"');
  });

  it('keeps naming date exports after the day, month and year', async () => {
    renderHomeView();
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);

    const [, month, year] = (screen.getByLabelText('Date input') as HTMLInputElement).value.split('-').map(Number);
    expect(await exportedSvgName()).toBe(`mayan-numeral-date-15-${month}-${year}.svg`);
  });

  it('still returns the viewer to the top for a long number with the same short filename', () => {
    const { enter } = renderHomeView();
    // Same length, first 10 and last 10 digits, so the same export filename
    enter('1'.repeat(128));
    const viewer = screen.getByRole('group', { name: 'Numeral viewer' });
    viewer.scrollTop = 4000;

    enter('1'.repeat(64) + '2' + '1'.repeat(63));
    expect(viewer.scrollTop).toBe(0);
  });
});

describe('HomeView initial 0, Zero, Clear and arrow keys', () => {
  const numeralName = (number: string, digits: number) =>
    `Mayan numeral for ${number}: ${digits} stacked base-20 ${digits === 1 ? 'digit' : 'digits'}, highest place value at the top`;
  const zoomText = () => screen.getByRole('group', { name: 'Zoom controls' }).textContent;

  /** The name of the SVG file the Export menu downloads */
  async function exportedSvgName() {
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' }));
    fireEvent.click(screen.getByRole('button', { name: /^Export SVG image/ }));
    await waitFor(() => expect(names).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' }));
    vi.mocked(HTMLAnchorElement.prototype.click).mockRestore();
    return names[0];
  }

  it('exports the initial 0 as its zero glyph, under the zero filename', async () => {
    const { numeralSvg } = renderHomeView();
    expect(screen.getByRole('img', { name: numeralName('0', 1) })).toBeTruthy();
    expect(screen.getByText('1 digit')).toBeTruthy();
    expect(await exportedSvgName()).toBe('mayan-numeral-number-0.svg');
    const markup = exportedMarkup(numeralSvg());
    expect(markup.match(/data-digit-index=/g)).toHaveLength(1);
    expect(markup).toContain('data-digit-value="0"');
  });

  // Changed deliberately in UI-06: Zero, not Clear, returns to 0
  it('rebuilds everything from 0 after Zero, with nothing left of a 128-digit number', async () => {
    const { input, enter, zero, renderedPlaceValues, numeralSvg } = renderHomeView();
    enter('9'.repeat(128));
    expect(renderedPlaceValues()).toHaveLength(99);

    zero();
    expect(input.value).toBe('0');
    expect(renderedPlaceValues()).toEqual(['0']);
    expect(screen.getByRole('img', { name: numeralName('0', 1) })).toBeTruthy();
    // Changed deliberately in UI-07: the tier badge, the "Positional Sum Formula" label, Copy
    // Formula and the collapsed breakdown, with nothing left of the 128-digit number
    expect(visibleText(card('Base-20 Representation'))).toBe(
      'Base-20 Representation1 tier · 20⁰Positional Sum FormulaCopy Formula0 × 200Analytical breakdown'
    );
    expect(spokenBase20()).toBe(
      'Base-20 Representation1 tier, 20 to the power of 0Positional Sum FormulaCopy Formula0 × 20 to the power of 0Analytical breakdown'
    );
    expect(screen.getByText('1 digit')).toBeTruthy();
    expect(await exportedSvgName()).toBe('mayan-numeral-number-0.svg');
    expect(exportedMarkup(numeralSvg()).match(/data-digit-index=/g)).toHaveLength(1);
  });

  it('resets empty and invalid input to 0 with Zero', () => {
    const { input, enter, zero, renderedPlaceValues } = renderHomeView();
    for (const text of ['', '12.5', '9'.repeat(129)]) {
      enter(text);
      expect(renderedPlaceValues()).toEqual([]);
      zero();
      expect(input.value).toBe('0');
      expect(renderedPlaceValues()).toEqual(['0']);
    }
  });

  // Changed deliberately in UI-06: Clear empties the field instead of setting it to 0
  it('empties zero, valid and invalid input with Clear, leaving no result rather than the zero glyph', () => {
    const { input, enter, clear, renderedPlaceValues } = renderHomeView();
    for (const text of ['0', '123', '12.5', '9'.repeat(129)]) {
      enter(text);
      clear();
      expect(input.value).toBe('');
      expect(renderedPlaceValues()).toEqual([]);
      expect(screen.queryByText(/^\d+ digits?$/)).toBeNull();
      expect(screen.queryByRole('button', { name: '📦 Export' })).toBeNull();
      expect(cardText('Base-20 Representation')).toBe('Base-20 RepresentationEnter a whole number to see it in base 20.');
    }
  });

  it('updates the input, count, numeral, base-20 card and filename together with the arrow keys', async () => {
    const { input, press, renderedPlaceValues } = renderHomeView();
    for (let i = 0; i < 20; i++) press('ArrowUp');
    expect(input.value).toBe('20');
    expect(screen.getByText('2 digits')).toBeTruthy();
    expect(renderedPlaceValues()).toEqual(['20', '0']);
    expect(screen.getByRole('img', { name: numeralName('20', 2) })).toBeTruthy();
    expect(spokenFormula()).toBe('1 × 20 to the power of 1 + 0 × 20 to the power of 0');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-20.svg');

    press('ArrowDown');
    expect(input.value).toBe('19');
    expect(screen.getByText('2 digits')).toBeTruthy();
    expect(renderedPlaceValues()).toEqual(['19']);
    expect(spokenFormula()).toBe('19 × 20 to the power of 0');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-19.svg');
  });

  it('keeps zero at zero and the largest value at 128 digits with the arrow keys', () => {
    const { input, enter, press, renderedPlaceValues } = renderHomeView();
    press('ArrowDown');
    expect(input.value).toBe('0');
    expect(renderedPlaceValues()).toEqual(['0']);

    const maxDigits = '9'.repeat(128);
    enter(maxDigits);
    press('ArrowUp');
    expect(input.value).toBe(maxDigits);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(renderedPlaceValues().reduce((sum, value) => sum + BigInt(value), 0n)).toBe(BigInt(maxDigits));
  });

  it('steps exactly beyond Number.MAX_SAFE_INTEGER', () => {
    const { input, enter, press, renderedPlaceValues } = renderHomeView();
    enter('9007199254740992');
    press('ArrowUp');
    expect(input.value).toBe('9007199254740993');
    expect(screen.getByRole('img', { name: numeralName('9007199254740993', 13) })).toBeTruthy();
    expect(renderedPlaceValues().reduce((sum, value) => sum + BigInt(value), 0n)).toBe(9007199254740993n);
  });

  it('leaves empty and invalid input unchanged with the arrow keys', () => {
    const { input, enter, press, renderedPlaceValues } = renderHomeView();
    for (const text of ['', '12.5']) {
      enter(text);
      press('ArrowUp');
      press('ArrowDown');
      expect(input.value).toBe(text);
      expect(renderedPlaceValues()).toEqual([]);
    }
  });

  it('keeps the zoom level through Zero, the quick steps, Random and the arrow keys', () => {
    const { enter, press, zero, step } = renderHomeView();
    enter('123');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const zoomed = zoomText();
    expect(zoomed).not.toBe('100%');
    press('ArrowUp');
    expect(zoomText()).toBe(zoomed);
    zero();
    expect(zoomText()).toBe(zoomed);
    step('+400');
    expect(zoomText()).toBe(zoomed);
    // A fixed random source: a 3-digit number, so the test stays quick
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint32Array)[0] = 2;
      return array;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Random number' }));
    expect(screen.getByLabelText<HTMLInputElement>('Decimal integer').value).toBe('322');
    expect(zoomText()).toBe(zoomed);
  });

  it('keeps the number through a switch to Date mode, where there are no number actions or count', () => {
    const { enter } = renderHomeView();
    enter('57');
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    for (const name of ['Random number', 'Copy number', 'Clear input', '+1', '+5', '+20', '+400', 'Zero']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText(/^\d+ digits?$/)).toBeNull();
    expect(screen.queryByText('Up and Down arrow keys add or subtract 1.')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Number (Decimal)' }));
    expect((screen.getByLabelText('Decimal integer') as HTMLInputElement).value).toBe('57');
    expect(screen.getByText('2 digits')).toBeTruthy();
  });
});

describe('HomeView quick steps and Random', () => {
  const numeralName = (number: string, digits: number) =>
    `Mayan numeral for ${number}: ${digits} stacked base-20 ${digits === 1 ? 'digit' : 'digits'}, highest place value at the top`;

  /** The name of the SVG file the Export menu downloads */
  async function exportedSvgName() {
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' }));
    fireEvent.click(screen.getByRole('button', { name: /^Export SVG image/ }));
    await waitFor(() => expect(names).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: '📦 Export' }));
    vi.mocked(HTMLAnchorElement.prototype.click).mockRestore();
    return names[0];
  }

  it('updates the input, count, numeral, base-20 card and filename together with each step', async () => {
    const { input, step, renderedPlaceValues } = renderHomeView();
    step('+20');
    expect(input.value).toBe('20');
    expect(screen.getByText('2 digits')).toBeTruthy();
    expect(renderedPlaceValues()).toEqual(['20', '0']);
    expect(screen.getByRole('img', { name: numeralName('20', 2) })).toBeTruthy();
    expect(spokenFormula()).toBe('1 × 20 to the power of 1 + 0 × 20 to the power of 0');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-20.svg');

    step('+400');
    step('+5');
    step('+1');
    expect(input.value).toBe('426');
    expect(renderedPlaceValues()).toEqual(['400', '20', '6']);
    expect(spokenFormula()).toBe('1 × 20 to the power of 2 + 1 × 20 to the power of 1 + 6 × 20 to the power of 0');
    expect(await exportedSvgName()).toBe('mayan-numeral-number-426.svg');
  });

  it('renders the largest value reached with a step, and goes no further', () => {
    const { input, enter, step, renderedPlaceValues } = renderHomeView();
    const max = BigInt('9'.repeat(128));
    enter((max - 400n).toString());
    step('+400');
    expect(input.value).toBe('9'.repeat(128));
    step('+1');
    expect(input.value).toBe('9'.repeat(128));
    expect(renderedPlaceValues()).toHaveLength(99);
    expect(renderedPlaceValues().reduce((sum, value) => sum + BigInt(value), 0n)).toBe(max);
  });

  it('leaves empty and invalid input unchanged with the steps', () => {
    const { input, enter, step, renderedPlaceValues } = renderHomeView();
    for (const text of ['', '12.5', '9'.repeat(129)]) {
      enter(text);
      step('+1');
      step('+400');
      expect(input.value).toBe(text);
      expect(renderedPlaceValues()).toEqual([]);
    }
  });

  it('renders and names a Random number like a typed one, from empty or invalid input too', async () => {
    const { input, enter, renderedPlaceValues } = renderHomeView();
    // A fixed random source, so the test always renders a 10-digit number (9 + 1, the longest);
    // the generator itself is tested in randomNumber.test.ts
    const draws = [9, 4, 7, 0, 9, 2, 5];
    for (const text of ['', '12.5']) {
      let i = 0;
      vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
        (array as Uint32Array)[0] = draws[i++ % draws.length];
        return array;
      });
      enter(text);
      fireEvent.click(screen.getByRole('button', { name: 'Random number' }));
      const generated = input.value;
      vi.mocked(crypto.getRandomValues).mockRestore();
      expect(generated).toMatch(/^[1-9]\d{9}$/);
      expect(renderedPlaceValues().reduce((sum, value) => sum + BigInt(value), 0n)).toBe(BigInt(generated));
      expect(screen.getByText(`${generated.length} ${generated.length === 1 ? 'digit' : 'digits'}`)).toBeTruthy();
      expect(screen.getByRole('status').textContent).toMatch(/^Random number generated, \d+ digits?\.$/);
      const name = await exportedSvgName();
      if (generated.length <= MAX_DIGITS_IN_FILENAME) expect(name).toBe(`mayan-numeral-number-${generated}.svg`);
      else expect(name).toBe(`mayan-numeral-number-${generated.slice(0, 10)}...${generated.slice(-10)}-${generated.length}-digits.svg`);
    }
  });
});

describe('HomeView tier guides', () => {
  // Switching a setting saves it, and later tests start from the defaults. Unmounting first:
  // it saves any colours still waiting, which are then cleared too
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const bandsSwitch = () => screen.getByRole('switch', { name: 'Show Place Tier Guides:' });
  const hairlinesSwitch = () => screen.getByRole('switch', { name: 'Show Dividing Hairlines:' });
  const annotationsSwitch = () => screen.getByRole('switch', { name: 'Show Tier Annotations:' });
  const gridSwitch = () => screen.getByRole('switch', { name: 'Show Grid:' });
  const viewer = () => screen.getByRole('group', { name: 'Numeral viewer' });
  const cardLayer = () => viewer().querySelector<HTMLElement>('[data-place-tier-guides]');
  const lineLayer = () => viewer().querySelector<HTMLElement>('[data-tier-hairlines]');
  const hairlines = () => [...viewer().querySelectorAll<HTMLElement>('[data-tier-hairline]')];
  const bands = () => [...viewer().querySelectorAll<HTMLElement>('[data-place-tier-band]')];

  it('offers the guides and the tier annotations in the settings panel, under Viewer guides, off by default, with none shown', () => {
    renderHomeView();
    const panel = screen.getByRole('group', { name: 'Stela Material & Glyph Settings' });
    const exported = within(panel).getByRole('group', { name: 'Exported appearance' });
    const guides = within(panel).getByRole('group', { name: 'Viewer guides' });
    expect(panel.tagName).toBe('FIELDSET');
    expect(screen.queryByRole('group', { name: 'SVG Display Settings' })).toBeNull();

    // The exported appearance keeps its controls; the guides are a group of their own. Changed in
    // UI-15 S5b CP4: the material selector chooses the colours, as the colour pickers did
    expect(exported.contains(gridSwitch())).toBe(true);
    expect(exported.contains(within(exported).getByRole('group', { name: 'Material' }))).toBe(true);
    expect(screen.queryByText('Background color:')).toBeNull();
    expect(screen.queryByText('Glyph color:')).toBeNull();
    expect(within(exported).getAllByRole('switch')).toEqual([gridSwitch()]);
    expect(within(guides).getAllByRole('switch')).toEqual([bandsSwitch(), hairlinesSwitch(), annotationsSwitch()]);

    // The hint says they are not exported; it describes the group. Changed deliberately in UI-15's
    // S7 follow-up: the note that the annotations are hidden when narrow moved to their switch's hint
    const hint = within(guides).getByText('Shown on screen only, not included in exports.', { exact: true });
    expect(guides.getAttribute('aria-describedby')).toBe(hint.id);

    // Off by default, and no longer in the viewer
    expect(bandsSwitch().getAttribute('aria-checked')).toBe('false');
    expect(hairlinesSwitch().getAttribute('aria-checked')).toBe('false');
    expect(annotationsSwitch().getAttribute('aria-checked')).toBe('false');
    expect(viewer().querySelector('[data-numeral-annotations], [data-tier-annotations]')).toBeNull();
    expect(card('Mayan Numeral Stack').querySelectorAll('[role="switch"]')).toHaveLength(0);
    expect(screen.queryByRole('switch', { name: /^Show Tier Guides/ })).toBeNull();
    expect(cardLayer()).toBeNull();
    expect(lineLayer()).toBeNull();
  });

  it('follows the grid in the panel’s focus order: grid, place tier guides, hairlines, then tier annotations', () => {
    renderHomeView();
    const order = [gridSwitch(), bandsSwitch(), hairlinesSwitch(), annotationsSwitch()];
    const inDocument = [...document.querySelectorAll<HTMLElement>('[role="switch"]')].filter((el) => order.includes(el));
    expect(inDocument).toEqual(order);
    order.forEach((toggle) => expect(toggle.tagName).toBe('BUTTON'));
  });

  it('shows the hairlines at once when switched on, over the SVG but never inside it', () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('8000'); // 1 × 20³: 4 tiers
    fireEvent.click(hairlinesSwitch());
    expect(hairlinesSwitch().getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('mayastack:showTierHairlines')).toBe('true');
    expect(localStorage.getItem('mayastack:showPlaceTierGuides')).toBeNull();

    expect(hairlines()).toHaveLength(3);
    expect(bands()).toHaveLength(0);
    expect(cardLayer()).toBeNull();
    expect(lineLayer()!.previousElementSibling).toBe(numeralSvg());
    expect(numeralSvg().contains(lineLayer())).toBe(false);
    expect(viewer().querySelectorAll('svg')).toHaveLength(1);

    fireEvent.click(hairlinesSwitch());
    expect(lineLayer()).toBeNull();
  });

  it('shows the place tier guides at once when switched on, over the SVG but never inside it', () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('8000');
    fireEvent.click(bandsSwitch());
    expect(bandsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('mayastack:showPlaceTierGuides')).toBe('true');
    expect(localStorage.getItem('mayastack:showTierHairlines')).toBeNull();

    expect(bands()).toHaveLength(4);
    expect(hairlines()).toHaveLength(0);
    expect(lineLayer()).toBeNull();
    // Behind the SVG. Changed deliberately in UI-13: the viewer's paper paints the background,
    // once, not the cards' layer; the SVG itself still has it for export
    expect(cardLayer()!.nextElementSibling).toBe(numeralSvg());
    expect(cardLayer()!.hasAttribute('data-numeral-underlay')).toBe(true);
    expect(cardLayer()!.style.backgroundColor).toBe('');
    expect(viewer().querySelector<HTMLElement>('[data-numeral-paper]')!.style.backgroundColor).toBe('rgba(250, 248, 245, 1)');
    expect(numeralSvg().querySelector('rect')!.getAttribute('fill')).toBe('rgba(250, 248, 245, 1)');
    expect(numeralSvg().contains(cardLayer())).toBe(false);
    expect(viewer().querySelectorAll('svg')).toHaveLength(1);

    fireEvent.click(bandsSwitch());
    expect(cardLayer()).toBeNull();
  });

  it('gives the place tier guides the viewer, so the hovered card follows its scrolling', () => {
    const { enter } = renderHomeView();
    enter('8000'); // 1 × 20³: 4 tiers, 350 × 320 units
    fireEvent.click(bandsSwitch());
    const image = screen.getByRole('img', { name: /^Mayan numeral for 8000/ });
    // The numeral image sits in the paper, in the centred group (UI-10, slice 2.1), in the stage
    // content (UI-13), not directly in the viewer
    expect(image.hasAttribute('data-numeral-image')).toBe(true);
    const paper = image.parentElement!;
    expect(paper.hasAttribute('data-numeral-paper')).toBe(true);
    const group = paper.parentElement!;
    expect(group.hasAttribute('data-numeral-group')).toBe(true);
    const content = group.parentElement!;
    expect(content.hasAttribute('data-numeral-stage-content')).toBe(true);
    expect(viewer().hasAttribute('data-numeral-stage')).toBe(true);
    expect(content.parentElement).toBe(viewer());

    // happy-dom lays nothing out: the wrapper is 350 × 320 px at (0, top)
    let top = 0;
    image.getBoundingClientRect = () => ({ left: 0, top, width: 350, height: 320, right: 350, bottom: top + 320, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    const hovered = () => bands().filter((band) => band.dataset.hovered !== undefined).map((band) => band.dataset.exponent);
    fireEvent.pointerMove(image, { clientX: 175, clientY: 40, pointerType: 'mouse' });
    expect(hovered()).toEqual(['3']);
    // The viewer scrolls one tier under the still pointer
    top = -80;
    fireEvent.scroll(viewer());
    expect(hovered()).toEqual(['2']);
  });

  it('keeps both guides and the exportable grid independent of one another', () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('8000');
    const gridPattern = () => numeralSvg().querySelector('pattern');
    const state = () => [bandsSwitch(), hairlinesSwitch(), gridSwitch()].map((t) => t.getAttribute('aria-checked'));

    fireEvent.click(bandsSwitch());
    expect(state()).toEqual(['true', 'false', 'false']);
    expect([bands().length, hairlines().length, gridPattern()]).toEqual([4, 0, null]);

    fireEvent.click(hairlinesSwitch());
    expect(state()).toEqual(['true', 'true', 'false']);
    expect([bands().length, hairlines().length, gridPattern()]).toEqual([4, 3, null]);

    fireEvent.click(gridSwitch());
    expect(state()).toEqual(['true', 'true', 'true']);
    expect(gridPattern()).not.toBeNull();
    // With the grid on too, the background stays the SVG's first child, as the screen-only rule
    // in src/index.css requires, and the grid's rectangle follows it, filled with its pattern
    const svgRects = () =>
      [...numeralSvg().children].filter((el) => el.localName === 'rect').map((rect) => rect.getAttribute('fill'));
    expect(numeralSvg().firstElementChild!.localName).toBe('rect');
    expect(svgRects()).toEqual(['rgba(250, 248, 245, 1)', 'url(#grid)']);

    fireEvent.click(bandsSwitch());
    expect(state()).toEqual(['false', 'true', 'true']);
    expect([bands().length, hairlines().length]).toEqual([0, 3]);
    expect(gridPattern()).not.toBeNull();

    expect(localStorage.getItem('mayastack:showGrid')).toBe('true');
    expect(localStorage.getItem('mayastack:showPlaceTierGuides')).toBe('false');
    expect(localStorage.getItem('mayastack:showTierHairlines')).toBe('true');
  });

  it('starts from saved preferences, shown on the initial numeral', () => {
    localStorage.setItem('mayastack:showPlaceTierGuides', 'true');
    localStorage.setItem('mayastack:showTierHairlines', 'true');
    const { enter } = renderHomeView();
    expect(bandsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(hairlinesSwitch().getAttribute('aria-checked')).toBe('true');
    // 0 has a single tier: one band, no hairline
    expect([bands().length, hairlines().length]).toEqual([1, 0]);
    enter('400');
    expect([bands().length, hairlines().length]).toEqual([3, 2]);
  });

  // The largest number renders 99 stacks, 99 cards and 98 hairlines: about 1.5 s alone, and up
  // to several times that while the whole suite runs in parallel
  it('exports the same SVG with both guides on or off', { timeout: 15_000 }, () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('9'.repeat(128));
    const off = exportedMarkup(numeralSvg());
    fireEvent.click(bandsSwitch());
    fireEvent.click(hairlinesSwitch());
    expect([bands().length, hairlines().length]).toEqual([99, 98]);
    expect(exportedMarkup(numeralSvg())).toBe(off);
    expect(off).not.toMatch(/tier-(guide|band|hairline)|underlay/);
  });

  // Changed in UI-15 S5c: an opaque custom background, applied with setMaterial, in place of a
  // translucent one, which can no longer be set (setBackgroundColor was removed). Each assertion is
  // kept: the paper alone is painted with it
  it('paints the chosen background once, on the viewer’s paper, with the guides on or off, and exports the SVG unchanged (UI-13)', () => {
    const background = { r: 20, g: 40, b: 90, a: 1 };
    let settings!: DisplaySettingsContextType;
    const { enter, numeralSvg } = renderHomeView((s) => (settings = s));
    act(() => settings.setMaterial({ background, glyph: settings.glyphColor }));
    enter('8000');
    const image = screen.getByRole('img', { name: /^Mayan numeral for 8000/ });
    const paper = image.parentElement!;
    const css = rgbaToCss(background);
    const painted = () =>
      [...viewer().querySelectorAll<HTMLElement>('*')].filter((el) => el.style.backgroundColor === css);

    for (const [bandsOn, hairlinesOn] of [[false, false], [true, false], [true, true], [false, true]]) {
      if ((bandsSwitch().getAttribute('aria-checked') === 'true') !== bandsOn) fireEvent.click(bandsSwitch());
      if ((hairlinesSwitch().getAttribute('aria-checked') === 'true') !== hairlinesOn) fireEvent.click(hairlinesSwitch());
      const what = `cards ${bandsOn}, hairlines ${hairlinesOn}`;
      expect(paper.hasAttribute('data-numeral-paper'), what).toBe(true);
      // The paper alone, in the viewer, has the background: not the cards' layer, the zoom wrapper or the scroller
      expect(painted(), what).toEqual([paper]);
      expect(image.style.backgroundColor, what).toBe('');
      // The SVG keeps its own background rectangle for export, outside the paper's markup
      expect(numeralSvg().firstElementChild!.getAttribute('fill'), what).toBe(css);
      expect(paper.contains(numeralSvg()), what).toBe(true);
    }

    // The export is the SVG's markup alone: the same with the guides on or off, without the paper
    const exported = exportedMarkup(numeralSvg());
    fireEvent.click(bandsSwitch());
    fireEvent.click(hairlinesSwitch());
    expect(exportedMarkup(numeralSvg())).toBe(exported);
    expect(exported).not.toMatch(/numeral-paper|ring-|shadow|padding/);
    expect(exported).toContain(`fill="${css}"`);
  });

  it('colours both guides from the viewer background, never from the glyph colour', () => {
    localStorage.setItem('mayastack:showPlaceTierGuides', 'true');
    localStorage.setItem('mayastack:showTierHairlines', 'true');
    const background = { r: 20, g: 40, b: 90, a: 1 };
    const expected = getGuideColors(background, VIEWER_BACKDROP.light);
    const colours = () => ({
      line: hairlines()[0].style.backgroundColor,
      card: bands()[0].style.backgroundColor,
    });

    // Changed in UI-15 S5c: the translucent glyph case (alpha 0.4, set with setGlyphColor) is
    // retired, as no colour can be set translucent any more; the opaque cases are kept
    for (const glyph of [{ r: 0, g: 0, b: 0, a: 1 }, { r: 230, g: 180, b: 40, a: 1 }]) {
      localStorage.setItem('mayastack:backgroundColor', JSON.stringify(background));
      localStorage.setItem('mayastack:glyphColor', JSON.stringify(glyph));
      let settings!: DisplaySettingsContextType;
      const { enter } = renderHomeView((s) => (settings = s));
      enter('400');
      expect(settings.glyphColor).toEqual(glyph);
      expect(colours()).toEqual({ line: rgbaToCss(expected.hairline), card: rgbaToCss(expected.card) });
      // Changed deliberately in UI-13: the paper paints the background, not the cards' layer
      expect(viewer().querySelector<HTMLElement>('[data-numeral-paper]')!.style.backgroundColor).toBe('rgba(20, 40, 90, 1)');
      expect(cardLayer()!.style.backgroundColor).toBe('');
      cleanup();
    }

    // A light background: dark inks
    localStorage.setItem('mayastack:backgroundColor', '{"r":255,"g":255,"b":255,"a":1}');
    localStorage.setItem('mayastack:glyphColor', '{"r":0,"g":0,"b":0,"a":1}');
    const { enter } = renderHomeView();
    enter('400');
    const light = getGuideColors({ r: 255, g: 255, b: 255, a: 1 }, VIEWER_BACKDROP.light);
    expect(colours()).toEqual({ line: rgbaToCss(light.hairline), card: rgbaToCss(light.card) });
  });

  it('places both guides on the tiers of the rendered SVG, in either mode', () => {
    const { enter, numeralSvg } = renderHomeView();
    fireEvent.click(bandsSwitch());
    fireEvent.click(hairlinesSwitch());

    /** The SVG's logical size, from its own viewBox, which equals its width and height */
    const svgSize = () => {
      const [, , width, height] = numeralSvg().getAttribute('viewBox')!.split(' ').map(Number);
      expect([width, height]).toEqual([Number(numeralSvg().getAttribute('width')), Number(numeralSvg().getAttribute('height'))]);
      return { width, height };
    };
    const round = (value: number) => Math.round(value * 1e6) / 1e6;
    /** A start and a length in percent, as a range in SVG units */
    const range = (start: string, length: string, size: number) => [
      round((parseFloat(start) / 100) * size),
      round(((parseFloat(start) + parseFloat(length)) / 100) * size),
    ];

    /** Each hairline in SVG units */
    const hairlinesInSvgUnits = () => {
      const { width, height } = svgSize();
      return hairlines().map((line) => ({
        group: Number(line.dataset.groupIndex),
        y: round((parseFloat(line.style.top) / 100) * height),
        // From the left edge to the right edge, given as their distances from the numeral's sides
        x: [round((parseFloat(line.style.left) / 100) * width), round((1 - parseFloat(line.style.right) / 100) * width)],
      }));
    };
    /** Each band in SVG units */
    const bandsInSvgUnits = () => {
      const { width, height } = svgSize();
      return bands().map((band) => ({
        group: Number(band.dataset.groupIndex),
        exponent: Number(band.dataset.exponent),
        y: range(band.style.top, band.style.height, height),
        // From the left edge to the right edge, given as their distances from the numeral's sides
        x: [round((parseFloat(band.style.left) / 100) * width), round((1 - parseFloat(band.style.right) / 100) * width)],
      }));
    };
    /** The exponents the SVG renders: one per digit stack */
    const renderedExponents = () =>
      [...numeralSvg().querySelectorAll('g[data-digit-exponent]')].map((g) => Number(g.getAttribute('data-digit-exponent'))).sort();

    // Number mode, 3 tiers in 240 units: boundaries 80 and 160 units down, across all 350 units
    enter('800'); // 2 × 20² + 0 × 20 + 0
    // The hairlines across the whole numeral, as the bands. Changed deliberately in UI-13, from
    // 3% of the group's width in from each side (10.5 of 350 units)
    expect(hairlinesInSvgUnits()).toEqual([
      { group: 0, y: 160, x: [0, 350] },
      { group: 0, y: 80, x: [0, 350] },
    ]);
    // One band per rendered tier, each its 80-unit cell less 2 units at each end. Changed
    // deliberately in UI-13: across the whole numeral, with no side inset
    expect(bandsInSvgUnits()).toEqual([
      { group: 0, exponent: 0, y: [162, 238], x: [0, 350] },
      { group: 0, exponent: 1, y: [82, 158], x: [0, 350] },
      { group: 0, exponent: 2, y: [2, 78], x: [0, 350] },
    ]);
    expect(bandsInSvgUnits().map(({ exponent }) => exponent).sort()).toEqual(renderedExponents());

    // Date mode, 25th: day 25 (2 tiers), month (1 tier), year (3 tiers: 400 to 7,999)
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 25th, \d{4}$/ })[0]);
    expect(numeralSvg().getAttribute('viewBox')).toBe('0 0 350 240');
    // The hairlines across each group's whole 100 units, as its bands, never over the spacing
    // between groups (changed deliberately in UI-13, from 3 units in at each side)
    expect(hairlinesInSvgUnits()).toEqual([
      { group: 0, y: 160, x: [0, 100] },
      { group: 2, y: 160, x: [250, 350] },
      { group: 2, y: 80, x: [250, 350] },
    ]);
    // Bands for each group's own tiers only: nothing above the day's 2 tiers or the month's 1,
    // each across its group's whole 100 units (UI-13), never over the spacing between groups
    expect(bandsInSvgUnits()).toEqual([
      { group: 0, exponent: 0, y: [162, 238], x: [0, 100] },
      { group: 0, exponent: 1, y: [82, 158], x: [0, 100] },
      { group: 1, exponent: 0, y: [162, 238], x: [125, 225] },
      { group: 2, exponent: 0, y: [162, 238], x: [250, 350] },
      { group: 2, exponent: 1, y: [82, 158], x: [250, 350] },
      { group: 2, exponent: 2, y: [2, 78], x: [250, 350] },
    ]);
    expect(bandsInSvgUnits().map(({ exponent }) => exponent).sort()).toEqual(renderedExponents());
  });
});

describe('HomeView tier annotations (UI-10)', () => {
  // Switching a setting saves it, and later tests start from the defaults
  afterEach(() => localStorage.clear());

  const annotationsSwitch = () => screen.getByRole('switch', { name: 'Show Tier Annotations:' });
  const bandsSwitch = () => screen.getByRole('switch', { name: 'Show Place Tier Guides:' });
  const hairlinesSwitch = () => screen.getByRole('switch', { name: 'Show Dividing Hairlines:' });
  const viewer = () => screen.getByRole('group', { name: 'Numeral viewer' });
  const gutter = (side: 'start' | 'end') => viewer().querySelector<HTMLElement>(`[data-numeral-annotations="${side}"]`);
  const gutters = () => viewer().querySelectorAll('[data-numeral-annotations]');
  /**
   * The labels of a gutter, bottom tier first (the order of the rows): a power reads as "20" and
   * its exponent, a digit as itself in brackets, e.g. "[7]" (UI-13)
   */
  const labels = (side: 'start' | 'end') =>
    [...(gutter(side)?.querySelectorAll<HTMLElement>('[data-tier-annotation]') ?? [])].map((el) => el.textContent);
  const chooseDate = () => {
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);
  };

  it('is off by default: no gutters and no annotation layers', () => {
    const { enter } = renderHomeView();
    expect(annotationsSwitch().getAttribute('aria-checked')).toBe('false');
    expect(gutters()).toHaveLength(0);
    enter('8000');
    expect(gutters()).toHaveLength(0);
    expect(viewer().querySelector('[data-tier-annotations]')).toBeNull();
  });

  it('is in the Viewer guides group, as the last of its three switches', () => {
    renderHomeView();
    const guides = within(screen.getByRole('group', { name: 'Stela Material & Glyph Settings' })).getByRole('group', {
      name: 'Viewer guides',
    });
    expect(guides.contains(annotationsSwitch())).toBe(true);
    expect(within(guides).getAllByRole('switch').at(-1)).toBe(annotationsSwitch());
  });

  it('shows powers at the start and digits at the end in Number mode, bottom tier first', () => {
    const { enter } = renderHomeView();
    enter('8000'); // 1 × 20³: digits 1, 0, 0, 0
    fireEvent.click(annotationsSwitch());
    expect(annotationsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(gutters()).toHaveLength(2);
    expect(gutter('start')!.querySelector('[data-tier-annotations="power"]')).not.toBeNull();
    expect(gutter('end')!.querySelector('[data-tier-annotations="digit"]')).not.toBeNull();
    expect(labels('start')).toEqual(['200', '201', '202', '203']);
    expect(labels('end')).toEqual(['[0]', '[0]', '[0]', '[1]']);
  });

  it('shows the digits of a number, zero digits as 0', () => {
    const { enter } = renderHomeView();
    enter('7219'); // 18 × 20² + 0 × 20 + 19
    expect(toBase20(7219n)).toEqual([18, 0, 19]);
    fireEvent.click(annotationsSwitch());
    expect(labels('end')).toEqual(['[19]', '[0]', '[18]']);
    expect(labels('start')).toEqual(['200', '201', '202']);
  });

  it('shows the zero glyph’s single tier for the initial 0', () => {
    renderHomeView();
    fireEvent.click(annotationsSwitch());
    expect(labels('start')).toEqual(['200']);
    expect(labels('end')).toEqual(['[0]']);
  });

  it('shows powers only in Date mode, keeping an empty end gutter', () => {
    renderHomeView();
    chooseDate();
    fireEvent.click(annotationsSwitch());
    expect(gutters()).toHaveLength(2);
    expect(gutter('start')!.querySelector('[data-tier-annotations="power"]')).not.toBeNull();
    expect(labels('start')[0]).toBe('200');
    expect(gutter('end')!.querySelector('[data-tier-annotation], [data-tier-annotations]')).toBeNull();
    expect(gutter('end')!.textContent).toBe('');
  });

  it('updates the end gutter when the mode changes, keeping the preference', () => {
    const { enter } = renderHomeView();
    enter('400');
    fireEvent.click(annotationsSwitch());
    expect(labels('end')).toEqual(['[0]', '[0]', '[1]']);

    chooseDate();
    expect(annotationsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(gutters()).toHaveLength(2);
    expect(gutter('end')!.querySelector('[data-tier-annotation]')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Number (Decimal)' }));
    expect(labels('end')).toEqual(['[0]', '[0]', '[1]']);
  });

  it('saves the preference without changing the other display settings', () => {
    renderHomeView();
    fireEvent.click(annotationsSwitch());
    expect(localStorage.getItem('mayastack:showTierAnnotations')).toBe('true');
    expect(localStorage.getItem('mayastack:showPlaceTierGuides')).toBeNull();
    expect(localStorage.getItem('mayastack:showTierHairlines')).toBeNull();
    expect(localStorage.getItem('mayastack:showGrid')).toBeNull();
    expect(bandsSwitch().getAttribute('aria-checked')).toBe('false');
    expect(hairlinesSwitch().getAttribute('aria-checked')).toBe('false');

    fireEvent.click(annotationsSwitch());
    expect(localStorage.getItem('mayastack:showTierAnnotations')).toBe('false');
    expect(gutters()).toHaveLength(0);
  });

  it('starts from a saved preference, shown on the initial numeral', () => {
    localStorage.setItem('mayastack:showTierAnnotations', 'true');
    const { enter } = renderHomeView();
    expect(annotationsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(labels('start')).toEqual(['200']);
    enter('400');
    expect(labels('start')).toEqual(['200', '201', '202']);
  });

  it('is independent of the place tier guides and the dividing hairlines', () => {
    const { enter } = renderHomeView();
    enter('8000');
    const guideLayers = () => viewer().querySelectorAll('[data-place-tier-guides], [data-tier-hairlines]').length;

    fireEvent.click(annotationsSwitch());
    expect(guideLayers()).toBe(0);

    fireEvent.click(bandsSwitch());
    fireEvent.click(hairlinesSwitch());
    expect(guideLayers()).toBe(2);
    expect(gutters()).toHaveLength(2);

    fireEvent.click(annotationsSwitch());
    expect(gutters()).toHaveLength(0);
    expect(guideLayers()).toBe(2);
    expect(bandsSwitch().getAttribute('aria-checked')).toBe('true');
    expect(hairlinesSwitch().getAttribute('aria-checked')).toBe('true');

    fireEvent.click(annotationsSwitch());
    fireEvent.click(bandsSwitch());
    fireEvent.click(hairlinesSwitch());
    expect(guideLayers()).toBe(0);
    expect(gutters()).toHaveLength(2);
  });

  it('keeps the annotations outside the SVG, and exports the same SVG with them on or off', () => {
    const { enter, numeralSvg } = renderHomeView();
    enter('8000');
    const off = exportedMarkup(numeralSvg());
    fireEvent.click(annotationsSwitch());

    const layers = viewer().querySelectorAll('[data-tier-annotations]');
    expect(layers).toHaveLength(2);
    // Not in the numeral image either: they sit beside the paper
    const image = screen.getByRole('img', { name: /^Mayan numeral for 8000/ });
    layers.forEach((layer) => {
      expect(numeralSvg().contains(layer)).toBe(false);
      expect(image.contains(layer)).toBe(false);
    });
    expect(viewer().querySelectorAll('svg')).toHaveLength(1);

    const on = exportedMarkup(numeralSvg());
    expect(on).toBe(off);
    expect(on).not.toMatch(/annotation/);
  });

  it('uses the compact labels at 25% in both modes, with the labels still shown, and the default ones from 50% (slice 4b)', () => {
    const { enter } = renderHomeView();
    enter('8000');
    fireEvent.click(annotationsSwitch());
    const compact = () =>
      [...viewer().querySelectorAll<HTMLElement>('[data-numeral-annotations-box]')].filter((box) =>
        box.className.split(' ').includes('[&_[data-tier-annotation]]:text-[10px]')
      ).length;
    const zoomOut = () => fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(compact()).toBe(0);
    for (let i = 0; i < 3; i++) zoomOut();
    expect(compact()).toBe(2);
    expect(labels('start')).toEqual(['200', '201', '202', '203']);
    expect(labels('end')).toEqual(['[0]', '[0]', '[0]', '[1]']);

    // Date mode: its viewer starts at 100% (the Number viewer is gone until a date is chosen), then the
    // same at 25%: powers at the start, the empty end gutter, both compact
    chooseDate();
    expect(compact()).toBe(0);
    for (let i = 0; i < 3; i++) zoomOut();
    expect(compact()).toBe(2);
    expect(labels('start').length).toBeGreaterThan(0);
    expect(gutter('end')!.querySelector('[data-tier-annotation]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(compact()).toBe(0);
  });

  it('leaves the zoom and the numeral image’s width as they are, and mirrors the numeral’s height in the gutters', () => {
    const { enter } = renderHomeView();
    enter('8000'); // 4 tiers: 350 × 320 units
    const image = screen.getByRole('img', { name: /^Mayan numeral for 8000/ });
    const zoomText = () => screen.getByRole('group', { name: 'Zoom controls' }).textContent;
    const boxHeight = (side: 'start' | 'end') =>
      gutter(side)!.querySelector<HTMLElement>('[data-numeral-annotations-box]')!.style.height;

    fireEvent.click(annotationsSwitch());
    expect([zoomText(), image.style.width]).toEqual(['−100%+Reset', '350px']);
    expect([boxHeight('start'), boxHeight('end')]).toEqual(['320px', '320px']);

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([zoomText(), image.style.width]).toEqual(['−125%+Reset', '437.5px']);
    expect([boxHeight('start'), boxHeight('end')]).toEqual(['400px', '400px']);

    fireEvent.click(annotationsSwitch());
    expect(image.style.width).toBe('437.5px');
  });
});

describe('HomeView annotation gutters on the paper’s colour (UI-13, slice 3b)', () => {
  /** Hands the settings, as components get them, to the test after every render */
  function SettingsProbe({ onSettings }: { onSettings: (settings: DisplaySettingsContextType) => void }) {
    onSettings(useDisplaySettings());
    return null;
  }

  /**
   * Stands in for the OS colour-scheme query (the default theme follows it), starting light, and
   * for every other media query as not matching (no reduced motion). Returns a function that
   * changes the scheme and tells the provider, as an OS change does.
   */
  function fakeSystemScheme() {
    const listeners = new Set<() => void>();
    const scheme = { dark: false };
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media: string) =>
        ({
          media,
          get matches() {
            return media.includes('prefers-color-scheme: dark') && scheme.dark;
          },
          addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
          removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
        }) as unknown as MediaQueryList
    );
    return (dark: boolean) => {
      scheme.dark = dark;
      act(() => listeners.forEach((listener) => listener()));
    };
  }

  /** HomeView with the tier annotations on, a five-tier number shown, and the settings at hand */
  function renderAnnotated() {
    localStorage.setItem('mayastack:showTierAnnotations', 'true');
    let settings!: DisplaySettingsContextType;
    render(
      <DisplaySettingsProvider>
        <HomeView />
        <SettingsProbe onSettings={(s) => (settings = s)} />
      </DisplaySettingsProvider>
    );
    fireEvent.change(screen.getByLabelText('Decimal integer'), { target: { value: '3047620' } });
    const viewer = () => screen.getByRole('group', { name: 'Numeral viewer' });
    const gutters = () => [...viewer().querySelectorAll<HTMLElement>('[data-numeral-annotations]')];
    const paper = () => viewer().querySelector<HTMLElement>('[data-numeral-paper]')!;
    return { settings: () => settings, viewer, gutters, paper };
  }

  /** The opaque colour the viewer shows for a background, over the theme's canvas, as CSS */
  const shown = (background: { r: number; g: number; b: number; a: number }, theme: 'light' | 'dark') =>
    rgbaToCss({ ...getGuideColors(background, VIEWER_BACKDROP[theme]).background, a: 1 });

  // Unmounting first: it saves any colours still waiting, which are then cleared too
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  /** Saves a paper colour as a complete, opaque pair, with a black glyph colour */
  const saveOpaquePair = (paper: { r: number; g: number; b: number }) => {
    localStorage.setItem('mayastack:backgroundColor', JSON.stringify({ ...paper, a: 1 }));
    localStorage.setItem('mayastack:glyphColor', '{"r":0,"g":0,"b":0,"a":1}');
  };

  it('gives both gutters the default Limestone paper’s colour, as the paper has it', () => {
    fakeSystemScheme();
    const v = renderAnnotated();
    expect(v.gutters()).toHaveLength(2);
    expect(v.paper().style.backgroundColor).toBe('rgba(250, 248, 245, 1)');
    for (const gutter of v.gutters()) {
      expect(gutter.style.backgroundColor).toBe('rgba(250, 248, 245, 1)');
      // Its place, layer and fallback colour as they were
      expect(gutter.className.split(' ')).toEqual(expect.arrayContaining(['sticky', 'z-10', 'w-12', 'bg-canvas']));
    }
  });

  it('gives both gutters a custom opaque paper colour exactly as the paper has it', () => {
    fakeSystemScheme();
    saveOpaquePair({ r: 20, g: 40, b: 90 });
    const v = renderAnnotated();
    expect(v.paper().style.backgroundColor).toBe('rgba(20, 40, 90, 1)');
    expect(v.gutters().map((g) => g.style.backgroundColor)).toEqual(['rgba(20, 40, 90, 1)', 'rgba(20, 40, 90, 1)']);
  });

  // Retired in UI-15 S5c: "gives both gutters a translucent paper’s colour as shown over the
  // canvas, opaque, not the colour as set": no colour can be set translucent any more
  // (setBackgroundColor was removed). Compositing a translucent colour over the canvas stays
  // covered by getGuideColors' own tests (src/utils/guideColors.test.ts)

  // Changed in UI-15 S5c: the translucent paper and its theme-dependent result are retired, as
  // above; the paper colour now changes with setMaterial, and an opaque colour is still checked to
  // be the same in both themes
  it('updates both gutters when the paper colour changes, the same in either theme', () => {
    const setDark = fakeSystemScheme();
    const v = renderAnnotated();
    const colours = () => v.gutters().map((g) => g.style.backgroundColor);
    expect(colours()).toEqual(['rgba(250, 248, 245, 1)', 'rgba(250, 248, 245, 1)']);

    act(() => v.settings().setMaterial({ background: { r: 5, g: 6, b: 7 }, glyph: v.settings().glyphColor }));
    expect(colours()).toEqual(['rgba(5, 6, 7, 1)', 'rgba(5, 6, 7, 1)']);
    setDark(true);
    expect(v.settings().resolvedTheme).toBe('dark');
    expect(colours()).toEqual(['rgba(5, 6, 7, 1)', 'rgba(5, 6, 7, 1)']);
    setDark(false);
    expect(colours()).toEqual(['rgba(5, 6, 7, 1)', 'rgba(5, 6, 7, 1)']);
  });

  // Changed in UI-15 S5c: an opaque custom paper, applied with setMaterial, in place of a
  // translucent one. Its last check, that the export does not contain the gutters' composited
  // colour, applied to a translucent paper only: an opaque paper's gutters have the background's
  // own colour, which the SVG's background rectangle rightly has
  it('keeps the gutters’ colour through zooming, and leaves the export unchanged', () => {
    fakeSystemScheme();
    const background = { r: 20, g: 40, b: 90, a: 1 };
    const v = renderAnnotated();
    act(() => v.settings().setMaterial({ background, glyph: v.settings().glyphColor }));
    const svg = () => v.viewer().querySelector<SVGSVGElement>('svg.mep-svg')!;
    expect(svg().firstElementChild!.getAttribute('fill')).toBe(rgbaToCss(background));
    const exported = exportedMarkup(svg());
    const expected = shown(background, 'light');
    for (const button of ['Zoom in', 'Zoom out', 'Zoom out', 'Zoom out', 'Zoom out'] as const) {
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(v.gutters().map((g) => g.style.backgroundColor), button).toEqual([expected, expected]);
      // No zooming class, background or otherwise, on the gutters
      for (const gutter of v.gutters()) expect(gutter.className, button).not.toContain('[zooming');
    }
    // The SVG, the source of the exports, is unchanged by zooming, and has no annotation gutter
    expect(exportedMarkup(svg())).toBe(exported);
    expect(exported).not.toMatch(/annotation/);
  });

  /** The inks each gutter carries for its labels, power and digit */
  const inks = (gutter: HTMLElement) => [
    gutter.style.getPropertyValue('--annotation-power-ink'),
    gutter.style.getPropertyValue('--annotation-digit-ink'),
  ];
  const css = (c: { r: number; g: number; b: number }) => rgbaToCss({ ...c, a: 1 });

  it('gives the labels the dark inks on a saved white paper in the dark theme, not the dark theme’s light tokens', () => {
    const setDark = fakeSystemScheme();
    saveOpaquePair({ r: 255, g: 255, b: 255 });
    const v = renderAnnotated();
    setDark(true);
    expect(v.settings().resolvedTheme).toBe('dark');
    // White paper: the light theme's fg-subtle and accent-fg, which reach 6.02:1 and 6.44:1 on it
    const dark = [css(ANNOTATION_LABEL_INKS.dark.power), css(ANNOTATION_LABEL_INKS.dark.digit)];
    expect(dark).toEqual(['rgba(107, 98, 80, 1)', 'rgba(115, 92, 0, 1)']);
    expect(v.gutters()).toHaveLength(2);
    for (const gutter of v.gutters()) {
      expect(gutter.style.backgroundColor).toBe('rgba(255, 255, 255, 1)');
      expect(inks(gutter)).toEqual(dark);
    }
    // The same in the light theme: the paper decides, not the theme
    setDark(false);
    for (const gutter of v.gutters()) expect(inks(gutter)).toEqual(dark);
  });

  it('follows the paper as shown: light inks on a dark paper, adjusted inks on a paper where the tokens fall short', () => {
    fakeSystemScheme();
    const v = renderAnnotated();
    const expected = (paper: { r: number; g: number; b: number; a: number }) => {
      const { power, digit } = getAnnotationLabelColors(getGuideColors(paper, VIEWER_BACKDROP.light).background);
      return [css(power), css(digit)];
    };
    // Changed in UI-15 S5c: each paper applied with setMaterial (setBackgroundColor was removed),
    // the glyph colour kept; the translucent paper's case at the end is retired, as no colour can be
    // set translucent any more
    const setPaper = (background: { r: number; g: number; b: number }) =>
      act(() => v.settings().setMaterial({ background, glyph: v.settings().glyphColor }));
    // Dark Stela: the dark theme's tokens, kept
    setPaper({ r: 0x1d, g: 0x20, b: 0x26 });
    for (const gutter of v.gutters()) {
      expect(inks(gutter)).toEqual([css(ANNOTATION_LABEL_INKS.light.power), css(ANNOTATION_LABEL_INKS.light.digit)]);
    }
    // Weathered Limestone: darker than the light theme's tokens, to reach 4.5:1
    const weathered = { r: 0xc7, g: 0xbc, b: 0x9f, a: 1 };
    setPaper(weathered);
    expect(expected(weathered)).toEqual(['rgba(82, 76, 62, 1)', 'rgba(93, 74, 0, 1)']);
    for (const gutter of v.gutters()) expect(inks(gutter)).toEqual(expected(weathered));
  });

  it('keeps the inks out of the SVG, so the export is the same with the annotations on or off', () => {
    fakeSystemScheme();
    saveOpaquePair({ r: 0xc7, g: 0xbc, b: 0x9f });
    const v = renderAnnotated();
    const svg = () => v.viewer().querySelector<SVGSVGElement>('svg.mep-svg')!;
    // Weathered Limestone's paper, whose adjusted inks the export must not contain
    expect(v.paper().style.backgroundColor).toBe('rgba(199, 188, 159, 1)');
    const on = exportedMarkup(svg());
    expect(v.gutters().every((g) => inks(g).every((ink) => ink !== ''))).toBe(true);
    expect(on).not.toMatch(/annotation|rgba\(82, 76, 62|rgba\(93, 74, 0/);
    act(() => v.settings().setShowTierAnnotations(false));
    expect(v.gutters()).toHaveLength(0);
    expect(exportedMarkup(svg())).toBe(on);
  });

  it('shows no gutters, and nothing breaks, without annotations, and in Date mode keeps both coloured', () => {
    fakeSystemScheme();
    saveOpaquePair({ r: 20, g: 40, b: 90 });
    const v = renderAnnotated();
    act(() => v.settings().setShowTierAnnotations(false));
    expect(v.gutters()).toHaveLength(0);
    act(() => v.settings().setShowTierAnnotations(true));
    expect(v.gutters().map((g) => g.style.backgroundColor)).toEqual(['rgba(20, 40, 90, 1)', 'rgba(20, 40, 90, 1)']);
    // Date mode: the end gutter is empty, but laid out and coloured like the other
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ })[0]);
    expect(v.gutters().map((g) => g.style.backgroundColor)).toEqual(['rgba(20, 40, 90, 1)', 'rgba(20, 40, 90, 1)']);
  });
});

describe('HomeView: the Custom Material dialog’s preview (UI-15 S5b, CP3)', () => {
  afterEach(() => localStorage.clear());

  const openCustom = () => fireEvent.click(screen.getByRole('button', { name: /^Custom/ }));
  const closeCustom = () => fireEvent.click(within(document.querySelector('dialog')!).getByRole('button', { name: 'Cancel' }));
  const previewImage = () => within(document.querySelector('dialog')!).getByRole('img', { name: 'Numeral in the draft colours' });
  const previewSvg = () => previewImage().querySelector<SVGSVGElement>('svg.mep-svg')!;
  const digits = (svg: SVGSVGElement) =>
    [...svg.querySelectorAll('g[data-digit-index]')].map((g) => Number(g.getAttribute('data-digit-value')));
  /** The preview's numeral, size and caption, which never depend on the input or the mode */
  const preview = () => ({
    digits: digits(previewSvg()),
    viewBox: previewSvg().getAttribute('viewBox'),
    // Changed deliberately in the UI-15 S5b CP3c refinements (2026-11-30): the responsive width is a
    // Tailwind class, min(350px, 100%, 43.75svh), no longer an inline 350px style
    width: previewImage().className.split(' ').find((name) => name.startsWith('w-[')),
    captioned: previewImage().closest('[data-material-preview-band]')!.textContent!.includes('Sample numeral'),
  });
  const SAMPLE = { digits: [19, 0, 7], viewBox: '0 0 350 240', width: 'w-[min(350px,100%,43.75svh)]', captioned: true };

  it('always previews the captioned sample, whatever the input or the mode', () => {
    const { enter } = renderHomeView();
    // 0 (the start), a larger number, empty and invalid input
    for (const text of [null, '8000400019', '', '12.5']) {
      if (text !== null) enter(text);
      openCustom();
      expect(preview(), String(text)).toEqual(SAMPLE);
      closeCustom();
    }
    // Date mode, without and with a date
    fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
    openCustom();
    expect(preview()).toEqual(SAMPLE);
    closeCustom();
    fireEvent.click(screen.getByLabelText('Date input'));
    fireEvent.click(screen.getAllByRole('gridcell', { name: /^Choose .* 25th, \d{4}$/ })[0]);
    openCustom();
    expect(preview()).toEqual(SAMPLE);
  });

  it('adds a second renderer only while open, leaving the viewer and its export unchanged', () => {
    localStorage.setItem('mayastack:showGrid', 'true');
    const { enter, numeralSvg } = renderHomeView();
    enter('8000400019');
    const viewer = card('Mayan Numeral Stack');
    const viewerSvg = numeralSvg();
    const viewerHtml = viewer.innerHTML;
    const exported = exportedMarkup(viewerSvg);
    expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(1);

    openCustom();
    expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(2);
    expect(numeralSvg()).toBe(viewerSvg);
    expect(viewer.innerHTML).toBe(viewerHtml);
    expect(exportedMarkup(viewerSvg)).toBe(exported);
    // The viewer keeps its grid and its pattern ID, the only one on the page
    expect(document.querySelectorAll('#grid')).toHaveLength(1);
    expect(viewerSvg.querySelector('#grid')).not.toBeNull();
    expect(preview()).toEqual(SAMPLE);

    closeCustom();
    expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(1);
    expect(numeralSvg()).toBe(viewerSvg);
    expect(viewer.innerHTML).toBe(viewerHtml);
    expect(exportedMarkup(viewerSvg)).toBe(exported);
  });
});
