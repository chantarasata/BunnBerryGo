import { CheckCircle2, Download, ExternalLink, MapPin, X } from 'lucide-react';
import type { Order } from '../types';
import {
  formatBaht,
  formatPhone,
  formatPromptPay,
  formatThaiDateTime,
  openStreetMapUrl,
  orderStatusMeta,
} from '../lib/format';

interface OrderQrModalProps {
  order: Order | null;
  onClose: () => void;
  onMarkPaid?: (orderId: string) => void;
}

export function OrderQrModal({ order, onClose, onMarkPaid }: OrderQrModalProps) {
  if (!order) return null;

  const statusInfo = orderStatusMeta(order.status);
  const qrSrc = order.qrDataUrl || order.qrUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`PromptPay QR สำหรับออเดอร์ ${order.orderId}`}
    >
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md bg-white rounded-lg border border-[#e4e6e1] shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-[#e4e6e1]">
          <div>
            <h3 className="text-lg font-semibold text-[#171918]">
              ออเดอร์ <span className="font-mono">#{order.orderId}</span>
            </h3>
            <p className="text-xs text-[#5c635f] mt-0.5">
              {order.shopName} · {formatThaiDateTime(order.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded text-[#5c635f] hover:bg-[#f1f2ee] hover:text-[#171918] cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {/* PromptPay QR frame */}
          <div className="flex flex-col items-center text-center bg-[#f8f8f6] border border-[#e4e6e1] rounded-md p-5">
            <p className="text-xs font-semibold tracking-wide text-[#1d3f72] mb-2">
              THAI QR PAYMENT · PROMPTPAY
            </p>
            <div className="bg-white p-3 rounded border border-[#e4e6e1]">
              <img
                src={qrSrc}
                alt={`PromptPay QR ยอด ${order.total} บาท`}
                className="w-52 h-52 object-contain"
              />
            </div>
            <p className="text-2xl font-mono font-semibold text-[#171918] tabular-nums mt-3">
              {formatBaht(order.total)}
            </p>
            <p className="text-xs text-[#5c635f] mt-1 font-mono">
              PromptPay: {formatPromptPay(order.promptpayId)}
            </p>
            <p className="text-xs text-[#5c635f] mt-2 max-w-[260px]">
              สแกน QR ด้วยแอปธนาคารใดก็ได้ ยอดเงินจะกรอกให้อัตโนมัติ
            </p>
          </div>

          {/* Itemized Summary */}
          <div>
            <div className="flex items-center justify-between text-xs text-[#5c635f] mb-2">
              <span>รายการอาหาร</span>
              <span className={`font-medium ${statusInfo.textClass}`}>{statusInfo.label}</span>
            </div>
            <ul className="divide-y divide-[#e4e6e1] border-t border-b border-[#e4e6e1]">
              {order.items.map((item) => (
                <li key={`${order.orderId}-${item.itemId}`} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-[#171918]">
                    {item.name} <span className="text-[#5c635f]">x{item.qty}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#171918]">
                    {formatBaht(item.price * item.qty)}
                  </span>
                </li>
              ))}
            </ul>
            {order.note && (
              <p className="text-xs text-[#5c635f] mt-2">
                หมายเหตุ: <span className="text-[#171918]">{order.note}</span>
              </p>
            )}
          </div>

          {order.delivery && (
            <div className="rounded-md bg-[#f8f8f6] border border-[#e4e6e1] p-3.5 text-xs space-y-1">
              <p className="font-semibold text-[#171918]">
                จัดส่ง · {order.delivery.addressLabel || 'ที่อยู่จัดส่ง'}
              </p>
              <p className="text-[#171918]">
                {order.delivery.customerName} ·{' '}
                <span className="font-mono tabular-nums">{formatPhone(order.delivery.phone)}</span>
              </p>
              <p className="text-[#5c635f] leading-relaxed">
                {order.delivery.addressText}
                {order.delivery.landmark ? ` (${order.delivery.landmark})` : ''}
              </p>
              <a
                href={openStreetMapUrl(order.delivery.lat, order.delivery.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#068448] hover:underline pt-0.5"
              >
                <MapPin className="w-3 h-3" />
                <span>เปิดหมุดแผนที่ (OpenStreetMap)</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-6 py-4 border-t border-[#e4e6e1] bg-[#f8f8f6] flex flex-wrap items-center gap-2.5">
          <a
            href={order.qrUrl}
            download={`promptpay-${order.orderId}.png`}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>บันทึก QR PNG</span>
          </a>
          {order.status === 'pending_payment' && onMarkPaid && (
            <button
              type="button"
              onClick={() => onMarkPaid(order.orderId)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>แจ้งชำระเงินแล้ว</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
