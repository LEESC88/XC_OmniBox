import { invokeNative, onTaskProgress } from "./api";

export interface AiProgressCallback {
  (progress: number, stage: string): void;
}

export interface OcrResult {
  text: string;
  confidence: number;
  linesCount: number;
  wordsCount: number;
  characterCount: number;
}

export const OCR_LANGUAGES = [
  {
    id: "chi_sim+eng",
    label: "中文简体 + 英文 (推荐)",
    labelEn: "Simplified Chinese + English (Recommended)",
    desc: "适用于绝大多数中文文档、书籍、收据和截图",
    descEn: "Suitable for most Chinese documents, books, receipts and screenshots",
  },
  {
    id: "chi_sim",
    label: "纯简体中文",
    labelEn: "Simplified Chinese",
    desc: "专注中文印刷体与手写体识别",
    descEn: "Focused on printed and handwritten Chinese text recognition",
  },
  {
    id: "eng",
    label: "English (纯英文)",
    labelEn: "English",
    desc: "专注英文报告、学术文献、代码段落识别",
    descEn: "Focused on English reports, academic literature, and code snippets",
  },
  {
    id: "chi_tra+eng",
    label: "中文繁體 + English",
    labelEn: "Traditional Chinese + English",
    desc: "港澳台及古籍传统繁体中文提取",
    descEn: "Traditional Chinese extraction for Hong Kong, Taiwan, and classical texts",
  },
  {
    id: "jpn+eng",
    label: "日本語 + English",
    labelEn: "Japanese + English",
    desc: "日文动漫、说明书及日常文本抽取",
    descEn: "Japanese text extraction for manuals and daily documents",
  },
];

async function recognize(file: File, lang: string, pdf: boolean, onProgress?: AiProgressCallback) {
  const requestId = crypto.randomUUID();
  const unsubscribe = onTaskProgress(event => {
    if (event.task === requestId) {
      onProgress?.(event.percent, event.percent >= 90 ? "正在合成可搜索 PDF..." : "正在识别文字...");
    }
  });
  try {
    onProgress?.(5, "正在载入本地 OCR 字库...");
    const result = await invokeNative("ocr:recognize", {
      fileBuffer: await file.arrayBuffer(), fileName: file.name, lang, pdf, requestId,
    });
    onProgress?.(100, "识别完成");
    return result;
  } finally {
    unsubscribe();
  }
}

export function recognizeTextOCR(file: File, lang = "chi_sim+eng", progress?: AiProgressCallback): Promise<OcrResult> {
  return recognize(file, lang, false, progress);
}

export async function generateSearchablePdf(file: File, lang = "chi_sim+eng", progress?: AiProgressCallback) {
  const result = await recognize(file, lang, true, progress);
  return {
    blob: new Blob([result.buffer], { type: "application/pdf" }),
    filename: result.filename as string,
    text: result.text as string,
  };
}
