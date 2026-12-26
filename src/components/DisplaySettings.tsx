import { useId, useRef, type MouseEvent } from "react";
import { useDisplaySettings } from "@/hooks/useDisplaySettings";
import ToggleSwitch from "@/components/inputs/ToggleSwitch";
import MaterialSelector from "@components/MaterialSelector";
import { Close } from "@components/icons/Close";
import { Tune } from "@components/icons/Tune";
import HintIcon from "@components/inputs/HintIcon";
import { useHintTooltip } from "@hooks/useHintTooltip";
import { SETTINGS_HINTS, type SettingsHintKey } from "@constants/settingsHints";

/**
 * The panel's two groups, "Exported appearance" and "Viewer guides" (UI-15 S7-CP3): each a
 * container with a thin decorative border (`line`, as the base-20 breakdown's boxes) and rounded
 * corners. Its 1 px border and 12 px side padding take the place of the panel's former ones, so
 * the controls keep the width they had. The top padding, with the legend's bottom margin, is the
 * gap under the legend
 */
const GROUP_CLASS = "rounded-md border border-line px-3 pt-2 pb-1.5 space-y-2";
/**
 * A group's legend, set in the group's top border: its side padding opens a gap in the border, and
 * its negative start margin aligns its text with the controls below. `text-base`, below the card
 * heading's `text-lg` and heading font, above the Material label's `text-sm`. Its own bottom
 * margin (4 px) replaces the 8 px the group's `space-y-2` would give it, and adds to the group's
 * top padding (8 px) before the first control
 */
const GROUP_LEGEND_CLASS = "-ms-1.5 px-1.5 mb-1 text-base font-semibold text-fg-muted";

export default function DisplaySettings() {
  const {
    unsupportedMaterialNotice,
    dismissUnsupportedMaterialNotice,
    showGrid,
    setShowGrid,
    showPlaceTierGuides,
    setShowPlaceTierGuides,
    showTierHairlines,
    setShowTierHairlines,
    showTierAnnotations,
    setShowTierAnnotations
  } = useDisplaySettings();
  const headingId = useId();
  const exportedNoteId = useId();
  const viewerGuidesHintId = useId();
  const viewerGuidesLabelId = useId();
  const panelRef = useRef<HTMLFieldSetElement>(null);

  // UI-15 S7-CP2: the panel's one hint tooltip (useHintTooltip), for Material, the four switches
  // and (S7 follow-up) the Viewer guides legend. Each control is described by its hint's text, in
  // the page whether or not it is shown
  const hints = useHintTooltip();
  const hintBaseId = useId();
  const hintId = (key: SettingsHintKey) => `${hintBaseId}-${key}`;
  /**
   * A switch's hint: an information icon after its label, shown on hovering the label or the icon,
   * never the switch (labelAreaProps), and on the switch's keyboard focus, which reaches its
   * wrapper. The wrapper is a flex row the switch's own width, so the layout is unchanged. Its
   * clearance marker keeps the hint clear of the switch's focus ring (UI-15 S7-CP2 corrections)
   */
  const hintedSwitch = (key: SettingsHintKey, label: string, value: boolean, onChange: (value: boolean) => void) => (
    <div
      className="flex w-full max-w-md"
      data-tooltip-clearance='[role="switch"]'
      {...hints.focusTarget(key, SETTINGS_HINTS[key])}
    >
      <ToggleSwitch
        label={label}
        value={value}
        onChange={onChange}
        describedBy={hintId(key)}
        labelAddon={<HintIcon anchor={hints.anchor(key)} />}
        labelAreaProps={hints.hoverArea(key, SETTINGS_HINTS[key])}
      />
    </div>
  );

  // The Dismiss button disappears with the notice: if it had focus, focus moves to the panel first,
  // so it is not lost to the page. Otherwise (e.g. a mouse click in Safari, which does not focus
  // the button) focus is left where it is
  const dismissNotice = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget === document.activeElement) panelRef.current?.focus();
    dismissUnsupportedMaterialNotice();
  };

  // UI-15 S7-CP1: the card's header, as the viewer and base-20 cards' (an h2 in the heading font,
  // after a decorative accent icon), in place of the panel's legend. It names the panel's fieldset
  // (aria-labelledby), which keeps its group role and name. The heading stays outside the
  // fieldset, so the card is still the fieldset's parent.
  // UI-15 S7-CP3: the panel's fieldset has no border or padding of its own, the card and its
  // heading framing it; its two groups are the visible containers (GROUP_CLASS, GROUP_LEGEND_CLASS).
  // It keeps its rounded corners, which its focus ring follows
  return (
    <>
    <h2 id={headingId} className="font-heading text-lg font-semibold flex items-center gap-2 mb-4">
      <Tune className="w-5 h-5 shrink-0 text-accent-fg" aria-hidden="true" />
      Stela Material & Glyph Settings
    </h2>
    <fieldset
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      className="rounded-md space-y-4 focus-ring"
    >
      {/* UI-15 S2: an unsupported saved colour pair was replaced by Limestone. Shown for this
          visit only: the rejected pair has been removed, and dismissing it is not remembered */}
      {unsupportedMaterialNotice && (
        <div className="flex items-start gap-2 rounded-md border border-line-strong bg-well p-3 text-sm text-fg">
          <p role="status" className="flex-1 min-w-0 self-center">
            Your saved colours couldn’t be used, so the Limestone material has been restored.
          </p>
          <button
            type="button"
            aria-label="Dismiss notice"
            title="Dismiss"
            onClick={dismissNotice}
            className="shrink-0 cursor-pointer p-1.5 rounded text-fg-muted hover:bg-surface-hover hover:text-fg active:bg-surface-active focus-ring"
          >
            <Close className="w-4.5 h-4.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* What the exported SVG and PNG show. The material's colours are chosen in the material
          selector, a preset or Custom (its dialog), since UI-15 S5b CP4 removed the two colour pickers */}
      <fieldset className={GROUP_CLASS} aria-describedby={exportedNoteId}>
        <legend className={GROUP_LEGEND_CLASS}>Exported appearance</legend>
        {/* The group's description, as Viewer guides' (S7 follow-up) */}
        <p id={exportedNoteId} className="text-sm text-fg-muted">
          Included in SVG and PNG exports.
        </p>
        <MaterialSelector hint={{ tooltip: hints, describedBy: hintId("material") }} />
        <div className="flex flex-wrap items-center gap-4">
          {hintedSwitch("grid", "Show Grid:", showGrid, setShowGrid)}
        </div>
      </fieldset>
      {/* Guides over the numeral in the viewer only, never exported. S7 follow-up: the legend has an
          information button, as the Material legend's (MaterialSelector): its keyboard focus and
          activation show the group's hint, which hovering the legend's text or the button shows too.
          The group's name stays "Viewer guides" alone (aria-labelledby); the button, "About Viewer
          guides", is described by the hint's text, in the page, and the tooltip is anchored on its
          hidden icon. The narrow-width note moved to the Tier Annotations hint */}
      <fieldset className={GROUP_CLASS} aria-labelledby={viewerGuidesLabelId} aria-describedby={viewerGuidesHintId}>
        <legend className={GROUP_LEGEND_CLASS}>
          <span className="inline-flex items-center gap-1" {...hints.hoverArea("viewerGuides", SETTINGS_HINTS.viewerGuides)}>
            <span id={viewerGuidesLabelId}>Viewer guides</span>
            {/* At least 24 × 24 px to press, its negative margin keeping the legend's line height */}
            <button
              type="button"
              aria-label="About Viewer guides"
              aria-describedby={hintId("viewerGuides")}
              data-tooltip-clearance=""
              {...hints.focusTarget("viewerGuides", SETTINGS_HINTS.viewerGuides)}
              {...hints.clickTarget("viewerGuides", SETTINGS_HINTS.viewerGuides)}
              className="-m-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-surface-hover focus-ring"
            >
              <HintIcon anchor={hints.anchor("viewerGuides")} />
            </button>
          </span>
        </legend>
        <p id={viewerGuidesHintId} className="text-sm text-fg-muted">
          Shown on screen only, not included in exports.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          {hintedSwitch("placeTierGuides", "Show Place Tier Guides:", showPlaceTierGuides, setShowPlaceTierGuides)}
          {hintedSwitch("tierHairlines", "Show Dividing Hairlines:", showTierHairlines, setShowTierHairlines)}
          {hintedSwitch("tierAnnotations", "Show Tier Annotations:", showTierAnnotations, setShowTierAnnotations)}
        </div>
      </fieldset>
    </fieldset>
    {/* The controls' descriptions, as their hints say them (aria-describedby, by id), and the hints'
        tooltip, after the panel's fieldset (UI-15 S7-CP3 follow-up): neither takes part in its
        `space-y` spacing, so no gap follows Viewer guides, and the tooltip, rendered only while
        open, shifts nothing as it opens and closes. It is positioned `fixed`, by its anchor */}
    <div className="sr-only" data-purpose="settings-hint-descriptions">
      {(Object.keys(SETTINGS_HINTS) as SettingsHintKey[]).map((key) => (
        <p key={key} id={hintId(key)}>
          {SETTINGS_HINTS[key]}
        </p>
      ))}
    </div>
    {hints.tooltip}
    </>
  );
}
