# XC_OmniBox

<p align="center">
  <strong>Fast Local-First Desktop Toolbox & Multimedia Creative Suite</strong>
</p>

<p align="center">
  <strong>English</strong> | <a href="README_ZH.md">简体中文</a> | <a href="USER_MANUAL_EN.md">📖 User Manual</a> | <a href="CHANGELOG.md">📋 Changelog</a>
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

## 📖 Overview

XC OmniBox is a Windows desktop toolkit with 34 tools for documents, media and daily tasks. Processing runs locally. Update checks require a network connection.

---

## What's new in 1.8.0

[Download for Windows x64](https://github.com/LEESC88/XC_OmniBox/releases/download/v1.8.0/XC_OmniBox-Setup-1.8.0.exe) · [Release notes](CHANGELOG.md) · [User guide](USER_MANUAL_EN.md)

- Track background tasks, cancel supported jobs and switch tools while work continues.
- Preserve long CSV identifiers and duplicate columns. Export batch conversions as a ZIP with distinct filenames.
- Check page counts during Word export, preserve rotated PDF layouts and insert Word page breaks with `<!-- pagebreak -->`.
- Press **Ctrl+K** to find a tool. Narrow windows open the navigation drawer on demand.

Word to PDF requires desktop Word or compatible WPS. Image-only pages in a converted document cannot be edited as text. PDF overlays are unsuitable for redaction.

## 🏗️ System Architecture

The diagram is a historical overview. See Runtime below for the current worker model.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.png" />
    <img src="docs/assets/architecture-light.png" alt="XC_OmniBox System Architecture" width="100%" />
  </picture>
</p>

<p align="center">
  <a href="docs/architecture.html"><strong>🔍 Explore Interactive Architecture Map (HTML)</strong></a>
</p>

### Runtime

- Next.js 14 and React 18 provide the UI and previews. Packaged builds load frontend/out.
- Electron routes requests through preload and IPC to electron/services. Separate workers handle documents and spreadsheets, files, utilities, images, audio and OCR.
- Documents use pdf-lib, PDF.js, docx and Office COM. Failed Word exports report errors. PDF to Word offers layout, Word and image modes.
- Sharp and Canvas process images. Tesseract uses bundled language data. Windows x64 FFmpeg decodes media with a 512 MiB decoded audio limit.

## Features

| Workspace | Tools |
|---|---|
| PDF | Word conversion, image import, merge, split, page management, watermark, compression, protection, text edits, searchable PDF |
| Documents | Markdown to Word, Office media extraction, OCR |
| Spreadsheets | Merge, split by group, encoding repair |
| Images | Compression, HEIC, conversion, resizing, EXIF removal, watermark |
| Audio | Trim, convert, merge, extract, volume, speed |
| Utilities | ID photos, file organization, duplicates, QR codes, text comparison |

[Project analysis and verification notes in Chinese](docs/PROJECT_ANALYSIS_ZH.md)

## 🚀 Download & Installation

### Prebuilt Desktop Installer (Windows x64)

Download the latest verified setup executable from [GitHub Releases](https://github.com/LEESC88/XC_OmniBox/releases/latest):
- **`XC_OmniBox-Setup-<version>.exe`**

Check for updates in Settings. Manual installation requires only the EXE. The client uses latest.yml and the blockmap for updates.

---

## 🛠️ Local Development & Build

### Prerequisites
- Windows x64, Node.js 22.20 or compatible, and npm. Word to PDF needs desktop Word or WPS.

### 1. Clone Repository
```bash
git clone https://github.com/LEESC88/XC_OmniBox.git
cd XC_OmniBox
```

### 2. Install Frontend & Electron Dependencies
```bash
npm install
npm --prefix frontend install
```

### 3. Development and verification

~~~powershell
# Or double-click run_desktop_dev.bat
npm run dev:electron
# Stop the development server before running these checks and builds
npm run typecheck
npm test
npm run build:frontend
npm run pack
npm run dist -- --publish never
~~~

The launcher picks a free port starting at 3000. Use `npm run dev` for UI previews. Native tools require the desktop window. Use pack for an unpacked app and dist for a Windows installer. Verify Office, OCR and media decoding in an installed copy before release.
---

## 📋 Release Notes & Changelogs

Detailed release notes and historical upgrade logs are maintained separately:
- 🌐 [Full English Release History (CHANGELOG.md)](CHANGELOG.md)
- 🇨🇳 [中文详细版本更新日志 (CHANGELOG_ZH.md)](CHANGELOG_ZH.md)

---

## 📜 License

This project is licensed under the MIT License. Contributions, bug reports, and pull requests are warmly welcomed!
