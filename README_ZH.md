# XC_OmniBox (XC 万象箱)

<p align="center">
  <strong>全能多媒体创作效率桌面工具箱 / Fast Local-First Desktop Toolbox & Multimedia Suite</strong>
</p>

<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong> | <a href="USER_MANUAL.md">📖 用户手册</a> | <a href="CHANGELOG_ZH.md">📋 更新日志</a>
</p>

<p align="center">
  <a href="https://github.com/LEESC88/XC_OmniBox/releases/latest">
    <img src="https://img.shields.io/github/v/release/LEESC88/XC_OmniBox?style=flat-square&color=2563EB" alt="Release" />
  </a>
  <img src="https://img.shields.io/badge/platform-Windows%20x64-lightgrey?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/processing-Local-success?style=flat-square" alt="Local processing" />
  <img src="https://img.shields.io/badge/stack-Electron%20%7C%20Next.js%20%7C%20Node.js-7C3AED?style=flat-square" alt="Tech Stack" />
</p>

---

## 📖 简介 (Overview)

XC 万象箱是一款 Windows 桌面工具集。34 个工具共用文件导入、预览和导出流程。文件处理在本机执行，检查更新需要网络。

---

## 1.8.0 版本亮点

[下载 Windows x64 安装包](https://github.com/LEESC88/XC_OmniBox/releases/download/v1.8.0/XC_OmniBox-Setup-1.8.0.exe) · [更新日志](CHANGELOG_ZH.md) · [用户手册](USER_MANUAL.md)

- 切换工具时可继续查看后台任务，支持取消排队项和部分运行中的任务。
- 表格合并保留长文本编号和同名列，批量转换可下载 ZIP，重名文件分别保存。
- Word 转 PDF 新增页数检查，PDF 转 Word 适配旋转版面。Markdown 中单独一行输入 `<!-- pagebreak -->` 即可分页。
- 按 **Ctrl+K** 快速查找工具，窄窗口按需展开导航。

Word 转 PDF 依赖桌面版 Word 或兼容的 WPS。图片页不能直接编辑文字。PDF 文字覆盖不适用于敏感信息脱敏。

## 🏗️ 系统架构图 (System Architecture)

下图为历史架构概览，由 [Archify](https://github.com/tt-a1i/archify) 生成。当前线程分工见下方运行架构。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.png" />
    <img src="docs/assets/architecture-light.png" alt="XC_OmniBox 系统架构图" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="docs/architecture.html"><strong>🔍 查看可交互式架构大图 (HTML 独立版)</strong></a>
</p>

### 运行架构

- Next.js 14 与 React 18 提供界面、试听和预览。生产页面从 frontend/out 加载。
- Electron 通过 preload 和 IPC 调用 electron/services。耗时任务按文档与表格、文件、日常工具、图像、音频和 OCR 分配后台线程。
- 文档使用 pdf-lib、PDF.js、docx 和 Office COM。Word 转 PDF 失败时报告原因，不导出残缺文本。PDF 转 Word 可使用内置版面、Word 或图片模式。
- 图片处理使用 Sharp 和 Canvas。OCR 使用本地 Tesseract 及随包语言模型。音视频解码使用 Windows x64 FFmpeg，单次解码上限约 512 MiB。

## 功能

| 分类 | 主要功能 |
|---|---|
| PDF | 双向 Word 转换、图片合成、合并拆分、页面整理、水印、压缩、保护、编辑、可搜索 PDF |
| 文档 | Markdown 转 Word、Office 媒体提取、图片 OCR |
| 表格 | 合并、分组拆分、编码修复 |
| 图片 | 压缩、HEIC、格式、尺寸、EXIF、水印 |
| 音频 | 裁剪、转码、合并、音轨提取、音量、变速 |
| 日常 | 证件照、文件整理、查重、二维码、文本对比 |

[项目分析与验证记录](docs/PROJECT_ANALYSIS_ZH.md)

## 🚀 下载与安装 (Download)

### 预编译安装包 (Windows x64)

前往 [GitHub Releases](https://github.com/LEESC88/XC_OmniBox/releases/latest) 下载最新版安装包：
- **`XC_OmniBox-Setup-<version>.exe`**

已安装的用户可以在设置中检查更新。手动安装仅需 EXE，latest.yml 和 blockmap 供客户端更新使用。

---

## 🛠️ 本地开发环境搭建 (Development)

### 前置要求
- Windows x64、Node.js 22.20 或兼容版本、npm。Word 转 PDF 需要桌面版 Word 或 WPS。

### 1. 克隆代码仓库
```bash
git clone https://github.com/LEESC88/XC_OmniBox.git
cd XC_OmniBox
```

### 2. 安装前端与 Electron 依赖
```bash
npm install
npm --prefix frontend install
```

### 3. 开发和验证

~~~powershell
# 也可双击 run_desktop_dev.bat
npm run dev:electron
# 以下命令在停止开发服务后分别执行
npm run typecheck
npm test
npm run build:frontend
npm run pack
npm run dist -- --publish never
~~~

启动器从 3000 起查找空闲端口。单独运行 `npm run dev` 可预览页面，原生工具需使用桌面窗口。pack 生成应用目录，dist 生成 Windows 安装器。发布前请复测安装环境中的 Office、OCR 和音视频解码。
---

## 📋 版本历史与发行日志 (Release Logs)

每次发布的详细日志已独立归档：
- 🌐 [English Changelog (CHANGELOG.md)](CHANGELOG.md)
- 🇨🇳 [中文版本历史更新日志 (CHANGELOG_ZH.md)](CHANGELOG_ZH.md)

---

## 📜 开源协议 (License)

本项目基于 MIT License 开源。欢迎提交 Issue 与 Pull Request 共同完善！
