# Chrome Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Manifest V3 Chrome extension that draws the current LeetCode test case in an on-page panel.

**Architecture:** Pure candidate extraction in `src/core`; drawing logic shared with the site via `src/ui/draw.ts`; a content script mounts a Shadow DOM panel. A second Vite config builds `dist-extension/`.

**Tech Stack:** Vite 8 (IIFE lib build), TypeScript, Vitest, Playwright for the browser check.

**Spec:** `docs/superpowers/specs/2026-12-09-chrome-extension-design.md`

## Global Constraints
- Manifest V3; `content_scripts.matches: ["https://leetcode.com/problems/*"]`; no `permissions`.
- Panel styles live only inside the shadow root; nothing added to LeetCode's global CSS except the host element.
- Site (`npm run build`, Pages deploy) unchanged in behaviour.

## Review Focus
1. Solution code editor contains `[0]*n` / `nums[i]` → not offered as a candidate (Task 1 strict-mode test).
2. Strings containing brackets `["a]b"]` → bracket matching not fooled (Task 1 test).
3. Nothing found on the page → panel opens with an empty input and a hint to select or paste (Task 3 browser check).
4. LeetCode SPA navigation to another problem → button still present (content script is mounted once on document_idle; button lives on `document.body`) — Task 3 check that re-mount is idempotent.
5. Panel dragged off-screen → clamped inside the viewport (Task 3).

---

### Task 1: Candidate extraction

**Files:** Create `src/core/candidates.ts`; Test `src/core/candidates.test.ts`

**Interfaces — Consumes:** `parseValueArray` (lexer.ts). **Produces:**
- `type CandidateSource = 'selection' | 'testcase' | 'example'`
- `interface Candidate { name?: string; input: string; source: CandidateSource; kind: 'tree' | 'graph' }`
- `extractCandidates(text: string, source: CandidateSource, opts?: { strict?: boolean; name?: string }): Candidate[]`
- `guessKind(name: string | undefined, input: string): 'tree' | 'graph'`
- `mergeCandidates(lists: Candidate[][]): Candidate[]` — concat in priority order, dedupe by `input` (whitespace-stripped), first wins.

Rules: scan for `[`, match brackets skipping quoted strings, keep only outermost literals that `parseValueArray` accepts. Label = `(\w+)\s*=\s*` immediately before on the same line; else `opts.name`. Strict: every non-empty line must be a single value (array literal, number, quoted string, true/false), otherwise return `[]`. guessKind: name `/^root\d*$|tree/i` → tree; `/edge|graph|adj|prereq|connection|road|flight|times|pairs/i` → graph; else any nested array → graph, else tree.

- [ ] Step 1 tests:
  - `extractCandidates('Input: root = [3,9,20,null,null,15,7]', 'example')` → one, `name: 'root'`, `kind: 'tree'`.
  - `'n = 3, edges = [[0,1],[1,2]]'` → one, name `edges`, kind graph.
  - `'[1,2]\n[[0,1]]\n5'` strict → two candidates.
  - `'dp = [0]*n\nreturn dp[n]'` strict → `[]`.
  - `'["a]b",["c"]]'` → input equals whole string.
  - `'[1,2'` → `[]`.
  - guessKind: `('nums','[1,2]')` tree; `(undefined,'[[1],[0]]')` graph; `('root','[[1]]')` tree.
  - mergeCandidates dedupes `[1, 2]` vs `[1,2]` keeping the first.
- [ ] Step 2 FAIL → Step 3 implement → Step 4 PASS → commit `feat(core): extract test-case candidates from text`.

### Task 2: Shared draw logic

**Files:** Create `src/ui/draw.ts`; Modify `src/main.ts`

**Produces:** `drawState(svg: SVGSVGElement, state: AppState): { ok: true; empty: boolean; summary: string; stop: () => void } | { ok: false; error: ParseError | Error }` — parse + render; `summary` is the "Reading this as …" text for graphs, `''` for trees.

- [ ] Step 1: Move parse/render branch from `main.ts draw()` into `drawState`; `main.ts` keeps error display, stale handling and controls.
- [ ] Step 2: `npx vitest run && npm run build` pass; site screenshot check (tree, graph, error) unchanged. Commit `refactor(ui): share draw logic`.

### Task 3: Extension

**Files:** Create `extension/manifest.json`, `extension/icons/icon-{16,48,128}.png`, `src/extension/content.ts`, `src/extension/panel.ts`, `src/extension/panel.css`, `src/extension/scan.ts`, `vite.extension.config.ts`, `tests/fixtures/leetcode-like.html`; Modify `package.json` (script `build:extension`), `.gitignore` (`dist-extension`), `README.md`, `.github/workflows/deploy.yml` (build extension + `actions/upload-artifact@v4` name `leetcode-visualizer-extension`).

**Interfaces:**
- `scanPage(doc: Document, exclude: Element): Candidate[]` (scan.ts) — selection; strict over `[contenteditable="true"], textarea, .cm-content` (name from a nearby `x =` label within 3 ancestors' previous siblings); non-strict over `pre, [class*="example"]`; merged.
- `mountPanel(): void` (panel.ts) — idempotent (checks for `#lcv-host`).
- Vite config: `build.lib` entry `src/extension/content.ts`, format `iife`, `outDir: 'dist-extension'`, `publicDir: 'extension'`, CSS imported with `?inline`.

- [ ] Step 1: Implement; `npm run build:extension` → `dist-extension/{manifest.json,content.js,icons/}`.
- [ ] Step 2: Playwright check: serve fixture (testcase editor `root =` + `[1,2,3,null,4]`, a code editor `dp = [0]*n`, an example `<pre>` with edges), inject `content.js`: button visible; click → panel lists `root = [1,2,3,null,4]` first, not `dp`; SVG has 4 nodes; choose edges candidate → graph renders; drag header to (-500,-500) → panel stays in viewport; calling mount twice → one host. Empty fixture → hint shown.
- [ ] Step 3: Commit `feat(extension): LeetCode test-case panel`.
