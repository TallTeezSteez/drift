// Words inside Office files (src/lib/officeText.ts). Run: npm run test:filetext
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx';
const { officeText } = await import('../src/lib/officeText.ts');
const zip = (o) => zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strToU8(v)])));

const real = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('Gas '), new TextRun({ text: 'pressure', bold: true })] }), new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('3.5 in. w.c.')] }), new TableCell({ children: [new Paragraph('R&D <ok>')] })] })] })] }] }));
assert.equal(officeText('a.docx', new Uint8Array(real)).trim(), 'Gas pressure\n3.5 in. w.c.\nR&D <ok>');
assert.equal(officeText('a.pptx', zip({ 'ppt/slides/slide10.xml': '<a:p><a:t>Ten</a:t></a:p>', 'ppt/slides/slide2.xml': '<a:p><a:t>Two</a:t></a:p>', 'ppt/media/x.png': 'x' })), 'Two\n\fTen\n');
assert.equal(officeText('a.xlsx', zip({ 'xl/sharedStrings.xml': '<sst><si><t>Furnace &amp; coil</t></si><si><r><t>80</t></r><r><t>k BTU</t></r></si></sst>', 'xl/worksheets/sheet1.xml': '<c t="inlineStr"><is><t>Own words</t></is></c><c><v>0</v></c>' })), 'Furnace & coil\n80k BTU\n\nOwn words');
assert.equal(officeText('a.docx', zip({ 'word/document.xml': '<w:p><w:t>A&#233;&#x1F3D5;&bogus;</w:t><w:tab/><w:t>b</w:t></w:p>' })), 'Aé🏕&bogus; b\n');
assert.throws(() => officeText('a.docx', strToU8('not a zip')));
console.log('Office file words: all passed');
