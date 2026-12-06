// @vitest-environment happy-dom
import { useEffect, useMemo, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { isInaccessible } from '@testing-library/dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DisplaySettingsProvider } from '@/context/DisplaySettingsContext';
import { DisplaySettingsContext } from '@/context/display-settings-context-value';
import type { DisplaySettingsContextType } from '@/context/DisplaySettingsContextTypes';
import { useDisplaySettings } from '@/hooks/useDisplaySettings';
import { nearestValidColor } from '@utils/contrastRegions';
import { formatContrastRatio, formatHexColor, materialContrast } from '@utils/materials';
import DisplaySettings from './DisplaySettings';
import { MaterialPreview } from './CustomMaterialDialog';

// The real adjustment, wrapped so a test can make one call fail
vi.mock('@utils/contrastRegions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/contrastRegions')>();
  return { ...actual, nearestValidColor: vi.fn(actual.nearestValidColor) };
});
const adjuster = vi.mocked(nearestValidColor);
let actualNearestValidColor: typeof nearestValidColor;
beforeAll(async () => {
  actualNearestValidColor = (await vi.importActual<typeof import('@utils/contrastRegions')>('@utils/contrastRegions'))
    .nearestValidColor;
});

/*
 * The Custom Material dialog's shell and draft lifecycle (UI-15 S5b, CP1), in the settings panel.
 *
 * happy-dom implements showModal() and close() (with the close event) only: it has no top layer,
 * no inert page, no Escape handling and no focus movement of its own. Escape is simulated as the
 * browser performs it (a cancelable `cancel` event, then close() unless it is prevented). Native
 * modality, initial focus, focus containment, Escape itself and the bottom-sheet layout are left
 * to the browser tests (CP5).
 */

// Written out rather than imported, so a changed key or preset colour fails these tests
const BACKGROUND_COLOR_KEY = 'mayastack:backgroundColor';
const GLYPH_COLOR_KEY = 'mayastack:glyphColor';
const DARK_STELA = { background: '{"r":29,"g":32,"b":38,"a":1}', glyph: '{"r":242,"g":202,"b":80,"a":1}' };
const TOGGLE_LABEL = 'Adjust to meet contrast';

/** Storage spies, restored one by one: vi.restoreAllMocks() does not restore happy-dom's storage */
const storageSpies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  storageSpies.splice(0).forEach((spy) => spy.mockRestore());
  localStorage.clear();
});

/** The settings, handed over after every render, for changes made from outside the dialog */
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

const panel = () => screen.getByRole('group', { name: 'Stela Material & Glyph Settings' });
const customButton = () => screen.getByRole('button', { name: /^Custom/ });
const dialog = () => document.querySelector('dialog')!;
const openDialog = () => fireEvent.click(customButton());
const toggle = () => within(dialog()).getByRole('switch', { name: TOGGLE_LABEL });
const queryToggle = () => screen.queryByRole('switch', { name: TOGGLE_LABEL });
const field = (legend: 'Background colour' | 'Glyph colour') => within(dialog()).getByRole('group', { name: legend });
const hex = (legend: 'Background colour' | 'Glyph colour') =>
  within(field(legend)).getByRole('textbox', { name: 'Hex' }) as HTMLInputElement;
const hexValues = () => [hex('Background colour').value, hex('Glyph colour').value];
const type = (legend: 'Background colour' | 'Glyph colour', text: string) =>
  fireEvent.change(hex(legend), { target: { value: text } });
const button = (name: 'Reset' | 'Cancel' | 'Apply') => within(dialog()).getByRole('button', { name });

const contrastLine = () => dialog().querySelector<HTMLElement>('[data-contrast-line]')!;
/** Why Apply waits, other than contrast, as shown beside it, or null */
const blockedReason = () => dialog().querySelector('[data-apply-blocked]')?.textContent ?? null;
const applyDisabled = () => (button('Apply') as HTMLButtonElement).disabled;
const statusLine = (legend: 'Background colour' | 'Glyph colour') => field(legend).querySelector('[data-status-line]')!;
/**
 * The live region announcing the pair's pass or fail changes, by its marker: the fields have their
 * own, and so does Random colours, which is outside the editor since the CP3c refinements
 */
const contrastAnnouncement = () => dialog().querySelector<HTMLElement>('[data-contrast-announcement]')!;
/** Random colours' own live region (CP3c), by its marker */
const randomAnnouncement = () => dialog().querySelector<HTMLElement>('[data-random-announcement]')!;

/** Escape as the browser handles it in a modal dialog: `cancel`, then close unless prevented */
const pressEscape = () =>
  act(() => {
    if (dialog().dispatchEvent(new Event('cancel', { cancelable: true }))) dialog().close();
  });

describe('Custom Material dialog (UI-15 S5b, CP1)', () => {
  it('is rendered closed, outside the settings panel, with no editor', () => {
    renderPanel();
    expect(dialog()).not.toBeNull();
    expect(dialog().open).toBe(false);
    expect(panel().contains(dialog())).toBe(false);
    expect(dialog().parentElement).toBe(document.body);
    expect(queryToggle()).toBeNull();
    expect(dialog().querySelector('fieldset')).toBeNull();
  });

  it('opens modally from the Custom button, named and described, with the editor on the applied pair', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    savePair(DARK_STELA.background, DARK_STELA.glyph);
    renderPanel();
    expect(showModal).not.toHaveBeenCalled();

    openDialog();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog().open).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Custom material' })).toBe(dialog());
    // With the editor, described by its own description, in the dialog's header
    const description = document.getElementById(dialog().getAttribute('aria-describedby')!)!;
    expect(description.textContent).toBe('Nothing changes until you apply the material.');
    expect(dialog().contains(description)).toBe(true);
    const heading = document.getElementById(dialog().getAttribute('aria-labelledby')!)!;
    expect(heading.tagName).toBe('H2');
    // The draft starts from the applied material, with adjustment off
    expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    // Reset, Cancel and Apply (Apply added deliberately in CP2), in that order
    expect(within(dialog()).getAllByRole('button').map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Reset', 'Cancel', 'Apply'])
    );
    const actions = within(dialog()).getAllByRole('button').filter((b) => ['Reset', 'Cancel', 'Apply'].includes(b.textContent!));
    expect(actions.map((b) => b.textContent)).toEqual(['Reset', 'Cancel', 'Apply']);
    // Not a form: Enter or a button can never submit and close it
    expect(dialog().querySelector('form')).toBeNull();
  });

  it('Cancel closes it, discards the draft, saves nothing and returns focus to the Custom button', () => {
    savePair(DARK_STELA.background, DARK_STELA.glyph);
    renderPanel();
    const applied = { background: settings.backgroundColor, glyph: settings.glyphColor };
    const writes = watchWrites();

    // Opened by a click that does not focus the button (as in Safari)
    expect(document.activeElement).toBe(document.body);
    openDialog();
    type('Glyph colour', '#FFFFFF');
    fireEvent.click(toggle());
    expect(hexValues()).toEqual(['#1D2026', '#FFFFFF']);

    fireEvent.click(button('Cancel'));
    expect(dialog().open).toBe(false);
    expect(queryToggle()).toBeNull();
    expect(document.activeElement).toBe(customButton());
    expect({ background: settings.backgroundColor, glyph: settings.glyphColor }).toEqual(applied);
    expect(writes).toEqual([]);

    // A new session: the applied pair again, adjustment off again
    openDialog();
    expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('Escape closes it like Cancel: draft discarded, nothing saved, focus on the Custom button', () => {
    savePair(DARK_STELA.background, DARK_STELA.glyph);
    renderPanel();
    const writes = watchWrites();
    openDialog();
    type('Background colour', '#000000');
    expect(hexValues()).toEqual(['#000000', '#F2CA50']);

    pressEscape();
    expect(dialog().open).toBe(false);
    expect(queryToggle()).toBeNull();
    expect(document.activeElement).toBe(customButton());
    expect(writes).toEqual([]);
    expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });

    openDialog();
    expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
  });

  it('discards a proposal still waiting for its frame when it closes, without committing it', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => frames.push(callback)));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    try {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      const writes = watchWrites();
      openDialog();
      fireEvent.click(toggle());
      // Too close to the background: in adjust mode it waits for its frame
      type('Glyph colour', '#1D2027');
      expect(frames).toHaveLength(1);

      fireEvent.click(button('Cancel'));
      act(() => frames.forEach((callback) => callback(0)));
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
      openDialog();
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('starts each session from the material applied when it opens', () => {
    savePair(DARK_STELA.background, DARK_STELA.glyph);
    renderPanel();
    openDialog();
    expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    fireEvent.click(button('Cancel'));

    // Another material applied while it is closed (a preset)
    fireEvent.click(screen.getByRole('radio', { name: 'Obsidian Basalt' }));
    openDialog();
    expect(hexValues()).toEqual(['#090B0E', '#E8DFD1']);
    // Reset returns to this session's material, not an earlier one
    type('Glyph colour', '#FFFFFF');
    fireEvent.click(button('Reset'));
    expect(hexValues()).toEqual(['#090B0E', '#E8DFD1']);
  });

  it('opens on translucent runtime colours without an editor, described by why, and Cancel changes nothing', () => {
    vi.useFakeTimers();
    try {
      renderPanel();
      act(() => settings.setBackgroundColor({ r: 250, g: 248, b: 245, a: 0.5 }));
      // Let the visit's own deferred save of that colour happen first, so only the dialog is watched
      act(() => vi.runAllTimers());
      const translucent = { r: 250, g: 248, b: 245, a: 0.5 };
      const glyph = settings.glyphColor;
      const writes = watchWrites();

      expect(() => openDialog()).not.toThrow();
      expect(dialog().open).toBe(true);
      expect(queryToggle()).toBeNull();
      expect(within(dialog()).queryByRole('button', { name: 'Reset' })).toBeNull();
      // Described by the explanation shown, not by the editor's description
      const description = document.getElementById(dialog().getAttribute('aria-describedby')!)!;
      expect(dialog().contains(description)).toBe(true);
      expect(description.textContent).toBe(
        'The current colours include transparency, which a custom material cannot have. Choose a preset, then open Custom again to edit it.'
      );

      fireEvent.click(button('Cancel'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(false);
      expect(queryToggle()).toBeNull();
      expect(document.activeElement).toBe(customButton());
      expect(settings.backgroundColor).toEqual(translucent);
      expect(settings.glyphColor).toEqual(glyph);
      expect(writes).toEqual([]);
      // Closed, it is described by the editor's description again
      expect(document.getElementById(dialog().getAttribute('aria-describedby')!)!.textContent).toBe(
        'Nothing changes until you apply the material.'
      );
    } finally {
      vi.useRealTimers();
    }
  });

  describe('Reset', () => {
    it('restores both colours of the session’s material together, keeps it open and saves nothing', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      const writes = watchWrites();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#000000');
      expect(hexValues()).toEqual(['#000000', '#FFFFFF']);

      fireEvent.click(button('Reset'));
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
      expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
    });

    it('leaves the adjustment setting as it is, and keeps focus on Reset', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-checked')).toBe('true');
      type('Glyph colour', '#FFFFFF');

      act(() => button('Reset').focus());
      fireEvent.click(button('Reset'));
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
      expect(toggle().getAttribute('aria-checked')).toBe('true');
      expect(document.activeElement).toBe(button('Reset'));
    });

    it('keeps focus in a focused hex input, as the editor’s fields reset in place', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const input = hex('Glyph colour');
      act(() => input.focus());
      type('Glyph colour', '#FFFFFF');
      // A click that does not move focus (fireEvent does not, nor a pointer press in Safari)
      fireEvent.click(button('Reset'));
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
      expect(document.activeElement).toBe(input);
      expect(hex('Glyph colour')).toBe(input);
    });
  });

  /*
   * Apply while a proposal waits for its frame (CP2, revised by its follow-up). In adjust mode, a
   * proposal below 3:1 settles in its animation frame, which here is queued by hand and run only
   * when a test says. Apply settles it first and decides on the outcome as it then stands: an
   * adjustment that changed the pair is shown before anything is applied, so a second Apply applies
   * it; a failed adjustment keeps the dialog open with its feedback. Never an older pair.
   */
  describe('Apply while an adjustment is pending', () => {
    const DARK_STELA_BACKGROUND = { r: 29, g: 32, b: 38 };
    const DARK_STELA_GLYPH = { r: 242, g: 202, b: 80, a: 1 };
    // Too close to Dark Stela's background: adjusted in its frame
    const LOW_GLYPH = '#1D2027';
    const FAILED_STATUS = 'Couldn’t adjust this colour; not applied.';
    const FAILED_REASON = 'The colour couldn’t be adjusted. Change it or reset before applying.';
    let queued: FrameRequestCallback[];

    beforeEach(() => {
      queued = [];
      vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => queued.push(callback)));
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    /** Opens on Dark Stela, turns adjustment on and leaves a low glyph waiting; its adjusted colour */
    const startPendingGlyph = () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      fireEvent.click(toggle());
      const adjusted = { ...actualNearestValidColor({ r: 29, g: 32, b: 39 }, DARK_STELA_BACKGROUND), a: 1 };
      type('Glyph colour', LOW_GLYPH);
      expect(queued).toHaveLength(1);
      return adjusted;
    };
    const failNextAdjustment = () =>
      adjuster.mockImplementationOnce(() => {
        throw new Error('no colour');
      });
    /**
     * As in a browser: the frame and the click are separate tasks, and React renders the frame's
     * update in a later task of its own, so the click can be handled before that render
     */
    const runFrameThenClickBeforeRender = async () => {
      const apply = button('Apply');
      const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      environment.IS_REACT_ACT_ENVIRONMENT = false;
      try {
        queued[0](0);
        apply.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      } finally {
        environment.IS_REACT_ACT_ENVIRONMENT = true;
      }
      // React renders that update in a task of its own (Node's setImmediate, which these tests'
      // fake timers leave real): queued after it, this resolves once it has rendered
      const { setImmediate: nextTask } = globalThis as unknown as { setImmediate: (callback: () => void) => void };
      await act(async () => {
        await new Promise<void>((resolve) => nextTask(resolve));
      });
    };

    it('Case A, adjusted: the first Apply settles and shows the adjustment, staying open; the second applies it', () => {
      const adjusted = startPendingGlyph();
      const writes = watchWrites();
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual(DARK_STELA_GLYPH);
      // The adjusted colour and its status are shown
      expect(hex('Glyph colour').value).toBe(formatHexColor(adjusted));
      expect(statusLine('Glyph colour').textContent).toBe(`Adjusted to ${formatHexColor(adjusted)} to meet 3:1.`);
      expect(blockedReason()).toBeNull();

      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(settings.glyphColor).toEqual(adjusted);
      expect(settings.backgroundColor).toEqual({ ...DARK_STELA_BACKGROUND, a: 1 });
    });

    it('control: Apply after the settled frame has been rendered applies the settled pair at once', () => {
      const adjusted = startPendingGlyph();
      act(() => queued[0](0));
      expect(hex('Glyph colour').value).toBe(formatHexColor(adjusted));
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(settings.glyphColor).toEqual(adjusted);
    });

    it('Case B, adjusted: Apply before React rendered the settled frame stays open; after the render, Apply applies it', async () => {
      const adjusted = startPendingGlyph();
      const writes = watchWrites();
      await runFrameThenClickBeforeRender();
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual(DARK_STELA_GLYPH);
      expect(hex('Glyph colour').value).toBe(formatHexColor(adjusted));

      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(settings.glyphColor).toEqual(adjusted);
    });

    it('Case A, failed: Apply stays open, saves nothing, and keeps the failure shown, never the older pair', () => {
      startPendingGlyph();
      failNextAdjustment();
      const writes = watchWrites();
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual(DARK_STELA_GLYPH);
      expect(statusLine('Glyph colour').textContent).toBe(FAILED_STATUS);
      expect(blockedReason()).toBe(FAILED_REASON);
      expect(applyDisabled()).toBe(true);
      // Reset clears it, restoring the session's pair
      fireEvent.click(button('Reset'));
      expect(blockedReason()).toBeNull();
      expect(applyDisabled()).toBe(false);
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    });

    it('Case B, failed: Apply before React rendered the failed frame stays open and saves nothing', async () => {
      startPendingGlyph();
      failNextAdjustment();
      const writes = watchWrites();
      await runFrameThenClickBeforeRender();
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual(DARK_STELA_GLYPH);
      expect(statusLine('Glyph colour').textContent).toBe(FAILED_STATUS);
      expect(blockedReason()).toBe(FAILED_REASON);
    });
  });

  describe('Apply waits for unresolved, rejected and failed colours (CP2 follow-up)', () => {
    const RESOLVE_REASON = 'Resolve the colour marked above before applying.';

    afterEach(() => vi.useRealTimers());

    it('waits for invalid or incomplete hex text, then applies once it is corrected', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      const writes = watchWrites();
      openDialog();
      expect(blockedReason()).toBeNull();

      type('Glyph colour', '#FF');
      expect(applyDisabled()).toBe(true);
      expect(blockedReason()).toBe(RESOLVE_REASON);
      expect(button('Apply').getAttribute('aria-describedby')!.split(' ')).toEqual([
        contrastLine().id,
        dialog().querySelector('[data-apply-blocked]')!.id,
      ]);
      // The contrast line still describes the pair as it stands, which meets 3:1
      expect(contrastLine().textContent).toContain('Meets the 3:1 minimum.');

      type('Glyph colour', '#FFZZZZ');
      expect(applyDisabled()).toBe(true);
      expect(blockedReason()).toBe(RESOLVE_REASON);
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);

      type('Glyph colour', '#FFFFFF');
      expect(applyDisabled()).toBe(false);
      expect(blockedReason()).toBeNull();
      expect(button('Apply').getAttribute('aria-describedby')).toBe(contrastLine().id);
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(settings.glyphColor).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    });

    it('keeps waiting for a rejected hex colour after its text shows the accepted colour again, until a new accepted colour', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const input = hex('Glyph colour');
      act(() => input.focus());
      type('Glyph colour', '#1D2027'); // below 3:1 against the background: rejected, adjustment off
      expect(statusLine('Glyph colour').textContent).toBe('Not applied: below 3:1 against the background colour.');
      expect(applyDisabled()).toBe(true);
      expect(blockedReason()).toBe(RESOLVE_REASON);
      // On blur the valid text follows the accepted colour; the rejection still stands
      act(() => input.blur());
      expect(input.value).toBe('#F2CA50');
      expect(applyDisabled()).toBe(true);
      expect(blockedReason()).toBe(RESOLVE_REASON);

      type('Glyph colour', '#FFFFFF');
      expect(applyDisabled()).toBe(false);
      expect(blockedReason()).toBeNull();
    });

    it('a rejection is cleared by Reset, which restores the session’s pair', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#FFFFFF'); // below 3:1 against the new glyph: rejected
      expect(blockedReason()).toBe(RESOLVE_REASON);
      fireEvent.click(button('Reset'));
      expect(blockedReason()).toBeNull();
      expect(applyDisabled()).toBe(false);
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    });

    it('Reset also clears invalid hex text', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Background colour', 'oops');
      expect(blockedReason()).toBe(RESOLVE_REASON);
      fireEvent.click(button('Reset'));
      expect(blockedReason()).toBeNull();
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    });

    it('waits for a colour rejected on the picker surface', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const surface = field('Glyph colour').querySelector<HTMLElement>('[data-color-surface]')!;
      surface.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
      // Bottom left: black, below 3:1 against Dark Stela's background
      fireEvent.pointerDown(surface, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 0, clientY: 100 });
      fireEvent.pointerUp(surface, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 });
      expect(statusLine('Glyph colour').textContent).toBe('Not applied: below 3:1 against the background colour.');
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
      expect(applyDisabled()).toBe(true);
      expect(blockedReason()).toBe(RESOLVE_REASON);
    });
  });

  describe('Apply calls setMaterial only (CP2 follow-up)', () => {
    it('applies a changed pair with one setMaterial call, never the separate colour setters', () => {
      const spies = { setMaterial: vi.fn(), setBackgroundColor: vi.fn(), setGlyphColor: vi.fn() };
      /** The real settings, re-provided with each setter recorded before it runs */
      function RecordingSettings({ children }: { children: ReactNode }) {
        const real = useDisplaySettings();
        const value = useMemo<DisplaySettingsContextType>(
          () => ({
            ...real,
            setMaterial: (material) => {
              spies.setMaterial(material);
              real.setMaterial(material);
            },
            setBackgroundColor: (color) => {
              spies.setBackgroundColor(color);
              real.setBackgroundColor(color);
            },
            setGlyphColor: (color) => {
              spies.setGlyphColor(color);
              real.setGlyphColor(color);
            },
          }),
          [real]
        );
        return <DisplaySettingsContext.Provider value={value}>{children}</DisplaySettingsContext.Provider>;
      }
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      render(
        <DisplaySettingsProvider>
          <SettingsProbe onSettings={(latest) => (settings = latest)} />
          <RecordingSettings>
            <DisplaySettings />
          </RecordingSettings>
        </DisplaySettingsProvider>
      );
      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#000000');
      fireEvent.click(button('Apply'));

      expect(dialog().open).toBe(false);
      expect(spies.setMaterial).toHaveBeenCalledTimes(1);
      expect(spies.setMaterial).toHaveBeenCalledWith({ background: { r: 0, g: 0, b: 0 }, glyph: { r: 255, g: 255, b: 255 } });
      expect(spies.setBackgroundColor).not.toHaveBeenCalled();
      expect(spies.setGlyphColor).not.toHaveBeenCalled();
      expect(settings.backgroundColor).toEqual({ r: 0, g: 0, b: 0, a: 1 });
      expect(settings.glyphColor).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    });
  });

  describe('contrast and Apply (CP2)', () => {
    // Just below and just above 3:1, as saved pairs: a proposal below 3:1 is never accepted, so a
    // saved pair is the only way the draft can be below it
    const NEAR_BELOW = { background: { r: 136, g: 73, b: 0 }, glyph: { r: 0, g: 0, b: 0 } };
    const NEAR_ABOVE = { background: { r: 15, g: 104, b: 0 }, glyph: { r: 0, g: 0, b: 0 } };
    const saveMaterial = ({ background, glyph }: typeof NEAR_BELOW) =>
      savePair(JSON.stringify({ ...background, a: 1 }), JSON.stringify({ ...glyph, a: 1 }));

    afterEach(() => vi.useRealTimers());

    it('shows the draft’s contrast, truncated rather than rounded, and follows the draft', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      // Dark Stela is 10.369…:1, shown as 10.36, never rounded up to 10.37
      expect(materialContrast({ background: { r: 29, g: 32, b: 38 }, glyph: { r: 242, g: 202, b: 80 } })).toBeGreaterThan(10.365);
      expect(contrastLine().textContent).toBe('Contrast 10.36:1 — Meets the 3:1 minimum.');
      type('Glyph colour', '#FFFFFF');
      const ratio = materialContrast({ background: { r: 29, g: 32, b: 38 }, glyph: { r: 255, g: 255, b: 255 } });
      expect(contrastLine().textContent).toBe(`Contrast ${formatContrastRatio(ratio)}:1 — Meets the 3:1 minimum.`);
      // Apply is described by it
      expect(button('Apply').getAttribute('aria-describedby')).toBe(contrastLine().id);
    });

    it('judges Apply on the unrounded ratio: just below 3:1 is never shown as 3.00 and cannot be applied', () => {
      vi.useFakeTimers();
      expect(materialContrast(NEAR_BELOW)).toBeLessThan(3);
      expect(materialContrast(NEAR_BELOW)).toBeGreaterThan(2.9998);
      saveMaterial(NEAR_BELOW);
      renderPanel();
      const writes = watchWrites();
      openDialog();
      expect(contrastLine().textContent).toBe('Contrast 2.99:1 — Below the 3:1 minimum. Change a colour to apply.');
      expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(true);
      expect(writes).toEqual([]);
      expect(settings.backgroundColor).toEqual({ ...NEAR_BELOW.background, a: 1 });
      expect(settings.glyphColor).toEqual({ ...NEAR_BELOW.glyph, a: 1 });
    });

    it('allows Apply just above 3:1, shown as 3.00:1', () => {
      expect(materialContrast(NEAR_ABOVE)).toBeGreaterThanOrEqual(3);
      expect(materialContrast(NEAR_ABOVE)).toBeLessThan(3.001);
      saveMaterial(NEAR_ABOVE);
      renderPanel();
      openDialog();
      expect(contrastLine().textContent).toBe('Contrast 3.00:1 — Meets the 3:1 minimum.');
      expect((button('Apply') as HTMLButtonElement).disabled).toBe(false);
    });

    it('applies a changed pair as one material, saved once in the existing format, then closes and restores focus', () => {
      vi.useFakeTimers();
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      const pairs: string[] = [];
      render(
        <DisplaySettingsProvider>
          <SettingsProbe
            onSettings={(latest) => {
              settings = latest;
              pairs.push(JSON.stringify([latest.backgroundColor, latest.glyphColor]));
            }}
          />
          <DisplaySettings />
        </DisplaySettingsProvider>
      );
      const writes = watchWrites();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#000000');
      fireEvent.click(button('Apply'));

      expect(dialog().open).toBe(false);
      expect(queryToggle()).toBeNull();
      expect(document.activeElement).toBe(customButton());
      expect(settings.backgroundColor).toEqual({ r: 0, g: 0, b: 0, a: 1 });
      expect(settings.glyphColor).toEqual({ r: 255, g: 255, b: 255, a: 1 });
      // Both colours changed together: no render ever showed one new colour beside one old one
      const before = JSON.stringify([{ r: 29, g: 32, b: 38, a: 1 }, { r: 242, g: 202, b: 80, a: 1 }]);
      const after = JSON.stringify([{ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }]);
      expect(new Set(pairs)).toEqual(new Set([before, after]));
      // Saved once, as a pair, through the existing pair save
      act(() => vi.runAllTimers());
      expect(writes).toEqual([
        [GLYPH_COLOR_KEY, null],
        [BACKGROUND_COLOR_KEY, '{"r":0,"g":0,"b":0,"a":1}'],
        [GLYPH_COLOR_KEY, '{"r":255,"g":255,"b":255,"a":1}'],
      ]);
    });

    it('closes without applying or saving anything when the pair is unchanged, even after edits back', () => {
      vi.useFakeTimers();
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      const writes = watchWrites();
      openDialog();
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(false);
      expect(document.activeElement).toBe(customButton());

      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Glyph colour', '#F2CA50');
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(false);
      expect(writes).toEqual([]);
      expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
      expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
    });

    it('announces only when the pair starts or stops meeting 3:1, not on each ratio change', () => {
      saveMaterial(NEAR_BELOW);
      renderPanel();
      openDialog();
      expect(contrastAnnouncement().textContent).toBe('');
      // From failing to passing: announced, and Apply becomes available
      type('Glyph colour', '#FFFFFF');
      expect(contrastAnnouncement().textContent).toBe('Meets the 3:1 minimum.');
      expect((button('Apply') as HTMLButtonElement).disabled).toBe(false);
      const shownWhite = contrastLine().textContent;
      // Another passing colour: the ratio shown changes, the announcement does not
      const announced = contrastAnnouncement().firstChild;
      type('Glyph colour', '#EEEEEE');
      expect(contrastLine().textContent).not.toBe(shownWhite);
      expect(contrastAnnouncement().textContent).toBe('Meets the 3:1 minimum.');
      expect(contrastAnnouncement().firstChild).toBe(announced);
      // Reset to the failing pair: announced, Apply unavailable again
      fireEvent.click(button('Reset'));
      expect(contrastAnnouncement().textContent).toBe('Below the 3:1 minimum. Change a colour to apply.');
      expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
    });
  });

  describe('preview (CP3)', () => {
    const DARK_STELA_CSS = { background: 'rgba(29, 32, 38, 1)', glyph: 'rgba(242, 202, 80, 1)' };
    /** A hex value as the renderer writes it, opaque */
    const css = (hexText: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexText.slice(i, i + 2), 16));
      return `rgba(${r}, ${g}, ${b}, 1)`;
    };
    const previewGroup = () => within(dialog()).getByRole('group', { name: 'Preview' });
    const previewImage = () => within(dialog()).getByRole('img', { name: 'Numeral in the draft colours' });
    const previewSvg = () => previewImage().querySelector<SVGSVGElement>('svg.mep-svg')!;
    /** The colours the preview paints: its background rectangle's fill and its glyphs' colour */
    const previewColors = () => ({
      background: previewSvg().querySelector('rect')!.getAttribute('fill'),
      glyph: previewSvg().style.color,
    });
    const digitValues = () =>
      [...previewSvg().querySelectorAll('g[data-digit-index]')].map((g) => Number(g.getAttribute('data-digit-value')));
    const slider = (legend: 'Background colour' | 'Glyph colour', name: 'Hue' | 'Saturation' | 'Brightness') =>
      within(field(legend)).getByRole('slider', { name }) as HTMLInputElement;

    afterEach(() => vi.unstubAllGlobals());

    it('is mounted only while the dialog is open, and removed by Cancel and by Escape', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(0);
      openDialog();
      expect(previewGroup()).toBeTruthy();
      expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(1);
      fireEvent.click(button('Cancel'));
      expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(0);
      openDialog();
      expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(1);
      pressEscape();
      expect(dialog().open).toBe(false);
      expect(document.querySelectorAll('svg.mep-svg')).toHaveLength(0);
    });

    it('draws no grid, and so no pattern ID, while Show Grid is on', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      localStorage.setItem('mayastack:showGrid', 'true');
      renderPanel();
      expect(settings.showGrid).toBe(true);
      openDialog();
      expect(previewSvg().querySelector('defs, pattern, [id]')).toBeNull();
      expect(previewSvg().querySelectorAll('rect')).toHaveLength(1);
      expect(dialog().querySelector('#grid')).toBeNull();
    });

    // Changed deliberately in the CP3c refinements (2026-11-30): the numeral was always 350 px wide,
    // so it scrolled where the preview was narrower or shorter (as on phones)
    it('always shows the fixed sample numeral, captioned: 350 × 240, scaled down as one where the preview has less room', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      expect(digitValues()).toEqual([19, 0, 7]);
      expect(previewGroup().closest('[data-material-preview-band]')!.textContent).toContain('Sample numeral');
      // Its own width where there is room; otherwise the preview's width, or the width whose
      // height (350:240) meets the preview's 30svh height cap (laid out in the browser tests, CP5)
      // (a class: happy-dom does not parse this value as an inline style)
      expect(previewImage().className.split(' ')).toContain('w-[min(350px,100%,43.75svh)]');
      expect(previewImage().hasAttribute('style')).toBe(false);
      // The SVG itself is unchanged: its size, its viewBox and so its proportions
      expect(previewSvg().getAttribute('width')).toBe('350');
      expect(previewSvg().getAttribute('height')).toBe('240');
      expect(previewSvg().getAttribute('viewBox')).toBe('0 0 350 240');
      // The safety nets stay: the preview's height cap and its own scrolling
      expect(previewGroup().className).toContain('max-h-[min(15rem,30svh)]');
      expect(previewGroup().className).toContain('overflow-auto');
    });

    it('is a passive, named group that takes keyboard focus, its glyphs exposed only as one image', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const group = previewGroup();
      expect(group.tabIndex).toBe(0);
      expect(group.hasAttribute('aria-hidden')).toBe(false);
      // Its focus outline is drawn inside it, so the scrolling body cannot clip it (CP3 follow-up)
      expect(group.classList.contains('focus-ring-inset')).toBe(true);
      expect(group.classList.contains('focus-ring')).toBe(false);
      expect(group.contains(previewImage())).toBe(true);
      expect(previewImage().contains(previewSvg())).toBe(true);
      // Nothing inside it to operate, and nothing announced
      expect(group.querySelectorAll('button, input, select, textarea, a, [role="status"], [aria-live]')).toHaveLength(0);
    });

    describe('its description (CP5, G5.5)', () => {
      const SAMPLE_DESCRIPTION = 'Numeral 19, 0, 7 in the draft colours.';
      const description = () => document.getElementById(previewGroup().getAttribute('aria-describedby')!)!;

      it('describes the Preview group by the digits drawn, top tier first, the image keeping its name', () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        // The digits as the renderer draws them, top (index 0) to bottom
        expect(digitValues()).toEqual([19, 0, 7]);
        expect(within(dialog()).getByRole('group', { name: 'Preview', description: SAMPLE_DESCRIPTION })).toBe(previewGroup());
        // The image's name is unchanged, and it is not described
        expect(previewImage().getAttribute('aria-label')).toBe('Numeral in the draft colours');
        expect(within(dialog()).getByRole('img', { name: 'Numeral in the draft colours', description: '' })).toBe(previewImage());
      });

      it('is not exposed as page content of its own, only through aria-describedby', () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        expect(description().textContent).toBe(SAMPLE_DESCRIPTION);
        expect(description().hidden).toBe(true);
        expect(isInaccessible(description())).toBe(true);
        // Outside the image, so the image's own content stays the numeral alone
        expect(previewImage().contains(description())).toBe(false);
      });

      it('follows the numeral it is given, which the renderer draws', () => {
        const draft = { background: { r: 29, g: 32, b: 38 }, glyph: { r: 242, g: 202, b: 80 } };
        const preview = (digits: readonly number[]) => (
          <DisplaySettingsProvider>
            <MaterialPreview draft={draft} digits={digits} />
          </DisplaySettingsProvider>
        );
        const drawn = () =>
          [...document.querySelectorAll('svg.mep-svg g[data-digit-index]')].map((g) => Number(g.getAttribute('data-digit-value')));
        const { rerender } = render(preview([3, 0, 2]));
        expect(drawn()).toEqual([3, 0, 2]);
        expect(screen.getByRole('group', { name: 'Preview' })).toBe(
          screen.getByRole('group', { name: 'Preview', description: 'Numeral 3, 0, 2 in the draft colours.' })
        );
        rerender(preview([1, 19]));
        expect(drawn()).toEqual([1, 19]);
        expect(screen.getByRole('group', { name: 'Preview', description: 'Numeral 1, 19 in the draft colours.' })).toBeTruthy();
        expect(screen.getByRole('img', { name: 'Numeral in the draft colours' })).toBeTruthy();
      });
    });

    it('focuses the editor’s first control on opening, the preview staying a Tab stop before it', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      expect(document.activeElement).toBe(toggle());
      expect(previewGroup().tabIndex).toBe(0);
      expect(previewGroup().compareDocumentPosition(toggle()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Each opening, and closing still returns focus to the Custom button
      fireEvent.click(button('Cancel'));
      expect(document.activeElement).toBe(customButton());
      openDialog();
      expect(document.activeElement).toBe(toggle());
    });

    it('leaves focus to the browser without the editor (translucent colours)', () => {
      renderPanel();
      act(() => settings.setBackgroundColor({ r: 250, g: 248, b: 245, a: 0.5 }));
      const focused = document.activeElement;
      openDialog();
      expect(queryToggle()).toBeNull();
      expect(document.querySelector('svg.mep-svg')).toBeNull();
      expect(document.activeElement).toBe(focused);
    });

    it('shows the draft, never the applied material: hex and range changes to either colour, then Reset', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      expect(previewColors()).toEqual(DARK_STELA_CSS);

      type('Glyph colour', '#FFFFFF');
      expect(previewColors()).toEqual({ background: DARK_STELA_CSS.background, glyph: 'rgba(255, 255, 255, 1)' });
      type('Background colour', '#000000');
      expect(previewColors()).toEqual({ background: 'rgba(0, 0, 0, 1)', glyph: 'rgba(255, 255, 255, 1)' });

      fireEvent.change(slider('Glyph colour', 'Brightness'), { target: { value: '80' } });
      const glyphHex = hex('Glyph colour').value;
      expect(glyphHex).not.toBe('#FFFFFF');
      expect(previewColors().glyph).toBe(css(glyphHex));
      fireEvent.change(slider('Background colour', 'Brightness'), { target: { value: '10' } });
      const backgroundHex = hex('Background colour').value;
      expect(backgroundHex).not.toBe('#000000');
      expect(previewColors().background).toBe(css(backgroundHex));

      // The applied material has not changed
      expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
      expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });

      fireEvent.click(button('Reset'));
      expect(previewColors()).toEqual(DARK_STELA_CSS);
    });

    it('follows an adjusted proposal once it settles in its frame', () => {
      const queued: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => queued.push(callback)));
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      fireEvent.click(toggle());
      type('Glyph colour', '#1D2027'); // below 3:1 against the background: waits for its frame
      expect(queued).toHaveLength(1);
      expect(previewColors()).toEqual(DARK_STELA_CSS);
      act(() => queued[0](0));
      const adjusted = formatHexColor(actualNearestValidColor({ r: 29, g: 32, b: 39 }, { r: 29, g: 32, b: 38 }));
      expect(hex('Glyph colour').value).toBe(adjusted);
      expect(previewColors()).toEqual({ background: DARK_STELA_CSS.background, glyph: css(adjusted) });
    });
  });

  describe('the Custom tile’s swatch (CP3b)', () => {
    const WHITE_ON_BLACK = { background: '{"r":0,"g":0,"b":0,"a":1}', glyph: '{"r":255,"g":255,"b":255,"a":1}' };
    /** The applied pair the Custom tile shows, as its swatch's gradient, or null for the placeholder */
    const tileSwatch = () => customButton().querySelector<HTMLElement>('[data-material-swatch]')?.style.backgroundImage ?? null;
    /** A swatch's gradient: the glyph's triangle upper left, the background's lower right */
    const split = (glyph: string, background: string) =>
      `linear-gradient(to bottom right, rgb(${glyph}) 50%, rgb(${background}) 50%)`;
    const placeholderShown = () => customButton().querySelector('.border-dashed') !== null;
    const preset = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;

    afterEach(() => vi.useRealTimers());

    it('shows the applied pair, never the draft: edits, Reset, Cancel, Escape and reopening leave it', () => {
      savePair(WHITE_ON_BLACK.background, WHITE_ON_BLACK.glyph);
      renderPanel();
      const applied = split('255 255 255', '0 0 0');
      expect(tileSwatch()).toBe(applied);

      openDialog();
      type('Glyph colour', '#EEEEEE');
      type('Background colour', '#222222');
      expect(hexValues()).toEqual(['#222222', '#EEEEEE']);
      expect(tileSwatch()).toBe(applied);
      fireEvent.click(button('Reset'));
      expect(tileSwatch()).toBe(applied);
      type('Glyph colour', '#DDDDDD');
      fireEvent.click(button('Cancel'));
      expect(tileSwatch()).toBe(applied);

      openDialog();
      type('Background colour', '#111111');
      pressEscape();
      expect(dialog().open).toBe(false);
      expect(tileSwatch()).toBe(applied);

      // Reopened on the applied pair, with nothing of the discarded drafts
      openDialog();
      expect(hexValues()).toEqual(['#000000', '#FFFFFF']);
      expect(tileSwatch()).toBe(applied);
    });

    it('follows each changed Apply, and an unchanged Apply keeps it without saving anything', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      expect(tileSwatch()).toBeNull();
      expect(placeholderShown()).toBe(true);

      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#000000');
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(tileSwatch()).toBe(split('255 255 255', '0 0 0'));
      expect(placeholderShown()).toBe(false);

      openDialog();
      type('Glyph colour', '#EEDD00');
      fireEvent.click(button('Apply'));
      expect(tileSwatch()).toBe(split('238 221 0', '0 0 0'));

      // Once the second pair is saved, an unchanged Apply writes nothing and leaves the tile as it is
      act(() => vi.runAllTimers());
      const writes = watchWrites();
      openDialog();
      fireEvent.click(button('Apply'));
      act(() => vi.runAllTimers());
      expect(dialog().open).toBe(false);
      expect(writes).toEqual([]);
      expect(tileSwatch()).toBe(split('238 221 0', '0 0 0'));
    });

    it('clears the swatch when a preset is chosen after a custom pair is applied', () => {
      savePair(WHITE_ON_BLACK.background, WHITE_ON_BLACK.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#EEDD00');
      fireEvent.click(button('Apply'));
      expect(tileSwatch()).toBe(split('238 221 0', '0 0 0'));

      fireEvent.click(preset('Dark Stela'));
      expect(preset('Dark Stela').checked).toBe(true);
      expect(customButton().hasAttribute('data-material-current')).toBe(false);
      expect(tileSwatch()).toBeNull();
      expect(placeholderShown()).toBe(true);
    });

    it('gives way to a preset when an Apply matches it exactly', () => {
      // Obsidian Basalt with its glyph's blue one higher (#E8DFD2): Custom, with its swatch
      savePair('{"r":9,"g":11,"b":14,"a":1}', '{"r":232,"g":223,"b":210,"a":1}');
      renderPanel();
      expect(tileSwatch()).toBe(split('232 223 210', '9 11 14'));

      openDialog();
      type('Glyph colour', '#E8DFD1'); // Obsidian Basalt's own glyph
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(preset('Obsidian Basalt').checked).toBe(true);
      expect(customButton().hasAttribute('data-material-current')).toBe(false);
      expect(tileSwatch()).toBeNull();
      expect(placeholderShown()).toBe(true);
    });
  });
});

describe('Custom Material dialog: CP3c', () => {
  const WHITE_ON_BLACK = { background: '{"r":0,"g":0,"b":0,"a":1}', glyph: '{"r":255,"g":255,"b":255,"a":1}' };
  const randomButton = () => within(dialog()).getByRole('button', { name: 'Random colours' });
  const range = (legend: 'Background colour' | 'Glyph colour', name: 'Hue' | 'Saturation' | 'Brightness') =>
    within(field(legend)).getByRole('slider', { name }) as HTMLInputElement;
  /** A tooltip's text: its colour lines as a screen reader hears them, or its text */
  const textOf = (element: Element) => {
    const lines = [...element.querySelectorAll('[data-material-colour]')];
    return lines.length ? lines.map((line) => line.textContent).join(' ') : element.textContent;
  };
  /** The material selector's tooltip (outside the dialog), or null */
  const tileTooltip = () => [...document.querySelectorAll('[role="tooltip"]')].find((t) => !dialog().contains(t)) ?? null;
  /** The editor's hint tooltip (inside the dialog), or null */
  const hintTooltip = () => [...document.querySelectorAll('[role="tooltip"]')].find((t) => dialog().contains(t)) ?? null;
  const shown = (tooltip: () => Element | null, text: string) =>
    vi.waitFor(() => {
      expect(textOf(tooltip()!)).toBe(text);
      expect(tooltip()!.className).toContain('react-tooltip__show');
    });
  const toRgba = (hexText: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexText.slice(i, i + 2), 16));
    return { r, g, b, a: 1 };
  };

  describe('backdrop dismissal', () => {
    /** The dialog's box, as a browser would lay it out: happy-dom lays nothing out */
    const stubBox = () =>
      vi.spyOn(dialog(), 'getBoundingClientRect').mockReturnValue({
        left: 100,
        top: 100,
        right: 500,
        bottom: 400,
        width: 400,
        height: 300,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      } as DOMRect);
    const OUTSIDE = { clientX: 20, clientY: 20 };
    const INSIDE = { clientX: 200, clientY: 200 };

    it('closes on a press and click on the backdrop, as Cancel: nothing saved, the draft discarded, focus returned', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      const writes = watchWrites();
      stubBox();
      fireEvent.pointerDown(dialog(), OUTSIDE);
      fireEvent.click(dialog(), OUTSIDE);
      expect(dialog().open).toBe(false);
      expect(writes).toEqual([]);
      expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
      expect(document.activeElement).toBe(customButton());
      openDialog();
      expect(hexValues()).toEqual(['#1D2026', '#F2CA50']);
    });

    it.each([
      ['a click inside it', () => [hex('Glyph colour'), INSIDE, hex('Glyph colour'), INSIDE] as const],
      ['a click on its border (the dialog itself, inside its box)', () => [dialog(), { clientX: 100, clientY: 200 }, dialog(), { clientX: 100, clientY: 200 }] as const],
      ['a press inside released on the backdrop', () => [hex('Glyph colour'), INSIDE, dialog(), OUTSIDE] as const],
      ['a press on the backdrop released inside', () => [dialog(), OUTSIDE, hex('Glyph colour'), INSIDE] as const],
    ])('stays open for %s', (_, events) => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      stubBox();
      const [pressed, pressAt, clicked, clickAt] = events();
      fireEvent.pointerDown(pressed, pressAt);
      fireEvent.click(clicked, clickAt);
      expect(dialog().open).toBe(true);
    });

    it('stays open for a click with no press, as from the keyboard', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      stubBox();
      fireEvent.click(dialog(), { ...OUTSIDE, detail: 0 });
      fireEvent.click(button('Reset'), { detail: 0 });
      expect(dialog().open).toBe(true);
    });

    it('discards a proposal still waiting for its frame: it never commits or saves', () => {
      const queued: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => queued.push(callback)));
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      try {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        fireEvent.click(toggle());
        type('Glyph colour', '#1D2027'); // too close to the background: waits for its adjustment
        expect(queued).toHaveLength(1);
        const writes = watchWrites();
        stubBox();
        fireEvent.pointerDown(dialog(), OUTSIDE);
        fireEvent.click(dialog(), OUTSIDE);
        expect(dialog().open).toBe(false);
        act(() => queued.forEach((frame) => frame(0)));
        expect(writes).toEqual([]);
        expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('the initial focus (CP3c remediation)', () => {
    // Changed deliberately in the CP3c refinements (2026-11-30)
    const ADJUST_HINT =
      'When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum.';

    it('opens no hint, so the first Escape after opening cancels the dialog', async () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      expect(document.activeElement).toBe(toggle());
      // Give a hint time to open, if the initial focus wrongly opened one
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(hintTooltip()).toBeNull();
      // The switch is still described by its hint
      expect(within(dialog()).getByRole('switch', { name: TOGGLE_LABEL, description: ADJUST_HINT })).toBe(toggle());

      // No hint is open, so Escape is left to the dialog, which closes on the first press
      expect(fireEvent.keyDown(toggle(), { key: 'Escape' })).toBe(true);
      pressEscape();
      expect(dialog().open).toBe(false);
      expect(document.activeElement).toBe(customButton());
    });

    it('still shows the hint for the user’s own keyboard focus and hover after opening', async () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const hue = range('Glyph colour', 'Hue');
      // The user moves focus away and back: the switch's hint opens
      act(() => hue.focus());
      act(() => toggle().focus());
      await shown(hintTooltip, ADJUST_HINT);
      act(() => hue.focus());
      await shown(hintTooltip, 'The colour itself, such as red, yellow, green or blue, as a position around the colour wheel.');
      act(() => hue.blur());
      await vi.waitFor(() => expect(hintTooltip()).toBeNull());
      // Hover too
      fireEvent.mouseEnter(within(dialog()).getByText(TOGGLE_LABEL, { selector: 'label' }));
      await shown(hintTooltip, ADJUST_HINT);
    });
  });

  describe('Escape with a hint open', () => {
    it('closes only the hint first, leaving both draft colours; the next Escape closes the dialog, as Cancel', async () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      type('Background colour', '#000000');
      const draft = hexValues();
      expect(draft).toEqual(['#000000', '#FFFFFF']);
      const hue = range('Glyph colour', 'Hue');
      act(() => hue.focus());
      await shown(hintTooltip, 'The colour itself, such as red, yellow, green or blue, as a position around the colour wheel.');

      const writes = watchWrites();
      // The key press is cancelled, so the browser makes no close request; should it fire
      // `cancel` for that key press anyway, that is cancelled too
      expect(fireEvent.keyDown(hue, { key: 'Escape' })).toBe(false);
      pressEscape();
      expect(dialog().open).toBe(true);
      await vi.waitFor(() => expect(hintTooltip()).toBeNull());
      expect(document.activeElement).toBe(hue);
      // Dismissing the hint leaves the draft as it was: both colours
      expect(hexValues()).toEqual(draft);
      expect(range('Glyph colour', 'Brightness').value).toBe('100');
      expect(range('Background colour', 'Brightness').value).toBe('0');

      expect(fireEvent.keyDown(hue, { key: 'Escape' })).toBe(true);
      pressEscape();
      expect(dialog().open).toBe(false);
      expect(document.activeElement).toBe(customButton());
      expect(writes).toEqual([]);
    });
  });

  describe('Random colours', () => {
    describe('over the preview (CP3c refinements, 2026-11-30)', () => {
      const RANDOM_HINT = 'Random glyph and background colours with at least 3:1 contrast.';
      const ADJUST_HINT_TEXT =
        'When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum.';
      /** A hex value as the renderer writes it, opaque */
      const css = (hexText: string) => {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexText.slice(i, i + 2), 16));
        return `rgba(${r}, ${g}, ${b}, 1)`;
      };
      const previewGroup = () => within(dialog()).getByRole('group', { name: 'Preview' });
      const previewSvg = () => previewGroup().querySelector<SVGSVGElement>('svg.mep-svg')!;
      const band = () => dialog().querySelector<HTMLElement>('[data-material-preview-band]')!;
      /** What can take focus in the dialog, in document (Tab) order, by name */
      const tabOrder = () =>
        [...dialog().querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')]
          .filter((el) => el.getAttribute('tabindex') !== '-1')
          .map((el) => el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent);

      it('lies over the preview’s lower-right corner, outside the passive group, on its own chip', () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        const action = randomButton().parentElement!;
        expect(action.hasAttribute('data-material-preview-action')).toBe(true);
        expect(action.className.split(' ')).toEqual(expect.arrayContaining(['absolute', 'right-2', 'bottom-2']));
        // Positioned against the frame around the group, the group's sibling after it
        const frame = action.parentElement!;
        expect(frame.hasAttribute('data-material-preview-frame')).toBe(true);
        expect(frame.className.split(' ')).toContain('relative');
        expect(frame.contains(previewGroup())).toBe(true);
        expect(previewGroup().contains(randomButton())).toBe(false);
        expect(previewGroup().compareDocumentPosition(randomButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(band().contains(randomButton())).toBe(true);
        // The group stays passive: nothing to operate inside it, and nothing announced
        expect(previewGroup().querySelectorAll('button, input, select, textarea, a, [role="status"], [aria-live]')).toHaveLength(0);
        // Its own opaque theme chip, legible over any draft colour; a 36 px target
        expect(randomButton().className.split(' ')).toEqual(
          expect.arrayContaining(['size-9', 'bg-surface-raised', 'border', 'border-line', 'focus-ring'])
        );
        // Name and description unchanged
        expect(within(dialog()).getByRole('button', { name: 'Random colours', description: RANDOM_HINT })).toBe(randomButton());
      });

      it('comes after the preview and before the editor in Tab order; opening still focuses the switch', () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        expect(tabOrder().slice(0, 4)).toEqual(['Preview', 'Random colours', TOGGLE_LABEL, 'Hue']);
        expect(document.activeElement).toBe(toggle());
      });

      it('repaints the preview with the new pair, announced once per press; the preview’s SVG is otherwise unchanged', () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        const svg = previewSvg();
        const before = svg.outerHTML;
        act(() => randomButton().focus());
        fireEvent.click(randomButton());
        const [background, glyph] = hexValues();
        expect(previewSvg()).toBe(svg);
        expect(svg.querySelector('rect')!.getAttribute('fill')).toBe(css(background));
        expect(svg.style.color).toBe(css(glyph));
        expect(svg.getAttribute('width')).toBe('350');
        expect(svg.getAttribute('height')).toBe('240');
        expect(svg.getAttribute('viewBox')).toBe('0 0 350 240');
        // Only the two colours changed
        const strip = (html: string) => html.replace(/rgba\([^)]*\)/g, '');
        expect(strip(svg.outerHTML)).toBe(strip(before));
        expect(randomAnnouncement().textContent).toBe(`Random colours: glyph ${glyph}, background ${background}.`);
        expect(randomAnnouncement().children).toHaveLength(1);
        expect(document.activeElement).toBe(randomButton());
        // The applied material is untouched
        expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
        expect(settings.glyphColor).toEqual({ r: 242, g: 202, b: 80, a: 1 });
      });

      it('shows its hint on keyboard focus, which Escape closes first, leaving the dialog open', async () => {
        savePair(DARK_STELA.background, DARK_STELA.glyph);
        renderPanel();
        openDialog();
        act(() => randomButton().focus());
        await shown(hintTooltip, RANDOM_HINT);
        expect(fireEvent.keyDown(randomButton(), { key: 'Escape' })).toBe(false);
        pressEscape();
        expect(dialog().open).toBe(true);
        await vi.waitFor(() => expect(hintTooltip()).toBeNull());
        expect(document.activeElement).toBe(randomButton());
        // One hint tooltip in the dialog, shared with the editor
        act(() => toggle().focus());
        await shown(hintTooltip, ADJUST_HINT_TEXT);
        expect(dialog().querySelectorAll('[role="tooltip"]')).toHaveLength(1);
      });
    });

    it('applies exactly the random pair with Apply, announced once', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      expect(randomAnnouncement().textContent).toBe('');
      fireEvent.click(randomButton());
      const [background, glyph] = hexValues();
      expect(randomAnnouncement().textContent).toBe(`Random colours: glyph ${glyph}, background ${background}.`);
      // Adjustment untouched, and the pair meets 3:1, so Apply is available
      expect(toggle().getAttribute('aria-checked')).toBe('false');
      expect(applyDisabled()).toBe(false);
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(settings.backgroundColor).toEqual(toRgba(background));
      expect(settings.glyphColor).toEqual(toRgba(glyph));
      expect(materialContrast({ background: toRgba(background), glyph: toRgba(glyph) })).toBeGreaterThanOrEqual(3);
    });

    it.each([
      ['Cancel', () => fireEvent.click(button('Cancel'))],
      ['Escape', () => pressEscape()],
    ])('saves nothing when %s follows it', (_, close) => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      const writes = watchWrites();
      fireEvent.click(randomButton());
      close();
      expect(dialog().open).toBe(false);
      expect(writes).toEqual([]);
      expect(settings.backgroundColor).toEqual({ r: 29, g: 32, b: 38, a: 1 });
    });

    it('clears invalid hex text and a rejection, so Apply can proceed', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#1D2027'); // rejected: too close to the background
      type('Background colour', '#12');
      expect(blockedReason()).not.toBeNull();
      expect(applyDisabled()).toBe(true);
      fireEvent.click(randomButton());
      expect(blockedReason()).toBeNull();
      expect(applyDisabled()).toBe(false);
      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
    });

    it('is not announced for Reset', () => {
      savePair(DARK_STELA.background, DARK_STELA.glyph);
      renderPanel();
      openDialog();
      type('Glyph colour', '#FFFFFF');
      fireEvent.click(button('Reset'));
      expect(randomAnnouncement().textContent).toBe('');
    });
  });

  describe('the Custom tile’s tooltip', () => {
    it('closes as the dialog opens, does not reopen as focus returns, and follows Apply, never the draft', async () => {
      savePair(WHITE_ON_BLACK.background, WHITE_ON_BLACK.glyph);
      renderPanel();
      const description = () => document.getElementById(customButton().getAttribute('aria-describedby')!)!;
      fireEvent.mouseEnter(customButton());
      await shown(tileTooltip, 'Glyphs: #FFFFFF Background: #000000');

      openDialog();
      await vi.waitFor(() => expect(tileTooltip()).toBeNull());
      // Draft edits change neither the description nor the tile
      type('Glyph colour', '#EEDD00');
      expect(textOf(description())).toBe('Glyphs: #FFFFFF Background: #000000');

      fireEvent.click(button('Apply'));
      expect(dialog().open).toBe(false);
      expect(document.activeElement).toBe(customButton());
      expect(textOf(description())).toBe('Glyphs: #EEDD00 Background: #000000');
      // Give a tooltip time to open, if the returned focus wrongly opened it
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(tileTooltip()).toBeNull();

      fireEvent.mouseEnter(customButton());
      await shown(tileTooltip, 'Glyphs: #EEDD00 Background: #000000');
    });

    // CP3c remediation: in Chrome and Firefox, dialog.close() itself returns focus to the element
    // focused before it opened, before the `close` event (and so closeDialog) runs. happy-dom does
    // not, so that restoration is modelled here explicitly
    it.each([
      ['Escape', () => pressEscape()],
      ['Cancel', () => fireEvent.click(button('Cancel'))],
    ])('stays closed when the browser returns focus to the tile before the close event (%s), then works again', async (_, close) => {
      savePair(WHITE_ON_BLACK.background, WHITE_ON_BLACK.glyph);
      renderPanel();
      openDialog();
      const element = dialog();
      const nativeClose = element.close.bind(element);
      const order: string[] = [];
      vi.spyOn(element, 'close').mockImplementation((returnValue?: string) => {
        customButton().focus(); // the browser's own restoration, inside close()
        order.push(`focus restored: ${document.activeElement === customButton()}`);
        nativeClose(returnValue);
      });
      element.addEventListener('close', () => order.push('close event'));

      close();
      expect(dialog().open).toBe(false);
      expect(order).toEqual(['focus restored: true', 'close event']);
      expect(document.activeElement).toBe(customButton());
      // Give a tooltip time to open, if either focus wrongly opened it
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(tileTooltip()).toBeNull();

      // Once the dialog is closed, the user's own keyboard focus and hover show it again
      act(() => customButton().blur());
      act(() => customButton().focus());
      await shown(tileTooltip, 'Glyphs: #FFFFFF Background: #000000');
      act(() => customButton().blur());
      await vi.waitFor(() => expect(tileTooltip()).toBeNull());
      fireEvent.mouseEnter(customButton());
      await shown(tileTooltip, 'Glyphs: #FFFFFF Background: #000000');
    });
  });
});
