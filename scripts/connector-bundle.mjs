// Packs the one-computer Drift connector (server/connector/stdio.mjs and what it uses) into one file that ships inside
// Drift: dist/connector/drift-connector.mjs. Settings > Connections > AI apps copies it to the app's own folder and points
// Claude desktop, Claude Code and Codex at it. Runs after `vite build` (npm run build).
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'server', 'connector');
if (!existsSync(path.join(dir, 'node_modules', '@modelcontextprotocol'))) {
  execSync('npm ci --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
}
const out = path.resolve(root, process.argv[2] ?? 'dist', 'connector', 'drift-connector.mjs');
mkdirSync(path.dirname(out), { recursive: true });
await build({
  entryPoints: [path.join(dir, 'stdio.mjs')],
  outfile: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  minify: true,
  legalComments: 'eof',
  // Some packages still call require(); give the bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});
console.log(`Drift connector packed: ${path.relative(root, out)} (${Math.round(statSync(out).size / 1024)} kB)`);
