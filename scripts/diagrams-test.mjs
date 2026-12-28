// Diagrams from text: finding ```mermaid blocks, the spots, the cache key, the boxes, the plain errors.  npm run test:diagrams
// Runs the TypeScript file directly (Node 22.18+ strips the types); it imports nothing.
import assert from 'node:assert/strict';

const d = await import('../src/lib/textDiagramParts.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

const page = '<p>Hi</p>\n<pre><code class="language-mermaid">flowchart LR\n  A[&quot;Start&quot;] --&gt; B\n</code></pre>\n<pre><code class="language-js">x &lt; 1\n</code></pre>\n'
  + '<pre><code class="language-mermaid">sequenceDiagram\r\n  A-&gt;&gt;B: hi   \r\n\r\n</code></pre>';

t('finds only mermaid blocks, in order, as their own text', () => {
  assert.deepEqual(d.findBlocks(page), ['flowchart LR\n  A["Start"] --> B', 'sequenceDiagram\n  A->>B: hi']);
  assert.deepEqual(d.findBlocks('<pre><code class="language-mermaidx">a</code></pre><pre><code>flowchart</code></pre>'), []);
  assert.deepEqual(d.findBlocks(''), []);
});
t('spots replace only mermaid blocks and are filled back by number', () => {
  const s = d.toSlots(page, 'tok');
  assert.ok(!s.includes('language-mermaid'));
  assert.ok(s.includes('language-js'));
  assert.equal((s.match(/class="mmd-slot"/g) ?? []).length, 2);
  const f = d.fillSlots(s, 'tok', ['<b>one</b>', '<b>two</b>']);
  assert.ok(f.indexOf('<b>one</b>') < f.indexOf('<b>two</b>'));
  assert.ok(!f.includes('mmd-slot'));
});
t('spots with another token or no box are left alone', () => {
  const forged = '<div class="mmd-slot" data-slot="other-0"></div>';
  assert.equal(d.fillSlots(forged, 'tok', ['<b>x</b>']), forged);
  const s = d.toSlots(page, 'tok');
  assert.ok(d.fillSlots(s, 'tok', ['only one']).includes('data-slot="tok-1"'));
});
t('cache key: same text and look = same key; look, or a real change, = new key', () => {
  assert.equal(d.cacheKey('flowchart LR\n A-->B  \n', 'mocha|dark'), d.cacheKey('flowchart LR\r\n A-->B', 'mocha|dark'));
  assert.notEqual(d.cacheKey('flowchart LR\n A-->B', 'mocha|dark'), d.cacheKey('flowchart LR\n A-->B', 'paper'));
  assert.notEqual(d.cacheKey('flowchart LR\n A-->B', 'x'), d.cacheKey('flowchart LR\n A-->C', 'x'));
});
t('boxes escape the text', () => {
  const b = d.diagramBox('A["x"] --> <script>', 'paper', '<svg></svg>');
  assert.ok(b.includes('data-mmd-src="A[&quot;x&quot;] --&gt; &lt;script&gt;"'));
  const bad = d.brokenBox('<script>alert(1)</script>', 'Oops <b>');
  assert.ok(!bad.includes('<script>') && !bad.includes('<b>'));
  assert.ok(bad.includes('class="mmd-err"'));
});
t('errors become one plain line', () => {
  assert.match(d.plainError('Parse error on line 3:\n...A-->\n-----^\nExpecting ...'), /mistake on line 3/);
  assert.match(d.plainError('No diagram type detected matching given configuration for text: hello'), /first line/);
  assert.match(d.plainError(''), /mistake/);
  assert.match(d.plainError('ELK layout is not included in Drift'), /ELK layout/);
  assert.ok(!d.plainError('x\ny').includes('\n'));
});
t('styles keep only local url(#…)', () => {
  assert.equal(d.localUrlsOnly('fill:url(#grad);background:url( "https://x.test/a.png" )'), 'fill:url(#grad);background:none');
  assert.equal(d.localUrlsOnly('@import url(https://x.test/a.css); .a{}'), ' .a{}');
});
t('picture shapes and icon packs are refused; normal diagrams are not', () => {
  assert.match(d.refuse('flowchart LR\n  A@{ img: "https://evil.test/i.png", label: "x" } --> B'), /Pictures from the web/);
  assert.match(d.refuse('flowchart LR\n  A@{ shape: rect, IMG : "x.png" }'), /Pictures/);
  assert.match(d.refuse('%%{init: {"iconPacks": ["x"]}}%%\nflowchart LR\n  A'), /Icon packs/);
  assert.equal(d.refuse('flowchart LR\n  A@{ shape: circle, label: "image" } --> B'), null);
  assert.match(d.refuse('flowchart LR\n  A@{ "img": "https://evil.test/q.png" } --> B'), /Pictures from the web/);
  assert.equal(d.refuse('flowchart LR\n  A[img: not a shape] --> B'), null);
});
t('only Mermaid\'s own keyframes are kept', () => {
  assert.deepEqual(d.KEEP_KEYFRAMES, ['dash', 'edge-animation-frame']);
});
t('cache keeps the last used', () => {
  const c = new d.Lru(2);
  c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
  assert.equal(c.get('b'), undefined);
  assert.equal(c.get('a'), 1);
  assert.equal(c.size, 2);
});

console.log(`\n${n} checks passed`);
