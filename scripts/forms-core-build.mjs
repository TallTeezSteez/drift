// Bundles forms-core/index.ts into forms-core/forms-core.js (one plain script that sets window.FormsCore) for Airflow Design.
import { build } from 'vite';
await build({
  configFile: false, logLevel: 'warn', publicDir: false,
  build: {
    outDir: 'forms-core', emptyOutDir: false, copyPublicDir: false, minify: false, target: 'es2019',
    lib: { entry: 'forms-core/index.ts', name: 'FormsCore', formats: ['iife'], fileName: () => 'forms-core.js' },
  },
});
console.log('forms-core/forms-core.js built');
