const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const exec = require('node:util').promisify(require('node:child_process').execFile);

const formats = 'wav,mp3,flac,aac,ogg,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,aiff,mpeg,mpegts,ac3,amr,flv,ape';
const maxDecoded = 512 * 1024 * 1024;

async function ffmpeg(input, args, output, signal) {
  signal?.throwIfAborted();
  const exe = require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe')
    .replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  await exec(exe, ['-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
    '-format_whitelist', formats, '-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1',
    ...args, output], { windowsHide: true, timeout: 120000, signal });
}

// Read only the small header of the WAV we just produced, including WAVE_FORMAT_EXTENSIBLE.
async function wavInfo(file, limit, bytesPerSample) {
  const { size } = await file.stat();
  if (size >= limit) throw new Error('解码结果超过 512 MiB，请先分段处理。');
  const header = Buffer.alloc(Math.min(65536, size));
  const { bytesRead } = await file.read(header, 0, header.length, 0);
  let channels;
  for (let i = 12; i + 8 <= bytesRead;) {
    const id = header.toString('ascii', i, i + 4);
    const bytes = header.readUInt32LE(i + 4);
    i += 8;
    if (id === 'fmt ' && i + 16 <= bytesRead) channels = header.readUInt16LE(i + 2);
    if (id === 'data' && channels > 0 && channels <= 32 && bytes > 0 && i + bytes <= size) {
      const frames = bytes / (channels * bytesPerSample);
      if (Number.isInteger(frames)) return { channels, frames, offset: i };
    }
    i += bytes + (bytes % 2);
  }
  throw new Error('未找到完整的有效音轨。');
}

async function withWav({ fileBuffer, filePath, signal }, sampleRate, float, processWav) {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
    throw new Error('采样率无效。');
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xc_audio_'));
  const input = filePath || path.join(dir, 'input');
  const wav = path.join(dir, 'decoded.wav');
  try {
    if (filePath) {
      if (!path.isAbsolute(input) || !(await fs.stat(input)).isFile()) throw new Error('音频文件不可用。');
    } else {
      await fs.writeFile(input, ArrayBuffer.isView(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer), { signal });
    }
    // Keep the same duration budget for 16-bit transcoding and 32-bit editing.
    const limit = float ? maxDecoded : maxDecoded / 2;
    await ffmpeg(input, ['-ar', String(sampleRate), '-acodec', float ? 'pcm_f32le' : 'pcm_s16le',
      '-fs', String(limit)], wav, signal);
    const file = await fs.open(wav, 'r');
    try {
      const info = await wavInfo(file, limit, float ? 4 : 2);
      return await processWav({ ...info, file, wav, dir });
    } finally {
      await file.close();
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function convertFile({ fileBuffer, filePath, signal, format = 'wav', mp3Bitrate = 192 }) {
  const sampleRate = 48000;
  return withWav({ fileBuffer, filePath, signal }, sampleRate, false, async ({ wav, dir, frames, channels }) => {
    let output = wav;
    if (format === 'mp3') {
      if (!Number.isInteger(mp3Bitrate) || mp3Bitrate < 32 || mp3Bitrate > 320) throw new Error('无效的 MP3 比特率');
      output = path.join(dir, 'encoded.mp3');
      await ffmpeg(wav, ['-ac', String(Math.min(2, channels)), '-c:a', 'libmp3lame',
        '-b:a', mp3Bitrate + 'k'], output, signal);
    }
    const buffer = await fs.readFile(output, { signal });
    if (!buffer.length) throw new Error('未生成有效的音频数据。');
    return { buffer, duration: frames / sampleRate, filename: format === 'mp3' ? 'audio.mp3' : 'audio.wav' };
  });
}

async function decodeAudio({ fileBuffer, filePath, signal, sampleRate = 48000 }) {
  return withWav({ fileBuffer, filePath, signal }, sampleRate, true, async ({ channels, frames, offset, file }) => {
    const channelData = Array.from({ length: channels }, () => new Float32Array(frames));
    const blockFrames = Math.min(65536, frames);
    const block = Buffer.allocUnsafe(blockFrames * channels * 4);
    let peak = 0;
    for (let start = 0; start < frames; start += blockFrames) {
      const end = Math.min(start + blockFrames, frames);
      const bytes = (end - start) * channels * 4;
      for (let read = 0; read < bytes;) {
        signal?.throwIfAborted();
        const { bytesRead } = await file.read(block, read, bytes - read, offset + read);
        if (!bytesRead) throw new Error('音频数据提前结束。');
        read += bytesRead;
      }
      offset += bytes;
      let i = 0;
      for (let frame = start; frame < end; frame++) {
        for (const ch of channelData) {
          const value = block.readFloatLE(i);
          ch[frame] = value;
          peak = Math.max(peak, Math.abs(value));
          i += 4;
        }
      }
    }
    return { sampleRate, channelData, normalizationGain: peak > 0.0001 ? 0.98 / peak : 1 };
  });
}

module.exports = { decodeAudio, convertFile };
