const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { PDFDocument } = require('pdf-lib');
const { runTask } = require('../electron/services/taskWorker');
const office = require('../electron/services/officeService');
const audio = require('../electron/services/audioService');

test('occupied port is skipped and the current listener stays alive', async t => {
  const server = require('node:net').createServer();
  await new Promise((resolve, reject) => server.on('error', reject).listen(0, '0.0.0.0', resolve));
  t.after(() => server.close());
  const port = server.address().port;
  const next = await require('../scripts/start-dev').findAvailablePort(port);
  assert.ok(next > port && next < port + 50);
  assert.ok(server.listening);
});

test('Office unavailable, timeout and corrupt output never return a partial PDF', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xc_test_'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'output.pdf');
  await fs.writeFile(out, 'invalid');
  const run = executor => office.exportPdf('sample.ps1', out, executor);
  await assert.rejects(run(async () => { throw { code: 42 }; }), /WPS/);
  await assert.rejects(run(async () => { throw { killed: true }; }), /超时/);
  await assert.rejects(run(async () => ({ stdout: '' })));
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  await fs.writeFile(out, await doc.save());
  const result = await run(async () => ({ stdout: 'WPS_COM' }));
  assert.equal(result.engine, 'wps-com');
  assert.equal((await PDFDocument.load(result.buffer)).getPageCount(), 2);
});

test('health reports the host and coalesces probes', async () => {
  const current = office.health();
  assert.equal(office.health(), current);
  const health = await current;
  assert.equal(health.platform, process.platform);
  assert.equal(typeof health.engines.windows_wps_com_available, 'boolean');
});

test('worker recovers after a rejected job and reports PDF progress', async () => {
  await assert.rejects(runTask('document', 'mergePdfs', { files: [] }));
  const doc = await PDFDocument.create();
  doc.addPage();
  const buffer = await doc.save();
  const progress = [];
  const result = await runTask('document', 'mergePdfs', { files: [{ buffer }, { buffer }] }, p => progress.push(p.percent));
  assert.equal((await PDFDocument.load(result.buffer)).getPageCount(), 2);
  assert.equal(progress.at(-1), 100);
});

test('Markdown body survives DOCX export', async () => {
  const result = await runTask('document', 'markdownToWord', { content: '# Title\n\nLASTMARK' });
  const zip = await require('unzipper').Open.buffer(Buffer.from(result.buffer));
  const xml = await zip.files.find(f => f.path === 'word/document.xml').buffer();
  assert.match(xml.toString(), /LASTMARK/);
});

test('spreadsheet union, intersection and quoted fields', async () => {
  const sheet = require('../electron/services/spreadsheetService');
  assert.deepEqual(sheet.parseCsvRows('id,note\n1,"a,b"'), [['id','note'],['1','a,b']]);
  const files = ['id,a\n1,x', 'id,b\n2,y'].map((csv, i) => ({ name: i + '.csv', buffer: Buffer.from(csv) }));
  for (const mode of ['union', 'intersection']) {
    const result = await runTask('spreadsheet', 'mergeSheets', { files, mode });
    assert.equal(result.columnCount, mode === 'union' ? 3 : 1);
    assert.equal(result.totalMergedRows, 2);
  }
});

test('audio trim fades, normalization, merge and speed', async () => {
  const track = { channelData: [new Float32Array(100).fill(0.5)], sampleRate: 100 };
  const trimmed = await runTask('audio', 'trimAudio', { ...track, startSec: 0, endSec: 0.8, fadeInSec: 0.1, fadeOutSec: 0.1 });
  assert.equal(trimmed.channelData[0][0], 0);
  assert.ok(trimmed.channelData[0][79] < 0.1);
  assert.equal(audio.concatAudio({ tracks: [track, trimmed], sampleRate: 100 }).length, 180);
  assert.equal(audio.changeSpeed({ ...track, speed: 2 }).length, 50);
  assert.ok(audio.adjustVolumeAndNormalize({ ...track, normalize: true }).channelData[0][1] > 0.97);
});

test('FFmpeg preserves mono duration and transcodes to MP3', { skip: process.platform !== 'win32' }, async () => {
  const fileBuffer = audio.encodeWav({ channels: 1, channelDataBuffers: [new Float32Array(4800)], sampleRate: 48000 });
  const decoded = await runTask('audio', 'decodeAudio', { fileBuffer });
  assert.equal(decoded.channelData.length, 1);
  assert.equal(decoded.channelData[0].length, 4800);
  const result = await runTask('audio', 'convertFile', { fileBuffer, format: 'mp3' });
  assert.equal(result.duration, 0.1);
  assert.ok(result.buffer.length > 100);
});

test('custom QR round trip, photo resizing and print sheet', async () => {
  const qr = await runTask('daily', 'qr', { text: 'XC123' });
  const result = await runTask('files', 'decodeQrCode', { imageBuffer: qr.blob });
  assert.equal(result.data, 'XC123');
  const spec = { name: 'sample', width: 295, height: 413 };
  const photo = await runTask('daily', 'photo', { file: qr.blob, targetBgHex: '#FFFFFF', spec });
  assert.equal(photo.width, spec.width);
  const sheet = await runTask('daily', 'print', { photoBlob: photo.blob, spec });
  assert.ok(sheet.blob.length > 0);
});

test('word diff and top-level directory filter', async () => {
  const diff = await runTask('daily', 'diff', { text1: 'one two', text2: 'one three', mode: 'words' });
  assert.equal(diff.addedCount, 1);
  const files = ['a.pdf', 'sub/b.txt', 'desktop.ini'].map(name => ({
    name: path.basename(name), relPath: 'root/' + name, fromPicker: true,
  }));
  const plan = await runTask('files', 'generateOrganizePlan', { files, rule: 'by-type', options: { onlyTopLevel: true } });
  assert.deepEqual(plan.map(f => f.fileName), ['a.pdf']);
});

test('offline OCR and searchable PDF', { timeout: 120000 }, async () => {
  const canvas = require('@napi-rs/canvas').createCanvas(600, 140);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 600, 140);
  ctx.fillStyle = 'black';
  ctx.font = '60px Arial';
  ctx.fillText('HELLO 123', 30, 90);
  const fileBuffer = canvas.toBuffer('image/png');
  const result = await runTask('ocr', 'recognize', { fileBuffer, lang: 'eng', pdf: false });
  assert.match(result.text, /123/);
  const pdf = await runTask('ocr', 'recognize', { fileBuffer, lang: 'chi_sim+eng', pdf: true });
  assert.match(pdf.text, /123/);
  assert.equal((await PDFDocument.load(pdf.buffer)).getPageCount(), 1);
});
