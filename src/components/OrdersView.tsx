import { useState } from 'react';
import { QrCode, Receipt } from 'lucide-react';
import type { Order, OrderStatus } from '../types';
import { formatBaht, formatPromptPay, formatThaiDateTime, orderStatusMeta } from '../lib/format';

interface OrdersViewProps {
  orders: Order[];
  onOpenQr: (order: Order) => void;
  onStartOrdering: () => void;
}

export function OrdersView({ orders, onOpenQr, onStartOrdering }: OrdersViewProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');

  const filtered = orders.filter((o) => (filter === 'all' ? true : o.status === filter));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#e4e6e1] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-[#171918]">ประวัติคำสั่งซื้อ</h1>
          <p className="text-sm text-[#5c635f] mt-1">
            ตรวจสอบสถานะออเดอร์และเปิดดู PromptPay QR Code ย้อนหลังได้ตลอดเวลา
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md self-start sm:self-auto overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'ทั้งหมด' },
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
                filter === tab.id ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f] hover:text-[#171918]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center bg-white border border-[#e4e6e1] rounded-lg space-y-3">
          <Receipt className="w-10 h-10 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#171918]">ยังไม่มีประวัติคำสั่งซื้อในหมวดนี้</p>
          <button
            type="button"
            onClick={onStartOrdering}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
          >
            ไปสั่งอาหารเลย
          </button>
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
                      <li key={`${order.orderId}-${item.itemId}`} className="flex items-center justify-between gap-2">
                        <span className="text-[#171918] truncate">
                          {item.name} <span className="text-[#5c635f]">x{item.qty}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[#5c635f] shrink-0">
                          {formatBaht(item.price * item.qty)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {order.note && (
                    <p className="text-xs text-[#5c635f]">
                      หมายเหตุ: <span className="text-[#171918]">{order.note}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>ดู PromptPay QR</span>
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
