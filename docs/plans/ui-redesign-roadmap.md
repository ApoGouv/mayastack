# MayaStack UI Redesign Roadmap

This document is the single source of truth for the agreed MayaStack UI redesign: its decisions, tasks, progress and next step. Sections A–F track the plan; section G keeps the approved requirements, unchanged, as the detailed reference for every task.

Two companion documents hold the plan's history:

- [`ui-redesign-history.md`](ui-redesign-history.md): the append-only plan-change log.
- [`ui-redesign-task-records.md`](ui-redesign-task-records.md): the preserved records of completed tasks, as historical evidence.

This roadmap stays authoritative for current status (section C's table), sequence, dependencies and decisions.

## A. Purpose and working rules

The goal is to evolve MayaStack into a modern, approachable, accessible and visually distinctive Mayan numeral converter, while preserving the correctness and reliability of its existing functionality.

This roadmap does not authorize implementation of every listed task. Each task requires a separate, explicitly requested piece of work, following `CLAUDE.md` and the workflow in section G §11.

### Working rules

- Verify this roadmap against the current repository state at the beginning of every redesign task.
- Preserve agreed decisions unless they are explicitly revised.
- Do not infer approval from a suggestion or an old conversation summary.
- Do not silently expand the scope.
- Do not mark work complete until its acceptance criteria and required validation have been verified.
- Record deviations, blockers and changes to the plan in the plan-change log ([`ui-redesign-history.md`](ui-redesign-history.md)), by appending entries; never rewrite existing ones.
- Keep completed tasks' records as historical evidence in [`ui-redesign-task-records.md`](ui-redesign-task-records.md), without rewriting them; add a final status or later facts as separate notices. Section C's status table is the single authoritative location for task status.
- When this roadmap and the repository disagree, investigate and correct the status rather than trusting either source blindly.

### Maintenance protocol

**At the beginning of a redesign task:**

1. Read this roadmap.
2. Check the current branch, working tree and recent Git history, without disturbing existing work.
3. Verify the selected task's status against the actual code and tests.
4. Identify its scope, acceptance criteria and dependencies.
5. Summarize the task and the intended changes, and get approval before implementing when approval is needed.

**Before implementation:** confirm the task to be worked on and follow the existing review and approval workflow. Do not implement deferred or proposed ideas, or broaden the scope, without permission. Ask when the task or its acceptance criteria are ambiguous.

**After implementation and validation:**

- Update the task's status and record the actual validation results.
- Mark a task `completed` only when its acceptance criteria are met and the required checks have passed.
- If the work is partial, leave it `in progress` and list what remains. If it cannot proceed, mark it `blocked` with the reason. If it is deferred or the plan changes, record the decision and its rationale.
- Add commit and PR references only when they exist and have been verified. Never record tests, merges or completed work that did not happen.

**At the end of a phase:** review its acceptance criteria, verify the relevant tests and implementation, update the statuses, identify the next recommended task, and summarize what changed and what remains.

**Scope of maintenance:** update this roadmap for work that is part of the UI redesign, or for changes that materially affect its decisions, dependencies or progress. Unrelated bug fixes and infrastructure work do not belong here.

### Branches and pull requests

By default, each task has its own branch and pull request. Closely related tasks may share one branch and one pull request as an exception, only with the user's approval, and each such grouping is recorded in the plan-change log ([`ui-redesign-history.md`](ui-redesign-history.md)). The approved exceptions so far:

| Group | Tasks | Reason |
|---|---|---|
| Input controls | UI-05, UI-06 | Same phase; UI-06 depends on UI-05 and changes the same number input |
| Preferences and tier guides | UI-08, UI-09 | Same phase; UI-09 is the first feature to use the UI-08 persistence mechanism (G §4.7). Separated on 2026-10-31: UI-08 was merged alone in PR #23, and UI-09 continues on its own branch, `feat/ui-09-tier-guides` (plan-change log) |
| Viewer refinement and annotations | UI-13, UI-10 | One combined phase (2026-10-31). UI-13's viewer and zoom refinement comes first, so that UI-10's annotations are built on the refined viewer instead of being reworked for new positioning, scaling, interactions, responsive behaviour and accessibility. UI-13's slices 1–4 were merged on 2026-11-01 in PR #25 from the shared branch `feat/ui-13-viewer-refinement`, which that pull request ended; UI-13's slice 4.1 followed on its own branch, `feat/ui-13-resize-anchoring`, merged in PR #26, and slice 5a on `feat/ui-13-viewer-header-toolbar`, merged in PR #28. UI-13's next refinements (the heading icon reassignment, the compact zoom toolbar and slice 5b) share the branch `feat/ui-13-viewer-refinements` and one pull request, one commit and review checkpoint each (approved 2026-11-03); slice 5c follows on the same branch, in the same way (2026-11-04), and so does the viewer paper and interior padding refinement, before slice 5d (2026-11-04). UI-10's branch is decided when it starts (plan-change log). Recorded 2026-11-15, from the branch's history: the same branch also holds UI-13's DOM naming refinement, slice 6 and the 125% level, then UI-10's annotation work (`9ca31a6` to `0737429`), and ends with UI-13's slice 5e, the sticky desktop viewer, each its own commit with a review checkpoint, in one pull request; slice 5d is deferred. Merged on 2026-11-15 in PR #29 (merge `ec05880`), which completed both tasks and ended the branch |

When tasks share a branch:

- Each task keeps its own entry, status, acceptance criteria and evidence in section C. Grouping does not merge or change them.
- Tasks are implemented in dependency order. Each commit belongs to one task and names its ID.
- **Review checkpoint:** when a task's commits are complete and validated, stop for review (G §11, step 8), and start the next task only after approval.
- The pull request's description reports the scope and validation of each task separately.
- If a later task turns out larger or riskier than expected, open the pull request for the completed tasks and continue the rest on a new branch, recording the change in the plan-change log.

For every branch: record roadmap progress in the same branch, not in a separate pull request; add fixes from review as new commits; and after the merge, start further work on a new branch from the updated `main`.

**Incidental fixes:** a fix that the current task needs may be proposed for inclusion when it is small and directly related, even if it touches a neighbouring file. It stays separately identifiable, in its own commit with appropriate regression coverage, and is not included without approval when it expands the approved scope. Unrelated fixes are proposed separately (`CLAUDE.md` §4).

Task statuses are `not started`, `in progress`, `blocked`, `completed` and `deferred`. Task IDs are stable: they are never renumbered or reused, even when the order of work changes.

## B. Confirmed design decisions

Detailed requirements are in section G; the design system itself is documented in [`docs/DESIGN_SYSTEM.md`](../DESIGN_SYSTEM.md).

- **Visual identity:** obsidian and warm parchment surfaces, ceremonial gold and selective jade accents, with light and dark themes designed intentionally rather than inverted (G §3.3).
- **Colour roles:** gold for primary actions, selection and focus; jade for success and active or on states; red for errors. Status is never communicated by colour alone. Gold fills always have a 1 px `accent-fg` border, in both themes, with dark text on gold.
- **Foundation:** semantic colour tokens in `src/index.css` (light values in `@theme static`, dark values under `.dark`), WCAG 2.2 AA contrast, a shared `focus-ring` utility (2 px outline, 2 px offset; on text fields `focus-ring-inset`, with a -2 px offset, since UI-06), a reduced-motion rule and `color-scheme` per theme. Details and contrast tables are in `docs/DESIGN_SYSTEM.md`.
- **Typography:** one display font, Playfair Display, for the main heading and section headings only: the unmodified official file, self-hosted with its OFL licence, never subset, converted or loaded from a CDN. Interface text and numbers use system fonts, with `tabular-nums` where digits must align.
- **Brand mark:** the logo and favicon keep their geometry and identity, recoloured to a gold disc with dark marks and a contrasting `accent-fg` ring. The main heading uses `fg`; "Stack" in the wordmark uses `accent-fg`.
- **Shape:** no zero-radius rule; buttons and form fields `rounded` (revised in UI-06 from `rounded-md`), cards and popovers `rounded-lg`, pills `rounded-full` (G §3.4, `docs/DESIGN_SYSTEM.md` §7).
- **Workspace:** a two-column workspace based on the first design-reference concept, without a permanent third panel (G §3.1–§3.2).
- **Product decisions:** Number mode starts at `0`; Zero sets it to `0` and Clear empties the field (revised in UI-06; G §4.1 had Clear reset to `0`); Random generates 1–10 significant digits (revised in UI-06; G §4.2 had 1–500); the input accepts up to 128 significant digits (reduced in UI-07 from the 500 of G §4; enough for a googol, 101 digits, and 2^256, 78 digits); quick steps +1, +5, +20 and +400, with decrement controls, the 8,000 preset and a custom increment deferred (revised in UI-06, see section D); Copy number; a significant-digit count; a compact breakdown with on-demand exact contributions and Copy Formula; the existing shell zero glyph is kept; display preferences, including colours, are remembered (G §4).
- **Number input:** follows the input card of the third design-reference concept (approved 2026-10-28, UI-06): an "Input Type" title with the Number/Date modes as a segmented control beside it, a full-width field with a visible "Decimal integer" label and the count beside it, Random, Copy and Clear inside the field, and a row of quick steps with Zero at its end. Its mockup wording and styling framework are not taken over, and the date picker is unchanged.
- **Viewer and export:** the exportable grid stays an independent setting; tier guides and annotations are screen-only and never exported; export output does not depend on zoom, scroll or theme; Export stays reachable when the result is off-screen (G §5–§6).
- **Viewer (UI-13, approved 2026-11-01):** follows the third design-reference concept's viewer within the existing 5/7 grid: a full-width stage in the `canvas` token, a centred slab (the numeral's SVG, with a screen-only edge and shadow) and a header with a compact zoom toolbar. 100% zoom is 1 CSS pixel per SVG unit at every viewport width; the nine zoom steps stay from 25% to 400% (25%, 50%, 75%, 100%, 125%, 150%, 200%, 300% and 400%; 125% was added on 2026-11-07, plan-change log). Wheel, Ctrl + wheel, browser zoom and touch scrolling stay native. The renderer, glyph geometry and exported artwork are unchanged.
- **Viewer aids (UI-13, shipped in PR #29):** a tier-direction indicator beside the viewer heading ("Top: 20ⁿ ↓ Bottom: 20⁰"), and a compact glyph key under the stage (Shell = 0, Dot = 1, Bar = 5), drawn with the actual glyph components in `accent-fg`, labels in `fg-muted`. Both are screen-only and shown only with a result.
- **Tier annotations (UI-10, shipped in PR #29):** a "Show Tier Annotations" switch in the settings panel's "Viewer guides" group, off by default and remembered (`mayastack:showTierAnnotations`). When on, two screen-only gutters beside the paper label each tier: its power of 20 on the start side, and, in Number mode only, its base-20 digit in brackets (`[7]`) on the end side; in Date mode the end gutter stays empty, so the paper stays centred. The gutters are 48 px wide, take the paper's colour as shown (opaque), stick to the stage's edges while it scrolls sideways, and are hidden where the stage is narrower than 31rem. They are hidden from assistive technology, let the pointer through and are never exported. The labels are 10 px at 25% zoom, and hidden during a zoom animation, fading back in afterwards. Since the annotation-label contrast correction (PR #33, merge `eadc357`), their inks are derived from the gutter's shown colour, independently of the theme, with at least 4.5:1 for both labels (section D). The exportable grid, the Place Tier Guides and the Dividing Hairlines stay independent settings.
- **Sticky desktop viewer (UI-13 slice 5e, shipped in PR #29):** on screens at least 64rem wide and 40rem tall (the `sticky-viewer` variant in `src/index.css`), the viewer card sticks 1rem below the top of the screen while the page scrolls, within its grid area, never over the footer; elsewhere it stays in the flow. The threshold follows the provisional stage height; slice 5d, which would change it, is deferred (section D). Since UI-11 (PR #32, merge `f323650`), the stage's desktop minimum is 24rem instead of 28rem, so the card stays in view at the end of the page on short screens (UI-11's record).
- **Export placement (UI-11, shipped in PR #32):** where the sticky layout applies (the `sticky-viewer` variant's query, `STICKY_VIEWER_QUERY` in script), Export is in the viewer's header, after the zoom controls, with its panel opening below it, so it never covers the stage; in non-sticky layouts it floats in the corner of the screen, as before. Only one Export control is rendered, and it moves when the screen crosses the threshold. The export formats, sizes and output are unchanged. Accepted known limitation: crossing the threshold while the Export menu is open closes the menu, loses focus inside it and resets custom size text that is not yet valid (UI-11's record).
- **Material (UI-15, revised on 2026-11-18; status: UI-15's entry, "Status"):** four opaque, theme-independent presets (Limestone, the default for users without saved colours, Dark Stela, Obsidian Basalt and Weathered Limestone), shown as diagonally split tiles in a native radio group, with a separate Custom button tile that opens a modal Custom Material dialog working on a draft. Custom pairs need at least 3:1 contrast between background and glyphs; presets target at least 7:1. No alpha or opacity control. Export (decided 2026-11-21): the applied material stays the exported background and glyph colours, as the colour settings are today; the Custom Material dialog's preview and unapplied draft never reach an export; the adaptive grid colour is on screen only, so exports keep the `#ddd` grid and their existing markup and IDs. Details in UI-15's entry (section C).
- **Domain:** the date mode is a component-wise numerical representation of a Gregorian date, not a Mayan calendar conversion. A Long Count mode is deferred (G §2, §10.1).

## C. Phases and tasks

| ID | Task | Phase | Status | Depends on | Old stage |
|---|---|---|---|---|---|
| UI-01 | Fix theme defects | 0 Theme defects | completed | none | 0 |
| UI-02 | Design-system foundation | 1 Design system | completed | UI-01 | 1 (PR 1) |
| UI-03 | Apply the foundation to existing components | 1 Design system | completed | UI-02 | 1 (PR 2) |
| UI-04 | Two-column workspace layout | 2 Workspace | completed | UI-03 | 2 |
| UI-05 | Initial value, Clear and significant-digit count | 3 Input controls | completed | UI-04 | 3 |
| UI-06 | Random, quick steps, Clear and Zero, and Copy number | 3 Input controls | completed | UI-05 | 3 |
| UI-07 | Base-20 breakdown and Copy Formula | 4 Breakdown | completed | UI-04 | 4 |
| UI-08 | Shared persistence for display preferences | 5 Preferences and viewer aids | completed | UI-03 | 6 (persistence) |
| UI-09 | Screen-only tier guides | 5 Preferences and viewer aids | completed | UI-04, UI-08 | 5 |
| UI-10 | Screen-only annotations (evaluate, then implement if suitable) | 8 Viewer refinement and annotations | completed | UI-09, UI-13 | 5 |
| UI-11 | Export controls in the redesigned workspace | 6 Export | completed | UI-04 | 6 (export) |
| UI-12 | Educational explanations | 7 Education | not started | UI-04 | 7 |
| UI-13 | Viewer interaction polish | 8 Viewer refinement and annotations | completed | UI-04, UI-09 | 8 |
| UI-14 | Final responsive, accessibility, regression and visual validation | 9 Final validation | not started | UI-01–UI-13, UI-15 | 9 |
| UI-15 | Material presets and settings-panel refinement | 10 Material presets | in progress | UI-08, UI-09, UI-10, UI-11, UI-13; the early annotation-label contrast check only, not UI-14 as a task (its entry), and the separate annotation-label contrast correction (section D, merged in PR #33) | none (new) |

By default, each task has its own branch and pull request. The approved exceptions, currently UI-05 with UI-06, UI-08 with UI-09 (separated after UI-08's merge), and UI-13 with UI-10 (whose first shared branch ended with PR #25, which merged UI-13's slices 1–4; UI-13's remaining refinements and UI-10's annotations were then merged together from `feat/ui-13-viewer-refinements` in PR #29), are listed in section A, "Branches and pull requests".

**Order of work (revised 2026-10-31):** UI-08, then UI-09, on their shared branch; then the combined phase 8, UI-13 followed by UI-10, on its shared branch; then UI-11 and UI-12; then UI-14. Phase numbers identify the original roadmap phases and are not execution-order numbers. The combined phase 8 is intentionally scheduled before phases 6 and 7; existing phase numbers and task IDs remain unchanged. Only the order of work and UI-10's dependency on UI-13 changed (plan-change log). UI-15, approved on 2026-11-01, comes after the combined phase 8 (UI-13 and UI-10); its place relative to UI-11 and UI-12 is not yet decided (plan-change log); the proposed sequence below places it after UI-11. The combined phase 8 was completed on 2026-11-15, when UI-13 and UI-10 were merged in PR #29. Revised on 2026-11-18 (plan-change log): UI-15 comes after UI-11 and after the annotation-label contrast prerequisite (UI-15's entry, "Order of work"); its place relative to UI-12 stays undecided. Update (2026-11-21): both prerequisites are met (UI-11 in PR #32; the contrast correction in PR #33).

**Proposed sequence (2026-11-01):** the approved working direction after the UI-13 viewer investigation, not a record of completed work; each slice stays subject to review and adjustment (plan-change log):

1. Close and manually approve UI-13 slices 1–4. Done: merged in PR #25 on 2026-11-01.
2. UI-13 slice 4.1, resize anchoring. Done: merged in PR #26.
3. The separate UI-07 breakdown layout bugfix (UI-13's entry, "Prerequisite"). Done: merged in PR #27.
4. UI-13 slice 5a, the viewer header and toolbar. Done: merged in PR #28.
5. On the branch `feat/ui-13-viewer-refinements` (approved 2026-11-03), in this order, each its own commit with a review checkpoint, in one pull request (items 5–9 were merged together in PR #29 on 2026-11-15, merge `ec05880`):
   1. The heading icon reassignment: `Layers` for the viewer, `functions` for the base-20 card. Done: committed in `720eeb2`.
   2. The compact zoom toolbar refinement. Done: committed in `0cc54af`, reviewed and approved.
   3. UI-13 slice 5b, the tier-direction indicator. Done: committed in `f8e3687`.
6. UI-13 slice 5c, the compact glyph key, also on `feat/ui-13-viewer-refinements` (2026-11-04), its own commit with a review checkpoint. Done: reviewed and approved, committed in `f928cef`.
   - Then the viewer paper and interior padding refinement (2026-11-04), on the same branch, its own commit with a review checkpoint, before slice 5d. Done: committed in `b2f05ef`, with the full-width tier-guide bands and hairlines.
   - Then UI-13 slice 6, the zoom animation (2026-11-06), on the same branch, its own commit with a review checkpoint, after the DOM naming refinement (`b6c779b`) and before slice 5d. Reviewed and committed in `edc4db0`. Refined on 2026-11-07, in the same slice, before its commit: smoother timing and the reduced-motion anchoring fix; press-and-hold zoom buttons were tried and removed after the independent review (click-only buttons, shortcuts ignoring key auto-repeat).
   - Then the 125% zoom level (2026-11-07), on the same branch. Done: committed in `1930154`, its browser expectations in `2eeda63`.
7. UI-13 slice 5d, hybrid stage sizing from `lg`. Deferred (2026-11-15) to a later review, not implemented; it is not a dependency of any open task, and UI-13 was completed without it (section D). Slice 5e went ahead on the provisional stage height.
8. UI-13 slice 5e, the conditional sticky viewer from `lg`. Done: committed in `e606c38` on `feat/ui-13-viewer-refinements`, the branch's final slice, and merged in PR #29.
9. UI-10, tier annotations. Done: committed on the same branch, before slice 5e (`9ca31a6` to `0737429`), and merged in PR #29.
10. UI-11, including the Export trigger's overlap. Done: merged in PR #32 on 2026-11-20 (merge `f323650`).
11. UI-15, material presets and settings refinement. Revised on 2026-11-18 (plan-change log): after UI-11, and before UI-15 starts, the annotation-label contrast browser check, one check from UI-14's inherited validation, is brought forward on its own; UI-14 itself stays at item 12, with its status and dependencies unchanged. If the check confirms an issue, a separate, focused correction is made before UI-15 ships, outside UI-15. UI-15 then proceeds in slices S1–S7 (UI-15's entry). Update (2026-11-21): the check was run on 2026-11-20 and confirmed the issue (UI-14's entry); the separate correction is approved and comes next, then UI-15. Update (2026-11-21, after PR #33): the correction was merged in PR #33 (commit `c8ebf67`, merge `eadc357`); UI-15 is next, starting with the export golden baseline (UI-15's entry).
12. UI-14, final validation.

UI-12 is not placed in this sequence; its place, and UI-15's relative to it, stay to be decided. UI-13's optional slice 6, the zoom animation, was placed on 2026-11-06, under item 6 above.

**Status of the sequence (2026-11-15):** items 1–6, 8 and 9 are done; item 7, slice 5d, is deferred and is not waited for. The next item is UI-11 (item 10). UI-12's position stays undecided until the user approves one. Update (2026-11-18): UI-11 remains next; UI-15 waits for UI-11 and the annotation-label contrast prerequisite (item 11). Update (2026-11-21): items 1–6 and 8–10 are done (UI-11 in PR #32), and the brought-forward contrast check has been run and confirmed the issue; the next step is the separate annotation-label contrast correction, then UI-15 (item 11). UI-12's position stays undecided. Update (2026-11-21, after PR #33): the correction is merged (PR #33, merge `eadc357`); the next item is UI-15 (item 11). UI-12's position stays undecided. Update (2026-12-01): UI-15 (item 11) is in progress; its status is in its entry ("Status").

References to "Stage N" in section G correspond to the tasks in the "Old stage" column. Unless a task says otherwise, its validation is: `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`, `git diff --check`, and a visual review at 375, 768 and 1280 px in the light and dark themes. Export-related tasks also follow G §6 and §9.

### Task entries

Open tasks keep their entries below. The entries of completed tasks, UI-01 to UI-11 and UI-13, are preserved as historical records in [the task records](ui-redesign-task-records.md); references in this document to a completed task's entry ("UI-13's entry") refer to its record there. The status table above is authoritative.

### UI-12: Educational explanations

- **Status:** not started.
- **Scope and acceptance:** G §4.9 and §8, Stage 7, including whether the date mode needs a short explanatory note.
- **Glyph key and glyph legend (2026-11-01, plan-change log):** the compact visual glyph key under the viewer stage (Shell = 0, Dot = 1, Bar = 5), drawn with the actual glyph components, is part of UI-13 as slice 5c, not of this task. UI-12 remains responsible for the broader educational glyph-legend feature, separate from that key, which stays the section D proposal "Glyph legend", a possible format for this task; its Maya names for the glyphs would need sources.
- **Update (2026-11-15):** the compact glyph key shipped with UI-13 in PR #29 (slice 5c, `f928cef`). UI-12's position in the sequence is undecided (section C).
- **Next action:** define the topics and sources when the task is selected.

### UI-14: Final responsive, accessibility, regression and visual validation

- **Status:** not started.
- **Scope and acceptance:** G §8, Stage 9, and G §9. Their 500-digit references apply to the current maximum of 128 digits, 99 tiers (UI-07).
- **Inherited validation (recorded 2026-11-15):** checks that the completed tasks' records leave open, or that only a final pass can cover. Each must be run and its result recorded, not assumed:
  - **Full suites:** the full `npm test` and `npm run test:e2e` on the final `main`. Several UI-13 slices and UI-10's gutter work recorded focused runs only, with the full suites not run (their records, "Validation").
    - Recorded 2026-12-01: six e2e tests fail from stale UI-10 assertions (section D, "Stale viewer-guides e2e assertions"), to be corrected in UI-15's S7; the final run must confirm that they pass, or account for them. *Update (2026-12-24): all six pass in focused runs on UI-15's branch (UI-15's entry, S7); the final full run must still confirm them.*
  - **Tests recorded as written but not yet run:** UI-10's seam tests (rendered pixels at device scale factors 1 and 1.5, the bleed's shadow composition, unchanged boxes and scroll geometry, no bleed below 31rem), and slice 5e's sticky-viewer browser tests, with the card heights they measure. The records predate PR #29's merge and do not say whether these ran before it.
  - **Manual browser review:** the annotation gutters (UI-10's record: "Manual browser review is pending"), including the zoom seam at 125% and 150% display scaling; and slice 4.1's resize anchoring with classic scrollbars appearing or disappearing, and fractional scroll positions at Windows display scaling of 125–150%, in headed Chrome or Firefox (UI-13's record).
  - **Sticky viewer:** its fit and behaviour at the tested desktop sizes, against the floating Export trigger and against UI-11's final solution (UI-11's entry). If the stage sizing changes (slice 5d, deferred), re-evaluate the 40rem threshold. Update (2026-11-21): UI-11's final solution is merged (PR #32): Export is in the viewer's header where the viewer sticks, and floats elsewhere; the final pass checks the sticky card, its header, Export and the zoom controls against that placement, including the 24rem stage minimum on short sticky screens (UI-11's record).
  - **Tier annotations:** that they never appear in SVG or PNG exports; their behaviour at the 31rem threshold; Date mode's empty end gutter; and the contrast of their labels, which use theme colours over the user's paper colour, against the backgrounds the app offers, including UI-15's presets. Whether that contrast is sufficient is under investigation, not established (`docs/DESIGN_SYSTEM.md` §5). Update (2026-11-18): the label-contrast check is brought forward, to run in the browser after UI-11 and before UI-15 starts (UI-15's entry, "Order of work"). Only this check runs early: UI-14's status (not started) and its dependencies are unchanged, and UI-15 requires this specific check, not the completion of UI-14. The early check's result is recorded here, in this entry, when it has been run. UI-15's reconciliation report calculated potentially low contrast for some cross-polarity material and theme combinations; these are calculations, not browser measurements, and the issue is neither confirmed nor fixed. If the check confirms it, the correction is a separate, focused fix before UI-15 ships, not part of UI-15. UI-14's final pass still covers the labels against the shipped presets.
    - **Early check result (run 2026-11-20, recorded 2026-11-21): the issue is confirmed.** Method: the production build of the merged UI-11 code, served by `vite preview`, in Playwright's Chromium at 1280 × 800, Number mode with tier annotations on, at 100%, each theme and paper colour set through the saved preferences before the page loaded. The labels' computed `color` was compared with their gutter's computed `background-color` (WCAG 2.x contrast); the labels' combined opacity was 1 in every case. Five cases were cross-checked against painted pixels in screenshots at device scale factor 2: the gutter and the label's strongest pixels matched the computed colours exactly. The labels are 12 px at weight 400 (10 px at 25%), normal text, so the threshold is 4.5:1 (SC 1.4.3). Ratios, power (`fg-subtle`) / digit (`accent-fg`), failing values in bold:

      | Paper (gutter) | Light theme | Dark theme |
      |---|---|---|
      | White `#FFFFFF` (today's default) | 6.02 / 6.44 | **2.78 / 1.74** |
      | Limestone `#FAF8F5` | 5.68 / 6.08 | **2.62 / 1.64** |
      | Weathered Limestone `#C7BC9F` | **3.19 / 3.41** | **1.47 / 1.09** |
      | Dark Stela `#1D2026` | **2.71 / 2.53** | 5.87 / 9.40 |
      | Obsidian Basalt `#090B0E` | **3.27 / 3.06** | 7.09 / 11.35 |
      | Black `#000000` | **3.49 / 3.26** | 7.56 / 12.10 |
      | Mid grey `#777777` | **1.34 / 1.44** | **1.61 / 2.58** |
      | Transparent (`a` 0, shows `canvas`) | 5.35 / 5.72 | 6.69 / 10.72 |

      The defect exists on the current `main`, independently of UI-15: today's default white paper fails in the dark theme. It is not limited to cross-polarity combinations: Weathered Limestone fails in the light theme too, and mid-tone papers fail in both themes. Not covered: other browsers, forced-colours mode, and translucent backgrounds between `a` 0 and 1. The separate correction (section D, "Annotation-label contrast correction") was approved on 2026-11-21 and is not yet implemented. UI-14 remains the final validation task (section C, item 12): only this check ran early, its status and dependencies are unchanged, and its final pass re-checks the labels, after the correction, against the shipped presets and in both themes.

      Update (2026-11-21, after PR #33): the correction is implemented and merged in PR #33 (commit `c8ebf67`, merge `eadc357`). The labels' inks are now derived from the gutter's shown colour, independently of the theme, so a paper gives the same inks in both themes, and both labels reach at least 4.5:1 on every opaque background (section D; `docs/DESIGN_SYSTEM.md` §5). The ratios above were measured before the correction and are kept as its evidence. UI-14's final pass, unchanged, re-checks the corrected labels against the shipped presets in both themes.
  - **Recorded for review, not changed:** the apparent larger label spacing at 25% (UI-10's record, 2026-11-14).
- **Next action:** run when all other tasks are completed or explicitly deferred.

### UI-15: Material presets and settings-panel refinement

- **Status:** in progress, on `feat/ui-15-material-presets`, not merged into `main`. Scope approved on 2026-11-01, after a read-only investigation of the settings panel, the colour pickers and design concepts 3 and 4 (plan-change log); the section D item "Material colour presets" is now this task. Scope revised on 2026-11-18, after a read-only reconciliation report reviewed by the user (plan-change log): the revised scope below is current. The original scope of 2026-11-01 is kept further down as history, with its superseded decisions marked. S7's scope was extended on 2026-12-01 (S7, below; plan-change log). S7 was then implemented before S5c and before CP5's manual items, and S5c completed in the same branch (2026-12-24, plan-change log). This is UI-15's single current-status summary (consolidated on 2026-12-01, replacing the dated updates that had accumulated here and in sections B and E); each checkpoint's chronology is in the plan-change log, and section C's table stays authoritative for the task's status. Checkpoints committed on the branch, each verified in its history:

  | Checkpoint | Commits |
  |---|---|
  | Documentation reconciliation after PR #33, the branch's first commit (merged into `main` in PR #34) | `da5f9c5` |
  | Export golden baseline | `01c9681` |
  | S1, the material model and persistence | `b1f0162` |
  | S2, the Limestone default and the fallback notice | `b92e9f6` |
  | S3, the material selector and the preset colour tooltips | `12dd511` |
  | Part B, the viewer frame around the annotation gutters | `567e6bd` |
  | S4a, the nearest-valid-colour adjustment | `1fdd984` |
  | S4b, the app-owned colour picker | `63abe18` (documentation `498d7af`) |
  | S5a, the renderer's optional props and the shared numeral layout | `f8c827e`, `f2f83b1` (documentation `dced337`) |
  | S5b CP1 to CP3, the dialog, Apply and contrast, and the preview | `170e0a8` (documentation `3b41bd6`) |
  | S5b CP3b, the Custom tile's swatch | `3c435ba` |
  | S5b CP3c, the tooltips, Random colours, backdrop dismissal, with its audit remediation and refinements | `8946017` |
  | S5b CP4, the settings panel's colour pickers removed | `7ba9c1b` |
  | Documentation reconciliation after CP4 | `a902799` |
  | S5b CP5, the React deduplication fix | `187f82d` |
  | S5b CP5, the material selector's stale e2e Tab expectation corrected (test only) | `b53d53d` |
  | S5b CP5, its automated validation recorded (documentation) | `16917bc` |
  | S5b CP5, focused dialog controls kept below the sticky preview band | `bb44d62` |
  | S5b CP5, the preview's numeral described by its digits | `1ad619d` |

  Implemented and validated in focused automated runs, **not committed** (2026-12-24, in the working tree, awaiting the owner's review and commit): S7, its four checkpoints and its follow-up, and S5c (both below). Remaining: S6, not started; S5b CP5's manual open items and S7's manual browser checks, still owed (below). Next: the owner's commit of S7 and S5c; then CP5's and S7's manual checks, each made as a local check or carried to UI-14, and S6's read-only preflight.
- **Order of work (revised 2026-11-18):** UI-11 comes first; UI-15's slices S1 and S2 are not started early. Then, in this order:
  1. Complete UI-11.
  2. Bring forward one check from UI-14's inherited validation: the browser verification of the annotation-label contrast (UI-14's entry, "Tier annotations"), its result recorded in UI-14's entry. UI-15 requires this check only, not the completion of UI-14, whose status and dependencies are unchanged; UI-14 still follows UI-15.
  3. If that verification confirms an issue, make a separate, focused correction before UI-15's material selector ships. The correction is not part of UI-15 and is not folded into it (section D, "Annotation-label contrast correction").
  4. Start UI-15 only after these prerequisites, in the slices below.

  Its place relative to UI-12 stays undecided. It stays before UI-14's final validation, and separate from UI-09, whose guide rendering it does not change. (Before this revision: after the combined phase 8, with its place relative to UI-11 and UI-12 not yet decided.)
- **Prerequisite: annotation-label contrast.** UI-15's reconciliation report calculated potentially low contrast for the tier annotation labels (theme colours `fg-subtle` and `accent-fg` over the paper colour) in cross-polarity combinations of material and theme. These figures are calculations, not browser measurements: the issue is not browser-confirmed and not fixed, and no colour change has been decided (`docs/DESIGN_SYSTEM.md` §5). Update (2026-11-21): UI-11 is completed (PR #32), and the brought-forward browser check, run on 2026-11-20, **confirmed** the issue, beyond the cross-polarity combinations (UI-14's entry, "Early check result"). The separate correction (section D) was approved on 2026-11-21 and is pending; UI-15 starts after it is merged. Update (2026-11-21, after PR #33): **met.** The correction was merged in PR #33 (commit `c8ebf67`, merge `eadc357`), outside UI-15.
- **Revised scope (approved 2026-11-18):**
  - **Material catalogue:** four coordinated presets, all opaque, with background-to-glyph contrast calculated from their colours (WCAG 2.x formula). Their colours are the approved values of 2026-11-01, unchanged; no other preset colours are added.

    | Preset | Background | Glyph | Contrast |
    |---|---|---|---|
    | Limestone (the default for users without saved colours) | `#FAF8F5` | `#14171D` | 16.93:1 |
    | Dark Stela | `#1D2026` | `#F2CA50` | 10.37:1 |
    | Obsidian Basalt | `#090B0E` | `#E8DFD1` | 14.92:1 |
    | Weathered Limestone | `#C7BC9F` | `#101319` | 9.85:1 |

    Classic Paper is dropped from the selectable catalogue. Choosing a preset sets both the background and the glyph colour. The selected preset is identified by an exact match of the current colour pair against the catalogue; no preset name is saved, and the existing `mayastack:backgroundColor` and `mayastack:glyphColor` keys stay the only saved source of the colours. Saved fully opaque pairs that match no preset, such as a saved pure-white and black pair, are shown as Custom, not silently replaced. Colours are saved only when the user changes them, so users who never changed them have no saved colours and receive Limestone.
  - **Opaque-only colour model:** the presets and custom background and glyph colours are all opaque. There is no alpha slider or opacity control, and translucent custom materials are not supported. Backward compatibility for translucent settings is explicitly not required, and no compatibility logic is added solely to preserve them: such settings are not preserved. A transparent-background PNG export is a separate proposal (section D), not part of this task.
  - **Persistence (approved design requirement, not implemented):** the existing `mayastack:backgroundColor` and `mayastack:glyphColor` keys and their JSON RGBA representation (`{"r":…,"g":…,"b":…,"a":…}`, as written and strictly validated by `serializeRgbaColor` and `parseRgbaColor` in `src/utils/colors.ts`) are kept. New opaque colours are saved with `a: 1`. The UI and the material model may use opaque RGB values internally, converting at the persistence boundary. No new RGB or hex storage format and no migration are introduced. Saved pairs in which both colours are fully opaque stay supported.
  - **Pair-level fallback (approved design requirement, not implemented):** the background and glyph colours are read as one coordinated material pair. A complete, valid, opaque saved pair is kept. If one colour is saved and the other is missing, or either saved colour is invalid or translucent (`a < 1`), the complete Limestone pair is used, never one saved colour mixed with one default colour. (Today each colour falls back to its own default independently.) The fallback is not silent: a non-blocking, user-visible notice explains that the saved material was unsupported and that Limestone has been selected. The notice's exact presentation is defined in S1/S2. Nothing saved at all is not an unsupported material: users without saved colours receive Limestone without a notice.
  - **Persistence recovery (confirmed 2026-11-21, plan-change log):** no saved pair: Limestone, silently. A complete, valid, opaque pair: preserved. A partial, invalid or translucent pair: the complete Limestone pair, with the non-blocking notice above, and both saved colour entries are cleared after initialization. As a result, the notice does not recur on later loads, provided the storage operations succeed. No persistent dismissal mechanism is added. This clearing is the one storage write not caused by a user's change to the colours.
  - **Material selector:** the four presets as compact rectangular tiles, each split diagonally from lower left to upper right: the upper-left triangle in the glyph colour, the lower-right triangle in the background colour. Drawn with CSS, without SVG artwork for the tiles. Each tile has a visible border. The selected state does not rely on colour alone: an accent ring and a check indicator. Focus uses the shared focus ring.
  - **Selector semantics:** the four presets are a native radio group. Custom is a separate button tile, not a radio: it opens the Custom Material dialog, and arrow-key navigation through the presets never triggers it. When the current pair matches no preset, no preset radio is checked and the Custom tile communicates that the current selection is Custom.
  - **Custom Material dialog:** a native `<dialog>`, opened modally; centred on desktop and a bottom sheet below `sm`. Closing it returns focus to the Custom tile. Escape behaves as Cancel; Cancel discards every draft change. The applied viewer does not change while the draft is edited: Apply is the only action that updates the selected background and glyph pair. It contains a labelled background colour picker and a labelled glyph colour picker, both opaque-only (react-colorful is kept; no new dependency and no custom picker; *revised on 2026-11-24, plan-change log: an app-owned accessible picker, not a react-colorful wrapper, built on native Hue, Saturation and Brightness range inputs with an optional pointer surface, without a new dependency; slice S4b, not implemented*); a labelled hex input for exact entry, where invalid input leaves the draft colour unchanged and shows a visible validation error, never silently coerced (implementation constraint below); a live preview of the draft; the visible contrast ratio with an accessible pass or fail explanation; and Apply and Cancel. *Revised on 2026-11-29 (plan-change log): the picker is implemented in S4b (below) as `MaterialColorEditor`, not yet mounted: the shared adjustment toggle, "Adjust to meet contrast", with its hint, before the background and glyph fields; each field has a pointer surface, with its marker and the valid-region overlay, hidden from assistive technology, then native Hue, Saturation and Brightness ranges and the strict hex input. The dialog's Reset (S5b) restores the material applied when the dialog opened, replacing the Reset to Limestone of 2026-11-24; the draft keeps that material as its baseline.* *Implemented in S5b CP1 to CP3 (2026-11-29, on UI-15's branch, awaiting the user's commit; "Implementation slices", below): the editor is mounted in the dialog; the settings panel's two colour pickers remain until S5b's CP4.* *Update (S5b CP4, 2026-11-30): the settings panel's two colour pickers are removed; the material is chosen with a preset or in the Custom Material dialog.* *Revised in S5b CP3c (2026-11-29; plan-change log): a click on the backdrop also closes the dialog, as Cancel, reversing CP1's "a backdrop click does nothing"; while a hint tooltip is open, Escape first closes only that tooltip. Added in CP3c: Random colours, hint tooltips for the adjustment switch and the Hue, Saturation and Brightness ranges, and a colour indicator in each hex input; the glyph colour comes before the background colour (the user's change after CP3b). Details under S5b, below.*
  - **Hex input implementation constraint:** react-colorful's `HexColorInput` sanitises its input (it strips invalid characters and reverts to the last valid colour), so it must not be assumed suitable. Whatever input the implementation uses must keep invalid draft text while the user edits; never silently strip or coerce invalid characters into a different valid colour; leave the actual draft colour unchanged until a complete, valid hex value is entered; and show a clear validation error for invalid input. The input component is chosen in S5, not now. *(S4b since the slices were redrawn on 2026-11-24.)* *Decided and implemented in S4b (2026-11-29; `ColorField`, with `parseHexColor` in `src/utils/materials.ts`): exactly six hexadecimal digits, with or without one leading `#`, in either case; the raw text is kept exactly, never trimmed, stripped or completed; only complete, valid text is proposed, as it is typed; invalid text shows its error, with `aria-invalid`, on Enter or blur, never on a keystroke. An accepted colour change from another source never overwrites the text while the input has focus; while it does not, the text, error and edited state follow the accepted colour. A replacement or reset of the draft resets the text and the field's own state, keeping focus where it is. On blur, unedited text is set to the accepted colour, without an error or an announcement.*
  - **Contrast rules:** custom materials need at least 3:1 between background and glyph colours; Apply does not proceed while the unrounded ratio is below 3:1. Presets target at least 7:1. There is no separate 4.5:1 advisory tier. Neither colour is ever adjusted automatically to make a pair pass. *Revised on 2026-11-24 (plan-change log): a colour is adjusted only while the user has turned on the dialog's adjustment toggle, one toggle for both pickers, off whenever the dialog opens and not saved. With it off, a proposed colour below 3:1 is rejected and the draft keeps its colour; with it on, the proposal is replaced by its hue-preserving, chroma-constrained nearest valid colour (S4a, below, and `docs/DESIGN_SYSTEM.md` §5). The other colour is never changed, and Apply still checks the whole pair on its unrounded ratio.* *Implemented in S4b (2026-11-29): the toggle is labelled "Adjust to meet contrast" and described by "Changes the colour you pick as little as possible, keeping its hue." (*revised in S5b CP3, 2026-11-29: "Makes a small colour adjustment to meet the 3:1 contrast minimum.", plan-change log*); at most one adjustment runs per animation frame, for the latest proposal only, and the adjusted colour is checked again before it is committed; a rejected, adjusted or failed outcome is announced once, when its own interaction ends; accepted range and surface colours are not announced, accepted hex colours are.* The ratio is shown truncated to two decimal places, never rounded up. A failing ratio is explained in visible text, not by colour alone. Changes of the pass or fail state are announced, without announcing every ratio update while a colour is dragged. These rules cover background-to-glyph contrast only and make no claim of whole-application WCAG conformance. The existing contrast utilities (`contrastRatio` and `relativeLuminance` in `src/utils/guideColors.ts`) are reused where appropriate; the exact implementation is decided in the slices. *Implemented in S5b CP2 (2026-11-29): the footer reads "Contrast X.XX:1 — Meets the 3:1 minimum." or "Contrast X.XX:1 — Below the 3:1 minimum. Change a colour to apply.", the ratio truncated (`formatContrastRatio`) and Apply judged on the unrounded ratio; only a change between meeting and not meeting 3:1 is announced.*
  - **Custom preview:** `MayanRenderer` gains optional background and glyph colour props, falling back to the context's values when they are absent. The dialog's preview uses the draft colours, is fixed at 100% scale inside a capped, scrollable area, does not receive the main viewer's `exportRef`, and has no grid. `MayanRenderer` therefore supports independently suppressing the grid for the preview, regardless of the main viewer's Show Grid setting. The preview never changes the main viewer's grid setting. No unique SVG grid-pattern IDs are introduced, and the existing exported SVG IDs and markup are unchanged. Confirmed on 2026-11-21 (plan-change log): the preview's grid is always suppressed, so the page never holds a duplicate SVG grid-pattern ID, and the export markup, IDs and mechanism are unchanged. *Revised and implemented in S5b CP3 (2026-11-29; plan-change log): the preview always shows a fixed sample numeral (Number mode, 19, 0 and 7, captioned "Sample numeral"), whatever the viewer shows, replacing the S5b preflight's preview of the current numeral; see S5b below.*
  - **Theme independence:** one shared material catalogue for the light and dark themes. Changing the application theme never replaces the selected material or changes its background colour, glyph colour or saved values. The stage and slab appearance in each theme is reviewed visually during implementation; theme-specific catalogues would need a separately reviewed requirement.
  - **Settings-panel header:** the panel begins with a proper header: the tune/settings icon and the title "Stela Material & Glyph Settings", following the icon-and-title header pattern that the viewer and base-20 cards currently have (`docs/DESIGN_SYSTEM.md` §9), not a title as an isolated heading inside the settings content, and not without the icon. *Extended on 2026-12-01: S7 also adds hint tooltips and lighter grouping (S7, below).*
  - **Retained from 2026-11-01:** the "Exported appearance" and "Viewer guides" groups; the three independent viewer-guide switches; the adaptive grid colour derived from the material background, its algorithm to be defined in implementation (on screen only since 2026-11-21: export boundary, below); a visible focus indicator on react-colorful's sliders in the shared `focus` token (*revised on 2026-11-24: react-colorful is being replaced by the app-owned accessible picker of slice S4b, whose controls get the visible `focus` indicator instead*; *implemented in S4b, 2026-11-29: its ranges use `focus-ring` and its hex input `focus-ring-inset`; the pointer surface and the valid-region overlay are hidden from assistive technology and not focusable*); the tier guides keep deriving their colours from the background; "Surprise me" deferred (distinct from the Custom Material dialog's Random colours, S5b CP3c: section D); no new dependencies; the existing `.mep-svg` rule, glyph geometry and export boundaries protected.
  - **Export boundary (decided 2026-11-21, plan-change log):** the applied material remains what the SVG and PNG exports show, as the background and glyph colour settings are today: export follows the colours applied to the viewer, so users with a supported saved pair keep the same exports. The Custom Material dialog's preview (its own `MayanRenderer`, without `exportRef`) and its unapplied draft never reach an export. The adaptive grid colour (S6) is on screen only: exports keep the grid's `#ddd` stroke. Theme, tier annotations and tier guides never affect an export. The export mechanism, geometry, markup and IDs are unchanged. The approved export changes stay: users without saved colours export Limestone instead of white, and unsupported saved pairs fall back to Limestone. Before S1, a golden test captures the serialized SVG export (grid off and on, both themes) as the baseline the slices are checked against. Update (2026-11-21): **the baseline is in place** on UI-15's branch, before any slice, and protects the existing export output. Four fixtures in `e2e/fixtures/export-golden/` hold the SVG export of `8000400019` at its original size (350 × 640), captured from the real browser export and reviewed: the white and black pair and the Limestone pair, each saved explicitly in the existing storage format, with the grid off and on. The `export golden baseline` group in `e2e/design-foundation.e2e.ts` compares exports with them byte for byte, without normalization: eight tests, each pair and grid setting in the light and the dark theme against one shared fixture, so that changes affecting both themes alike are caught; and two tests without saved colours (grid off and on), which check that the default export differs from the Limestone fixture only in its background and glyph colour values. The expected default, today white and black, is one constant (`EXPECTED_DEFAULT_OUTPUT`) that S2 changes to Limestone. The tests never write the fixtures: a deliberate change to the export replaces them by hand, after review. Verified: all ten tests pass. PNG output keeps its existing light/dark parity test only; there are no PNG fixtures.
  - **Not included:** the annotation-label contrast correction (above; merged separately in PR #33); a transparent-background export and an accessible colour suggestion (section D); "Surprise me" (section D); unique SVG grid-pattern IDs or any change to the exported SVG IDs and markup, which would need separate approval; theme-specific catalogues.
- **Implementation slices (approved order, 2026-11-18; redrawn on 2026-11-24):** status: UI-15's "Status", above. Redrawn on 2026-11-24, after read-only preflights reviewed by the user (plan-change log): the slices after S3 are redrawn, so that the dialog is not built around the old picker and then reworked. S4a: the contrast regions and the nearest-valid-colour adjustment, a pure utility. S4b: the app-owned accessible colour picker (not a react-colorful wrapper), opaque only, with native Hue, Saturation and Brightness ranges, a pointer surface hidden from assistive technology with the valid-region overlay, and the strict hex input (the original S5's picker work). S5a: `MayanRenderer`'s optional colour and grid props, and the shared numeral layout for the preview. S5b: the Custom Material dialog (draft, preview, contrast, Reset to Limestone (*revised on 2026-11-29: Reset to the material applied when the dialog opened, plan-change log*), the adjustment toggle, Apply, Cancel and Escape), the Custom tile becoming its button, and the settings panel's two colour pickers removed in the same change. S5c: the remaining old-picker code and the runtime translucent editing path removed, with the persistence tests migrated to `setMaterial` (kept separate from S5b, as settled by CP4's "Kept for S5c"; S5c, below). S6 and S7 are unchanged (S7's scope extended on 2026-12-01, below). The default workflow: one feature branch for UI-15 and one pull request for the whole task (section A's default of one branch and pull request per task), with each slice, S1 to S7, its own commit and review checkpoint. Whether any slice ships in a separate pull request is decided when implementation begins. The user handles staging, committing, pushing and pull requests. This documentation reconciliation is not part of that branch: it stays its own docs-only branch and pull request. *(This sentence refers to the reconciliation of 2026-11-18, merged in PR #31. The reconciliation after PR #33, on 2026-11-21, is on UI-15's branch, as its first change: plan-change log.)* The branch's first commit, `da5f9c5`, was merged into `main` in PR #34 (merge `c9a0ac2`, 2026-11-21). UI-15's implementation then continued on the same branch, from `01c9681`, instead of on a new branch from the updated `main` (section A): accepted by the user on 2026-12-01 as a one-off deviation, with section A's rule unchanged (plan-change log). UI-15's final pull request will be the branch's second.
  - **S1:** the material model and contrast utilities, with the persistence boundary and the pair-level fallback above. Update (2026-11-21): **implemented** on UI-15's branch, as its own checkpoint, awaiting review. Verified on 2026-11-21: `tsc -b` clean; lint without errors (4 existing warnings in `src/hooks/useElementOnScreen.ts`); all 978 unit tests pass; the build succeeds (with the existing chunk-size warning); the export golden baseline's 10 tests pass, with its fixtures unchanged. The full Playwright suite: 251 passed, 6 failed, all outside S1 and failing already before it: they expect the settings panel's earlier viewer-guides hint text ("Shown on screen only, not included in exports.", matched exactly) and two viewer-guide switches, while the panel has had a longer hint and three switches since UI-10 (`0866c7f`). Neither the panel nor those tests are changed by S1; they remain to be reconciled separately. After the review corrections (2026-11-21), verified with a focused run: the material and context unit tests (166) pass; `tsc -b` is clean; lint has no errors (the same 4 warnings); and 31 S1-related browser tests pass with one worker, among them the export golden baseline's 10 and the colour persistence, guide, viewer-paper, translucent export and annotation-paper tests. The full suites were not run again for the correction. Update (2026-11-21): committed by the user as `b1f0162`.
    - **Material model** (`src/utils/materials.ts`, new and pure): the four presets in the approved order, deeply frozen, shared by both themes; exact six-channel matching (`findMaterialPreset`, `classifyMaterial`), so any other valid pair, including white and black, is Custom; `assertMaterial` rejects a missing, fractional, non-finite or out-of-range channel with a `RangeError`, without clamping or rounding. Revised after review (2026-11-21): a material's colours are validated strictly, with own fields `r`, `g` and `b` only, and an alpha `a` allowed only when exactly 1, so a translucent colour, or one with any other field, is rejected rather than stored as opaque (`toStoredColor`), read as opaque (`toOpaqueColor`), matched to a preset (`findMaterialPreset` returns null), classified (`classifyMaterial`) or measured (`materialContrast`); the presets' own `id` and `name` stay allowed beside the colours. The runtime colour setters are unchanged.
    - **Persistence:** the existing keys and JSON RGBA format, unchanged; materials are saved with `a: 1` (`toStoredColor`, `serializeMaterial`). `readSavedMaterial` reads both keys as one pair: `none` (both read, neither saved), `saved` (both valid and opaque), `unsupported` (both read, but incomplete, invalid or translucent) and `unavailable` (a read threw: the pair is not judged, whatever the other key holds). `none` and `unavailable` keep today's white and black, silently: no notice and no removal, so a storage failure is never mistaken for a missing key. `unsupported` applies the whole Limestone pair, never one saved colour beside a default.
    - **Recovery and notice:** for `unsupported`, `unsupportedMaterialNotice` is set for the visit (`dismissUnsupportedMaterialNotice` hides it and writes nothing; nothing is persisted), and the rejected entries are removed once, after the first render, without writing anything in their place. Recovery is best-effort: it stops once the colours have been changed in the visit, and removes a key only if it still holds the rejected text. Storage has no atomic compare-and-remove, so a write by another tab between that check and the removal is not ruled out. A failed removal is quiet; the pair is then rejected again on the next load. The notice is not rendered yet (S2).
    - **Pair persistence:** both colours are one state, and every change (`setBackgroundColor`, `setGlyphColor`, and the new `setMaterial`) builds the complete next pair from a ref updated at the moment of the call, so several changes in one event all apply. The waiting save is one complete pair, read when it is saved (after 300 ms, on `pagehide`, when the page is hidden and on unmount), and both keys are written from it. Revised after review (2026-11-21), as the first version could leave an old colour beside a new one when one write failed over a saved pair: the glyph key is the pair's commit marker. A save removes it first, then writes the background, then the glyph, each step only if the one before worked: if the removal fails, nothing is written and the old pair stays whole; if the background write fails, no glyph is saved, so the next load finds no pair or an incomplete one; if the glyph write fails, the new background is left alone. An incomplete pair is rejected and recovered as above, so a failed save never leaves a complete pair of one old and one new colour. Each storage operation is assumed to change nothing when it fails; the steps are not atomic across tabs, so another tab writing the same keys between them is not ruled out. A failed save is not retried or reported, as for every setting, and the colours still apply for the visit. The existing setters keep their signatures and still accept translucent colours.
    - **Contrast:** `PRESET_MIN_CONTRAST` (7) and `CUSTOM_MIN_CONTRAST` (3); `materialContrast` (the unrounded WCAG 2.x ratio, reusing `contrastRatio` from `src/utils/guideColors.ts`) and `meetsContrast` decide on the unrounded ratio; `formatContrastRatio` truncates to two decimals and never shows more than the ratio. The UI's truncated values (16.93, 10.36, 14.92 and 9.84) differ from the conventionally rounded figures in the catalogue table above, which stay as they are.
    - **Interim limitation, until S4/S5 make the pickers opaque-only:** the colour pickers' alpha still applies and exports for the visit, and is saved, but a translucent saved pair is rejected on the next load (Limestone, with the notice). Changing one colour saves the complete pair. A successful save never leaves an incomplete pair; a failed save may leave an incomplete pair, which is recovered on the next load. *(Note, 2026-11-24: "S4/S5" names the slices as planned when this was written. Since the slices were redrawn, the settings panel's pickers are removed in S5b and the runtime translucent editing path in S5c.)*
    - **Tests:** `src/utils/materials.test.ts` (new); `src/context/DisplaySettingsContext.test.tsx` (pair reads in and out of Strict Mode, recovery and its guards, read failures, `setMaterial`, changes in one event, saves between changes, and, revised after review, a save failing at each of its three steps over a saved pair, and on empty storage). Changed where the approved pair semantics require it, keeping each test's purpose: `src/views/HomeView.test.tsx` and `e2e/numeral-viewport.e2e.ts` now save complete, opaque pairs. Saved-state translucency is tested only as rejected; translucency at run time (guides over a transparent paper, a glyph at alpha 0.5 over the cards, the translucent paper's single paint and its export) is set with the picker or the setters and asserted exactly, so that coverage is kept. Two pre-existing test weaknesses were fixed on the way: the tier guides' "glyph colour plays no part" step reloaded into the same saved glyph colour (`openWith` saves again on every load), and two HomeView groups cleared storage before unmounting, which then saved a waiting colour into the next test. The viewer paper's single-paint tests, at 150% and 200% display scaling, are marked slow: their pixel sampling, with the picker step added, came close to the 30 s default under parallel load. The export golden baseline and its fixtures are unchanged.
  - **S2:** the Limestone default for users without saved colours, and the fallback notice. Update (2026-11-21): **implemented** on UI-15's branch, as its own checkpoint, awaiting review (S2's preflight approved on 2026-11-21; the preflight request had described S2 as the selector and the notice, and the user confirmed this roadmap's S2, keeping the selector in S3). Update (2026-11-22): reviewed and committed by the user as `b92e9f6`.
    - **Default:** Limestone replaces white and black wherever no saved pair is used: with nothing saved (`none`) and, decided in S2's preflight, when the saved colours cannot be read (`unavailable`, e.g. blocked storage), so the application has one default material. Both stay silent: no notice and no write. `defaultColors` is removed from `DisplaySettingsContext`; recovery, saving and the setters are unchanged. Users without saved colours now export Limestone, the approved export change; the export golden baseline's `EXPECTED_DEFAULT_OUTPUT` is now `LIMESTONE_OUTPUT`, and its fixtures are unchanged.
    - **Notice presentation:** in the settings panel, before "Exported appearance", while `unsupportedMaterialNotice` is set: "Your saved colours couldn’t be used, so the Limestone material has been restored." The text is a `role="status"` paragraph (polite; present from the first render, so a screen reader may not announce it on load, and it is never re-mounted, so it is not repeated), in a neutral box (`bg-well`, `border-line-strong`), not `danger`, beside a native Dismiss button ("Dismiss notice", the `Close` icon, the shared focus ring). Dismissing calls S1's `dismissUnsupportedMaterialNotice`. Only if the Dismiss button had focus (keyboard, or a click in a browser that focuses the button) does focus move first to the settings `fieldset`, so it is not lost; otherwise (e.g. a click in Safari) focus stays where it is. The `fieldset` keeps `tabIndex={-1}`, focusable by script but not a Tab stop, and has the shared focus ring, shown when it receives keyboard focus. The panel's structure is otherwise unchanged (its header is S7). Known trade-off, accepted in the preflight: below `lg` the panel is the last card, so on a phone the notice may first be out of view; the viewer's changed colours are visible at once.
    - **Tests:** `src/components/DisplaySettings.test.tsx` (new: the notice absent without saved colours and for a valid pair, shown as a status for a translucent, invalid or incomplete pair, dismissed with nothing written, focus moving to the panel only when the button had it (not from another control, nor from the page), the panel staying `tabIndex={-1}`, absent on the next load once the pair is removed, and shown again when the removal failed); `src/context/DisplaySettingsContext.test.tsx` (the default is Limestone, and a new test: Limestone on every load without saved colours, nothing saved). Changed where the new default requires it, each keeping its purpose: `src/views/HomeView.test.tsx` (default-paper expectations now Limestone; the white-paper inks test saves a white paper explicitly) and `e2e/numeral-viewport.e2e.ts` (the default paper, the picker's saved glyph and the recovery test now Limestone; the recovery test also checks the notice, its dismissal, focus and its absence on the next load; a new 320 px test checks that the notice and its button fit the panel, and that after dismissal with Enter the panel has focus with a visible outline and Tab moves on to "Background color:"; one case renamed "white in the dark theme", as it saves white explicitly).
    - **Verified (2026-11-21), focused runs only:** the material, context, DisplaySettings, HomeView, MayanExportPanel and exportUtils unit tests (291) pass; `tsc -b` is clean; ESLint reports no problems in the changed files; the export golden baseline's 10 tests and the browser-storage group pass, with the fixtures unchanged. The four browser files that cover the viewer, settings and theme (`numeral-viewport`, `design-foundation`, `workspace-layout`, `theme`): 251 passed, 7 failed. Six are the pre-existing failures recorded under S1 (the earlier viewer-guides hint text, matched exactly, and two switches instead of three), confirmed by their errors. The seventh, the paper-seam test at a device scale factor of 1, passed when rerun alone, at both scale factors, and is taken to be load-related. The full unit and browser suites were not run. Vitest must be run from PowerShell here: under Git Bash every test file fails to load (`Cannot read properties of undefined (reading 'config')`), an environment issue unrelated to S2.
  - **S3:** the material selector: the preset radio group, the Custom button tile and the selected state. Update (2026-11-22): **implemented** on UI-15's branch, as its own checkpoint, awaiting review (S3's read-only investigation reviewed and approved on 2026-11-22). Update (2026-11-23): reviewed, with the preset colour tooltips below, and committed by the user as `12dd511`.
    - **Selector** (`src/components/MaterialSelector.tsx`, new): a `fieldset` with the visible legend "Material", first in "Exported appearance", before the colour pickers; the S2 notice stays where it was. The four presets, in the approved order, are native radios (one `name`, visually hidden), each inside its tile's `label` with the CSS diagonal swatch (`linear-gradient(to bottom right, glyph 50%, background 50%)`, `border-line-strong`) and the visible name, which is the radio's accessible name. The checked preset is derived only from `findMaterialPreset({ background: backgroundColor, glyph: glyphColor })`: no new state, no saved preset name. `classifyMaterial` is not used, as it throws for the translucent colours the pickers can still set; those match no preset and are Custom. Choosing a preset calls `setMaterial(preset)`, so it is applied and saved through S1's unchanged pair persistence.
    - **Selected and focus states:** the selected tile has the theme selector's accent treatment (`bg-accent-subtle`, an inset `accent-fg` ring) and a check (`src/components/icons/Check.tsx`, new, a gold badge with an `accent-fg` border), so selection does not rely on colour alone. Keyboard focus is the shared focus outline on the tile (`has-focus-visible:`, as in the render-mode selector), separate from the ring. In forced-colours mode, where rings are removed, the selected tile's border takes the system `Highlight` colour and the check stays; the swatches keep the materials' own colours (`forced-color-adjust: none`). Verified in Chromium with forced colours emulated.
    - **Custom tile, interim until S4 (decided in S3's investigation, 2026-11-22):** a status tile only, not a radio or a button, not focusable and without a click action: a neutral swatch (dashed `border-line-strong` on `well`) and "Custom". When the pair matches no preset, no radio is checked and the Custom tile has the selected treatment and check, with the visually hidden text " (current material)". Tab and the arrow keys never stop on it. Until S4 turns it into the button that opens the Custom Material dialog, the colour pickers remain the way to choose custom colours; no other custom workflow is added. *(Note, 2026-11-24: "S4" is the slice as planned in S3. Since the slices were redrawn, the dialog and the Custom tile's button are slice S5b.)*
    - **Preset colour tooltips (refinement after S3's review, 2026-11-23, approved after a read-only investigation):** each preset tile has a tooltip with its exact colours on two labelled lines, "Glyphs: #RRGGBB" then "Background: #RRGGBB" (the order of the tile's swatch, glyph colour upper left; each line after a decorative 10 px square swatch of its colour, refinements of 2026-11-23), formatted by `formatHexColor` (new in `src/utils/materials.ts`: uppercase six-digit hex, each channel zero-padded, rejecting rather than clamping an invalid channel) from the preset catalogue, never from separately written values. One shared `react-tooltip` instance, in the existing inverse tooltip style, placed above where it fits; it opens on hover and on keyboard focus of the tile's radio (`:focus-visible`, so focus from a click or tap leaves it to the pointer), closes with Escape, and is not clickable, so selection, arrow-key navigation and the focus outline are unchanged. It is driven through react-tooltip's imperative API from the tiles' own hover and focus events, not the library's delegated listeners, which ignore a hover or focus change within 50 ms of the previous one: found in the browser tests, where Tab straight after another focus change left it closed, and fast arrow keys could leave the previous preset's colours beside the focused one. Each radio is also described (`aria-describedby`) by the same text, in visually hidden elements outside the labels, so the description is always present and the radio's accessible name stays the preset's name. The colour lines are one component (`MaterialColours`), which S4 can reuse for an applied custom pair (S5b since the slices were redrawn on 2026-11-24). The Custom tile is unchanged: no tooltip, no description, status only.
      - **Tests and verification (2026-11-23), focused runs only:** `src/utils/materials.test.ts` (`formatHexColor` for the four presets' colours, zero-padding, rejection of invalid channels); `src/components/MaterialSelector.test.tsx` (each radio's full accessible name and its persistent description, Glyphs first, present while the tooltip is closed and outside the label; the tooltip on focus and on hover with the matching preset's colours, Glyphs line first, following focus, closed by Escape with focus and selection kept; each line's decorative swatch, first in the line, in that colour exactly, hidden from assistive technology; the latest focus or hover after rapid changes; clicking a tile still selecting; Custom without a tooltip trigger or description). The S3 browser group gains 4 tests: hover and inverse colours in both themes, the Glyphs line above the Background line, the swatches' colours, 10 px size, 2 px corners, outline, gap and alignment, placement above the tile, click-through selection and closing when the pointer leaves; keyboard focus straight after another focus change, arrow keys pressed in quick succession, Escape and Tab, with the radios' descriptions; every preset's tooltip inside the screen at 320 px. After the final changes (swatches, Glyphs first): the MaterialSelector, materials and DisplaySettings unit tests (107) pass; `tsc -b` is clean; ESLint reports no problems in the changed files; the 11 browser tests matching "material" pass with one worker (run from PowerShell; they also passed twice in a row before the swatches were added). Touch behaviour was not verified on real devices. The export golden baseline was not run again; export, the renderer, persistence and recovery are unchanged.
    - **Layout:** a wrapping grid of tiles (`repeat(auto-fill, minmax(4.25rem, 1fr))`): the five tiles on one row at desktop widths, wrapping to two rows at 320 px, without overflow. Reviewed in screenshots in both themes at 1280 and 320 px.
    - **Tests:** `src/components/MaterialSelector.test.tsx` (new: the four radios in order, in "Exported appearance" before the pickers; Custom neither a radio nor a button, without `tabindex`; Limestone with nothing saved; each preset for its saved pair, with one check; Custom for a saved white and black pair and for a pair one channel from a preset; a preset choice applying and saving both colours in the existing format with `a:1`; Custom after a picker-style change, and back to a preset; translucent runtime colours Custom without throwing; theme changes keeping the selection and writing no colour; Limestone selected beside the recovery notice). Changed where S3 requires it: `src/components/DisplaySettings.test.tsx` (the panel's first control is now the Limestone radio) and `e2e/numeral-viewport.e2e.ts` (after dismissing the notice at 320 px, Tab reaches the checked Limestone radio, not "Background color:"). New browser group "material selector (UI-15 S3)" in `e2e/numeral-viewport.e2e.ts`: arrow-key navigation, wrapping and selection, the focus outline, Tab passing over Custom to the pickers; a preset saved and kept after a reload; Custom after a picker change; theme independence of the selection, colours, saved values and swatches; the five tiles inside the panel at 320 px; and the selection in forced-colours mode.
    - **Verified (2026-11-22), focused runs only:** the MaterialSelector, DisplaySettings, context, HomeView and materials unit tests (283) pass; `tsc -b` is clean; ESLint reports no problems in the changed source and test files; the S3 browser group's 6 tests and the updated 320 px notice test pass with one worker (the browser tests' web server builds the app first). The export golden baseline was not run again; its fixtures, the export, the renderer, persistence and the pickers are unchanged.
  - **Part B, the viewer frame around the annotation gutters (2026-11-23):** a screen-only visual correction on UI-15's branch, separate from S3 and from the slices after it. **Implemented**, uncommitted, awaiting review. Update (2026-11-24): committed by the user as `567e6bd`. While tier annotations are shown, the opaque gutters lay over the paper's sides, so the paper's `ring-1 ring-line` and `shadow-sm` framed only its top and bottom.
    - **Frame ownership:** while the gutters are shown (the same 31rem container query that shows them) and no zoom animates, the numeral group (`data-numeral-group`) carries the ring and `shadow-sm` around both gutters and the paper (`@min-[31rem]:not-in-data-[zooming]:…`, only while there are annotations). The candidate classes from the investigation (`@min-[31rem]:…` with separate `in-data-[zooming]:shadow-none`/`ring-0` overrides) were checked against the installed Tailwind (4.3.3) and not used: the overrides are emitted before the container query's rules with the same specificity, so they would not have hidden the frame. While a zoom animates, the group, which is not animated and takes its final size at once, shows no frame, and the paper shows its own, drawn moving with it, as before. Below 31rem, and with annotations off, the paper's frame is unchanged. The paper's classes are unchanged.
    - **Bleed rule** (`src/index.css`): at rest, under the 31rem query, the paper's box-shadow is now the side bleed alone, without Tailwind's ring and shadow, so the top and bottom edges are not doubled; while the stage carries `data-zooming`, a second rule keeps the bleed followed by the ring and shadow, as before.
    - **Known limitation:** where the layout overflows sideways, the group spans the stage content, whose `overflow-clip` hides the frame's sides; the stage's own border is the edge there, as the gutters sit flush with it.
    - **Tests:** `src/components/NumeralViewport.test.tsx`: a new group (start slot only, end slot only, both, none and unusable slots; the group's frame classes only with gutters; the paper's classes kept; the frame only under the gutters' query and the zooming condition, with no unconditional or override classes; following the gutters appearing and going) and a test that the group is inside the marked stage only while a zoom animates. Changed deliberately: the test listing the elements with a zooming class now includes the group. `e2e/numeral-viewport.e2e.ts`: a new group, "numeral group frame around the annotation gutters (UI-15, Part B)": computed group and paper shadows and the group's box (both gutters and the paper) at 100% in Number and Date modes (Date's end gutter empty), the frame drawn continuously along all four edges on rendered pixels, with an in-page control showing the sides beside the gutters unframed without it; 200%, overflowing, with the top edge drawn across the visible stage; the zooming state paused part-way at three steps (group frame hidden, paper frame shown) and restored once settled; below 31rem and without annotations, the paper's frame only; unchanged boxes and scroll geometry with and without the frame. Changed deliberately: the side-bleed test now expects the bleed alone at rest.
    - **Verified (2026-11-23), focused runs only:** `NumeralViewport.test.tsx` (135 tests) passes; 12 browser tests pass with one worker: the new group's 5, the 3 of "paper side bleed under the annotation gutters (UI-13)" (the seam tests at device scale factors 1 and 1.5 included) and the 4 of "annotation gutter geometry (UI-13)" (PowerShell); the export golden baseline's 10 tests pass with its fixtures unchanged; `tsc -b` is clean; ESLint reports no problems in the changed files. The full unit and browser suites were not run.
  - **S4a (redrawn sequence, 2026-11-24):** the contrast regions and the **hue-preserving, chroma-constrained nearest-valid-colour adjustment**, a pure utility, not yet used by any control. **Implemented** on UI-15's branch, uncommitted, awaiting review. Its definition and guarantees went through three read-only design reviews (plan-change log). Update (2026-11-29): committed by the user as `1fdd984` (verified in the branch history); it is now used by the S4b picker's draft (`useMaterialDraft`, below), which is not yet mounted.
    - **Definition** (`nearestValidColor(proposal, reference)` in `src/utils/contrastRegions.ts`): for a proposed opaque integer colour P below 3:1 against the reference R, the integer sRGB colour Q with the smallest OKLab distance (ΔE_OK, squared, as the module evaluates it in floating point) to P, among the colours that meet the production 3:1 check against R and are admissible: within 0.003 of P's hue ray in OKLab a–b, with chroma at most 0.003 above P's (below a chroma of 0.003 only the chroma limit applies). Ties go to the lowest packed RGB value. A proposal that already meets 3:1 is returned unchanged. The reference is never changed. It is **not the globally nearest valid colour**: that alternative was implementable, but in measurement it tinted most adjusted greys (OKLCH chroma up to 0.064) and shifted hues by up to about 29°, while the constrained result is at most about 0.009 ΔE_OK farther.
    - **Guarantees:** on every conforming JavaScript engine, Q meets the production contrast check, is admissible, and is P itself when P is valid; invalid input (a channel that is not a whole number from 0 to 255, an alpha other than exactly 1, any other field) throws a `RangeError`, never clamped or coerced. Admissibility is evaluated with the module's own floating-point OKLab calculation (its `Math.cbrt` included) on the executing engine, not as an engine-independent guarantee about exact OKLab values. A valid admissible colour exists for every reference (black or white); should none be found, which would need `Math.cbrt` to err by more than about 6·10⁻⁴ near 1, the function throws a plain `Error` (not a `RangeError`) rather than return a colour that fails. **Minimality is conditional** on `Math.cbrt` being accurate to within 2047 ulp, which ECMAScript does not guarantee. The engines' sources state correct rounding (llvm-libc, used by current V8) or an error under 0.667 ulp (fdlibm, SpiderMonkey); JavaScriptCore uses the platform C library and states no bound. If the assumption failed, Q would still be valid and admissible, but might not be the nearest such colour.
    - **Algorithm:** branch-and-bound over the integer RGB cube.
      - The proposal, a warm start over the 256 greys, the leaves and the bounds use the same floating-point expressions in the same order, with + − × / only (no exponentiation or `Math.hypot`; one `Math.sqrt` per call sets the admissible set's constants). The cube-root interval is widened by 2⁻⁴⁰ each side, which covers any implementation within 2047 ulp, monotone or not.
      - Pruning and stopping are strict (`lowerBound > best`, no slack), so ties are kept.
      - A box whose darkest and lightest corners both fail the production `contrastRatio` is discarded. This is guarded by a check, when the module loads, that the production `linear` (now exported from `src/utils/guideColors.ts`, unchanged) is strictly increasing; if it ever were not, this pruning would be disabled, which makes a search take millions of boxes (seconds). That fallback is partial: the boxes' OKLab bounds, and so the distance and chroma pruning, rely on the same monotonicity. Every candidate would still pass the production contrast check and the admissibility test, but disabling the feasibility pruning alone would not establish that the result is the nearest such colour.
      - An optional chroma pruning uses the leaf test's own squared arithmetic.
      - `validLuminanceRegions(reference)` gives the dark and light luminance regions, for display.
    - **Tests** (`src/utils/contrastRegions.test.ts`, 45; 39 before the audit remediation of 2026-11-25):
      - OKLab against Ottosson's published values; black exactly (0, 0, 0) and every grey within the tolerance.
      - The premises: `linear` strictly increasing, and black or white valid against each of the 256 greys and each preset's two colours (the tested references; that this holds for every reference is a mathematical argument, not something the test covers).
      - The admissible set's geometry, tested directly on `admits` with proposals given in OKLab, not through the oracle: the opposite hue rejected; a sideways offset of 0.0029 accepted and 0.0031 rejected; a colour behind the origin accepted only within a chroma of 0.003; the chroma cap; and a proposal below a chroma of 0.003 keeping only the chroma cap.
      - The regions.
      - **Exact equality with an independent exhaustive oracle** (all 2²⁴ colours, with no heap, bounds, warm start or pruning) in 12 fixed cases: dark-only, light-only and two-region references, achromatic, gamut-corner and boundary proposals, and the chosen side never beaten by the other.
      - A seeded corpus of 300 pairs: valid proposals unchanged, as copies, without searching; the other 153 adjusted to valid, admissible, deterministic colours that no valid admissible colour within two steps per channel beats.
      - Achromatic proposals kept within a chroma of 0.006.
      - The same results without the chroma pruning, on a 40-pair corpus (the first 40 pairs of the seeded corpus; only its invalid proposals are compared, as valid ones are returned without a search), and without the feasibility pruning (one pair, more than 100 times the work).
      - Boundary, frozen-input and input-rejection cases.
      - Lower bounds never above any colour of 1,500 random boxes, with zero slack; a single colour's bound exactly equal to its distance when the cube root is not widened (a test-only option).
      - Strict pruning and the tie order.
      - Feasibility pruning safe on 2,100 random boxes.
      - Ties kept end to end with a coarse, exactly monotone cube root: the lowest packed RGB of many equal minimisers, as the oracle finds.
      - With a deliberately non-monotone cube root within about 2000 ulp, bounds still sound and the oracle's colour still found (2 cases).
      - With one about 2·10⁶ ulp off, only the unconditional guarantees are asserted (valid, admissible, unchanged when valid, terminating), not minimality.
      - The no-result path: with the cube root `Math.cbrt(x) * 2 ** 20` (finite and strictly monotone) and black as both proposal and reference, the search throws the plain `Error`, not a `RangeError`. An exhaustive check of all 2²⁴ integer sRGB colours under Node 22 / V8 found that every colour meeting 3:1 against black then has a chroma above the 0.003 limit, so no candidate is accepted; this is evidence from that engine, not an engine-independent proof.
      - A deterministic work ceiling: at most 25,000 boxes for any corpus adjustment and 700,000 in all. The measured values are 17,133 and 486,973 under Node 22 (V8 12.4), where the adjustments timed took about 1–55 ms each. *Update (2026-11-29): that range describes the test corpus, not interaction. Timed during S4b's preflight (2026-11-28, Node 22.17 / V8, read-only, after warm-up), 3,840 invalid proposals took p50 11.6 ms, p90 34.0 ms, p99 85.3 ms and at most 442.1 ms (50–70 ms when repeated); 1,253 calls took longer than 16.7 ms. Reproducible worst cases, timed five times each: `#0B58F9` on `#E93AB9` 164–266 ms, `#FBC722` on `#549625` 150–242 ms, `#0066CC` on `#777777` 132–173 ms, `#0044CC` on `#777777` 93–142 ms, `#16F166` on `#C17590` 99–125 ms. One adjustment per frame limits how many run, not how long one blocks the main thread: S5b judges this by real interaction (S4b, below).*
    - **What the tests do not establish:** the injected cube roots exercise the widening only for the patterns tried (the proof covers all within 2047 ulp), and the unit tests run on Node's V8 only, not in Firefox or Safari.
    - **Verified (2026-11-24), focused runs only:** `src/utils/contrastRegions.test.ts` (39 tests) passes (run from PowerShell); `tsc -b` is clean; ESLint reports no problems in the three changed source files. No other test, build or browser test was run.
    - **Audit remediation (2026-11-25), after an independent read-only audit of S4a:** documentation only in the module, apart from six new tests (the `admits` geometry and the no-result path, above); the algorithm and its production behaviour are unchanged. The monotonicity fallback, the hue guarantee's floating-point basis and the no-result `Error` are now stated as above; `createColorAdjuster`, its options and `writeOklab` are marked `@internal` (test-only). *Verified (2026-11-25), focused runs only:* `src/utils/contrastRegions.test.ts` (45 tests) passes (PowerShell); `tsc -b` is clean; ESLint reports no problems in the two changed TypeScript files.
  - **S4b (2026-11-28 to 2026-11-29):** the app-owned accessible colour picker. **Implemented** on UI-15's branch in six reviewed checkpoints, plus the D-A fix, uncommitted, awaiting the user's commit. It is **not mounted** in the application: the dialog, its preview, Apply, Cancel and the Reset button are S5b; the settings panel's react-colorful pickers stay until S5b removes them, and react-colorful stays installed until S5c's cleanup. *Update (2026-11-29, retrospective): committed by the user as `63abe18`, with its documentation as `498d7af` (verified in the branch history); it is still not mounted.*
    - **Files:** `src/utils/hsv.ts`; `parseHexColor` in `src/utils/materials.ts`; `src/hooks/useMaterialDraft.ts`; `src/components/inputs/ColorField.tsx` and `ColorField.css`; `src/components/inputs/ValidRegionOverlay.tsx`; `src/components/MaterialColorEditor.tsx`; an optional `describedBy` prop on `ToggleSwitch` (additive, rendered as `aria-describedby`); each with its tests.
    - **HSV** (`hsv.ts`): `rgbToHsv` takes whole channels from 0 to 255 and an alpha only of exactly 1; `hsvToRgb` takes fractional values (a hue of 360 is the same as 0) and returns integer RGB. Invalid input throws a `RangeError`, never clamped.
    - **The draft** (`useMaterialDraft`): the baseline is a frozen copy of the material given when it mounts, later changes ignored. A proposal that meets 3:1 (unrounded) against the other colour is accepted at once. Below it, with adjustment off, it is rejected at once; with adjustment on, it waits for the next animation frame, where `nearestValidColor` replaces it and the result is checked again before it is committed (otherwise `failed`, the colour unchanged). Only the latest proposal waits: a newer proposal from either colour, a withdrawal (`withdraw(id)`, which the hex input uses for its own waiting proposal) or a replacement supersedes it, and a superseded proposal never commits or enters the status. Each frame is owned by a token, so a cancelled or late callback changes nothing. The status keeps the newest outcome per colour. `replaceDraft` and `resetToBaseline` replace both colours in one update and clear the status. An exception thrown by a settlement callback is reported with `globalThis.reportError` where available, or else rethrown asynchronously, and does not interrupt the operation. On unmount a waiting proposal is discarded without a callback, and every operation then throws. The adjustment setting is off at mount and never saved.
    - **The editor** (`MaterialColorEditor`): the shared switch "Adjust to meet contrast", described by "Changes the colour you pick as little as possible, keeping its hue." (*revised in S5b CP3, 2026-11-29: "Makes a small colour adjustment to meet the 3:1 contrast minimum.", plan-change log*), before the background and glyph fields, which share one draft. The fields are not keyed: on a replacement or reset each resets in place (its memory, text, error, status line and pending announcements), so focus is kept (revising the plan's remount by key; plan-change log). *Changed after S5b CP3b (2026-11-29), by the user: the glyph field comes first, then the background field, each keeping its own unresolved-input report. Changed in CP3c: the switch's description is shown in a hint tooltip and kept as its visually hidden description (S5b, below).*
    - **A field** (`ColorField`): it shows only accepted colours, never a rejected or waiting proposal. Its memory keeps the hue at greys and the hue and saturation at black; the ranges show whole values, with value text. The hex input follows the rules under "Hex input implementation constraint", above. Announcements go to one visually hidden live region per field, written only when an interaction ends, once per proposal, and an interaction's end applies only to a proposal from its own source (range, hex or surface), so the blur caused by pressing the surface cannot end the surface's interaction early.
    - **The pointer surface:** saturation from left to right and brightness from bottom to top; full width and 8rem tall; hidden from assistive technology, not focusable, and without a role. A press with the main button captures the pointer and proposes at once; the drag proposes, unrounded and clamped to the edges, on each move that changes the position; one pointer at a time. It ends once, on `pointerup`, `pointercancel` or `lostpointercapture`; if capture fails, the press proposes once and ends. A drag proposes in its own hue, the memory's when it starts: an adjustment of its own proposal never changes it; an accepted range or hex change, or a replacement, rebases it. While it is active the surface and the ranges show that hue (with the accepted colour's saturation and brightness); when it ends they show the memory's again. No extra throttling: the draft's one adjustment per frame applies.
    - **The marker:** the accepted colour's place, filled with that colour, never a proposal: 16 px, a 2 px ring in `fg` and a 2 px ring in `surface-raised` (forced colours: `CanvasText` and `Canvas`).
    - **The valid-region overlay** (`ValidRegionOverlay`): `invalidRegionGrid(hue, reference, cols, rows)` in `hsv.ts` judges each cell's centre with the draft's own check (`meetsContrast(contrastRatio(…), CUSTOM_MIN_CONTRAST)`), row-major from the top-left, rejecting invalid input with a `RangeError` and grids above `MAX_GRID_CELLS` (2²⁰ cells). The overlay is a 64 × 64 grid in the hue the surface shows, against the other colour as accepted, recomputed only when either changes. It is a canvas hidden from assistive technology, with `pointer-events: none`, beneath the marker, carrying `data-hue` and `data-reference`. The invalid cells, merged into row runs with whole device-pixel edges, get a wash of the theme's `--color-surface-raised` (alpha 0.4) and a clipped diagonal hatch of `--color-fg` (1 CSS px every 6, alpha 0.45); without either token nothing is drawn. Its size comes from a `ResizeObserver`, the device-pixel ratio from a `(resolution: Ndppx)` media query, and the tokens are read again when the root element's theme class changes (a `MutationObserver`). It is not rendered in forced colours.
    - **Screen only:** the editor, the surface, the marker and the overlay are interface only. They never reach an export, and the export boundary above is unchanged.
    - **Verified, focused runs only (2026-11-28 to 2026-11-29):** at each checkpoint, its tests, `tsc -b` and ESLint on its changed files. Last runs: 201 tests in `hsv`, `ValidRegionOverlay`, `ColorField` and `MaterialColorEditor` (Checkpoint 6); `ToggleSwitch` and `DisplaySettings` last ran with `ColorField` and `MaterialColorEditor` after Checkpoint 5's drag-hue correction (117 tests in four files). The full unit and browser suites and the build were not run.
    - **Open for S5b's browser validation** (from the reviews; the Checkpoint 6 audit found no correctness defects): the overlay where it covers the surface's `line-strong` edge; a stable canvas size, without growth, at device-pixel ratios 1, 2 and 3 and under browser zoom; seams; the legibility of the wash, hatch, marker and tracks over every area of the surface in both themes; forced colours; real pointer, touch and pen behaviour, including focus when the surface is pressed from the hex input or a range; layout at 320 px; and responsiveness while dragging in adjust mode on the difficult pairs (S4a, above), including the overlay's recomputation.
  - **S5a (2026-11-29):** `MayanRenderer`'s optional colour and grid props and the shared numeral layout, which S5b's preview will use. **Implemented and committed** in two reviewed checkpoints: S5a-1 (`f8c827e`) and S5a-2 (`f2f83b1`), verified in the branch history. Nothing uses the new props yet: the preview and the dialog are S5b, not implemented. Update (2026-11-29, S5b): S5b's preview (CP3) uses them: both colour props, `showGrid={false}` and `NUMERAL_LAYOUTS.number`.
    - **Files:** `src/components/MayanRenderer.tsx` and its new test file (S5a-1); `src/constants/numeralLayouts.ts` and its test file, and `src/views/HomeView.tsx` (S5a-2).
    - **Renderer overrides (S5a-1):** optional `backgroundColor`, `glyphColor` and `showGrid` props. Each is used in place of the display settings' value unless it is `undefined`, when the display settings' value is used; an omitted prop and an explicit `undefined` behave alike. The two colour overrides are independent. An explicit `showGrid={false}` leaves out the grid, and its pattern ID, even while the display settings' Show Grid is on; `showGrid={true}` draws it while Show Grid is off. This settles how the preview suppresses its grid: S5b's preview will pass `showGrid={false}` ("Custom preview", above).
    - **Shared layout (S5a-2):** `NUMERAL_LAYOUTS` moved from `HomeView.tsx` to `src/constants/numeralLayouts.ts`, typed `Readonly<Record<RenderMode, Readonly<NumeralLayout>>>`, with the outer object and both layouts frozen. Values unchanged: Number `{ heightPerGlyphStack: 80, widthPerGroup: 350, spacing: 25 }`, Date `{ heightPerGlyphStack: 80, widthPerGroup: 100, spacing: 25 }`. HomeView imports it and selects and passes the layout as before.
    - **Screen and export boundary unchanged:** HomeView passes no overrides, so the main viewer is unchanged. The SVG's markup, geometry and IDs, the `exportRef` attachment and the export mechanism are unchanged (export boundary, above).
    - **Verified, focused runs only (2026-11-29):** S5a-1: `MayanRenderer.test.tsx`, 11 tests passed; with the `exportUtils`, `MayanExportPanel` and `HomeView` tests, 127 passed; `tsc -b` and ESLint on the changed files passed. S5a-2: `numeralLayouts.test.ts`, 2 tests passed; the `HomeView`, `TierGuides`, `TierAnnotations` and `tierGuides` tests, 149 passed (151 in five files); `tsc -b` and ESLint on the three changed files passed; its tests ran through Node from Windows PowerShell, after Vitest launched through `npx` from Git Bash had failed to load any test file. The full unit and browser suites and the build were not run.
  - **S5b (2026-11-29 to 2026-12-01, in progress):** the Custom Material dialog, in checkpoints planned after read-only preflights approved by the user: CP1, the Custom button and the dialog; CP2, Apply and contrast; CP3, the preview; CP3b (approved in principle after CP3), the Custom tile showing the applied custom material's two colours, split as on the preset tiles, back to its neutral placeholder once a preset is chosen; CP3c (approved after a read-only preflight), the Custom tile's tooltip and the editor's enhancements; CP4, the settings panel's two colour pickers removed, with their picker-driven tests migrated to the dialog, moved to opaque fixtures or lower-level tests, or retired (translucent-only and popover-geometry checks), as approved; CP5, real-browser validation. **CP1 to CP4 are committed** (UI-15's "Status", above); **CP5 is in progress:** its automated validation is complete (2026-12-01), its manual open items are not (CP5, below).
    - **Files:** `src/components/CustomMaterialDialog.tsx` (new), `MaterialSelector.tsx`, `MaterialColorEditor.tsx`, `inputs/ColorField.tsx` and `src/hooks/useMaterialDraft.ts`, with their tests; `src/views/HomeView.test.tsx`; `e2e/numeral-viewport.e2e.ts` (two Tab expectations).
    - **The dialog (CP1):** the Custom tile is a native button (`aria-haspopup="dialog"`) after the radio group, outside it, keeping its selected treatment and " (current material)" text. It opens a native `<dialog>` with `showModal()`, rendered into `document.body`: centred, a bottom sheet below `sm`, its body scrolling between a fixed header ("Custom material", described by "Nothing changes until you apply the material.") and footer. The editor and its draft are mounted only while it is open, so each opening starts from the material applied at that moment, with the adjustment off. Cancel and Escape close it, every close ending in the native `close` event, which returns focus to the Custom button; a backdrop click does nothing (*reversed in CP3c, 2026-11-29: a backdrop click closes it, as Cancel; below*). Closing discards the draft and any proposal waiting for its frame; nothing is saved. Reset restores the session's pair in one replacement, saves nothing, keeps the dialog open and leaves the adjustment switch as it is. Applied colours with transparency (still possible through the panel's pickers until CP4) are not editable: the dialog explains why, with Cancel only, and nothing is converted or saved. *Update (CP4, 2026-11-30): no control sets a translucent colour since CP4, and a saved translucent pair is not restored; this branch stays, unchanged and defensive, while the context still accepts translucent colours, until S5c.*
    - **Apply and contrast (CP2):** the footer reads "Contrast X.XX:1 — Meets the 3:1 minimum." or "Contrast X.XX:1 — Below the 3:1 minimum. Change a colour to apply.", the ratio truncated to two decimals (`formatContrastRatio`); meeting 3:1 on the unrounded ratio is necessary for Apply but not sufficient: unresolved hex text and a rejected or failed colour also block it (below). Only a change between meeting and not meeting 3:1 is announced. Apply first settles any proposal waiting for its frame (`settleNow()`, which returns the draft and its status from the draft's own synchronous state) and decides on them. If the settled draft differs from the draft last rendered (an adjustment settled at Apply, or a settled proposal not yet rendered), nothing is applied: the settled colours are rendered, and the next Apply applies them. A rejected or failed colour, or invalid or incomplete hex text, keeps the dialog open, with its field's feedback and a visible reason beside Apply, not announced: "Resolve the colour marked above before applying." or "The colour couldn’t be adjusted. Change it or reset before applying."; a rejection stays until that colour has a new accepted proposal, or Reset. Otherwise a changed pair is applied with one `setMaterial` call, both colours together, saved as one pair in the existing format; an unchanged pair closes without being applied or saved. A field's accepted status reads "Accepted #RRGGBB." (was "Applied").
    - **The preview (CP3):** a second `MayanRenderer`, mounted only with the dialog's session, on a fixed sample numeral, Number mode, 19, 0 and 7, captioned "Sample numeral", whatever the viewer shows (revised in CP3's follow-up: the preflight, and CP3 as first implemented, showed the current valid numeral in its mode, a valid 0 included, with this sample only when there was none; plan-change log). Laid out with `NUMERAL_LAYOUTS.number`, sized with `getNumeralSize` (350 by 240), at scale 1 in a wrapper of that width, so 100% whatever the viewer's zoom; the draft's colours with alpha 1, `showGrid={false}`, no `exportRef`. It is in a band at the top of the dialog's body, sticky only at viewport heights of at least 32rem, in an area capped at `min(15rem, 30svh)` that scrolls on its own, edge to edge below `sm` (about 30 px of sideways scroll at 320 px). The area is a Tab stop, a group named "Preview" with `focus-ring-inset`; the numeral is one image named "Numeral in the draft colours"; it is passive, with no announcements. Opening the dialog focuses the editor's first control, the adjustment switch, just after `showModal()`; the preview stays a Tab stop before it. The adjustment hint reads "Makes a small colour adjustment to meet the 3:1 contrast minimum.". *Revised in the CP3c refinements (2026-11-30, the user's request after a read-only preflight with browser measurements): the numeral was always 350 by 240, so the area scrolled both ways at 320 by 568 and vertically wherever `30svh` is below 240 px (360 by 640, 375 by 667, and short desktop screens such as 1280 by 600). Its wrapper's width is now `min(350px, 100%, 43.75svh)` (the 30svh cap at 350:240; a Tailwind class, as happy-dom does not parse it inline), so the SVG, which fills its wrapper by its viewBox, is shown whole and in proportion with no scrolling, at 100% wherever the area has room (at least 350 px wide and 800 px tall) and scaled down as one otherwise, on all screens; the area's cap and scrolling stay as safety nets. The SVG's markup, size attributes and viewBox, the renderer, its geometry and scale, `showGrid={false}` and the absence of `exportRef` are unchanged. Measured in Chromium with that width applied in the page during the preflight (not a test run): no scrolling at 320 by 480 and 568, 360 by 640, 375 by 667, 390 by 844, 412 by 915, 640 by 800, 1280 by 800 and 600, and 1366 by 768. The adjustment hint now reads "When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum." (below).*
    - **The Custom tile's swatch (CP3b, committed `3c435ba`):** while the applied pair is Custom and a valid opaque material, the Custom tile shows its swatch, split as on the preset tiles (glyph colour upper left, background lower right), derived from the applied colours alone, never the dialog's draft; otherwise (a preset, or translucent colours) the dashed placeholder.
    - **CP3c (2026-11-29 to 2026-11-30, committed in `8946017`), after a read-only preflight approved by the user with four decisions:** Escape closes an open hint tooltip first; the hints' information icons are decorative, not Tab stops; the Custom tile is described by the same text as its tooltip; Random colours announces the new pair. Files: `MaterialSelector.tsx`, `CustomMaterialDialog.tsx`, `MaterialColorEditor.tsx`, `inputs/ColorField.tsx`, `inputs/ToggleSwitch.tsx` (an optional `labelAddon`, shown after the label and outside it), and new `src/hooks/useHintTooltip.tsx`, `inputs/HintIcon.tsx`, `icons/Info.tsx`, `src/constants/materialHints.ts` and `src/utils/randomMaterial.ts`, with their tests; `e2e/numeral-viewport.e2e.ts` (the Custom tile's tooltip assertion, edited, not run).
      - **Field order:** the glyph colour, then the background colour (the user's change after CP3b, kept, each field with its own unresolved-input report). Focus order: the switch, Random colours, then the glyph's Hue, Saturation, Brightness and Hex, then the background's; opening still focuses the switch. *Changed in the CP3c refinements (2026-11-30): the preview, Random colours, then the switch and the fields as before; opening still focuses the switch.*
      - **The Custom tile's tooltip:** the presets' shared tooltip, anchored on a decorative element inside the button: the applied custom pair (glyph line first, with hex values and swatches) while Custom; "Create your own stela colours" while a preset is current; "Custom colours with transparency" for translucent runtime colours. The button is described by the same text, visually hidden, from the applied colours only. Opening the dialog closes the tooltip; the focus returned as the dialog closes does not reopen it. *Audit remediation (2026-11-30, M1): that suppression first covered only the selector's own `focus()` call in its close handler, but in Chrome and Firefox `dialog.close()` itself returns focus to the tile before the `close` event reaches that handler; it now lasts from opening the dialog until the close handler has returned focus, so neither restoration opens the tooltip, and focus and hover show it again once the dialog is closed.*
      - **Hints:** one shared imperative tooltip in the editor (`useHintTooltip`, the presets' latest-hover-or-focus-wins pattern, positioned `fixed` so the dialog's scrolling body cannot clip it, never taking the pointer). The adjustment switch's explanation moved from visible text into it; Hue, Saturation and Brightness have their own (texts in `materialHints.ts`). Each opens on hovering its label or information icon (the switch's whole row) or on its control's keyboard focus (`:focus-visible`), and each control is described by the same text, visually hidden; names are unchanged. While one is open, Escape closes only the tooltip: its keydown is cancelled in the capture phase, and a `cancel` the browser still fires for that key press is cancelled. *Audit remediation (2026-11-30, M2): the dialog's initial, programmatic focus of the switch opens no hint (`focusWithoutHint`), so opening the dialog from the keyboard shows none over the preview and its first Escape cancels the dialog; the user's own later focus or hover shows the hint as before.* *CP3c refinements (2026-11-30): the switch's hint opened on hovering anywhere on its row, the switch included; it now opens on hovering its label or information icon only (`ToggleSwitch`'s new optional `labelAreaProps`, on the span holding the label and its addon), and still on the switch's keyboard focus, with its description unchanged in place. Its text is now "When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum." (adjustment applies to the surface, the ranges and the hex input alike). The one tooltip is now owned by the dialog's session, which renders it once and gives it to the editor and to Random colours.*
      - **Random colours:** an icon button after the switch. `randomMaterial` draws a uniformly random background, then up to 12 random glyph colours, taking the first meeting 3:1 (unrounded); failing that, it mixes the last toward black or white, whichever contrasts more with the background, in eight steps, the last being that extreme, which always meets 3:1 (white's and black's contrasts against any colour multiply to 21, so the greater is at least √21 ≈ 4.58). At most 39 draws (`cryptoRandomBelow(256)`, one `getRandomValues` call each) and at most 22 contrast ratios (corrected from 23 in the CP3c audit remediation, 2026-11-30); `nearestValidColor` is never used. The pair replaces the draft through `replaceDraft`, as Reset does: a waiting proposal is superseded and never commits; rejections, invalid hex text and errors are cleared; the adjustment setting is kept; nothing is saved. It is announced once: "Random colours: glyph #RRGGBB, background #RRGGBB." *Moved in the CP3c refinements (2026-11-30), at the user's request: Random colours (now `RandomColours`, exported by `MaterialColorEditor.tsx` with its own live region, `data-random-announcement`) lies over the preview's lower-right corner, 0.5rem in, outside the passive preview group, positioned against a new frame around it; on an opaque 36 px chip (the raised surface and its border, a larger touch target than the 30 px icon buttons), so it stays legible over any draft colour. The sample's glyphs fill only x 152 to 198 of its 350, so the corner holds none of them: measured during the preflight, the button's left edge stays at least 105 px clear of them at 320 by 568 with a 30 px button (about 99 px at 36 px). Its name, hint, keyboard operation, single announcement and behaviour are unchanged; the contrast line's live region is marked too (`data-contrast-announcement`).*
      - **Backdrop dismissal (reversing CP1):** a press and a click both on the dialog element and both outside its box close it through the existing Cancel path: nothing saved, the draft and any waiting proposal discarded, focus returned to the Custom tile. Clicks inside or on the border, a press inside released outside, and keyboard clicks do not.
      - **Hex indicator:** a 16 px swatch inside each hex input, in the colour of its text, only while that text is a complete, valid value (`parseHexColor`), accepted or not; none for empty, incomplete or invalid text. Decorative, no pointer events, 0.5rem in, clear of the inset focus outline; the input's left padding is constant.
    - **Screen and export boundary unchanged:** the main viewer, its SVG's markup, geometry and IDs, the `exportRef` attachment and the export mechanism are unchanged; the preview has no grid and no IDs. While the dialog is open, the page holds two numeral SVGs.
    - **Verified, focused runs only (2026-11-29), from PowerShell:** CP2, 366 tests in 8 files; CP3 as first implemented, 383 in 8 files; CP3's follow-up, 299 in 7 files (CustomMaterialDialog, MaterialSelector, DisplaySettings, HomeView, MaterialColorEditor, ColorField, MayanRenderer); for each of these runs, `tsc -b`, ESLint on the changed files and `git diff --check` were clean. Playwright was not run: the two edited e2e Tab expectations are unverified and remain CP5 work. CP3c (2026-11-29): 453 tests in 9 files passed (MaterialSelector, CustomMaterialDialog, MaterialColorEditor, ColorField, ToggleSwitch, randomMaterial, DisplaySettings, DisplaySettingsContext, HomeView); `tsc -b`, ESLint on the changed files and `git diff --check` were clean. The full unit suite, Playwright and the build were not run; the edited e2e assertion is unverified. *Corrected in the CP3c audit remediation (2026-11-30): that nine-file run preceded CP3c's last test edit, a lint fix in `MaterialColorEditor.test.tsx`; that file alone was then run again (23 passed), with `tsc -b` and ESLint, and the nine files were not run together again on 2026-11-29.* CP3c audit remediation (2026-11-30): after its changes, the same nine files were run together, 457 tests passed (the 453 and the remediation's four new tests); `tsc -b`, ESLint on the remediation's changed files and `git diff --check` were clean. Before that run, its three new regression tests (M1 twice, M2 once) were checked to fail with both fixes temporarily reverted, which were then restored. The full unit suite, Playwright and the build were not run. *Update (2026-11-30): `randomMaterial.test.ts` gained an exact-bound fallback test (a #707070 background and every glyph candidate #282828: the seventh mix, #E4E4E4, is taken after exactly 22 contrast checks, counted before the test's own checks); that file alone was run (10 passed), with ESLint on it; the nine files were not run together again.* CP3c refinements (2026-11-30: the adjustment hint's hover target and text, Random colours over the preview, the preview sized to fit): the three affected files were run together, ToggleSwitch, MaterialColorEditor and CustomMaterialDialog, 94 tests passed; `tsc -b` (which includes the e2e project), ESLint on the changed files and `git diff --check` were clean, and the new or untracked files were checked separately for whitespace errors. The two new tests that hover the switch were checked to fail with the hover area temporarily back on the whole row, which was then restored. Seven new Playwright tests (the preview's layout and Random colours' placement at 320 by 568, 360 by 640, 375 by 667, 390 by 844, 1280 by 800 and 1280 by 600, and the adjustment hint's hover target) were added but not run, as Playwright builds first: browser verification is pending CP5. The other six of the nine files, the full unit suite, Playwright and the build were not run. *Update (2026-11-30, CP3c full-checkpoint audit): the nine files were then run together for the first time since the refinements, and that run did not pass: 466 tests, 464 passed and 2 failed, both in `HomeView.test.tsx` ("always previews the captioned sample, whatever the input or the mode" and "adds a second renderer only while open, leaving the viewer and its export unchanged"). Their shared preview helper still expected the numeral wrapper's inline width of 350px, which the refinements replaced by the class `w-[min(350px,100%,43.75svh)]`: a stale test expectation, not a product defect, but it stopped the second test before its checks that the viewer and its export stay unchanged while the dialog is open. Remediation (2026-11-30): the helper now reads the wrapper's width class and expects `w-[min(350px,100%,43.75svh)]`, with every other assertion of both tests kept; no production code changed. Then `HomeView.test.tsx` alone, 93 passed; the nine files together, 466 passed, the viewer and export checks included; `tsc -b`, ESLint on `HomeView.test.tsx` and `git diff --check` were clean, and the untracked files were checked separately for whitespace errors. The full unit suite, Playwright (the seven new e2e tests included), the build and browser and device verification were not run: they remain pending CP5.*
    - **CP5 (in progress since 2026-12-01; automated validation complete, manual open items still owed): real-browser validation.** It begins with a read-only preflight, separate from its execution, which maps each item below to a local check or to UI-14. **Validation still owed:** since S1 (2026-11-21), every run has been a focused run: the full unit suite, the full-repository lint, the build and a full Playwright run have not been run for S2 to CP4, and no e2e test added or edited since CP3 has been run (CP3's two Tab expectations, CP3c's Custom tooltip assertion and its seven preview-layout tests, and every test CP4 edited). *Run on 2026-12-01 (the results below).* **Inherited failures:** six e2e tests fail independently of UI-15, from stale assertions left by UI-10 (section D, "Stale viewer-guides e2e assertions"); CP5 reports them as inherited, separately from any UI-15 defect, and they are corrected in S7 (S7, below). **Local limits:** Playwright runs Chromium only here (the only configured and installed browser); manual checks can use headed Chrome and Edge, both Chromium; Firefox, Safari and WebKit, real touch and pen devices, iOS, VoiceOver and NVDA are not available as installed. A check that cannot be made locally is carried to UI-14's inherited validation with its reason, never dropped. **Provisional:** the settings panel's layout check below is brief, since S7 restructures the panel and validates it in full. **Open items:** initial focus on the switch, without the preview announced first; the preview's inset outline at narrow widths; the sticky band and short screens; 320 and 375 px; Tab order and focus containment; the two edited e2e tests; and S4b's open items (above). Added by CP3c: Escape with a hint tooltip open (the cancelled keydown and Chrome's close-watcher handling), in Chrome, Firefox and Safari; backdrop dismissal in those browsers, in the bottom-sheet layout, by touch, and after drags on a range or the colour surface released on the backdrop; the hint tooltips' placement inside the modal (fixed positioning, above the sticky preview band, following the body's scroll) and on touch; whether a hint opening on the switch's programmatic initial focus, after the dialog is opened from the keyboard, is acceptable (*settled in the audit remediation, 2026-11-30: the initial focus opens no hint; still to confirm in browsers, with the first Escape after opening cancelling the dialog*); that the browser's own focus restoration on closing does not reopen the Custom tile's tooltip (audit remediation, M1); the glyph-first Tab order with real keys; forced colours for the information icons and the hex indicators; screen-reader output for the new descriptions, the Custom tile and the Random colours announcement; and the edited e2e Custom tooltip assertion. Added by the CP3c refinements (2026-11-30): the seven new e2e tests ("Custom Material dialog preview layout"); the preview fitting with no scrollbars on real phones and short desktop screens, including Safari's `svh` and the bottom-sheet layout; Random colours' overlay by touch, its chip in both themes and forced colours, and its hint's placement over the sticky preview; the adjustment hint on hovering its label and icon but not the switch, with real pointers. Added by CP4 (2026-11-30): every e2e test it edited (listed under CP4, below), none of them run until CP5; the settings panel without its colour pickers at 320, 375, 768 and 1280 px, in both themes. *Status on 2026-12-01: the automated e2e items in this list (the two edited e2e tests, the edited e2e Custom tooltip assertion, the seven new e2e tests and the e2e tests CP4 edited) have been run (below); any of CP4's edited tests among the six inherited failures remain unverified until S7-CP3. Every other item in the list, and S4b's open items, are manual checks, still owed.*
      - **React deduplication fix (2026-12-01, committed in `187f82d`, `fix(build): deduplicate React dependencies`):** built from a lowercase drive-letter working directory (`c:\laragon\www\mayastack`), the production bundle held duplicate copies of React modules. `resolve.dedupe: ['react', 'react-dom']` in `vite.config.ts`, a one-line build-configuration change, corrects it; no application code changed. *Verified:* controlled production builds from the uppercase and the lowercase path both succeeded and were byte-identical, the lowercase build holding one copy of each previously duplicated React module, and matched the known-good build from before the fix; `npx tsc -p tsconfig.node.json --noEmit`, ESLint on `vite.config.ts` and `git diff --check` were clean; the full unit suite, with the change (Vitest loads `vite.config.ts`, so the setting applies to it), one worker, from PowerShell: 45 of 45 files and 1,537 of 1,537 tests passed. The full-repository lint, run before the change, had no errors and the four existing warnings.
      - **Full Playwright run (2026-12-01), with the fix, before the test-only correction (next item), from the lowercase working directory, one worker:** the web server's build (`tsc -b && vite build`) succeeded, with the known chunk-size warning. 275 tests: **268 passed, 7 failed (exit code 1)**. Six are the inherited failures (section D, "Stale viewer-guides e2e assertions"), not caused by UI-15 or by the fix, and failing as recorded: the two control-contrast tests in `design-foundation.e2e.ts` (each timed out waiting for the earlier exact hint text), the reload test (2 switches expected, 3 found) and the three guide-switch tests at 375, 768 and 1280 px (the earlier hint text not found). They stay deferred to S7-CP3. The seventh was a stale UI-15 e2e expectation (next item). Of three tests inconclusive in an earlier run, before the fix, the numeral group frame's zoom-animation test and the annotation-label contrast tests passed; the third was that stale expectation. Every other test passed, among them CP3's other Tab expectation, CP3c's Custom tooltip hover assertion in both themes and the seven CP3c refinement tests (the preview's layout at six sizes and the adjustment hint's hover target). The tests CP4 edited passed, apart from any among the six inherited failures, which remain unverified until S7-CP3 corrects them.
      - **Stale e2e expectation corrected, test only (2026-12-01, committed in `b53d53d`, `test(ui-15): verify custom material tooltip keyboard behavior`):** in `numeral-viewport.e2e.ts`, "shows the focused preset’s colours on keyboard focus, follows the arrow keys, and closes with Escape" still expected no tooltip once Tab reached the Custom tile. A read-only investigation found the product correct: since CP3c the Custom tile's tooltip opens on keyboard focus, inviting a custom material while a preset is current ("Create your own stela colours"), as CP3c's scope (above) and `MaterialSelector`'s unit test state; the test's expectation predated CP3c, and its earlier Escape step passed. The test now expects that tooltip after Tab, then presses Escape and expects it closed. No application code changed. *Verified:* `git diff --check`, `npx tsc -p tsconfig.e2e.json --noEmit` and ESLint on the file were clean; the material selector group (`-g "material selector"`, one worker, from the lowercase working directory): 10 of 10 passed (exit code 0), the corrected test included. **The full Playwright suite was not run again after this correction, so its result since is unknown:** 268 of 275 is the full run's result before the correction; the corrected test has since passed only in this focused run. The six inherited failures remain outstanding, deferred to S7-CP3.
      - **Still owed:** CP5's manual open items (the open-items list above, apart from its automated e2e items, and S4b's open items), which these automated, Chromium-only runs do not cover; each is made as a local check or carried to UI-14 before CP5 is complete.
    - **CP4 (2026-11-30, committed in `7ba9c1b`), after a read-only preflight approved by the user:** the settings panel's two colour pickers ("Background color:" and "Glyph color:", the react-colorful `ColorPicker`) are removed from `DisplaySettings.tsx`, with their import and the four colour values and setters it read; "Exported appearance" is now the material selector, then Show Grid. Every opaque pair stays reachable, as a preset or in the Custom Material dialog; no control sets a translucent colour any more, and a saved translucent pair was already not restored. Kept for S5c, by decision: `ColorPicker.tsx` and `ColorPicker.css` (no longer imported), `getReadableTextColor` (used only by `ColorPicker`), the `react-colorful` dependency, the context's `setBackgroundColor` and `setGlyphColor` with their runtime translucent path, the translucent branches of `MaterialSelector` (its "Custom colours with transparency" text) and of the dialog (its unavailable view), and two comments that still describe that path: `CustomMaterialDialog.tsx` ("the colour pickers in the panel can still set translucent ones", left unchanged by decision) and `parseRgbaColor`'s documentation in `src/utils/colors.ts` (the stored format "as the colour picker produces"). Comment-only updates, by decision: `MaterialSelector.tsx`, `DisplaySettingsContext.tsx` and `HomeView.tsx` (the settings card's margin and its label). Decided in the preflight: the stale comments are updated except the dialog's; the translucent-only e2e cases are retired, as CP4's approved principle allows.
      - **Tests migrated, moved or retired.** Unit: `DisplaySettings.test.tsx`, the notice dismissal leaving focus on "another control" now uses Show Grid (moved), and a new test checks the panel has no colour pickers and its order (material selector, then Show Grid); `MaterialSelector.test.tsx`, the material group precedes Show Grid (moved); `HomeView.test.tsx`, "Exported appearance" holds the material group and no picker labels (moved); `DisplaySettingsContext.test.tsx`, "saves a colour chosen with the colour picker, alpha included, with the other colour" **retired**: it drove the removed picker, and its parts stay covered by the context's own tests ("applies each change at once, and saves only the latest colour of each, 300 ms after the last change", alpha included; "applies and saves a translucent colour for the visit") and by the panel's remaining controls saving a pair (`MaterialSelector.test.tsx`, a preset; `CustomMaterialDialog.test.tsx`, Apply). E2E (edited, **not run**, pending CP5): `design-foundation.e2e.ts`, "Background color:" dropped from the label-contrast list, the focus-ring check moved from the colour swatch to the Custom button, and the theming test checks the Custom Material dialog's surface in place of the colour-picker popover (migrated); `workspace-layout.e2e.ts`, "lets the last colour popover scroll clear of Export on a phone-sized screen" and "keeps the colour popover inside the screen at 768px" **retired** (popover geometry only; the panel's own clearance stays covered by "lets the end of the page scroll clear of the floating Export trigger" at 375, 768 and 1280 px); `numeral-viewport.e2e.ts`, blocked storage changes the colour with a preset (migrated), the colour save, page-leave save, restore and export run through the dialog's Apply (migrated), Tab after Custom reaches Show Grid (moved), Custom becomes current after an Apply (migrated), the tier-guide colour matrix changes the glyph in the dialog with all its contrast assertions kept (migrated), and the export test uses an opaque background with all its assertions kept (moved to an opaque fixture). **Retired** there, as translucent-only (no browser path can reach a translucent colour since CP4): the two transparent-background tier-guide cases, the glyph alpha 0.5 case, and the translucent case of the single-paint test (a second paint of an opaque colour looks the same; its seam check stays on the opaque case). Compositing a translucent colour stays covered at the lower level, in `src/utils/guideColors.test.ts`. The picker helper `lowerAlphaWithPicker` is replaced by `applyCustomColours`, which applies colours in the dialog.
      - **Verified, focused runs only (2026-11-30), from PowerShell:** seven files together (DisplaySettings, MaterialSelector, HomeView, DisplaySettingsContext, CustomMaterialDialog, MaterialColorEditor, ColorField), 449 tests passed. *Corrected (2026-12-01): that first run, after the code and test changes, passed 449 of 449; the final validation run of the same seven files, after the documentation changes, did not: 448 passed and 1 failed, the HomeView test "exports the same SVG markup with Export in either place", which CP4 did not change, reported at 8.6 s, beyond Vitest's default 5 s timeout. A timeout under load is the likely cause, not a confirmed one: the failure's message was not captured. That test then passed when run alone, and the full seven-file command, run again, passed 449 of 449.* `tsc -b` (which includes the e2e project), ESLint on the changed files and `git diff --check` were clean. The full unit suite, Playwright and the build were not run: the edited e2e tests, and browser and device verification, remain pending CP5.
  - **S5c (implemented 2026-12-24, not committed; validated in focused automated runs, below):** the remaining old-picker code and the runtime translucent editing path removed. Separate from S5b, as settled by CP4's "Kept for S5c" (above). Defined on 2026-11-24 and recorded here on 2026-12-01 (plan-change log). Done in UI-15's branch, after S7, at the owner's request (2026-12-24, plan-change log).
    - **Inventory:** `src/components/inputs/ColorPicker.tsx` and `ColorPicker.css`; `getReadableTextColor` (`src/utils/colors.ts`); the `react-colorful` dependency, in `package.json` and the lockfile; the context's `setBackgroundColor` and `setGlyphColor`, with their unit-test call sites (about 45, in `DisplaySettingsContext.test.tsx`, `CustomMaterialDialog.test.tsx`, `HomeView.test.tsx` and `MaterialSelector.test.tsx`), the persistence tests migrated to `setMaterial`; the translucent branches of `MaterialSelector.tsx` ("Custom colours with transparency") and of the dialog (its unavailable view); the stale comments in `CustomMaterialDialog.tsx` ("the colour pickers in the panel can still set translucent ones"), in `parseRgbaColor`'s documentation (`src/utils/colors.ts`, "as the colour picker produces") and in `DisplaySettingsContext.tsx` ("Colours change continuously while a picker is dragged", not in CP4's list); then `docs/DESIGN_SYSTEM.md` (section 1's widget list, sections 6, 7 and 9, section 11's exception 2) and the README's "React Colorful".
    - **Open decisions, settled in S5c's preflight:** (1) whether `setBackgroundColor` and `setGlyphColor` are removed, or kept and restricted to opaque colours; (2) whether the context's colour state type is narrowed to opaque colours, so that the translucent branches become unreachable by type, or keeps `RgbaColor` with runtime guards; (3) which alpha handling outside the picker path, if any, changes. *Settled by the user on 2026-12-24, after a read-only preflight, which found that neither setter had a production caller (45 unit-test call sites), and that the colours could become translucent only through them: (1) both setters removed; (2) `RgbaColor` kept, as the renderer, viewer and export use it, and the two translucent UI branches removed as unreachable, a non-material pair being a programming error that the draft asserts, never a user state; (3) the generic alpha compositing and `parseRgbaColor`'s alpha kept, as the constraint below requires, and the tests reachable only with translucent app colours retired, each opaque case migrated to `setMaterial` with its assertions kept.*
    - **Implemented (2026-12-24, not committed):** `ColorPicker.tsx` and `ColorPicker.css` deleted; `getReadableTextColor` removed from `src/utils/colors.ts`; `react-colorful` removed with `npm uninstall` (`package.json`, and in `package-lock.json` only its own entries); `setBackgroundColor` and `setGlyphColor` removed from `DisplaySettingsContext` and its type, with the `latestColors` ref that only they read, `setMaterial` being the only way the colours change; `MaterialSelector`'s "Custom colours with transparency" text and the dialog's unavailable view removed. Comments updated: the dialog's ("the colour pickers in the panel can still set translucent ones"), `parseRgbaColor`'s documentation (now: any alpha is read so that a translucent pair saved by an earlier version is recognised and rejected), and `DisplaySettingsContext`'s save delay (now: the preset radios' arrow keys can change the material in quick succession; the 300 ms delay is unchanged). `docs/DESIGN_SYSTEM.md` (sections 1, 4, 5, 6, 9 and 11) and the README's "React Colorful" line, the latter approved by the user, updated. The `.react-colorful` selector in `DisplaySettings.test.tsx`'s check that the panel has no colour picker is kept, as a guard.
    - **Tests migrated or retired (2026-12-24).** Migrated to `setMaterial`, assertions kept, alpha now always 1: in `DisplaySettingsContext.test.tsx`, the 300 ms save delay, the saves on unmount, `pagehide` and `visibilitychange`, the restore after remounting, the latest complete pair at each save, blocked storage and failed writes; "keeps every change made in one event" now applies materials in one event (two cases, in place of five that changed one colour at a time). In `MaterialSelector.test.tsx`, "becomes Custom when one colour is changed to match no preset", and "follows the applied colours", now a preset then another custom pair (its description and tooltip checked). In `HomeView.test.tsx`, the paper painting the background once (opaque, every assertion kept), the gutters updating with the paper colour (opaque, the same in either theme), the gutters through zooming (opaque; its check that the export lacks the gutters' composited colour, which applies to a translucent paper only, replaced by a check that the export has no annotation gutter), and the label inks following the paper (Dark Stela and Weathered Limestone). In `CustomMaterialDialog.test.tsx`, "Apply calls setMaterial only" now spies on `setMaterial` alone. **Retired** as reachable only with translucent app colours, each with a note in its file: in `DisplaySettingsContext.test.tsx`, "applies and saves a translucent colour for the visit, but replaces the pair with Limestone on the next load" (a translucent saved pair is still rejected on load, and `setMaterial` still rejects a translucent colour, both tested); in `CustomMaterialDialog.test.tsx`, the unavailable view's two tests; in `MaterialSelector.test.tsx`, "shows translucent runtime colours as Custom" and "keeps the placeholder for translucent runtime colours"; in `HomeView.test.tsx`, "gives both gutters a translucent paper's colour as shown over the canvas", the translucent glyph case of the guide-colour test, and the translucent cases of the theme and label-ink tests. Compositing a translucent colour stays covered in `src/utils/guideColors.test.ts`. No e2e test used the removed setters or views.
    - **Verified (2026-12-24, focused runs, sequential, one Playwright worker, from PowerShell in the lowercase working directory):** `npx tsc -b` (the app, node and e2e projects) and `npm run lint` passed with no errors (4 existing warnings, in `src/hooks/useElementOnScreen.ts`, which this work did not change); the full unit suite (`npx vitest run`), 46 files, 1,619 tests passed; e2e, each run building the production bundle through Playwright's web server: `custom-material-dialog.e2e.ts`, 26 of 26 passed; `numeral-viewport.e2e.ts -g "material selector|browser storage|Custom"`, 29 of 29 passed; and S7's focused selection (S7, below), 54 of 54 passed, after S5c. The full Playwright suite and a separate production build were not run.
    - **Constraint, unless S5c's preflight establishes otherwise from the source:** the generic alpha compositing is kept (`compositeOver` and the guide inks in `src/utils/guideColors.ts`, the viewer paper and `data-numeral-backdrop`), and `parseRgbaColor` keeps accepting an alpha, which S1's recovery needs to detect translucent saved pairs.
  - **S4:** the Custom Material dialog: draft state, preview and contrast enforcement. *Redrawn on 2026-11-24 as S4a, S4b, S5a, S5b and S5c ("Implementation slices", above).*
  - **S5:** picker accessibility: the focus treatment, group labels and the hex input. *Redrawn on 2026-11-24: the picker work is now S4b.*
  - **S6:** the adaptive grid colour, preserving the existing SVG export IDs and markup; any future proposal to change them needs separate approval. Revised on 2026-11-21: on screen only (export boundary, above); the exported grid keeps its `#ddd` stroke.
  - **S7 (implemented, not committed; scope extended on 2026-12-01, plan-change log):** settings-panel refinement. No setting's behaviour, persistence or export changes. Its preflight confirms the markup, the files and the checkpoints (suggested: S7-CP1 the heading and naming, S7-CP2 the hint tooltips, S7-CP3 the lighter grouping, S7-CP4 the switch refinement once its direction is approved), each validated in the browser at 320, 375, 768 and 1280 px, in both themes and forced colours. It comes after CP5 and S5c; it does not depend on S6. *Revised in practice (recorded 2026-12-24, plan-change log): S7 was implemented before S5c and before CP5's manual items, and S5c followed it in the same branch.*
    - **Implemented (recorded 2026-12-24; uncommitted in the working tree, awaiting the owner's commit; details in `docs/DESIGN_SYSTEM.md` sections 3, 5, 6, 8 and 9):** **CP1**, the `h2` heading with the new local `Tune` icon, in the heading font, naming the panel's `fieldset` (`aria-labelledby`), which keeps its group role, `tabIndex={-1}`, focus ring and role as the notice's focus target; `HEADING_FONT_ELEMENTS`, the muted-label list and `docs/DESIGN_SYSTEM.md` §10 updated. **CP2**, the hint tooltips: one panel instance of `useHintTooltip`, texts in `src/constants/settingsHints.ts`; each switch's information icon (`labelAddon`, `labelAreaProps`, `describedBy`), and Material's focusable "About Material" button; with its corrections, one tooltip on the page at a time (a coordinator shared with the presets' and the dialog's tooltips), a dismissed tooltip hidden at once, no tooltip reopened under a resting pointer after the dialog, a reopen during a fade kept, and placement above or below only, clear of the control's focus ring, with forced-colours borders on the tooltip and its arrow (`@floating-ui/dom` added as a direct dependency for that placement; it was already installed, through react-datepicker). **CP3**, the grouping: no frame on the panel's own `fieldset`, the two groups as light bordered containers with their legends in the border. **Follow-up**, accepted in the owner's final visual review: "Exported appearance" described by a visible "Included in SVG and PNG exports."; the "Viewer guides" line shortened to "Shown on screen only, not included in exports.", its narrow-width note moved to Show Tier Annotations' hint; and an "About Viewer guides" button with the group's own hint, which partly restates that line (a change to the 2026-12-01 scope, which said the tooltips would not repeat it). **CP4**, the switch refinement: the owner's "Experiment 3", accepted after visual review (below).
    - **Panel heading:** the outer `<legend>` is replaced by an `h2` header following the viewer and base-20 cards' pattern (`docs/DESIGN_SYSTEM.md` section 9): a new local tune icon component, like `Layers` and `Functions`, with no dependency, in `accent-fg` and hidden from assistive technology, then "Stela Material & Glyph Settings". The user prefers the same heading font as the other cards' headings, subject to the source audit. The outer `fieldset` takes its name from the heading (`aria-labelledby`), keeping its group role and name, on which the e2e tests' locators rely, and keeps `tabIndex={-1}`, its focus ring and its role as the S2 notice's focus target.
    - **Hint tooltips** for Material, Show Grid, Show Place Tier Guides, Show Dividing Hairlines and Show Tier Annotations, reusing `useHintTooltip` and `HintIcon` (S5b CP3c) rather than duplicating them; the panel has its own instance. Each switch gets an information icon through `ToggleSwitch`'s `labelAddon`, a hover area over its label and icon only, never the row or the switch (`labelAreaProps`), the same text as its description (`describedBy`), and its hint on its keyboard focus; the switches' names and operation are unchanged. Material's information icon is itself focusable with the keyboard and opens the Material hint on focus (its role and accessible name defined in the preflight, a deliberate exception to CP3c's decorative icons); focusing a preset radio never opens it, as the radios keep their preset colour tooltips, and two tooltips are never shown at once. The "Viewer guides" paragraph stays the group's description, and each tooltip explains its own setting without repeating it. The hint texts describe existing behaviour only and are approved in the preflight. The setting labels are unchanged. The preflight confirms that the hint's Escape handling, added only while a hint is open, has no side effects on the page outside the dialog.
    - **Grouping:** the existing groups stay, matching the export semantics: "Exported appearance" (Material and Show Grid, both exported) and "Viewer guides" (the three switches, screen-only). They are made visually lighter, for example without a border on the outer `fieldset` once the card's heading frames the panel, and with small group headings and spacing rather than containers; the exact styling is decided in the preflight.
    - **Inherited e2e failures:** the six stale assertions (section D, "Stale viewer-guides e2e assertions") are corrected in S7-CP3, in their own, separately identifiable, test-only commit (decided 2026-12-01). *Update (2026-12-24): five of them, the exact Viewer guides text in the two control-contrast tests and the three guide-switch layout tests, pass since S7's follow-up shortened that line to the text they already expected: a product change, not a test-only correction. The sixth, the reload test's switch count, is corrected test-only in `numeral-viewport.e2e.ts`: the group holds the three viewer-guide switches, by name and in order, the third off by default too. That hunk is uncommitted, so it can still be committed on its own. All six passed in the focused runs below.*
    - **Switch visual refinement: an open design decision**, pending the user's references; not in scope until a direction is approved. Any change keeps `role="switch"` and `aria-checked`, keyboard operation and the shared focus ring, at least 3:1 for the track and thumb (`docs/DESIGN_SYSTEM.md` section 5) and the reduced-motion rule. `ToggleSwitch` is shared with the Custom Material dialog's adjustment switch, which is then checked again in the dialog. *Decided (recorded 2026-12-24): the owner's "Experiment 3", accepted after visual review: a transparent 66 × 22 px control carrying the focus ring around the knob's whole travel, a flat 44 × 8 px track, a raised 22 px knob in `toggle-thumb` with a dark-theme rim in `line`, a 4 px indicator dot in the new `rubine` token (off) or `accent-fg` (on), and one 180 ms ease-out for all three. Its role, state, keyboard operation, shared focus ring and reduced-motion handling are kept. One deliberate change to the constraint above: the track stays at least 3:1 against the card, the knob at least 3:1 against the track where they overlap, and the dot at least 3:1 against the knob, but the knob itself is about 1:1 against the card, as the state is told by the track, the knob's place and its dot; the browser test reports that ratio without requiring it.*
    - **Verified (2026-12-24, focused runs, sequential, one Playwright worker):** after this session's test cleanups and before S5c: `npx tsc -b` and ESLint on the changed files passed; nine unit files (ToggleSwitch, useHintTooltip, DisplaySettings, MaterialSelector, HomeView, colors, CustomMaterialDialog, MaterialColorEditor, ColorField), 474 tests passed; e2e, `custom-material-dialog.e2e.ts` 26 of 26, `numeral-viewport.e2e.ts -g "settings hint tooltips|settings and preset tooltips|are off by default, in the settings panel|shows the focused preset|keep the guide switches in the settings card"` 54 of 54, and `design-foundation.e2e.ts -g "contrast minimums on the controls|heading font"` 5 of 5. The 54-test selection and the dialog file passed again after S5c (S5c, above). The full Playwright suite was not run. The cleanups: the investigation's `console.log` diagnostics removed from the two e2e files, with the arrays and helper that fed only them, the dialog test's failure messages keeping the overlapping boxes; a stale comment about a 150 ms fade corrected; a no-op `keyDown` removed from a `ToggleSwitch` unit test; and the reload test's switch count corrected (above).
    - **Still owed (manual):** S7's browser validation at 320, 375, 768 and 1280 px, in both themes and forced colours, with real pointers, keyboard and touch, and screen-reader output for the new headings, group descriptions, information buttons and hints. The owner's final visual review accepted the design; which sizes, themes and modes it covered is not recorded, so these checks are not marked done. Each is made as a local check or carried to UI-14 with its reason.
    - **Original implementation considerations (2026-11-18), still current:**
      - Review the heading-font audit: the viewer heading is now "Mayan Numeral Stack", while `docs/DESIGN_SYSTEM.md` §10 still names the older "Mayan Numeral".
      - If the redesigned settings title uses the heading font, update `HEADING_FONT_ELEMENTS` in `e2e/design-foundation.e2e.ts` and `docs/DESIGN_SYSTEM.md` §10 (and the muted-label list in the same test file, which names the title).
      - Keep the settings `fieldset`'s accessible name when its `legend` is relocated or restructured into the header.
- **To define in the slices' detailed scope:** the adaptive grid colour's algorithm and contrast targets (S6); the panel's exact markup and styling within the approved direction (S7); the fallback notice's presentation (S1/S2; its dismissal is not remembered, decided 2026-11-21: "Persistence recovery", above; defined and implemented in S2, above); how the preview suppresses the grid (S4; S5a since the slices were redrawn on 2026-11-24; *update (2026-11-29): decided and implemented in S5a, above: the renderer's optional `showGrid` prop, which S5b's preview will pass as `false`*); the hex input component, within the constraint above (S5; S4b since the redraw; decided and implemented in S4b, above); the files each slice changes, identified in its preflight. The persisted format is not open: it stays the existing JSON RGBA (above). *Update (2026-12-01): S7's scope is extended (S7, above): its hint texts are approved in its preflight, and the switch visual refinement is an open design decision, pending the user's direction.* *Update (2026-12-24): the panel's markup and styling, the hint texts and the switch refinement are decided and implemented in S7 (above).*
- **Superseded on 2026-11-18** (the original text is kept below, marked):
  - The five-preset catalogue with Classic Paper (`#FFFFFF`/`#000000`): now four presets, without Classic Paper.
  - Preset swatches in both colour pickers, where a swatch changed only its own colour: replaced by the preset tiles, which set both colours, and the Custom Material dialog.
  - The two colour pickers shown permanently in the settings panel, each with its popover, and focus restored to a picker's trigger after Escape: replaced by the Custom Material dialog, whose closing returns focus to the Custom tile.
  - "Any colour can still be chosen" (unrestricted contrast, alpha included): custom pairs are opaque and need at least 3:1; presets target at least 7:1.
  - Active-preset detection by exact RGBA pair: now an exact match of the opaque colour pair.
  - "Saved colours are never overwritten": still holds for fully opaque saved pairs; a saved pair in which either colour is missing, invalid or translucent now falls back to the complete Limestone pair, with a user-visible notice.
  - "A readable colour and opacity value", with the hex input left to evaluate: no opacity value; a labelled hex input is included.
  - The visual reference's "the five presets are unchanged": the catalogue is now the four presets above.
  - The order of work's undecided place relative to UI-11: now after UI-11 and the annotation-label contrast prerequisite.
  - In section G (kept as first written; its preface records this): §2's "Customizable background and glyph colours, including alpha"; §4.7's "Preserve existing settings and customization options", for saved pairs that are incomplete, invalid or translucent; §8 Stage 6's "Existing user customizations are not silently discarded", to the extent that it conflicts with the opaque-only fallback; §9's "Preserve grid, background colour, glyph colour, and theme functionality", insofar as it implies support for translucent materials; and §10's listing of material colour presets as not approved, already overtaken by the approval of 2026-11-01.
- **Superseded on 2026-11-21** (export boundary, above; plan-change log): the original scope's "Adaptive grid colour… changes the exported SVG and PNG appearance with the grid on, as approved" (below): the adaptive grid colour is now on screen only, and exports keep the `#ddd` grid. The original text is kept below, marked.
- **Original approved scope (2026-11-01), kept as history:**
  - **Material presets:** *Superseded on 2026-11-18 (four presets, without Classic Paper; see above).* Coordinated pairs; choosing one sets both the background and the glyph colour. The selected preset is visibly indicated. The catalogue, all opaque (alpha 1), with WCAG 2.x contrast between background and glyphs:

    | Preset | Background | Glyph | Contrast |
    |---|---|---|---|
    | Limestone (the new default) | `#FAF8F5` | `#14171D` | 16.93:1 |
    | Dark Stela | `#1D2026` | `#F2CA50` | 10.37:1 |
    | Obsidian Basalt | `#090B0E` | `#E8DFD1` | 14.92:1 |
    | Classic Paper | `#FFFFFF` | `#000000` | 21:1 |
    | Weathered Limestone | `#C7BC9F` | `#101319` | 9.85:1 |

  - **Swatches in both colour pickers:** *Superseded on 2026-11-18 (preset tiles and the Custom Material dialog).* The background picker shows the presets' background colours and the glyph picker their glyph colours, from the same single definition of the presets. A swatch changes only its own colour, never the other.
  - **Custom colours and active-preset detection:** *Partly superseded on 2026-11-18 (opaque only, a 3:1 minimum for custom pairs, exact opaque pair matching); the saved keys and the absence of a saved preset name are retained.* Any colour can still be chosen. The active preset is found by an exact match of the current background and glyph colours, as RGBA pairs, against the catalogue; no preset name is saved. A manual change to either colour that leaves the pair matching no preset makes the material Custom, and the custom colours are kept; a preset can be chosen again at any time. The existing `mayastack:backgroundColor` and `mayastack:glyphColor` keys stay the only saved source of the colours.
  - **New default, Limestone:** *Retained, except that a saved pair with a missing, invalid or translucent colour now falls back to the complete Limestone pair, with a notice (2026-11-18).* Background `#FAF8F5` and glyphs `#14171D`, replacing white and black for users without saved colours. Saved colours are never overwritten. This changes those users' exported SVG and PNG appearance, as approved.
  - **Adaptive grid colour:** *Partly superseded on 2026-11-21: the adaptive stroke is on screen only, and exports keep `#ddd` (export boundary, above).* The grid's stroke adapts to the background instead of the fixed `#ddd` (G §5.1), which is faint on light backgrounds and dominant on dark ones. This changes the exported SVG and PNG appearance with the grid on, as approved.
  - **Settings panel:** *Retained; the heading is specified on 2026-11-18 as the panel's icon-and-title header.* The heading "Stela Material & Glyph Settings" with a tune-style icon, keeping UI-09's approved hierarchy of an "Exported appearance" group and a "Viewer guides" group. The "Viewer guides" group now holds three independent switches, all screen-only and off by default: "Show Place Tier Guides:" and "Show Dividing Hairlines:" (UI-09), and "Show Tier Annotations:" (UI-10), with its hint that tier annotations are hidden on narrow viewer widths.
  - **Colour-picker refinements:** *Partly superseded on 2026-11-18: no swatches, no opacity value, and focus returns to the Custom tile; the sliders' focus indicator in the `focus` token is retained.* Accessible swatches with a visible selected state; focus-visible styling, including a visible focus indicator on react-colorful's saturation, hue and alpha sliders in the app's semantic `focus` colour token (section D); focus restored to the picker's trigger after Escape; and a readable colour and opacity value.
  - **Unchanged:** the application's light and dark theme stays independent of the material: changing the theme never replaces the chosen colours. The tier guides keep deriving their colours from the background. No new dependency.
  - **Note (2026-11-15), for the detailed scope:** the tier annotation gutters (UI-10) take the paper's colour as shown, so a preset changes their background; their labels keep the theme's `fg-subtle` and `accent-fg`. The labels' contrast over the paper colours is under investigation (UI-14's entry), not an approved requirement of this task. *Update (2026-11-21): the issue was confirmed in the browser (UI-14's entry); its correction is a separate task, approved and pending, still not part of UI-15.* *Update (2026-11-21, after PR #33): the correction is merged (PR #33): the labels now take inks derived from the gutter's shown colour, not the theme's tokens (section D).*
  - **Not included:** "Surprise me", a random choice of material, deferred (section D).
- **To define in the detailed scope (2026-11-01, kept as history):** the adaptive grid colour's algorithm and contrast targets (its inclusion is approved); the panel's exact markup and styling within the approved direction; and whether a hex input accompanies the readable value, an implementation detail to evaluate. *The hex input was decided on 2026-11-18 (included); the other two items remain open (above).*
- **Visual reference (2026-11-01):** the third design-reference concept's settings card (its heading with a tune icon, swatch groups side by side under small labels, and compact rows with the label on the left and the switch on the right) is a visual reference for this redesign. It is a reference only: not an approved specification of exact markup, and not a reason to remove or simplify existing controls, such as the colour pickers, Show Grid and the viewer-guide switches (two when this was written; three since UI-10 added Show Tier Annotations), which the concept does not show. The approved decisions above and the five presets are unchanged. *The five presets were superseded on 2026-11-18 by the four of the revised scope; the concept stays a visual reference only.*
- **Next action:** the owner's review and commit of S7 and S5c (UI-15's "Status", above); then CP5's and S7's manual checks, each made as a local check or carried to UI-14, and S6 after its own preflight and review. Earlier next actions are recorded in the plan-change log.

## D. Optional and deferred ideas

None of these are committed scope. Each needs a separate decision before implementation.

| Idea | Status | Notes |
|---|---|---|
| Alternative zero glyph | deferred | Needs artwork, attribution, licensing and rendering review (G §4.6, §10) |
| Long Count date mode | deferred | Needs its own research and specification (G §10.1) |
| Material colour presets | approved | Approved on 2026-11-01 as UI-15 (section C), with preset swatches in both colour pickers, a new Limestone default and an adaptive grid colour. The historical G §10 proposal remains unchanged. Update (2026-11-18): revised to four opaque presets, without Classic Paper, shown as diagonal tiles with a Custom Material dialog, which replace the swatches (UI-15's entry; plan-change log). Update (2026-11-21): the applied material stays the exported colours; the dialog's preview and draft never reach an export, and the adaptive grid colour is on screen only (UI-15's entry, "Export boundary") |
| "Surprise me" material | deferred | A random choice from a curated set of readable material pairs, never arbitrary colours. Left out of UI-15 (2026-11-01). Update (2026-12-01): distinct from the Custom Material dialog's Random colours (UI-15 S5b CP3c), which fills the dialog's draft with a random pair meeting 3:1, applied only by Apply, not a curated material set; "Surprise me" stays deferred |
| Copy SVG code | proposed | Listed as not approved (G §10). Copies the SVG markup as text, so it could reuse `copyText` (`src/utils/clipboard.ts`); see the renderer copy and export options below |
| Separate Date tab | proposed | Listed as not approved (G §10) |
| Tier-count chip | approved | Approved and implemented by UI-07's tier badge on the base-20 card ("12 tiers · 20⁰–20¹¹"), merged in PR #22. The historical G §10 proposal remains unchanged |
| Glyph legend (dot = 1, bar = 5, shell = 0) | proposed | Seen in design references; to be reviewed separately. Update (2026-11-01): a compact key under the viewer stage is planned as UI-13's slice 5c; the broader educational legend stays with UI-12 and this proposal. Update (2026-11-15): the compact key shipped as slice 5c (`f928cef`, PR #29); the broader legend remains this proposal |
| Educational information cards | proposed | A possible format for UI-12; the explanations themselves are approved |
| Heading order (`h1` followed by `h3`) | approved | Part of UI-04: the section headings become `h2` |
| Emoji in visible labels and accessible names (such as `📦 Export`) | deferred | Reviewed with UI-04 and deferred |
| Theme menu Escape and arrow-key support | deferred | Reviewed with UI-04 and deferred |
| Harden the toast reduced-motion test | proposed | Follow-up noted in PR #14 |
| Date picker's clear button reachable with the keyboard | proposed | react-datepicker renders it with `tabIndex={-1}`; needs a replacement button in `DateInput.tsx`. Found during UI-03 |
| Lining figures in the headings | proposed | Playfair Display's default old-style figures lower the "20" in "Base-20 Representation". Found during UI-03 |
| A visible focus ring on the colour picker's sliders | approved | react-colorful shows focus only by enlarging the pointer. Found during UI-03. Approved on 2026-11-01 as part of UI-15 (section C). Retained in UI-15's revised scope (2026-11-18), slice S5. Revised on 2026-11-24: react-colorful is being replaced by the app-owned accessible picker of slice S4b, which carries the visible focus indicator. Update (2026-11-29): implemented in S4b's picker (its ranges use `focus-ring`), on UI-15's branch, not yet mounted; it reaches users with S5b. Update (2026-12-01): in the application on UI-15's branch since S5b CP1 (`170e0a8`), in the Custom Material dialog. Update (2026-12-24): `react-colorful` itself removed in UI-15's S5c, not committed |
| Select the number on focus | proposed | Would let a click or Tab into the field replace the whole value. Not implemented: UI-05 removes redundant leading zeros instead. Found during UI-05 |
| Export trigger over the footer at the end of the page | proposed | Below 640 px, the floating trigger covers part of the footer's copyright line at the very end of the page, whenever there is a result, now also from the start because of the initial 0. Found during UI-05; see UI-11. Update (2026-11-21): below 640 px the trigger still floats, as before; UI-11 (PR #32) moved it into the viewer's header only where the viewer sticks, so this remains open |
| Decrement controls | deferred | From G §4.3. Left out of UI-06, which follows the third design-reference concept's add-only quick steps (2026-10-28). The Down arrow key still subtracts 1 |
| Stepper preset 8,000 | deferred | From G §4.3. Left out of UI-06 with the decrement controls (2026-10-28) |
| Custom increment | deferred | From G §4.3: a positive integer of up to 500 digits (the input's maximum, 128 since UI-07), validated with `validateNumberInput`. Left out of UI-06 (2026-10-28) |
| Copy the base-20 breakdown | proposed | A plain-text copy of the representation shown in the base-20 card, next to UI-07's Copy Formula. Text, so it can reuse `copyText`. Its format needs a decision. Added 2026-10-28 |
| Renderer copy and export options | proposed | Three distinct operations, to be decided separately: copying the SVG markup as text (as "Copy SVG code", which can reuse `copyText`); copying the rendered image to the clipboard where the browser supports it (`ClipboardItem` with an image, which needs its own helper and support checks rather than `copyText`); and downloading SVG or PNG files, which exists today and is reviewed in UI-11. Added 2026-10-28 |
| Date-mode base-20 presentation | proposed | Date mode keeps the "•" separator, the notation tooltip and exponents that screen readers read as plain digits ("15 × 200"), which UI-07 changed in Number mode only. To be revisited separately. Added 2026-10-29 |
| Faster analytical breakdown at the 500-digit limit | superseded | Opening it takes about 0.5 s at 500 digits, mostly the browser's layout of 385 rows (UI-07). `content-visibility` on the rows or virtualization could reduce it, and would need their own review. Added 2026-10-29. With the breakdown open, each step of the number also takes about 0.1 s at 500 digits, mostly rendering every row again (measured 2026-10-30); a memoized row component, so that only changed rows render, is the smallest proposed fix and needs approval. Update (2026-10-30): memoized rows and multipliers shown as "20ⁿ" were implemented in UI-07's second refinements; opening now takes about 0.25–0.35 s at 500 digits, and a step about 60 ms. Update (2026-10-31): the maximum is now 128 digits (99 rows), where opening takes about 0.1–0.16 s; nothing further is proposed. Closed (2026-10-31): superseded by the 128-digit maximum and the memoized rows of UI-07; the measurements above are kept as history |
| Lower maximum of significant digits | approved | 500 digits (385 tiers) was the maximum (`MAX_SIGNIFICANT_DIGITS` in `src/utils/numberInput.ts`); 50, 100 and 128 were measured (UI-07). Added 2026-10-30. Update (2026-10-31): 128 approved and implemented in UI-07's third refinements, with the README and tests; section G stays as first written |
| Fullscreen viewer | deferred | Seen in design-reference concepts 3 and 4. Left out of UI-13 (2026-11-01): the full-width, taller stage gives the numeral room without it |
| Pinch zoom in the viewer | deferred | Left out of UI-13 (2026-11-01): touch scrolling and browser zoom stay native |
| Glyphs centred vertically in their tiers | proposed | Glyphs sit at the bottom of each 80-unit tier (about 41–75 units), so the top half of a tier is empty; the third concept centres them. A renderer change that would change the exported artwork, so it was left out of UI-13 (2026-11-01) and needs its own decision |
| Export trigger over content while scrolling | proposed | The floating trigger can cover any content scrolled into its band, e.g. the breakdown disclosure's chevron at 768 px. UI-07 keeps keyboard focus clear of it with `scroll-padding-bottom`; a layout that never overlaps belongs to UI-11. Added 2026-10-30. Update (2026-10-31): UI-07 also reserves space below the content from 640 px, so the end of the page scrolls clear of the trigger; content still passes under it mid-scroll. Update (2026-11-01): it also covers the bottom-right corner of UI-13's viewer stage, a known limitation that UI-11 must resolve (UI-11 in section C). Update (2026-11-15): the sticky desktop viewer (PR #29) is also to be validated against it (UI-11 in section C). Update (2026-11-21): resolved where the viewer sticks, by UI-11's header placement (PR #32); in non-sticky layouts the trigger still floats, unchanged (UI-11's record) |
| Long Count period names as tier labels | rejected | The third concept's labels (e.g. "Hablatun", "K'in"), considered for UI-10's annotations and rejected on 2026-11-01: they would make unsupported calendar claims (G §2, §10.1). The annotations label powers of 20 |
| Full decimal contribution as the per-tier annotation | rejected | Decided on 2026-11-01 for UI-10: the value beside each tier is its base-20 digit (0–19). The exact contributions stay in the base-20 card's breakdown (UI-07) |
| Ctrl + wheel zoom in the viewer | approved | Ctrl + wheel remains the browser's own zoom behaviour, as approved for the UI-13 viewer design on 2026-11-01 (section B). The viewer adds no Ctrl + wheel zoom of its own |
| Press-and-hold zoom buttons | rejected | Tried in UI-13's slice 6 and removed on 2026-11-07, after the independent review: little gain for a few levels, it could not be cancelled on touch, and it cost a hook, a separate animation curve and many tests. The buttons are click-only, and the keyboard shortcuts ignore key auto-repeat (UI-13's record; plan-change log) |
| 175% zoom level and Fit width | rejected | Left out when the 125% level was added on 2026-11-07; the range stays 25% to 400% (plan-change log, 2026-11-07) |
| 140 ms ease-out zoom animation ("Option B") | superseded | The 2026-11-01 approved approach, superseded at implementation (2026-11-06 and 2026-11-07): 200 ms with `cubic-bezier(0.4, 0, 0.2, 1)`, through the Web Animations API, on the viewer's paper (UI-13's record; `docs/DESIGN_SYSTEM.md` §8) |
| Hybrid stage sizing from `lg` (UI-13 slice 5d) | deferred | Deferred on 2026-11-15 to a later review, not implemented. UI-13 was completed without it, and no open task depends on it. If it is revisited, the sticky viewer's 40rem height threshold must be re-evaluated (UI-13's record) |
| Annotation label spacing at 25% | proposed | The labels look further from the paper at 25%. Investigated on 2026-11-14: no physical gap; the labels are about 1.5 px further from the paper, smaller and centred in the fixed 48 px gutter, mainly a proportional effect. To be reviewed, not changed (UI-10's record) |
| Transparent-background PNG export | proposed | A separate export feature, recorded on 2026-11-18 during UI-15's reconciliation for future consideration. Not part of UI-15's material selection, whose materials are opaque only, and not approved |
| Accessible colour suggestion | deferred | Suggesting an accessible colour when a custom material fails the 3:1 minimum. Deferred on 2026-11-18: UI-15's Custom Material dialog never adjusts a colour automatically and explains a failing ratio in visible text instead (UI-15's entry). *Partly superseded on 2026-11-24 (plan-change log): UI-15's Custom Material dialog offers an opt-in adjustment to the hue-preserving, chroma-constrained nearest valid colour, off whenever the dialog opens (UI-15's entry). Suggestions without that toggle remain deferred.* |
| Annotation-label contrast correction | implemented | UI-15's reconciliation report calculated potentially low contrast for the tier annotation labels in cross-polarity material and theme combinations: calculations, not browser measurements. Approved order (2026-11-18): after UI-11, UI-14's browser verification of the labels' contrast is brought forward; only if it confirms the issue is a separate, focused correction made, before UI-15 starts. Not part of UI-15; not confirmed or fixed, and no colour change decided (UI-14's and UI-15's entries). Update (2026-11-21): confirmed by the browser check of 2026-11-20 (UI-14's entry): today's default white paper gives 2.78:1 (powers) and 1.74:1 (digits) in the dark theme, Weathered Limestone 3.19:1 and 3.41:1 in the light theme, against 4.5:1. Approved on 2026-11-21, not yet implemented: label inks derived from the gutter's shown colour, independently of the theme, with at least 4.5:1 for both labels on every opaque background. Each label keeps its theme-token ink (`fg-subtle` or `accent-fg` of the polarity that suits the paper) where that reaches 4.5:1, and is otherwise moved toward black or white just enough, deterministically, with conservative rounding. The tier guides, the renderer and the exports are unchanged. A separate task, on its own branch, before UI-15. Update (2026-11-21, after PR #33): implemented and merged in PR #33 (commit `c8ebf67`, merge `eadc357`) from `fix/annotation-label-contrast`, as approved. `getAnnotationLabelColors` (`src/utils/guideColors.ts`) derives both inks from the gutter's shown, opaque colour, so the same paper gives the same inks in either theme, and both labels reach at least 4.5:1 on every opaque background. The gutters pass the inks to the labels as custom properties. The export boundary is unchanged: the applied material colours are exported; the annotation labels and the screen-only guides are not; the exported grid stays `#ddd`; SVG geometry, markup, IDs and the export mechanism are unchanged. The record is in [the task records](ui-redesign-task-records.md) |
| Stale viewer-guides e2e assertions | approved | Six e2e tests fail independently of UI-15, from assertions left stale by UI-10 (`0866c7f`, merged in PR #29), which lengthened the "Viewer guides" hint and added a third switch: in `e2e/design-foundation.e2e.ts`, "design system on the components › meets the contrast minimums on the controls in the light theme" and "… in the dark theme" (the exact hint text in the muted-label list); in `e2e/numeral-viewport.e2e.ts`, "screen-only tier guides › are off by default, in the settings panel, and each stays on after a reload on its own" (two switches expected, three present) and "screen-only tier guides › keep the guide switches in the settings card at 375px, without widening the page", "… at 768px, …" and "… at 1280px, …" (the exact hint text). First recorded under UI-15's S1 (2026-11-21). Decided on 2026-12-01: reported as inherited in UI-15's CP5, and corrected in UI-15's S7-CP3, in their own, separately identifiable, test-only commit. Update (2026-12-24): all six pass in focused runs on UI-15's branch; five through S7's shortened Viewer guides line, a product change, and the reload test's switch count through a test-only correction, not committed (UI-15's entry, S7) |

## E. Current progress and next task

- **Completed:** UI-01 (PR #12, phase 0), UI-02 (PR #14) and UI-03 (PR #19), which complete phase 1, UI-04 (PR #20), which completes phase 2, UI-05 and UI-06 (PR #21), which complete phase 3, UI-07 (PR #22), which completes phase 4, UI-08 (PR #23) and UI-09 (PR #24), which complete phase 5, and UI-13 and UI-10, merged together in PR #29 (merge `ec05880`, 2026-11-15) from `feat/ui-13-viewer-refinements`, which complete phase 8, and UI-11, merged in PR #32 (merge `f323650`, 2026-11-20) from `feat/ui-11-export-header`, which completes phase 6. UI-13's earlier slices were merged in PRs #25, #26 and #28, with its prerequisite UI-07 bugfix in PR #27. Outside the numbered tasks, the separate annotation-label contrast correction (section D) was merged in PR #33 (merge `eadc357`, 2026-11-21) from `fix/annotation-label-contrast`. Their records are in [the task records](ui-redesign-task-records.md).
- **In progress:** UI-15, on `feat/ui-15-material-presets`; its checkpoints and their commits are in its entry ("Status").
- **Deferred within completed work:** UI-13's slice 5d, hybrid stage sizing, deferred to a later review, not implemented; not a dependency of any open task (section D).
- **Blockers:** none.
- **Decided:** the Export trigger stays floating in UI-04; the presentation of the export controls is reviewed in UI-11. UI-13 and UI-10 formed one combined phase, after UI-09 and before UI-11 and UI-12 (section C, "Order of work"), completed in PR #29. UI-15, material presets and settings-panel refinement, is approved and comes after that phase; the proposed sequence (section C, 2026-11-01) places it after UI-11, and its place relative to UI-12 is not yet decided. UI-15's scope was revised on 2026-11-18 (its entry): it starts after UI-11 and after the brought-forward browser verification of the annotation-label contrast, with any confirmed correction made separately first. UI-11 (PR #32) placed Export in the viewer's header where the viewer sticks, floating elsewhere; its resize-only Export-menu limitation is accepted as a known limitation (UI-11's record). The brought-forward contrast check confirmed the annotation-label issue (UI-14's entry), and its separate correction was approved on 2026-11-21 (section D) and merged in PR #33. UI-15's export boundary was decided on 2026-11-21: the applied material stays the exported colours, and the adaptive grid colour is on screen only (UI-15's entry). UI-15's persistence recovery (clearing both saved entries after an unsupported pair falls back, with no persistent dismissal) and its preview's always-suppressed grid were confirmed on 2026-11-21 (UI-15's entry).
- **Next task: UI-15** (section C, item 11), on `feat/ui-15-material-presets`: its next step is in its entry ("Next action"). UI-14 remains the final validation task (item 12). UI-12's position stays undecided until the user approves a sequence.

### Plan-change log

The plan-change log is kept in [`ui-redesign-history.md`](ui-redesign-history.md).

## F. Completion record

Not completed. When the whole redesign is finished, record here: the completion date, the final validation performed, the final commit or PR, and any explicitly deferred items that remain outside the completed scope. Keep this document afterwards as project history.

## G. Reference: approved requirements

The sections below are the approved requirements, retained unchanged from the original roadmap. Section C maps their "Stage N" references to task IDs; where section C or the plan-change log records a later approved decision, that decision applies.

The current maximum numeral size is 128 digits (99 tiers), established in UI-07; earlier 500-digit references are historical.

UI-15's revised scope (2026-11-18; approved design, not implemented) supersedes these historical statements, which stay below as first written: §2's "Customizable background and glyph colours, including alpha", a description of the application before UI-15; §4.7's "Preserve existing settings and customization options", where a saved colour pair is incomplete, invalid or contains a translucent value, which then falls back to the complete Limestone pair with a user-visible notice; §8 Stage 6's "Existing user customizations are not silently discarded", to the extent that it conflicts with that opaque-only fallback; and §9's "Preserve grid, background colour, glyph colour, and theme functionality", insofar as it implies continued support for translucent materials. Material colour presets, listed in §10 as an optional idea that is not approved, were approved as UI-15's original scope on 2026-11-01; that listing is historical and superseded. Details are in UI-15's entry (section C).

## 2. Project Context

MayaStack is a React and TypeScript application built with Vite and Tailwind CSS. It converts numeric input into a visual representation of Mayan numerals.

Existing functionality includes:

- Conversion of integers using exact BigInt arithmetic.
- Support for up to 500 significant digits (leading zeros excluded), with raw input text limited to 1,000 characters.
- Number mode and date mode.
- Visual rendering of dots, bars, and the shell-shaped zero glyph.
- Vertical stacks representing base-20 place values.
- An SVG-based numeral renderer.
- SVG and PNG export.
- Light, dark, and system theme choices.
- Customizable background and glyph colours, including alpha.
- An optional grid, rendered inside the exported SVG.
- Zoom controls, keyboard shortcuts, and a scrollable numeral viewport.
- Responsive layouts and automated tests.

The redesign must build on this functionality rather than replace it with a separate implementation.

### Important domain distinction

The current date mode converts the Gregorian day, month, and year components independently into base-20 numerals. It is a component-wise numerical representation of a Gregorian date, not a historical Mayan calendar conversion.

It does not calculate or display a Mayan Long Count date. It must not be described as a Long Count converter or expanded into a calendar implementation as part of this redesign.

This mode remains part of the intended product unless a later, explicitly approved decision changes it. Whether it needs clearer explanatory text or a short note in the UI, so users understand what the representation means, is to be investigated (see Stage 7).

A proper Long Count conversion may be added later as a separate mode. It is deferred until after the current redesign and requires its own research, specification, and acceptance criteria (see Section 10.1).

## 3. Design Direction

### 3.1 Overall approach

Use the first design-reference concept as the primary layout reference, with selected visual ideas from the other concepts.

The intended result is a clean, modern conversion workspace that makes the input, mathematical representation, and visual result easy to understand.

The design should feel distinctive without becoming a dense historical research interface.

Prioritize:

- Clear information hierarchy.
- A prominent, readable numeral viewer.
- A straightforward input and conversion workflow.
- Useful mathematical context without overwhelming the user.
- Accessible controls and readable contrast.
- Consistent light and dark themes.
- Responsive behavior across desktop, tablet, and mobile.
- Reuse of the existing conversion and rendering logic.

Design-reference concepts and generated HTML are visual references, not production-ready implementations. Do not copy their logic, export implementations, mock data, or unsupported functionality.

The `design-reference/` directory is local and gitignored. It is not part of the repository, and this roadmap must remain understandable without it. Do not commit design-reference assets or change `.gitignore` for them.

### 3.2 Workspace layout

The preferred desktop direction is a two-column workspace:

- **Input and breakdown area:** numeric or date input, conversion controls, and the mathematical breakdown.
- **Numeral viewer:** a prominent vertical glyph stack, viewer controls, and accessible export actions.

The layout should adapt naturally to smaller screens. On mobile, the input, breakdown, and viewer must remain usable without horizontal overflow.

The final component boundaries and responsive breakpoints should be determined after inspecting the existing application.

Do not introduce a third permanent inspector panel or a dense multi-pane research interface without separate approval.

### 3.3 Visual language

Use a restrained visual identity inspired by obsidian, ceremonial gold, jade, and warm parchment.

These are design directions, not permission to apply every proposed colour everywhere. Define semantic design tokens and validate them for both themes before applying them across the application.

Requirements:

- Maintain accessible text and control contrast.
- Use dark foreground text on bright gold controls where necessary to meet contrast requirements.
- Ensure input boundaries and selected states remain distinguishable.
- Avoid undefined or inconsistent utility classes.
- Keep light and dark themes intentionally designed rather than treating one as an inversion of the other.
- Use one display font for selected headings and system fonts for interface text and numeric content.
- Avoid unnecessary external font dependencies.
- Keep the overall interface approachable and functional rather than overly ceremonial.

The glyphs must use one consistent glyph colour. Do not introduce separate shell, dot, or bar colours as part of the redesign.

### 3.4 Shape and decoration

Use borders, spacing, typography, and restrained colour to establish hierarchy.

Do not impose a universal zero-radius rule or add decorative framing that reduces usable space or readability.

Any visual decoration must not interfere with the numeral, its interpretation, keyboard interaction, or export output.

### 3.5 Component architecture

The redesign is not required to preserve existing React component boundaries where those boundaries no longer serve the intended interface. New components may be created, and existing components refactored, split, or combined, and data flow adjusted, when the requirements justify it.

However:

- Inspect the existing architecture before deciding to refactor.
- Prefer cohesive components with clear responsibilities over unnecessary fragmentation.
- Reuse existing conversion, rendering, and export logic where appropriate.
- Avoid duplicating numerical or rendering logic.
- Preserve public behavior, accessibility, responsive behavior, and export correctness unless a change is explicitly approved.
- Include appropriate regression tests for architectural changes.
- Keep changes reviewable and limited to the current task.

This principle removes artificial restrictions on implementation. It does not authorize a wholesale rewrite without justification.

## 4. Approved Product Decisions

The following decisions have been agreed for the redesign.

### 4.1 Initial state and Clear

- Number mode starts at `0`, and the numeral viewer initially renders the zero glyph.
- Clear resets Number mode to `0`.
- Date mode keeps its existing date-picker clear behavior.
- The user may temporarily empty the number field while editing. While the field is empty or invalid, there is no valid numeral result to render or export.
- Zero counts as one significant digit.
- Reset behavior must not leave stale breakdown or viewer state.

This intentionally changes current behavior, which starts with an empty number field. Existing tests that assert an initially empty input or an absent initial Export (for example, `HomeView.test.tsx` "renders no glyphs while the input is empty" and "offers Export exactly while there is a result to export") must be updated deliberately in Stage 3, not weakened.

### 4.2 Random number generation

Provide a Random action that generates a valid positive integer with a randomly selected significant-digit length between 1 and 500, inclusive.

Requirements:

- Do not use JavaScript `Number` for large integer generation.
- Use BigInt-compatible logic or another exact approach.
- Do not produce leading zeros.
- Ensure the selected length corresponds to the actual significant-digit count.
- Keep generated values within the application's supported input constraints.
- Preserve the current conversion and rendering correctness.

The exact random-generation implementation should be selected after inspecting existing validation and input handling.

### 4.3 Stepper and presets

Provide controls for incrementing and decrementing the numeric value.

The proposed preset increments are:

- 1
- 5
- 20
- 400
- 8,000

Also provide a custom increment.

Requirements:

- The supported range is `0` through `10^500 - 1`.
- Disable an action when the proposed step would cross a boundary. Do not clamp the result.
- Disable stepping while the number input is empty or invalid.
- A custom increment must be a positive integer within the supported 500-significant-digit limit.
- Validate the input and custom increment using the existing validation approach (`validateNumberInput`).
- Preserve exact integer arithmetic.
- Stepping produces a canonical value without leading zeros.
- Communicate disabled states, and the reason for them, accessibly.
- Avoid silently rounding or coercing user input.

The preset list and custom increment controls should be easy to use without dominating the workspace.

### 4.4 Significant-digit count

Display the number of significant digits in the current value.

Leading zeros must not inflate the count. Zero itself counts as one digit.

The count must remain correct for values up to the supported 500-digit limit.

### 4.5 Mathematical breakdown

Provide a compact breakdown of the current number into its base-20 place-value contributions.

The existing expanded notation (`toBase20String(digits, 'expanded')`, shown by `Base20Display`) is the initial reference. It writes every power explicitly and includes zero-valued tiers, for example:

`3 × 20² • 0 × 20¹ • 2 × 20⁰`

The actual terms must be calculated from the current input using exact arithmetic.

Requirements:

- Show a compact representation by default.
- Keep explicit powers and zero-valued tiers; they correspond to rendered tiers.
- Allow the user to reveal exact decimal contributions on demand. Do not expand them by default.
- Keep the exact-contribution view bounded, scrollable, and keyboard-accessible for large values (up to 385 tiers).
- Provide an expanded formula view.
- Include a Copy Formula action that produces a defined plain-text format (no HTML markup).
- Give clear feedback when copying succeeds and when clipboard writing fails or is unavailable.
- Ensure copied content is derived from the current conversion, not stale UI state.
- Keep the breakdown synchronized with input changes and reset actions.
- Do not convert the breakdown into a second, independent numerical implementation.

The existing `getPlaceValues` utility may be useful, but inspect its behavior and tests before deciding how to integrate it.

### 4.6 Zero glyph

Keep the existing shell-shaped zero glyph.

An alternative zero glyph is deferred until suitable artwork, source attribution, licensing, and rendering requirements have been reviewed.

Do not add an alternative zero style in this redesign.

### 4.7 Display preferences

Remember the user's display preferences across sessions.

The intended preferences include:

- Theme.
- Background colour.
- Glyph colour.
- Exportable grid visibility.
- Screen-only tier guides.
- Screen-only annotation visibility, if the annotation feature is implemented.

Current behavior: the application offers light, dark, and system theme choices. Theme and grid visibility are persisted today; background and glyph colours are not. Colour persistence is a planned improvement.

Stage 6 owns the common persistence mechanism. Stages 5 and 6 must not introduce competing persistence implementations.

Inspect the existing settings context and persistence behavior before designing the storage changes.

Requirements:

- Preserve existing settings and customization options.
- Validate persisted values before applying them.
- Handle missing, invalid, or outdated stored preferences safely.
- Avoid theme flashes or inconsistent initial rendering.
- Keep preferences consistent across components.
- Do not introduce a new persistence dependency unless justified.

### 4.8 Typography

Use one display font for selected headings and system fonts for the interface and numeric content.

Avoid adding multiple font families solely to reproduce a mockup.

Typography must remain readable, responsive, and consistent across themes.

### 4.9 Educational explanations

Add concise explanations that help users understand the application's actual functionality.

Potential topics include:

- How positional base-20 notation works.
- How dots and bars represent digit values.
- How the shell glyph represents zero.
- How to read the vertical stack.
- What the mathematical breakdown represents.
- How the current date mode works.

Explanations must describe implemented behavior accurately. Historical, archaeological, calendrical, or astronomical claims require reliable sources and must not be invented to make the interface feel more authentic.

## 5. Viewer, Grid, Guides, and Annotations

### 5.1 Exportable grid

Keep the existing grid as an independent, user-controlled display setting.

The grid is part of the SVG numeral rendering and must remain exportable when enabled.

Do not remove it or silently replace it with tier guides.

Known limitation, for future review: the grid's `<rect>` (`SvgGrid.tsx`) sets its width and height with CSS `calc()` in SVG attributes and uses a fixed pattern id and stroke colour. Browsers render it, but non-browser SVG renderers may not. This is not part of Stage 0 or any other stage unless separately scoped.

### 5.2 Screen-only tier guides

Add optional guides that help users distinguish the vertical place-value tiers.

These guides are separate from the exportable grid.

Requirements:

- Guides must not alter the underlying numeral data or glyph rendering.
- Guides should remain aligned with the numeral when zooming or scrolling.
- Guides must not be included in SVG or PNG exports.
- Guides must not interfere with pointer interaction, keyboard navigation, or screen-reader accessibility.
- The user must be able to toggle them independently from the exportable grid.

### 5.3 Screen-only annotations

Evaluate a restrained annotation option to help users understand the rendered stack.

Annotations may identify tier positions or explain the current representation, but must not introduce unsupported historical claims.

Requirements:

- Annotations must remain outside the exported SVG whenever possible.
- They must not alter the exported numeral, grid, or colours.
- They must remain aligned when zooming and scrolling.
- Their visibility must be independently controllable if implemented.
- Avoid cluttering the default viewer.

The precise annotation design should be validated against the existing renderer before implementation.

## 6. Export and Rendering Requirements

The existing SVG-based rendering and export pipeline is a core part of the application and must be preserved.

Requirements:

- Exported SVG and PNG output must accurately represent the current numeral.
- Exported output must respect the intended background colour, glyph colour, and exportable grid setting.
- Screen-only tier guides and annotations must not leak into exported files.
- Export output must not depend on viewport zoom or scroll position.
- Preserve the existing export functionality and supported file formats.
- Avoid SVG techniques that introduce rendering inconsistencies across browsers or image-conversion tools.
- Validate exported files directly where appropriate, rather than relying only on screenshots of the application.
- Keep the renderer as the source of truth for glyph output.
- Keep Export reachable even when the numeral result is off-screen. Retain the existing tests for this (`MayanExportPanel.test.tsx` "offers Export for the largest number even while the result is off-screen" and the end-to-end test "offers Export for the largest number wherever the page is scrolled") unless an explicitly approved later decision changes this behavior.

Do not replace the existing renderer with mock glyphs or implement a separate export-only numeral renderer.

## 7. Accessibility and Responsive Behavior

Accessibility and responsiveness are requirements for every stage, not a final polish task.

Requirements:

- Maintain semantic HTML and accessible control names.
- Support keyboard interaction and visible focus indicators.
- Preserve and test existing keyboard zoom controls.
- Communicate disabled, selected, and invalid states accessibly.
- Maintain sufficient colour contrast in both themes.
- Respect reduced-motion preferences if transitions or animations are introduced.
- Keep controls usable at narrow viewport widths and browser zoom levels.
- Prevent unnecessary horizontal scrolling.
- Ensure screen-only guides and annotations do not obstruct content or interfere with assistive technology.
- Keep error messages clear and associated with their relevant inputs.

## 8. Implementation Roadmap

Implement the redesign as small, independently reviewable stages.

### Stage 0: Fix Existing Theme Defects

Scope:

- Scope the `.dark` token overrides in `src/index.css` so they apply only under the `.dark` class.
- Give the ThemeSelector's selected option a visible state using existing tokens. Do not create a new colour scale.
- Initialize the intended saved or system theme before first paint. A minimal `index.html` change is permitted for this, consistent with the existing theme validation in `DisplaySettingsContext` (the `theme` storage key; invalid or unreadable values fall back to system).
- Preserve current theme choices and existing preferences.

Correcting the token scoping may visibly change the light theme: it will use the light values already declared in the stylesheet instead of the dark values it currently receives. This is intended.

Acceptance criteria:

- Light and dark themes use their declared values, verified in the compiled CSS or through browser-computed styles. Unit tests that cannot evaluate compiled Tailwind styles are not sufficient on their own.
- The selected theme option is visibly distinct in both themes.
- A saved light or dark theme, and the system theme, render correctly from first paint without an incorrect-theme flash.
- Switching themes works without inconsistent component styling.
- Existing storage-failure behavior is preserved (`DisplaySettingsContext.test.tsx` "without usable storage" tests and the end-to-end test "the app works with default settings when site storage is blocked").
- Relevant tests, type checks, linting, and build checks pass.

No workspace redesign, new design tokens, or unrelated accessibility changes should be introduced in this stage.

### Stage 1: Establish the Design System

Scope:

- Define semantic design tokens.
- Establish accessible light and dark palettes.
- Define typography, spacing, borders, and control states.

Acceptance criteria:

- Tokens are consistently named and used.
- Text and interactive controls meet applicable contrast requirements.
- Existing theme and display settings continue to work.
- No unnecessary dependencies are introduced.
- The design system is documented where appropriate (`docs/DESIGN_SYSTEM.md`).

### Stage 2: Implement the Workspace Layout

Scope:

- Implement the approved responsive two-column workspace.
- Establish clear visual hierarchy between input, breakdown, and viewer.
- Position viewer controls and export actions appropriately.
- Reuse existing application logic and components where practical.

Acceptance criteria:

- Existing number and date modes remain functional.
- The layout adapts to desktop, tablet, and mobile.
- Existing conversion output and export behavior remain correct.
- Export remains reachable when the numeral result is off-screen (see Section 6).
- Keyboard navigation and accessibility are preserved.

### Stage 3: Improve Input Controls

Scope:

- Start at zero and implement Clear-to-zero behavior.
- Add Random generation.
- Add significant-digit count.
- Add preset and custom stepper increments.

Acceptance criteria:

- Zero, small integers, and 500-digit values behave correctly.
- Random generation produces valid values with the selected significant-digit length.
- Stepper actions use exact arithmetic and respect boundaries.
- Invalid input and custom increments are handled consistently.
- Existing input validation and date mode remain intact.
- Tests that assumed an initially empty input are updated deliberately to the approved behavior (Section 4.1).

### Stage 4: Add the Mathematical Breakdown

Scope:

- Add compact base-20 place-value contributions.
- Add on-demand exact decimal contributions.
- Add expanded formula and Copy Formula actions.

Acceptance criteria:

- All terms are derived from the actual input.
- Results remain correct for supported large values.
- The breakdown stays synchronized with the numeral.
- Clipboard actions copy the correct current formula in the defined plain-text format.
- Clipboard failure is reported clearly.
- The exact-contribution view stays bounded, scrollable, and keyboard-accessible for 500-digit inputs.

### Stage 5: Add Viewer Guides and Annotations

Scope:

- Add optional screen-only tier guides.
- Evaluate and implement restrained screen-only annotations.
- Integrate their settings with display preferences, using the Stage 6 persistence mechanism rather than a separate one.

Acceptance criteria:

- Guides and annotations remain aligned during zoom and scrolling, checked at 25%, 100%, and 400% zoom where practical.
- In date mode, guides align correctly with each separate numeral group, whose tier counts may differ.
- They do not alter the numeral or underlying conversion.
- They are excluded from SVG and PNG exports.
- The existing exportable grid remains independently controlled.
- The viewer remains accessible and uncluttered.

### Stage 6: Refine Export and Display Preferences

Scope:

- Review export controls within the redesigned workspace.
- Own the common persistence mechanism for display preferences, and persist the approved preferences, including background and glyph colours.
- Validate preference restoration and theme changes.
- Confirm export output remains consistent.

Acceptance criteria:

- All existing export formats continue to work.
- SVG and PNG output reflect the intended display settings.
- Screen-only elements remain excluded.
- Invalid persisted values are handled safely.
- Existing user customizations are not silently discarded.

If implementation dependencies make a part of this stage necessary earlier, address it within the relevant stage rather than duplicating functionality.

### Stage 7: Add Educational Explanations

Scope:

- Add concise explanations of base-20 notation and glyph reading.
- Explain the current number and date modes accurately.
- Investigate whether the date mode needs a short UI note explaining that it represents the Gregorian day, month, and year separately.
- Use reliable sources for claims that go beyond observable application behavior.

Acceptance criteria:

- Explanations are accurate, concise, and accessible.
- The interface does not claim to implement a Long Count calendar.
- Educational content does not overwhelm the primary conversion workflow.

### Stage 8: Viewer Interaction Polish

Investigate and refine viewer usability once the workspace layout (Stage 2) and viewer guides and annotations (Stage 5) are established. This stage is distinct from the theme fixes in Stage 0.

The existing zoom range (25% to 400%), keyboard zoom controls, and export independence from zoom and scroll remain protected baselines. The viewer already keeps the centred point of the numeral in place when zooming with its controls; verify this behavior before changing it.

Scope:

- Pan and scroll behavior for large numeral stacks.
- Smooth, responsive zoom transitions.
- Keeping the relevant point of the numeral visually anchored during zooming.
- Clearer and more polished viewer controls.
- Ctrl + scroll to zoom, as an interaction option to evaluate rather than a requirement, because it may conflict with browser zoom and trackpad conventions.
- Compatibility with browser zoom, normal page scrolling, trackpads, touch input, and mobile devices.

Acceptance criteria:

- The zoom range and keyboard zoom controls are preserved unless a change is explicitly approved.
- Controls remain keyboard-accessible with visible focus.
- Transitions respect reduced-motion preferences.
- Normal page scrolling and browser zoom are not hijacked.
- The viewer remains usable with touch input and on mobile widths.
- SVG and PNG export output is identical regardless of zoom, panning, or scrolling.

### Stage 9: Final Regression and Polish

Scope:

- Review the complete redesign against this roadmap.
- Resolve integration issues and accessibility gaps.
- Validate the application across supported viewport sizes.
- Review export fidelity and numerical correctness.

Acceptance criteria:

- Relevant unit, integration, and end-to-end tests pass.
- Type checking, linting, and production build pass where supported.
- The 500-digit workflow remains correct.
- Number and date modes work as intended.
- Themes, display preferences, keyboard controls, and exports work together.
- Remaining limitations are documented explicitly.

## 9. Regression Requirements

The following existing behavior must be protected throughout the redesign.

### Numerical correctness

- Use exact BigInt arithmetic for supported integer conversions.
- Preserve support for up to 500 significant digits.
- Do not coerce large integers through JavaScript `Number`.
- Preserve correct base-20 digit extraction and place values.
- Preserve correct zero rendering.
- Do not introduce calendar arithmetic into the current date mode.

### Rendering and export

- Preserve the existing SVG-based numeral renderer.
- Keep glyph rendering consistent across viewer and exported output.
- Keep each digit stack's markup below the 650-byte upper bound enforced by `GlyphStackGroup.test.tsx` ("GlyphStackGroup output size"). This is a regression guard against markup growing with place value, not the measured size of a stack or of the whole SVG. Change it only after separate review.
- Verify SVG and PNG output after relevant changes.
- Ensure zoom, scrolling, guides, and annotations do not change exported numeral content.

### Interaction and settings

- Preserve the existing zoom range of 25% to 400%.
- Preserve keyboard zoom controls.
- Preserve grid, background colour, glyph colour, and theme functionality.
- Maintain responsive behavior and accessible controls.

### Automated tests

Inspect and run the existing tests before making changes.

Add regression tests for new behavior and update tests only when the intended behavior changes. Never weaken or delete a test merely to make a change pass.

Do not claim that a test, build, or manual check passed unless it was actually run and its result was verified.

## 10. Explicit Non-Goals and Deferred Features

The following are outside the current redesign scope unless separately approved:

- A proper Mayan Long Count calendar converter.
- Historical epoch or correlation-constant calculations.
- Astronomical or calendrical calculations.
- Alternative zero glyphs.
- Unsupported historical or archaeological claims.
- A permanent three-panel research interface.
- Unapproved presets, random actions, or other mockup-only features beyond the decisions explicitly listed in this roadmap. Optional ideas that are not approved include material colour presets, Copy SVG code, a separate Date tab, and a tier-count chip.
- A replacement numeral renderer or separate export-only renderer.
- Unnecessary framework, build-tool, or dependency upgrades.
- A complete rewrite of existing conversion logic.
- Unrelated refactoring or feature work.

### 10.1 Future investigation: Long Count date mode

A proper Long Count conversion is deferred until after the current redesign. It requires its own research, specification, acceptance criteria, and explicit approval. Topics to investigate, without deciding the implementation now:

- Verified Long Count units, place values, rollover rules, and conversion conventions.
- Appropriate user input and output representations.
- How a Long Count mode should coexist with the existing component-wise date mode.
- Whether the UI should offer two clearly labelled date-conversion modes.
- Whether the existing glyph renderer can support both modes cleanly, or whether a specialized renderer or data adapter is warranted.
- Historical source verification and explanatory wording.
- Regression coverage for both date modes.

Factual note: the Long Count does not follow strict base-20 place values. The k'in position counts individual days from 0 to 19, and a tun consists of 18 uinals of 20 days each, giving 360 days, not 20² = 400. Do not describe 360 as the maximum value of a day component. The full rules must be researched and verified before implementation.

## 11. Workflow and Change Control

Follow the repository's `CLAUDE.md` instructions for all implementation work.

This roadmap must be committed to the repository before Stage 0 implementation begins, so that every stage works from a versioned source of truth.

For each stage:

1. Inspect the current repository state and relevant implementation.
2. Verify existing behavior and tests before changing code.
3. Confirm the requested scope and identify any conflicts or uncertainties.
4. Implement only the explicitly requested stage.
5. Run relevant tests and validation.
6. Review the diff for unrelated changes, regressions, accessibility issues, and export inconsistencies.
7. Report changed files, validation results, limitations, and Git status.
8. Stop and wait for review before proceeding to the next stage.

Do not commit, push, merge, create pull requests, deploy, or perform production-changing operations without explicit user authorization.

Preserve existing user changes and unrelated work.

### 11.1 Revising this roadmap

This roadmap is an evolving plan, not a rigid implementation contract.

- Implementation findings may justify revising stage boundaries, ordering, dependencies, scope, or acceptance criteria.
- A stage may be split, combined, expanded, reduced, or substantially redesigned when evidence from implementation or testing supports it. The mathematical breakdown and the numeral viewer and layout are examples of areas whose architecture and presentation may evolve after integration.
- When proposing a material change, explain the evidence, expected benefits, risks, and testing implications.
- Significant scope changes, or changes to approved product behavior, must be presented to the user for approval before implementation.
- Small implementation adjustments within an approved stage, such as component-level design decisions, may be made without treating each one as a new product decision.
- After an approved change, update this roadmap and the status table so they reflect the actual plan.

These rules operate within the task-scope and safety rules in `CLAUDE.md`, which continue to apply.
