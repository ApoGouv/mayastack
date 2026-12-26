/**
 * The Custom Material editor's controls (UI-15 S4b): one shared "Adjust to meet contrast" switch,
 * before the glyph and background colour fields (glyph first, as the user changed it after CP3b),
 * all working on one draft (useMaterialDraft).
 *
 * - The switch reflects and sets the draft's adjustment mode, for both fields. It starts off with
 *   each mount of the draft and is never saved.
 * - The fields stay mounted across a replacement of the draft (resetToBaseline, replaceDraft):
 *   each resets its own memory, text, error and announcements on the new replacementId, so a
 *   focused control keeps its focus.
 * - Mounted by the Custom Material dialog (UI-15 S5b), which owns Reset, Apply and Cancel; it is
 *   told of invalid or incomplete hex text through onUnresolvedInputChange, so Apply can wait for it.
 * - Hints (CP3c): the switch's explanation and the ranges' are shown in one shared tooltip
 *   (useHintTooltip), given by the dialog, which renders it once and shares it with Random colours.
 *   Each opens from hovering its label or the decorative information icon after it, never the
 *   control itself, or on its control's keyboard focus; each control is described by the same
 *   text, kept here, visually hidden.
 *
 * RandomColours (CP3c), exported beside it, is placed by the dialog over the preview's lower-right
 * corner (CP3c refinement, 2026-11-30). It replaces both colours at once with a random pair meeting
 * 3:1 (randomMaterial), through replaceDraft as Reset does: a waiting proposal is superseded, the
 * status, invalid hex text and errors are cleared, and the adjustment setting is kept. Each use is
 * announced once with the new pair, in its own live region; no other change of the draft is
 * announced there.
 */
import { useId, useState } from 'react';
import ColorField, { type Channel, type ColorFieldHints } from '@/components/inputs/ColorField';
import HintIcon from '@/components/inputs/HintIcon';
import ToggleSwitch from '@/components/inputs/ToggleSwitch';
import { Casino } from '@components/icons/Casino';
import { ADJUST_HINT, CHANNEL_HINTS, RANDOM_HINT } from '@constants/materialHints';
import type { HintTooltip } from '@hooks/useHintTooltip';
import type { MaterialDraftEditor, Role } from '@hooks/useMaterialDraft';
import { formatHexColor } from '@utils/materials';
import { randomMaterial } from '@utils/randomMaterial';

interface MaterialColorEditorProps {
  editor: MaterialDraftEditor;
  /** The dialog's one hint tooltip, which it renders; shared with RandomColours */
  hintTooltip: HintTooltip;
  /**
   * Told when a colour's hex input starts or stops holding invalid or incomplete edited text
   * (ColorField's onHexUnresolvedChange), for an action that must wait for it, such as Apply
   */
  onUnresolvedInputChange?: (role: Role, unresolved: boolean) => void;
}

const CHANNELS: readonly Channel[] = ['h', 's', 'v'];

/**
 * An icon button on its own opaque chip, as it lies over the preview, partly on the draft's
 * background colour: the theme's raised surface and border keep it legible whatever that colour.
 * 36 px square (the 18 px icon centred), a more comfortable touch target than the 30 px icon
 * buttons, while still leaving the numeral clear
 */
const RANDOM_BUTTON_CLASS =
  'inline-flex size-9 cursor-pointer items-center justify-center rounded border border-line bg-surface-raised text-fg-muted shadow-sm hover:bg-surface-hover hover:text-fg active:bg-surface-active focus-ring';

/** Random colours: the button, its description and its own live region */
export function RandomColours({ editor, hintTooltip }: { editor: MaterialDraftEditor; hintTooltip: HintTooltip }) {
  const hintId = useId();
  const [announcement, setAnnouncement] = useState<{ text: string; n: number } | null>(null);

  const randomize = () => {
    const material = randomMaterial();
    editor.replaceDraft(material);
    const text = `Random colours: glyph ${formatHexColor(material.glyph)}, background ${formatHexColor(material.background)}.`;
    setAnnouncement((previous) => ({ text, n: (previous?.n ?? 0) + 1 }));
  };

  return (
    <>
      <button
        type="button"
        aria-label="Random colours"
        aria-describedby={hintId}
        onClick={randomize}
        className={RANDOM_BUTTON_CLASS}
        // Its hint keeps clear of its focus ring (TOOLTIP_MIDDLEWARES)
        data-tooltip-clearance=""
        {...hintTooltip.hoverArea('random', RANDOM_HINT)}
        {...hintTooltip.focusTarget('random', RANDOM_HINT)}
      >
        <Casino className="h-4.5 w-4.5" aria-hidden="true" {...hintTooltip.anchor('random')} />
      </button>
      {/* Its description, as its hint says it, in the page whether or not the hint is shown */}
      <p id={hintId} className="sr-only">
        {RANDOM_HINT}
      </p>
      <p role="status" data-random-announcement="" className="sr-only">
        {announcement && <span key={announcement.n}>{announcement.text}</span>}
      </p>
    </>
  );
}

const MaterialColorEditor = ({ editor, hintTooltip, onUnresolvedInputChange }: MaterialColorEditorProps) => {
  const baseId = useId();
  const hintId = `${baseId}-adjust-hint`;
  const fieldHints: ColorFieldHints = {
    tooltip: hintTooltip,
    describedBy: { h: `${baseId}-hint-h`, s: `${baseId}-hint-s`, v: `${baseId}-hint-v` },
  };

  return (
    <div className="space-y-4">
      {/* The switch's hint: on hovering its label or icon only (labelAreaProps), never the switch
          itself, and on the switch's keyboard focus, which reaches this wrapper. The hint keeps clear
          of the switch's focus ring (TOOLTIP_MIDDLEWARES) */}
      <div data-tooltip-clearance='[role="switch"]' {...hintTooltip.focusTarget('adjust', ADJUST_HINT)}>
        <ToggleSwitch
          label="Adjust to meet contrast"
          value={editor.adjust}
          onChange={editor.setAdjust}
          describedBy={hintId}
          labelAddon={<HintIcon anchor={hintTooltip.anchor('adjust')} />}
          labelAreaProps={hintTooltip.hoverArea('adjust', ADJUST_HINT)}
        />
      </div>
      {/* The controls' descriptions, as their hints say them: in the page whether or not a hint is shown */}
      <div className="sr-only">
        <p id={hintId}>{ADJUST_HINT}</p>
        {CHANNELS.map((channel) => (
          <p key={channel} id={fieldHints.describedBy[channel]}>
            {CHANNEL_HINTS[channel]}
          </p>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ColorField
          role="glyph"
          editor={editor}
          hints={fieldHints}
          onHexUnresolvedChange={onUnresolvedInputChange && ((unresolved) => onUnresolvedInputChange('glyph', unresolved))}
        />
        <ColorField
          role="background"
          editor={editor}
          hints={fieldHints}
          onHexUnresolvedChange={onUnresolvedInputChange && ((unresolved) => onUnresolvedInputChange('background', unresolved))}
        />
      </div>
    </div>
  );
};

export default MaterialColorEditor;
