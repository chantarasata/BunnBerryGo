import { useEffect, useMemo, useState } from 'react';
import { Clock, ExternalLink, MapPin, Minus, Phone, Plus, ShoppingBag, Trash2, UserCheck, X, Zap } from 'lucide-react';
import type { Cart, CustomerProfile, DeliveryType, OrderDeliverySnapshot, Shop } from '../types';
import { formatBaht, formatPhone, formatPromptPay, googleMapsUrl } from '../lib/format';
import {
  INSTANT_BASE_FEE,
  INSTANT_BASE_KM,
  INSTANT_EXTRA_FEE_PER_KM,
  PREORDER_SHIPPING_FEE,
  PREORDER_SLOTS,
  computeShipping,
  getEffectivePreorderSlots,
  type PreorderSlot,
} from '../lib/shipping';
import { FoodImage } from './FoodImage';
import { MapLocationPicker } from './MapLocationPicker';
import { getShopOpenState } from '../lib/shopHours';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: Cart | null;
  shop?: Shop;
  busy: boolean;
  customer: CustomerProfile | null;
  onUpdateQty: (itemId: string, qty: number) => void;
  onClearCart: () => void;
  onCheckout: (payload: {
    note: string;
    delivery: Omit<OrderDeliverySnapshot, 'userId'>;
    deliveryType: DeliveryType;
    deliverySlot: string | null;
    saveAsAddress: boolean;
    setAsDefault: boolean;
  }) => Promise<void>;
}

const DEFAULT_LAT = 13.7563;
const DEFAULT_LNG = 100.5018;
const PRESET_LABELS = ['บ้าน', 'ที่ทำงาน', 'คอนโด'];

export function CartDrawer({
  open,
  onClose,
  cart,
  shop,
  busy,
  customer,
  onUpdateQty,
  onClearCart,
  onCheckout,
}: CartDrawerProps) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('preorder');
  const [deliverySlot, setDeliverySlot] = useState<string>(PREORDER_SLOTS[0]);

  // Address mode: 'saved' uses selected saved address, 'new' shows inline map form
  const [addressMode, setAddressMode] = useState<'saved' | 'new'>('saved');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [overridePhone, setOverridePhone] = useState('');
  const [overrideName, setOverrideName] = useState('');

  // New / one-time delivery address form
  const [newLabel, setNewLabel] = useState('บ้าน');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddressText, setNewAddressText] = useState('');
  const [newLandmark, setNewLandmark] = useState('');
  const [newLat, setNewLat] = useState(DEFAULT_LAT);
  const [newLng, setNewLng] = useState(DEFAULT_LNG);
  const [saveAsAddress, setSaveAsAddress] = useState(true);
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [showChangePanel, setShowChangePanel] = useState(false);

  const defaultAddress = useMemo(() => {
    if (!customer || customer.addresses.length === 0) return null;
    return (
      customer.addresses.find((a) => a.addressId === customer.defaultAddressId) ||
      customer.addresses[0]
    );
  }, [customer]);

  // Synchronize default values automatically for returning customers
  useEffect(() => {
    if (customer && customer.addresses.length > 0) {
      const def =
        customer.addresses.find((a) => a.addressId === customer.defaultAddressId) ||
        customer.addresses[0];
      setAddressMode('saved');
      setSelectedAddressId(def.addressId);
      setOverrideName(customer.name || '');
      setOverridePhone(def.phone || customer.phone || '');
      setNewName(customer.name || '');
      setNewPhone(customer.phone || '');
      setShowChangePanel(false);
      setSetAsDefault(false);
    } else {
      setAddressMode('new');
      setSelectedAddressId('');
      setNewName(customer?.name || '');
      setNewPhone(customer?.phone || '');
      setOverrideName(customer?.name || '');
      setOverridePhone(customer?.phone || '');
      setShowChangePanel(true);
      setSetAsDefault(true);
    }
  }, [customer]);

  const allowPreorder = shop?.allowPreorder !== false;
  const allowInstant = shop?.allowInstant !== false;
  const shopOpenState = getShopOpenState(shop);
  const availablePreorderSlots = useMemo(
    () => getEffectivePreorderSlots(shop?.preorderSlots),
    [shop?.preorderSlots]
  );

  useEffect(() => {
    if (deliveryType === 'preorder' && !allowPreorder && allowInstant) {
      setDeliveryType('instant');
    } else if (deliveryType === 'instant' && !allowInstant && allowPreorder) {
      setDeliveryType('preorder');
    }
  }, [allowPreorder, allowInstant, deliveryType, shop?.shopId]);

  useEffect(() => {
    if (!availablePreorderSlots.includes(deliverySlot as PreorderSlot)) {
      setDeliverySlot(availablePreorderSlots[0] || PREORDER_SLOTS[0]);
    }
  }, [availablePreorderSlots, deliverySlot]);

  if (!open) return null;

  const items = cart?.items || [];
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);

  const selectedAddress =
    customer?.addresses.find((a) => a.addressId === selectedAddressId) || defaultAddress;

  const activeCustomerLat =
    addressMode === 'saved' && selectedAddress ? selectedAddress.lat : newLat;
  const activeCustomerLng =
    addressMode === 'saved' && selectedAddress ? selectedAddress.lng : newLng;

  const shippingPreview = computeShipping({
    deliveryType,
    deliverySlot: deliveryType === 'preorder' ? deliverySlot : null,
    shopLat: shop?.lat,
    shopLng: shop?.lng,
    customerLat: activeCustomerLat,
    customerLng: activeCustomerLng,
  });

  const grandTotal = subtotal + shippingPreview.shippingFee;

  async function handleCheckout() {
    setError(null);

    if (!shopOpenState.isOpen) {
      setError(`ร้านค้าปิดทำการในขณะนี้ (${shopOpenState.label}) · ${shopOpenState.scheduleText}`);
      return;
    }
    if (deliveryType === 'preorder' && !allowPreorder) {
      setError('ร้านนี้ปิดให้บริการจัดส่งแบบพรีออเดอร์ชั่วคราว');
      return;
    }
    if (deliveryType === 'preorder' && !availablePreorderSlots.includes(deliverySlot as PreorderSlot)) {
      setError('ช่วงเวลาพรีออเดอร์ที่เลือกปิดรับแล้ว กรุณาเลือกช่วงเวลาอื่น');
      return;
    }
    if (deliveryType === 'instant' && !allowInstant) {
      setError('ร้านนี้ปิดให้บริการจัดส่งทันทีชั่วคราว');
      return;
    }

    let delivery: Omit<OrderDeliverySnapshot, 'userId'>;
    let shouldSaveAddress = false;
    let shouldSetDefault = false;

    if (addressMode === 'saved' && selectedAddress) {
      const phone = (overridePhone || selectedAddress.phone || customer?.phone || '').replace(
        /[^\d+]/g,
        ''
      );
      if (phone.length < 9) {
        setError('กรุณาระบุเบอร์โทรศัพท์ติดต่อที่ถูกต้อง');
        return;
      }
      delivery = {
        customerName: (overrideName || customer?.name || 'ลูกค้า').trim(),
        phone,
        addressLabel: selectedAddress.label,
        addressText: selectedAddress.addressText,
        landmark: selectedAddress.landmark || '',
        lat: selectedAddress.lat,
        lng: selectedAddress.lng,
      };
    } else {
      const cleanPhone = newPhone.replace(/[^\d+]/g, '');
      if (!newName.trim()) {
        setError('กรุณากรอกชื่อผู้รับอาหาร');
        return;
      }
      if (cleanPhone.length < 9) {
        setError('กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง (อย่างน้อย 9 หลัก)');
        return;
      }
      if (!newAddressText.trim()) {
        setError('กรุณากรอกที่อยู่จัดส่ง หรือปักหมุดบนแผนที่');
        return;
      }
      delivery = {
        customerName: newName.trim(),
        phone: cleanPhone,
        addressLabel: newLabel.trim() || 'ที่อยู่ใหม่',
        addressText: newAddressText.trim(),
        landmark: newLandmark.trim(),
        lat: newLat,
        lng: newLng,
      };
      shouldSaveAddress = saveAsAddress;
      shouldSetDefault = saveAsAddress && setAsDefault;
    }

    try {
      await onCheckout({
        note,
        delivery,
        deliveryType,
        deliverySlot: deliveryType === 'preorder' ? deliverySlot : null,
        saveAsAddress: shouldSaveAddress,
        setAsDefault: shouldSetDefault,
      });
      setNote('');
      setNewAddressText('');
      setNewLandmark('');
      setShowChangePanel(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างคำสั่งซื้อได้');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-white w-full h-[100dvh] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="ตะกร้าสินค้า"
    >
      {/* Header */}
      <div className="border-b border-[#e4e6e1] bg-white shrink-0">
        <div className="max-w-3xl mx-auto w-full flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-[#171918]">ตะกร้าของฉัน</h2>
            <p className="text-xs text-[#5c635f] mt-0.5 truncate">
              {shop
                ? `${shop.name} · PromptPay ${formatPromptPay(shop.promptpayId)}`
                : `${itemCount} รายการ`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-md text-[#5c635f] hover:text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer"
            aria-label="ปิดตะกร้า"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="max-w-3xl mx-auto w-full h-full">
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
            <div className="space-y-6 pb-4">
              {!shopOpenState.isOpen && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 space-y-0.5">
                  <p className="font-semibold">ร้านค้าปิดทำการในขณะนี้ ({shopOpenState.label})</p>
                  <p>เวลาเปิดทำการ: {shopOpenState.scheduleText}</p>
                </div>
              )}
              {/* Cart items */}
              <ul className="divide-y divide-[#e4e6e1]">
                {items.map((item) => (
                  <li key={item.itemId} className="py-3.5 first:pt-0 flex gap-3.5">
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
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.itemId, item.qty - 1)}
                          className="w-7 h-7 flex items-center justify-center rounded border border-[#e4e6e1] text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer"
                          aria-label={`ลดจำนวน ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-medium tabular-nums">
                          {item.qty}
                        </span>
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

              {/* Delivery Mode & Shipping Fee Selector */}
              <section className="pt-4 border-t border-[#e4e6e1] space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#171918]">รูปแบบการจัดส่ง &amp; ค่าขนส่ง</h3>
                  <p className="text-[11px] text-[#5c635f]">
                    เลือกระหว่างพรีออเดอร์ (ส่งตามรอบเวลา) หรือส่งทันที (คิดตามระยะทางจากร้าน)
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!allowPreorder}
                    onClick={() => {
                      if (!allowPreorder) return;
                      setDeliveryType('preorder');
                    }}
                    className={`p-3 rounded-md border text-left transition-colors space-y-1 ${
                      !allowPreorder
                        ? 'border-[#e4e6e1] bg-[#f8f8f6] opacity-60 cursor-not-allowed'
                        : deliveryType === 'preorder'
                        ? 'border-[#068448] bg-[#f3faf6] cursor-pointer'
                        : 'border-[#e4e6e1] bg-white hover:border-[#b9c0bc] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold text-[#171918]">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className={`w-3.5 h-3.5 ${allowPreorder && deliveryType === 'preorder' ? 'text-[#068448]' : 'text-[#5c635f]'}`} />
                        <span>พรีออเดอร์</span>
                      </span>
                      {!allowPreorder && (
                        <span className="text-[10px] font-medium text-[#5c635f]">ปิดรับ</span>
                      )}
                    </div>
                    <p className={`font-mono text-sm font-semibold tabular-nums ${allowPreorder ? 'text-[#068448]' : 'text-[#5c635f]'}`}>
                      {formatBaht(PREORDER_SHIPPING_FEE)}
                    </p>
                    <p className="text-[11px] text-[#5c635f] leading-snug">
                      {allowPreorder ? 'คงที่ต่อออเดอร์ · เลือกรอบเวลาได้' : 'ร้านปิดรับชั่วคราว'}
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={!allowInstant}
                    onClick={() => {
                      if (!allowInstant) return;
                      setDeliveryType('instant');
                    }}
                    className={`p-3 rounded-md border text-left transition-colors space-y-1 ${
                      !allowInstant
                        ? 'border-[#e4e6e1] bg-[#f8f8f6] opacity-60 cursor-not-allowed'
                        : deliveryType === 'instant'
                        ? 'border-[#068448] bg-[#f3faf6] cursor-pointer'
                        : 'border-[#e4e6e1] bg-white hover:border-[#b9c0bc] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold text-[#171918]">
                      <span className="inline-flex items-center gap-1.5">
                        <Zap className={`w-3.5 h-3.5 ${allowInstant && deliveryType === 'instant' ? 'text-[#068448]' : 'text-[#5c635f]'}`} />
                        <span>ส่งทันที</span>
                      </span>
                      {!allowInstant && (
                        <span className="text-[10px] font-medium text-[#5c635f]">ปิดรับ</span>
                      )}
                    </div>
                    <p className={`font-mono text-sm font-semibold tabular-nums ${allowInstant ? 'text-[#068448]' : 'text-[#5c635f]'}`}>
                      {allowInstant && deliveryType === 'instant'
                        ? formatBaht(shippingPreview.shippingFee)
                        : `เริ่มต้น ${formatBaht(INSTANT_BASE_FEE)}`}
                    </p>
                    <p className="text-[11px] text-[#5c635f] leading-snug">
                      {allowInstant
                        ? `${INSTANT_BASE_KM} กม.แรก ${INSTANT_BASE_FEE} บ. · ถัดไป ${INSTANT_EXTRA_FEE_PER_KM} บ./กม.`
                        : 'ร้านปิดรับชั่วคราว'}
                    </p>
                  </button>
                </div>

                {deliveryType === 'preorder' ? (
                  <div className="rounded-md border border-[#e4e6e1] bg-[#f8f8f6] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[#171918]">เลือกรอบเวลาจัดส่ง (พรีออเดอร์)</p>
                      <span className="text-[11px] text-[#5c635f]">
                        เปิดรับ {availablePreorderSlots.length} ช่วงเวลา
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {availablePreorderSlots.map((slot) => {
                        const selected = deliverySlot === slot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setDeliverySlot(slot)}
                            className={`py-2 px-2.5 rounded border text-xs font-medium font-mono tabular-nums transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#068448] bg-[#eaf5ef] text-[#068448]'
                                : 'border-[#e4e6e1] bg-white text-[#171918] hover:border-[#b9c0bc]'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-[#c6e4d3] bg-[#f6fbf8] p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#171918] font-medium">ระยะทางโดยประมาณจากร้าน</span>
                      <span className="font-mono font-semibold text-[#171918] tabular-nums">
                        {shippingPreview.distanceKm?.toFixed(1)} กม.
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5c635f]">
                      {shippingPreview.extraKm > 0
                        ? `คิดค่าส่ง ${INSTANT_BASE_KM} กม.แรก ${INSTANT_BASE_FEE} บาท + ส่วนเกิน ${shippingPreview.extraKm} กม. (${shippingPreview.extraKm * INSTANT_EXTRA_FEE_PER_KM} บาท) = ${shippingPreview.shippingFee} บาท`
                        : `ไม่เกิน ${INSTANT_BASE_KM} กม.แรก คิดค่าขนส่งเหมาจ่าย ${INSTANT_BASE_FEE} บาท`}
                    </p>
                    <p className="text-[11px] text-[#5c635f]">
                      ปรับหมุดที่อยู่จัดส่งด้านล่างเพื่อคำนวณระยะทางใหม่ได้ทันที
                    </p>
                  </div>
                )}
              </section>

              {/* Delivery Info (linked silently to LINE UID) */}
              <section className="pt-4 border-t border-[#e4e6e1] space-y-3.5">
                <div>
                  <h3 className="text-sm font-semibold text-[#171918]">ข้อมูลจัดส่ง</h3>
                  <p className="text-[11px] text-[#5c635f]">
                    ลูกค้าเดิมระบบจะดึงที่อยู่และเบอร์โทรเริ่มต้นให้อัตโนมัติก่อนจ่ายเงิน
                  </p>
                </div>

                {/* Returning customer autofill card */}
                {customer && selectedAddress && addressMode === 'saved' && (
                  <div className="rounded-md border border-[#c6e4d3] bg-[#f3faf6] p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#068448]">
                        <UserCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          ใช้ข้อมูลเดิม · {selectedAddress.label}
                          {selectedAddress.addressId === customer.defaultAddressId
                            ? ' (ค่าเริ่มต้น)'
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowChangePanel((v) => !v)}
                        className="text-xs font-medium text-[#068448] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        {showChangePanel ? 'ซ่อนตัวเลือก' : 'เปลี่ยน / เพิ่มที่อยู่ใหม่'}
                      </button>
                    </div>
                    <div className="text-xs text-[#171918] space-y-1">
                      <p className="font-medium">{overrideName || customer.name || 'ผู้รับ'}</p>
                      <p className="flex items-center gap-1.5 text-[#171918]">
                        <Phone className="w-3 h-3 text-[#5c635f] shrink-0" />
                        <span className="font-mono tabular-nums">
                          {formatPhone(overridePhone || selectedAddress.phone || customer.phone)}
                        </span>
                      </p>
                      <p className="text-[#5c635f] leading-relaxed">
                        {selectedAddress.addressText}
                        {selectedAddress.landmark ? ` (${selectedAddress.landmark})` : ''}
                      </p>
                      <a
                        href={googleMapsUrl(selectedAddress.lat, selectedAddress.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#068448] hover:underline pt-0.5"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>เปิดใน Google Maps</span>
                        <span className="font-mono tabular-nums text-[#5c635f]">
                          ({selectedAddress.lat.toFixed(5)}, {selectedAddress.lng.toFixed(5)})
                        </span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                )}

                {/* Switch saved address OR add new delivery address */}
                {(showChangePanel || !customer || customer.addresses.length === 0) && (
                  <div className="rounded-md border border-[#e4e6e1] bg-[#f8f8f6] p-3.5 space-y-3">
                    {customer && customer.addresses.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#eceee9] rounded-md text-xs">
                        <button
                          type="button"
                          onClick={() => setAddressMode('saved')}
                          className={`py-1.5 rounded font-medium cursor-pointer transition-colors ${
                            addressMode === 'saved'
                              ? 'bg-white text-[#171918] shadow-sm'
                              : 'text-[#5c635f]'
                          }`}
                        >
                          เลือกที่อยู่ที่บันทึกไว้
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddressMode('new')}
                          className={`py-1.5 rounded font-medium cursor-pointer transition-colors ${
                            addressMode === 'new'
                              ? 'bg-white text-[#171918] shadow-sm'
                              : 'text-[#5c635f]'
                          }`}
                        >
                          เพิ่มที่อยู่จัดส่งใหม่
                        </button>
                      </div>
                    )}

                    {addressMode === 'saved' && customer && customer.addresses.length > 0 ? (
                      <div className="space-y-2">
                        {customer.addresses.map((addr) => {
                          const active = addr.addressId === selectedAddress?.addressId;
                          return (
                            <label
                              key={addr.addressId}
                              className={`flex items-start gap-2.5 p-2.5 rounded-md border bg-white cursor-pointer transition-colors ${
                                active ? 'border-[#068448]' : 'border-[#e4e6e1] hover:border-[#b9c0bc]'
                              }`}
                            >
                              <input
                                type="radio"
                                name="savedAddress"
                                checked={active}
                                onChange={() => {
                                  setSelectedAddressId(addr.addressId);
                                  setOverridePhone(addr.phone || customer.phone || '');
                                }}
                                className="mt-0.5 accent-[#068448]"
                              />
                              <div className="text-xs flex-1 min-w-0">
                                <p className="font-medium text-[#171918]">
                                  {addr.label}
                                  {addr.addressId === customer.defaultAddressId && (
                                    <span className="ml-1.5 text-[11px] font-normal text-[#068448]">
                                      · ค่าเริ่มต้น
                                    </span>
                                  )}
                                </p>
                                <p className="text-[#5c635f] mt-0.5 leading-snug">
                                  {addr.addressText}
                                </p>
                                <p className="font-mono text-[11px] text-[#5c635f] mt-0.5">
                                  โทร {formatPhone(addr.phone || customer.phone)}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                        <div className="pt-1">
                          <label className="block text-[11px] font-medium text-[#5c635f] mb-1">
                            เบอร์โทรสำหรับออเดอร์นี้
                          </label>
                          <input
                            type="tel"
                            value={overridePhone}
                            onChange={(e) => setOverridePhone(e.target.value)}
                            placeholder="0812345678"
                            className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-[#068448]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs font-medium text-[#171918]">
                          {customer && customer.addresses.length > 0
                            ? 'กรอกที่อยู่จัดส่งใหม่และปักหมุดบนแผนที่ (ฟรี)'
                            : 'กรอกชื่อ เบอร์โทร และปักหมุดที่อยู่จัดส่งสำหรับบัญชีของคุณ'}
                        </p>

                        <div className="flex items-center gap-1.5">
                          {PRESET_LABELS.map((lbl) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => setNewLabel(lbl)}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                                newLabel === lbl
                                  ? 'bg-[#eaf5ef] border-[#068448] text-[#068448]'
                                  : 'bg-white border-[#e4e6e1] text-[#5c635f]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                          <input
                            type="text"
                            value={newLabel}
                            onChange={(e) => setNewLabel(e.target.value)}
                            placeholder="ชื่อสถานที่"
                            className="flex-1 min-w-0 rounded border border-[#e4e6e1] bg-white px-2.5 py-1 text-xs focus:outline-none focus:border-[#068448]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-[#5c635f] mb-1">
                              ชื่อผู้รับ
                            </label>
                            <input
                              type="text"
                              value={newName}
                              onChange={(e) => setNewName(e.target.value)}
                              placeholder="เช่น คุณสมหญิง"
                              className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#068448]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#5c635f] mb-1">
                              เบอร์โทรศัพท์
                            </label>
                            <input
                              type="tel"
                              value={newPhone}
                              onChange={(e) => setNewPhone(e.target.value)}
                              placeholder="0812345678"
                              className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-[#068448]"
                            />
                          </div>
                        </div>

                        <MapLocationPicker
                          lat={newLat}
                          lng={newLng}
                          heightClass="h-48"
                          onChange={({ lat: nextLat, lng: nextLng, suggestedAddress }) => {
                            setNewLat(nextLat);
                            setNewLng(nextLng);
                            if (suggestedAddress && !newAddressText.trim()) {
                              setNewAddressText(suggestedAddress);
                            }
                          }}
                        />

                        <div>
                          <label className="block text-[11px] font-medium text-[#5c635f] mb-1">
                            รายละเอียดที่อยู่ (บ้านเลขที่ / ซอย / อาคาร)
                          </label>
                          <textarea
                            rows={2}
                            value={newAddressText}
                            onChange={(e) => setNewAddressText(e.target.value)}
                            placeholder="บ้านเลขที่ ซอย ถนน แขวง/ตำบล เขต/อำเภอ"
                            className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#068448] resize-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#5c635f] mb-1">
                            จุดสังเกต / คำแนะนำคนส่ง (ไม่บังคับ)
                          </label>
                          <input
                            type="text"
                            value={newLandmark}
                            onChange={(e) => setNewLandmark(e.target.value)}
                            placeholder="เช่น ประตูรั้วสีขาว ฝากป้อมยาม"
                            className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#068448]"
                          />
                        </div>

                        <div className="space-y-1.5 pt-0.5 text-xs text-[#171918]">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveAsAddress}
                              onChange={(e) => setSaveAsAddress(e.target.checked)}
                              className="accent-[#068448]"
                            />
                            <span>บันทึกที่อยู่นี้ไว้สำหรับครั้งถัดไป</span>
                          </label>
                          {saveAsAddress && (
                            <label className="flex items-center gap-2 pl-5 text-[#5c635f] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={setAsDefault}
                                onChange={(e) => setSetAsDefault(e.target.checked)}
                                className="accent-[#068448]"
                              />
                              <span>ตั้งเป็นที่อยู่เริ่มต้น</span>
                            </label>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              <div className="pt-1">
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
      </div>

      {/* Footer */}
      {items.length > 0 && (
        <div className="border-t border-[#e4e6e1] bg-[#f8f8f6] shrink-0">
          <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#5c635f]">
                <span>ค่าอาหาร ({itemCount} ที่)</span>
                <span className="font-mono tabular-nums">{formatBaht(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-[#5c635f]">
                <span className="truncate pr-2">
                  ค่าขนส่ง (
                  {deliveryType === 'preorder'
                    ? `พรีออเดอร์ ${deliverySlot}`
                    : `ส่งทันที · ${shippingPreview.distanceKm?.toFixed(1)} กม.`}
                  )
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {formatBaht(shippingPreview.shippingFee)}
                </span>
              </div>
              <div className="flex items-center justify-between text-base font-semibold text-[#171918] pt-1.5 border-t border-[#e4e6e1]">
                <span>ยอดรวมชำระ (PromptPay)</span>
                <span className="font-mono tabular-nums text-lg text-[#068448]">
                  {formatBaht(grandTotal)}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={busy || !shopOpenState.isOpen}
                onClick={handleCheckout}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {!shopOpenState.isOpen
                  ? `ร้านปิดทำการ (${shopOpenState.label})`
                  : busy
                  ? 'กำลังสร้าง PromptPay QR...'
                  : 'ยืนยันคำสั่งซื้อและสร้าง PromptPay QR'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onClearCart}
                className="w-full py-1.5 text-xs font-medium text-[#5c635f] hover:text-red-600 transition-colors cursor-pointer"
              >
                ล้างตะกร้าสินค้า
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
