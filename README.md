# LeetCode Visualizer

Paste a LeetCode test case, see the data structure.

- **Binary trees** — level-order arrays like `[1,2,3,null,4]`
- **Graphs** — edge lists `[[0,1],[1,2]]` (optional weight: `[[0,1,5]]`) or adjacency lists `[[1,2],[0],[0]]`, directed or undirected

The input is stored in the URL, so you can share a link to a specific test case.

## Development

```bash
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # production build into dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

## Layout

- `src/core/` — DOM-free parsers and layout (reusable for a future browser extension)
- `src/ui/` — SVG rendering, input panel, URL state
