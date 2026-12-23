# 📋 Release History & Changelog

All notable updates and releases for **XC_OmniBox** will be documented in this file.

For the Chinese version, see [中文更新日志](CHANGELOG_ZH.md).

## 🌟 v1.8.0 Background tasks, document fidelity and desktop navigation

- Track long-running tasks across tools. Cancel queued jobs or supported running jobs. Idle workers release memory after two minutes.
- PDF to Word preserves landscape pages and marks image-only pages. Word to PDF checks for missing pages when Office reports a source page count. PDF overlays follow cropped and rotated pages.
- Excel and CSV merge keeps duplicate columns and long text IDs. Splitting disambiguates conflicting file names. Markdown to Word supports explicit page breaks.
- Batch PDF and Word downloads now create real ZIP archives. Audio conversion and OCR use bundled local components.
- Narrow windows use a navigation drawer. Press **Ctrl+K** to find tools and **Esc** to close. Reduced motion follows the system preference.

**Windows x64** · Run `XC_OmniBox-Setup-1.8.0.exe`. The updater uses the other two assets. Desktop Word or compatible WPS is required for Word to PDF. PDF text overlays do not securely redact content.

[User manual](https://github.com/LEESC88/XC_OmniBox/blob/v1.8.0/USER_MANUAL_EN.md)

---

## 🌟 v1.7.6 Exact-Layout PDF-to-Word Engine, Rich Markdown Live Preview & Dev Stability Fixes

### 📄 High-Fidelity PDF-to-Word Engine Overhaul
- **Three-Tier Conversion Architecture** (`electron/services/pdfToWordEngine.js`): Added selectable **Exact-Layout Fidelity (Default)**, **Word Native Reflow (COM)**, and **Zero-Shift 2x HD Image** modes with live engine badges in `PdfToolbox.tsx`.
- **100% Exact Font & Tab-Stop Restoration**: Strips PDF subset prefixes (`^[A-Z]{6}+`) and PostScript suffixes to accurately map `Trebuchet MS`, `Tahoma`, `Verdana`, `Times New Roman`, and CJK fonts; uses native Word `<w:tabs>` for TOCs and multi-column text so lines never collapse or get boxed.
- **Native Word Headers/Footers & Clickable Images**: Automatically separates repeated headers and page-number footers into native Word `Header` / `Footer` sections, flattens RGBA transparency onto white backgrounds (eliminating black blocks), and sets standalone images to `behindDoc="0"` so they remain directly clickable and draggable.
- **Vector Table & Form Box Precision**: Added collinear border merging, vertical-gutter column projection for borderless tables, luminance-guarded shading (preventing hollow black box fills), and single-frame form box detection with underscore tab leaders.

### ✨ Antigravity-Style Rich Markdown Live Preview
- **Rich Markdown Reader** (`MarkdownRichPreview.tsx` & `AiMarkdownToWordStudio.tsx`): Added live `react-markdown` preview supporting GFM tables & checklists, KaTeX math formulas (`$...$` / `$$...$$`), `==highlight==` marks, GitHub Alerts (`NOTE`/`TIP`/`IMPORTANT`/`WARNING`/`CAUTION`), and syntax-highlighted code blocks with 1-click Copy.
- **Three-Way Workspace Layout**: Added **Edit Only / Split Preview / Reading View** switcher plus **Rich MD | Word A4** preview toggle while keeping native `.docx` export intact.

### 🛠️ Dev Launcher & UI Reliability
- **Stale `.next` Cache Guard**: `scripts/start-dev.js` now clears conflicting production `.next` artifacts before starting `next dev` and waits for `http-get://127.0.0.1:<port>/` readiness; `electron/main.js` adds `did-fail-load` dev auto-retry.
- **Button State Hygiene**: Fixed `PdfToolbox.tsx` mode/page-range state resets so switching conversion modes immediately re-enables conversion without stale result locks.

---

## 🌟 v1.7.5 Comprehensive UI/UX Overhaul, Safety Confirmations & Multi-Engine Reliability Fixes

### 🎨 UI/UX & Visual Craft Overhaul
- **Warm Coconut & Obsidian Dark Theme System**: Refined light/dark surface tokens (`#F6F3EE` / `#131110`) with synchronized theme toggling across header, settings modal, and browser `themeColor` metadata, plus a complete `toast` 50–950 Tailwind palette.
- **Streamlined Navigation & Collapsible Switcher**: Kept primary workspace navigation focused on the left rail while converting the top tool strip into a collapsible header bar for higher vertical screen efficiency.
- **Unified Dropzone & Progressive Workflow Order**: Migrated all 6 Audio Toolbox studios onto the unified `<Dropzone />` component (`EXCEL / CSV` & normalized accept labels) and standardized Image, Audio Convert, and Word-to-PDF studios on a consistent *Dropzone first → progressive settings → execute → results* flow.
- **Semantic Alert Hierarchy & Helpful Micro-Copy**: Migrated error/warning banners across 10+ studios from warm accent tokens to semantic `rose-*` styling and added inline guidance hints across AI, Spreadsheet, and Daily toolboxes.

### 🛡️ Safety & Engine Reliability Fixes
- **Destructive Action Confirmations**: Added secondary confirmation modals before permanently removing duplicate files or organizing directories in Daily Toolbox.
- **Image & Audio Engine Fixes**: Added EXIF Orientation-aware dimension calculation (`getOrientedDimensions`), native WebP/AVIF compression support in `imageService`, and safer multi-channel/empty-track guards in `audioService.concatAudio`.
- **Spreadsheet & Utility Accuracy**: Fixed unified column index mapping and BOM-aware encoding overrides in `spreadsheetService`; improved RMB uppercase rounding (`toFixed(2)`), Chinese ID date/age/province validation, EXIF rotation in color extraction, Wi-Fi QR escaping, and zero-word text reading-time calculation.
- **Dev Port Conflict Auto-Resolution**: Added automatic free-port detection (`scripts/start-dev.js`, `XC_DEV_PORT` in `electron/main.js`, updated `.bat` launchers) so local dev sessions no longer collide on port `3000`.

---

## 🌟 v1.7.4 High-Fidelity Markdown-to-Word (.docx) Engine Overhaul: Code Block Shielding, Inline HTML Badge Rendering, Recursive Inline Formatting & Table Layout Fixes

- 🛡️ **Fenced & Inline Code Block Zero-Loss Shielding**:
  - Fixed a critical pre-processing bug in `normalizeInputContent` where HTML tags (`<div>`, `<span>`, `<th>`, `<a>`) inside fenced code blocks (```` ```javascript ... ``` ````) were stripped or replaced with newlines.
  - Added placeholder shielding for all fenced and inline code blocks prior to HTML-to-Markdown normalization, converted leading indentation spaces/tabs on code lines into non-breaking spaces (`\u00A0`) so Word preserves code indentation, and added `html`/`xml`/`svg`/`vue` syntax highlighting aliases.
- 📊 **Markdown Table Row Protection & `<span style="...">` Pill Badge / `<br>` Rendering**:
  - Prevented inline `<span>` tags inside Markdown table rows (`| ... |`) from being replaced with `\n`, fixing broken table rows, blank columns, and raw pipe (`|`) text leaking outside tables.
  - Protected pipe characters (`|`) inside backtick code spans (e.g. `` `a | b` ``) from splitting table columns during cell parsing.
  - Added `parseCssInlineStyle` to extract CSS colors, `rgba()` background fills (blended onto white paper), and border pill badges (`Full-Time` / `Part-Time`), and split table cells containing `<br>` into independent centered/aligned sub-paragraphs.
- ✍️ **Recursive Inline Rich-Text Parser & Multi-Line Blockquotes**:
  - Upgraded `parseInlineRuns` to recursively inherit styles, properly rendering bold inline code combinations such as `**`-`**`, `**`Absent`**`, and `**`[ 📊 Export Excel ]`**` without leaving raw backticks.
  - Split multi-line blockquotes (`> ...`) into distinct styled paragraphs and tuned `keepNext` thresholds on medium/large tables and long code blocks to eliminate large blank page gaps.
- 🖥️ **Source-Preserving File Import & Live Rich-Text Preview**:
  - Updated `AiMarkdownToWordStudio.tsx` so importing `.md` files preserves the original raw Markdown source in the editor, while upgrading the simulated A4 preview to render pill badges, inline code chips, and multi-line table cells.

---

## 🌟 v1.7.3 Comprehensive System Bug Fixes, Tray & Auto-Update Stability, Organizer Logic & Cross-Tool Routing Fixes

- 🖥️ **Desktop Tray, Auto-Start & Auto-Updater Stability Fixes**:
  - Fixed a `ReferenceError` crash (`stopBackendService is not defined`) when clicking **"Exit Completely (彻底退出)"** in the system tray menu.
  - Connected the **"Auto-Start on Boot (开机自动启动)"** toggle in Settings by exposing `setAutoStart` in `preload.js`.
  - Fixed the system tray **"Check for Updates"** action to properly open `UpdateModal` and trigger a silent update check, implemented startup update checking when `autoCheckUpdate` is enabled, and added singleton IPC guard protection in `updater.js`.
  - Respected the **"Automatically open output folder after export"** user setting during batch file exports.
- 📄 **Document Engine & Unicode Filename Reliability**:
  - Fixed `wordToPdf` conversion failures on `.docx` files with Chinese, spaces, or special characters in their filenames by using pure-ASCII temporary workspace paths and writing `convert.ps1` with a UTF-8 BOM for Windows PowerShell 5.1 compatibility.
  - Fixed the pure-Node.js `wordToPdf` fallback to properly unzip `word/document.xml` before extracting text runs, and aligned `extractOfficeMedia` progress callback signatures.
- 🗂️ **Smart Folder Organizer & Deduplicator Fixes**:
  - Fixed a critical bug in **"Isolate 0KB Files (`clean-empty`)"** where non-empty files were inadvertently categorized into `"其他文件"`; now strictly filters for `file.size === 0`.
  - Added cross-drive (`EXDEV`) copy-and-unlink fallback when moving files across different disk partitions, and improved local path handling for dragged directories.
- 🔗 **Cross-Tool Bus (`SendTo`) & Full Bilingual Polish**:
  - Updated `SendToButton` routing for **Searchable PDF** and **Images to PDF** to target the dedicated `pdf` module, eliminating tab-switching race conditions across `PdfToolbox`, `DocumentToolbox`, and `SpreadsheetToolbox`.
  - Added dual **"Download ZIP Archive"** and **"Save All to Folder"** actions for batch PDF/Word conversions, and localized all remaining floating toolbars, tooltips, and default form values in `PdfInplaceTextStudio`, `PdfWatermarkStudio`, `SpreadsheetToolbox`, and `DailyToolbox`.

---

## 🌟 v1.7.2 Batch PDF/Word Multi-File Conversion, Zero-Bloat Color Emoji Word-to-PDF Engine & Text Diff i18n Fix

- 📦 **Batch Multi-File Conversion for PDF to Word & Word to PDF**:
  - The dropzone now accepts multiple files simultaneously, with options to append more files or remove specific files individually.
  - Features sequential batch execution with real-time progress indicators (`Converting (i/N): filename...`) and an "Export All as ZIP" batch download action alongside individual file downloads.
- 🪶 **Eliminated 4MB+ Font Bloat Caused by Color Emojis in Word-to-PDF**:
  - **Root Cause**: When Microsoft Word COM exports `.docx` files containing Unicode emojis (such as `👉`) to PDF, it embeds the complete 3.83 MB unsubsetted `Segoe UI Emoji` font stream into `/FontFile2`.
  - **Solution**: Implemented an automated Emoji pre-processing and rasterization engine in `DocumentService.wordToPdf` and `markdownToDocxEngine.js`. Emojis are dynamically rasterized into 64x64 high-resolution transparent inline micro-images before PDF export, preserving color vibrancy while slashing output PDF file size from 4.1 MB down to ~270 KB (>93% size reduction).
- 🌐 **Text Diff English Sample Synchronization**:
  - Fixed an issue where the Text Diff sample text remained in Chinese when toggling the UI to English; switching languages now automatically populates localized sample text.

---

## 🌟 v1.7.1 Complete Fix for Markdown Export Filename Truncation & Title Detection Expansion

- 📝 **Markdown to Word (.docx) Full Filename Export**:
  - Expanded the exported document base filename limit from 40 characters to **180 characters**, ensuring long English titles (such as `Attendance System: 5-Minute Grace Period and Flexible Working Hours Policy`) are completely preserved without being cut in half.
  - Enhanced filesystem character sanitization (`\/:*?"<>|` and control chars) with whitespace normalization and automatic trailing punctuation cleanup.
  - Expanded auto title detection heuristic for documents without `#` up to 180 characters, supporting both H1/H2 headings and single-line titles.

---

## 🌟 v1.7.0 Streamlined Studio UI/UX Overhaul, Interactive Cat Paw Companion, Zero Red Dots & 120fps Fluid Rendering

- ✨ **Elevated Studio Visual System & De-AI-ification**:
  - Upgraded the surface palette to a refined **Warm Ivory / Alabaster Studio** light mode (`#F6F3EE` canvas, `#FFFFFF` cards, `#E6DFD5` subtle hairlines) and **Obsidian Espresso** dark mode (`#131110` canvas, `#1C1917` cards, `#302A26` borders).
  - Eliminated exaggerated AI-generated buzzwords, redundant internal tool banners, and noisy pill badges across all 34 tools, replacing them with clean, concise, human-centered terminology (`PDF to Word`, `Merge PDF`, `Compress Image`, `HEIC Converter`, etc.).
- 🐾 **Interactive Cat Paw Companion (`CatPawLogo`)**:
  - Preserved and enhanced the signature 3D bouncy Cat Paw emblem in the sidebar header; users can click the `🐾` quick-switch button or right-click the emblem to cycle through 4 curated cat paw palettes (`Calico Pink`, `Palm Green`, `Roasted Mocha`, `Snow Calico`) anytime.
- 🧭 **Uncluttered Sidebar & Unified Top Header**:
  - Removed all pulsing red dots (`小红点`) from category navigation items in favor of a clean left accent indicator bar.
  - Added an instant `Ctrl+K` tool filter in the sidebar to search across all 34 tools immediately.
  - Replaced the 4 stacked sidebar footer cards with a sleek single-row utility dock (`v1.7.0`, Language toggle `中/EN`, Theme toggle, Shortcuts `Ctrl+/`, and Settings).
  - Integrated the active tool's icon, title, and one-line subtitle directly into the top `<header>`, freeing vertical space for the workspace canvas.
- ⚡ **120fps Fluidity & Layout Optimization**:
  - Applied `React.useTransition` for non-blocking category and tool switches alongside CSS `content-visibility: hidden` on inactive keep-alive studio trees to skip offscreen layout calculations while preserving component state.
  - Redesigned `ScrollableTabNav` into a clean segmented studio control bar without badge clutter.

---

## 🌟 v1.6.9 Dedicated PDF Studio Module, Reorganized Document & Spreadsheet Suites, and Full English Localization Audit

- 📑 **Dedicated Top-Level PDF Studio (`pdf`)**:
  - Extracted all 11 PDF manipulation tools (`pdf-to-word`, `word-to-pdf`, `images-to-pdf`, `pdf-merge`, `pdf-split`, `pdf-organize`, `pdf-watermark`, `pdf-compress`, `pdf-protect`, `pdf-inplace-edit`, `ai-searchable-pdf`) into an independent, clutter-free top-level module with dedicated keyboard navigation (`Ctrl+1`).
  - Native sub-tab switcher with persistent state, drag-and-drop workflow, and visual preview cards.
- 🗂️ **Streamlined Document & Office Suite (`document`)**:
  - Refactored the previous 15-tool overcrowded view into a clean, focused 3-tool workspace: AI / Markdown to Standard Word (`ai-md-to-word`), Office Media Lossless Unpacker (`office-media-extract`), and AI Intelligent Multilingual OCR (`ai-ocr`).
  - Moved Table Encoding Fixer (`table-encoding-fix`) into the dedicated **Spreadsheet & Data** module (`spreadsheet`) alongside sheet merge and split operations.
- 🌐 **100% Comprehensive English UI Localization Audit**:
  - Full audit across all 34 tools ensuring zero Chinese text leakage when switching the UI language to English (`lang === "en"`).
  - Fully translated badges, dropzone guidelines, diagnosis cards, parameter controls, table column headers, and action buttons.
  - Multi-key fallback i18n resolution to ensure audio, image, document, and utility tools display correct localized labels under all route states.

---

## 🌟 v1.6.8 IDE Syntax Highlighting for Word Code Blocks, English Sample Sync & Spacious UI

- 🎨 **IDE Multi-Color Syntax Highlighting in Word (.docx) & Live Preview**:
  - Embedded Prism.js lexical tokenizer in `markdownToDocxEngine.js` supporting 15 mainstream languages (TypeScript, JavaScript, Python, JSON, SQL, Bash, Go, Rust, Java, C, C++, C#, YAML, CSS, Markup).
  - High-fidelity VS Code Dark+ theme palette mapping: Keywords (`#569CD6`), Functions (`#DCDCAA`), Types/Builtins (`#4EC9B0`), Numbers (`#B5CEA8`), Strings (`#CE9178`), Comments (`#6A9955`), Identifiers (`#9CDCFE`), and Operators/Punctuation (`#D4D4D4`).
  - Seamless 1-cell Table container with `#1E1E1E` dark background and `#007ACC` left accent bar, completely eliminating horizontal dividing line artifacts across code lines in Microsoft Word.
  - High-end live preview with macOS window action dots (`🔴 🟡 🟢`), language badge, line count, and tokenized syntax styling.
- 🌐 **Comprehensive English UI Localization & Dynamic Word Footers**:
  - Registered `ai-md-to-word` in `TOOL_TRANSLATIONS` so tool cards, descriptions, and headers switch seamlessly between English and Chinese.
  - Fully translated all input placeholders (e.g. `e.g. CONFIDENTIAL · DO NOT DISTRIBUTE`, `e.g. XC Global Executive Office`, `e.g. DOC-2026-01`), layout option labels, and template badges.
  - Native Word OpenXML footer dynamically formats as `— Page X of Y —` for English documents and `— 第 X 页 / 共 Y 页 —` for Chinese documents, synchronized across live preview and exported .docx.
- 📐 **Spacious & Uncluttered Studio UI Redesign**:
  - Completely decluttered `AiMarkdownToWordStudio.tsx` with generous card padding, expanded layout margins (`gap-6 lg:gap-8`), soft rounded corners, elevated A4 paper shadow, and an expandable "Customize Layout" accordion.

---

## 🌟 v1.6.7 AI / Markdown to Standard Styled Word (.docx) Engine

- 📄 **AI / Markdown One-Click to Standard Styled Word (`.docx`)**:
  - **Core Pain Point Solved**: Eliminates broken table borders, lost heading hierarchies, ugly monospaced CJK-Latin font mixing, and messy line spacing when copying content from DeepSeek, Kimi, or ChatGPT into Microsoft Word.
  - **Three Built-In Professional Word Style Templates**:
    - **Official Red-Header Document (`gov-redhead`, GB/T 9704 Standard)**: Features customizable Crimson Red Header organization banner, issue number (`发文字号`), double red rule divider (`文武双红线`), SimHei/KaiTi section headings, FangSong 16pt (三号) body text, 2-character first-line indentation, and exact 28pt line spacing.
    - **Modern Business Report (`business-report`)**: Royal blue left-accent heading bars, Microsoft YaHei + Arial dual-script typography, deep navy table headers with alternating zebra striping, and 1.5x reading line spacing.
    - **Academic & Technical Paper (`academic-paper`)**: SimSun + Times New Roman dual-script fonts, authentic **Academic Three-Line Tables (标准学术三线表)**, and shaded Consolas code blocks.
  - **Smart Anti-Squeeze Table Layout & Multi-List Restart**:
    - Dynamic visual column width measurement with readability floors (`TEXT_COL_FLOOR_DXA`) prevents narrow columns from wrapping into 1-character vertical stacks.
    - Independent `numbering` instances per ordered list ensure every numbered list restarts cleanly at `1.`.
  - **AI Conversational Chatter Filter & HTML Clipboard Normalization**:
    - Automatically strips AI opening/closing pleasantries, converts pasted HTML `<table>` / rich text and GFM Markdown tables, renders native Word `CheckBox` controls (`- [x]`), cleans inline LaTeX math symbols, and injects native `PAGE / NUMPAGES` dynamic footer fields.

---

## 🌟 v1.6.6 PDF to Word (DOCX) High-Fidelity Layout Reconstruction Engine

- 🚀 **Sub-Second Native Conversion Speed (90x Speedup)**:
  - Eliminated the 60-second headless Word COM automation deadlock caused by background Office modal conversion dialogs.
  - Built-in Node.js pure native OpenXML (`docx`) layout compilation engine processes multi-page documents in under 1 second (<700ms) with zero Microsoft Office installation dependency.

- 📐 **High-Fidelity Document Structure & Layout Reconstruction**:
  - **Dynamic Table Detection & Matrix Assembly**: Automatically identifies multi-column aligned data blocks, clusters vertical cell boundaries, and outputs native editable Word tables (`docx.Table`) with proper borders, shading, cell padding, and column widths.
  - **Natural Paragraph Reflow & Line Breaks**: Replaced the previous single-space run joiner with intelligent baseline clustering and gap analysis. Regular text flows into editable, wrappable paragraphs while genuine paragraph boundaries, headings, and margins are preserved.
  - **Hierarchical Headings & List Alignment**: Detects Title/H1/H2/H3 levels based on font size and font weight thresholds, generating Word-standard heading styles and bullet list indentations.
  - **Sub-Point Font Family & Style Fidelity**: Retains TrueType font families (Calibri, Arial, Times New Roman, SimSun, Microsoft YaHei, etc.), sub-point font sizes, bold weights, italic angles, and hex colors.
  - **Dual-Engine Scanned PDF Auto-Fallback**: Pure image/scanned pages automatically render high-resolution raster buffers embedded cleanly into Word document sections with zero relationship corruption.
  - **Flexible Page Range Support**: Full support for converting all pages or specified page ranges (`startPage` / `endPage`) with real-time progress callbacks.

---

## 🌟 v1.6.5 PDF Single-Word Smart Spacing & Same-Line Auto-Reflow Engine

- 🎯 **PDF In-place Text Fix — Single-Word Auto-Spacing & Same-Line Reflow**:
  - **Root-Cause Elimination of Single-Word Collision**: Editing a single word in Word Mode (e.g., changing `"with"` to `"within"` in `"operates with two distinct categories"`) no longer collides with or overwrites the subsequent word (`"withinvo"`). The engine now automatically preserves natural word spacing and shifts trailing words on the same line horizontally.
  - **Independent Word Style Isolation Preserved**: Bolding, italicizing, or recoloring a single word only styles that specific word while smoothly reflowing the unedited words after it in their original font and style.
  - **Sub-Point TrueType Font Metric Calibration**: Replaced generic `sans-serif` width estimation in `inspectPdfText` with exact `@napi-rs/canvas` font family/weight/style measurement (<0.002pt deviation from `pdf-lib` TrueType metrics) and intra-word kerning fragment coalescing.
  - **Live WYSIWYG Reflow Preview**: Real-time inline `<input>` and canvas patch preview dynamically shift trailing words on the same line as you type.

---

## 🌟 v1.6.4 CSV / Table Encoding Rescuer (Intelligent Charset Sniffing & Transcoding)

- 📊 **CSV / Table Encoding Rescuer (Intelligent Charset Sniffing & Transcoding)**:
  - **Core Pain Point Solved**: Permanently eliminates the "锟斤拷 / 烫烫烫" and CJK gibberish issues when double-clicking CSV/TXT files exported from online banking, ERP, accounting, and tax platforms in Microsoft Excel.
  - **6-Stage Heuristic Charset Sniffing Engine**: Powered 100% by backend Node.js. Probes Byte Order Marks (BOM), UTF-16LE/BE byte patterns, 7-bit ASCII, strict `fatal: true` UTF-8 validation, GB18030/GBK/GB2312 frequency heuristics, and Big5/Shift_JIS/Windows-1252 disaster recovery with >99.9% accuracy.
  - **RFC 4180 Streaming Parser & Delimiter Sniffing**: Automatically identifies comma (`,`), tab (`\t`), semicolon (`;`), and pipe (`|`), with full compliance for embedded newlines, quotes, and escaped commas.
  - **Three Lossless One-Click Export Modes**:
    - **Standard Excel Workbook (`.xlsx`)**: Intelligently identifies 16~19 digit bank cards, 18-digit IDs, and leading-zero numbers (`00123`), forcing string cell formatting (`{ t: 's' }`) to prevent scientific notation truncation, while preserving genuine numbers for formulas.
    - **Excel-Compatible UTF-8 CSV with BOM (`.csv`)**: Injects `\uFEFF` UTF-8 BOM so Microsoft Excel on both Windows and macOS opens cleanly with 0% chance of gibberish.
    - **Clean UTF-8 CSV (`.csv`)**: Pure BOM-less format for direct database ingestion and automated scripting pipelines.
  - **Candidate Encoding Preview Swatch**: Instantly preview and switch between 5 candidate encodings with a live 20-row data grid.
  - **Strict Backend-First & Zero-Cloud Privacy Guarantee**: 100% local Node.js offline execution. Sensitive financial records never leave the local machine.

---

## 🌟 v1.6.3 PDF In-place Text Fix & Dual-Mode Visual Studio

- 🎯 **PDF In-place Text Fix (P0 Killer Feature)**:
  - **100% Layout & Stamp Integrity**: Solves typos, signature dates, and invoice/contract amounts in-place without error-prone PDF-to-Word conversions.
  - **Dual-Mode Fixer Engine (Inspired by Stirling-PDF / GenOffice)**:
    - **Global Search & Replace**: Batch find keywords and swap text across pages in seconds.
    - **Visual Click-to-Edit Studio**: Hover & click any word block on the high-definition canvas to edit in-place with instant preview, font style selection, and size/color adjustments.
  - **Industry-Standard Western Document Fonts**: Built-in native support for `Times New Roman`, `Arial`, `Calibri`, `Georgia`, `Garamond`, `Verdana`, `Tahoma`, `Courier New`, `Consolas`, `Helvetica` with zero layout distortion.
  - **Smart Typography Inspection & Auto-Matching**: Automatically probes and matches font family, font size, bold/italic style, and color before editing with a live auto-match badge.
  - **Eliminated Preview Truncation**: Dynamic max-content patch width ensures longer replacements are fully visible on canvas without `...` ellipsis clipping.
  - **Multi-Page Rotated Viewport Calibration**: Completely resolved canvas aspect ratio stretching on rotated/landscape pages.
  - **Single-Word Sub-Token Precision**: Deconstructs multi-word text streams into independent word tokens. Modifying, bolding, or restyling a single word (e.g., "apple" in "favourite fruit is apple") isolates only that specific word without altering the surrounding sentence.
  - **Immersive Full-Screen Studio**: Dedicated full-screen mode with Esc keyboard shortcut and maximized canvas for distortion-free, distraction-free document editing.
  - **Auto-Fit Typography Protection**: Dynamically measures text advance width and shrinks font size when replacements are longer, preventing text overlap.
  - **Strict Backend-First Architecture**: Parsing, font embedding, and vector re-rendering run entirely within the Node.js backend.

---

## 🌟 v1.6.2 Lossless Office Media Asset Extractor (Word / PPT / Excel Media Deconstruction)

- 📦 **Office Media Asset Extractor (Lossless Word / PPT / Excel Media Deconstruction)**:
  - **Container-Level Lossless Extraction**: Extracts 100% original, uncompressed, uncropped high-resolution images, photos, and embedded audio/video files directly from OpenXML documents (`.docx`, `.pptx`, `.xlsx`, `.odt`).
  - **Automatic Sequencing & ZIP Packaging**: Automatically renames files according to document occurrence order and packages them into a clean `.zip` archive for one-click downloading.
  - **Robust Edge Defense**: Gracefully handles media-less documents and provides live progress streaming and secure thumbnail previews.

---

## 🌟 v1.6.1 Service-Level Lazy Loading (Zero Cold-Start Blocking) & 5-Workshop Consolidation

- ⚡ **Service-Level Lazy Loading (`Lazy Require / Getter` Pattern — 150–200ms Faster Cold Start)**:
  - **Eliminated Top-Level Synchronous Native Binary Loads**: Removed all top-level `require` calls for heavy C++/WASM/parsing dependencies (`sharp`, `@napi-rs/canvas`, `pdfjs-dist`, `xlsx`, `archiver`, `electron-updater`) in `electron/ipcHandlers.js`, `electron/main.js`, and `electron/services/*`.
  - **On-Demand Singleton Instantiation**: Services (`DocumentService`, `ImageService`, `SpreadsheetService`, `UtilityService`, `AudioService`) and native binaries are now loaded strictly on first IPC invocation, while `registerIpcHandlers` and all IPC channel signatures remain 100% compatible.
- 🐛 **PDF Preview Character Corruption Fixed (Tofu Box Defect)**:
  - **Root Cause**: In Node.js + `@napi-rs/canvas`, there is no browser DOM or CSS `@font-face` runtime. When `disableFontFace: false`, PDF.js issued `ctx.fillText()` calls with embedded subset font names (`g_d2_f1`). Because the canvas fell back to default sans-serif, non-standard PUA/CID glyph codes were rendered as missing-glyph tofu square boxes (`▯▯▯`).
  - **Definitive Fix**: Switched to `disableFontFace: true` so PDF.js parses embedded vector font outlines in JS and renders them directly via native `Path2D` vector fills; registered Windows CJK system fonts and dynamic binary CMap tables to ensure 100% fidelity on Chinese and Asian scripts.
- 🗂️ **5 High-Density Workshops Consolidation**:
  - **Merged Scanning & Text into Document & Text Workshop (`文档与文字工坊`)**: Consolidated `Offline OCR Text Extraction (ai-ocr)` and `Dual-Layer Searchable PDF Maker (ai-searchable-pdf)` into the unified `Document & Text Workshop` (11 tools total), pruning the isolated 6th category and empty sidebar routes.
  - **Unified PDF Encrypt, Unlock & Permission Studio (`PDF 加密解密与权限管理`)**: Upgraded `pdf-protect` into a dual-mode studio supporting both AES encryption and authorized password unlocking / owner permission removal (`document:unlock-pdf`), plus one-click hidden privacy metadata scrubbing (`Author`, `Title`, `Producer`, `Creator`).

---

## 🌟 v1.6.0 Strict Backend-First Architecture, CJK Searchable PDF & Ultra-Large Media Engine

- 🏗️ **100% Backend-First Service Consolidation (`electron/services/`)**:
  - **Strict Separation of Concerns**: Moved all heavy functional calculations, image processing, spreadsheet merging/splitting, QR encoding/decoding, text diffing, ID/RMB utilities, and audio encoding into the Node.js Electron backend service layer via zero-port in-memory IPC.
  - **3-Tier Document Conversion Fallback**: `pdfToWord` and `wordToPdf` now cascade seamlessly across `Word.Application` COM -> `KWPS.Application` (WPS Office) COM -> built-in pure Node.js OpenXML `.docx` & `pdf-lib` fallback engine, ensuring 100% reliability even on machines without Microsoft Office installed.
- 🔍 **Scanning & Text Workshop Deep Optimization**:
  - **5x–8x Faster C++ Sharp OCR Preprocessing**: Added `ImageService.preprocessForOcr` using native `sharp` (auto-rotate, smart `<=2000px` resize with `scaleRatio` tracking, grayscale, histogram normalization, and USM sharpening).
  - **Precision CJK Dual-Layer Searchable PDF**: Added `DocumentService.generateSearchablePdf` with in-memory system CJK font caching (`simhei.ttf` / `msyh.ttc`) and dynamic glyph-width bounding box calibration (`font.widthOfTextAtSize`), eliminating CJK text garbling and cursor selection drift on scanned documents.
  - **Native Lanczos3 Super-Resolution**: Added `ImageService.enhanceImage` with `sharp` Lanczos3 upscaling, median denoising, USM sharpening, and an `8192px` max dimension safety clamp.
- 📊 **Real-Time IPC Progress Stream & Single-Pass Spreadsheet Engine**:
  - **Live Progress Streaming (`task:progress`)**: Wired up real-time percentage progress notifications across multi-file PDF merge/compress, image-to-PDF, batch ZIP packaging, large spreadsheet merge/split, and 3-level hash duplicate scanning.
  - **50% Faster Spreadsheet Merge & SheetName Sanitization**: Optimized `SpreadsheetService.mergeSheets` from double-pass to single-pass `XLSX.read`, cutting memory footprint in half; hardened `splitSheet` against `[` / `]` and blank Excel sheet names.
- 🎵 **Ultra-Large Audio (>500MB) Memory & Waveform Optimization**:
  - **Zero-Copy Decode & Stride Peak Extraction**: Eliminated `arrayBuffer.slice(0)` in `decodeAudioFile` (saving 500MB+ renderer RAM on large audio tracks) and introduced stride-based downsampling (`AudioService.extractPeaks`), extracting 300 waveform peaks from 10,000,000 samples in `< 5ms`.
  - **40/40 End-to-End Smoke & Boundary Suite**: Fixed `pdfjs-dist` raster image rendering via `NapiCanvasFactory`, added anti-inflation guards to PDF compression, and hardened audio normalization against `NaN`/`Infinity` samples.

---

## 🌟 v1.5.5 Pure In-Process Electron Architecture & Slim Standalone Package

- ⚡ **Pure In-Process Native Architecture (Zero Python / Zero External Ports)**:
  - **Eliminated Python & Port 18520**: Completely removed Python daemon, PyInstaller builds, venv overhead, and localhost port 18520 polling. All business capabilities now run directly inside Node.js Electron main process with 100% in-memory IPC channels.
  - **Node.js Core Service Layer**: Implemented `documentService` (`pdf-lib`, `sharp`, `archiver`, `@pdfsmaller/pdf-encrypt-lite`, Windows COM Word automation), `imageService` (`sharp` high-performance formats/ICO/EXIF stripper), `spreadsheetService` (`xlsx` stream/buffer multi-table merge & column splitter), and `utilityService` (deep directory organizer, hash duplicate cleaner).
  - **Native High-Fidelity PDF Page Rendering**: Introduced pure Node.js in-process `@napi-rs/canvas` + `pdfjs-dist` rendering engine for crisp multi-DPI thumbnails and physical text boundary extraction without any external C++ or Python runtime.
- 📦 **Package Size Slashing (137 MB vs 820 MB)**:
  - Cleaned up obsolete dependencies and heavy binaries. NSIS installer shrunk by **83%** (from ~820 MB down to **137.1 MB**).
  - Enabled ASAR packaging with targeted `asarUnpack` for native modules (`sharp`, `@napi-rs/canvas`).
- 🧹 **Tool Catalog Pruning & Rebranding**:
  - Pruned toy-grade tools (`pdf-edit`, `karaoke`, `ai-inpaint`, `ai-upscale`, `ai-subtitle`, `ai-bg-remove`).
  - Rebranded AI workshop to "Scanning & Text Workshop" (Offline OCR, Searchable PDF).

---

## 🌟 v1.5.4 Audio Studio UX Polish & AI Visual Edge-Case Fortification

- 🎵 **Audio Studio Comprehensive UX Optimization & Defensive Hardening**:
  - **Global Drag-and-Drop Restoration**: Added full `onDragOver`/`onDrop` event listeners to Audio Merge, Volume Adjust, Tempo/Speed, and Karaoke studios, preventing unwanted browser redirects and enabling drag-and-drop file appending.
  - **Audio Trim Pointer Capture & Smooth Loop**: Integrated pointer capture on waveform trimmer handles to prevent cursor slipping out of bounds; resolved premature cleanup closure in loop playback for seamless repetition.
  - **Audio Converter Granular Queue & Filtering**: Added single-item removal buttons to conversion queue cards; pre-filters non-audio formats with clear error guidance.
  - **Audio Merge Track Previews & State Guard**: Added individual preview play/pause controls for each queued audio track; disabled merging action with clear guide when fewer than 2 tracks are present.
  - **Video Audio Extractor Sync Markers & Mute Defense**: Pre-detects and blocks silent/audio-less video tracks; added one-click playhead timestamp snapping and synchronized video clip preview.
  - **Volume Adjust 0%-300% Range & Live A/B Comparison**: Expanded gain slider to 0%-300% (supporting attenuation and muting); added WAV/MP3 format picker; integrated instant zero-latency A/B preview comparing original and processed audio.
  - **Audio Speed Resampling Notice & Instant Preview**: Explicitly notes resampling pitch shift behavior; added zero-latency live preview for speed adjustments and reversed audio.
  - **Karaoke Vocal Remover Mono Blocking & Live Monitoring**: Detects and halts processing on mono tracks with informative notices; added real-time accompaniment preview with dynamic bass preservation control.
- 🤖 **AI Studio Critical Fixes & Algorithmic Upgrades**:
  - **Inpaint Canvas Coordinate Alignment & Alpha Channel Protection**: Eliminated letterbox coordinate offsets; introduced a physical cursor follower; preserved Alpha channels to prevent transparent PNG backgrounds turning black.
  - **Searchable Dual-Layer PDF Full-Color Fidelity**: Decoupled OCR grayscale preprocessing from the visible background image, preserving pristine original full-color quality; added cross-tool transfer support.
  - **Smart Matting BFS Edge Flood-Fill Algorithm**: Upgraded to 4-connectivity BFS boundary expansion, preventing light-colored clothing and dental details from accidental cut-out; unified background color switching state with export blobs.
  - **Subtitle Precision Playback Truncation**: Single-segment subtitle previews now automatically halt precisely at their end timestamps.

---

## 🌟 v1.5.3 Daily Utilities Deep Optimization & Dynamic Version Alignment

- 🗂️ **Daily Utilities Deep Optimization & Reliability Hardening**:
  - **Article Diff Layout Fix**: Resolved broken block wrapping in word-level granular text diffing; redesigned as natural inline flowing typography with seamless light/dark theme adaptation.
  - **ID Photo Adaptive Print & Flood-Fill Matt**: Automatically calculates grid rows/columns with guaranteed positive padding ($\ge$ 10px) to prevent overlap or canvas clipping; implemented 4-way BFS flood-fill protection for foreground highlights and white clothing; expanded feather slider to 1~30px with zero-division safeguard.
  - **QR Code Finder Pattern Preservation**: Guaranteed solid 7x7 corner modules even under dot and rounded styles to ensure 100% camera recognition; added clipboard image pasting (`Ctrl+V`) for immediate offline decoding.
  - **Smart File Organizer Collision Defense**: Added source/target parity checks to prevent repetitive re-organizing and endless `(1)` suffix appending; introduced safe mode for organizing root directory only while skipping system/shortcut files (`desktop.ini`, `Thumbs.db`, `.lnk`, `~$*`).
  - **Fast Duplicate Cleaner Custom Original Selection**: Added "Keep this as original" button on any duplicate replica to dynamically customize the retention target; added one-click actions to locate in Explorer or open with default applications.
- 🔄 **Global Version Alignment & Live Update Perception**:
  - Fixed hardcoded version display in the sidebar "Update Center" card; now fetches dynamically from the Electron runtime environment; aligned all core modules and manifests across the project to `v1.5.3`.

---

## 🌟 v1.5.2 In-Place PDF Editor, Hardened Image Pipeline & Anti-OOM Spreadsheet Studio

- 📑 **Document Studio Resilience & Precision Editing**:
  - **In-Place Visual PDF Editor Restored**: Fixed top-level viewport mounting, fully restoring in-place text search & redaction, highlight boxes, annotations, signature stamps, text insertions, and page reordering/rotation/deletion.
  - **Null-Pointer Defense for Scanned PDFs**: Fortified against empty block arrays, completely preventing blank white screen crashes on scanned/image-only PDFs.
- 🖼️ **Image Pipeline Industrial Hardening & Lossless Quality Preservation**:
  - **HEIC Serial Transcoding & Anti-OOM Safeguard**: Reduced HEIC decoding concurrency to 1 with aggressive memory cleanup and thumbnail streaming, eliminating process freezes; full uppercase extension compatibility.
  - **Anti-Inflation Compression Protection**: Enforced strict output-to-input byte comparison, ensuring files never expand post-compression and preserving PNG transparency channels without black artifacts.
  - **Aspect-Ratio Preserved Batch Resizing**: Added Letterbox and Center-Crop padding modes to strictly prevent image stretching on mismatched aspect ratios.
  - **Adaptive Dynamic Watermarks**: Watermark font size and tiling density automatically scale according to image resolution, preventing miniature or exploded watermarks across mixed batches.
  - **ICO Rendering Fix & Alpha Protection**: Resolved blank placeholder issues on exported `.ico` icons while retaining lossless alpha transparency.
- 📊 **Spreadsheet Studio Evolution & Anti-OOM Guard**:
  - **Adaptive Header Row Detection (Rows 1~5)**: Automatically parses complex spreadsheets with multi-row merged banner headers to extract true column names.
  - **Multi-Sheet Intelligent Detection**: Detects multi-sheet workbooks and surfaces a fluid selector to choose specific target worksheets.
  - **High-Cardinality OOM Pre-Check**: Asynchronously inspects unique split-column values; displays a mandatory confirmation modal with group sample badges when group count > 100, preventing browser tab freezes.
  - **Strict Sheet Name Sanitization**: Strips illegal Excel characters `[ ] : * ? / \ '` and enforces the 31-character limit.
- 🧩 **Modular Architecture Refactoring**:
  - Refactored monolithic `ImageToolbox.tsx` and `AudioToolbox.tsx` into standalone sub-studio component directories for improved maintainability.

---

## 🌟 v1.5.1 Spreadsheet Studio, Smart File Organizer & Fast Duplicate Cleaner

- 📊 **New Spreadsheet Studio**:
  - **Sheet Merge**: Merges multiple Excel/CSV workbooks by header field matching, row-level deduplication, and optional source-file attribution columns.
  - **Sheet Split**: Splits large master sheets by any categorical column (Department, City, Status) into independent Excel files with one-click ZIP packaging.
- 🗂️ **Smart File Organizer**:
  - Intelligently organizes cluttered Desktop or Downloads folders by file category or modification timeline (`YYYY/MM/`), and safely isolates empty 0KB files.
  - **Dry-Run Preview**: Simulates all file move operations with collision prevention and safe fallback to ZIP download in web environments.
- ⚡ **Fast Duplicate Cleaner**:
  - Powered by a 3-tier short-circuit hash engine (Level 1: File size clustering $\to$ Level 2: 4KB header fingerprint $\to$ Level 3: Full hash verification), minimizing disk I/O.
  - Recommends originals and safely moves duplicate copies to the Windows Recycle Bin for easy undo.
- 🛠️ **Hardened Cross-Process IPC Pipeline**:
  - Standardized IPC contracts between Electron main process and renderer for robust background file system access.

---

## 🌟 v1.5.0 Enterprise UI/UX Overhaul

- 🎨 **Enterprise Visual Specification**:
  - Re-skinned all modules with duotone squircle icons, microchip parameter badges, radial ambient glow dropzones, and precision control sliders.
  - Visual and haptic refinement across Interactive PDF Editor, Image Studio, Audio Studio, and Daily Utilities.

---

## 🌟 v1.4.1 Document Studio Navigation Streamline

- 📑 **Document Studio Horizontal Scrollable Tab Bar**:
  - Added top horizontal sub-feature tab bar to Document & PDF workbench for 1-click navigation across all 10 document sub-tools.
  - Unified navigation experience with Image, Audio, Daily, and AI studios.

---

## 🌟 v1.4.0 Sub-Second Cold Boot & Keep-Alive Architecture

- ⚡ **Sub-Second Cold Boot (300ms UI Presentation)**:
  - Re-architected main process startup to launch the UI window in under 300 milliseconds.
  - Python hybrid runtime boots concurrently in the background with progressive soft retries.
- 🚀 **Keep-Alive Architecture with 0ms Tool Switching**:
  - Core studios run in persistent Keep-Alive containers, eliminating DOM re-renders and GC drops.
  - 120 FPS tool switching that preserves active files and configurations.

---

## 🌟 v1.3.2 Documentation & Protocol Refinement

- 📖 **Official User Manual Released**:
  - Comprehensive bilingual documentation [`USER_MANUAL.md`](USER_MANUAL.md) detailing quick start, core studio guides, shortcuts cheatsheet, and troubleshooting.
- 🌐 **System Browser Delegation**:
  - External links route directly to the user's default browser.
- 🔄 **Dynamic Version Sync**:
  - Settings modal dynamically synchronizes version information with Electron runtime.

---

## 🌟 v1.3.1 Module Streamlining & Focus

- 🧹 **Module Streamlining**:
  - Excised redundant miscellaneous utilities to focus Everyday Utilities on its flagship tools: ID Photo Studio, Artistic QR Code Generator & Scanner, and Article Diff Engine.

---

## 🌟 v1.3.0 Full-Stack 60~120 FPS Fluid Performance Engine

- 🏎️ **Chromium GPU Hardware Acceleration**:
  - Enabled `--enable-gpu-rasterization` and `--enable-zero-copy` flags.
- ⚡ **DOM Virtualization & Composited Layers**:
  - Integrated `content-visibility: auto` viewport clipping for batch queues with 50~200+ concurrent jobs.
- 🧊 **React 18 Non-Blocking Concurrent Transitions**:
  - Module navigation wrapped with `React.startTransition` for instant touch response.

---

## 🌟 v1.2.0 Global Shortcuts, Smart Clipboard & Zero-Copy Pipeline

- ⚡ **Global Productivity Shortcuts & Smart Clipboard**:
  - Shortcuts: `Ctrl + Enter` (Run), `Ctrl + S` (Quick save), `Ctrl + 1~5` (Switch tabs), `Ctrl + ,` (Preferences), `Ctrl + /` (Shortcuts cheat sheet).
  - Global Smart Clipboard (`Ctrl + V`): Paste copied images anywhere to route into appropriate studios.
- 🔗 **Zero-Copy Tool Chaining & Data Pipeline**:
  - In-memory `toolBus` enabling **"Send to..."** action menu across tools without intermediate disk saves.
- 🛡️ **Python Backend Self-Healing Supervisor**:
  - Native Electron process supervisor with automatic health probing and crash recovery.

---

## 🌟 v1.1.0 AI Creative Studio Expansion & Offline Security

- 🤖 **AI Magic Studio**:
  - **AI Inpaint Brush**: Dual-algorithm image restoration (Telea / Navier-Stokes).
  - **Dual-Layer Searchable PDF Maker**: High-fidelity OCR text layer embedding via Tesseract.
  - **Audio/Video Subtitle Studio**: Local Voice Activity Detection (VAD) generating SRT/VTT subtitles.
- 📝 **Article & Text Diff**:
  - Dual-column text comparison with inline diff and statistical changes.
- 🎨 **Theme System**:
  - Independent Pure White & Minimalist Dark theme customization.
- 📴 **100% Offline Privacy Guarantee**:
  - Fully functional without internet connection; zero API keys or external server uploads.
