const fs = require('node:fs/promises');
const path = require('node:path');
const { createWorker } = require('tesseract.js');
const ImageService = require('./imageService');

const languages = new Set(['eng', 'chi_sim', 'chi_sim+eng', 'chi_tra+eng', 'jpn+eng']);
let worker, currentLang, report, idle;

async function release() {
  const previous = worker;
  worker = null;
  await previous?.terminate();
}

async function recognize({ fileBuffer, fileName, lang, pdf, requestId }, progress) {
  if (!languages.has(lang)) throw new Error('不支持的识别语言');
  clearTimeout(idle);
  report = percent => progress?.({ task: requestId, percent, current: percent, total: 100 });
  try {
    if (!worker || currentLang !== lang) {
      await release();
      // Pass filenames instead of cloning entire language models across worker boundaries.
      const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'xc_ocr_'));
      try {
        for (const code of lang.split('+')) {
          const { langPath } = require('@tesseract.js-data/' + code);
          const name = code + '.traineddata.gz';
          await fs.writeFile(path.join(dir, name), await fs.readFile(path.join(langPath, name)));
        }
        worker = await createWorker(lang, 1, {
          langPath: dir, cacheMethod: 'none',
          logger: event => {
            if (event.status === 'recognizing text') report?.(30 + Math.round(55 * event.progress));
          },
        });
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
      currentLang = lang;
    }
    report(25);
    const image = await ImageService.preprocessForOcr({ fileBuffer, maxDimension: 2000 });
    const { data } = await worker.recognize(image.buffer, {}, { blocks: pdf });
    const text = (data.text || '').replace(/\r\n/g, '\n');
    if (!pdf) return {
      text, confidence: Math.round(data.confidence || 0),
      linesCount: text.split('\n').filter(line => line.trim()).length,
      wordsCount: text.trim() ? text.trim().split(/\s+/).length : 0,
      characterCount: text.replace(/\s+/g, '').length,
    };
    report(90);
    const lines = [], words = [];
    for (const block of data.blocks || []) {
      for (const paragraph of block.paragraphs || []) {
        for (const line of paragraph.lines || []) {
          if (line.bbox && line.text) lines.push({ bbox: line.bbox, text: line.text });
          for (const word of line.words || []) {
            if (word.bbox && word.text) words.push({ bbox: word.bbox, text: word.text });
          }
        }
      }
    }
    const result = await require('./documentService').generateSearchablePdf({
      imageBuffer: fileBuffer, fileName, words, lines, fullText: text, scaleRatio: image.scaleRatio,
    });
    return { ...result, text };
  } catch (error) {
    await release();
    throw error;
  } finally {
    report = null;
    idle = setTimeout(() => release().catch(() => {}), 120000);
    idle.unref();
  }
}

module.exports = { recognize };
