const { createCanvas, loadImage } = require('@napi-rs/canvas');
const QRCode = require('qrcode');
const { diffLines, diffWordsWithSpace } = require('diff');

const ID_SPECS = {
  ONE_INCH: { width: 295, height: 413 },
  TWO_INCH: { width: 413, height: 579 },
  SMALL_TWO: { width: 390, height: 567 },
};

function loadImageFromFile(bytes) {
  return loadImage(Buffer.from(bytes));
}

async function compressCanvasToTargetKb(canvas, targetKb = 0) {
    if (!targetKb || targetKb <= 0) {
        const blob = await canvas.encode('jpeg', Math.round(0.95 * 100));
        return {
            blob,
            size: blob.length,
            quality: 0.95
        };
    }
    const targetBytes = targetKb * 1024;
    let minQ = 0.05;
    let maxQ = 0.98;
    let bestBlob = null;
    let bestQuality = 0.85;
    for(let i = 0; i < 7; i++){
        const q = (minQ + maxQ) / 2;
        const blob = await canvas.encode('jpeg', Math.round(q * 100));
        bestBlob = blob;
        bestQuality = q;
        if (blob.length > targetBytes) {
            maxQ = q;
        } else {
            minQ = q;
        }
    }
    return {
        blob: bestBlob,
        size: bestBlob.length,
        quality: +bestQuality.toFixed(2)
    };
}
async function replacePhotoBackground(file, targetBgHex, tolerance = 30, feather = 15, spec, targetKb) {
    const img = await loadImageFromFile(file);
    const canvas = createCanvas(1, 1);
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法初始化画布");
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const samples = [
        [
            0,
            0
        ],
        [
            canvas.width - 1,
            0
        ],
        [
            0,
            Math.min(20, canvas.height - 1)
        ],
        [
            canvas.width - 1,
            Math.min(20, canvas.height - 1)
        ]
    ];
    let bgR = 0, bgG = 0, bgB = 0;
    for (const [sx, sy] of samples){
        const idx = (sy * canvas.width + sx) * 4;
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
    }
    bgR /= samples.length;
    bgG /= samples.length;
    bgB /= samples.length;
    const parseHex = (hex)=>{
        const c = hex.replace("#", "");
        return [
            parseInt(c.substring(0, 2), 16),
            parseInt(c.substring(2, 4), 16),
            parseInt(c.substring(4, 6), 16)
        ];
    };
    const [targR, targG, targB] = parseHex(targetBgHex);
    const w = canvas.width;
    const h = canvas.height;
    const safeFeather = Math.max(1, feather);
    const maxThreshold = tolerance + safeFeather;
    const distArr = new Float32Array(w * h);
    const isBgVisited = new Uint8Array(w * h);
    for(let i = 0, p = 0; i < data.length; i += 4, p++){
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        distArr[p] = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
    }
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    for(let x = 0; x < w; x++){
        const topIdx = x;
        if (distArr[topIdx] < maxThreshold && !isBgVisited[topIdx]) {
            isBgVisited[topIdx] = 1;
            queue[tail++] = topIdx;
        }
        const bottomIdx = (h - 1) * w + x;
        if (distArr[bottomIdx] < maxThreshold && !isBgVisited[bottomIdx]) {
            isBgVisited[bottomIdx] = 1;
            queue[tail++] = bottomIdx;
        }
    }
    for(let y = 0; y < h; y++){
        const leftIdx = y * w;
        if (distArr[leftIdx] < maxThreshold && !isBgVisited[leftIdx]) {
            isBgVisited[leftIdx] = 1;
            queue[tail++] = leftIdx;
        }
        const rightIdx = y * w + (w - 1);
        if (distArr[rightIdx] < maxThreshold && !isBgVisited[rightIdx]) {
            isBgVisited[rightIdx] = 1;
            queue[tail++] = rightIdx;
        }
    }
    while(head < tail){
        const curr = queue[head++];
        const cx = curr % w;
        const cy = Math.floor(curr / w);
        if (cy > 0) {
            const up = curr - w;
            if (!isBgVisited[up] && distArr[up] < maxThreshold) {
                isBgVisited[up] = 1;
                queue[tail++] = up;
            }
        }
        if (cy < h - 1) {
            const down = curr + w;
            if (!isBgVisited[down] && distArr[down] < maxThreshold) {
                isBgVisited[down] = 1;
                queue[tail++] = down;
            }
        }
        if (cx > 0) {
            const left = curr - 1;
            if (!isBgVisited[left] && distArr[left] < maxThreshold) {
                isBgVisited[left] = 1;
                queue[tail++] = left;
            }
        }
        if (cx < w - 1) {
            const right = curr + 1;
            if (!isBgVisited[right] && distArr[right] < maxThreshold) {
                isBgVisited[right] = 1;
                queue[tail++] = right;
            }
        }
    }
    for(let p = 0; p < w * h; p++){
        if (!isBgVisited[p]) continue;
        const i = p * 4;
        const dist = distArr[p];
        if (dist < tolerance) {
            data[i] = targR;
            data[i + 1] = targG;
            data[i + 2] = targB;
        } else {
            const ratio = (dist - tolerance) / safeFeather;
            data[i] = Math.round(targR * (1 - ratio) + data[i] * ratio);
            data[i + 1] = Math.round(targG * (1 - ratio) + data[i + 1] * ratio);
            data[i + 2] = Math.round(targB * (1 - ratio) + data[i + 2] * ratio);
        }
    }
    ctx.putImageData(imgData, 0, 0);
    let outCanvas = canvas;
    if (spec && (spec.width !== canvas.width || spec.height !== canvas.height)) {
        outCanvas = createCanvas(1, 1);
        outCanvas.width = spec.width;
        outCanvas.height = spec.height;
        const outCtx = outCanvas.getContext("2d");
        if (!outCtx) throw new Error("无法初始化目标规格画布");
        const scale = Math.max(spec.width / canvas.width, spec.height / canvas.height);
        const sw = spec.width / scale;
        const sh = spec.height / scale;
        const sx = (canvas.width - sw) / 2;
        const sy = Math.max(0, (canvas.height - sh) * 0.2);
        outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, spec.width, spec.height);
    }
    const { blob, size, quality } = await compressCanvasToTargetKb(outCanvas, targetKb || 0);
    return {
        blob,
        size,
        quality,
        width: outCanvas.width,
        height: outCanvas.height
    };
}
async function generatePrintSheet(photoBlob, spec) {
    const photo = await loadImageFromFile(photoBlob);
    const sheetW = 1200;
    const sheetH = 1800;
    const canvas = createCanvas(1, 1);
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法初始化相纸画布");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, sheetW, sheetH);
    const pw = spec.width;
    const ph = spec.height;
    const footerH = 60;
    const effectiveH = sheetH - footerH;
    const minGap = 20;
    let cols = Math.max(1, Math.floor((sheetW - minGap) / (pw + minGap)));
    let rows = Math.max(1, Math.floor((effectiveH - minGap) / (ph + minGap)));
    if (spec.width === ID_SPECS.ONE_INCH.width && spec.height === ID_SPECS.ONE_INCH.height) {
        cols = 3;
        rows = 3;
    } else if (spec.width === ID_SPECS.TWO_INCH.width && spec.height === ID_SPECS.TWO_INCH.height) {
        cols = 2;
        rows = 2;
    } else if (spec.width === ID_SPECS.SMALL_TWO.width && spec.height === ID_SPECS.SMALL_TWO.height) {
        cols = 2;
        rows = 2;
    }
    while(cols * pw > sheetW - 20 && cols > 1){
        cols--;
    }
    while(rows * ph > effectiveH - 20 && rows > 1){
        rows--;
    }
    const totalPhotosW = cols * pw;
    const totalPhotosH = rows * ph;
    const gapX = Math.max(10, Math.floor((sheetW - totalPhotosW) / (cols + 1)));
    const gapY = Math.max(10, Math.floor((effectiveH - totalPhotosH) / (rows + 1)));
    for(let r = 0; r < rows; r++){
        for(let c = 0; c < cols; c++){
            const x = gapX + c * (pw + gapX);
            const y = gapY + r * (ph + gapY);
            ctx.drawImage(photo, 0, 0, photo.width, photo.height, x, y, pw, ph);
            ctx.strokeStyle = "rgba(180, 180, 180, 0.7)";
            ctx.lineWidth = 1;
            ctx.setLineDash([
                4,
                4
            ]);
            ctx.strokeRect(x, y, pw, ph);
            ctx.setLineDash([]);
            ctx.strokeStyle = "rgba(120, 120, 120, 0.5)";
            const markLen = 8;
            ctx.beginPath();
            ctx.moveTo(x - markLen, y);
            ctx.lineTo(x, y);
            ctx.moveTo(x, y - markLen);
            ctx.lineTo(x, y);
            ctx.moveTo(x + pw, y + ph);
            ctx.lineTo(x + pw + markLen, y + ph);
            ctx.moveTo(x + pw, y + ph);
            ctx.lineTo(x + pw, y + ph + markLen);
            ctx.stroke();
        }
    }
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`XC_OmniBox · 6寸冲印排版 (${cols * rows}张 ${spec.name}) · 300 DPI 打印级冲印相纸`, sheetW / 2, sheetH - 30);
    const resultBlob = await canvas.encode('jpeg', Math.round(0.98 * 100));
    return {
        blob: resultBlob,
        filename: `6inch_print_sheet_${spec.name.replace(/\s+/g, "")}_${cols * rows}pcs.jpg`
    };
}
function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [
        parseInt(h.substring(0, 2), 16),
        parseInt(h.substring(2, 4), 16),
        parseInt(h.substring(4, 6), 16)
    ];
}
function lerpColor(c1, c2, t) {
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
    return `rgb(${r},${g},${b})`;
}
async function generateCustomQrCode(options) {
    const size = options.size || 512;
    const fgColor = options.fgColor || "#000000";
    const bgColor = options.bgColor || "#FFFFFF";
    const dotStyle = options.dotStyle || "square";
    const margin = options.margin ?? 2;
    const borderWidth = options.borderWidth ?? 0;
    const borderColor = options.borderColor || fgColor;
    const borderRadius = Math.max(0, options.borderRadius ?? 0);
    const ecLevel = options.logoFile ? "H" : options.errorCorrection || "M";
    const qrData = QRCode.create(options.text, {
        errorCorrectionLevel: ecLevel
    });
    const modules = qrData.modules;
    const moduleCount = modules.size;
    const data = modules.data;
    const canvas = createCanvas(1, 1);
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法初始化二维码画布");
    const totalModules = moduleCount + margin * 2;
    const moduleSize = size / totalModules;
    const offsetX = margin * moduleSize;
    const offsetY = margin * moduleSize;
    if (borderRadius > 0) {
        ctx.beginPath();
        ctx.roundRect(0, 0, size, size, borderRadius);
        ctx.fillStyle = bgColor;
        ctx.fill();
        ctx.save();
        ctx.clip();
    } else {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, size, size);
    }
    const useGradient = options.gradient && options.gradientColor;
    let fgRgb = null;
    let gradRgb = null;
    if (useGradient) {
        fgRgb = hexToRgb(fgColor);
        gradRgb = hexToRgb(options.gradientColor);
    }
    for(let row = 0; row < moduleCount; row++){
        for(let col = 0; col < moduleCount; col++){
            const isDark = data[row * moduleCount + col];
            if (!isDark) continue;
            const x = offsetX + col * moduleSize;
            const y = offsetY + row * moduleSize;
            if (useGradient && fgRgb && gradRgb) {
                const t = (row + col) / (2 * (moduleCount - 1));
                ctx.fillStyle = lerpColor(fgRgb, gradRgb, t);
            } else {
                ctx.fillStyle = fgColor;
            }
            const isFinder = row < 7 && col < 7 || row < 7 && col >= moduleCount - 7 || row >= moduleCount - 7 && col < 7;
            if (isFinder || dotStyle === "square") {
                // Adjacent modules share an integer edge to avoid anti-aliased seams.
                const left = Math.round(x);
                const top = Math.round(y);
                ctx.fillRect(left, top, Math.round(x + moduleSize) - left, Math.round(y + moduleSize) - top);
            } else {
                const gap = moduleSize * 0.05;
                const drawSize = moduleSize - gap;
                if (dotStyle === "dot") {
                    const radius = drawSize / 2;
                    ctx.beginPath();
                    ctx.arc(x + moduleSize / 2, y + moduleSize / 2, radius, 0, Math.PI * 2);
                    ctx.fill();
                } else if (dotStyle === "rounded") {
                    const r = drawSize * 0.35;
                    ctx.beginPath();
                    ctx.roundRect(x + gap / 2, y + gap / 2, drawSize, drawSize, r);
                    ctx.fill();
                }
            }
        }
    }
    if (borderRadius > 0) {
        ctx.restore();
    }
    if (borderWidth > 0) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = borderWidth;
        const bHalf = borderWidth / 2;
        const bSize = size - borderWidth;
        if (borderRadius > 0) {
            const r = Math.max(0, borderRadius - bHalf);
            ctx.beginPath();
            ctx.roundRect(bHalf, bHalf, bSize, bSize, r);
            ctx.stroke();
        } else {
            ctx.strokeRect(bHalf, bHalf, bSize, bSize);
        }
    }
    if (options.logoFile) {
        const logo = await loadImageFromFile(options.logoFile);
        const logoSize = Math.floor(size * 0.22);
        const lx = (size - logoSize) / 2;
        const ly = (size - logoSize) / 2;
        const pad = 6;
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(lx - pad, ly - pad, logoSize + pad * 2, logoSize + pad * 2, 8);
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,0.1)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(lx, ly, logoSize, logoSize, 6);
        ctx.clip();
        ctx.drawImage(logo, lx, ly, logoSize, logoSize);
        ctx.restore();
    }
    const blob = await canvas.encode('png');
    return {
        dataUrl: 'data:image/png;base64,' + blob.toString('base64'),
        blob
    };
}
function computeTextDiff(oldText, newText, mode = "lines") {
    const changes = mode === "lines" ? diffLines(oldText, newText) : diffWordsWithSpace(oldText, newText);
    let addedCount = 0;
    let removedCount = 0;
    for (const c of changes){
        if (c.added) addedCount += c.count || 1;
        if (c.removed) removedCount += c.count || 1;
    }
    return {
        changes,
        addedCount,
        removedCount
    };
}

module.exports = {
  photo: ({ file, targetBgHex, tolerance, feather, spec, targetKb }) =>
    replacePhotoBackground(file, targetBgHex, tolerance, feather, spec, targetKb),
  print: ({ photoBlob, spec }) => generatePrintSheet(photoBlob, spec),
  qr: generateCustomQrCode,
  diff: ({ text1, text2, mode }) => computeTextDiff(text1, text2, mode),
};
