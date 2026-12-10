import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import { checkMode, targetOf } from './vite.extension.config.ts';

/** The Pyodide files the debugger loads at run time (see the design's Constraints). */
const PYODIDE_FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

/** Copies the bundled Pyodide into <outDir>/pyodide/. */
function copyPyodide(outDir: string): Plugin {
  return {
    name: 'lcv-pyodide',
    closeBundle() {
      const to = resolve(outDir, 'pyodide');
      mkdirSync(to, { recursive: true });
      for (const f of PYODIDE_FILES) cpSync(resolve('node_modules/pyodide', f), resolve(to, f));
    },
  };
}

// Builds the parts beside the content script, into the same folder (run after vite.extension.config.ts):
//   LCV_PART=editor   → editor.js, the main-world script that reads LeetCode's code editor
//   LCV_PART=debugger → debugger.html, its script and worker, plus pyodide/
// `LCV_PART=… vite build -c vite.parts.config.ts --mode chrome|firefox|chrome-test`
export default defineConfig(({ mode: m }): UserConfig => {
  const mode = checkMode(m);
  const outDir = resolve(`dist-extension/${mode}`);
  const minify = targetOf(mode) === 'chrome';
  const part = process.env.LCV_PART;
  const define = { __LCV_TEST__: JSON.stringify(mode === 'chrome-test') };
  if (part === 'editor') {
    return {
      publicDir: false,
      define,
      build: {
        outDir,
        emptyOutDir: false,
        minify,
        lib: { entry: 'src/extension/editor-bridge.ts', formats: ['iife'], name: 'LeetCodeVisualizerEditor', fileName: () => 'editor.js' },
      },
    };
  }
  if (part === 'debugger') {
    return {
      root: 'src/extension/debugger',
      base: './',
      publicDir: false,
      define,
      plugins: [copyPyodide(outDir)],
      worker: { format: 'es', rollupOptions: { output: { entryFileNames: 'worker.js' } } },
      build: {
        outDir,
        emptyOutDir: false,
        minify,
        // Readable, stable names: Mozilla's reviewers read these files.
        rollupOptions: {
          input: resolve('src/extension/debugger/debugger.html'),
          output: { entryFileNames: 'debugger.js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' },
        },
      },
    };
  }
  throw new Error('Set LCV_PART=editor or LCV_PART=debugger');
});
