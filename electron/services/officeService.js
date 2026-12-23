const { promisify } = require('node:util');
const run = promisify(require('node:child_process').execFile);
const flags = ['-NoProfile', '-NonInteractive'];
let cached;
let expires = 0;

async function probe() {
  const engines = {
    pdf2docx: false, windows_word_com_available: false,
    windows_wps_com_available: false, libreoffice_available: false,
  };
  try {
    require.resolve('pdf-lib');
    require.resolve('docx');
    require.resolve('pdfjs-dist/legacy/build/pdf.js');
    engines.pdf2docx = true;
  } catch {}
  if (process.platform === 'win32') {
    try {
      const { stdout } = await run('powershell', [...flags, '-Command',
        'if ([type]::GetTypeFromProgID("Word.Application")) { "WORD" }; if ([type]::GetTypeFromProgID("KWPS.Application")) { "WPS" }'
      ], { windowsHide: true, timeout: 6000 });
      const found = stdout.trim().split(/\s+/);
      engines.windows_word_com_available = found.includes('WORD');
      engines.windows_wps_com_available = found.includes('WPS');
    } catch {
      return { status: 'degraded', platform: process.platform, inProcess: true, engines };
    }
  }
  return { status: engines.pdf2docx ? 'healthy' : 'degraded', platform: process.platform, inProcess: true, engines };
}

function health(refresh = false) {
  if (refresh || !cached || Date.now() >= expires) {
    expires = Date.now() + 300000;
    cached = probe();
  }
  return cached;
}

async function exportPdf(script, output, execute = run) {
  let stdout;
  try {
    ({ stdout } = await execute('powershell', [...flags, '-ExecutionPolicy', 'Bypass', '-File', script],
      { windowsHide: true, timeout: 60000 }));
  } catch (err) {
    if (process.env.XC_OFFICE_DIAGNOSTICS === '1') console.error(err.stderr?.slice(0, 600));
    if (err.killed) throw new Error('Word 转 PDF 超时（60 秒），未导出。请检查 Office 弹窗。');
    if (err.code === 42) throw new Error('无法启动 Microsoft Word 或 WPS，请安装或修复桌面版 Office 后重试。');
    throw new Error('Word 转 PDF 失败，请检查文档、PowerShell 和 Office 是否可用。未导出不完整的 PDF。');
  }
  const buffer = await require('node:fs/promises').readFile(output);
  const doc = await require('pdf-lib').PDFDocument.load(buffer);
  if (!doc.getPageCount()) throw new Error('Office 未导出有效页面。');
  const expected = Number(/^XC_PAGES=(\d+)\s*$/m.exec(stdout)?.[1]);
  if (expected > 0 && doc.getPageCount() < expected) {
    throw new Error('Office 报告 ' + expected + ' 页，PDF 仅导出 ' + doc.getPageCount() + ' 页，请检查分页和打印设置。');
  }
  return { buffer, pageCount: doc.getPageCount(), engine: stdout.includes('WPS_COM') ? 'wps-com' : 'word-com' };
}

module.exports = { health, exportPdf };
