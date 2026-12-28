// Which source files make up the startup bundle? Reads the build's source map and adds up the bytes each file put in.
// Usage: npx vite build --sourcemap --outDir /tmp/dist-map, then node scripts/bundle-parts.mjs /tmp/dist-map/assets/index-*.js.map [how many rows]
import fs from 'node:fs';
const mapFile = process.argv[2];
const top = +(process.argv[3] || 30);
const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
const js = fs.readFileSync(mapFile.replace(/\.map$/, ''), 'utf8').split('\n');
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const bytes = new Array(map.sources.length).fill(0);
let src = 0;
map.mappings.split(';').forEach((line, li) => {
  let col = 0; let lastCol = -1; let lastSrc = -1;
  const len = (js[li] || '').length;
  for (const seg of line.split(',')) {
    if (!seg) continue;
    const v = []; let shift = 0; let val = 0;
    for (const ch of seg) {
      const d = B64.indexOf(ch); val += (d & 31) << shift;
      if (d & 32) shift += 5; else { v.push(val & 1 ? -(val >> 1) : val >> 1); shift = 0; val = 0; }
    }
    col += v[0];
    if (lastSrc >= 0) bytes[lastSrc] += col - lastCol;
    if (v.length > 1) { src += v[1]; lastSrc = src; } else lastSrc = -1;
    lastCol = col;
  }
  if (lastSrc >= 0) bytes[lastSrc] += len - lastCol;
});
const rows = map.sources.map((s, i) => [s.replace(/^(\.\.\/)+/, ''), bytes[i]]);
const group = {};
for (const [s, n] of rows) {
  const k = s.includes('node_modules/') ? 'npm: ' + s.split('node_modules/').pop().split('/').slice(0, s.split('node_modules/').pop().startsWith('@') ? 2 : 1).join('/') : s;
  group[k] = (group[k] || 0) + n;
}
const total = Object.values(group).reduce((a, b) => a + b, 0);
console.log('total mapped', (total / 1000).toFixed(1), 'kB');
Object.entries(group).sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, n]) => console.log(String((n / 1000).toFixed(1)).padStart(7), 'kB ', k));
