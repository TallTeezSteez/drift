// Board tools math: mind-map spots, frame order, storyboard panels, page card words.  npm run test:boards
import assert from 'node:assert/strict';
const b = await import('../src/whiteboard/boardParts.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('first child sits level with its parent, to the right', () => {
  assert.deepEqual(b.childSpot({ x: 0, y: 0, width: 180, height: 56 }, []), { x: 270, y: 0 });
});
t('next child goes under the lowest one', () => {
  assert.deepEqual(b.childSpot({ x: 0, y: 0, width: 180, height: 56 }, [{ x: 270, y: 0, width: 180, height: 56 }, { x: 270, y: 80, width: 180, height: 90 }]), { x: 270, y: 194 });
});
t('root is centered', () => assert.deepEqual(b.rootSpot({ x: 100, y: 100 }), { x: 10, y: 72 }));
t('frames read in rows, left to right', () => {
  const f = (name, x, y) => ({ name, x, y, width: 100, height: 100 });
  assert.deepEqual(b.frameOrder([f('c', 0, 300), f('b', 200, 10), f('a', 0, 0)]).map((x) => x.name), ['a', 'b', 'c']);
});
t('numbered frames play by number', () => {
  const f = (name, x, y) => ({ name, x, y, width: 100, height: 100 });
  assert.deepEqual(b.frameOrder([f('Shot 2', 0, 0), f('Shot 10', 0, 500), f('Shot 1', 900, 0)]).map((x) => x.name), ['Shot 1', 'Shot 2', 'Shot 10']);
});
t('storyboard makes rows of three', () => {
  const s = b.storyboard(5, { x: 0, y: 0 });
  assert.equal(s.length, 5);
  assert.equal(s[3].frame.x, 0);
  assert.ok(s[3].frame.y > s[0].note.y + s[0].note.height);
  assert.equal(s[1].frame.x, b.PANEL.width + b.PANEL.gapX);
  assert.equal(b.storyboard(500, { x: 0, y: 0 }).length, 60);
});
t('page card words drop markdown and front matter', () => {
  const md = '---\ntags: [a]\n---\n# Plan\n\nSome **bold** and [[Other page|a link]].\n- [ ] to do\n- item\n```\ncode\n```\n> quote';
  assert.equal(b.cardText('Plan', md), 'Plan\n\nSome bold and a link.\n☐ to do\n• item\nquote');
});
console.log(`\n${n} checks passed`);
