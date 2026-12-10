# Python debugger tab — design

## Why

When a Python solution fails a test on LeetCode ("Wrong Answer"), the user wants to step through
their solution on that failing input to find where it goes wrong. LeetCode's own debugger is
Premium-only, and LeetCode runs code only on its servers: the page gets results back, never a paused
program. So the extension runs the code itself, in the browser.

Success: after a failed Run or Submit, open the **Debugger** tab, press **Debug**, and step
forward and back through the run, seeing the current line, the call stack, the variables and the
tree being worked on, without leaving the problem page.

## Goals

- A **Debugger** tab next to Description, Editorial, … and our **Visualize** tab, built the same way
  (a cloned native tab with an overlay over the panel; floating-panel fallback not required).
- Python 3 solutions of ordinary function problems: `class Solution` with one method, as given by
  the problem's `metaData` (`name`, `params`, `return`).
- Input prefilled with the failing case: LeetCode's latest result panel when it shows a failing case
  (Run: the first case marked wrong; Submit: "Wrong Answer" / "Runtime Error" last input), otherwise
  the first case in the Testcase editor, with a picker for the other cases. Editable before pressing
  Debug, like the Visualize input. Reading the result panel is built only once its markup has been
  captured from the live page (see Constraints); until then the Testcase box is the only source,
  and the rest of the debugger does not depend on it.
- Record-then-replay: run once with `sys.settrace`, record every step, then scrub freely. Controls:
  first, back, forward, last, and a slider; keyboard ← / → when the tab has focus.
- Per step: read-only code with the current line marked; call stack (function names and the
  argument values of each frame); variables of the current frame; any `TreeNode` in the current
  frame's variables drawn with the existing tree renderer, with the node that variable points at
  highlighted.
- End of run: the returned value, LeetCode-style (`[1,2,null,3]` for trees, `[1,2,3]` for lists,
  JSON for the rest), next to the expected output when the result panel showed one. An exception
  is shown with its line, and the replay ends on that step.
- Guards: stop after 10 000 recorded steps or 5 seconds, whichever comes first, keep what was
  recorded, and say so. Each run gets a fresh Python namespace.
- Works in Chrome and Firefox (≥ 140), same as the rest of the extension.

## Non-goals (first version)

- C++, Java, JavaScript and any other language. With another language selected, the tab says
  "The debugger runs Python 3 solutions" and does nothing else.
- Class-design problems (`metaData.classname` / `systemdesign`, e.g. LRU Cache).
- Editing code in the debugger, breakpoints, watch expressions, live pause.
- Drawing `ListNode`, `Node` (graphs), grids: shown as text in the variables list.
- Problems with argument types beyond the supported set (below), e.g. `Node` (Clone Graph, N-ary
  trees, random-pointer lists): the tab says "This problem's input types aren't supported yet".
- Problems whose arguments are mutated in place with no return value ("do not return anything"):
  they run and can be stepped through; the end shows the mutated first argument instead of a return
  value. Nothing more.

## Anti-goals

- Anything that sends the user's code off the machine. Everything runs locally.
- Loading code from the internet at run time (AMO forbids remote code): Pyodide ships inside the
  extension.
- Slowing down or breaking LeetCode when the Debugger is never opened: Pyodide loads only when the
  Debugger tab is first opened on a page.
- A stuck solution freezing the page.

## Constraints and findings (spike, 2026-12-09)

- **Pyodide 314.0.8** (npm `pyodide`, ~13 MB of files used: `pyodide.mjs`, `pyodide.asm.mjs`,
  `pyodide.asm.wasm`, `python_stdlib.zip`, `pyodide-lock.json`).
- **Verified in Chromium (MV3):** an extension page (`debugger.html`, listed in
  `web_accessible_resources` for `https://leetcode.com/*`) embedded as an iframe by the content
  script, on a host page with a strict CSP, loads Pyodide in a **module Worker** in ~1.7 s with the
  manifest CSP `"extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"`.
  `sys.settrace` recording a `TreeNode` solution works. `worker.terminate()` stops `while True: pass`
  and the page stays responsive.
- **Not yet verified in Firefox** (no Firefox in the build container). Firefox supports
  `'wasm-unsafe-eval'` in MV3 `extension_pages` and web-accessible extension iframes. First build
  task: the user loads a test build in Firefox (`about:debugging` → Load Temporary Add-on) and
  confirms the same spike result. If it fails, stop and come back to the design.
- **Reading the user's code (verified on the live page, 2026-12-10, problem 310):** the content
  script runs in an isolated world and cannot see the page's globals. A main-world script (a
  `content_scripts` entry with `"world": "MAIN"`, Chrome 111+ / Firefox 128+) answers over
  `window.postMessage`. On LeetCode `window.monaco` is a page global. Two models exist: the solution
  (`inmemory://model/1` at the time) and an empty hidden `plaintext` helper; the URI is not to be
  relied on. Pick the editor with `monaco.editor.getEditors().find(e =>
  e.getContainerDomNode().closest('#editor'))` and read `editor.getModel().getValue()`. The same
  model is reused when the language changes. No `localStorage` key holds a code draft (drafts look
  to live in IndexedDB `LeetCode-problems` / `problem_code`), so there is no fallback: if the
  editor can't be found, the tab says it can't read the code.
- **Python 3 vs Python 2 (verified):** the model's language id is `python3` with Python3 selected
  (`cpp` with C++), and the language button `button[data-e2e-locator="lang-selector-button"]`
  inside `#editor` carries `data-e2e-lang="python3"`. Use the model's language id, with
  `data-e2e-lang` as a cross-check; never its text, and never the `localStorage` `*_lang` keys
  (they lagged behind the editor in the capture). Only `python3` is accepted; anything else gets
  the "runs Python 3 solutions" message. The `python` (Python 2) id was not seen; it is refused
  like any other language.
- **Testcase box (verified locators):** `[data-e2e-locator="console-testcase-tag"]` ("Case 1",
  "Case 2", …) and `[data-e2e-locator="console-testcase-input"]` (one per parameter). The existing
  `scan.ts` already reads the Testcase editors; the Debugger reuses it.
- **Result panel: not captured yet.** With no result, the Test Result tab says "You must run your
  code first". See the input rule in Goals.
- Extension size grows from ~100 KB to ~13 MB. Fine for unlisted AMO and developer-mode Chrome.
  `web-ext sign` uploads the source zip (`git archive`); Pyodide comes from npm, so the source zip
  stays small. AMO reviewers may ask about the bundled wasm; it is a published npm package, note it
  in the README.

## Approaches considered

1. **Bundled Pyodide, record then replay — chosen.** Real CPython, so `collections`, `heapq`,
   `functools.cache`, `bisect`, `math` behave exactly as on LeetCode. Stepping backwards falls out
   of recording, and that is what you want when hunting a wrong answer. Costs ~13 MB and a ~2 s
   first load.
2. Skulpt or Brython (Python in JavaScript, ~1–2 MB). Light, but incomplete standard library:
   `heapq`, `functools.cache` and type hints can fail or differ from LeetCode, defeating the point.
3. Live pause with breakpoints. Hard in a browser (needs a blocked worker and cross-thread
   signalling), and no stepping back.

A server-side runner was ruled out: the project has no backend and code must stay local.

## Design

### Pieces

- `extension/manifest.json`: add the CSP above, `web_accessible_resources` for `debugger.html`, and
  the main-world content script (`editor.js`).
- `src/extension/debugger/` (new):
  - `page.ts` → `debugger.html` + `debugger.js`: the iframe's UI (controls, code, stack, variables,
    drawing). Talks to the content script with `postMessage` (`{type: 'run', code, entry, params,
    args}` in, `{type: 'progress' | 'done' | 'error', ...}` out). Owns the Worker; terminates it on
    timeout and makes a new one for the next run (Pyodide reloads from the browser cache, ~1–2 s).
  - `worker.ts` → `worker.js`: loads Pyodide from `pyodide/`, runs the runner below, posts the
    recording.
  - `runner.py` (bundled as a string): LeetCode prelude (`from typing import *`,
    `collections`, `heapq`, `math`, `bisect`, `functools`, `itertools`, `string`, plus `TreeNode` and
    `ListNode` classes as on LeetCode), builds arguments from the input values by parameter type,
    execs the user code compiled as `<solution>`, calls `Solution().<name>(*args)` under
    `sys.settrace`, and records only frames from `<solution>`.
- `src/extension/editor-bridge.ts` → `editor.js` (main world): answers `{type:'lcv-get-code'}` with
  `{code, lang}` using the verified lookup above, or `{error}` when there is no editor.
- `src/extension/debugTab.ts`: the second tab. The tab and overlay logic in `tab.ts` is generalised so
  that two tabs (Visualize, Debugger) share it: one overlay open at a time; opening one closes the
  other. The Debugger overlay's content is the iframe.
- `src/core/pyinput.ts` (new, unit-tested): turns LeetCode input text plus `metaData` param types into
  a JSON description the runner can rebuild: `TreeNode` → level-order list, `ListNode` → list,
  everything else plain JSON (`integer`, `string`, `boolean`, arrays, `character` …). Reuses the
  existing lexer. Also formats a recorded value back to LeetCode notation.
- `src/extension/failing.ts` (new, last task): finds the failing case and expected output in
  LeetCode's result panel, from captured markup saved as fixtures. Skipped in this round if no
  capture has arrived by then.

### Supported types (builder's call, recorded here)

Arguments and return values: `integer`, `long`, `double`, `boolean`, `string`, `character`, any
nesting of arrays / `list<…>` of those, `TreeNode`, `ListNode`, and arrays / lists of `TreeNode` or
`ListNode` (e.g. Merge k Sorted Lists). Anything else → the "not supported yet" message before
running. `double` results are shown the way LeetCode does, with 5 decimals (`2.00000`).

### Recording format

Each step: `{line, event ('call'|'line'|'return'|'exception'), depth, stack: [{fn, line, args}],
locals: {name: Value}}`. A `Value` is either `{kind:'repr', text}` (`repr` capped at 200
characters), `{kind:'tree', id, list}` (a `TreeNode` as its level-order list, with `id` the
position of the node the variable points at), or `{kind:'list', items}` for a `ListNode` shown as
text. Which tree is drawn (builder's call, recorded here): the **whole input tree** from the top-level
call's `TreeNode` argument, so in a recursive solution `maxDepth(root=20)` draws the full tree with
node 20 highlighted, not just the subtree. The tree is re-read at every step, because solutions
change trees (Invert, Flatten, Delete Node). To keep the recording small, each step stores only a
reference to a shared snapshot table: a snapshot is the tree's level-order list plus node ids, and
is added only when it differs from the previous one. The highlighted node is found by object
identity. A `TreeNode` local that isn't reachable from the input tree (Build Tree from
preorder/inorder, a detached node) is drawn as its own tree, also via snapshots. Trees over 300
nodes are not drawn, only shown as text. Target: 10 000 steps under ~20 MB. `renderTree` gains an
optional highlighted node.

### Build

`vite.extension.config.ts` gets three more outputs per target (the debugger page, its worker, the
main-world script) and copies the Pyodide files from `node_modules/pyodide` into
`dist-extension/<target>/pyodide/`. Pyodide is a `dependency` pinned to an exact version.

### Tests

- Unit (Vitest): `pyinput` conversions both ways; the result-panel parser on captured fixtures.
- Browser (`tests/extension-check.cjs`, Chromium): the Debugger tab appears and opens; with a
  fixture editor answering the main-world message, Debug on Maximum Depth of Binary Tree records
  steps, ← / → move the marked line, the tree highlights the current node, a `while True` solution
  stops at the limit with the message, and switching between Visualize and Debugger keeps one
  overlay.
- Manual in Firefox before release: the same flow on a real problem.
- The current browser check injects `content.js` into a localhost page, which can't open a
  `chrome-extension://` iframe. The Debugger checks load the real unpacked Chrome build with
  `launchPersistentContext` (`channel: 'chromium'`, `--load-extension`), with the manifest's match
  patterns widened to `http://localhost/*` in a test-only build.

## Left to the builder

- Exact UI layout and styling within the existing panel CSS and LeetCode look (sketch below).
- Exact `localStorage` key of LeetCode drafts, if the `monaco` global is missing.
- How the worker reports progress during a long run (optional).

```
┌ Debugger ──────────────────────────────────────────────┐
│ Input: [Failing case ▾]  root=[3,9,20,null,null,15,7]  [Debug] │
│ ◀◀  ◀  step 14 / 38  ▶  ▶▶   ───────●──────────            │
├───────────────────────────────┬─────────────────────────┤
│  9   def maxDepth(self, root): │ Call stack              │
│ 10 ▶     if not root: ...      │  maxDepth(root=20)      │
│ 11       return 1 + max(...)   │  maxDepth(root=3)       │
│                                │ Variables               │
│                                │  root  TreeNode(20)     │
├───────────────────────────────┴─────────────────────────┤
│  tree drawing, current node highlighted                  │
│ Returned 3 · Expected 3                                  │
└──────────────────────────────────────────────────────────┘
```
