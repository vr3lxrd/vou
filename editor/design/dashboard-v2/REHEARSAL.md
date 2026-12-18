# Rehearsal: vou-editor-v2

Gold: `linear` (wide hero: a sidebar window inset at the top and sides, off the bottom, realistic fidelity), with the in-place cell edit from `table-edit` (ring inside the cell, select-all before overwrite, the total rolls a beat after commit). What changed: vou's tokens (the blue #1a5fb4, green #1b7f3b and red #c62828 from v1), a pipeline sidebar, a decision table with SE/ENTÃO group bands, and a live simulation inspector.

Beats: 1. canal app → loja (the match slides to row 2, the pipeline step and taxa roll) … 2. edit row 2's result, 0.10 → 0.095 … 3. Enter: taxa rolls, the test case "prime na loja" fails in place, the toolbar shows 5/6 and the file gets its unsaved dot (payoff, held about 2s) … 4. ⌘Z undoes it, canal goes back to app. The loop runs about 13s and ends on its opening frame.

Captured: wide (1080×548) and 390 (compact 358×336); light theme; poster under reduced motion at both widths; the loop as contact sheets at 700ms (wide) and 1000ms (compact).

Gate: `rehearsal passed` on both loops (wide and 390).

Film:
- `near-tangent` (hit band vs cell, cell vs cell) → rows draw their rule as an inset shadow and the cells stretch to the row → fixed.
- `tight stack` (SE/ENTÃO band over the header row) → the band's box no longer reads as a text line (7px base font, the label sized on its own span) → fixed; the band and the header are 28/32px rows, with no stacked text.
- `uneven inset` (the group row) → the SE band starts at the # column → fixed.
- `framing` in compact (a window narrower than tall) → the compact stage is now 358×336 and the window shows at least a square → fixed.
- `jump` (the cell's width at undo) → the cell value rolls (`Roll`) → fixed.
- `loop seam` (`val`) → cleared after commit → fixed.
- `steps in its box` (the selection) → `will-change: transform` on the cell text → fixed.
- Coverage reports `inconclusive` (sampling gaps of 28 to 48ms on this machine); the gate still passed.

Review: no separate fresh-eye review (`references/review.md`) was run.

Assumptions: the app runs in a browser, but it is framed as a sidebar app window because the browser chrome adds nothing to the proposal. Lucide icons (14px, 1.75 stroke) stand in for the set the analysis proposes (Material Symbols). The type is Inter/system, not the v1's Roboto.

Unresolved: in both widths, the cursor waits over row 3 (`output.taxa`) while typing, as `table-edit` does: it stands off the digits but not on empty surface.

Not checked: the dark theme (not asked for); the 50ms frame-by-frame pass of each press and of the loop seam; and Safari or Firefox (headless Chrome only).
