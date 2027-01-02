import type { Cart, MenuItem, Order, Rider, Shop } from '../src/types.ts';

function absoluteImageUrl(baseUrl: string, url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  if (!baseUrl) return undefined;
  return `${baseUrl.replace(/\/$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function shopListFlex(shops: Shop[], baseUrl = '') {
  return {
    type: 'flex' as const,
    altText: 'เลือกร้านค้า',
    contents: {
      type: 'carousel' as const,
      contents: shops.map((shop) => {
        const heroUrl = absoluteImageUrl(baseUrl, shop.coverUrl);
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
        const heroUrl = absoluteImageUrl(baseUrl, item.photoUrl);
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
                  label: 'ใส่ตะกร้า',
                  data: `action=selectItem&itemId=${item.itemId}`,
                  displayText: `ใส่ตะกร้า ${item.name}`,
                },
              },
            ],
          },
        };
      }),
    },
  };
}

export function cartFlex(cart: Cart, shopName: string, baseUrl = '', userId = '') {
  const origin = (baseUrl || 'https://your-domain.com').replace(/\/+$/, '');
  const uidQuery = userId ? `&uid=${encodeURIComponent(userId)}` : '';
  const total = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
  const itemCount = cart.items.reduce((s, i) => s + i.qty, 0);
  return {
    type: 'flex' as const,
    altText: 'ตะกร้าของฉัน',
    contents: {
      type: 'bubble' as const,
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'md' as const,
        contents: [
          { type: 'text' as const, text: `ตะกร้า - ${shopName}`, weight: 'bold' as const, size: 'lg' as const },
          { type: 'text' as const, text: `รวม ${itemCount} ที่`, size: 'xs' as const, color: '#666666' },
          { type: 'separator' as const, margin: 'sm' as const },
          ...cart.items.map((i) => ({
            type: 'box' as const,
            layout: 'vertical' as const,
            spacing: 'xs' as const,
            margin: 'sm' as const,
            contents: [
              {
                type: 'box' as const,
                layout: 'horizontal' as const,
                contents: [
                  {
                    type: 'text' as const,
                    text: i.name,
                    size: 'sm' as const,
                    weight: 'bold' as const,
                    flex: 3,
                    wrap: true,
                  },
                  {
                    type: 'text' as const,
                    text: `${i.price * i.qty} บ.`,
                    size: 'sm' as const,
                    align: 'end' as const,
                    flex: 1,
                  },
                ],
              },
              {
                type: 'box' as const,
                layout: 'horizontal' as const,
                spacing: 'sm' as const,
                alignItems: 'center' as const,
                contents: [
                  {
                    type: 'button' as const,
                    style: 'secondary' as const,
                    height: 'sm' as const,
                    flex: 1,
                    color: '#F1F2EE',
                    action: {
                      type: 'postback' as const,
                      label: '-',
                      data: `action=decCartItem&itemId=${i.itemId}`,
                      displayText: `ลด ${i.name}`,
                    },
                  },
                  {
                    type: 'text' as const,
                    text: `${i.qty} ที่`,
                    size: 'sm' as const,
                    align: 'center' as const,
                    weight: 'bold' as const,
                    flex: 1,
                  },
                  {
                    type: 'button' as const,
                    style: 'secondary' as const,
                    height: 'sm' as const,
                    flex: 1,
                    color: '#EAF5EF',
                    action: {
                      type: 'postback' as const,
                      label: '+',
                      data: `action=incCartItem&itemId=${i.itemId}`,
                      displayText: `เพิ่ม ${i.name}`,
                    },
                  },
                  {
                    type: 'button' as const,
                    style: 'secondary' as const,
                    height: 'sm' as const,
                    flex: 1,
                    color: '#FEE2E2',
                    action: {
                      type: 'postback' as const,
                      label: 'ลบ',
                      data: `action=removeCartItem&itemId=${i.itemId}`,
                      displayText: `ลบ ${i.name}`,
                    },
                  },
                ],
              },
            ],
          })),
          { type: 'separator' as const, margin: 'md' as const },
          {
            type: 'box' as const,
            layout: 'horizontal' as const,
            contents: [
              { type: 'text' as const, text: 'รวมทั้งหมด', weight: 'bold' as const, size: 'md' as const },
              {
                type: 'text' as const,
                text: `${total} บาท`,
                weight: 'bold' as const,
                size: 'md' as const,
                align: 'end' as const,
                color: '#068448',
              },
            ],
          },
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
            action: { type: 'uri' as const, label: 'เลือกเมนูเพิ่มบนเว็บ', uri: `${origin}/?tab=storefront${uidQuery}` },
          },
          {
            type: 'button' as const,
            style: 'link' as const,
            height: 'sm' as const,
            action: {
              type: 'postback' as const,
              label: 'ล้างตะกร้า',
              data: 'action=clearCart',
              displayText: 'ล้างตะกร้า',
            },
          },
        ],
      },
    },
  };
}

function statusDisplayMeta(status?: Order['status']): { label: string; color: string } {
  switch (status) {
    case 'paid':
      return { label: 'ชำระเงินแล้ว', color: '#068448' };
    case 'preparing':
      return { label: 'กำลังจัดเตรียมอาหาร', color: '#B45309' };
    case 'delivering':
      return { label: 'กำลังจัดส่ง', color: '#0369A1' };
    case 'completed':
      return { label: 'เสร็จสิ้น / จัดส่งแล้ว', color: '#068448' };
    case 'pending_payment':
    default:
      return { label: 'รอชำระเงิน', color: '#C2410C' };
  }
}

export function orderSummaryFlex(
  order: Pick<Order, 'orderId' | 'shopName' | 'items' | 'total' | 'qrUrl'> &
    Partial<
      Pick<
        Order,
        | 'customerUserId'
        | 'status'
        | 'subtotal'
        | 'shippingFee'
        | 'deliveryType'
        | 'deliverySlot'
        | 'distanceKm'
        | 'delivery'
        | 'note'
      >
    >,
  baseUrl = ''
) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const heroUrl = absoluteImageUrl(cleanBase, order.qrUrl);
  const statusMeta = statusDisplayMeta(order.status);
  const itemLines = order.items.map((i) => ({
    type: 'text' as const,
    text: `${i.name} x${i.qty} = ${i.price * i.qty} บาท`,
    size: 'sm' as const,
    wrap: true,
  }));
  const shippingText =
    order.deliveryType === 'preorder'
      ? `ค่าส่งพรีออเดอร์${order.deliverySlot ? ` (${order.deliverySlot})` : ''}: ${order.shippingFee ?? 0} บาท`
      : order.deliveryType === 'instant'
      ? `ค่าส่งทันที${typeof order.distanceKm === 'number' ? ` (${order.distanceKm.toFixed(1)} กม.)` : ''}: ${order.shippingFee ?? 0} บาท`
      : null;

  const extraLines: Array<Record<string, unknown>> = [];
  if (typeof order.subtotal === 'number') {
    extraLines.push({
      type: 'text',
      text: `ค่าอาหาร: ${order.subtotal} บาท`,
      size: 'xs',
      color: '#5c635f',
    });
  }
  if (shippingText) {
    extraLines.push({
      type: 'text',
      text: shippingText,
      size: 'xs',
      color: '#5c635f',
      wrap: true,
    });
  }
  if (order.delivery) {
    extraLines.push({
      type: 'text',
      text: `ส่งถึง: ${order.delivery.customerName} (${order.delivery.phone})`,
      size: 'xs',
      color: '#5c635f',
      margin: 'sm',
      wrap: true,
    });
    if (order.delivery.addressText) {
      extraLines.push({
        type: 'text',
        text: `${order.delivery.addressLabel ? `[${order.delivery.addressLabel}] ` : ''}${order.delivery.addressText}`,
        size: 'xs',
        color: '#888888',
        wrap: true,
      });
    }
  }
  if (order.note) {
    extraLines.push({
      type: 'text',
      text: `หมายเหตุ: ${order.note}`,
      size: 'xs',
      color: '#888888',
      wrap: true,
    });
  }

  return {
    type: 'flex' as const,
    altText: `สรุปคำสั่งซื้อ #${order.orderId} (${statusMeta.label})`,
    contents: {
      type: 'bubble' as const,
      ...(heroUrl
        ? {
            header: {
              type: 'box' as const,
              layout: 'vertical' as const,
              backgroundColor: '#113d76',
              paddingAll: '12px',
              spacing: 'xs' as const,
              contents: [
                {
                  type: 'text' as const,
                  text: 'THAI QR PAYMENT',
                  color: '#FFFFFF',
                  weight: 'bold' as const,
                  size: 'md' as const,
                  align: 'center' as const,
                },
                {
                  type: 'text' as const,
                  text: 'สแกน เพื่อ จ่าย',
                  color: '#FFFFFF',
                  weight: 'bold' as const,
                  size: 'sm' as const,
                  align: 'center' as const,
                },
              ],
            },
            hero: {
              type: 'image' as const,
              url: heroUrl,
              size: 'full' as const,
              aspectRatio: '1:1' as const,
              aspectMode: 'fit' as const,
              backgroundColor: '#FFFFFF',
            },
            styles: {
              header: {
                backgroundColor: '#113d76',
              },
            },
          }
        : {}),
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'xs' as const,
        contents: [
          { type: 'text' as const, text: `สรุปออเดอร์ #${order.orderId}`, weight: 'bold' as const, size: 'lg' as const },
          { type: 'text' as const, text: `ร้าน: ${order.shopName}`, size: 'sm' as const, color: '#5c635f', wrap: true },
          {
            type: 'text' as const,
            text: `สถานะ: ${statusMeta.label}`,
            size: 'sm' as const,
            weight: 'bold' as const,
            color: statusMeta.color,
          },
          { type: 'separator' as const, margin: 'md' as const },
          ...itemLines,
          { type: 'separator' as const, margin: 'md' as const },
          ...extraLines,
          {
            type: 'text' as const,
            text: `รวมทั้งหมด: ${order.total} บาท`,
            weight: 'bold' as const,
            size: 'md' as const,
            margin: 'sm' as const,
          },
          {
            type: 'text' as const,
            text: heroUrl
              ? 'สแกน QR ด้านบนเพื่อชำระผ่านแอปธนาคาร'
              : 'สามารถเปิดหน้าประวัติออเดอร์เพื่อดู QR และแนบสลิปโอนเงินได้',
            size: 'xs' as const,
            color: '#888888',
            wrap: true,
          },
        ],
      },
      ...(cleanBase.startsWith('https://')
        ? {
            footer: {
              type: 'box' as const,
              layout: 'vertical' as const,
              contents: [
                {
                  type: 'button' as const,
                  style: 'primary' as const,
                  color: '#068448',
                  height: 'sm' as const,
                  action: {
                    type: 'uri' as const,
                    label: 'แจ้งการชำระเงิน/แนบสลิป',
                    uri: `${cleanBase}/?tab=orders${
                      order.customerUserId ? `&uid=${encodeURIComponent(order.customerUserId)}` : ''
                    }`,
                  },
                },
              ],
            },
          }
        : {}),
    },
  };
}

export function orderStatusUpdateFlex(order: Order, baseUrl = '') {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const statusMeta = statusDisplayMeta(order.status);
  const proofUrl =
    order.status === 'completed' && order.deliveryProofUrl
      ? absoluteImageUrl(cleanBase, order.deliveryProofUrl)
      : null;
  const itemLines = order.items.map((i) => ({
    type: 'text' as const,
    text: `- ${i.name} x${i.qty}`,
    size: 'sm' as const,
    color: '#374151',
    wrap: true,
  }));

  return {
    type: 'flex' as const,
    altText: `อัปเดตสถานะออเดอร์ #${order.orderId}: ${statusMeta.label}`,
    contents: {
      type: 'bubble' as const,
      ...(proofUrl
        ? {
            hero: {
              type: 'image' as const,
              url: proofUrl,
              size: 'full' as const,
              aspectRatio: '4:3' as const,
              aspectMode: 'cover' as const,
            },
          }
        : {}),
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'xs' as const,
        contents: [
          {
            type: 'text' as const,
            text: 'อัปเดตสถานะคำสั่งซื้อ',
            size: 'xs' as const,
            color: '#068448',
            weight: 'bold' as const,
          },
          {
            type: 'text' as const,
            text: `ออเดอร์ #${order.orderId}`,
            weight: 'bold' as const,
            size: 'lg' as const,
          },
          {
            type: 'text' as const,
            text: `ร้าน: ${order.shopName}`,
            size: 'sm' as const,
            color: '#5c635f',
            wrap: true,
          },
          {
            type: 'box' as const,
            layout: 'vertical' as const,
            margin: 'sm' as const,
            paddingAll: 'sm' as const,
            backgroundColor: '#F3F4F6',
            cornerRadius: 'md' as const,
            contents: [
              {
                type: 'text' as const,
                text: `สถานะล่าสุด: ${statusMeta.label}`,
                size: 'sm' as const,
                weight: 'bold' as const,
                color: statusMeta.color,
                wrap: true,
              },
              ...(order.status === 'delivering' && order.rider?.status === 'accepted'
                ? [
                    {
                      type: 'text' as const,
                      text: `ไรเดอร์ผู้จัดส่ง: ${order.rider.riderName} (${order.rider.riderPhone})`,
                      size: 'xs' as const,
                      color: '#374151',
                      margin: 'xs' as const,
                      wrap: true,
                    },
                  ]
                : []),
            ],
          },
          { type: 'separator' as const, margin: 'md' as const },
          ...itemLines,
          {
            type: 'text' as const,
            text: `ยอดรวม: ${order.total} บาท`,
            weight: 'bold' as const,
            size: 'sm' as const,
            margin: 'sm' as const,
          },
        ],
      },
      ...(cleanBase.startsWith('https://')
        ? {
            footer: {
              type: 'box' as const,
              layout: 'vertical' as const,
              contents: [
                {
                  type: 'button' as const,
                  style: 'secondary' as const,
                  height: 'sm' as const,
                  action: {
                    type: 'uri' as const,
                    label: 'ดูรายละเอียดออเดอร์',
                    uri: `${cleanBase}/?tab=orders${
                      order.customerUserId ? `&uid=${encodeURIComponent(order.customerUserId)}` : ''
                    }`,
                  },
                },
              ],
            },
          }
        : {}),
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

export function qtySelectFlex(
  text: string,
  items: { label: string; data: string }[],
  quickReply?: { items: Array<{ type: 'action'; action: Record<string, string> }> }
) {
  const topRow = items.slice(0, 3);
  const bottomRow = items.slice(3, 5);
  const makeBtn = (btn: { label: string; data: string }) => ({
    type: 'button' as const,
    style: 'secondary' as const,
    height: 'sm' as const,
    flex: 1,
    color: '#EAF5EF',
    action: {
      type: 'postback' as const,
      label: btn.label.slice(0, 20),
      data: btn.data,
      displayText: btn.label.slice(0, 20),
    },
  });

  const rows: Array<{
    type: 'box';
    layout: 'horizontal';
    spacing: 'sm';
    contents: ReturnType<typeof makeBtn>[];
  }> = [];

  if (topRow.length > 0) {
    rows.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: topRow.map(makeBtn),
    });
  }
  if (bottomRow.length > 0) {
    rows.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      contents: bottomRow.map(makeBtn),
    });
  }

  return {
    type: 'flex' as const,
    altText: text,
    contents: {
      type: 'bubble' as const,
      size: 'kilo' as const,
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'md' as const,
        contents: [
          {
            type: 'text' as const,
            text,
            wrap: true,
            size: 'sm' as const,
            weight: 'bold' as const,
            color: '#171918',
          },
          ...rows,
        ],
      },
    },
    ...(quickReply ? { quickReply } : {}),
  };
}

export function quickActionFlex(
  text: string,
  items: { label: string; actionType: 'postback' | 'message'; data?: string; text?: string }[],
  quickReply?: { items: Array<{ type: 'action'; action: Record<string, string> }> }
) {
  return {
    type: 'flex' as const,
    altText: text,
    contents: {
      type: 'bubble' as const,
      size: 'kilo' as const,
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'md' as const,
        contents: [
          {
            type: 'text' as const,
            text,
            wrap: true,
            size: 'sm' as const,
            color: '#171918',
          },
          {
            type: 'box' as const,
            layout: 'vertical' as const,
            spacing: 'sm' as const,
            contents: items.slice(0, 3).map((btn) => {
              const isCheckout = btn.text === 'ชำระเงิน';
              return {
                type: 'button' as const,
                style: isCheckout ? ('primary' as const) : ('secondary' as const),
                height: 'sm' as const,
                color: isCheckout ? '#068448' : '#EAF5EF',
                action:
                  btn.actionType === 'postback' && btn.data
                    ? {
                        type: 'postback' as const,
                        label: btn.label.slice(0, 20),
                        data: btn.data,
                        displayText: btn.label.slice(0, 20),
                      }
                    : {
                        type: 'message' as const,
                        label: btn.label.slice(0, 20),
                        text: btn.text || btn.label,
                      },
              };
            }),
          },
        ],
      },
    },
    ...(quickReply ? { quickReply } : {}),
  };
}

export function orderOnWebFlex(
  baseUrl: string,
  options?: {
    target?: 'storefront' | 'cart' | 'orders' | 'merchant';
    mtab?: 'orders' | 'menu' | 'shop';
    title?: string;
    description?: string;
    buttonText?: string;
    userId?: string;
  }
) {
  const origin = (baseUrl || 'https://your-domain.com').replace(/\/+$/, '');
  const target = options?.target || 'storefront';
  const uidQuery = options?.userId ? `&uid=${encodeURIComponent(options.userId)}` : '';
  const mtabQuery = options?.mtab ? `&mtab=${encodeURIComponent(options.mtab)}` : '';
  const uri =
    target === 'cart'
      ? `${origin}/?tab=storefront&cart=1${uidQuery}`
      : target === 'orders'
      ? `${origin}/?tab=orders${uidQuery}`
      : target === 'merchant'
      ? `${origin}/?tab=merchant${mtabQuery}${uidQuery}`
      : `${origin}/?tab=storefront${uidQuery}`;
  const title =
    options?.title || (target === 'merchant' ? 'ร้านค้าของฉัน' : 'สั่งอาหารผ่านหน้าเว็บ');
  const description =
    options?.description ||
    (target === 'merchant'
      ? 'กดปุ่มด้านล่างเพื่อเปิดหน้าร้านค้าของฉัน จัดการร้าน เมนู และออเดอร์ได้ทันทีบนหน้าเว็บ'
      : 'เลือกร้านค้า เมนูอาหาร ปรับจำนวนในตะกร้า และรับ PromptPay QR ได้ทันทีบนหน้าเว็บ');
  const buttonText =
    options?.buttonText || (target === 'merchant' ? 'เปิดหน้าร้านค้าของฉัน' : 'ดูเมนูอาหาร');

  return {
    type: 'flex' as const,
    altText: buttonText,
    contents: {
      type: 'bubble' as const,
      size: 'kilo' as const,
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [
          {
            type: 'text' as const,
            text: title,
            weight: 'bold' as const,
            size: 'md' as const,
            color: '#171918',
          },
          {
            type: 'text' as const,
            text: description,
            size: 'xs' as const,
            color: '#5C635F',
            wrap: true,
          },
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
            height: 'sm' as const,
            action: {
              type: 'uri' as const,
              label: buttonText.slice(0, 20),
              uri,
            },
          },
        ],
      },
    },
  };
}

export function buildRichMenuSpecs(baseUrl = '') {
  const origin = (baseUrl || 'https://your-domain.com').replace(/\/$/, '');

  return {
    roleSelectMenu: {
      size: { width: 2500, height: 843 },
      selected: true,
      name: 'role-select',
      chatBarText: 'เลือกบทบาท',
      areas: [
        {
          bounds: { x: 0, y: 0, width: 1250, height: 843 },
          action: { type: 'uri', label: 'ฉันเป็นแม่ค้า', uri: `${origin}/?tab=merchant` },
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
        {
          bounds: { x: 0, y: 0, width: 833, height: 843 },
          action: { type: 'uri', label: 'ลงทะเบียนร้านค้า', uri: `${origin}/?tab=merchant&mtab=shop` },
        },
        {
          bounds: { x: 833, y: 0, width: 833, height: 843 },
          action: { type: 'uri', label: 'เพิ่มเมนูประจำวัน', uri: `${origin}/?tab=merchant&mtab=menu` },
        },
        {
          bounds: { x: 1666, y: 0, width: 834, height: 843 },
          action: { type: 'uri', label: 'เพิ่มเมนูพิเศษ', uri: `${origin}/?tab=merchant&mtab=menu` },
        },
        {
          bounds: { x: 0, y: 843, width: 833, height: 843 },
          action: { type: 'uri', label: 'ดูออเดอร์วันนี้', uri: `${origin}/?tab=merchant&mtab=orders` },
        },
        {
          bounds: { x: 833, y: 843, width: 833, height: 843 },
          action: { type: 'uri', label: 'สั่งอาหาร', uri: `${origin}/?tab=storefront` },
        },
        {
          bounds: { x: 1666, y: 843, width: 834, height: 843 },
          action: { type: 'postback', data: 'action=switchRole&role=customer', displayText: 'สลับเป็นลูกค้า' },
        },
      ],
    },
    customerMenu: {
      size: { width: 1200, height: 810 },
      selected: true,
      name: 'customer-menu',
      chatBarText: 'เมนูหลัก',
      areas: [
        {
          bounds: { x: 0, y: 0, width: 600, height: 405 },
          action: { type: 'postback', data: 'action=openWeb&target=storefront', displayText: 'สั่งอาหาร' },
        },
        {
          bounds: { x: 600, y: 0, width: 600, height: 405 },
          action: { type: 'postback', data: 'action=openWeb&target=cart', displayText: 'ตะกร้าของฉัน' },
        },
        {
          bounds: { x: 0, y: 405, width: 600, height: 405 },
          action: { type: 'postback', data: 'action=openWeb&target=orders', displayText: 'ประวัติคำสั่งซื้อ' },
        },
        {
          bounds: { x: 600, y: 405, width: 600, height: 405 },
          action: { type: 'postback', data: 'action=openWeb&target=merchant', displayText: 'สำหรับแม่ค้า' },
        },
      ],
    },
  };
}

export const RICH_MENU_IMAGES = {
  customerMenu: '/assets/richmenu-customer.jpg',
};

export const RICH_MENU_SPECS = buildRichMenuSpecs();

export interface ShopMapTarget {
  shopId?: string;
  name: string;
  addressText?: string;
  lat?: number;
  lng?: number;
}

export function buildShopGoogleMapsUrl(shop?: ShopMapTarget | null): string | null {
  if (!shop) return null;
  if (
    typeof shop.lat === 'number' &&
    typeof shop.lng === 'number' &&
    Number.isFinite(shop.lat) &&
    Number.isFinite(shop.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${shop.lat.toFixed(6)},${shop.lng.toFixed(6)}`;
  }
  if (shop.addressText && shop.addressText.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.addressText.trim())}`;
  }
  if (shop.name && shop.name.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.name.trim())}`;
  }
  return null;
}

function buildShopMapButtons(shops: Array<ShopMapTarget | null | undefined>) {
  const seen = new Set<string>();
  const valid: Array<{ name: string; url: string }> = [];
  for (const s of shops) {
    if (!s) continue;
    const url = buildShopGoogleMapsUrl(s);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    valid.push({ name: s.name || 'ร้านค้า', url });
  }
  const single = valid.length === 1;
  return valid.slice(0, 4).map((entry) => ({
    type: 'button' as const,
    style: 'link' as const,
    height: 'sm' as const,
    action: {
      type: 'uri' as const,
      label: (single ? 'ดู Google Maps ร้านค้า' : `แผนที่ร้าน ${entry.name}`).slice(0, 40),
      uri: entry.url,
    },
  }));
}

export function riderInfoWithShopMapFlex(params: {
  title?: string;
  headerColor?: string;
  text: string;
  shops?: Array<ShopMapTarget | null | undefined>;
  extraButtons?: Array<{ label: string; uri: string }>;
}) {
  const mapButtons = buildShopMapButtons(params.shops || []);
  const extraBtns = (params.extraButtons || [])
    .filter((b) => b.uri)
    .slice(0, 2)
    .map((b) => ({
      type: 'button' as const,
      style: 'link' as const,
      height: 'sm' as const,
      action: {
        type: 'uri' as const,
        label: b.label.slice(0, 40),
        uri: b.uri,
      },
    }));
  const footerContents = [...mapButtons, ...extraBtns];

  return {
    type: 'flex' as const,
    altText: params.text.replace(/\s+/g, ' ').trim().slice(0, 380) || 'แจ้งเตือนสำหรับไรเดอร์',
    contents: {
      type: 'bubble' as const,
      ...(params.title
        ? {
            header: {
              type: 'box' as const,
              layout: 'vertical' as const,
              backgroundColor: params.headerColor || '#068448',
              paddingAll: 'md' as const,
              contents: [
                {
                  type: 'text' as const,
                  text: params.title,
                  color: '#FFFFFF',
                  weight: 'bold' as const,
                  size: 'sm' as const,
                  wrap: true,
                },
              ],
            },
          }
        : {}),
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'xs' as const,
        contents: [
          {
            type: 'text' as const,
            text: params.text,
            size: 'sm' as const,
            color: '#171918',
            wrap: true,
          },
        ],
      },
      ...(footerContents.length > 0
        ? {
            footer: {
              type: 'box' as const,
              layout: 'vertical' as const,
              spacing: 'xs' as const,
              contents: footerContents,
            },
          }
        : {}),
    },
  };
}

export function riderInviteFlex(shopName: string, rider: Rider, shop?: ShopMapTarget | null) {
  const shopMapButtons = buildShopMapButtons([
    shop || { name: shopName },
  ]);
  return {
    type: 'flex' as const,
    altText: `ร้าน ${shopName} เพิ่มคุณเป็นไรเดอร์ของร้าน กรุณากดคอนเฟิร์ม`,
    contents: {
      type: 'bubble' as const,
      header: {
        type: 'box' as const,
        layout: 'vertical' as const,
        backgroundColor: '#068448',
        paddingAll: 'md' as const,
        contents: [
          {
            type: 'text' as const,
            text: 'เชิญเข้าร่วมทีมไรเดอร์',
            color: '#FFFFFF',
            weight: 'bold' as const,
            size: 'md' as const,
          },
          {
            type: 'text' as const,
            text: shopName,
            color: '#D1FAE5',
            size: 'xs' as const,
            wrap: true,
          },
        ],
      },
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [
          {
            type: 'text' as const,
            text: `สวัสดีคุณ ${rider.name}`,
            weight: 'bold' as const,
            size: 'md' as const,
            color: '#171918',
          },
          {
            type: 'text' as const,
            text: `ร้าน ${shopName} เพิ่มคุณเป็นไรเดอร์ของร้าน กรุณากดคอนเฟิร์ม ถ้าตกลง`,
            size: 'sm' as const,
            color: '#374151',
            wrap: true,
          },
          {
            type: 'text' as const,
            text: `เบอร์ติดต่อ: ${rider.phone}`,
            size: 'xs' as const,
            color: '#5c635f',
          },
          ...(shop?.addressText
            ? [
                {
                  type: 'text' as const,
                  text: `ที่ตั้งร้าน: ${shop.addressText}`,
                  size: 'xs' as const,
                  color: '#5c635f',
                  wrap: true,
                },
              ]
            : []),
        ],
      },
      footer: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [
          ...shopMapButtons,
          {
            type: 'button' as const,
            style: 'primary' as const,
            color: '#068448',
            height: 'sm' as const,
            action: {
              type: 'postback' as const,
              label: 'ตกลงเป็นไรเดอร์',
              data: `action=riderInvite&decision=accept&riderId=${encodeURIComponent(rider.riderId)}`,
              displayText: `ตกลงเป็นไรเดอร์ร้าน ${shopName}`,
            },
          },
          {
            type: 'button' as const,
            style: 'secondary' as const,
            height: 'sm' as const,
            action: {
              type: 'postback' as const,
              label: 'ปฏิเสธ',
              data: `action=riderInvite&decision=reject&riderId=${encodeURIComponent(rider.riderId)}`,
              displayText: `ปฏิเสธคำเชิญร้าน ${shopName}`,
            },
          },
        ],
      },
    },
  };
}

export function riderJobOfferFlex(order: Order, rider: Rider, shop?: ShopMapTarget | null) {
  const itemLines = order.items.map((i) => ({
    type: 'text' as const,
    text: `- ${i.name} x${i.qty}`,
    size: 'sm' as const,
    color: '#374151',
    wrap: true,
  }));

  const shopMapButtons = buildShopMapButtons([
    shop || { name: order.shopName },
  ]);

  const delivery = order.delivery;
  const mapsUrl =
    delivery && typeof delivery.lat === 'number' && typeof delivery.lng === 'number'
      ? `https://www.google.com/maps/search/?api=1&query=${delivery.lat.toFixed(6)},${delivery.lng.toFixed(6)}`
      : null;

  const shippingLabel =
    order.deliveryType === 'preorder'
      ? `พรีออเดอร์${order.deliverySlot ? ` (${order.deliverySlot})` : ''}`
      : order.deliveryType === 'instant'
      ? `ส่งทันที${typeof order.distanceKm === 'number' ? ` (${order.distanceKm.toFixed(1)} กม.)` : ''}`
      : 'จัดส่ง';

  return {
    type: 'flex' as const,
    altText: `งานจัดส่งใหม่ #${order.orderId} จากร้าน ${order.shopName}`,
    contents: {
      type: 'bubble' as const,
      header: {
        type: 'box' as const,
        layout: 'vertical' as const,
        backgroundColor: '#0369A1',
        paddingAll: 'md' as const,
        contents: [
          {
            type: 'text' as const,
            text: `งานจัดส่งใหม่ #${order.orderId}`,
            color: '#FFFFFF',
            weight: 'bold' as const,
            size: 'md' as const,
          },
          {
            type: 'text' as const,
            text: `ร้าน: ${order.shopName}`,
            color: '#E0F2FE',
            size: 'xs' as const,
            wrap: true,
          },
        ],
      },
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'xs' as const,
        contents: [
          {
            type: 'text' as const,
            text: `ถึงคุณ ${rider.name} — กรุณากดยืนยันว่ารับงานนี้หรือไม่`,
            size: 'xs' as const,
            color: '#0369A1',
            weight: 'bold' as const,
            wrap: true,
          },
          {
            type: 'text' as const,
            text: `ประเภท: ${shippingLabel}`,
            size: 'xs' as const,
            color: '#5c635f',
            margin: 'xs' as const,
          },
          ...(shop?.addressText
            ? [
                {
                  type: 'text' as const,
                  text: `ที่ตั้งร้าน: ${shop.addressText}`,
                  size: 'xs' as const,
                  color: '#5c635f',
                  wrap: true,
                },
              ]
            : []),
          { type: 'separator' as const, margin: 'sm' as const },
          ...itemLines,
          { type: 'separator' as const, margin: 'sm' as const },
          {
            type: 'text' as const,
            text: `ยอดรวมออเดอร์: ${order.total} บาท`,
            size: 'sm' as const,
            weight: 'bold' as const,
            color: '#171918',
            margin: 'xs' as const,
          },
          ...(delivery
            ? [
                {
                  type: 'text' as const,
                  text: `ผู้รับ: ${delivery.customerName} (${delivery.phone})`,
                  size: 'xs' as const,
                  color: '#374151',
                  margin: 'xs' as const,
                  wrap: true,
                },
                {
                  type: 'text' as const,
                  text: `${delivery.addressLabel ? `[${delivery.addressLabel}] ` : ''}${delivery.addressText}${delivery.landmark ? ` (${delivery.landmark})` : ''}`,
                  size: 'xs' as const,
                  color: '#5c635f',
                  wrap: true,
                },
              ]
            : []),
          {
            type: 'text' as const,
            text: 'เมื่อส่งมอบแล้ว ตอบกลับ (Quote) ข้อความนี้พร้อมแนบรูป เพื่อเปลี่ยนสถานะเป็นส่งมอบแล้ว',
            size: 'xxs' as const,
            color: '#0369A1',
            margin: 'sm' as const,
            wrap: true,
          },
        ],
      },
      footer: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [
          ...shopMapButtons,
          ...(mapsUrl
            ? [
                {
                  type: 'button' as const,
                  style: 'link' as const,
                  height: 'sm' as const,
                  action: {
                    type: 'uri' as const,
                    label: 'ดู Google Maps ลูกค้า',
                    uri: mapsUrl,
                  },
                },
              ]
            : []),
          {
            type: 'button' as const,
            style: 'primary' as const,
            color: '#068448',
            height: 'sm' as const,
            action: {
              type: 'postback' as const,
              label: 'รับงานนี้',
              data: `action=riderJob&decision=accept&orderId=${encodeURIComponent(order.orderId)}&riderId=${encodeURIComponent(rider.riderId)}`,
              displayText: `รับงานออเดอร์ #${order.orderId}`,
            },
          },
          {
            type: 'button' as const,
            style: 'secondary' as const,
            height: 'sm' as const,
            action: {
              type: 'postback' as const,
              label: 'ไม่รับงาน',
              data: `action=riderJob&decision=reject&orderId=${encodeURIComponent(order.orderId)}&riderId=${encodeURIComponent(rider.riderId)}`,
              displayText: `ไม่รับงานออเดอร์ #${order.orderId}`,
            },
          },
        ],
      },
    },
  };
}

export function riderSelectProofOrderFlex(
  orders: Order[],
  proofToken: string,
  shops?: Array<ShopMapTarget | null | undefined>
) {
  const buttons = orders.slice(0, 8).map((order) => {
    const customerLabel = order.delivery?.customerName ? ` · ${order.delivery.customerName}` : '';
    const label = `#${order.orderId}${customerLabel}`.slice(0, 40);
    return {
      type: 'button' as const,
      style: 'primary' as const,
      color: '#068448',
      height: 'sm' as const,
      action: {
        type: 'postback' as const,
        label,
        data: `action=riderProofOrder&orderId=${encodeURIComponent(order.orderId)}&proofToken=${encodeURIComponent(proofToken)}`,
        displayText: `แนบรูปส่งมอบออเดอร์ #${order.orderId}`,
      },
    };
  });

  const shopMapButtons = buildShopMapButtons(
    shops && shops.length > 0 ? shops : orders.map((o) => ({ name: o.shopName }))
  );

  return {
    type: 'flex' as const,
    altText: 'กรุณาเลือกออเดอร์สำหรับรูปหลักฐานการจัดส่งนี้',
    contents: {
      type: 'bubble' as const,
      header: {
        type: 'box' as const,
        layout: 'vertical' as const,
        backgroundColor: '#0369A1',
        paddingAll: 'md' as const,
        contents: [
          {
            type: 'text' as const,
            text: 'เลือกรายการที่ส่งมอบ',
            color: '#FFFFFF',
            weight: 'bold' as const,
            size: 'md' as const,
          },
        ],
      },
      body: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'xs' as const,
        contents: [
          {
            type: 'text' as const,
            text: 'ได้รับรูปหลักฐานแล้ว กรุณาเลือกว่าเป็นของออเดอร์ไหน (หรือครั้งหน้ากดตอบกลับข้อความของออเดอร์นั้นพร้อมแนบรูปได้เลยครับ)',
            size: 'xs' as const,
            color: '#374151',
            wrap: true,
          },
        ],
      },
      footer: {
        type: 'box' as const,
        layout: 'vertical' as const,
        spacing: 'sm' as const,
        contents: [...buttons, ...shopMapButtons],
      },
    },
  };
}



