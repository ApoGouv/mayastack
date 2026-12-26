// @vitest-environment happy-dom
import { createRef, type ComponentProps } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DisplaySettingsProvider } from '@/context/DisplaySettingsContext';
import type { RgbaColor } from '@/types/colors';
import { toBase20 } from '@utils/base20';
import MayanRenderer from './MayanRenderer';

// The keys and colours are written out here rather than imported, so a changed key fails these tests
const SHOW_GRID_KEY = 'mayastack:showGrid';
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';

// The colours saved as the display settings' pair: opaque, matching no preset
const CONTEXT_BACKGROUND = '{"r":10,"g":20,"b":30,"a":1}';
const CONTEXT_GLYPH = '{"r":240,"g":230,"b":220,"a":1}';
const CONTEXT_BACKGROUND_CSS = 'rgba(10, 20, 30, 1)';
const CONTEXT_GLYPH_CSS = 'rgba(240, 230, 220, 1)';

// The overrides, unlike either saved colour
const BACKGROUND_OVERRIDE: RgbaColor = { r: 1, g: 2, b: 3, a: 1 };
const GLYPH_OVERRIDE: RgbaColor = { r: 251, g: 252, b: 253, a: 1 };
const BACKGROUND_OVERRIDE_CSS = 'rgba(1, 2, 3, 1)';
const GLYPH_OVERRIDE_CSS = 'rgba(251, 252, 253, 1)';

const DIGIT_GROUPS = [toBase20(8000400019n)];
const LAYOUT = { heightPerGlyphStack: 80, widthPerGroup: 350, spacing: 25 };

type RendererProps = Partial<
  Pick<ComponentProps<typeof MayanRenderer>, 'backgroundColor' | 'glyphColor' | 'showGrid' | 'exportRef'>
>;

/** Saves the display settings' colours and Show Grid, so the provider starts with them */
function saveSettings({ showGrid }: { showGrid: boolean }) {
  localStorage.setItem(BACKGROUND_COLOR_KEY, CONTEXT_BACKGROUND);
  localStorage.setItem(GLYPH_COLOR_KEY, CONTEXT_GLYPH);
  localStorage.setItem(SHOW_GRID_KEY, String(showGrid));
}

function renderRenderer(props: RendererProps = {}) {
  const { container } = render(
    <DisplaySettingsProvider>
      <MayanRenderer digitGroups={DIGIT_GROUPS} {...LAYOUT} scale={1} {...props} />
    </DisplaySettingsProvider>
  );
  const svg = container.querySelector<SVGSVGElement>('svg.mep-svg')!;
  return {
    svg,
    /** The background rectangle's fill, the SVG's first element */
    background: () => svg.firstElementChild!.getAttribute('fill'),
    /** The glyphs' colour, inherited from the SVG's `color` */
    glyph: () => svg.style.getPropertyValue('color'),
    grid: () => svg.querySelector('pattern#grid'),
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('MayanRenderer display overrides (UI-15 S5a)', () => {
  it('uses the display settings’ colours and Show Grid without overrides', () => {
    saveSettings({ showGrid: true });
    const r = renderRenderer();

    expect(r.background()).toBe(CONTEXT_BACKGROUND_CSS);
    expect(r.glyph()).toBe(CONTEXT_GLYPH_CSS);
    expect(r.grid()).not.toBeNull();
  });

  it('adds no markup when the overrides are absent or undefined', () => {
    saveSettings({ showGrid: true });
    const absent = renderRenderer().svg.outerHTML;
    cleanup();
    const undefinedProps = renderRenderer({ backgroundColor: undefined, glyphColor: undefined, showGrid: undefined }).svg
      .outerHTML;

    expect(undefinedProps).toBe(absent);
  });

  it('gives the same markup for overrides equal to the display settings as for none', () => {
    saveSettings({ showGrid: true });
    const absent = renderRenderer().svg.outerHTML;
    cleanup();
    const equal = renderRenderer({
      backgroundColor: { r: 10, g: 20, b: 30, a: 1 },
      glyphColor: { r: 240, g: 230, b: 220, a: 1 },
      showGrid: true,
    }).svg.outerHTML;

    expect(equal).toBe(absent);
  });

  it('overrides the background alone, the glyphs keeping the display settings’ colour', () => {
    saveSettings({ showGrid: false });
    const r = renderRenderer({ backgroundColor: BACKGROUND_OVERRIDE });

    expect(r.background()).toBe(BACKGROUND_OVERRIDE_CSS);
    expect(r.glyph()).toBe(CONTEXT_GLYPH_CSS);
  });

  it('overrides the glyphs alone, the background keeping the display settings’ colour', () => {
    saveSettings({ showGrid: false });
    const r = renderRenderer({ glyphColor: GLYPH_OVERRIDE });

    expect(r.background()).toBe(CONTEXT_BACKGROUND_CSS);
    expect(r.glyph()).toBe(GLYPH_OVERRIDE_CSS);
  });

  it('overrides both colours', () => {
    saveSettings({ showGrid: false });
    const r = renderRenderer({ backgroundColor: BACKGROUND_OVERRIDE, glyphColor: GLYPH_OVERRIDE });

    expect(r.background()).toBe(BACKGROUND_OVERRIDE_CSS);
    expect(r.glyph()).toBe(GLYPH_OVERRIDE_CSS);
  });

  it('leaves out the grid with showGrid false while Show Grid is on, its pattern ID with it', () => {
    saveSettings({ showGrid: true });
    const r = renderRenderer({ showGrid: false });

    expect(r.grid()).toBeNull();
    expect(r.svg.querySelector('[id]')).toBeNull();
    expect(r.svg.querySelector('[fill^="url("]')).toBeNull();
  });

  it('draws the grid with showGrid true while Show Grid is off', () => {
    saveSettings({ showGrid: false });
    const r = renderRenderer({ showGrid: true });

    expect(r.grid()).not.toBeNull();
    expect(r.svg.querySelector('rect[fill="url(#grid)"]')).not.toBeNull();
  });

  it('follows Show Grid when showGrid is undefined', () => {
    saveSettings({ showGrid: false });
    expect(renderRenderer({ showGrid: undefined }).grid()).toBeNull();
    cleanup();

    saveSettings({ showGrid: true });
    expect(renderRenderer({ showGrid: undefined }).grid()).not.toBeNull();
  });

  it('keeps the geometry whatever the overrides', () => {
    saveSettings({ showGrid: true });
    const plain = renderRenderer().svg;
    const geometry = (svg: SVGSVGElement) => ({
      width: svg.getAttribute('width'),
      height: svg.getAttribute('height'),
      viewBox: svg.getAttribute('viewBox'),
      glyphs: svg.querySelectorAll('g[data-digit-index]').length,
    });
    const expected = geometry(plain);
    cleanup();

    const overridden = renderRenderer({ backgroundColor: BACKGROUND_OVERRIDE, glyphColor: GLYPH_OVERRIDE, showGrid: false }).svg;
    expect(geometry(overridden)).toEqual(expected);
    expect(expected).toEqual({ width: '350', height: '640', viewBox: '0 0 350 640', glyphs: 8 });
  });

  it('attaches the export ref to its SVG, with or without overrides', () => {
    saveSettings({ showGrid: false });
    const plainRef = createRef<SVGSVGElement>();
    const plain = renderRenderer({ exportRef: plainRef }).svg;
    expect(plainRef.current).toBe(plain);
    cleanup();

    const overriddenRef = createRef<SVGSVGElement>();
    const overridden = renderRenderer({
      exportRef: overriddenRef,
      backgroundColor: BACKGROUND_OVERRIDE,
      glyphColor: GLYPH_OVERRIDE,
      showGrid: true,
    }).svg;
    expect(overriddenRef.current).toBe(overridden);
  });
});
