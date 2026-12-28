// The Drift site on Vercel: a small home page and the shared-form page (/f/<id> → f.html), plus the api/ functions next to it.
//   npm run site:build  →  site/dist  (vercel.json serves it)
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: here('.'),
  publicDir: here('../public'),
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020', rollupOptions: { input: { main: here('index.html'), f: here('f.html') } } },
  server: { port: 5180 },
});
