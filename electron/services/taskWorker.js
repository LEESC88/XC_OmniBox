const { Worker, isMainThread, parentPort, isMarkedAsUntransferable } = require('node:worker_threads');

// Only move buffers exclusively owned by the IPC boundary or the finishing worker.
// Never detach pooled Buffers, slices of larger allocations or shared memory.
function transfers(value) {
  const buffers = new Set();
  function add(data) {
    const buffer = ArrayBuffer.isView(data) ? data.buffer : data;
    if (buffer instanceof ArrayBuffer && buffer.byteLength >= 65536 &&
        buffer.byteLength === data.byteLength && !isMarkedAsUntransferable(buffer)) buffers.add(buffer);
  }
  add(value?.fileBuffer);
  add(value?.buffer);
  add(value?.zipBuffer);
  if (Array.isArray(value?.channelData)) value.channelData.forEach(add);
  if (Array.isArray(value?.files)) value.files.forEach(file => add(file?.buffer));
  if (Array.isArray(value?.items)) value.items.forEach(item => add(item?.buffer));
  return [...buffers];
}

// Each lane runs one job at a time. Keep queued payloads in the parent until dispatch.
if (isMainThread) {
  const lanes = new Map();
  const idleMs = 120000;
  // Native converters own subprocesses and temporary files. Let their own timeouts
  // and finally blocks run. Never interrupt an in-progress filesystem mutation.
  function interruptible({ service, method, payload }) {
    if (service === 'ocr' || method === 'organizeExecute' || method === 'saveBatch' || method === 'wordToPdf') return false;
    if (method === 'pdfToWord' && payload?.mode === 'word-com') return false;
    return true;
  }

  function stop(lane, job, error) {
    if (job.finishing || job.stopError || !job.cancellable) return;
    if (job.service === 'audio' && ['decodeAudio', 'convertFile'].includes(job.method)) {
      // Let FFmpeg exit and wait for the WAV directory to be removed before settling.
      job.stopError = error;
      lane.worker.postMessage({ cancel: job.id });
      return;
    }
    finish(lane, job, error, null, true);
  }

  function armTimeout(lane, job) {
    job.timer = setTimeout(() => stop(lane, job,
      new Error('任务执行超时，请减少文件数量或分批重试')), job.timeoutMs);
  }

  function finish(lane, job, error, value, retire = false) {
    if (lane.active !== job || job.finishing) return;
    job.finishing = true;
    clearTimeout(job.timer);
    job.signal?.removeEventListener('abort', job.abort);
    const worker = lane.worker;
    const settle = () => {
      lane.active = null;
      if (job.stopError || error) job.reject(job.stopError || error);
      else job.resolve(value);
      pump(lane);
    };
    if (retire && worker) {
      lane.worker = null;
      worker.terminate().then(settle, settle);
    } else {
      worker?.unref();
      settle();
    }
  }

  function connect(lane) {
    const entry = __filename.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
    const worker = new Worker(entry);
    lane.worker = worker;
    function disconnect(err) {
      if (lane.worker !== worker) return;
      lane.worker = null;
      if (lane.active) finish(lane, lane.active, err);
    }
    worker.on('error', disconnect);
    worker.on('exit', code => disconnect(new Error('工作线程已退出 (' + code + ')，请重试')));
    worker.on('message', msg => {
      const job = lane.active;
      if (worker !== lane.worker || !job || job.id !== msg.id) return;
      if ('progress' in msg) {
        // OCR reports 25% after temporary language files have been removed.
        if (job.service === 'ocr' && !job.cancellable && msg.progress?.percent >= 25) {
          job.cancellable = true;
          armTimeout(lane, job);
          if (job.signal?.aborted) return job.abort();
          job.onState?.({ status: 'running', cancellable: true });
        }
        job.progress?.(msg.progress);
        return;
      }
      finish(lane, job, msg.error ? new Error(msg.error) : null, msg.value, msg.retire);
    });
  }

  function pump(lane) {
    if (lane.active) return;
    clearTimeout(lane.idle);
    const job = lane.queue.shift();
    if (!job) {
      if (lane.worker) {
        lane.idle = setTimeout(() => {
          const worker = lane.worker;
          lane.worker = null;
          worker?.terminate().catch(() => {});
        }, idleMs);
        lane.idle.unref();
      }
      return;
    }
    lane.active = job;
    const { service, method, payload, id } = job;
    try {
      if (!lane.worker) connect(lane);
      lane.worker.ref();
      job.cancellable = interruptible(job);
      if (job.cancellable) armTimeout(lane, job);
      lane.worker.postMessage({ service, method, payload, id }, job.owned ? transfers(payload) : []);
      job.payload = null;
      job.onState?.({ status: 'running', cancellable: job.cancellable });
    } catch (err) {
      finish(lane, job, err);
    }
  }

  let sequence = 0;
  function runTask(service, method, payload, progress, owned = false, options = {}) {
    const key = ['audio', 'ocr', 'daily', 'files', 'image'].includes(service) ? service : 'documents';
    if (!lanes.has(key)) lanes.set(key, { queue: [], active: null, worker: null });
    const lane = lanes.get(key);
    const { signal, timeoutMs = 10 * 60 * 1000, onState } = options;
    return new Promise((resolve, reject) => {
      const cancelled = () => new Error('任务已取消');
      if (signal?.aborted) return reject(cancelled());
      if (lane.queue.length >= 32) return reject(new Error('等待任务过多，请稍后分批重试'));
      const job = { service, method, payload, progress, owned, resolve, reject,
        signal, timeoutMs, onState, id: ++sequence };
      job.abort = () => {
        if (lane.active === job) {
          stop(lane, job, cancelled());
          return;
        }
        const index = lane.queue.indexOf(job);
        if (index >= 0) {
          lane.queue.splice(index, 1);
          reject(cancelled());
        }
      };
      signal?.addEventListener('abort', job.abort, { once: true });
      lane.queue.push(job);
      if (lane.active) onState?.({ status: 'queued', cancellable: true });
      pump(lane);
    });
  }
  function runIpcTask(service, method, payload, progress, options) {
    return runTask(service, method, payload, progress, true, options);
  }
  module.exports = { runTask, runIpcTask };
} else {
  const services = {
    image: () => require('./imageService'),
    files: () => require('./utilityService'),
    audio: () => require('./audioService'),
    daily: () => require('./dailyService'),
    ocr: () => require('./ocrService'),
    spreadsheet: () => require('./spreadsheetService'),
    document: () => require('./documentService'),
  };
  function retireAfter(service) {
    if (service !== 'spreadsheet') return false;
    const { heapUsed, external } = process.memoryUsage();
    return heapUsed + external >= 96 * 1024 * 1024;
  }
  let audioJob;
  parentPort.on('message', async ({ service, method, payload, id, cancel }) => {
    if (cancel) {
      if (audioJob?.id === cancel) audioJob.controller.abort();
      return;
    }
    try {
      if (service === 'audio' && ['decodeAudio', 'convertFile'].includes(method)) {
        audioJob = { id, controller: new AbortController() };
        payload.signal = audioJob.controller.signal;
      }
      const target = services[service]();
      const value = await target[method](payload, progress => parentPort.postMessage({ id, progress }));
      parentPort.postMessage({ id, value, retire: retireAfter(service) }, transfers(value));
    } catch (err) {
      parentPort.postMessage({ id, error: err.message || String(err), retire: retireAfter(service) });
    } finally {
      audioJob = undefined;
    }
  });
}
