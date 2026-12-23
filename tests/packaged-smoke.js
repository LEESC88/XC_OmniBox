// Launch with Electron in a hidden main process to exercise worker module resolution.
const path = require('node:path');
const assert = require('node:assert/strict');
const { app } = require('electron');
const root = path.resolve(process.argv[2] || 'release/win-unpacked');
const archive = path.join(root, 'resources', 'app.asar');

app.whenReady().then(async () => {
  const load = require('node:module').createRequire(path.join(archive + '.unpacked', 'package.json'));
  const { runTask } = require(path.join(archive, 'electron/services/taskWorker.js'));
  async function verify() {
    const result = await runTask('document', 'markdownToWord', { content: '# Desktop' });
    assert.ok(result.buffer.length);
    console.log('DOCX OK');
    const pdf = await load('pdf-lib').PDFDocument.create();
    pdf.addPage([400, 300]).drawText('DesktopFont', { x: 30, y: 150 });
    const imageDoc = await runTask('document', 'pdfToWord', {
      fileBuffer: Buffer.from(await pdf.save()), mode: 'image',
    });
    const zip = await load('unzipper').Open.buffer(Buffer.from(imageDoc.buffer));
    const image = await zip.files.find(file => file.path.endsWith('.png')).buffer();
    const pixels = await load('sharp')(image).flatten({ background: '#fff' }).greyscale().raw().toBuffer();
    assert.ok(pixels.some(value => value < 100), 'Missing standard PDF glyphs');
    console.log('PDF standard fonts OK');
    const qr = await runTask('daily', 'qr', { text: 'XC123' });
    assert.equal((await runTask('files', 'decodeQrCode', { imageBuffer: qr.blob })).data, 'XC123');
    console.log('Canvas / Sharp OK');
    const fileBuffer = await runTask('audio', 'encodeWav', {
      sampleRate: 48000, channels: 1, channelDataBuffers: [new Float32Array(4800)],
    });
    const mp3 = await runTask('audio', 'convertFile', { fileBuffer, format: 'mp3' });
    assert.equal(mp3.duration, 0.1);
    console.log('FFmpeg / MP3 OK');
    const canvas = load('@napi-rs/canvas').createCanvas(600, 140);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 600, 140);
    ctx.fillStyle = 'black';
    ctx.font = '60px Arial';
    ctx.fillText('HELLO 123', 30, 90);
    const text = await runTask('ocr', 'recognize', {
      fileBuffer: canvas.toBuffer('image/png'), lang: 'chi_sim+eng', pdf: false,
    });
    assert.match(text.text, /123/);
    console.log('OCR OK');
  }
  await verify();
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
setTimeout(() => app.exit(2), 90000);
