# MayaStack Design System

This document describes MayaStack's visual foundation: semantic colour tokens, contrast rules, focus and motion conventions, typography, and the heading font's licence and provenance. It belongs to Stage 1 of [the redesign roadmap](plans/ui-redesign-roadmap.md).

## 1. Status

| Part | Status |
|---|---|
| Tokens, `color-scheme`, focus utility, reduced motion, heading font | Implemented (Stage 1: UI-02, PR #14) |
| Existing components use the tokens | Implemented (Stage 1: UI-03) |
| Material selector, Custom Material dialog, material contrast rules, settings-panel header (UI-15) | Approved design (revised 2026-11-18), not implemented. Sections 4, 5, 6 and 9 mark these parts; the current application still has the two colour pickers, with alpha. Implemented on UI-15's branch (S1 and S2, 2026-11-21): the material model, the pair-level fallback with its notice, and Limestone as the default. Implemented on UI-15's branch (S3, 2026-11-22): the material selector, with an interim status-only Custom tile until the dialog is added (planned for S4 when S3 was implemented; slice S5b since the slices were redrawn on 2026-11-24). Implemented on UI-15's branch (S4a, 2026-11-24): the contrast regions and the nearest-valid-colour adjustment, as a utility (`src/utils/contrastRegions.ts`) not yet used by any control (section 5). Implemented on UI-15's branch (S4b, 2026-11-29): the app-owned colour picker (`MaterialColorEditor`, `ColorField`, `ValidRegionOverlay`), not yet mounted in the application; its draft (`useMaterialDraft`) uses the nearest-valid-colour adjustment (sections 5, 6, 9 and 11). Implemented on UI-15's branch (S5a, 2026-11-29): `MayanRenderer`'s optional colour and grid props and the shared numeral layout (`src/constants/numeralLayouts.ts`), for the Custom Material dialog's preview, which is not implemented (S5b) (section 9) |

The existing components, the third-party widgets (date picker, toasts, colour picker) and the brand mark use the tokens and the shared focus ring. The earlier Tailwind colours and the `ms-*` brand tokens have been removed. Section 9 records the decisions that were applied.

## 2. Source of truth

`src/index.css` is the source of truth for all palette values. Light values are defined in `@theme static`, and dark values override the same variables under `.dark`. One token name therefore works in both themes, so components need no `dark:` colour variants.

`@theme static` keeps every variable in the compiled CSS even before a utility uses it, so plain CSS (such as third-party widget overrides) can rely on `var(--color-…)`.

Do not copy palette values into components or tests. Browser tests read the computed values.

## 3. Tokens

Each token is available as a Tailwind colour (`bg-surface`, `text-fg`, `border-line-strong`, `outline-focus`, …) and as a CSS variable (`var(--color-surface)`).

| Token | Role |
|---|---|
| `canvas` | Page background: warm parchment (light), obsidian (dark) |
| `surface` | Cards and panels |
| `surface-raised` | Menus, popovers, toasts |
| `surface-hover`, `surface-active` | Hovered and pressed secondary controls and menu rows |
| `well` | Input fields |
| `line` | Decorative separators only. Never the only boundary of a control. |
| `line-strong` | Control boundaries: inputs, selects, secondary buttons, toggle tracks |
| `fg` | Main text |
| `fg-muted` | Labels and secondary text |
| `fg-subtle` | Hints and placeholders |
| `fg-disabled` | Inactive controls only |
| `accent`, `accent-hover`, `accent-active` | Ceremonial gold fills for primary actions and selection |
| `on-accent` | Text and marks on gold |
| `accent-fg` | Gold text, borders, radio and selection indicators |
| `accent-subtle` | Selected tint |
| `jade` | Success, and active or on states |
| `danger` | Errors |
| `focus` | The keyboard focus outline |
| `inverse`, `on-inverse` | Tooltips (react-tooltip, as in the base-20 breakdown's multipliers and compact subtotals) |
| `toggle-thumb` | The toggle switch thumb |

## 4. Colour roles and rules

- **Gold** marks primary actions, selection and focus. **Jade** marks success and active or on states. **Red** (`danger`) marks errors.
- Never communicate status through colour alone. Pair it with text, an icon, a position, or the relevant state attribute (`aria-invalid`, `aria-current`, `aria-checked`, `disabled` or `aria-disabled`).
- **Gold fills always have a 1 px `accent-fg` border**, in both themes. In the light theme, gold against the surface is only about 2:1, so the border keeps gold controls distinguishable. Use dark `on-accent` text on gold, never white.
- Use `line-strong` for any boundary that identifies a control. `line` is for decoration.
- Disabled controls use `fg-disabled`. WCAG exempts inactive components from contrast requirements, so the disabled state must also be exposed through `disabled` or `aria-disabled`.

**Viewer aids (since UI-13 and UI-10).** These screen-only elements use theme tokens, or, for the tier annotation labels since the annotation-label contrast correction (PR #33), inks derived from them, not the numeral's glyph colour:

| Element | Colour roles |
|---|---|
| Glyph key (under the stage) | Glyphs `accent-fg`, one colour for all three; labels `fg-muted`, on the card's `surface` |
| Tier annotations, start gutter | Powers of 20 in the gutter's power ink: `fg-subtle` of the polarity that suits the gutter, adjusted where needed to reach 4.5:1 (section 5). Without a gutter colour, the theme's `fg-subtle` |
| Tier annotations, end gutter (Number mode) | Base-20 digits and their brackets in the gutter's digit ink: `accent-fg` of the polarity that suits the gutter, adjusted where needed to reach 4.5:1 (section 5). Without a gutter colour, the theme's `accent-fg` |
| Annotation gutters' background | The paper's colour as shown: the user's background composited over the theme's `canvas`, made opaque, so the gutters and the paper read as one sheet. `canvas` where no colour is given |

The annotation labels are therefore drawn over a colour the user chooses, not over a theme surface, and take their inks from that colour (section 5).

**Material colours (UI-15; approved design, not implemented).** A material is the pair of the numeral's background and glyph colours, which belong to the exported artwork, not to the interface theme (section 11, exceptions 1 and 2):

- **Opaque only:** preset and custom material colours are fully opaque, with no alpha or opacity control; translucent settings are not preserved. Colours stay saved in the existing JSON RGBA format under the existing keys, written with `a: 1`; the material model may use opaque RGB internally, converted at the persistence boundary, with no new storage format or migration.
- **Pair-level fallback:** the background and glyph colours are one pair. A complete, valid, opaque saved pair is kept. If one colour is saved and the other is missing, or either saved colour is invalid or translucent, the complete Limestone pair is used, never a saved colour mixed with a default, and a non-blocking, user-visible notice says that the saved material was unsupported and Limestone has been selected. After initialization, both saved colour entries are cleared, so the notice does not recur on later loads, provided the storage operations succeed. Its dismissal is not remembered: there is no persistent dismissal mechanism. Users with no saved colours receive Limestone without a notice. Implemented on UI-15's branch (S1 and S2): the notice is a status message with a Dismiss button at the top of the settings panel. The exact rules are in [the roadmap](plans/ui-redesign-roadmap.md) (UI-15).
- **Theme-independent:** one catalogue serves both themes. Changing the theme never changes the selected material, its colours or their saved values.
- **Presets:** Limestone (the default for users without saved colours), Dark Stela, Obsidian Basalt and Weathered Limestone; their colours and contrast are in section 5.
- **Tiles:** each preset is a compact rectangular tile split diagonally from lower left to upper right, drawn with CSS: the upper-left triangle in the material's glyph colour, the lower-right triangle in its background colour, inside a visible border. The selected tile has an accent ring and a check indicator, so selection does not rely on colour alone. The Custom tile is a separate button (section 9). Implemented on UI-15's branch (S3), the Custom tile, until the dialog is added, as a status tile only (section 9; the dialog was planned for S4 and, since the slices were redrawn on 2026-11-24, is slice S5b).

## 5. Contrast

The baseline is WCAG 2.2 AA: at least 4.5:1 for text, 3:1 for large text, and 3:1 for user interface boundaries, state indicators and focus indicators (non-text contrast).

Ratios for the main pairs, calculated from the values in `src/index.css` (light / dark):

| Pair | Kind | Light | Dark |
|---|---|---|---|
| `fg` on `canvas`, `surface`, `surface-raised` | Text | 15.38–17.31 | 11.33–14.09 |
| `fg` on `surface-hover`, `surface-active` | Text | 12.98–14.59 | 8.66–10.18 |
| `fg-muted` on `surface`, `canvas`, `surface-raised` | Text | 8.14–9.17 | 7.46–9.27 |
| `fg-subtle` (placeholder) on `well`, `surface`, `surface-raised` | Text | 5.88–6.02 | 5.38–6.95 |
| `accent-fg` on `surface`, `canvas` | Text | 5.72–6.29 | 9.83–10.72 |
| `on-accent` on `accent`, `accent-hover`, `accent-active` | Text | 6.08–8.23 | 7.09–10.72 |
| `fg` on `accent-subtle` | Text | 14.66 | 9.50 |
| `jade` on `surface` | Text | 5.19 | 6.58 |
| `danger` on `surface`, `well`, `surface-raised` | Text | 6.38–6.54 | 6.55–8.46 |
| `on-inverse` on `inverse` | Text | 13.51 | 14.09 |
| `line-strong` against `surface`, `well`, `canvas`, `surface-raised` | Non-text | 3.75–4.22 | 4.30–5.56 |
| `line-strong` against `surface-hover`, `surface-active` (hovered and pressed controls) | Non-text | 3.17–3.56 | 3.29–3.87 |
| `accent-fg` border against `surface`, `surface-raised` | Non-text | 6.29–6.44 | 8.62–9.83 |
| `jade` toggle track against `surface` | Non-text | 5.19 | 6.58 |
| `toggle-thumb` against `jade` and `line-strong` tracks | Non-text | 4.22–5.32 | 5.35–7.17 |
| `focus` against `canvas`, `surface`, `surface-raised`, `well` | Non-text | 5.72–6.44 | 8.62–11.13 |
| `accent` fill against `surface` | Non-text | **2.05** (hence the border rule) | 8.12 |

`e2e/design-foundation.e2e.ts` re-checks a deliberate set of contrast-critical pairs from the browser's computed values in both themes. It also measures the colours as applied to the components ("design system on the components"): element contrast, the gold controls' borders, focus rings and the themed widgets. When a token changes, update the values in `src/index.css`, run that test, and update this table.

**Tier annotation labels: contrast defect confirmed, then corrected (PR #33).** The ratios above are between theme tokens. The annotation labels (section 4) are drawn over the annotation gutters, whose background is the user's paper colour, not a theme surface, so the table does not cover them.

Measured in the browser on 2026-11-20, before the correction, as the check brought forward from UI-14 (see [the roadmap](plans/ui-redesign-roadmap.md), UI-14's entry), when the labels used the theme's `fg-subtle` and `accent-fg`:

- **Method:** Chromium (Playwright) at 1280 × 800 on the production build. The labels' computed `color` was compared with their gutter's computed `background-color`. Five cases were cross-checked against painted pixels, which matched exactly.
- **Threshold:** the labels are 12 px normal text (10 px at 25%), so it is 4.5:1.

Ratios are given as power / digit; values below 4.5:1 are in bold:

| Paper (gutter) | Light theme | Dark theme |
|---|---|---|
| White `#FFFFFF` (the current default) | 6.02 / 6.44 | **2.78 / 1.74** |
| Limestone `#FAF8F5` | 5.68 / 6.08 | **2.62 / 1.64** |
| Weathered Limestone `#C7BC9F` | **3.19 / 3.41** | **1.47 / 1.09** |
| Dark Stela `#1D2026` | **2.71 / 2.53** | 5.87 / 9.40 |
| Obsidian Basalt `#090B0E` | **3.27 / 3.06** | 7.09 / 11.35 |
| Black `#000000` | **3.49 / 3.26** | 7.56 / 12.10 |
| Mid grey `#777777` | **1.34 / 1.44** | **1.61 / 2.58** |

Before the correction, the default white paper failed in the dark theme. The defect was not limited to combinations where the theme and the paper have opposite polarity, because Weathered Limestone also failed in the light theme. No single theme-token colour can pass on every paper.

**The correction (approved on 2026-11-21, implemented and merged in PR #33, merge `eadc357`).** It is separate from UI-15. The label inks are derived from the gutter's shown, opaque colour (`getAnnotationLabelColors` in `src/utils/guideColors.ts`), so the same paper gives the same inks in either theme:

- Each label starts from its preferred ink, the `fg-subtle` (powers) or `accent-fg` (digits) value of the polarity that suits the gutter, and keeps it where it already reaches 4.5:1.
- Otherwise the ink is moved toward black or white by the least amount that reaches 4.5:1, then rounded to whole channels toward that extreme. Both labels reach at least 4.5:1 on every opaque gutter colour.
- The gutters carry the inks as the `--annotation-power-ink` and `--annotation-digit-ink` custom properties. Without them, the labels keep the theme's tokens.
- The inks never reach the numeral's SVG, so exports are unchanged. The tier guides and the renderer are unchanged too.

Not measured: other browsers and forced-colours mode. With a translucent paper, the gutter's shown colour, and so the inks, depend on the theme's `canvas` behind it. UI-14's final pass re-checks the labels against the shipped presets in both themes.

**Material contrast (UI-15; approved design, not implemented).** These rules cover the contrast between a material's background and glyph colours only, not the interface, and make no claim of whole-application WCAG conformance:

- **Presets** target at least 7:1. Calculated from their colours (WCAG 2.x formula):

  | Preset | Background | Glyph | Contrast |
  |---|---|---|---|
  | Limestone (default) | `#FAF8F5` | `#14171D` | 16.93:1 |
  | Dark Stela | `#1D2026` | `#F2CA50` | 10.37:1 |
  | Obsidian Basalt | `#090B0E` | `#E8DFD1` | 14.92:1 |
  | Weathered Limestone | `#C7BC9F` | `#101319` | 9.85:1 |

- **Custom materials** need at least 3:1. Apply does not proceed while the unrounded ratio is below 3:1; there is no separate 4.5:1 advisory tier.
- A colour is adjusted only while the user has turned on the Custom Material dialog's adjustment toggle (approved 2026-11-24): one toggle for both pickers, off whenever the dialog opens, and not saved. With it off, a proposed colour below 3:1 is rejected and the draft keeps its colour. With it on, the proposed colour is replaced by its **hue-preserving, chroma-constrained nearest valid colour** (below). The other colour, the reference, is never changed, and Apply still checks the whole pair on its unrounded ratio. (Until 2026-11-24 this rule read "Neither colour is ever adjusted automatically to make a pair pass.")
- **Hue-preserving, chroma-constrained nearest-valid-colour adjustment** (implemented as a utility in UI-15 S4a, `nearestValidColor` in `src/utils/contrastRegions.ts`; no control uses it yet; *since S4b, 2026-11-29, it is used by the colour picker's draft, `useMaterialDraft`, which is not yet mounted in the application*). For a proposed colour P below 3:1 against the other colour R, it returns an integer sRGB colour Q that:
  1. meets the production 3:1 contrast check against R (the unrounded WCAG 2.x ratio);
  2. lies within 0.003 of P's hue ray in OKLab a–b, with chroma at most 0.003 above P's (below a chroma of 0.003, P's hue is not meaningful and only the chroma limit applies);
  3. is P itself when P already meets 3:1.

  These three properties hold on every conforming JavaScript engine, and invalid input is rejected with a `RangeError`, never clamped or coerced. Property 2 is evaluated with the module's own floating-point OKLab calculation (its `Math.cbrt` included) on the executing engine: it is not an engine-independent guarantee about exact OKLab values. A valid admissible colour exists for every reference (black or white); should the search find none, which would need `Math.cbrt` to err by more than about 6·10⁻⁴ near 1, it throws a plain `Error` rather than return a colour that fails (1) or (2). In addition, Q minimises the module's floating-point OKLab distance (ΔE_OK) to P over all colours satisfying (1) and (2), with ties going to the lowest packed RGB value. **This minimality is conditional:** it assumes `Math.cbrt` is accurate to within 2047 ulp. ECMAScript leaves `Math.cbrt`'s accuracy to the implementation. The engines' sources state correct rounding (llvm-libc, used by current V8) or an error under 0.667 ulp (fdlibm, SpiderMonkey); JavaScriptCore uses the platform C library and states no bound. If the assumption failed, Q would still satisfy (1)–(3) but might not be the nearest such colour. Q is **not the globally nearest valid colour**: colours outside the hue and chroma constraints are not considered.
- **In the colour picker (UI-15 S4b, on UI-15's branch, not yet mounted):** the toggle is labelled "Adjust to meet contrast" and described by "Changes the colour you pick as little as possible, keeping its hue." A proposed colour that meets 3:1 is accepted at once. Below it, with the toggle off, it is rejected at once; with the toggle on, it waits for the next animation frame, and at most one adjustment runs per frame, for the latest proposal only. The adjusted colour is checked again before it is committed; if the adjustment fails, the colour is unchanged. Outcomes are announced as described in section 9.
- The ratio is shown truncated to two decimal places, never rounded up, so a pair just below 3:1 never reads as 3.00:1.
- A failing ratio is explained in visible text, not by colour alone. Changes between pass and fail are announced to assistive technology; individual ratio updates while a colour is dragged are not.

## 6. Focus

All interactive controls must use the shared `focus-ring` utility instead of their own focus styles. This is a required convention, and the application's own controls follow it. Of the third-party elements that cannot take the class, only the date picker's days and its clear button get the same outline, from `src/components/inputs/DateInput.css`. On `:focus-visible` it draws a 2 px outline in `focus`, 2 px away from the control. Because of the offset, the outline sits on the surrounding surface, so it stays visible even around a gold button, where gold on gold would not. Outlines, unlike `box-shadow` rings, remain visible in forced-colours (high contrast) mode.

Text fields with a `well` fill and a 1 px boundary (the number and date inputs) use `focus-ring-inset` instead: the same outline with a -2 px offset, drawn over the field's own boundary, so it adds nothing around the field. It lies between the card and the field's fill, and `focus` meets 3:1 against both (the `focus` row in section 5). Buttons keep `focus-ring`: on a gold fill an inset ring would be gold on gold, and on a colour swatch it would sit on the user's colour.

The render-mode selector (`RenderModeSelector.tsx`) draws the same outer outline on the focused segment's label (`has-focus-visible:outline-2 outline-offset-2 outline-focus`), because its radio is only the small dot inside it. The radio suppresses its own outline (`focus:outline-none`), so there is one indicator, not two.

Do not remove the outline (`outline-none`) without replacing it with `focus-ring`.

**Material controls (UI-15; approved design; the preset tiles are implemented on UI-15's branch in S3, the rest is not implemented):** the preset tiles and the Custom tile use `focus-ring`, separate from the selected state's accent ring and check. In the Custom Material dialog, react-colorful's sliders get a visible focus indicator in the `focus` token, replacing the limitation below once implemented (*revised on 2026-11-24: react-colorful is being replaced by an app-owned accessible picker, UI-15 slice S4b, not implemented; that picker's controls get the visible `focus` indicator instead, and the limitation below lasts until it replaces the old picker*); each picker, the hex input and the groups of controls have visible, programmatically associated labels. *Implemented in S4b (2026-11-29, on UI-15's branch, not yet mounted): each colour is a `fieldset` named by its legend ("Background colour", "Glyph colour"); its Hue, Saturation and Brightness ranges use `focus-ring` and the hex input `focus-ring-inset`; the shared adjustment switch keeps `ToggleSwitch`'s `focus-ring`; the pointer surface and the valid-region overlay are hidden from assistive technology and not focusable, so the ranges remain the keyboard controls.*

Two library limitations remain. The colour picker's sliders keep react-colorful's own focus cue (an enlarged pointer), until the app-owned picker (UI-15 slice S4b, implemented on UI-15's branch, not yet mounted) replaces the settings panel's pickers in S5b. react-datepicker renders its clear button with `tabIndex={-1}`, so it is not in the Tab order and shows the ring only when focused another way. The date picker's month and year selects and its previous and next month buttons keep their existing library or browser focus styles; their focus appearance has not been verified separately.

## 7. Shape, elevation and spacing

- **Radius:** buttons and form fields `rounded` (4 px, since UI-06), cards and popovers `rounded-lg`, pills and round buttons `rounded-full`. A segmented control's track is `rounded-md`, so its corners stay concentric with the `rounded` segments 2 px inside it. There is no zero-radius rule.
- **Shadows:** `shadow-sm` on cards in the light theme only, `shadow-lg` on popovers and floating menus, and `shadow-inner` on inset panels within a card, with a `canvas` fill and a `line` border (the base-20 card's Positional Sum Formula panel, since UI-07, and the numeral viewer's stage, `rounded-md`, since UI-13).
- **Numeral slab (since UI-13):** the numeral in the viewer's stage sits on a screen-only paper (`data-numeral-paper`), an HTML element between the stage content and the numeral image, never part of the SVG. The paper owns the slab's surface: the numeral's background colour (the user's chosen background, alpha included), a fixed 12 px interior padding on all four sides (`p-3`), and the edge and shadow, `ring-1 ring-line` and `shadow-sm`, in both themes (while annotation gutters are shown, the group carries this frame instead, below). The edge, in the theme's `line`, carries the slab in the dark theme, where the shadow barely shows against `canvas`. The paper paints the background once, across its padding and behind the numeral: on screen, a rule in `src/index.css` makes the SVG's own background rectangle transparent inside the paper, so there is no seam where the padding meets the numeral and a translucent background is never composited twice. The numeral image inside it stays the content and interaction layer: the numeral's image role and name, its zoomed width, the scroll anchoring's reference box, and the positioning context of the Place Tier Guides and Dividing Hairlines, which span their group's width and never extend into the padding. The padding is viewer presentation only: it does not zoom, and the exported SVG and PNG are the SVG alone, with its own background rectangle and geometry unchanged, without the padding, edge or shadow.
- **Viewer DOM vocabulary (since UI-13):** the viewer's layers, outermost first, and the `data-*` attribute marking each, for development, browser inspection and tests. The attributes are semantic hooks; some are also the selectors of screen-only CSS rules, among them the paper's background rule above and its gutter bleed (`data-numeral-paper` with `data-numeral-gutter-bleed`, below), the compact annotation labels' size (`[data-tier-annotation]`, set on the label box) and the group frame's zooming behaviour (`data-zooming`, below). These rules apply in the viewer only: the attributes and their rules never change the SVG or the SVG and PNG exports.
  - **Viewer card** (`data-viewer-card`): the workspace card holding the viewer, in `HomeView`. On desktop screens at least 64rem wide and 40rem tall (the `sticky-viewer` variant in `src/index.css`, since UI-13), it sticks 1rem below the top of the screen while the page scrolls, within its grid area, so it never covers the footer; elsewhere it stays in the flow.
  - **Stage** (`data-numeral-stage`): the scrollable viewport, the only scroll container: the focusable `role="group"` named "Numeral viewer", in `canvas`. It is also marked `data-numeral-backdrop`, the colour the guide colours assume behind a translucent background.
  - **Stage content** (`data-numeral-stage-content`): the stage's inner padded layout container, at least as large as the stage and as large as the paper and its padding; not a scroll container.
  - **Group** (`data-numeral-group`): the stage content's only item, a flex row centred by automatic margins while it fits: the start annotation gutter, the paper and the end annotation gutter, the gutters present only while tier annotations are on. While the gutters are shown and no zoom animates, it carries the viewer's frame, `ring-1 ring-line` and `shadow-sm`, around the gutters and the paper together (since UI-15, Part B; see Annotation gutters below).
  - **Annotation gutters** (`data-numeral-annotations="start"` and `"end"`, since UI-10): the screen-only gutters beside the paper, `aria-hidden`, letting the pointer through. Each holds a label box (`data-numeral-annotations-box`) as tall as the numeral image at the current zoom, which holds the annotation layer (`data-tier-annotations="power"` at the start, `"digit"` at the end): one row per tier (`data-tier-annotation`, with `data-exponent`), and, for digits, the bracket elements (`data-tier-annotation-bracket`).
  - **Paper** (`data-numeral-paper`): the visible surface surrounding the numeral image, with its background and 12 px padding. It owns the viewer's frame, its edge and shadow, while annotation gutters are not shown; while they are shown (where the stage is at least 31rem wide) and the viewer is at rest, the group owns the frame, around the paper and the gutters; while a zoom animates, the paper owns its frame again. While annotations are on it is also marked `data-numeral-gutter-bleed`, with the gutters' colour in the `--numeral-gutter-bleed` custom property (below).
  - **Numeral image** (`data-numeral-image`): the zoom wrapper, with `role="img"` and the numeral's dynamic accessible label. It holds the tier-guide underlay (`data-numeral-underlay`, with `data-place-tier-guides`), the SVG artwork and the hairline overlay (`data-tier-hairlines`); both guide layers are `aria-hidden`.
  - **SVG artwork:** selected by its existing class, `svg.mep-svg`. It is deliberately given no data attribute (nor any ARIA): its markup is also the source of the SVG and PNG exports.
  - **Tier cells:** the logical geometry of the numeral, each tier's 80-unit cell in the SVG's coordinates; not DOM elements. The Place Tier Guides and Dividing Hairlines are positioned from them.
  - **Exportable grid:** the existing Show Grid setting, drawn inside the SVG and exported with it. It is distinct from the screen-only tier guides, which are never exported.
  - **Zoom state:** while a zoom animation runs, the stage carries `data-zooming` (section 8).
- **Annotation gutters (since UI-10):** when "Show Tier Annotations" is on, each gutter is 48 px wide (`w-12`), opaque, and sticks to its edge of the stage (`left-0` or `right-0`, above the numeral), so the numeral scrolls under it when the stage scrolls sideways. Each gutter's label box mirrors the numeral image: the same vertical padding as the paper, and the image's height at the current zoom, so each row lines up with its tier. The gutters are shown only where the stage is at least 31rem wide (a container query on the stage, which is a container only while annotations are on); below that they are `display: none`. While they are shown, the stage content and the paper drop their horizontal padding (`@min-[31rem]:px-0`; vertical padding is kept), so the gutters sit flush with the stage's edges and with the paper at every scroll position. At 100% zoom the numeral and its gutters need 446 px (350 + 2 × 48). Where the paper's edge meets a gutter, the paper paints two horizontal offset shadows of the gutters' colour, 8 px to each side, hidden under the opaque gutters (a container-query rule in `src/index.css`). This stops the antialiased edge from showing a dark seam at fractional device-pixel positions. Since UI-15, Part B, the frame then belongs to the group: under the same 31rem container query, the group (`data-numeral-group`) carries `ring-1 ring-line` and `shadow-sm` around both gutters and the paper (`@min-[31rem]:not-in-data-[zooming]:…`), and the bleed rule drops the paper's own ring and shadow, so no top or bottom edge is doubled. While a zoom animates (`data-zooming` on the stage), the group, which is not animated and takes its final size at once, shows no frame, and the bleed rule keeps the paper's ring and shadow after the bleed, drawn moving with the paper. Below 31rem, and with annotations off, the paper keeps its own frame. Where the layout overflows sideways the group spans the stage content, whose clipping hides the frame's sides; the stage's border is the edge there. In Date mode the end gutter is laid out but empty, so the paper stays centred. The gutters are outside the SVG and never exported.
- **Spacing:** Tailwind's default spacing scale. There are no custom spacing tokens.

## 8. Motion

When the user prefers reduced motion, a global rule in `src/index.css` shortens all animations and transitions to 0.01 ms. They still reach their end state and fire their end events, so behaviour that waits for them keeps working. New CSS animations and transitions need no extra handling, but must not rely on motion to convey information. Animations started from script with the Web Animations API (`Element.animate`) are not covered by the rule: they must check `prefers-reduced-motion` themselves. Known side effect: since `transition-property` defaults to `all`, the rule gives every element a 0.01 ms transition for any property that changes, layout properties set from script included, which otherwise have no transition at all. Until the next frame, such an element keeps its previous value: a measurement made in the same frame as the change (e.g. in a React layout effect) reads the old layout. An element whose layout is measured that way must opt out with `transition-property: none` under the same media query, in a rule after the global one in `src/index.css`. The viewer's elements that do so are the zoom wrapper (`[data-numeral-image]`), the annotation gutters' label box (`[data-numeral-annotations-box]`, whose height sets the centred group's), and the stage content and paper (`[data-numeral-stage-content]`, `[data-numeral-paper]`, whose horizontal padding changes when the gutters are shown or hidden). The global rule itself is unchanged, and every other element keeps its transitions.

**Viewer zoom (since UI-13, slice 6):** a zoom step eases the viewer's paper (`data-numeral-paper`) from where the numeral was drawn to its new layout, over 200 ms with `cubic-bezier(0.4, 0, 0.2, 1)`: a gentle start and a long deceleration, with no overshoot (adjusted from 160 ms with `cubic-bezier(0.2, 0, 0, 1)`, which made about half of the change in the first two frames). Only a transform animates, through the Web Animations API: the numeral's width, the scroll position that keeps the viewed point in place, the scrollable area and the zoom percentage are final at once, and nothing is left on the paper afterwards. The scale is uniform, so the paper's padding and edge scale with the numeral for the animation only. Reset, a new numeral, a change of mode and the first render are never animated. When reduced motion is preferred, read at each zoom, there is no animation and no transform: the zoom is instant, as before, and the zoom wrapper has no transition, so its width is final at once (above). The constants and the transform's calculation are in `src/utils/zoomAnimation.ts`.

**Annotation gutters during a zoom (since UI-10):** the gutters take their final size and place in the layout at once, like the numeral, but are drawn moving with the paper: each gets its own Web Animations transform with the same timing, from where it was drawn before the zoom to its final place sideways, and vertically on the paper's drawn top and bottom. Their opaque background therefore never clears or changes colour during the zoom. While the stage carries `data-zooming`, the labels are hidden (`visibility: hidden` and opacity 0), since the vertical scale would stretch them. When the animation ends or is cancelled, they reappear and their opacity fades back in over 150 ms. The fade is `motion-safe:` only; with reduced motion there is no zoom animation and the labels reappear at once. At 25% the labels are 10 px instead of 12 px (`text-xs`), since a tier's row is then 20 px tall. Showing or hiding the annotations keeps the viewed point in place.

**Zoom controls are click-only:** Zoom in and Zoom out change one level for each activation, through the button's own click (a mouse click, a tap, Enter or Space, or assistive technology), with no handler of their own on the pointer. Nothing happens on `pointerdown`, and holding a button, or dragging or scrolling from it, does not zoom or repeat. The `+` and `-` shortcuts, with the viewer focused, step one level per key press: the key repeating while it is held (`KeyboardEvent.repeat`) is ignored, so holding it does not run through the levels, and a new press steps again. Every step, by button or key, animates the same way (200 ms, as above); Reset and the `0` key are instant.

Toast notifications are covered by the same rule: their entrance animation is set inline by react-hot-toast, and the rule shortens it too (tested in `e2e/design-foundation.e2e.ts`). Separately, react-hot-toast's source switches to a fade without movement when reduced motion is preferred, but keeps its own duration; that library behaviour is not tested here.

## 9. Native controls, widgets and approved decisions

`color-scheme` is `light` on `:root` and `dark` on `:root.dark`. The theme class is set before the first paint (`index.html`), so native scrollbars, selects and spinners follow the active theme from the first paint.

Capped scrolling boxes inside a card (since UI-07, the base-20 card's formula and analytical breakdown; since UI-13, the numeral viewer's stage) add the `scrollbar-themed` utility: a `line-strong` thumb, at least 3:1 against the surfaces it sits on (section 5), on a transparent track. Browsers without `scrollbar-color` keep their native scrollbar. Touch devices with overlay scrollbars still show the scrollbar only while scrolling.

The floating Export trigger covers a band at the bottom of the viewport. `:root` has a `scroll-padding-bottom` of that band's height (4.5rem, from `sm` 7rem), so a control that receives keyboard focus, or is scrolled into view, is placed above the trigger instead of under it (WCAG 2.2, 2.4.11 Focus Not Obscured). It does not change the layout. From `sm`, `main` also has 3.25rem of extra bottom padding (`sm:pb-13`), so the end of the page scrolls at least 120px up, clear of the trigger's 104px band with a gap; below `sm`, the last card's `mb-20` does the same. Content can still pass under the trigger while the page scrolls.

Applied to the existing components (UI-03):

- The date picker (`DateInput.css`), toast notifications (the `<Toaster>` options in `App.tsx`) and colour-picker popover are themed through the tokens, without new dependencies. react-colorful draws its picker areas and pointers white, so `ColorPicker.css` gives them a `line-strong` edge to keep them visible on the popover's surface.
- The logo and favicon keep their geometry and identity, recoloured to a gold disc with dark marks and a contrasting `accent-fg` ring, drawn inside the original radius. The favicon uses the light theme's values, because a static file cannot read the tokens (section 11, exception 3).
- The main heading uses `fg` and the heading font. The "Stack" part of the wordmark uses `accent-fg`.
- The `ms-*` brand tokens have been removed.

**Panel headers.** The viewer and base-20 cards currently begin with an icon-and-title header: an `h2` in the heading font (`font-heading text-lg font-semibold`, `flex items-center gap-2`) holding a 20 px icon in `accent-fg`, hidden from assistive technology, followed by the title, as in the viewer's "Mayan Numeral Stack" (`Layers`) and the base-20 card's "Base-20 Representation" (`Functions`), both in `HomeView.tsx`. *Approved for UI-15, not implemented:* the settings panel follows the same pattern, beginning with a header that holds the tune/settings icon and the title "Stela Material & Glyph Settings". Today that title is the panel's `<legend>`, without an icon; restructuring it into the header must keep the settings `fieldset`'s accessible name.

**Material selector and Custom Material dialog (UI-15; approved design; the selector is implemented on UI-15's branch in S3, the dialog is not implemented):**

- **Selector:** the four presets (section 4) form a native radio group; arrow keys move between them. Custom is a separate button tile, not a radio, and arrow-key navigation never triggers it. When the current pair matches no preset, no radio is checked and the Custom tile shows that the current selection is Custom. *Implemented in S3 (`MaterialSelector.tsx`), with an interim Custom tile until the dialog is added (planned for S4 at the time; slice S5b since the slices were redrawn on 2026-11-24):* a status tile only, not a button and not focusable, with the selected treatment, its check and the visually hidden text " (current material)" when the pair is Custom; the colour pickers remain the way to choose custom colours until the dialog exists. Each preset's radio is visually hidden inside its tile's `label`, which shows the focus outline (`has-focus-visible:`, as in the render-mode selector); in forced-colours mode the selected tile's border takes the system `Highlight` colour.
- **Preset colour tooltips (S3):** each preset tile has a tooltip giving its exact colours on two labelled lines, "Glyphs: #RRGGBB" then "Background: #RRGGBB", in the order of the tile's swatch (glyph colour upper left), each after a 10 px square swatch of its colour, decorative and hidden from assistive technology (uppercase six-digit hex, `formatHexColor` in `src/utils/materials.ts`, derived from the preset catalogue). It is the shared tooltip style (`react-tooltip`, `inverse` on `on-inverse`, `text-sm`, placed above where it fits) and opens on hover and on keyboard focus of the tile's radio (`:focus-visible`, like the tile's outline; focus from a click or tap leaves it to the pointer), closes with Escape, and never takes the pointer, so it does not affect selection, arrow-key navigation or the focus outline. One tooltip serves the four tiles; it is opened from the tiles' own hover and focus events through react-tooltip's imperative API, because the library's own listeners ignore a hover or focus change within 50 ms of the previous one and could show the previous preset's colours. Each radio is also described (`aria-describedby`) by the same text, in visually hidden elements outside the labels, so the description is always available and the radio's name stays the preset's name. The Custom tile has no tooltip; the same colour presentation (`MaterialColours`) can later show an applied custom pair.
- **Dialog:** a native `<dialog>`, opened modally, centred on desktop and a bottom sheet below `sm`. Closing it returns focus to the Custom tile. Escape behaves as Cancel.
- **Draft state:** the dialog edits a draft. The applied viewer does not change while the draft is edited; Cancel discards every draft change, and Apply is the only action that updates the selected background and glyph pair, and only when the pair meets the custom minimum (section 5).
- **Contents:** a labelled background colour picker and a labelled glyph colour picker (react-colorful, opaque only; *revised on 2026-11-24: an app-owned accessible picker, not a react-colorful wrapper, with native Hue, Saturation and Brightness ranges and an optional pointer surface; UI-15 slice S4b, not implemented*), a labelled hex input for exact entry, a live preview of the draft, the contrast ratio with its pass or fail explanation, the adjustment toggle (off whenever the dialog opens, not saved; section 5, approved 2026-11-24), and Apply and Cancel. Invalid hex input leaves the draft colour unchanged and shows a visible validation error; it is never silently coerced. *Implemented in S4b (2026-11-29, `MaterialColorEditor`, not yet mounted): the adjustment switch, "Adjust to meet contrast", described by "Changes the colour you pick as little as possible, keeping its hue.", comes before the two colours; each colour has a pointer surface (with its marker and the valid-region overlay), its Hue, Saturation and Brightness ranges and its hex input. The dialog's Reset (S5b) restores the material applied when the dialog opened (revised 2026-11-29, replacing Reset to Limestone).*
- **Hex input:** the field keeps invalid text while the user edits, never strips or coerces characters into a different valid colour, and changes the draft colour only once a complete, valid hex value is entered. react-colorful's `HexColorInput` strips non-hex characters and resets invalid text on blur, so it must not be assumed suitable; the component is chosen in implementation (S5; S4b since the slices were redrawn on 2026-11-24). *Decided and implemented in S4b (2026-11-29, `ColorField` with `parseHexColor`): exactly six hexadecimal digits, with or without one leading `#`, in either case; the raw text is kept exactly; only complete, valid text is proposed, as it is typed; invalid text shows its error, with `aria-invalid`, on Enter or blur, never on a keystroke. An accepted colour change from another source never overwrites the text while the input has focus; while it does not, the text, error and edited state follow the accepted colour. A replacement or reset of the draft resets the text and the field's own state, keeping focus where it is. On blur, unedited text is set to the accepted colour, without an error or an announcement.*
- **Picker surface, marker and overlay (S4b, implemented on UI-15's branch, not yet mounted):** each colour's surface sets saturation (left to right) and brightness (bottom to top) by pointer only; it is hidden from assistive technology and not focusable, and the ranges remain the accessible controls. Its marker shows the accepted colour's place, filled with that colour, never a proposal: 16 px, with a 2 px `fg` ring and a 2 px `surface-raised` ring, so one ring shows on any colour in either theme. During a drag, the surface and the ranges show the hue the drag proposes in, which an adjustment of the drag's own proposal does not change; an accepted range or hex change, or a replacement, rebases it. The valid-region overlay marks, in that hue, the positions below 3:1 against the other colour as accepted: a low-alpha wash of `surface-raised` with a clipped `fg` hatch, beneath the marker, taking no pointer events, and not rendered in forced colours. Three states stay distinct: the **accepted draft colour** (the marker, the hex text, the status line), the **active drag's hue** (the surface and ranges during a drag), and the **applied material** (the viewer and the exports); the preview of the draft (S5a and S5b) is not implemented. Announcements: one visually hidden live region per colour, written only when an interaction ends, once per proposal and only for a proposal from that interaction's own source; rejected, adjusted and failed outcomes are announced, accepted range and surface colours are not, accepted hex colours are. The draft, the surface, the marker and the overlay never reach an export.
- **Preview:** the existing renderer with the draft colours, passed through optional background and glyph colour props on `MayanRenderer` that fall back to the context's values when absent, at a fixed 100% scale, in a capped, scrollable area. It is not the export source (it does not receive the viewer's `exportRef`). Its grid is always suppressed, even while the main viewer's Show Grid is on, so the page never holds a second grid pattern with the same ID; how the renderer suppresses it (for example an optional grid-visibility prop) is defined in slice S5a (assigned to S4 before the slices were redrawn on 2026-11-24), and the preview never changes the main viewer's grid setting. The exported SVG's IDs and markup and the export mechanism are unchanged, and no unique grid-pattern IDs are introduced. *Implemented in S5a (2026-11-29), on UI-15's branch: `MayanRenderer` takes optional `backgroundColor`, `glyphColor` and `showGrid` props, each falling back to the display settings' value when it is `undefined`; the two colour overrides are independent, and an explicit `showGrid={false}` leaves out the grid even while the main viewer's Show Grid is on. S5b's preview will use them, passing `showGrid={false}`. The main viewer's numeral layouts, for the preview to reuse, are now shared as `NUMERAL_LAYOUTS` in `src/constants/numeralLayouts.ts`, read-only in type and frozen at both levels, with the original values (Number: 80 units per tier, 350 per group, 25 apart; Date: 80, 100 and 25). The preview itself is not implemented (S5b).*

## 10. Typography

- **Interface text and numbers:** system fonts (Tailwind's `font-sans`), with `tabular-nums` where digits must line up.
- **Headings:** `font-heading` (Playfair Display, falling back to Georgia and other serifs), applied only to the main heading and section headings, at weight 600: the main heading and the "Base-20 Representation" and "Mayan Numeral" headings (`HEADING_FONT_ELEMENTS` in `e2e/design-foundation.e2e.ts` lists them). Form legends and the wordmark use the system font. Playfair Display's default figures are old-style, so digits in headings, such as the "20" in "Base-20", do not align with the capitals.

### Heading font licence and provenance

- **Font:** Playfair Display, the unmodified official variable font `PlayfairDisplay[wght].ttf` (weights 400–900), served as TTF from `public/fonts/playfair-display/`.
- **Licence:** SIL Open Font License 1.1, Copyright 2017 The Playfair Display Project Authors, with the Reserved Font Name "Playfair Display". `OFL.txt` and `FONTLOG.txt` are distributed next to the font, unmodified.
- **Source:** the [google/fonts](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/playfairdisplay) repository, directory `ofl/playfairdisplay`, at commit `8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5`. Its `METADATA.pb` builds the font from the designer's repository [clauseggers/Playfair](https://github.com/clauseggers/Playfair) at commit `80a334101928546b04fa9e709ad4b2f11f8a9e10`.

| File | Bytes | Git blob (matches the source commit) | SHA-256 |
|---|---|---|---|
| `PlayfairDisplay[wght].ttf` | 300,724 | `7a09eb71f10622fd083134ac9ed46f59b21bee18` | `c40f2293766a503bc70cce9e512ef844a4ccb7cbcde792fe2ea31d191917d8d6` |
| `OFL.txt` | 4,449 | `13153890847ba9bde8a852596d1515261156e474` | `566be814f8e96e93dfa16101331557eb6b5467e9e03f627c0910fe93ca12300e` |
| `FONTLOG.txt` | 3,005 | `af2786edb7454da990e7f6e07a19143b95653d1c` | `5bdf831796b209470b531bba8de75c7db8c2c28b473b350d6e0c1195f3d8f86e` |

To verify a copy, `git hash-object <file>` must print the blob hash above.

Do not subset, convert (including to WOFF2), rename or otherwise modify the font file, and do not load it from a CDN. Under the OFL, subsetting and format changes create a Modified Version, which may not use the Reserved Font Name without written permission from the copyright holder (OFL condition 3; [OFL FAQ](https://openfontlicense.org/ofl-faq/) 2.2, 2.6–2.8, 5.3).

## 11. Colour rule and exceptions

UI colours (backgrounds, text, borders, outlines and rings, `accent-color`, placeholders) use the semantic tokens. Raw Tailwind palette colours and hex values are allowed only for these documented exceptions:

1. **Exported artwork and its defaults:** the numeral renderer, glyph and SVG components, the `.mep-svg` rule, and the default background and glyph colours in `DisplaySettingsContext`. *Implemented for UI-15 (S1, on UI-15's branch):* the material preset catalogue (`MATERIAL_PRESETS` in `src/utils/materials.ts`); its values are the approved material colours of the exported SVG and PNG (section 5). These belong to the exported SVG and PNG, not to the interface theme.
2. **Colours the user chooses:** the colour-picker swatch's inline colour, and the black or white text that `utils/colors.ts` picks for it. *Implemented for UI-15 (S3, on UI-15's branch):* the preset tiles' inline background and glyph colours, and the preset tooltips' colour swatches. *Approved for UI-15, not implemented:* the Custom Material dialog's draft colours and preview colours. *Implemented for UI-15 (S4b, on UI-15's branch, not yet mounted):* the colour picker's colour-space gradients in `ColorField.tsx`, which show the colours the user can choose: the Hue track's spectrum, the Brightness track's black end, and the pointer surface's black and white gradients (the other track and gradient ends are computed from the chosen colour); and the marker's fill, the accepted colour. The marker's rings and the valid-region overlay use tokens, not fixed colours. The hex input's error message also contains an example value, `#1A2B3C`, as text, not as a colour. This is not an exception for interface colours.
3. **Static files that cannot read CSS variables:** `favicon.svg`.
4. **CSS keywords:** `transparent`, `currentColor` and `inherit`.
5. **Test files.**

These commands must list only the exceptions above. The first lists nothing. It also matches `ms-*` classes, so the retired brand tokens cannot return unnoticed:

```sh
git grep -nE '\b(bg|text|border|ring|ring-offset|outline|fill|stroke|accent|placeholder|divide|shadow|decoration|caret)-(white|black|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}|ms-[a-z-]+)' -- 'src/*.tsx' 'src/*.ts' ':!*.test.*'
git grep -nE '#[0-9a-fA-F]{3,8}\b' -- 'src/*.tsx' 'src/*.ts' 'src/*.css' index.html favicon.svg ':!*.test.*' ':!src/index.css'
```

Once UI-15 is implemented, the second command will also list the material preset catalogue's values, which exception 1 covers. Once S4b's files are committed, it will also list `ColorField.tsx`'s colour-space gradients and the hex error message's example, which exception 2 covers (above). Every other hex value it lists must still match one of the exceptions above.
