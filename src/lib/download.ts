export function getQrDownloadUrl(url: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}download=1`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URL');
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

export async function downloadQrPng(params: {
  url?: string | null;
  dataUrl?: string | null;
  filename: string;
}): Promise<void> {
  const { url, dataUrl, filename } = params;
  const safeFilename = filename.endsWith('.png') ? filename : `${filename}.png`;

  if (dataUrl && dataUrl.startsWith('data:image/')) {
    try {
      const blob = dataUrlToBlob(dataUrl);
      triggerBlobDownload(blob, safeFilename);
      return;
    } catch {
      // Fall through to URL download
    }
  }

  if (!url) {
    throw new Error('ไม่พบไฟล์ QR Code สำหรับดาวน์โหลด');
  }

  const downloadUrl = getQrDownloadUrl(url);

  try {
    const response = await fetch(downloadUrl, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const pngBlob = blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' });
    triggerBlobDownload(pngBlob, safeFilename);
  } catch {
    // Fallback to server attachment response directly (no window.open)
    window.location.assign(downloadUrl);
  }
}
