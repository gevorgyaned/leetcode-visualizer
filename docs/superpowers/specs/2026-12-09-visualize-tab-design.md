# Visualize Tab — Design

Builds on `2026-12-09-chrome-extension-design.md` and the DOM notes in the user's doc
"LeetCode Visualizer Extension: Adding a Tab to the Problem Page".

## Intent
Make the extension feel native: a **Visualize** tab next to Description / Editorial / Solutions,
drawing the current test case, updating live as the Testcase editor changes. Keep the floating
button only as a fallback when LeetCode's layout isn't found.

## What we know about LeetCode's page (from the doc)
- Panels use flexlayout-react: `.flexlayout__layout` › `.flexlayout__tabset` ›
  `.flexlayout__tabset_tabbar_inner_tab_container` › `.flexlayout__tab_button`
  (`--selected` / `--unselected`, `data-layout-path="/ts0/tb1"`). Content panes are
  absolutely positioned `.flexlayout__tab` siblings (`data-layout-path="/ts0/t0"`), hidden ones `display:none`.
- Don't touch React's layout model or hide React's panes; inject into the DOM and re-inject
  via MutationObserver after re-renders and SPA navigation.
- Find the left tabset by the "Description" tab text, not by path. Avoid hashed/Tailwind classes.
- Problem data: `POST /graphql` by `titleSlug` (same origin) → `metaData` (param names and types),
  `exampleTestcaseList` (one arg per line), `topicTags`.
- Testcase: one `[contenteditable]` per parameter; `.cm-content` holds the raw source.
- Theme: `<html class="light|dark">`.

## Approaches
1. **Tab with floating fallback (chosen).**
2. Tab only — simpler, but disappears if the layout changes.
3. Floating panel only, plus type detection and live updates.

## Design
- **Types decide the kind.** `TreeNode` → tree; `Node` (Clone Graph) → graph; `integer[][]` → graph
  when topic tags include a graph tag or the name looks like edges/graph; other types are not offered.
  Without metadata, fall back to the existing name/shape guess.
- **Inputs:** selection → Testcase editors (values zipped with parameter names) → examples from
  `exampleTestcaseList` (fallback: `<pre>` Input lines).
- **Tab:** clone a native tab button into the Description tabset's tab container; on click, mark it
  selected, lay an overlay (Shadow DOM) over that tabset's visible pane, following it with a
  ResizeObserver; a native tab click restores the classes we changed and removes the overlay.
- **Fallback:** if no Description tabset appears within 5 s on a problem page, show the floating button.
- **Live:** while the view is open and showing a Testcase value, input in the Testcase editor
  re-reads it (debounced) unless the user has edited the panel's own input box.
- **Theme:** dark palette when `<html>` has class `dark`.

## Non-goals
Rendering other types (linked lists, grids); Web Store; Firefox.
