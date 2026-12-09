# LeetCode Visualizer

Paste a LeetCode test case, see the data structure.

- **Binary trees** — level-order arrays like `[1,2,3,null,4]`
- **Graphs** — edge lists `[[0,1],[1,2]]` (optional weight: `[[0,1,5]]`) or adjacency lists `[[1,2],[0],[0]]`, directed or undirected

The input is stored in the URL, so you can share a link to a specific test case.

## Chrome extension

The extension adds a **Visualize** tab next to Description, Editorial and Solutions on LeetCode
problem pages. It draws the tree or graph parameters of your current test case, and redraws as you
edit the test case. It uses the problem's parameter types (for example `TreeNode`) to decide what to
draw, and lists the examples too. Select text on the page and press Refresh to draw anything else.

If LeetCode's panel layout isn't found, a floating **Visualize** button appears in the bottom-right
corner instead, opening the same view in a panel you can drag and resize.

### Install (developer mode)

1. Get the extension folder, either:
   - download the `leetcode-visualizer-extension` artifact from the latest
     [Actions run](../../actions) and unzip it, or
   - build it yourself: `npm install && npm run build:extension` (output in `dist-extension/`).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder.
4. Open any LeetCode problem and click the **Visualize** tab.

After pulling new changes, rebuild and press the reload icon on the extension's card.

## Development

```bash
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # production build into dist/
npm run build:extension        # extension into dist-extension/
node tests/extension-check.cjs # browser check for the extension (needs Playwright)
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## Layout

- `src/core/` — DOM-free parsers and layout (reusable for a future browser extension)
- `src/ui/` — SVG rendering, input panel, URL state
- `src/extension/` — content script: the Visualize tab, the floating fallback, page scanning, problem metadata
- `extension/` — manifest and icons copied into the extension build
