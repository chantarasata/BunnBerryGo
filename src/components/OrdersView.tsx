import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  MapPin,
  Pencil,
  Phone,
  Plus,
  QrCode,
  Receipt,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { CustomerProfile, Order, OrderStatus, SavedAddress } from '../types';
import { api } from '../lib/api';
import {
  formatBaht,
  formatPhone,
  formatPromptPay,
  formatThaiDateTime,
  googleMapsUrl,
  orderStatusMeta,
} from '../lib/format';
import { deliveryTypeLabel } from '../lib/shipping';
import { MapLocationPicker } from './MapLocationPicker';

interface OrdersViewProps {
  orders: Order[];
  activeUserId: string;
  customer: CustomerProfile | null;
  onCustomerUpdated: (customer: CustomerProfile) => void;
  onOpenQr: (order: Order) => void;
  onStartOrdering: () => void;
}

const DEFAULT_LAT = 13.7563;
const DEFAULT_LNG = 100.5018;
const PRESET_LABELS = ['บ้าน', 'ที่ทำงาน', 'คอนโด'];

export function OrdersView({
  orders,
  activeUserId,
  customer,
  onCustomerUpdated,
  onOpenQr,
  onStartOrdering,
}: OrdersViewProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');

  // Profile register / edit form
  const hasRegisteredProfile = Boolean(customer && (customer.name || customer.phone));
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Address modal (create / edit)
  const [showAddrModal, setShowAddrModal] = useState(false);
  const [editingAddr, setEditingAddr] = useState<SavedAddress | null>(null);
  const [addrLabel, setAddrLabel] = useState('บ้าน');
  const [addrText, setAddrText] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrLat, setAddrLat] = useState(DEFAULT_LAT);
  const [addrLng, setAddrLng] = useState(DEFAULT_LNG);
  const [addrDefault, setAddrDefault] = useState(false);
  const [addrErr, setAddrErr] = useState<string | null>(null);
  const [savingAddr, setSavingAddr] = useState(false);

  useEffect(() => {
    setProfileName(customer?.name || '');
    setProfilePhone(customer?.phone || '');
    setEditingProfile(!customer || (!customer.name && !customer.phone));
    setProfileMsg(null);
    setProfileErr(null);
  }, [customer]);

  const myOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.customerUserId === activeUserId || o.delivery?.userId === activeUserId
      ),
    [orders, activeUserId]
  );

  const baseOrders = scope === 'mine' ? myOrders : orders;
  const filtered = baseOrders.filter((o) => (filter === 'all' ? true : o.status === filter));

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    const cleanPhone = profilePhone.replace(/[^\d+]/g, '');
    if (!profileName.trim()) {
      setProfileErr('กรุณากรอกชื่อ-นามสกุล');
      return;
    }
    if (cleanPhone.length < 9) {
      setProfileErr('กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง (อย่างน้อย 9 หลัก)');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await api.upsertCustomer({
        name: profileName.trim(),
        phone: cleanPhone,
      });
      onCustomerUpdated(updated);
      setEditingProfile(false);
      setProfileMsg('บันทึกข้อมูลลูกค้าเรียบร้อยแล้ว');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'บันทึกข้อมูลลูกค้าไม่สำเร็จ');
    } finally {
      setSavingProfile(false);
    }
  }

  function openAddAddress() {
    setEditingAddr(null);
    setAddrLabel('บ้าน');
    setAddrText('');
    setAddrLandmark('');
    setAddrPhone(customer?.phone || '');
    setAddrLat(DEFAULT_LAT);
    setAddrLng(DEFAULT_LNG);
    setAddrDefault(!customer || customer.addresses.length === 0);
    setAddrErr(null);
    setShowAddrModal(true);
  }

  function openEditAddress(addr: SavedAddress) {
    setEditingAddr(addr);
    setAddrLabel(addr.label);
    setAddrText(addr.addressText);
    setAddrLandmark(addr.landmark || '');
    setAddrPhone(addr.phone || customer?.phone || '');
    setAddrLat(addr.lat);
    setAddrLng(addr.lng);
    setAddrDefault(customer?.defaultAddressId === addr.addressId);
    setAddrErr(null);
    setShowAddrModal(true);
  }

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setAddrErr(null);
    if (!hasRegisteredProfile) {
      setAddrErr('กรุณาบันทึกชื่อและเบอร์โทรศัพท์ด้านบนก่อนเพิ่มที่อยู่');
      return;
    }
    if (!addrText.trim()) {
      setAddrErr('กรุณาระบุรายละเอียดที่อยู่จัดส่ง');
      return;
    }
    setSavingAddr(true);
    try {
      let updated: CustomerProfile;
      if (editingAddr) {
        updated = await api.updateCustomerAddress(editingAddr.addressId, {
          label: addrLabel.trim() || 'ที่อยู่จัดส่ง',
          addressText: addrText.trim(),
          landmark: addrLandmark.trim(),
          phone: addrPhone.trim() || customer?.phone || '',
          lat: addrLat,
          lng: addrLng,
          setDefault: addrDefault,
        });
      } else {
        updated = await api.addCustomerAddress({
          label: addrLabel.trim() || 'ที่อยู่จัดส่ง',
          addressText: addrText.trim(),
          landmark: addrLandmark.trim(),
          phone: addrPhone.trim() || customer?.phone || '',
          lat: addrLat,
          lng: addrLng,
          setDefault: addrDefault,
        });
      }
      onCustomerUpdated(updated);
      setShowAddrModal(false);
    } catch (err) {
      setAddrErr(err instanceof Error ? err.message : 'บันทึกที่อยู่ไม่สำเร็จ');
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleSetDefaultAddress(addressId: string) {
    try {
      const updated = await api.updateCustomerAddress(addressId, { setDefault: true });
      onCustomerUpdated(updated);
    } catch {
      // Ignore transient errors silently
    }
  }

  async function handleDeleteAddress(addressId: string) {
    try {
      const updated = await api.deleteCustomerAddress(addressId);
      onCustomerUpdated(updated);
    } catch {
      // Ignore transient errors silently
    }
  }

  return (
    <div className="space-y-8">
      {/* Customer Profile & Saved Addresses (linked silently to LINE UID) */}
      <section className="bg-white border border-[#e4e6e1] rounded-lg p-6 space-y-5">
        <div className="space-y-1 border-b border-[#e4e6e1] pb-4">
          <div className="flex items-center gap-2 text-[#171918]">
            <UserRound className="w-5 h-5 text-[#068448]" />
            <h2 className="text-lg font-semibold">ข้อมูลลูกค้า &amp; สมุดที่อยู่</h2>
          </div>
          <p className="text-xs text-[#5c635f]">
            ระบบบันทึกข้อมูลบัญชีจาก LINE ให้อัตโนมัติ เมื่อกลับมาสั่งซ้ำจะดึงชื่อ เบอร์โทรศัพท์ และที่อยู่เริ่มต้นให้ทันที
          </p>
        </div>

        {/* Profile info or registration form */}
        {editingProfile || !hasRegisteredProfile ? (
          <form onSubmit={handleSaveProfile} className="space-y-3 bg-[#f8f8f6] border border-[#e4e6e1] rounded-md p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-[#171918]">
                {hasRegisteredProfile ? 'แก้ไขชื่อและเบอร์โทรศัพท์' : 'ลงทะเบียนข้อมูลผู้รับสินค้า'}
              </p>
              {hasRegisteredProfile && (
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="text-xs text-[#5c635f] hover:text-[#171918] cursor-pointer"
                >
                  ยกเลิก
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5c635f] mb-1">
                  ชื่อ-นามสกุลผู้รับ
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="เช่น คุณสมชาย ใจดี"
                  required
                  className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5c635f] mb-1">
                  เบอร์โทรศัพท์ติดต่อเริ่มต้น
                </label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="0812345678"
                  required
                  className="w-full rounded-md border border-[#e4e6e1] bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                />
              </div>
            </div>
            {profileErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5">
                {profileErr}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {savingProfile ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-base font-semibold text-[#171918]">{customer!.name}</p>
              <p className="text-sm text-[#5c635f] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">{formatPhone(customer!.phone)}</span>
                <span>·</span>
                <span>ที่อยู่ที่บันทึกไว้ {customer!.addresses.length} แห่ง</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#171918] border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>แก้ไขชื่อ / เบอร์โทร</span>
              </button>
              <button
                type="button"
                onClick={openAddAddress}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มที่อยู่จัดส่ง</span>
              </button>
            </div>
          </div>
        )}

        {profileMsg && (
          <p className="text-xs text-[#068448] bg-[#eaf5ef] rounded px-3 py-2">{profileMsg}</p>
        )}

        {/* Saved Addresses List */}
        {hasRegisteredProfile && customer && (
          <div className="space-y-3">
            {customer.addresses.length === 0 ? (
              <div className="text-center py-6 border border-dashed border-[#c7ccc8] rounded-md space-y-2">
                <p className="text-sm text-[#5c635f]">ยังไม่มีที่อยู่จัดส่งที่บันทึกไว้</p>
                <button
                  type="button"
                  onClick={openAddAddress}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>ปักหมุดที่อยู่จัดส่งแรกบนแผนที่</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {customer.addresses.map((addr) => {
                  const isDefault = addr.addressId === customer.defaultAddressId;
                  return (
                    <div
                      key={addr.addressId}
                      className={`rounded-md border p-4 flex flex-col justify-between gap-3 ${
                        isDefault
                          ? 'border-[#068448] bg-[#f6fbf8]'
                          : 'border-[#e4e6e1] bg-white'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#171918]">
                            {addr.label}
                            {isDefault && (
                              <span className="ml-2 text-xs font-medium text-[#068448]">
                                · ค่าเริ่มต้น
                              </span>
                            )}
                          </p>
                          <a
                            href={googleMapsUrl(addr.lat, addr.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#068448] hover:underline whitespace-nowrap"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>เปิดใน Google Maps</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                        <p className="text-xs text-[#171918] leading-relaxed">{addr.addressText}</p>
                        {addr.landmark && (
                          <p className="text-xs text-[#5c635f]">จุดสังเกต: {addr.landmark}</p>
                        )}
                        <p className="text-xs font-mono text-[#5c635f] tabular-nums">
                          โทร {formatPhone(addr.phone || customer.phone)} ·{' '}
                          {addr.lat.toFixed(5)}, {addr.lng.toFixed(5)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#e4e6e1] text-xs">
                        {isDefault ? (
                          <span className="inline-flex items-center gap-1 text-[#068448] font-medium">
                            <Check className="w-3.5 h-3.5" />
                            <span>ใช้เป็นค่าเริ่มต้นอัตโนมัติ</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleSetDefaultAddress(addr.addressId)}
                            className="text-[#068448] font-medium hover:underline cursor-pointer"
                          >
                            ตั้งเป็นค่าเริ่มต้น
                          </button>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditAddress(addr)}
                            className="text-[#5c635f] hover:text-[#171918] cursor-pointer"
                            aria-label={`แก้ไขที่อยู่ ${addr.label}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAddress(addr.addressId)}
                            className="text-[#5c635f] hover:text-red-600 cursor-pointer"
                            aria-label={`ลบที่อยู่ ${addr.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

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

      {/* Modal: Add / Edit Delivery Address with Free OpenStreetMap */}
      {showAddrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setShowAddrModal(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveAddress}
            className="relative z-10 w-full max-w-lg bg-white border border-[#e4e6e1] rounded-lg shadow-xl p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#171918]">
                {editingAddr ? 'แก้ไขที่อยู่จัดส่ง' : 'เพิ่มที่อยู่จัดส่งใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddrModal(false)}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {PRESET_LABELS.map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setAddrLabel(lbl)}
                  className={`px-3 py-1 text-xs font-medium rounded border cursor-pointer ${
                    addrLabel === lbl
                      ? 'bg-[#eaf5ef] border-[#068448] text-[#068448]'
                      : 'bg-white border-[#e4e6e1] text-[#5c635f]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <input
                type="text"
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
                placeholder="ชื่อสถานที่"
                className="flex-1 min-w-0 rounded border border-[#e4e6e1] px-2.5 py-1 text-xs focus:outline-none focus:border-[#068448]"
              />
            </div>

            <MapLocationPicker
              lat={addrLat}
              lng={addrLng}
              heightClass="h-56"
              onChange={({ lat: nextLat, lng: nextLng, suggestedAddress }) => {
                setAddrLat(nextLat);
                setAddrLng(nextLng);
                if (suggestedAddress && !addrText.trim()) {
                  setAddrText(suggestedAddress);
                }
              }}
            />

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">
                รายละเอียดที่อยู่ (บ้านเลขที่ / ซอย / อาคาร)
              </label>
              <textarea
                rows={2}
                value={addrText}
                onChange={(e) => setAddrText(e.target.value)}
                placeholder="บ้านเลขที่ ซอย ถนน แขวง/ตำบล เขต/อำเภอ"
                required
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#171918]">
                  จุดสังเกต (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={addrLandmark}
                  onChange={(e) => setAddrLandmark(e.target.value)}
                  placeholder="เช่น ใกล้ป้อมยาม ประตูขาว"
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#171918]">
                  เบอร์โทรสำหรับที่อยู่นี้
                </label>
                <input
                  type="tel"
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value)}
                  placeholder="0812345678"
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#171918] cursor-pointer">
              <input
                type="checkbox"
                checked={addrDefault}
                onChange={(e) => setAddrDefault(e.target.checked)}
                className="accent-[#068448]"
              />
              <span>ตั้งเป็นที่อยู่เริ่มต้น (ระบบจะเลือกให้อัตโนมัติเวลาสั่งอาหาร)</span>
            </label>

            {addrErr && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                {addrErr}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddrModal(false)}
                className="px-4 py-2 text-sm font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingAddr}
                className="px-5 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {savingAddr ? 'กำลังบันทึก...' : 'บันทึกที่อยู่จัดส่ง'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
