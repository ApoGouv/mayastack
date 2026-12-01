import { useEffect, useId, useRef, useState } from "react";
import { Tooltip, type TooltipRefProps } from "react-tooltip";
import { useDisplaySettings } from "@/hooks/useDisplaySettings";
import {
  findMaterialPreset,
  formatHexColor,
  isMaterial,
  MATERIAL_PRESETS,
  type Material,
  type MaterialPreset,
  type MaterialPresetId,
} from "@utils/materials";
import { Check } from "@components/icons/Check";
import CustomMaterialDialog from "@components/CustomMaterialDialog";
import { isFocusVisible, TOOLTIP_CLASS } from "@hooks/useHintTooltip";

/** What the Custom tile's tooltip and description say while a preset is current (CP3c) */
const CUSTOM_INVITATION = "Create your own stela colours";
/**
 * ...and while the applied colours are translucent. Since S5b's CP4 removed the panel's colour
 * pickers, no control sets such colours, and a saved translucent pair is not restored: kept,
 * defensively, while the context still accepts them (until S5c removes that runtime path)
 */
const CUSTOM_TRANSLUCENT = "Custom colours with transparency";

/**
 * A material's two colours as exact hex, each on its own labelled line: the content of the presets'
 * tooltip and of their radios' descriptions, so the two always agree. Takes any material, so it
 * can also show an applied Custom pair. Each line is a flex row: a decorative swatch, then the
 * label and value. The space between the lines is collapsed on screen, where each row takes its
 * own line, and separates them in the text read by assistive technology.
 */
export function MaterialColours({ background, glyph }: Material) {
  return (
    <>
      <ColourLine part="glyph" label="Glyphs" color={glyph} />{" "}
      <ColourLine part="background" label="Background" color={background} />
    </>
  );
}

/**
 * One labelled colour, after a small square swatch of it: decorative (`aria-hidden`), since the
 * text names the colour. Its thin outline, in `on-inverse` at 40%, keeps a colour close to the
 * tooltip's own background visible; in forced-colours mode it keeps the colour itself.
 */
function ColourLine({ part, label, color }: { part: "background" | "glyph"; label: string; color: Material["glyph"] }) {
  const hex = formatHexColor(color);
  return (
    <span data-material-colour={part} className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        data-material-colour-swatch
        className="size-2.5 shrink-0 rounded-[2px] border border-on-inverse/40 forced-colors:forced-color-adjust-none"
        style={{ backgroundColor: hex }}
      />
      {label}: {hex}
    </span>
  );
}

/** A tile the shared tooltip can show for: a preset's, or the Custom tile's */
type TileId = MaterialPresetId | "custom";

/** The preset a tooltip anchor (a preset's tile) stands for, by its `data-material-tooltip-anchor` id */
const presetOfTile = (tile: Element | null) =>
  MATERIAL_PRESETS.find((preset) => preset.id === tile?.getAttribute("data-material-tooltip-anchor")) ?? null;

/**
 * What the Custom tile's tooltip and description say, from the applied colours alone: the custom
 * pair's colours; the invitation while a preset is current; or, for translucent colours, which no
 * material can have, that they are translucent
 */
function CustomTileText({ applied, isCustom }: { applied: Material; isCustom: boolean }) {
  if (!isCustom) return <>{CUSTOM_INVITATION}</>;
  if (!isMaterial(applied)) return <>{CUSTOM_TRANSLUCENT}</>;
  return <MaterialColours background={applied.background} glyph={applied.glyph} />;
}

// The selected tile: the theme selector's accent treatment (an accent-fg ring on the accent tint),
// with a check beside it, so selection never relies on colour alone. Rings are box shadows, which
// forced-colours mode removes: there the tile's own border takes the system Highlight colour
const TILE_CLASS =
  "relative flex flex-col items-center gap-1 rounded-md border-2 border-transparent p-1 text-center text-xs leading-tight forced-colors:border-[Canvas]";
const SELECTED_CLASS =
  "bg-accent-subtle ring-2 ring-inset ring-accent-fg font-semibold text-fg forced-colors:border-[Highlight]";

/**
 * A material's swatch, split from lower left to upper right: the glyph colour above, the
 * background below. The material's own colours, kept in forced-colours mode. Decorative: the
 * tile's name, and for a preset its description, say what it is
 */
function MaterialSwatch({ material: { background: bg, glyph } }: { material: Material }) {
  return (
    <span
      aria-hidden="true"
      data-material-swatch
      className="block h-9 w-full rounded border border-line-strong forced-colors:forced-color-adjust-none"
      style={{
        backgroundImage: `linear-gradient(to bottom right, rgb(${glyph.r} ${glyph.g} ${glyph.b}) 50%, rgb(${bg.r} ${bg.g} ${bg.b}) 50%)`,
      }}
    />
  );
}

/** The check shown on the current material's tile, over the swatch's upper-right corner */
function SelectedCheck() {
  return (
    <span
      aria-hidden="true"
      data-material-check
      className="absolute top-0 right-0 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-accent-fg bg-accent text-on-accent forced-colors:border-[CanvasText]"
    >
      <Check className="h-3.5 w-3.5" />
    </span>
  );
}

/**
 * UI-15 S3: the material selector. The four presets are native radios: arrow keys move between
 * them and choosing one applies both of its colours with setMaterial, saved as usual. The checked
 * preset is derived from the current colour pair alone, by exact match (findMaterialPreset), so
 * no preset name is kept or saved; a pair that matches none, translucent ones included, is Custom.
 *
 * The Custom tile is a button, not a radio, outside the radio group, so the arrow keys never
 * reach or trigger it (UI-15 S5b). It opens the Custom Material dialog, and shows when the current
 * material is Custom, with that applied pair's swatch (CP3b): derived from the applied colours
 * alone, never the dialog's draft, so choosing a preset returns it to its neutral placeholder.
 * Focus returns to it whenever the dialog closes, explicitly, as a click (in Safari) may not have
 * focused it. The colour pickers that followed it were removed in S5b's CP4.
 *
 * Each preset's tile has a tooltip with its exact Glyphs and Background colours, on hover and on
 * keyboard focus, closed by Escape: one shared tooltip, anchored on the tile. It never takes the
 * pointer, so clicks reach the tiles. Each radio is also described by the same text, kept in the
 * page (outside the label, so the radio's name stays the preset's name alone), whether or not the
 * tooltip is open.
 *
 * The Custom tile shares that tooltip (CP3c), and is described by the same text: the applied
 * custom pair's colours, or, while a preset is current, an invitation to create one, from the
 * applied colours alone. Its tooltip is anchored on an element inside it, hidden from assistive
 * technology, so react-tooltip does not describe the button a second time. Opening the dialog
 * closes it, and the focus returned to the tile when the dialog closes, by the browser or
 * explicitly, does not reopen it.
 *
 * The tooltip is opened and closed from the tiles' own hover and focus events, through its
 * imperative API, rather than by react-tooltip's delegated listeners: those ignore any hover or
 * focus change within 50 ms of the previous one, so fast arrow keys (or Tab straight after another
 * focus change) left it closed, or showing the previous preset's colours beside the focused one.
 * The latest hover or focus wins; leaving one shows the other, if any, or closes the tooltip.
 */
export default function MaterialSelector() {
  const { backgroundColor, glyphColor, setMaterial } = useDisplaySettings();
  const name = useId();
  const tooltipId = useId();
  const descriptionId = (preset: MaterialPreset) => `${name}-${preset.id}-colours`;
  // Never throws: a translucent runtime colour (which the context still accepts until S5c, though
  // no control sets one since CP4) simply matches no preset
  const applied = { background: backgroundColor, glyph: glyphColor };
  const current = findMaterialPreset(applied);
  const isCustom = current === null;

  const customDescriptionId = `${name}-custom-colours`;

  const tooltipRef = useRef<TooltipRefProps>(null);
  // The tiles under the pointer and holding keyboard focus, if any
  const hovered = useRef<TileId | null>(null);
  const focused = useRef<TileId | null>(null);
  const showTooltipFor = (id: TileId | null) => {
    if (id) tooltipRef.current?.open({ anchorSelect: `[data-tooltip-id="${tooltipId}"][data-material-tooltip-anchor="${id}"]` });
    else tooltipRef.current?.close();
  };

  const [dialogOpen, setDialogOpen] = useState(false);
  const customButtonRef = useRef<HTMLButtonElement>(null);
  /**
   * Set from opening the dialog until its close handler has returned focus to the Custom tile, so
   * that focus never opens the tile's tooltip: neither the browser's own restoration, which
   * dialog.close() performs before the `close` event reaches closeDialog, nor closeDialog's
   */
  const dialogSession = useRef(false);
  const openDialog = () => {
    dialogSession.current = true;
    hovered.current = null;
    focused.current = null;
    showTooltipFor(null);
    setDialogOpen(true);
  };
  const closeDialog = () => {
    setDialogOpen(false);
    try {
      customButtonRef.current?.focus();
    } finally {
      dialogSession.current = false;
    }
  };

  // Escape closes the tooltip wherever focus is, without moving focus or the pointer
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && tooltipRef.current?.isOpen) tooltipRef.current.close();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm text-fg-muted">Material</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-2">
        {MATERIAL_PRESETS.map((preset) => {
          const checked = current?.id === preset.id;
          return (
            <label
              key={preset.id}
              data-material-tile={preset.id}
              data-material-current={checked || undefined}
              data-tooltip-id={tooltipId}
              data-material-tooltip-anchor={preset.id}
              onMouseEnter={() => {
                hovered.current = preset.id;
                showTooltipFor(preset.id);
              }}
              onMouseLeave={() => {
                hovered.current = null;
                showTooltipFor(focused.current);
              }}
              className={`${TILE_CLASS} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
                checked ? SELECTED_CLASS : "text-fg-muted hover:bg-surface-hover hover:text-fg"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={preset.id}
                checked={checked}
                onChange={() => setMaterial(preset)}
                onFocus={(event) => {
                  // Keyboard focus only, as for the tile's outline: a click or tap focuses the
                  // radio too, and its tooltip then follows the pointer alone
                  if (!isFocusVisible(event.currentTarget)) return;
                  focused.current = preset.id;
                  showTooltipFor(preset.id);
                }}
                onBlur={() => {
                  focused.current = null;
                  showTooltipFor(hovered.current);
                }}
                aria-describedby={descriptionId(preset)}
                className="sr-only"
              />
              <MaterialSwatch material={preset} />
              {preset.name}
              {checked && <SelectedCheck />}
            </label>
          );
        })}
        <button
          ref={customButtonRef}
          type="button"
          aria-haspopup="dialog"
          data-material-tile="custom"
          data-material-current={isCustom || undefined}
          aria-describedby={customDescriptionId}
          onClick={openDialog}
          onMouseEnter={() => {
            hovered.current = "custom";
            showTooltipFor("custom");
          }}
          onMouseLeave={() => {
            hovered.current = null;
            showTooltipFor(focused.current);
          }}
          onFocus={(event) => {
            // Keyboard focus only, and not the focus returned to it as the dialog closes, by the
            // browser or by closeDialog
            if (dialogSession.current || !isFocusVisible(event.currentTarget)) return;
            focused.current = "custom";
            showTooltipFor("custom");
          }}
          onBlur={() => {
            focused.current = null;
            showTooltipFor(hovered.current);
          }}
          className={`${TILE_CLASS} cursor-pointer focus-ring ${
            isCustom ? SELECTED_CLASS : "text-fg-muted hover:bg-surface-hover hover:text-fg"
          }`}
        >
          {/* The tooltip's anchor: hidden from assistive technology, as the button is described
              by the same text already. The applied custom pair, as the presets show theirs;
              otherwise (a preset, or translucent runtime colours, which no control sets since
              S5b's CP4) the neutral placeholder */}
          <span aria-hidden="true" data-tooltip-id={tooltipId} data-material-tooltip-anchor="custom" className="block w-full">
            {isCustom && isMaterial(applied) ? (
              <MaterialSwatch material={applied} />
            ) : (
              <span aria-hidden="true" className="block h-9 w-full rounded border border-dashed border-line-strong bg-well" />
            )}
          </span>
          <span>
            Custom
            {isCustom && <span className="sr-only"> (current material)</span>}
          </span>
          {isCustom && <SelectedCheck />}
        </button>
      </div>
      {/* The radios' descriptions, outside their labels: visually hidden, and taking no grid cell */}
      {MATERIAL_PRESETS.map((preset) => (
        <span key={preset.id} id={descriptionId(preset)} className="sr-only">
          <MaterialColours background={preset.background} glyph={preset.glyph} />
        </span>
      ))}
      <span id={customDescriptionId} className="sr-only">
        <CustomTileText applied={applied} isCustom={isCustom} />
      </span>
      {/* Not clickable: the pointer passes through it to the tiles. On a touch screen a tap opens
          it with the tile's selection (the browser's emulated hover and the radio's focus), and a
          tap elsewhere closes it */}
      <Tooltip
        ref={tooltipRef}
        id={tooltipId}
        imperativeModeOnly
        className={TOOLTIP_CLASS}
        place="top"
        offset={6}
        render={({ activeAnchor }) => {
          if (activeAnchor?.getAttribute("data-material-tooltip-anchor") === "custom") {
            return <CustomTileText applied={applied} isCustom={isCustom} />;
          }
          const preset = presetOfTile(activeAnchor);
          return preset && <MaterialColours background={preset.background} glyph={preset.glyph} />;
        }}
      />
      <CustomMaterialDialog open={dialogOpen} onClose={closeDialog} />
    </fieldset>
  );
}
