// @vitest-environment happy-dom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMaterialDraft, type MaterialDraftEditor, type Role } from '@hooks/useMaterialDraft';
import { nearestValidColor } from '@utils/contrastRegions';
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { hsvToRgb } from '@utils/hsv';
import { CUSTOM_MIN_CONTRAST, formatHexColor, materialContrast, parseHexColor, type Material } from '@utils/materials';
import { randomMaterial } from '@utils/randomMaterial';
import { useHintTooltip } from '@hooks/useHintTooltip';
import MaterialColorEditor, { RandomColours } from './MaterialColorEditor';

vi.mock('@utils/contrastRegions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/contrastRegions')>();
  return { ...actual, nearestValidColor: vi.fn(actual.nearestValidColor) };
});

// The real random material, unless a test gives the pair it returns
vi.mock('@utils/randomMaterial', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/randomMaterial')>();
  return { ...actual, randomMaterial: vi.fn(actual.randomMaterial) };
});
const random = vi.mocked(randomMaterial);

const adjuster = vi.mocked(nearestValidColor);
let actualNearestValidColor: typeof nearestValidColor;
beforeAll(async () => {
  actualNearestValidColor = (await vi.importActual<typeof import('@utils/contrastRegions')>('@utils/contrastRegions'))
    .nearestValidColor;
});

const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const NAVY: RgbColor = { r: 0, g: 0, b: 128 }; // HSV 240, 100, 50 (50.2)
/** Navy on white: the background field starts at hue 240 */
const NAVY_ON_WHITE: Material = { background: NAVY, glyph: WHITE };
/** Light grey under black: each field has a low proposal one range step away */
const GREY_UNDER_BLACK: Material = { background: { r: 200, g: 200, b: 200 }, glyph: BLACK };
const LEGENDS: Record<Role, string> = { background: 'Background colour', glyph: 'Glyph colour' };
const TOGGLE_LABEL = 'Adjust to meet contrast';
// Changed deliberately in UI-15 S5b (CP3 follow-up): the adjustment can shift the hue slightly.
// Changed deliberately again in the CP3c refinements (2026-11-30): when it applies, and how
const TOGGLE_HINT =
  'When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum.';
const HEX_ERROR = 'Enter six hexadecimal digits, such as #1A2B3C.';

// A manual frame queue, as in the hook's and ColorField's tests
interface QueuedFrame {
  handle: number;
  callback: FrameRequestCallback;
  cancelled: boolean;
  ran: boolean;
}
let frames: QueuedFrame[] = [];
const requestFrame = vi.fn((callback: FrameRequestCallback) => {
  const handle = frames.length + 1;
  frames.push({ handle, callback, cancelled: false, ran: false });
  return handle;
});
const cancelFrame = vi.fn((handle: number) => {
  const frame = frames.find((f) => f.handle === handle);
  if (frame) frame.cancelled = true;
});
const flushFrames = () =>
  act(() => {
    for (const frame of frames.filter((f) => !f.cancelled && !f.ran)) {
      frame.ran = true;
      frame.callback(0);
    }
  });

/** An adjuster that returns black or white, whichever meets 3:1 against the reference */
const blackOrWhite = (_: RgbColor, reference: RgbColor) => (contrastRatio(BLACK, reference) >= 3 ? BLACK : WHITE);

beforeEach(() => {
  frames = [];
  requestFrame.mockClear();
  cancelFrame.mockClear();
  vi.stubGlobal('requestAnimationFrame', requestFrame);
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
  adjuster.mockReset();
  adjuster.mockImplementation(actualNearestValidColor);
  random.mockClear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type ProposeArgs = Parameters<MaterialDraftEditor['propose']>;

/**
 * As the dialog mounts them (CP3c refinements): Random colours, which it places over its preview,
 * then the editor, sharing one hint tooltip, rendered once
 */
function EditorWithHints(props: { editor: MaterialDraftEditor; onUnresolvedInputChange?: (role: Role, unresolved: boolean) => void }) {
  const hintTooltip = useHintTooltip();
  return (
    <>
      <RandomColours editor={props.editor} hintTooltip={hintTooltip} />
      <MaterialColorEditor {...props} hintTooltip={hintTooltip} />
      {hintTooltip.tooltip}
    </>
  );
}

/** The editor on its own draft; every proposal the fields make is recorded */
function Harness({
  initial,
  onEditor,
  proposals,
}: {
  initial: Material;
  onEditor: (e: MaterialDraftEditor) => void;
  proposals: ProposeArgs[];
}) {
  const editor = useMaterialDraft(initial);
  onEditor(editor);
  const recorded: MaterialDraftEditor = {
    ...editor,
    propose: (...args) => {
      proposals.push(args);
      return editor.propose(...args);
    },
  };
  return <EditorWithHints editor={recorded} />;
}

/** As the dialog will: the draft and editor are mounted only while open, from the applied pair */
function Session(props: { open: boolean; applied: Material; onEditor: (e: MaterialDraftEditor) => void }) {
  return props.open ? <Harness initial={props.applied} onEditor={props.onEditor} proposals={[]} /> : null;
}

const setup = (initial: Material = NAVY_ON_WHITE, { strict = false } = {}) => {
  let editor: MaterialDraftEditor | null = null;
  const proposals: ProposeArgs[] = [];
  const harness = <Harness initial={initial} proposals={proposals} onEditor={(e) => (editor = e)} />;
  const view = render(strict ? <StrictMode>{harness}</StrictMode> : harness);
  return { ...view, proposals, editor: () => editor as unknown as MaterialDraftEditor };
};

const toggle = () => screen.getByRole('switch', { name: TOGGLE_LABEL });
const field = (role: Role) => screen.getByRole('group', { name: LEGENDS[role] });
const slider = (role: Role, name: 'Hue' | 'Saturation' | 'Brightness') =>
  within(field(role)).getByRole('slider', { name }) as HTMLInputElement;
const hex = (role: Role) => within(field(role)).getByRole('textbox', { name: 'Hex' }) as HTMLInputElement;
const live = (role: Role) => within(field(role)).getByRole('status');
const statusLine = (role: Role) => field(role).querySelector('[data-status-line]')!;
const hexErrorElement = (role: Role) => field(role).querySelector<HTMLElement>('[id$="-hex-error"]');
const values = (role: Role) => [slider(role, 'Hue').value, slider(role, 'Saturation').value, slider(role, 'Brightness').value];

const move = (role: Role, name: 'Hue' | 'Saturation' | 'Brightness', value: number) =>
  fireEvent.change(slider(role, name), { target: { value: String(value) } });
const type = (role: Role, text: string) => fireEvent.change(hex(role), { target: { value: text } });
const focus = (element: HTMLElement) => act(() => element.focus());
const blur = (element: HTMLElement) => act(() => element.blur());

const REJECTED: Record<Role, string> = {
  background: 'Not applied: below 3:1 against the glyph colour.',
  glyph: 'Not applied: below 3:1 against the background colour.',
};

describe('MaterialColorEditor: structure', () => {
  it('has one shared switch, labelled and described as approved, off, before both colour fields', () => {
    setup();
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(1);
    const adjust = screen.getByRole('switch', { name: TOGGLE_LABEL, description: TOGGLE_HINT });
    expect(adjust.getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById(adjust.getAttribute('aria-describedby')!)?.textContent).toBe(TOGGLE_HINT);
    // Changed deliberately in UI-15 S5b (CP3c): the hint is shown in a tooltip, and kept in the
    // page only as the switch's description, visually hidden
    expect(document.getElementById(adjust.getAttribute('aria-describedby')!)!.closest('.sr-only')).not.toBeNull();

    // Changed deliberately after CP3b, by the user: the glyph colour first, then the background
    expect(screen.getAllByRole('group').map((g) => g.querySelector('legend')?.textContent)).toEqual([
      'Glyph colour',
      'Background colour',
    ]);
    expect(field('glyph').compareDocumentPosition(field('background')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const role of ['background', 'glyph'] as const) {
      // The switch comes first in document (and so reading and Tab) order
      expect(adjust.compareDocumentPosition(field(role)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  // Changed deliberately in the CP3c refinements (2026-11-30): Random colours, now over the
  // dialog's preview, comes before the switch (it followed it)
  it('takes focus in the approved order: Random colours, the switch, then the glyph’s controls, then the background’s', () => {
    const { container } = setup();
    // Document order is Tab order: nothing has a positive tabindex, and the information icons
    // are not focusable (checked with real keys in CP5)
    const focusables = [...container.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')];
    expect(focusables.some((el) => Number(el.getAttribute('tabindex')) > 0)).toBe(false);
    const names = focusables.map((el) => {
      const group = el.closest('fieldset')?.querySelector('legend')?.textContent;
      const name = el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent;
      return group ? `${group}: ${name}` : name;
    });
    expect(names).toEqual([
      'Random colours',
      TOGGLE_LABEL,
      'Glyph colour: Hue',
      'Glyph colour: Saturation',
      'Glyph colour: Brightness',
      'Glyph colour: Hex',
      'Background colour: Hue',
      'Background colour: Saturation',
      'Background colour: Brightness',
      'Background colour: Hex',
    ]);
    expect(container.querySelectorAll('[data-hint-icon]')).toHaveLength(7);
    for (const icon of container.querySelectorAll('[data-hint-icon]')) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.hasAttribute('tabindex')).toBe(false);
      expect(icon.closest('button, label')).toBeNull();
    }
  });

  it('shows the draft in both fields', () => {
    setup(GREY_UNDER_BLACK);
    expect(hex('background').value).toBe('#C8C8C8');
    expect(hex('glyph').value).toBe('#000000');
  });
});

describe('MaterialColorEditor: fresh mount', () => {
  it('each opening starts with the switch off and the pair applied at that moment as its baseline', () => {
    let editor: MaterialDraftEditor | null = null;
    const onEditor = (e: MaterialDraftEditor) => (editor = e);
    const { rerender } = render(<Session open applied={NAVY_ON_WHITE} onEditor={onEditor} />);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    move('background', 'Hue', 200); // an edit in this session, accepted at once
    expect(values('background')[0]).toBe('200');
    expect((editor as unknown as MaterialDraftEditor).draft.background).not.toEqual(NAVY);

    rerender(<Session open={false} applied={NAVY_ON_WHITE} onEditor={onEditor} />);
    expect(screen.queryByRole('switch')).toBeNull();
    rerender(<Session open={false} applied={GREY_UNDER_BLACK} onEditor={onEditor} />); // the applied pair changes
    rerender(<Session open applied={GREY_UNDER_BLACK} onEditor={onEditor} />);

    expect(toggle().getAttribute('aria-checked')).toBe('false');
    const current = editor as unknown as MaterialDraftEditor;
    expect(current.adjust).toBe(false);
    expect(current.baseline).toEqual(GREY_UNDER_BLACK);
    expect(current.draft).toEqual(GREY_UNDER_BLACK);
    expect(hex('background').value).toBe('#C8C8C8');
    expect(hex('glyph').value).toBe('#000000');
    expect(statusLine('background').textContent).toBe('');
  });
});

describe('MaterialColorEditor: the shared switch', () => {
  it('on: a low proposal from either field waits for its frame and is adjusted; off: rejected without the adjuster', () => {
    adjuster.mockImplementation(blackOrWhite);
    setup(GREY_UNDER_BLACK);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');

    // Background: dark grey under black
    move('background', 'Brightness', 10);
    expect(adjuster).not.toHaveBeenCalled();
    expect(statusLine('background').textContent).toBe('');
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(statusLine('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');
    expect(hex('background').value).toBe('#FFFFFF');

    // Glyph: white over the (now white) background
    move('glyph', 'Brightness', 100);
    expect(adjuster).toHaveBeenCalledTimes(1);
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(2);
    expect(statusLine('glyph').textContent).toBe('Adjusted to #000000 to meet 3:1.');

    // Off: the same kind of proposals are rejected at once in both fields
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    const requested = requestFrame.mock.calls.length;
    move('background', 'Brightness', 10);
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    expect(hex('background').value).toBe('#FFFFFF');
    move('glyph', 'Brightness', 100);
    expect(statusLine('glyph').textContent).toBe(REJECTED.glyph);
    expect(hex('glyph').value).toBe('#000000');
    flushFrames();
    expect(requestFrame.mock.calls.length).toBe(requested);
    expect(adjuster).toHaveBeenCalledTimes(2);
  });

  it('switching off before the frame rejects the waiting proposal: no adjustment, no commit, and only the rejection is announced', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    fireEvent.click(toggle()); // on
    const draft = editor().draft;

    move('background', 'Brightness', 10); // dark grey under black: waits for its frame
    expect(requestFrame).toHaveBeenCalledTimes(1);
    const { handle } = frames[0];

    fireEvent.click(toggle()); // off, through the rendered switch, before the frame runs
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(editor().adjust).toBe(false);
    expect(cancelFrame).toHaveBeenCalledWith(handle);
    flushFrames(); // the cancelled frame does not run

    expect(adjuster).not.toHaveBeenCalled();
    expect(editor().draft).toBe(draft); // nothing committed
    expect(hex('background').value).toBe('#C8C8C8');
    expect(values('background')).toEqual(['0', '0', '78']);
    expect(editor().status.background).toMatchObject({ outcome: 'rejected', source: 'range' });
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    // The range interaction has not ended: nothing is announced yet
    expect(live('background').textContent).toBe('');
    expect(live('glyph').textContent).toBe('');

    // When it ends, the rejection (the field's latest outcome) is announced once; never an adjustment
    fireEvent.pointerUp(slider('background', 'Brightness'));
    expect(live('background').textContent).toBe(REJECTED.background);
    expect(live('glyph').textContent).toBe('');
  });

  it('switching never changes the draft and writes nothing to storage', () => {
    // Spied on the localStorage object the application calls, as the settings tests do
    const setItem = vi.spyOn(localStorage, 'setItem');
    const removeItem = vi.spyOn(localStorage, 'removeItem');
    try {
      const { editor } = setup(GREY_UNDER_BLACK);
      const draft = editor().draft;
      fireEvent.click(toggle());
      fireEvent.click(toggle());
      fireEvent.click(toggle());
      expect(editor().adjust).toBe(true);
      expect(editor().draft).toBe(draft);
      expect(hex('background').value).toBe('#C8C8C8');
      expect(hex('glyph').value).toBe('#000000');
      expect(statusLine('background').textContent).toBe('');
      expect(statusLine('glyph').textContent).toBe('');
      expect(setItem).not.toHaveBeenCalled();
      expect(removeItem).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(0);

      // Control: the spies do observe writes and removals on that object
      localStorage.setItem('control', '1');
      localStorage.removeItem('control');
      expect(setItem).toHaveBeenCalledExactlyOnceWith('control', '1');
      expect(removeItem).toHaveBeenCalledExactlyOnceWith('control');
    } finally {
      setItem.mockRestore();
      removeItem.mockRestore();
    }
  });
});

describe('MaterialColorEditor: one proposal path', () => {
  it.each([false, true])('adjust %s: hex and range proposals both go through the draft and settle alike', (adjust) => {
    adjuster.mockImplementation(blackOrWhite);
    const { proposals, editor } = setup(GREY_UNDER_BLACK);
    if (adjust) fireEvent.click(toggle());
    const expected = adjust ? 'Adjusted to #FFFFFF to meet 3:1.' : REJECTED.background;
    const outcome = adjust ? 'adjusted' : 'rejected';

    // Hex
    focus(hex('background'));
    type('background', '#1A1A1A');
    flushFrames();
    expect(statusLine('background').textContent).toBe(expected);
    const hexStatus = editor().status.background!;
    expect(hexStatus).toMatchObject({ source: 'hex', outcome, proposal: parseHexColor('#1A1A1A') });
    blur(hex('background'));
    expect(proposals).toHaveLength(1);
    expect(proposals[0].slice(0, 3)).toEqual(['background', parseHexColor('#1A1A1A'), 'hex']);

    // Range: from the accepted colour (grey or white), brightness 10 is the same dark grey
    move('background', 'Brightness', 10);
    flushFrames();
    // The status now comes from the range proposal, not the earlier hex one with the same text
    expect(editor().status.background).toMatchObject({
      source: 'range',
      outcome,
      proposal: hsvToRgb({ h: 0, s: 0, v: 10 }),
    });
    expect(editor().status.background!.id).toBeGreaterThan(hexStatus.id);
    expect(statusLine('background').textContent).toBe(expected);
    expect(proposals).toHaveLength(2);
    expect(proposals[1].slice(0, 3)).toEqual(['background', hsvToRgb({ h: 0, s: 0, v: 10 }), 'range']);
    expect(adjuster).toHaveBeenCalledTimes(adjust ? 2 : 0);
  });
});

describe('MaterialColorEditor: reset synchronisation', () => {
  it('after resetToBaseline both fields, still mounted, show the restored pair with a fresh state; the switch is kept', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(NAVY_ON_WHITE);
    fireEvent.click(toggle()); // adjustment on

    move('background', 'Hue', 200); // accepted at once: memory hue 200, a status
    expect(statusLine('background').textContent).not.toBe('');

    focus(hex('glyph'));
    type('glyph', '#12');
    fireEvent.keyDown(hex('glyph'), { key: 'Enter' }); // an error, kept after blur
    blur(hex('glyph'));
    expect(hex('glyph').getAttribute('aria-invalid')).toBe('true');
    expect(live('glyph').textContent).toBe(HEX_ERROR);

    move('glyph', 'Brightness', 30); // dark grey over the dark blue: waits
    fireEvent.pointerUp(slider('glyph', 'Brightness')); // awaiting its settlement
    expect(frames.filter((f) => !f.cancelled && !f.ran)).toHaveLength(1);

    const nodes = { background: hex('background'), glyph: hex('glyph'), hue: slider('background', 'Hue') };
    focus(nodes.hue);
    act(() => editor().resetToBaseline());
    flushFrames();

    // The waiting proposal never ran, applied or announced
    expect(adjuster).not.toHaveBeenCalled();
    expect(editor().draft).toEqual(NAVY_ON_WHITE);
    // Both fields stay mounted; focus is kept
    expect(hex('background')).toBe(nodes.background);
    expect(hex('glyph')).toBe(nodes.glyph);
    expect(document.activeElement).toBe(nodes.hue);
    // The restored pair, with no error, status or announcement
    expect(values('background')).toEqual(['240', '100', '50']);
    expect(values('glyph')).toEqual(['0', '0', '100']);
    expect(hex('background').value).toBe('#000080');
    expect(hex('glyph').value).toBe('#FFFFFF');
    for (const role of ['background', 'glyph'] as const) {
      expect(hex(role).getAttribute('aria-invalid')).toBe('false');
      expect(hexErrorElement(role)).toBeNull();
      expect(statusLine(role).textContent).toBe('');
      expect(live(role).textContent).toBe('');
    }
    // The switch is unchanged by Reset
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(editor().adjust).toBe(true);

    // Fresh memory: a move to grey keeps the restored colour's hue (240), not the edited 200
    move('background', 'Saturation', 0);
    expect(hex('background').value).toBe('#808080');
    expect(values('background')).toEqual(['240', '0', '50']);
  });
});

describe('MaterialColorEditor: Strict Mode', () => {
  it('the switch, an adjusted proposal and a reset all work', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK, { strict: true });
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');

    move('background', 'Brightness', 10);
    fireEvent.pointerUp(slider('background', 'Brightness'));
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(hex('background').value).toBe('#FFFFFF');
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');

    act(() => editor().resetToBaseline());
    expect(hex('background').value).toBe('#C8C8C8');
    expect(statusLine('background').textContent).toBe('');
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });
});

describe('MaterialColorEditor: pointer surface', () => {
  const BOX = { left: 0, top: 0, width: 200, height: 100 };
  const MOUSE = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 } as const;
  const surface = (role: Role) => field(role).querySelector<HTMLElement>('[data-color-surface]')!;
  const marker = (role: Role) => surface(role).querySelector<HTMLElement>('[data-color-marker]')!;
  const at = (s: number, v: number) => ({ clientX: (s / 100) * BOX.width, clientY: (1 - v / 100) * BOX.height });
  const markerAt = (role: Role) => [parseFloat(marker(role).style.left), parseFloat(marker(role).style.top)];

  it('through the real switch: a drag into the invalid region is adjusted when on, rejected when switched off mid-drag', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    surface('background').getBoundingClientRect = () => new DOMRect(BOX.left, BOX.top, BOX.width, BOX.height);
    fireEvent.click(toggle()); // on

    // On: the dark grey under black waits, and is adjusted to white in its frame
    fireEvent.pointerDown(surface('background'), { ...MOUSE, ...at(0, 10) });
    const [left, top] = markerAt('background'); // still the light grey
    expect(left).toBe(0);
    expect(top).toBeCloseTo(100 - (200 / 255) * 100, 9);
    fireEvent.pointerUp(surface('background'), MOUSE);
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(hex('background').value).toBe('#FFFFFF');
    expect(markerAt('background')).toEqual([0, 0]);
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');

    // Switched off during a drag, before the frame: rejected; nothing applied or adjusted
    fireEvent.pointerDown(surface('background'), { ...MOUSE, ...at(0, 10) });
    fireEvent.click(toggle()); // off
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(editor().draft.background).toEqual(WHITE);
    expect(hex('background').value).toBe('#FFFFFF');
    expect(markerAt('background')).toEqual([0, 0]);
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.'); // the drag has not ended

    // A rejected move in reject mode, then the end: the rejection is announced once
    fireEvent.pointerMove(surface('background'), { ...MOUSE, ...at(0, 5) });
    fireEvent.pointerUp(surface('background'), MOUSE);
    expect(live('background').textContent).toBe(REJECTED.background);
    const spoken = live('background').firstElementChild;
    fireEvent.lostPointerCapture(surface('background'), MOUSE);
    expect(live('background').firstElementChild).toBe(spoken);
  });
});

describe('MaterialColorEditor: unresolved hex text (UI-15 S5b, CP2)', () => {
  function Reporting({ onChange }: { onChange: (role: Role, unresolved: boolean) => void }) {
    const editor = useMaterialDraft(NAVY_ON_WHITE);
    return <EditorWithHints editor={editor} onUnresolvedInputChange={onChange} />;
  }

  it('passes each colour’s unresolved hex text on with its role', () => {
    const onChange = vi.fn();
    render(<Reporting onChange={onChange} />);
    type('glyph', '#12');
    expect(onChange.mock.calls).toEqual([['glyph', true]]);
    type('background', 'xyz');
    type('glyph', '#123456');
    expect(onChange.mock.calls).toEqual([
      ['glyph', true],
      ['background', true],
      ['glyph', false],
    ]);
  });

  it('works without the callback', () => {
    setup();
    expect(() => type('glyph', '#12')).not.toThrow();
    expect(hex('glyph').value).toBe('#12');
  });
});

describe('MaterialColorEditor: hints (UI-15 S5b, CP3c)', () => {
  const HINTS = {
    Hue: 'The colour itself, such as red, yellow, green or blue, as a position around the colour wheel.',
    Saturation: 'How vivid the colour is, from grey to full colour.',
    Brightness: 'How light or dark the colour is, from black to its brightest.',
  } as const;
  const RANDOM_HINT = 'Random glyph and background colours with at least 3:1 contrast.';
  const tooltip = () => screen.queryByRole('tooltip');
  const iconOf = (control: HTMLInputElement) => control.labels![0].parentElement!.querySelector<HTMLElement>('[data-hint-icon]')!;

  it('describes the switch, Random colours and each range by its hint, keeping their names', () => {
    setup();
    expect(screen.getByRole('switch', { name: TOGGLE_LABEL, description: TOGGLE_HINT })).toBe(toggle());
    expect(screen.getByRole('button', { name: 'Random colours', description: RANDOM_HINT })).not.toBeNull();
    for (const role of ['glyph', 'background'] as const) {
      for (const name of ['Hue', 'Saturation', 'Brightness'] as const) {
        expect(within(field(role)).getByRole('slider', { name, description: HINTS[name] })).toBe(slider(role, name));
        // The label's text alone is the range's name: the icon is outside it
        expect(slider(role, name).labels![0].textContent).toBe(name);
      }
    }
    // Present whether or not a tooltip is open
    expect(tooltip()).toBeNull();
  });

  it('shows a range’s hint while its label or icon is hovered, placed on the icon, never taking the pointer', async () => {
    setup();
    const range = slider('glyph', 'Saturation');
    fireEvent.mouseEnter(range.labels![0]);
    await vi.waitFor(() => expect(tooltip()?.textContent).toBe(HINTS.Saturation));
    // Anchored on the decorative icon, so the range is not described a second time
    await vi.waitFor(() => expect(iconOf(range).getAttribute('aria-describedby')).toBe(tooltip()!.id));
    expect(range.getAttribute('aria-describedby')).not.toContain(tooltip()!.id);
    expect(tooltip()!.className).not.toMatch(/clickable/);
    // Moving the range still works with the tooltip open
    move('glyph', 'Saturation', 0);
    expect(slider('glyph', 'Saturation').value).toBe('0');

    fireEvent.mouseLeave(range.labels![0]);
    await vi.waitFor(() => expect(tooltip()).toBeNull());
    fireEvent.mouseEnter(iconOf(slider('background', 'Hue')));
    await vi.waitFor(() => expect(tooltip()?.textContent).toBe(HINTS.Hue));
  });

  describe('the switch’s hint on hover: its label and icon only (CP3c refinements, 2026-11-30)', () => {
    const toggleLabel = () => screen.getByText(TOGGLE_LABEL, { selector: 'label' });
    /** The label and its icon together: the hover area */
    const labelArea = () => toggleLabel().parentElement!;
    const toggleIcon = () => labelArea().querySelector<HTMLElement>('[data-hint-icon]')!;

    it('opens on hovering the label, and closes on leaving it', async () => {
      setup();
      expect(labelArea().contains(toggle())).toBe(false);
      fireEvent.mouseEnter(toggleLabel());
      await vi.waitFor(() => expect(tooltip()?.textContent).toBe(TOGGLE_HINT));
      // Placed on the icon, so the switch is described once, by its own description
      await vi.waitFor(() => expect(toggleIcon().getAttribute('aria-describedby')).toBe(tooltip()!.id));
      fireEvent.mouseLeave(labelArea());
      await vi.waitFor(() => expect(tooltip()).toBeNull());
      // The switch itself is unchanged: off, and a click turns it on
      fireEvent.click(toggle());
      expect(toggle().getAttribute('aria-checked')).toBe('true');
    });

    it('opens on hovering the information icon', async () => {
      setup();
      fireEvent.mouseEnter(toggleIcon());
      await vi.waitFor(() => expect(tooltip()?.textContent).toBe(TOGGLE_HINT));
    });

    it('does not open on hovering the switch itself', async () => {
      setup();
      fireEvent.mouseEnter(toggle());
      fireEvent.mouseMove(toggle());
      // Give a tooltip time to open, if one wrongly would
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(tooltip()).toBeNull();
    });

    it('closes when the pointer moves from the label onto the switch', async () => {
      setup();
      fireEvent.mouseEnter(toggleLabel());
      // Shown, not only rendered: react-tooltip shows it 10 ms after rendering it, and a close
      // before then can leave it rendered, closing, in this test DOM
      await vi.waitFor(() => {
        expect(tooltip()?.textContent).toBe(TOGGLE_HINT);
        expect(tooltip()!.className).toContain('react-tooltip__show');
      });
      fireEvent.mouseLeave(labelArea(), { relatedTarget: toggle() });
      fireEvent.mouseEnter(toggle(), { relatedTarget: labelArea() });
      await vi.waitFor(() => expect(tooltip()).toBeNull());
    });
  });

  it('shows a hint on keyboard focus of the switch, Random colours and a range; Escape closes only the tooltip', async () => {
    setup();
    focus(toggle());
    await vi.waitFor(() => expect(tooltip()?.textContent).toBe(TOGGLE_HINT));
    focus(screen.getByRole('button', { name: 'Random colours' }));
    await vi.waitFor(() => expect(tooltip()?.textContent).toBe(RANDOM_HINT));
    focus(slider('background', 'Brightness'));
    await vi.waitFor(() => expect(tooltip()?.textContent).toBe(HINTS.Brightness));
    // Shown, not only rendered: react-tooltip shows it 10 ms after rendering it
    await vi.waitFor(() => expect(tooltip()!.className).toContain('react-tooltip__show'));

    // Escape is cancelled, so the dialog around the editor receives no close request
    expect(fireEvent.keyDown(slider('background', 'Brightness'), { key: 'Escape' })).toBe(false);
    await vi.waitFor(() => expect(tooltip()).toBeNull());
    expect(document.activeElement).toBe(slider('background', 'Brightness'));
    // With no tooltip open, Escape is left alone
    expect(fireEvent.keyDown(slider('background', 'Brightness'), { key: 'Escape' })).toBe(true);
    blur(slider('background', 'Brightness'));
  });
});

describe('MaterialColorEditor: Random colours (UI-15 S5b, CP3c)', () => {
  /** #123456 under #FAF0C8: about 11:1 */
  const PAIR: Material = { background: { r: 0x12, g: 0x34, b: 0x56 }, glyph: { r: 0xfa, g: 0xf0, b: 0xc8 } };
  /** #FFFFFF under #090B0E */
  const OTHER: Material = { background: { r: 9, g: 11, b: 14 }, glyph: WHITE };
  const randomButton = () => screen.getByRole('button', { name: 'Random colours' });
  /** Random colours' own live region, by its marker (CP3c refinements: no longer inside the editor) */
  const randomLive = () => document.querySelector<HTMLElement>('[data-random-announcement]')!;

  it('replaces both colours in one replacement, keeping the adjustment setting', () => {
    const { editor } = setup();
    fireEvent.click(toggle());
    const replacement = editor().replacementId;
    random.mockReturnValueOnce(PAIR);
    fireEvent.click(randomButton());
    expect(random).toHaveBeenCalledTimes(1);
    expect(editor().draft).toEqual(PAIR);
    expect(editor().replacementId).toBe(replacement + 1);
    expect([hex('glyph').value, hex('background').value]).toEqual(['#FAF0C8', '#123456']);
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(editor().adjust).toBe(true);
  });

  it('always gives a pair meeting 3:1 with the real generator', () => {
    const { editor } = setup();
    for (let i = 0; i < 25; i++) {
      fireEvent.click(randomButton());
      expect(materialContrast(editor().draft)).toBeGreaterThanOrEqual(CUSTOM_MIN_CONTRAST);
    }
    expect(adjuster).not.toHaveBeenCalled();
  });

  it('supersedes a proposal waiting for its adjustment, which never commits', () => {
    const { editor } = setup();
    fireEvent.click(toggle());
    move('glyph', 'Brightness', 30); // a grey too dark against navy: waits for its frame
    expect(frames.filter((f) => !f.cancelled)).toHaveLength(1);
    random.mockReturnValueOnce(PAIR);
    fireEvent.click(randomButton());
    flushFrames();
    expect(editor().draft).toEqual(PAIR);
    expect(adjuster).not.toHaveBeenCalled();
    expect(editor().status).toEqual({ background: null, glyph: null });
    expect(statusLine('glyph').textContent).toBe('');
  });

  it('clears a rejection, and invalid hex text with its error, reporting it resolved', () => {
    const reports: [Role, boolean][] = [];
    let current: MaterialDraftEditor | null = null;
    function Reporting({ onEditor }: { onEditor: (e: MaterialDraftEditor) => void }) {
      const editor = useMaterialDraft(NAVY_ON_WHITE);
      onEditor(editor);
      return <EditorWithHints editor={editor} onUnresolvedInputChange={(role, unresolved) => reports.push([role, unresolved])} />;
    }
    render(<Reporting onEditor={(e) => (current = e)} />);
    type('glyph', '#000020'); // too dark against navy, adjustment off: rejected
    expect(statusLine('glyph').textContent).toBe(REJECTED.glyph);
    focus(hex('background'));
    type('background', '#12');
    blur(hex('background'));
    expect(hexErrorElement('background')?.textContent).toBe(HEX_ERROR);
    expect(reports).toEqual([['background', true]]);

    random.mockReturnValueOnce(PAIR);
    fireEvent.click(randomButton());
    expect(current!.draft).toEqual(PAIR);
    expect(statusLine('glyph').textContent).toBe('');
    expect(hexErrorElement('background')).toBeNull();
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hex('background').value).toBe('#123456');
    expect(reports).toEqual([
      ['background', true],
      ['background', false],
    ]);
  });

  it('announces each new pair once, and nothing for another replacement', () => {
    const { editor } = setup();
    expect(randomLive().textContent).toBe('');
    random.mockReturnValueOnce(PAIR);
    fireEvent.click(randomButton());
    expect(randomLive().textContent).toBe('Random colours: glyph #FAF0C8, background #123456.');
    const spoken = randomLive().firstElementChild;
    random.mockReturnValueOnce(OTHER);
    fireEvent.click(randomButton());
    expect(randomLive().textContent).toBe(
      `Random colours: glyph ${formatHexColor(OTHER.glyph)}, background ${formatHexColor(OTHER.background)}.`
    );
    expect(randomLive().children).toHaveLength(1);
    expect(randomLive().firstElementChild).not.toBe(spoken);
    // Reset is not announced here: the region keeps its last announcement, not spoken again
    const last = randomLive().firstElementChild;
    act(() => editor().resetToBaseline());
    expect(randomLive().firstElementChild).toBe(last);
  });
});
