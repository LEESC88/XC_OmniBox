const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument, degrees, StandardFonts } = require('pdf-lib');
const X = require('xlsx');
const D = require('../electron/services/documentService');

async function xml(result) {
  const zip = await require('unzipper').Open.buffer(Buffer.from(result.buffer));
  return (await zip.files.find(f => f.path === 'word/document.xml').buffer()).toString();
}

async function fixture() {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const [i, size] of [[1, [600, 800]], [2, [800, 600]], [3, [600, 800]]]) {
    const page = doc.addPage(size);
    if (i === 3) page.setRotation(degrees(90));
    page.drawText('PageMark' + i, { x: 50, y: 480, size: 15, font: bold });
    for (const x of [60, 210, 360]) page.drawLine({ start: { x, y: 200 }, end: { x, y: 320 } });
    for (const y of [200, 240, 280, 320]) page.drawLine({ start: { x: 60, y }, end: { x: 360, y } });
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        page.drawText('Cell' + i + row + col, { x: 70 + col * 150, y: 295 - row * 40, size: 12 });
      }
    }
  }
  return Buffer.from(await doc.save());
}

test('PDF to Word preserves landscape, bold text, grid cells and rotated visual pages', async () => {
  const fileBuffer = await fixture();
  const result = await D.pdfToWord({ fileBuffer });
  const doc = await xml(result);
  assert.equal(result.engine, 'mixed-layout');
  assert.equal((doc.match(/<w:pgSz w:w="16000" w:h="12000" w:orient="landscape"/g) || []).length, 2);
  assert.equal((doc.match(/<w:tbl>/g) || []).length, 2);
  for (const page of [1, 2]) {
    const run = doc.split('<w:r>').find(r => r.includes('PageMark' + page));
    assert.ok(run && /<w:b[\s/>]/.test(run), 'expected bold page label');
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) assert.ok(doc.includes('Cell' + page + row + col));
    }
  }
  const single = await xml(await D.pdfToWord({ fileBuffer, startPage: 1, endPage: 2 }));
  assert.ok(single.includes('PageMark2') && !single.includes('PageMark1'));
  for (const mode of ['auto', 'image']) {
    await assert.rejects(D.pdfToWord({ fileBuffer, mode, startPage: 3 }), /页码/);
    await assert.rejects(D.pdfToWord({ fileBuffer, mode, startPage: 1, endPage: 1 }), /页码/);
  }
});

test('image-only pages are identified in auto mode', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawRectangle({ x: 25, y: 450, width: 50, height: 50 });
  const result = await D.pdfToWord({ fileBuffer: Buffer.from(await pdf.save()) });
  assert.equal(result.engine, 'page-image');
});

test('image mode renders standard fonts and preserves grid captions', async () => {
  const result = await D.pdfToWord({ fileBuffer: await fixture(), mode: 'image', endPage: 1 });
  const zip = await require('unzipper').Open.buffer(result.buffer);
  const png = await zip.files.find(f => f.path.endsWith('.png')).buffer();
  const pixels = await require('sharp')(png).extract({ left: 90, top: 580, width: 240, height: 80 }).greyscale().raw().toBuffer();
  assert.ok(pixels.some(v => v < 100), 'missing page label');
});

test('PDF edit anchors follow the displayed CropBox at quarter turns and reject invalid pages', async () => {
  const doc = await PDFDocument.create();
  for (const angle of [0, 90, 180, 270]) {
    const page = doc.addPage([600, 800]);
    page.setCropBox(50, 60, 500, 700);
    page.setRotation(degrees(angle));
  }
  const fileBuffer = Buffer.from(await doc.save());
  const patches = [0, 1, 2, 3].map(pageIndex => ({
    pageIndex, newText: 'NEW', isMoved: true, leftPercent: 20, topPercent: 30,
    widthPercent: 20, heightPercent: 5, fontSize: 14, fontFamily: 'helvetica',
  }));
  const result = await D.applyPdfTextPatches({ fileBuffer, patches });
  const pdf = await D.getDocumentTask(result.buffer).promise;
  try {
    for (let i = 1; i <= 4; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const item = (await page.getTextContent()).items.find(it => it.str === 'NEW');
      assert.ok(item);
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      assert.ok(Math.abs(x - viewport.width * 0.2) < 0.2, 'page ' + i + ' x=' + x);
      assert.ok(Math.abs(y - viewport.height * 0.341) < 0.2, 'page ' + i + ' y=' + y);
    }
  } finally {
    await pdf.destroy();
  }
  await assert.rejects(D.applyPdfTextPatches({ fileBuffer, patches: [{ ...patches[0], pageIndex: 4 }] }), /页码/);
});

test('Office rejects a shorter export even if the PDF parses', async t => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'xc_export_test_'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'short.pdf');
  await fs.writeFile(file, await fixture());
  const office = require('../electron/services/officeService');
  await assert.rejects(office.exportPdf('test', file, async () => ({ stdout: 'XC_PAGES=4\r\n' })), /仅导出 3 页/);
});

const S = require('../electron/services/spreadsheetService');
function outputRows(buffer) {
  const book = X.read(buffer, { type: 'buffer', cellDates: true });
  return X.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
}

test('CSV merge keeps duplicate columns, text IDs, literal dates, Unicode and numeric values', async () => {
  const buffer = Buffer.from('PK,PK,date,code,中文,amount\n001,002,2026-12-23,987654321098765432,北京,3.75');
  const result = await S.mergeSheets({ files: [{ name: 'table.csv', buffer }], appendSourceCol: false });
  const rows = outputRows(result.buffer);
  assert.equal(new Set(rows[0]).size, 6);
  assert.deepEqual(rows[1], ['001', '002', '2026-12-23', '987654321098765432', '北京', 3.75]);
});

test('split preview and ZIP keep ambiguous names and leading zero keys distinct', async () => {
  const keys = ['A/B', 'A:B', 'a_b', '__proto__', 'constructor', '001', '1'];
  const payload = { fileName: 'split.csv', fileBuffer: Buffer.from('key,value\n' + keys.map(k => k + ',00123').join('\n')) };
  const preview = await S.probeSplitGroups(payload);
  const result = await S.splitSheet(payload);
  assert.equal(preview.totalGroups, keys.length);
  assert.equal(result.groupsCount, keys.length);
  const zip = await require('unzipper').Open.buffer(result.zipBuffer);
  assert.equal(new Set(zip.files.map(f => f.path.toLowerCase())).size, keys.length);
  for (const item of result.items) {
    const row = outputRows(item.buffer)[1];
    assert.equal(String(row[0]), item.key);
    assert.equal(row[1], '00123');
  }
});

test('XLSX merge keeps textual codes, numbers and dates as distinct types', async () => {
  const book = X.utils.book_new();
  const day = new Date(2026, 11, 23);
  X.utils.book_append_sheet(book, X.utils.aoa_to_sheet([['code','amount','day'], ['00042',42,day]]), 'source');
  const buffer = X.write(book, { type:'buffer', bookType:'xlsx' });
  const merged = await S.mergeSheets({ files: [{ name: 'test.xlsx', buffer }], appendSourceCol: false });
  const [code, amount, exported] = outputRows(merged.buffer)[1];
  assert.equal(code, '00042');
  assert.equal(amount, 42);
  assert.equal(exported.getTime(), day.getTime());
});

test('Markdown uses explicit page breaks only outside code and repeats table headers', async () => {
  const content = ['\\newpage', '# 标题', '首段', '<!-- pagebreak -->', '\\newpage', '## 第二页',
    '| 列名 | 备注 |', '| --- | --- |', '| A\\|B | 中文 |', '', '```txt', '\\newpage', '```', '尾段', '\\newpage'].join('\n');
  const preview = await D.inspectMarkdown({ content });
  assert.equal(preview.previewBlocks.filter(b => b.type === 'pagebreak').length, 1);
  const doc = await xml(await D.markdownToWord({ content }));
  assert.equal((doc.match(/<w:pageBreakBefore\b/g) || []).length, 1);
  assert.match(doc, /首段.*w:pageBreakBefore.*第二页.*A\|B.*中文.*\\newpage.*尾段/s);
  assert.match(doc, /<w:tblHeader/);
  assert.match(doc, /<w:cantSplit/);
});
