import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { Cart, Shop } from '../types';
import { formatBaht, formatPromptPay } from '../lib/format';
import { FoodImage } from './FoodImage';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: Cart | null;
  shop?: Shop;
  busy: boolean;
  onUpdateQty: (itemId: string, qty: number) => void;
  onClearCart: () => void;
  onCheckout: (note: string) => Promise<void>;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  shop,
  busy,
  onUpdateQty,
  onClearCart,
  onCheckout,
}: CartDrawerProps) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const items = cart?.items || [];
  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);

  async function handleCheckout() {
    setError(null);
    try {
      await onCheckout(note);
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างคำสั่งซื้อได้');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="ตะกร้าสินค้า">
      <div
        className="fixed inset-0 bg-black/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-[#e4e6e1] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#e4e6e1]">
          <div>
            <h2 className="text-lg font-semibold text-[#171918]">ตะกร้าของฉัน</h2>
            <p className="text-xs text-[#5c635f] mt-0.5">
              {shop ? `${shop.name} · PromptPay ${formatPromptPay(shop.promptpayId)}` : `${itemCount} รายการ`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-md text-[#5c635f] hover:text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer"
            aria-label="ปิดตะกร้า"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-[#9aa29d] mb-3" strokeWidth={1.5} />
              <p className="text-base font-medium text-[#171918]">ตะกร้าของคุณยังว่างอยู่</p>
              <p className="text-sm text-[#5c635f] mt-1 max-w-[240px]">
                เลือกเมนูอาหารจากร้านค้าเพื่อสร้าง PromptPay QR และสั่งซื้อได้เลย
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors cursor-pointer"
              >
                เลือกดูเมนูอาหาร
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <ul className="divide-y divide-[#e4e6e1]">
                {items.map((item) => (
                  <li key={item.itemId} className="py-4 first:pt-0 flex gap-3.5">
                    <FoodImage
                      src={item.photoUrl}
                      alt={item.name}
                      className="w-18 h-14 rounded-md shrink-0 bg-[#f1f2ee]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[#171918] leading-snug">{item.name}</p>
                        <p className="text-sm font-semibold text-[#171918] tabular-nums shrink-0">
                          {formatBaht(item.price * item.qty)}
                        </p>
                      </div>
                      <p className="text-xs text-[#5c635f] mt-0.5 tabular-nums">
                        {formatBaht(item.price)} / ที่
                      </p>
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.itemId, item.qty - 1)}
                          className="w-7 h-7 flex items-center justify-center rounded border border-[#e4e6e1] text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer"
                          aria-label={`ลดจำนวน ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-medium tabular-nums">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.itemId, item.qty + 1)}
                          className="w-7 h-7 flex items-center justify-center rounded border border-[#e4e6e1] text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer"
                          aria-label={`เพิ่มจำนวน ${item.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.itemId, 0)}
                          className="ml-auto text-xs text-[#5c635f] hover:text-red-600 flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <label htmlFor="order-note" className="block text-xs font-medium text-[#171918] mb-1.5">
                  หมายเหตุถึงร้านค้า (ไม่บังคับ)
                </label>
                <textarea
                  id="order-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น เผ็ดน้อย ไม่ใส่ผักชี แยกน้ำแกง"
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm text-[#171918] placeholder:text-[#8b928d] focus:outline-none focus:border-[#068448] resize-none"
                />
              </div>

              {error && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-[#e4e6e1] px-6 py-5 bg-[#f8f8f6] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#5c635f]">
                <span>จำนวนทั้งหมด</span>
                <span className="tabular-nums">{itemCount} ที่</span>
              </div>
              <div className="flex items-center justify-between text-base font-semibold text-[#171918] pt-1">
                <span>ยอดรวมชำระ (PromptPay)</span>
                <span className="font-mono tabular-nums text-lg">{formatBaht(total)}</span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleCheckout}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'กำลังสร้าง PromptPay QR...' : 'ยืนยันคำสั่งซื้อและสร้าง PromptPay QR'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onClearCart}
                className="w-full py-2 text-xs font-medium text-[#5c635f] hover:text-red-600 transition-colors cursor-pointer"
              >
                ล้างตะกร้าสินค้า
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
