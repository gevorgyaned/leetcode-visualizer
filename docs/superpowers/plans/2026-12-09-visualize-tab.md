# Visualize Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the floating panel with a native-looking Visualize tab (floating button as fallback), driven by LeetCode's parameter types, with live updates and dark mode.

**Architecture:** Pure metadata/candidate logic in `src/core`; the extension splits into `view.ts` (visualizer UI in a shadow root), `tab.ts` (tab + overlay), `floating.ts` (fallback), `meta.ts` (GraphQL fetch), `scan.ts`, `content.ts` (orchestration).

**Tech Stack:** as before.

**Spec:** `docs/superpowers/specs/2026-12-09-visualize-tab-design.md`

## Global Constraints
- No React-model changes, never hide React's panes; only classes we flipped are restored.
- No extra manifest permissions.
- Metadata fetch failure must leave the extension fully working with heuristics.

## Review Focus
1. Clicking the tab that was selected before Visualize → it shows again (our class flip undone).
2. SPA navigation to another problem → tab re-injected once (no duplicates), metadata refetched for the new slug.
3. Multi-parameter problem where only one param is a tree (e.g. `root`, `targetSum`) → only `root` offered.
4. Splitter drag / window resize → overlay follows the pane.
5. Layout never found → floating button after 5 s; layout found later → floating button hidden.

---

### Task 1: Parameter types and test-case candidates (core)

**Files:** Create `src/core/problem.ts`; Test `src/core/problem.test.ts`

**Produces:**
- `interface Param { name: string; type: string; kind: 'tree' | 'graph' | null }`
- `parseParams(metaData: string, topicTags: string[]): Param[]` — invalid JSON → `[]`.
- `candidatesFromValues(values: string[], params: Param[], source: CandidateSource): Candidate[]` — when lengths match, zip names/kinds and drop `kind: null`; otherwise strict extraction per value with `guessKind`.

- [ ] Tests: TreeNode → tree; `Node` → graph; `integer[][]` + tag `graph` → graph; `integer[][]` named `edges` without tags → graph; `integer[][]` named `matrix` without tags → null; `integer[]` → null; bad JSON → []; zip `['[1,2,null]','22']` with root/targetSum → one candidate `root`, tree; mismatched length → heuristic.
- [ ] FAIL → implement → PASS → commit.

### Task 2: Extension rework

**Files:** Create `src/extension/{view,tab,floating,meta}.ts`; Modify `scan.ts`, `content.ts`, `panel.css`; Delete `panel.ts`; Fixtures `tests/fixtures/problems/flexlayout.html`; Modify `tests/extension-check.cjs`.

- `fetchProblem(slug): Promise<{ params: Param[]; examples: string[] } | null>` (meta.ts), cached per slug.
- `createView(container: HTMLElement, opts: { onClose?: () => void }): View` with `View.show(candidates: Candidate[])`, `View.refreshFrom(candidates)` (keeps the chosen name when present; skips when the user typed in the box), `View.destroy()`.
- `scanPage(doc, exclude, problem | null): Candidate[]`.
- tab.ts `ensureTab(ctx): boolean` (true when the Description tabset exists), overlay management.
- floating.ts `ensureFloating(ctx, visible: boolean)`.

- [ ] Browser checks against a flexlayout fixture: tab injected once; click → overlay over the pane with the tree; click Description → overlay gone, Description `--selected`; click Visualize then the previously selected tab → that tab `--selected`; resize pane → overlay follows; typing in fixture Testcase editor updates drawing; dark class → dark background; fixture without layout → floating button after 5 s; existing floating checks still pass.
- [ ] Commit.
