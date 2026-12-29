/**
 * 动态图片（GIF / 动态 WebP / APNG）的播放支持：
 * - 识别动态格式，并把「循环次数」改成无限循环（默认循环播放，不会只播一次）；
 * - 提取静态首帧（关闭动效 / 页面不可见时显示，保证素材不会空白）；
 * - 所有处理按原始 data URL 缓存，多个动态素材可以同时播放。
 */

export type AnimatedKind = 'gif' | 'webp' | 'apng';

export interface AnimatedSourceInfo {
  animated: boolean;
  /** 播放用地址：循环次数已改成无限循环（如果本来就无限循环，就是原地址） */
  playSrc: string;
  /** 静态首帧；提取失败时为 null（调用方会退回原图，绝不空白） */
  staticSrc: string | null;
}

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;

function bytesFromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** 把字节转成 base64（导入动态图片时也用这个写回 data URL）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
  }
  return btoa(bin);
}

function ascii(text: string): number[] {
  return Array.from(text, (ch) => ch.charCodeAt(0));
}

function indexOfBytes(hay: Uint8Array, needle: number[], from = 0): number {
  const limit = hay.length - needle.length;
  for (let i = Math.max(0, from); i <= limit; i += 1) {
    let ok = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (hay[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

function asciiAt(bytes: Uint8Array, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && offset + i < bytes.length; i += 1) out += String.fromCharCode(bytes[offset + i]);
  return out;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0);
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

/* ---------------- WebP（RIFF 块） ---------------- */

interface WebpChunk {
  id: string;
  offset: number;
  size: number;
  dataOffset: number;
}

function webpChunks(bytes: Uint8Array): WebpChunk[] {
  if (bytes.length < 16 || asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WEBP') return [];
  const chunks: WebpChunk[] = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const id = asciiAt(bytes, i, 4);
    const size = readU32(bytes, i + 4);
    chunks.push({ id, offset: i, size, dataOffset: i + 8 });
    if (id === 'ANMF') break;
    i += 8 + size + (size & 1);
  }
  return chunks;
}

function webpLoopOffset(bytes: Uint8Array): number | null {
  const anim = webpChunks(bytes).find((chunk) => chunk.id === 'ANIM');
  if (!anim || anim.size < 6 || anim.dataOffset + 6 > bytes.length) return null;
  // ANIM 数据：背景色 4 字节 + 循环次数 2 字节（0 = 无限循环）
  return anim.dataOffset + 4;
}

/* ---------------- PNG / APNG（acTL 块） ---------------- */

interface ApngInfo {
  dataOffset: number;
  numFrames: number;
  numPlays: number;
}

function apngInfo(bytes: Uint8Array): ApngInfo | null {
  if (bytes.length < 20 || bytes[0] !== 0x89 || asciiAt(bytes, 1, 3) !== 'PNG') return null;
  let i = 8;
  while (i + 12 <= bytes.length) {
    const size = readU32(bytes, i);
    const type = asciiAt(bytes, i + 4, 4);
    if (type === 'acTL' && i + 20 <= bytes.length) {
      return { dataOffset: i + 8, numFrames: readU32(bytes, i + 8), numPlays: readU32(bytes, i + 12) };
    }
    if (type === 'IDAT' || type === 'IEND') return null;
    i += 12 + size;
  }
  return null;
}

/* ---------------- 识别 ---------------- */

/** 仅根据文件头的块结构判断完整字节是否是动态图片。 */
export function sniffAnimatedKind(mime: string, bytes: Uint8Array): AnimatedKind | null {
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/webp') return webpLoopOffset(bytes) !== null ? 'webp' : null;
  if (mime === 'image/png') {
    const info = apngInfo(bytes);
    return info && info.numFrames > 1 ? 'apng' : null;
  }
  return null;
}

const potentialCache = new Map<string, boolean>();

/**
 * 跑在 React 渲染前：快速判断一个 data URL 有没有可能是动态图。
 * - GIF：一律按动态图处理（单帧 GIF 也安全）；
 * - WebP / PNG：只看 base64 开头的一小段（文件头块）里有没有 ANIM / acTL，静态图零开销直接跳过。
 */
export function mayBeAnimated(src: string): boolean {
  const cached = potentialCache.get(src);
  if (cached !== undefined) return cached;
  let result = false;
  if (typeof src === 'string' && src.slice(0, 11) === 'data:image/') {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(src.slice(0, 80));
    if (match) {
      const mime = match[1].toLowerCase();
      if (mime === 'image/gif') result = true;
      else if (mime === 'image/webp' || mime === 'image/png') {
        const dataStart = src.indexOf(',') + 1;
        const prefixChars = src.slice(dataStart, dataStart + 16384);
        const usable = prefixChars.slice(0, Math.floor(prefixChars.length / 4) * 4);
        try {
          result = sniffAnimatedKind(mime, bytesFromBase64(usable)) !== null;
        } catch {
          result = false;
        }
      }
    }
  }
  potentialCache.set(src, result);
  return result;
}

/* ---------------- 循环次数改成无限循环 ---------------- */

function patchGifLoop(bytes: Uint8Array): { bytes: Uint8Array; changed: boolean } {
  const sig = indexOfBytes(bytes, ascii('NETSCAPE2.0'));
  if (sig >= 0 && sig + 16 <= bytes.length && bytes[sig + 11] === 0x03 && bytes[sig + 12] === 0x01) {
    const lo = sig + 13;
    const hi = sig + 14;
    if (bytes[lo] === 0 && bytes[hi] === 0) return { bytes, changed: false };
    const copy = bytes.slice();
    copy[lo] = 0;
    copy[hi] = 0;
    return { bytes: copy, changed: true };
  }
  // 没有循环扩展（GIF 默认只播一次）：在全局调色板后插一段「无限循环」扩展块
  if (bytes.length < 13) return { bytes, changed: false };
  const packed = bytes[10];
  const gctSize = packed & 0x80 ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
  const insertAt = Math.min(bytes.length, 13 + gctSize);
  const ext = [0x21, 0xff, 0x0b, ...ascii('NETSCAPE2.0'), 0x03, 0x01, 0x00, 0x00, 0x00];
  const out = new Uint8Array(bytes.length + ext.length);
  out.set(bytes.subarray(0, insertAt), 0);
  out.set(ext, insertAt);
  out.set(bytes.subarray(insertAt), insertAt + ext.length);
  return { bytes: out, changed: true };
}

function patchWebpLoop(bytes: Uint8Array): { bytes: Uint8Array; changed: boolean } {
  const offset = webpLoopOffset(bytes);
  if (offset === null) return { bytes, changed: false };
  if (bytes[offset] === 0 && bytes[offset + 1] === 0) return { bytes, changed: false };
  const copy = bytes.slice();
  copy[offset] = 0;
  copy[offset + 1] = 0;
  return { bytes: copy, changed: true };
}

function patchApngLoop(bytes: Uint8Array): { bytes: Uint8Array; changed: boolean } {
  const info = apngInfo(bytes);
  if (!info || info.numPlays === 0) return { bytes, changed: false };
  const copy = bytes.slice();
  writeU32(copy, info.dataOffset + 4, 0);
  return { bytes: copy, changed: true };
}

/** 把循环次数改成无限循环（已是无限循环时返回原字节）。 */
export function patchAnimatedLoop(kind: AnimatedKind, bytes: Uint8Array): { bytes: Uint8Array; changed: boolean } {
  if (kind === 'gif') return patchGifLoop(bytes);
  if (kind === 'webp') return patchWebpLoop(bytes);
  return patchApngLoop(bytes);
}

/* ---------------- 静态首帧 ---------------- */

function canvasToStillSource(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', 0.92);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
}

async function extractFirstFrame(bytes: Uint8Array, mime: string): Promise<string | null> {
  // 首选 ImageDecoder：明确取第 0 帧，不会因为图片已经开始播放而抓到中间帧
  try {
    const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
      decode: (opts: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
      close: () => void;
    } }).ImageDecoder;
    if (Decoder) {
      const decoder = new Decoder({ data: bytes.slice().buffer as ArrayBuffer, type: mime });
      try {
        const { image } = await decoder.decode({ frameIndex: 0 });
        try {
          const w = image.displayWidth || image.codedWidth || 0;
          const h = image.displayHeight || image.codedHeight || 0;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx && w > 0 && h > 0) {
            ctx.drawImage(image as unknown as CanvasImageSource, 0, 0);
            return canvasToStillSource(canvas);
          }
        } finally {
          image.close();
        }
      } finally {
        decoder.close();
      }
    }
  } catch {
    // 下面用 <img> 兜底
  }
  // 兜底：新加载一张图，onload 当下立刻画第一帧到画布（此时还没开始走动）
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }));
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = url;
    });
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return canvasToStillSource(canvas);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------------- 解析入口（带缓存） ---------------- */

const cache = new Map<string, Promise<AnimatedSourceInfo>>();

/** 解析一张图片地址：是否是动态图、循环版地址、静态首帧地址。同一个地址只处理一次。 */
export function resolveAnimatedSource(src: string): Promise<AnimatedSourceInfo> {
  const cached = cache.get(src);
  if (cached) return cached;
  const task = (async (): Promise<AnimatedSourceInfo> => {
    const fallback: AnimatedSourceInfo = { animated: false, playSrc: src, staticSrc: null };
    const match = DATA_URL_RE.exec(src);
    if (!match) return fallback;
    const mime = match[1].toLowerCase();
    if (mime !== 'image/gif' && mime !== 'image/webp' && mime !== 'image/png') return fallback;
    let bytes: Uint8Array;
    try {
      bytes = bytesFromBase64(match[2]);
    } catch {
      return fallback;
    }
    const kind = sniffAnimatedKind(mime, bytes);
    if (!kind) return fallback;
    const patched = patchAnimatedLoop(kind, bytes);
    const playSrc = patched.changed ? `data:${mime};base64,${bytesToBase64(patched.bytes)}` : src;
    const staticSrc = await extractFirstFrame(bytes, mime);
    return { animated: true, playSrc, staticSrc };
  })();
  cache.set(src, task);
  return task;
}
