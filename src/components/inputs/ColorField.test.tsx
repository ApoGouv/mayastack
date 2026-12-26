// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMaterialDraft, type MaterialDraftEditor, type Role } from '@hooks/useMaterialDraft';
import { nearestValidColor } from '@utils/contrastRegions';
import { contrastRatio, type RgbColor } from '@utils/guideColors';
import { hsvToRgb, invalidRegionGrid, rgbToHsv } from '@utils/hsv';
import { formatHexColor, type Material } from '@utils/materials';
import ColorField from './ColorField';

vi.mock('@utils/contrastRegions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/contrastRegions')>();
  return { ...actual, nearestValidColor: vi.fn(actual.nearestValidColor) };
});
// The real grid utility, counted, for the overlay's recomputations
vi.mock('@utils/hsv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/hsv')>();
  return { ...actual, invalidRegionGrid: vi.fn(actual.invalidRegionGrid) };
});
const gridSpy = vi.mocked(invalidRegionGrid);

const adjuster = vi.mocked(nearestValidColor);
let actualNearestValidColor: typeof nearestValidColor;
beforeAll(async () => {
  actualNearestValidColor = (await vi.importActual<typeof import('@utils/contrastRegions')>('@utils/contrastRegions'))
    .nearestValidColor;
});

const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };
const NAVY: RgbColor = { r: 0, g: 0, b: 128 }; // HSV 240, 100, 50 (50.2)
/** Navy's unrounded brightness, which a hue move keeps */
const NAVY_V = (128 / 255) * 100;
/** Navy on white: the background field starts at hue 240 */
const NAVY_ON_WHITE: Material = { background: NAVY, glyph: WHITE };
/** Light grey under black: used where each field needs a low proposal one step away */
const GREY_UNDER_BLACK: Material = { background: { r: 200, g: 200, b: 200 }, glyph: BLACK };
const LEGENDS: Record<Role, string> = { background: 'Background colour', glyph: 'Glyph colour' };
const HEX_ERROR = 'Enter six hexadecimal digits, such as #1A2B3C.';

// A manual frame queue, as in the hook's tests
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type ProposeArgs = Parameters<MaterialDraftEditor['propose']>;

/** Both fields on one shared draft; every proposal and withdrawal the fields make is recorded */
function Harness({
  initial,
  onEditor,
  proposals,
  withdrawals,
}: {
  initial: Material;
  onEditor: (e: MaterialDraftEditor) => void;
  proposals: ProposeArgs[];
  withdrawals: { id: number; withdrawn: boolean }[];
}) {
  const editor = useMaterialDraft(initial);
  onEditor(editor);
  const recorded: MaterialDraftEditor = {
    ...editor,
    propose: (...args) => {
      proposals.push(args);
      return editor.propose(...args);
    },
    withdraw: (id) => {
      const withdrawn = editor.withdraw(id);
      withdrawals.push({ id, withdrawn });
      return withdrawn;
    },
  };
  return (
    <>
      <ColorField role="background" editor={recorded} />
      <ColorField role="glyph" editor={recorded} />
    </>
  );
}

const setup = (initial: Material = NAVY_ON_WHITE) => {
  let editor: MaterialDraftEditor | null = null;
  const proposals: ProposeArgs[] = [];
  const withdrawals: { id: number; withdrawn: boolean }[] = [];
  const view = render(
    <Harness initial={initial} proposals={proposals} withdrawals={withdrawals} onEditor={(e) => (editor = e)} />,
  );
  return { ...view, proposals, withdrawals, editor: () => editor as unknown as MaterialDraftEditor };
};

const field = (role: Role) => screen.getByRole('group', { name: LEGENDS[role] });
const slider = (role: Role, name: 'Hue' | 'Saturation' | 'Brightness') =>
  within(field(role)).getByRole('slider', { name }) as HTMLInputElement;
const hex = (role: Role) => within(field(role)).getByRole('textbox', { name: 'Hex' }) as HTMLInputElement;
const live = (role: Role) => within(field(role)).getByRole('status');
const statusLine = (role: Role) => field(role).querySelector('[data-status-line]')!;
/** The visible error under the hex input (the live region may hold the same text) */
const hexErrorElement = (role: Role) => field(role).querySelector<HTMLElement>('[id$="-hex-error"]');
const values = (role: Role) => [slider(role, 'Hue').value, slider(role, 'Saturation').value, slider(role, 'Brightness').value];

const move = (role: Role, name: 'Hue' | 'Saturation' | 'Brightness', value: number) =>
  fireEvent.change(slider(role, name), { target: { value: String(value) } });
const keyUp = (role: Role, name: 'Hue' | 'Saturation' | 'Brightness', key = 'ArrowRight') =>
  fireEvent.keyUp(slider(role, name), { key });
const type = (role: Role, text: string) => fireEvent.change(hex(role), { target: { value: text } });
const focus = (element: HTMLElement) => act(() => element.focus());
const blur = (element: HTMLElement) => act(() => element.blur());

describe('ColorField: structure', () => {
  it('is a named group with three labelled native ranges, a labelled hex input and one live region', () => {
    setup();
    for (const role of ['background', 'glyph'] as const) {
      const group = field(role);
      expect(group.tagName).toBe('FIELDSET');
      expect(within(group).getByText(LEGENDS[role]).tagName).toBe('LEGEND');
      const sliders = within(group).getAllByRole('slider') as HTMLInputElement[];
      expect(sliders.map((s) => s.labels?.[0]?.textContent)).toEqual(['Hue', 'Saturation', 'Brightness']);
      expect(sliders.map((s) => [s.type, s.min, s.max, s.step])).toEqual([
        ['range', '0', '359', '1'],
        ['range', '0', '100', '1'],
        ['range', '0', '100', '1'],
      ]);
      expect(hex(role).labels?.[0]?.textContent).toBe('Hex');
      expect(within(group).getAllByRole('status')).toHaveLength(1);
      expect(live(role).className).toContain('sr-only');
      // Only native controls take focus: no surface, no custom slider
      const focusable = group.querySelectorAll('input, button, [tabindex]');
      expect(focusable).toHaveLength(4);
      for (const s of sliders) expect(s.className).toContain('focus-ring');
      expect(hex(role).className).toContain('focus-ring-inset');
    }
  });

  it('shows the accepted colour as whole HSV values, with value text and units', () => {
    setup();
    expect(values('background')).toEqual(['240', '100', '50']);
    expect(slider('background', 'Hue').getAttribute('aria-valuetext')).toBe('240 degrees');
    expect(slider('background', 'Saturation').getAttribute('aria-valuetext')).toBe('100 percent');
    expect(slider('background', 'Brightness').getAttribute('aria-valuetext')).toBe('50 percent');
    expect(hex('background').value).toBe('#000080');
    expect(values('glyph')).toEqual(['0', '0', '100']);
    expect(hex('glyph').value).toBe('#FFFFFF');
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(statusLine('background').textContent).toBe('');
    expect(live('background').textContent).toBe('');
  });

  it.each([
    ['just below 360 (359.76)', { r: 255, g: 0, b: 1 }, '0'],
    ['just above 0 (0.24)', { r: 255, g: 1, b: 0 }, '0'],
    ['fractional (145.26)', { r: 10, g: 200, b: 90 }, '145'],
    ['fractional, rounding up (239.76)', { r: 0, g: 1, b: 255 }, '240'],
  ])('normalises a hue %s to Math.round(h) modulo 360', (_, background, expected) => {
    setup({ background, glyph: BLACK });
    expect(slider('background', 'Hue').value).toBe(expected);
    expect(slider('background', 'Hue').getAttribute('aria-valuetext')).toBe(`${expected} degrees`);
  });

  it('remembers the normalised hue, not 360, when the colour becomes grey', () => {
    setup({ background: { r: 255, g: 0, b: 1 }, glyph: BLACK });
    move('background', 'Saturation', 0); // white: valid against black
    expect(values('background')).toEqual(['0', '0', '100']);
    expect(slider('background', 'Hue').getAttribute('aria-valuetext')).toBe('0 degrees');
  });
});

describe('ColorField: ranges', () => {
  it('proposes the HSV colour of a moved range through the shared draft, as a range proposal', () => {
    const { proposals, editor } = setup();
    move('background', 'Hue', 200);
    const expected = hsvToRgb({ h: 200, s: 100, v: NAVY_V });
    expect(proposals.at(-1)?.slice(0, 3)).toEqual(['background', expected, 'range']);
    expect(editor().draft.background).toEqual(expected);
    expect(values('background')).toEqual(['200', '100', '50']);
    expect(hex('background').value).toBe(formatHexColor(expected));
    expect(statusLine('background').textContent).toMatch(/^Accepted #[0-9A-F]{6}\.$/);
  });

  it('keeps the hue at grey and the hue and saturation at black, even when the colour stays the same', () => {
    const { editor } = setup();
    move('background', 'Hue', 200);
    move('background', 'Saturation', 0); // a grey: no hue of its own
    expect(values('background')).toEqual(['200', '0', '50']);
    move('background', 'Brightness', 0); // black: no hue or saturation
    expect(editor().draft.background).toEqual(BLACK);
    expect(values('background')).toEqual(['200', '0', '0']);
    move('background', 'Saturation', 100); // still black, but remembered
    expect(editor().draft.background).toEqual(BLACK);
    expect(values('background')).toEqual(['200', '100', '0']);
    move('background', 'Brightness', 50);
    expect(editor().draft.background).toEqual(hsvToRgb({ h: 200, s: 100, v: 50 }));
    expect(values('background')).toEqual(['200', '100', '50']);
  });

  it('keeps the remembered hue when a grey or black arrives as hex', () => {
    setup();
    move('background', 'Hue', 200);
    focus(hex('background'));
    type('background', '#000000');
    expect(values('background')).toEqual(['200', '100', '0']);
    type('background', '#404040');
    expect(values('background')).toEqual(['200', '0', '25']);
  });

  it('leaves the ranges on the accepted colour after a rejected step, and says why', () => {
    const { editor } = setup();
    move('background', 'Brightness', 100); // blue: valid against white
    move('background', 'Saturation', 0); // white on white: rejected
    expect(editor().draft.background).toEqual({ r: 0, g: 0, b: 255 });
    expect(values('background')).toEqual(['240', '100', '100']);
    expect(statusLine('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(statusLine('glyph').textContent).toBe('');
  });

  it('names the background as the counterpart in the glyph field', () => {
    setup();
    move('glyph', 'Brightness', 10); // near-black glyphs on navy: rejected
    expect(statusLine('glyph').textContent).toBe('Not applied: below 3:1 against the background colour.');
  });

  it('moving the hue keeps the unrounded saturation and brightness: #1A2B3C keeps its largest channel', () => {
    const start = { r: 26, g: 43, b: 60 }; // exactly H 210, S 56.67, V 23.53
    const { s, v } = rgbToHsv(start);
    const { proposals, editor } = setup({ background: start, glyph: WHITE });
    expect(values('background')).toEqual(['210', '57', '24']);

    move('background', 'Hue', 211);
    const proposed = proposals.at(-1)![1];
    expect(proposed).toEqual(hsvToRgb({ h: 211, s, v }));
    expect(Math.max(proposed.r, proposed.g, proposed.b)).toBe(60); // rounded memory would give 61
    expect(editor().draft.background).toEqual(proposed);
    expect(values('background')).toEqual(['211', '57', '24']);
    expect(slider('background', 'Saturation').getAttribute('aria-valuetext')).toBe('57 percent');
    expect(slider('background', 'Brightness').getAttribute('aria-valuetext')).toBe('24 percent');

    // The accepted mixed value is remembered: a second move still uses the unrounded channels
    move('background', 'Hue', 212);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 212, s, v }));
  });

  it('moving the saturation keeps the unrounded hue, while the hue range shows it rounded', () => {
    const start = { r: 10, g: 200, b: 90 }; // H 145.26
    const { h, v } = rgbToHsv(start);
    const { proposals } = setup({ background: start, glyph: BLACK });
    expect(slider('background', 'Hue').value).toBe('145');

    move('background', 'Saturation', 100);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h, s: 100, v }));
    expect(proposals.at(-1)![1]).toEqual({ r: 0, g: 200, b: 84 }); // a rounded hue (145) would give b 83
    expect(slider('background', 'Hue').value).toBe('145');
    expect(slider('background', 'Hue').getAttribute('aria-valuetext')).toBe('145 degrees');
  });
});

describe('ColorField: hex input', () => {
  it.each(['#1a2b3c', '#1A2B3C', '1a2b3c', '1A2B3C'])('proposes %s as hex, keeping the typed text while focused', (text) => {
    const { proposals, editor } = setup();
    focus(hex('background'));
    type('background', text);
    expect(proposals.at(-1)?.slice(0, 3)).toEqual(['background', { r: 26, g: 43, b: 60 }, 'hex']);
    expect(editor().draft.background).toEqual({ r: 26, g: 43, b: 60 });
    expect(hex('background').value).toBe(text);
    expect(live('background').textContent).toBe(''); // not announced while typing
    blur(hex('background'));
    expect(hex('background').value).toBe('#1A2B3C');
    expect(live('background').textContent).toBe('Accepted #1A2B3C.');
  });

  it.each(['#12345', '#1234567', ' #123456', '#123456 ', '##123456', '#12345g', '#1a2b3', '', 'rgb(1, 2, 3)'])(
    'keeps invalid text %j exactly, proposes nothing, and shows the error only on Enter or blur',
    (text) => {
      const { proposals, editor } = setup();
      focus(hex('background'));
      type('background', text);
      expect(hex('background').value).toBe(text);
      expect(proposals).toHaveLength(0);
      expect(hex('background').getAttribute('aria-invalid')).toBe('false');
      expect(hexErrorElement('background')).toBeNull();
      expect(live('background').textContent).toBe('');

      fireEvent.keyDown(hex('background'), { key: 'Enter' });
      expect(hex('background').value).toBe(text);
      expect(hex('background').getAttribute('aria-invalid')).toBe('true');
      const error = hexErrorElement('background')!;
      expect(error.textContent).toBe(HEX_ERROR);
      expect(hex('background').getAttribute('aria-describedby')).toBe(error.id);
      expect(live('background').textContent).toBe(HEX_ERROR);

      blur(hex('background'));
      expect(hex('background').value).toBe(text);
      expect(hex('background').getAttribute('aria-invalid')).toBe('true');
      expect(proposals).toHaveLength(0);
      expect(editor().draft).toEqual(NAVY_ON_WHITE);
    },
  );

  it('does not announce the same error again for unchanged text, but does for changed text', () => {
    setup();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    const first = live('background').firstElementChild;
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(live('background').firstElementChild).toBe(first); // the same node: not announced again
    focus(hex('background'));
    type('background', '#123');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    expect(live('background').firstElementChild).not.toBe(first);
    expect(live('background').textContent).toBe(HEX_ERROR);
  });

  it('clears the error once the text becomes a valid colour', () => {
    setup();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    type('background', '#123456');
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
  });

  it('Enter is handled by the field and never submits; focus stays on the input', () => {
    setup();
    focus(hex('background'));
    type('background', '#12');
    expect(fireEvent.keyDown(hex('background'), { key: 'Enter' })).toBe(false); // default prevented
    expect(document.activeElement).toBe(hex('background'));
    expect(fireEvent.keyDown(hex('background'), { key: 'a' })).toBe(true);
  });

  it('reject mode: a low-contrast hex is rejected, its text kept while focused, then synchronised on blur', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#FFFFFF'); // white on white
    expect(editor().draft.background).toEqual(NAVY);
    expect(hex('background').value).toBe('#FFFFFF');
    expect(statusLine('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(live('background').textContent).toBe(''); // announced only when the interaction ends
    blur(hex('background'));
    expect(live('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(hex('background').value).toBe('#000080');
    expect(values('background')).toEqual(['240', '100', '50']);
  });

  it('adjust mode: a low-contrast hex waits, is adjusted in its frame, announced once at Enter, and synchronised on blur', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup();
    act(() => editor().setAdjust(true));
    focus(hex('background'));
    type('background', '#EEEEEE');
    expect(editor().draft.background).toEqual(NAVY);
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('');

    flushFrames(); // settles before the interaction ends
    expect(editor().draft.background).toEqual(BLACK);
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('Adjusted to #000000 to meet 3:1.');
    expect(hex('background').value).toBe('#EEEEEE'); // kept while focused
    expect(values('background')).toEqual(['240', '100', '0']); // black keeps the hue and saturation
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    expect(live('background').textContent).toBe('Adjusted to #000000 to meet 3:1.');
    const node = live('background').firstElementChild;
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(live('background').firstElementChild).toBe(node); // not announced again
    expect(hex('background').value).toBe('#000000');
  });

  it('typing a valid value proposes it but announces nothing; Enter announces the outcome once', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#1A2B3C');
    expect(editor().draft.background).toEqual({ r: 26, g: 43, b: 60 });
    expect(live('background').textContent).toBe('');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    expect(live('background').textContent).toBe('Accepted #1A2B3C.');
    const node = live('background').firstElementChild;
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(live('background').firstElementChild).toBe(node);
  });

  it.each([
    ['Enter', (input: HTMLInputElement) => fireEvent.keyDown(input, { key: 'Enter' })],
    ['blur', (input: HTMLInputElement) => blur(input)],
  ] as const)('a hex proposal still waiting at %s is announced once, when it settles', (_, end) => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup();
    act(() => editor().setAdjust(true));
    focus(hex('background'));
    type('background', '#EEEEEE');
    end(hex('background'));
    expect(live('background').textContent).toBe('');
    flushFrames();
    expect(live('background').textContent).toBe('Adjusted to #000000 to meet 3:1.');
    const node = live('background').firstElementChild;
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(live('background').firstElementChild).toBe(node);
  });

  it('a hex proposal superseded by the other field before Enter is never announced', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    focus(hex('background'));
    type('background', '#1A1A1A'); // dark grey under black: waits
    act(() => {
      editor().propose('glyph', { r: 0, g: 0, b: 51 }, 'range'); // accepted at once; supersedes it
    });
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    flushFrames();
    blur(hex('background'));
    expect(adjuster).not.toHaveBeenCalled();
    expect(editor().draft.background).toEqual({ r: 200, g: 200, b: 200 });
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('');
    expect(hex('background').value).toBe('#C8C8C8'); // synchronised on blur to the accepted colour
  });

  it('a waiting hex proposal is withdrawn when the text becomes invalid: it never applies or announces', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor, proposals, withdrawals } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    focus(hex('background'));
    type('background', '#1A1A1A'); // dark grey under black: waits
    expect(proposals).toHaveLength(1);
    const frame = frames.at(-1)!;

    type('background', '#1A1A1'); // incomplete before it settles
    expect(withdrawals).toEqual([{ id: 1, withdrawn: true }]);
    expect(cancelFrame).toHaveBeenCalledWith(frame.handle);
    expect(hex('background').value).toBe('#1A1A1');
    expect(hex('background').getAttribute('aria-invalid')).toBe('false'); // no error before Enter or blur

    act(() => frame.callback(0)); // the scheduled work, had it not been cancelled
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
    expect(editor().draft.background).toEqual({ r: 200, g: 200, b: 200 });
    expect(statusLine('background').textContent).toBe('');
    expect(live('background').textContent).toBe('');

    type('background', '#1A1A'); // still invalid: nothing more to withdraw
    expect(withdrawals).toHaveLength(1);
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    expect(hex('background').value).toBe('#1A1A');
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    expect(live('background').textContent).toBe(HEX_ERROR);

    // A valid value afterwards is proposed and applied normally
    type('background', '#FFFFFF');
    expect(editor().draft.background).toEqual(WHITE);
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    expect(live('background').textContent).toBe('Accepted #FFFFFF.');
    expect(statusLine('background').textContent).toBe('Accepted #FFFFFF.');
  });

  it('a settled hex proposal is not withdrawn when the text becomes invalid', () => {
    const { editor, withdrawals } = setup();
    focus(hex('background'));
    type('background', '#1A2B3C'); // accepted at once
    type('background', '#1A2B3');
    type('background', '#FFFFFF'); // rejected at once (white on white)
    type('background', '#FFFFF');
    expect(withdrawals).toEqual([]);
    expect(editor().draft.background).toEqual({ r: 26, g: 43, b: 60 });
  });

  it("invalid hex text never withdraws the other field's waiting proposal", () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor, withdrawals } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));

    // The other field's proposal waits; this field has no proposal of its own
    move('glyph', 'Brightness', 70); // grey glyphs on light grey: waits
    focus(hex('background'));
    type('background', '#12');
    expect(withdrawals).toEqual([]);

    // This field's waiting hex proposal superseded by the other field's: still nothing to withdraw
    type('background', '#1A1A1A'); // waits; supersedes the glyph's
    move('glyph', 'Brightness', 75); // waits; supersedes the background's
    type('background', '#1A1A1');
    expect(withdrawals).toEqual([]);

    fireEvent.pointerUp(slider('glyph', 'Brightness'));
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(editor().draft.glyph).toEqual(BLACK);
    expect(live('glyph').textContent).toBe('Adjusted to #000000 to meet 3:1.');
    expect(editor().draft.background).toEqual({ r: 200, g: 200, b: 200 });
    expect(live('background').textContent).toBe('');
  });
});

describe('ColorField: settlements and announcements', () => {
  it('announces nothing while a range moves, then once when the interaction ends', () => {
    setup();
    move('background', 'Brightness', 100); // accepted
    for (const s of [0, 1, 2]) move('background', 'Saturation', s); // rejected each time (near white on white)
    expect(live('background').textContent).toBe('');
    keyUp('background', 'Saturation', 'Tab'); // not a value key
    expect(live('background').textContent).toBe('');
    keyUp('background', 'Saturation', 'ArrowLeft');
    expect(live('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    const node = live('background').firstElementChild;
    keyUp('background', 'Saturation', 'ArrowLeft');
    fireEvent.pointerUp(slider('background', 'Saturation'));
    blur(slider('background', 'Saturation'));
    expect(live('background').firstElementChild).toBe(node); // once per proposal
  });

  it('does not announce an accepted range step', () => {
    setup();
    move('background', 'Hue', 200);
    fireEvent.pointerUp(slider('background', 'Hue'));
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toMatch(/^Accepted /);
  });

  it('announces a repeated identical outcome of a new proposal again', () => {
    setup();
    move('background', 'Brightness', 100);
    move('background', 'Saturation', 0);
    fireEvent.pointerUp(slider('background', 'Saturation'));
    const first = live('background').firstElementChild;
    move('background', 'Saturation', 1);
    fireEvent.pointerUp(slider('background', 'Saturation'));
    expect(live('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(live('background').firstElementChild).not.toBe(first);
  });

  it('a proposal still waiting when the interaction ends is announced once, when it settles', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10); // dark grey under black: waits
    fireEvent.pointerUp(slider('background', 'Brightness'));
    expect(live('background').textContent).toBe('');
    flushFrames();
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');
    const node = live('background').firstElementChild;
    fireEvent.pointerUp(slider('background', 'Brightness'));
    expect(live('background').firstElementChild).toBe(node);
  });

  it('a settled waiting proposal is announced at the end of its interaction, not before', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    flushFrames();
    expect(editor().draft.background).toEqual(WHITE);
    expect(live('background').textContent).toBe(''); // the pointer is still down
    fireEvent.pointerUp(slider('background', 'Brightness'));
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');
  });

  it('a failed adjustment is announced and leaves the colour', () => {
    adjuster.mockImplementation(() => {
      throw new Error('no colour');
    });
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    keyUp('background', 'Brightness');
    flushFrames();
    expect(editor().draft.background).toEqual({ r: 200, g: 200, b: 200 });
    expect(live('background').textContent).toBe('Couldn’t adjust this colour; not applied.');
    expect(statusLine('background').textContent).toBe('Couldn’t adjust this colour; not applied.');
    expect(values('background')).toEqual(['0', '0', '78']);
  });

  it('a waiting proposal rejected by switching adjustment off is announced as rejected', () => {
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    keyUp('background', 'Brightness');
    act(() => editor().setAdjust(false));
    expect(live('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(statusLine('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
  });

  it.each([
    // [field, its low step, the other field, the other's valid hex, the field's second low step]
    ['background', ['Brightness', 10], 'glyph', '#000033', ['Brightness', 15]],
    ['glyph', ['Brightness', 70], 'background', '#FFFFFF', ['Brightness', 80]],
  ] as const)(
    'superseded by the other field: the %s field announces nothing, waits for nothing, and works normally afterwards',
    (role, [name, low], other, otherHex, [secondName, secondLow]) => {
      adjuster.mockImplementation(blackOrWhite);
      const { editor } = setup(GREY_UNDER_BLACK);
      act(() => editor().setAdjust(true));
      const before = editor().draft[role];

      move(role, name, low); // waits: the pointer is still down
      focus(hex(other));
      type(other, otherHex); // accepted at once; supersedes the waiting proposal
      blur(hex(other));
      fireEvent.pointerUp(slider(role, name)); // the superseded interaction ends
      flushFrames();
      expect(editor().draft[role]).toEqual(before);
      expect(live(role).textContent).toBe('');
      expect(statusLine(role).textContent).toBe('');
      expect(live(other).textContent).toMatch(/^Accepted #/);
      expect(adjuster).not.toHaveBeenCalled();

      // A new proposal from the same field settles and is announced exactly once
      move(role, secondName, secondLow);
      fireEvent.pointerUp(slider(role, secondName));
      expect(live(role).textContent).toBe('');
      flushFrames();
      expect(live(role).textContent).toMatch(/^Adjusted to #(000000|FFFFFF) to meet 3:1\.$/);
      const node = live(role).firstElementChild;
      fireEvent.pointerUp(slider(role, secondName));
      expect(live(role).firstElementChild).toBe(node);
      expect(statusLine(role).textContent).toBe(live(role).textContent);
    },
  );

  it('a newer proposal from the same field replaces the older one: only the newest is announced', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    move('background', 'Brightness', 12);
    move('background', 'Brightness', 14);
    fireEvent.pointerUp(slider('background', 'Brightness'));
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledWith(hsvToRgb({ h: 0, s: 0, v: 14 }), BLACK); // the newest proposal
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');
  });
});

describe('ColorField: external colour changes', () => {
  it('without focus, the hex text, error and invalid state follow an accepted change from another source', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#12');
    blur(hex('background')); // error shown, text kept
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');

    move('background', 'Hue', 200); // accepted
    const expected = hsvToRgb({ h: 200, s: 100, v: NAVY_V });
    expect(editor().draft.background).toEqual(expected);
    expect(hex('background').value).toBe(formatHexColor(expected));
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
    // No longer dirty: blurring again shows no error
    focus(hex('background'));
    blur(hex('background'));
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
  });

  it('with focus, the raw text and its error are kept through an accepted change from another source', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    act(() => {
      editor().propose('background', { r: 0, g: 0, b: 200 }, 'surface');
    });
    expect(editor().draft.background).toEqual({ r: 0, g: 0, b: 200 });
    expect(hex('background').value).toBe('#12');
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    expect(values('background')).toEqual(['240', '100', '78']); // the ranges follow the accepted colour
    // An unrelated render does not replace the text either
    move('glyph', 'Hue', 10);
    expect(hex('background').value).toBe('#12');
  });

  it('a rejected range proposal leaves invalid hex text and its error', () => {
    const { editor } = setup({ background: { r: 0, g: 0, b: 255 }, glyph: WHITE });
    focus(hex('background'));
    type('background', '#12');
    blur(hex('background'));
    move('background', 'Saturation', 0); // white on white: rejected, the accepted colour unchanged
    expect(statusLine('background').textContent).toBe('Not applied: below 3:1 against the glyph colour.');
    expect(editor().draft.background).toEqual({ r: 0, g: 0, b: 255 });
    expect(hex('background').value).toBe('#12');
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    expect(hexErrorElement('background')?.textContent).toBe(HEX_ERROR);
  });
});

describe('ColorField: replacement', () => {
  it('resets memory, text, error, status and announcements when the draft is replaced', () => {
    const { editor } = setup();
    move('background', 'Hue', 200);
    move('background', 'Saturation', 0); // memory: hue 200 at grey
    move('background', 'Brightness', 100); // white on white: rejected, a status
    keyUp('background', 'Brightness'); // announced
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' }); // an error
    expect(live('background').textContent).toBe(HEX_ERROR);
    blur(hex('background'));

    act(() => editor().replaceDraft({ background: { r: 128, g: 128, b: 128 }, glyph: WHITE }));
    expect(values('background')).toEqual(['0', '0', '50']); // a fresh memory: no remembered hue
    expect(hex('background').value).toBe('#808080');
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
    expect(statusLine('background').textContent).toBe('');
    expect(live('background').textContent).toBe('');
    expect(live('glyph').textContent).toBe('');
  });

  it('a replacement while the hex input has focus resets its text and error, and focus stays on it', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' }); // an error, while focused
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');

    act(() => editor().replaceDraft({ background: { r: 128, g: 128, b: 128 }, glyph: WHITE }));
    expect(document.activeElement).toBe(hex('background'));
    expect(hex('background').value).toBe('#808080');
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
    expect(live('background').textContent).toBe('');
    // No longer dirty: Enter and blur do nothing
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(hex('background').value).toBe('#808080');
    expect(live('background').textContent).toBe('');
  });

  it('a proposal waiting at a replacement never announces, even after its interaction ended', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    fireEvent.pointerUp(slider('background', 'Brightness')); // awaiting
    act(() => editor().resetToBaseline());
    flushFrames();
    expect(adjuster).not.toHaveBeenCalled();
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('');
    expect(values('background')).toEqual(['0', '0', '78']);
  });

  it('a proposal settled before a replacement is not announced when its interaction ends afterwards', () => {
    const { editor } = setup();
    move('background', 'Brightness', 100);
    move('background', 'Saturation', 0); // rejected, not yet announced
    act(() => editor().resetToBaseline());
    keyUp('background', 'Saturation');
    fireEvent.pointerUp(slider('background', 'Saturation'));
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('');
  });
});

describe('ColorField: unmount', () => {
  it('a proposal waiting at unmount calls back nothing, and its frame does nothing', () => {
    const consoleError = vi.spyOn(console, 'error');
    adjuster.mockImplementation(blackOrWhite);
    const { editor, unmount } = setup(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    move('background', 'Brightness', 10);
    fireEvent.pointerUp(slider('background', 'Brightness'));
    const frame = frames.at(-1)!;
    unmount();
    expect(cancelFrame).toHaveBeenCalledWith(frame.handle);
    act(() => frame.callback(0));
    expect(adjuster).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

// The pointer surface (UI-15 S4b, checkpoint 5)

const BOX = { left: 10, top: 20, width: 200, height: 100 };
const MOUSE = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 } as const;
const FINGER = { pointerId: 3, pointerType: 'touch', isPrimary: false, button: 0 } as const;
const REJECTED: Record<Role, string> = {
  background: 'Not applied: below 3:1 against the glyph colour.',
  glyph: 'Not applied: below 3:1 against the background colour.',
};
const DARK_RED: RgbColor = { r: 128, g: 0, b: 0 };
const MID_GREY: RgbColor = { r: 119, g: 119, b: 119 }; // black and white both meet 3:1 against it

type EndEvent = 'pointerUp' | 'pointerCancel' | 'lostPointerCapture';
type Pointer = { pointerId: number; pointerType: string; isPrimary: boolean; button: number };

const surface = (role: Role) => field(role).querySelector<HTMLElement>('[data-color-surface]')!;
const marker = (role: Role) => surface(role).querySelector<HTMLElement>('[data-color-marker]')!;
/** happy-dom has no layout: each surface reports the given box */
const stubBoxes = (box = BOX) => {
  for (const role of ['background', 'glyph'] as const) {
    surface(role).getBoundingClientRect = () => new DOMRect(box.left, box.top, box.width, box.height);
  }
};
/** The client point of a saturation and brightness on the surface */
const at = (s: number, v: number) => ({
  clientX: BOX.left + (s / 100) * BOX.width,
  clientY: BOX.top + (1 - v / 100) * BOX.height,
});
const press = (role: Role, s: number, v: number, pointer: Pointer = MOUSE) =>
  fireEvent.pointerDown(surface(role), { ...pointer, ...at(s, v) });
const drag = (role: Role, s: number, v: number, pointer: Pointer = MOUSE) =>
  fireEvent.pointerMove(surface(role), { ...pointer, ...at(s, v) });
const release = (role: Role, event: EndEvent = 'pointerUp', pointer: Pointer = MOUSE) =>
  fireEvent[event](surface(role), pointer);
const expectMarkerAt = (role: Role, s: number, v: number) => {
  expect(parseFloat(marker(role).style.left)).toBeCloseTo(s, 9);
  expect(parseFloat(marker(role).style.top)).toBeCloseTo(100 - v, 9);
};
/** The marker's fill, which happy-dom may give as hex or rgb() */
const expectMarkerFill = (role: Role, color: RgbColor) =>
  expect([formatHexColor(color).toLowerCase(), `rgb(${color.r}, ${color.g}, ${color.b})`]).toContain(
    marker(role).style.backgroundColor.toLowerCase(),
  );
const surfaceColours = (role: Role) => surface(role).style.getPropertyValue('--color-field-surface');

const setupSurface = (initial: Material = NAVY_ON_WHITE) => {
  const view = setup(initial);
  stubBoxes();
  return view;
};

describe('ColorField: pointer surface structure', () => {
  it('is hidden from assistive technology, not focusable, without a role, before the ranges, with its marker inside', () => {
    setupSurface();
    for (const role of ['background', 'glyph'] as const) {
      const area = surface(role);
      expect(area.getAttribute('aria-hidden')).toBe('true');
      expect(area.hasAttribute('tabindex')).toBe(false);
      expect(area.hasAttribute('role')).toBe(false);
      expect(area.contains(marker(role))).toBe(true);
      expect(marker(role).hasAttribute('tabindex')).toBe(false);
      expect(area.compareDocumentPosition(slider(role, 'Hue')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The field's focusable controls are still the three ranges and the hex input, in order
      const focusable = [...field(role).querySelectorAll<HTMLElement>('input, button, select, textarea, [tabindex]')];
      expect(focusable).toEqual([slider(role, 'Hue'), slider(role, 'Saturation'), slider(role, 'Brightness'), hex(role)]);
    }
  });

  it('draws the hue of the memory, following the hue range', () => {
    setupSurface();
    expect(surfaceColours('background')).toContain('#0000FF'); // navy: hue 240
    move('background', 'Hue', 120); // dark green on white: accepted
    expect(surfaceColours('background')).toContain('#00FF00');
    expect(surfaceColours('background')).not.toContain('#0000FF');
  });
});

describe('ColorField: pointer surface mapping', () => {
  it('proposes the colour at each corner and the centre, at the memory hue, as surface proposals', () => {
    const { proposals } = setupSurface();
    const cases: [number, number, RgbColor][] = [
      [0, 100, WHITE],
      [100, 100, { r: 0, g: 0, b: 255 }],
      [0, 0, BLACK],
      [100, 0, BLACK],
      [50, 50, hsvToRgb({ h: 240, s: 50, v: 50 })],
    ];
    for (const [s, v, expected] of cases) {
      press('background', s, v);
      release('background');
      expect(proposals.at(-1)).toEqual(['background', expected, 'surface', expect.any(Function)]);
    }
    expect(proposals).toHaveLength(cases.length);
  });

  it('clamps a point outside the surface to its nearest edge, on a press and during a drag', () => {
    const { proposals } = setupSurface();
    fireEvent.pointerDown(surface('background'), { ...MOUSE, clientX: -500, clientY: 1000 }); // left of and below it
    expect(proposals.at(-1)![1]).toEqual(BLACK);
    release('background');
    fireEvent.pointerDown(surface('background'), { ...MOUSE, clientX: 1000, clientY: -1000 }); // right of and above it
    expect(proposals.at(-1)![1]).toEqual({ r: 0, g: 0, b: 255 });
    fireEvent.pointerMove(surface('background'), { ...MOUSE, clientX: 5000, clientY: BOX.top + 40 }); // captured, outside
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 240, s: 100, v: 60 }));
    release('background');
  });

  it('proposes nothing on a surface without size', () => {
    const { proposals } = setupSurface();
    stubBoxes({ ...BOX, width: 0 });
    press('background', 50, 50);
    drag('background', 20, 20);
    release('background');
    stubBoxes({ ...BOX, height: 0 });
    press('background', 50, 50);
    release('background');
    expect(proposals).toHaveLength(0);
    expect(live('background').textContent).toBe('');
  });

  it('proposes nothing for invalid coordinates', () => {
    const { proposals } = setupSurface();
    fireEvent.pointerDown(surface('background'), { ...MOUSE, clientX: NaN, clientY: 50 });
    fireEvent.pointerMove(surface('background'), { ...MOUSE, clientX: 50, clientY: NaN });
    release('background');
    // A surface whose box is not a number
    surface('background').getBoundingClientRect = () => new DOMRect(NaN, NaN, BOX.width, BOX.height);
    press('background', 50, 50);
    drag('background', 20, 20);
    release('background');
    expect(proposals).toHaveLength(0);
    expect(live('background').textContent).toBe('');
  });

  it('proposes unrounded saturation and brightness; the ranges show them whole and the marker exactly', () => {
    const { proposals } = setupSurface();
    const clientX = BOX.left + BOX.width / 3;
    const clientY = BOX.top + BOX.height / 3;
    // The same arithmetic as the surface
    const s = ((clientX - BOX.left) / BOX.width) * 100;
    const v = (1 - (clientY - BOX.top) / BOX.height) * 100;
    expect(Number.isInteger(s)).toBe(false);
    expect(Number.isInteger(v)).toBe(false);
    fireEvent.pointerDown(surface('background'), { ...MOUSE, clientX, clientY });
    release('background');
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 240, s, v }));
    expect(values('background')).toEqual(['240', '33', '67']);
    expectMarkerAt('background', s, v);
  });
});

describe('ColorField: pointer surface lifecycle', () => {
  it('captures the pressing pointer and follows only it: no hover, other pointers or other buttons', () => {
    const { proposals } = setupSurface();
    const capture = vi.spyOn(surface('background'), 'setPointerCapture');
    drag('background', 50, 50); // hover, no press
    fireEvent.pointerDown(surface('background'), { ...MOUSE, button: 2, ...at(25, 25) }); // secondary button
    expect(proposals).toHaveLength(0);
    expect(capture).not.toHaveBeenCalled();

    press('background', 25, 25);
    expect(capture).toHaveBeenCalledExactlyOnceWith(MOUSE.pointerId);
    expect(proposals).toHaveLength(1);
    drag('background', 30, 30, FINGER); // another pointer's move
    expect(proposals).toHaveLength(1);
    press('background', 40, 40, FINGER); // a second pointer during the drag
    expect(capture).toHaveBeenCalledTimes(1);
    expect(proposals).toHaveLength(1);
    release('background', 'pointerUp', FINGER); // its release does not end the drag
    drag('background', 50, 50);
    expect(proposals).toHaveLength(2);

    release('background');
    drag('background', 60, 40); // after the end
    expect(proposals).toHaveLength(2);
  });

  it('a press without a move proposes once; an unchanged position is not proposed again', () => {
    const { proposals } = setupSurface();
    press('background', 25, 25);
    expect(proposals).toHaveLength(1);
    drag('background', 25, 25);
    expect(proposals).toHaveLength(1);
    drag('background', 25, 26);
    expect(proposals).toHaveLength(2);
    release('background');
  });

  it.each<EndEvent>(['pointerUp', 'pointerCancel', 'lostPointerCapture'])(
    '%s ends the drag, once: the other end events and later moves do nothing',
    (first) => {
      const { proposals } = setupSurface();
      press('background', 0, 100); // white on white: rejected
      expect(live('background').textContent).toBe('');
      release('background', first);
      expect(live('background').textContent).toBe(REJECTED.background);
      const spoken = live('background').firstElementChild;
      expect(spoken).not.toBeNull();
      for (const event of ['pointerUp', 'pointerCancel', 'lostPointerCapture'] as const) release('background', event);
      expect(live('background').firstElementChild).toBe(spoken); // not announced again
      drag('background', 10, 90);
      expect(proposals).toHaveLength(1);
    },
  );

  it('if capture fails, the press proposes once and ends, leaving no drag open; the next press drags normally', () => {
    const { proposals } = setupSurface();
    const capture = vi.spyOn(surface('background'), 'setPointerCapture').mockImplementation(() => {
      throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
    });
    press('background', 0, 100); // rejected
    expect(capture).toHaveBeenCalledTimes(1);
    expect(proposals).toHaveLength(1);
    expect(live('background').textContent).toBe(REJECTED.background); // ended at once
    drag('background', 25, 25);
    release('background');
    expect(proposals).toHaveLength(1);

    capture.mockRestore();
    press('background', 25, 25);
    drag('background', 50, 50);
    expect(proposals).toHaveLength(3);
    release('background');
  });
});

describe('ColorField: pointer surface marker', () => {
  it('marks the accepted colour only: it follows an accepted proposal and stays through a rejected one', () => {
    setupSurface();
    const navy = rgbToHsv(NAVY);
    expectMarkerAt('background', navy.s, navy.v);
    expectMarkerFill('background', NAVY);

    press('background', 25, 25); // dark: accepted
    const accepted = hsvToRgb({ h: 240, s: 25, v: 25 });
    expectMarkerAt('background', 25, 25);
    expectMarkerFill('background', accepted);

    drag('background', 0, 100); // white on white: rejected
    expectMarkerAt('background', 25, 25);
    expectMarkerFill('background', accepted);
    expect(values('background')).toEqual(['240', '25', '25']);
    expect(hex('background').value).toBe(formatHexColor(accepted));
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    release('background');
  });

  it('moves to an adjusted colour only once its frame has run', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setupSurface(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    const grey = rgbToHsv(GREY_UNDER_BLACK.background);
    press('background', 0, 10); // dark grey under black: waits
    expectMarkerAt('background', grey.s, grey.v);
    expectMarkerFill('background', GREY_UNDER_BLACK.background);
    flushFrames();
    expectMarkerAt('background', 0, 100); // white
    expectMarkerFill('background', WHITE);
    expect(hex('background').value).toBe('#FFFFFF');
    release('background');
  });

  it('keeps the pointer saturation along the black edge, and follows the range moves', () => {
    setupSurface();
    press('background', 60, 0); // black: accepted
    expectMarkerAt('background', 60, 0);
    expect(values('background')).toEqual(['240', '60', '0']);
    expect(hex('background').value).toBe('#000000');
    drag('background', 80, 0); // still black, a new saturation
    expectMarkerAt('background', 80, 0);
    release('background');

    move('background', 'Brightness', 25);
    expectMarkerAt('background', 80, 25);
  });

  it('an adjustment of the drag’s own proposal keeps the drag hue in its proposals, the surface and the Hue range', () => {
    adjuster.mockImplementation(() => DARK_RED); // hue 0, unlike the drag's 240
    const { editor, proposals } = setupSurface();
    act(() => editor().setAdjust(true));
    press('background', 0, 100); // white on white: waits
    flushFrames(); // adjusted to dark red
    expect(hex('background').value).toBe('#800000');
    expectMarkerFill('background', DARK_RED);
    // The drag's hue is still the one shown
    expect(surfaceColours('background')).toContain('#0000FF');
    expect(surfaceColours('background')).not.toContain('#FF0000');
    expect(values('background')).toEqual(['240', '100', '50']);

    // ...and the one proposed in, through a second adjustment
    drag('background', 0, 95); // light grey on white: waits
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 240, s: 0, v: 95 }));
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(2);
    expect(surfaceColours('background')).toContain('#0000FF');
    expect(slider('background', 'Hue').value).toBe('240');

    // When the drag ends, the accepted colour's hue is shown again, and the next drag starts from it
    release('background');
    expect(surfaceColours('background')).toContain('#FF0000');
    expect(values('background')).toEqual(['0', '100', '50']);
    press('background', 50, 50);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 0, s: 50, v: 50 }));
    release('background');
  });

  it('a Hue range change during a drag rebases it: the surface and the later proposals, of both kinds, use the new hue', () => {
    const { proposals } = setupSurface();
    press('background', 25, 25); // hue 240: accepted
    move('background', 'Hue', 120); // accepted: a dark green
    expect(surfaceColours('background')).toContain('#00FF00');
    expect(slider('background', 'Hue').value).toBe('120');
    drag('background', 50, 50);
    expect(proposals.at(-1)!.slice(0, 3)).toEqual(['background', hsvToRgb({ h: 120, s: 50, v: 50 }), 'surface']);
    move('background', 'Saturation', 30); // a range move during the drag proposes in the same hue
    expect(proposals.at(-1)!.slice(0, 3)).toEqual(['background', hsvToRgb({ h: 120, s: 30, v: 50 }), 'range']);
    release('background');
    expect(slider('background', 'Hue').value).toBe('120');
    expect(surfaceColours('background')).toContain('#00FF00');
  });

  it('an adjusted Hue range proposal during a drag rebases it to the committed colour’s own hue, not the proposed one', () => {
    // The real adjuster (the default in this file): nothing about the adjustment or rebase is mocked
    const { editor, proposals } = setupSurface();
    act(() => editor().setAdjust(true));
    press('background', 100, 100); // pure blue on white: accepted, the drag's hue is 240
    expect(hex('background').value).toBe('#0000FF');

    move('background', 'Hue', 120); // pure green on white: below 3:1, waits for its frame
    const green = hsvToRgb({ h: 120, s: 100, v: 100 });
    expect(proposals.at(-1)!.slice(0, 3)).toEqual(['background', green, 'range']);
    expect(slider('background', 'Hue').value).toBe('240'); // nothing committed yet
    flushFrames();

    // The committed colour is the real adjustment of the proposal: #10AD00, HSV hue 114.45
    const adjusted = actualNearestValidColor(green, WHITE);
    expect(formatHexColor(adjusted)).toBe('#10AD00');
    expect(adjuster).toHaveBeenCalledExactlyOnceWith(green, WHITE);
    expect(editor().draft.background).toEqual(adjusted);
    expect(editor().status.background).toMatchObject({ source: 'range', outcome: 'adjusted', result: adjusted });
    expect(hex('background').value).toBe('#10AD00');

    // Its own HSV hue differs from the proposed 120, also once rounded for display and drawn
    const rebased = rgbToHsv(adjusted).h;
    expect(rebased).toBeCloseTo(114.451, 3);
    const shownHue = String(Math.round(rebased) % 360);
    expect(shownHue).toBe('114');
    const rebasedPure = formatHexColor(hsvToRgb({ h: rebased, s: 100, v: 100 }));
    expect(rebasedPure).not.toBe(formatHexColor(green));

    // The drag is rebased to it: the Hue range, the surface and the next surface proposal
    expect(slider('background', 'Hue').value).toBe(shownHue);
    expect(surfaceColours('background')).toContain(rebasedPure);
    drag('background', 100, 100 - 1); // a new position
    expect(proposals.at(-1)!.slice(0, 3)).toEqual(['background', hsvToRgb({ h: rebased, s: 100, v: 99 }), 'surface']);
    expect(proposals.at(-1)![1]).not.toEqual(hsvToRgb({ h: 120, s: 100, v: 99 }));
    release('background');
  });

  it('an accepted hex colour during a drag rebases it to that colour’s hue; a grey, which has none, keeps it', () => {
    const { proposals } = setupSurface();
    press('background', 25, 25); // hue 240
    type('background', '#004000'); // a dark green, accepted: hue 120
    expect(surfaceColours('background')).toContain('#00FF00');
    expect(slider('background', 'Hue').value).toBe('120');
    drag('background', 50, 50);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 120, s: 50, v: 50 }));
    type('background', '#202020'); // a dark grey, accepted
    expect(slider('background', 'Hue').value).toBe('120');
    drag('background', 60, 40);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 120, s: 60, v: 40 }));
    release('background');
  });
});

describe('ColorField: pointer surface announcements', () => {
  it('announces nothing during a drag, and nothing at its end for an accepted colour', () => {
    setupSurface();
    press('background', 25, 25);
    drag('background', 50, 50);
    drag('background', 100, 100);
    expect(live('background').textContent).toBe('');
    release('background');
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('Accepted #0000FF.');
  });

  it('announces a rejection once, only when the drag ends', () => {
    setupSurface();
    press('background', 0, 100);
    drag('background', 0, 90); // light grey on white: rejected too
    expect(live('background').textContent).toBe('');
    release('background');
    expect(live('background').textContent).toBe(REJECTED.background);
  });

  it('a proposal still waiting when the drag ends is announced once, when it settles', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setupSurface(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    press('background', 0, 10);
    release('background');
    expect(live('background').textContent).toBe('');
    flushFrames();
    expect(live('background').textContent).toBe('Adjusted to #FFFFFF to meet 3:1.');
  });

  it('several moves in one frame make one adjustment, of the latest proposal', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setupSurface(GREY_UNDER_BLACK);
    act(() => editor().setAdjust(true));
    press('background', 0, 10);
    drag('background', 0, 20);
    drag('background', 0, 5);
    flushFrames();
    expect(adjuster).toHaveBeenCalledTimes(1);
    expect(adjuster).toHaveBeenCalledWith(hsvToRgb({ h: 0, s: 0, v: 5 }), BLACK);
    release('background');
  });
});

describe('ColorField: pointer surface and the other field', () => {
  it.each([
    {
      first: 'background' as Role,
      invalid: [0, 10] as const, // dark grey under black
      other: ['glyph', 'Brightness', 100] as const, // white over the light grey
      otherProposal: WHITE,
      otherReference: GREY_UNDER_BLACK.background,
      otherSays: 'Adjusted to #000000 to meet 3:1.',
      firstAdjusted: 'Adjusted to #FFFFFF to meet 3:1.',
    },
    {
      first: 'glyph' as Role,
      invalid: [0, 100] as const, // white over the light grey
      other: ['background', 'Brightness', 10] as const, // dark grey under black
      otherProposal: hsvToRgb({ h: 0, s: 0, v: 10 }),
      otherReference: BLACK,
      otherSays: 'Adjusted to #FFFFFF to meet 3:1.',
      firstAdjusted: 'Adjusted to #000000 to meet 3:1.',
    },
  ])(
    'a waiting $first surface proposal superseded by the other field never commits or announces; its next proposals are announced once',
    ({ first, invalid, other, otherProposal, otherReference, otherSays, firstAdjusted }) => {
      adjuster.mockImplementation(blackOrWhite);
      const { editor } = setupSurface(GREY_UNDER_BLACK);
      const [s, v] = invalid;
      const [second, channel, value] = other;
      act(() => editor().setAdjust(true));

      press(first, s, v); // waits
      move(second, channel, value); // the other field's proposal supersedes it, and waits
      keyUp(second, channel);
      release(first); // the superseded drag ends
      expect(live(first).textContent).toBe('');
      flushFrames();
      // Only the other field's proposal was adjusted
      expect(adjuster).toHaveBeenCalledExactlyOnceWith(otherProposal, otherReference);
      expect(live(second).textContent).toBe(otherSays);
      expect(live(first).textContent).toBe('');
      expect(statusLine(first).textContent).toBe('');
      expect(editor().status[first]).toBeNull();
      expect(editor().draft[first]).toEqual(GREY_UNDER_BLACK[first]);

      // A new synchronous proposal: rejected, announced once at its end
      act(() => editor().setAdjust(false));
      press(first, s, v);
      expect(live(first).textContent).toBe('');
      release(first);
      expect(live(first).textContent).toBe(REJECTED[first]);
      const rejection = live(first).firstElementChild;
      release(first, 'lostPointerCapture');
      expect(live(first).firstElementChild).toBe(rejection);

      // A new waiting proposal: announced once, when it settles after its end
      act(() => editor().setAdjust(true));
      press(first, s, v);
      release(first);
      expect(live(first).firstElementChild).toBe(rejection); // nothing new yet
      flushFrames();
      expect(live(first).textContent).toBe(firstAdjusted);
      const adjusted = live(first).firstElementChild;
      release(first, 'lostPointerCapture');
      expect(live(first).firstElementChild).toBe(adjusted);
    },
  );
});

describe('ColorField: pointer surface with the hex input and ranges', () => {
  it('an accepted surface colour replaces invalid hex text and its error while the input does not have focus', () => {
    setupSurface();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    press('background', 25, 25);
    release('background');
    expect(hex('background').value).toBe(formatHexColor(hsvToRgb({ h: 240, s: 25, v: 25 })));
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
  });

  it('a rejected surface proposal leaves invalid hex text and its error', () => {
    setupSurface();
    focus(hex('background'));
    type('background', '#12');
    fireEvent.keyDown(hex('background'), { key: 'Enter' });
    blur(hex('background'));
    press('background', 0, 100);
    release('background');
    expect(hex('background').value).toBe('#12');
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    expect(hexErrorElement('background')?.textContent).toBe(HEX_ERROR);
  });

  it('pressing the surface blurs the hex input, and that blur does not end the surface interaction', () => {
    setupSurface();
    focus(hex('background'));
    type('background', '#000040'); // accepted, while focused
    press('background', 0, 100); // rejected; the browser then moves focus away from the input
    blur(hex('background'));
    expect(hex('background').value).toBe('#000040');
    expect(live('background').textContent).toBe(''); // not announced at the press
    release('background');
    expect(live('background').textContent).toBe(REJECTED.background);
  });

  it('unedited hex text keeps its focused value through a surface press, then follows the accepted colour on blur', () => {
    const { editor, proposals } = setupSurface();
    const input = hex('background');
    focus(input);
    expect(input.value).toBe('#000080');

    press('background', 25, 25); // accepted: navy's hue 240, saturation 25, brightness 25
    const accepted = editor().draft.background;
    expect(accepted).toEqual(hsvToRgb({ h: 240, s: 25, v: 25 }));
    expect(proposals).toHaveLength(1);
    // Still focused: the text is not overwritten
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('#000080');

    blur(input); // as the browser moves focus away after the press
    expect(input.value).toBe(formatHexColor(accepted));
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
    expect(live('background').textContent).toBe('');
    expect(proposals).toHaveLength(1); // the synchronisation proposes nothing
    expect(editor().draft.background).toEqual(accepted);

    release('background');
    expect(live('background').textContent).toBe(''); // an accepted surface colour is not announced
  });

  it('unedited hex text keeps its focused value through a whole drag, then follows the final colour on blur (touch order)', () => {
    const { editor, proposals } = setupSurface();
    const input = hex('background');
    focus(input);

    press('background', 25, 25);
    drag('background', 50, 50); // accepted: hue 240, saturation 50, brightness 50
    const accepted = editor().draft.background;
    expect(accepted).toEqual(hsvToRgb({ h: 240, s: 50, v: 50 }));
    expect(proposals).toHaveLength(2);
    expect(input.value).toBe('#000080'); // focused during the drag
    release('background');
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('#000080'); // still focused after it

    blur(input); // with touch, focus moves only after the drag
    expect(input.value).toBe(formatHexColor(accepted));
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(hexErrorElement('background')).toBeNull();
    expect(live('background').textContent).toBe('');
    expect(proposals).toHaveLength(2);
    expect(editor().draft.background).toEqual(accepted);
  });

  it('pressing the surface blurs a range, and that blur does not end the surface interaction', () => {
    setupSurface();
    focus(slider('background', 'Hue'));
    move('background', 'Hue', 200); // accepted
    press('background', 0, 100); // rejected
    blur(slider('background', 'Hue'));
    expect(live('background').textContent).toBe('');
    release('background');
    expect(live('background').textContent).toBe(REJECTED.background);
  });

  it('the end of a surface drag does not end a range interaction that followed it', () => {
    setupSurface();
    press('background', 25, 25); // accepted
    move('background', 'Brightness', 100); // a range proposal during the drag: light, rejected
    release('background');
    expect(live('background').textContent).toBe('');
    keyUp('background', 'Brightness');
    expect(live('background').textContent).toBe(REJECTED.background);
  });
});

describe('ColorField: valid-region overlay', () => {
  const overlay = (role: Role) => surface(role).querySelector<HTMLCanvasElement>('[data-valid-region-overlay]')!;
  const sameRgb = (a: RgbColor, b: RgbColor) => a.r === b.r && a.g === b.g && a.b === b.b;

  it('sits inside each surface beneath the marker, hidden, in the shown hue, against the other accepted colour', () => {
    const { proposals } = setupSurface(); // navy background (hue 240), white glyphs (hue 0)
    for (const role of ['background', 'glyph'] as const) {
      const canvas = overlay(role);
      expect(canvas.parentElement).toBe(surface(role));
      expect(canvas.compareDocumentPosition(marker(role)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(canvas.getAttribute('aria-hidden')).toBe('true');
      expect(canvas.classList.contains('pointer-events-none')).toBe(true);
    }
    expect(overlay('background').getAttribute('data-hue')).toBe('240');
    expect(overlay('background').getAttribute('data-reference')).toBe('#FFFFFF');
    expect(overlay('glyph').getAttribute('data-hue')).toBe('0');
    expect(overlay('glyph').getAttribute('data-reference')).toBe('#000080');
    // Presses still reach the surface through it
    press('background', 25, 25);
    expect(proposals).toHaveLength(1);
    release('background');
  });

  it('follows the hue the surface shows: the Hue range, an active drag’s hue, and the memory’s once it ends', () => {
    adjuster.mockImplementation(() => DARK_RED); // hue 0
    const { editor } = setupSurface();
    move('background', 'Hue', 120); // accepted
    expect(overlay('background').getAttribute('data-hue')).toBe('120');

    act(() => editor().setAdjust(true));
    press('background', 0, 100); // white on white: waits
    flushFrames(); // adjusted to dark red, whose own hue is 0
    expect(overlay('background').getAttribute('data-hue')).toBe('120'); // the drag's hue, as the gradient
    expect(surfaceColours('background')).toContain('#00FF00');
    release('background');
    expect(overlay('background').getAttribute('data-hue')).toBe('0'); // the memory's again
    expect(surfaceColours('background')).toContain('#FF0000');

    press('background', 25, 25); // a new drag in hue 0: accepted
    move('background', 'Hue', 200); // a Hue range change during it rebases the drag
    expect(overlay('background').getAttribute('data-hue')).toBe('200');
    release('background');
  });

  it('measures against the other field’s accepted colour only: never its rejected or waiting proposals', () => {
    adjuster.mockImplementation(blackOrWhite);
    const { editor } = setupSurface(GREY_UNDER_BLACK);
    const reference = () => overlay('background').getAttribute('data-reference');
    expect(reference()).toBe('#000000');

    move('glyph', 'Brightness', 100); // white over the light grey: rejected
    expect(statusLine('glyph').textContent).toBe(REJECTED.glyph);
    expect(reference()).toBe('#000000');

    move('glyph', 'Brightness', 10); // a dark grey: accepted
    expect(reference()).toBe(formatHexColor(editor().draft.glyph));
    expect(reference()).not.toBe('#000000');

    act(() => editor().setAdjust(true));
    const beforeWaiting = reference();
    move('glyph', 'Brightness', 100); // waits for its frame
    expect(reference()).toBe(beforeWaiting);
    flushFrames(); // adjusted to black, and committed
    expect(reference()).toBe('#000000');
  });

  it('follows a reset or replacement to the restored colours', () => {
    const { editor } = setupSurface(GREY_UNDER_BLACK);
    move('glyph', 'Brightness', 20); // accepted: #333333
    expect(overlay('background').getAttribute('data-reference')).toBe('#333333');
    act(() => editor().resetToBaseline());
    expect(overlay('background').getAttribute('data-reference')).toBe('#000000');
    expect(overlay('glyph').getAttribute('data-reference')).toBe('#C8C8C8');

    act(() => editor().replaceDraft({ background: NAVY, glyph: WHITE }));
    expect(overlay('background').getAttribute('data-reference')).toBe('#FFFFFF');
    expect(overlay('background').getAttribute('data-hue')).toBe('240');
    expect(overlay('glyph').getAttribute('data-reference')).toBe('#000080');
  });

  it('a field’s own saturation and brightness changes recompute nothing for its own overlay', () => {
    const { editor } = setupSurface();
    gridSpy.mockClear();
    move('background', 'Saturation', 50); // accepted
    press('background', 25, 25); // accepted
    drag('background', 40, 30); // accepted
    release('background');
    const own = gridSpy.mock.calls.filter(([, reference]) => sameRgb(reference, WHITE));
    expect(own).toHaveLength(0); // the background overlay (hue 240, against white) was not recomputed
    expect(overlay('background').getAttribute('data-hue')).toBe('240');
    expect(overlay('background').getAttribute('data-reference')).toBe('#FFFFFF');
    // The glyph field's overlay, which measures against the background, did follow it
    const background = editor().draft.background;
    expect(gridSpy.mock.calls.some(([, reference]) => sameRgb(reference, background))).toBe(true);
    expect(overlay('glyph').getAttribute('data-reference')).toBe(formatHexColor(background));
  });
});

describe('ColorField: pointer surface in reject mode', () => {
  it('a drag can cross the invalid band between two valid regions', () => {
    setupSurface({ background: BLACK, glyph: MID_GREY });
    press('background', 0, 0); // black: the dark region
    expect(statusLine('background').textContent).toBe('Accepted #000000.');
    drag('background', 0, 50); // mid grey: the invalid band
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    expectMarkerAt('background', 0, 0);
    drag('background', 0, 100); // white: the light region
    expect(statusLine('background').textContent).toBe('Accepted #FFFFFF.');
    expectMarkerAt('background', 0, 100);
    release('background');
    expect(live('background').textContent).toBe(''); // the accepted end is not announced
  });
});

describe('ColorField: pointer surface, replacement and unmount', () => {
  it('a proposal from before a replacement is not announced when the drag ends afterwards', () => {
    const { editor } = setupSurface();
    press('background', 0, 100); // rejected, not yet announced
    act(() => editor().resetToBaseline());
    release('background');
    expect(live('background').textContent).toBe('');
    expect(statusLine('background').textContent).toBe('');
  });

  it('a drag continuing through a replacement proposes from the restored memory', () => {
    const { editor, proposals } = setupSurface();
    press('background', 25, 25); // hue 240
    act(() => editor().replaceDraft({ background: DARK_RED, glyph: WHITE })); // hue 0
    expect(surfaceColours('background')).toContain('#FF0000'); // the restored hue, shown at once
    expect(slider('background', 'Hue').value).toBe('0');
    drag('background', 50, 50);
    expect(proposals.at(-1)![1]).toEqual(hsvToRgb({ h: 0, s: 50, v: 50 }));
    expectMarkerAt('background', 50, 50);
    release('background');
    expect(live('background').textContent).toBe('');
  });

  it('unmounting during a drag leaves nothing behind: no error, adjustment or callback', () => {
    const consoleError = vi.spyOn(console, 'error');
    try {
      adjuster.mockImplementation(blackOrWhite);
      const { editor, unmount } = setupSurface(GREY_UNDER_BLACK);
      act(() => editor().setAdjust(true));
      press('background', 0, 10); // waits
      const area = surface('background');
      const frame = frames.at(-1)!;
      unmount();
      expect(cancelFrame).toHaveBeenCalledWith(frame.handle);
      act(() => frame.callback(0));
      fireEvent.lostPointerCapture(area, MOUSE);
      fireEvent.pointerMove(area, { ...MOUSE, ...at(50, 50) });
      expect(adjuster).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('ColorField: unresolved hex text (UI-15 S5b, CP2)', () => {
  /** The background field on its own draft, reporting unresolved hex text to `reports` */
  function Reporting({
    reports,
    onEditor,
    shown = true,
  }: {
    reports: boolean[];
    onEditor: (e: MaterialDraftEditor) => void;
    shown?: boolean;
  }) {
    const editor = useMaterialDraft(NAVY_ON_WHITE);
    onEditor(editor);
    // A new callback on every render, as an owner might pass
    return shown ? <ColorField role="background" editor={editor} onHexUnresolvedChange={(u) => reports.push(u)} /> : null;
  }

  const mount = () => {
    const reports: boolean[] = [];
    let editor: MaterialDraftEditor | null = null;
    const view = render(<Reporting reports={reports} onEditor={(e) => (editor = e)} />);
    return {
      ...view,
      reports,
      editor: () => editor as unknown as MaterialDraftEditor,
      rerenderShown: (shown: boolean) => view.rerender(<Reporting reports={reports} onEditor={(e) => (editor = e)} shown={shown} />),
    };
  };
  const type = (text: string) => fireEvent.change(hex('background'), { target: { value: text } });

  it('reports nothing for untouched or valid text', () => {
    const { reports } = mount();
    type('#1A2B3C');
    expect(reports).toEqual([]);
  });

  it('reports invalid text once, while it stays invalid, and resolved once it is corrected', () => {
    const { reports } = mount();
    type('#1A2B3Z');
    expect(reports).toEqual([true]);
    type('#1A2B3ZZ');
    expect(reports).toEqual([true]);
    type('#1A2B3C');
    expect(reports).toEqual([true, false]);
  });

  it('reports incomplete text, before any error is shown, until it is complete', () => {
    const { reports } = mount();
    type('#1A2');
    expect(reports).toEqual([true]);
    expect(hex('background').getAttribute('aria-invalid')).toBe('false');
    type('#1A2B3C');
    expect(reports).toEqual([true, false]);
  });

  it('stays unresolved through a blur that shows the error', () => {
    const { reports } = mount();
    act(() => hex('background').focus());
    type('#12');
    act(() => hex('background').blur());
    expect(hex('background').getAttribute('aria-invalid')).toBe('true');
    expect(reports).toEqual([true]);
  });

  it('reports resolved when the draft is replaced or reset', () => {
    const { reports, editor } = mount();
    type('nope');
    act(() => editor().replaceDraft({ background: BLACK, glyph: WHITE }));
    expect(reports).toEqual([true, false]);
    expect(hex('background').value).toBe('#000000');
    type('#00');
    act(() => editor().resetToBaseline());
    expect(reports).toEqual([true, false, true, false]);
    expect(hex('background').value).toBe(formatHexColor(NAVY));
  });

  it('reports resolved when an accepted colour from another control replaces the text', () => {
    const { reports } = mount();
    type('#00'); // the input is not focused, so an accepted colour replaces its text
    fireEvent.change(slider('background', 'Hue'), { target: { value: '0' } });
    expect(reports).toEqual([true, false]);
  });

  it('reports resolved when it unmounts while unresolved', () => {
    const { reports, rerenderShown } = mount();
    type('#00');
    rerenderShown(false);
    expect(reports).toEqual([true, false]);
  });

  it('does not repeat a report when only the callback changes', () => {
    const { reports, rerenderShown } = mount();
    type('#00');
    rerenderShown(true);
    rerenderShown(true);
    expect(reports).toEqual([true]);
  });
});

describe('ColorField: hex indicator (UI-15 S5b, CP3c)', () => {
  const swatch = (role: Role) => hex(role).parentElement!.querySelector<HTMLElement>('[data-hex-swatch]');
  /** The swatch's fill as hex, however the DOM reports it */
  const fill = (role: Role) => {
    const value = swatch(role)!.style.backgroundColor;
    const rgb = value.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    return rgb ? formatHexColor({ r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) }) : value.toUpperCase();
  };

  it('shows the colour of the hex text, decorative, inside the input, taking no pointer', () => {
    setup();
    expect(fill('background')).toBe('#000080');
    expect(fill('glyph')).toBe('#FFFFFF');
    const indicator = swatch('background')!;
    expect(indicator.getAttribute('aria-hidden')).toBe('true');
    expect(indicator.textContent).toBe('');
    expect(indicator.className).toContain('pointer-events-none');
    expect(indicator.className).toContain('absolute');
    // Clear of the inset focus outline, with the text padded past it
    expect(indicator.className).toContain('left-2');
    expect(hex('background').className).toContain('pl-8');
    expect(hex('background').className).toContain('focus-ring-inset');
    // The input's name and description are unchanged
    expect(hex('background').labels?.[0]?.textContent).toBe('Hex');
    expect(hex('background').hasAttribute('aria-describedby')).toBe(false);
  });

  it.each([
    ['empty', ''],
    ['incomplete', '#12'],
    ['five digits', '#12345'],
    ['seven digits', '#1234567'],
    ['not hexadecimal', '#GGGGGG'],
    ['with spaces', ' #123456'],
  ])('is hidden for %s text, never showing the accepted colour behind it', (_, text) => {
    setup();
    focus(hex('background'));
    type('background', text);
    expect(swatch('background')).toBeNull();
    blur(hex('background'));
    // Still hidden while the invalid text and its error stay
    expect(hexErrorElement('background')).not.toBeNull();
    expect(swatch('background')).toBeNull();
  });

  it('shows a valid typed colour at once, even one that is rejected or written without # in lower case', () => {
    const { editor } = setup();
    focus(hex('background'));
    type('background', '#FFFFFF'); // white under white: rejected
    expect(statusLine('background').textContent).toBe(REJECTED.background);
    expect(editor().draft.background).toEqual(NAVY);
    expect(fill('background')).toBe('#FFFFFF');
    type('background', '1a2b3c');
    expect(fill('background')).toBe('#1A2B3C');
    type('background', '1a2b3');
    expect(swatch('background')).toBeNull();
  });

  it('follows the accepted colour, a reset and a replacement, with the input padded the same throughout', () => {
    const { editor } = setup();
    const padding = hex('background').className;
    move('background', 'Brightness', 30);
    expect(fill('background')).toBe(hex('background').value);
    act(() => editor().replaceDraft({ background: BLACK, glyph: WHITE }));
    expect(fill('background')).toBe('#000000');
    focus(hex('background'));
    type('background', '#12');
    expect(swatch('background')).toBeNull();
    act(() => editor().resetToBaseline());
    expect(hex('background').value).toBe('#000080');
    expect(fill('background')).toBe('#000080');
    expect(hex('background').className).toBe(padding);
  });
});
