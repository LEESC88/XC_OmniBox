// Run explicitly with a locally installed desktop Word or WPS. Uses synthetic documents only.
process.env.XC_OFFICE_DIAGNOSTICS = '1';
const assert = require('node:assert/strict');
const { Document, Packer, Paragraph, Table, TableRow, TableCell } = require('docx');
const D = require('../electron/services/documentService');

async function inspect(fileBuffer) {
  const result = await D.wordToPdf({ fileBuffer });
  const pdf = await D.getDocumentTask(result.buffer).promise;
  try {
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.map(item => item.str).join('').replace(/\s+/g, ''));
    }
    console.log(result.engine, result.pageCount, 'pages');
    return pages;
  } finally {
    await pdf.destroy();
  }
}

async function verify() {
  const children = [new Paragraph('START123 中文首段')];
  for (let i = 0; i < 12; i++) children.push(new Paragraph('Office conversion content '.repeat(6)));
  children.push(new Paragraph({ text: 'MIDDLE456', pageBreakBefore: true }));
  children.push(new Table({ rows: ['CellLeft', 'CellRight'].map(text => new TableRow({
    children: [new TableCell({ children: [new Paragraph(text)] })],
  })) }));
  children.push(new Paragraph({ text: 'LAST789 中文末段', pageBreakBefore: true }));
  const doc = await Packer.toBuffer(new Document({ sections: [{ children }] }));
  const pages = await inspect(doc);
  assert.equal(pages.length, 3);
  assert.match(pages[0], /START123中文首段/);
  assert.match(pages[1], /MIDDLE456.*CellLeft.*CellRight/);
  assert.match(pages[2], /LAST789中文末段/);
  const content = ['# 测试文档', 'FIRST123', '<!-- pagebreak -->', '## 第二页',
    '| Code | Value |', '| --- | --- |', '| LAST456 | 末段 |'].join('\n');
  const markdown = await D.markdownToWord({ content });
  const converted = await inspect(markdown.buffer);
  assert.equal(converted.length, 2);
  assert.match(converted[0], /FIRST123/);
  assert.match(converted[1], /第二页.*LAST456.*末段/);

  const { PDFDocument, degrees } = require('pdf-lib');
  const source = await PDFDocument.create();
  for (const [i, size] of [[1, [600, 800]], [2, [800, 600]], [3, [600, 800]]]) {
    const page = source.addPage(size);
    if (i === 3) page.setRotation(degrees(90));
    page.drawText('Page' + i, { x: 50, y: 400 });
  }
  const fileBuffer = Buffer.from(await source.save());
  for (const mode of ['auto', 'image']) {
    const result = await D.pdfToWord({ fileBuffer, mode });
    const output = await inspect(result.buffer);
    assert.equal(output.length, 3, mode);
    if (mode === 'auto') {
      assert.match(output[0], /Page1/);
      assert.match(output[1], /Page2/);
    }
  }
  console.log('Word fixed-page export verified');
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
