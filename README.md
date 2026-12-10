# LeetCode Visualizer

A Chrome and Firefox extension that draws the trees and graphs in your LeetCode test cases,
right on the problem page, and steps through your Python solution line by line.

- **Binary trees** — level-order arrays like `[1,2,3,null,4]`
- **Graphs** — edge lists `[[0,1],[1,2]]` (optional weight: `[[0,1,5]]`), adjacency lists `[[1,2],[0],[0]]` or adjacency matrices `[[1,1,0],[1,1,0],[0,0,1]]`, directed or undirected

## How it works

The extension adds a **Visualize** tab next to Description, Editorial and Solutions on LeetCode
problem pages. It draws the tree or graph parameters of your current test case, and redraws as you
edit the test case. It uses the problem's parameter types (for example `TreeNode`) to decide what to
draw, and lists the examples too. Select text on the page and press Refresh to draw anything else.

The drawing fits the panel and refits when you resize it. Scroll to zoom, drag the background to
pan and drag nodes to move them; **Fit** (or a double-click) frames the drawing again.

If LeetCode's panel layout isn't found, a floating **Visualize** button appears in the bottom-right
corner instead, opening the same view in a panel you can drag and resize.

## Debugger

The **Debugger** tab, next to Visualize, runs your Python 3 solution on a test case in the browser
and records every step. Pick the case (your Testcase box or one of the examples, editable before
you run), press **Debug**, then step forward and back with the buttons, the slider or the ← → keys.
Each step shows your code with the current line, the call stack, the variables, and the input tree
with the node you're on highlighted. The end shows what your solution returned.

- **Python 3 only.** Other languages get a message; class-design problems (like LRU Cache) and
  `Node` inputs (Clone Graph, N-ary trees) aren't supported yet.
- **Limits:** a run stops after 10,000 steps or 5 seconds, keeping what it recorded.
- **Runs locally.** Python is [Pyodide](https://pyodide.org) 314.0.8 from the npm `pyodide`
  package, bundled inside the extension (about 13 MB) and loaded only when you open the Debugger
  tab. Your code never leaves your browser.

### Build

```bash
npm install
npm run build             # both browsers: dist-extension/chrome/ and dist-extension/firefox/
npm run build:chrome      # or just one
npm run build:firefox
```

Each push to `main` also builds both: download `leetcode-visualizer-chrome` or
`leetcode-visualizer-firefox` from the latest [Actions run](../../actions) and unzip it.

### Install in Chrome (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick `dist-extension/chrome`.
3. Open any LeetCode problem and click the **Visualize** tab.

After rebuilding, press the reload icon on the extension's card.

### Install in Firefox

Requires Firefox 140 or newer.

**Signed release (stays installed, updates itself):** download the `.xpi` from the latest
[GitHub Release](../../releases) and open it in Firefox (drag it into a window, or
File → Open File), then click **Add**. Firefox checks for new releases about once a day and
installs them on its own (to check now: `about:addons` → gear menu → **Check for Updates**).
Version 0.1.0 predates automatic updates, so install 0.1.1 or later by hand once. If the tab doesn't appear on LeetCode, open
`about:addons` → LeetCode Visualizer → **Permissions** and allow access to leetcode.com.

**For development (temporary):** open `about:debugging#/runtime/this-firefox`, click
**Load Temporary Add-on…** and pick `dist-extension/firefox/manifest.json`. Firefox removes it
when it restarts.

## Development

```bash
npm install
npm test                       # unit tests
npm run build                  # both extensions into dist-extension/chrome and dist-extension/firefox
node tests/extension-check.cjs # browser check against LeetCode-like fixtures (needs Playwright)
npm run build:test             # Chrome build that also runs on http://localhost: dist-extension/chrome-test
node tests/debugger-check.cjs  # browser check of the Debugger, loading that build as a real extension
```

Each build mode runs three Vite builds (`scripts/build-extension.sh`): the content script
(`vite.extension.config.ts`), the main-world script that reads LeetCode's code editor, and the
debugger page with its worker and Pyodide (`vite.parts.config.ts`).

Every push and pull request runs the tests and builds both extensions
(`.github/workflows/build.yml`); the builds are attached to the run as artifacts.

## Releasing the Firefox add-on

Firefox only keeps add-ons that Mozilla has signed. Releases are signed as an **unlisted**
add-on on addons.mozilla.org (AMO): signed automatically, not shown in the public store.

One-time setup:

1. Sign in at [addons.mozilla.org](https://addons.mozilla.org/developers/) and accept the
   developer agreement.
2. Create an API key at [Manage API Keys](https://addons.mozilla.org/developers/addon/api/key/).
3. In this repository's **Settings → Secrets and variables → Actions**, add two secrets:
   `AMO_JWT_ISSUER` (the JWT issuer) and `AMO_JWT_SECRET` (the JWT secret).

Each release:

```bash
npm version patch   # bumps package.json (the extension's version) and creates a tag like v0.1.1
git push --follow-tags
```

The tag runs `.github/workflows/release-firefox.yml`: tests, Firefox build, signing on AMO
(with the source code attached for review), and a GitHub Release with the signed `.xpi` and an
`updates.json`. The Firefox manifest's `update_url` points at
`releases/latest/download/updates.json`, so installed copies pick up the newest release. Draft
and pre-release releases aren't "latest", so they aren't offered as updates.
AMO never signs the same version twice, so every release needs a new version.

## Layout

- `src/core/` — DOM-free parsers, layout, test-case extraction and LeetCode parameter types
- `src/ui/` — SVG rendering of trees and graphs, and their styles
- `src/extension/` — content script: the Visualize and Debugger tabs, the floating fallback, page scanning, problem metadata
- `src/extension/debugger/` — the debugger page, its worker, and `runner.py`, the Python tracer
- `extension/` — the extension manifest (per-browser additions are in `vite.extension.config.ts`) and icons
- `tests/` — browser check and its fixture pages
