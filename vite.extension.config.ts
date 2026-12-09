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
        // 140 is the first version that understands data_collection_permissions, which AMO requires.
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['none'] },
        // Firefox checks this about once a day and installs newer signed versions on its own.
        // GitHub serves the newest release's updates.json here (written by release-firefox.yml).
        update_url: 'https://github.com/gevorgyaned/leetcode-visualizer/releases/latest/download/updates.json',
      },
    },
  },
};

/** Writes the target's manifest.json into the build; the version comes from package.json. */
function manifest(target: Target): Plugin {
  return {
    name: 'lcv-manifest',
    generateBundle() {
      const base = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
      const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
      const { manifest_version, name, ...rest } = base;
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify({ manifest_version, name, version, ...rest, ...MANIFEST_EXTRAS[target] }, null, 2) + '\n',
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
      // Readable output for Mozilla's reviewers; Chrome gets the minified build.
      minify: mode === 'chrome',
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
