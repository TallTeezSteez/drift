// Screen = paper check for docs: does the page view end every page on the same word as the printout?
// Prints the first numbered word of every page, screen / print, and marks the ones that differ. Run it after touching
// src/editors/docPages.ts, the `.print-doc.paged` rules, src/ui/Print.tsx or the doc editor's text CSS.
//
//   npx vite --port 5199 --strictPort        (in another terminal: the browser preview)
//   node scripts/print-compare.mjs           (needs Playwright + Chrome, and pdftotext / pdfinfo from poppler)
//
// Env: PROSE=1 uneven words like real writing (run both ways), PARTS=1 title + table of contents + footnotes,
// EXTRA=1 quote / nested list / code / tasks, PAGE='{"size":12,"line":2,"sheet":{"paper":"a4"}}' a page setup,
// PLAYWRIGHT=<path to playwright/index.mjs>, CHROME=<chrome binary>, URL=<preview address>, OUT=<folder for the pdf>.
// Use fonts the machine has (the same fallback is not promised on screen and on paper).
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
import fs from 'fs';
import { execSync } from 'child_process';
const PDF = `${process.env.OUT || '/tmp'}/drift-print-compare.pdf`;
const S = 'The crew set the furnace, tied in the supply plenum and ran the line set along the joists. Static pressure was checked at the return drop and again after the filter rack. ';
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const TAILS = ['', '', 'a', 'in', 'fit', 'fine', 'affix', 'office', 'profile', 'flow,', 'ing.', 'iffy', 'e', 'tion', 'ly', 'ment;', 'ful', 'afflict'];
// PROSE=1: every word still has its number, plus a tail of 0 to 7 letters, so lines fill up the uneven way real writing does
const W = (i) => (process.env.PROSE ? `w${i}${TAILS[Math.floor(rnd() * TAILS.length)]}` : `w${i}`);
let n = 0; const words = (k) => Array.from({ length: k }, () => W(++n)).join(' ');
let html = '<h1>Install Standards</h1><p>Example install department</p>';
for (let i = 1; i <= 22; i++) html += (i % 5 === 1 ? `<h2>Section ${Math.ceil(i / 5)}</h2>` : '') + `<p>${words(60 + (i % 5) * 45)}</p>`;
html += '<ul>' + Array.from({ length: 25 }, () => `<li><p>${words(22)}</p></li>`).join('') + '</ul>';
html += '<table><tbody>' + Array.from({ length: 40 }, () => `<tr><td><p>${words(3)}</p></td><td><p>${words(4)}</p></td></tr>`).join('') + '</tbody></table>' + `<p>${words(300)}</p>`;
if (process.env.PARTS) { html = html.replace('<h1>Install Standards</h1><p>Example install department</p>', '<p data-pstyle="title">Install Standards</p><p data-pstyle="subtitle">Example install department</p><div data-type="toc"></div>');
  let k = 0; html = html.replace(/w(40|400|1500|2600|3300) /g, (m) => `${m.trim()}<span data-fn="f${++k}" class="fnref"></span> `);
  html += '<ol data-type="footnotes">' + Array.from({ length: k }, (_, i) => `<li data-fn="f${i + 1}">${i === 2 ? words(70) : 'Note ' + (i + 1) + ' ' + words(6)}</li>`).join('') + '</ol>'; console.error('notes', k); }
const page = JSON.parse(process.env.PAGE || 'null'); if (process.env.EXTRA) html = html.replace('<ul>', '<h3>Third</h3><blockquote><p>quote</p></blockquote><ol><li><p>one</p><ul><li><p>in</p></li></ul></li></ol><pre><code>code\nmore</code></pre><hr><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>task</p></li></ul><ul>');
const fsData = { Inbox: { dir: true, modified: 1 }, Notes: { dir: true, modified: 1 }, Docs: { dir: true, modified: 1 }, 'Docs/T.ddoc': { text: JSON.stringify({ drift: 1, html, ...(page ? { page } : {}) }), modified: Date.now() } };
const session = { spaces: [{ id: 's1', name: 'Main', focused: 0, panes: [{ id: 'p1', active: 't1', tabs: [{ id: 't1', path: 'Docs/T.ddoc', kind: 'ddoc' }] }] }], current: 0 };
const settings = { homeOn: false, glass: false, uiScale: 1, print: { paper: 'Letter', orientation: 'portrait', margins: 'normal', scale: 100, title: false, pageNumbers: false, date: false, keepColors: false } };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); p.setDefaultTimeout(20000);
await p.addInitScript(([f, s, st]) => { if (!localStorage.getItem('seeded')) { localStorage.setItem('drift-fs-v1', f); localStorage.setItem('drift-session', s); localStorage.setItem('drift-settings-v1', st); localStorage.setItem('seeded', '1'); } }, [JSON.stringify(fsData), JSON.stringify(session), JSON.stringify(settings)]);
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(process.env.URL || 'http://localhost:5199/'); await p.waitForSelector('.docpage .ProseMirror', { timeout: 30000 }); await p.waitForTimeout(2000);
console.error('loaded');
// screen: the first numbered word at or below each page's top
const screen = await p.evaluate(() => { const pm = document.querySelector('.docpage .ProseMirror'); const r = pm.getBoundingClientRect();
  const starts = [r.top, ...[...pm.querySelectorAll('.pgband')].map((e) => e.getBoundingClientRect().bottom - 2), ...[...pm.querySelectorAll('.pgcut')].map((e) => e.getBoundingClientRect().top)].sort((a, b) => a - b);
  const tw = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT); const marks = [];
  for (let t = tw.nextNode(); t; t = tw.nextNode()) { if (t.parentElement.closest('.pgcuts')) continue; const re = /w\d+/g; let m; while ((m = re.exec(t.textContent))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); marks.push([m[0], rg.getBoundingClientRect().top]); } }
  return { pages: starts.length, first: starts.map((y) => (marks.find((m) => m[1] >= y - 1) || [''])[0]), zoom: r.width / pm.offsetWidth }; });
console.error('screen done');
await p.keyboard.press('Control+p'); await p.waitForSelector('.printdlg'); await p.evaluate(() => { window.print = () => {}; }); await p.click('.printdlg button.primary'); await p.waitForTimeout(800); console.error('printed');
await p.emulateMedia({ media: 'print' }); fs.writeFileSync(PDF, await p.pdf({ preferCSSPageSize: true })); await b.close();
const pages = +execSync(`pdfinfo ${PDF}`).toString().match(/Pages:\s+(\d+)/)[1];
const first = []; for (let i = 1; i <= pages; i++) first.push((execSync(`pdftotext -f ${i} -l ${i} ${PDF} -`).toString().match(/w\d+/) || [''])[0]);
console.log('screen pages', screen.pages, 'print pages', pages, 'zoom', screen.zoom);
console.log('page starts (screen / print):'); for (let i = 0; i < Math.max(pages, screen.pages); i++) console.log(` ${i + 1}: ${screen.first[i] ?? '-'} / ${first[i] ?? '-'}${screen.first[i] === first[i] ? '' : '   <- differs by ' + (parseInt((screen.first[i] || 'w0').slice(1)) - parseInt((first[i] || 'w0').slice(1))) + ' words'}`);
