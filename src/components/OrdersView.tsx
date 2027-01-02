import { useMemo, useState } from 'react';
import { ExternalLink, MapPin, QrCode, Receipt } from 'lucide-react';
import type { Order, OrderStatus } from '../types';
import {
  formatBaht,
  formatPhone,
  formatPromptPay,
  formatThaiDateTime,
  googleMapsUrl,
  orderStatusMeta,
} from '../lib/format';
import { deliveryTypeLabel } from '../lib/shipping';

interface OrdersViewProps {
  orders: Order[];
  activeUserId: string;
  onOpenQr: (order: Order) => void;
  onStartOrdering: () => void;
}

export function OrdersView({
  orders,
  activeUserId,
  onOpenQr,
  onStartOrdering,
}: OrdersViewProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');

  const myOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.customerUserId === activeUserId || o.delivery?.userId === activeUserId
      ),
    [orders, activeUserId]
  );

  const baseOrders = scope === 'mine' ? myOrders : orders;
  const filtered = baseOrders.filter((o) => (filter === 'all' ? true : o.status === filter));

  return (
    <div className="space-y-8">
      {/* Order History Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#e4e6e1] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-[#171918]">ประวัติคำสั่งซื้อ</h1>
          <p className="text-sm text-[#5c635f] mt-1">
            ตรวจสอบสถานะออเดอร์ ที่อยู่จัดส่ง และเปิดดู PromptPay QR Code ย้อนหลังได้ตลอดเวลา
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md text-xs">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`px-3 py-1.5 font-medium rounded whitespace-nowrap cursor-pointer ${
                scope === 'mine' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f]'
              }`}
            >
              ออเดอร์ของฉัน ({myOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 font-medium rounded whitespace-nowrap cursor-pointer ${
                scope === 'all' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f]'
              }`}
            >
              ทั้งหมด ({orders.length})
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'ทุกสถานะ' },
                { id: 'pending_payment', label: 'รอชำระเงิน' },
                { id: 'preparing', label: 'กำลังทำ' },
                { id: 'completed', label: 'สำเร็จแล้ว' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center bg-white border border-[#e4e6e1] rounded-lg space-y-3">
          <Receipt className="w-10 h-10 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#171918]">
            {scope === 'mine'
              ? 'ยังไม่มีประวัติคำสั่งซื้อของคุณ'
              : 'ยังไม่มีประวัติคำสั่งซื้อในหมวดนี้'}
          </p>
          <div className="flex items-center justify-center gap-2">
            {scope === 'mine' && orders.length > 0 && (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="px-4 py-2 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] cursor-pointer"
              >
                ดูออเดอร์ทั้งหมด ({orders.length})
              </button>
            )}
            <button
              type="button"
              onClick={onStartOrdering}
              className="px-5 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
            >
              ไปสั่งอาหารเลย
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((order) => {
            const meta = orderStatusMeta(order.status);
            return (
              <article
                key={order.orderId}
                className="bg-white border border-[#e4e6e1] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#171918]">
                        ออเดอร์ #{order.orderId}
                      </p>
                      <p className="text-xs text-[#5c635f] mt-0.5">
                        {order.shopName} · {formatThaiDateTime(order.createdAt)}
                      </p>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${meta.textClass}`}>
                      {meta.label}
                    </span>
                  </div>

                  <ul className="border-t border-b border-[#e4e6e1] py-2.5 space-y-1 text-sm">
                    {order.items.map((item) => (
                      <li
                        key={`${order.orderId}-${item.itemId}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-[#171918] truncate">
                          {item.name} <span className="text-[#5c635f]">x{item.qty}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#5c635f] shrink-0">
                          {formatBaht(item.price * item.qty)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {typeof order.shippingFee === 'number' && (
                    <div className="text-xs space-y-0.5 text-[#5c635f]">
                      <div className="flex items-center justify-between gap-2">
                        <span>ค่าอาหาร</span>
                        <span className="font-mono tabular-nums">
                          {formatBaht(order.subtotal ?? Math.max(0, order.total - order.shippingFee))}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          ค่าขนส่ง ({deliveryTypeLabel(order.deliveryType)}
                          {order.deliveryType === 'preorder' && order.deliverySlot
                            ? ` · ${order.deliverySlot}`
                            : order.deliveryType === 'instant' && typeof order.distanceKm === 'number'
                            ? ` · ${order.distanceKm.toFixed(1)} กม.`
                            : ''}
                          )
                        </span>
                        <span className="font-mono tabular-nums">{formatBaht(order.shippingFee)}</span>
                      </div>
                    </div>
                  )}

                  {order.delivery && (
                    <div className="rounded bg-[#f8f8f6] border border-[#e4e6e1] px-3 py-2 text-xs space-y-0.5">
                      <p className="font-medium text-[#171918]">
                        {order.delivery.addressLabel || 'จัดส่งที่'} ·{' '}
                        {order.delivery.customerName}
                      </p>
                      <p className="text-[#5c635f] leading-snug">
                        {order.delivery.addressText}
                        {order.delivery.landmark ? ` (${order.delivery.landmark})` : ''}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="font-mono text-[#171918] tabular-nums">
                          โทร {formatPhone(order.delivery.phone)}
                        </span>
                        <a
                          href={googleMapsUrl(order.delivery.lat, order.delivery.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#068448] hover:underline"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>เปิดใน Google Maps</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  )}
                  {order.rider?.status === 'accepted' && (
                    <div className="rounded bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
                      <span className="font-semibold">ไรเดอร์ผู้จัดส่ง:</span>{' '}
                      <span>{order.rider.riderName}</span> ·{' '}
                      <span className="font-mono">{formatPhone(order.rider.riderPhone)}</span>
                    </div>
                  )}

                  {order.note && (
                    <p className="text-xs text-[#5c635f]">
                      หมายเหตุ: <span className="text-[#171918]">{order.note}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-[11px] text-[#5c635f] font-mono">
                      PromptPay {formatPromptPay(order.promptpayId)}
                    </p>
                    <p className="font-mono text-lg font-semibold text-[#171918] tabular-nums">
                      {formatBaht(order.total)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenQr(order)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>
                      {order.deliveryProofUrl
                        ? 'ดูรายละเอียด / หลักฐานส่งของ'
                        : order.paymentSlipUrl
                        ? 'ดู QR / สลิปโอนเงิน'
                        : order.status === 'pending_payment'
                        ? 'แนบสลิป / แจ้งชำระเงิน'
                        : 'ดู PromptPay QR'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
