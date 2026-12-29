export interface CompressedMediaResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  wasCompressed: boolean;
  width?: number;
  height?: number;
  durationSeconds?: number;
  durationText?: string;
  bitrateKbps?: number;
  codec?: string;
  format?: string;
}

export interface VideoMetadataInfo {
  durationSeconds: number;
  durationText: string;
  width: number;
  height: number;
}

const MAX_IMAGE_WIDTH = 1280;
const MAX_IMAGE_HEIGHT = 720;
const WEBP_QUALITY = 0.82;
const MAX_BROWSER_VIDEO_BYTES = 500 * 1024 * 1024;
// Skip re-encoding MP4 videos that are already <=720p and under ~1150 kbps
const ALREADY_EFFICIENT_BYTES_PER_SEC = 144 * 1024;

// @ffmpeg/ffmpeg v0.12 spawns a `{ type: "module" }` worker which uses dynamic
// ESM `import(...)`, so it MUST load the `/dist/esm/` build (UMD lacks `default`).
const FFMPEG_CORE_ESM_URLS = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
];

type FfmpegInstance = {
  on: (event: 'progress', cb: (data: { progress: number }) => void) => void;
  off: (event: 'progress', cb: (data: { progress: number }) => void) => void;
  load: (
    config: { coreURL: string; wasmURL: string },
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
  writeFile: (name: string, data: Uint8Array) => Promise<void>;
  exec: (
    args: string[],
    timeout?: number,
    options?: { signal?: AbortSignal },
  ) => Promise<number>;
  readFile: (name: string) => Promise<Uint8Array>;
  deleteFile: (name: string) => Promise<void>;
  terminate: () => void;
};

let ffmpegInstance: FfmpegInstance | null = null;
let ffmpegLoadingPromise: Promise<FfmpegInstance> | null = null;

async function getFfmpegInstance(signal?: AbortSignal): Promise<FfmpegInstance> {
  if (ffmpegInstance) return ffmpegInstance;
  if (ffmpegLoadingPromise) return ffmpegLoadingPromise;

  ffmpegLoadingPromise = (async () => {
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import('@ffmpeg/ffmpeg'),
      import('@ffmpeg/util'),
    ]);
    let lastErr: unknown;
    for (const baseUrl of FFMPEG_CORE_ESM_URLS) {
      try {
        const ff = new FFmpeg();
        const [coreURL, wasmURL] = await Promise.all([
          toBlobURL(`${baseUrl}/ffmpeg-core.js`, 'text/javascript'),
          toBlobURL(`${baseUrl}/ffmpeg-core.wasm`, 'application/wasm'),
        ]);
        await ff.load({ coreURL, wasmURL }, { signal });
        ffmpegInstance = ff as unknown as FfmpegInstance;
        return ffmpegInstance;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr ?? new Error('Could not load video compressor');
  })();

  try {
    return await Promise.race([
      ffmpegLoadingPromise,
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('ffmpeg load timeout')), 90000),
      ),
    ]);
  } catch (err) {
    ffmpegLoadingPromise = null;
    throw err;
  }
}

/**
 * Silently preloads the video optimization engine in the background so uploads
 * start immediately without waiting for WASM initialization.
 */
export function prewarmVideoCompressor(): void {
  if (typeof window === 'undefined') return;
  if (ffmpegInstance || ffmpegLoadingPromise) return;
  void getFfmpegInstance().catch(() => {});
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getVideoMetadata(file: File): Promise<VideoMetadataInfo | null> {
  if (typeof window === 'undefined' || !file.type.startsWith('video/')) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const url = URL.createObjectURL(file);
    let settled = false;

    const finish = (value: VideoMetadataInfo | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), 6000);

    video.onloadedmetadata = () => {
      const dur = video.duration;
      if (Number.isFinite(dur) && dur > 0) {
        finish({
          durationSeconds: dur,
          durationText: formatDurationSeconds(dur),
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
        });
      } else {
        finish(null);
      }
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}

/**
 * Reads a video file's duration locally in the browser using metadata only.
 * Returns formatted duration like "12:34" or "1:05:10", or "" on failure.
 */
export async function getVideoDurationText(file: File): Promise<string> {
  const meta = await getVideoMetadata(file);
  return meta?.durationText ?? '';
}

function replaceExtension(fileName: string, newExt: string): string {
  const idx = fileName.lastIndexOf('.');
  const base = idx > 0 ? fileName.slice(0, idx) : fileName;
  return `${base}.${newExt}`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses raster images in the browser to max 1280x720 WebP (q=0.82, JPEG fallback).
 * Keeps the original file untouched if it's already smaller, SVG, or GIF.
 */
export async function compressImageFile(
  file: File,
  maxWidth = MAX_IMAGE_WIDTH,
  maxHeight = MAX_IMAGE_HEIGHT,
  quality = WEBP_QUALITY,
): Promise<CompressedMediaResult> {
  const originalBytes = file.size;
  const unchanged: CompressedMediaResult = {
    file,
    originalBytes,
    compressedBytes: originalBytes,
    savedPercent: 0,
    wasCompressed: false,
  };

  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    return unchanged;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return unchanged;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    let outMime = 'image/webp';
    let outExt = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      outMime = 'image/jpeg';
      outExt = 'jpg';
    }

    if (!blob || blob.size >= originalBytes) {
      return unchanged;
    }

    const compressedFile = new File([blob], replaceExtension(file.name, outExt), {
      type: outMime,
      lastModified: Date.now(),
    });
    const savedPercent = Math.max(
      0,
      Math.round(((originalBytes - compressedFile.size) / originalBytes) * 100),
    );

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      savedPercent,
      wasCompressed: true,
    };
  } catch {
    return unchanged;
  }
}

/**
 * Pure-JS check for whether an MP4/MOV file has its `moov` metadata atom
 * placed before `mdat` (faststart) within the first 128 KB.
 */
async function hasFastStartMoovAtom(file: File): Promise<boolean> {
  try {
    const headerLen = Math.min(file.size, 128 * 1024);
    if (headerLen < 8) return false;
    const buf = await file.slice(0, headerLen).arrayBuffer();
    const view = new DataView(buf);
    let offset = 0;

    while (offset + 8 <= buf.byteLength) {
      let size = view.getUint32(offset, false);
      const type = String.fromCharCode(
        view.getUint8(offset + 4),
        view.getUint8(offset + 5),
        view.getUint8(offset + 6),
        view.getUint8(offset + 7),
      );

      if (type === 'moov') return true;
      if (type === 'mdat') return false;

      if (size === 1) {
        if (offset + 16 > buf.byteLength) return false;
        const hi = view.getUint32(offset + 8, false);
        const lo = view.getUint32(offset + 12, false);
        size = hi * 4294967296 + lo;
      } else if (size === 0) {
        return false;
      }

      if (!Number.isFinite(size) || size < 8) return false;
      const next = offset + size;
      if (next <= offset) return false;
      offset = next;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Automatically analyzes and optimizes video files silently in the browser:
 * - Skips MP4 files already <=720p, under ~1150 kbps, and faststart (0s overhead)
 * - Instantly stream-copies (`-c copy -movflags +faststart`) already-efficient MP4s missing faststart
 * - Scales >720p to 720p preserving aspect ratio using fast_bilinear, caps to CFR 30fps
 * - Uses `ultrafast` + `-tune fastdecode` + `CRF 24` + audio stream-copy first (with AAC 96k fallback)
 * - Always returns detected metadata so callers never need a separate analysis step
 */
export async function compressVideoFile(
  file: File,
  onProgress?: (pct: number) => void,
  onStatus?: (label: string) => void,
  signal?: AbortSignal,
): Promise<CompressedMediaResult> {
  const originalBytes = file.size;
  const fallbackFormat = detectFormatLabel(file);
  const unchangedBase: CompressedMediaResult = {
    file,
    originalBytes,
    compressedBytes: originalBytes,
    savedPercent: 0,
    wasCompressed: false,
    format: fallbackFormat,
  };

  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('video/') ||
    originalBytes > MAX_BROWSER_VIDEO_BYTES ||
    signal?.aborted
  ) {
    return unchangedBase;
  }

  const meta = await getVideoMetadata(file);
  const srcBitrateKbps =
    meta && meta.durationSeconds > 0
      ? Math.round((originalBytes * 8) / (meta.durationSeconds * 1000))
      : 0;
  const unchanged: CompressedMediaResult = {
    ...unchangedBase,
    width: meta?.width || undefined,
    height: meta?.height || undefined,
    durationSeconds: meta?.durationSeconds || undefined,
    durationText: meta?.durationText || undefined,
    bitrateKbps: srcBitrateKbps || undefined,
    codec: 'H.264',
    format: fallbackFormat,
  };

  const isMp4 =
    file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4');
  const isMp4Container =
    isMp4 ||
    file.type === 'video/quicktime' ||
    file.type === 'video/x-m4v' ||
    /\.(mov|m4v)$/i.test(file.name);
  const alreadyFastStart = isMp4 ? await hasFastStartMoovAtom(file) : false;
  const alreadyEfficient = Boolean(
    meta &&
      meta.durationSeconds >= 2 &&
      isMp4 &&
      meta.width <= 1280 &&
      meta.height <= 720 &&
      originalBytes / meta.durationSeconds <= ALREADY_EFFICIENT_BYTES_PER_SEC,
  );

  // Smart check: skip only when already small, <=720p MP4, AND faststart-ordered
  if (alreadyEfficient && alreadyFastStart) {
    onProgress?.(100);
    return unchanged;
  }

  const remuxOnly = alreadyEfficient && !alreadyFastStart;

  let ff: FfmpegInstance | null = null;
  const inputExt = (file.name.split('.').pop() || 'mp4').replace(/[^a-zA-Z0-9]/g, '');
  const inputName = `in_${Date.now()}.${inputExt || 'mp4'}`;
  const outputName = `out_${Date.now()}.mp4`;

  const progressHandler = ({ progress }: { progress: number }) => {
    if (onProgress && Number.isFinite(progress)) {
      const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
      onProgress(pct);
    }
  };

  const onAbort = () => {
    if (ff) {
      ff.terminate();
      ffmpegInstance = null;
      ffmpegLoadingPromise = null;
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (!ffmpegInstance) {
      onStatus?.('Preparing upload...');
    }
    ff = await getFfmpegInstance(signal);
    if (signal?.aborted) throw new Error('Compression cancelled');

    ff.on('progress', progressHandler);
    onStatus?.('Preparing upload...');

    const { fetchFile } = await import('@ffmpeg/util');
    await ff.writeFile(inputName, await fetchFile(file));
    if (signal?.aborted) throw new Error('Compression cancelled');

    onStatus?.('Uploading video (0%)...');
    const scaleFilter = (() => {
      if (meta && meta.width > 0 && meta.height > 0) {
        const ratio = Math.min(1, 1280 / meta.width, 720 / meta.height);
        const targetW = Math.max(2, Math.floor((meta.width * ratio) / 2) * 2);
        const targetH = Math.max(2, Math.floor((meta.height * ratio) / 2) * 2);
        if (targetW === meta.width && targetH === meta.height && targetW % 2 === 0 && targetH % 2 === 0) {
          return null;
        }
        return `scale=${targetW}:${targetH}:flags=fast_bilinear`;
      }
      return 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=fast_bilinear';
    })();

    const buildEncodeArgs = (copyAudio: boolean): string[] => [
      '-y',
      '-i',
      inputName,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      ...(scaleFilter ? ['-vf', scaleFilter] : []),
      '-vsync',
      'cfr',
      '-r',
      '30',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'fastdecode',
      '-profile:v',
      'main',
      '-level',
      '4.0',
      '-crf',
      '24',
      '-maxrate',
      '1350k',
      '-bufsize',
      '2700k',
      '-g',
      '60',
      '-keyint_min',
      '60',
      '-sc_threshold',
      '0',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '1',
      ...(copyAudio
        ? ['-c:a', 'copy']
        : ['-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '96k']),
      '-movflags',
      '+faststart',
      outputName,
    ];

    let exitCode: number;
    if (remuxOnly) {
      exitCode = await ff.exec(
        [
          '-y',
          '-i',
          inputName,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          outputName,
        ],
        undefined,
        { signal },
      );
    } else if (isMp4Container) {
      // Skip redundant audio re-encoding for MP4/MOV/M4V; fall back to AAC 96k if incompatible
      exitCode = await ff.exec(buildEncodeArgs(true), undefined, { signal });
      if (exitCode !== 0 && !signal?.aborted) {
        exitCode = await ff.exec(buildEncodeArgs(false), undefined, { signal });
      }
    } else {
      exitCode = await ff.exec(buildEncodeArgs(false), undefined, { signal });
    }

    if (exitCode !== 0) {
      console.warn('[video-compress] ffmpeg exited with code:', exitCode);
      return unchanged;
    }

    const outData = await ff.readFile(outputName);
    const outBytes = outData instanceof Uint8Array ? outData : new Uint8Array(outData);
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    const blob = new Blob([copy.buffer], { type: 'video/mp4' });

    // Never discard a +faststart remuxed or converted MP4 when the source wasn't already faststart MP4
    if (blob.size === 0 || (alreadyFastStart && blob.size >= originalBytes)) {
      return unchanged;
    }

    const compressedFile = new File([blob], replaceExtension(file.name, 'mp4'), {
      type: 'video/mp4',
      lastModified: Date.now(),
    });

    // Verify the output MP4 is actually decodable before uploading so broken files never reach storage
    const verifiedMeta = await getVideoMetadata(compressedFile);
    if (!verifiedMeta || verifiedMeta.durationSeconds <= 0 || verifiedMeta.width <= 0 || verifiedMeta.height <= 0) {
      console.warn('[video-compress] compressed output failed playability check; keeping original');
      return unchanged;
    }

    const savedPercent = Math.max(
      0,
      Math.round(((originalBytes - compressedFile.size) / originalBytes) * 100),
    );
    const outBitrateKbps =
      verifiedMeta.durationSeconds > 0
        ? Math.round((compressedFile.size * 8) / (verifiedMeta.durationSeconds * 1000))
        : srcBitrateKbps;
    onProgress?.(100);

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      savedPercent,
      wasCompressed: true,
      width: verifiedMeta.width,
      height: verifiedMeta.height,
      durationSeconds: verifiedMeta.durationSeconds,
      durationText: verifiedMeta.durationText,
      bitrateKbps: outBitrateKbps || undefined,
      codec: remuxOnly ? 'H.264' : 'H.264 (AVC)',
      format: 'MP4',
    };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    console.warn('[video-compress] fallback to original:', err);
    return unchanged;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (ff && ffmpegInstance === ff) {
      ff.off('progress', progressHandler);
      await ff.deleteFile(inputName).catch(() => {});
      await ff.deleteFile(outputName).catch(() => {});
    }
  }
}

export type CompressionQualityMode = 'high_quality' | 'balanced' | 'compact';
export type CompressionResolutionMode = 'original' | '1080p' | '720p';
export type CompressionCodecChoice = 'auto' | 'h264' | 'h265';

export interface VideoAnalysisResult {
  fileName: string;
  fileSizeBytes: number;
  format: string;
  mimeType: string;
  durationSeconds: number;
  durationText: string;
  width: number;
  height: number;
  aspectRatio: string;
  estimatedBitrateKbps: number;
  hasFastStart: boolean;
  recommendedCodec: 'h264' | 'h265';
  recommendationReason: string;
  supportsHevcPlayback: boolean;
}

export interface VideoCompressionOptions {
  qualityMode: CompressionQualityMode;
  resolutionMode: CompressionResolutionMode;
  codec: CompressionCodecChoice;
  twoPass?: boolean;
}

export interface DetailedCompressedVideoResult extends CompressedMediaResult {
  savedBytes: number;
  width: number;
  height: number;
  durationSeconds: number;
  durationText: string;
  compressedBitrateKbps: number;
  originalBitrateKbps: number;
  codecUsed: string;
  format: string;
  twoPassUsed: boolean;
  usedFallbackCodec: boolean;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function formatAspectRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '—';
  const d = gcd(width, height);
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw > 32 || rh > 32) {
    return `${(width / height).toFixed(2)}:1`;
  }
  return `${rw}:${rh}`;
}

function detectFormatLabel(file: File): string {
  const ext = (file.name.split('.').pop() || '').toUpperCase();
  if (ext && ext.length <= 5) return ext;
  const sub = file.type.split('/')[1];
  return sub ? sub.toUpperCase() : 'VIDEO';
}

function checkHevcPlaybackSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const v = document.createElement('video');
    const res = v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"');
    return res === 'probably' || res === 'maybe';
  } catch {
    return false;
  }
}

/**
 * Analyzes an original video file locally without modifying or deleting it.
 */
export async function analyzeVideoFile(file: File): Promise<VideoAnalysisResult> {
  const [meta, hasFastStart] = await Promise.all([
    getVideoMetadata(file),
    file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4')
      ? hasFastStartMoovAtom(file)
      : Promise.resolve(false),
  ]);

  const width = meta?.width ?? 0;
  const height = meta?.height ?? 0;
  const durationSeconds = meta?.durationSeconds ?? 0;
  const durationText = meta?.durationText ?? '0:00';
  const estimatedBitrateKbps =
    durationSeconds > 0
      ? Math.round((file.size * 8) / (durationSeconds * 1000))
      : 0;
  const supportsHevcPlayback = checkHevcPlaybackSupport();

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    format: detectFormatLabel(file),
    mimeType: file.type || 'video/mp4',
    durationSeconds,
    durationText,
    width,
    height,
    aspectRatio: formatAspectRatio(width, height),
    estimatedBitrateKbps,
    hasFastStart,
    recommendedCodec: 'h264',
    recommendationReason:
      'H.264 (AVC High@4.1) ensures smooth instant playback across Android, iOS, and all web browsers.',
    supportsHevcPlayback,
  };
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  mode: CompressionResolutionMode,
): { width: number; height: number; filter: string | null } {
  if (srcW <= 0 || srcH <= 0) {
    if (mode === '720p') {
      return {
        width: 0,
        height: 0,
        filter:
          "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos",
      };
    }
    if (mode === '1080p') {
      return {
        width: 0,
        height: 0,
        filter:
          "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos",
      };
    }
    return {
      width: 0,
      height: 0,
      filter: 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    };
  }

  let maxW = srcW;
  let maxH = srcH;
  if (mode === '1080p') {
    const isPortrait = srcH > srcW;
    maxW = isPortrait ? 1080 : 1920;
    maxH = isPortrait ? 1920 : 1080;
  } else if (mode === '720p') {
    const isPortrait = srcH > srcW;
    maxW = isPortrait ? 720 : 1280;
    maxH = isPortrait ? 1280 : 720;
  }

  const ratio = Math.min(1, maxW / srcW, maxH / srcH);
  const targetW = Math.max(2, Math.floor((srcW * ratio) / 2) * 2);
  const targetH = Math.max(2, Math.floor((srcH * ratio) / 2) * 2);

  if (targetW === srcW && targetH === srcH) {
    return { width: targetW, height: targetH, filter: null };
  }
  return {
    width: targetW,
    height: targetH,
    filter: `scale=${targetW}:${targetH}:flags=lanczos`,
  };
}

function getAdaptiveVideoLimits(
  targetW: number,
  targetH: number,
  qualityMode: CompressionQualityMode,
): { crf: number; audioBitrate: string; maxrateKbps: number; targetKbps: number; preset: string } {
  const pixels = targetW > 0 && targetH > 0 ? targetW * targetH : 1280 * 720;
  let baseMaxrate = 2000;
  let baseTarget = 1400;
  if (pixels > 1920 * 1080) {
    baseMaxrate = 6000;
    baseTarget = 4200;
  } else if (pixels > 1280 * 720) {
    baseMaxrate = 3500;
    baseTarget = 2400;
  } else if (pixels < 854 * 480) {
    baseMaxrate = 1400;
    baseTarget = 950;
  }

  if (qualityMode === 'high_quality') {
    return {
      crf: 20,
      audioBitrate: '160k',
      maxrateKbps: Math.round(baseMaxrate * 1.35),
      targetKbps: Math.round(baseTarget * 1.3),
      preset: 'faster',
    };
  }
  if (qualityMode === 'compact') {
    return {
      crf: 26,
      audioBitrate: '96k',
      maxrateKbps: Math.round(baseMaxrate * 0.72),
      targetKbps: Math.round(baseTarget * 0.68),
      preset: 'superfast',
    };
  }
  return {
    crf: 23,
    audioBitrate: '128k',
    maxrateKbps: baseMaxrate,
    targetKbps: baseTarget,
    preset: 'superfast',
  };
}

/**
 * Compresses a video using quality-preserving adaptive FFmpeg settings.
 * - Preserves the original `File` untouched (never deletes or mutates it).
 * - Supports H.264 (AVC High@4.1) and H.265 (HEVC with automatic fallback to H.264).
 * - Supports optional two-pass encoding for optimal bitrate efficiency.
 * - Writes `+faststart` moov atom and verifies output playability before returning.
 */
export async function compressVideoWithSettings(
  file: File,
  options: VideoCompressionOptions,
  callbacks?: {
    onProgress?: (pct: number) => void;
    onStatus?: (label: string) => void;
    signal?: AbortSignal;
  },
): Promise<DetailedCompressedVideoResult> {
  const { onProgress, onStatus, signal } = callbacks ?? {};
  const originalBytes = file.size;
  if (typeof window === 'undefined') {
    throw new Error('Video compression is only supported in the browser.');
  }
  if (!file.type.startsWith('video/')) {
    throw new Error('Please select a valid video file.');
  }
  if (originalBytes > MAX_BROWSER_VIDEO_BYTES) {
    throw new Error(
      `Browser compression supports files up to ${formatFileSize(MAX_BROWSER_VIDEO_BYTES)}. Please choose a smaller file.`,
    );
  }
  if (signal?.aborted) {
    throw new Error('Compression cancelled');
  }

  onStatus?.('Analyzing source video...');
  const analysis = await analyzeVideoFile(file);
  const dims = computeTargetDimensions(
    analysis.width,
    analysis.height,
    options.resolutionMode,
  );
  const limits = getAdaptiveVideoLimits(
    dims.width || analysis.width,
    dims.height || analysis.height,
    options.qualityMode,
  );

  // Ensure two-pass target bitrate never exceeds 78% of source bitrate
  const sourceKbps = analysis.estimatedBitrateKbps;
  const twoPassTargetKbps =
    sourceKbps > 250
      ? Math.max(350, Math.min(limits.targetKbps, Math.round(sourceKbps * 0.75)))
      : limits.targetKbps;

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inputExt = (file.name.split('.').pop() || 'mp4').replace(/[^a-zA-Z0-9]/g, '');
  const inputName = `in_${stamp}.${inputExt || 'mp4'}`;
  const outputName = `out_${stamp}.mp4`;
  const passLogPrefix = `pass_${stamp}`;
  const passNullOut = `null_${stamp}.mp4`;

  let progressMin = 0;
  let progressMax = 99;
  const progressHandler = ({ progress }: { progress: number }) => {
    if (onProgress && Number.isFinite(progress)) {
      const clamped = Math.max(0, Math.min(1, progress));
      const mapped = Math.round(progressMin + clamped * (progressMax - progressMin));
      onProgress(Math.max(0, Math.min(99, mapped)));
    }
  };

  let ff: FfmpegInstance | null = null;
  const onAbort = () => {
    if (ff) {
      ff.terminate();
      ffmpegInstance = null;
      ffmpegLoadingPromise = null;
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    if (!ffmpegInstance) {
      onStatus?.('Loading FFmpeg compression engine...');
    }
    ff = await getFfmpegInstance(signal);
    if (signal?.aborted) throw new Error('Compression cancelled');

    ff.on('progress', progressHandler);
    onStatus?.('Preparing video in memory...');
    const { fetchFile } = await import('@ffmpeg/util');
    await ff.writeFile(inputName, await fetchFile(file));
    if (signal?.aborted) throw new Error('Compression cancelled');

    const wantHevc = options.codec === 'h265';
    let codecUsed = 'H.264 (AVC)';
    let usedFallbackCodec = false;
    let twoPassUsed = false;
    let exitCode = 1;

    const audioArgs = ['-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', limits.audioBitrate];
    const commonInArgs = ['-y', '-i', inputName, '-map', '0:v:0', '-map', '0:a:0?'];
    const filterArgs = dims.filter ? ['-vf', dims.filter] : [];
    const frameArgs = ['-vsync', 'passthrough', '-pix_fmt', 'yuv420p', '-threads', '1'];

    if (wantHevc) {
      onStatus?.('Compressing with H.265 (HEVC)...');
      progressMin = 0;
      progressMax = 99;
      exitCode = await ff.exec(
        [
          ...commonInArgs,
          ...filterArgs,
          ...frameArgs,
          '-c:v',
          'libx265',
          '-tag:v',
          'hvc1',
          '-preset',
          'fast',
          '-crf',
          String(limits.crf + 2),
          '-g',
          '60',
          ...audioArgs,
          '-movflags',
          '+faststart',
          outputName,
        ],
        undefined,
        { signal },
      );

      if (exitCode === 0) {
        codecUsed = 'H.265 (HEVC)';
      } else {
        if (signal?.aborted) throw new Error('Compression cancelled');
        usedFallbackCodec = true;
        onStatus?.('H.265 unavailable in browser engine — falling back to H.264 High@4.1...');
      }
    }

    if (exitCode !== 0 && !signal?.aborted) {
      const h264Common = [
        '-c:v',
        'libx264',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-preset',
        limits.preset,
        '-g',
        '60',
        '-keyint_min',
        '30',
      ];

      if (options.twoPass && analysis.durationSeconds > 1) {
        onStatus?.('Two-pass encoding · Pass 1/2 (analyzing video motion)...');
        progressMin = 0;
        progressMax = 45;
        const pass1Code = await ff.exec(
          [
            '-y',
            '-i',
            inputName,
            '-map',
            '0:v:0',
            ...filterArgs,
            ...frameArgs,
            ...h264Common,
            '-b:v',
            `${twoPassTargetKbps}k`,
            '-maxrate',
            `${Math.round(twoPassTargetKbps * 1.45)}k`,
            '-bufsize',
            `${Math.round(twoPassTargetKbps * 2.5)}k`,
            '-pass',
            '1',
            '-passlogfile',
            passLogPrefix,
            '-an',
            '-f',
            'mp4',
            passNullOut,
          ],
          undefined,
          { signal },
        );

        if (pass1Code === 0 && !signal?.aborted) {
          onStatus?.('Two-pass encoding · Pass 2/2 (finalizing high-quality output)...');
          progressMin = 45;
          progressMax = 99;
          exitCode = await ff.exec(
            [
              ...commonInArgs,
              ...filterArgs,
              ...frameArgs,
              ...h264Common,
              '-b:v',
              `${twoPassTargetKbps}k`,
              '-maxrate',
              `${Math.round(twoPassTargetKbps * 1.45)}k`,
              '-bufsize',
              `${Math.round(twoPassTargetKbps * 2.5)}k`,
              '-pass',
              '2',
              '-passlogfile',
              passLogPrefix,
              ...audioArgs,
              '-movflags',
              '+faststart',
              outputName,
            ],
            undefined,
            { signal },
          );
          if (exitCode === 0) {
            twoPassUsed = true;
          }
        }
      }

      if (exitCode !== 0 && !signal?.aborted) {
        onStatus?.('Compressing with H.264 High@4.1 (CRF quality mode)...');
        progressMin = 0;
        progressMax = 99;
        exitCode = await ff.exec(
          [
            ...commonInArgs,
            ...filterArgs,
            ...frameArgs,
            ...h264Common,
            '-crf',
            String(limits.crf),
            '-maxrate',
            `${limits.maxrateKbps}k`,
            '-bufsize',
            `${limits.maxrateKbps * 2}k`,
            ...audioArgs,
            '-movflags',
            '+faststart',
            outputName,
          ],
          undefined,
          { signal },
        );
      }
    }

    if (signal?.aborted) throw new Error('Compression cancelled');
    if (exitCode !== 0) {
      throw new Error(`Compression engine failed (exit code ${exitCode}). Try Balanced mode or H.264.`);
    }

    onStatus?.('Verifying compressed video playability...');
    const outData = await ff.readFile(outputName);
    const outBytes = outData instanceof Uint8Array ? outData : new Uint8Array(outData);
    const copy = new Uint8Array(outBytes.byteLength);
    copy.set(outBytes);
    const blob = new Blob([copy.buffer], { type: 'video/mp4' });
    if (blob.size === 0) {
      throw new Error('Compressed video output was empty.');
    }

    const compressedFile = new File([blob], replaceExtension(file.name, 'mp4'), {
      type: 'video/mp4',
      lastModified: Date.now(),
    });

    const verifiedMeta = await getVideoMetadata(compressedFile);
    if (
      !verifiedMeta ||
      verifiedMeta.durationSeconds <= 0 ||
      verifiedMeta.width <= 0 ||
      verifiedMeta.height <= 0
    ) {
      throw new Error(
        'Compressed output failed playability verification. Please try H.264 Balanced mode.',
      );
    }

    const savedBytes = Math.max(0, originalBytes - compressedFile.size);
    const savedPercent =
      originalBytes > 0
        ? Math.max(0, Math.round(((originalBytes - compressedFile.size) / originalBytes) * 100))
        : 0;
    const compressedBitrateKbps =
      verifiedMeta.durationSeconds > 0
        ? Math.round((compressedFile.size * 8) / (verifiedMeta.durationSeconds * 1000))
        : 0;

    onProgress?.(100);
    onStatus?.('Compression complete!');

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      savedBytes,
      savedPercent,
      wasCompressed: true,
      width: verifiedMeta.width,
      height: verifiedMeta.height,
      durationSeconds: verifiedMeta.durationSeconds,
      durationText: verifiedMeta.durationText,
      compressedBitrateKbps,
      originalBitrateKbps: analysis.estimatedBitrateKbps,
      codecUsed,
      format: 'MP4',
      twoPassUsed,
      usedFallbackCodec,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (ff && ffmpegInstance === ff) {
      ff.off('progress', progressHandler);
      await ff.deleteFile(inputName).catch(() => {});
      await ff.deleteFile(outputName).catch(() => {});
      await ff.deleteFile(passNullOut).catch(() => {});
      await ff.deleteFile(`${passLogPrefix}-0.log`).catch(() => {});
      await ff.deleteFile(`${passLogPrefix}-0.log.mbtree`).catch(() => {});
    }
  }
}
