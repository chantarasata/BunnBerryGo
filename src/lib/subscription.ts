import type { Shop, ShopSubscriptionStatus } from '../types';

export const DEFAULT_TRIAL_DAYS = 7;
export const DEFAULT_MONTHLY_FEE = 199;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ShopSubscriptionState {
  status: ShopSubscriptionStatus;
  isLocked: boolean;
  label: string;
  description: string;
  badgeClass: string;
  bannerClass: string;
  daysLeft: number;
  expiresAt: number | null;
  trialEndsAt: number;
  paidUntil: number | null;
  hasPendingPayment: boolean;
}

export function getEffectiveTrialEndsAt(shop: Pick<Shop, 'createdAt' | 'trialEndsAt'>, trialDays = DEFAULT_TRIAL_DAYS): number {
  if (typeof shop.trialEndsAt === 'number' && Number.isFinite(shop.trialEndsAt) && shop.trialEndsAt > 0) {
    return shop.trialEndsAt;
  }
  const base = typeof shop.createdAt === 'number' && shop.createdAt > 0 ? shop.createdAt : Date.now();
  return base + trialDays * MS_PER_DAY;
}

export function getShopSubscriptionState(
  shop: Pick<
    Shop,
    | 'createdAt'
    | 'trialEndsAt'
    | 'subscriptionPaidUntil'
    | 'subscriptionStatus'
    | 'adminLocked'
    | 'adminLockReason'
  >,
  now = Date.now(),
  trialDays = DEFAULT_TRIAL_DAYS
): ShopSubscriptionState {
  const trialEndsAt = getEffectiveTrialEndsAt(shop, trialDays);
  const paidUntil =
    typeof shop.subscriptionPaidUntil === 'number' && Number.isFinite(shop.subscriptionPaidUntil)
      ? shop.subscriptionPaidUntil
      : null;
  const hasPendingPayment = shop.subscriptionStatus === 'pending_approval';

  if (shop.adminLocked) {
    return {
      status: 'locked',
      isLocked: true,
      label: 'ถูกล็อคโดยแอดมิน',
      description:
        shop.adminLockReason?.trim() ||
        'ร้านค้าของคุณถูกระงับการใช้งานชั่วคราว กรุณาชำระค่าบริการหรือติดต่อแอดมินระบบเพื่อปลดล็อค',
      badgeClass: 'bg-red-50 text-red-700 border border-red-200',
      bannerClass: 'bg-red-50 border-red-200 text-red-900',
      daysLeft: 0,
      expiresAt: paidUntil ?? trialEndsAt,
      trialEndsAt,
      paidUntil,
      hasPendingPayment,
    };
  }

  if (paidUntil && paidUntil > now) {
    const daysLeft = Math.max(1, Math.ceil((paidUntil - now) / MS_PER_DAY));
    return {
      status: hasPendingPayment ? 'pending_approval' : 'active',
      isLocked: false,
      label: hasPendingPayment
        ? `ใช้งานได้ (รอตรวจสอบการต่ออายุ)`
        : `ใช้งานได้ · เหลือ ${daysLeft} วัน`,
      description: hasPendingPayment
        ? `ระบบได้รับสลิปต่ออายุแล้ว อยู่ระหว่างแอดมินตรวจสอบ (ใช้งานต่อได้ถึง ${formatShortThaiDate(paidUntil)})`
        : `แพ็กเกจรายเดือนเปิดใช้งานปกติ หมดอายุ ${formatShortThaiDate(paidUntil)}`,
      badgeClass: 'bg-[#e3f3ea] text-[#068448]',
      bannerClass: 'bg-[#f3faf6] border-[#c6e4d3] text-[#171918]',
      daysLeft,
      expiresAt: paidUntil,
      trialEndsAt,
      paidUntil,
      hasPendingPayment,
    };
  }

  if (trialEndsAt > now) {
    const daysLeft = Math.max(1, Math.ceil((trialEndsAt - now) / MS_PER_DAY));
    return {
      status: hasPendingPayment ? 'pending_approval' : 'trial',
      isLocked: false,
      label: hasPendingPayment
        ? `ทดลองใช้ฟรี (รอแอดมินอนุมัติ)`
        : `ทดลองใช้ฟรี · เหลือ ${daysLeft} วัน`,
      description: hasPendingPayment
        ? `ได้รับหลักฐานการชำระเงินแล้ว รอแอดมินตรวจสอบ (ทดลองใช้ฟรีได้ถึง ${formatShortThaiDate(trialEndsAt)})`
        : `ใช้ฟรีครบ 7 วันแรก หมดเขตทดลองใช้ ${formatShortThaiDate(trialEndsAt)} กรุณาชำระค่าบริการรายเดือนเพื่อใช้งานต่อเนื่อง`,
      badgeClass: hasPendingPayment
        ? 'bg-sky-50 text-sky-700 border border-sky-200'
        : 'bg-amber-50 text-amber-800 border border-amber-200',
      bannerClass: hasPendingPayment
        ? 'bg-sky-50 border-sky-200 text-sky-900'
        : 'bg-amber-50 border-amber-200 text-amber-900',
      daysLeft,
      expiresAt: trialEndsAt,
      trialEndsAt,
      paidUntil,
      hasPendingPayment,
    };
  }

  if (hasPendingPayment) {
    return {
      status: 'pending_approval',
      isLocked: true,
      label: 'ล็อคชั่วคราว · รอแอดมินอนุมัติ',
      description:
        'ครบกำหนดทดลองใช้/รอบบิลแล้ว และระบบได้รับสลิปการชำระเงินของคุณแล้ว กรุณารอแอดมินตรวจสอบเพื่ออนุมัติและปลดล็อค',
      badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200',
      bannerClass: 'bg-sky-50 border-sky-200 text-sky-900',
      daysLeft: 0,
      expiresAt: paidUntil ?? trialEndsAt,
      trialEndsAt,
      paidUntil,
      hasPendingPayment: true,
    };
  }

  return {
    status: 'expired',
    isLocked: true,
    label: 'หมดอายุการใช้งาน (ถูกล็อค)',
    description:
      'ครบกำหนดทดลองใช้ฟรี 7 วัน หรือหมดรอบรายเดือนแล้ว กรุณาชำระค่าบริการรายเดือนและแนบสลิปเพื่อให้แอดมินอนุมัติและเปิดใช้งานร้านอีกครั้ง',
    badgeClass: 'bg-red-50 text-red-700 border border-red-200',
    bannerClass: 'bg-red-50 border-red-200 text-red-900',
    daysLeft: 0,
    expiresAt: paidUntil ?? trialEndsAt,
    trialEndsAt,
    paidUntil,
    hasPendingPayment: false,
  };
}

export function formatShortThaiDate(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return '-';
  return new Date(ts).toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}
