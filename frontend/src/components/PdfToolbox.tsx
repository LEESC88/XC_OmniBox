"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Edit3,
  FileText,
  FileCode2,
  Combine,
  Scissors,
  Layers,
  Stamp,
  Minimize2,
  Lock,
  ShieldCheck,
  Type,
  AlignLeft,
  Table as TableIcon,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sliders,
  Zap,
  Image as ImageIcon,
  FileCheck,
  Download,
  RotateCcw,
  X,
  Eye,
  EyeOff,
  Unlock,
  FileSearch,
  Archive,
  Plus,
  Sparkles,
} from "lucide-react";

import Dropzone from "@/components/Dropzone";
import ScrollableTabNav from "@/components/ScrollableTabNav";
import PdfMergeStudio from "@/components/pdf/PdfMergeStudio";
import PdfSplitStudio from "@/components/pdf/PdfSplitStudio";
import PdfWatermarkStudio from "@/components/pdf/PdfWatermarkStudio";
import PdfCompressStudio from "@/components/pdf/PdfCompressStudio";
import ImagesToPdfStudio from "@/components/pdf/ImagesToPdfStudio";
import PdfOrganizeStudio from "@/components/pdf/PdfOrganizeStudio";
import PdfInplaceTextStudio from "@/components/document/PdfInplaceTextStudio";
import AiToolbox from "@/components/AiToolbox";

import { useI18n } from "@/lib/i18n";
import { createZipBundle, formatBytes } from "@/lib/imageProcessor";
import { exportBatchFiles } from "@/lib/batchQueueManager";
import {
  convertPdfToWord,
  type PdfToWordMode,
  convertWordToPdf,
  mergePdfs,
  splitPdf,
  addWatermark,
  protectPdf,
  unlockPdf,
  compressPdf,
  convertImagesToPdf,
  organizePdfPages,
  renderPdfPages,
  downloadBlob,
} from "@/lib/api";

export type PdfTabType =
  | "pdf-to-word"
  | "word-to-pdf"
  | "images-to-pdf"
  | "pdf-merge"
  | "pdf-split"
  | "pdf-organize"
  | "pdf-watermark"
  | "pdf-compress"
  | "pdf-protect"
  | "pdf-inplace-edit"
  | "ai-searchable-pdf";

export interface PdfToolboxProps {
  health?: import("@/lib/api").HealthStatus | null;
  currentTab?: PdfTabType;
  onTabChange?: (tab: PdfTabType) => void;
  incomingFiles?: File[];
  onIncomingFilesHandled?: () => void;
}

export default function PdfToolbox({
  health,
  currentTab,
  onTabChange,
  incomingFiles,
  onIncomingFilesHandled,
}: PdfToolboxProps) {
  const { lang, t } = useI18n();

  // Active sub-tab state
  const [activeTab, setActiveTab] = useState<PdfTabType>(
    currentTab || "pdf-to-word",
  );

  // File queue & execution status states
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [executionResult, setExecutionResult] = useState<{
    blob: Blob;
    filename: string;
    size: number;
    originalSize?: number;
    batchFiles?: Array<{ blob: Blob; filename: string; size: number }>;
  } | null>(null);

  // Parameter states
  const [startPage, setStartPage] = useState<number>(0);
  const [endPage, setEndPage] = useState<number | null>(null);
  const [conversionPhase, setConversionPhase] = useState<string>("");
  const [pageRanges, setPageRanges] = useState<string>("");
  const [watermarkText, setWatermarkText] = useState<string>(() =>
    lang === "en" ? "CONFIDENTIAL" : "内部机密 严禁外传",
  );
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.3);
  const [watermarkAngle, setWatermarkAngle] = useState<number>(45);
  const [protectMode, setProtectMode] = useState<"encrypt" | "unlock">("encrypt");
  const [cleanMetadata, setCleanMetadata] = useState<boolean>(true);
  const [protectPassword, setProtectPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);
  const [conversionQuality, setConversionQuality] = useState<
    "light" | "standard" | "high"
  >("high");
  const [pdfToWordMode, setPdfToWordMode] = useState<PdfToWordMode>("auto");

  // PDF to Word thumbnail preview state
  const [pdfToWordThumb, setPdfToWordThumb] = useState<{
    url?: string;
    numPages?: number;
    loading: boolean;
  } | null>(null);
  const addMorePdfRef = useRef<HTMLInputElement>(null);
  const replacePdfRef = useRef<HTMLInputElement>(null);

  // Whenever the selected file list changes (replaced, cleared, or modified), automatically clear stale conversion results
  useEffect(() => {
    setExecutionResult(null);
    setSuccessMsg(null);
    setError(null);
  }, [files]);

  // Synchronize language changes for default watermark text
  useEffect(() => {
    if (lang === "en" && watermarkText === "内部机密 严禁外传") {
      setWatermarkText("CONFIDENTIAL");
    } else if (lang === "zh" && watermarkText === "CONFIDENTIAL") {
      setWatermarkText("内部机密 严禁外传");
    }
  }, [lang]);

  // Synchronize external tab switches
  useEffect(() => {
    if (currentTab && currentTab !== activeTab) {
      setActiveTab(currentTab);
      setFiles([]);
      setError(null);
      setSuccessMsg(null);
      setExecutionResult(null);
    }
  }, [currentTab]);

  // Handle incoming files from clipboard / cross-tool bus
  useEffect(() => {
    if (incomingFiles && incomingFiles.length > 0) {
      const effectiveTab = currentTab || activeTab;
      const isSwitchingTab = Boolean(currentTab && currentTab !== activeTab);
      if (isSwitchingTab) {
        setActiveTab(currentTab!);
      }
      if (
        effectiveTab === "images-to-pdf" ||
        effectiveTab === "pdf-merge" ||
        effectiveTab === "pdf-to-word" ||
        effectiveTab === "word-to-pdf"
      ) {
        setFiles((prev) => (isSwitchingTab ? incomingFiles : [...prev, ...incomingFiles]));
      } else {
        setFiles([incomingFiles[0]]);
      }
      setError(null);
      setSuccessMsg(null);
      setExecutionResult(null);
      onIncomingFilesHandled?.();
    }
  }, [incomingFiles]);

  // Fetch thumbnail preview for PDF to Word (only in single-file mode)
  useEffect(() => {
    if (activeTab === "pdf-to-word" && files.length === 1) {
      setPdfToWordThumb({ loading: true });
      renderPdfPages(files[0], 70, 1, false)
        .then((res) => {
          setPdfToWordThumb({
            url: res.pages[0]?.image,
            numPages: res.numPages,
            loading: false,
          });
          setEndPage(res.numPages);
        })
        .catch(() => {
          setPdfToWordThumb({ loading: false });
        });
    } else {
      setPdfToWordThumb(null);
      setStartPage(0);
      setEndPage(null);
    }
  }, [activeTab, files]);

  // Internal tab switch handler
  const handleTabSelect = (tabId: PdfTabType) => {
    setActiveTab(tabId);
    setFiles([]);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);
    setProtectPassword("");
    setConfirmPassword("");
    setStartPage(0);
    setEndPage(null);
    onTabChange?.(tabId);
  };

  // Action button label resolution
  const getActionBtnText = () => {
    switch (activeTab) {
      case "pdf-to-word":
        if (files.length > 1) {
          return lang === "en"
            ? `Convert All ${files.length} PDFs to Word (.docx)`
            : `开始批量转换 ${files.length} 份 PDF 为 Word`;
        }
        return t.common.actionPdfToWord;
      case "word-to-pdf":
        if (files.length > 1) {
          return lang === "en"
            ? `Convert All ${files.length} Word Docs to PDF`
            : `开始批量转换 ${files.length} 份 Word 为 PDF`;
        }
        return t.common.actionWordToPdf;
      case "pdf-merge":
        return t.common.actionPdfMerge.replace("{n}", String(files.length));
      case "pdf-split":
        return t.common.actionPdfSplit;
      case "pdf-watermark":
        return t.common.actionPdfWatermark;
      case "pdf-protect":
        return t.common.actionPdfProtect;
      default:
        return t.common.startConvert;
    }
  };

  // Multi-phase progress feedback for lengthy conversions (PDF to Word)
  useEffect(() => {
    let timer1: NodeJS.Timeout;
    let timer2: NodeJS.Timeout;
    let timer3: NodeJS.Timeout;

    if (loading && activeTab === "pdf-to-word" && files.length <= 1) {
      setConversionPhase(
        lang === "en"
          ? "Step 1/3: Parsing PDF layout & visual typography..."
          : "第一阶段：解析 PDF 视觉流与版式拓扑...",
      );
      timer1 = setTimeout(() => {
        setConversionPhase(
          lang === "en"
            ? "Step 2/3: Reconstructing Word table grids & styles..."
            : "第二阶段：智能重构 Word 表格网格与样式...",
        );
      }, 3500);
      timer2 = setTimeout(() => {
        setConversionPhase(
          lang === "en"
            ? "Step 3/3: Assembling native Word XML document..."
            : "第三阶段：组装标准 Word 复合文档与排版...",
        );
      }, 7000);
      timer3 = setTimeout(() => {
        setConversionPhase(
          lang === "en"
            ? "Finalizing: Saving document..."
            : "即将完成：正在写入目标文件...",
        );
      }, 11000);
    } else {
      setConversionPhase("");
    }

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, [loading, activeTab, lang]);

  // Standard execution handler for PDF to Word, Word to PDF, Merge, Split, Watermark, Protect
  const handleExecute = async () => {
    if (files.length === 0) {
      setError(t.common.pleaseUpload);
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      let resultBlob: Blob;
      let resultFilename: string;
      let usedEngine: string | undefined;

      const formatEngineBadge = (eng?: string) => {
        if (eng === "mixed-layout") {
          return lang === "en" ? "Editable and image pages" : "混合版面，部分页面为图片";
        }
        if (eng === "exact-layout") {
          return lang === "en" ? "Exact-Layout Fidelity Engine" : "高精度精确版面引擎";
        }
        if (eng === "word-com") {
          return lang === "en" ? "Word Native Reflow Engine" : "Word 原生流式引擎";
        }
        if (eng === "native-layout") {
          return lang === "en" ? "Offline Layout Engine" : "离线重构引擎";
        }
        if (eng === "page-image") {
          return lang === "en" ? "Pixel-Exact Image Mode" : "零跑位高清图片模式";
        }
        return "";
      };

      if (activeTab === "pdf-to-word") {
        if (files.length === 1) {
          if (endPage !== null && endPage < startPage + 1) {
            throw new Error(
              lang === "en"
                ? "Ending page cannot be smaller than starting page"
                : "结束页码不能小于起始页码",
            );
          }
          const res = await convertPdfToWord(
            files[0],
            startPage,
            endPage !== null ? endPage : undefined,
            pdfToWordMode,
          );
          resultBlob = res.blob;
          resultFilename = res.filename;
          usedEngine = res.engine;
        } else {
          const batchResults: Array<{ blob: Blob; filename: string; size: number }> = [];
          const failedFiles: Array<{ name: string; reason: string }> = [];
          let batchEngine: string | undefined;

          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            setConversionPhase(
              lang === "en"
                ? `Converting (${i + 1}/${files.length}): ${f.name}...`
                : `正在转换 (${i + 1}/${files.length}): ${f.name}...`,
            );
            try {
              const res = await convertPdfToWord(f, 0, undefined, pdfToWordMode);
              if (!batchEngine) batchEngine = res.engine;
              else if (res.engine && (res.engine === "mixed-layout" ||
                (batchEngine !== res.engine && [batchEngine, res.engine].includes("page-image")))) {
                batchEngine = "mixed-layout";
              }
              batchResults.push({
                blob: res.blob,
                filename: res.filename,
                size: res.blob.size,
              });
            } catch (err: any) {
              if (err.name === "AbortError") {
                if (!batchResults.length) throw err;
                failedFiles.push({ name: f.name, reason: lang === "en" ? "Batch stopped" : "已取消，后续文件未执行" });
                break;
              }
              failedFiles.push({ name: f.name, reason: err.message || "Unknown error" });
            }
          }

          if (batchResults.length === 0) {
            throw new Error(
              lang === "en"
                ? `All ${files.length} files failed to convert: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`
                : `全部 ${files.length} 个文件转换失败: ${failedFiles.map((e) => `${e.name} (${e.reason})`).join("; ")}`,
            );
          }

          setExecutionResult({
            blob: batchResults[0].blob,
            filename: batchResults.length === 1 ? batchResults[0].filename : `XC_PDF_to_Word_${batchResults.length}_docs.zip`,
            size: batchResults.reduce((acc, curr) => acc + curr.size, 0),
            batchFiles: batchResults,
          });

          const engLabel = formatEngineBadge(batchEngine);
          if (failedFiles.length > 0) {
            setError(
              lang === "en"
                ? `Completed ${batchResults.length} files, but ${failedFiles.length} file(s) failed: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`
                : `已成功转换 ${batchResults.length} 份，但有 ${failedFiles.length} 份转换失败: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`,
            );
          } else {
            setSuccessMsg(
              lang === "en"
                ? `Successfully converted all ${batchResults.length} PDF documents to Word${engLabel ? ` (${engLabel})` : ""}!`
                : `批量转换完成！已成功将全部 ${batchResults.length} 份 PDF 转换为 Word 文档${engLabel ? `（${engLabel}）` : ""}`,
            );
          }
          return;
        }
      } else if (activeTab === "word-to-pdf") {
        if (files.length === 1) {
          const res = await convertWordToPdf(files[0], conversionQuality);
          resultBlob = res.blob;
          resultFilename = res.filename;
        } else {
          const batchResults: Array<{ blob: Blob; filename: string; size: number }> = [];
          const failedFiles: Array<{ name: string; reason: string }> = [];

          for (let i = 0; i < files.length; i++) {
            const f = files[i];
            setConversionPhase(
              lang === "en"
                ? `Converting (${i + 1}/${files.length}): ${f.name}...`
                : `正在转换 (${i + 1}/${files.length}): ${f.name}...`,
            );
            try {
              const res = await convertWordToPdf(f, conversionQuality);
              batchResults.push({
                blob: res.blob,
                filename: res.filename,
                size: res.blob.size,
              });
            } catch (err: any) {
              if (err.name === "AbortError") {
                if (!batchResults.length) throw err;
                failedFiles.push({ name: f.name, reason: lang === "en" ? "Batch stopped" : "已取消，后续文件未执行" });
                break;
              }
              failedFiles.push({ name: f.name, reason: err.message || "Unknown error" });
            }
          }

          if (batchResults.length === 0) {
            throw new Error(
              lang === "en"
                ? `All ${files.length} files failed to convert: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`
                : `全部 ${files.length} 个文件转换失败: ${failedFiles.map((e) => `${e.name} (${e.reason})`).join("; ")}`,
            );
          }

          setExecutionResult({
            blob: batchResults[0].blob,
            filename: batchResults.length === 1 ? batchResults[0].filename : `XC_Word_to_PDF_${batchResults.length}_docs.zip`,
            size: batchResults.reduce((acc, curr) => acc + curr.size, 0),
            batchFiles: batchResults,
          });

          if (failedFiles.length > 0) {
            setError(
              lang === "en"
                ? `Completed ${batchResults.length} files, but ${failedFiles.length} file(s) failed: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`
                : `已成功转换 ${batchResults.length} 份，但有 ${failedFiles.length} 份转换失败: ${failedFiles.map((e) => e.name + " (" + e.reason + ")").join(", ")}`,
            );
          } else {
            setSuccessMsg(
              lang === "en"
                ? `Successfully converted all ${batchResults.length} Word documents to PDF!`
                : `批量转换完成！已成功将全部 ${batchResults.length} 份 Word 转换为 PDF 文档`,
            );
          }
          return;
        }
      } else if (activeTab === "pdf-merge") {
        if (files.length < 2) {
          throw new Error(t.common.mergeAtLeastTwo);
        }
        const res = await mergePdfs(files);
        resultBlob = res.blob;
        resultFilename = res.filename;
      } else if (activeTab === "pdf-split") {
        const res = await splitPdf(files[0], pageRanges || undefined);
        resultBlob = res.blob;
        resultFilename = res.filename;
      } else if (activeTab === "pdf-watermark") {
        const res = await addWatermark(
          files[0],
          watermarkText,
          watermarkOpacity,
          watermarkAngle,
        );
        resultBlob = res.blob;
        resultFilename = res.filename;
      } else if (activeTab === "pdf-protect") {
        if (protectMode === "encrypt") {
          if (!protectPassword.trim()) {
            throw new Error(
              lang === "en" ? "Please enter a protection password" : "请先输入保护密码",
            );
          }
          if (protectPassword.length < 4) {
            throw new Error(
              lang === "en"
                ? "Password must be at least 4 characters"
                : "密码长度不能少于 4 位",
            );
          }
          if (protectPassword !== confirmPassword) {
            throw new Error(
              lang === "en"
                ? "Passwords do not match, please verify"
                : "两次输入的密码不一致，请重新检查确认",
            );
          }
          const res = await protectPdf(files[0], protectPassword, cleanMetadata);
          resultBlob = res.blob;
          resultFilename = res.filename;
        } else {
          const res = await unlockPdf(files[0], protectPassword.trim(), cleanMetadata);
          resultBlob = res.blob;
          resultFilename = res.filename;
        }
      } else {
        throw new Error(t.common.errorOccurred);
      }

      setExecutionResult({
        blob: resultBlob,
        filename: resultFilename,
        size: resultBlob.size,
      });

      const singleEngineLabel = formatEngineBadge(usedEngine);
      setSuccessMsg(
        lang === "en"
          ? `Finished! Generated ${resultFilename}${singleEngineLabel ? ` (${singleEngineLabel})` : ""}, click below to download.`
          : `处理完成！已生成 ${resultFilename}${singleEngineLabel ? `（${singleEngineLabel}）` : ""}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated execution handler for PdfSplitStudio
  const handleSplitExecute = async (customRanges?: string) => {
    if (files.length === 0) {
      setError(t.common.uploadSplitPdfFirst);
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await splitPdf(files[0], customRanges || undefined);
      setExecutionResult({
        blob: res.blob,
        filename: res.filename,
        size: res.blob.size,
      });
      setSuccessMsg(
        lang === "en"
          ? `Split completed! Generated ${res.filename}, click below to download.`
          : `拆分提取完成！已生成 ${res.filename}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated execution handler for PdfWatermarkStudio
  const handleWatermarkExecute = async (
    text: string,
    opacity: number,
    angle: number,
    layout: "center" | "tile" = "center",
  ) => {
    if (files.length === 0) {
      setError(t.common.uploadWatermarkPdfFirst);
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await addWatermark(
        files[0],
        text,
        opacity,
        angle,
        layout,
      );
      setExecutionResult({
        blob: res.blob,
        filename: res.filename,
        size: res.blob.size,
      });
      setSuccessMsg(
        lang === "en"
          ? `Watermark applied! Generated ${res.filename}, click below to download.`
          : `水印添加成功！已生成 ${res.filename}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated execution handler for PdfCompressStudio
  const handleCompressExecute = async (level: "low" | "medium" | "high") => {
    if (files.length === 0) {
      setError(
        lang === "en"
          ? "Please upload a PDF file to compress first"
          : "请先上传需要压缩瘦身的 PDF 文件",
      );
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await compressPdf(files[0], level);
      setExecutionResult({
        blob: res.blob,
        filename: res.filename,
        size: res.blob.size,
        originalSize: res.originalSize,
      });
      const ratio = res.originalSize
        ? Math.round((1 - res.blob.size / res.originalSize) * 100)
        : 0;
      setSuccessMsg(
        lang === "en"
          ? `Compressed successfully! Reduced by ${ratio}%, saved as ${res.filename}`
          : `压缩完成！体积瘦身 ${ratio}%，已生成 ${res.filename}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated execution handler for ImagesToPdfStudio
  const handleImagesToPdfExecute = async (pageSize: "fit" | "a4") => {
    if (files.length === 0) {
      setError(
        lang === "en"
          ? "Please select at least one image to combine"
          : "请至少选择一张图片进行合成",
      );
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await convertImagesToPdf(files, pageSize);
      setExecutionResult({
        blob: res.blob,
        filename: res.filename,
        size: res.blob.size,
      });
      setSuccessMsg(
        lang === "en"
          ? `Combined successfully! Generated ${res.filename}, click below to download.`
          : `合成成功！已生成 ${res.filename}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated execution handler for PdfOrganizeStudio
  const handleOrganizeExecute = async (
    pagesConfig: Array<{ page: number; rotation: number }>,
  ) => {
    if (files.length === 0) {
      setError(
        lang === "en"
          ? "Please upload a PDF file to organize first"
          : "请先上传需要编排的 PDF 文件",
      );
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await organizePdfPages(files[0], pagesConfig);
      setExecutionResult({
        blob: res.blob,
        filename: res.filename,
        size: res.blob.size,
      });
      setSuccessMsg(
        lang === "en"
          ? `Organized successfully! Generated ${res.filename}, click below to download.`
          : `编排完成！已生成 ${res.filename}，请点击下方按钮下载保存`,
      );
    } catch (err: any) {
      setError(err.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  };

  // Tab definitions with localized labels
  const pdfTabs = [
    {
      id: "pdf-to-word",
      label: lang === "en" ? "PDF to Word" : "PDF 转 Word",
      icon: FileText,
    },
    {
      id: "word-to-pdf",
      label: lang === "en" ? "Word to PDF" : "Word 转 PDF",
      icon: FileCode2,
    },
    {
      id: "images-to-pdf",
      label: lang === "en" ? "Images to PDF" : "图片转 PDF",
      icon: Combine,
    },
    {
      id: "pdf-merge",
      label: lang === "en" ? "Merge PDF" : "PDF 合并",
      icon: Combine,
    },
    {
      id: "pdf-split",
      label: lang === "en" ? "Split PDF" : "PDF 拆分",
      icon: Scissors,
    },
    {
      id: "pdf-organize",
      label: lang === "en" ? "Organize Pages" : "页面管理",
      icon: Layers,
    },
    {
      id: "pdf-watermark",
      label: lang === "en" ? "PDF Watermark" : "PDF 水印",
      icon: Stamp,
    },
    {
      id: "pdf-compress",
      label: lang === "en" ? "Compress PDF" : "PDF 压缩",
      icon: Minimize2,
    },
    {
      id: "pdf-protect",
      label: lang === "en" ? "Encrypt & Unlock" : "加密与解密",
      icon: Lock,
    },
    {
      id: "pdf-inplace-edit",
      label: lang === "en" ? "Edit PDF Text" : "PDF 文字修改",
      icon: Edit3,
    },
    {
      id: "ai-searchable-pdf",
      label: lang === "en" ? "Searchable PDF" : "可搜索 PDF",
      icon: FileSearch,
    },
  ];

  return (
    <div className="space-y-5">
      {/* 11 PDF Dedicated Sub-tabs Nav */}
      <ScrollableTabNav
        tabs={pdfTabs}
        activeTab={activeTab}
        onTabChange={(id) => handleTabSelect(id as PdfTabType)}
      />

      {activeTab === "pdf-merge" ? (
        /* PDF Multi-File Merge Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <PdfMergeStudio
              files={files}
              onFilesChange={setFiles}
              onExecute={handleExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept=".pdf"
              multiple={true}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              onRemoveFile={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
              title={t.pdfMerge.dropzoneTitle}
              hint={t.pdfMerge.dropzoneHint}
            />
          </div>
        )
      ) : activeTab === "pdf-split" ? (
        /* PDF Visual Page Split Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <PdfSplitStudio
              file={files[0]}
              onSplit={handleSplitExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
              onClearFile={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept=".pdf"
              multiple={false}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={t.pdfSplit.dropzoneTitle}
              hint={t.pdfSplit.dropzoneHint}
            />
          </div>
        )
      ) : activeTab === "pdf-organize" ? (
        /* PDF Page Visual Organizer Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <PdfOrganizeStudio
              file={files[0]}
              onOrganize={handleOrganizeExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
              onClearFile={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept=".pdf"
              multiple={false}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={
                t.pdfOrganize?.dropzoneTitle ||
                (lang === "en"
                  ? "Drop PDF to organize (.pdf), or click to browse"
                  : "拖入待编排调度的 PDF 文档 (.pdf)，或点击选择")
              }
              hint={
                t.pdfOrganize?.dropzoneHint ||
                (lang === "en"
                  ? "Supports standard PDF documents, entirely processed locally"
                  : "支持标准 PDF 文档，全本地处理")
              }
            />
          </div>
        )
      ) : activeTab === "pdf-watermark" ? (
        /* PDF Realtime Dynamic Watermark Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <PdfWatermarkStudio
              file={files[0]}
              onExecute={handleWatermarkExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
              onClearFile={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept=".pdf"
              multiple={false}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={t.pdfWatermark.dropzoneTitle}
              hint={t.pdfWatermark.dropzoneHint}
            />
          </div>
        )
      ) : activeTab === "pdf-compress" ? (
        /* PDF Smart Compression Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <PdfCompressStudio
              file={files[0]}
              onCompress={handleCompressExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
              onClearFile={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept=".pdf"
              multiple={false}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={
                t.pdfCompress?.dropzoneTitle ||
                (lang === "en"
                  ? "Drop PDF document (.pdf) to compress, or click to browse"
                  : "拖入待压缩瘦身的 PDF 文档 (.pdf)，或点击选择")
              }
              hint={
                t.pdfCompress?.dropzoneHint ||
                (lang === "en"
                  ? "Supports standard PDF documents, entirely processed locally"
                  : "支持标准 PDF 文档，完全本地处理无隐私泄露")
              }
            />
          </div>
        )
      ) : activeTab === "images-to-pdf" ? (
        /* Images to PDF Studio */
        files.length > 0 ? (
          <div className="coconut-panel p-6 sm:p-8">
            <ImagesToPdfStudio
              files={files}
              onFilesChange={setFiles}
              onConvert={handleImagesToPdfExecute}
              loading={loading}
              error={error}
              successMsg={successMsg}
              executionResult={executionResult}
              onReset={() => {
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
              onClearFiles={() => {
                setFiles([]);
                setExecutionResult(null);
                setSuccessMsg(null);
                setError(null);
              }}
            />
          </div>
        ) : (
          <div className="coconut-panel p-6 sm:p-8">
            <Dropzone
              accept="image/*"
              multiple={true}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={
                t.imagesToPdf?.dropzoneTitle ||
                (lang === "en"
                  ? "Drop multiple images (Ctrl+Click to select), or click to browse"
                  : "拖入多张图片（按 Ctrl 多选），或点击选择")
              }
              hint={
                t.imagesToPdf?.dropzoneHint ||
                (lang === "en"
                  ? "Supports JPG / PNG / WebP / BMP / TIFF formats"
                  : "支持 JPG / PNG / WebP / BMP / TIFF 格式")
              }
            />
          </div>
        )
      ) : activeTab === "pdf-inplace-edit" ? (
        <PdfInplaceTextStudio
          incomingFile={files[0] || undefined}
          onFileClear={() => setFiles([])}
        />
      ) : activeTab === "ai-searchable-pdf" ? (
        <AiToolbox
          currentTab="ai-searchable-pdf"
          onTabChange={(id) => handleTabSelect(id as PdfTabType)}
          incomingFile={files[0] || null}
          onIncomingFileHandled={() => setFiles([])}
          hideSubTabs={true}
        />
      ) : activeTab === "pdf-protect" ? (
        /* PDF Encrypt, Unlock & Permission Management Dual-Column Studio */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 coconut-panel p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-3 pb-3 border-b border-coconut-200/80 dark:border-darkbg-border">
              <div
                className={`w-10 h-10 rounded-xl shadow-sm flex items-center justify-center text-white flex-shrink-0 ${
                  protectMode === "encrypt"
                    ? "bg-gradient-to-br from-rose-600 to-red-700"
                    : "bg-gradient-to-br from-emerald-600 to-teal-700"
                }`}
              >
                {protectMode === "encrypt" ? (
                  <Lock className="w-5 h-5" />
                ) : (
                  <Unlock className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-coconut-950 dark:text-darkbg-text">
                    {lang === "en"
                      ? "PDF Encrypt & Unlock Studio"
                      : "PDF 加密解密与权限管理"}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      protectMode === "encrypt"
                        ? "bg-rose-500/10 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30"
                        : "bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    }`}
                  >
                    {protectMode === "encrypt"
                      ? lang === "en"
                        ? "AES Encrypt"
                        : "AES 工业级加密"
                      : lang === "en"
                        ? "Unlock & Scrub"
                        : "权限解除/脱敏"}
                  </span>
                </div>
              </div>
            </div>

            {/* Mode switch: encrypt vs unlock */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-coconut-100/80 dark:bg-darkbg-subtle rounded-2xl border border-coconut-200/80 dark:border-darkbg-border">
              <button
                type="button"
                onClick={() => {
                  setProtectMode("encrypt");
                  setError(null);
                  setSuccessMsg(null);
                  setExecutionResult(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  protectMode === "encrypt"
                    ? "bg-white dark:bg-darkbg-card text-rose-700 dark:text-rose-300 shadow-sm border border-rose-500/20"
                    : "text-coconut-600 dark:text-darkbg-muted hover:text-coconut-900"
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{lang === "en" ? "Encrypt & Lock" : "加密上锁保护"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setProtectMode("unlock");
                  setError(null);
                  setSuccessMsg(null);
                  setExecutionResult(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  protectMode === "unlock"
                    ? "bg-white dark:bg-darkbg-card text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-500/20"
                    : "text-coconut-600 dark:text-darkbg-muted hover:text-coconut-900"
                }`}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{lang === "en" ? "Unlock & Strip" : "解密与权限解除"}</span>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-coconut-900 dark:text-darkbg-text mb-1.5">
                  {protectMode === "encrypt"
                    ? t.pdfProtect.label
                    : lang === "en"
                      ? "Document Password (Optional for Owner-Locked PDF)"
                      : "已知打开密码（仅移除打印/复制权限限制可留空）"}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder={
                      protectMode === "encrypt"
                        ? t.pdfProtect.placeholder
                        : lang === "en"
                          ? "Enter password if required to open"
                          : "若文档有打开密码请输入，仅解除编辑/打印锁可留空"
                    }
                    value={protectPassword}
                    onChange={(e) => setProtectPassword(e.target.value)}
                    className="w-full text-sm p-3.5 pr-11 bg-white/80 dark:bg-darkbg-subtle border border-[#CBB09C] dark:border-darkbg-border rounded-2xl outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-coconut-950 dark:text-darkbg-text font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-coconut-500 hover:text-coconut-800 dark:hover:text-darkbg-text transition-colors p-1"
                    title={showPassword ? (lang === "en" ? "Hide Password" : "隐藏密码") : (lang === "en" ? "Show Password" : "显示明文")}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {protectMode === "encrypt" && (
                <div>
                  <label className="block text-xs font-bold text-coconut-900 dark:text-darkbg-text mb-1.5">
                    {lang === "en" ? "Confirm Password" : "确认加密密码"}
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder={
                        lang === "en"
                          ? "Re-enter the same password"
                          : "请再次输入相同的密码核对"
                      }
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className={`w-full text-sm p-3.5 pr-11 bg-white/80 dark:bg-darkbg-subtle border rounded-2xl outline-none focus:ring-2 transition-all font-medium text-coconut-950 dark:text-darkbg-text ${
                        confirmPassword && protectPassword !== confirmPassword
                          ? "border-rose-400 focus:ring-rose-500/20 focus:border-rose-500"
                          : "border-[#CBB09C] dark:border-darkbg-border focus:ring-orange-500/20 focus:border-orange-500"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-coconut-500 hover:text-coconut-800 dark:hover:text-darkbg-text transition-colors p-1"
                      title={showConfirmPassword ? (lang === "en" ? "Hide Password" : "隐藏密码") : (lang === "en" ? "Show Password" : "显示明文")}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {confirmPassword && protectPassword !== confirmPassword && (
                    <p className="text-[11px] font-bold text-rose-500 mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>
                        {lang === "en"
                          ? "Passwords do not match"
                          : "两次输入的密码不一致"}
                      </span>
                    </p>
                  )}
                  {protectPassword && protectPassword.length < 4 && (
                    <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mt-1.5">
                      {lang === "en"
                        ? "Password must be at least 4 characters"
                        : "建议密码长度不少于 4 位字符"}
                    </p>
                  )}
                </div>
              )}

              {/* Privacy metadata scrubbing checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-coconut-100/60 dark:bg-darkbg-subtle border border-coconut-200/70 dark:border-darkbg-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanMetadata}
                  onChange={(e) => setCleanMetadata(e.target.checked)}
                  className="mt-0.5 rounded border-coconut-300 text-orange-600 focus:ring-orange-500"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-coconut-900 dark:text-darkbg-text">
                    {lang === "en"
                      ? "Scrub Hidden Privacy Metadata"
                      : "同步抹除文档隐藏隐私元数据"}
                  </div>
                  <div className="text-[11px] text-coconut-600 dark:text-darkbg-muted leading-relaxed">
                    {lang === "en"
                      ? "Clears Author, Title, Producer, Creator and Subject tags."
                      : "自动清空作者 (Author)、制作软件 (Creator/Producer) 与主题记录。"}
                  </div>
                </div>
              </label>

              {/* Security notice card */}
              <div className="p-3 bg-amber-500/10 dark:bg-amber-950/30 border border-amber-500/30 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    {protectMode === "encrypt"
                      ? lang === "en"
                        ? "Permanent Security Notice"
                        : "不可逆加密提醒"
                      : lang === "en"
                        ? "Authorized Unlock Notice"
                        : "本地无痕解密说明"}
                  </div>
                  <div className="text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-300/80">
                    {protectMode === "encrypt"
                      ? lang === "en"
                        ? "Please write down or record your password carefully. Encrypted PDFs cannot be recovered without it."
                        : "请务必妥善记录设置的密码。文档完成 AES 加密后，无任何找回后门。"
                      : lang === "en"
                        ? "Removes owner print/copy locks or decrypts password-protected PDFs with your known password locally."
                        : "支持一键移除所有者打印/复制权限锁，或凭已知密码将受保护 PDF 转为无密码自由文档。"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 coconut-panel p-5 sm:p-6 space-y-5">
            <div className="text-xs font-bold text-coconut-900 dark:text-darkbg-text">
              {t.pdfProtect.dropzoneHeader}
            </div>

            <Dropzone
              accept=".pdf"
              multiple={false}
              selectedFiles={files}
              onFilesSelected={setFiles}
              onClear={() => setFiles([])}
              title={t.pdfProtect.dropzoneTitle}
              hint={t.pdfProtect.dropzoneHint}
            />

            {error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 bg-palm-50 dark:bg-palm-950/40 border border-palm-200 dark:border-palm-900/60 rounded-2xl flex items-center gap-2 text-palm-700 dark:text-palm-300 text-xs">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-palm-500" />
                <span>{successMsg}</span>
              </div>
            )}

            {executionResult ? (
              <div className="p-5 bg-accent-subtle border border-accent-border rounded-2xl space-y-4 shadow-coconut-sm animate-fade-in backdrop-blur-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 truncate">
                    <div className="w-10 h-10 rounded-xl bg-accent-gradient text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                      <FileCheck className="w-5 h-5 text-white" />
                    </div>
                    <div className="truncate">
                      <h4 className="text-sm font-bold text-coconut-950 dark:text-white truncate">
                        {executionResult.filename}
                      </h4>
                      <p className="text-xs text-orange-800 dark:text-amber-300 font-mono font-medium">
                        {formatBytes(executionResult.size)} ·{" "}
                        {t.pdfProtect.readyText}
                      </p>
                    </div>
                  </div>
                  <span className="hidden sm:inline-block px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/30 flex-shrink-0">
                    {t.pdfProtect.readyBadge}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={() =>
                      downloadBlob(
                        executionResult.blob,
                        executionResult.filename,
                      )
                    }
                    className="flex-1 py-3 px-4 rounded-xl btn-3d-sunset text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-coconut-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t.pdfProtect.downloadNow}</span>
                  </button>

                  <button
                    onClick={() => {
                      setFiles([]);
                      setExecutionResult(null);
                      setSuccessMsg(null);
                      setError(null);
                      setProtectPassword("");
                      setConfirmPassword("");
                    }}
                    className="py-3 px-4 rounded-xl btn-3d-secondary font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {protectMode === "encrypt"
                        ? t.pdfProtect.encryptAnother
                        : lang === "en"
                          ? "Unlock Another"
                          : "继续解锁其他文档"}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={handleExecute}
                disabled={
                  loading ||
                  files.length === 0 ||
                  (protectMode === "encrypt" &&
                    (!protectPassword.trim() ||
                      !confirmPassword.trim() ||
                      protectPassword !== confirmPassword ||
                      protectPassword.length < 4))
                }
                className={`w-full py-3.5 px-6 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  loading ||
                  files.length === 0 ||
                  (protectMode === "encrypt" &&
                    (!protectPassword.trim() ||
                      !confirmPassword.trim() ||
                      protectPassword !== confirmPassword ||
                      protectPassword.length < 4))
                    ? "bg-coconut-100 dark:bg-darkbg-subtle text-coconut-400 dark:text-darkbg-muted cursor-not-allowed border border-coconut-200 dark:border-darkbg-border"
                    : "btn-3d-sunset text-white cursor-pointer"
                }`}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.pdfProtect.processing}</span>
                  </>
                ) : protectMode === "encrypt" ? (
                  <>
                    <Lock className="w-4 h-4 text-amber-200" />
                    <span>{t.pdfProtect.launchBtn}</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4 text-amber-200" />
                    <span>
                      {lang === "en"
                        ? "Unlock & Export Clean PDF"
                        : "立即解除密码与权限限制"}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      ) : (
        /* PDF to Word or Word to PDF Workbench */
        <div className="coconut-panel p-6 sm:p-8 space-y-6">
          {/* First page thumbnail preview card for PDF to Word (Single-file mode) */}
          {activeTab === "pdf-to-word" && files.length === 1 ? (
            <div className="p-4 rounded-2xl bg-coconut-50/80 dark:bg-darkbg-subtle border border-coconut-200 dark:border-darkbg-border flex flex-col sm:flex-row items-center gap-4">
              <div className="w-16 h-22 rounded-xl overflow-hidden border border-coconut-300 dark:border-darkbg-border bg-white dark:bg-darkbg-card flex items-center justify-center flex-shrink-0 shadow-xs">
                {pdfToWordThumb?.url ? (
                  <img
                    src={pdfToWordThumb.url}
                    alt="PDF Preview"
                    className="w-full h-full object-cover"
                  />
                ) : pdfToWordThumb?.loading ? (
                  <Loader2 className="w-5 h-5 text-orange-500 animate-spin" />
                ) : (
                  <FileText className="w-7 h-7 text-coconut-400" />
                )}
              </div>

              <div className="flex-1 min-w-0 text-center sm:text-left">
                <h4 className="text-sm font-bold text-coconut-950 dark:text-white truncate">
                  {files[0].name}
                </h4>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-1 text-xs text-coconut-600 dark:text-darkbg-muted">
                  <span className="font-mono">
                    {formatBytes(files[0].size)}
                  </span>
                  <span>·</span>
                  <span>
                    {pdfToWordThumb?.numPages
                      ? t.common.pdfPageCount.replace(
                          "{n}",
                          String(pdfToWordThumb.numPages),
                        )
                      : t.common.pdfFormat}
                  </span>
                </div>

                {/* Page range selector (Start & End) */}
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs font-semibold text-coconut-800 dark:text-darkbg-text whitespace-nowrap">
                      {lang === "en" ? "From Page:" : "起始页:"}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={endPage || pdfToWordThumb?.numPages || 999}
                      value={startPage + 1}
                      onChange={(e) => {
                        setStartPage(
                          Math.max(
                            0,
                            (parseInt(e.target.value) || 1) - 1,
                          ),
                        );
                        setExecutionResult(null);
                        setSuccessMsg(null);
                        setError(null);
                      }}
                      className="w-14 px-2 py-1 text-xs font-mono font-bold bg-white dark:bg-darkbg-card border border-coconut-300 dark:border-darkbg-border rounded-lg text-center"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="text-xs font-semibold text-coconut-800 dark:text-darkbg-text whitespace-nowrap">
                      {lang === "en" ? "To Page:" : "结束页:"}
                    </label>
                    <input
                      type="number"
                      min={startPage + 1}
                      max={pdfToWordThumb?.numPages || 999}
                      value={endPage !== null ? endPage : (pdfToWordThumb?.numPages || 1)}
                      onChange={(e) => {
                        setEndPage(
                          Math.max(
                            startPage + 1,
                            parseInt(e.target.value) || (startPage + 1),
                          ),
                        );
                        setExecutionResult(null);
                        setSuccessMsg(null);
                        setError(null);
                      }}
                      className="w-14 px-2 py-1 text-xs font-mono font-bold bg-white dark:bg-darkbg-card border border-coconut-300 dark:border-darkbg-border rounded-lg text-center"
                    />
                  </div>

                  <span className="text-[11px] text-coconut-500 font-mono">
                    {lang === "en"
                      ? `(${Math.max(1, (endPage ?? (pdfToWordThumb?.numPages || 1)) - startPage)} pages)`
                      : `(共截取 ${Math.max(1, (endPage ?? (pdfToWordThumb?.numPages || 1)) - startPage)} 页)`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                <input
                  ref={replacePdfRef}
                  type="file"
                  accept=".pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      const newFiles = Array.from(e.target.files);
                      setFiles(newFiles);
                    }
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => replacePdfRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-all flex items-center gap-1 cursor-pointer"
                  title={lang === "en" ? "Select a new PDF file and replace the current one" : "选择新 PDF 并直接替换当前文件"}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === "en" ? "Change File" : "更换文件"}</span>
                </button>
                <input
                  ref={addMorePdfRef}
                  type="file"
                  accept=".pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      const newFiles = Array.from(e.target.files);
                      setFiles((prev) =>
                        executionResult ? newFiles : [...prev, ...newFiles]
                      );
                    }
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => addMorePdfRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-coconut-700 dark:text-darkbg-text bg-coconut-200/60 dark:bg-darkbg-card hover:bg-coconut-200 border border-coconut-300/60 dark:border-darkbg-border transition-all flex items-center gap-1 cursor-pointer"
                  title={lang === "en" ? "Add more files for batch conversion" : "追加更多 PDF 开启批量转换"}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{lang === "en" ? "Add Batch" : "追加批量"}</span>
                </button>
                <button
                  onClick={() => {
                    setFiles([]);
                    setPdfToWordThumb(null);
                    setExecutionResult(null);
                    setSuccessMsg(null);
                    setError(null);
                  }}
                  className="p-2 rounded-xl text-coconut-500 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title={lang === "en" ? "Clear" : "清空"}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <Dropzone
                accept={
                  activeTab === "word-to-pdf" ? ".docx,.doc" : ".pdf"
                }
                multiple={true}
                selectedFiles={files}
                hasCompletedResult={Boolean(executionResult)}
                onFilesSelected={setFiles}
                onClear={() => {
                  setFiles([]);
                  setExecutionResult(null);
                  setSuccessMsg(null);
                  setError(null);
                }}
                onRemoveFile={(idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                title={
                  activeTab === "word-to-pdf"
                    ? (files.length > 0
                        ? (lang === "en" ? `Selected ${files.length} Word Documents` : `已选择 ${files.length} 份 Word 文档`)
                        : (lang === "en" ? "Select Word Documents (.docx, .doc)" : t.common.uploadWordHint))
                    : (files.length > 0
                        ? (lang === "en" ? `Selected ${files.length} PDF Documents (Batch Mode)` : `已选择 ${files.length} 份 PDF 文档 (批量转换)`)
                        : t.common.uploadPdfHint)
                }
                hint={
                  activeTab === "word-to-pdf"
                    ? (lang === "en" ? "Supports single or multiple Word files batch conversion" : "支持单个或多个 Word 文档批量转为高保真 PDF")
                    : (lang === "en" ? "Supports single or multiple PDF files batch conversion" : "支持单个或多个 PDF 文档批量逆向转为 Word")
                }
              />
              {activeTab === "pdf-to-word" && files.length > 1 && (
                <div className="p-3 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/20 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  <span>
                    {lang === "en"
                      ? `Batch Mode: All ${files.length} PDF documents will be converted in full.`
                      : `批量模式已就绪：选中的全部 ${files.length} 份 PDF 文档将依次进行整篇全文转换。`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Quality selector for Word to PDF (选定文件后渐进展开) */}
          {activeTab === "word-to-pdf" && files.length > 0 && (
            <div className="space-y-2 animate-fade-in">
              <label className="text-xs font-bold text-coconut-800 dark:text-darkbg-text">
                {t.quality.label}
                {health && !health.engines.windows_word_com_available && !health.engines.windows_wps_com_available && (
                  <span className="block text-amber-600" role="status">
                    {lang === "en" ? "Word or WPS was not detected. PDF export requires a working desktop installation." : "未检测到 Word 或 WPS。导出完整 PDF 需要可用的桌面版 Word 或 WPS。"}
                  </span>
                )}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    key: "light" as const,
                    label: t.quality.light,
                    icon: "📄",
                    dpi: t.quality.lightDpi,
                    desc: t.quality.lightDesc,
                    size: t.quality.lightSize,
                  },
                  {
                    key: "standard" as const,
                    label: t.quality.standard,
                    icon: "📋",
                    dpi: t.quality.standardDpi,
                    desc: t.quality.standardDesc,
                    size: t.quality.standardSize,
                  },
                  {
                    key: "high" as const,
                    label: t.quality.high,
                    icon: "🖨️",
                    dpi: t.quality.highDpi,
                    desc: t.quality.highDesc,
                    size: t.quality.highSize,
                  },
                ].map((q) => (
                  <button
                    key={q.key}
                    onClick={() => {
                      setConversionQuality(q.key);
                      setExecutionResult(null);
                      setSuccessMsg(null);
                      setError(null);
                    }}
                    className={`relative p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      conversionQuality === q.key
                        ? "border-accent-solid bg-accent-subtle shadow-sm"
                        : "border-coconut-200 dark:border-darkbg-border bg-coconut-50/50 dark:bg-darkbg-subtle hover:border-coconut-300 dark:hover:border-darkbg-border/80"
                    }`}
                  >
                    <div className="text-base leading-none mb-1">
                      {q.icon}
                    </div>
                    <div
                      className={`text-xs font-bold ${conversionQuality === q.key ? "text-accent-solid" : "text-coconut-900 dark:text-darkbg-text"}`}
                    >
                      {q.label}
                    </div>
                    <div className="text-[10px] font-mono text-coconut-500 dark:text-darkbg-muted mt-0.5">
                      {q.dpi}
                    </div>
                    <div className="text-[10px] text-coconut-400 dark:text-darkbg-muted">
                      {q.size}
                    </div>
                    {conversionQuality === q.key && (
                      <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-accent-solid text-white flex items-center justify-center">
                        <svg
                          className="w-2.5 h-2.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={3}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === "pdf-to-word" && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-coconut-700 dark:text-darkbg-text flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                {lang === "en" ? "Conversion Engine Mode" : "转换引擎与保真模式"}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      key: "auto" as const,
                      label: lang === "en" ? "Exact-Layout Fidelity" : "精确版面高保真（推荐）",
                      badge: lang === "en" ? "Exact Fonts & Tabs" : "100% 字体 + 精确坐标",
                      desc:
                        lang === "en"
                          ? "Restores exact PDF fonts, TOC tab stops, white-bg images & real tables"
                          : "100% 还原原字体、目录制表位、矢量表格与白底原位图片，不挤行不发黑",
                    },
                    {
                      key: "word-com" as const,
                      label: lang === "en" ? "Word Native Reflow" : "Word 原生流式引擎",
                      badge: lang === "en" ? "Microsoft Word COM" : "适合长段落再编辑",
                      desc:
                        lang === "en"
                          ? "Uses local Microsoft Word PDF reflow for continuous paragraph editing"
                          : "调用本机 Word 引擎流式重排正文，适合纯文章大段改写",
                    },
                    {
                      key: "image" as const,
                      label: lang === "en" ? "Zero-Shift Image Mode" : "零跑位高清图片版",
                      badge: lang === "en" ? "2x HD Pages" : "100% 像素级一致",
                      desc:
                        lang === "en"
                          ? "Best for stamped contracts, posters & scanned PDFs"
                          : "适合带公章合同、复杂海报与扫描件，版面零偏移",
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setPdfToWordMode(m.key);
                      setExecutionResult(null);
                      setSuccessMsg(null);
                      setError(null);
                    }}
                    className={`relative p-3 rounded-xl border-2 text-left transition-all ${
                      loading ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                    } ${
                      pdfToWordMode === m.key
                        ? "border-accent-solid bg-accent-subtle shadow-sm"
                        : "border-coconut-200 dark:border-darkbg-border bg-coconut-50/50 dark:bg-darkbg-subtle hover:border-coconut-300 dark:hover:border-darkbg-border/80"
                    }`}
                  >
                    <div
                      className={`text-xs font-bold ${
                        pdfToWordMode === m.key
                          ? "text-accent-solid"
                          : "text-coconut-900 dark:text-darkbg-text"
                      }`}
                    >
                      {m.label}
                    </div>
                    <div className="text-[10px] font-mono text-coconut-500 dark:text-darkbg-muted mt-0.5">
                      {m.badge}
                    </div>
                    <div className="text-[11px] text-coconut-500 dark:text-darkbg-muted mt-1 leading-snug">
                      {m.desc}
                    </div>
                    {pdfToWordMode === m.key && (
                      <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-accent-solid text-white flex items-center justify-center">
                        <svg
                          className="w-2.5 h-2.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={3}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500" />
              <span>{error}</span>
              {!loading && !executionResult && files.length > 0 && (
                <button type="button" className="ml-auto shrink-0 underline" onClick={handleExecute}>
                  {lang === "en" ? "Retry" : "重试"}
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-palm-50 dark:bg-palm-950/40 border border-palm-200 dark:border-palm-900/60 rounded-2xl flex items-center gap-2 text-palm-700 dark:text-palm-300 text-xs">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-palm-500" />
              <span>{successMsg}</span>
            </div>
          )}

          {executionResult ? (
            <div className="p-5 bg-accent-subtle border border-accent-border rounded-2xl space-y-4 shadow-coconut-sm animate-fade-in backdrop-blur-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 truncate">
                  <div className="w-10 h-10 rounded-xl bg-accent-gradient text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                    {executionResult.batchFiles && executionResult.batchFiles.length > 1 ? (
                      <Archive className="w-5 h-5 text-white" />
                    ) : (
                      <FileCheck className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div className="truncate">
                    <h4 className="text-sm font-bold text-coconut-950 dark:text-white truncate">
                      {executionResult.filename}
                    </h4>
                    <p className="text-xs text-orange-800 dark:text-amber-300 font-mono font-medium">
                      {formatBytes(executionResult.size)} ·{" "}
                      {executionResult.batchFiles && executionResult.batchFiles.length > 1
                        ? (lang === "en"
                            ? `${executionResult.batchFiles.length} files converted successfully`
                            : `已完成 ${executionResult.batchFiles.length} 份文档转换`)
                        : t.common.readyForDownload}
                    </p>
                  </div>
                </div>
                <span className="hidden sm:inline-block px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/30 flex-shrink-0">
                  {t.common.readyBadge}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  disabled={loading}
                  onClick={async () => {
                    const { batchFiles, blob, filename } = executionResult;
                    if (!batchFiles || batchFiles.length < 2) {
                      downloadBlob(blob, filename);
                      return;
                    }
                    setLoading(true);
                    try {
                      const zip = await createZipBundle(batchFiles, filename);
                      downloadBlob(zip.blob, zip.filename);
                    } catch (err: any) {
                      setError(err.message || t.common.errorOccurred);
                    } finally {
                      setLoading(false);
                    }
                  }}
                  data-download-result="true"
                  className="flex-1 py-3 px-4 rounded-xl btn-3d-sunset text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-coconut-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {executionResult.batchFiles && executionResult.batchFiles.length > 1
                      ? (lang === "en" ? "Download ZIP Archive" : "打包下载 ZIP")
                      : t.common.downloadNow}
                  </span>
                </button>

                {executionResult.batchFiles && executionResult.batchFiles.length > 1 && (
                  <button
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      try {
                        const result = await exportBatchFiles(executionResult.batchFiles!, {
                          zipName: executionResult.filename,
                          lang,
                        });
                        if (result.type === "zip") setError(lang === "en"
                          ? "Folder export failed. Downloaded a ZIP instead. Check for partial files."
                          : "文件夹导出失败，已改为下载 ZIP，请核对是否有部分文件已写入。");
                      } catch (err: any) {
                        setError(err.message || t.common.errorOccurred);
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="py-3 px-4 rounded-xl btn-3d-secondary font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>{lang === "en" ? "Save All to Folder" : "全部导出至文件夹"}</span>
                  </button>
                )}

                <button
                  onClick={() => {
                    setFiles([]);
                    setExecutionResult(null);
                    setSuccessMsg(null);
                    setError(null);
                  }}
                  className="py-3 px-4 rounded-xl btn-3d-secondary font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.common.convertAnother}</span>
                </button>
              </div>

              {/* Converted Files Breakdown for Batch Mode */}
              {executionResult.batchFiles && executionResult.batchFiles.length > 1 && (
                <div className="pt-3 border-t border-accent-border/60 space-y-2.5">
                  <div className="text-xs font-semibold text-coconut-700 dark:text-darkbg-muted flex items-center justify-between">
                    <span>{lang === "en" ? "Converted Documents:" : "已转换完成的文档清单:"}</span>
                    <span className="text-[11px] text-coconut-500 dark:text-darkbg-muted">
                      {lang === "en" ? "Click icon to download single file" : "可单独点击右侧图标下载单份"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {executionResult.batchFiles.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 bg-white/80 dark:bg-darkbg-card rounded-xl border border-coconut-200/60 dark:border-darkbg-border/60 flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-semibold text-coconut-900 dark:text-darkbg-text truncate" title={item.filename}>
                            {item.filename}
                          </p>
                          <p className="text-[10px] font-mono text-coconut-500 dark:text-darkbg-muted">
                            {formatBytes(item.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadBlob(item.blob, item.filename)}
                          className="p-1.5 rounded-lg text-coconut-600 dark:text-darkbg-muted hover:text-amber-600 hover:bg-amber-500/10 transition-colors flex-shrink-0 cursor-pointer"
                          title={lang === "en" ? "Download this file" : "下载此文件"}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={handleExecute}
              data-primary-action="true"
              disabled={loading}
              className={`w-full py-3.5 px-6 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                loading
                  ? "bg-coconut-100 dark:bg-darkbg-subtle text-coconut-400 dark:text-darkbg-muted cursor-not-allowed border border-coconut-200 dark:border-darkbg-border"
                  : "btn-3d-sunset text-white cursor-pointer"
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {conversionPhase || t.common.processing}
                  </span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 text-amber-200" />
                  <span>{getActionBtnText()}</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
