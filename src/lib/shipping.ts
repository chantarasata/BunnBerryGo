export type DeliveryType = 'preorder' | 'instant';

export const PREORDER_SHIPPING_FEE = 10;
export const INSTANT_BASE_KM = 3;
export const INSTANT_BASE_FEE = 20;
export const INSTANT_EXTRA_FEE_PER_KM = 5;

export const DEFAULT_SHOP_LAT = 13.7795;
export const DEFAULT_SHOP_LNG = 100.5449;

export const PREORDER_SLOTS = [
  '06:00 - 07:00 น.',
  '08:00 - 09:00 น.',
  '11:00 - 12:00 น.',
  '12:00 - 13:00 น.',
  '16:00 - 17:00 น.',
  '17:00 - 18:00 น.',
] as const;

export type PreorderSlot = (typeof PREORDER_SLOTS)[number];

export function isValidPreorderSlot(slot: unknown): slot is PreorderSlot {
  return typeof slot === 'string' && (PREORDER_SLOTS as readonly string[]).includes(slot);
}

/**
 * Filter, deduplicate, and order an arbitrary array of slots against PREORDER_SLOTS.
 */
export function sanitizePreorderSlots(raw: unknown): PreorderSlot[] {
  if (!Array.isArray(raw)) return [];
  const selected = new Set<string>();
  for (const item of raw) {
    if (isValidPreorderSlot(item)) {
      selected.add(item);
    }
  }
  return PREORDER_SLOTS.filter((slot) => selected.has(slot));
}

/**
 * Effective enabled preorder slots for a shop, defaulting to all slots
 * for legacy shops that have not configured specific slots yet.
 */
export function getEffectivePreorderSlots(raw?: string[] | null): PreorderSlot[] {
  if (!Array.isArray(raw)) return [...PREORDER_SLOTS];
  const valid = sanitizePreorderSlots(raw);
  return valid.length > 0 ? valid : [...PREORDER_SLOTS];
}

/**
 * Great-circle distance between two coordinates in kilometers (Haversine formula),
 * rounded to 1 decimal place.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const rawKm = R * c;
  return Math.max(0.1, Math.round(rawKm * 10) / 10);
}

/**
 * Instant delivery fee:
 * - First 3 km: 20 THB
 * - Every additional km beyond 3 km (rounded up): +5 THB/km
 */
export function calculateInstantShippingFee(distanceKm: number): {
  distanceKm: number;
  extraKm: number;
  fee: number;
} {
  const safeKm = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  const roundedKm = Math.round(safeKm * 10) / 10;
  if (roundedKm <= INSTANT_BASE_KM) {
    return { distanceKm: roundedKm, extraKm: 0, fee: INSTANT_BASE_FEE };
  }
  const extraKm = Math.ceil(roundedKm - INSTANT_BASE_KM);
  return {
    distanceKm: roundedKm,
    extraKm,
    fee: INSTANT_BASE_FEE + extraKm * INSTANT_EXTRA_FEE_PER_KM,
  };
}

export function computeShipping(params: {
  deliveryType: DeliveryType;
  deliverySlot?: string | null;
  shopLat?: number;
  shopLng?: number;
  customerLat?: number;
  customerLng?: number;
}): {
  deliveryType: DeliveryType;
  deliverySlot: string | null;
  distanceKm: number | null;
  extraKm: number;
  shippingFee: number;
} {
  if (params.deliveryType === 'preorder') {
    return {
      deliveryType: 'preorder',
      deliverySlot: isValidPreorderSlot(params.deliverySlot)
        ? params.deliverySlot
        : PREORDER_SLOTS[0],
      distanceKm: null,
      extraKm: 0,
      shippingFee: PREORDER_SHIPPING_FEE,
    };
  }

  const sLat = typeof params.shopLat === 'number' && Number.isFinite(params.shopLat) ? params.shopLat : DEFAULT_SHOP_LAT;
  const sLng = typeof params.shopLng === 'number' && Number.isFinite(params.shopLng) ? params.shopLng : DEFAULT_SHOP_LNG;
  const cLat = typeof params.customerLat === 'number' && Number.isFinite(params.customerLat) ? params.customerLat : sLat;
  const cLng = typeof params.customerLng === 'number' && Number.isFinite(params.customerLng) ? params.customerLng : sLng;

  const dist = calculateDistanceKm(sLat, sLng, cLat, cLng);
  const calc = calculateInstantShippingFee(dist);

  return {
    deliveryType: 'instant',
    deliverySlot: null,
    distanceKm: calc.distanceKm,
    extraKm: calc.extraKm,
    shippingFee: calc.fee,
  };
}

export function deliveryTypeLabel(type?: DeliveryType): string {
  if (type === 'preorder') return 'พรีออเดอร์';
  if (type === 'instant') return 'ส่งทันที';
  return 'จัดส่ง';
}
