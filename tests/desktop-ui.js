// Run with electron tests/desktop-ui.js <win-unpacked>. Use an isolated profile.
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const start = performance.now();
const archive = process.argv[2] === '--workspace' ? path.resolve(__dirname, '..')
  : path.resolve(process.argv[2] || 'release/win-unpacked', 'resources/app.asar');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'xc_ui_check_'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
fs.writeFileSync(path.join(profile, 'desktop_config.json'), JSON.stringify({
  customExportPath: profile, autoCheckUpdate: false, openFolderAfterExport: false,
}));
Object.defineProperty(app, 'isPackaged', { value: true });
process.env.NODE_ENV = 'production';
const failures = [];
function fail(error) {
  console.error(error);
  app.exit(1);
}
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
setTimeout(() => fail(new Error('Desktop check timed out: ' + failures.join(' '))), 180000);

async function checkNarrowWindow() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const trigger = document.querySelector('button[aria-controls="tool-navigation"]');
  const nav = document.getElementById('tool-navigation');
  const key = (key, ctrlKey = false) => window.dispatchEvent(new KeyboardEvent('keydown', {
    key, ctrlKey, bubbles: true, cancelable: true,
  }));
  await wait(350);
  if (!trigger?.offsetWidth || getComputedStyle(nav).visibility !== 'hidden') throw Error('Expected compact navigation');
  key('k', true);
  await wait(350);
  if (document.activeElement !== nav.querySelector('input') || trigger.getAttribute('aria-expanded') !== 'true') {
    throw Error('Search did not receive focus');
  }
  key('Escape');
  await wait(350);
  if (document.activeElement !== trigger || document.querySelector('main').closest('[inert]')) {
    throw Error('Drawer did not return focus');
  }
  return { width: innerWidth, height: innerHeight, navigation: 'OK' };
}

async function checkNavigation() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, label) {
    const deadline = performance.now() + 6000;
    while (!test()) {
      if (performance.now() > deadline) throw new Error('Missing ' + label + ' / ' + document.body.innerText.slice(0, 220));
      await wait(50);
    }
  }
  const groups = () => [...document.querySelectorAll('aside button')].filter(b =>
    b.querySelector('span.font-mono') && b.nextElementSibling?.querySelector('button'));
  await until(() => groups().length === 6 && window.electronAPI, 'sidebar and preload');
  const headings = [];
  const active = () => document.querySelector('.keep-alive-active');
  let count = 0;
  for (const index of [0, 2, 3, 4, 5, 1]) {
    const group = groups()[index];
    if (group.nextElementSibling.classList.contains('opacity-0')) group.click();
    await until(() => !groups()[index].nextElementSibling.classList.contains('opacity-0'), 'open group');
    const tools = () => [...groups()[index].nextElementSibling.querySelectorAll('button')];
    const size = tools().length;
    headings.push([group.querySelector('span').textContent, size]);
    for (let i = 0; i < size; i++) {
      const target = index === 1 ? size - 1 - i : i;
      const name = tools()[target].textContent;
      tools()[target].click();
      await until(() => tools()[target].classList.contains('bg-accent-subtle') &&
        active()?.innerText.trim().length > 0, name);
      await wait(80);
      count++;
    }
  }
  const editor = () => active().querySelector('textarea');
  await until(editor, 'Markdown input');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(editor(), '# Desktop verification\n\nXCENDCHECK2026');
  editor().dispatchEvent(new Event('input', { bubbles: true }));
  const button = () => [...active().querySelectorAll('button')].find(b => b.innerText.includes('(.docx)') && !b.disabled);
  await until(button, 'Word export');
  await wait(400);
  button().click();
  return { count, headings };
}

// Populate a real file input in the isolated test window. A File constructed from
// JS bytes cannot exercise Electron's webUtils.getPathForFile branch.
async function selectLocalAudio(wc, filePath) {
  await require('node:util').promisify(require('node:child_process').execFile)(
    require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),
    ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono',
      '-t', '180', '-c:a', 'pcm_s16le', filePath], { windowsHide: true });
  await wc.executeJavaScript(`{
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'stress-audio';
    input.hidden = true;
    document.body.append(input);
    true;
  }`);
  wc.debugger.attach();
  try {
    const { root } = await wc.debugger.sendCommand('DOM.getDocument');
    const { nodeId } = await wc.debugger.sendCommand('DOM.querySelector', {
      nodeId: root.nodeId, selector: '#stress-audio',
    });
    await wc.debugger.sendCommand('DOM.setFileInputFiles', { nodeId, files: [filePath] });
  } finally {
    wc.debugger.detach();
  }
}

async function checkResponsiveness(idle = false, local = false) {
  const { invoke, convertLocalAudio } = window.electronAPI;
  const seconds = 180;
  const file = document.getElementById('stress-audio').files[0];
  if (!file || file.size < 17000000) throw Error('Missing local WAV');
  const bytes = local || idle ? null : await file.arrayBuffer();
  await new Promise(resolve => setTimeout(resolve, 500));
  const gap = { max: 0, samples: 0, over100: 0, peakAtMs: 0 };
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    const delta = now - last;
    last = now;
    gap.samples++;
    if (delta > gap.max) { gap.peakAtMs = Math.round(now - started); gap.max = Math.round(delta); }
    if (delta > 100) gap.over100++;
  };
  const started = performance.now();
  const tasks = [];
  const observer = new PerformanceObserver(list => {
    for (const item of list.getEntries()) {
      tasks.push([Math.round(item.startTime - started), Math.round(item.duration)]);
    }
  });
  observer.observe({ type: 'longtask' });
  const timer = setInterval(tick, 25);
  try {
    if (idle) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      return { idle: true, gap, tasks };
    }
    const result = local ? convertLocalAudio(file, 'mp3', 128) : invoke('audio:convert', { fileBuffer: bytes, format: 'mp3', mp3Bitrate: 128 });
    const sent = performance.now();
    const quickJob = invoke('utility:text-diff', { text1: 'before', text2: 'after', mode: 'words' });
    const diff = await quickJob;
    const responded = performance.now();
    if (diff.addedCount !== 1) throw Error('Concurrent text diff failed');
    if (!local) {
      // Queue behind the real transcode, click the delayed task panel, and
      // ensure only the queued request is cancelled.
      const queued = invoke('audio:extract-peaks', { channelData: [new Float32Array(32)] })
        .then(() => '', error => error.message);
      const deadline = performance.now() + 3000;
      let button;
      while (!button && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 40));
        button = document.querySelector('aside button[aria-label*="音频 #"],aside button[aria-label*="Audio #"]');
      }
      if (!button) throw Error('No queued audio cancel button');
      button.click();
      if (!(await queued).includes('任务已取消')) throw Error('Queued job was not cancelled');
    }
    const audio = await result;
    tick();
    if (!audio || Math.abs(audio.duration - seconds) > 0.05 || !audio.buffer.length) throw Error('Audio duration or size invalid');
    return {
      seconds, local, inputBytes: file.size, mp3Bytes: audio.buffer.byteLength,
      dispatchMs: Math.round(sent - started), diffMs: Math.round(responded - sent),
      transcodeMs: Math.round(last - started), gap, tasks,
    };
  } finally {
    clearInterval(timer);
    observer.disconnect();
  }
}

app.once('browser-window-created', (_event, win) => {
  const wc = win.webContents;
  win.once('show', () => win.hide());
  wc.on('preload-error', (_e, _file, err) => fail(err));
  wc.on('render-process-gone', (_e, details) => fail(details));
  wc.on('console-message', event => {
    if (event.level === 'error') failures.push(event.message.slice(0, 200));
  });
  wc.once('did-finish-load', async () => {
    console.log('Window load ms:', Math.round(performance.now() - start), wc.getURL());
    assert.equal(wc.getURL(), 'app://localhost/index.html');
    const downloaded = new Promise((resolve, reject) => {
      wc.session.once('will-download', (_e, item) => {
        item.once('done', (_ev, state) => state === 'completed' ? resolve(item.getSavePath()) : reject(Error(state)));
      });
    });
    const result = await wc.executeJavaScript('(' + checkNavigation.toString() + ')()', true);
    console.log('Navigation:', JSON.stringify(result));
    assert.equal(result.count, 34);
    const file = await downloaded;
    assert.equal(path.dirname(file), profile);
    const zip = await require('unzipper').Open.file(file);
    const xml = await zip.files.find(f => f.path === 'word/document.xml').buffer();
    assert.match(xml.toString(), /XCENDCHECK2026/);
    console.log('DOCX content verified');
    const size = win.getSize();
    win.setSize(1024, 700);
    try {
      const narrow = await wc.executeJavaScript('(' + checkNarrowWindow.toString() + ')()');
      console.log('Narrow window:', narrow);
    } finally {
      win.setSize(...size);
    }
    const stopped = await wc.executeJavaScript(`(async () => {
      const api = window.electronAPI;
      const off = api.onTaskState(task => {
        if (task.method === 'markdownToWord' && task.status === 'running') api.cancelTask(task.id);
      });
      try {
        await api.invoke('document:markdown-to-word', { content: '# Cancel\\n' + 'test paragraph\\n'.repeat(1200) });
        return false;
      } catch (err) {
        if (!err.message.includes('任务已取消')) throw err;
      } finally { off(); }
      const probe = await api.invoke('document:inspect-markdown', { content: '# recovered' });
      return probe.detectedTitle === 'recovered';
    })()`);
    assert.ok(stopped, 'Active job cancellation and recovery');
    console.log('Cancellation and recovery verified');
    const audioPath = path.join(profile, 'local sample.wav');
    await selectLocalAudio(wc, audioPath);
    for (let trial = 0; trial <= 4; trial++) {
      const stats = await wc.executeJavaScript('(' + checkResponsiveness.toString() + ')(' + (trial === 0) + ',' + (trial >= 2) + ')');
      console.log('Background audio:', trial, JSON.stringify(stats));
      assert.ok(stats.gap.samples > 1);
    }
    assert.deepEqual(failures, []);
    fs.unlinkSync(audioPath);
    fs.unlinkSync(file);
    await wc.loadURL("about:blank");
    win.close();
  });
});
require(path.join(archive, 'electron/main.js'));
