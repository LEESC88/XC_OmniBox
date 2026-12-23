import type { Change } from "diff";
import { invokeNative } from "./api";

// ==========================================
// 1. 证件照换底色与 6寸相纸 9 宫格排版
// ==========================================

export interface IdPhotoSpec {
  name: string;
  nameEn?: string;
  width: number;
  height: number;
  mmWidth: number;
  mmHeight: number;
  suggestKb?: string;
}

export const ID_SPECS: Record<string, IdPhotoSpec> = {
  ONE_INCH: { name: "标准 1 寸 (简历/驾照/学生证)", nameEn: "Standard 1-Inch", width: 295, height: 413, mmWidth: 25, mmHeight: 35 },
  TWO_INCH: { name: "标准 2 寸 (毕业证/资格证书)", nameEn: "Standard 2-Inch", width: 413, height: 579, mmWidth: 35, mmHeight: 49 },
  SMALL_TWO: { name: "小 2 寸 (护照/港澳通行证/签证)", nameEn: "Small 2-Inch (Passport/Visa)", width: 390, height: 567, mmWidth: 33, mmHeight: 48 },
  TEACHER: { name: "教师资格证考试 (295x413, <200KB)", nameEn: "Teacher Qualification", width: 295, height: 413, mmWidth: 25, mmHeight: 35, suggestKb: "200" },
  CIVIL_SERVANT: { name: "国家公务员考试 (国考 30~100KB)", nameEn: "Civil Servant Exam", width: 295, height: 413, mmWidth: 25, mmHeight: 35, suggestKb: "100" },
  CET: { name: "全国英语四六级 (CET 240x320)", nameEn: "CET 4/6 Exam", width: 240, height: 320, mmWidth: 20, mmHeight: 27, suggestKb: "200" },
  NCRE: { name: "全国计算机二级 (NCRE 144x192)", nameEn: "NCRE Exam", width: 144, height: 192, mmWidth: 12, mmHeight: 16, suggestKb: "100" },
  SOCIAL_SECURITY: { name: "电子社保卡 / 医保凭证 (358x441)", nameEn: "Social Security Card", width: 358, height: 441, mmWidth: 26, mmHeight: 32, suggestKb: "100" },
  DRIVER: { name: "驾驶证申领 (260x378)", nameEn: "Driver's License", width: 260, height: 378, mmWidth: 22, mmHeight: 32 },
};

export const BG_COLORS = [
  { id: "white", name: "标准白底 (日常/驾照/简历)", nameEn: "White (Driver's / Resume)", hex: "#FFFFFF" },
  { id: "blue", name: "标准蓝底 (毕业证/社保卡/考试)", nameEn: "Blue (Diploma / Social / Exam)", hex: "#438EDB" },
  { id: "red", name: "标准红底 (结婚登记/党政/工会)", nameEn: "Red (Official / Marriage / Union)", hex: "#D92B2B" },
  { id: "sky", name: "清爽天蓝 (求职简历/形象照)", nameEn: "Sky Blue (Resume / Profile)", hex: "#7EC4F8" },
  { id: "darkblue", name: "深蓝沉稳 (资格认证/外企)", nameEn: "Navy Blue (Certification)", hex: "#1B4F8B" },
  { id: "gray", name: "高级商务灰 (形象/职场/领英)", nameEn: "Business Gray (Profile / LinkedIn)", hex: "#8E9EAB" },
];

export async function replacePhotoBackground(
  file: File,
  targetBgHex: string,
  tolerance: number = 30, // 容差阈值
  feather: number = 15, // 羽化宽度
  spec?: IdPhotoSpec,
  targetKb?: number
): Promise<{ blob: Blob; size: number; quality: number; width: number; height: number }> {
  const result = await invokeNative("utility:photo", {
    file: await file.arrayBuffer(), targetBgHex, tolerance, feather, spec, targetKb,
  });
  return { ...result, blob: new Blob([result.blob], { type: "image/jpeg" }) };
}

export async function generatePrintSheet(
  photoBlob: Blob,
  spec: IdPhotoSpec
): Promise<{ blob: Blob; filename: string }> {
  const result = await invokeNative("utility:print", { photoBlob: await photoBlob.arrayBuffer(), spec });
  return { ...result, blob: new Blob([result.blob], { type: "image/jpeg" }) };
}

export type QrDotStyle = "square" | "rounded" | "dot";

export async function generateCustomQrCode(options: {
  text: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  gradient?: boolean;
  gradientColor?: string;
  logoFile?: File;
  errorCorrection?: "L" | "M" | "Q" | "H";
  dotStyle?: QrDotStyle;
  margin?: number;
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
}): Promise<{ dataUrl: string; blob: Blob }> {
  const result = await invokeNative("utility:qr-custom", {
    ...options, logoFile: await options.logoFile?.arrayBuffer(),
  });
  return { dataUrl: result.dataUrl, blob: new Blob([result.blob], { type: "image/png" }) };
}

export function computeTextDiff(text1: string, text2: string, mode: "lines" | "words" = "lines") {
  return invokeNative<{ changes: Change[]; addedCount: number; removedCount: number }>(
    "utility:text-diff", { text1, text2, mode }
  );
}

export async function decodeQrCodeFromImage(file: File) {
  const result = await invokeNative("utility:qr-decode", { imageBuffer: await file.arrayBuffer() });
  return result?.data ? { text: result.data, format: "QR_CODE" } : null;
}

export function buildWifiQrString(
  ssid: string,
  password: string,
  encryption: "WPA" | "WEP" | "nopass" = "WPA",
  hidden: boolean = false
): string {
  const esc = (s: string) => s.replace(/([\\;,:""])/g, "\\$1");
  const enc = encryption === "nopass" ? "nopass" : encryption;
  const passPart = encryption === "nopass" ? "" : `P:${esc(password)};`;
  const hidPart = hidden ? "H:true;" : "";
  return `WIFI:T:${enc};S:${esc(ssid)};${passPart}${hidPart};`;
}

export function buildVCardQrString(info: {
  name: string;
  phone: string;
  company?: string;
  title?: string;
  email?: string;
  website?: string;
}): string {
  let vcard = "BEGIN:VCARD\nVERSION:3.0\n";
  if (info.name) vcard += `FN:${info.name}\nN:${info.name};;;;\n`;
  if (info.phone) vcard += `TEL;TYPE=CELL:${info.phone}\n`;
  if (info.company) vcard += `ORG:${info.company}\n`;
  if (info.title) vcard += `TITLE:${info.title}\n`;
  if (info.email) vcard += `EMAIL:${info.email}\n`;
  if (info.website) vcard += `URL:${info.website}\n`;
  vcard += "END:VCARD";
  return vcard;
}
