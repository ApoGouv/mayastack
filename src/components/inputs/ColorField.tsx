/**
 * One colour of the Custom Material editor (UI-15 S4b): Hue, Saturation and Brightness as native
 * ranges, and a strict hex input. Every change is proposed through the shared draft
 * (useMaterialDraft), which alone decides what is accepted; the field displays only the accepted
 * colour, never a rejected or waiting proposal.
 *
 * - Pointer surface: saturation (left to right) and brightness (bottom to top), hidden from
 *   assistive technology and not focusable; the ranges stay the accessible controls. A press
 *   proposes at once, and a captured drag proposes on each move that changes the position,
 *   unrounded, clamped to the surface's edges. A drag proposes in its own hue, the memory's when
 *   it starts: an adjustment of its own proposal never changes it; an accepted range or hex change,
 *   or a replacement, rebases it. While it is active the surface and the ranges show that hue;
 *   when it ends they show the memory's again. Its marker shows the accepted colour's place in the
 *   memory, never a proposal. Beneath the marker, the valid-region overlay (ValidRegionOverlay)
 *   marks, in the shown hue, the positions below the custom minimum against the other colour as
 *   accepted; it is explanatory only and takes no pointer events. The drag ends at most once, on pointerup,
 *   pointercancel or lostpointercapture; if capture cannot be taken, the press proposes once and
 *   ends, so no drag is left open.
 * - HSV memory: the field's own memory of the accepted colour, unrounded. The ranges show it
 *   rounded: the hue as Math.round(h) % 360 (the hue range ends at 359), saturation and brightness
 *   to whole numbers. A moved range proposes its own whole value with the other two channels
 *   unrounded, so moving one never shifts the others; once accepted, that mixed value is
 *   remembered. The memory keeps the hue at greys and the hue and saturation at black, and keeps
 *   the range values the user chose, so the hue is not lost when RGB rounding gives the same colour.
 * - Hex: only complete valid text (parseHexColor) is proposed, as it is typed; if the text then
 *   becomes invalid while that proposal still waits, it is withdrawn. Invalid text is
 *   kept exactly and shows its error on Enter or blur, never on a keystroke. While the input has
 *   focus its text is never replaced; when the accepted colour changes while it does not, the
 *   text, error and dirty state follow the accepted colour.
 * - Announcements: one sr-only live region, written only when an interaction ends (a range's
 *   pointerup, value keyup or blur; hex Enter or blur, not a keystroke, even one completing a
 *   valid value; the end of a surface drag), once per proposal. An interaction's end applies only
 *   to a proposal from its own source, so a blur caused by pressing the surface cannot end the
 *   surface's interaction, nor the surface's end a hex or range one. A proposal still waiting then
 *   is announced once when it settles; a superseded one never is. A range or surface acceptance
 *   is not announced (the ranges speak their own values; the surface is not exposed).
 * - A replacement of the draft (replacementId) resets the field's memory, text, error and
 *   announcements, and makes earlier proposals unable to announce.
 * - Hints (UI-15 S5b, CP3c): given the editor's hint tooltip, each range's label has a decorative
 *   information icon, and its hint (CHANNEL_HINTS) opens on hovering the label or icon, or on the
 *   range's keyboard focus; each range is described by the same text, kept by the editor.
 * - Hex indicator (CP3c): a small swatch inside the hex input, in the colour of its text only while
 *   that text is a complete, valid value (parseHexColor), whether or not it has been accepted; none
 *   for empty, incomplete or invalid text. Decorative: the text says what it is.
 */
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { MaterialDraftEditor, ProposalSource, ProposalStatus, Role, Settlement } from '@hooks/useMaterialDraft';
import type { RgbColor } from '@utils/guideColors';
import { hsvToRgb, rgbToHsv, type Hsv } from '@utils/hsv';
import { formatHexColor, parseHexColor } from '@utils/materials';
import type { HintTooltip } from '@hooks/useHintTooltip';
import { CHANNEL_HINTS } from '@constants/materialHints';
import HintIcon from './HintIcon';
import ValidRegionOverlay from './ValidRegionOverlay';
import './ColorField.css';

export type Channel = keyof Hsv;

/** The editor's hints for a field: its shared tooltip, and the ids of each range's description */
export interface ColorFieldHints {
  tooltip: HintTooltip;
  describedBy: Readonly<Record<Channel, string>>;
}

interface ColorFieldProps {
  role: Role;
  editor: MaterialDraftEditor;
  /** The ranges' hints (CP3c): without them, the ranges have no information icon or description */
  hints?: ColorFieldHints;
  /**
   * Told when the hex input starts or stops holding edited text that is not a complete, valid
   * value (invalid or incomplete), so an action such as Apply can wait for it to be resolved.
   * Only changes are reported; edited text is the field's own, so it is reported as unresolved
   * until it is valid, replaced or reset, and as resolved when the field unmounts.
   */
  onHexUnresolvedChange?: (unresolved: boolean) => void;
}

const LEGENDS: Record<Role, string> = { background: 'Background colour', glyph: 'Glyph colour' };
const COUNTERPARTS: Record<Role, string> = { background: 'glyph colour', glyph: 'background colour' };
const HEX_ERROR = 'Enter six hexadecimal digits, such as #1A2B3C.';
const VALUE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

interface LatestProposal {
  id: number;
  /** The replacement the proposal was made in: after a replacement it can no longer announce */
  replacementId: number;
  source: ProposalSource;
  state: 'pending' | 'settled' | 'superseded';
  settlement?: ProposalStatus;
  /** For a range proposal: the range values to remember if it is accepted */
  hsv?: Hsv;
  /** The interaction ended while it was pending: announce when it settles */
  awaiting: boolean;
  announced: boolean;
}

const sameColor = (a: RgbColor, b: RgbColor) => a.r === b.r && a.g === b.g && a.b === b.b;

/**
 * The memory for a colour: its HSV, unrounded (the hue below 360). With a previous memory, a grey
 * keeps its hue, and black its hue and saturation, which the colour itself does not have.
 */
function toMemory(color: RgbColor, previous: Hsv | null): Hsv {
  const { h, s, v } = rgbToHsv(color);
  if (previous && v === 0) return { h: previous.h, s: previous.s, v: 0 };
  if (previous && s === 0) return { h: previous.h, s: 0, v };
  return { h, s, v };
}

/** The ranges' whole values for a memory: the hue within 0 to 359 */
const toShown = (memory: Hsv): Hsv => ({
  h: Math.round(memory.h) % 360,
  s: Math.round(memory.s),
  v: Math.round(memory.v),
});

/** The text for a settlement, for the visible status line and the announcement */
function describeSettlement(settlement: ProposalStatus, role: Role): string {
  switch (settlement.outcome) {
    case 'accepted':
      return `Accepted ${formatHexColor(settlement.result!)}.`;
    case 'adjusted':
      return `Adjusted to ${formatHexColor(settlement.result!)} to meet 3:1.`;
    case 'rejected':
      return `Not applied: below 3:1 against the ${COUNTERPARTS[role]}.`;
    case 'failed':
      return 'Couldn’t adjust this colour; not applied.';
  }
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** An active surface drag, as the field sees it */
interface ActiveDrag {
  /** The hue the drag's proposals use */
  hue: number;
  /** The replacement it was set in: after another, the next pick takes the restored hue */
  replacementId: number;
}

interface SurfaceDrag {
  pointerId: number;
  /** The replacement the drag last picked in: after a replacement, every position is new */
  replacementId: number;
  /** The last position proposed, so an unchanged position is not proposed again */
  last: { s: number; v: number } | null;
}

interface ColorSurfaceProps {
  /** The hue drawn: the active drag's while one is active, otherwise the memory's */
  hue: number;
  /** The marker's place: the memory's (accepted) saturation and brightness */
  saturation: number;
  brightness: number;
  /** The accepted colour, which the marker is filled with */
  color: RgbColor;
  /** The other colour as accepted, which the valid-region overlay measures against */
  reference: RgbColor;
  replacementId: number;
  /** A captured drag starts, before its first pick */
  onStart: () => void;
  onPick: (s: number, v: number) => void;
  onEnd: () => void;
}

/**
 * The saturation and brightness surface: a pointer-only shortcut, hidden from assistive
 * technology, with the valid-region overlay over its colours and, above that, a marker at the
 * memory's (accepted) position. It handles the pointer only; the field decides the hue each pick
 * is proposed in. The overlay takes no pointer events, so they all reach the surface.
 */
function ColorSurface({
  hue,
  saturation,
  brightness,
  color,
  reference,
  replacementId,
  onStart,
  onPick,
  onEnd,
}: ColorSurfaceProps) {
  const dragRef = useRef<SurfaceDrag | null>(null);

  const pick = (drag: SurfaceDrag, event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return; // a zero-size surface, or invalid coordinates
    if (drag.replacementId !== replacementId) {
      drag.replacementId = replacementId;
      drag.last = null;
    }
    const s = clamp01(x) * 100;
    const v = (1 - clamp01(y)) * 100;
    if (drag.last && drag.last.s === s && drag.last.v === v) return;
    drag.last = { s, v };
    onPick(s, v);
  };

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current || event.button !== 0) return; // one pointer at a time; the main button only
    const drag: SurfaceDrag = { pointerId: event.pointerId, replacementId, last: null };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Without capture the drag could miss its end outside the surface: the press picks once
      // (in the memory's hue, as no drag is active) and ends
      pick(drag, event);
      onEnd();
      return;
    }
    dragRef.current = drag;
    onStart();
    pick(drag, event);
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) pick(drag, event);
  };

  // pointerup, pointercancel and lostpointercapture: whichever comes first ends the drag, once
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    onEnd();
  };

  const pureHue = formatHexColor(hsvToRgb({ h: hue, s: 100, v: 100 }));
  return (
    <div
      aria-hidden="true"
      data-color-surface=""
      className="color-field__surface"
      style={
        {
          '--color-field-surface': `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, ${pureHue})`,
        } as CSSProperties
      }
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <ValidRegionOverlay hue={hue} reference={reference} />
      <span
        data-color-marker=""
        className="color-field__marker"
        style={{ left: `${saturation}%`, top: `${100 - brightness}%`, backgroundColor: formatHexColor(color) }}
      />
    </div>
  );
}

const ColorField = ({ role, editor, onHexUnresolvedChange, hints }: ColorFieldProps) => {
  const id = useId();
  const color = editor.draft[role];

  const [memory, setMemory] = useState(() => toMemory(color, null));
  const [memoryColor, setMemoryColor] = useState(color);
  const [text, setText] = useState(() => formatHexColor(color));
  const [dirty, setDirty] = useState(false);
  const [hexError, setHexError] = useState<string | null>(null);
  /** The raw text the shown error was announced for, so it is not announced again unchanged */
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [hexFocused, setHexFocused] = useState(false);
  const [syncedColor, setSyncedColor] = useState(color);
  const [seenReplacement, setSeenReplacement] = useState(editor.replacementId);
  const [announcement, setAnnouncement] = useState<{ text: string; n: number } | null>(null);
  const latestRef = useRef<LatestProposal | null>(null);
  /**
   * The active surface drag (null while none is): the hue its proposals use, read by the
   * handlers, with the state it is shown from. Set only by events: a drag's start and end, a
   * rebase on an accepted range or hex change, and the first pick after a replacement.
   */
  const activeRef = useRef<ActiveDrag | null>(null);
  const [activeHue, setActiveHue] = useState<number | null>(null);
  const setActive = (next: ActiveDrag | null) => {
    activeRef.current = next;
    setActiveHue(next ? next.hue : null);
  };

  // Adjusting state when props change, during render, so no stale value is ever painted
  if (editor.replacementId !== seenReplacement) {
    setSeenReplacement(editor.replacementId);
    // A drag through a replacement continues in the restored hue: shown at once, and taken by
    // its next pick (pickOnSurface), which sees the new replacement
    if (activeHue !== null) setActiveHue(toMemory(color, null).h);
    setMemory(toMemory(color, null));
    setMemoryColor(color);
    setText(formatHexColor(color));
    setDirty(false);
    setHexError(null);
    setErrorFor(null);
    setSyncedColor(color);
    setAnnouncement(null);
  } else {
    if (!sameColor(color, memoryColor)) {
      setMemory(toMemory(color, memory));
      setMemoryColor(color);
    }
    if (!sameColor(color, syncedColor)) {
      setSyncedColor(color);
      if (!hexFocused) {
        setText(formatHexColor(color));
        setDirty(false);
        setHexError(null);
        setErrorFor(null);
      }
    }
  }

  const announce = (message: string) => setAnnouncement((previous) => ({ text: message, n: (previous?.n ?? 0) + 1 }));

  const announceOnce = (latest: LatestProposal) => {
    if (latest.announced || !latest.settlement) return;
    latest.announced = true;
    const { settlement } = latest;
    // A range acceptance is not announced: the range already speaks its new value
    if (settlement.outcome === 'accepted' && latest.source !== 'hex') return;
    announce(describeSettlement(settlement, role));
  };

  const remember = (latest: LatestProposal, settlement: ProposalStatus) => {
    if (settlement.outcome === 'accepted' && latest.hsv && settlement.result) {
      setMemory(latest.hsv);
      setMemoryColor(settlement.result);
    }
    followHue(latest, settlement);
  };

  /**
   * Rebases an active surface drag on a colour change that did not come from the surface. Decided
   * by the settled proposal's source, never by comparing hues (a near-grey's HSV hue is unstable):
   * - the surface's own proposals, accepted or adjusted, never rebase it;
   * - an accepted range proposal rebases it to the hue the ranges proposed in;
   * - an accepted hex proposal, or an adjusted range or hex one, rebases it to the committed
   *   colour's own hue, if it has one: a grey or black has none, so the drag keeps its hue.
   */
  const followHue = (latest: LatestProposal, settlement: ProposalStatus) => {
    const active = activeRef.current;
    if (!active || latest.source === 'surface' || !settlement.result) return;
    let hue: number | null = null;
    if (settlement.outcome === 'accepted' && latest.hsv) hue = latest.hsv.h;
    else {
      const { h, s, v } = rgbToHsv(settlement.result);
      if (s > 0 && v > 0) hue = h;
    }
    if (hue !== null) setActive({ hue, replacementId: latest.replacementId });
  };

  const onSettle = (s: Settlement) => {
    const latest = latestRef.current;
    if (!latest || s.id !== latest.id) return; // an older proposal of this field
    if (s.outcome === 'superseded') {
      latest.state = 'superseded';
      latest.awaiting = false;
      return;
    }
    const settlement = s as ProposalStatus;
    latest.state = 'settled';
    latest.settlement = settlement;
    remember(latest, settlement);
    if (latest.awaiting) {
      latest.awaiting = false;
      announceOnce(latest);
    }
  };

  const submit = (proposal: RgbColor, source: ProposalSource, hsv?: Hsv) => {
    const ticket = editor.propose(role, proposal, source, onSettle);
    const latest: LatestProposal = {
      id: ticket.id,
      replacementId: editor.replacementId,
      source,
      state: ticket.outcome === 'pending' ? 'pending' : 'settled',
      settlement: ticket.outcome === 'pending' ? undefined : ticket.settlement,
      hsv,
      awaiting: false,
      announced: false,
    };
    latestRef.current = latest;
    if (latest.settlement) remember(latest, latest.settlement);
  };

  // Ends the interaction of the latest proposal only if it came from this source: pressing the
  // surface blurs a focused range or hex input, and that blur must not end the surface's proposal
  const endInteraction = (source: ProposalSource) => {
    const latest = latestRef.current;
    if (!latest || latest.replacementId !== editor.replacementId || latest.source !== source) return;
    if (latest.state === 'pending') latest.awaiting = true;
    else if (latest.state === 'settled') announceOnce(latest);
    else latest.awaiting = false;
  };

  /**
   * The HSV the controls show and the ranges propose from: the memory, in the active drag's hue
   * while one is active (an adjustment of the drag's own proposal may give the memory another hue)
   */
  const effective: Hsv = activeHue === null ? memory : { ...memory, h: activeHue };

  // Ranges
  const changeChannel = (channel: Channel, value: number) => {
    const hsv = { ...effective, [channel]: value }; // the moved channel whole, the others unrounded
    submit(hsvToRgb(hsv), 'range', hsv);
  };
  const endOnValueKey = (event: KeyboardEvent) => {
    if (VALUE_KEYS.has(event.key)) endInteraction('range');
  };
  const endRange = () => endInteraction('range');

  // Surface: a drag proposes in its own hue, fixed when it starts, so an adjustment of its own
  // proposal never moves it; only followHue (above) and a replacement rebase it
  const startSurface = () => setActive({ hue: memory.h, replacementId: editor.replacementId });
  const pickOnSurface = (s: number, v: number) => {
    let active = activeRef.current;
    if (active && active.replacementId !== editor.replacementId) {
      active = { hue: memory.h, replacementId: editor.replacementId }; // the restored memory
      setActive(active);
    }
    const hsv = { h: active ? active.hue : memory.h, s, v };
    submit(hsvToRgb(hsv), 'surface', hsv);
  };
  const endSurface = () => {
    setActive(null); // the accepted memory's hue is shown again; the next drag starts from it
    endInteraction('surface');
  };

  // Hex input
  /**
   * Once the text is no longer the valid value this field proposed, a hex proposal of its own
   * that is still waiting is withdrawn, so it cannot apply behind invalid text. Only that exact
   * proposal: a settled one, or another field's, is left alone. Withdrawing settles it as
   * superseded, through onSettle, so it never announces.
   */
  const withdrawPendingHex = () => {
    const latest = latestRef.current;
    if (!latest || latest.source !== 'hex' || latest.state !== 'pending') return;
    editor.withdraw(latest.id);
    latest.state = 'superseded'; // as onSettle has just recorded; also if it was no longer waiting
    latest.awaiting = false;
  };
  const showHexError = () => {
    setHexError(HEX_ERROR);
    if (errorFor !== text) {
      setErrorFor(text);
      announce(HEX_ERROR);
    }
  };
  const changeText = (raw: string) => {
    setText(raw); // kept exactly: never trimmed, stripped or completed
    setDirty(true);
    const parsed = parseHexColor(raw);
    if (!parsed) {
      withdrawPendingHex();
      return;
    }
    setHexError(null);
    setErrorFor(null);
    submit(parsed, 'hex'); // proposed as typed; announced only on Enter or blur
  };
  const commitText = () => {
    if (!dirty) return;
    if (parseHexColor(text)) endInteraction('hex');
    else showHexError();
  };
  const blurText = () => {
    setHexFocused(false);
    if (!dirty) {
      // Unedited text follows the accepted colour, which may have changed while the input had
      // focus (pressing the surface commits before the input loses focus). Display only: nothing
      // is proposed, validated or announced, and the draft is unchanged.
      const accepted = formatHexColor(color);
      if (text !== accepted) setText(accepted);
      return;
    }
    if (parseHexColor(text)) {
      setText(formatHexColor(color)); // valid text follows the accepted colour
      setDirty(false);
      endInteraction('hex');
    } else {
      showHexError();
    }
  };

  // Edited hex text that is not a complete, valid value, reported to the owner (UI-15 S5b, CP2)
  // only when that changes. From a layout effect, so the owner's state is current before the next
  // event: a click right after a keystroke, a blur or a reset sees it. The latest callback is kept
  // in a ref, so a new callback on each render neither repeats nor loops the report
  const hexUnresolved = dirty && parseHexColor(text) === null;
  const onHexUnresolvedRef = useRef(onHexUnresolvedChange);
  useLayoutEffect(() => {
    onHexUnresolvedRef.current = onHexUnresolvedChange;
  });
  useLayoutEffect(() => {
    if (!hexUnresolved) return;
    const report = onHexUnresolvedRef;
    report.current?.(true);
    // Resolved again: the text became valid, or was replaced, reset or unmounted
    return () => report.current?.(false);
  }, [hexUnresolved]);

  const status = editor.status[role];
  const errorId = `${id}-hex-error`;
  /** The hex text's own colour, for its indicator: null unless it is a complete, valid value */
  const typedColor = parseHexColor(text);
  const shown = toShown(effective);

  const ranges: { channel: Channel; label: string; max: number; valueText: string; unit: string; track: string }[] = [
    {
      channel: 'h',
      label: 'Hue',
      max: 359,
      valueText: `${shown.h} degrees`,
      unit: '°',
      track: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
    },
    {
      channel: 's',
      label: 'Saturation',
      max: 100,
      valueText: `${shown.s} percent`,
      unit: '%',
      track: `linear-gradient(to right, ${formatHexColor(hsvToRgb({ ...effective, s: 0 }))}, ${formatHexColor(hsvToRgb({ ...effective, s: 100 }))})`,
    },
    {
      channel: 'v',
      label: 'Brightness',
      max: 100,
      valueText: `${shown.v} percent`,
      unit: '%',
      track: `linear-gradient(to right, #000000, ${formatHexColor(hsvToRgb({ ...effective, v: 100 }))})`,
    },
  ];

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 text-sm font-medium text-fg">{LEGENDS[role]}</legend>

      <ColorSurface
        hue={effective.h}
        saturation={memory.s}
        brightness={memory.v}
        color={color}
        reference={editor.draft[role === 'background' ? 'glyph' : 'background']}
        replacementId={editor.replacementId}
        onStart={startSurface}
        onPick={pickOnSurface}
        onEnd={endSurface}
      />

      {ranges.map(({ channel, label, max, valueText, unit, track }) => {
        const rangeId = `${id}-${channel}`;
        const labelElement = (
          <label htmlFor={rangeId} className="text-fg-muted">
            {label}
          </label>
        );
        const hintKey = rangeId;
        const focusHint = hints?.tooltip.focusTarget(hintKey, CHANNEL_HINTS[channel]);
        return (
          <div key={channel} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {hints ? (
                // The label and its icon: hovering either shows the hint
                <span className="flex items-center gap-1" {...hints.tooltip.hoverArea(hintKey, CHANNEL_HINTS[channel])}>
                  {labelElement}
                  <HintIcon anchor={hints.tooltip.anchor(hintKey)} />
                </span>
              ) : (
                labelElement
              )}
              <span className="tabular-nums text-fg-muted" aria-hidden="true">
                {shown[channel]}
                {unit}
              </span>
            </div>
            <input
              id={rangeId}
              type="range"
              min={0}
              max={max}
              step={1}
              value={shown[channel]}
              aria-valuetext={valueText}
              aria-describedby={hints?.describedBy[channel]}
              onChange={(event) => changeChannel(channel, Number(event.target.value))}
              onPointerUp={endRange}
              onPointerCancel={endRange}
              onKeyUp={endOnValueKey}
              onFocus={focusHint?.onFocus}
              onBlur={() => {
                endRange();
                focusHint?.onBlur();
              }}
              className="color-field__range focus-ring"
              style={{ '--color-field-track': track } as CSSProperties}
            />
          </div>
        );
      })}

      <div className="space-y-1">
        <label htmlFor={`${id}-hex`} className="block text-sm text-fg-muted">
          Hex
        </label>
        <div className="relative">
          <input
            id={`${id}-hex`}
            type="text"
            value={text}
            onChange={(event) => changeText(event.target.value)}
            onFocus={() => setHexFocused(true)}
            onBlur={blurText}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault(); // Enter commits the hex text; it never submits a form
              commitText();
            }}
            aria-invalid={hexError !== null}
            aria-describedby={hexError ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            // Left padding always room for the indicator, so the text never moves as it comes and goes
            className={`w-full rounded border bg-well py-2 pr-3 pl-8 font-mono text-sm text-fg shadow-inner focus-ring-inset ${
              hexError ? 'border-danger' : 'border-line-strong'
            }`}
          />
          {/* The typed colour, only while the text is a valid value: never the accepted colour behind
              invalid text. 0.5rem in, clear of the 2px inset focus outline */}
          {typedColor && (
            <span
              aria-hidden="true"
              data-hex-swatch=""
              className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 rounded-sm border border-line-strong forced-colors:forced-color-adjust-none"
              style={{ backgroundColor: formatHexColor(typedColor) }}
            />
          )}
        </div>
        {hexError && (
          <p id={errorId} className="text-sm text-danger">
            {hexError}
          </p>
        )}
      </div>

      {/* The newest outcome for this colour, shown; announcements go to the live region below */}
      <p data-status-line="" className="min-h-5 text-sm text-fg-muted">
        {status ? describeSettlement(status, role) : ''}
      </p>
      <p role="status" className="sr-only">
        {announcement && <span key={announcement.n}>{announcement.text}</span>}
      </p>
    </fieldset>
  );
};

export default ColorField;
