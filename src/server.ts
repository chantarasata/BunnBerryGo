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

  if (text === 'ยกเลิก') {
    clearState(userId);
    messages.push(makeBotMsg({ kind: 'text', text: 'ยกเลิกขั้นตอนปัจจุบันแล้ว เลือกคำสั่งจากเมนูด้านล่างได้เลย' }));
    return { messages, didMutate };
  }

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
            menuCount: getMenuByShop(s.shopId).filter((m) => m.available).length,
          })),
        })
      );
    }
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
      const order = await performCheckout(userId);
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

  if (text === 'ลงทะเบียนร้านค้า') {
    setState(userId, { role: 'merchant', step: 'WAIT_SHOP_NAME', data: {} });
    messages.push(makeBotMsg({ kind: 'text', text: 'พิมพ์ชื่อร้านค้าของคุณ (เช่น ครัวป้าณีอาหารตามสั่ง)' }));
    return { messages, didMutate };
  }

  if (text === 'เพิ่มเมนูประจำวัน' || text === 'เพิ่มเมนูพิเศษ') {
    const shops = getShopsByOwner(userId);
    if (shops.length === 0) {
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: 'กรุณาลงทะเบียนร้านค้าก่อนเพิ่มเมนูครับ',
          quickReply: [{ label: 'ลงทะเบียนร้านค้า', actionType: 'message', text: 'ลงทะเบียนร้านค้า' }],
        })
      );
      return { messages, didMutate };
    }
    const type: MenuType = text === 'เพิ่มเมนูประจำวัน' ? 'daily' : 'special';
    setState(userId, { role: 'merchant', step: 'WAIT_ITEM_NAME', data: { shopId: shops[0].shopId, type } });
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: `เพิ่ม${type === 'daily' ? 'เมนูประจำวัน' : 'เมนูพิเศษ'}ให้ร้าน "${shops[0].name}"\nพิมพ์ชื่อเมนู เช่น ข้าวกะเพราหมูกรอบ`,
      })
    );
    return { messages, didMutate };
  }

  if (text === 'ดูออเดอร์วันนี้') {
    const shops = getShopsByOwner(userId);
    if (shops.length === 0) {
      messages.push(makeBotMsg({ kind: 'text', text: 'คุณยังไม่มีร้านค้า กด "ลงทะเบียนร้านค้า" เพื่อเริ่มต้นได้เลย' }));
      return { messages, didMutate };
    }
    const allShopOrders = shops.flatMap((s) => getTodayOrdersByShop(s.shopId));
    if (allShopOrders.length === 0) {
      messages.push(makeBotMsg({ kind: 'text', text: 'วันนี้ยังไม่มีออเดอร์เข้ามาครับ' }));
      return { messages, didMutate };
    }
    const summary = allShopOrders
      .map(
        (o) =>
          `#${o.orderId} (${o.shopName}) รวม ${o.total} บาท\n` +
          o.items.map((i) => `  - ${i.name} x${i.qty}`).join('\n')
      )
      .join('\n\n');
    const grandTotal = allShopOrders.reduce((s, o) => s + o.total, 0);
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: `ออเดอร์วันนี้ (${allShopOrders.length} รายการ)\n\n${summary}\n\nยอดรวมทั้งหมด: ${grandTotal} บาท`,
      })
    );
    return { messages, didMutate };
  }

  if (state.step === 'WAIT_SHOP_NAME' && text) {
    setState(userId, { role: 'merchant', step: 'WAIT_SHOP_PROMPTPAY', data: { shopName: text } });
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: 'พิมพ์เบอร์โทรศัพท์ (10 หลัก) หรือเลขบัตรประชาชน 13 หลักที่ผูกกับ PromptPay ของร้าน (ใช้รับเงินจากลูกค้า)',
      })
    );
    return { messages, didMutate };
  }

  if (state.step === 'WAIT_SHOP_PROMPTPAY' && text) {
    const cleanId = sanitizePromptPayId(text);
    if (!isValidPromptPayId(cleanId)) {
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: 'รูปแบบ PromptPay ไม่ถูกต้อง กรุณาพิมพ์เบอร์มือถือ 10 หลัก (ขึ้นต้นด้วย 0) หรือเลขบัตรประชาชน 13 หลัก',
        })
      );
      return { messages, didMutate };
    }
    const shop = createShop(userId, String(state.data.shopName || 'ร้านค้าใหม่'), cleanId);
    setState(userId, { role: 'merchant', step: null, data: {} });
    didMutate = true;
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: `ลงทะเบียนร้าน "${shop.name}" สำเร็จ\nผูก PromptPay: ${cleanId}\n\nกดปุ่ม เพิ่มเมนูประจำวัน หรือ เพิ่มเมนูพิเศษ จากเมนูด้านล่างได้เลย`,
        quickReply: [
          { label: 'เพิ่มเมนูประจำวัน', actionType: 'message', text: 'เพิ่มเมนูประจำวัน' },
          { label: 'เพิ่มเมนูพิเศษ', actionType: 'message', text: 'เพิ่มเมนูพิเศษ' },
        ],
      })
    );
    return { messages, didMutate };
  }

  if (state.step === 'WAIT_ITEM_NAME' && text) {
    setState(userId, { step: 'WAIT_ITEM_PRICE', data: { ...state.data, name: text } });
    messages.push(makeBotMsg({ kind: 'text', text: 'พิมพ์ราคา (ตัวเลข) เช่น 55' }));
    return { messages, didMutate };
  }

  if (state.step === 'WAIT_ITEM_PRICE' && text) {
    const price = parseFloat(text);
    if (isNaN(price) || price <= 0) {
      messages.push(makeBotMsg({ kind: 'text', text: 'กรุณาพิมพ์ราคาเป็นตัวเลขมากกว่า 0 เช่น 55' }));
      return { messages, didMutate };
    }
    setState(userId, { step: 'WAIT_ITEM_PHOTO', data: { ...state.data, price } });
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: 'ส่งรูปเมนู (กดปุ่มแนบรูปด้านซ้ายช่องแชท) หรือพิมพ์ "ข้าม" หากไม่มีรูป',
        quickReply: [{ label: 'ข้าม', actionType: 'message', text: 'ข้าม' }],
      })
    );
    return { messages, didMutate };
  }

  if (state.step === 'WAIT_ITEM_PHOTO' && text === 'ข้าม') {
    const shopId = String(state.data.shopId || '');
    const name = String(state.data.name || 'เมนูใหม่');
    const price = Number(state.data.price || 0);
    const type = (state.data.type === 'special' ? 'special' : 'daily') as MenuType;
    const item = addMenuItem({ shopId, name, price, photoUrl: null, type });
    clearState(userId);
    didMutate = true;
    messages.push(
      makeBotMsg({
        kind: 'text',
        text: `เพิ่มเมนู "${item.name}" ราคา ${item.price} บาท เรียบร้อยแล้ว`,
        quickReply: [
          { label: 'เพิ่มเมนูประจำวัน', actionType: 'message', text: 'เพิ่มเมนูประจำวัน' },
          { label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' },
        ],
      })
    );
    return { messages, didMutate };
  }

  // ดักรับตัวเลขจำนวนสินค้าในขั้น SELECT_QTY
  if (state.step === 'SELECT_QTY' && text) {
    const qty = parseInt(text.replace(/[^\d]/g, ''), 10);
    const itemId = String(state.data?.itemId || '');
    const item = getAllMenuItems().find((m) => m.itemId === itemId);

    if (!item) {
      clearState(userId);
      messages.push(makeBotMsg({ kind: 'text', text: 'ไม่พบเมนูที่เลือก กรุณาเลือกใหม่อีกครั้งครับ' }));
      return { messages, didMutate };
    }

    if (!qty || qty <= 0) {
      messages.push(
        makeBotMsg({
          kind: 'text',
          text: `กรุณาพิมพ์จำนวนเป็นตัวเลข เช่น 1, 2, 3 หรือกดปุ่มเลือกจำนวนสำหรับ "${item.name}" ครับ`,
        })
      );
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

  // Fallback helper message
  messages.push(
    makeBotMsg({
      kind: 'text',
      text: 'เลือกคำสั่งจาก Rich Menu ด้านล่างได้เลย เช่น "สั่งอาหาร", "ตะกร้าของฉัน", "ลงทะเบียนร้านค้า" หรือ "ดูออเดอร์วันนี้"',
      quickReply: [
        { label: 'สั่งอาหาร', actionType: 'message', text: 'สั่งอาหาร' },
        { label: 'ตะกร้าของฉัน', actionType: 'message', text: 'ตะกร้าของฉัน' },
        { label: 'ดูออเดอร์วันนี้', actionType: 'message', text: 'ดูออเดอร์วันนี้' },
      ],
    })
  );
  return { messages, didMutate };
}

async function ensureSeedQr() {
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
      const userId = event.source?.userId || DEFAULT_USER_ID;
      if (!lineClient || !('replyToken' in event) || !event.replyToken) continue;

      if (event.type === 'message' && event.message.type === 'text') {
        const result = await handleSimulatorEvent({
          userId,
          eventType: 'text',
          text: event.message.text,
        });
        const replyMsgs = toLineMessages(result.messages, userId, baseUrl);
        if (replyMsgs.length > 0) {
          logFlexHeroUrls(replyMsgs, 'reply-text', baseUrl);
          try {
            await lineClient.replyMessage({
              replyToken: event.replyToken,
              messages: replyMsgs.slice(0, 5),
            });
          } catch (err: unknown) {
            const e = err as { statusCode?: number; body?: unknown };
            console.error('LINE replyMessage (text) failed:', e?.statusCode, e?.body || err);
          }
        }
      } else if (event.type === 'message' && event.message.type === 'sticker') {
        try {
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: [{ type: 'text', text: 'รับสติกเกอร์แล้วครับ พิมพ์ "สั่งอาหาร" เพื่อดูเมนูได้เลย' }],
          });
        } catch (err: unknown) {
          const e = err as { statusCode?: number; body?: unknown };
          console.error('LINE replyMessage (sticker) failed:', e?.statusCode, e?.body || err);
        }
      } else if (event.type === 'postback') {
        const result = await handleSimulatorEvent({
          userId,
          eventType: 'postback',
          postbackData: event.postback.data,
        });
        const replyMsgs = toLineMessages(result.messages, userId, baseUrl);
        const finalMsgs: line.messagingApi.Message[] =
          replyMsgs.length > 0
            ? replyMsgs.slice(0, 5)
            : [{ type: 'text', text: 'ดำเนินการเรียบร้อย' }];
        logFlexHeroUrls(finalMsgs, 'reply-postback', baseUrl);
        try {
          await lineClient.replyMessage({
            replyToken: event.replyToken,
            messages: finalMsgs,
          });
        } catch (err: unknown) {
          const e = err as { statusCode?: number; body?: unknown };
          console.error('LINE replyMessage (postback) failed:', e?.statusCode, e?.body || err);
        }
      }
    }

    res.status(200).json({ ok: true });
  });

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/qr/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.png$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid QR filename' });
      return;
    }
    const filePath = path.join(QR_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'QR code not found' });
      return;
    }
    res.sendFile(filePath);
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filePath = path.join(UPLOADS_DIR, safeName);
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

  app.get('/api/bootstrap', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    res.json({
      userId,
      shops: getAllShops(),
      menuItems: getAllMenuItems(),
      cart: getCart(userId),
      orders: getAllOrders(),
      notifications: getNotifications(userId),
      userState: getState(userId),
      lineStatus: getLineStatus(),
    });
  });

  app.get('/api/shops', (_req, res) => {
    res.json(getAllShops());
  });

  app.post('/api/shops', (req, res) => {
    const { ownerUserId = DEFAULT_USER_ID, name, promptpayId, description, coverUrl } = req.body as {
      ownerUserId?: string;
      name?: string;
      promptpayId?: string;
      description?: string;
      coverUrl?: string | null;
    };
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'กรุณาระบุชื่อร้านค้า' });
      return;
    }
    const cleanPP = sanitizePromptPayId(promptpayId || '');
    if (!isValidPromptPayId(cleanPP)) {
      res.status(400).json({ error: 'กรุณาระบุเบอร์ PromptPay 10 หลัก หรือเลขบัตรประชาชน 13 หลัก' });
      return;
    }
    const shop = createShop(ownerUserId, name, cleanPP, description, coverUrl);
    res.status(201).json(shop);
  });

  app.put('/api/shops/:shopId', (req, res) => {
    const { name, description, promptpayId, coverUrl } = req.body as {
      name?: string;
      description?: string;
      promptpayId?: string;
      coverUrl?: string | null;
    };
    let cleanPP: string | undefined;
    if (promptpayId !== undefined) {
      cleanPP = sanitizePromptPayId(promptpayId);
      if (!isValidPromptPayId(cleanPP)) {
        res.status(400).json({ error: 'รูปแบบ PromptPay ไม่ถูกต้อง' });
        return;
      }
    }
    const updated = updateShop(req.params.shopId, { name, description, promptpayId: cleanPP, coverUrl });
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/shops/:shopId', (req, res) => {
    const ok = deleteShop(req.params.shopId);
    if (!ok) {
      res.status(404).json({ error: 'ไม่พบร้านค้า' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/menu', (req, res) => {
    const shopId = req.query.shopId ? String(req.query.shopId) : undefined;
    const type = req.query.type === 'daily' || req.query.type === 'special' ? req.query.type : undefined;
    res.json(shopId ? getMenuByShop(shopId, type) : getAllMenuItems());
  });

  app.post('/api/menu', (req, res) => {
    const { shopId, name, price, photoUrl, type, description } = req.body as {
      shopId?: string;
      name?: string;
      price?: number;
      photoUrl?: string | null;
      type?: MenuType;
      description?: string;
    };
    if (!shopId || !getShopById(shopId)) {
      res.status(400).json({ error: 'กรุณาเลือกร้านค้าที่ถูกต้อง' });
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
      description,
    });
    res.status(201).json(item);
  });

  app.put('/api/menu/:itemId', (req, res) => {
    const updated = updateMenuItem(req.params.itemId, req.body);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/menu/:itemId', (req, res) => {
    const ok = deleteMenuItem(req.params.itemId);
    if (!ok) {
      res.status(404).json({ error: 'ไม่พบเมนู' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/cart', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    res.json(getCart(userId));
  });

  app.post('/api/cart/items', (req, res) => {
    const { userId = DEFAULT_USER_ID, itemId, qty = 1 } = req.body as {
      userId?: string;
      itemId?: string;
      qty?: number;
    };
    const item = getAllMenuItems().find((m) => m.itemId === itemId);
    if (!item) {
      res.status(404).json({ error: 'ไม่พบเมนูที่เลือก' });
      return;
    }
    const cart = addToCart(userId, item.shopId, item, Number(qty));
    res.json(cart);
  });

  app.patch('/api/cart/items/:itemId', (req, res) => {
    const { userId = DEFAULT_USER_ID, qty } = req.body as { userId?: string; qty?: number };
    const cart = updateCartQty(userId, req.params.itemId, Number(qty));
    res.json(cart);
  });

  app.delete('/api/cart/items/:itemId', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    const cart = updateCartQty(userId, req.params.itemId, 0);
    res.json(cart);
  });

  app.delete('/api/cart', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    clearCart(userId);
    res.json({ ok: true });
  });

  app.post('/api/checkout', async (req, res) => {
    try {
      const { userId = DEFAULT_USER_ID, note } = req.body as { userId?: string; note?: string };
      const order = await performCheckout(userId, note);
      res.status(201).json(order);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ไม่สามารถชำระเงินได้' });
    }
  });

  app.get('/api/orders', (req, res) => {
    const shopId = req.query.shopId ? String(req.query.shopId) : undefined;
    if (shopId) {
      res.json(getAllOrders().filter((o) => o.shopId === shopId));
      return;
    }
    res.json(getAllOrders());
  });

  app.patch('/api/orders/:orderId/status', (req, res) => {
    const allowed: OrderStatus[] = ['pending_payment', 'paid', 'preparing', 'completed'];
    const { status } = req.body as { status?: OrderStatus };
    if (!status || !allowed.includes(status)) {
      res.status(400).json({ error: 'สถานะคำสั่งซื้อไม่ถูกต้อง' });
      return;
    }
    const updated = updateOrderStatus(req.params.orderId, status);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบคำสั่งซื้อ' });
      return;
    }
    res.json(updated);
  });

  app.get('/api/notifications', (req, res) => {
    const userId = String(req.query.userId || DEFAULT_USER_ID);
    res.json(getNotifications(userId));
  });

  app.post('/api/notifications/read-all', (req, res) => {
    const userId = String(req.body?.userId || DEFAULT_USER_ID);
    markAllNotificationsRead(userId);
    res.json({ ok: true });
  });

  app.get('/api/line/rich-menu-specs', (_req, res) => {
    res.json(RICH_MENU_SPECS);
  });

  app.post('/api/line/rich-menu/setup', async (_req, res) => {
    const lineClient = getLineClient();
    if (!lineClient) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า LINE Messaging API credentials' });
      return;
    }
    try {
      const roleMenuId = (
        await lineClient.createRichMenu(
          RICH_MENU_SPECS.roleSelectMenu as unknown as line.messagingApi.RichMenuRequest
        )
      ).richMenuId;
      const merchantMenuId = (
        await lineClient.createRichMenu(
          RICH_MENU_SPECS.merchantMenu as unknown as line.messagingApi.RichMenuRequest
        )
      ).richMenuId;
      const customerMenuId = (
        await lineClient.createRichMenu(
          RICH_MENU_SPECS.customerMenu as unknown as line.messagingApi.RichMenuRequest
        )
      ).richMenuId;
      await lineClient.setDefaultRichMenu(roleMenuId);
      res.json({ ok: true, roleMenuId, merchantMenuId, customerMenuId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'สร้าง Rich Menu ไม่สำเร็จ' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
```[cite: 1]

---

### 2. `server/flexMessages.ts` (ฉบับที่เข้าคู่กับ `server.ts` + Rich Menu เปิดหน้าเว็บ)

```ts
import type * as line from '@line/bot-sdk';
import type { Cart, MenuItem, Order, Shop } from '../src/types.ts';

const WEB_BASE_URL = (
  process.env.BASE_URL ||
  process.env.APP_URL ||
  'https://bunnberrygo.onrender.com'
).replace(/\/+$/, '');

function resolveUrl(baseUrl: string, rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const cleanBase = (baseUrl || WEB_BASE_URL).replace(/\/+$/, '');
  const cleanPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  return `${cleanBase}${cleanPath}`;
}

export const RICH_MENU_SPECS = {
  roleSelectMenu: {
    size: { width: 2500, height: 843 },
    selected: true,
    name: 'Role Select Menu (Web)',
    chatBarText: 'เปิดเมนูสั่งอาหาร',
    areas: [
      {
        bounds: { x: 0, y: 0, width: 1250, height: 843 },
        action: { type: 'uri', label: 'โหมดลูกค้า', uri: `${WEB_BASE_URL}/?role=customer` },
      },
      {
        bounds: { x: 1250, y: 0, width: 1250, height: 843 },
        action: { type: 'uri', label: 'โหมดแม่ค้า', uri: `${WEB_BASE_URL}/?role=merchant` },
      },
    ],
  },
  customerMenu: {
    size: { width: 2500, height: 843 },
    selected: true,
    name: 'Customer Menu (Web)',
    chatBarText: 'เปิดหน้าสั่งอาหาร',
    areas: [
      {
        bounds: { x: 0, y: 0, width: 833, height: 843 },
        action: { type: 'uri', label: 'สั่งอาหาร', uri: `${WEB_BASE_URL}/?role=customer&tab=shops` },
      },
      {
        bounds: { x: 833, y: 0, width: 834, height: 843 },
        action: { type: 'uri', label: 'ตะกร้า', uri: `${WEB_BASE_URL}/?role=customer&tab=cart` },
      },
      {
        bounds: { x: 1667, y: 0, width: 833, height: 843 },
        action: { type: 'uri', label: 'ประวัติ', uri: `${WEB_BASE_URL}/?role=customer&tab=orders` },
      },
    ],
  },
  merchantMenu: {
    size: { width: 2500, height: 843 },
    selected: true,
    name: 'Merchant Menu (Web)',
    chatBarText: 'เปิดหน้าร้านค้า',
    areas: [
      {
        bounds: { x: 0, y: 0, width: 833, height: 843 },
        action: { type: 'uri', label: 'ลงทะเบียนร้าน', uri: `${WEB_BASE_URL}/?role=merchant&tab=register` },
      },
      {
        bounds: { x: 833, y: 0, width: 834, height: 843 },
        action: { type: 'uri', label: 'จัดการเมนู', uri: `${WEB_BASE_URL}/?role=merchant&tab=menu` },
      },
      {
        bounds: { x: 1667, y: 0, width: 833, height: 843 },
        action: { type: 'uri', label: 'ออเดอร์วันนี้', uri: `${WEB_BASE_URL}/?role=merchant&tab=orders` },
      },
    ],
  },
};

export function shopListFlex(shops: Shop[], baseUrl: string): line.messagingApi.FlexMessage {
  const bubbles: line.messagingApi.FlexBubble[] = shops.slice(0, 10).map((shop) => {
    const heroUrl = resolveUrl(baseUrl, shop.coverUrl);
    return {
      type: 'bubble',
      ...(heroUrl
        ? {
            hero: {
              type: 'image',
              url: heroUrl,
              size: 'full',
              aspectRatio: '16:9',
              aspectMode: 'cover',
            },
          }
        : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          { type: 'text', text: shop.name, weight: 'bold', size: 'lg', wrap: true },
          ...(shop.description
            ? [{ type: 'text' as const, text: shop.description, size: 'sm', color: '#666666', wrap: true, margin: 'sm' as const }]
            : []),
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            action: {
              type: 'postback',
              label: 'เลือกร้านนี้',
              data: `action=selectShop&shopId=${shop.shopId}`,
            },
          },
          {
            type: 'button',
            style: 'link',
            action: {
              type: 'uri',
              label: 'เปิดในหน้าเว็บ',
              uri: `${WEB_BASE_URL}/?role=customer&tab=shops&shopId=${shop.shopId}`,
            },
          },
        ],
      },
    };
  });

  return {
    type: 'flex',
    altText: 'เลือกร้านค้า',
    contents: { type: 'carousel', contents: bubbles },
  };
}

export function menuListFlex(items: MenuItem[], baseUrl: string): line.messagingApi.FlexMessage {
  const bubbles: line.messagingApi.FlexBubble[] = items.slice(0, 10).map((item) => {
    const heroUrl = resolveUrl(baseUrl, item.photoUrl);
    return {
      type: 'bubble',
      ...(heroUrl
        ? {
            hero: {
              type: 'image',
              url: heroUrl,
              size: 'full',
              aspectRatio: '4:3',
              aspectMode: 'cover',
            },
          }
        : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        contents: [
          { type: 'text', text: item.name, weight: 'bold', size: 'lg', wrap: true },
          { type: 'text', text: `${item.price} บาท`, size: 'md', color: '#1DB446', margin: 'sm' },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'button',
            style: 'primary',
            action: {
              type: 'postback',
              label: 'สั่งเมนูนี้',
              data: `action=selectItem&itemId=${item.itemId}`,
            },
          },
        ],
      },
    };
  });

  return {
    type: 'flex',
    altText: 'รายการเมนู',
    contents: { type: 'carousel', contents: bubbles },
  };
}

export function cartFlex(cart: Cart, shopName: string): line.messagingApi.FlexMessage {
  const total = cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
  return {
    type: 'flex',
    altText: `ตะกร้าของฉัน (${shopName})`,
    contents: {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: `ตะกร้า: ${shopName}`, weight: 'bold', size: 'lg' },
          ...cart.items.map((i) => ({
            type: 'text' as const,
            text: `${i.name} x${i.qty} = ${i.price * i.qty} บาท`,
            size: 'sm',
          })),
          { type: 'separator', margin: 'md' },
          { type: 'text', text: `รวมทั้งหมด: ${total} บาท`, weight: 'bold', size: 'md', margin: 'md' },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            action: { type: 'message', label: 'ชำระเงิน', text: 'ชำระเงิน' },
          },
          {
            type: 'button',
            style: 'link',
            action: { type: 'uri', label: 'เปิดหน้าตะกร้าบนเว็บ', uri: `${WEB_BASE_URL}/?role=customer&tab=cart` },
          },
        ],
      },
    },
  };
}

export function orderSummaryFlex(
  order: {
    orderId: string;
    shopName: string;
    items: Array<{ name: string; qty: number; price: number }>;
    total: number;
    qrUrl?: string | null;
  },
  baseUrl: string
): line.messagingApi.FlexMessage {
  const qrImageUrl = resolveUrl(baseUrl, order.qrUrl);
  return {
    type: 'flex',
    altText: `สรุปคำสั่งซื้อ #${order.orderId}`,
    contents: {
      type: 'bubble',
      ...(qrImageUrl
        ? {
            hero: {
              type: 'image',
              url: qrImageUrl,
              size: 'full',
              aspectRatio: '1:1',
              aspectMode: 'fit',
            },
          }
        : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: `ออเดอร์ #${order.orderId}`, weight: 'bold', size: 'lg' },
          { type: 'text', text: `ร้าน: ${order.shopName}`, size: 'sm', color: '#666666' },
          ...order.items.map((i) => ({
            type: 'text' as const,
            text: `- ${i.name} x${i.qty} = ${i.price * i.qty} บาท`,
            size: 'sm',
          })),
          { type: 'text', text: `ยอดชำระ: ${order.total} บาท`, weight: 'bold', size: 'md', margin: 'md' },
        ],
      },
    },
  };
}

export function orderHistoryFlex(orders: Order[]): line.messagingApi.FlexMessage {
  return {
    type: 'flex',
    altText: 'ประวัติคำสั่งซื้อ',
    contents: {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: 'ประวัติคำสั่งซื้อล่าสุด', weight: 'bold', size: 'lg' },
          ...orders.slice(0, 10).map((o) => ({
            type: 'text' as const,
            text: `#${o.orderId} · ${o.shopName} · ${o.total} บาท (${o.status})`,
            size: 'sm',
            wrap: true,
          })),
        ],
      },
    },
  };
}