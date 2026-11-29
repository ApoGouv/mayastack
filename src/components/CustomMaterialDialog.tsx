/**
 * The Custom Material dialog (UI-15 S5b): a native modal `<dialog>` holding the material editor
 * (MaterialColorEditor) on a draft of the applied colours.
 *
 * - Opened with showModal() while `open` is true; rendered into document.body, outside the settings
 *   panel's fieldsets, so its controls are not announced as part of their groups.
 * - The editor and its draft (useMaterialDraft) are mounted only while the dialog is open, so each
 *   opening starts a new session: the draft's baseline is the material applied at that moment, and
 *   its adjustment setting starts off. Closing unmounts them, which discards the draft and any
 *   proposal still waiting for its frame; nothing is saved.
 * - Every way of closing it (Cancel, or Escape through the native `cancel` event) ends in the
 *   native `close` event, which calls onClose. The opener restores focus there, explicitly, once
 *   the dialog is closed and the page is no longer inert.
 * - A click on the backdrop does nothing: the draft is never lost to a stray click or tap.
 * - Reset restores the material applied when this session opened (resetToBaseline), changing the
 *   draft only: it saves nothing, keeps the dialog open and leaves the adjustment setting as it is.
 * - The draft's contrast is shown truncated (formatContrastRatio); only a change between meeting and
 *   not meeting 3:1 is announced. Apply is available only while the draft meets 3:1, unrounded.
 * - Apply (CP2) first settles any proposal still waiting for its frame (settleNow) and decides on
 *   the draft and status as they then stand, not as last rendered. If settling changed the pair
 *   (an adjustment), nothing is applied: the adjusted colour is rendered, and the next Apply
 *   applies it. A failed or rejected colour, or invalid or incomplete hex text, keeps the dialog
 *   open with its field's feedback and a visible reason beside Apply. Otherwise it applies the pair
 *   with setMaterial, once, both colours together, and closes; an unchanged pair closes without
 *   being applied or saved.
 * - A preview (CP3) shows the draft, never the applied material, on a fixed sample numeral:
 *   MaterialPreview, mounted with the session. Opening focuses the editor's first control, not
 *   the preview, which comes before it.
 */
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDisplaySettings } from '@/hooks/useDisplaySettings';
import { useMaterialDraft, type DraftStatus, type Role } from '@hooks/useMaterialDraft';
import {
  CUSTOM_MIN_CONTRAST,
  formatContrastRatio,
  isMaterial,
  materialContrast,
  meetsContrast,
  type Material,
} from '@utils/materials';
import MaterialColorEditor from '@components/MaterialColorEditor';
import MayanRenderer from '@components/MayanRenderer';
import { NUMERAL_LAYOUTS } from '@constants/numeralLayouts';
import { getNumeralSize } from '@utils/tierGuides';

interface CustomMaterialDialogProps {
  /** Whether the dialog is open: shown modally while true */
  open: boolean;
  /** Called when the dialog has closed, by any means */
  onClose: () => void;
}

/**
 * The preview's numeral, always the same, whatever the viewer shows: one Number-mode group of
 * three tiers, 19, 0 and 7 (a shell, bars and dots), so the preview stays small
 */
const SAMPLE_DIGIT_GROUPS: readonly (readonly number[])[] = Object.freeze([Object.freeze([19, 0, 7])]);
const SAMPLE_LAYOUT = NUMERAL_LAYOUTS.number;
const SAMPLE_WIDTH = getNumeralSize(SAMPLE_DIGIT_GROUPS as number[][], SAMPLE_LAYOUT).width;

/**
 * The draft material on the sample numeral (UI-15 S5b, CP3): the application's own renderer, a
 * second instance, at 100% whatever the viewer's zoom, with no grid (and so no pattern ID) and no
 * export reference. Passive: a named group that can be scrolled from the keyboard, its glyphs
 * exposed only as one image, with no announcements.
 */
function MaterialPreview({ draft }: { draft: Material }) {
  return (
    <div
      data-material-preview-band=""
      // Sticky only where the screen is tall enough (32rem) to leave the editor room beneath it;
      // below that, it scrolls with the body. Opaque and above the editor, which scrolls under it
      className="z-10 border-b border-line bg-surface-raised px-4 pt-4 pb-3 [@media(min-height:32rem)]:sticky [@media(min-height:32rem)]:top-0"
    >
      <p className="mb-2 text-sm font-medium text-fg">
        Preview
        <span className="font-normal text-fg-muted"> · Sample numeral</span>
      </p>
      {/* Named "Preview" alone: the caption is read in the text above. Its focus outline is drawn
          inside it (focus-ring-inset): below sm it spans the scrolling body, which would clip one
          drawn outside */}
      <div
        data-material-preview=""
        tabIndex={0}
        role="group"
        aria-label="Preview"
        className="max-h-[min(15rem,30svh)] overflow-auto overscroll-contain rounded bg-well focus-ring-inset max-sm:-mx-4 max-sm:rounded-none"
      >
        {/* An explicit width, as the SVG fills its container: 100%. Centred by its margins, which
            become 0 when it overflows, so its left edge stays reachable */}
        <div role="img" aria-label="Numeral in the draft colours" className="mx-auto" style={{ width: `${SAMPLE_WIDTH}px` }}>
          <MayanRenderer
            digitGroups={SAMPLE_DIGIT_GROUPS as number[][]}
            {...SAMPLE_LAYOUT}
            scale={1}
            showGrid={false}
            backgroundColor={{ ...draft.background, a: 1 }}
            glyphColor={{ ...draft.glyph, a: 1 }}
          />
        </div>
      </div>
    </div>
  );
}

const BUTTON_CLASS =
  'cursor-pointer px-3 py-1.5 text-sm rounded border border-line-strong bg-surface text-fg hover:border-accent-fg hover:bg-accent-subtle active:bg-surface-active focus-ring';
// The primary action, styled as the Export dialog's Export button: the gold fill with its
// accent-fg border, and its disabled state
const APPLY_CLASS =
  'cursor-pointer px-3 py-1.5 text-sm font-medium rounded border border-accent-fg bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-active focus-ring disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-accent disabled:active:bg-accent';

const sameColor = (a: Material['background'], b: Material['background']) => a.r === b.r && a.g === b.g && a.b === b.b;
const sameMaterial = (a: Material, b: Material) => sameColor(a.background, b.background) && sameColor(a.glyph, b.glyph);

type UnresolvedInput = Readonly<Record<Role, boolean>>;
const NO_UNRESOLVED_INPUT: UnresolvedInput = Object.freeze({ background: false, glyph: false });

/**
 * Why Apply must wait for the user, other than contrast, or null: a colour whose newest outcome
 * failed, or one that was rejected or holds invalid or incomplete hex text. A rejection stays until
 * that colour has a new accepted (or adjusted) proposal, or Reset; it is not cleared when the hex
 * input shows the accepted colour again.
 */
const blockedReason = (status: DraftStatus, unresolved: UnresolvedInput): string | null => {
  const outcomes = [status.background?.outcome, status.glyph?.outcome];
  if (outcomes.includes('failed')) return 'The colour couldn’t be adjusted. Change it or reset before applying.';
  if (outcomes.includes('rejected') || unresolved.background || unresolved.glyph) {
    return 'Resolve the colour marked above before applying.';
  }
  return null;
};

/** What the contrast line says, and what is announced when the pair starts or stops meeting it */
const contrastVerdict = (passes: boolean) =>
  passes
    ? `Meets the ${CUSTOM_MIN_CONTRAST}:1 minimum.`
    : `Below the ${CUSTOM_MIN_CONTRAST}:1 minimum. Change a colour to apply.`;

/**
 * One editing session: the draft of the material applied when it mounted, its contrast, and its
 * actions. Apply is available only while the draft meets the custom minimum, judged on the
 * unrounded ratio; the ratio shown is truncated (formatContrastRatio), never rounded up.
 */
function CustomMaterialSession({
  applied,
  onCancel,
  onApplied,
}: {
  applied: Material;
  onCancel: () => void;
  onApplied: () => void;
}) {
  const { setMaterial } = useDisplaySettings();
  const editor = useMaterialDraft(applied);
  const contrastId = useId();
  const reasonId = useId();

  // Each colour's invalid or incomplete hex text, as its field reports it (no text is kept here)
  const [unresolvedInput, setUnresolvedInput] = useState(NO_UNRESOLVED_INPUT);
  const reportUnresolvedInput = useCallback(
    (role: Role, unresolved: boolean) =>
      setUnresolvedInput((previous) => (previous[role] === unresolved ? previous : { ...previous, [role]: unresolved })),
    []
  );

  const ratio = materialContrast(editor.draft);
  const passes = meetsContrast(ratio, CUSTOM_MIN_CONTRAST);
  const reason = blockedReason(editor.status, unresolvedInput);

  // Announced only when the pair starts or stops meeting the minimum, never on each ratio change
  // while a colour is dragged: adjusted during render, as React allows for state derived from props
  const [announcedPasses, setAnnouncedPasses] = useState(passes);
  const [announcement, setAnnouncement] = useState('');
  if (passes !== announcedPasses) {
    setAnnouncedPasses(passes);
    setAnnouncement(contrastVerdict(passes));
  }

  // Decided on the draft and status as they stand once any waiting proposal has settled
  // (settleNow), not as last rendered; these checks also hold while a render is still to come,
  // so they stay even though the button is disabled for the same reasons
  const apply = () => {
    const settled = editor.settleNow();
    // Settling changed the pair (an adjustment): it is rendered first, and the next Apply applies it
    if (!sameMaterial(settled.draft, editor.draft)) return;
    // A failed, rejected or unresolved colour waits for the user, whatever the pair's contrast
    if (blockedReason(settled.status, unresolvedInput) !== null) return;
    if (!meetsContrast(materialContrast(settled.draft), CUSTOM_MIN_CONTRAST)) return;
    // An unchanged pair closes without being applied again, so nothing is saved
    if (!sameMaterial(settled.draft, applied)) setMaterial(settled.draft);
    onApplied();
  };

  return (
    <>
      {/* The body scrolls on its own; its sections carry their own padding, so the preview band
          can stick flush to its top */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-themed">
        <MaterialPreview draft={editor.draft} />
        <div data-dialog-editor="" className="px-4 py-4">
          <MaterialColorEditor editor={editor} onUnresolvedInputChange={reportUnresolvedInput} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-line px-4 py-3">
        <div className="mr-auto min-w-0 space-y-1 text-sm">
          <p id={contrastId} data-contrast-line="">
            <span className="font-medium tabular-nums">Contrast {formatContrastRatio(ratio)}:1</span>{' — '}
            <span className={passes ? 'text-fg-muted' : 'text-fg'}>{contrastVerdict(passes)}</span>
          </p>
          {/* Not a live region: each field announces its own rejection, failure or hex error */}
          {reason && (
            <p id={reasonId} data-apply-blocked="">
              {reason}
            </p>
          )}
        </div>
        <p role="status" className="sr-only">
          {announcement}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={editor.resetToBaseline} className={BUTTON_CLASS}>
            Reset
          </button>
          <button type="button" onClick={onCancel} className={BUTTON_CLASS}>
            Cancel
          </button>
          <button
            type="button"
            onClick={apply}
            disabled={!passes || reason !== null}
            aria-describedby={reason ? `${contrastId} ${reasonId}` : contrastId}
            className={APPLY_CLASS}
          >
            Apply
          </button>
        </div>
      </div>
    </>
  );
}

/** What can take focus, as the dialog's first editor control is found */
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function CustomMaterialDialog({ open, onClose }: CustomMaterialDialogProps) {
  const { backgroundColor, glyphColor } = useDisplaySettings();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const unsupportedId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first focusable element, which is the passive preview; the first
      // editor control is focused in its place, at once, in the same task. The preview stays a Tab
      // stop before it. Without the editor (translucent colours), the native choice stands
      dialog.querySelector('[data-dialog-editor]')?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Closing goes through the native close event, as Escape does, so both end the same way
  const cancel = () => dialogRef.current?.close();

  // Only opaque colours can be edited: the colour pickers in the panel can still set translucent
  // ones for the visit, which the draft would reject (its assertMaterial throws)
  const applied = { background: backgroundColor, glyph: glyphColor };
  const editable = isMaterial(applied);

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      // Without the editor, the dialog is described by why it is unavailable, not by how to apply
      aria-describedby={open && !editable ? unsupportedId : descriptionId}
      onClose={onClose}
      className="m-auto max-h-[min(48rem,calc(100svh-2rem))] w-[min(42rem,calc(100%-2rem))] max-w-none flex-col overflow-hidden rounded-lg border border-line bg-surface-raised p-0 text-fg shadow-lg open:flex backdrop:bg-canvas/80 max-sm:mx-0 max-sm:mt-auto max-sm:mb-0 max-sm:max-h-[calc(100svh-1rem)] max-sm:w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
    >
      <div className="border-b border-line px-4 pt-4 pb-3">
        <h2 id={headingId} className="text-lg font-semibold">
          Custom material
        </h2>
        <p id={descriptionId} className="text-sm text-fg-muted">
          Nothing changes until you apply the material.
        </p>
      </div>
      {open &&
        (editable ? (
          <CustomMaterialSession applied={applied} onCancel={cancel} onApplied={cancel} />
        ) : (
          <>
            <p id={unsupportedId} className="px-4 py-4 text-sm">
              The current colours include transparency, which a custom material cannot have. Choose a
              preset, then open Custom again to edit it.
            </p>
            <div className="flex justify-end border-t border-line px-4 py-3">
              <button type="button" onClick={cancel} className={BUTTON_CLASS}>
                Cancel
              </button>
            </div>
          </>
        ))}
    </dialog>,
    document.body
  );
}
