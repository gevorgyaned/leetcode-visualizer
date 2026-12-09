# LeetCode Visualizer

Paste a LeetCode test case, see the data structure.

- **Binary trees** — level-order arrays like `[1,2,3,null,4]`
- **Graphs** — edge lists `[[0,1],[1,2]]` (optional weight: `[[0,1,5]]`) or adjacency lists `[[1,2],[0],[0]]`, directed or undirected

The input is stored in the URL, so you can share a link to a specific test case.

## Chrome extension

The extension adds a **Visualize** button to LeetCode problem pages. It reads your test case
(your text selection first, then the Testcase editor, then the problem's examples) and draws it
in a panel you can drag and resize. If it picks the wrong input, choose another from the list or
edit it in the panel.

### Install (developer mode)

1. Get the extension folder, either:
   - download the `leetcode-visualizer-extension` artifact from the latest
     [Actions run](../../actions) and unzip it, or
   - build it yourself: `npm install && npm run build:extension` (output in `dist-extension/`).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the folder.
4. Open any LeetCode problem: the button is in the bottom-right corner.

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
- `src/extension/` — content script: page scanning and the on-page panel
- `extension/` — manifest and icons copied into the extension build
