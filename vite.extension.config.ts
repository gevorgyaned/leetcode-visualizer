import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

type Target = 'chrome' | 'firefox';
/** A build mode: a browser target, or `chrome-test`, the Chrome build that also runs on http://localhost. */
export type Mode = Target | 'chrome-test';

export const MODES: Mode[] = ['chrome', 'firefox', 'chrome-test'];
export const targetOf = (mode: Mode): Target => (mode === 'chrome-test' ? 'chrome' : mode);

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

const TEST_ORIGIN = 'http://localhost/*';

/** Adds http://localhost to every match list (the test build only). */
function withTestOrigin(m: Record<string, unknown>): Record<string, unknown> {
  const add = (e: { matches?: string[] }) => ({ ...e, matches: [...(e.matches ?? []), TEST_ORIGIN] });
  return {
    ...m,
    content_scripts: (m.content_scripts as { matches?: string[] }[]).map(add),
    web_accessible_resources: (m.web_accessible_resources as { matches?: string[] }[]).map(add),
  };
}

/** Writes the mode's manifest.json into the build; the version comes from package.json. */
function manifest(mode: Mode): Plugin {
  return {
    name: 'lcv-manifest',
    generateBundle() {
      const base = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
      const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
      const { manifest_version, name, ...rest } = base;
      let out: Record<string, unknown> = { manifest_version, name, version, ...rest, ...MANIFEST_EXTRAS[targetOf(mode)] };
      if (mode === 'chrome-test') out = withTestOrigin(out);
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(out, null, 2) + '\n' });
    },
  };
}

export function checkMode(mode: string): Mode {
  if (!(MODES as string[]).includes(mode)) throw new Error(`Unknown extension mode "${mode}" (use ${MODES.join(', ')})`);
  return mode as Mode;
}

// Builds the content script for one mode: `vite build -c vite.extension.config.ts --mode chrome|firefox|chrome-test`.
// Output: dist-extension/<mode>/ with content.js, manifest.json and icons. vite.parts.config.ts adds the rest.
export default defineConfig(({ mode: m }) => {
  const mode = checkMode(m);
  return {
    publicDir: 'extension/public',
    define: { __LCV_TEST__: JSON.stringify(mode === 'chrome-test') },
    plugins: [manifest(mode)],
    build: {
      outDir: `dist-extension/${mode}`,
      // Readable output for Mozilla's reviewers; Chrome gets the minified build.
      minify: targetOf(mode) === 'chrome',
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
