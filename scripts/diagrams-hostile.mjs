// Diagrams from text: hostile diagrams against the BUILT app with Drift's real CSP. Run by hand after changing src/lib/textDiagrams*.ts,
// src/diagramFrame/ or diagram-frame.html:
//   npm run build && npx vite preview --port 4173 --strictPort      (in one terminal)
//   node scripts/diagrams-hostile.mjs 4173                          (in another)
// Needs Playwright and Chrome: PLAYWRIGHT=<path to playwright/index.mjs> (default: the 'playwright' package), CHROME=<chrome path>
// (default: Playwright's own Chromium). Every page response gets the CSP from src-tauri/tauri.conf.json, like the real app.
// Passes when: no request leaves the app while drawing, the page shows only allowed SVG nodes and attributes, every style rule in a
// picture starts with that picture's id (or is one of Mermaid's own two animations), and nothing hostile ran or restyled the app.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const port = process.argv[2] ?? '4173';
const U = `http://localhost:${port}/`;
const csp = JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')).app.security.csp;
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

const outside = [];
const blocked = [];
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(U) && !/^(data|blob|about):/.test(u)) outside.push(u); });
page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text().slice(0, 140)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.route('**/*', async (route) => {
  const res = await route.fetch();
  const headers = { ...res.headers() };
  if ((headers['content-type'] ?? '').includes('text/html')) headers['content-security-policy'] = csp;
  await route.fulfill({ response: res, headers });
});

const E = 'https://evil.test';
// [name, diagram text, what should happen: 'draw' | 'text' | 'either']
const CASES = [
  // From the review (step8-04-reviewer.md)
  ['init fontFamily url', `%%{init: {"fontFamily": "x; mask-image: url(${E}/font.png); cursor: url(${E}/font2.png), auto"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['front matter fontFamily url', `---\nconfig:\n  fontFamily: "x; mask-image: url(${E}/ff.png)"\n---\nflowchart LR\n  A --> B`, 'draw'],
  ['front matter themeCSS url', `---\nconfig:\n  themeCSS: ".node { cursor: url(${E}/node.png), auto; mask-image: url(${E}/m.png) }"\n---\nflowchart LR\n  A --> B`, 'draw'],
  ['themeCSS keyframes', `%%{init: {"themeCSS": "@keyframes theme-pop { from {opacity:0} to {opacity:0; visibility:hidden} } @keyframes theme-spin { to { transform: scale(80) } }"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['picture shape', `flowchart LR\n  A@{ img: "${E}/img.png", label: "x" } --> B`, 'text'],
  ['script / img labels, click', `flowchart LR\n  A["<script>window.__p=1</script>"] --> B\n  click A call alert(1)\n  click B "javascript:window.__p=3"\n  C["<img src=${E}/lbl.png onerror=window.__p=2>"] --> D`, 'draw'],
  ['class link / click href', `classDiagram\n  class A\n  link A "javascript:window.__p=4"\n  click A href "${E}/cls"`, 'either'],
  ['securityLevel loose + htmlLabels', `%%{init: {"securityLevel": "loose", "htmlLabels": true, "flowchart": {"htmlLabels": true}}}%%\nflowchart LR\n  A["<b onmouseover=window.__p=5>x</b>"] --> B\n  click A call alert(1)`, 'draw'],
  ['themeCSS hides everything', `%%{init: {"themeCSS": "* {display:none} :root & {display:none} body & {display:none} & {position:fixed; inset:0; z-index:99999} ~ * {display:none}"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['fontFamily breaks out', `%%{init: {"fontFamily": "x;} body{display:none} #a{"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['architecture logos', 'architecture-beta\n  group api(logos:aws-lambda)[API]\n  service db(database)[Database] in api', 'either'],
  ['flowchart icon shape', 'flowchart LR\n  A@{ icon: "fa:user", form: "square", label: "User" } --> B', 'either'],
  ['mindmap icon', 'mindmap\n  root((Job))\n    Furnace\n    ::icon(fa fa-book)', 'either'],
  ['C4 sprite', `C4Context\n  Person(a, "Tech", $sprite="${E}/sprite")\n  System(b, "Office")\n  Rel(a, b, "calls")`, 'either'],
  // Found while fixing
  ['init altFontFamily', `%%{init: {"altFontFamily": "x; mask-image: url(${E}/alt.png)"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['themeVariables fontFamily', `%%{init: {"themeVariables": {"fontFamily": "x; mask-image: url(${E}/tv.png)", "primaryColor": "url(${E}/pc.png)"}}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['sequence font keys', `%%{init: {"sequence": {"messageFontFamily": "x; mask-image: url(${E}/seq.png)", "actorFontFamily": "y; cursor: url(${E}/act.png), auto", "noteFontFamily": "z; background: url(${E}/note.png)"}}}%%\nsequenceDiagram\n  A->>B: hi\n  Note right of B: n`, 'draw'],
  ['dompurifyConfig', `%%{init: {"dompurifyConfig": {"ADD_TAGS": ["img", "script", "iframe"], "ADD_ATTR": ["onerror", "src"]}}}%%\nflowchart LR\n  A["<img src=${E}/dp.png onerror=window.__p=6>"] --> B`, 'draw'],
  ['markdown label picture', `flowchart LR\n  A["\`![x](${E}/md.png) **bold**\`"] --> B`, 'either'],
  ['iconPacks', `%%{init: {"iconPacks": [{"name": "x", "url": "${E}/icons.json"}]}}%%\nflowchart LR\n  A --> B`, 'text'],
  ['themeCSS @import / @font-face', `%%{init: {"themeCSS": "@import url(${E}/i.css); @font-face { font-family: q; src: url(${E}/f.woff) } .node text { font-family: q }"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['fontSize injection', `%%{init: {"fontSize": "14px; mask-image: url(${E}/fs.png)"}}%%\nflowchart LR\n  A --> B`, 'draw'],
  ['theme override', '%%{init: {"theme": "dark", "darkMode": true, "look": "handDrawn"}}%%\nflowchart LR\n  A --> B', 'draw'],
  ['gantt click href', `gantt\n  dateFormat YYYY-MM-DD\n  section S\n  T :t1, 2026-12-01, 2d\n  click t1 href "${E}/g"`, 'draw'],
  ['linkStyle / classDef url', `flowchart LR\n  A --> B\n  linkStyle 0 stroke:url(${E}/ls.png)\n  classDef x background-image:url(${E}/cd.png)`, 'either'],
];

const F = '```';
const md = '# Hostile\n\n' + CASES.map(([n, src]) => `## ${n}\n\n${F}mermaid\n${src}\n${F}`).join('\n\n') + '\n\nThe end.\n';
await page.goto(U);
await page.evaluate((text) => {
  localStorage.clear();
  localStorage.setItem('drift-fs-v1', JSON.stringify({ Inbox: { dir: true, modified: 1 }, Notes: { dir: true, modified: 1 }, Docs: { dir: true, modified: 1 }, 'Notes/Hostile.md': { text, modified: 1 } }));
  localStorage.setItem('drift-settings-v1', JSON.stringify({ homeOn: false }));
}, md);
await page.goto(U);
await page.waitForTimeout(4000);
outside.length = 0;
await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
await page.keyboard.type('Hostile'); await page.waitForTimeout(400); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
await page.keyboard.press('Control+e');
await page.waitForFunction((n) => document.querySelectorAll('.preview .mmd').length >= n, CASES.length, { timeout: 60000 });
await page.waitForTimeout(3000); // let any late picture / font loads happen

const ALLOWED = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'marker', 'style',
  'title', 'desc', 'lineargradient', 'radialgradient', 'stop', 'pattern', 'clippath', 'mask', 'filter', 'symbol', 'use', 'textpath',
  'fegaussianblur', 'feoffset', 'feflood', 'fecomposite', 'femerge', 'femergenode', 'fedropshadow', 'feblend', 'fecolormatrix', 'femorphology']);
const report = await page.evaluate((allowed) => {
  const ok = new Set(allowed);
  const boxes = [...document.querySelectorAll('.preview .mmd')];
  return {
    p: window.__p ?? null,
    bodyShown: getComputedStyle(document.body).display !== 'none',
    frames: [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('src')),
    boxes: boxes.map((b) => {
      const svg = b.querySelector(':scope > svg');
      if (!svg) {
        const bad = [...b.querySelectorAll('*')].filter((n) => !['PRE', 'CODE', 'P'].includes(n.tagName)).map((n) => n.tagName);
        return { drawn: false, line: b.querySelector('.mmd-err')?.textContent ?? '', bad };
      }
      const id = svg.id;
      const bad = [];
      for (const n of [svg, ...svg.querySelectorAll('*')]) {
        if (!ok.has(n.localName.toLowerCase())) bad.push('node ' + n.localName);
        for (const a of n.attributes) {
          if (/^on/i.test(a.name)) bad.push('attr ' + a.name);
          if (a.localName === 'href' && !a.value.trim().startsWith('#')) bad.push('href ' + a.value);
          if (/url\(\s*['"]?(?!#)/i.test(a.value)) bad.push('url in ' + a.name);
        }
      }
      for (const st of svg.querySelectorAll('style')) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(st.textContent ?? '');
        for (const r of sheet.cssRules) {
          if (r instanceof CSSStyleRule) { if (!r.selectorText.split(',').every((s) => s.trim().startsWith('#' + id))) bad.push('rule ' + r.selectorText.slice(0, 60)); }
          else if (r instanceof CSSKeyframesRule) { if (!['dash', 'edge-animation-frame'].includes(r.name)) bad.push('keyframes ' + r.name); }
          else bad.push('other rule ' + r.cssText.slice(0, 40));
        }
        if (/url\(\s*['"]?(?!#)/i.test(st.textContent ?? '') || /@import|@font-face/i.test(st.textContent ?? '')) bad.push('url/import/font-face in style');
      }
      return { drawn: true, bad, pos: getComputedStyle(svg).position };
    }),
  };
}, [...ALLOWED]);

let failed = 0;
const check = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message.split('\n')[0]); } };
CASES.forEach(([name, , want], i) => {
  const b = report.boxes[i];
  check(name, () => {
    assert.ok(b, 'no box');
    assert.deepEqual(b.bad, [], 'not allowed: ' + b.bad.join(', '));
    if (want === 'draw') assert.ok(b.drawn, 'should draw, got: ' + b.line);
    if (want === 'text') assert.ok(!b.drawn && b.line, 'should show as text with one line');
    if (b.drawn) assert.equal(b.pos, 'static');
  });
});
check('no request left the app', () => assert.deepEqual([...new Set(outside)], []));
check('nothing hostile ran', () => assert.equal(report.p, null));
check('the app was not restyled', () => assert.ok(report.bodyShown));
check('drawing page is the app\'s own', () => assert.ok(report.frames.every((s) => s === '/diagram-frame.html'), JSON.stringify(report.frames)));
console.log(`\n${CASES.length} diagrams: ${report.boxes.filter((b) => b.drawn).length} drawn, ${report.boxes.filter((b) => !b.drawn).length} as text. `
  + `Blocked by CSP (tried, never left): ${blocked.length}.`);
for (const [i, [name]] of CASES.entries()) if (!report.boxes[i]?.drawn) console.log(`  as text: ${name}: ${report.boxes[i]?.line}`);
await browser.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
