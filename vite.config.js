import { defineConfig } from 'vite';

// base './' makes the built site work from any folder or sub-path
// (GitHub Pages project sites, Netlify, Vercel, Cloudflare Pages, or a plain file server).
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 5000,
    target: 'es2020',
  },
  server: { port: 5173, open: false },
});
