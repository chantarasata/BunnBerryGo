import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import type {
  Cart,
  CartItem,
  CustomerProfile,
  MenuItem,
  MenuType,
  MerchantNotification,
  Order,
  OrderRiderAssignment,
  OrderStatus,
  Rider,
  SavedAddress,
  Shop,
  SubscriptionConfig,
  SubscriptionPayment,
  UserRole,
  UserState,
} from '../src/types.ts';
import {
  DEFAULT_MONTHLY_FEE,
  DEFAULT_TRIAL_DAYS,
  MS_PER_DAY,
} from '../src/lib/subscription.ts';
import {
  PREORDER_SLOTS,
  getEffectivePreorderSlots,
  sanitizePreorderSlots,
} from '../src/lib/shipping.ts';
import {
  ALL_WEEKDAYS,
  getEffectiveCloseTime,
  getEffectiveManualStatus,
  getEffectiveOpenDays,
  getEffectiveOpenTime,
  sanitizeOpenDays,
} from '../src/lib/shopHours.ts';

interface RiderMessageRef {
  orderId: string;
  riderId: string;
  shopId: string;
  lineUserId: string;
  createdAt: number;
}

interface RiderPendingOrder {
  orderId: string;
  expiresAt: number;
}

interface PendingProofImage {
  lineUserId: string;
  proofUrl: string;
  expiresAt: number;
}

interface AdminConfigSchema extends SubscriptionConfig {
  passcodeHash?: string | null;
}

interface DatabaseSchema {
  shops: Record<string, Shop>;
  menuItems: Record<string, MenuItem>;
  customers: Record<string, CustomerProfile>;
  userState: Record<string, UserState>;
  carts: Record<string, Cart>;
  orders: Record<string, Order>;
  riders: Record<string, Rider>;
  riderMessageRefs: Record<string, RiderMessageRef>;
  riderPendingOrders: Record<string, RiderPendingOrder>;
  pendingProofImages: Record<string, PendingProofImage>;
  adminConfig: AdminConfigSchema;
  subscriptionPayments: Record<string, SubscriptionPayment>;
  notifications: MerchantNotification[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export const DEFAULT_USER_ID = 'demo-user';

function buildSeedData(): DatabaseSchema {
  const now = Date.now();
  const shop1Id = 'shop01';
  const shop2Id = 'shop02';

  const shops: Record<string, Shop> = {
    [shop1Id]: {
      shopId: shop1Id,
      name: 'ครัวคุณยายบ้านสวน',
      description: 'อาหารตามสั่งและแกงไทยสูตรบ้านสวน ปรุงสดใหม่ทุกกล่อง',
      ownerUserId: DEFAULT_USER_ID,
      promptpayId: '0812345678',
      addressText: 'ซอยอารีย์ 2 ถนนพหลโยธิน เขตพญาไท กรุงเทพฯ',
      lat: 13.7795,
      lng: 100.5449,
      coverUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
      createdAt: now - 86400000 * 3,
    },
    [shop2Id]: {
      shopId: shop2Id,
      name: 'บ้านผัดไทย & ชาเย็น',
      description: 'ผัดไทยเส้นเหนียวนุ่มกุ้งสดย่าง พร้อมชาไทยสูตรเข้มข้น',
      ownerUserId: 'merchant-02',
      promptpayId: '0898765432',
      addressText: 'ถนนพหลโยธิน ใกล้ BTS สนามเป้า เขตพญาไท กรุงเทพฯ',
      lat: 13.7685,
      lng: 100.5385,
      coverUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      createdAt: now - 86400000 * 2,
    },
  };

  const menuItems: Record<string, MenuItem> = {
    m001: {
      itemId: 'm001',
      shopId: shop1Id,
      name: 'ข้าวกะเพราหมูสับไข่ดาว',
      description: 'หมูสับผัดพริกขี้หนูใบกะเพราหอม เสิร์ฟพร้อมข้าวหอมมะลิและไข่ดาวกรอบ',
      price: 65,
      photoUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 3,
    },
    m002: {
      itemId: 'm002',
      shopId: shop1Id,
      name: 'แกงเขียวหวานไก่ + ข้าวสวย',
      description: 'พริกแกงตำเองกะทิคั้นสด มะเขือเปราะและใบโหระพาหอมกรุ่น',
      price: 75,
      photoUrl: '/src/assets/images/menu_green_curry_1798698766780.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 3 + 1000,
    },
    m003: {
      itemId: 'm003',
      shopId: shop1Id,
      name: 'ข้าวซอยไก่เชียงใหม่',
      description: 'เมนูพิเศษประจำวัน น่องไก่ตุ๋นนุ่มในน้ำแกงกะทิเข้มข้น โรยหมี่กรอบ',
      price: 89,
      photoUrl: '/src/assets/images/menu_khao_soi_1798698765102.jpg',
      type: 'special',
      available: true,
      createdAt: now - 86400000 * 2 + 5000,
    },
    m004: {
      itemId: 'm004',
      shopId: shop2Id,
      name: 'ผัดไทยกุ้งสดย่าง',
      description: 'เส้นจันท์ผัดซอสมะขามเปียก กุ้งแม่น้ำย่างหอม เต้าหู้ทอดและถั่วคั่วใหม่',
      price: 85,
      photoUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 2,
    },
    m005: {
      itemId: 'm005',
      shopId: shop2Id,
      name: 'ชาไทยเย็นสูตรเข้มข้น',
      description: 'ชาใต้เบลนด์พิเศษชงสดแก้วต่อแก้ว หอมมันกำลังดี หวานน้อยได้',
      price: 45,
      photoUrl: '/src/assets/images/menu_thai_tea_1798698766313.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 2 + 2000,
    },
    m006: {
      itemId: 'm006',
      shopId: shop2Id,
      name: 'ผัดไทยห่อไข่กุ้งคู่พิเศษ',
      description: 'เมนูพิเศษวันเสาร์-อาทิตย์ เพิ่มกุ้งย่างสองตัวห่อไข่บางหอม',
      price: 115,
      photoUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      type: 'special',
      available: true,
      createdAt: now - 86400000,
    },
  };

  const sampleAddressId = 'addr-seed-1';
  const customers: Record<string, CustomerProfile> = {
    [DEFAULT_USER_ID]: {
      userId: DEFAULT_USER_ID,
      name: 'คุณสมชาย ใจดี',
      phone: '0812345678',
      defaultAddressId: sampleAddressId,
      addresses: [
        {
          addressId: sampleAddressId,
          label: 'บ้าน',
          addressText: '88/12 ซอยอารีย์ 4 ถนนพหลโยธิน แขวงพญาไท เขตพญาไท กรุงเทพฯ',
          landmark: 'ใกล้ BTS อารีย์ ประตูสีขาว',
          lat: 13.7796,
          lng: 100.5446,
          phone: '0812345678',
          createdAt: now - 86400000 * 3,
        },
      ],
      createdAt: now - 86400000 * 3,
      updatedAt: now - 86400000,
    },
  };

  const sampleOrderId = 'BN8421K9';
  const orders: Record<string, Order> = {
    [sampleOrderId]: {
      orderId: sampleOrderId,
      shopId: shop1Id,
      shopName: shops[shop1Id].name,
      customerUserId: DEFAULT_USER_ID,
      delivery: {
        userId: DEFAULT_USER_ID,
        customerName: 'คุณสมชาย ใจดี',
        phone: '0812345678',
        addressLabel: 'บ้าน',
        addressText: '88/12 ซอยอารีย์ 4 ถนนพหลโยธิน แขวงพญาไท เขตพญาไท กรุงเทพฯ',
        landmark: 'ใกล้ BTS อารีย์ ประตูสีขาว',
        lat: 13.7796,
        lng: 100.5446,
      },
      items: [
        {
          itemId: 'm001',
          shopId: shop1Id,
          name: 'ข้าวกะเพราหมูสับไข่ดาว',
          price: 65,
          photoUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
          type: 'daily',
          qty: 2,
        },
        {
          itemId: 'm003',
          shopId: shop1Id,
          name: 'ข้าวซอยไก่เชียงใหม่',
          price: 89,
          photoUrl: '/src/assets/images/menu_khao_soi_1798698765102.jpg',
          type: 'special',
          qty: 1,
        },
      ],
      subtotal: 219,
      deliveryType: 'preorder',
      deliverySlot: '11:00 - 12:00 น.',
      distanceKm: null,
      shippingFee: 10,
      total: 229,
      promptpayId: shops[shop1Id].promptpayId,
      qrUrl: `/api/qr/${sampleOrderId}.png`,
      note: 'เผ็ดน้อย 1 กล่อง ไม่ใส่ผักชี',
      status: 'preparing',
      createdAt: now - 1000 * 60 * 35,
    },
  };

  const notifications: MerchantNotification[] = [
    {
      id: 'notif-seed-1',
      shopId: shop1Id,
      ownerUserId: DEFAULT_USER_ID,
      orderId: sampleOrderId,
      message: `มีออเดอร์ใหม่ #${sampleOrderId} ร้าน ${shops[shop1Id].name}\nรูปแบบ: พรีออเดอร์ (11:00 - 12:00 น.)\nค่าอาหาร 219 บ. + ค่าขนส่ง 10 บ. = 229 บาท\nผู้รับ: คุณสมชาย ใจดี · โทร 0812345678`,
      total: 229,
      read: false,
      createdAt: now - 1000 * 60 * 35,
    },
  ];

  return {
    shops,
    menuItems,
    customers,
    userState: {},
    carts: {},
    orders,
    riders: {},
    riderMessageRefs: {},
    riderPendingOrders: {},
    pendingProofImages: {},
    adminConfig: {
      passcodeHash: null,
      monthlyFee: DEFAULT_MONTHLY_FEE,
      trialDays: DEFAULT_TRIAL_DAYS,
      promptpayId: '',
      promptpayQrUrl: null,
      bankNote: '',
    },
    subscriptionPayments: {},
    notifications,
  };
}

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema> & {
        customers?: Record<string, Partial<CustomerProfile> & { lineId?: string; lineUserId?: string }>;
      };

      const migratedCustomers: Record<string, CustomerProfile> = {};
      for (const [key, value] of Object.entries(parsed.customers || {})) {
        const uid = (value.userId || value.lineUserId || (key === '100001' ? DEFAULT_USER_ID : key)).trim();
        if (!uid) continue;
        migratedCustomers[uid] = {
          userId: uid,
          name: value.name || '',
          phone: value.phone || '',
          defaultAddressId: value.defaultAddressId ?? null,
          addresses: Array.isArray(value.addresses) ? value.addresses : [],
          createdAt: value.createdAt || Date.now(),
          updatedAt: value.updatedAt || Date.now(),
        };
      }

      const loaded: DatabaseSchema = {
        shops: parsed.shops || {},
        menuItems: parsed.menuItems || {},
        customers: migratedCustomers,
        userState: parsed.userState || {},
        carts: parsed.carts || {},
        orders: parsed.orders || {},
        riders: parsed.riders && typeof parsed.riders === 'object' ? parsed.riders : {},
        riderMessageRefs:
          parsed.riderMessageRefs && typeof parsed.riderMessageRefs === 'object'
            ? parsed.riderMessageRefs
            : {},
        riderPendingOrders:
          parsed.riderPendingOrders && typeof parsed.riderPendingOrders === 'object'
            ? parsed.riderPendingOrders
            : {},
        pendingProofImages:
          parsed.pendingProofImages && typeof parsed.pendingProofImages === 'object'
            ? parsed.pendingProofImages
            : {},
        adminConfig: {
          passcodeHash: parsed.adminConfig?.passcodeHash ?? null,
          monthlyFee:
            typeof parsed.adminConfig?.monthlyFee === 'number' && parsed.adminConfig.monthlyFee > 0
              ? parsed.adminConfig.monthlyFee
              : DEFAULT_MONTHLY_FEE,
          trialDays:
            typeof parsed.adminConfig?.trialDays === 'number' && parsed.adminConfig.trialDays >= 1
              ? Math.floor(parsed.adminConfig.trialDays)
              : DEFAULT_TRIAL_DAYS,
          promptpayId: typeof parsed.adminConfig?.promptpayId === 'string' ? parsed.adminConfig.promptpayId : '',
          promptpayQrUrl: parsed.adminConfig?.promptpayQrUrl ?? null,
          bankNote: typeof parsed.adminConfig?.bankNote === 'string' ? parsed.adminConfig.bankNote : '',
        },
        subscriptionPayments:
          parsed.subscriptionPayments && typeof parsed.subscriptionPayments === 'object'
            ? parsed.subscriptionPayments
            : {},
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      };

      // Normalize legacy order delivery snapshots that stored customerLineId
      for (const order of Object.values(loaded.orders)) {
        const legacyOrder = order as Order & {
          customerLineId?: string;
          delivery?: Partial<OrderDeliverySnapshot> & { customerLineId?: string };
        };
        if (legacyOrder.delivery && !legacyOrder.delivery.userId) {
          legacyOrder.delivery.userId = order.customerUserId || DEFAULT_USER_ID;
        }
        if (legacyOrder.delivery && 'customerLineId' in legacyOrder.delivery) {
          delete legacyOrder.delivery.customerLineId;
        }
        if ('customerLineId' in legacyOrder) {
          delete legacyOrder.customerLineId;
        }
      }

      // Backfill default shop coordinates and 7-day trial for legacy records
      const nowBackfill = Date.now();
      for (const shop of Object.values(loaded.shops)) {
        if (typeof shop.lat !== 'number' || typeof shop.lng !== 'number') {
          if (shop.shopId === 'shop02') {
            shop.lat = 13.7685;
            shop.lng = 100.5385;
            shop.addressText = shop.addressText || 'ถนนพหลโยธิน ใกล้ BTS สนามเป้า เขตพญาไท กรุงเทพฯ';
          } else {
            shop.lat = 13.7795;
            shop.lng = 100.5449;
            shop.addressText = shop.addressText || 'ซอยอารีย์ 2 ถนนพหลโยธิน เขตพญาไท กรุงเทพฯ';
          }
        }
        if (typeof shop.trialEndsAt !== 'number' || !Number.isFinite(shop.trialEndsAt)) {
          shop.trialEndsAt = nowBackfill + loaded.adminConfig.trialDays * MS_PER_DAY;
          shop.subscriptionStatus = shop.subscriptionStatus || 'trial';
          shop.subscriptionPaidUntil = shop.subscriptionPaidUntil ?? null;
          shop.adminLocked = Boolean(shop.adminLocked);
        }
      }

      if (!loaded.riders || typeof loaded.riders !== 'object') {
        loaded.riders = {};
      }
      if (!loaded.customers[DEFAULT_USER_ID]) {
        const sampleAddressId = 'addr-seed-1';
        const now = Date.now();
        loaded.customers[DEFAULT_USER_ID] = {
          userId: DEFAULT_USER_ID,
          name: 'คุณสมชาย ใจดี',
          phone: '0812345678',
          defaultAddressId: sampleAddressId,
          addresses: [
            {
              addressId: sampleAddressId,
              label: 'บ้าน',
              addressText: '88/12 ซอยอารีย์ 4 ถนนพหลโยธิน แขวงพญาไท เขตพญาไท กรุงเทพฯ',
              landmark: 'ใกล้ BTS อารีย์ ประตูสีขาว',
              lat: 13.7796,
              lng: 100.5446,
              phone: '0812345678',
              createdAt: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
      }
      return loaded;
    }
  } catch (err) {
    console.error('Failed to read db.json, seeding fresh database:', err);
  }
  const seeded = buildSeedData();
  persistDatabase(seeded);
  return seeded;
}

function persistDatabase(data: DatabaseSchema) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export const db: DatabaseSchema = loadDatabase();

function save() {
  persistDatabase(db);
}

function normalizeShopDeliveryFlags(shop: Shop): Shop {
  const allowPreorder = shop.allowPreorder !== false;
  const allowInstant = shop.allowInstant !== false;
  const preorderSlots = getEffectivePreorderSlots(shop.preorderSlots);
  const openDays = getEffectiveOpenDays(shop.openDays);
  const openTime = getEffectiveOpenTime(shop.openTime);
  const closeTime = getEffectiveCloseTime(shop.closeTime);
  const manualStatus = getEffectiveManualStatus(shop.manualStatus);
  if (!allowPreorder && !allowInstant) {
    return {
      ...shop,
      allowPreorder: true,
      allowInstant: false,
      preorderSlots,
      openDays,
      openTime,
      closeTime,
      manualStatus,
    };
  }
  return {
    ...shop,
    allowPreorder,
    allowInstant,
    preorderSlots,
    openDays,
    openTime,
    closeTime,
    manualStatus,
  };
}

// Shops
export function createShop(
  ownerUserId: string,
  name: string,
  promptpayId: string,
  description?: string,
  coverUrl?: string | null,
  location?: {
    addressText?: string;
    lat?: number;
    lng?: number;
    allowPreorder?: boolean;
    allowInstant?: boolean;
    preorderSlots?: string[];
    openDays?: number[];
    openTime?: string;
    closeTime?: string;
    manualStatus?: Shop['manualStatus'];
  }
): Shop {
  const shopId = nanoid(6);
  const rawAllowPreorder = location?.allowPreorder !== false;
  const rawAllowInstant = location?.allowInstant !== false;
  const sanitizedSlots =
    location?.preorderSlots !== undefined
      ? sanitizePreorderSlots(location.preorderSlots)
      : [...PREORDER_SLOTS];
  const sanitizedDays =
    location?.openDays !== undefined ? sanitizeOpenDays(location.openDays) : [...ALL_WEEKDAYS];
  const now = Date.now();
  const trialDays =
    typeof db.adminConfig?.trialDays === 'number' && db.adminConfig.trialDays >= 1
      ? Math.floor(db.adminConfig.trialDays)
      : DEFAULT_TRIAL_DAYS;
  const shop: Shop = normalizeShopDeliveryFlags({
    shopId,
    name: name.trim(),
    description: description?.trim() || '',
    ownerUserId,
    promptpayId,
    addressText: location?.addressText?.trim() || '',
    lat: typeof location?.lat === 'number' && Number.isFinite(location.lat) ? location.lat : 13.7795,
    lng: typeof location?.lng === 'number' && Number.isFinite(location.lng) ? location.lng : 100.5449,
    coverUrl: coverUrl || null,
    allowPreorder: rawAllowPreorder,
    allowInstant: rawAllowInstant,
    preorderSlots: sanitizedSlots.length > 0 ? sanitizedSlots : [...PREORDER_SLOTS],
    openDays: sanitizedDays.length > 0 ? sanitizedDays : [...ALL_WEEKDAYS],
    openTime: getEffectiveOpenTime(location?.openTime),
    closeTime: getEffectiveCloseTime(location?.closeTime),
    manualStatus: getEffectiveManualStatus(location?.manualStatus),
    subscriptionStatus: 'trial',
    trialEndsAt: now + trialDays * MS_PER_DAY,
    subscriptionPaidUntil: null,
    adminLocked: false,
    adminLockReason: null,
    lastPaymentId: null,
    createdAt: now,
  });
  db.shops[shopId] = shop;
  save();
  return shop;
}

export function updateShop(
  shopId: string,
  patch: Partial<
    Pick<
      Shop,
      | 'name'
      | 'description'
      | 'promptpayId'
      | 'addressText'
      | 'lat'
      | 'lng'
      | 'promptpayQrUrl'
      | 'coverUrl'
      | 'allowPreorder'
      | 'allowInstant'
      | 'preorderSlots'
      | 'openDays'
      | 'openTime'
      | 'closeTime'
      | 'manualStatus'
    >
  >
): Shop | null {
  const existing = db.shops[shopId];
  if (!existing) return null;
  const nextAllowPreorder =
    patch.allowPreorder !== undefined ? Boolean(patch.allowPreorder) : existing.allowPreorder !== false;
  const nextAllowInstant =
    patch.allowInstant !== undefined ? Boolean(patch.allowInstant) : existing.allowInstant !== false;
  const nextPreorderSlots =
    patch.preorderSlots !== undefined
      ? sanitizePreorderSlots(patch.preorderSlots)
      : getEffectivePreorderSlots(existing.preorderSlots);
  const nextOpenDays =
    patch.openDays !== undefined
      ? sanitizeOpenDays(patch.openDays)
      : getEffectiveOpenDays(existing.openDays);
  db.shops[shopId] = normalizeShopDeliveryFlags({
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.promptpayId !== undefined ? { promptpayId: patch.promptpayId } : {}),
    ...(patch.addressText !== undefined ? { addressText: patch.addressText.trim() } : {}),
    ...(typeof patch.lat === 'number' && Number.isFinite(patch.lat) ? { lat: patch.lat } : {}),
    ...(typeof patch.lng === 'number' && Number.isFinite(patch.lng) ? { lng: patch.lng } : {}),
    ...(patch.promptpayQrUrl !== undefined ? { promptpayQrUrl: patch.promptpayQrUrl } : {}),
    ...(patch.coverUrl !== undefined ? { coverUrl: patch.coverUrl } : {}),
    allowPreorder: nextAllowPreorder,
    allowInstant: nextAllowInstant,
    preorderSlots:
      nextPreorderSlots.length > 0 ? nextPreorderSlots : getEffectivePreorderSlots(existing.preorderSlots),
    openDays: nextOpenDays.length > 0 ? nextOpenDays : getEffectiveOpenDays(existing.openDays),
    openTime:
      patch.openTime !== undefined
        ? getEffectiveOpenTime(patch.openTime)
        : getEffectiveOpenTime(existing.openTime),
    closeTime:
      patch.closeTime !== undefined
        ? getEffectiveCloseTime(patch.closeTime)
        : getEffectiveCloseTime(existing.closeTime),
    manualStatus:
      patch.manualStatus !== undefined
        ? getEffectiveManualStatus(patch.manualStatus)
        : getEffectiveManualStatus(existing.manualStatus),
  });
  save();
  return db.shops[shopId];
}

export function deleteShop(shopId: string): boolean {
  if (!db.shops[shopId]) return false;
  delete db.shops[shopId];
  for (const [itemId, item] of Object.entries(db.menuItems)) {
    if (item.shopId === shopId) {
      delete db.menuItems[itemId];
    }
  }
  save();
  return true;
}

export function getShopById(shopId: string): Shop | undefined {
  const shop = db.shops[shopId];
  return shop ? normalizeShopDeliveryFlags(shop) : undefined;
}

export function getShopsByOwner(userId: string): Shop[] {
  return Object.values(db.shops)
    .filter((s) => s.ownerUserId === userId)
    .map(normalizeShopDeliveryFlags)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getAllShops(): Shop[] {
  return Object.values(db.shops)
    .map(normalizeShopDeliveryFlags)
    .sort((a, b) => a.createdAt - b.createdAt);
}

// Menu Items
function normalizeAvailableDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function normalizeAvailableDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<number>();
  for (const val of raw) {
    const num = typeof val === 'number' ? val : Number(val);
    if (Number.isInteger(num) && num >= 0 && num <= 6) {
      valid.add(num);
    }
  }
  return WEEKDAY_ORDER.filter((d) => valid.has(d));
}

export function addMenuItem(input: {
  shopId: string;
  name: string;
  price: number;
  photoUrl: string | null;
  type: MenuType;
  availableDate?: string | null;
  availableDays?: number[];
  description?: string;
}): MenuItem {
  const itemId = nanoid(6);
  const item: MenuItem = {
    itemId,
    shopId: input.shopId,
    name: input.name.trim(),
    description: input.description?.trim() || '',
    price: Number(input.price),
    photoUrl: input.photoUrl || null,
    type: input.type,
    availableDate: input.type === 'special' ? normalizeAvailableDate(input.availableDate) : null,
    availableDays: input.type === 'special' ? normalizeAvailableDays(input.availableDays) : [],
    available: true,
    createdAt: Date.now(),
  };
  db.menuItems[itemId] = item;
  // Auto-set shop cover if shop has none yet
  const shop = db.shops[input.shopId];
  if (shop && !shop.coverUrl && item.photoUrl) {
    shop.coverUrl = item.photoUrl;
  }
  save();
  return item;
}

export function updateMenuItem(
  itemId: string,
  patch: Partial<
    Pick<
      MenuItem,
      'name' | 'description' | 'price' | 'photoUrl' | 'type' | 'availableDate' | 'availableDays' | 'available'
    >
  >
): MenuItem | null {
  const existing = db.menuItems[itemId];
  if (!existing) return null;
  const nextType = patch.type !== undefined ? patch.type : existing.type;
  const nextAvailableDate =
    nextType !== 'special'
      ? null
      : patch.availableDate !== undefined
      ? normalizeAvailableDate(patch.availableDate)
      : existing.availableDate ?? null;
  const nextAvailableDays =
    nextType !== 'special'
      ? []
      : patch.availableDays !== undefined
      ? normalizeAvailableDays(patch.availableDays)
      : existing.availableDays ?? [];
  db.menuItems[itemId] = {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.price !== undefined ? { price: Number(patch.price) } : {}),
    ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
    ...(patch.type !== undefined ? { type: patch.type } : {}),
    availableDate: nextAvailableDate,
    availableDays: nextAvailableDays,
    ...(patch.available !== undefined ? { available: patch.available } : {}),
  };
  save();
  return db.menuItems[itemId];
}

export function deleteMenuItem(itemId: string): boolean {
  if (!db.menuItems[itemId]) return false;
  delete db.menuItems[itemId];
  save();
  return true;
}

export function getMenuByShop(shopId: string, type?: MenuType): MenuItem[] {
  return Object.values(db.menuItems)
    .filter((m) => m.shopId === shopId && (type ? m.type === type : true))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getAllMenuItems(): MenuItem[] {
  return Object.values(db.menuItems).sort((a, b) => a.createdAt - b.createdAt);
}

// Conversation State (mirrors db.js userState)
export function setState(userId: string, state: Partial<UserState>) {
  const current = getState(userId);
  db.userState[userId] = {
    role: (state.role ?? current.role) as UserRole,
    step: state.step !== undefined ? state.step : current.step,
    data: state.data !== undefined ? state.data : current.data,
  };
  save();
}

export function getState(userId: string): UserState {
  return db.userState[userId] || { role: 'customer', step: null, data: {} };
}

export function clearState(userId: string) {
  const role = getState(userId).role || 'customer';
  db.userState[userId] = { role, step: null, data: {} };
  save();
}

// Cart
export function addToCart(userId: string, shopId: string, item: MenuItem, qty: number): Cart {
  const safeQty = Math.max(1, Math.min(99, Math.floor(qty)));
  if (!db.carts[userId] || db.carts[userId].shopId !== shopId) {
    db.carts[userId] = { shopId, items: [] };
  }
  const existing = db.carts[userId].items.find((i) => i.itemId === item.itemId);
  if (existing) {
    existing.qty = Math.min(99, existing.qty + safeQty);
  } else {
    const cartItem: CartItem = {
      itemId: item.itemId,
      shopId: item.shopId,
      name: item.name,
      price: item.price,
      photoUrl: item.photoUrl,
      type: item.type,
      qty: safeQty,
    };
    db.carts[userId].items.push(cartItem);
  }
  save();
  return db.carts[userId];
}

export function updateCartQty(userId: string, itemId: string, qty: number): Cart | null {
  const cart = db.carts[userId];
  if (!cart) return null;
  if (qty <= 0) {
    cart.items = cart.items.filter((i) => i.itemId !== itemId);
  } else {
    const target = cart.items.find((i) => i.itemId === itemId);
    if (target) {
      target.qty = Math.min(99, Math.floor(qty));
    }
  }
  if (cart.items.length === 0) {
    delete db.carts[userId];
    save();
    return null;
  }
  save();
  return cart;
}

export function getCart(userId: string): Cart | null {
  return db.carts[userId] || null;
}

export function clearCart(userId: string) {
  delete db.carts[userId];
  save();
}

// Orders
export function saveOrder(order: Order): Order {
  db.orders[order.orderId] = order;
  save();
  return order;
}

export function getOrderById(orderId: string): Order | null {
  return db.orders[orderId] || null;
}

export function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  deliveryProofUrl?: string | null
): Order | null {
  const existing = db.orders[orderId];
  if (!existing) return null;
  existing.status = status;
  if (status === 'paid' && !existing.paidAt) {
    existing.paidAt = Date.now();
  }
  if (status === 'completed') {
    if (!existing.deliveredAt) {
      existing.deliveredAt = Date.now();
    }
    if (deliveryProofUrl) {
      existing.deliveryProofUrl = deliveryProofUrl;
    }
  }
  save();
  return existing;
}

export function attachOrderPaymentSlip(orderId: string, paymentSlipUrl: string): Order | null {
  const existing = db.orders[orderId];
  if (!existing) return null;
  existing.paymentSlipUrl = paymentSlipUrl;
  existing.paidAt = Date.now();
  if (existing.status === 'pending_payment') {
    existing.status = 'paid';
  }
  save();
  return existing;
}

export function getAllOrders(): Order[] {
  return Object.values(db.orders).sort((a, b) => b.createdAt - a.createdAt);
}

export function getTodayOrdersByShop(shopId: string): Order[] {
  const today = new Date().toDateString();
  return Object.values(db.orders)
    .filter((o) => o.shopId === shopId && new Date(o.createdAt).toDateString() === today)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getOrderHistoryByCustomer(userId: string): Order[] {
  return Object.values(db.orders)
    .filter((o) => o.customerUserId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 20);
}

// Notifications
export function pushNotification(notification: Omit<MerchantNotification, 'id' | 'read' | 'createdAt'>): MerchantNotification {
  const entry: MerchantNotification = {
    id: `notif-${nanoid(8)}`,
    ...notification,
    read: false,
    createdAt: Date.now(),
  };
  db.notifications.unshift(entry);
  db.notifications = db.notifications.slice(0, 50);
  save();
  return entry;
}

export function getNotifications(ownerUserId?: string): MerchantNotification[] {
  if (!ownerUserId) return db.notifications;
  return db.notifications.filter((n) => n.ownerUserId === ownerUserId || n.ownerUserId === DEFAULT_USER_ID);
}

export function markAllNotificationsRead(ownerUserId?: string) {
  for (const n of db.notifications) {
    if (!ownerUserId || n.ownerUserId === ownerUserId || n.ownerUserId === DEFAULT_USER_ID) {
      n.read = true;
    }
  }
  save();
}

// Customers keyed directly by LINE UID (userId)
export function sanitizeLineUserId(raw: string): string {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function isValidLineUserId(raw: string): boolean {
  const clean = sanitizeLineUserId(raw);
  return clean.length >= 3 && clean.length <= 128;
}

export function ensureCustomer(rawUserId: string): CustomerProfile | null {
  const userId = sanitizeLineUserId(rawUserId);
  if (!isValidLineUserId(userId)) return null;
  const existing = db.customers[userId];
  if (existing) {
    return existing;
  }
  const now = Date.now();
  const created: CustomerProfile = {
    userId,
    name: '',
    phone: '',
    defaultAddressId: null,
    addresses: [],
    createdAt: now,
    updatedAt: now,
  };
  db.customers[userId] = created;
  save();
  return created;
}

export function getCustomerByUserId(rawUserId: string): CustomerProfile | null {
  const userId = sanitizeLineUserId(rawUserId);
  if (!userId) return null;
  return db.customers[userId] || null;
}

export function getAllCustomers(): CustomerProfile[] {
  return Object.values(db.customers).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertCustomer(input: {
  userId: string;
  name: string;
  phone: string;
  initialAddress?: Omit<SavedAddress, 'addressId' | 'createdAt'>;
}): CustomerProfile {
  const userId = sanitizeLineUserId(input.userId) || DEFAULT_USER_ID;
  const cleanPhone = String(input.phone || '').replace(/[^\d+]/g, '');
  const now = Date.now();
  const existing = db.customers[userId];

  if (!existing) {
    const addresses: SavedAddress[] = [];
    let defaultAddressId: string | null = null;
    if (input.initialAddress && input.initialAddress.addressText.trim()) {
      const addrId = `addr-${nanoid(6)}`;
      addresses.push({
        addressId: addrId,
        label: input.initialAddress.label.trim() || 'บ้าน',
        addressText: input.initialAddress.addressText.trim(),
        landmark: input.initialAddress.landmark?.trim() || '',
        lat: Number(input.initialAddress.lat),
        lng: Number(input.initialAddress.lng),
        phone: String(input.initialAddress.phone || cleanPhone).replace(/[^\d+]/g, ''),
        createdAt: now,
      });
      defaultAddressId = addrId;
    }
    const created: CustomerProfile = {
      userId,
      name: input.name.trim(),
      phone: cleanPhone,
      defaultAddressId,
      addresses,
      createdAt: now,
      updatedAt: now,
    };
    db.customers[userId] = created;
    save();
    return created;
  }

  existing.name = input.name.trim() || existing.name;
  existing.phone = cleanPhone || existing.phone;
  if (input.initialAddress && input.initialAddress.addressText.trim()) {
    const addrId = `addr-${nanoid(6)}`;
    existing.addresses.unshift({
      addressId: addrId,
      label: input.initialAddress.label.trim() || 'ที่อยู่ใหม่',
      addressText: input.initialAddress.addressText.trim(),
      landmark: input.initialAddress.landmark?.trim() || '',
      lat: Number(input.initialAddress.lat),
      lng: Number(input.initialAddress.lng),
      phone: String(input.initialAddress.phone || cleanPhone).replace(/[^\d+]/g, ''),
      createdAt: now,
    });
    if (!existing.defaultAddressId) {
      existing.defaultAddressId = addrId;
    }
  }
  existing.updatedAt = now;
  save();
  return existing;
}

export function addCustomerAddress(
  rawUserId: string,
  address: Omit<SavedAddress, 'addressId' | 'createdAt'>,
  setDefault = false
): CustomerProfile | null {
  const customer = ensureCustomer(rawUserId);
  if (!customer) return null;
  const addrId = `addr-${nanoid(6)}`;
  const newAddr: SavedAddress = {
    addressId: addrId,
    label: address.label.trim() || 'ที่อยู่จัดส่ง',
    addressText: address.addressText.trim(),
    landmark: address.landmark?.trim() || '',
    lat: Number(address.lat),
    lng: Number(address.lng),
    phone: String(address.phone || customer.phone).replace(/[^\d+]/g, ''),
    createdAt: Date.now(),
  };
  customer.addresses.unshift(newAddr);
  if (setDefault || !customer.defaultAddressId) {
    customer.defaultAddressId = addrId;
    if (newAddr.phone) {
      customer.phone = newAddr.phone;
    }
  }
  customer.updatedAt = Date.now();
  save();
  return customer;
}

export function updateCustomerAddress(
  rawUserId: string,
  addressId: string,
  patch: Partial<Omit<SavedAddress, 'addressId' | 'createdAt'>>,
  setDefault = false
): CustomerProfile | null {
  const customer = getCustomerByUserId(rawUserId);
  if (!customer) return null;
  const target = customer.addresses.find((a) => a.addressId === addressId);
  if (!target) return null;
  if (patch.label !== undefined) target.label = patch.label.trim() || target.label;
  if (patch.addressText !== undefined) target.addressText = patch.addressText.trim();
  if (patch.landmark !== undefined) target.landmark = patch.landmark.trim();
  if (patch.lat !== undefined) target.lat = Number(patch.lat);
  if (patch.lng !== undefined) target.lng = Number(patch.lng);
  if (patch.phone !== undefined) target.phone = String(patch.phone).replace(/[^\d+]/g, '');
  if (setDefault) {
    customer.defaultAddressId = addressId;
    if (target.phone) customer.phone = target.phone;
  }
  customer.updatedAt = Date.now();
  save();
  return customer;
}

export function deleteCustomerAddress(rawUserId: string, addressId: string): CustomerProfile | null {
  const customer = getCustomerByUserId(rawUserId);
  if (!customer) return null;
  customer.addresses = customer.addresses.filter((a) => a.addressId !== addressId);
  if (customer.defaultAddressId === addressId) {
    customer.defaultAddressId = customer.addresses[0]?.addressId || null;
  }
  customer.updatedAt = Date.now();
  save();
  return customer;
}

export function getOrdersByCustomerUserId(rawUserId: string): Order[] {
  const userId = sanitizeLineUserId(rawUserId);
  if (!userId) return [];
  return Object.values(db.orders)
    .filter((o) => o.customerUserId === userId || o.delivery?.userId === userId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Riders & Dispatch
export function normalizePhoneDigits(raw?: string | null): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('66') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function isRealLineUserId(raw?: string | null): boolean {
  return Boolean(raw && /^U[0-9a-f]{16,}$/i.test(String(raw).trim()));
}

export function findLineUidByPhone(rawPhone: string): string | null {
  const target = normalizePhoneDigits(rawPhone);
  if (target.length < 9) return null;

  for (const rider of Object.values(db.riders)) {
    if (isRealLineUserId(rider.lineUserId) && normalizePhoneDigits(rider.phone) === target) {
      return rider.lineUserId!;
    }
  }

  for (const customer of Object.values(db.customers)) {
    if (!isRealLineUserId(customer.userId)) continue;
    if (normalizePhoneDigits(customer.phone) === target) {
      return customer.userId;
    }
    if (
      Array.isArray(customer.addresses) &&
      customer.addresses.some((a) => normalizePhoneDigits(a.phone) === target)
    ) {
      return customer.userId;
    }
  }

  return null;
}

function generateRiderInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'RD';
  for (let i = 0; i < 4; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function createRider(
  shopId: string,
  name: string,
  rawPhone: string,
  lineUserId?: string | null
): Rider {
  const riderId = `rd-${nanoid(8)}`;
  const phone = normalizePhoneDigits(rawPhone);
  let inviteCode = generateRiderInviteCode();
  const existingCodes = new Set(Object.values(db.riders).map((r) => r.inviteCode));
  while (existingCodes.has(inviteCode)) {
    inviteCode = generateRiderInviteCode();
  }
  const rider: Rider = {
    riderId,
    shopId,
    name: name.trim(),
    phone,
    lineUserId: lineUserId && isRealLineUserId(lineUserId) ? lineUserId : null,
    inviteCode,
    status: 'pending',
    inviteSentAt: null,
    respondedAt: null,
    createdAt: Date.now(),
  };
  db.riders[riderId] = rider;
  save();
  return rider;
}

export function getRiderById(riderId: string): Rider | undefined {
  return db.riders[riderId];
}

export function getRidersByShop(shopId: string): Rider[] {
  return Object.values(db.riders)
    .filter((r) => r.shopId === shopId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getAllRiders(): Rider[] {
  return Object.values(db.riders).sort((a, b) => b.createdAt - a.createdAt);
}

export function findRidersByInviteOrPhone(token: string): Rider[] {
  const raw = String(token || '').trim();
  const upper = raw.toUpperCase();
  const byCode = Object.values(db.riders).filter((r) => r.inviteCode.toUpperCase() === upper);
  if (byCode.length > 0) return byCode;

  const digits = normalizePhoneDigits(raw);
  if (digits.length >= 9) {
    return Object.values(db.riders).filter((r) => normalizePhoneDigits(r.phone) === digits);
  }
  return [];
}

export function updateRider(
  riderId: string,
  patch: Partial<Pick<Rider, 'name' | 'phone' | 'lineUserId' | 'status' | 'inviteSentAt' | 'respondedAt'>>
): Rider | null {
  const existing = db.riders[riderId];
  if (!existing) return null;
  db.riders[riderId] = {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.phone !== undefined ? { phone: normalizePhoneDigits(patch.phone) } : {}),
    ...(patch.lineUserId !== undefined ? { lineUserId: patch.lineUserId } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.inviteSentAt !== undefined ? { inviteSentAt: patch.inviteSentAt } : {}),
    ...(patch.respondedAt !== undefined ? { respondedAt: patch.respondedAt } : {}),
  };
  save();
  return db.riders[riderId];
}

export function deleteRider(riderId: string): boolean {
  if (!db.riders[riderId]) return false;
  delete db.riders[riderId];
  save();
  return true;
}

export function assignOrderRider(
  orderId: string,
  assignment: OrderRiderAssignment | null,
  options?: { setStatus?: OrderStatus; addRejectedRiderId?: string }
): Order | null {
  const order = db.orders[orderId];
  if (!order) return null;
  order.rider = assignment;
  if (options?.setStatus) {
    order.status = options.setStatus;
  }
  if (options?.addRejectedRiderId) {
    const prev = Array.isArray(order.rejectedRiderIds) ? order.rejectedRiderIds : [];
    if (!prev.includes(options.addRejectedRiderId)) {
      order.rejectedRiderIds = [...prev, options.addRejectedRiderId];
    }
  }
  save();
  return order;
}

export function recordRiderMessageRef(
  messageId: string,
  ref: { orderId: string; riderId: string; shopId: string; lineUserId: string }
): void {
  const cleanId = String(messageId || '').trim();
  if (!cleanId) return;
  if (!db.riderMessageRefs) db.riderMessageRefs = {};
  const now = Date.now();
  db.riderMessageRefs[cleanId] = {
    orderId: ref.orderId,
    riderId: ref.riderId,
    shopId: ref.shopId,
    lineUserId: ref.lineUserId,
    createdAt: now,
  };
  // Prune entries older than 7 days or cap at 500 most recent
  const cutoff = now - 7 * 24 * 60 * 60 * 1000;
  const entries = Object.entries(db.riderMessageRefs).filter(([, v]) => v.createdAt >= cutoff);
  if (entries.length > 500) {
    entries.sort((a, b) => b[1].createdAt - a[1].createdAt);
    db.riderMessageRefs = Object.fromEntries(entries.slice(0, 500));
  } else if (entries.length !== Object.keys(db.riderMessageRefs).length) {
    db.riderMessageRefs = Object.fromEntries(entries);
  }
  save();
}

export function getRiderMessageRef(messageId: string): RiderMessageRef | null {
  const cleanId = String(messageId || '').trim();
  if (!cleanId || !db.riderMessageRefs) return null;
  return db.riderMessageRefs[cleanId] || null;
}

export function getActiveDeliveriesByRiderLineUid(lineUserId: string): Order[] {
  const cleanUid = String(lineUserId || '').trim();
  if (!cleanUid) return [];
  const matchingRiderIds = new Set(
    Object.values(db.riders)
      .filter((r) => r.lineUserId === cleanUid)
      .map((r) => r.riderId)
  );
  if (matchingRiderIds.size === 0) return [];
  return Object.values(db.orders)
    .filter(
      (o) =>
        o.status === 'delivering' &&
        o.rider?.status === 'accepted' &&
        matchingRiderIds.has(o.rider.riderId)
    )
    .sort((a, b) => (b.rider?.assignedAt || b.createdAt) - (a.rider?.assignedAt || a.createdAt));
}

export function getOrderAssignedToRiderLineUid(orderId: string, lineUserId: string): Order | null {
  const order = db.orders[orderId];
  if (!order || !order.rider || order.rider.status !== 'accepted') return null;
  const rider = db.riders[order.rider.riderId];
  if (!rider || rider.lineUserId !== lineUserId) return null;
  return order;
}

export function setRiderPendingOrder(lineUserId: string, orderId: string, ttlMs = 15 * 60 * 1000): void {
  if (!db.riderPendingOrders) db.riderPendingOrders = {};
  db.riderPendingOrders[lineUserId] = {
    orderId,
    expiresAt: Date.now() + ttlMs,
  };
  save();
}

export function getRiderPendingOrder(lineUserId: string): string | null {
  if (!db.riderPendingOrders) return null;
  const entry = db.riderPendingOrders[lineUserId];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete db.riderPendingOrders[lineUserId];
    save();
    return null;
  }
  return entry.orderId;
}

export function clearRiderPendingOrder(lineUserId: string): void {
  if (!db.riderPendingOrders || !db.riderPendingOrders[lineUserId]) return;
  delete db.riderPendingOrders[lineUserId];
  save();
}

export function savePendingProofImage(
  token: string,
  lineUserId: string,
  proofUrl: string,
  ttlMs = 30 * 60 * 1000
): void {
  if (!db.pendingProofImages) db.pendingProofImages = {};
  const now = Date.now();
  for (const [k, v] of Object.entries(db.pendingProofImages)) {
    if (now > v.expiresAt) delete db.pendingProofImages[k];
  }
  db.pendingProofImages[token] = {
    lineUserId,
    proofUrl,
    expiresAt: now + ttlMs,
  };
  save();
}

export function getPendingProofImage(token: string): PendingProofImage | null {
  if (!db.pendingProofImages) return null;
  const entry = db.pendingProofImages[token];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete db.pendingProofImages[token];
    save();
    return null;
  }
  return entry;
}

export function deletePendingProofImage(token: string): void {
  if (!db.pendingProofImages || !db.pendingProofImages[token]) return;
  delete db.pendingProofImages[token];
  save();
}

// Admin config & Merchant Subscription Payments
export function getAdminConfig(): AdminConfigSchema {
  if (!db.adminConfig) {
    db.adminConfig = {
      passcodeHash: null,
      monthlyFee: DEFAULT_MONTHLY_FEE,
      trialDays: DEFAULT_TRIAL_DAYS,
      promptpayId: '',
      promptpayQrUrl: null,
      bankNote: '',
    };
  }
  return db.adminConfig;
}

export function getPublicSubscriptionConfig(): SubscriptionConfig {
  const cfg = getAdminConfig();
  return {
    monthlyFee: cfg.monthlyFee,
    trialDays: cfg.trialDays,
    promptpayId: cfg.promptpayId,
    promptpayQrUrl: cfg.promptpayQrUrl ?? null,
    bankNote: cfg.bankNote || '',
  };
}

export function updateAdminConfig(
  patch: Partial<Pick<SubscriptionConfig, 'monthlyFee' | 'trialDays' | 'promptpayId' | 'promptpayQrUrl' | 'bankNote'>>
): SubscriptionConfig {
  const cfg = getAdminConfig();
  db.adminConfig = {
    ...cfg,
    ...(typeof patch.monthlyFee === 'number' && Number.isFinite(patch.monthlyFee) && patch.monthlyFee > 0
      ? { monthlyFee: Math.round(patch.monthlyFee * 100) / 100 }
      : {}),
    ...(typeof patch.trialDays === 'number' && Number.isFinite(patch.trialDays) && patch.trialDays >= 1
      ? { trialDays: Math.min(90, Math.floor(patch.trialDays)) }
      : {}),
    ...(patch.promptpayId !== undefined ? { promptpayId: patch.promptpayId.trim() } : {}),
    ...(patch.promptpayQrUrl !== undefined ? { promptpayQrUrl: patch.promptpayQrUrl } : {}),
    ...(patch.bankNote !== undefined ? { bankNote: patch.bankNote.trim() } : {}),
  };
  save();
  return getPublicSubscriptionConfig();
}

export function setAdminPasscodeHash(passcodeHash: string): void {
  const cfg = getAdminConfig();
  db.adminConfig = {
    ...cfg,
    passcodeHash,
  };
  save();
}

export function updateShopSubscription(
  shopId: string,
  patch: Partial<
    Pick<
      Shop,
      | 'subscriptionStatus'
      | 'trialEndsAt'
      | 'subscriptionPaidUntil'
      | 'adminLocked'
      | 'adminLockReason'
      | 'lastPaymentId'
    >
  >
): Shop | null {
  const existing = db.shops[shopId];
  if (!existing) return null;
  db.shops[shopId] = {
    ...existing,
    ...(patch.subscriptionStatus !== undefined ? { subscriptionStatus: patch.subscriptionStatus } : {}),
    ...(patch.trialEndsAt !== undefined ? { trialEndsAt: patch.trialEndsAt } : {}),
    ...(patch.subscriptionPaidUntil !== undefined
      ? { subscriptionPaidUntil: patch.subscriptionPaidUntil }
      : {}),
    ...(patch.adminLocked !== undefined ? { adminLocked: patch.adminLocked } : {}),
    ...(patch.adminLockReason !== undefined ? { adminLockReason: patch.adminLockReason } : {}),
    ...(patch.lastPaymentId !== undefined ? { lastPaymentId: patch.lastPaymentId } : {}),
  };
  save();
  return db.shops[shopId];
}

export function createSubscriptionPayment(input: {
  shopId: string;
  shopName: string;
  ownerUserId: string;
  amount: number;
  slipUrl: string;
  note?: string;
}): SubscriptionPayment {
  if (!db.subscriptionPayments) db.subscriptionPayments = {};
  const paymentId = `sub-${nanoid(8)}`;
  const payment: SubscriptionPayment = {
    paymentId,
    shopId: input.shopId,
    shopName: input.shopName,
    ownerUserId: input.ownerUserId,
    amount: input.amount,
    slipUrl: input.slipUrl,
    note: input.note?.trim() || '',
    status: 'pending',
    createdAt: Date.now(),
    reviewedAt: null,
    rejectReason: null,
  };
  db.subscriptionPayments[paymentId] = payment;
  if (db.shops[input.shopId]) {
    db.shops[input.shopId].subscriptionStatus = 'pending_approval';
    db.shops[input.shopId].lastPaymentId = paymentId;
  }
  save();
  return payment;
}

export function getSubscriptionPaymentById(paymentId: string): SubscriptionPayment | undefined {
  return db.subscriptionPayments?.[paymentId];
}

export function getAllSubscriptionPayments(): SubscriptionPayment[] {
  return Object.values(db.subscriptionPayments || {}).sort((a, b) => b.createdAt - a.createdAt);
}

export function updateSubscriptionPayment(
  paymentId: string,
  patch: Partial<Pick<SubscriptionPayment, 'status' | 'reviewedAt' | 'rejectReason'>>
): SubscriptionPayment | null {
  const existing = db.subscriptionPayments?.[paymentId];
  if (!existing) return null;
  db.subscriptionPayments[paymentId] = {
    ...existing,
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.reviewedAt !== undefined ? { reviewedAt: patch.reviewedAt } : {}),
    ...(patch.rejectReason !== undefined ? { rejectReason: patch.rejectReason } : {}),
  };
  save();
  return db.subscriptionPayments[paymentId];
}


