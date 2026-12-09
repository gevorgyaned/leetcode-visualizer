import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

type Target = 'chrome' | 'firefox';

/** Per-browser additions to extension/manifest.json. */
const MANIFEST_EXTRAS: Record<Target, Record<string, unknown>> = {
  chrome: {},
  firefox: {
    browser_specific_settings: {
      gecko: {
        id: 'leetcode-visualizer@gevorgyaned.github.io',
        strict_min_version: '128.0',
      },
    },
  },
};

/** Writes the target's manifest.json into the build. */
function manifest(target: Target): Plugin {
  return {
    name: 'lcv-manifest',
    generateBundle() {
      const base = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify({ ...base, ...MANIFEST_EXTRAS[target] }, null, 2) + '\n',
      });
    },
  };
}

// Builds the extension for one browser: `vite build -c vite.extension.config.ts --mode chrome|firefox`.
// Output: dist-extension/<target>/ with content.js, manifest.json and icons.
export default defineConfig(({ mode }) => {
  if (mode !== 'chrome' && mode !== 'firefox') throw new Error(`Unknown extension target "${mode}" (use --mode chrome or --mode firefox)`);
  return {
    publicDir: 'extension/public',
    plugins: [manifest(mode)],
    build: {
      outDir: `dist-extension/${mode}`,
      emptyOutDir: true,
      lib: {
        entry: 'src/extension/content.ts',
        formats: ['iife'],
        name: 'LeetCodeVisualizer',
        fileName: () => 'content.js',
      },
    },
  };
});
