# LeetCode Visualizer

A Chrome and Firefox extension that draws the trees and graphs in your LeetCode test cases,
right on the problem page.

- **Binary trees** — level-order arrays like `[1,2,3,null,4]`
- **Graphs** — edge lists `[[0,1],[1,2]]` (optional weight: `[[0,1,5]]`) or adjacency lists `[[1,2],[0],[0]]`, directed or undirected

## How it works

The extension adds a **Visualize** tab next to Description, Editorial and Solutions on LeetCode
problem pages. It draws the tree or graph parameters of your current test case, and redraws as you
edit the test case. It uses the problem's parameter types (for example `TreeNode`) to decide what to
draw, and lists the examples too. Select text on the page and press Refresh to draw anything else.

If LeetCode's panel layout isn't found, a floating **Visualize** button appears in the bottom-right
corner instead, opening the same view in a panel you can drag and resize.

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

### Install in Firefox (temporary add-on)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `dist-extension/firefox/manifest.json`.
3. Open any LeetCode problem and click the **Visualize** tab. If nothing appears, open
   `about:addons` → LeetCode Visualizer → **Permissions** and allow access to leetcode.com.

Firefox removes temporary add-ons when it restarts. To keep it installed, the add-on has to be
signed by Mozilla (an unlisted upload to addons.mozilla.org is enough). Firefox 128 or newer is required.

## Development

```bash
npm install
npm test                       # unit tests
npm run build                  # both extensions into dist-extension/chrome and dist-extension/firefox
node tests/extension-check.cjs # browser check against LeetCode-like fixtures (needs Playwright)
```

Every push and pull request runs the tests and builds both extensions
(`.github/workflows/build.yml`); the builds are attached to the run as artifacts.

## Layout

- `src/core/` — DOM-free parsers, layout, test-case extraction and LeetCode parameter types
- `src/ui/` — SVG rendering of trees and graphs, and their styles
- `src/extension/` — content script: the Visualize tab, the floating fallback, page scanning, problem metadata
- `extension/` — the extension manifest (per-browser additions are in `vite.extension.config.ts`) and icons
- `tests/` — browser check and its fixture pages
