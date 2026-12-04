import { defineConfig } from 'vite';

// base './' so the build works on any static host (e.g. GitHub Pages sub-path).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    // Phaser alone is ~1.2 MB minified; that is expected for this project.
    chunkSizeWarningLimit: 1600,
  },
});
