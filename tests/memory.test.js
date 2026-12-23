const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { runTask, runIpcTask } = require('../electron/services/taskWorker');
const audio = require('../electron/services/audioService');

test('merge keeps column order, source names and duplicates across chunk boundaries', async () => {
  const XLSX = require('xlsx');
  const csv = 'id,text\n' + Array.from({ length: 2049 }, (_, i) => i + ',row' + i).join('\n');
  const files = [{ name: 'first.csv', buffer: Buffer.from(csv) },
    { name: 'second.csv', buffer: Buffer.from('text,id\nrow1024,1024\nend,2050') }];
  const merged = await runTask('spreadsheet', 'mergeSheets', { files, deduplicate: true });
  const book = XLSX.read(merged.buffer, { type: 'array', dense: true });
  const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
  assert.equal(merged.totalMergedRows, 2050);
  assert.equal(rows.length, 2051);
  for (const index of [0, 1023, 1024, 2047, 2048]) {
    assert.deepEqual(rows[index + 1], [index, 'row' + index, 'first.csv']);
  }
  assert.deepEqual(rows.at(-1), [2050, 'end', 'second.csv']);
});

test('IPC moves exclusive PCM while ordinary callers retain their buffers', async () => {
  const channel = new Float32Array(48000).fill(0.25);
  const payload = { channelData: [channel, channel], sampleRate: 48000, volumeGain: 2 };
  const copy = await runTask('audio', 'adjustVolumeAndNormalize', payload);
  assert.equal(channel.length, 48000);
  assert.equal(copy.channelData[0][47999], 0.5);
  const moved = await runIpcTask('audio', 'adjustVolumeAndNormalize', payload);
  assert.equal(channel.byteLength, 0);
  assert.equal(moved.channelData[1][47999], 0.5);
  const large = new Float32Array(96000);
  await runIpcTask('audio', 'extractPeaks', { channelData: [large.subarray(1)] });
  assert.equal(large.length, 96000);
});

test('local audio, in-memory audio and PCM blocks retain stereo, final sample and duration',
  { skip: process.platform !== 'win32' }, async t => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'xc_sample_'));
    t.after(() => fs.rm(temp, { recursive: true, force: true }));
    const filePath = path.join(temp, '音轨 test.wav');
    const samples = [new Float32Array(131073).fill(0.5), new Float32Array(131073).fill(-0.5)];
    const fileBuffer = audio.encodeWav({ channels: 2, channelDataBuffers: samples, sampleRate: 48000 });
    await fs.writeFile(filePath, fileBuffer);
    const decoded = await runTask('audio', 'decodeAudio', { filePath });
    assert.equal(decoded.channelData[1].length, 131073);
    for (const i of [0, 65535, 65536, 131072]) {
      assert.ok(decoded.channelData[0][i] > 0.49);
      assert.ok(decoded.channelData[1][i] < -0.49);
    }
    const wav = await runTask('audio', 'convertFile', { filePath, format: 'wav' });
    assert.equal(wav.duration, 131073 / 48000);
    assert.equal(Buffer.from(wav.buffer).readUInt16LE(22), 2);
    const mp3 = await runTask('audio', 'convertFile', { fileBuffer, format: 'mp3', mp3Bitrate: 320 });
    assert.equal(mp3.duration, wav.duration);
    assert.ok(mp3.buffer.length > 100000);
    const exportMp3 = await audio.encodeMp3({ channels: 2, channelDataBuffers: samples, sampleRate: 48000 });
    assert.ok(exportMp3.length > 64000);
    await assert.rejects(runTask('audio', 'decodeAudio', { fileBuffer: Buffer.from('not audio') }));
    assert.deepEqual(await fs.readFile(filePath), fileBuffer);
  });
