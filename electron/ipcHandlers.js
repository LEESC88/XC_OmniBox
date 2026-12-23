const { ipcMain } = require('electron');

// 服务级按需懒加载缓存 (Lazy Singleton Getters)，消除主进程冷启动时加载 C++/二进制模块的 150-200ms 阻塞
let _utilityService = null;
const { runIpcTask } = require('./services/taskWorker');

function getUtilityService() {
  if (!_utilityService) _utilityService = require('./services/utilityService');
  return _utilityService;
}
function registerIpcHandlers(options = {}) {
  const getDesktopConfig = options.getDesktopConfig || (() => ({}));
  const owners = new WeakMap();
  let sequence = 0;
  function jobsFor(sender) {
    if (owners.has(sender)) return owners.get(sender);
    const jobs = new Map();
    owners.set(sender, jobs);
    const release = () => {
      // Remove queued work first so stopping an active job cannot launch another.
      for (const job of [...jobs.values()].reverse()) job.controller.abort();
      jobs.clear();
    };
    sender.once('destroyed', release);
    sender.on('did-navigate', release);
    sender.on('render-process-gone', release);
    return jobs;
  }
  ipcMain.handle('task:cancel', ({ sender }, id) => {
    const job = owners.get(sender)?.get(id);
    if (!job?.cancellable || job.controller.signal.aborted) return false;
    job.controller.abort();
    return true;
  });

  async function runTask({ sender }, service, method, payload, stream = false) {
    const jobs = jobsFor(sender);
    const id = ++sequence;
    const job = { controller: new AbortController(), cancellable: true };
    jobs.set(id, job);
    const send = (channel, data) => {
      if (!jobs.has(id) || sender.isDestroyed()) return;
      try { sender.send(channel, data); } catch { /* window closed mid-send */ }
    };
    const state = fields => {
      job.cancellable = fields.cancellable;
      send('task:state', { id, service, method, ...fields });
    };
    let lastUpdate = 0;
    const progress = data => {
      if (stream) send('task:progress', data);
      const now = Date.now();
      if (now - lastUpdate < 100 && data?.percent !== 100) return;
      lastUpdate = now;
      state({ status: 'running', cancellable: job.cancellable, percent: data?.percent });
    };
    try {
      return await runIpcTask(service, method, payload, progress,
        { signal: job.controller.signal, onState: state });
    } finally {
      state({ status: 'finished', cancellable: false });
      jobs.delete(id);
    }
  }

  // ==================== 文档服务 (DocumentService) ====================
  ipcMain.handle('document:pdf-to-word', async (_e, payload) => {
    return await runTask(_e, 'document', 'pdfToWord', payload, true);
  });

  ipcMain.handle('document:word-to-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'wordToPdf', payload);
  });

  ipcMain.handle('document:merge-pdfs', async (_e, payload) => {
    return await runTask(_e, 'document', 'mergePdfs', payload, true);
  });

  ipcMain.handle('document:split-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'splitPdf', payload);
  });

  ipcMain.handle('document:add-watermark', async (_e, payload) => {
    return await runTask(_e, 'document', 'addWatermark', payload);
  });

  ipcMain.handle('document:protect-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'protectPdf', payload);
  });

  ipcMain.handle('document:unlock-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'unlockPdf', payload);
  });

  ipcMain.handle('document:compress-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'compressPdf', payload, true);
  });

  ipcMain.handle('document:images-to-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'imagesToPdf', payload, true);
  });

  ipcMain.handle('document:organize-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'organizePdf', payload);
  });

  ipcMain.handle('document:render-pdf-pages', async (_e, payload) => {
    return await runTask(_e, 'document', 'renderPdfPages', payload);
  });

  ipcMain.handle('document:searchable-pdf', async (_e, payload) => {
    return await runTask(_e, 'document', 'generateSearchablePdf', payload);
  });

  ipcMain.handle('document:extract-media', async (_e, payload) => {
    return await runTask(_e, 'document', 'extractOfficeMedia', payload, true);
  });

  ipcMain.handle('document:inspect-pdf-for-edit', async (_e, payload) => {
    return await runTask(_e, 'document', 'inspectPdfText', payload);
  });

  ipcMain.handle('document:apply-text-patches', async (_e, payload) => {
    return await runTask(_e, 'document', 'applyPdfTextPatches', payload);
  });

  ipcMain.handle('document:inspect-markdown', async (_e, payload) => {
    return await runTask(_e, 'document', 'inspectMarkdown', payload);
  });

  ipcMain.handle('document:markdown-to-word', async (_e, payload) => {
    return await runTask(_e, 'document', 'markdownToWord', payload);
  });


  // ==================== 图像服务 (ImageService) ====================
  ipcMain.handle('image:compress', async (_e, payload) => {
    return await runTask(_e, 'image', 'compressImage', payload);
  });

  ipcMain.handle('image:convert', async (_e, payload) => {
    return await runTask(_e, 'image', 'convertImage', payload);
  });

  ipcMain.handle('image:resize', async (_e, payload) => {
    return await runTask(_e, 'image', 'resizeImage', payload);
  });

  ipcMain.handle('image:strip-exif', async (_e, payload) => {
    return await runTask(_e, 'image', 'stripExif', payload);
  });

  ipcMain.handle('image:watermark', async (_e, payload) => {
    return await runTask(_e, 'image', 'applyWatermark', payload);
  });

  ipcMain.handle('image:bundle-zip', async (_e, payload) => {
    return await runTask(_e, 'image', 'bundleZip', payload, true);
  });

  ipcMain.handle('image:ocr-preprocess', async (_e, payload) => {
    return await runTask(_e, 'image', 'preprocessForOcr', payload);
  });

  ipcMain.handle('image:enhance', async (_e, payload) => {
    return await runTask(_e, 'image', 'enhanceImage', payload);
  });

  // ==================== 表格服务 (SpreadsheetService) ====================
  ipcMain.handle('spreadsheet:probe', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'probeSpreadsheet', payload);
  });

  ipcMain.handle('spreadsheet:merge', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'mergeSheets', payload, true);
  });

  ipcMain.handle('spreadsheet:split', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'splitSheet', payload, true);
  });

  ipcMain.handle('spreadsheet:probe-split', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'probeSplitGroups', payload);
  });

  ipcMain.handle('spreadsheet:probe-encoding', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'probeTableEncoding', payload);
  });

  ipcMain.handle('spreadsheet:convert-encoding', async (_e, payload) => {
    return await runTask(_e, 'spreadsheet', 'convertTableEncoding', payload);
  });

  // ==================== 实用工具服务 (UtilityService) ====================
  ipcMain.handle('files:scan-folder', async (_e, payload) => {
    return await runTask(_e, 'files', 'scanFolder', payload);
  });

  ipcMain.handle('files:organize-execute', async (_e, payload) => {
    return await runTask(_e, 'files', 'organizeExecute', payload);
  });

  ipcMain.handle('files:show-item-in-folder', (_e, filePath) => {
    const { shell } = require('electron');
    const fs = require('fs');
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('files:trash-items', async (_e, payload) => {
    return await getUtilityService().trashItems(payload);
  });

  ipcMain.handle('files:read-file-hash', async (_e, payload) => {
    return await runTask(_e, 'files', 'readFileHash', payload);
  });

  ipcMain.handle('files:save-batch', async (_e, payload) => {
    const config = getDesktopConfig();
    const res = await runTask(_e, 'files', 'saveBatch', {
      ...payload,
      defaultPath: config.customExportPath || require('electron').app.getPath('downloads'),
    });
    return {
      ...res,
      openFolderAfterExport: Boolean(config.openFolderAfterExport),
    };
  });

  ipcMain.handle('files:find-duplicates', async (_e, payload) => {
    return await runTask(_e, 'files', 'findDuplicates', payload, true);
  });

  ipcMain.handle('files:generate-organize-plan', (_e, payload) => {
    return runTask(_e, 'files', 'generateOrganizePlan', payload);
  });

  ipcMain.handle('files:export-organized-zip', async (_e, payload) => {
    return await runTask(_e, 'files', 'exportOrganizedZip', payload);
  });

  ipcMain.handle('utility:text-diff', (_e, payload) => {
    return runTask(_e, 'daily', 'diff', payload);
  });

  ipcMain.handle('utility:photo', (_e, payload) => runTask(_e, 'daily', 'photo', payload));
  ipcMain.handle('utility:print', (_e, payload) => runTask(_e, 'daily', 'print', payload));
  ipcMain.handle('utility:qr-custom', (_e, payload) => {
    return runTask(_e, 'daily', 'qr', payload);
  });

  ipcMain.handle('utility:qr-generate', async (_e, payload) => {
    return await getUtilityService().generateQrCode(payload);
  });

  ipcMain.handle('utility:qr-decode', async (_e, payload) => {
    return await runTask(_e, 'files', 'decodeQrCode', payload);
  });

  ipcMain.handle('utility:calc-hash', (_e, payload) => {
    return getUtilityService().calculateHash(payload);
  });

  ipcMain.handle('utility:convert-rmb', (_e, payload) => {
    return getUtilityService().convertNumberToChineseRMB(payload);
  });

  ipcMain.handle('utility:parse-id-card', (_e, payload) => {
    return getUtilityService().validateAndParseChineseId(payload);
  });

  // ==================== 音频服务 (AudioService) ====================
  ipcMain.handle('ocr:recognize', (_e, payload) => runTask(_e, 'ocr', 'recognize', payload, true));
  ipcMain.handle('audio:local', (_e, { filePath, decode, format, mp3Bitrate, sampleRate }) =>
    decode ? runTask(_e, 'audio', 'decodeAudio', { filePath, sampleRate })
      : runTask(_e, 'audio', 'convertFile', { filePath, format, mp3Bitrate }));
  ipcMain.handle('audio:convert', (_e, { fileBuffer, format, mp3Bitrate }) =>
    runTask(_e, 'audio', 'convertFile', { fileBuffer, format, mp3Bitrate }));
  ipcMain.handle('audio:decode', (_e, { fileBuffer, sampleRate }) =>
    runTask(_e, 'audio', 'decodeAudio', { fileBuffer, sampleRate }));

  ipcMain.handle('audio:export', async (_e, payload) => {
    return await runTask(_e, 'audio', 'exportAudio', payload);
  });

  ipcMain.handle('audio:trim', (_e, payload) => {
    return runTask(_e, 'audio', 'trimAudio', payload);
  });

  ipcMain.handle('audio:concat', (_e, payload) => {
    return runTask(_e, 'audio', 'concatAudio', payload);
  });

  ipcMain.handle('audio:adjust-volume', (_e, payload) => {
    return runTask(_e, 'audio', 'adjustVolumeAndNormalize', payload);
  });

  ipcMain.handle('audio:change-speed', (_e, payload) => {
    return runTask(_e, 'audio', 'changeSpeed', payload);
  });

  ipcMain.handle('audio:enhance-voice', (_e, payload) => {
    return runTask(_e, 'audio', 'enhanceVoiceClarity', payload);
  });

  ipcMain.handle('audio:reverse', (_e, payload) => {
    return runTask(_e, 'audio', 'reverseAudio', payload);
  });

  ipcMain.handle('audio:extract-karaoke', (_e, payload) => {
    return runTask(_e, 'audio', 'extractKaraoke', payload);
  });

  ipcMain.handle('audio:extract-peaks', (_e, payload) => {
    return runTask(_e, 'audio', 'extractPeaks', payload);
  });

  // ==================== 后端健康检查兼容 ====================
  ipcMain.handle('backend:check-health', async () => {
    return require('./services/officeService').health();
  });

  ipcMain.handle('backend:restart', async () => {
    const health = await require('./services/officeService').health(true);
    return { success: false, inProcess: true, health, message: '内置服务无法独立重启，已刷新引擎状态。' };
  });
}

module.exports = { registerIpcHandlers };
