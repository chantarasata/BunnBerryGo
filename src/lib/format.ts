import type { MenuType, OrderStatus } from '../types';

export function formatBaht(amount: number): string {
  return `฿${Number(amount || 0).toLocaleString('th-TH', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPromptPay(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return digits;
}

export function formatThaiDateTime(ts: number): string {
  return new Date(ts).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatThaiTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function menuTypeLabel(type: MenuType): string {
  return type === 'special' ? 'เมนูพิเศษ' : 'เมนูประจำวัน';
}

export function orderStatusMeta(status: OrderStatus): { label: string; textClass: string; next?: OrderStatus; nextLabel?: string } {
  switch (status) {
    case 'pending_payment':
      return {
        label: 'รอชำระเงิน',
        textClass: 'text-amber-700',
        next: 'paid',
        nextLabel: 'ยืนยันรับเงิน',
      };
    case 'paid':
      return {
        label: 'ชำระเงินแล้ว',
        textClass: 'text-[#068448]',
        next: 'preparing',
        nextLabel: 'เริ่มทำอาหาร',
      };
    case 'preparing':
      return {
        label: 'กำลังจัดเตรียม',
        textClass: 'text-amber-700',
        next: 'delivering',
        nextLabel: 'จัดส่ง / เลือกไรเดอร์',
      };
    case 'delivering':
      return {
        label: 'กำลังจัดส่ง',
        textClass: 'text-sky-700',
        next: 'completed',
        nextLabel: 'ส่งมอบเรียบร้อย',
      };
    case 'completed':
    default:
      return {
        label: 'สำเร็จแล้ว',
        textClass: 'text-[#5c635f]',
      };
  }
}

export function riderStatusMeta(status: 'pending' | 'accepted' | 'rejected'): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'accepted':
      return {
        label: 'ยืนยันเป็นไรเดอร์แล้ว',
        className: 'bg-[#e3f3ea] text-[#068448]',
      };
    case 'rejected':
      return {
        label: 'ปฏิเสธคำเชิญ',
        className: 'bg-red-50 text-red-700 border border-red-200',
      };
    case 'pending':
    default:
      return {
        label: 'รอยืนยัน',
        className: 'bg-amber-50 text-amber-800 border border-amber-200',
      };
  }
}

export function isToday(ts: number): boolean {
  return new Date(ts).toDateString() === new Date().toDateString();
}

export function getTodayDateISO(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}

export function formatThaiDate(isoDate?: string | null): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

export const WEEKDAY_OPTIONS: { value: number; label: string; short: string }[] = [
  { value: 1, label: 'จันทร์', short: 'จ.' },
  { value: 2, label: 'อังคาร', short: 'อ.' },
  { value: 3, label: 'พุธ', short: 'พ.' },
  { value: 4, label: 'พฤหัส', short: 'พฤ.' },
  { value: 5, label: 'ศุกร์', short: 'ศ.' },
  { value: 6, label: 'เสาร์', short: 'ส.' },
  { value: 0, label: 'อาทิตย์', short: 'อา.' },
];

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function getTodayWeekdayBangkok(): number {
  const iso = getTodayDateISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }
  return new Date().getDay();
}

export function sortWeekdays(days: number[]): number[] {
  const unique = new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  return WEEKDAY_ORDER.filter((d) => unique.has(d));
}

export function formatWeekdaysThai(days?: number[] | null): string {
  if (!days || days.length === 0) return 'แสดงทุกวัน';
  const sorted = sortWeekdays(days);
  if (sorted.length === 0) return 'แสดงทุกวัน';
  if (sorted.length === 7) return 'แสดงทุกวัน';
  const labels = sorted
    .map((v) => WEEKDAY_OPTIONS.find((w) => w.value === v)?.label)
    .filter((x): x is string => Boolean(x));
  return labels.length > 0 ? labels.join(', ') : 'แสดงทุกวัน';
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function openStreetMapUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}

export function formatPhone(raw?: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 9) {
    return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  }
  return raw || '';
}
