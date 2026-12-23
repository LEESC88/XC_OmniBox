# XC 万象箱项目分析与交接手册

**XC_OmniBox 1.8.0** · 工作区基线 e10caa7 · 核对日期 2026-12-23

适用于产品验收、开发接手和版本发布前检查。本文以当前代码、配置和本地小样本测试为依据。源码中的分支代表可能发生的行为，实际运行验证范围见第 7 节。

## 1. 项目概况

XC 万象箱面向需要频繁处理办公文件和多媒体素材的 Windows 用户。首页把 34 个工具分成 6 类。用户可以把文件拖入工具、预览、调整参数、导出，也可以在支持的工具之间直接传递结果。典型工作流包括把扫描件做成可搜索 PDF、把 Markdown 交付为 Word 文档、把多部门表格汇总后按列拆分。

| 交接时最需要知道的事 | 实际影响 |
|---|---|
| 桌面程序由 Electron 承载，生产界面是 Next.js 静态导出 | 正常启动无需单独运行 Python 服务或 Next.js 服务器。仅开浏览器无法验收原生能力 |
| 耗时计算已移至 Electron 后台线程 | 文档与表格共用一条队列，图像、音频、文件、OCR、日常工具独立排队。前端保留输入、进度、预览和试听 |
| Word 转 PDF 依赖桌面版 Word 或 WPS | 60 秒超时或导出失败时报告错误。关闭简化文字备用输出，防止将部分内容误当成全文 |
| 目录整理可以移动原件，查重可以移入回收站 | 首次验收使用复制出的临时目录，先检查计划和保留项 |
| 构建及回归 | npm run typecheck、npm test、npm run build:frontend 分别执行类型、服务和生产构建检查 |

### 仓库地图

按工作区 JS、TS、TSX、CSS 文件统计，三个目录共 79 个文件、39776 行，含注释和空行，不含测试和构建产物。

| 位置 | 文件 / 行数 | 职责与阅读入口 |
|---|---:|---|
| [frontend/src](../frontend/src) | 60 / 28814 | [首页](../frontend/src/app/page.tsx) 定义导航与路由，components 放工具界面，lib 放调用封装、队列和共享逻辑 |
| [electron](../electron) | 16 / 10555 | [主进程](../electron/main.js)、[预加载桥](../electron/preload.js)、[IPC 注册](../electron/ipcHandlers.js)、[更新器](../electron/updater.js) 和后台线程与服务模块 |
| [scripts](../scripts) | 3 / 407 | 启动开发环境、清理本地安装包、发布 GitHub Release |
| [resources](../resources)、[assets](../assets) | 未计入 | 安装图标与项目素材，实际打包范围看根清单 |
| [Procedure](../Procedure)、[docs](.) | 未计入 | 构建流程资料、文档样例、[已有架构图](architecture.html)。Procedure 下的 Python 脚本用于资料制作 |

按功能排查可先看首页路由，再查文末 IPC 索引和 [后台任务调度](../electron/services/taskWorker.js)。

## 2. 产品功能与验收重点

计数依据为 [page.tsx 工具清单](../frontend/src/app/page.tsx#L132) 的首页条目。按分类计数，图片和音频各有一个 convert。子操作、隐藏方法和内部接口不单独计数。

| 分类 | 数量 | 用户入口 | 建议验收样例 |
|---|---:|---|---|
| [PDF](../frontend/src/components/PdfToolbox.tsx) | 11 | PDF 转 Word、Word 转 PDF、图片转 PDF、合并、拆分、页面整理、水印、压缩、密码保护与解除、原位文字编辑、可搜索 PDF | 混合横竖页、扫描页、中英文字体、受密码保护的自有样本。核对顺序、页数、文本可选性和水印位置 |
| [文档](../frontend/src/components/DocumentToolbox.tsx) | 3 | Markdown 转 Word、Office 媒体提取、图片文字识别 | 标题层级、代码块、公式、跨页表格、重复图片与倾斜扫描件 |
| [表格](../frontend/src/components/SpreadsheetToolbox.tsx) | 3 | 合并、按列拆分、表格编码修复 | 异构表头、空值、前导零、长编号、引号内逗号和多工作表 |
| [图片](../frontend/src/components/ImageToolbox.tsx) | 6 | 压缩、HEIC 转换、格式转换、尺寸调整、清除 EXIF、水印 | 带方向信息的手机照片、透明 PNG、真实 HEIC、目标大小无法满足的图片 |
| [音频](../frontend/src/components/AudioToolbox.tsx) | 6 | 裁剪、转码、合并、提取音频、音量、变速 | 不同采样率和声道、片段边界、静音与峰值。复听开头结尾并核对时长 |
| [日常](../frontend/src/components/DailyToolbox.tsx) | 5 | 证件照、文件整理、重复文件、二维码、文本对比 | 同名异内容、异名同内容、中文路径、二维码往返、仅空白不同的文本 |

[AiToolbox](../frontend/src/components/AiToolbox.tsx) 被文档和 PDF 两个页面复用，分别承载 OCR 和可搜索 PDF。金额大写、身份证解析等虽有服务方法，未列为独立首页工具。

## 3. 运行架构与接口

~~~text
开发时 localhost 端口                     安装后 app://localhost/index.html
              ↘                          ↙
             page.tsx → Toolbox → Studio / 设置面板
                   ↓                 ↔ toolBus / 批量队列
           lib/api.ts 或各类 Processor
                   ↓ window.electronAPI
      preload.js → ipcRenderer.invoke → ipcMain.handle
                   ↓                         ↑ task:progress
         ipcHandlers.js → services → 文件、内存、Office COM
         main.js → 设置、托盘、目录选择、静态资源
         updater.js → 更新检测、下载、重启安装
~~~

1. **启动。** [根清单](../package.json) 指向 electron/main.js。开发时读取 XC_DEV_PORT，默认 3000。生产时通过自定义 app 协议读取 frontend/out。窗口关闭与最小化受托盘设置影响。
2. **调用。** BrowserWindow 关闭 nodeIntegration，开启 contextIsolation。preload 通过 contextBridge 暴露具名方法和通用 invoke。前端 [api.ts](../frontend/src/lib/api.ts) 将带 error 的返回值转换成异常，在缺少桌面桥时拒绝原生调用。其他 Processor 有自己的封装，行为需逐个确认。
3. **计算。** 主进程只接收固定注册的处理方法，再向工作线程发送任务。每条队列串行运行，异常退出后下一次调用重建线程。设置、回收站和目录选择等继续使用主进程的 Electron API。
4. **结果。** 转换通常返回 buffer、filename 和可选统计字段，前端将结果包装成 Blob 用于预览、下载或转交。批量保存经 files:save-batch 写盘。部分长任务通过 task:progress 向发起窗口发送进度。
5. **协作。** [toolBus](../frontend/src/lib/toolBus.ts) 传递目标和载荷，首页订阅后切换工具。[批量队列](../frontend/src/lib/batchQueueManager.ts) 默认并发 3，限制在 1–6。取消时未开始的项可标为 cancelled，汇总时与错误一起计入失败。批量队列的取消与后台单个任务的取消分开处理，具体范围见第五步。

### 常用调用契约

| 通道 | 主要输入 | 输出或注意事项 |
|---|---|---|
| document:merge-pdfs | files 数组，每项含 name、buffer，至少两份 | 按文件和页顺序复制，返回 buffer、filename，支持进度 |
| document:pdf-to-word | fileBuffer、fileName、startPage、endPage、mode | 关注返回的 engine，可能与请求模式不同 |
| spreadsheet:merge | files、mode、appendSourceCol、deduplicate、headerRowIndex、targetSheetName | headers、columnCount、totalMergedRows、buffer、filename 等。列统计按业务表头计算 |
| audio:export | sampleRate、channels、channelData、format、filename、mp3Bitrate | 每个声道一组 Float32Array，输出 WAV 或 MP3 的 buffer 和 filename |
| files:save-batch | files 中每项含 name、buffer，可传 targetFolder | success、folder、count、openFolderAfterExport。返回值没有逐文件最终路径 |

共 79 个 ipcMain.handle 请求注册项，另有 task:state、task:progress、app:update-status 等推送事件。

## 4. 核心处理路径

### 4.1 PDF 与 Office

| 场景 | 代码行为 | 使用建议 |
|---|---|---|
| PDF 转可编辑 Word | [分流逻辑](../electron/services/documentService.js#L856) 默认 auto 走 [原生版面引擎](../electron/services/pdfToWordEngine.js)，按可编辑、混合、全图片三种情况返回 exact-layout、mixed-layout 或 page-image。word-com 尝试本机 Word，未成功则回到版面引擎 | 需要继续编辑时重点核对段落、表格、换行和字体。记录实际 engine |
| PDF 转图片版 Word | image 走 page-image，将整页作为图像放入 DOCX | 适合保留视觉布局，页内文字不能像普通段落那样直接编辑 |
| Word 转 PDF | [Office 服务](../electron/services/officeService.js) 异步调用 PowerShell，Word 优先，WPS 备用，最多 60 秒。解析 PDF 并检查非空页数 | COM 注册状态每 5 分钟刷新一次。注册存在不保证授权、弹窗和文档内容均正常，交付仍需检查最后一段 |
| PDF 压缩 | [compressPdf](../electron/services/documentService.js#L480) 重新保存对象流，若候选文件没有变小则保留原始字节 | 扫描图占主体的 PDF 可能大小不变。验收记录原始和输出大小 |
| 原位文字编辑 | [inspectPdfText](../electron/services/documentService.js#L1148) 默认 dpi 120、maxPages 50，获取文字与布局，再由 applyPdfTextPatches 应用修改 | 检查跨行、缺字、字号与遮盖效果。对超过 50 页的样本确认调用方传参 |
| Markdown 转 Word | [解析器](../electron/services/markdownToDocxEngine.js#L692) 生成结构树，结合模板、编号、表格列宽和格式生成 DOCX。前端有独立富文本预览 | 预览与导出使用不同渲染路径，交付前用 Office 打开成品检查分页、公式和代码 |

### 4.2 OCR、图片与音频

- **可搜索 PDF** 由 [OCR 后台服务](../electron/services/ocrService.js) 读取随包字库，识别文字和坐标，再由文档服务叠加透明文字层。按语言复用引擎，空闲两分钟后释放识别实例。
- **图片** 由 [imageProcessor](../frontend/src/lib/imageProcessor.ts) 读取文件并调用 [imageService](../electron/services/imageService.js)。主要依靠 Sharp 实现旋转校正、尺寸与格式处理，另有 ZIP、OCR 预处理和增强接口。安装包需实测原生模块加载与真实设备拍摄的 HEIC。
- **音频** 由 [媒体解码服务](../electron/services/mediaDecoder.js) 调用 Windows x64 FFmpeg。编辑与转码使用相同采样预算，详见第 7 节，临时文件在 finally 中清理。裁剪、合并、变速、音量、滤镜和导出由 [音频服务](../electron/services/audioService.js) 处理，批量转码直接返回压缩后的文件。

### 4.3 表格与文件操作

- [表格服务](../electron/services/spreadsheetService.js#L77) 按工作表与表头行读取数据。默认 union 保留所有列，交集模式仅留共有列。默认添加来源列，默认不去重。例子中两表分别含 id、a 和 id、b，按并集合并得 id、a、b，按交集只剩 id。检查空列和来源列后再统计总列数。
- 拆分可先用 probeSplitGroups 预览分组，再由 splitSheet 输出。编码修复分为探测和转换两步，可手动覆盖编码和分隔符。财务编号应以字符串样本验证前导零是否保留。
- [文件服务](../electron/services/utilityService.js) 默认扫描深度 10。查重按大小、前 4,096 字节摘要、完整摘要逐步筛选。执行整理时优先重命名，跨设备时复制再删除源文件。批次中途失败时应逐项核实源与目标，避免直接重跑。trashItems 使用系统回收站。
- 文件整理可先生成计划，也有导出整理后 ZIP 的通道。需要保留原件时优先在副本上核对计划和压缩包目录结构。

## 5. 数据存储、联网与排障

| 对象 | 实际位置与行为 | 排查方式 |
|---|---|---|
| 桌面偏好 | Electron userData 下 desktop_config.json。默认最小化到托盘、关闭退出、自动查更新、导出后不打开文件夹、导出路径为空、preferredEngine 为 auto | [main.js 第 55–95 行](../electron/main.js#L55) 读取后与默认值合并。配置文件解析失败时查启动日志 |
| 语言和主题 | 渲染端 localStorage 中的 xc_language、xc_theme、xc_custom_theme 等 | 开发与生产页面来源不同，应分开检查 |
| 批量保存 | 指定目录优先，其次为自定义导出目录、系统下载目录。获取下载目录异常时退到当前工作目录。取文件名 basename，遇重名追加 _(1)、_(2) | 从返回的 folder 定位文件。单项下载可能使用其他流程 |
| 缓存和临时文件 | 设置中的清理针对 userData/temp。Office 转换使用系统临时目录的 xc_w2p_、xc_p2w_ 子目录 | 设置中的大小不能代表全部占用。异常退出后检查系统临时目录 |
| 更新 | 打包环境可自动检查 GitHub 更新，autoDownload 为 false，下载和重启安装有独立通道 | 开发环境跳过检查，正式验收要用安装版 |
| 模型与资源 | 简体、繁体、英文和日文字库作为本机依赖安装，初始化按需写入系统临时目录 | 识别模型可离线使用。自动更新需要网络 |

**离线验收方法。** 在新用户环境下断网启动，分别尝试基础图片处理、表格、OCR 和可搜索 PDF。记录首次失败项，联网加载必要资源后再断网复测。区分更新请求、模型下载和文件内容传输。本次未抓包，无法据静态代码承诺全部功能首次离线可用或所有数据绝不外传。

## 6. 开发、构建与发布

### 环境与入口

测试环境为 Windows x64、Node.js 22.20.0、npm 10.9.3。根目录与 frontend 各使用独立依赖清单。当前桌面开发不需要启动 Python 后端。

[开发启动器](../scripts/start-dev.js) 从 3000–3049 查找空闲端口，全部占用时退出，不终止其他进程。特定条件下仍会清理 frontend/.next，请避免并行执行构建和开发命令。

~~~powershell
# 在项目根目录执行。新检出时分别安装依赖
npm.cmd ci
npm.cmd --prefix frontend ci

# 启动桌面开发环境，实际端口以日志为准
npm.cmd run dev:electron
# 浏览器预览可单独运行 npm.cmd run dev
~~~

| 命令 | 用途和副作用 |
|---|---|
| npm.cmd run build:frontend | Next 静态导出到 frontend/out。生产页面由 Electron 提供 |
| npm.cmd run pack | 构建前端并生成未封装安装器的应用目录，可先验证桌面功能 |
| npm.cmd run dist / npm.cmd run dist:fast | 当前两条脚本完全相同，均先构建前端，再运行 electron-builder |
| npm.cmd run release:clean | 按版本保留最近两版，删除匹配的旧 EXE 与 blockmap，执行前备份需保留的版本 |
| npm.cmd run release:publish | 涉及远端正式发布、同名资产替换和本地清理。仅在明确需要发布时使用 |

目标为 Windows x64 NSIS，输出目录 release。当前将工作线程和预编译依赖从 ASAR 解包至独立目录，跳过可选 canvas 的本机构建。引入新原生依赖时需验证 Electron ABI 兼容性。

[发布脚本](../scripts/publish-release.js) 可读取 GH_TOKEN、GITHUB_TOKEN 或 Git 凭据。其打包分支直接调用 electron-builder --win。发布前应重新构建前端并对齐根目录、前端清单、更新日志和安装器版本。逐项核对 EXE、blockmap、latest.yml，脚本可跳过缺失文件并以 draft 为 false 创建或更新发布。完成后从上一版安装环境验证升级。

## 7. 本次验证记录

| 检查 | 样本或口径 | 结果 |
|---|---|---|
| JavaScript 语法 | electron、scripts、tests 下 JS 文件 | 28 个文件全部通过 |
| TypeScript | 前端本地 tsc，--noEmit --incremental false | 退出码 0，0 个类型错误 |
| PDF 合并 | 两个单页空白 PDF，经 mergePdfs 后重新载入 | 共 2 页，最后一次进度 100% |
| Markdown 转 Word | 标题 Sample 与正文 HelloWorld，经 markdownToWord 后解包 | word/document.xml 中找到正文 |
| 表格合并 | 两份 CSV，分别为 id,a 和 id,b，各一行数据 | 并集 3 个业务列，交集 1 个业务列，均为 2 行 |
| CSV 解析 | 带双引号的 a,b 字段 | 保持在同一单元格 |
| WAV 导出 | 8 kHz、单声道、4 个浮点样本，调用 exportAudio | RIFF 标识、8 kHz 头字段和 52 字节长度符合预期 |

[回归测试](../tests/desktop.test.js) 使用临时目录和内存样本。npm test 还覆盖端口、Office 失败、音频、二维码、照片、目录计划与 OCR。独立实机验证经 Word COM 生成 9 页 PDF，并在末页检出 LASTMARK。
语法与类型检查可在根目录复跑。

~~~powershell
git ls-files --cached --others --exclude-standard electron scripts tests | Where-Object { $_ -like '*.js' } | ForEach-Object {
  node --check $_
  if ($LASTEXITCODE -ne 0) { throw $_ }
}
& .\frontend\node_modules\.bin\tsc.cmd -p frontend --noEmit --incremental false
~~~

**Windows x64 目录包。** 前端生产构建成功，30 项回归测试通过。保留 ASAR，electron/services 和 node_modules 解包。通过 [无窗口 Electron 测试](../tests/packaged-smoke.js) 核验 DOCX、PDF 标准字体、Canvas、Sharp、FFmpeg、MP3 和 OCR。该测试未启用签名或安装流程。

### 第三步 · 大文件与内存复测（2026-12-22）

[压力脚本](../tests/large-files.js) 使用合成样本，每种负载启动一个独立 Node 进程，连续执行两次。表内是任务执行期间约每 20 毫秒采样的进程常驻内存（RSS），包括 Node 工作线程，不含 Electron 其他进程和 FFmpeg 子进程。任务结束后再等 1.2 秒取一次读数。未强制垃圾回收，读数受文件缓存、系统内存及采样间隔影响，不能直接推断内存泄漏。

| 负载 | 原两轮峰值 MiB | 修复后两轮峰值 MiB | 第二轮结束后 MiB，原 → 新 |
|---|---:|---:|---:|
| 本地 WAV 转 MP3，5 分钟、48 kHz 双声道 | 405 / 539 | 47 / 55 | 207 → 55 |
| 相同 WAV，普通调用保留输入副本 | 405 / 539 | 204 / 307 | 207 → 271 |
| 相同 WAV，模拟 IPC 移交内存输入 | 405 / 539 | 102 / 166 | 207 → 166 |
| 本地 WAV 解码到浮点采样数组 | 493 / 656 | 163 / 273 | 548 → 163 |
| 合并两份各 3 万行、8 列的 CSV 到 XLSX | 415 / 552 | 327 / 362 | 552 → 83 |
| 6,000 × 4,000 纯色 JPEG 转 WebP | 178 / 178 | 176 / 177 | 65 → 63 |
| 两份各 250 页的简单文字 PDF 合并 | 148 / 149 | 145 / 152 | 148 → 153 |

原音频实现统一传入内存。新版本的本地文件走预加载桥，由 Electron 从用户选择的 File 获取路径，通用 invoke 不接受 audio:local。内存生成的文件仍需传入字节，测试中第二轮结束后的读数高于原版。普通 runTask 保留调用者输入，另测 runIpcTask 移交字节所有权后的峰值。后者未计入从渲染进程到主进程的初次复制。图片和 PDF 峰值接近原版，尚未覆盖真实扫描图集、含大量嵌入字体或超复杂公式的文件。

- **音频** 使用临时 PCM 文件分阶段转码。转码与编辑采用相同采样预算，分别限制 16 位 PCM 约 256 MiB 和浮点 PCM 约 512 MiB。编辑时分块读取，一次最多 65,536 帧。导出 MP3 复用 1,152 帧的缓冲区。25 分钟双声道静音 FLAC 超限测试两次均拒绝返回文件。
- **表格** 每 1,024 行写入密集工作表。工作线程处理表格后，若堆使用量与外部内存之和达到 96 MiB，等待线程退出后再接受下一单。该阈值是回收条件，不是硬性内存上限。输出工作簿仍需驻留内存。
- **验证** [内存回归用例](../tests/memory.test.js) 覆盖去重、来源列、跨块边界、双声道尾帧、原件不变、无效输入和缓冲区所有权。压力脚本每轮使用临时文件，在可用内存不足时停止后续测试。

~~~powershell
foreach ($case in 'local','audio','audio-ipc','decode-local','decode','sheet','image','pdf','limit') {
  node tests/large-files.js $case
  if ($LASTEXITCODE) { throw $case }
}
~~~

### 桌面窗口与并发响应验证（2026-12-22）

[桌面集成测试](../tests/desktop-ui.js) 使用独立用户目录、隐藏窗口和生产页面。六组导航共 34 个入口均可切换，Markdown 导出的 DOCX 正文检查通过。未逐项执行所有工具的业务操作。

在文件输入控件装入 180 秒、48 kHz 单声道静音 WAV（17,280,078 字节），转为 128 kbps MP3，同时提交文本对比。下表取自同一进程，整文件传输先运行，后续本地测试受缓存预热影响。25 毫秒计时器的最大间隔可用于观察调度延迟，不代表可见窗口帧率。

| 场景 | 转码时间 | 提交调用耗时 | 文本对比 | 最大计时间隔 | 浏览器长任务数 |
|---|---:|---:|---:|---:|---:|
| 空闲 5 秒 | — | — | — | 61 ms | 0 |
| 内存输入 | 3,078 ms | 24 ms | 26 ms | 45 ms | 0 |
| 本地文件 1 | 2,100 ms | 2 ms | 1 ms | 38 ms | 0 |
| 本地文件 2 | 2,048 ms | 1 ms | 1 ms | 35 ms | 0 |
| 本地文件 3 | 1,965 ms | <1 ms | 1 ms | 37 ms | 0 |

~~~powershell
& .\node_modules\.bin\electron.cmd tests/desktop-ui.js release/win-unpacked
~~~

本轮窗口未出现早期的 201–260 ms 计时间隔。独立 Node 压力测试中仍偶有超过 100 ms 的采样间隔。退出时仍有 GPU 命令缓冲区状态日志，测试退出码为 0。可见窗口的长期表现、WPS 实机导出、签名安装及升级尚未验证。

### 第四步 · 文档转换质量（2026-12-23）

[自动回归用例](../tests/quality.test.js) 随 `npm.cmd test` 运行。[Office 实机用例](../tests/office-roundtrip.js) 需单独执行 `node tests/office-roundtrip.js`。本次使用合成数据和本机 Microsoft Word，未验证 WPS。

| 功能 | 复现与修复 | 验收范围 |
|---|---|---|
| PDF 转 Word | 修正横向页面宽高、标准字体空白与页码越界。侧向文字旋转页和无文字层的页面保留为图片 | 检查横竖页尺寸、粗体、两张 3 行 2 列表格和图片文字像素。三页样本经自动模式、图片模式分别导出，再由 Word 转 PDF，均为三页。图片页无法直接编辑文字 |
| Word 转 PDF | 导出前重新分页，取得源页数时拒绝页数不足的结果 | 三页样本逐页检出首段中文、表格内容和末段中文。模拟少一页已拦截。页数一致仍需检查字体和版式 |
| PDF 文字编辑 | 按可见裁切区域与页面旋转换算移动位置，拒绝无效页号 | 覆盖 0°、90°、180°、270°。文字以遮盖和叠加方式修改，原始文字仍可能被提取，不适用于脱敏 |
| Excel 合并与拆分 | 统一预览与导出读取逻辑，同名列编号，分组后再处理文件名冲突 | 覆盖 UTF-8 CSV、PK 表头、前导零、18 位文本编号、日期、大小写和非法字符冲突。按值输出，不保证保留公式、样式或宏 |
| Markdown 转 Word | 独占一行的 `<!-- pagebreak -->` 或 `\newpage` 触发分页，合并连续分页并忽略首尾标记，围栏代码中的标记保留 | 检查 DOCX 的重复表头和禁止拆行属性。Word 实测得到两页，第二页包含目标标题与表格末段。预览显示分页位置，最终排版由 Office 决定 |

运行 `node tests/large-files.js sheet` 复测两份各 3 万行的 CSV，两次均输出 6 万行。耗时分别为 1.379 秒和 1.222 秒，进程 RSS 峰值分别为 307 MiB 和 328 MiB。测量只覆盖该样本与本机环境。

最终 Windows x64 测试目录包通过依赖检查。桌面窗口加载用时 3.229 秒，34 个入口均可切换，导出的 DOCX 内容验证通过。两轮本地音频转码期间测得界面采样最大间隔 40 和 37 毫秒。退出时 Chromium 报告一次 GPU 状态异常，进程退出码为 0，仍需在其他显卡环境复测。未签名、安装或发布。

### 第五步 · 全局任务与稳定性（2026-12-23）

[后台队列](../electron/services/taskWorker.js) 按音频、OCR、图像、文件、实用工具、文档六类调度，表格与文档共用队列。每类最多同时处理一项，允许额外等待 32 项。此限制按任务数计算，大文件仍会占用内存。每条队列空闲 120 秒后释放工作线程，后续请求按需重新启动。

[任务面板](../frontend/src/components/TaskStatus.tsx) 在任务持续 500 毫秒后显示。task:state 传递任务编号、服务、方法、状态与可取消标记，只有服务上报进度时才显示百分比。task:cancel 只接受发起窗口自己的任务编号。页面重新加载、窗口销毁或渲染进程退出时清理等待项，尝试停止可取消任务。

| 场景 | 处理规则 |
|---|---|
| 等待中 | 可移出队列，不启动工作线程处理该项 |
| 一般计算 | 从实际启动计时，默认 10 分钟超时。取消或超时后结束对应线程，再处理下一项 |
| 音频转码和解码 | 通知 FFmpeg 停止，等待临时文件清理。单次 FFmpeg 调用仍有 120 秒限制 |
| OCR | 初始化与语言临时文件清理期间不强停，收到 25% 进度后开放取消并开始计时 |
| 文件整理、文件夹批量写入、Office 转换 | 开始后不强制中止。Office 使用自身超时。写盘通过独占创建防止同名覆盖，部分失败仍需检查已写入文件 |
| PDF 与 Word 互转 | 全部失败时可手动重试。中止批次会保留此前成功结果。只有一份成功时按真实文件名下载，多份结果经后端生成 ZIP 并处理重名 |

**复测结果**

- [队列回归](../tests/task-queue.test.js) 验证取消、超时、满载、跨窗口隔离、重新加载、重名 ZIP 和写盘保护。测试中主动取消会在 Electron 控制台显示“任务已取消”调用栈。
- [连续运行](../tests/task-soak.js) 使用 `node tests/task-soak.js`，两分钟完成 207 轮文字比较、Markdown 转 Word 与 500 行表格合并，每 20 轮插入一次无效 PDF 合并。进程 RSS 采样峰值 201 MiB，空闲 125 秒后由 190 MiB 降至 59 MiB，工作线程从 2 个降至 0，重新提交成功。这是短时测试，未覆盖整日运行。
- [桌面回归](../tests/desktop-ui.js) 使用临时配置检查 34 个工具入口、DOCX 正文、运行中取消后再提交、任务面板点击取消排队任务。首轮 4 次转码期间，25 毫秒采样计时器的最大间隔分别为 36、34、33、36 毫秒，均无超过 100 毫秒的间隔。此数据不能代替实际帧率。
- 已取消强制 GPU 参数，使用 Chromium 默认兼容性判断。本机两次桌面复测未再观察到此前退出时的 GPU 状态错误，尚未覆盖其他显卡与驱动。若特定驱动仍出现异常，可在 PowerShell 当前会话设置 `$env:XC_DISABLE_GPU='1'` 后启动 `.\run_desktop_dev.bat` 进行对照，关闭该终端或删除会话变量即可恢复默认。

### 第六步 · 桌面交互与 1.8.0 验收（2026-12-23）

- 1280 像素以下使用抽屉导航。Ctrl+K 聚焦搜索，Esc 清空查询或关闭导航。Ctrl+Enter 与 Ctrl+S 优先查找当前工作区按钮。支持键盘焦点提示、原生控件深色主题和减少动画。
- 生产构建通过。运行 `npm test` 通过 30 项。使用 `electron tests/desktop-ui.js --workspace` 可直接验证工作区生产页面，需先完成 build:frontend。
- Windows x64 目录包通过 34 个导航入口、DOCX 正文、窄窗口焦点、任务取消及恢复、PDF 字体、音频和 OCR 检查。未覆盖每个工具的所有参数组合、所有显卡、WPS 或真实旧版安装覆盖升级。

## 8. 修复记录与后续验证

当前工作区已完成以下修复。后续建议覆盖安装环境与大文件压力场景。

| 顺序 | 依据与影响 | 建议与验收标准 |
|---|---|---|
| 1 | 取消截断式 Word 转 PDF 备用输出 | 已验证无 Office、超时和正常 Word 实机转换，继续覆盖 WPS |
| 2 | 避让启动端口，整理文件逐项显示失败 | 使用临时目录验证跨盘和目标异常 |
| 3 | 通用 invoke 接受字符串通道，多个文件接口接收路径。现有隔离设置不能替代各接口的业务校验 | 收敛到具名接口或通道白名单，在主进程校验来源、载荷结构、文件大小与操作范围。针对无效参数验证拒绝结果及磁盘无变化 |
| 4 | 音频、OCR、证件照、二维码、文本对比和文件整理已迁入服务层 | 在真实音频上复听滤镜和变速效果，核对证件照尺寸与背景 |
| 5 | 后台线程隔离，Office 异步调用 | 大文件仍可能整体驻留内存，继续测量耗时、内存与排队时间 |
| 6 | 恢复构建类型检查，增加测试，更新中英文说明 | 发布前执行类型检查、测试、构建和桌面验证 |

### 维护时的最短定位路径

| 现象 | 首先检查 | 其次检查 |
|---|---|---|
| 浏览器页面正常，转换按钮报原生引擎未就绪 | 是否通过 Electron 窗口操作 | preload 是否加载、通道是否注册 |
| 安装后白屏，开发时正常 | frontend/out 是否重新生成并随包分发 | app 协议的静态路径、资源类型与 404 |
| PDF 转 Word 布局不同 | 返回的 engine、页码范围、源页是否为扫描图 | 本机字体、Word 可用性及版面引擎 |
| 批量输出找不到 | 返回 folder、count、设置中的导出目录 | 重名后缀、目录写入权限和逐项失败状态 |
| 工具显示完成但输出不符合预期 | 实际进入的服务方法和降级分支 | 前端是否另有同名实现，结果是否来自上一任务 |

## 附录 · IPC 请求索引


以下按通道分组。引用列仅识别静态字符串，动态调用需要额外核对。

### task（1）

| 通道 | 注册位置 | 引用 |
|---|---|---|
| `task:cancel` | [ipcHandlers.js L29](../electron/ipcHandlers.js#L29) | preload.js |

### document（17）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `document:pdf-to-word` | [ipcHandlers.js L67](../electron/ipcHandlers.js#L67) | api.ts |
| `document:word-to-pdf` | [ipcHandlers.js L71](../electron/ipcHandlers.js#L71) | api.ts |
| `document:merge-pdfs` | [ipcHandlers.js L75](../electron/ipcHandlers.js#L75) | api.ts |
| `document:split-pdf` | [ipcHandlers.js L79](../electron/ipcHandlers.js#L79) | api.ts |
| `document:add-watermark` | [ipcHandlers.js L83](../electron/ipcHandlers.js#L83) | api.ts |
| `document:protect-pdf` | [ipcHandlers.js L87](../electron/ipcHandlers.js#L87) | api.ts |
| `document:unlock-pdf` | [ipcHandlers.js L91](../electron/ipcHandlers.js#L91) | api.ts |
| `document:compress-pdf` | [ipcHandlers.js L95](../electron/ipcHandlers.js#L95) | api.ts |
| `document:images-to-pdf` | [ipcHandlers.js L99](../electron/ipcHandlers.js#L99) | api.ts |
| `document:organize-pdf` | [ipcHandlers.js L103](../electron/ipcHandlers.js#L103) | api.ts |
| `document:render-pdf-pages` | [ipcHandlers.js L107](../electron/ipcHandlers.js#L107) | api.ts |
| `document:searchable-pdf` | [ipcHandlers.js L111](../electron/ipcHandlers.js#L111) | 待核对 |
| `document:extract-media` | [ipcHandlers.js L115](../electron/ipcHandlers.js#L115) | OfficeMediaExtractStudio.tsx、api.ts |
| `document:inspect-pdf-for-edit` | [ipcHandlers.js L119](../electron/ipcHandlers.js#L119) | api.ts |
| `document:apply-text-patches` | [ipcHandlers.js L123](../electron/ipcHandlers.js#L123) | api.ts |
| `document:inspect-markdown` | [ipcHandlers.js L127](../electron/ipcHandlers.js#L127) | api.ts |
| `document:markdown-to-word` | [ipcHandlers.js L131](../electron/ipcHandlers.js#L131) | api.ts |

### image（8）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `image:compress` | [ipcHandlers.js L137](../electron/ipcHandlers.js#L137) | imageProcessor.ts |
| `image:convert` | [ipcHandlers.js L141](../electron/ipcHandlers.js#L141) | api.ts、imageProcessor.ts |
| `image:resize` | [ipcHandlers.js L145](../electron/ipcHandlers.js#L145) | imageProcessor.ts |
| `image:strip-exif` | [ipcHandlers.js L149](../electron/ipcHandlers.js#L149) | imageProcessor.ts |
| `image:watermark` | [ipcHandlers.js L153](../electron/ipcHandlers.js#L153) | imageProcessor.ts |
| `image:bundle-zip` | [ipcHandlers.js L157](../electron/ipcHandlers.js#L157) | imageProcessor.ts |
| `image:ocr-preprocess` | [ipcHandlers.js L161](../electron/ipcHandlers.js#L161) | 待核对 |
| `image:enhance` | [ipcHandlers.js L165](../electron/ipcHandlers.js#L165) | 待核对 |

### spreadsheet（6）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `spreadsheet:probe` | [ipcHandlers.js L170](../electron/ipcHandlers.js#L170) | spreadsheetProcessor.ts |
| `spreadsheet:merge` | [ipcHandlers.js L174](../electron/ipcHandlers.js#L174) | spreadsheetProcessor.ts |
| `spreadsheet:split` | [ipcHandlers.js L178](../electron/ipcHandlers.js#L178) | spreadsheetProcessor.ts |
| `spreadsheet:probe-split` | [ipcHandlers.js L182](../electron/ipcHandlers.js#L182) | spreadsheetProcessor.ts |
| `spreadsheet:probe-encoding` | [ipcHandlers.js L186](../electron/ipcHandlers.js#L186) | api.ts |
| `spreadsheet:convert-encoding` | [ipcHandlers.js L190](../electron/ipcHandlers.js#L190) | api.ts |

### files（9）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `files:scan-folder` | [ipcHandlers.js L195](../electron/ipcHandlers.js#L195) | preload.js |
| `files:organize-execute` | [ipcHandlers.js L199](../electron/ipcHandlers.js#L199) | preload.js |
| `files:show-item-in-folder` | [ipcHandlers.js L203](../electron/ipcHandlers.js#L203) | preload.js |
| `files:trash-items` | [ipcHandlers.js L213](../electron/ipcHandlers.js#L213) | preload.js |
| `files:read-file-hash` | [ipcHandlers.js L217](../electron/ipcHandlers.js#L217) | preload.js |
| `files:save-batch` | [ipcHandlers.js L221](../electron/ipcHandlers.js#L221) | preload.js |
| `files:find-duplicates` | [ipcHandlers.js L233](../electron/ipcHandlers.js#L233) | organizerProcessor.ts |
| `files:generate-organize-plan` | [ipcHandlers.js L237](../electron/ipcHandlers.js#L237) | organizerProcessor.ts |
| `files:export-organized-zip` | [ipcHandlers.js L241](../electron/ipcHandlers.js#L241) | organizerProcessor.ts |

### utility（9）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `utility:text-diff` | [ipcHandlers.js L245](../electron/ipcHandlers.js#L245) | utilityProcessor.ts |
| `utility:photo` | [ipcHandlers.js L249](../electron/ipcHandlers.js#L249) | utilityProcessor.ts |
| `utility:print` | [ipcHandlers.js L250](../electron/ipcHandlers.js#L250) | utilityProcessor.ts |
| `utility:qr-custom` | [ipcHandlers.js L251](../electron/ipcHandlers.js#L251) | utilityProcessor.ts |
| `utility:qr-generate` | [ipcHandlers.js L255](../electron/ipcHandlers.js#L255) | 待核对 |
| `utility:qr-decode` | [ipcHandlers.js L259](../electron/ipcHandlers.js#L259) | utilityProcessor.ts |
| `utility:calc-hash` | [ipcHandlers.js L263](../electron/ipcHandlers.js#L263) | 待核对 |
| `utility:convert-rmb` | [ipcHandlers.js L267](../electron/ipcHandlers.js#L267) | 待核对 |
| `utility:parse-id-card` | [ipcHandlers.js L271](../electron/ipcHandlers.js#L271) | 待核对 |

### ocr（1）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `ocr:recognize` | [ipcHandlers.js L276](../electron/ipcHandlers.js#L276) | aiProcessor.ts |

### audio（12）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `audio:local` | [ipcHandlers.js L277](../electron/ipcHandlers.js#L277) | preload.js |
| `audio:convert` | [ipcHandlers.js L280](../electron/ipcHandlers.js#L280) | audioProcessor.ts |
| `audio:decode` | [ipcHandlers.js L282](../electron/ipcHandlers.js#L282) | audioProcessor.ts |
| `audio:export` | [ipcHandlers.js L285](../electron/ipcHandlers.js#L285) | audioProcessor.ts |
| `audio:trim` | [ipcHandlers.js L289](../electron/ipcHandlers.js#L289) | audioProcessor.ts |
| `audio:concat` | [ipcHandlers.js L293](../electron/ipcHandlers.js#L293) | audioProcessor.ts |
| `audio:adjust-volume` | [ipcHandlers.js L297](../electron/ipcHandlers.js#L297) | audioProcessor.ts |
| `audio:change-speed` | [ipcHandlers.js L301](../electron/ipcHandlers.js#L301) | audioProcessor.ts |
| `audio:enhance-voice` | [ipcHandlers.js L305](../electron/ipcHandlers.js#L305) | audioProcessor.ts |
| `audio:reverse` | [ipcHandlers.js L309](../electron/ipcHandlers.js#L309) | 待核对 |
| `audio:extract-karaoke` | [ipcHandlers.js L313](../electron/ipcHandlers.js#L313) | 待核对 |
| `audio:extract-peaks` | [ipcHandlers.js L317](../electron/ipcHandlers.js#L317) | audioProcessor.ts |

### backend（2）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `backend:check-health` | [ipcHandlers.js L322](../electron/ipcHandlers.js#L322) | preload.js |
| `backend:restart` | [ipcHandlers.js L326](../electron/ipcHandlers.js#L326) | preload.js |

### app（5）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `app:open-external` | [main.js L309](../electron/main.js#L309) | preload.js |
| `app:check-for-updates` | [updater.js L90](../electron/updater.js#L90) | preload.js |
| `app:start-download` | [updater.js L102](../electron/updater.js#L102) | preload.js |
| `app:quit-and-install` | [updater.js L111](../electron/updater.js#L111) | preload.js |
| `app:get-version` | [updater.js L115](../electron/updater.js#L115) | preload.js |

### settings（9）

| 通道 | 注册行 | 前端引用或具名桥接 |
|---|---|---|
| `settings:get-config` | [main.js L315](../electron/main.js#L315) | preload.js |
| `settings:get-default-path` | [main.js L326](../electron/main.js#L326) | preload.js |
| `settings:set-config` | [main.js L334](../electron/main.js#L334) | preload.js |
| `settings:select-folder` | [main.js L339](../electron/main.js#L339) | preload.js |
| `settings:open-path` | [main.js L358](../electron/main.js#L358) | preload.js |
| `settings:get-cache-size` | [main.js L372](../electron/main.js#L372) | preload.js |
| `settings:clear-cache` | [main.js L381](../electron/main.js#L381) | preload.js |
| `settings:get-autostart` | [main.js L387](../electron/main.js#L387) | preload.js |
| `settings:set-autostart` | [main.js L395](../electron/main.js#L395) | preload.js |
