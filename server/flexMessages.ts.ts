import type { Cart, MenuItem, Order, Shop } from '../src/types.ts';

function resolveLineImageUrl(rawUrl?: string | null, baseUrl = ''): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const cleanBase = baseUrl.replace(/\/+$/, '');

  // External Storage (Cloudinary / Supabase / S3 / etc.) — LINE requires https://
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // Temporary server uploads on Render — resolve against BASE_URL
  if (trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/api/qr/')) {
    if (!cleanBase || !/^https:\/\//i.test(cleanBase)) return undefined;
    return `${cleanBase}${trimmed}`;
  }

  if (trimmed.startsWith('api/uploads/') || trimmed.startsWith('api/qr/')) {
    if (!cleanBase || !/^https:\/\//i.test(cleanBase)) return undefined;
    return `${cleanBase}/${trimmed}`;
  }

  // Reject /src/assets/..., relative paths, http://, or invalid URLs to prevent blank hero boxes
  return undefined;
}

export function shopListFlex(shops: Shop[], baseUrl = '') {
  return {
    type: 'flex' as const,
    altText: 'เลือกร้านค้า',
    contents: {
      type: 'carousel' as const,
      contents: shops.map((shop) => {
        const heroUrl = resolveLineImageUrl(shop.coverUrl, baseUrl);
        return {
          type: 'bubble' as const,
          ...(heroUrl
            ? {
                hero: {
                  type: 'image' as const,
                  url: heroUrl,
                  size: 'full' as const,
                  aspectRatio: '20:13' as const,
                  aspectMode: 'cover' as const,
                },
              }
            : {}),
          body: {
            type: 'box' as const,
            layout: 'vertical' as const,
            contents: [
              { type: 'text' as const, text: shop.name, weight: 'bold' as const, size: 'lg' as const },
              {
                type: 'text' as const,
                text: shop.description || `PromptPay: ${shop.promptpayId}`,
                size: 'xs' as const,
                color: '#666666',
                wrap: true,
              },
            ],
          },
          footer: {
            type: 'box' as const,
            layout: 'vertical' as const,
            contents: [
              {
                type: 'button' as const,
                style: 'primary' as const,
                color: '#068448',
                action: {
                  type: 'postback' as const,
                  label: 'เลือกร้านนี้',
                  data: `action=selectShop&shopId=${shop.shopId}`,
                },
              },
            ],
          },
        };
      }),
    },
  };
}

export function menuListFlex(items: MenuItem[], baseUrl = '') {
  return {
    type: 'flex' as const,
    altText: 'รายการเมนู',
    contents: {
      type: 'carousel' as const,
      contents: items.map((item) => {
        const heroUrl = resolveLineImageUrl(item.photoUrl, baseUrl);
        return {
          type: 'bubble' as const,
          ...(heroUrl
            ? {
                hero: {
                  type: 'image' as const,
                  url: heroUrl,
                  size: 'full' as const,
                  aspectRatio: '20:13' as const,
                  aspectMode: 'cover' as const,
                },
              }
            : {}),
          body: {
            type: 'box' as const,
            layout: 'vertical' as const,
            contents: [
              { type: 'text' as const, text: item.name, weight: 'bold' as const, size: 'md' as const },
              {
                type: 'text' as const,
                text: `${item.price} บาท · ${item.type === 'special' ? 'เมนูพิเศษ' : 'เมนูประจำวัน'}`,
                color: '#666666',
                size: 'sm' as const,
              },
            ],
          },
          footer: {
            type: 'box' as const,
            layout: 'vertical' as const,
            contents: [
              {
                type: 'button' as const,
                style: 'primary' as const,
                color: '#068448',
                action: {
                  type: 'postback' as const,
                  label: 'สั่งเมนูนี้',
                  data: `action=selectItem&itemId=${item.itemId}`,
                },
              },
            ],
          },
        };
      }),
    },
  };
}

export function cartFlex(cart: Cart, shopName: string) {
  const total = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
  return {
    type: 'flex' as const,
    altText: 'ตะกร้าของฉัน',
    contents: {
      type: 'bubble' as const,
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        contents: [
          { type: 'text' as const, text: `ตะกร้า - ${shopName}`, weight: 'bold' as const, size: 'lg' as const },
          { type: 'separator' as const, margin: 'md' as const },
          ...cart.items.map((i) => ({
            type: 'text' as const,
            text: `${i.name} x${i.qty} = ${i.price * i.qty} บาท`,
            size: 'sm' as const,
          })),
          { type: 'separator' as const, margin: 'md' as const },
          { type: 'text' as const, text: `รวม: ${total} บาท`, weight: 'bold' as const },
        ],
      },
      footer: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [
          {
            type: 'button' as const,
            style: 'primary' as const,
            color: '#068448',
            action: { type: 'message' as const, label: 'ยืนยันชำระเงิน', text: 'ชำระเงิน' },
          },
          {
            type: 'button' as const,
            style: 'secondary' as const,
            action: { type: 'message' as const, label: 'เลือกเมนูเพิ่ม', text: 'สั่งอาหาร' },
          },
        ],
      },
    },
  };
}

export function orderSummaryFlex(
  order: Pick<Order, 'orderId' | 'shopName' | 'items' | 'total' | 'qrUrl'>,
  baseUrl = ''
) {
  const heroUrl = resolveLineImageUrl(order.qrUrl, baseUrl);
  const itemLines = order.items.map((i) => ({
    type: 'text' as const,
    text: `${i.name} x${i.qty} = ${i.price * i.qty} บาท`,
    size: 'sm' as const,
  }));
  return {
    type: 'flex' as const,
    altText: 'สรุปคำสั่งซื้อและ QR ชำระเงิน',
    contents: {
      type: 'bubble' as const,
      ...(heroUrl
        ? {
            hero: {
              type: 'image' as const,
              url: heroUrl,
              size: 'full' as const,
              aspectRatio: '1:1' as const,
              aspectMode: 'cover' as const,
            },
          }
        : {}),
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        contents: [
          { type: 'text' as const, text: `สรุปออเดอร์ #${order.orderId}`, weight: 'bold' as const, size: 'lg' as const },
          { type: 'text' as const, text: `ร้าน: ${order.shopName}`, size: 'sm' as const, color: '#888888' },
          { type: 'separator' as const, margin: 'md' as const },
          ...itemLines,
          { type: 'separator' as const, margin: 'md' as const },
          { type: 'text' as const, text: `รวมทั้งหมด: ${order.total} บาท`, weight: 'bold' as const },
          {
            type: 'text' as const,
            text: 'สแกน QR ด้านบนเพื่อชำระผ่านแอปธนาคาร',
            size: 'xs' as const,
            color: '#888888',
            wrap: true,
          },
        ],
      },
    },
  };
}

export function orderHistoryFlex(orders: Order[]) {
  if (orders.length === 0) {
    return { type: 'text' as const, text: 'ยังไม่มีประวัติการสั่งซื้อ' };
  }
  return {
    type: 'flex' as const,
    altText: 'ประวัติคำสั่งซื้อ',
    contents: {
      type: 'carousel' as const,
      contents: orders.map((o) => ({
        type: 'bubble' as const,
        body: {
          type: 'box' as const,
          layout: 'vertical' as const,
          contents: [
            { type: 'text' as const, text: `ออเดอร์ #${o.orderId}`, weight: 'bold' as const },
            {
              type: 'text' as const,
              text: new Date(o.createdAt).toLocaleString('th-TH'),
              size: 'xs' as const,
              color: '#888888',
            },
            { type: 'separator' as const, margin: 'sm' as const },
            ...o.items.map((i) => ({
              type: 'text' as const,
              text: `${i.name} x${i.qty}`,
              size: 'sm' as const,
            })),
            { type: 'text' as const, text: `รวม: ${o.total} บาท`, weight: 'bold' as const, margin: 'sm' as const },
          ],
        },
      })),
    },
  };
}

export const RICH_MENU_SPECS = {
  roleSelectMenu: {
    size: { width: 2500, height: 843 },
    selected: true,
    name: 'role-select',
    chatBarText: 'เลือกบทบาท',
    areas: [
      {
        bounds: { x: 0, y: 0, width: 1250, height: 843 },
        action: { type: 'postback', data: 'action=switchRole&role=merchant', displayText: 'ฉันเป็นแม่ค้า' },
      },
      {
        bounds: { x: 1250, y: 0, width: 1250, height: 843 },
        action: { type: 'postback', data: 'action=switchRole&role=customer', displayText: 'ฉันเป็นลูกค้า' },
      },
    ],
  },
  merchantMenu: {
    size: { width: 2500, height: 1686 },
    selected: false,
    name: 'merchant-menu',
    chatBarText: 'เมนูแม่ค้า',
    areas: [
      { bounds: { x: 0, y: 0, width: 833, height: 843 }, action: { type: 'message', text: 'ลงทะเบียนร้านค้า' } },
      { bounds: { x: 833, y: 0, width: 833, height: 843 }, action: { type: 'message', text: 'เพิ่มเมนูประจำวัน' } },
      { bounds: { x: 1666, y: 0, width: 834, height: 843 }, action: { type: 'message', text: 'เพิ่มเมนูพิเศษ' } },
      { bounds: { x: 0, y: 843, width: 833, height: 843 }, action: { type: 'message', text: 'ดูออเดอร์วันนี้' } },
      { bounds: { x: 833, y: 843, width: 833, height: 843 }, action: { type: 'message', text: 'สั่งอาหาร' } },
      {
        bounds: { x: 1666, y: 843, width: 834, height: 843 },
        action: { type: 'postback', data: 'action=switchRole&role=customer', displayText: 'สลับเป็นลูกค้า' },
      },
    ],
  },
  customerMenu: {
    size: { width: 2500, height: 1686 },
    selected: false,
    name: 'customer-menu',
    chatBarText: 'เมนูลูกค้า',
    areas: [
      { bounds: { x: 0, y: 0, width: 1250, height: 843 }, action: { type: 'message', text: 'สั่งอาหาร' } },
      { bounds: { x: 1250, y: 0, width: 1250, height: 843 }, action: { type: 'message', text: 'ตะกร้าของฉัน' } },
      { bounds: { x: 0, y: 843, width: 1250, height: 843 }, action: { type: 'message', text: 'ประวัติคำสั่งซื้อ' } },
      {
        bounds: { x: 1250, y: 843, width: 1250, height: 843 },
        action: { type: 'postback', data: 'action=switchRole&role=merchant', displayText: 'สลับเป็นแม่ค้า' },
      },
    ],
  },
};