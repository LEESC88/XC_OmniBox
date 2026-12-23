const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  platform: process.platform,
  inProcess: true,
  invoke: (channel, payload) => {
    if (typeof channel !== 'string' || channel === 'audio:local') {
      throw new Error('请通过文件选择器导入本地音频。');
    }
    return ipcRenderer.invoke(channel, payload);
  },
  // Keep the actual path in the isolated preload. In-memory Files have no OS path.
  convertLocalAudio: (file, format, mp3Bitrate) => {
    const filePath = webUtils.getPathForFile(file);
    return filePath ? ipcRenderer.invoke('audio:local', { filePath, format, mp3Bitrate }) : null;
  },
  decodeLocalAudio: (file, sampleRate) => {
    const filePath = webUtils.getPathForFile(file);
    return filePath ? ipcRenderer.invoke('audio:local', { filePath, sampleRate, decode: true }) : null;
  },

  // 检查更新
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  // 开始下载更新
  startDownload: () => ipcRenderer.invoke('app:start-download'),
  // 立即重启并安装
  quitAndInstall: () => ipcRenderer.invoke('app:quit-and-install'),
  // 监听更新状态
  onUpdateStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('app:update-status', listener);
    return () => ipcRenderer.removeListener('app:update-status', listener);
  },
  // 获取当前应用版本
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  // 在系统默认浏览器中打开外部链接
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),

  // 全局设置与偏好配置
  getDesktopConfig: () => ipcRenderer.invoke('settings:get-config'),
  getDefaultPath: () => ipcRenderer.invoke('settings:get-default-path'),
  setDesktopConfig: (config) => ipcRenderer.invoke('settings:set-config', config),
  selectFolder: () => ipcRenderer.invoke('settings:select-folder'),
  openPath: (folderPath) => ipcRenderer.invoke('settings:open-path', folderPath),
  getCacheSize: () => ipcRenderer.invoke('settings:get-cache-size'),
  clearCache: () => ipcRenderer.invoke('settings:clear-cache'),
  getAutoStart: () => ipcRenderer.invoke('settings:get-autostart'),
  setAutoStart: (enable) => ipcRenderer.invoke('settings:set-autostart', enable),
  saveBatchFiles: (payload) => ipcRenderer.invoke('files:save-batch', payload),
  scanFolder: (payload) => ipcRenderer.invoke('files:scan-folder', payload),
  organizeExecute: (payload) => ipcRenderer.invoke('files:organize-execute', payload),
  showItemInFolder: (filePath) => ipcRenderer.invoke('files:show-item-in-folder', filePath),
  trashItems: (payload) => ipcRenderer.invoke('files:trash-items', payload),
  readFileHash: (payload) => ipcRenderer.invoke('files:read-file-hash', payload),
  restartBackend: () => ipcRenderer.invoke('backend:restart'),
  checkBackendHealth: () => ipcRenderer.invoke('backend:check-health'),
  onBackendStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('backend:status', listener);
    return () => ipcRenderer.removeListener('backend:status', listener);
  },
  onTaskState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('task:state', listener);
    return () => ipcRenderer.removeListener('task:state', listener);
  },
  cancelTask: id => ipcRenderer.invoke('task:cancel', id),

  // 监听大文件/批量任务进度流 (Progress Stream)
  onTaskProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('task:progress', listener);
    return () => ipcRenderer.removeListener('task:progress', listener);
  },
});
