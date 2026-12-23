// Run one workload per process: node tests/large-files.js audio|audio-ipc|local|decode|decode-local|sheet|image|pdf|limit
const { runTask, runIpcTask } = require('../electron/services/taskWorker');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { setTimeout: wait } = require('node:timers/promises');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const mib = bytes => Math.round(bytes / 1048576);
const rss = () => mib(process.memoryUsage.rss());

async function fixture(kind, dir) {
  if (kind === 'limit') {
    const filePath = path.join(dir, 'too-long.flac');
    await exec(require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),
      ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
        '-t', '1500', '-c:a', 'flac', filePath], { windowsHide: true });
    return async () => {
      await assert.rejects(runTask('audio', 'convertFile', { filePath, format: 'mp3' }), /512 MiB/);
      return 0;
    };
  }
  if (['audio', 'audio-ipc', 'local', 'decode', 'decode-local'].includes(kind)) {
    const filePath = path.join(dir, 'stereo.wav');
    await exec(require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),
      ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=300',
        '-ac', '2', '-c:a', 'pcm_s16le', filePath], { windowsHide: true });
    return async () => {
      const input = kind.endsWith('local') ? { filePath } : { fileBuffer: (await fs.readFile(filePath)).buffer };
      if (kind.startsWith('decode')) {
        const r = await runTask('audio', 'decodeAudio', input);
        assert.equal(r.channelData.length, 2);
        assert.equal(r.channelData[0].length, 14400000);
        assert.ok(r.normalizationGain > 1);
        return r.channelData[0].byteLength * 2;
      }
      const dispatch = kind === 'audio-ipc' ? runIpcTask : runTask;
      const r = await dispatch('audio', 'convertFile', { ...input, format: 'mp3', mp3Bitrate: 128 });
      assert.ok(Math.abs(r.duration - 300) < 0.05);
      assert.ok(r.buffer.length > 4700000 && r.buffer.length < 4900000);
      return r.buffer.length;
    };
  }
  if (kind === 'sheet') {
    const csv = Buffer.from('a,b,c,d,e,f,g,h\n' + Array.from({ length: 30000 },
      (_, i) => [i, 'Name' + i, i + 1, 4, 5, 6, 7, 8].join(',')).join('\n'));
    return async () => {
      const files = ['a.csv', 'b.csv'].map(name => ({ name, buffer: csv }));
      const r = await runTask('spreadsheet', 'mergeSheets', { files });
      assert.equal(r.totalMergedRows, 60000);
      assert.equal(r.headers.length, 8);
      return r.buffer.length;
    };
  }
  if (kind === 'image') {
    const sharp = require('sharp');
    const fileBuffer = await sharp({ create: { width: 6000, height: 4000, channels: 3, background: '#3975c0' } }).jpeg().toBuffer();
    return async () => {
      const r = await runTask('image', 'convertImage', { fileBuffer, targetFormat: 'webp' });
      const meta = await sharp(r.buffer).metadata();
      assert.deepEqual([meta.width, meta.height], [6000, 4000]);
      return r.buffer.length;
    };
  }
  if (kind === 'pdf') {
    const { PDFDocument } = require('pdf-lib');
    const doc = await PDFDocument.create();
    for (let i = 0; i < 250; i++) doc.addPage().drawText('Page ' + i);
    const buffer = await doc.save();
    return async () => {
      const r = await runTask('document', 'mergePdfs', { files: [{ buffer }, { buffer }] });
      assert.equal((await PDFDocument.load(r.buffer)).getPageCount(), 500);
      return r.buffer.length;
    };
  }
  throw Error('Unknown workload');
}

async function measure(kind) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xc_stress_'));
  try {
    if (os.freemem() < 1024 ** 3) throw Error('Less than 1 GiB available');
    const disk = await fs.statfs(dir);
    if (disk.bavail * disk.bsize < 1024 ** 3) throw Error('Less than 1 GiB temporary space');
    const job = await fixture(kind, dir);
    const base = rss();
    for (let trial = 1; trial <= 2; trial++) {
      let peak = rss(), last = performance.now(), maxGap = 0;
      const start = last;
      function sample() {
        peak = Math.max(peak, rss());
        const now = performance.now();
        maxGap = Math.max(maxGap, now - last);
        last = now;
      }
      const timer = setInterval(sample, 20);
      let bytes;
      try { bytes = await job(); sample(); } finally { clearInterval(timer); }
      const ms = Math.round(last - start);
      await wait(1200);
      console.log(JSON.stringify({ kind, trial, base, peak, idle: rss(), ms, gap: Math.round(maxGap), bytes }));
      if (trial < 2 && os.freemem() < 850 * 1048576) throw Error('Low memory, stopping between trials');
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
measure(process.argv[2]).catch(err => { console.error(err); process.exitCode = 1; });
