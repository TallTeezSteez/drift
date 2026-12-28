import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// On a phone or iPad, `tauri ios dev` sets TAURI_DEV_HOST so the device can reach this computer's dev server.
const host = process.env.TAURI_DEV_HOST;

// Text size (Settings > Look): every px font size in the app's styles is multiplied by --tx at build time, so text can
// grow without the bars and buttons growing with it. Write plain `font-size: 12px` in the CSS; this adds the rest.
// Left alone: print styles, the pinned quick-note window (paper and handwriting keep their own sizes), and any size
// that already uses var() or calc() (note text has its own setting). To pin one size, write it as calc(12px).
const PX = /(\d*\.?\d+)px/;
const textSize = {
  postcssPlugin: 'drift-text-size',
  Declaration(decl: { prop: string; value: string; source?: { input?: { file?: string } }; parent?: { type?: string; selector?: string; parent?: { type?: string; name?: string } } }) {
    if (decl.prop !== 'font-size' && decl.prop !== 'font') return;
    if (decl.source?.input?.file?.includes('node_modules')) return; // other people's styles (math, terminal)
    if (/var\(|calc\(/.test(decl.value) || !PX.test(decl.value)) return; // already worked out by hand: leave it
    const rule = decl.parent;
    if (rule?.parent?.type === 'atrule' && rule.parent.name === 'media' && /print/.test((rule.parent as { params?: string }).params ?? '')) return;
    if (/print|\.sticky/.test(rule?.selector ?? '')) return;
    if (decl.prop === 'font-size') { decl.value = decl.value.replace(PX, 'calc($1px * var(--tx, 1))'); return; }
    // font shorthand: the size is the px value right before the optional /line-height and the family
    decl.value = decl.value.replace(/(^|\s)(\d*\.?\d+)px(?=\/|\s)/, '$1calc($2px * var(--tx, 1))');
  },
};

// Whiteboard (Excalidraw): its fonts must come from the app itself (the default is a CDN, which the app's rules and CSP
// don't allow). They are served from node_modules in dev and copied into dist/excalidraw/fonts on build. The 13 MB
// Chinese handwriting font is left out; text in that script falls back to a system font.
const EX_FONTS = path.resolve('node_modules/@excalidraw/excalidraw/dist/prod/fonts');
const SKIP_FONT = 'Xiaolai';
const excalidrawFonts = (): Plugin => ({
  name: 'drift-excalidraw-fonts',
  configureServer(server) {
    server.middlewares.use('/excalidraw/fonts', (req, res, next) => {
      const file = path.join(EX_FONTS, decodeURIComponent((req.url ?? '').split('?')[0]));
      if (!file.startsWith(EX_FONTS) || file.includes(SKIP_FONT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
      res.setHeader('Content-Type', 'font/woff2');
      fs.createReadStream(file).pipe(res);
    });
  },
  closeBundle() {
    if (!fs.existsSync(EX_FONTS) || !fs.existsSync('dist')) return;
    fs.cpSync(EX_FONTS, 'dist/excalidraw/fonts', { recursive: true, filter: (src) => !src.includes(SKIP_FONT) });
  },
});

// Diagrams from text (Mermaid): ELK layout (elkjs, 1.4 MB) is swapped for a tiny stub, and Mermaid uses the app's own KaTeX instead
// of shipping a second copy. Only imports made from inside the top-level node_modules/mermaid are touched.
const MERMAID_DIR = path.resolve('node_modules/mermaid').replace(/\\/g, '/') + '/';
const mermaidTrim = (): Plugin => ({
  name: 'drift-mermaid-trim',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer || !importer.replace(/\\/g, '/').startsWith(MERMAID_DIR)) return null;
    if (source === 'elkjs' || source.startsWith('elkjs/')) return path.resolve('src/lib/elkStub.ts');
    if (source === 'katex') return path.resolve('node_modules/katex/dist/katex.mjs');
    return null;
  },
});

// PDF viewer (pdf.js): the files it may ask for while reading a PDF come from the app itself, never a CDN: character maps
// (Asian text), the two symbol fonts (other fonts come from the PC), image decoders (scans: JBIG2 / fax, JPEG 2000) and a
// color profile. Served from node_modules in dev, copied into dist/pdfjs on build. Left out on purpose: quickjs (runs
// scripts inside PDFs, which Drift never does), the Liberation fonts (only used when system fonts are off) and the
// no-WebAssembly fallbacks (the app's CSP allows WebAssembly).
const PDF_DIR = path.resolve('node_modules/pdfjs-dist');
const PDF_KEEP = /^(cmaps\/[^/]+\.bcmap|cmaps\/LICENSE|standard_fonts\/(Foxit[^/]+\.pfb|LICENSE_FOXIT)|wasm\/(jbig2\.wasm|openjpeg\.wasm|qcms_bg\.wasm|LICENSE_(?!.*QUICKJS)[A-Z0-9_]+)|iccs\/[^/]+)$/;
const pdfAssets = (): Plugin => ({
  name: 'drift-pdf-assets',
  configureServer(server) {
    server.middlewares.use('/pdfjs', (req, res, next) => {
      const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
      const file = path.join(PDF_DIR, rel);
      if (!PDF_KEEP.test(rel) || !file.startsWith(PDF_DIR) || !fs.existsSync(file)) return next();
      res.setHeader('Content-Type', rel.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    });
  },
  closeBundle() {
    if (!fs.existsSync(PDF_DIR) || !fs.existsSync('dist')) return;
    for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
      for (const name of fs.readdirSync(path.join(PDF_DIR, dir))) {
        if (!PDF_KEEP.test(`${dir}/${name}`)) continue;
        fs.mkdirSync(path.join('dist/pdfjs', dir), { recursive: true });
        fs.copyFileSync(path.join(PDF_DIR, dir, name), path.join('dist/pdfjs', dir, name));
      }
    }
  },
});

// Tauri expects a fixed port and doesn't want the screen cleared.
export default defineConfig({
  plugins: [react(), excalidrawFonts(), mermaidTrim(), pdfAssets()],
  clearScreen: false,
  css: { postcss: { plugins: [textSize] } },
  // Don't watch the Rust side: cargo rebuilds it, and watching target/ throws EBUSY on Windows.
  server: {
    port: 1420, strictPort: true, host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: 'es2022', chunkSizeWarningLimit: 2000,
    // diagram-frame.html = the hidden page Diagrams from text draw in (src/diagramFrame/), loaded only when a page has a diagram.
    rollupOptions: { input: { index: path.resolve('index.html'), diagramFrame: path.resolve('diagram-frame.html') } },
  },
  // The Grammar worker loads its optional second engine (Harper) with a dynamic import, which needs a module worker.
  worker: { format: 'es' },
});
