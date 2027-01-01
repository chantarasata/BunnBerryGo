import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import promptpayQrImport from 'promptpay-qr';

// Safely handle CJS/ESM interop for promptpay-qr
const generatePayload: (target: string, options: { amount?: number }) => string =
  typeof promptpayQrImport === 'function'
    ? promptpayQrImport
    : (promptpayQrImport as unknown as { default: typeof promptpayQrImport }).default;

export const QR_DIR = path.resolve(process.cwd(), 'data', 'qr');

export function sanitizePromptPayId(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function isValidPromptPayId(raw: string): boolean {
  const digits = sanitizePromptPayId(raw);
  // Thai mobile number (10 digits starting with 0) or National ID / Tax ID (13 digits) or e-Wallet (15 digits)
  return (digits.length === 10 && digits.startsWith('0')) || digits.length === 13 || digits.length === 15;
}

export function formatPromptPayId(raw: string): string {
  const d = sanitizePromptPayId(raw);
  if (d.length === 10) {
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  }
  if (d.length === 13) {
    return `${d.slice(0, 1)}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d.slice(12)}`;
  }
  return d;
}

export async function generatePromptPayQR(
  orderId: string,
  promptpayId: string,
  amount: number
): Promise<{ payload: string; qrUrl: string; qrDataUrl: string; filePath: string }> {
  const cleanId = sanitizePromptPayId(promptpayId);
  const safeAmount = Math.max(0, Number(Number(amount).toFixed(2)));
  const payload = generatePayload(cleanId, { amount: safeAmount });

  if (!fs.existsSync(QR_DIR)) {
    fs.mkdirSync(QR_DIR, { recursive: true });
  }

  const safeOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(QR_DIR, `${safeOrderId}.png`);

  await QRCode.toFile(filePath, payload, {
    width: 500,
    margin: 2,
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });

  const qrDataUrl = await QRCode.toDataURL(payload, {
    width: 500,
    margin: 2,
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });

  return {
    payload,
    qrUrl: `/api/qr/${safeOrderId}.png`,
    qrDataUrl,
    filePath,
  };
}

export async function generateShopPromptPayQR(
  shopId: string,
  promptpayId: string
): Promise<{ payload: string; qrUrl: string; qrDataUrl: string; filePath: string }> {
  const cleanId = sanitizePromptPayId(promptpayId);
  const payload = generatePayload(cleanId, {});

  if (!fs.existsSync(QR_DIR)) {
    fs.mkdirSync(QR_DIR, { recursive: true });
  }

  const safeShopId = shopId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `shop-${safeShopId}.png`;
  const filePath = path.join(QR_DIR, filename);

  await QRCode.toFile(filePath, payload, {
    width: 500,
    margin: 2,
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });

  const qrDataUrl = await QRCode.toDataURL(payload, {
    width: 500,
    margin: 2,
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });

  return {
    payload,
    qrUrl: `/api/qr/${filename}`,
    qrDataUrl,
    filePath,
  };
}
