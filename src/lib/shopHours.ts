import type { Shop } from '../types';

export type ShopManualStatus = 'auto' | 'open' | 'closed';

export const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export const SHOP_WEEKDAY_LABELS: Record<number, string> = {
  1: 'จันทร์',
  2: 'อังคาร',
  3: 'พุธ',
  4: 'พฤหัส',
  5: 'ศุกร์',
  6: 'เสาร์',
  0: 'อาทิตย์',
};

export const DEFAULT_OPEN_TIME = '08:00';
export const DEFAULT_CLOSE_TIME = '20:00';

export function isValidTimeHHMM(raw: unknown): raw is string {
  return typeof raw === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.trim());
}

export function sanitizeOpenDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<number>();
  for (const v of raw) {
    const num = Number(v);
    if (Number.isInteger(num) && num >= 0 && num <= 6) {
      unique.add(num);
    }
  }
  return ALL_WEEKDAYS.filter((d) => unique.has(d));
}

export function getEffectiveOpenDays(raw?: number[] | null): number[] {
  if (!Array.isArray(raw)) return [...ALL_WEEKDAYS];
  const valid = sanitizeOpenDays(raw);
  return valid.length > 0 ? valid : [...ALL_WEEKDAYS];
}

export function getEffectiveOpenTime(raw?: string | null): string {
  return isValidTimeHHMM(raw) ? raw.trim() : DEFAULT_OPEN_TIME;
}

export function getEffectiveCloseTime(raw?: string | null): string {
  return isValidTimeHHMM(raw) ? raw.trim() : DEFAULT_CLOSE_TIME;
}

export function getEffectiveManualStatus(raw?: unknown): ShopManualStatus {
  if (raw === 'open' || raw === 'closed' || raw === 'auto') return raw;
  return 'auto';
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function getBangkokNowParts(now: Date = new Date()): {
  weekday: number;
  minutes: number;
  timeText: string;
} {
  try {
    const dateIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const [y, m, d] = dateIso.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const timeText = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    return { weekday, minutes: hour * 60 + minute, timeText };
  } catch {
    const hour = now.getHours();
    const minute = now.getMinutes();
    const timeText = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    return { weekday: now.getDay(), minutes: hour * 60 + minute, timeText };
  }
}

export function formatOpenDaysThai(days?: number[] | null): string {
  const effective = getEffectiveOpenDays(days);
  if (effective.length === 7) return 'เปิดทุกวัน';
  return effective.map((d) => SHOP_WEEKDAY_LABELS[d]).join(', ');
}

export function formatShopScheduleThai(
  shop: Pick<Shop, 'openDays' | 'openTime' | 'closeTime'>
): string {
  const daysText = formatOpenDaysThai(shop.openDays);
  const openTime = getEffectiveOpenTime(shop.openTime);
  const closeTime = getEffectiveCloseTime(shop.closeTime);
  return `${daysText} · ${openTime}–${closeTime} น.`;
}

export interface ShopOpenState {
  isOpen: boolean;
  manualStatus: ShopManualStatus;
  reason: 'manual_open' | 'manual_closed' | 'open_now' | 'closed_day' | 'closed_hours';
  label: string;
  detail: string;
  scheduleText: string;
}

export function getShopOpenState(
  shop?: Pick<Shop, 'openDays' | 'openTime' | 'closeTime' | 'manualStatus'> | null,
  now: Date = new Date()
): ShopOpenState {
  if (!shop) {
    return {
      isOpen: true,
      manualStatus: 'auto',
      reason: 'open_now',
      label: 'เปิดร้านอยู่',
      detail: '',
      scheduleText: `เปิดทุกวัน · ${DEFAULT_OPEN_TIME}–${DEFAULT_CLOSE_TIME} น.`,
    };
  }

  const openDays = getEffectiveOpenDays(shop.openDays);
  const openTime = getEffectiveOpenTime(shop.openTime);
  const closeTime = getEffectiveCloseTime(shop.closeTime);
  const manualStatus = getEffectiveManualStatus(shop.manualStatus);
  const scheduleText = `${formatOpenDaysThai(openDays)} · ${openTime}–${closeTime} น.`;

  if (manualStatus === 'open') {
    return {
      isOpen: true,
      manualStatus,
      reason: 'manual_open',
      label: 'เปิดร้านอยู่ (แมนนวล)',
      detail: 'แม่ค้าเปิดร้านรับออเดอร์ด้วยตนเอง',
      scheduleText,
    };
  }

  if (manualStatus === 'closed') {
    return {
      isOpen: false,
      manualStatus,
      reason: 'manual_closed',
      label: 'ปิดร้านชั่วคราว',
      detail: 'แม่ค้าปิดรับออเดอร์ด้วยตนเอง',
      scheduleText,
    };
  }

  const { weekday, minutes } = getBangkokNowParts(now);
  const openMin = timeToMinutes(openTime);
  const closeMin = timeToMinutes(closeTime);

  // Overnight schedule support (e.g. 20:00 - 02:00)
  if (openMin > closeMin) {
    const prevDay = (weekday + 6) % 7;
    const isAfterOpenToday = openDays.includes(weekday) && minutes >= openMin;
    const isBeforeCloseFromYesterday = openDays.includes(prevDay) && minutes < closeMin;
    if (isAfterOpenToday || isBeforeCloseFromYesterday) {
      return {
        isOpen: true,
        manualStatus,
        reason: 'open_now',
        label: 'เปิดร้านอยู่',
        detail: `เปิดถึง ${closeTime} น.`,
        scheduleText,
      };
    }
    return {
      isOpen: false,
      manualStatus,
      reason: openDays.includes(weekday) ? 'closed_hours' : 'closed_day',
      label: openDays.includes(weekday) ? 'นอกเวลาเปิดร้าน' : 'ปิดทำการวันนี้',
      detail: scheduleText,
      scheduleText,
    };
  }

  if (!openDays.includes(weekday)) {
    return {
      isOpen: false,
      manualStatus,
      reason: 'closed_day',
      label: 'ปิดทำการวันนี้',
      detail: scheduleText,
      scheduleText,
    };
  }

  if (openMin === closeMin || (minutes >= openMin && minutes < closeMin)) {
    return {
      isOpen: true,
      manualStatus,
      reason: 'open_now',
      label: 'เปิดร้านอยู่',
      detail: openMin === closeMin ? 'เปิด 24 ชั่วโมง' : `เปิดถึง ${closeTime} น.`,
      scheduleText,
    };
  }

  return {
    isOpen: false,
    manualStatus,
    reason: 'closed_hours',
    label: 'นอกเวลาเปิดร้าน',
    detail: `เปิด ${openTime}–${closeTime} น.`,
    scheduleText,
  };
}
