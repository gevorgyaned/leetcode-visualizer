# LeetCode Visualizer — Design

## Intent
Make it fast to *see* LeetCode tree and graph inputs while checking your own test cases.
Paste the input exactly as LeetCode writes it, see the structure instantly. Ship as a
GitHub Pages site first; keep the core reusable for a browser extension later.

## Goals
- Binary tree from level-order array: `[1,2,3,null,4]`.
- Graph from edge list `[[0,1],[1,2]]` (optional weight as 3rd element) or adjacency
  list `[[1,2],[0],[0]]`, auto-detected; directed/undirected toggle.
- Live re-render on typing; clear parse errors pointing at the problem.
- Input encoded in URL so a link reproduces the test case.

## Non-goals (v1)
Linked lists, matrices/grids, tries, step-through execution of user code, the extension.

## Anti-goals
Heavy UI framework or dependencies that make the core hard to lift into an extension.

## Approaches
1. **Vite + TypeScript, GitHub Actions → Pages (chosen).** Build step, but typed parsers,
   unit tests (Vitest), core reusable in an extension.
2. Plain HTML/JS, no build. Simplest deploy; poor reuse and testing.
3. React + Cytoscape. Heavier than needed for trees and small graphs.

## Design
- `src/core/` — pure, DOM-free: `parseTree`, `parseGraph`, `layoutTree`, types. Unit-tested.
- `src/ui/` — SVG rendering, input panel, URL state. Graph layout via `d3-force`, draggable nodes.
- Deploy: GitHub Actions workflow builds and publishes `dist/` to Pages. Public repo
  `leetcode-visualizer`.

## Left to the builder
Visual styling, exact tree layout algorithm (any non-overlapping top-down layout),
error message wording.
