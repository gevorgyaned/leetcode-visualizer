# LeetCode Visualizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A GitHub Pages site that renders LeetCode binary-tree and graph inputs as SVG, live as you type.

**Architecture:** DOM-free core (`src/core`: parsers + tree layout, unit-tested) and a thin UI (`src/ui`: SVG rendering, d3-force graph layout, URL state). Vite builds static files; a GitHub Actions workflow deploys `dist/` to Pages.

**Tech Stack:** Vite, TypeScript (strict), Vitest, d3-force, d3-drag/d3-selection.

**Spec:** `docs/superpowers/specs/2026-12-08-leetcode-visualizer-design.md`

## Global Constraints
- Core files import nothing from the DOM or d3 (extension reuse).
- Vite `base: './'` so the site works under `/<repo>/` on Pages.
- Only runtime deps: `d3-force`, `d3-selection`, `d3-drag`.
- Parse errors are thrown as `ParseError { message: string; index: number }` (index into the input string).

## Review Focus
1. Empty inputs `[]` / blank text → empty canvas, no error (Task 2, 3 tests).
2. Whitespace/newlines anywhere in input, trailing commas absent → parse fine (Task 2 test).
3. Trailing `null`s in tree arrays `[1,null,2,null,null]` → ignored (Task 2 test).
4. Graph with isolated node referenced only in adjacency list index (e.g. `[[],[0]]`) → node 0 and 1 both shown (Task 3 test).
5. Self-loops / duplicate edges `[[0,0],[0,1],[0,1]]` → render without crash; duplicates kept once for undirected (Task 3 test).

---

### Task 1: Scaffold + Pages deploy

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `.gitignore`, `.github/workflows/deploy.yml`, `README.md`

- [ ] Step 1: Init Vite vanilla-ts project files manually; scripts `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`).
- [ ] Step 2: Workflow: on push to `main` → `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (`dist`), `actions/deploy-pages`.
- [ ] Step 3: Run `npm run build` → `dist/index.html` exists.
- [ ] Step 4: Commit `chore: scaffold vite + pages deploy`.

### Task 2: Tree parser + layout

**Files:** Create `src/core/types.ts`, `src/core/lexer.ts`, `src/core/tree.ts`; Test `src/core/tree.test.ts`

**Interfaces — Produces:**
- `class ParseError extends Error { index: number }` (types.ts)
- `parseValueArray(input: string): unknown` (lexer.ts) — JSON-like array parser accepting `null`, numbers, strings, nested arrays; throws ParseError with char index.
- `interface TreeNode { id: number; val: string; left: TreeNode|null; right: TreeNode|null }`
- `parseTree(input: string): TreeNode | null`
- `interface PositionedNode { id: number; val: string; x: number; y: number }`
- `layoutTree(root: TreeNode|null): { nodes: PositionedNode[]; edges: [number, number][]; width: number; height: number }` — in-order index for x (unit spacing), depth for y.

- [ ] Step 1: Tests:
  - `parseTree("[1,2,3,null,4]")` → root 1, left 2, right 3, `2.right.val === "4"`.
  - `parseTree("[]")` and `parseTree("  ")` → `null`.
  - `parseTree("[1,null,2,null,null]")` → root.right.val `"2"`, no extra nodes.
  - `parseTree("[1,\n 2 ]")` parses.
  - `parseTree("[1,2,")` throws ParseError with `index === 5`.
  - `parseTree("[null,1]")` → `null`.
  - `layoutTree` on `[1,2,3]`: node 2 x < node 1 x < node 3 x; y of 2 and 3 equal and > y of 1; 2 edges.
- [ ] Step 2: `npx vitest run src/core/tree.test.ts` → FAIL.
- [ ] Step 3: Implement (LeetCode BFS queue construction).
- [ ] Step 4: Tests PASS. Commit `feat(core): tree parser and layout`.

### Task 3: Graph parser

**Files:** Create `src/core/graph.ts`; Test `src/core/graph.test.ts`

**Interfaces — Consumes:** `parseValueArray`, `ParseError`. **Produces:**
- `interface Graph { nodes: string[]; edges: { from: string; to: string; weight?: string }[]; format: 'edges' | 'adjacency' }`
- `parseGraph(input: string, directed: boolean): Graph`

Detection: if every inner array has length 2 or 3 → `edges`; otherwise `adjacency`. Optional third arg forces it: `parseGraph(input, directed, format?: 'edges'|'adjacency')`.

- [ ] Step 1: Tests:
  - `"[[0,1],[1,2]]"` → format `edges`, nodes `["0","1","2"]`, 2 edges.
  - `"[[0,1,5]]"` → edge weight `"5"`.
  - `"[[1,2],[0],[0]]"` → format `adjacency`, nodes `["0","1","2"]`, undirected → 2 edges.
  - `"[[],[0]]"` with format forced `adjacency` → nodes `["0","1"]`, 1 edge.
  - `"[[0,0],[0,1],[0,1]]"` undirected → 2 edges (self-loop kept, dup removed); directed → 3 edges.
  - `"[]"` → no nodes. `"[1,2]"` → throws ParseError.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Commit `feat(core): graph parser`.

### Task 4: UI — input panel, SVG rendering, URL state

**Files:** Create `src/ui/renderTree.ts`, `src/ui/renderGraph.ts`, `src/ui/urlState.ts`, `src/ui/style.css`; Modify `src/main.ts`, `index.html`; Test `src/ui/urlState.test.ts`

**Interfaces — Produces:**
- `interface AppState { kind: 'tree'|'graph'; input: string; directed: boolean; format: 'auto'|'edges'|'adjacency' }`
- `encodeState(s: AppState): string` / `decodeState(hash: string): AppState | null` (URL hash, `URLSearchParams`).
- `renderTree(svg: SVGSVGElement, root: TreeNode|null): void`
- `renderGraph(svg: SVGSVGElement, g: Graph, directed: boolean): () => void` (returns stop fn for simulation)

- [ ] Step 1: Test round-trip `decodeState(encodeState(s))` equals `s`, including input with `#`, `&`, newlines; `decodeState("")` → `null`.
- [ ] Step 2: FAIL → implement → PASS.
- [ ] Step 3: UI: textarea, kind toggle, directed checkbox + format select (graph only), error line showing message and a caret at `index`, "Copy link" button. Re-render on `input` (debounce 150ms), update `location.hash` via `history.replaceState`. Graph: d3-force (link, charge, center), draggable nodes, arrow markers when directed, weight labels at edge midpoints. Tree: scale layout into viewBox.
- [ ] Step 4: `npm run build` passes; Playwright screenshot of `npm run preview` with `#kind=tree&input=[1,2,3,null,4]` and a graph case shows nodes. Commit `feat(ui): live tree and graph visualizer`.

### Task 5: Publish

- [ ] Step 1: Create public GitHub repo `leetcode-visualizer`, push `main`.
- [ ] Step 2: Enable Pages with source "GitHub Actions" (`gh api -X POST repos/{owner}/leetcode-visualizer/pages -f build_type=workflow`).
- [ ] Step 3: Workflow run succeeds; site URL responds 200.
