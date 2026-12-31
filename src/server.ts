import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import { createServer as createViteServer } from 'vite';
import * as line from '@line/bot-sdk';
import {
  DEFAULT_USER_ID,
  addMenuItem,
  addToCart,
  clearCart,
  clearState,
  createShop,
  deleteMenuItem,
  deleteShop,
  getAllMenuItems,
  getAllOrders,
  getAllShops,
  getCart,
  getMenuByShop,
  getNotifications,
  getOrderHistoryByCustomer,
  getShopById,
  getShopsByOwner,
  getState,
  getTodayOrdersByShop,
  markAllNotificationsRead,
  pushNotification,
  saveOrder,
  setState,
  updateCartQty,
  updateMenuItem,
  updateOrderStatus,
  updateShop,
} from './server/store.ts';
import {
  QR_DIR,
  generatePromptPayQR,
  isValidPromptPayId,
  sanitizePromptPayId,
} from './server/qr.ts';
import {
  RICH_MENU_SPECS,
  cartFlex,
  menuListFlex,
  orderHistoryFlex,
  orderSummaryFlex,
  shopListFlex,
} from './server/flexMessages.ts';
import type {
  LineSimMessage,
  MenuType,
  Order,
  OrderStatus,
  UserRole,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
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

function getLineClient() {
  const status = getLineStatus();
  if (!status.configured) return null;
  return new line.messagingApi.MessagingApiClient({
    channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN!,
  });
}

function toLineMessages(
  messages: LineSimMessage[],
  userId: string,
  baseUrl: string
): line.messagingApi.Message[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return messages
    .map((m): line.messagingApi.Message | null => {
      if (m.kind === 'shop_carousel') return shopListFlex(getAllShops(), cleanBase);
      if (m.kind === 'menu_carousel' && m.menuItems) {
        const items = m.menuItems
          .map((mi) => getAllMenuItems().find((x) => x.itemId === mi.itemId))
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        return menuListFlex(items, cleanBase);
      }
      if (m.kind === 'cart_card') {
        const cart = getCart(userId);
        if (cart) {
          const shop = getShopById(cart.shopId);
          return cartFlex(cart, shop?.name || 'ร้านค้า');
        }
      }
      if (m.kind === 'order_summary' && m.orderSummary) {
        return orderSummaryFlex(
          {
            orderId: m.orderSummary.orderId,
            shopName: m.orderSummary.shopName,
            items: m.orderSummary.items,
            total: m.orderSummary.total,
            qrUrl: m.orderSummary.qrUrl,
          },
          cleanBase
        );
      }
      if (m.kind === 'order_history' && m.orderHistory) {
        return orderHistoryFlex(m.orderHistory);
      }
      return m.text ? { type: 'text', text: m.text } : null;
    })
    .filter((x): x is line.messagingApi.Message => Boolean(x));
}

function logFlexHeroUrls(messages: line.messagingApi.Message[], tag: string, baseUrl: string) {
  for (const m of messages as Array<Record<string, unknown>>) {
    if (m?.type !== 'flex') continue;
    const contents = m.contents as Record<string, unknown> | undefined;
    const bubbles =
      contents?.type === 'carousel'
        ? (contents.contents as Array<Record<string, unknown>>)
        : ([contents].filter(Boolean) as Array<Record<string, unknown>>);
    const urls = (bubbles || []).map((b) => {
      const hero = b?.hero as Record<string, unknown> | undefined;
      return (hero?.url as string | undefined) ?? null;
    });
    console.log(
      `[LINE ${tag}] altText=${String(m.altText || '')} baseUrl=${baseUrl} heroUrls=`,
      JSON.stringify(urls)
    );
  }
}

async function performCheckout(userId: string, note?: string): Promise<Order> {
  const cart = getCart(userId);
  if (!cart || cart.items.length === 0) {
    throw new Error('ตะกร้าของคุณยังว่างอยู่');
  }
  const shop = getShopById(cart.shopId);
  if (!shop) {
    throw new Error('ไม่พบร้านค้าในระบบ');
  }
  if (!shop.promptpayId || !isValidPromptPayId(shop.promptpayId)) {
    throw new Error('ร้านนี้ยังไม่ได้ตั้งค่า PromptPay กรุณาติดต่อร้านค้า');
  }

  const total = cart.items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const orderId = nanoid(8).toUpperCase();
  const qr = await generatePromptPayQR(orderId, shop.promptpayId, total);

  const order: Order = {
    orderId,
    shopId: shop.shopId,
    shopName: shop.name,
    customerUserId: userId,
    items: cart.items.map((i) => ({ ...i })),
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
  const notifyText = `มีออเดอร์ใหม่ #${order.orderId}\nร้าน: ${shop.name}\n${itemSummary}\nรวม: ${order.total} บาท`;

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
    } catch (err: unknown) {
      const e = err as { statusCode?: number; body?: unknown };
      console.error('LINE pushMessage failed:', e?.statusCode, e?.body || err);
    }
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

    if (action === 'switchRole') {
      const role = query.get('role') === 'merchant' ? 'merchant' : 'customer';
      setState(userId, { role: role as UserRole, step: null, data: {} });
      messages.push(
        makeBotMsg({
          kind: 'text',
          roleContext: role as UserRole,
          text:
            role === 'merchant'
              ? 'สลับเป็นโหมดแม่ค้าแล้ว\nเลือกเมนูด้านล่างเพื่อลงทะเบียนร้านค้า เพิ่มเมนูประจำวัน/พิเศษ หรือดูออเดอร์วันนี้ได้เลย'
              : 'สลับเป็นโหมดลูกค้าแล้ว\nกด "สั่งอาหาร" เพื่อเลือกร้านค้าและสั่งเมนูอร่อยได้เลย',
          quickReply:
            role === 'merchant'
              ? [
                  { label: 'ลงทะเบียนร้านค้า', actionType: 'message', text: 'ลงทะเบียนร้านค้า' },
                  { label: 'เพิ่มเมนูประจำวัน', actionType: 'message', text: 'เพิ่มเมนูประจำวัน' },
                  { label: 'ดูออเดอร์วันนี้', actionType: 'message', text: 'ดูออเดอร์วันนี้' },
                ]
              : [
                  { label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' },
                  { label: 'ตะกร้าของฉัน', actionType: 'message', text: 'ตะกร้าของฉัน' },
                  { label: 'ประวัติคำสั่งซื้อ', actionType: 'message', text: 'ประวัติคำสั่งซื้อ' },
                ],
        })
      );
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

    if (action === 'selectItem') {
      const itemId = query.get('itemId') || '';
      const item = getAllMenuItems().find((m) => m.itemId === itemId);
      if (!item) {
        messages.push(makeBotMsg({ kind: 'text', text: 'ไม่พบเมนูนี้ในระบบ' }));
        return { messages, didMutate };
      }
      setState(userId, {
        step: 'SELECT_QTY',
        data: { ...state.data, shopId: item.shopId, itemId: item.itemId },
      });
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `เลือก "${item.name}" (${item.price} บาท) ต้องการกี่ที่?`,
          quickReply: [1, 2, 3, 4, 5].map((q) => ({
            label: `${q} ที่`,
            actionType: 'postback',
            data: `action=setQty&itemId=${item.itemId}&qty=${q}`,
          })),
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

  // Handle Image upload in Merchant flow
  if (eventType === 'image' && params.imageUrl) {
    if (state.step === 'WAIT_ITEM_PHOTO') {
      const shopId = String(state.data.shopId || '');
      const name = String(state.data.name || 'เมนูใหม่');
      const price = Number(state.data.price || 0);
      const type = (state.data.type === 'special' ? 'special' : 'daily') as MenuType;
      const item = addMenuItem({ shopId, name, price, photoUrl: params.imageUrl, type });
      clearState(userId);
      didMutate = true;
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `เพิ่มเมนู "${item.name}" ราคา ${item.price} บาท พร้อมรูปเรียบร้อยแล้ว`,
          quickReply: [
            { label: 'เพิ่มเมนูอีก', actionType: 'message', text: 'เพิ่มเมนูประจำวัน' },
            { label: 'สั่งอาหาร (ลองดูเมนู)', actionType: 'message', text: 'สั่งอาหาร' },
          ],
        })
      );
      return { messages, didMutate };
    }
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: 'หากต้องการเพิ่มรูปเมนู กรุณากด "เพิ่มเมนูประจำวัน" หรือ "เพิ่มเมนูพิเศษ" จากเมนูแม่ค้าก่อนครับ',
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

  // Priority commands (available regardless of current step)
  if (text === 'สั่งอาหาร' || text === 'เลือกร้านค้า') {
    setState(userId, { role: 'customer', step: 'SELECT_SHOP', data: {} });
    const shops = getAllShops();
    if (shops.length === 0) {
      messages.push(makeBotMsg({ kind: 'text', text: 'ยังไม่มีร้านค้าในระบบ' }));
    } else {
      messages.push(
        makeBotMsg({
          kind: 'shop_carousel',
          text: 'เลือกร้านค้าที่ต้องการสั่งอาหารได้เลย',
          shops: shops.map((s) => ({
            shopId: s.shopId,
            name: s.name,
            description: s.description,
            promptpayId: s.promptpayId,
            coverUrl: s.coverUrl,
            menuCount: getMenuByShop(s.shopId).filter((m)