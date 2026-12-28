// Collections and drawings that belong to a page: the pure rules.  npm run test:collections
import assert from 'node:assert/strict';
const c = await import('../src/lib/collectionParts.ts'), e = await import('../src/lib/edgeParts.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const now = Date.UTC(2026, 11, 17);
const page = (path, more = {}) => ({ path, name: path.split('/').pop().replace(/\.\w+$/, ''), tags: [], kind: 'page', modified: now - 3 * 86_400_000, ...more });
const coll = (more) => ({ id: 'a', name: 'A', home: '', pages: [], rules: [], match: 'all', ...more });

t('an empty collection has nothing in it', () => {
  assert.equal(c.inCollection(coll({}), page('Notes/x.md'), now), false);
  assert.equal(c.inCollection(coll({ rules: [{ by: 'name', is: '  ' }] }), page('Notes/x.md'), now), false);
});
t('picked by hand', () => assert.equal(c.inCollection(coll({ pages: ['Notes/x.md'] }), page('Notes/x.md'), now), true));
t('each rule', () => {
  const on = (by, is, p) => c.ruleFits({ by, is }, p, now);
  assert.equal(on('tag', '#Job', page('Notes/x.md', { tags: ['job'] })), true); assert.equal(on('tag', 'job', page('Notes/x.md', { tags: ['jobs'] })), false);
  assert.equal(on('name', 'quote', page('Notes/Smith Quote.md')), true); assert.equal(on('name', 'quote', page('Quotes/Smith.md')), false);
  assert.equal(on('folder', 'Notes/Field', page('Notes/Field/Deep/x.md')), true); assert.equal(on('folder', 'Notes/Field', page('Notes/Field 2/x.md')), false);
  assert.equal(on('kind', 'board', page('Docs/x.excalidraw', { kind: 'board' })), true);
  assert.equal(on('edited', '7', page('Notes/x.md')), true); assert.equal(on('edited', '2', page('Notes/x.md')), false);
});
t('all of them, or any', () => {
  const rules = [{ by: 'tag', is: 'job' }, { by: 'name', is: 'quote' }], p = page('Notes/Quote.md');
  assert.equal(c.inCollection(coll({ rules }), p, now), false);
  assert.equal(c.inCollection(coll({ rules, match: 'any' }), p, now), true);
  assert.equal(c.inCollection(coll({ rules }), { ...p, tags: ['job'] }, now), true);
});
t('renames are followed', () => {
  const l = [coll({ pages: ['Notes/A/x.md', 'Notes/y.md'], rules: [{ by: 'folder', is: 'Notes/A' }] })];
  const m = c.remapped(l, (p) => (p === 'Notes/A' || p.startsWith('Notes/A/') ? `Notes/B${p.slice(7)}` : p));
  assert.deepEqual(m[0].pages, ['Notes/B/x.md', 'Notes/y.md']); assert.equal(m[0].rules[0].is, 'Notes/B');
  assert.equal(c.remapped(l, (p) => p), null);
  assert.equal(c.retagged([coll({ rules: [{ by: 'tag', is: 'job' }] })], 'job', 'work')[0].rules[0].is, 'work');
  assert.equal(c.retagged(l, 'job', 'work'), null);
});
t('a damaged file never breaks the menu, and unknown fields stay', () => {
  for (const x of [null, 3, {}, { collections: 'x' }, { collections: [null, {}, { id: 'a' }] }]) assert.deepEqual(c.cleanCollections(x), []);
  const [x] = c.cleanCollections({ collections: [{ id: 'a', name: ' Jobs ', pages: ['p', 3, 'p'], rules: [{ by: 'nope', is: 'x' }, { by: 'tag' }], later: 1 }] });
  assert.deepEqual([x.name, x.pages, x.rules, x.match, x.later], ['Jobs', ['p'], [{ by: 'tag', is: '' }], 'all', 1]);
});
t('which file holds a page\'s drawing', () => {
  assert.equal(e.edgeFile('Notes/Roof.md'), 'Notes/Roof.md.excalidraw');
  assert.equal(e.pageOfEdge('Notes/Roof.md.excalidraw'), 'Notes/Roof.md');
  for (const x of ['Docs/Board.excalidraw', 'Notes/Roof.md', 'Notes/Roof.md.sync-conflict-20261217-051800-DRIFT.excalidraw']) assert.equal(e.pageOfEdge(x), null);
});
t('drawings stay out of the lists while their page is there', () => {
  const f = (path) => ({ path, name: path.split('/').pop(), dir: false });
  const tree = [{ path: 'Notes', name: 'Notes', dir: true, children: [f('Notes/A.md'), f('Notes/A.md.excalidraw'), f('Notes/Gone.md.excalidraw'), f('Notes/B.excalidraw')] }];
  const r = e.withoutEdges(tree);
  assert.deepEqual(r.tree[0].children.map((x) => x.name), ['A.md', 'Gone.md.excalidraw', 'B.excalidraw']);
  assert.deepEqual([...r.edges], ['Notes/A.md']);
  const plain = [{ path: 'Notes', name: 'Notes', dir: true, children: [f('Notes/A.md')] }];
  assert.equal(e.withoutEdges(plain).tree, plain);
});
const blank = () => ({ type: 'excalidraw', version: 2, source: 'drift', elements: [], appState: {}, files: {} });
t('the page\'s card: one, first, never hidden or turned', () => {
  const card = e.cardElement({ x: 0, y: 0, h: 200 });
  assert.equal(card.id, e.CARD);
  const shape = { id: 'r', type: 'rectangle', x: 900, y: 10, width: 50, height: 50 };
  const list = e.readEdge(JSON.stringify({ ...blank(), elements: [shape, { ...card, x: 40, angle: 1, isDeleted: true, locked: true }, { ...card, id: 'copy' }] }));
  assert.deepEqual(list.elements.map((x) => x.id), [e.CARD, 'r']);
  assert.deepEqual([list.elements[0].x, list.elements[0].angle, list.elements[0].isDeleted, list.elements[0].locked], [40, 0, false, false]);
  assert.deepEqual(e.readEdge('not json').elements, []);
});
t('the card lands beside what is already drawn', () => {
  assert.deepEqual(e.cardSpot([]), { x: 0, y: 0 });
  const s = e.cardSpot([{ x: 100, y: 50, width: 300, height: 10 }, { x: -20, y: 80, width: 5, height: 5 }]);
  assert.deepEqual(s, { x: -20 - e.CARD_W - 80, y: 50 });
});
t('looking around is not a change; drawing is', () => {
  const card = e.cardElement({ x: 0, y: 0, h: 200 });
  assert.equal(e.worthSaving([card]), false);
  assert.equal(e.worthSaving([{ ...card, height: 900 }]), false); // it only grew with its words
  assert.equal(e.worthSaving([{ ...card, x: 30 }]), true);
  assert.equal(e.worthSaving([card, { id: 'r', x: 0, y: 0 }]), true);
  assert.equal(e.worthSaving([card, { id: 'r', x: 0, y: 0, isDeleted: true }]), false);
});
const el = (id, version, more = {}) => ({ id, type: 'ellipse', x: 0, y: 0, version, versionNonce: version * 7, ...more });
const ids = (l) => l.map((x) => `${x.id}${x.version}${x.isDeleted ? '-' : ''}`).sort().join();
t('two people draw: the newer of each shape, both ways round', () => {
  const a = [el('base', 1), el('mine', 1), el('moved', 4)], b = [el('base', 1), el('hers', 2), el('moved', 2)];
  assert.equal(ids(e.mergeShapes(a, b)), 'base1,hers2,mine1,moved4');
  assert.deepEqual(e.mergeShapes(a, b), e.mergeShapes(b, a));
});
t('a deleted shape stays deleted', () => {
  assert.equal(ids(e.mergeShapes([el('x', 3, { isDeleted: true })], [el('x', 2)])), 'x3-');
  const now = 1e13;
  assert.equal(e.worthKeeping(el('x', 3, { isDeleted: true, updated: now - 1000 }), now), true);
  assert.equal(e.worthKeeping(el('x', 3, { isDeleted: true, updated: now - 40 * 86_400_000 }), now), false);
});
t('whole files: one text both sides agree on', () => {
  const file = (elements, files = {}) => JSON.stringify({ ...blank(), elements, files });
  const a = file([el('a', 1), el('p', 1)], { pic1: {} }), b = file([el('b', 1), el('p', 2)], { pic2: {} });
  const ab = e.mergeDrawings(a, b), ba = e.mergeDrawings(b, a);
  assert.deepEqual(JSON.parse(ab).elements, JSON.parse(ba).elements); assert.deepEqual(Object.keys(JSON.parse(ab).files).sort(), ['pic1', 'pic2']);
  assert.equal(e.mergeDrawings(a, ab), ab, 'already has everything: the text stays the same'); assert.equal(e.mergeDrawings(ba, ab), ab);
  assert.equal(e.mergeDrawings('broken', a), null); assert.equal(e.mergeDrawings(a, '{}'), null);
});
console.log(`all ${n} passed`);
