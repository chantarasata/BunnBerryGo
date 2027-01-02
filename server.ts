import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import { createServer as createViteServer } from 'vite';
import * as line from '@line/bot-sdk';
import {
  DEFAULT_USER_ID,
  addCustomerAddress,
  addMenuItem,
  addToCart,
  attachOrderPaymentSlip,
  assignOrderRider,
  clearCart,
  clearRiderPendingOrder,
  clearState,
  createRider,
  createShop,
  createSubscriptionPayment,
  deleteCustomerAddress,
  deleteMenuItem,
  deletePendingProofImage,
  deleteRider,
  deleteShop,
  ensureCustomer,
  findLineUidByPhone,
  findRidersByInviteOrPhone,
  getActiveDeliveriesByRiderLineUid,
  getAdminConfig,
  getAllMenuItems,
  getAllOrders,
  getAllRiders,
  getAllShops,
  getAllSubscriptionPayments,
  getCart,
  getCustomerByUserId,
  getMenuByShop,
  getNotifications,
  getOrderAssignedToRiderLineUid,
  getOrderById,
  getOrderHistoryByCustomer,
  getOrdersByCustomerUserId,
  getPendingProofImage,
  getPublicSubscriptionConfig,
  getRiderById,
  getRiderMessageRef,
  getRiderPendingOrder,
  getRidersByShop,
  getShopById,
  getShopsByOwner,
  getState,
  getSubscriptionPaymentById,
  getTodayOrdersByShop,
  isValidLineUserId,
  markAllNotificationsRead,
  normalizePhoneDigits,
  pushNotification,
  recordRiderMessageRef,
  sanitizeLineUserId,
  saveOrder,
  savePendingProofImage,
  setAdminPasscodeHash,
  setRiderPendingOrder,
  setState,
  updateAdminConfig,
  updateCartQty,
  updateCustomerAddress,
  updateMenuItem,
  updateOrderStatus,
  updateRider,
  updateShop,
  updateShopSubscription,
  updateSubscriptionPayment,
  upsertCustomer,
} from './server/store.ts';
import {
  QR_DIR,
  generatePromptPayQR,
  generateShopPromptPayQR,
  isValidPromptPayId,
  sanitizePromptPayId,
} from './server/qr.ts';
import {
  RICH_MENU_IMAGES,
  buildRichMenuSpecs,
  cartFlex,
  menuListFlex,
  orderHistoryFlex,
  orderOnWebFlex,
  orderStatusUpdateFlex,
  orderSummaryFlex,
  qtySelectFlex,
  quickActionFlex,
  riderInfoWithShopMapFlex,
  riderInviteFlex,
  riderJobOfferFlex,
  riderSelectProofOrderFlex,
  shopListFlex,
} from './server/flexMessages.ts';
import {
  PREORDER_SLOTS,
  computeShipping,
  getEffectivePreorderSlots,
  isValidPreorderSlot,
  sanitizePreorderSlots,
  type DeliveryType,
  type PreorderSlot,
} from './src/lib/shipping.ts';
import {
  ALL_WEEKDAYS,
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  getEffectiveCloseTime,
  getEffectiveManualStatus,
  getEffectiveOpenDays,
  getEffectiveOpenTime,
  getShopOpenState,
  isValidTimeHHMM,
  sanitizeOpenDays,
} from './src/lib/shopHours.ts';
import {
  MS_PER_DAY,
  getShopSubscriptionState,
} from './src/lib/subscription.ts';
import type {
  LineQuickReplyItem,
  LineSimMessage,
  MenuType,
  Order,
  OrderDeliverySnapshot,
  OrderStatus,
  UserRole,
} from './src/types.ts';

dotenv.config();

function readCliArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === `--${name}` && args[i + 1]) {
      return args[i + 1];
    }
    if (arg.startsWith(`--${name}=`)) {
      return arg.slice(name.length + 3);
    }
  }
  return undefined;
}

const cliPort = readCliArg('port');
const cliHost = readCliArg('host');
const PORT = Number(cliPort || process.env.PORT || 3000);
const HOST = cliHost || '0.0.0.0';
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(QR_DIR)) fs.mkdirSync(QR_DIR, { recursive: true });

function getLineStatus() {
  const hasAccessToken = Boolean(
    process.env.CHANNEL_ACCESS_TOKEN && process.env.CHANNEL_ACCESS_TOKEN !== 'YOUR_CHANNEL_ACCESS_TOKEN'
  );
  const hasChannelSecret = Boolean(
    process.env.CHANNEL_SECRET && process.env.CHANNEL_SECRET !== 'YOUR_CHANNEL_SECRET'
  );
  return {
    configured: hasAccessToken && hasChannelSecret,
    hasAccessToken,
    hasChannelSecret,
    webhookPath: '/webhook',
    baseUrl: process.env.BASE_URL || process.env.APP_URL || '',
  };
}

const LINE_UID_REQUIRED_MSG =
  'กรุณาเพิ่มเพื่อน LINE OA @HomeBox และเข้าใช้งานผ่าน LINE เท่านั้น';

function isRealLineUid(raw?: string | null): boolean {
  return Boolean(raw && /^U[0-9a-f]{16,}$/i.test(String(raw).trim()));
}

// System Admin Auth Helpers (process.env.ADMIN_PASSCODE overrides first-run claimed scrypt hash)
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const adminSessions = new Map<string, number>();

function hashPasscodeScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(password: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function isAdminConfigured(): boolean {
  const envPass = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) return true;
  return Boolean(getAdminConfig().passcodeHash);
}

function verifyAdminPassword(password: string): boolean {
  const clean = String(password || '');
  if (!clean) return false;
  const envPass = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return verifyEnvPasscode(clean, envPass);
  }
  const storedHash = getAdminConfig().passcodeHash;
  if (!storedHash) return false;
  return verifyPasscodeScrypt(clean, storedHash);
}

function createAdminSessionToken(): string {
  const now = Date.now();
  for (const [k, exp] of adminSessions.entries()) {
    if (now > exp) adminSessions.delete(k);
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, now + ADMIN_SESSION_TTL_MS);
  return token;
}

function readBearerToken(req: express.Request): string | null {
  const header = String(req.headers.authorization || '').trim();
  const match = header.match(/^Bearer\s+([a-f0-9]{32,128})$/i);
  return match ? match[1] : null;
}

function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = readBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบแอดมินก่อนใช้งาน' });
    return;
  }
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    if (expiresAt) adminSessions.delete(token);
    res.status(401).json({ error: 'เซสชันแอดมินหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
    return;
  }
  next();
}

function checkShopLockedMessage(shop: {
  createdAt: number;
  trialEndsAt?: number;
  subscriptionPaidUntil?: number | null;
  subscriptionStatus?: 'trial' | 'active' | 'pending_approval' | 'expired' | 'locked';
  adminLocked?: boolean;
  adminLockReason?: string | null;
}): string | null {
  const state = getShopSubscriptionState(shop);
  if (!state.isLocked) return null;
  if (state.status === 'locked') {
    return `ร้านค้าถูกระงับโดยแอดมิน: ${state.description}`;
  }
  if (state.status === 'pending_approval') {
    return 'ร้านค้าถูกล็อคชั่วคราวระหว่างรอแอดมินตรวจสอบการชำระค่าบริการรายเดือน';
  }
  return 'ครบกำหนดทดลองใช้ฟรี 7 วัน หรือหมดอายุรอบบิลรายเดือนแล้ว กรุณาชำระค่าบริการและรอแอดมินอนุมัติเพื่อปลดล็อค';
}

let cachedLineChatUrl: string | null = null;
let cachedLineBasicId: string | null = null;
let lineBotInfoFetchedAt = 0;

async function getLineBotInfo(): Promise<{ lineChatUrl: string; lineBasicId?: string }> {
  const status = getLineStatus();
  if (!status.configured || !process.env.CHANNEL_ACCESS_TOKEN) {
    return { lineChatUrl: 'https://line.me/R/nv/chat' };
  }
  const now = Date.now();
  if (cachedLineChatUrl && now - lineBotInfoFetchedAt < 6 * 60 * 60 * 1000) {
    return { lineChatUrl: cachedLineChatUrl, lineBasicId: cachedLineBasicId || undefined };
  }
  try {
    const resp = await fetch('https://api.line.me/v2/bot/info', {
      headers: { Authorization: `Bearer ${process.env.CHANNEL_ACCESS_TOKEN}` },
    });
    if (resp.ok) {
      const info = (await resp.json()) as { basicId?: string };
      if (info.basicId && /^@[a-zA-Z0-9._-]+$/.test(info.basicId)) {
        cachedLineBasicId = info.basicId;
        cachedLineChatUrl = `https://line.me/R/ti/p/${encodeURIComponent(info.basicId)}`;
        lineBotInfoFetchedAt = now;
        return { lineChatUrl: cachedLineChatUrl, lineBasicId: cachedLineBasicId };
      }
    }
  } catch (err) {
    console.warn('Could not fetch LINE bot info:', err);
  }
  lineBotInfoFetchedAt = now;
  return {
    lineChatUrl: cachedLineChatUrl || 'https://line.me/R/nv/chat',
    lineBasicId: cachedLineBasicId || undefined,
  };
}

async function getLineChatUrl(): Promise<string> {
  const info = await getLineBotInfo();
  return info.lineChatUrl;
}

function buildRiderOaMessageUrl(lineBasicId: string | undefined, message: string): string | undefined {
  if (!lineBasicId || !/^@[a-zA-Z0-9._-]+$/.test(lineBasicId)) return undefined;
  return `https://line.me/R/oaMessage/${encodeURIComponent(lineBasicId)}/?${encodeURIComponent(message)}`;
}

async function pushMerchantText(ownerUserId: string, text: string): Promise<void> {
  const lineClient = getLineClient();
  if (!lineClient || !isRealLineUid(ownerUserId)) return;
  try {
    await lineClient.pushMessage({
      to: ownerUserId,
      messages: [{ type: 'text', text }],
    });
  } catch (err) {
    console.error('LINE merchant pushMessage failed:', err);
  }
}

function getRiderShops(lineUserId: string) {
  const seen = new Set<string>();
  const shops: Array<NonNullable<ReturnType<typeof getShopById>>> = [];
  for (const r of getAllRiders()) {
    if (r.lineUserId !== lineUserId) continue;
    if (seen.has(r.shopId)) continue;
    const s = getShopById(r.shopId);
    if (s) {
      seen.add(r.shopId);
      shops.push(s);
    }
  }
  return shops;
}

async function pushRiderInvite(rider: { riderId: string; lineUserId?: string | null }, shopName: string): Promise<boolean> {
  const lineClient = getLineClient();
  const fullRider = getRiderById(rider.riderId);
  if (!lineClient || !fullRider || !isRealLineUid(fullRider.lineUserId)) {
    return false;
  }
  try {
    const shop = getShopById(fullRider.shopId);
    const flex = riderInviteFlex(shopName, fullRider, shop);
    await lineClient.pushMessage({
      to: fullRider.lineUserId!,
      messages: [flex as unknown as line.messagingApi.Message],
    });
    updateRider(fullRider.riderId, { inviteSentAt: Date.now() });
    return true;
  } catch (err) {
    console.error('LINE rider invite pushMessage failed:', err);
    return false;
  }
}

async function pushRiderJobOffer(order: Order, riderId: string): Promise<boolean> {
  const lineClient = getLineClient();
  const rider = getRiderById(riderId);
  if (!lineClient || !rider || !isRealLineUid(rider.lineUserId)) {
    return false;
  }
  try {
    const shop = getShopById(order.shopId);
    const flex = riderJobOfferFlex(order, rider, shop);
    const resp = (await lineClient.pushMessage({
      to: rider.lineUserId!,
      messages: [flex as unknown as line.messagingApi.Message],
    })) as { sentMessages?: Array<{ id?: string }> } | undefined;
    for (const sm of resp?.sentMessages || []) {
      if (sm?.id) {
        recordRiderMessageRef(sm.id, {
          orderId: order.orderId,
          riderId: rider.riderId,
          shopId: order.shopId,
          lineUserId: rider.lineUserId!,
        });
      }
    }
    return true;
  } catch (err) {
    console.error('LINE rider job offer pushMessage failed:', err);
    return false;
  }
}

async function downloadLineImageToUploads(
  messageId: string,
  orderIdTag: string
): Promise<{ url: string } | { error: string }> {
  const token = process.env.CHANNEL_ACCESS_TOKEN;
  if (!token) {
    return { error: 'ระบบยังไม่ได้ตั้งค่า LINE CHANNEL_ACCESS_TOKEN' };
  }
  try {
    const resp = await fetch(
      `https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!resp.ok) {
      return { error: 'ไม่สามารถดาวน์โหลดรูปภาพจาก LINE ได้ กรุณาลองส่งใหม่อีกครั้ง' };
    }
    const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const ext = extMap[contentType];
    if (!ext) {
      return { error: 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPG หรือ WEBP เท่านั้น' };
    }
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0) {
      return { error: 'ไม่พบข้อมูลรูปภาพ กรุณาลองส่งใหม่อีกครั้ง' };
    }
    if (buffer.length > 5 * 1024 * 1024) {
      return { error: 'ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB' };
    }
    const safeTag = orderIdTag.replace(/[^a-zA-Z0-9_-]/g, '') || 'rider';
    const filename = `proof-${safeTag}-${nanoid(6)}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
    return { url: `/api/uploads/${filename}` };
  } catch (err) {
    console.error('downloadLineImageToUploads failed:', err);
    return { error: 'เกิดข้อผิดพลาดขณะบันทึกรูปหลักฐาน กรุณาลองใหม่อีกครั้ง' };
  }
}

async function completeOrderByRiderProof(
  order: Order,
  riderUserId: string,
  proofUrl: string,
  baseUrl: string
): Promise<Order | null> {
  const updated = updateOrderStatus(order.orderId, 'completed', proofUrl);
  if (!updated) return null;
  clearRiderPendingOrder(riderUserId);
  const shop = getShopById(updated.shopId);
  const riderName = updated.rider?.riderName || 'ไรเดอร์';
  const notifyMsg = `ไรเดอร์ ${riderName} ส่งรูปหลักฐานและส่งมอบออเดอร์ #${updated.orderId} เรียบร้อยแล้ว`;
  if (shop) {
    pushNotification({
      shopId: shop.shopId,
      ownerUserId: shop.ownerUserId,
      orderId: updated.orderId,
      message: notifyMsg,
      total: updated.total,
    });
    void pushMerchantText(shop.ownerUserId, notifyMsg);
  }
  await pushCustomerOrderMessage(updated, 'status_changed', baseUrl);
  return updated;
}

function getLineClient() {
  const status = getLineStatus();
  if (!status.configured) return null;
  return new line.messagingApi.MessagingApiClient({
    channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN!,
  });
}

function buildLineQuickReply(
  items?: LineQuickReplyItem[]
): line.messagingApi.QuickReply | undefined {
  if (!items || items.length === 0) return undefined;
  return {
    items: items.slice(0, 13).map((item) => {
      const label = item.label.slice(0, 20);
      if (item.actionType === 'postback' && item.data) {
        return {
          type: 'action',
          action: {
            type: 'postback',
            label,
            data: item.data,
            displayText: label,
          },
        };
      }
      return {
        type: 'action',
        action: {
          type: 'message',
          label,
          text: item.text || label,
        },
      };
    }),
  };
}

function toLineMessages(
  messages: LineSimMessage[],
  userId: string,
  baseUrl: string
): line.messagingApi.Message[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return messages
    .map((m): line.messagingApi.Message | null => {
      const quickReply = buildLineQuickReply(m.quickReply);

      if (m.kind === 'open_web') {
        const flex = orderOnWebFlex(cleanBase, {
          ...m.webLink,
          userId,
        });
        return (quickReply ? { ...flex, quickReply } : flex) as unknown as line.messagingApi.Message;
      }
      if (m.kind === 'shop_carousel') {
        const flex = orderOnWebFlex(cleanBase, {
          target: 'storefront',
          title: 'สั่งอาหารผ่านหน้าเว็บ',
          description: 'เลือกร้านค้าและเมนูอาหารทั้งหมดได้ทันทีบนหน้าเว็บ Bunberry Delivery',
          buttonText: 'ดูเมนูอาหาร',
          userId,
        });
        return (quickReply ? { ...flex, quickReply } : flex) as unknown as line.messagingApi.Message;
      }
      if (m.kind === 'menu_carousel' && m.menuItems) {
        const flex = orderOnWebFlex(cleanBase, {
          target: 'storefront',
          title: 'เลือกเมนูผ่านหน้าเว็บ',
          description: 'กดปุ่มด้านล่างเพื่อเลือกเมนูและใส่ตะกร้าได้ทันทีบนหน้าเว็บ',
          buttonText: 'ดูเมนูอาหาร',
          userId,
        });
        return (quickReply ? { ...flex, quickReply } : flex) as unknown as line.messagingApi.Message;
      }
      if (m.kind === 'cart_card') {
        const cart = getCart(userId);
        if (cart) {
          const shop = getShopById(cart.shopId);
          const flex = cartFlex(cart, shop?.name || 'ร้านค้า', cleanBase, userId);
          return (quickReply ? { ...flex, quickReply } : flex) as line.messagingApi.Message;
        }
      }
      if (m.kind === 'order_summary' && m.orderSummary) {
        const flex = orderSummaryFlex(
          {
            orderId: m.orderSummary.orderId,
            shopName: m.orderSummary.shopName,
            items: m.orderSummary.items,
            total: m.orderSummary.total,
            qrUrl: m.orderSummary.qrUrl,
          },
          cleanBase
        );
        return (quickReply ? { ...flex, quickReply } : flex) as line.messagingApi.Message;
      }
      if (m.kind === 'order_history' && m.orderHistory) {
        const flex = orderHistoryFlex(m.orderHistory);
        return (quickReply ? { ...flex, quickReply } : flex) as line.messagingApi.Message;
      }

      // Render quantity selection (1 ที่ - 5 ที่) as inline Flex buttons + Quick Reply
      // so buttons always appear directly beneath the prompt on both LINE Mobile and Desktop.
      if (
        m.text &&
        m.quickReply &&
        m.quickReply.length > 0 &&
        m.quickReply.every((q) => q.actionType === 'postback' && q.data?.startsWith('action=setQty'))
      ) {
        return qtySelectFlex(
          m.text,
          m.quickReply.map((q) => ({ label: q.label, data: q.data! })),
          quickReply as { items: Array<{ type: 'action'; action: Record<string, string> }> } | undefined
        ) as unknown as line.messagingApi.Message;
      }

      // Render short 2-3 action follow-ups (e.g. สั่งเมนูเพิ่ม / ดูตะกร้า / ชำระเงิน)
      // as inline Flex buttons + Quick Reply so they remain visible under the message.
      if (
        m.text &&
        m.quickReply &&
        m.quickReply.length >= 2 &&
        m.quickReply.length <= 3 &&
        m.quickReply.every((q) => q.label.length <= 14)
      ) {
        return quickActionFlex(
          m.text,
          m.quickReply,
          quickReply as { items: Array<{ type: 'action'; action: Record<string, string> }> } | undefined
        ) as unknown as line.messagingApi.Message;
      }

      if (!m.text) return null;
      return {
        type: 'text',
        text: m.text,
        ...(quickReply ? { quickReply } : {}),
      };
    })
    .filter((x): x is line.messagingApi.Message => Boolean(x));
}

async function pushCustomerOrderMessage(
  order: Order,
  mode: 'created' | 'status_changed',
  baseUrl = ''
): Promise<void> {
  const lineClient = getLineClient();
  const customerId = order.customerUserId;
  if (!lineClient || !customerId || !customerId.startsWith('U')) {
    return;
  }
  const resolvedBaseUrl = (baseUrl || getLineStatus().baseUrl || '').replace(/\/+$/, '');
  try {
    const flex =
      mode === 'created'
        ? orderSummaryFlex(order, resolvedBaseUrl)
        : orderStatusUpdateFlex(order, resolvedBaseUrl);
    await lineClient.pushMessage({
      to: customerId,
      messages: [flex as unknown as line.messagingApi.Message],
    });
  } catch (err) {
    console.error(`LINE customer pushMessage (${mode}) failed:`, err);
  }
}

async function performCheckout(
  userId: string,
  note?: string,
  delivery?: OrderDeliverySnapshot,
  saveAsAddress = false,
  setAsDefault = false,
  deliveryType: DeliveryType = 'preorder',
  deliverySlot?: string | null,
  options?: { baseUrl?: string; notifyCustomerViaPush?: boolean }
): Promise<Order> {
  const cart = getCart(userId);
  if (!cart || cart.items.length === 0) {
    throw new Error('ตะกร้าของคุณยังว่างอยู่');
  }
  const shop = getShopById(cart.shopId);
  if (!shop) {
    throw new Error('ไม่พบร้านค้าในระบบ');
  }
  const lockMsg = checkShopLockedMessage(shop);
  if (lockMsg) {
    throw new Error('ร้านค้านี้ปิดให้บริการชั่วคราว (ครบกำหนดต่ออายุหรือรอแอดมินอนุมัติ)');
  }
  if (!shop.promptpayId || !isValidPromptPayId(shop.promptpayId)) {
    throw new Error('ร้านนี้ยังไม่ได้ตั้งค่า PromptPay กรุณาติดต่อร้านค้า');
  }

  let normalizedDelivery: OrderDeliverySnapshot | undefined;
  const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;

  if (delivery) {
    const cleanPhone = String(delivery.phone || '').replace(/[^\d+]/g, '');
    if (cleanPhone.length < 9) {
      throw new Error('กรุณาระบุเบอร์โทรศัพท์ติดต่อที่ถูกต้อง');
    }
    if (!delivery.addressText || !delivery.addressText.trim()) {
      throw new Error('กรุณาระบุที่อยู่จัดส่ง');
    }
    const lat = Number(delivery.lat);
    const lng = Number(delivery.lng);
    if (isNaN(lat) || isNaN(lng)) {
      throw new Error('กรุณาปักหมุดตำแหน่งจัดส่งบนแผนที่');
    }

    normalizedDelivery = {
      userId: cleanUserId,
      customerName: delivery.customerName.trim() || 'ลูกค้า',
      phone: cleanPhone,
      addressLabel: delivery.addressLabel?.trim() || 'ที่อยู่จัดส่ง',
      addressText: delivery.addressText.trim(),
      landmark: delivery.landmark?.trim() || '',
      lat,
      lng,
    };

    const existingCustomer = getCustomerByUserId(cleanUserId);
    if (!existingCustomer || (!existingCustomer.name && !existingCustomer.phone && existingCustomer.addresses.length === 0)) {
      upsertCustomer({
        userId: cleanUserId,
        name: normalizedDelivery.customerName,
        phone: normalizedDelivery.phone,
        initialAddress: {
          label: normalizedDelivery.addressLabel || 'บ้าน',
          addressText: normalizedDelivery.addressText,
          landmark: normalizedDelivery.landmark,
          lat: normalizedDelivery.lat,
          lng: normalizedDelivery.lng,
          phone: normalizedDelivery.phone,
        },
      });
    } else if (saveAsAddress) {
      addCustomerAddress(
        cleanUserId,
        {
          label: normalizedDelivery.addressLabel || 'ที่อยู่ใหม่',
          addressText: normalizedDelivery.addressText,
          landmark: normalizedDelivery.landmark,
          lat: normalizedDelivery.lat,
          lng: normalizedDelivery.lng,
          phone: normalizedDelivery.phone,
        },
        setAsDefault
      );
    }
  }

  const shopOpenState = getShopOpenState(shop);
  if (!shopOpenState.isOpen) {
    throw new Error(`ร้านค้าปิดทำการในขณะนี้ (${shopOpenState.label}) · ${shopOpenState.scheduleText}`);
  }
  const normalizedType: DeliveryType = deliveryType === 'instant' ? 'instant' : 'preorder';
  const shopAllowsPreorder = shop.allowPreorder !== false;
  const shopAllowsInstant = shop.allowInstant !== false;
  if (normalizedType === 'preorder' && !shopAllowsPreorder) {
    throw new Error('ร้านนี้ปิดให้บริการจัดส่งแบบพรีออเดอร์ชั่วคราว');
  }
  if (normalizedType === 'instant' && !shopAllowsInstant) {
    throw new Error('ร้านนี้ปิดให้บริการจัดส่งทันทีชั่วคราว');
  }
  if (normalizedType === 'preorder') {
    if (!isValidPreorderSlot(deliverySlot)) {
      throw new Error('กรุณาเลือกช่วงเวลาจัดส่งสำหรับพรีออเดอร์');
    }
    const enabledSlots = getEffectivePreorderSlots(shop.preorderSlots);
    if (!enabledSlots.includes(deliverySlot as PreorderSlot)) {
      throw new Error('ช่วงเวลาพรีออเดอร์ที่เลือกปิดรับแล้ว กรุณาเลือกช่วงเวลาอื่น');
    }
  }
  if (normalizedType === 'instant' && !normalizedDelivery) {
    throw new Error('กรุณาปักหมุดที่อยู่จัดส่งเพื่อคำนวณค่าขนส่งแบบส่งทันที');
  }

  const shipping = computeShipping({
    deliveryType: normalizedType,
    deliverySlot: normalizedType === 'preorder' ? deliverySlot : null,
    shopLat: shop.lat,
    shopLng: shop.lng,
    customerLat: normalizedDelivery?.lat,
    customerLng: normalizedDelivery?.lng,
  });

  const subtotal = cart.items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const total = subtotal + shipping.shippingFee;
  const orderId = nanoid(8).toUpperCase();
  const qr = await generatePromptPayQR(orderId, shop.promptpayId, total);

  const order: Order = {
    orderId,
    shopId: shop.shopId,
    shopName: shop.name,
    customerUserId: cleanUserId,
    ...(normalizedDelivery ? { delivery: normalizedDelivery } : {}),
    items: cart.items.map((i) => ({ ...i })),
    subtotal,
    deliveryType: shipping.deliveryType,
    deliverySlot: shipping.deliverySlot,
    distanceKm: shipping.distanceKm,
    shippingFee: shipping.shippingFee,
    total,
    promptpayId: shop.promptpayId,
    qrUrl: qr.qrUrl,
    qrDataUrl: qr.qrDataUrl,
    note: note?.trim() || '',
    status: 'pending_payment',
    createdAt: Date.now(),
  };

  saveOrder(order);

  const itemSummary = order.items
    .map((i) => `- ${i.name} x${i.qty} = ${i.price * i.qty} บาท`)
    .join('\n');
  const shippingSummary =
    shipping.deliveryType === 'preorder'
      ? `รูปแบบ: พรีออเดอร์ (${shipping.deliverySlot})\nค่าขนส่ง: ${shipping.shippingFee} บาท`
      : `รูปแบบ: ส่งทันที (${shipping.distanceKm?.toFixed(1)} กม.)\nค่าขนส่ง: ${shipping.shippingFee} บาท`;
  const deliveryLines = normalizedDelivery
    ? `\nผู้รับ: ${normalizedDelivery.customerName}\nโทร: ${normalizedDelivery.phone}\nส่งที่: ${normalizedDelivery.addressLabel ? `[${normalizedDelivery.addressLabel}] ` : ''}${normalizedDelivery.addressText}${normalizedDelivery.landmark ? ` (${normalizedDelivery.landmark})` : ''}\nแผนที่: https://www.google.com/maps/search/?api=1&query=${normalizedDelivery.lat.toFixed(6)},${normalizedDelivery.lng.toFixed(6)}`
    : '';
  const notifyText = `มีออเดอร์ใหม่ #${order.orderId}\nร้าน: ${shop.name}\n${itemSummary}\nค่าอาหาร: ${subtotal} บาท\n${shippingSummary}\nรวมชำระ: ${order.total} บาท${deliveryLines}`;

  pushNotification({
    shopId: shop.shopId,
    ownerUserId: shop.ownerUserId,
    orderId: order.orderId,
    message: notifyText,
    total: order.total,
  });

  // If live LINE Messaging API credentials are configured, send real pushMessage to merchant
  const lineClient = getLineClient();
  if (lineClient && shop.ownerUserId && shop.ownerUserId.startsWith('U')) {
    try {
      await lineClient.pushMessage({
        to: shop.ownerUserId,
        messages: [{ type: 'text', text: notifyText }],
      });
    } catch (err) {
      console.error('LINE pushMessage failed:', err);
    }
  }

  // Send order summary + status to customer's LINE (e.g. web checkout)
  if (options?.notifyCustomerViaPush !== false) {
    await pushCustomerOrderMessage(order, 'created', options?.baseUrl);
  }

  clearCart(userId);
  return order;
}

function makeBotMsg(partial: Omit<LineSimMessage, 'id' | 'sender' | 'timestamp'>): LineSimMessage {
  return {
    id: `msg-${nanoid(8)}`,
    sender: 'bot',
    timestamp: Date.now(),
    ...partial,
  };
}

async function handleSimulatorEvent(params: {
  userId: string;
  eventType: 'text' | 'postback' | 'image';
  text?: string;
  postbackData?: string;
  imageUrl?: string;
}): Promise<{ messages: LineSimMessage[]; didMutate: boolean }> {
  const { userId, eventType } = params;
  const text = (params.text || '').trim();
  const state = getState(userId);
  const messages: LineSimMessage[] = [];
  let didMutate = false;

  // Handle Postbacks (switchRole, selectShop, selectItem, setQty)
  if (eventType === 'postback' && params.postbackData) {
    const query = new URLSearchParams(params.postbackData);
    const action = query.get('action');

    if (action === 'openWeb') {
      const rawTarget = query.get('target');
      const target: 'storefront' | 'cart' | 'orders' | 'merchant' =
        rawTarget === 'cart' || rawTarget === 'orders' || rawTarget === 'merchant'
          ? rawTarget
          : 'storefront';
      if (target === 'merchant') {
        setState(userId, { role: 'merchant', step: null, data: {} });
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'merchant',
            webLink: {
              target: 'merchant',
              title: 'ร้านค้าของฉัน',
              description:
                'กดปุ่มด้านล่างเพื่อเปิดหน้าร้านค้าของฉัน จัดการร้าน เมนู และออเดอร์ได้ทันทีบนหน้าเว็บ',
              buttonText: 'เปิดหน้าร้านค้าของฉัน',
            },
          })
        );
      } else if (target === 'cart') {
        setState(userId, { role: 'customer', step: null, data: {} });
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'customer',
            webLink: {
              target: 'cart',
              title: 'ตะกร้าของฉัน',
              description: 'กดปุ่มด้านล่างเพื่อตรวจสอบรายการอาหารในตะกร้าและดำเนินการสั่งซื้อ',
              buttonText: 'เปิดตะกร้า / สั่งซื้อ',
            },
          })
        );
      } else if (target === 'orders') {
        setState(userId, { role: 'customer', step: null, data: {} });
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'customer',
            webLink: {
              target: 'orders',
              title: 'ประวัติคำสั่งซื้อ',
              description: 'กดปุ่มด้านล่างเพื่อดูสถานะออเดอร์ แนบสลิปโอนเงิน หรือแก้ไขข้อมูลจัดส่ง',
              buttonText: 'ดูประวัติ / แจ้งชำระเงิน',
            },
          })
        );
      } else {
        setState(userId, { role: 'customer', step: null, data: {} });
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'customer',
            webLink: {
              target: 'storefront',
              title: 'สั่งอาหาร',
              description: 'กดปุ่มด้านล่างเพื่อเลือกร้านค้าและเมนูอาหารประจำวัน/เมนูพิเศษ',
              buttonText: 'ดูเมนูอาหาร',
            },
          })
        );
      }
      return { messages, didMutate: true };
    }

    if (action === 'switchRole') {
      const role = query.get('role') === 'merchant' ? 'merchant' : 'customer';
      setState(userId, { role: role as UserRole, step: null, data: {} });
      if (role === 'merchant') {
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'merchant',
            webLink: {
              target: 'merchant',
              title: 'ร้านค้าของฉัน',
              description:
                'กดปุ่มด้านล่างเพื่อเปิดหน้าร้านค้าของฉัน จัดการร้าน เมนู และออเดอร์ได้ทันทีบนหน้าเว็บ',
              buttonText: 'เปิดหน้าร้านค้าของฉัน',
            },
          })
        );
      } else {
        messages.push(
          makeBotMsg({
            kind: 'open_web',
            roleContext: 'customer',
            webLink: {
              target: 'storefront',
              title: 'สลับเป็นโหมดลูกค้าแล้ว',
              description: 'กดปุ่มด้านล่างหรือเมนู "สั่งอาหาร" เพื่อไปเลือกร้านและสั่งเมนูผ่านหน้าเว็บได้เลยครับ',
              buttonText: 'ดูเมนูอาหาร',
            },
          })
        );
      }
      return { messages, didMutate: true };
    }

    if (action === 'selectShop') {
      const shopId = query.get('shopId') || '';
      const shop = getShopById(shopId);
      if (!shop) {
        messages.push(makeBotMsg({ kind: 'text', text: 'ไม่พบร้านค้าที่เลือก' }));
        return { messages, didMutate };
      }
      setState(userId, { step: 'SELECT_ITEM', data: { shopId } });
      const items = getMenuByShop(shopId).filter((i) => i.available);
      if (items.length === 0) {
        messages.push(makeBotMsg({ kind: 'text', text: `ร้าน "${shop.name}" ยังไม่มีเมนูในตอนนี้` }));
        return { messages, didMutate };
      }
      messages.push(
        makeBotMsg({
          kind: 'menu_carousel',
          text: `เมนูจากร้าน ${shop.name}`,
          menuItems: items.map((m) => ({
            itemId: m.itemId,
            shopId: m.shopId,
            name: m.name,
            price: m.price,
            type: m.type,
            photoUrl: m.photoUrl,
          })),
        })
      );
      return { messages, didMutate };
    }

    if (action === 'selectItem' || action === 'addToCart') {
      const itemId = query.get('itemId') || '';
      const item = getAllMenuItems().find((m) => m.itemId === itemId);
      if (!item) {
        messages.push(makeBotMsg({ kind: 'text', text: 'ไม่พบเมนูนี้ในระบบ' }));
        return { messages, didMutate };
      }
      const updatedCart = addToCart(userId, item.shopId, item, 1);
      const itemInCart = updatedCart.items.find((i) => i.itemId === item.itemId);
      const qtyNow = itemInCart?.qty || 1;
      const totalNow = updatedCart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
      setState(userId, { step: null, data: { shopId: item.shopId } });
      didMutate = true;
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `เพิ่ม "${item.name}" ลงตะกร้าแล้ว (ในตะกร้า ${qtyNow} ที่ · ยอดรวม ${totalNow} บาท)\nกด "ดูตะกร้า" เพื่อปรับจำนวนเพิ่ม/ลดได้ครับ`,
          quickReply: [
            { label: 'สั่งเมนูเพิ่ม', actionType: 'message', text: 'สั่งอาหาร' },
            { label: 'ดูตะกร้า', actionType: 'message', text: 'ตะกร้าของฉัน' },
            { label: 'ชำระเงิน', actionType: 'message', text: 'ชำระเงิน' },
          ],
        })
      );
      return { messages, didMutate };
    }

    if (action === 'incCartItem' || action === 'decCartItem' || action === 'removeCartItem') {
      const itemId = query.get('itemId') || '';
      const currentCart = getCart(userId);
      if (!currentCart) {
        messages.push(
          makeBotMsg({
            kind: 'text',
            text: 'ตะกร้าของคุณยังว่างอยู่',
            quickReply: [{ label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' }],
          })
        );
        return { messages, didMutate };
      }
      const existing = currentCart.items.find((i) => i.itemId === itemId);
      if (existing) {
        const nextQty =
          action === 'removeCartItem'
            ? 0
            : action === 'incCartItem'
            ? existing.qty + 1
            : existing.qty - 1;
        updateCartQty(userId, itemId, nextQty);
        didMutate = true;
      }
      const refreshedCart = getCart(userId);
      if (!refreshedCart || refreshedCart.items.length === 0) {
        messages.push(
          makeBotMsg({
            kind: 'text',
            text: 'ตะกร้าของคุณว่างแล้ว เลือกเมนูใหม่ได้เลยครับ',
            quickReply: [{ label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' }],
          })
        );
      } else {
        const shop = getShopById(refreshedCart.shopId);
        const total = refreshedCart.items.reduce((s, i) => s + i.price * i.qty, 0);
        messages.push(
          makeBotMsg({
            kind: 'cart_card',
            cart: {
              shopName: shop?.name || 'ร้านค้า',
              items: refreshedCart.items,
              total,
            },
          })
        );
      }
      return { messages, didMutate };
    }

    if (action === 'clearCart') {
      clearCart(userId);
      didMutate = true;
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: 'ล้างตะกร้าสินค้าเรียบร้อยแล้ว',
          quickReply: [{ label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' }],
        })
      );
      return { messages, didMutate };
    }

    if (action === 'setQty') {
      const itemId = query.get('itemId') || '';
      const qty = Math.max(1, parseInt(query.get('qty') || '1', 10));
      const item = getAllMenuItems().find((m) => m.itemId === itemId);
      if (!item) {
        messages.push(makeBotMsg({ kind: 'text', text: 'ไม่พบเมนูนี้ในระบบ' }));
        return { messages, didMutate };
      }
      addToCart(userId, item.shopId, item, qty);
      setState(userId, { step: null, data: {} });
      didMutate = true;
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `เพิ่ม "${item.name}" x${qty} ลงตะกร้าแล้ว (${item.price * qty} บาท)`,
          quickReply: [
            { label: 'สั่งเมนูเพิ่ม', actionType: 'message', text: 'สั่งอาหาร' },
            { label: 'ดูตะกร้า', actionType: 'message', text: 'ตะกร้าของฉัน' },
            { label: 'ชำระเงิน', actionType: 'message', text: 'ชำระเงิน' },
          ],
        })
      );
      return { messages, didMutate };
    }
  }

  // Redirect image uploads directly to the merchant web portal
  if (eventType === 'image' && params.imageUrl) {
    messages.push(
      makeBotMsg({
        kind: 'open_web',
        roleContext: 'merchant',
        webLink: {
          target: 'merchant',
          title: 'จัดการรูปเมนูบนหน้าเว็บ',
          description: 'กดปุ่มด้านล่างเพื่อเปิดหน้าร้านค้าของฉันและอัปโหลดรูปเมนูได้โดยตรงครับ',
          buttonText: 'เปิดหน้าร้านค้าของฉัน',
        },
      })
    );
    return { messages, didMutate };
  }

  // Handle explicit reset / cancel
  if (text === 'ยกเลิก') {
    clearState(userId);
    messages.push(makeBotMsg({ kind: 'text', text: 'ยกเลิกขั้นตอนปัจจุบันแล้ว เลือกคำสั่งจากเมนูด้านล่างได้เลย' }));
    return { messages, didMutate };
  }

  // Priority commands: direct customers to the web storefront instead of showing shop/menu carousels in LINE
  if (
    text === 'สั่งอาหาร' ||
    text === 'เลือกร้านค้า' ||
    text === 'เลือกเมนู' ||
    text === 'สั่งเมนูเพิ่ม' ||
    text === 'เลือกเมนูเพิ่ม'
  ) {
    setState(userId, { role: 'customer', step: null, data: {} });
    messages.push(
      makeBotMsg({
        kind: 'open_web',
        webLink: {
          target: 'storefront',
          title: 'สั่งอาหารผ่านหน้าเว็บ',
          description: 'เลือกร้านค้า เมนูอาหาร ปรับจำนวนในตะกร้า และรับ PromptPay QR ได้ทันทีบนหน้าเว็บ',
          buttonText: 'ดูเมนูอาหาร',
        },
      })
    );
    return { messages, didMutate };
  }

  if (text === 'ตะกร้าของฉัน') {
    const cart = getCart(userId);
    if (!cart || cart.items.length === 0) {
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: 'ตะกร้าของคุณยังว่างอยู่',
          quickReply: [{ label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' }],
        })
      );
    } else {
      const shop = getShopById(cart.shopId);
      const total = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
      messages.push(
        makeBotMsg({
          kind: 'cart_card',
          cart: {
            shopName: shop?.name || 'ร้านค้า',
            items: cart.items,
            total,
          },
        })
      );
    }
    return { messages, didMutate };
  }

  if (text === 'ประวัติคำสั่งซื้อ') {
    const orders = getOrderHistoryByCustomer(userId);
    if (orders.length === 0) {
      messages.push(makeBotMsg({ kind: 'text', text: 'ยังไม่มีประวัติการสั่งซื้อ' }));
    } else {
      messages.push(makeBotMsg({ kind: 'order_history', orderHistory: orders.slice(0, 10) }));
    }
    return { messages, didMutate };
  }

  if (text === 'ชำระเงิน') {
    try {
      const order = await performCheckout(userId, undefined, undefined, false, false, 'preorder', null, {
        notifyCustomerViaPush: false,
      });
      didMutate = true;
      messages.push(
        makeBotMsg({
          kind: 'order_summary',
          orderSummary: {
            orderId: order.orderId,
            shopName: order.shopName,
            promptpayId: order.promptpayId,
            items: order.items,
            total: order.total,
            qrUrl: order.qrUrl,
            qrDataUrl: order.qrDataUrl,
          },
        })
      );
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `แจ้งเตือนไปยังเจ้าของร้าน "${order.shopName}" เรียบร้อยแล้ว (ออเดอร์ #${order.orderId})`,
        })
      );
    } catch (err) {
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: err instanceof Error ? err.message : 'ไม่สามารถสร้างคำสั่งซื้อได้',
        })
      );
    }
    return { messages, didMutate };
  }

  // Merchant top-level commands -> direct web portal (no Flex/chat management flows)
  if (
    text === 'ฉันเป็นแม่ค้า' ||
    text === 'สลับเป็นแม่ค้า' ||
    text === 'สำหรับแม่ค้า' ||
    text === 'ร้านค้าของฉัน' ||
    text === 'ลงทะเบียนร้านค้า' ||
    text === 'ลงทะเบียนร้าน' ||
    text === 'เพิ่มเมนูประจำวัน' ||
    text === 'เพิ่มเมนูพิเศษ' ||
    text === 'ดูออเดอร์วันนี้'
  ) {
    setState(userId, { role: 'merchant', step: null, data: {} });
    messages.push(
      makeBotMsg({
        kind: 'open_web',
        roleContext: 'merchant',
        webLink: {
          target: 'merchant',
          title: 'ร้านค้าของฉัน',
          description:
            'กดปุ่มด้านล่างเพื่อเปิดหน้าร้านค้าของฉัน จัดการร้าน เมนู และออเดอร์ได้ทันทีบนหน้าเว็บ',
          buttonText: 'เปิดหน้าร้านค้าของฉัน',
        },
      })
    );
    return { messages, didMutate };
  }

  // Fallback helper message
  messages.push(
    makeBotMsg({
      kind: 'open_web',
      webLink: {
        target: 'storefront',
        title: 'ต้องการสั่งอาหารใช่ไหมครับ?',
        description: 'กดปุ่มด้านล่างเพื่อเปิดหน้าเว็บเลือกร้านและสั่งเมนูได้ทันที หรือเลือกเมนูจาก Rich Menu ด้านล่าง',
        buttonText: 'ดูเมนูอาหาร',
      },
    })
  );
  return { messages, didMutate };
}

async function ensureSeedQr() {
  const shops = getAllShops();
  for (const shop of shops) {
    const filename = `shop-${shop.shopId.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
    const filePath = path.join(QR_DIR, filename);
    if ((!shop.promptpayQrUrl || !fs.existsSync(filePath)) && isValidPromptPayId(shop.promptpayId)) {
      try {
        const qr = await generateShopPromptPayQR(shop.shopId, shop.promptpayId);
        updateShop(shop.shopId, { promptpayQrUrl: qr.qrUrl });
      } catch (err) {
        console.error('Seed shop QR generation failed:', err);
      }
    }
  }

  const existing = getAllOrders();
  for (const order of existing) {
    const filePath = path.join(QR_DIR, `${order.orderId}.png`);
    if (!fs.existsSync(filePath) && isValidPromptPayId(order.promptpayId)) {
      try {
        await generatePromptPayQR(order.orderId, order.promptpayId, order.total);
      } catch (err) {
        console.error('Seed QR generation failed:', err);
      }
    }
  }
}

async function startServer() {
  await ensureSeedQr();

  const app = express();

  // Real LINE Webhook must receive raw body for signature verification BEFORE express.json()
  app.post('/webhook', express.raw({ type: '*/*' }), async (req, res) => {
    const status = getLineStatus();
    if (!status.configured) {
      res.status(503).json({
        error: 'LINE Messaging API ยังไม่ได้ตั้งค่า CHANNEL_ACCESS_TOKEN และ CHANNEL_SECRET ในไฟล์ .env',
      });
      return;
    }

    const signature = String(req.headers['x-line-signature'] || '');
    const channelSecret = process.env.CHANNEL_SECRET!;
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));

    if (!line.validateSignature(rawBody, channelSecret, signature)) {
      res.status(401).json({ error: 'Invalid LINE signature' });
      return;
    }

    const body = JSON.parse(rawBody.toString('utf-8')) as { events?: line.webhook.Event[] };
    const lineClient = getLineClient();
    const baseUrl = status.baseUrl;

    for (const event of body.events || []) {
      const userId = sanitizeLineUserId(event.source?.userId || DEFAULT_USER_ID) || DEFAULT_USER_ID;
      // Automatically record LINE UID as primary key whenever a user interacts with the OA
      ensureCustomer(userId);
      if (!lineClient || !('replyToken' in event) || !event.replyToken) continue;

      if (event.type === 'message' && event.message.type === 'text') {
        const rawText = event.message.text.trim();
        const riderMatch = rawText.match(/^(?:rider|ไรเดอร์)\s+([a-zA-Z0-9+-]+)$/i);
        if (riderMatch) {
          const matches = findRidersByInviteOrPhone(riderMatch[1]);
          if (matches.length === 0) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                {
                  type: 'text',
                  text: 'ไม่พบรหัสเชิญหรือเบอร์โทรศัพท์ไรเดอร์นี้ในระบบ กรุณาตรวจสอบกับร้านค้าอีกครั้งครับ',
                },
              ],
            });
            continue;
          }
          const flexMsgs: line.messagingApi.Message[] = [];
          for (const matchedRider of matches.slice(0, 5)) {
            const linked = updateRider(matchedRider.riderId, {
              lineUserId: userId,
              inviteSentAt: Date.now(),
            });
            const shop = getShopById(matchedRider.shopId);
            if (linked && shop) {
              if (linked.status === 'accepted') {
                flexMsgs.push(
                  riderInfoWithShopMapFlex({
                    title: `ร้าน ${shop.name}`,
                    text: `คุณได้ยืนยันเป็นไรเดอร์ของร้าน ${shop.name} เรียบร้อยแล้วครับ`,
                    shops: [shop],
                  }) as unknown as line.messagingApi.Message
                );
              } else {
                flexMsgs.push(riderInviteFlex(shop.name, linked, shop) as unknown as line.messagingApi.Message);
              }
            }
          }
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages:
              flexMsgs.length > 0
                ? flexMsgs.slice(0, 5)
                : [
                    riderInfoWithShopMapFlex({
                      text: 'เชื่อมต่อบัญชีไรเดอร์เรียบร้อยครับ',
                      shops: getRiderShops(userId),
                    }) as unknown as line.messagingApi.Message,
                  ],
          });
          continue;
        }

        // Check if rider is quoting a job message or mentioning one of their active order IDs
        const quotedId =
          'quotedMessageId' in event.message && typeof event.message.quotedMessageId === 'string'
            ? event.message.quotedMessageId
            : undefined;
        let matchedRiderOrder: Order | null = null;
        if (quotedId) {
          const ref = getRiderMessageRef(quotedId);
          if (ref) {
            matchedRiderOrder = getOrderAssignedToRiderLineUid(ref.orderId, userId);
          }
        }
        if (!matchedRiderOrder) {
          const activeDeliveries = getActiveDeliveriesByRiderLineUid(userId);
          if (activeDeliveries.length > 0) {
            const upperText = rawText.toUpperCase();
            matchedRiderOrder =
              activeDeliveries.find((o) => upperText.includes(o.orderId.toUpperCase())) || null;
          }
        }
        if (matchedRiderOrder) {
          const orderShop = getShopById(matchedRiderOrder.shopId) || { name: matchedRiderOrder.shopName };
          if (matchedRiderOrder.status === 'completed') {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${matchedRiderOrder.orderId}`,
                  text: `ออเดอร์ #${matchedRiderOrder.orderId} เปลี่ยนเป็น "ส่งมอบแล้ว" เรียบร้อยแล้วครับ`,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
          } else {
            setRiderPendingOrder(userId, matchedRiderOrder.orderId);
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${matchedRiderOrder.orderId}`,
                  headerColor: '#0369A1',
                  text: `รับทราบครับ กรุณาส่งรูปหลักฐานการจัดส่งสำหรับออเดอร์ #${matchedRiderOrder.orderId} ได้เลย ระบบจะบันทึกรูปและเปลี่ยนสถานะเป็น "ส่งมอบแล้ว" อัตโนมัติ`,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
          }
          continue;
        }

        const result = await handleSimulatorEvent({
          userId,
          eventType: 'text',
          text: event.message.text,
        });
        const replyMsgs = toLineMessages(result.messages, userId, baseUrl);
        if (replyMsgs.length > 0) {
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: replyMsgs.slice(0, 5),
          });
        }
      } else if (event.type === 'message' && event.message.type === 'image') {
        const quotedId =
          'quotedMessageId' in event.message && typeof event.message.quotedMessageId === 'string'
            ? event.message.quotedMessageId
            : undefined;
        let targetOrder: Order | null = null;
        if (quotedId) {
          const ref = getRiderMessageRef(quotedId);
          if (ref) {
            targetOrder = getOrderAssignedToRiderLineUid(ref.orderId, userId);
          }
        }
        if (!targetOrder) {
          const pendingOrderId = getRiderPendingOrder(userId);
          if (pendingOrderId) {
            const candidate = getOrderAssignedToRiderLineUid(pendingOrderId, userId);
            if (candidate && candidate.status === 'delivering') {
              targetOrder = candidate;
            } else {
              clearRiderPendingOrder(userId);
            }
          }
        }

        if (targetOrder) {
          const orderShop = getShopById(targetOrder.shopId) || { name: targetOrder.shopName };
          if (targetOrder.status === 'completed') {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${targetOrder.orderId}`,
                  text: `ออเดอร์ #${targetOrder.orderId} ถูกเปลี่ยนเป็น "ส่งมอบแล้ว" ก่อนหน้านี้แล้วครับ`,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          if (targetOrder.status !== 'delivering') {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${targetOrder.orderId}`,
                  headerColor: '#0369A1',
                  text: `ออเดอร์ #${targetOrder.orderId} ยังไม่อยู่ในสถานะกำลังจัดส่งครับ`,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const saved = await downloadLineImageToUploads(event.message.id, targetOrder.orderId);
          if ('error' in saved) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${targetOrder.orderId}`,
                  headerColor: '#b91c1c',
                  text: saved.error,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const completed = await completeOrderByRiderProof(targetOrder, userId, saved.url, baseUrl);
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderInfoWithShopMapFlex({
                title: completed ? `ส่งมอบสำเร็จ #${completed.orderId}` : `ออเดอร์ #${targetOrder.orderId}`,
                headerColor: completed ? '#068448' : '#b91c1c',
                text: completed
                  ? `บันทึกรูปหลักฐานและเปลี่ยนสถานะออเดอร์ #${completed.orderId} เป็น "ส่งมอบแล้ว" เรียบร้อยครับ ขอบคุณครับ`
                  : 'ไม่สามารถอัปเดตสถานะออเดอร์ได้ กรุณาลองใหม่อีกครั้ง',
                shops: [orderShop],
              }) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }

        // Fallback: check rider's currently active delivering orders
        const activeDeliveries = getActiveDeliveriesByRiderLineUid(userId);
        if (activeDeliveries.length === 1) {
          const singleOrder = activeDeliveries[0];
          const singleShop = getShopById(singleOrder.shopId) || { name: singleOrder.shopName };
          const saved = await downloadLineImageToUploads(event.message.id, singleOrder.orderId);
          if ('error' in saved) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${singleOrder.orderId}`,
                  headerColor: '#b91c1c',
                  text: saved.error,
                  shops: [singleShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const completed = await completeOrderByRiderProof(singleOrder, userId, saved.url, baseUrl);
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderInfoWithShopMapFlex({
                title: completed ? `ส่งมอบสำเร็จ #${completed.orderId}` : `ออเดอร์ #${singleOrder.orderId}`,
                headerColor: completed ? '#068448' : '#b91c1c',
                text: completed
                  ? `บันทึกรูปหลักฐานและเปลี่ยนสถานะออเดอร์ #${completed.orderId} เป็น "ส่งมอบแล้ว" เรียบร้อยครับ ขอบคุณครับ`
                  : 'ไม่สามารถอัปเดตสถานะออเดอร์ได้ กรุณาลองใหม่อีกครั้ง',
                shops: [singleShop],
              }) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }
        if (activeDeliveries.length > 1) {
          const deliveryShops = activeDeliveries.map(
            (o) => getShopById(o.shopId) || { name: o.shopName }
          );
          const saved = await downloadLineImageToUploads(event.message.id, 'pending');
          if ('error' in saved) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  headerColor: '#b91c1c',
                  text: saved.error,
                  shops: deliveryShops,
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const proofToken = nanoid(10);
          savePendingProofImage(proofToken, userId, saved.url);
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderSelectProofOrderFlex(
                activeDeliveries,
                proofToken,
                deliveryShops
              ) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }
        const isRegisteredRider = getAllRiders().some((r) => r.lineUserId === userId);
        if (isRegisteredRider) {
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderInfoWithShopMapFlex({
                headerColor: '#0369A1',
                text: 'ไม่พบงานจัดส่งที่กำลังส่งของคุณในขณะนี้ครับ (หากต้องการส่งรูปหลักฐาน กรุณากดรับงานก่อนหรือตอบกลับข้อความของออเดอร์นั้น)',
                shops: getRiderShops(userId),
              }) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }
      } else if (event.type === 'message' && event.message.type === 'sticker') {
        await lineClient.replyMessage({
          replyToken: event.replyToken,
          messages: [{ type: 'text', text: 'รับสติกเกอร์แล้วครับ พิมพ์ "สั่งอาหาร" เพื่อดูเมนูได้เลย' }],
        });
      } else if (event.type === 'postback') {
        const pbQuery = new URLSearchParams(event.postback.data || '');
        const pbAction = pbQuery.get('action');

        if (pbAction === 'riderInvite') {
          const riderId = pbQuery.get('riderId') || '';
          const decision = pbQuery.get('decision') === 'accept' ? 'accepted' : 'rejected';
          const rider = getRiderById(riderId);
          if (!rider) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [{ type: 'text', text: 'ไม่พบคำเชิญไรเดอร์นี้แล้ว (อาจถูกลบออกจากระบบ)' }],
            });
            continue;
          }
          const shop = getShopById(rider.shopId);
          const shopName = shop?.name || 'ร้านค้า';
          updateRider(rider.riderId, {
            lineUserId: userId,
            status: decision,
            respondedAt: Date.now(),
          });
          const msgToMerchant =
            decision === 'accepted'
              ? `ไรเดอร์ ${rider.name} (${rider.phone}) กดยืนยันเข้าร่วมทีมไรเดอร์ร้าน ${shopName} แล้ว`
              : `ไรเดอร์ ${rider.name} (${rider.phone}) ปฏิเสธคำเชิญเป็นไรเดอร์ร้าน ${shopName}`;
          if (shop) {
            pushNotification({
              shopId: shop.shopId,
              ownerUserId: shop.ownerUserId,
              orderId: `RIDER-${rider.inviteCode}`,
              message: msgToMerchant,
              total: 0,
            });
            void pushMerchantText(shop.ownerUserId, msgToMerchant);
          }
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderInfoWithShopMapFlex({
                title: decision === 'accepted' ? `ยืนยันเข้าร่วมทีมไรเดอร์` : `ปฏิเสธคำเชิญไรเดอร์`,
                headerColor: decision === 'accepted' ? '#068448' : '#5c635f',
                text:
                  decision === 'accepted'
                    ? `ยืนยันการเป็นไรเดอร์ของร้าน ${shopName} เรียบร้อยแล้วครับ เมื่อมีงานจัดส่งระบบจะส่งแจ้งเตือนที่นี่`
                    : `รับทราบครับ คุณได้ปฏิเสธคำเชิญจากร้าน ${shopName} แล้ว`,
                shops: [shop || { name: shopName }],
              }) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }

        if (pbAction === 'riderJob') {
          const orderId = pbQuery.get('orderId') || '';
          const riderId = pbQuery.get('riderId') || '';
          const decision = pbQuery.get('decision') === 'accept' ? 'accept' : 'reject';
          const order = getOrderById(orderId);
          const rider = getRiderById(riderId);
          if (!order || !rider) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [{ type: 'text', text: 'ไม่พบข้อมูลงานจัดส่งนี้ในระบบ' }],
            });
            continue;
          }
          if (!order.rider || order.rider.riderId !== rider.riderId || order.rider.status !== 'waiting') {
            const staleShop = getShopById(order.shopId) || { name: order.shopName };
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${order.orderId}`,
                  headerColor: '#5c635f',
                  text: `งานออเดอร์ #${order.orderId} ถูกมอบหมายให้ไรเดอร์ท่านอื่น หรือคุณตอบรับไปแล้วครับ`,
                  shops: [staleShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const shop = getShopById(order.shopId);
          const shopForMap = shop || { name: order.shopName };
          if (decision === 'accept') {
            const updatedOrder = assignOrderRider(order.orderId, {
              ...order.rider,
              status: 'accepted',
              respondedAt: Date.now(),
            });
            const notifyMsg = `ไรเดอร์ ${rider.name} (${rider.phone}) รับงานออเดอร์ #${order.orderId} แล้ว`;
            if (shop) {
              pushNotification({
                shopId: shop.shopId,
                ownerUserId: shop.ownerUserId,
                orderId: order.orderId,
                message: notifyMsg,
                total: order.total,
              });
              void pushMerchantText(shop.ownerUserId, notifyMsg);
            }
            if (updatedOrder) {
              await pushCustomerOrderMessage(updatedOrder, 'status_changed', baseUrl);
            }
            const customerMapsUrl =
              order.delivery && typeof order.delivery.lat === 'number' && typeof order.delivery.lng === 'number'
                ? `https://www.google.com/maps/search/?api=1&query=${order.delivery.lat.toFixed(6)},${order.delivery.lng.toFixed(6)}`
                : undefined;
            const acceptResp = (await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ยืนยันรับงาน #${order.orderId}`,
                  headerColor: '#068448',
                  text: `ยืนยันรับงานออเดอร์ #${order.orderId} ร้าน ${order.shopName} เรียบร้อยแล้วครับ${shop?.addressText ? `\nที่ตั้งร้าน: ${shop.addressText}` : ''}\nผู้รับ: ${order.delivery?.customerName || '-'} (${order.delivery?.phone || '-'})${order.delivery?.addressText ? `\nที่อยู่ผู้รับ: ${order.delivery.addressText}` : ''}\n\nเมื่อส่งมอบแล้ว กดตอบกลับ (Quote) ข้อความนี้พร้อมแนบรูปหลักฐาน เพื่อเปลี่ยนสถานะเป็น "ส่งมอบแล้ว" อัตโนมัติครับ`,
                  shops: [shopForMap],
                  extraButtons: customerMapsUrl
                    ? [{ label: 'ดู Google Maps ลูกค้า', uri: customerMapsUrl }]
                    : [],
                }) as unknown as line.messagingApi.Message,
              ],
            })) as { sentMessages?: Array<{ id?: string }> } | undefined;
            for (const sm of acceptResp?.sentMessages || []) {
              if (sm?.id) {
                recordRiderMessageRef(sm.id, {
                  orderId: order.orderId,
                  riderId: rider.riderId,
                  shopId: order.shopId,
                  lineUserId: userId,
                });
              }
            }
          } else {
            assignOrderRider(
              order.orderId,
              {
                ...order.rider,
                status: 'rejected',
                respondedAt: Date.now(),
              },
              { addRejectedRiderId: rider.riderId }
            );
            const notifyMsg = `ไรเดอร์ ${rider.name} (${rider.phone}) ไม่รับงานออเดอร์ #${order.orderId} กรุณาเข้าเว็บเพื่อเลือกไรเดอร์ใหม่`;
            if (shop) {
              pushNotification({
                shopId: shop.shopId,
                ownerUserId: shop.ownerUserId,
                orderId: order.orderId,
                message: notifyMsg,
                total: order.total,
              });
              void pushMerchantText(shop.ownerUserId, notifyMsg);
            }
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ปฏิเสธงาน #${order.orderId}`,
                  headerColor: '#5c635f',
                  text: `รับทราบครับ คุณปฏิเสธงานออเดอร์ #${order.orderId} แล้ว ระบบแจ้งให้ร้านค้าเลือกไรเดอร์ท่านอื่นเรียบร้อยครับ`,
                  shops: [shopForMap],
                }) as unknown as line.messagingApi.Message,
              ],
            });
          }
          continue;
        }

        if (pbAction === 'riderProofOrder') {
          const orderId = pbQuery.get('orderId') || '';
          const proofToken = pbQuery.get('proofToken') || '';
          const fallbackOrder = getOrderById(orderId);
          const fallbackShops = fallbackOrder
            ? [getShopById(fallbackOrder.shopId) || { name: fallbackOrder.shopName }]
            : getRiderShops(userId);
          const pending = getPendingProofImage(proofToken);
          if (!pending || pending.lineUserId !== userId) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  headerColor: '#b91c1c',
                  text: 'ลิงก์เลือกรูปหมดอายุแล้ว กรุณาส่งรูปหลักฐานอีกครั้งโดยตอบกลับข้อความของออเดอร์นั้นครับ',
                  shops: fallbackShops,
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const order = getOrderAssignedToRiderLineUid(orderId, userId);
          if (!order) {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  headerColor: '#b91c1c',
                  text: 'ไม่พบงานจัดส่งนี้ในบัญชีไรเดอร์ของคุณ',
                  shops: fallbackShops,
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const orderShop = getShopById(order.shopId) || { name: order.shopName };
          if (order.status === 'completed') {
            deletePendingProofImage(proofToken);
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: [
                riderInfoWithShopMapFlex({
                  title: `ออเดอร์ #${order.orderId}`,
                  text: `ออเดอร์ #${order.orderId} ถูกเปลี่ยนเป็น "ส่งมอบแล้ว" ก่อนหน้านี้แล้วครับ`,
                  shops: [orderShop],
                }) as unknown as line.messagingApi.Message,
              ],
            });
            continue;
          }
          const completed = await completeOrderByRiderProof(order, userId, pending.proofUrl, baseUrl);
          deletePendingProofImage(proofToken);
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [
              riderInfoWithShopMapFlex({
                title: completed ? `ส่งมอบสำเร็จ #${completed.orderId}` : `ออเดอร์ #${order.orderId}`,
                headerColor: completed ? '#068448' : '#b91c1c',
                text: completed
                  ? `บันทึกรูปหลักฐานและเปลี่ยนสถานะออเดอร์ #${completed.orderId} เป็น "ส่งมอบแล้ว" เรียบร้อยครับ ขอบคุณครับ`
                  : 'ไม่สามารถอัปเดตสถานะออเดอร์ได้ กรุณาลองใหม่อีกครั้ง',
                shops: [orderShop],
              }) as unknown as line.messagingApi.Message,
            ],
          });
          continue;
        }

        const result = await handleSimulatorEvent({
          userId,
          eventType: 'postback',
          postbackData: event.postback.data,
        });
        const replyMsgs = toLineMessages(result.messages, userId, baseUrl);
        await lineClient.replyMessage({
          replyToken: event.replyToken,
          messages:
            replyMsgs.length > 0
              ? replyMsgs.slice(0, 5)
              : [{ type: 'text', text: 'ดำเนินการเรียบร้อย' }],
        });
      }
    }

    res.status(200).json({ ok: true });
  });

  app.use(express.json({ limit: '6mb' }));

  // Serve generated PromptPay QR PNGs safely
  app.get('/api/qr/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.png$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid QR filename' });
      return;
    }
    const baseDir = path.resolve(QR_DIR);
    const filePath = path.resolve(baseDir, safeName);
    if (!filePath.startsWith(baseDir + path.sep)) {
      res.status(400).json({ error: 'Invalid QR path' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'QR code not found' });
      return;
    }
    const shouldDownload = req.query.download === '1' || req.query.download === 'true';
    if (shouldDownload) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.download(filePath, safeName);
      return;
    }
    res.sendFile(filePath);
  });

  // Serve uploaded menu/proof/slip photos safely
  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const baseDir = path.resolve(UPLOADS_DIR);
    const filePath = path.resolve(baseDir, safeName);
    if (!filePath.startsWith(baseDir + path.sep)) {
      res.status(400).json({ error: 'Invalid path' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    res.sendFile(filePath);
  });

  app.post('/api/upload', (req, res) => {
    try {
      const { dataUrl } = req.body as { dataUrl?: string };
      if (!dataUrl || typeof dataUrl !== 'string') {
        res.status(400).json({ error: 'ไม่พบข้อมูลรูปภาพ' });
        return;
      }
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูป PNG, JPG หรือ WEBP เท่านั้น' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'ขนาดไฟล์รูปต้องไม่เกิน 4 MB' });
        return;
      }
      const filename = `menu-${nanoid(10)}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      res.json({ url: `/api/uploads/${filename}` });
    } catch {
      res.status(500).json({ error: 'อัปโหลดรูปภาพไม่สำเร็จ' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, line: getLineStatus() });
  });

  app.get('/api/bootstrap', async (req, res) => {
    const rawUserId = String(req.query.userId || '').trim();
    const userId = sanitizeLineUserId(rawUserId);
    const { lineChatUrl, lineBasicId } = await getLineBotInfo();

    if (!isRealLineUid(userId)) {
      res.json({
        authorized: false,
        userId: '',
        customer: null,
        shops: [],
        menuItems: [],
        riders: [],
        cart: null,
        orders: [],
        notifications: [],
        userState: { role: 'customer', step: null, data: {} },
        lineStatus: {
          ...getLineStatus(),
          lineChatUrl,
          lineBasicId,
        },
      });
      return;
    }

    // Silently initialize customer record for incoming real LINE UIDs
    ensureCustomer(userId);
    res.json({
      authorized: true,
      userId,
      customer: getCustomerByUserId(userId),
      shops: getAllShops(),
      menuItems: getAllMenuItems(),
      riders: getAllRiders(),
      cart: getCart(userId),
      orders: getAllOrders(),
      notifications: getNotifications(userId),
      userState: getState(userId),
      lineStatus: {
        ...getLineStatus(),
        lineChatUrl,
        lineBasicId,
      },
      subscriptionConfig: getPublicSubscriptionConfig(),
    });
  });

  // Subscription Config & Merchant Monthly Payment Slip Submission
  app.get('/api/subscription/config', (_req, res) => {
    res.json(getPublicSubscriptionConfig());
  });

  app.post('/api/shops/:shopId/subscription/pay', (req, res) => {
    const shop = getShopById(req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const { userId, slipDataUrl, note } = req.body as {
      userId?: string;
      slipDataUrl?: string;
      note?: string;
    };
    const cleanUserId = sanitizeLineUserId(userId || '');
    if (!cleanUserId || shop.ownerUserId !== cleanUserId) {
      res.status(403).json({ error: 'ไม่มีสิทธิ์ส่งหลักฐานการชำระเงินสำหรับร้านนี้' });
      return;
    }
    if (!slipDataUrl || typeof slipDataUrl !== 'string') {
      res.status(400).json({ error: 'กรุณาแนบรูปสลิปการโอนเงินค่าบริการรายเดือน' });
      return;
    }
    const match = slipDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปสลิป PNG, JPG หรือ WEBP เท่านั้น' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'ขนาดไฟล์รูปสลิปต้องไม่เกิน 5 MB' });
      return;
    }
    const safeShopId = shop.shopId.replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `subslip-${safeShopId}-${nanoid(6)}.${ext}`;
    const baseDir = path.resolve(UPLOADS_DIR);
    const outPath = path.resolve(baseDir, filename);
    if (!outPath.startsWith(baseDir + path.sep)) {
      res.status(400).json({ error: 'เส้นทางไฟล์ไม่ถูกต้อง' });
      return;
    }
    fs.writeFileSync(outPath, buffer);

    const cfg = getPublicSubscriptionConfig();
    const payment = createSubscriptionPayment({
      shopId: shop.shopId,
      shopName: shop.name,
      ownerUserId: shop.ownerUserId,
      amount: cfg.monthlyFee,
      slipUrl: `/api/uploads/${filename}`,
      note: typeof note === 'string' ? note.slice(0, 200) : '',
    });

    res.status(201).json({
      payment,
      shop: getShopById(shop.shopId),
      message: 'ส่งสลิปค่าบริการรายเดือนเรียบร้อยแล้ว กรุณารอแอดมินระบบตรวจสอบและอนุมัติ',
    });
  });

  // System Admin Auth & Console Routes
  app.get('/api/admin/status', (req, res) => {
    const token = readBearerToken(req);
    const exp = token ? adminSessions.get(token) : undefined;
    const authenticated = Boolean(exp && Date.now() <= exp);
    res.json({
      configured: isAdminConfigured(),
      authenticated,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (isAdminConfigured()) {
      res.status(409).json({ error: 'รหัสผ่านแอดมินถูกตั้งค่าไว้แล้ว กรุณาเข้าสู่ระบบตามปกติ' });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    const clean = String(passcode || '');
    if (clean.length < 6) {
      res.status(400).json({ error: 'กรุณาตั้งรหัสผ่านแอดมินอย่างน้อย 6 ตัวอักษร' });
      return;
    }
    setAdminPasscodeHash(hashPasscodeScrypt(clean));
    const token = createAdminSessionToken();
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!isAdminConfigured()) {
      res.status(400).json({ error: 'กรุณาตั้งค่ารหัสผ่านแอดมินระบบก่อนเข้าสู่ระบบ' });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    if (!verifyAdminPassword(String(passcode || ''))) {
      res.status(401).json({ error: 'รหัสผ่านแอดมินไม่ถูกต้อง' });
      return;
    }
    const token = createAdminSessionToken();
    res.json({ token });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = readBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
    const shops = getAllShops().map((s) => {
      const owner = getCustomerByUserId(s.ownerUserId);
      return {
        ...s,
        ownerName: owner?.name || '',
        ownerPhone: owner?.phone || '',
      };
    });
    const payments = getAllSubscriptionPayments();
    const now = Date.now();
    let lockedShops = 0;
    let activeShops = 0;
    let trialShops = 0;
    for (const s of shops) {
      const st = getShopSubscriptionState(s, now);
      if (st.isLocked) lockedShops += 1;
      else if (st.paidUntil && st.paidUntil > now) activeShops += 1;
      else trialShops += 1;
    }
    res.json({
      config: getPublicSubscriptionConfig(),
      shops,
      payments,
      stats: {
        totalShops: shops.length,
        pendingPayments: payments.filter((p) => p.status === 'pending').length,
        lockedShops,
        activeShops,
        trialShops,
      },
    });
  });

  app.put('/api/admin/config', requireAdminAuth, async (req, res) => {
    const { monthlyFee, trialDays, promptpayId, bankNote } = req.body as {
      monthlyFee?: number;
      trialDays?: number;
      promptpayId?: string;
      bankNote?: string;
    };
    const patch: {
      monthlyFee?: number;
      trialDays?: number;
      promptpayId?: string;
      promptpayQrUrl?: string | null;
      bankNote?: string;
    } = {};
    if (monthlyFee !== undefined) {
      const fee = Number(monthlyFee);
      if (!Number.isFinite(fee) || fee <= 0 || fee > 100000) {
        res.status(400).json({ error: 'กรุณาระบุค่าบริการรายเดือนที่ถูกต้อง' });
        return;
      }
      patch.monthlyFee = fee;
    }
    if (trialDays !== undefined) {
      const days = Math.floor(Number(trialDays));
      if (!Number.isFinite(days) || days < 1 || days > 90) {
        res.status(400).json({ error: 'กรุณาระบุจำนวนวันทดลองใช้ระหว่าง 1 - 90 วัน' });
        return;
      }
      patch.trialDays = days;
    }
    if (promptpayId !== undefined) {
      const trimmed = String(promptpayId || '').trim();
      if (!trimmed) {
        patch.promptpayId = '';
        patch.promptpayQrUrl = null;
      } else {
        const cleanPP = sanitizePromptPayId(trimmed);
        if (!isValidPromptPayId(cleanPP)) {
          res.status(400).json({ error: 'กรุณาระบุเบอร์ PromptPay 10 หลัก หรือเลขบัตรประชาชน 13 หลัก' });
          return;
        }
        patch.promptpayId = cleanPP;
        try {
          const qr = await generateShopPromptPayQR('platform-admin', cleanPP);
          patch.promptpayQrUrl = qr.qrUrl;
        } catch (err) {
          console.error('Admin PromptPay QR generation failed:', err);
        }
      }
    }
    if (bankNote !== undefined) {
      patch.bankNote = String(bankNote || '').slice(0, 300);
    }
    const updated = updateAdminConfig(patch);
    res.json(updated);
  });

  app.post('/api/admin/payments/:paymentId/approve', requireAdminAuth, async (req, res) => {
    const payment = getSubscriptionPaymentById(req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'ไม่พบรายการแจ้งชำระเงินนี้' });
      return;
    }
    if (payment.status !== 'pending') {
      res.status(400).json({ error: 'รายการนี้ได้รับการตรวจสอบไปแล้ว' });
      return;
    }
    const shop = getShopById(payment.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้าที่ผูกกับรายการนี้' });
      return;
    }
    const rawDays = Number((req.body as { days?: number } | undefined)?.days ?? 30);
    const daysToAdd = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365 ? Math.floor(rawDays) : 30;
    const now = Date.now();
    const baseTime =
      typeof shop.subscriptionPaidUntil === 'number' && shop.subscriptionPaidUntil > now
        ? shop.subscriptionPaidUntil
        : now;
    const nextPaidUntil = baseTime + daysToAdd * MS_PER_DAY;

    updateSubscriptionPayment(payment.paymentId, {
      status: 'approved',
      reviewedAt: now,
      rejectReason: null,
    });
    const updatedShop = updateShopSubscription(shop.shopId, {
      subscriptionStatus: 'active',
      subscriptionPaidUntil: nextPaidUntil,
      adminLocked: false,
      adminLockReason: null,
    });
    const dateStr = new Date(nextPaidUntil).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
    });
    void pushMerchantText(
      shop.ownerUserId,
      `แอดมินอนุมัติการชำระค่าบริการรายเดือนสำหรับร้าน ${shop.name} เรียบร้อยแล้ว (+${daysToAdd} วัน) เปิดใช้งานได้ถึง ${dateStr}`
    );
    res.json({ payment: getSubscriptionPaymentById(payment.paymentId), shop: updatedShop });
  });

  app.post('/api/admin/payments/:paymentId/reject', requireAdminAuth, async (req, res) => {
    const payment = getSubscriptionPaymentById(req.params.paymentId);
    if (!payment) {
      res.status(404).json({ error: 'ไม่พบรายการแจ้งชำระเงินนี้' });
      return;
    }
    if (payment.status !== 'pending') {
      res.status(400).json({ error: 'รายการนี้ได้รับการตรวจสอบไปแล้ว' });
      return;
    }
    const reason = String((req.body as { reason?: string } | undefined)?.reason || '')
      .trim()
      .slice(0, 200);
    const now = Date.now();
    updateSubscriptionPayment(payment.paymentId, {
      status: 'rejected',
      reviewedAt: now,
      rejectReason: reason || null,
    });
    const shop = getShopById(payment.shopId);
    let updatedShop = shop || null;
    if (shop) {
      const nextStatus =
        typeof shop.subscriptionPaidUntil === 'number' && shop.subscriptionPaidUntil > now
          ? 'active'
          : typeof shop.trialEndsAt === 'number' && shop.trialEndsAt > now
          ? 'trial'
          : 'expired';
      updatedShop = updateShopSubscription(shop.shopId, { subscriptionStatus: nextStatus });
      void pushMerchantText(
        shop.ownerUserId,
        `การแจ้งชำระค่าบริการรายเดือนสำหรับร้าน ${shop.name} ไม่ผ่านการตรวจสอบ${reason ? ` เหตุผล: ${reason}` : ''} กรุณาแนบสลิปใหม่อีกครั้ง`
      );
    }
    res.json({ payment: getSubscriptionPaymentById(payment.paymentId), shop: updatedShop });
  });

  app.post('/api/admin/shops/:shopId/lock', requireAdminAuth, async (req, res) => {
    const shop = getShopById(req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const { locked, reason } = req.body as { locked?: boolean; reason?: string };
    const nextLocked = Boolean(locked);
    const cleanReason = String(reason || '').trim().slice(0, 200);
    const now = Date.now();
    const nextStatus = nextLocked
      ? 'locked'
      : typeof shop.subscriptionPaidUntil === 'number' && shop.subscriptionPaidUntil > now
      ? 'active'
      : typeof shop.trialEndsAt === 'number' && shop.trialEndsAt > now
      ? 'trial'
      : 'expired';
    const updatedShop = updateShopSubscription(shop.shopId, {
      adminLocked: nextLocked,
      adminLockReason: nextLocked ? cleanReason || null : null,
      subscriptionStatus: nextStatus,
    });
    void pushMerchantText(
      shop.ownerUserId,
      nextLocked
        ? `ร้าน ${shop.name} ถูกระงับการใช้งานโดยแอดมินระบบ${cleanReason ? ` เหตุผล: ${cleanReason}` : ''}`
        : `ร้าน ${shop.name} ได้รับการปลดล็อคโดยแอดมินระบบเรียบร้อยแล้ว`
    );
    res.json(updatedShop);
  });

  app.post('/api/admin/shops/:shopId/extend', requireAdminAuth, async (req, res) => {
    const shop = getShopById(req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const rawDays = Number((req.body as { days?: number } | undefined)?.days ?? 30);
    const daysToAdd = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365 ? Math.floor(rawDays) : 30;
    const now = Date.now();
    const baseTime =
      typeof shop.subscriptionPaidUntil === 'number' && shop.subscriptionPaidUntil > now
        ? shop.subscriptionPaidUntil
        : now;
    const nextPaidUntil = baseTime + daysToAdd * MS_PER_DAY;
    const updatedShop = updateShopSubscription(shop.shopId, {
      subscriptionStatus: 'active',
      subscriptionPaidUntil: nextPaidUntil,
      adminLocked: false,
      adminLockReason: null,
    });
    const dateStr = new Date(nextPaidUntil).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
    });
    void pushMerchantText(
      shop.ownerUserId,
      `แอดมินต่ออายุการใช้งานร้าน ${shop.name} เพิ่ม +${daysToAdd} วัน เรียบร้อยแล้ว (ใช้งานได้ถึง ${dateStr})`
    );
    res.json(updatedShop);
  });

  // Customers (keyed silently by LINE UID / userId) & Saved Delivery Addresses
  app.get('/api/customers/:userId', (req, res) => {
    const userId = sanitizeLineUserId(req.params.userId);
    if (!isValidLineUserId(userId)) {
      res.status(400).json({ error: 'ไม่พบข้อมูลบัญชีผู้ใช้' });
      return;
    }
    res.json({
      customer: getCustomerByUserId(userId),
      orders: getOrdersByCustomerUserId(userId),
    });
  });

  app.post('/api/customers', (req, res) => {
    const { userId: rawUserId, name, phone, initialAddress } = req.body as {
      userId?: string;
      name?: string;
      phone?: string;
      initialAddress?: {
        label?: string;
        addressText?: string;
        landmark?: string;
        lat?: number;
        lng?: number;
        phone?: string;
      };
    };
    const userId = sanitizeLineUserId(rawUserId || '');
    if (!isRealLineUid(userId)) {
      res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
      return;
    }
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'กรุณากรอกชื่อ-นามสกุลผู้รับ' });
      return;
    }
    const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
    if (cleanPhone.length < 9) {
      res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง (อย่างน้อย 9 หลัก)' });
      return;
    }

    const parsedInitial =
      initialAddress && initialAddress.addressText?.trim()
        ? {
            label: initialAddress.label?.trim() || 'บ้าน',
            addressText: initialAddress.addressText.trim(),
            landmark: initialAddress.landmark?.trim() || '',
            lat: Number(initialAddress.lat ?? 13.7563),
            lng: Number(initialAddress.lng ?? 100.5018),
            phone: String(initialAddress.phone || cleanPhone).replace(/[^\d+]/g, ''),
          }
        : undefined;

    const customer = upsertCustomer({
      userId,
      name: name.trim(),
      phone: cleanPhone,
      initialAddress: parsedInitial,
    });
    res.status(201).json(customer);
  });

  app.post('/api/customers/:userId/addresses', (req, res) => {
    const userId = sanitizeLineUserId(req.params.userId);
    if (!isValidLineUserId(userId)) {
      res.status(400).json({ error: 'ไม่พบข้อมูลบัญชีผู้ใช้' });
      return;
    }
    const { label, addressText, landmark, lat, lng, phone, setDefault } = req.body as {
      label?: string;
      addressText?: string;
      landmark?: string;
      lat?: number;
      lng?: number;
      phone?: string;
      setDefault?: boolean;
    };
    if (!addressText || !addressText.trim()) {
      res.status(400).json({ error: 'กรุณาระบุที่อยู่จัดส่ง' });
      return;
    }
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (isNaN(parsedLat) || isNaN(parsedLng)) {
      res.status(400).json({ error: 'กรุณาปักหมุดตำแหน่งบนแผนที่' });
      return;
    }
    const updated = addCustomerAddress(
      userId,
      {
        label: label?.trim() || 'ที่อยู่จัดส่ง',
        addressText: addressText.trim(),
        landmark: landmark?.trim() || '',
        lat: parsedLat,
        lng: parsedLng,
        phone: String(phone || '').replace(/[^\d+]/g, ''),
      },
      Boolean(setDefault)
    );
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบข้อมูลลูกค้า กรุณาบันทึกชื่อและเบอร์โทรศัพท์ก่อนเพิ่มที่อยู่' });
      return;
    }
    res.status(201).json(updated);
  });

  app.patch('/api/customers/:userId/addresses/:addressId', (req, res) => {
    const userId = sanitizeLineUserId(req.params.userId);
    const { label, addressText, landmark, lat, lng, phone, setDefault } = req.body as {
      label?: string;
      addressText?: string;
      landmark?: string;
      lat?: number;
      lng?: number;
      phone?: string;
      setDefault?: boolean;
    };
    const updated = updateCustomerAddress(
      userId,
      req.params.addressId,
      {
        ...(label !== undefined ? { label } : {}),
        ...(addressText !== undefined ? { addressText } : {}),
        ...(landmark !== undefined ? { landmark } : {}),
        ...(lat !== undefined ? { lat: Number(lat) } : {}),
        ...(lng !== undefined ? { lng: Number(lng) } : {}),
        ...(phone !== undefined ? { phone } : {}),
      },
      Boolean(setDefault)
    );
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบที่อยู่จัดส่งที่ต้องการแก้ไข' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/customers/:userId/addresses/:addressId', (req, res) => {
    const userId = sanitizeLineUserId(req.params.userId);
    const updated = deleteCustomerAddress(userId, req.params.addressId);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบข้อมูลลูกค้า' });
      return;
    }
    res.json(updated);
  });

  // Shops CRUD
  app.get('/api/shops', (_req, res) => {
    res.json(getAllShops());
  });

  app.post('/api/shops', async (req, res) => {
    const {
      ownerUserId = DEFAULT_USER_ID,
      name,
      promptpayId,
      description,
      addressText,
      lat,
      lng,
      coverUrl,
      allowPreorder,
      allowInstant,
      preorderSlots,
      openDays,
      openTime,
      closeTime,
      manualStatus,
    } = req.body as {
      ownerUserId?: string;
      name?: string;
      promptpayId?: string;
      description?: string;
      addressText?: string;
      lat?: number;
      lng?: number;
      coverUrl?: string | null;
      allowPreorder?: boolean;
      allowInstant?: boolean;
      preorderSlots?: string[];
      openDays?: number[];
      openTime?: string;
      closeTime?: string;
      manualStatus?: 'auto' | 'open' | 'closed';
    };
    const cleanOwnerUserId = sanitizeLineUserId(ownerUserId) || DEFAULT_USER_ID;
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'กรุณาระบุชื่อร้านค้า' });
      return;
    }
    const cleanPP = sanitizePromptPayId(promptpayId || '');
    if (!isValidPromptPayId(cleanPP)) {
      res.status(400).json({ error: 'กรุณาระบุเบอร์ PromptPay 10 หลัก หรือเลขบัตรประชาชน 13 หลัก' });
      return;
    }
    const nextAllowPreorder = allowPreorder !== false;
    const nextAllowInstant = allowInstant !== false;
    if (!nextAllowPreorder && !nextAllowInstant) {
      res.status(400).json({ error: 'กรุณาเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)' });
      return;
    }
    const sanitizedSlots =
      preorderSlots !== undefined ? sanitizePreorderSlots(preorderSlots) : [...PREORDER_SLOTS];
    if (nextAllowPreorder && sanitizedSlots.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกช่วงเวลาพรีออเดอร์อย่างน้อย 1 ช่วงเวลา' });
      return;
    }
    const nextPreorderSlots = sanitizedSlots.length > 0 ? sanitizedSlots : [...PREORDER_SLOTS];
    const nextOpenDays =
      openDays !== undefined ? sanitizeOpenDays(openDays) : [...ALL_WEEKDAYS];
    if (nextOpenDays.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกวันเปิดร้านอย่างน้อย 1 วัน' });
      return;
    }
    if (openTime !== undefined && !isValidTimeHHMM(openTime)) {
      res.status(400).json({ error: 'รูปแบบเวลาเปิดร้านไม่ถูกต้อง (ตัวอย่าง 08:00)' });
      return;
    }
    if (closeTime !== undefined && !isValidTimeHHMM(closeTime)) {
      res.status(400).json({ error: 'รูปแบบเวลาปิดร้านไม่ถูกต้อง (ตัวอย่าง 20:00)' });
      return;
    }
    const nextOpenTime = openTime !== undefined ? openTime.trim() : DEFAULT_OPEN_TIME;
    const nextCloseTime = closeTime !== undefined ? closeTime.trim() : DEFAULT_CLOSE_TIME;
    const nextManualStatus = getEffectiveManualStatus(manualStatus);
    ensureCustomer(cleanOwnerUserId);
    const parsedLat = lat !== undefined ? Number(lat) : undefined;
    const parsedLng = lng !== undefined ? Number(lng) : undefined;
    let shop = createShop(cleanOwnerUserId, name, cleanPP, description, coverUrl, {
      addressText,
      lat: parsedLat !== undefined && Number.isFinite(parsedLat) ? parsedLat : undefined,
      lng: parsedLng !== undefined && Number.isFinite(parsedLng) ? parsedLng : undefined,
      allowPreorder: nextAllowPreorder,
      allowInstant: nextAllowInstant,
      preorderSlots: nextPreorderSlots,
      openDays: nextOpenDays,
      openTime: nextOpenTime,
      closeTime: nextCloseTime,
      manualStatus: nextManualStatus,
    });
    try {
      const qr = await generateShopPromptPayQR(shop.shopId, cleanPP);
      shop = updateShop(shop.shopId, { promptpayQrUrl: qr.qrUrl }) || shop;
    } catch (err) {
      console.error('Shop PromptPay QR generation failed:', err);
    }
    res.status(201).json(shop);
  });

  app.put('/api/shops/:shopId', async (req, res) => {
    const {
      userId,
      name,
      description,
      promptpayId,
      addressText,
      lat,
      lng,
      coverUrl,
      allowPreorder,
      allowInstant,
      preorderSlots,
      openDays,
      openTime,
      closeTime,
      manualStatus,
    } = req.body as {
      userId?: string;
      name?: string;
      description?: string;
      promptpayId?: string;
      addressText?: string;
      lat?: number;
      lng?: number;
      coverUrl?: string | null;
      allowPreorder?: boolean;
      allowInstant?: boolean;
      preorderSlots?: string[];
      openDays?: number[];
      openTime?: string;
      closeTime?: string;
      manualStatus?: 'auto' | 'open' | 'closed';
    };
    const existing = getShopById(req.params.shopId);
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (existing.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไขร้านค้านี้' });
        return;
      }
    }
    const lockMsg = checkShopLockedMessage(existing);
    if (lockMsg) {
      res.status(403).json({ error: lockMsg });
      return;
    }
    const nextAllowPreorder =
      allowPreorder !== undefined ? Boolean(allowPreorder) : existing.allowPreorder !== false;
    const nextAllowInstant =
      allowInstant !== undefined ? Boolean(allowInstant) : existing.allowInstant !== false;
    if (!nextAllowPreorder && !nextAllowInstant) {
      res.status(400).json({ error: 'กรุณาเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)' });
      return;
    }
    const candidateSlots =
      preorderSlots !== undefined
        ? sanitizePreorderSlots(preorderSlots)
        : getEffectivePreorderSlots(existing.preorderSlots);
    if (nextAllowPreorder && candidateSlots.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกช่วงเวลาพรีออเดอร์อย่างน้อย 1 ช่วงเวลา' });
      return;
    }
    const nextPreorderSlots =
      candidateSlots.length > 0 ? candidateSlots : getEffectivePreorderSlots(existing.preorderSlots);
    const nextOpenDays =
      openDays !== undefined ? sanitizeOpenDays(openDays) : getEffectiveOpenDays(existing.openDays);
    if (nextOpenDays.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกวันเปิดร้านอย่างน้อย 1 วัน' });
      return;
    }
    if (openTime !== undefined && !isValidTimeHHMM(openTime)) {
      res.status(400).json({ error: 'รูปแบบเวลาเปิดร้านไม่ถูกต้อง (ตัวอย่าง 08:00)' });
      return;
    }
    if (closeTime !== undefined && !isValidTimeHHMM(closeTime)) {
      res.status(400).json({ error: 'รูปแบบเวลาปิดร้านไม่ถูกต้อง (ตัวอย่าง 20:00)' });
      return;
    }
    const nextOpenTime =
      openTime !== undefined ? openTime.trim() : getEffectiveOpenTime(existing.openTime);
    const nextCloseTime =
      closeTime !== undefined ? closeTime.trim() : getEffectiveCloseTime(existing.closeTime);
    const nextManualStatus =
      manualStatus !== undefined
        ? getEffectiveManualStatus(manualStatus)
        : getEffectiveManualStatus(existing.manualStatus);
    let cleanPP: string | undefined;
    if (promptpayId !== undefined) {
      cleanPP = sanitizePromptPayId(promptpayId);
      if (!isValidPromptPayId(cleanPP)) {
        res.status(400).json({ error: 'รูปแบบ PromptPay ไม่ถูกต้อง' });
        return;
      }
    }
    let nextPromptPayQrUrl: string | undefined;
    const effectivePP = cleanPP ?? existing.promptpayId;
    if ((cleanPP && cleanPP !== existing.promptpayId) || !existing.promptpayQrUrl) {
      try {
        const qr = await generateShopPromptPayQR(existing.shopId, effectivePP);
        nextPromptPayQrUrl = qr.qrUrl;
      } catch (err) {
        console.error('Shop PromptPay QR regeneration failed:', err);
      }
    }
    const parsedLat = lat !== undefined ? Number(lat) : undefined;
    const parsedLng = lng !== undefined ? Number(lng) : undefined;
    const updated = updateShop(req.params.shopId, {
      name,
      description,
      promptpayId: cleanPP,
      addressText,
      lat: parsedLat !== undefined && Number.isFinite(parsedLat) ? parsedLat : undefined,
      lng: parsedLng !== undefined && Number.isFinite(parsedLng) ? parsedLng : undefined,
      ...(nextPromptPayQrUrl ? { promptpayQrUrl: nextPromptPayQrUrl } : {}),
      coverUrl,
      allowPreorder: nextAllowPreorder,
      allowInstant: nextAllowInstant,
      preorderSlots: nextPreorderSlots,
      openDays: nextOpenDays,
      openTime: nextOpenTime,
      closeTime: nextCloseTime,
      manualStatus: nextManualStatus,
    });
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/shops/:shopId', (req, res) => {
    const existing = getShopById(req.params.shopId);
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const rawUserId = req.query.userId ?? (req.body as { userId?: string } | undefined)?.userId;
    if (rawUserId !== undefined) {
      const cleanUserId = sanitizeLineUserId(String(rawUserId)) || DEFAULT_USER_ID;
      if (existing.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์ลบร้านค้านี้' });
        return;
      }
    }
    const ok = deleteShop(req.params.shopId);
    if (!ok) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    res.json({ ok: true });
  });

  // Menu CRUD
  app.get('/api/menu', (req, res) => {
    const shopId = req.query.shopId ? String(req.query.shopId) : undefined;
    const type = req.query.type === 'daily' || req.query.type === 'special' ? req.query.type : undefined;
    res.json(shopId ? getMenuByShop(shopId, type) : getAllMenuItems());
  });

  app.post('/api/menu', (req, res) => {
    const { userId, shopId, name, price, photoUrl, type, availableDate, availableDays, description } =
      req.body as {
        userId?: string;
        shopId?: string;
        name?: string;
        price?: number;
        photoUrl?: string | null;
        type?: MenuType;
        availableDate?: string | null;
        availableDays?: number[];
        description?: string;
      };
    const shop = shopId ? getShopById(shopId) : undefined;
    if (!shopId || !shop) {
      res.status(400).json({ error: 'กรุณาเลือกร้านค้าที่ถูกต้อง' });
      return;
    }
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (shop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์เพิ่มเมนูในร้านค้านี้' });
        return;
      }
    }
    const lockMsg = checkShopLockedMessage(shop);
    if (lockMsg) {
      res.status(403).json({ error: lockMsg });
      return;
    }
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'กรุณาระบุชื่อเมนู' });
      return;
    }
    const parsedPrice = Number(price);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      res.status(400).json({ error: 'กรุณาระบุราคาที่มากกว่า 0 บาท' });
      return;
    }
    const item = addMenuItem({
      shopId,
      name,
      price: parsedPrice,
      photoUrl: photoUrl || null,
      type: type === 'special' ? 'special' : 'daily',
      availableDate: type === 'special' ? availableDate ?? null : null,
      availableDays: type === 'special' ? availableDays ?? [] : [],
      description,
    });
    res.status(201).json(item);
  });

  app.put('/api/menu/:itemId', (req, res) => {
    const existingItem = getAllMenuItems().find((m) => m.itemId === req.params.itemId);
    if (!existingItem) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    const { userId, ...updates } = req.body as {
      userId?: string;
      name?: string;
      description?: string;
      price?: number;
      photoUrl?: string | null;
      type?: MenuType;
      availableDate?: string | null;
      availableDays?: number[];
      available?: boolean;
    };
    const itemShop = getShopById(existingItem.shopId);
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (!itemShop || itemShop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไขเมนูนี้' });
        return;
      }
    }
    if (itemShop) {
      const lockMsg = checkShopLockedMessage(itemShop);
      if (lockMsg) {
        res.status(403).json({ error: lockMsg });
        return;
      }
    }
    const updated = updateMenuItem(req.params.itemId, updates);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/menu/:itemId', (req, res) => {
    const existingItem = getAllMenuItems().find((m) => m.itemId === req.params.itemId);
    if (!existingItem) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    const rawUserId = req.query.userId ?? (req.body as { userId?: string } | undefined)?.userId;
    const delShop = getShopById(existingItem.shopId);
    if (rawUserId !== undefined) {
      const cleanUserId = sanitizeLineUserId(String(rawUserId)) || DEFAULT_USER_ID;
      if (!delShop || delShop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์ลบเมนูนี้' });
        return;
      }
    }
    if (delShop) {
      const lockMsg = checkShopLockedMessage(delShop);
      if (lockMsg) {
        res.status(403).json({ error: lockMsg });
        return;
      }
    }
    const ok = deleteMenuItem(req.params.itemId);
    if (!ok) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    res.json({ ok: true });
  });

  // Cart
  app.get('/api/cart', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    res.json(getCart(userId));
  });

  app.post('/api/cart/items', (req, res) => {
    const { userId = '', itemId, qty = 1 } = req.body as {
      userId?: string;
      itemId?: string;
      qty?: number;
    };
    const cleanUid = sanitizeLineUserId(userId);
    if (!isRealLineUid(cleanUid)) {
      res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
      return;
    }
    const item = getAllMenuItems().find((m) => m.itemId === itemId);
    if (!item) {
      res.status(404).json({ error: 'ไม่พบเมนูที่เลือก' });
      return;
    }
    const targetShop = getShopById(item.shopId);
    if (targetShop) {
      const lockMsg = checkShopLockedMessage(targetShop);
      if (lockMsg) {
        res.status(403).json({ error: 'ร้านค้านี้ปิดให้บริการชั่วคราว (ครบกำหนดต่ออายุหรือรอแอดมินอนุมัติ)' });
        return;
      }
    }
    const cart = addToCart(cleanUid, item.shopId, item, Number(qty));
    res.json(cart);
  });

  app.patch('/api/cart/items/:itemId', (req, res) => {
    const { userId = '', qty } = req.body as { userId?: string; qty?: number };
    const cleanUid = sanitizeLineUserId(userId);
    if (!isRealLineUid(cleanUid)) {
      res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
      return;
    }
    const cart = updateCartQty(cleanUid, req.params.itemId, Number(qty));
    res.json(cart);
  });

  app.delete('/api/cart/items/:itemId', (req, res) => {
    const cleanUid = sanitizeLineUserId(String(req.query.userId || ''));
    if (!isRealLineUid(cleanUid)) {
      res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
      return;
    }
    const cart = updateCartQty(cleanUid, req.params.itemId, 0);
    res.json(cart);
  });

  app.delete('/api/cart', (req, res) => {
    const cleanUid = sanitizeLineUserId(String(req.query.userId || ''));
    if (!isRealLineUid(cleanUid)) {
      res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
      return;
    }
    clearCart(cleanUid);
    res.json({ ok: true });
  });

  // Checkout -> Real PromptPay QR + Delivery Snapshot + Merchant Push Notification
  app.post('/api/checkout', async (req, res) => {
    try {
      const {
        userId = DEFAULT_USER_ID,
        note,
        delivery,
        deliveryType = 'preorder',
        deliverySlot = null,
        saveAsAddress,
        setAsDefault,
      } = req.body as {
        userId?: string;
        note?: string;
        delivery?: OrderDeliverySnapshot;
        deliveryType?: DeliveryType;
        deliverySlot?: string | null;
        saveAsAddress?: boolean;
        setAsDefault?: boolean;
      };
      const cleanUid = sanitizeLineUserId(userId);
      if (!isRealLineUid(cleanUid)) {
        res.status(403).json({ error: LINE_UID_REQUIRED_MSG });
        return;
      }
      const checkoutBaseUrl = (getLineStatus().baseUrl || `${req.protocol}://${req.get('host')}`).replace(
        /\/+$/,
        ''
      );
      const order = await performCheckout(
        cleanUid,
        note,
        delivery,
        Boolean(saveAsAddress),
        Boolean(setAsDefault),
        deliveryType,
        deliverySlot,
        { baseUrl: checkoutBaseUrl, notifyCustomerViaPush: true }
      );
      res.status(201).json(order);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ไม่สามารถชำระเงินได้' });
    }
  });

  // Orders & Notifications
  app.get('/api/orders', (req, res) => {
    const shopId = req.query.shopId ? String(req.query.shopId) : undefined;
    if (shopId) {
      res.json(getAllOrders().filter((o) => o.shopId === shopId));
      return;
    }
    res.json(getAllOrders());
  });

  // Riders CRUD & LINE Invite
  app.get('/api/shops/:shopId/riders', (req, res) => {
    const shop = getShopById(req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    res.json(getRidersByShop(shop.shopId));
  });

  app.post('/api/shops/:shopId/riders', async (req, res) => {
    const shop = getShopById(req.params.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const { userId, name, phone } = req.body as {
      userId?: string;
      name?: string;
      phone?: string;
    };
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (shop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์จัดการไรเดอร์ของร้านนี้' });
        return;
      }
    }
    const lockMsg = checkShopLockedMessage(shop);
    if (lockMsg) {
      res.status(403).json({ error: lockMsg });
      return;
    }
    const cleanName = String(name || '').trim();
    const cleanPhone = normalizePhoneDigits(phone);
    if (!cleanName) {
      res.status(400).json({ error: 'กรุณากรอกชื่อไรเดอร์' });
      return;
    }
    if (cleanPhone.length < 9 || cleanPhone.length > 15) {
      res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์ไรเดอร์ให้ถูกต้อง (อย่างน้อย 9 หลัก)' });
      return;
    }
    const duplicate = getRidersByShop(shop.shopId).find((r) => normalizePhoneDigits(r.phone) === cleanPhone);
    if (duplicate) {
      res.status(400).json({ error: 'เบอร์โทรศัพท์นี้ถูกเพิ่มเป็นไรเดอร์ของร้านแล้ว' });
      return;
    }

    const matchedUid = findLineUidByPhone(cleanPhone);
    let rider = createRider(shop.shopId, cleanName, cleanPhone, matchedUid);
    const { lineBasicId } = await getLineBotInfo();
    const inviteMessage = `RIDER ${rider.inviteCode}`;
    const oaMessageUrl = buildRiderOaMessageUrl(lineBasicId, inviteMessage);

    let invitePushSent = false;
    if (matchedUid) {
      invitePushSent = await pushRiderInvite(rider, shop.name);
      rider = getRiderById(rider.riderId) || rider;
    }

    res.status(201).json({
      rider,
      invitePushSent,
      inviteMessage,
      oaMessageUrl,
      message: invitePushSent
        ? `พบ LINE ที่ผูกกับเบอร์ ${cleanPhone} แล้ว และส่งข้อความเชิญไปยัง LINE ของไรเดอร์เรียบร้อย`
        : 'บันทึกไรเดอร์แล้ว กรุณาส่งลิงก์หรือรหัสเชิญให้ไรเดอร์ทักไลน์ OA เพื่อเชื่อมบัญชีและกดคอนเฟิร์ม',
    });
  });

  app.post('/api/shops/:shopId/riders/:riderId/resend-invite', async (req, res) => {
    const shop = getShopById(req.params.shopId);
    const rider = getRiderById(req.params.riderId);
    if (!shop || !rider || rider.shopId !== shop.shopId) {
      res.status(404).json({ error: 'ไม่พบข้อมูลไรเดอร์' });
      return;
    }
    const { userId } = req.body as { userId?: string };
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (shop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์จัดการไรเดอร์ของร้านนี้' });
        return;
      }
    }
    const lockMsg = checkShopLockedMessage(shop);
    if (lockMsg) {
      res.status(403).json({ error: lockMsg });
      return;
    }

    let nextRider = rider;
    if (!isRealLineUid(nextRider.lineUserId)) {
      const matchedUid = findLineUidByPhone(nextRider.phone);
      if (matchedUid) {
        nextRider = updateRider(nextRider.riderId, { lineUserId: matchedUid }) || nextRider;
      }
    }

    const { lineBasicId } = await getLineBotInfo();
    const inviteMessage = `RIDER ${nextRider.inviteCode}`;
    const oaMessageUrl = buildRiderOaMessageUrl(lineBasicId, inviteMessage);

    let invitePushSent = false;
    if (isRealLineUid(nextRider.lineUserId)) {
      if (nextRider.status === 'rejected') {
        nextRider = updateRider(nextRider.riderId, { status: 'pending', respondedAt: null }) || nextRider;
      }
      invitePushSent = await pushRiderInvite(nextRider, shop.name);
      nextRider = getRiderById(nextRider.riderId) || nextRider;
    }

    res.json({
      rider: nextRider,
      invitePushSent,
      inviteMessage,
      oaMessageUrl,
      message: invitePushSent
        ? `ส่งข้อความเชิญซ้ำไปยัง LINE ของ ${nextRider.name} เรียบร้อยแล้ว`
        : 'ไรเดอร์ยังไม่เคยเชื่อมบัญชีกับ LINE OA กรุณาส่งลิงก์หรือรหัสเชิญให้ไรเดอร์ทักไลน์ก่อนครับ',
    });
  });

  app.delete('/api/shops/:shopId/riders/:riderId', (req, res) => {
    const shop = getShopById(req.params.shopId);
    const rider = getRiderById(req.params.riderId);
    if (!shop || !rider || rider.shopId !== shop.shopId) {
      res.status(404).json({ error: 'ไม่พบข้อมูลไรเดอร์' });
      return;
    }
    const rawUserId = req.query.userId;
    if (rawUserId !== undefined) {
      const cleanUserId = sanitizeLineUserId(String(rawUserId)) || DEFAULT_USER_ID;
      if (shop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์ลบไรเดอร์ของร้านนี้' });
        return;
      }
    }
    deleteRider(rider.riderId);
    res.json({ ok: true });
  });

  app.post('/api/orders/:orderId/assign-rider', async (req, res) => {
    const order = getOrderById(req.params.orderId);
    if (!order) {
      res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
      return;
    }
    const shop = getShopById(order.shopId);
    if (!shop) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    const { userId, riderId } = req.body as { userId?: string; riderId?: string };
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (shop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์มอบหมายงานให้ออเดอร์นี้' });
        return;
      }
    }
    const lockMsg = checkShopLockedMessage(shop);
    if (lockMsg) {
      res.status(403).json({ error: lockMsg });
      return;
    }
    const rider = riderId ? getRiderById(riderId) : undefined;
    if (!rider || rider.shopId !== shop.shopId) {
      res.status(404).json({ error: 'ไม่พบไรเดอร์ที่เลือกในร้านนี้' });
      return;
    }
    if (rider.status !== 'accepted') {
      res.status(400).json({ error: 'ไรเดอร์คนนี้ยังไม่ได้กดยืนยันเข้าร่วมร้าน' });
      return;
    }
    if (!isRealLineUid(rider.lineUserId)) {
      res.status(400).json({ error: 'ไรเดอร์คนนี้ยังไม่เชื่อมต่อกับ LINE OA จึงไม่สามารถส่งงานทางไลน์ได้' });
      return;
    }

    const previousStatus = order.status;
    const prevAttempt = order.rider?.attempt || 0;
    const updated = assignOrderRider(
      order.orderId,
      {
        riderId: rider.riderId,
        riderName: rider.name,
        riderPhone: rider.phone,
        status: 'waiting',
        assignedAt: Date.now(),
        respondedAt: null,
        attempt: prevAttempt + 1,
      },
      { setStatus: 'delivering' }
    );
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
      return;
    }

    const pushedToRider = await pushRiderJobOffer(updated, rider.riderId);
    if (previousStatus !== 'delivering') {
      const baseUrl = (getLineStatus().baseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      await pushCustomerOrderMessage(updated, 'status_changed', baseUrl);
    }

    res.json({
      order: updated,
      pushedToRider,
      message: pushedToRider
        ? `ส่งงานออเดอร์ #${updated.orderId} ให้ไรเดอร์ ${rider.name} กดยืนยันทาง LINE แล้ว`
        : `บันทึกการมอบหมายงานให้ ${rider.name} แล้ว แต่ไม่สามารถส่งข้อความทาง LINE ได้`,
    });
  });

  app.patch('/api/orders/:orderId/status', async (req, res) => {
    const allowed: OrderStatus[] = ['pending_payment', 'paid', 'preparing', 'delivering', 'completed'];
    const { status, userId, deliveryProofDataUrl } = req.body as {
      status?: OrderStatus;
      userId?: string;
      deliveryProofDataUrl?: string | null;
    };
    if (!status || !allowed.includes(status)) {
      res.status(400).json({ error: 'สถานะออเดอร์ไม่ถูกต้อง' });
      return;
    }
    const existingOrder = getOrderById(req.params.orderId);
    if (!existingOrder) {
      res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
      return;
    }
    const statusShop = getShopById(existingOrder.shopId);
    if (userId !== undefined) {
      const cleanUserId = sanitizeLineUserId(userId) || DEFAULT_USER_ID;
      if (!statusShop || statusShop.ownerUserId !== cleanUserId) {
        res.status(403).json({ error: 'ไม่มีสิทธิ์อัปเดตออเดอร์ของร้านค้านี้' });
        return;
      }
    }
    if (statusShop) {
      const lockMsg = checkShopLockedMessage(statusShop);
      if (lockMsg) {
        res.status(403).json({ error: lockMsg });
        return;
      }
    }

    let deliveryProofUrl: string | undefined;
    if (status === 'completed' && deliveryProofDataUrl && typeof deliveryProofDataUrl === 'string') {
      const match = deliveryProofDataUrl.match(
        /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/
      );
      if (!match) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปหลักฐาน PNG, JPG หรือ WEBP เท่านั้น' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'ขนาดไฟล์รูปหลักฐานต้องไม่เกิน 5 MB' });
        return;
      }
      const safeOrderId = req.params.orderId.replace(/[^a-zA-Z0-9_-]/g, '');
      const filename = `proof-${safeOrderId}-${nanoid(6)}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      deliveryProofUrl = `/api/uploads/${filename}`;
    }

    const previousStatus = existingOrder.status;
    const updated = updateOrderStatus(req.params.orderId, status, deliveryProofUrl);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
      return;
    }
    if (previousStatus !== updated.status || deliveryProofUrl) {
      const baseUrl = (getLineStatus().baseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      await pushCustomerOrderMessage(updated, 'status_changed', baseUrl);
    }
    res.json(updated);
  });

  app.post('/api/orders/:orderId/payment-slip', async (req, res) => {
    try {
      const orderId = req.params.orderId;
      const existing = getOrderById(orderId);
      if (!existing) {
        res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
        return;
      }

      const { dataUrl } = req.body as { dataUrl?: string };
      if (!dataUrl || typeof dataUrl !== 'string') {
        res.status(400).json({ error: 'กรุณาแนบรูปสลิปโอนเงินก่อนแจ้งชำระเงิน' });
        return;
      }
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปสลิป PNG, JPG หรือ WEBP เท่านั้น' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'ขนาดไฟล์สลิปต้องไม่เกิน 5 MB' });
        return;
      }

      const safeOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '');
      const filename = `slip-${safeOrderId}-${nanoid(6)}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      const slipUrl = `/api/uploads/${filename}`;

      const previousStatus = existing.status;
      const updated = attachOrderPaymentSlip(orderId, slipUrl);
      if (!updated) {
        res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
        return;
      }

      const shop = getShopById(updated.shopId);
      const customerName = updated.delivery?.customerName || 'ลูกค้า';
      const notifyText = `ลูกค้าแจ้งชำระเงินพร้อมแนบสลิปแล้ว\nออเดอร์ #${updated.orderId}\nร้าน: ${updated.shopName}\nผู้รับ: ${customerName}\nยอดโอน: ${updated.total} บาท`;

      pushNotification({
        shopId: updated.shopId,
        ownerUserId: shop?.ownerUserId || DEFAULT_USER_ID,
        orderId: updated.orderId,
        message: notifyText,
        total: updated.total,
      });

      const lineClient = getLineClient();
      const status = getLineStatus();
      const baseUrl = (status.baseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      if (lineClient && shop?.ownerUserId && shop.ownerUserId.startsWith('U')) {
        try {
          const fullSlipUrl = `${baseUrl}${slipUrl}`;
          await lineClient.pushMessage({
            to: shop.ownerUserId,
            messages: [
              { type: 'text', text: notifyText },
              ...(fullSlipUrl.startsWith('https://')
                ? [
                    {
                      type: 'image' as const,
                      originalContentUrl: fullSlipUrl,
                      previewImageUrl: fullSlipUrl,
                    },
                  ]
                : []),
            ],
          });
        } catch (err) {
          console.error('LINE slip pushMessage failed:', err);
        }
      }

      if (previousStatus !== updated.status) {
        await pushCustomerOrderMessage(updated, 'status_changed', baseUrl);
      }

      res.json(updated);
    } catch {
      res.status(500).json({ error: 'บันทึกสลิปโอนเงินไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' });
    }
  });

  app.get('/api/notifications', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    res.json(getNotifications(userId));
  });

  app.post('/api/notifications/read', (req, res) => {
    const userId = String((req.body as { userId?: string })?.userId || DEFAULT_USER_ID);
    markAllNotificationsRead(userId);
    res.json({ ok: true });
  });

  // LINE Bot Simulator (mirrors customerHandler.js + merchantHandler.js + richMenu.js)
  app.post('/api/line/simulate', async (req, res) => {
    const {
      userId = DEFAULT_USER_ID,
      eventType = 'text',
      text,
      postbackData,
      imageUrl,
    } = req.body as {
      userId?: string;
      eventType?: 'text' | 'postback' | 'image';
      text?: string;
      postbackData?: string;
      imageUrl?: string;
    };
    try {
      const result = await handleSimulatorEvent({ userId, eventType, text, postbackData, imageUrl });
      res.json({
        messages: result.messages,
        userState: getState(userId),
        didMutate: result.didMutate,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในระบบจำลอง LINE' });
    }
  });

  app.get('/api/line/rich-menus', (req, res) => {
    const status = getLineStatus();
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    const resolvedBaseUrl = status.baseUrl || requestOrigin;
    res.json({
      specs: buildRichMenuSpecs(resolvedBaseUrl),
      images: RICH_MENU_IMAGES,
      status: { ...status, baseUrl: resolvedBaseUrl },
    });
  });

  app.get('/api/line/rich-menus/list', async (_req, res) => {
    const token = process.env.CHANNEL_ACCESS_TOKEN;
    if (!token || token === 'YOUR_CHANNEL_ACCESS_TOKEN') {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า CHANNEL_ACCESS_TOKEN' });
      return;
    }
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [listRes, defaultRes] = await Promise.all([
        fetch('https://api.line.me/v2/bot/richmenu/list', { headers }),
        fetch('https://api.line.me/v2/bot/user/all/richmenu', { headers }),
      ]);
      const listData = (await listRes.json()) as { richmenus?: Array<Record<string, unknown>> };
      const defaultData = defaultRes.ok
        ? ((await defaultRes.json()) as { richMenuId?: string })
        : {};
      if (!listRes.ok) {
        res.status(listRes.status).json({ error: 'ไม่สามารถดึงรายการ Rich Menu จาก LINE ได้' });
        return;
      }
      const items = (listData.richmenus || []).map((rm) => ({
        richMenuId: rm.richMenuId,
        name: rm.name,
        chatBarText: rm.chatBarText,
        size: rm.size,
        selected: rm.selected,
        isDefault: rm.richMenuId === defaultData.richMenuId,
      }));
      res.json({ defaultRichMenuId: defaultData.richMenuId || null, richMenus: items });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ดึงรายการ Rich Menu ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/line/rich-menus/apply-customer', async (req, res) => {
    const token = process.env.CHANNEL_ACCESS_TOKEN;
    if (!token || token === 'YOUR_CHANNEL_ACCESS_TOKEN') {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า CHANNEL_ACCESS_TOKEN' });
      return;
    }
    const imagePath = path.resolve(process.cwd(), 'public', 'assets', 'richmenu-customer.jpg');
    if (!fs.existsSync(imagePath)) {
      res.status(404).json({ error: 'ไม่พบไฟล์รูปภาพ public/assets/richmenu-customer.jpg' });
      return;
    }
    const setAsDefault = req.body?.setAsDefault !== false;
    const status = getLineStatus();
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    const resolvedBaseUrl = status.baseUrl || requestOrigin;
    const spec = buildRichMenuSpecs(resolvedBaseUrl).customerMenu;
    try {
      const createRes = await fetch('https://api.line.me/v2/bot/richmenu', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(spec),
      });
      const createBody = (await createRes.json()) as { richMenuId?: string; message?: string };
      if (!createRes.ok || !createBody.richMenuId) {
        res.status(createRes.status || 500).json({
          error: createBody.message || 'สร้าง Rich Menu บน LINE ไม่สำเร็จ',
        });
        return;
      }
      const richMenuId = createBody.richMenuId;
      const imgBuffer = fs.readFileSync(imagePath);
      const uploadRes = await fetch(
        `https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'image/jpeg',
          },
          body: imgBuffer,
        }
      );
      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        await fetch(`https://api.line.me/v2/bot/richmenu/${richMenuId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined);
        res.status(uploadRes.status || 500).json({
          error: `อัปโหลดรูปภาพ Rich Menu ไม่สำเร็จ: ${errText}`,
        });
        return;
      }

      if (setAsDefault) {
        const defaultRes = await fetch(
          `https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (!defaultRes.ok) {
          const errText = await defaultRes.text();
          res.status(defaultRes.status || 500).json({
            error: `ตั้งเป็น Rich Menu ค่าเริ่มต้นไม่สำเร็จ: ${errText}`,
          });
          return;
        }
      }

      res.json({
        ok: true,
        richMenuId,
        setAsDefault,
        imageUrl: RICH_MENU_IMAGES.customerMenu,
        size: spec.size,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'อัปเดต Rich Menu ไม่สำเร็จ',
      });
    }
  });

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Bunberry Delivery server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
