import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, ExternalLink, ImagePlus, MapPin, ReceiptText, Trash2, X } from 'lucide-react';
import type { Order } from '../types';
import {
  formatBaht,
  formatPhone,
  formatPromptPay,
  formatThaiDateTime,
  googleMapsUrl,
  orderStatusMeta,
} from '../lib/format';
import { deliveryTypeLabel } from '../lib/shipping';
import { ThaiQrPaymentHeader } from './ThaiQrPaymentHeader';

interface OrderQrModalProps {
  order: Order | null;
  onClose: () => void;
  onSubmitPaymentSlip?: (orderId: string, dataUrl: string) => Promise<void>;
}

export function OrderQrModal({ order, onClose, onSubmitPaymentSlip }: OrderQrModalProps) {
  const [slipDataUrl, setSlipDataUrl] = useState<string | null>(null);
  const [slipFileName, setSlipFileName] = useState<string>('');
  const [slipError, setSlipError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const slipSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSlipDataUrl(null);
    setSlipFileName('');
    setSlipError(null);
    setSubmitting(false);
  }, [order?.orderId]);

  if (!order) return null;

  const statusInfo = orderStatusMeta(order.status);
  const qrSrc = order.qrDataUrl || order.qrUrl;

  function handleSelectSlip(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setSlipError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setSlipError('รองรับเฉพาะไฟล์รูปสลิป PNG, JPG หรือ WEBP เท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSlipError('ขนาดไฟล์รูปสลิปต้องไม่เกิน 5 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSlipDataUrl(String(reader.result || ''));
      setSlipFileName(file.name);
    };
    reader.onerror = () => {
      setSlipError('ไม่สามารถอ่านไฟล์รูปได้ กรุณาเลือกใหม่อีกครั้ง');
    };
    reader.readAsDataURL(file);
  }

  async function handleConfirmPayment() {
    if (!order || !onSubmitPaymentSlip) return;
    if (!slipDataUrl) {
      setSlipError('กรุณาแนบรูปสลิปโอนเงินด้วยครับ ก่อนกดแจ้งชำระเงิน');
      slipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSlipError(null);
    setSubmitting(true);
    try {
      await onSubmitPaymentSlip(order.orderId, slipDataUrl);
      setSlipDataUrl(null);
      setSlipFileName('');
    } catch (err) {
      setSlipError(err instanceof Error ? err.message : 'บันทึกสลิปไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`PromptPay QR สำหรับออเดอร์ ${order.orderId}`}
    >
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md bg-white rounded-t-2xl sm:rounded-lg border border-[#e4e6e1] shadow-xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#e4e6e1] shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-semibold text-[#171918]">
              ออเดอร์ <span className="font-mono">#{order.orderId}</span>
            </h3>
            <p className="text-xs text-[#5c635f] mt-0.5 truncate">
              {order.shopName} · {formatThaiDateTime(order.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-md text-[#5c635f] hover:bg-[#f1f2ee] hover:text-[#171918] cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-5 flex-1">
          {/* 1. Itemized Summary (Top) */}
          <div>
            <div className="flex items-center justify-between text-xs text-[#5c635f] mb-2">
              <span className="font-semibold text-[#171918]">รายการสั่งซื้อ</span>
              <span className={`font-medium ${statusInfo.textClass}`}>{statusInfo.label}</span>
            </div>
            <ul className="divide-y divide-[#e4e6e1] border-t border-b border-[#e4e6e1]">
              {order.items.map((item) => (
                <li
                  key={`${order.orderId}-${item.itemId}`}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-[#171918] min-w-0">
                    {item.name} <span className="text-[#5c635f]">x{item.qty}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#171918] shrink-0">
                    {formatBaht(item.price * item.qty)}
                  </span>
                </li>
              ))}
            </ul>
            {typeof order.shippingFee === 'number' ? (
              <div className="py-2.5 space-y-1 text-xs border-b border-[#e4e6e1]">
                <div className="flex items-center justify-between gap-2 text-[#5c635f]">
                  <span>ค่าอาหาร</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {formatBaht(order.subtotal ?? Math.max(0, order.total - order.shippingFee))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[#5c635f]">
                  <span>
                    ค่าขนส่ง ({deliveryTypeLabel(order.deliveryType)}
                    {order.deliveryType === 'preorder' && order.deliverySlot
                      ? ` · ${order.deliverySlot}`
                      : order.deliveryType === 'instant' && typeof order.distanceKm === 'number'
                      ? ` · ${order.distanceKm.toFixed(1)} กม.`
                      : ''}
                    )
                  </span>
                  <span className="font-mono tabular-nums shrink-0">{formatBaht(order.shippingFee)}</span>
                </div>
                <div className="flex items-center justify-between text-sm font-semibold text-[#171918] pt-1">
                  <span>ยอดรวมสุทธิ</span>
                  <span className="font-mono tabular-nums text-[#068448]">{formatBaht(order.total)}</span>
                </div>
              </div>
            ) : (
              <div className="py-2.5 flex items-center justify-between text-sm font-semibold text-[#171918] border-b border-[#e4e6e1]">
                <span>ยอดรวมสุทธิ</span>
                <span className="font-mono tabular-nums text-[#068448]">{formatBaht(order.total)}</span>
              </div>
            )}
            {order.note && (
              <p className="text-xs text-[#5c635f] mt-2 leading-relaxed">
                หมายเหตุ: <span className="text-[#171918]">{order.note}</span>
              </p>
            )}
            {order.rider?.status === 'accepted' && (
              <div className="mt-2.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <span className="font-semibold">ไรเดอร์ผู้จัดส่ง:</span>{' '}
                <span>{order.rider.riderName}</span> ·{' '}
                <span className="font-mono">{formatPhone(order.rider.riderPhone)}</span>
              </div>
            )}
          </div>

          {/* 2. Payment Slip Upload (when pending payment) */}
          {order.status === 'pending_payment' && onSubmitPaymentSlip && (
            <div ref={slipSectionRef} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#171918]">
                  แนบสลิปโอนเงิน <span className="text-red-600">*</span>
                </label>
                {slipFileName && (
                  <span className="text-[11px] text-[#5c635f] truncate max-w-[160px]">
                    {slipFileName}
                  </span>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSelectSlip}
                className="hidden"
              />

              {slipDataUrl ? (
                <div className="relative rounded-md border border-[#c6e4d3] bg-[#f6fbf8] p-2.5 space-y-2">
                  <img
                    src={slipDataUrl}
                    alt="ตัวอย่างสลิปโอนเงิน"
                    className="w-full max-h-56 object-contain rounded bg-white border border-[#e4e6e1]"
                  />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[#068448] font-medium hover:underline cursor-pointer py-1"
                    >
                      เปลี่ยนรูปสลิป
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlipDataUrl(null);
                        setSlipFileName('');
                      }}
                      className="inline-flex items-center gap-1 text-[#5c635f] hover:text-red-600 cursor-pointer py-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบ</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`w-full py-5 px-4 border-2 border-dashed rounded-md flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer ${
                    slipError
                      ? 'border-red-500 bg-red-50 hover:bg-red-100/70'
                      : 'border-[#068448]/60 bg-[#f6fbf8] hover:bg-[#eaf5ef]'
                  }`}
                >
                  <ImagePlus className={`w-5 h-5 ${slipError ? 'text-red-600' : 'text-[#068448]'}`} />
                  <span className={`text-xs font-medium ${slipError ? 'text-red-700' : 'text-[#068448]'}`}>
                    เลือกรูปสลิปโอนเงินจากเครื่อง
                  </span>
                  <span className="text-[11px] text-[#5c635f]">
                    รองรับ PNG, JPG, WEBP (ไม่เกิน 5 MB)
                  </span>
                </button>
              )}

              {slipError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{slipError}</span>
                </div>
              )}
            </div>
          )}

          {/* 3. Saved Payment Slip Preview (after payment submitted) */}
          {order.paymentSlipUrl && (
            <div className="space-y-2 rounded-md border border-[#c6e4d3] bg-[#f6fbf8] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#068448]">
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span>สลิปโอนเงินที่แนบไว้</span>
                </span>
                <a
                  href={order.paymentSlipUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#068448] font-medium hover:underline"
                >
                  <span>เปิดขนาดเต็ม</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              <img
                src={order.paymentSlipUrl}
                alt={`สลิปโอนเงินออเดอร์ ${order.orderId}`}
                className="w-full max-h-60 object-contain rounded bg-white border border-[#e4e6e1]"
              />
              {order.paidAt && (
                <p className="text-[11px] text-[#5c635f]">
                  แจ้งชำระเงินเมื่อ {formatThaiDateTime(order.paidAt)}
                </p>
              )}
            </div>
          )}

          {/* 4. Delivery Info */}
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
                href={googleMapsUrl(order.delivery.lat, order.delivery.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#068448] hover:underline pt-0.5"
              >
                <MapPin className="w-3 h-3" />
                <span>เปิดใน Google Maps</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          )}

          {/* 5. Saved Delivery Proof Preview (after order marked completed) */}
          {order.deliveryProofUrl && (
            <div className="space-y-2 rounded-md border border-[#c6e4d3] bg-[#f6fbf8] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#068448]">
                  <Camera className="w-3.5 h-3.5" />
                  <span>หลักฐานการจัดส่ง</span>
                </span>
                <a
                  href={order.deliveryProofUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#068448] font-medium hover:underline"
                >
                  <span>เปิดขนาดเต็ม</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
              <img
                src={order.deliveryProofUrl}
                alt={`หลักฐานการจัดส่งออเดอร์ ${order.orderId}`}
                className="w-full max-h-60 object-contain rounded bg-white border border-[#e4e6e1]"
              />
              {order.deliveredAt && (
                <p className="text-[11px] text-[#5c635f]">
                  จัดส่งสำเร็จเมื่อ {formatThaiDateTime(order.deliveredAt)}
                </p>
              )}
            </div>
          )}

          {/* 6. PromptPay QR frame (Bottom) */}
          <div className="flex flex-col items-center text-center bg-[#f8f8f6] border border-[#e4e6e1] rounded-md p-4 sm:p-5">
            <div className="w-full max-w-[260px] rounded-lg overflow-hidden border border-[#113d76]/25 bg-white shadow-sm">
              <ThaiQrPaymentHeader />
              <div className="p-3 sm:p-4 flex flex-col items-center">
                <img
                  src={qrSrc}
                  alt={`PromptPay QR ยอด ${order.total} บาท`}
                  className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
                />
                <p className="text-xl sm:text-2xl font-mono font-semibold text-[#171918] tabular-nums mt-2">
                  {formatBaht(order.total)}
                </p>
                <p className="text-xs text-[#5c635f] mt-1 font-mono">
                  PromptPay: {formatPromptPay(order.promptpayId)}
                </p>
              </div>
            </div>
            <p className="text-xs text-[#5c635f] mt-3 max-w-[260px]">
              สแกน QR ด้วยแอปธนาคารใดก็ได้ ยอดเงินจะกรอกให้อัตโนมัติ
            </p>
          </div>
        </div>

        {/* Actions */}
        {order.status === 'pending_payment' && onSubmitPaymentSlip && (
          <div className="px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#e4e6e1] bg-[#f8f8f6] space-y-2.5 shrink-0">
            {slipError && (
              <div
                role="alert"
                className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{slipError}</span>
              </div>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmPayment()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'กำลังบันทึกสลิป...' : 'แจ้งชำระเงินแล้ว'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
