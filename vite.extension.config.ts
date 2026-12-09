import { defineConfig } from 'vite';

// Builds the Chrome extension: one IIFE content script plus everything in extension/ (manifest, icons).
export default defineConfig({
  publicDir: 'extension',
  build: {
    outDir: 'dist-extension',
    emptyOutDir: true,
    lib: {
      entry: 'src/extension/content.ts',
      formats: ['iife'],
      name: 'LeetCodeVisualizer',
      fileName: () => 'content.js',
    },
  },
});
