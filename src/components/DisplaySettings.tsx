import { useId, useRef, type MouseEvent } from "react";
import { useDisplaySettings } from "@/hooks/useDisplaySettings";
import ColorPicker from "@components/inputs/ColorPicker";
import ToggleSwitch from "@/components/inputs/ToggleSwitch";
import MaterialSelector from "@components/MaterialSelector";
import { Close } from "@components/icons/Close";

export default function DisplaySettings() {
  const {
    backgroundColor,
    setBackgroundColor,
    glyphColor,
    setGlyphColor,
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
  const viewerGuidesHintId = useId();
  const panelRef = useRef<HTMLFieldSetElement>(null);

  // The Dismiss button disappears with the notice: if it had focus, focus moves to the panel first,
  // so it is not lost to the page. Otherwise (e.g. a mouse click in Safari, which does not focus
  // the button) focus is left where it is
  const dismissNotice = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget === document.activeElement) panelRef.current?.focus();
    dismissUnsupportedMaterialNotice();
  };

  return (
    <fieldset ref={panelRef} tabIndex={-1} className="border border-line rounded-md py-5 px-3 space-y-4 focus-ring">
      <legend className="px-3 font-medium text-fg-muted">
        Stela Material & Glyph Settings
      </legend>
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
      {/* What the exported SVG and PNG show */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-fg-muted">Exported appearance</legend>
        <MaterialSelector />
        <div className="flex flex-wrap items-center gap-4">
          <ColorPicker
            id="background-color-picker-button"
            label="Background color:"
            value={backgroundColor}
            onChange={setBackgroundColor}
            showValue={false}
          />
          <ColorPicker
            id="glyph-color-picker-button"
            label="Glyph color:"
            value={glyphColor}
            onChange={setGlyphColor}
            showValue={false}
          />
          <ToggleSwitch
            label="Show Grid:"
            value={showGrid}
            onChange={setShowGrid}
          />
        </div>
      </fieldset>
      {/* Guides over the numeral in the viewer only, never exported */}
      <fieldset className="space-y-2" aria-describedby={viewerGuidesHintId}>
        <legend className="text-sm font-medium text-fg-muted">Viewer guides</legend>
        <p id={viewerGuidesHintId} className="text-sm text-fg-muted">
          Shown on screen only, not included in exports. Tier annotations are hidden on narrow viewer widths.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <ToggleSwitch
            label="Show Place Tier Guides:"
            value={showPlaceTierGuides}
            onChange={setShowPlaceTierGuides}
          />
          <ToggleSwitch
            label="Show Dividing Hairlines:"
            value={showTierHairlines}
            onChange={setShowTierHairlines}
          />
          <ToggleSwitch
            label="Show Tier Annotations:"
            value={showTierAnnotations}
            onChange={setShowTierAnnotations}
          />
        </div>
      </fieldset>
    </fieldset>
  );
}
