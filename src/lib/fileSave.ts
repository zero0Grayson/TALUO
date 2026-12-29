/**
 * 导出文件：普通浏览器用下载链接；Windows 桌面版（Tauri）与安卓版（WebView 原生接口）
 * 没有浏览器下载管理，改为交给宿主把文件保存到系统「下载」文件夹。
 */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
  }
  return btoa(bin);
}

interface NativeBridge {
  FateloomNative?: {
    saveFile?: (name: string, mime: string, data: string) => void;
  };
  __TAURI_INTERNALS__?: {
    invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
}

function browserDownload(bytes: Uint8Array, filename: string, mime: string): void {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function saveBinaryFile(bytes: Uint8Array, filename: string, mime = 'application/octet-stream'): void {
  const host = window as unknown as NativeBridge;
  if (host.FateloomNative?.saveFile) {
    try {
      host.FateloomNative.saveFile(filename, mime, bytesToBase64(bytes));
      return;
    } catch {
      // fall through to browser download
    }
  }
  if (host.__TAURI_INTERNALS__?.invoke) {
    host.__TAURI_INTERNALS__.invoke('save_download', { name: filename, mime, data: bytesToBase64(bytes) }).catch(() => {
      browserDownload(bytes, filename, mime);
    });
    return;
  }
  browserDownload(bytes, filename, mime);
}

export function saveTextFile(text: string, filename: string, mime = 'text/plain'): void {
  saveBinaryFile(new TextEncoder().encode(text), filename, mime);
}
