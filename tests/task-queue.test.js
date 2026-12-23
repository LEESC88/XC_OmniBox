const test = require('node:test');
const assert = require('node:assert/strict');
const { runIpcTask } = require('../electron/services/taskWorker');
const sample = { text1: 'left', text2: 'right', mode: 'words' };
const diff = options => runIpcTask('daily', 'diff', sample, undefined, options);

test('cancel queued and running work separately, then recover the lane', async () => {
  const first = new AbortController();
  const second = new AbortController();
  const states = [];
  const active = diff({ signal: first.signal, onState: s => states.push(s.status) });
  const queued = diff({ signal: second.signal, onState: s => states.push(s.status) });
  const next = diff({ onState: s => states.push(s.status) });
  second.abort();
  await assert.rejects(queued, /已取消/);
  first.abort();
  await assert.rejects(active, /已取消/);
  await next;
  assert.deepEqual(states, ['running', 'queued', 'queued', 'running']);
});

test('timeout releases the worker and does not poison subsequent requests', async () => {
  await assert.rejects(runIpcTask('document', 'markdownToWord', { content: 'hello' },
    undefined, { timeoutMs: 1 }), /超时/);
  await diff();
  const value = await runIpcTask('document', 'inspectMarkdown', { content: '# recovered' });
  assert.equal(value.detectedTitle, 'recovered');
});

test('saturated lane rejects extra jobs and returns capacity after abort', async () => {
  const controllers = Array.from({ length: 33 }, () => new AbortController());
  const jobs = controllers.map(c => assert.rejects(diff({ signal: c.signal }), /已取消/));
  await assert.rejects(diff(), /等待任务过多/);
  for (const controller of controllers.reverse()) controller.abort();
  await Promise.all(jobs);
  await diff();
});

test('ZIP preserves every converted file even with colliding names', async () => {
  const files = ['doc.pdf', 'DOC.pdf', 'doc (2).pdf'].map((name, i) => ({ name, buffer: Buffer.from('part' + i) }));
  const result = await runIpcTask('image', 'bundleZip', { files });
  const zip = await require('unzipper').Open.buffer(result.buffer);
  assert.equal(new Set(zip.files.map(file => file.path.toLowerCase())).size, 3);
  for (const [i, file] of zip.files.entries()) assert.equal((await file.buffer()).toString(), 'part' + i);
});

test('active folder exports finish safely and never overwrite earlier files', async t => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'xc_queue_check_'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'copy.txt'), 'original');
  const controller = new AbortController();
  const states = [];
  const pending = runIpcTask('files', 'saveBatch', {
    targetFolder: dir, files: ['a', 'b'].map(value => ({ name: 'copy.txt', buffer: Buffer.from(value) })),
  }, undefined, { signal: controller.signal, onState: s => states.push(s) });
  controller.abort();
  assert.equal((await pending).count, 2);
  assert.deepEqual(states, [{ status: 'running', cancellable: false }]);
  const contents = await Promise.all((await fs.readdir(dir)).map(name => fs.readFile(path.join(dir, name), 'utf8')));
  assert.deepEqual(contents.sort(), ['a', 'b', 'original']);
});

test('audio cancellation waits for cleanup and permits a subsequent conversion', async () => {
  const { runTask } = require('../electron/services/taskWorker');
  const fileBuffer = await runTask('audio', 'encodeWav', {
    sampleRate: 48000, channels: 1, channelDataBuffers: [new Float32Array(48000)],
  });
  const controller = new AbortController();
  const job = runIpcTask('audio', 'convertFile', { fileBuffer: Buffer.from(fileBuffer), format: 'mp3' },
    undefined, { signal: controller.signal });
  controller.abort();
  await assert.rejects(job, /任务已取消/);
  const result = await runTask('audio', 'convertFile', { fileBuffer, format: 'mp3' });
  assert.equal(result.duration, 1);
});

test('only the initiating window can cancel and navigation drops queued work', async () => {
  const { EventEmitter } = require('node:events');
  const handlers = new Map();
  const electron = require.resolve('electron');
  const previous = require.cache[electron];
  require.cache[electron] = { loaded: true, exports: {
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
  } };
  try {
    require('../electron/ipcHandlers').registerIpcHandlers();
  } finally {
    if (previous) require.cache[electron] = previous;
    else delete require.cache[electron];
  }
  const sender = new EventEmitter();
  const events = [];
  sender.isDestroyed = () => false;
  sender.send = (channel, data) => events.push({ channel, ...data });
  const convert = handlers.get('document:markdown-to-word');
  const cancel = handlers.get('task:cancel');
  const active = convert({ sender }, { content: '# First' });
  const queued = convert({ sender }, { content: '# Second' });
  assert.deepEqual(events.map(e => e.status), ['running', 'queued']);
  assert.equal(cancel({ sender: new EventEmitter() }, events[0].id), false);
  assert.equal(cancel({ sender }, events[0].id), true);
  assert.equal(cancel({ sender }, events[0].id), false);
  sender.emit('did-navigate');
  await Promise.all([assert.rejects(active, /已取消/), assert.rejects(queued, /已取消/)]);
  assert.equal(events.length, 2);
  await convert({ sender }, { content: '# Third' });
  assert.equal(events.at(-1).status, 'finished');
  assert.equal(sender.listenerCount('destroyed'), 1);
});
