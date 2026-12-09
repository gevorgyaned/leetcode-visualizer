# Chrome Extension — Design

## Intent
Visualize your own LeetCode test case without copying it to the site: a button on the
problem page opens a panel that draws the current test case. Chrome only, loaded unpacked
in developer mode.

## Constraints
- LeetCode's DOM is unknown to us (Cloudflare blocks automated inspection) and changes
  without notice. Reading must degrade gracefully: selection → editable areas → examples →
  manual paste.
- Reuse `src/core` and the SVG renderers; the site keeps working unchanged.
- Manifest V3, matches `https://leetcode.com/problems/*` only, no extra permissions.

## Approaches
1. **Second Vite build target in the same repo (chosen).** `dist-extension/` folder, reuses code directly.
2. CRXJS Vite plugin — HMR, but extra dependency lagging Vite 8.
3. Separate repo — duplication for no gain.

## Design
- Floating "Visualize" button, bottom-right (layout-independent).
- Panel in Shadow DOM: candidate list, editable input, tree/graph switch, graph options,
  drawing, Refresh, Close; draggable header, resizable.
- `src/core/candidates.ts` (pure, tested): extracts array literals from text with their
  `name =` label; strict mode for editable areas (every non-empty line must be a lone
  value) so the solution editor's code is ignored; kind guessed from name, then shape.
- Shared draw logic extracted from the site's `main.ts` into `src/ui/draw.ts`.

## Non-goals
Live sync while typing in LeetCode's editor, Web Store, Firefox.

## Left to the builder
Panel styling (match the site), icon artwork, exact DOM selectors for editable areas and examples.
