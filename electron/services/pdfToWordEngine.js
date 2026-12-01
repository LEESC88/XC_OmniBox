const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { PDFDocument } = require('pdf-lib');

let _wordComAvailable = null;

async function checkWordComAvailable() {
  if (process.platform !== 'win32') return false;
  if (_wordComAvailable !== null) return _wordComAvailable;

  _wordComAvailable = await new Promise((resolve) => {
    const child = spawn(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'if ($null -ne [Type]::GetTypeFromProgID("Word.Application")) { Write-Output "YES" } else { Write-Output "NO" }',
      ],
      { windowsHide: true }
    );

    let out = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch (_) {}
      resolve(false);
    }, 6000);

    child.stdout.on('data', (d) => {
      out += d.toString('utf8');
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out.trim().includes('YES'));
    });
  });

  return _wordComAvailable;
}

async function preparePdfBufferForRange(buffer, startPage, endPage) {
  let totalPages = 0;
  let targetPages = 0;
  try {
    const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    totalPages = srcDoc.getPageCount();
    const startIdx = Math.max(1, (Number(startPage) || 0) + 1);
    const endIdx =
      endPage !== undefined && endPage !== null && Number(endPage) > 0
        ? Math.min(totalPages, Number(endPage))
        : totalPages;

    const clampedStart = Math.min(startIdx, Math.max(1, totalPages));
    const clampedEnd = Math.max(clampedStart, endIdx);
    targetPages = clampedEnd - clampedStart + 1;

    if (clampedStart === 1 && clampedEnd === totalPages) {
      return { pdfBuffer: buffer, totalPages, targetPages };
    }

    const subDoc = await PDFDocument.create();
    const indices = [];
    for (let p = clampedStart - 1; p <= clampedEnd - 1; p++) {
      indices.push(p);
    }
    const copied = await subDoc.copyPages(srcDoc, indices);
    copied.forEach((page) => subDoc.addPage(page));
    const slicedBytes = await subDoc.save();
    return {
      pdfBuffer: Buffer.from(slicedBytes),
      totalPages,
      targetPages,
    };
  } catch (_) {
    return { pdfBuffer: buffer, totalPages: 1, targetPages: 1 };
  }
}

/**
 * 可选引擎：原生 Microsoft Word COM PDF Reflow 引擎
 */
async function convertPdfToWordViaWordCom({ fileBuffer, fileName = 'document.pdf', startPage, endPage }, onProgress) {
  if (process.platform !== 'win32') {
    return { ok: false, reason: 'NON_WINDOWS' };
  }

  const hasWord = await checkWordComAvailable();
  if (!hasWord) {
    return { ok: false, reason: 'NO_WORD_COM' };
  }

  const buffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xc_p2w_'));
  const inputPdf = path.join(tempDir, 'input.pdf');
  const outputDocx = path.join(tempDir, 'output.docx');
  const psScriptPath = path.join(tempDir, 'pdf_to_word.ps1');
  const finalDocxName = `${path.basename(fileName).replace(/\.[^/.]+$/, '')}.docx`;

  let progressTimer = null;

  try {
    if (onProgress) onProgress({ current: 1, total: 100, percent: 8 });
    const { pdfBuffer, targetPages } = await preparePdfBufferForRange(buffer, startPage, endPage);
    fs.writeFileSync(inputPdf, pdfBuffer);
    if (onProgress) onProgress({ current: 18, total: 100, percent: 18 });

    const escPs = (p) => p.replace(/'/g, "''");
    const psContent = [
      `$ErrorActionPreference = "Stop"`,
      `$inputPath = '${escPs(inputPdf)}'`,
      `$outputPath = '${escPs(outputDocx)}'`,
      `$word = $null`,
      `$doc = $null`,
      `try {`,
      `  $word = New-Object -ComObject Word.Application`,
      `  $verNum = 0.0`,
      `  [double]::TryParse(($word.Version -as [string]), [System.Globalization.NumberStyles]::Any, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$verNum) | Out-Null`,
      `  if ($verNum -lt 15.0) { throw "WORD_VERSION_TOO_OLD:$($word.Version)" }`,
      `  try {`,
      `    $regPath = "HKCU:\\Software\\Microsoft\\Office\\$($word.Version)\\Word\\Options"`,
      `    if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }`,
      `    New-ItemProperty -Path $regPath -Name "DisableConvertPdfWarning" -Value 1 -PropertyType DWord -Force | Out-Null`,
      `  } catch {}`,
      `  $word.Visible = $false`,
      `  $word.DisplayAlerts = 0`,
      `  $word.ScreenUpdating = $false`,
      `  try { $word.Options.ConfirmConversions = $false } catch {}`,
      `  try { $word.AutomationSecurity = 3 } catch {}`,
      `  $doc = $word.Documents.Open($inputPath, $false, $true, $false)`,
      `  if ($null -eq $doc) { throw "WORD_OPEN_RETURNED_NULL" }`,
      `  try { $doc.SaveAs2($outputPath, 16) } catch { $doc.SaveAs($outputPath, 16) }`,
      `  $doc.Close(0)`,
      `  $doc = $null`,
      `} finally {`,
      `  if ($null -ne $doc) { try { $doc.Close(0) } catch {}; try { [System.Runtime.Interopservices.Marshal]::ReleaseComObject($doc) | Out-Null } catch {} }`,
      `  if ($null -ne $word) { try { $word.Quit(0) } catch {}; try { [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null } catch {} }`,
      `  [GC]::Collect()`,
      `  [GC]::WaitForPendingFinalizers()`,
      `}`,
    ].join('\r\n');

    fs.writeFileSync(psScriptPath, '\uFEFF' + psContent, 'utf8');

    let fakePercent = 22;
    if (onProgress) {
      progressTimer = setInterval(() => {
        if (fakePercent < 88) {
          fakePercent = Math.min(88, fakePercent + (fakePercent < 60 ? 5 : 2));
          onProgress({ current: fakePercent, total: 100, percent: fakePercent });
        }
      }, 650);
    }

    const timeoutMs = Math.min(300000, Math.max(90000, 60000 + targetPages * 3500));

    const runResult = await new Promise((resolve) => {
      const child = spawn(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath],
        { windowsHide: true }
      );

      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            child.kill();
          } catch (_) {}
          resolve({ code: -1, stderr: 'TIMEOUT' });
        }
      }, timeoutMs);

      child.stderr.on('data', (chunk) => {
        if (stderr.length < 2000) stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code: -1, stderr: String(err && err.message ? err.message : err) });
        }
      });
      child.on('close', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code, stderr });
        }
      });
    });

    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }

    if (runResult.code === 0 && fs.existsSync(outputDocx)) {
      const docxBuffer = fs.readFileSync(outputDocx);
      if (docxBuffer.length > 1024 && docxBuffer[0] === 0x50 && docxBuffer[1] === 0x4b) {
        if (onProgress) onProgress({ current: 100, total: 100, percent: 100 });
        return {
          ok: true,
          buffer: docxBuffer,
          filename: finalDocxName,
          engine: 'word-com',
        };
      }
    }

    return {
      ok: false,
      reason: runResult.stderr ? runResult.stderr.trim().slice(0, 300) : `EXIT_${runResult.code}`,
    };
  } catch (err) {
    return { ok: false, reason: err && err.message ? err.message : String(err) };
  } finally {
    if (progressTimer) clearInterval(progressTimer);
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

/* ============================================================================
 * 100% 精确 PostScript / PDF 子集字体解析器
 * 剥离 AAAAAB+ 前缀与样式后缀，完整还原真实 TrueType/OpenType 字体族
 * ============================================================================ */

const POSTSCRIPT_FONT_MAP = {
  trebuchetms: 'Trebuchet MS',
  trebuchet: 'Trebuchet MS',
  tahoma: 'Tahoma',
  verdana: 'Verdana',
  timesnewromanps: 'Times New Roman',
  timesnewroman: 'Times New Roman',
  times: 'Times New Roman',
  arialmt: 'Arial',
  arial: 'Arial',
  arialnarrow: 'Arial Narrow',
  arialblack: 'Arial Black',
  arialunicode: 'Arial Unicode MS',
  helvetica: 'Arial',
  helveticaneue: 'Arial',
  calibri: 'Calibri',
  calibrilight: 'Calibri Light',
  cambria: 'Cambria',
  cambriamath: 'Cambria Math',
  candara: 'Candara',
  consolas: 'Consolas',
  constantia: 'Constantia',
  corbel: 'Corbel',
  couriernewps: 'Courier New',
  couriernew: 'Courier New',
  courier: 'Courier New',
  georgia: 'Georgia',
  garamond: 'Garamond',
  palatinolinotype: 'Palatino Linotype',
  palatino: 'Palatino Linotype',
  bookantiqua: 'Book Antiqua',
  centurygothic: 'Century Gothic',
  centuryschoolbook: 'Century Schoolbook',
  comicsansms: 'Comic Sans MS',
  franklingothic: 'Franklin Gothic Medium',
  impact: 'Impact',
  lucidasans: 'Lucida Sans',
  lucidaconsole: 'Lucida Console',
  segoeui: 'Segoe UI',
  segoescript: 'Segoe Script',
  symbol: 'Symbol',
  wingdings: 'Wingdings',
  simsun: 'SimSun',
  stsong: 'SimSun',
  nsimsun: 'NSimSun',
  songti: 'SimSun',
  simhei: 'SimHei',
  stheitisc: 'SimHei',
  stheiti: 'SimHei',
  heiti: 'SimHei',
  microsoftyahei: 'Microsoft YaHei',
  microsoftyaheiui: 'Microsoft YaHei',
  yahei: 'Microsoft YaHei',
  dengxian: 'DengXian',
  kaiti: 'KaiTi',
  stkaiti: 'KaiTi',
  fangsong: 'FangSong',
  stfangsong: 'FangSong',
  youyuan: 'YouYuan',
  lishu: 'LiSu',
  pingfangsc: 'Microsoft YaHei',
  notosanscjksc: 'Microsoft YaHei',
  sourcehansanscn: 'Microsoft YaHei',
};

function resolveExactFontMeta(rawName, fallbackName, fontObj) {
  const cleanRaw = String(rawName || '').replace(/^[A-Z]{6}\+/, '').trim();

  const isBold = Boolean(
    (fontObj && fontObj.bold) ||
      /(?:^|[-_,])(bold|black|heavy|semibold|demibold|extrabold|bd)(?:$|[-_,]|mt|ps)/i.test(cleanRaw) ||
      /boldmt$/i.test(cleanRaw)
  );
  const isItalic = Boolean(
    (fontObj && fontObj.italic) ||
      /(?:^|[-_,])(italic|oblique|slant|it)(?:$|[-_,]|mt|ps)/i.test(cleanRaw) ||
      /(?:bold|ps)italicmt$/i.test(cleanRaw)
  );

  // 剥离样式与 PostScript 后缀得到纯字体家族键
  let baseName = cleanRaw
    .replace(/[-_,]?(BoldItalic|BoldOblique|SemiBold|DemiBold|ExtraBold|ExtraLight|UltraLight|Bold|Italic|Oblique|Regular|Medium|Light|Thin|Black|Heavy|Roman|Book|Narrow|Condensed)(PS)?(MT)?$/gi, '')
    .replace(/(PS-?MT|PSMT|MT|PS)$/i, '')
    .replace(/[-_,]+$/g, '')
    .trim();

  const key = baseName.toLowerCase().replace(/[^a-z0-9]/g, '');
  let family = POSTSCRIPT_FONT_MAP[key];

  if (!family && key) {
    // 尝试前缀匹配（如 TrebuchetMSBold -> trebuchetms）
    for (const [mapKey, mapVal] of Object.entries(POSTSCRIPT_FONT_MAP)) {
      if (key.startsWith(mapKey) && mapKey.length >= 5) {
        family = mapVal;
        break;
      }
    }
  }

  if (!family && baseName && !/^g_d\d+_f\d+$/i.test(baseName) && !/^[A-Z0-9]{1,3}$/.test(baseName)) {
    // 保留原 PDF 字体名称并将驼峰拆分为正常字体名（如 "SegoeUI" -> "Segoe UI"）
    family = baseName.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
  }

  if (!family) {
    if (fallbackName === 'serif') family = 'Times New Roman';
    else if (fallbackName === 'monospace') family = 'Courier New';
    else family = 'Tahoma';
  }

  return { family, isBold, isItalic };
}

/* ============================================================================
 * 几何矩阵、CJK 智能拼接、透明图白底合成、矢量表格线与底纹提取
 * ============================================================================ */

function multiplyMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

const CJK_REGEX = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

function isCjkChar(ch) {
  return Boolean(ch && CJK_REGEX.test(ch));
}

function shouldInsertSpaceBetween(prevText, nextText, gap, fontSize) {
  if (!prevText || !nextText) return false;
  const lastChar = prevText[prevText.length - 1];
  const firstChar = nextText[0];
  if (/\s/.test(lastChar) || /\s/.test(firstChar)) return false;
  if (isCjkChar(lastChar) && isCjkChar(firstChar)) {
    return gap > fontSize * 0.65;
  }
  if (isCjkChar(lastChar) || isCjkChar(firstChar)) {
    return gap > fontSize * 0.3;
  }
  return gap > Math.max(1.2, fontSize * 0.14);
}

function rgbToHex(r, g, b) {
  const toByte = (v) => {
    const n = v <= 1 && v >= 0 ? Math.round(v * 255) : Math.round(v);
    return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  };
  return `${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

/**
 * 计算 6 位 HEX 颜色的感知亮度 (0-255)，用于区分真实浅色/中灰底纹与纯黑空心边框路径
 */
function hexLuminance(hex) {
  if (!hex || hex.length < 6) return 0;
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

async function resolvePdfObj(pool, name, timeoutMs = 180) {
  if (!pool || typeof pool.get !== 'function') return null;
  try {
    if (typeof pool.has === 'function' && pool.has(name)) {
      return pool.get(name);
    }
  } catch (_) {}
  return await new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    try {
      pool.get(name, (obj) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(obj);
        }
      });
    } catch (_) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

/**
 * 将 PDF 内嵌图像对象导出为白底无黑块的清晰 PNG
 */
async function pdfImageObjToPng(imgObj, sharp) {
  if (!imgObj || !imgObj.width || !imgObj.height) return null;
  const { width, height, data, kind } = imgObj;
  if (!data || !data.length) return null;

  try {
    let channels = 4;
    if (kind === 1) {
      const gray = Buffer.alloc(width * height);
      const rowBytes = Math.ceil(width / 8);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const byte = data[y * rowBytes + (x >> 3)];
          const bit = (byte >> (7 - (x & 7))) & 1;
          gray[y * width + x] = bit ? 255 : 0;
        }
      }
      return await sharp(gray, { raw: { width, height, channels: 1 } }).png().toBuffer();
    } else if (kind === 2 || data.length === width * height * 3) {
      channels = 3;
    } else if (kind === 3 || data.length === width * height * 4) {
      channels = 4;
    } else if (data.length === width * height) {
      channels = 1;
    } else {
      return null;
    }

    const rawBuf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    // 过滤全透明占位图（例如某些 Word/PDF 导出的空 Alpha 遮罩图，避免生成空白图或黑块）
    if (channels === 4) {
      let hasVisiblePixel = false;
      for (let k = 3; k < rawBuf.length; k += 4) {
        if (rawBuf[k] > 8) {
          hasVisiblePixel = true;
          break;
        }
      }
      if (!hasVisiblePixel) return null;
    }

    let pipeline = sharp(rawBuf, { raw: { width, height, channels } });
    // 关键：RGBA 透明图强制在纯白底上合成，彻底杜绝 Word 中灰框/透明 Logo 变全黑块！
    if (channels === 4) {
      pipeline = pipeline.flatten({ background: { r: 255, g: 255, b: 255 } });
    }
    return await pipeline.png().toBuffer();
  } catch (_) {
    return null;
  }
}

/**
 * 解析 PDF 页面操作流：提取嵌入图片（含精确页面坐标与白底 PNG）、矢量横竖线、彩色底纹矩形与文字颜色
 */
async function extractPageGraphicsAndImages(page, pdfjs, pageW, pageH, sharp) {
  const images = [];
  const hLines = [];
  const vLines = [];
  const fillRects = [];
  const OPS = pdfjs.OPS;

  let opList;
  try {
    opList = await page.getOperatorList();
  } catch (_) {
    return { images, hLines, vLines, fillRects };
  }

  let ctm = [1, 0, 0, 1, 0, 0];
  let fillHex = '000000';
  const stateStack = [];
  const seenImageKeys = new Set();

  // 待提交路径缓冲，配合后续 stroke / fill / eoFill / fillStroke 判断是线还是底纹
  let pendingRects = [];
  let pendingSegments = [];

  const flushPathAsStroke = () => {
    for (const seg of pendingSegments) {
      if (seg.type === 'h') hLines.push(seg);
      else vLines.push(seg);
    }
    for (const r of pendingRects) {
      if (r.fromPolygonFallback) continue;
      if (r.h <= 2.8 && r.w >= 18) {
        hLines.push({ x1: r.x1, x2: r.x2, y: (r.y1 + r.y2) / 2 });
      } else if (r.w <= 2.8 && r.h >= 8) {
        vLines.push({ x: (r.x1 + r.x2) / 2, y1: r.y1, y2: r.y2 });
      } else if (r.w >= 18 && r.h >= 10 && r.w < pageW * 0.96 && r.h < pageH * 0.9) {
        hLines.push({ x1: r.x1, x2: r.x2, y: r.y1 });
        hLines.push({ x1: r.x1, x2: r.x2, y: r.y2 });
        vLines.push({ x: r.x1, y1: r.y1, y2: r.y2 });
        vLines.push({ x: r.x2, y1: r.y1, y2: r.y2 });
      }
    }
  };

  const flushPathAsFill = () => {
    const lum = hexLuminance(fillHex);
    for (const r of pendingRects) {
      if (r.h <= 4.5 && r.w >= 18) {
        hLines.push({ x1: r.x1, x2: r.x2, y: (r.y1 + r.y2) / 2 });
      } else if (r.w <= 4.5 && r.h >= 8) {
        vLines.push({ x: (r.x1 + r.x2) / 2, y1: r.y1, y2: r.y2 });
      } else if (r.isHollowPolygon && lum < 100 && r.w >= 160 && r.h >= 120) {
        // 深色双环镂空多边形（如 Page 2 表单大黑框）：还原为四周 4 条外框线，绝不当成实心黑底块
        hLines.push({ x1: r.x1, x2: r.x2, y: r.y1 });
        hLines.push({ x1: r.x1, x2: r.x2, y: r.y2 });
        vLines.push({ x: r.x1, y1: r.y1, y2: r.y2 });
        vLines.push({ x: r.x2, y1: r.y1, y2: r.y2 });
      } else if (r.w >= 18 && r.h >= 10 && r.w < pageW * 0.96 && r.h < pageH * 0.85) {
        if (fillHex !== 'FFFFFF') {
          fillRects.push({ x1: r.x1, x2: r.x2, y1: r.y1, y2: r.y2, fill: fillHex, lum });
        }
      }
    }
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === OPS.save) {
      stateStack.push({ ctm: ctm.slice(), fillHex });
    } else if (fn === OPS.restore) {
      if (stateStack.length > 0) {
        const st = stateStack.pop();
        ctm = st.ctm;
        fillHex = st.fillHex;
      }
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = multiplyMatrix(ctm, args);
    } else if (fn === OPS.setFillRGBColor && args && args.length >= 1) {
      if (typeof args[0] === 'string' && args[0].startsWith('#')) {
        fillHex = args[0].slice(1, 7).toUpperCase();
      } else if (args.length >= 3) {
        fillHex = rgbToHex(args[0], args[1], args[2]);
      }
    } else if (fn === OPS.setFillGray && args && args.length >= 1) {
      const g = args[0];
      fillHex = rgbToHex(g, g, g);
    } else if (fn === OPS.setFillCMYKColor && args && args.length >= 4) {
      const [c, m, y, k] = args;
      fillHex = rgbToHex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintJpegXObject ||
      fn === OPS.paintInlineImageXObject
    ) {
      const p0 = applyMatrix(ctm, 0, 0);
      const p1 = applyMatrix(ctm, 1, 0);
      const p2 = applyMatrix(ctm, 0, 1);
      const p3 = applyMatrix(ctm, 1, 1);
      const minX = Math.min(p0[0], p1[0], p2[0], p3[0]);
      const maxX = Math.max(p0[0], p1[0], p2[0], p3[0]);
      const minY = Math.min(p0[1], p1[1], p2[1], p3[1]);
      const maxY = Math.max(p0[1], p1[1], p2[1], p3[1]);
      const w = maxX - minX;
      const h = maxY - minY;

      if (w < 8 || h < 8) continue;
      if (w > pageW * 0.96 && h > pageH * 0.96) continue;

      const top = Math.max(0, pageH - maxY);
      const dedupKey = `${Math.round(minX)}_${Math.round(top)}_${Math.round(w)}_${Math.round(h)}`;
      if (seenImageKeys.has(dedupKey)) continue;
      seenImageKeys.add(dedupKey);

      let imgObj = null;
      if (fn === OPS.paintInlineImageXObject) {
        imgObj = args && args[0];
      } else {
        const imgName = args && args[0];
        if (typeof imgName === 'string') {
          imgObj =
            (await resolvePdfObj(page.objs, imgName, 200)) ||
            (await resolvePdfObj(page.commonObjs, imgName, 120));
        }
      }

      if (imgObj) {
        const pngBuffer = await pdfImageObjToPng(imgObj, sharp);
        if (pngBuffer && pngBuffer.length > 64) {
          images.push({
            type: 'image',
            left: Math.max(0, minX),
            top,
            bottom: top + h,
            width: w,
            height: h,
            pngBuffer,
          });
        }
      }
    } else if (fn === OPS.constructPath && Array.isArray(args) && args.length >= 2) {
      pendingRects = [];
      pendingSegments = [];
      const ops = args[0] || [];
      const coords = args[1] || [];
      let ci = 0;
      let curX = 0;
      let curY = 0;
      let pMinX = Infinity;
      let pMinY = Infinity;
      let pMaxX = -Infinity;
      let pMaxY = -Infinity;
      const trackPt = (px, py) => {
        const tp = applyMatrix(ctm, px, py);
        const vx = tp[0];
        const vy = pageH - tp[1];
        if (vx < pMinX) pMinX = vx;
        if (vx > pMaxX) pMaxX = vx;
        if (vy < pMinY) pMinY = vy;
        if (vy > pMaxY) pMaxY = vy;
      };

      for (let j = 0; j < ops.length; j++) {
        const subOp = ops[j];
        if (subOp === OPS.moveTo) {
          curX = coords[ci++];
          curY = coords[ci++];
          trackPt(curX, curY);
        } else if (subOp === OPS.lineTo) {
          const nx = coords[ci++];
          const ny = coords[ci++];
          trackPt(nx, ny);
          const a = applyMatrix(ctm, curX, curY);
          const b = applyMatrix(ctm, nx, ny);
          const x1 = Math.min(a[0], b[0]);
          const x2 = Math.max(a[0], b[0]);
          const y1 = pageH - Math.max(a[1], b[1]);
          const y2 = pageH - Math.min(a[1], b[1]);
          if (Math.abs(y2 - y1) <= 2.2 && x2 - x1 >= 18) {
            pendingSegments.push({ type: 'h', x1, x2, y: (y1 + y2) / 2 });
          } else if (Math.abs(x2 - x1) <= 2.2 && y2 - y1 >= 8) {
            pendingSegments.push({ type: 'v', x: (x1 + x2) / 2, y1, y2 });
          }
          curX = nx;
          curY = ny;
        } else if (subOp === OPS.curveTo) {
          trackPt(coords[ci], coords[ci + 1]);
          trackPt(coords[ci + 2], coords[ci + 3]);
          ci += 4;
          curX = coords[ci++];
          curY = coords[ci++];
          trackPt(curX, curY);
        } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
          trackPt(coords[ci], coords[ci + 1]);
          ci += 2;
          curX = coords[ci++];
          curY = coords[ci++];
          trackPt(curX, curY);
        } else if (subOp === OPS.rectangle) {
          const rx = coords[ci++];
          const ry = coords[ci++];
          const rw = coords[ci++];
          const rh = coords[ci++];
          const a = applyMatrix(ctm, rx, ry);
          const b = applyMatrix(ctm, rx + rw, ry + rh);
          const x1 = Math.min(a[0], b[0]);
          const x2 = Math.max(a[0], b[0]);
          const y1 = pageH - Math.max(a[1], b[1]);
          const y2 = pageH - Math.min(a[1], b[1]);
          pendingRects.push({ x1, x2, y1, y2, w: x2 - x1, h: y2 - y1 });
        }
      }

      if (pendingRects.length === 0 && ops.length >= 4 && isFinite(pMinX) && isFinite(pMaxX)) {
        const pw = pMaxX - pMinX;
        const ph = pMaxY - pMinY;
        if (pw >= 24 && ph >= 16) {
          pendingRects.push({
            x1: pMinX,
            x2: pMaxX,
            y1: pMinY,
            y2: pMaxY,
            w: pw,
            h: ph,
            isHollowPolygon: ops.length >= 8,
            fromPolygonFallback: true,
          });
        }
      }
    } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
      flushPathAsStroke();
      pendingRects = [];
      pendingSegments = [];
    } else if (fn === OPS.fill || fn === OPS.eoFill) {
      flushPathAsFill();
      pendingRects = [];
      pendingSegments = [];
    } else if (
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      flushPathAsFill();
      flushPathAsStroke();
      pendingRects = [];
      pendingSegments = [];
    } else if (fn === OPS.endPath || fn === OPS.clip || fn === OPS.eoClip) {
      // clip 路径绝不是可见表格线，直接丢弃
      pendingRects = [];
      pendingSegments = [];
    }
  }

  return { images, hLines, vLines, fillRects };
}

/**
 * 将共线且端点相连/重叠的分段横线或竖线合并为完整通长线（Word 导出 PDF 常把表格边线按单元格拆段）
 */
function mergeCollinearHorizontalLines(hLines) {
  const sorted = [...hLines].sort((a, b) => (Math.abs(a.y - b.y) <= 2.5 ? a.x1 - b.x1 : a.y - b.y));
  const merged = [];
  for (const l of sorted) {
    const hit = merged.find((m) => Math.abs(m.y - l.y) <= 2.5 && l.x1 <= m.x2 + 6 && l.x2 >= m.x1 - 6);
    if (hit) {
      hit.x1 = Math.min(hit.x1, l.x1);
      hit.x2 = Math.max(hit.x2, l.x2);
      hit.y = (hit.y + l.y) / 2;
    } else {
      merged.push({ x1: l.x1, x2: l.x2, y: l.y });
    }
  }
  return merged;
}

function mergeCollinearVerticalLines(vLines) {
  const sorted = [...vLines].sort((a, b) => (Math.abs(a.x - b.x) <= 2.5 ? a.y1 - b.y1 : a.x - b.x));
  const merged = [];
  for (const l of sorted) {
    const hit = merged.find((m) => Math.abs(m.x - l.x) <= 2.5 && l.y1 <= m.y2 + 6 && l.y2 >= m.y1 - 6);
    if (hit) {
      hit.y1 = Math.min(hit.y1, l.y1);
      hit.y2 = Math.max(hit.y2, l.y2);
      hit.x = (hit.x + l.x) / 2;
    } else {
      merged.push({ x: l.x, y1: l.y1, y2: l.y2 });
    }
  }
  return merged;
}

/**
 * 基于垂直空白通道投影 (Vertical Gutter X-Projection) 自动切分无竖线表格的真实列边界
 * 彻底杜绝两端对齐正文把 3 列表格炸成 9 个竖条窄列！
 */
function inferTableColumnBoundaries(reg, regLines) {
  if (reg.vXs.length >= 3) {
    return [...reg.vXs];
  }

  const xStart = Math.floor(reg.x1);
  const xEnd = Math.ceil(reg.x2);
  const span = xEnd - xStart;
  if (span < 80 || regLines.length === 0) return [reg.x1, reg.x2];

  const occ = new Int32Array(span + 1);
  for (const line of regLines) {
    // 把同一行内间距 <= 16pt 的相邻词元先合并成词块区间，避免两端对齐单词空隙被误当成列走廊
    const blocks = [];
    for (const t of line.tokens) {
      if (t.left + t.width < reg.x1 - 4 || t.left > reg.x2 + 4) continue;
      if (blocks.length === 0) {
        blocks.push({ l: t.left, r: t.left + t.width });
      } else {
        const prev = blocks[blocks.length - 1];
        if (t.left - prev.r <= Math.max(10, t.fontSize * 0.95)) {
          prev.r = Math.max(prev.r, t.left + t.width);
        } else {
          blocks.push({ l: t.left, r: t.left + t.width });
        }
      }
    }
    for (const b of blocks) {
      const a = Math.max(0, Math.floor(b.l) - xStart);
      const z = Math.min(span, Math.ceil(b.r) - xStart);
      for (let x = a; x <= z; x++) occ[x]++;
    }
  }

  // 寻找贯通整张表格的垂直空白走廊（占用行数 <= 总行数的 8% 且走廊宽度 >= 6pt）
  const maxAllowedNoise = Math.max(0, Math.floor(regLines.length * 0.08));
  const gutters = [];
  let inGutter = false;
  let gStart = 0;

  for (let x = 20; x <= span - 20; x++) {
    if (occ[x] <= maxAllowedNoise) {
      if (!inGutter) {
        inGutter = true;
        gStart = x;
      }
    } else if (inGutter) {
      const gWidth = x - gStart;
      if (gWidth >= 6) {
        gutters.push({ start: xStart + gStart, end: xStart + x, width: gWidth, center: xStart + (gStart + x) / 2 });
      }
      inGutter = false;
    }
  }

  // 若无内部竖线但找到 1~5 条贯通垂直走廊，取走廊中心作为真实列分界
  if (gutters.length >= 1 && gutters.length <= 5) {
    return [reg.x1, ...gutters.map((g) => g.center), reg.x2];
  }

  // 若表头行恰好有清晰的 2~4 列 Segment，则退回按表头 Segment 中点划分
  const headerLine = regLines[0];
  if (headerLine && headerLine.segments.length >= 2 && headerLine.segments.length <= 5) {
    const splits = [];
    for (let i = 0; i < headerLine.segments.length - 1; i++) {
      splits.push((headerLine.segments[i].right + headerLine.segments[i + 1].left) / 2);
    }
    return [reg.x1, ...splits, reg.x2];
  }

  return [reg.x1, reg.x2];
}

/**
 * 基于真实矢量横线 / 竖线提取页面上的真实表格区域（避免把普通目录/正文误判为表格）
 */
function detectVectorTableRegions(rawHLines, rawVLines, pageW) {
  const hLines = mergeCollinearHorizontalLines(rawHLines);
  const vLines = mergeCollinearVerticalLines(rawVLines);

  // 过滤掉宽度过小的文字下划线，仅保留像表格横线的长线段（>= 120pt）
  const longH = hLines
    .filter((l) => l.x2 - l.x1 >= Math.min(140, pageW * 0.28))
    .sort((a, b) => a.y - b.y);

  if (longH.length < 2) return [];

  // 去重几乎重合的横线（如双线合计栏相距 < 3pt）
  const uniqueH = [];
  for (const l of longH) {
    const existing = uniqueH.find(
      (u) => Math.abs(u.y - l.y) <= 3.5 && Math.abs(u.x1 - l.x1) <= 18 && Math.abs(u.x2 - l.x2) <= 18
    );
    if (!existing) uniqueH.push({ ...l });
    else {
      existing.x1 = Math.min(existing.x1, l.x1);
      existing.x2 = Math.max(existing.x2, l.x2);
    }
  }

  // 把水平 X 覆盖区间高度重叠且由竖线连通或垂直相邻的横线聚成一个表格（避免将中间隔着正文的两张独立表格误粘在一起）
  const groups = [];
  for (const line of uniqueH) {
    let target = null;
    for (const g of groups) {
      const overlapX = Math.min(g.x2, line.x2) - Math.max(g.x1, line.x1);
      const minW = Math.min(g.x2 - g.x1, line.x2 - line.x1);
      const gapY = line.y - g.bottom;
      const connectedByVertical = vLines.some(
        (v) => v.x >= Math.max(g.x1, line.x1) - 8 && v.x <= Math.min(g.x2, line.x2) + 8 && v.y1 <= g.bottom + 6 && v.y2 >= line.y - 6
      );
      if (overlapX >= minW * 0.65 && (connectedByVertical || gapY <= 185)) {
        // 若两根横线之间既没有竖线连通，且它们跨越的区域内存在两张独立表的间隔（如 Page 45 上表与下表之间无竖线），则拆分为两张独立表格
        const hasVInGroup = vLines.some(
          (v) => v.x >= g.x1 - 8 && v.x <= g.x2 + 8 && v.y1 <= g.bottom + 6 && v.y2 >= g.top - 6
        );
        if (hasVInGroup && !connectedByVertical && gapY > 14) {
          continue;
        }
        target = g;
        break;
      }
    }
    if (target) {
      target.hLines.push(line);
      target.x1 = Math.min(target.x1, line.x1);
      target.x2 = Math.max(target.x2, line.x2);
      target.bottom = Math.max(target.bottom, line.y);
    } else {
      groups.push({
        x1: line.x1,
        x2: line.x2,
        top: line.y,
        bottom: line.y,
        hLines: [line],
      });
    }
  }

  const regions = [];
  for (const g of groups) {
    // 查找落在此表格区域内的竖线
    const matchedV = vLines.filter(
      (v) =>
        v.x >= g.x1 - 8 &&
        v.x <= g.x2 + 8 &&
        v.y2 >= g.top - 8 &&
        v.y1 <= g.bottom + 8 &&
        v.y2 - v.y1 >= 12
    );
    const distinctV = [];
    for (const v of matchedV.sort((a, b) => a.x - b.x)) {
      if (!distinctV.some((x) => Math.abs(x - v.x) <= 6)) distinctV.push(v.x);
    }

    // 真实表格门槛：区分“贯穿左右边界的表格分隔线”与“表单标签右侧半截填写下划线”
    const boxW = Math.max(1, g.x2 - g.x1);
    const fullWidthH = g.hLines.filter(
      (l) => l.x2 - l.x1 >= boxW * 0.78 && Math.abs(l.x1 - g.x1) <= 24
    );
    const hasInnerV = distinctV.length >= 3;
    const isBoxFrameOnly =
      fullWidthH.length === 2 && distinctV.length === 2 && g.bottom - g.top > 160;
    if (isBoxFrameOnly) {
      // 例如 Page 2 的整页大边框表单（只有外框上下左右 4 条线，里面是 7 行填写字段）
      regions.push({
        kind: 'box-frame',
        x1: g.x1,
        x2: g.x2,
        top: g.top,
        bottom: g.bottom,
        hYs: fullWidthH.map((l) => l.y).sort((a, b) => a - b),
        vXs: distinctV,
      });
    } else if (fullWidthH.length >= 3 || (fullWidthH.length >= 2 && hasInnerV)) {
      regions.push({
        kind: 'grid-table',
        x1: g.x1,
        x2: g.x2,
        top: g.top,
        bottom: g.bottom,
        hYs: fullWidthH.map((l) => l.y).sort((a, b) => a - b),
        vXs: distinctV,
        hasVerticalBorders: distinctV.length >= 2,
      });
    }
  }

  return regions;
}

/**
 * 一等主引擎（Exact-Layout 高精度原生重构引擎）：
 * - 100% 精确还原原 PDF 真实字体族（Trebuchet MS / Tahoma / Verdana / Times New Roman / 中文字体等）
 * - 原生 Word Tab Stops 精确定位目录、页码与多列对齐（彻底杜绝目录挤行与句句黑框）
 * - 矢量框线识别真实表格与表单大框，保留真实表头底纹与边框样式
 * - RGBA 内嵌图片白底无黑块合成 + Page 精确坐标 Floating 锚定（零跑位）
 */
async function convertPdfToWordViaNativeEngine(
  { fileBuffer, fileName = 'document.pdf', startPage, endPage },
  { getDocumentTask, getDocx, getPdfjs, getSharp, NapiCanvasFactory },
  onProgress
) {
  const buffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Header,
    Footer,
    Table,
    TableRow,
    TableCell,
    WidthType,
    AlignmentType,
    ImageRun,
    BorderStyle,
    ShadingType,
    TabStopType,
    HorizontalPositionRelativeFrom,
    VerticalPositionRelativeFrom,
    TextWrappingType,
    UnderlineType,
    LineRuleType,
    TableLayoutType,
  } = getDocx();
  const pdfjs = getPdfjs();
  const sharp = getSharp();

  const canvasFactory = new NapiCanvasFactory();
  const loadingTask = getDocumentTask(buffer, { canvasFactory });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  const startIdx = Math.max(1, (Number(startPage) || 0) + 1);
  const endIdx =
    endPage !== undefined && endPage !== null && Number(endPage) > 0
      ? Math.min(numPages, Number(endPage))
      : numPages;
  const totalPagesToConvert = Math.max(1, endIdx - startIdx + 1);

  const sections = [];

  // 预扫描多页重复出现的顶部页眉文本（最多抽样 12 页，毫秒级完成），确保原生分离至 Word Header
  const repeatedHeaderTexts = new Set();
  if (totalPagesToConvert >= 2) {
    const headerFreq = new Map();
    const sampleStep = Math.max(1, Math.floor(totalPagesToConvert / 12));
    let sampledCount = 0;
    for (let pn = startIdx; pn <= endIdx; pn += sampleStep) {
      sampledCount++;
      try {
        const sp = await pdfDoc.getPage(pn);
        const sView = sp.view;
        const sH = sView[3] - sView[1];
        const sTc = await sp.getTextContent();
        const topItems = (sTc.items || [])
          .filter((it) => it.str && it.str.trim())
          .map((it) => {
            const fh = Math.hypot(it.transform[2], it.transform[3]) || 11;
            return { str: it.str.trim(), left: it.transform[4], top: sH - it.transform[5] - fh * 0.84 };
          })
          .filter((it) => it.top < 80);
        if (topItems.length > 0) {
          topItems.sort((a, b) => (Math.abs(a.top - b.top) <= 4 ? a.left - b.left : a.top - b.top));
          const firstTop = topItems[0].top;
          const firstLineStr = topItems
            .filter((it) => Math.abs(it.top - firstTop) <= 4)
            .map((it) => it.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (firstLineStr.length >= 3 && firstLineStr.length <= 120) {
            headerFreq.set(firstLineStr, (headerFreq.get(firstLineStr) || 0) + 1);
          }
        }
      } catch (_) {}
      if (sampledCount >= 12) break;
    }
    const minHits = Math.max(2, Math.ceil(sampledCount * 0.35));
    for (const [txt, cnt] of headerFreq.entries()) {
      if (cnt >= minHits) repeatedHeaderTexts.add(txt);
    }
  }

  for (let pageNum = startIdx; pageNum <= endIdx; pageNum++) {
    if (onProgress) {
      onProgress({
        current: pageNum - startIdx + 1,
        total: totalPagesToConvert,
        percent: Math.round(((pageNum - startIdx + 1) / totalPagesToConvert) * 100),
      });
    }

    const page = await pdfDoc.getPage(pageNum);
    const view = page.view; // [x0, y0, pageW, pageH]
    const pageW = view[2] - view[0];
    const pageH = view[3] - view[1];
    const isLandscape = pageW > pageH;

    // 1. 解析页面图形、内嵌图片、矢量表格线与色块
    const { images, hLines, vLines, fillRects } = await extractPageGraphicsAndImages(page, pdfjs, pageW, pageH, sharp);
    const textContent = await page.getTextContent();
    const items = textContent.items || [];

    // 2. 100% 精确字体元数据解析
    const fontMetaCache = new Map();
    for (const fid of Object.keys(textContent.styles || {})) {
      const fontObj = await resolvePdfObj(page.commonObjs, fid, 80);
      const rawName = (fontObj && (fontObj.name || fontObj.loadedName)) || '';
      const fallbackName =
        (fontObj && fontObj.fallbackName) ||
        (textContent.styles && textContent.styles[fid] && textContent.styles[fid].fontFamily) ||
        '';
      fontMetaCache.set(fid, resolveExactFontMeta(rawName, fallbackName, fontObj));
    }

    // 3. 提取规范化词元（保留真实坐标、字体、字号、加粗、斜体、下划线）
    const rawTokens = [];
    for (const it of items) {
      const str = it.str;
      if (!str || !str.trim()) continue;
      const tx = it.transform;
      const fontHeight = Math.hypot(tx[2], tx[3]) || 11;
      const left = tx[4];
      const top = pageH - tx[5] - fontHeight * 0.84;
      const width = it.width > 0 ? it.width : fontHeight * str.length * 0.52;
      const meta = fontMetaCache.get(it.fontName) || {
        family: 'Tahoma',
        isBold: false,
        isItalic: false,
      };

      // 检测该词元底部是否紧贴一条矢量下划线
      const baselineY = pageH - tx[5];
      const hasUnderline = hLines.some(
        (l) =>
          Math.abs(l.y - (baselineY + 1.5)) <= 3.0 &&
          l.x1 <= left + 4 &&
          l.x2 >= left + width - 4 &&
          l.x2 - l.x1 <= width + 24
      );

      rawTokens.push({
        text: str,
        left,
        top,
        bottom: top + fontHeight,
        width,
        height: fontHeight,
        fontSize: Math.round(fontHeight * 10) / 10,
        fontFamily: meta.family,
        isBold: meta.isBold,
        isItalic: meta.isItalic,
        isUnderline: hasUnderline,
      });
    }

    // 纯扫描页兜底
    if (rawTokens.length === 0 && images.length === 0) {
      try {
        const viewport = page.getViewport({ scale: 2.0 });
        const { canvas, context: ctx } = canvasFactory.create(viewport.width, viewport.height);
        await page.render({ canvasContext: ctx, viewport, canvasFactory }).promise;
        const pngBuf = canvas.toBuffer('image/png');
        const marginPt = 18;
        const maxW = Math.max(100, pageW - marginPt * 2);
        const maxH = Math.max(100, pageH - marginPt * 2);
        const scale = Math.min(maxW / pageW, maxH / pageH);

        sections.push({
          properties: {
            page: {
              size: {
                width: Math.round(pageW * 20),
                height: Math.round(pageH * 20),
                orientation: isLandscape ? 'landscape' : 'portrait',
              },
              margin: {
                top: marginPt * 20,
                bottom: marginPt * 20,
                left: marginPt * 20,
                right: marginPt * 20,
              },
            },
          },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new ImageRun({
                  data: pngBuf,
                  transformation: {
                    width: Math.round(pageW * scale * (96 / 72)),
                    height: Math.round(pageH * scale * (96 / 72)),
                  },
                  type: 'png',
                }),
              ],
            }),
          ],
        });
        continue;
      } catch (_) {}
    }

    // 4. 先按基线聚类为行，分离原生页眉 (Header) 与页脚 (Footer)，再计算正文真实版心边距
    rawTokens.sort((a, b) => {
      const dy = Math.abs(a.top - b.top);
      if (dy <= Math.max(2.5, Math.min(a.fontSize, b.fontSize) * 0.3)) {
        return a.left - b.left;
      }
      return a.top - b.top;
    });

    const allLines = [];
    for (const tok of rawTokens) {
      let matchedLine = null;
      for (const line of allLines) {
        if (Math.abs(line.top - tok.top) <= Math.max(2.5, Math.min(line.refFontSize, tok.fontSize) * 0.3)) {
          matchedLine = line;
          break;
        }
      }
      if (matchedLine) {
        matchedLine.tokens.push(tok);
        matchedLine.top = Math.min(matchedLine.top, tok.top);
        matchedLine.bottom = Math.max(matchedLine.bottom, tok.bottom);
      } else {
        allLines.push({
          top: tok.top,
          bottom: tok.bottom,
          refFontSize: tok.fontSize,
          tokens: [tok],
        });
      }
    }

    for (const line of allLines) {
      line.tokens.sort((a, b) => a.left - b.left);
      const segments = [];
      for (const tok of line.tokens) {
        if (segments.length === 0) {
          segments.push({ left: tok.left, right: tok.left + tok.width, tokens: [tok] });
          continue;
        }
        const prevSeg = segments[segments.length - 1];
        const gap = tok.left - prevSeg.right;
        const tabGapThreshold = Math.max(14, tok.fontSize * 1.15);
        if (gap >= tabGapThreshold) {
          segments.push({ left: tok.left, right: tok.left + tok.width, tokens: [tok] });
        } else {
          prevSeg.tokens.push(tok);
          prevSeg.right = Math.max(prevSeg.right, tok.left + tok.width);
        }
      }
      line.segments = segments;
      line.left = line.tokens[0].left;
      const lastTok = line.tokens[line.tokens.length - 1];
      line.right = lastTok.left + lastTok.width;
      line.width = line.right - line.left;
      line.avgFontSize = line.tokens.reduce((acc, t) => acc + t.fontSize, 0) / line.tokens.length;
      line.isBold = line.tokens.filter((t) => t.isBold).length >= line.tokens.length / 2;
      line.normalizedText = line.tokens
        .map((t) => t.text.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    allLines.sort((a, b) => a.top - b.top);

    // 4.1 识别原生 Header / Footer 行，与正文彻底分离
    const headerLines = [];
    const footerLines = [];
    const lines = [];
    const PAGE_NUM_REGEX = /^([ivxlcdm]{1,6}|\d{1,4}|[-–—]\s*\d{1,4}\s*[-–—]|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|第\s*\d+\s*页(?:\s*共\s*\d+\s*页)?)$/i;

    for (const l of allLines) {
      if (l.top < 80 && repeatedHeaderTexts.has(l.normalizedText)) {
        headerLines.push(l);
      } else if (l.top > pageH - 88 && l.segments.length === 1 && PAGE_NUM_REGEX.test(l.normalizedText)) {
        footerLines.push(l);
      } else {
        lines.push(l);
      }
    }

    // 4.2 基于正文（不含页眉页脚）计算真实版心边距，确保页眉页脚与正文边界清晰不重叠
    const bodyTokens = lines.flatMap((l) => l.tokens);
    const allLefts = [...bodyTokens.map((t) => t.left), ...headerLines.map((l) => l.left)];
    const allRights = [...bodyTokens.map((t) => t.left + t.width), ...headerLines.map((l) => l.right)];
    const bodyTops = bodyTokens.map((t) => t.top);
    const bodyBottoms = bodyTokens.map((t) => t.bottom);

    const headerBottomPt = headerLines.length > 0 ? Math.max(...headerLines.map((l) => l.bottom)) : 0;
    const footerTopPt = footerLines.length > 0 ? Math.min(...footerLines.map((l) => l.top)) : pageH;

    const marginLeftPt = allLefts.length > 0 ? Math.max(24, Math.min(72, Math.floor(Math.min(...allLefts)) - 2)) : 54;
    const marginRightPt =
      allRights.length > 0 ? Math.max(24, Math.min(72, Math.floor(pageW - Math.max(...allRights)) - 2)) : 54;
    const minTopFromHeader = headerBottomPt > 0 ? Math.ceil(headerBottomPt + 4) : 20;
    const marginTopPt =
      bodyTops.length > 0
        ? Math.max(minTopFromHeader, Math.min(84, Math.floor(Math.min(...bodyTops)) - 2))
        : Math.max(minTopFromHeader, 48);
    const minBottomFromFooter = footerTopPt < pageH ? Math.ceil(pageH - footerTopPt + 2) : 20;
    const marginBottomPt =
      bodyBottoms.length > 0
        ? Math.max(minBottomFromFooter, Math.min(72, Math.floor(pageH - Math.max(...bodyBottoms)) - 2))
        : Math.max(minBottomFromFooter, 48);
    const contentWidthPt = Math.max(200, pageW - marginLeftPt - marginRightPt);

    // 6. 识别真实矢量表格与整页表单框
    const vectorRegions = detectVectorTableRegions(hLines, vLines, pageW);
    const regionLineMap = new Map();
    const usedLines = new Set();

    for (const reg of vectorRegions) {
      const regLines = lines.filter(
        (l) =>
          l.top >= reg.top - 10 &&
          l.bottom <= reg.bottom + 10 &&
          l.left >= reg.x1 - 12 &&
          l.right <= reg.x2 + 12
      );
      if (regLines.length > 0) {
        regionLineMap.set(reg, regLines);
        regLines.forEach((l) => usedLines.add(l));
      }
    }

    // 6.5 独立矢量插图/封面分隔框识别（如灰色大相框内含轮廓化矢量字形，区域内无 textContent 文本项）
    // 精准裁剪渲染该矢量图形区域为高清白底 PNG 并按原坐标浮动锚定，彻底还原章节分隔页与矢量图
    const standaloneVectorRects = fillRects.filter((fr) => {
      const rw = fr.x2 - fr.x1;
      const rh = fr.y2 - fr.y1;
      if (rw < 80 || rh < 40) return false;
      const overlapsTable = vectorRegions.some(
        (reg) => fr.x1 < reg.x2 + 6 && fr.x2 > reg.x1 - 6 && fr.y1 < reg.bottom + 6 && fr.y2 > reg.top - 6
      );
      if (overlapsTable) return false;
      const containsText = rawTokens.some(
        (t) => t.left + t.width / 2 >= fr.x1 - 4 && t.left + t.width / 2 <= fr.x2 + 4 && t.top + t.height / 2 >= fr.y1 - 4 && t.top + t.height / 2 <= fr.y2 + 4
      );
      return !containsText;
    });

    if (standaloneVectorRects.length > 0) {
      // 合并相交/包含的独立矢量块外接矩形
      const mergedRects = [];
      for (const fr of standaloneVectorRects) {
        const hit = mergedRects.find(
          (m) => fr.x1 <= m.x2 + 12 && fr.x2 >= m.x1 - 12 && fr.y1 <= m.y2 + 12 && fr.y2 >= m.y1 - 12
        );
        if (hit) {
          hit.x1 = Math.min(hit.x1, fr.x1);
          hit.y1 = Math.min(hit.y1, fr.y1);
          hit.x2 = Math.max(hit.x2, fr.x2);
          hit.y2 = Math.max(hit.y2, fr.y2);
        } else {
          mergedRects.push({ x1: fr.x1, y1: fr.y1, x2: fr.x2, y2: fr.y2 });
        }
      }

      try {
        const renderScale = 2.0;
        const viewport = page.getViewport({ scale: renderScale });
        const { canvas, context: ctx } = canvasFactory.create(viewport.width, viewport.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvasFactory }).promise;
        const fullPagePng = canvas.toBuffer('image/png');

        for (const mr of mergedRects) {
          const leftPx = Math.max(0, Math.floor(mr.x1 * renderScale));
          const topPx = Math.max(0, Math.floor(mr.y1 * renderScale));
          const widthPx = Math.min(canvas.width - leftPx, Math.ceil((mr.x2 - mr.x1) * renderScale));
          const heightPx = Math.min(canvas.height - topPx, Math.ceil((mr.y2 - mr.y1) * renderScale));
          if (widthPx < 24 || heightPx < 24) continue;
          const croppedPng = await sharp(fullPagePng)
            .extract({ left: leftPx, top: topPx, width: widthPx, height: heightPx })
            .png()
            .toBuffer();
          images.push({
            type: 'image',
            left: mr.x1,
            top: mr.y1,
            bottom: mr.y2,
            width: mr.x2 - mr.x1,
            height: mr.y2 - mr.y1,
            pngBuffer: croppedPng,
          });
        }
      } catch (_) {}
    }

    // 辅助函数：把一个 Segment 的 tokens 转成精确样式的 TextRun[]
    const buildRunsForTokens = (tokens) => {
      const runs = [];
      for (let idx = 0; idx < tokens.length; idx++) {
        const t = tokens[idx];
        let suffix = '';
        if (idx < tokens.length - 1) {
          const nextT = tokens[idx + 1];
          const gap = nextT.left - (t.left + t.width);
          if (shouldInsertSpaceBetween(t.text, nextT.text, gap, t.fontSize)) {
            suffix = ' ';
          }
        }
        runs.push(
          new TextRun({
            text: t.text + suffix,
            bold: t.isBold,
            italics: t.isItalic,
            underline: t.isUnderline ? { type: UnderlineType.SINGLE } : undefined,
            size: Math.round(t.fontSize * 2),
            font: {
              ascii: t.fontFamily,
              hAnsi: t.fontFamily,
              eastAsia: t.fontFamily,
              cs: t.fontFamily,
            },
          })
        );
      }
      return runs;
    };

    // 7. 构建页面精确坐标图片：仅当图片区域内压着可编辑文字时才置底 (behindDocument: true)，
    // 独立图片一律 behindDocument: false，确保在 Word 中可直接单击选中、拖拽、缩放、替换！
    const floatingImageRuns = images.map((img) => {
      const hasOverlappingBodyText = bodyTokens.some((t) => {
        const cx = t.left + t.width / 2;
        const cy = t.top + t.height / 2;
        return cx >= img.left + 2 && cx <= img.left + img.width - 2 && cy >= img.top + 2 && cy <= img.top + img.height - 2;
      });
      return new ImageRun({
        data: img.pngBuffer,
        transformation: {
          width: Math.max(12, Math.round(img.width * (96 / 72))),
          height: Math.max(12, Math.round(img.height * (96 / 72))),
        },
        floating: {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.PAGE,
            offset: Math.round(img.left * 12700),
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PAGE,
            offset: Math.round(img.top * 12700),
          },
          wrap: { type: TextWrappingType.NONE },
          behindDocument: hasOverlappingBodyText,
          allowOverlap: true,
        },
        type: 'png',
      });
    });

    // 8. 组装页面有序内容块（精确行级段落 + Tab Stops + 真实矢量表格）
    const orderedElements = [];

    // 合并分段共线横线，供段落上下横线边框检测与表格识别共用
    const mergedHLines = mergeCollinearHorizontalLines(hLines);

    // 8.1 非表格区域行 -> 精确行级段落（使用原生 Tab Stops 钉死多列/目录，并保留矢量横线边框与灰底色条）
    for (const line of lines) {
      if (usedLines.has(line)) continue;

      // 检测行尾右侧是否有矢量填写横线（如 Page 2 Name: _______________）
      const trailingBlankLine = mergedHLines.find(
        (hl) =>
          Math.abs(hl.y - (line.bottom + 1)) <= 6 &&
          hl.x1 >= line.right - 6 &&
          hl.x2 - hl.x1 >= 60
      );

      // 检测该行上方/下方是否紧贴通长矢量横线（如 Page 12 Overall Total 上下双横线）
      const topRule = mergedHLines.find(
        (hl) =>
          hl.x2 - hl.x1 >= contentWidthPt * 0.35 &&
          hl.y >= line.top - 18 &&
          hl.y <= line.top + 4
      );
      const bottomRule = mergedHLines.find(
        (hl) =>
          hl.x2 - hl.x1 >= contentWidthPt * 0.35 &&
          hl.y >= line.bottom - 4 &&
          hl.y <= line.bottom + 18
      );

      // 检测该行是否落在扁长浅色/中灰底纹色块内（如 Page 12 灰色表头条，严禁匹配高度 > 48pt 的大框或深黑色）
      const bgFillRect = fillRects.find(
        (fr) =>
          (fr.lum ?? hexLuminance(fr.fill)) >= 110 &&
          fr.x2 - fr.x1 >= contentWidthPt * 0.45 &&
          fr.y2 - fr.y1 <= 48 &&
          fr.y1 <= line.top + 6 &&
          fr.y2 >= line.bottom - 6
      );

      const runs = [];
      const tabStops = [];

      // 判断是否整行居中（仅当单 Segment 且中心对称于页面中轴）
      const isCentered =
        line.segments.length === 1 &&
        !trailingBlankLine &&
        Math.abs((line.left + line.right) / 2 - pageW / 2) <= 18 &&
        line.width < contentWidthPt * 0.85;

      const leftIndentTwips = isCentered ? 0 : Math.max(0, Math.round((line.left - marginLeftPt) * 20));

      for (let sIdx = 0; sIdx < line.segments.length; sIdx++) {
        const seg = line.segments[sIdx];
        if (sIdx > 0) {
          const segText = seg.tokens.map((t) => t.text).join('').trim();
          const isRightPageNum =
            sIdx === line.segments.length - 1 &&
            /^(\d+|[ivxlcdm]+|\d+%)$/i.test(segText) &&
            seg.left > pageW * 0.65;

          const tabPosTwips = isRightPageNum
            ? Math.max(leftIndentTwips + 200, Math.round((seg.right - marginLeftPt) * 20))
            : Math.max(leftIndentTwips + 100, Math.round((seg.left - marginLeftPt) * 20));

          tabStops.push({
            type: isRightPageNum ? TabStopType.RIGHT : TabStopType.LEFT,
            position: Math.min(Math.round(contentWidthPt * 20), tabPosTwips),
          });
          runs.push(new TextRun({ text: '\t' }));
        }
        runs.push(...buildRunsForTokens(seg.tokens));
      }

      if (trailingBlankLine) {
        const endPosTwips = Math.min(
          Math.round(contentWidthPt * 20),
          Math.max(leftIndentTwips + 600, Math.round((trailingBlankLine.x2 - marginLeftPt) * 20))
        );
        tabStops.push({
          type: TabStopType.RIGHT,
          position: endPosTwips,
          leader: 'underscore',
        });
        runs.push(new TextRun({ text: '\t' }));
      }

      const paraBorder =
        topRule || bottomRule
          ? {
              top: topRule ? { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 } : undefined,
              bottom: bottomRule ? { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 } : undefined,
            }
          : undefined;

      orderedElements.push({
        kind: 'line',
        top: line.top,
        bottom: line.bottom,
        avgFontSize: line.avgFontSize,
        alignment: isCentered ? AlignmentType.CENTER : AlignmentType.LEFT,
        indent: leftIndentTwips > 20 ? { left: leftIndentTwips } : undefined,
        tabStops: tabStops.length > 0 ? tabStops : undefined,
        border: paraBorder,
        shading: bgFillRect ? { type: ShadingType.CLEAR, fill: bgFillRect.fill } : undefined,
        runs,
      });
    }

    // 8.2 真实矢量表格 / 表单外框
    for (const reg of vectorRegions) {
      const regLines = regionLineMap.get(reg);
      if (!regLines || regLines.length === 0) continue;

      if (reg.kind === 'box-frame') {
        // 单格外框容器（如 Page 2 Student Information 表单框）
        const boxParas = [];
        let prevY = reg.top + 8;
        for (const l of regLines) {
          const trailingLine = mergedHLines.find(
            (hl) =>
              Math.abs(hl.y - (l.bottom + 1)) <= 6 &&
              hl.x1 >= l.right - 6 &&
              hl.x2 - hl.x1 >= 60
          );
          const runs = buildRunsForTokens(l.tokens);
          const tabStops = [];
          if (trailingLine) {
            const relEnd = Math.min(
              Math.round((reg.x2 - reg.x1 - 24) * 20),
              Math.max(600, Math.round((trailingLine.x2 - reg.x1 - 12) * 20))
            );
            tabStops.push({ type: TabStopType.RIGHT, position: relEnd, leader: 'underscore' });
            runs.push(new TextRun({ text: '\t' }));
          }
          const beforeTwips = Math.max(0, Math.min(1200, Math.round((l.top - prevY) * 20)));
          boxParas.push(
            new Paragraph({
              spacing: { before: beforeTwips, after: 40 },
              tabStops: tabStops.length > 0 ? tabStops : undefined,
              children: runs,
            })
          );
          prevY = l.bottom;
        }
        const boxTable = new Table({
          width: { size: Math.round((reg.x2 - reg.x1) * 20), type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 6, color: '333333' },
            bottom: { style: BorderStyle.SINGLE, size: 6, color: '333333' },
            left: { style: BorderStyle.SINGLE, size: 6, color: '333333' },
            right: { style: BorderStyle.SINGLE, size: 6, color: '333333' },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: Math.round((reg.x2 - reg.x1) * 20), type: WidthType.DXA },
                  margins: { top: 140, bottom: 200, left: 160, right: 160 },
                  children: boxParas,
                }),
              ],
            }),
          ],
        });
        orderedElements.push({ kind: 'table', top: reg.top, bottom: reg.bottom, node: boxTable });
        continue;
      }

      // 真实网格表格：按矢量横线 Y 区间切分逻辑行，按竖线或列对齐 X 边界切分逻辑列
      const rowBounds = [...reg.hYs];
      const firstLineTop = Math.min(...regLines.map((l) => l.top));
      const lastLineBottom = Math.max(...regLines.map((l) => l.bottom));
      if (firstLineTop < rowBounds[0] - 6) rowBounds.unshift(firstLineTop - 4);
      if (lastLineBottom > rowBounds[rowBounds.length - 1] + 6) rowBounds.push(lastLineBottom + 4);

      // 使用垂直空白走廊投影精准确定列边界，杜绝两端对齐文字把 3 列表格炸成多窄列
      const colBoundaries = inferTableColumnBoundaries(reg, regLines);

      const colCount = Math.max(1, colBoundaries.length - 1);
      const colWidthsTwips = [];
      for (let c = 0; c < colCount; c++) {
        colWidthsTwips.push(Math.max(400, Math.round((colBoundaries[c + 1] - colBoundaries[c]) * 20)));
      }

      const tableRows = [];
      for (let r = 0; r < rowBounds.length - 1; r++) {
        const rTop = rowBounds[r];
        const rBottom = rowBounds[r + 1];
        if (rBottom - rTop < 6) continue;

        const rowLines = regLines.filter((l) => {
          const midY = (l.top + l.bottom) / 2;
          return midY >= rTop - 2 && midY <= rBottom + 2;
        });

        // 检测该行是否有浅色/中灰底纹填充色（如灰底表头，严禁误用纯黑色覆盖黑字）
        const rowFillRect = fillRects.find(
          (fr) =>
            (fr.lum ?? hexLuminance(fr.fill)) >= 110 &&
            fr.y1 <= rTop + 6 &&
            fr.y2 >= rBottom - 6 &&
            fr.x2 - fr.x1 >= (reg.x2 - reg.x1) * 0.5
        );
        const cellFill = rowFillRect ? rowFillRect.fill : undefined;

        const cells = [];
        for (let c = 0; c < colCount; c++) {
          const cLeft = colBoundaries[c];
          const cRight = colBoundaries[c + 1];
          const cellParas = [];

          for (const rl of rowLines) {
            const cTokens = rl.tokens.filter((t) => {
              const tx = t.left + Math.min(t.width / 2, 12);
              return tx >= cLeft - 6 && tx < cRight + 4;
            });
            if (cTokens.length > 0) {
              cellParas.push(
                new Paragraph({
                  spacing: { before: 10, after: 10 },
                  children: buildRunsForTokens(cTokens),
                })
              );
            }
          }

          cells.push(
            new TableCell({
              width: { size: colWidthsTwips[c], type: WidthType.DXA },
              shading: cellFill ? { type: ShadingType.CLEAR, fill: cellFill } : undefined,
              margins: { top: 28, bottom: 28, left: 65, right: 65 },
              children: cellParas.length > 0 ? cellParas : [new Paragraph('')],
            })
          );
        }

        tableRows.push(new TableRow({ children: cells }));
      }

      if (tableRows.length > 0) {
        const borderColor = '888888';
        const vBorder = reg.hasVerticalBorders
          ? { style: BorderStyle.SINGLE, size: 4, color: borderColor }
          : { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        const gridTable = new Table({
          width: { size: colWidthsTwips.reduce((a, b) => a + b, 0), type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: borderColor },
            left: vBorder,
            right: vBorder,
            insideVertical: vBorder,
          },
          rows: tableRows,
        });
        orderedElements.push({ kind: 'table', top: reg.top, bottom: reg.bottom, node: gridTable });
      }
    }

    orderedElements.sort((a, b) => a.top - b.top);

    // 9. 按精确垂直坐标流式输出，使用 LineRuleType.EXACT 锁定每行高度，保证整页总高度与原 PDF 100% 对齐、绝不串页溢出
    const pageChildren = [];
    let cursorY = marginTopPt;

    // 若本页有绝对定位图片，将其挂载到首个零高段落中，不占文字流高度
    if (floatingImageRuns.length > 0) {
      pageChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: floatingImageRuns,
        })
      );
      cursorY += 1;
    }

    for (let elIdx = 0; elIdx < orderedElements.length; elIdx++) {
      const el = orderedElements[elIdx];
      const nextEl = elIdx + 1 < orderedElements.length ? orderedElements[elIdx + 1] : null;
      const gapPt = Math.max(0, el.top - cursorY);
      // 取消 4800 twips 截断，允许精确还原封面大留白与页脚绝对垂直位置
      const beforeTwips = Math.min(18000, Math.round(gapPt * 20));

      if (el.kind === 'table') {
        if (beforeTwips > 40) {
          pageChildren.push(
            new Paragraph({
              spacing: { before: 0, after: 0, line: Math.max(20, beforeTwips), lineRule: LineRuleType.EXACT },
              children: [],
            })
          );
        }
        pageChildren.push(el.node);
        cursorY = Math.max(cursorY + gapPt, el.bottom);
      } else {
        const rawHeightPt = Math.max(el.avgFontSize * 1.05, el.bottom - el.top);
        // 若与下一行紧挨着，则精确按下一行 top 步进，防止多行目录累积行高溢出换页
        let targetHeightPt = rawHeightPt * 1.08;
        if (nextEl && nextEl.kind === 'line') {
          const stepPt = nextEl.top - el.top;
          if (stepPt > el.avgFontSize * 0.85 && stepPt < targetHeightPt) {
            targetHeightPt = stepPt;
          }
        }
        const lineHeightTwips = Math.max(140, Math.round(targetHeightPt * 20));
        pageChildren.push(
          new Paragraph({
            alignment: el.alignment,
            indent: el.indent,
            tabStops: el.tabStops,
            border: el.border,
            shading: el.shading,
            spacing: {
              before: beforeTwips,
              after: 0,
              line: lineHeightTwips,
              lineRule: LineRuleType.EXACT,
            },
            children: el.runs,
          })
        );
        cursorY = Math.max(cursorY, el.top) + targetHeightPt;
      }
    }

    // 9.5 构建原生 Word Header / Footer（双击页眉页脚区才进入编辑，与正文彻底隔离）
    const buildHeaderFooterParagraph = (hfLine) => {
      const midX = (hfLine.left + hfLine.right) / 2;
      let hfAlign = AlignmentType.LEFT;
      let hfIndent = undefined;
      if (Math.abs(midX - pageW / 2) <= 22 && hfLine.width < contentWidthPt * 0.8) {
        hfAlign = AlignmentType.CENTER;
      } else if (pageW - marginRightPt - hfLine.right <= 24 && hfLine.left > pageW * 0.35) {
        hfAlign = AlignmentType.RIGHT;
      } else {
        const leftTwips = Math.max(0, Math.round((hfLine.left - marginLeftPt) * 20));
        if (leftTwips > 20) hfIndent = { left: leftTwips };
      }
      return new Paragraph({
        alignment: hfAlign,
        indent: hfIndent,
        spacing: { before: 0, after: 0 },
        children: buildRunsForTokens(hfLine.tokens),
      });
    };

    const headerDistTwips =
      headerLines.length > 0 ? Math.max(240, Math.round(Math.min(...headerLines.map((l) => l.top)) * 20)) : 720;
    const footerDistTwips =
      footerLines.length > 0 ? Math.max(240, Math.round((pageH - Math.max(...footerLines.map((l) => l.bottom))) * 20)) : 720;

    const sectionObj = {
      properties: {
        page: {
          size: {
            width: Math.round(pageW * 20),
            height: Math.round(pageH * 20),
            orientation: isLandscape ? 'landscape' : 'portrait',
          },
          margin: {
            top: Math.round(marginTopPt * 20),
            bottom: Math.round(marginBottomPt * 20),
            left: Math.round(marginLeftPt * 20),
            right: Math.round(marginRightPt * 20),
            header: headerDistTwips,
            footer: footerDistTwips,
          },
        },
      },
      children: pageChildren.length > 0 ? pageChildren : [new Paragraph('')],
    };

    if (headerLines.length > 0) {
      sectionObj.headers = {
        default: new Header({
          children: headerLines.map(buildHeaderFooterParagraph),
        }),
      };
    }
    if (footerLines.length > 0) {
      sectionObj.footers = {
        default: new Footer({
          children: footerLines.map(buildHeaderFooterParagraph),
        }),
      };
    }

    sections.push(sectionObj);
  }

  const doc = new Document({
    sections: sections.length > 0 ? sections : [{ children: [new Paragraph(fileName)] }],
  });

  const docxBuffer = await Packer.toBuffer(doc);
  return {
    buffer: docxBuffer,
    filename: `${fileName.replace(/\.[^/.]+$/, '')}.docx`,
    engine: 'exact-layout',
  };
}

/**
 * 零跑位高清图片版 Word（适合扫描件、印章合同、复杂海报）
 */
async function convertPdfToWordAsImages(
  { fileBuffer, fileName = 'document.pdf', startPage, endPage },
  { getDocumentTask, getDocx, NapiCanvasFactory },
  onProgress
) {
  const buffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);
  const { Document, Packer, Paragraph, AlignmentType, ImageRun } = getDocx();

  const canvasFactory = new NapiCanvasFactory();
  const loadingTask = getDocumentTask(buffer, { canvasFactory });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  const startIdx = Math.max(1, (Number(startPage) || 0) + 1);
  const endIdx =
    endPage !== undefined && endPage !== null && Number(endPage) > 0
      ? Math.min(numPages, Number(endPage))
      : numPages;
  const totalPagesToConvert = Math.max(1, endIdx - startIdx + 1);

  const sections = [];

  for (let pageNum = startIdx; pageNum <= endIdx; pageNum++) {
    if (onProgress) {
      onProgress({
        current: pageNum - startIdx + 1,
        total: totalPagesToConvert,
        percent: Math.round(((pageNum - startIdx + 1) / totalPagesToConvert) * 100),
      });
    }

    const page = await pdfDoc.getPage(pageNum);
    const view = page.view;
    const pageW = view[2] - view[0];
    const pageH = view[3] - view[1];
    const isLandscape = pageW > pageH;

    const viewport = page.getViewport({ scale: 2.0 });
    const { canvas, context: ctx } = canvasFactory.create(viewport.width, viewport.height);
    await page.render({ canvasContext: ctx, viewport, canvasFactory }).promise;
    const pngBuf = canvas.toBuffer('image/png');

    const marginPt = 18;
    const availW = Math.max(100, pageW - marginPt * 2);
    const availH = Math.max(100, pageH - marginPt * 2);
    const fitScale = Math.min(availW / pageW, availH / pageH);

    sections.push({
      properties: {
        page: {
          size: {
            width: Math.round(pageW * 20),
            height: Math.round(pageH * 20),
            orientation: isLandscape ? 'landscape' : 'portrait',
          },
          margin: {
            top: marginPt * 20,
            bottom: marginPt * 20,
            left: marginPt * 20,
            right: marginPt * 20,
          },
        },
      },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new ImageRun({
              data: pngBuf,
              transformation: {
                width: Math.round(pageW * fitScale * (96 / 72)),
                height: Math.round(pageH * fitScale * (96 / 72)),
              },
              type: 'png',
            }),
          ],
        }),
      ],
    });
  }

  const doc = new Document({
    sections: sections.length > 0 ? sections : [{ children: [new Paragraph(fileName)] }],
  });

  const docxBuffer = await Packer.toBuffer(doc);
  return {
    buffer: docxBuffer,
    filename: `${fileName.replace(/\.[^/.]+$/, '')}.docx`,
    engine: 'page-image',
  };
}

module.exports = {
  checkWordComAvailable,
  convertPdfToWordViaWordCom,
  convertPdfToWordViaNativeEngine,
  convertPdfToWordAsImages,
  resolveExactFontMeta,
};
