# XC OmniBox 1.8.0 user guide

[简体中文](USER_MANUAL.md) · [Overview](README.md) · [Release history](CHANGELOG.md)

## Install and update

1. On Windows x64, download the EXE starting with `XC_OmniBox-Setup-` from [GitHub Releases](https://github.com/LEESC88/XC_OmniBox/releases/latest). The updater handles the blockmap and latest.yml.
2. Choose an installation folder in the wizard. Existing users can check for updates in Settings. Save pending results before installing.
3. Press **Ctrl+K** to find a tool. Drop in a file, review the options, run the action and export the result. Keep the original and try a separate output folder first.

## Navigation

Below 1280 pixels, use the top-left menu to open navigation. Esc clears the search, then closes the drawer.

| Shortcut | Action |
|---|---|
| Ctrl+1 / 2 / 3 | PDF, documents, spreadsheets |
| Ctrl+4 / 5 / 6 | Images, audio, utilities |
| Ctrl+Enter / Ctrl+S | Run the current action or save its result where supported |
| Ctrl+/ or Ctrl+, | Show shortcuts or open Settings |

## Common workflows

### PDF and Office

- **PDF to Word**. Start with the default mode for editable text. Sideways text and pages without a text layer may be preserved as images. Choose image mode for visual fidelity. Check page count, fonts, tables and the last paragraph.
- **Word to PDF**. Open the source in desktop Word or compatible WPS first. If the export reports missing pages, check print layout, fonts and page breaks before retrying. This release was tested with Microsoft Word.
- **PDF text editing**. Preview the position on cropped or rotated pages and reopen the output to check alignment. Original text can remain searchable under an overlay. Do not use overlays for redaction.
- **Markdown to Word**. Paste content, select a template and preview the result. Put `<!-- pagebreak -->` or `\newpage` on its own line between sections. Leading and trailing markers are ignored, repeated markers collapse, and fenced code stays literal.
- **OCR and media extraction**. Pick the matching language and check names and numbers before export. When extracting Office media, check the file count and contents.

### Spreadsheets

Choose the sheet and header row, then decide whether to keep all columns or only shared ones. Preview split groups and compare codes such as 001 and 1. Store long IDs as text in the source. Digits already rounded by Excel cannot be recovered. Exports preserve values and may omit formulas, formatting and macros.

### Images, audio and files

- Test compression and resizing on one image. Check clarity, transparency and format before processing a batch.
- Trim, merge, extract, convert, adjust volume or change speed. Listen before exporting. Split very long recordings if decoding exceeds the limit. Compressed size is a poor guide to decoded memory use.
- Review destinations and conflicting names before organizing files. Confirm which duplicate to keep. After an interrupted move, check both folders before retrying.

## Progress, cancellation and export

The status panel appears after about half a second. Switching tools leaves jobs running. Queued jobs can be cancelled. For active jobs, look for a Cancel button. Let Office conversions and file writes finish.

Download multiple PDF or Word results as a ZIP or save them to a folder. A single successful conversion downloads as its original document type. Save completed results before retrying failed files. If folder export fails, check for partial output first.

## Settings & Customization

Access preferences via the sidebar or `Ctrl + ,`:

- **Window & System**: Toggle minimize-to-tray and close-to-tray behaviors; manage auto-launch on startup.
- **Files & Storage**: Configure default export directory, auto-reveal exported files in Windows Explorer, and clean temporary cache.
- **Appearance & Themes**: Dark/Light mode switching, high-contrast color palettes, and custom UI system fonts.
- **About & Updates**: View current version, trigger update checks, and open the official GitHub repository and user manual in your default system browser (Chrome/Edge).

---

## Troubleshooting

File processing runs locally. Checking for updates, downloading them and following external links require a connection. Use the desktop window for native tools. When [reporting a problem](https://github.com/LEESC88/XC_OmniBox/issues), include the version, steps and error message. Omit sensitive files.
