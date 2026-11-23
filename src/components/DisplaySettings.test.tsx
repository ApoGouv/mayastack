// @vitest-environment happy-dom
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

    const backgroundTrigger = within(panel()).getByRole('button', { name: 'Background color:' });
    backgroundTrigger.focus();
    fireEvent.click(dismissButton()!);
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(backgroundTrigger);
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
