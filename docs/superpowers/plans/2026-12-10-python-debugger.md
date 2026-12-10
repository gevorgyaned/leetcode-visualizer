# Python Debugger Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Debugger tab on LeetCode problem pages that runs the user's Python 3 solution on a test case in the browser, records every step, and lets them scrub through the run with the current line, call stack, variables and tree drawing.

**Branch:** work directly on `main` (the user wants `main` as the only branch); commit and push after each task.

**Architecture:** The content script adds a second native-looking tab (sharing the Visualize tab's tab and overlay code) whose overlay holds an iframe of an extension page, `debugger.html`. That page owns a module Worker that runs bundled Pyodide and a Python tracer (`runner.py`) and returns a whole recording. A main-world script reads the code from LeetCode's Monaco editor. Pure conversion code (LeetCode input ↔ runner arguments, tree snapshots) lives in `src/core` and is unit-tested. The runner is unit-tested under Node with the same Pyodide.

**Tech Stack:** TypeScript 7, Vite 8, Vitest 5, Pyodide 314.0.8 (npm, exact pin), Playwright Chromium for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-09-python-debugger-design.md`

## Global Constraints

- Pyodide `314.0.8`, exact pin in `dependencies`. Files shipped: `pyodide.mjs`, `pyodide.asm.mjs`, `pyodide.asm.wasm`, `python_stdlib.zip`, `pyodide-lock.json`, under `pyodide/` in each build.
- Manifest CSP: `"extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"`.
- `debugger.html` in `web_accessible_resources` for `https://leetcode.com/*` only (test builds add `http://localhost/*`).
- Main-world script: `content_scripts` entry with `"world": "MAIN"`, `matches: ["https://leetcode.com/*"]`.
- Firefox `strict_min_version` stays `140.0`.
- Pyodide loads only when the Debugger tab is first opened on a page. Nothing new runs before that, apart from the tiny main-world bridge.
- No code leaves the machine; no network fetches from the debugger.
- Limits: 10 000 recorded steps or 5 seconds of run time, whichever first. The page also terminates the worker 3 seconds after the deadline if it has not answered.
- Trees over 300 nodes are shown as text, not drawn.
- `double` results are formatted with 5 decimals (`2.00000`).
- Copy (exact): `The debugger runs Python 3 solutions.` / `This problem's input types aren't supported yet.` / `Couldn't read your code from the editor.` / `Stopped after 10,000 steps.` / `Stopped after 5 seconds.`
- Language check: Monaco model language id must be `python3`.
- Code lookup: `monaco.editor.getEditors().find(e => e.getContainerDomNode().closest('#editor'))?.getModel()`.
- Version bump to `0.2.0` in the last task.

## Review Focus

1. **Solution with a syntax error or a missing `class Solution` / method:** the user expects the Python error message with its line, not a blank panel. (Test in Task 3: `syntax error is reported with its line`.)
2. **Infinite recursion (`RecursionError`) or a very deep tree:** it should end as an exception step with a readable message, and the page should stay responsive. (Test in Task 3: `recursion error ends the run as an exception`.)
3. **Pressing Debug twice, or switching problem mid-run:** an old run's result must never show on the new problem or input. (Test in Task 6: `a second Debug discards the first run`.)
4. **User edits the code after a run:** the next Debug must use the current editor code, not a cached copy. (Test in Task 6: `Debug re-reads the editor`.)
5. **A long run with big locals (a 10 000-element list in scope):** the recording must stay small enough to post across. Each `repr` is capped at 200 characters. (Test in Task 3: `large locals are capped`.)

---

### Task 1: Build plumbing, a Pyodide smoke page, and the Firefox gate

**Files:**
- Modify: `package.json` (dependency `"pyodide": "314.0.8"`; build scripts)
- Modify: `extension/manifest.json` (CSP, `web_accessible_resources`, main-world script)
- Modify: `vite.extension.config.ts`
- Create: `vite.parts.config.ts` (builds `editor.js`, `debugger.html`/`debugger.js`/`worker.js`, copies Pyodide; `emptyOutDir: false`, runs after the content build)
- Create: `src/extension/debugger/debugger.html`, `src/extension/debugger/page.ts`, `src/extension/debugger/worker.ts`
- Create: `src/extension/editor-bridge.ts` (empty listener for now: `export {}` plus a comment)
- Create: `tests/debugger-check.cjs` (loads the real unpacked Chrome build)
- Modify: `.github/workflows/build.yml` (run `tests/debugger-check.cjs` too)

**Interfaces:**
- Produces: build outputs `dist-extension/<target>/{content.js, editor.js, debugger.html, debugger.js, worker.js, pyodide/…}`.
- Produces: `npm run build:test`, a Chrome build into `dist-extension/chrome-test` with `http://localhost/*` added to the content script matches, the main-world script matches and `web_accessible_resources` matches (driven by mode `chrome-test` in both Vite configs).
- Produces: worker protocol, message in `{type: 'ping'}`, out `{type: 'ready', python: string}` (`sys.version` first word). Task 3 replaces `ping` with `run`.

- [ ] **Step 1: Write `tests/debugger-check.cjs`.** It serves `tests/fixtures/problems/flexlayout.html` at `http://localhost:<port>/problems/path-sum/` with the same fake `/graphql` as `extension-check.cjs`; share the server by moving its setup into `tests/fixture-server.cjs`. Then it launches `chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: ['--disable-extensions-except=<dir>', '--load-extension=<dir>'] })` on `dist-extension/chrome-test`. For now it loads `chrome-extension://<id>/debugger.html?smoke=1` directly, taking the id from `context.serviceWorkers()` or from the iframe URL. Check `smoke: Pyodide answers` (the page text contains `Python 3.`, within 30 s) and `smoke: no page errors`.
- [ ] **Step 2: Run it.** `npm run build:test && node tests/debugger-check.cjs`. Expected: FAIL (no `debugger.html`).
- [ ] **Step 3: Implement.** Add the manifest entries and the two configs. `page.ts` with `?smoke=1` starts the worker (`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`), sends `ping`, and writes the reply into `document.body`. `worker.ts` imports `loadPyodide` from the copied `pyodide/pyodide.mjs` (import it by URL at run time, `new URL('./pyodide/pyodide.mjs', self.location.href)`, so Vite does not bundle it), with `indexURL` set to that folder.
- [ ] **Step 4: Run.** `npm run build && npm run build:test && node tests/debugger-check.cjs && node tests/extension-check.cjs && npm test`. Expected: all PASS. Check that `dist-extension/firefox/manifest.json` has the CSP and `strict_min_version` `140.0`.
- [ ] **Step 5: Commit.** `feat(debugger): bundle Pyodide and a smoke page`
- [ ] **Step 6: Firefox gate (user).** Push to `main` (CI builds `main`; releases come only from tags, so this publishes nothing). Ask the user to download the `leetcode-visualizer-firefox` build artifact from that run of the *Build extension* workflow, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and pick `manifest.json`. Then open `moz-extension://<uuid>/debugger.html?smoke=1`; the uuid is shown on the same page next to the add-on. It must show `Python 3.…`. **Stop until the user confirms.** If it fails, stop the plan and go back to the design.

### Task 2: LeetCode input ↔ runner arguments (`src/core/pyinput.ts`)

**Files:**
- Create: `src/core/pyinput.ts`
- Test: `src/core/pyinput.test.ts`

**Interfaces:**
- Consumes: `parseValueArray(input: string): Value[]` (`src/core/lexer.ts`), `Param` (`src/core/problem.ts`).
- Produces:
  - `type ArgType = 'scalar' | 'tree' | 'list' | 'tree[]' | 'list[]'` (`scalar` covers JSON numbers, strings, booleans and nested arrays of them).
  - `argType(leetcodeType: string): ArgType | null`. `TreeNode`→`tree`, `ListNode`→`list`, `TreeNode[]`/`list<TreeNode>`→`tree[]`, `ListNode[]`/`list<ListNode>`→`list[]`. `integer`, `long`, `double`, `boolean`, `string`, `character` and any `[]`/`list<…>` nesting of these→`scalar`. Anything else (`Node`, …)→`null`.
  - `interface RunArg { type: ArgType; value: unknown }`. `value` is the parsed JSON value. Trees and lists stay level-order and plain arrays (`null` kept).
  - `buildArgs(values: string[], params: Param[]): RunArg[]`. It throws `UnsupportedError` (exported class) when a type maps to `null`, and `ParseError` on bad input. `true`/`false` become booleans, and `"a"` stays a string.
  - `formatResult(json: unknown, returnType: string): string`, LeetCode notation: `double`→`toFixed(5)`, booleans `true`/`false`, trees and lists as `[1,2,null,3]` with trailing `null`s trimmed, everything else `JSON.stringify` without spaces.

- [ ] **Step 1: Write the tests.**
  - `argType`: the cases above, plus `argType('Node') === null` and `argType('list<list<integer>>') === 'scalar'`.
  - `buildArgs(['[3,9,20,null,null,15,7]', '22'], [{name:'root',type:'TreeNode',kind:'tree'}, {name:'targetSum',type:'integer',kind:null}])` deep-equals `[{type:'tree', value:[3,9,20,null,null,15,7]}, {type:'scalar', value:22}]`.
  - `buildArgs(['[[1,4,5],[1,3,4]]'], [{name:'lists',type:'ListNode[]',kind:null}])` gives `[{type:'list[]', value:[[1,4,5],[1,3,4]]}]`.
  - `buildArgs(['"abc"','true'], …string, boolean)` gives `'abc'` and `true`.
  - `buildArgs(['[1,2]'], [{type:'Node'}])` throws `UnsupportedError`; `buildArgs(['[1,'], …)` throws `ParseError`.
  - `formatResult(2, 'double') === '2.00000'`, `formatResult([1,2,null,3,null,null], 'TreeNode') === '[1,2,null,3]'`, `formatResult(true,'boolean') === 'true'`, `formatResult([[1,2],[3]],'list<list<integer>>') === '[[1,2],[3]]'`.
- [ ] **Step 2: Run.** `npx vitest run src/core/pyinput.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `src/core/pyinput.ts`. Parse each value by wrapping it as `[<value>]` for `parseValueArray`, so a scalar and an array parse the same way.
- [ ] **Step 4: Run.** Expected: PASS. Run `npm test`: all PASS.
- [ ] **Step 5: Commit.** `feat(core): convert LeetCode inputs to debugger arguments`

### Task 3: The Python runner and recording format

**Files:**
- Create: `src/extension/debugger/runner.py` (imported as a string with Vite's `?raw`)
- Create: `src/extension/debugger/recording.ts` (types only)
- Modify: `src/extension/debugger/worker.ts`
- Test: `src/extension/debugger/runner.test.ts` (Vitest under Node: `loadPyodide()` from the `pyodide` package, run `runner.py` read from disk; `testTimeout` 60 s)

**Interfaces:**
- Consumes: `RunArg` (Task 2).
- Produces, in `recording.ts`:
  - `type PyValue = { kind: 'repr'; text: string } | { kind: 'tree'; snap: number; node: number } | { kind: 'list'; items: string[]; more: boolean }`
  - `interface Frame { fn: string; line: number; args: Record<string, PyValue> }`
  - `interface Step { line: number; event: 'call' | 'line' | 'return' | 'exception'; stack: Frame[]; locals: Record<string, PyValue> }`. `stack[0]` is the outermost frame, and `locals` belongs to the innermost one.
  - `interface TreeSnap { vals: (string | null)[]; ids: (number | null)[]; root: number }`: level order, with `ids[i]` the node id of `vals[i]`. Ids are stable per Python object (`id()` mapped to small integers in the order first seen). A tree over 300 nodes gets `vals: []` and is shown by `repr`.
  - `type Outcome = { kind: 'return'; json: unknown; mutated?: unknown } | { kind: 'exception'; type: string; message: string; line: number | null }`. `json` is the return value as plain JSON: trees and lists as level-order arrays, `None`→`null`. `mutated` is the first argument after the run, only when the method returned `None`.
  - `interface Recording { steps: Step[]; snaps: TreeSnap[]; outcome: Outcome; stopped: null | 'steps' | 'time' }`
  - Worker protocol: in `{type:'run', id: number, code: string, method: string, args: RunArg[]}`, out `{type:'done', id: number, recording: Recording}`. The `id` lets the page drop stale answers.
- `runner.py` exposes `run(code: str, method: str, args_json: str, max_steps: int, max_seconds: float) -> str` (a JSON `Recording`).

Behaviour that the tests pin:
- The prelude is exec'd in the fresh namespace before the user code: `from typing import *`, `import collections, heapq, math, bisect, functools, itertools, string, re`, `from collections import *`, `from heapq import *`, `from functools import *`, `from itertools import *`, `from bisect import *`, `from math import *`, plus LeetCode's `TreeNode(val=0, left=None, right=None)` and `ListNode(val=0, next=None)` classes.
- User code is compiled with filename `<solution>`. Only frames whose `co_filename == '<solution>'` are recorded. `self` is left out of locals and args.
- A local that is a `TreeNode` becomes `{kind:'tree'}`, pointing at the snapshot of the tree it belongs to. That is the top-level `TreeNode` argument's tree when the node is reachable from it, else the tree rooted at that node. A snapshot is added only when it differs from the latest snapshot of the same root. A `ListNode` becomes `{kind:'list', items, more}`: at most 50 items, `more` when longer, cycles stopped by an id set. Anything else is `repr` capped at 200 characters (with `…`).
- Exceeding `max_steps` or `max_seconds` raises inside the tracer. The run ends with `stopped` set, keeping the steps so far, and `outcome` an exception of type `Stopped`.

- [ ] **Step 1: Write the tests** (each calls `run` with the real Pyodide):
  - `records lines of a recursive tree solution`: maxDepth on `[3,9,20,null,null,15,7]`. `outcome` is `{kind:'return', json:3}`, `stopped` is null, `steps.length > 20`, and one step has `stack.length === 3`.
  - `the whole input tree is drawn with the current node`: at a `call` step whose innermost args have `root` pointing at node val `'20'`, the snapshot's `vals` equal `['3','9','20',null,null,'15','7']`, and `ids[vals.indexOf('20')] === node`.
  - `snapshots are shared until the tree changes`: maxDepth gives `snaps.length === 1`. Invert Tree gives `snaps.length > 1`, and its last snapshot's `vals` is `['3','20','9','7','15']` for input `[3,9,20,null,null,15,7]`.
  - `list values are shown as items`: reverse a list on `[1,2,3]`. The return `json` deep-equals `[3,2,1]`, and some step has a local of kind `list`.
  - `syntax error is reported with its line`: code `class Solution:\n    def f(self):\n        return (`. Outcome kind `exception`, type `SyntaxError`, line `3`, and `steps` empty.
  - `missing method is reported`: code without `maxDepth`. Exception of type `AttributeError`.
  - `recursion error ends the run as an exception`: `def f(self, n): return self.f(n)`. Exception of type `RecursionError` or `Stopped`, and the call returns within 10 s.
  - `infinite loop stops at the step limit`: `while True: x = 1`. `stopped === 'steps'`, `steps.length === 10000`.
  - `time limit stops a slow run`: max_steps 10^9, max_seconds 0.5, a loop. `stopped === 'time'`.
  - `large locals are capped`: `a = list(range(10000))`. Every `repr` text length ≤ 201.
  - `None return reports the mutated argument`: a method that sorts `nums` in place. `outcome.json === null`, and `mutated` deep-equals the sorted list.
  - `prelude names are available`: code using `deque`, `heappush`, `cache` and `Optional` runs without errors.
- [ ] **Step 2: Run.** `npx vitest run src/extension/debugger/runner.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `runner.py`, `recording.ts`, and the worker's `run` handler. The worker loads Pyodide once, runs `runner.py`'s source once, then calls `run` per message. `run` returns a JSON string; the worker posts that string and the page parses it.
- [ ] **Step 4: Run.** `npx vitest run src/extension/debugger/runner.test.ts` then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(debugger): Python tracer with tree snapshots and limits`

### Task 4: Reading the code from LeetCode's editor

**Files:**
- Modify: `src/extension/editor-bridge.ts`
- Create: `src/extension/debugger/code.ts` (content-script side)
- Modify: `tests/fixtures/problems/flexlayout.html`: add `<div id="editor">` with a fake `window.monaco` (`editor.getEditors()` returning one editor whose container is inside `#editor`, model language `python3`, `getValue()` giving a maxDepth-style solution for path-sum), and a second editor outside `#editor` with language `plaintext`. Add the `button[data-e2e-locator="lang-selector-button"][data-e2e-lang="python3"]` too.
- Test: `tests/debugger-check.cjs`

**Interfaces:**
- Messages on `window` (main world ↔ isolated world): request `{source:'lcv', type:'get-code', nonce: string}`, reply `{source:'lcv-editor', nonce, code: string, lang: string} | {source:'lcv-editor', nonce, error: 'no-editor'}`.
- Produces: `getCode(timeoutMs = 1000): Promise<{ code: string; lang: string } | { error: 'no-editor' | 'timeout' }>` in `code.ts`.

- [ ] **Step 1: Write the browser checks.** On the fixture page, `getCode` (reach it through a test hook: `code.ts` sets `document.documentElement.dataset.lcvCodeProbe` only in the `chrome-test` build when the page dispatches `lcv-test-get-code`) returns the fixture's solution with `lang === 'python3'`. With the `#editor` editor removed, it returns `{error:'no-editor'}`. Checks: `editor bridge reads the solution`, `editor bridge ignores the helper editor`, `missing editor is reported`.
- [ ] **Step 2: Run.** `npm run build:test && node tests/debugger-check.cjs`. Expected: the three new checks FAIL.
- [ ] **Step 3: Implement** the bridge and `getCode`. The bridge only answers messages with `source:'lcv'` and replies with `postMessage(…, location.origin)`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(debugger): read the solution from LeetCode's editor`

### Task 5: A second tab: Debugger

**Files:**
- Modify: `src/extension/tab.ts`: generalise `createTab(scan)` to `createTab(spec: TabSpec)`; keep the overlay geometry and press handling shared
- Create: `src/extension/debugger/debugTab.ts`
- Modify: `src/extension/content.ts`
- Test: `tests/extension-check.cjs` (existing Visualize checks must keep passing unchanged), `tests/debugger-check.cjs`

**Interfaces:**
- `interface TabSpec { label: string; attr: string; mount(container: HTMLElement): TabContent }` and `interface TabContent { refresh(): void; liveUpdate(): void; destroy(): void }` (`View` already satisfies this).
- `createTab(spec: TabSpec): Tab`. `Tab` gains `close(): void`. `content.ts` creates `visualize = createTab({label:'Visualize', attr:'data-lcv-tab', …})` and `debug = createTab({label:'Debugger', attr:'data-lcv-debug-tab', mount: mountDebugger})`, and opening one calls the other's `close()`.
- `mountDebugger(container: HTMLElement, ctx: DebugContext): TabContent` in `debugTab.ts`. It inserts `<iframe src=runtime.getURL('debugger.html')>` filling the container. `DebugContext` is `{ problem(): Problem | null; scan(): Candidate[] }`; Task 6 uses it. The iframe is created on first open and kept, hidden, while the tab is closed, so Pyodide doesn't reload when switching tabs. It is destroyed on problem navigation.
- `Problem` gains `method: string | null` and `returnType: string | null` from `metaData.name` and `metaData.return.type` (`src/extension/meta.ts`).

- [ ] **Step 1: Write the checks.** In `debugger-check.cjs`: `Debugger tab appears after Visualize`, `opening Debugger shows the extension iframe` (the overlay contains an iframe whose `src` starts with `chrome-extension://` and ends `debugger.html`), `opening Visualize closes Debugger` (exactly one `.lcv-overlay` visible), `switching back keeps the iframe` (same frame object, no new load), `pressing Description closes the overlay`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Extend `parseParams`'s neighbour in `meta.ts` to fill `method` and `returnType`, with a unit test in `src/core/problem.test.ts`'s style (add `src/extension/meta.test.ts`). Assert `method === 'hasPathSum'` and `returnType === 'boolean'` for the path-sum metaData in `extension-check.cjs`.
- [ ] **Step 4: Run** `npm run build && npm run build:test && node tests/extension-check.cjs && node tests/debugger-check.cjs && npm test`. Expected: all PASS.
- [ ] **Step 5: Commit.** `feat(debugger): Debugger tab next to Visualize`

### Task 6: The debugger UI

**Files:**
- Modify: `src/extension/debugger/page.ts`, `src/extension/debugger/debugger.html`
- Create: `src/extension/debugger/debugger.css` (same variables as `panel.css`; light and dark via a `data-theme` attribute set from the content script's message)
- Create: `src/extension/debugger/snapshot.ts`
- Modify: `src/ui/renderTree.ts` (optional `highlight?: number`), `src/ui/drawing.css` (`.node.current`)
- Modify: `src/extension/debugger/debugTab.ts`
- Test: `src/extension/debugger/snapshot.test.ts`, `tests/debugger-check.cjs`

**Interfaces:**
- Content script → iframe (`iframe.contentWindow.postMessage(msg, extensionOrigin)`): `{type:'context', theme:'light'|'dark', code: string|null, codeError: 'no-editor'|'timeout'|null, lang: string|null, method: string|null, returnType: string|null, params: Param[], cases: {label: string, values: string[]}[], expected: string|null}`. It is sent on open and when the user presses Debug: the iframe posts `{type:'need-context'}` to `parent` with targetOrigin `https://leetcode.com` (`*` in the test build), and the content script answers with fresh code and cases. The content script ignores messages whose `source` is not its iframe.
- `treeFromSnap(snap: TreeSnap): TreeNode | null` in `snapshot.ts`: node `id` = the snapshot's ids, so highlighting matches.
- `renderTree(layer, root, highlight?: number): Bounds | null`: the node whose `id === highlight` gets class `current`.

UI behaviour (copy is in Global Constraints):
- Header: case picker (`Case 1`, `Case 2`, … from `cases`), editable input (`name = value` lines, prefilled from the picked case), **Debug** button.
- The messages replace the body: language not `python3`; `codeError`; `UnsupportedError` from `buildArgs`; `ParseError` shown with the existing `renderError`. While Pyodide loads: `Loading Python…`.
- After a run: controls `⏮ ◀ step N / M ▶ ⏭` and a range slider. ← / → keys when the iframe has focus. Code pane with line numbers and the current line marked. Stack list (innermost first: `fn(arg=value, …)`). Variables of the innermost frame. Tree drawing (via the existing canvas and `renderTree`) for the first `tree` value among the locals, else the first among the args, with the node highlighted; no drawing when there's none. Footer: `Returned <formatResult(json, returnType)>`, plus `· Expected <expected>` when given, or the exception `Type: message (line N)`, or the stop copy.
- Every run gets a new `id`; a `done` with an old id is dropped. When `stopped` is set, the worker is terminated and recreated after the reply, or 3 s after the deadline with no reply.

- [ ] **Step 1: Write the tests.**
  - `src/extension/debugger/snapshot.test.ts`: `treeFromSnap({vals:['1',null,'2'], ids:[5,null,7], root:5})` gives root id 5 with right child id 7, and `treeFromSnap({vals:[], ids:[], root:0})` is `null`.
  - `debugger-check.cjs` on the path-sum fixture (the fixture's editor holds a correct `hasPathSum`):
    - `Debug runs and shows steps`: open Debugger, press Debug; within 30 s the text `step 1 /` is visible.
    - `stepping moves the line marker`: press `▶` three times and the marked line number changes.
    - `the tree highlights the current node`: some step has exactly one `.node.current` in the iframe's svg.
    - `slider jumps to the last step`: set the slider to its max; the footer shows `Returned true`.
    - `Debug re-reads the editor`: change the fixture editor's value to code returning `False`, press Debug, and the footer shows `Returned false`.
    - `a second Debug discards the first run`: set the fixture code to a 2-second busy loop, press Debug, change the code back, and press Debug again at once. The footer ends at `Returned true`, and the busy run's result never appears.
    - `infinite loop stops`: code `while True: pass` in the method. The footer shows `Stopped after 10,000 steps.` or `Stopped after 5 seconds.`, within 15 s.
    - `other languages get a message`: set the model language to `cpp`. The text `The debugger runs Python 3 solutions.` shows.
    - `unsupported types get a message`: a metaData param of type `Node`. The text `This problem's input types aren't supported yet.` shows.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the page and `snapshot.ts`, and add `highlight` to `renderTree`.
- [ ] **Step 4: Run** everything: `npm run build && npm run build:test && node tests/extension-check.cjs && node tests/debugger-check.cjs && npm test`. Expected: all PASS. Take light and dark screenshots of the Debugger at deviceScaleFactor 1 and check them by eye.
- [ ] **Step 5: Commit.** `feat(debugger): step through the recording with code, stack, variables and tree`

### Task 7: Failing case from LeetCode's result panel (only with a capture)

Do this task only if markup for a Run with a wrong answer, a Submit "Wrong Answer" or a "Runtime Error" has been captured from the live page by then (requested from the Chrome session on 2026-12-10). Otherwise skip it and note it in the final report.

**Files:**
- Create: `src/extension/failing.ts`, `tests/fixtures/results/*.html` (the captured markup, trimmed)
- Test: `src/extension/failing.test.ts` (Vitest with `jsdom` or `happy-dom` environment, whichever is already available. Otherwise add `happy-dom` as a dev dependency.)
- Modify: `src/extension/debugger/debugTab.ts` (put the failing case first in `cases`, labelled `Failing case`, and fill `expected`)

**Interfaces:**
- `readFailing(doc: Document): { values: string[]; expected: string | null } | null`.

- [ ] **Step 1:** For each captured fixture, a test asserts the exact input values and expected output it shows. An empty Test Result ("You must run your code first") gives `null`.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement with the captured selectors. **Step 4:** Run. Expected: PASS, and the browser checks still pass.
- [ ] **Step 5: Commit.** `feat(debugger): start from LeetCode's failing case`

### Task 8: Docs, version, and the Firefox check

**Files:**
- Modify: `README.md` (Debugger section: what it does, Python 3 only, limits, that Pyodide is bundled from npm `pyodide` 314.0.8, and the extension's new size)
- Modify: `package.json` (version `0.2.0`)

- [ ] **Step 1:** Update the README and bump the version; run `npm run build` and confirm both manifests say `0.2.0`.
- [ ] **Step 2:** Run every check: `npm test && npm run build:test && node tests/extension-check.cjs && node tests/debugger-check.cjs`. Expected: all PASS.
- [ ] **Step 3: Commit and push** to `main`: `docs: Debugger tab; version 0.2.0`
- [ ] **Step 4: User check in Firefox and Chrome on a real problem** (e.g. 104 Maximum Depth of Binary Tree with a deliberately wrong solution): the Debugger tab opens, Debug steps through, and the tree highlights. Only after the user confirms does the user publish release `v0.2.0` from the GitHub UI.
