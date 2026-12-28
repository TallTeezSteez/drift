// OneNote import: reading a "Single File Web Page" (.mht) the way OneNote saves one.  npm run test:onenote
import assert from 'node:assert/strict';
const p = await import('../src/lib/mhtParts.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
const mht = [
  'MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="----=_NextPart_01"', '', 'This is a multi-part message.', '',
  '------=_NextPart_01', 'Content-Location: file:///C:/Users/W/Job%20notes.htm', 'Content-Transfer-Encoding: quoted-printable',
  'Content-Type: text/html; charset="utf-8"', '',
  '<html><head><title>Job notes</title></head><body><p>Caf=C3=A9 run =E2=80=94 check the =',
  'filter</p><img src=3D"Job%20notes_files/image001.png"><img src=3D"cid:pic2"></body></html>', '',
  '------=_NextPart_01', 'Content-Location: file:///C:/Users/W/Job%20notes_files/image001.png', 'Content-Transfer-Encoding: base64', 'Content-Type: image/png', '', png, '',
  '------=_NextPart_01', 'Content-ID: <pic2>', 'Content-Transfer-Encoding: base64', 'Content-Type: image/jpeg', '', png, '',
  '------=_NextPart_01--', '',
].join('\r\n');

t('reads the parts', () => {
  const parts = p.readMht(mht);
  assert.equal(parts.length, 3);
  assert.equal(parts[0].type, 'text/html');
  assert.match(parts[0].text, /Café run — check the filter/);
  assert.deepEqual([...parts[1].data], [0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
});
t('finds pictures by file name and cid', () => {
  const parts = p.readMht(mht);
  assert.equal(p.partFor(parts, 'Job%20notes_files/image001.png'), parts[1]);
  assert.equal(p.partFor(parts, 'cid:pic2'), parts[2]);
  assert.equal(p.partFor(parts, 'other.png'), undefined);
});
t('picture names and title', () => {
  const parts = p.readMht(mht);
  assert.equal(p.pictureName(parts[1], 1), 'image001.png');
  assert.equal(p.pictureName(parts[2], 2), 'picture 2.jpg');
  assert.equal(p.mhtTitle(parts[0].text, 'x'), 'Job notes');
  assert.equal(p.mhtTitle('<p>none</p>', 'Fallback'), 'Fallback');
});
t('not an mht', () => { assert.equal(p.readMht('').length, 0); });
console.log(`\n${n} groups passed`);
