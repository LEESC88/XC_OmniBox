/**
 * XC_OmniBox - 文件智能整理与排重服务调度层
 * 严格遵循前后端职责隔离守则 (Rule 6)：
 * 排重三级哈希计算与 ZIP 归档由后端 Node.js (Crypto / Archiver) 强力驱动
 */

export interface FileItemMeta {
  path: string;       // 物理路径 (Electron) 或 文件名 (浏览器)
  name: string;
  size: number;
  mtime: number;
  ext: string;
  fileObj?: File;     // 浏览器拖拽模式下的 File 句柄
  relPath?: string;
}

export type OrganizeRuleType = "by-type" | "by-date" | "clean-empty";

export interface OrganizePlanItem {
  id: string;
  sourcePath: string;
  fileName: string;
  size: number;
  category: string;
  targetSubDir: string;
  targetRelativePath: string;
  targetFullPath?: string;
  fileObj?: File;
}

export interface DuplicateFileItem {
  path: string;
  name: string;
  size: number;
  mtime: number;
  isSuggestedDelete: boolean;
  fileObj?: File;
}

export interface DuplicateGroup {
  id: string;
  hash: string;
  size: number;
  files: DuplicateFileItem[];
}

export interface OrganizePlanOptions {
  onlyTopLevel?: boolean;
}

async function invokeNative<T = any>(channel: string, payload: any): Promise<T> {
  if (typeof window !== "undefined" && (window as any).electronAPI?.invoke) {
    try {
      const res = await (window as any).electronAPI.invoke(channel, payload);
      if (res && res.error) {
        throw new Error(res.error);
      }
      return res as T;
    } catch (err: any) {
      console.error(`[IPC Error] Channel ${channel} failed:`, err);
      throw err;
    }
  }
  throw new Error("桌面端原生服务未就绪 (仅支持在桌面客户端中运行)");
}

/**
 * 依据规则生成智能归档计划 (后端生成，保留文件选择器句柄)
 */
export async function generateOrganizePlan(
  files: FileItemMeta[],
  rule: OrganizeRuleType,
  baseFolderPath?: string,
  options?: OrganizePlanOptions
): Promise<OrganizePlanItem[]> {
  const sources = new Map(files.map(file => [file.path, file.fileObj]));
  const plan = await invokeNative<OrganizePlanItem[]>("files:generate-organize-plan", {
    files: files.map(({ fileObj, ...meta }) => ({ ...meta, fromPicker: Boolean(fileObj) })),
    rule, baseFolderPath, options,
  });
  return plan.map(item => ({ ...item, fileObj: sources.get(item.sourcePath) }));
}

function isAbsoluteLocalPath(p?: string): boolean {
  return Boolean(p && (/^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("/")));
}

/**
 * 三级阶梯极速查重引擎 (调用后端 Node.js 极速文件流哈希)
 */
export async function findDuplicatesFast(
  files: FileItemMeta[],
  onProgress?: (progress: { stage: string; current: number; total: number }) => void
): Promise<DuplicateGroup[]> {
  onProgress?.({ stage: "极速哈希比对分析中...", current: 0, total: files.length });

  // 将带有物理路径或 fileObj 的条目精简整理后送达后端 Node.js
  const payloadFiles = await Promise.all(
    files.map(async (f) => ({
      path: f.path,
      name: f.name,
      size: f.size,
      mtime: f.mtime,
      buffer: f.fileObj && !isAbsoluteLocalPath(f.path) ? await f.fileObj.arrayBuffer() : undefined,
    }))
  );

  const groups = await invokeNative<DuplicateGroup[]>("files:find-duplicates", {
    files: payloadFiles,
  });

  onProgress?.({ stage: "分析完成", current: files.length, total: files.length });
  return groups || [];
}

/**
 * 打包归档为 ZIP 压缩包 (后端 Node.js Archiver 流式压缩，零前端内存泄露)
 */
export async function exportOrganizedZip(
  plan: OrganizePlanItem[],
  onProgress?: (percent: number) => void
): Promise<Blob> {
  onProgress?.(20);

  const payloadPlan = await Promise.all(
    plan.map(async (item) => ({
      sourcePath: item.sourcePath,
      targetRelativePath: item.targetRelativePath,
      buffer: item.fileObj && !isAbsoluteLocalPath(item.sourcePath) ? await item.fileObj.arrayBuffer() : undefined,
    }))
  );

  onProgress?.(50);

  const res = await invokeNative<{ buffer: ArrayBuffer; filename: string }>(
    "files:export-organized-zip",
    { plan: payloadPlan }
  );

  onProgress?.(100);
  return new Blob([res.buffer as any], { type: "application/zip" });
}
