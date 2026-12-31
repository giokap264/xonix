import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // Relative asset URLs work on GitHub Pages project sites (`/<repo>/`).
  // Keep `/` in local dev so `http://localhost:5173/?lang=it` stays unchanged.
  base: command === 'build' ? './' : '/',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
}));
