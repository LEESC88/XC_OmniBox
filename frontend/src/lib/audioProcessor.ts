import { invokeNative } from "./api";

// 获取或复用浏览器 AudioContext
let sharedAudioCtx: AudioContext | null = null;
export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx && typeof window !== "undefined") {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    sharedAudioCtx = new AudioCtxClass();
  }
  return sharedAudioCtx!;
}

// 格式化时间 (秒 -> 00:00.0)
export function formatDuration(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  const mm = mins.toString().padStart(2, "0");
  const ss = secs.toString().padStart(2, "0");
  return `${mm}:${ss}.${tenths}`;
}

interface Pcm {
  sampleRate: number;
  channelData: Float32Array[];
  normalizationGain?: number;
}

const previewGains = new WeakMap<AudioBuffer, number>();
export const previewGain = (buffer: AudioBuffer) => previewGains.get(buffer) ?? 1;

// AudioContext is used only to supply playback buffers to the preview controls.
function playbackBuffer(data: Pcm): AudioBuffer {
  const buffer = getAudioContext().createBuffer(data.channelData.length, data.channelData[0].length, data.sampleRate);
  data.channelData.forEach((samples, i) => buffer.getChannelData(i).set(samples));
  if (data.normalizationGain !== undefined) previewGains.set(buffer, data.normalizationGain);
  return buffer;
}

function pcm(buffer: AudioBuffer): Pcm {
  return {
    sampleRate: buffer.sampleRate,
    channelData: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)),
  };
}

export async function decodeAudioFile(file: Blob) {
  const sampleRate = getAudioContext().sampleRate;
  const local = file instanceof File ? await (window as any).electronAPI?.decodeLocalAudio?.(file, sampleRate) : null;
  return playbackBuffer(local ?? await invokeNative<Pcm>("audio:decode", {
    fileBuffer: await file.arrayBuffer(), sampleRate,
  }));
}

export async function extractAudioPeaks(buffer: AudioBuffer, numPeaks = 300) {
  return (await invokeNative<{ peaks: number[] }>("audio:extract-peaks", {
    channelData: [buffer.getChannelData(0)], numPeaks,
  })).peaks;
}

export async function trimAudioBuffer(buffer: AudioBuffer, startSec: number, endSec: number, fadeInSec = 0, fadeOutSec = 0) {
  return playbackBuffer(await invokeNative<Pcm>("audio:trim", { ...pcm(buffer), startSec, endSec, fadeInSec, fadeOutSec }));
}

export async function concatAudioBuffers(buffers: AudioBuffer[]) {
  return playbackBuffer(await invokeNative<Pcm>("audio:concat", {
    tracks: buffers.map(pcm), sampleRate: buffers[0].sampleRate,
  }));
}

export async function adjustVolumeAndNormalize(buffer: AudioBuffer, volumeGain: number, normalize: boolean) {
  return playbackBuffer(await invokeNative<Pcm>("audio:adjust-volume", { ...pcm(buffer), volumeGain, normalize }));
}

export async function enhanceVoiceClarity(buffer: AudioBuffer, options: {
  filterRumble: boolean; boostPresence: boolean; compressDynamics: boolean;
}) {
  return playbackBuffer(await invokeNative<Pcm>("audio:enhance-voice", { ...pcm(buffer), ...options }));
}

export async function changeAudioSpeed(buffer: AudioBuffer, speed: number) {
  return playbackBuffer(await invokeNative<Pcm>("audio:change-speed", { ...pcm(buffer), speed }));
}

type Format = "wav" | "mp3";
function audioResult(buffer: ArrayBuffer, ext: Format) {
  return { blob: new Blob([buffer], { type: ext === "wav" ? "audio/wav" : "audio/mpeg" }), ext };
}

export async function exportAudioBuffer(buffer: AudioBuffer, format: Format, mp3Bitrate = 192) {
  const result = await invokeNative("audio:export", {
    ...pcm(buffer), channels: buffer.numberOfChannels, format, mp3Bitrate,
  });
  return audioResult(result.buffer, format);
}

export async function convertAudioFile(file: File, format: Format, mp3Bitrate: number) {
  const local = await (window as any).electronAPI?.convertLocalAudio?.(file, format, mp3Bitrate);
  const result = local ?? await invokeNative("audio:convert", { fileBuffer: await file.arrayBuffer(), format, mp3Bitrate });
  return { ...audioResult(result.buffer, format), duration: result.duration as number };
}
