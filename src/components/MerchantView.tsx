import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  ImagePlus,
  Lock,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Store,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { MenuItem, MenuType, Order, OrderStatus, Rider, Shop, SubscriptionConfig } from '../types';
import { api } from '../lib/api';
import {
  WEEKDAY_OPTIONS,
  formatBaht,
  formatPhone,
  formatPromptPay,
  formatThaiDateTime,
  formatWeekdaysThai,
  isToday,
  menuTypeLabel,
  googleMapsUrl,
  orderStatusMeta,
  riderStatusMeta,
  sortWeekdays,
} from '../lib/format';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  PREORDER_SLOTS,
  deliveryTypeLabel,
  getEffectivePreorderSlots,
  type PreorderSlot,
} from '../lib/shipping';
import {
  ALL_WEEKDAYS,
  DEFAULT_CLOSE_TIME,
  DEFAULT_OPEN_TIME,
  getEffectiveCloseTime,
  getEffectiveManualStatus,
  getEffectiveOpenDays,
  getEffectiveOpenTime,
  getShopOpenState,
  isValidTimeHHMM,
  type ShopManualStatus,
} from '../lib/shopHours';
import { FoodImage } from './FoodImage';
import { MapLocationPicker } from './MapLocationPicker';
import { downloadQrPng } from '../lib/download';
import { ThaiQrPaymentHeader } from './ThaiQrPaymentHeader';
import {
  DEFAULT_MONTHLY_FEE,
  DEFAULT_TRIAL_DAYS,
  getShopSubscriptionState,
} from '../lib/subscription';

export type MerchantTab = 'orders' | 'menu' | 'riders' | 'shop';

interface MerchantViewProps {
  shops: Shop[];
  menuItems: MenuItem[];
  riders?: Rider[];
  orders: Order[];
  activeUserId: string;
  lineBasicId?: string;
  subscriptionConfig?: SubscriptionConfig;
  initialTab?: MerchantTab;
  onRefresh: () => Promise<void>;
  onOpenQr: (order: Order) => void;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    deliveryProofDataUrl?: string | null
  ) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export function MerchantView({
  shops,
  menuItems,
  riders = [],
  orders,
  activeUserId,
  lineBasicId,
  subscriptionConfig,
  initialTab,
  onRefresh,
  onOpenQr,
  onUpdateOrderStatus,
  onNotify,
}: MerchantViewProps) {
  const myShops = useMemo(
    () => shops.filter((s) => s.ownerUserId === activeUserId),
    [shops, activeUserId]
  );

  const [activeShopId, setActiveShopId] = useState<string>(myShops[0]?.shopId || '');
  const [tab, setTab] = useState<MerchantTab>(initialTab || 'orders');
  const [orderScope, setOrderScope] = useState<'today' | 'all'>('today');

  // Shop creation modal state
  const [showNewShop, setShowNewShop] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopPromptPay, setNewShopPromptPay] = useState('');
  const [newShopDesc, setNewShopDesc] = useState('');
  const [newShopAddress, setNewShopAddress] = useState('');
  const [newShopLat, setNewShopLat] = useState(DEFAULT_SHOP_LAT);
  const [newShopLng, setNewShopLng] = useState(DEFAULT_SHOP_LNG);
  const [newAllowPreorder, setNewAllowPreorder] = useState(true);
  const [newAllowInstant, setNewAllowInstant] = useState(true);
  const [newPreorderSlots, setNewPreorderSlots] = useState<PreorderSlot[]>([...PREORDER_SLOTS]);
  const [newOpenDays, setNewOpenDays] = useState<number[]>([...ALL_WEEKDAYS]);
  const [newOpenTime, setNewOpenTime] = useState(DEFAULT_OPEN_TIME);
  const [newCloseTime, setNewCloseTime] = useState(DEFAULT_CLOSE_TIME);
  const [shopFormError, setShopFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit active shop state
  const currentShop = myShops.find((s) => s.shopId === activeShopId) || myShops[0];
  const [editShopName, setEditShopName] = useState('');
  const [editShopPromptPay, setEditShopPromptPay] = useState('');
  const [editShopDesc, setEditShopDesc] = useState('');
  const [editShopAddress, setEditShopAddress] = useState('');
  const [editShopLat, setEditShopLat] = useState(DEFAULT_SHOP_LAT);
  const [editShopLng, setEditShopLng] = useState(DEFAULT_SHOP_LNG);
  const [editAllowPreorder, setEditAllowPreorder] = useState(true);
  const [editAllowInstant, setEditAllowInstant] = useState(true);
  const [editPreorderSlots, setEditPreorderSlots] = useState<PreorderSlot[]>([...PREORDER_SLOTS]);
  const [editOpenDays, setEditOpenDays] = useState<number[]>([...ALL_WEEKDAYS]);
  const [editOpenTime, setEditOpenTime] = useState(DEFAULT_OPEN_TIME);
  const [editCloseTime, setEditCloseTime] = useState(DEFAULT_CLOSE_TIME);
  const [editManualStatus, setEditManualStatus] = useState<ShopManualStatus>('auto');
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [editShopMsg, setEditShopMsg] = useState<string | null>(null);
  const [editShopIsError, setEditShopIsError] = useState(false);
  const [downloadingShopQr, setDownloadingShopQr] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (currentShop && activeShopId !== currentShop.shopId) {
      setActiveShopId(currentShop.shopId);
    }
  }, [currentShop, activeShopId]);

  useEffect(() => {
    if (currentShop) {
      setEditShopName(currentShop.name);
      setEditShopPromptPay(currentShop.promptpayId);
      setEditShopDesc(currentShop.description || '');
      setEditShopAddress(currentShop.addressText || '');
      setEditShopLat(currentShop.lat ?? DEFAULT_SHOP_LAT);
      setEditShopLng(currentShop.lng ?? DEFAULT_SHOP_LNG);
      setEditAllowPreorder(currentShop.allowPreorder !== false);
      setEditAllowInstant(currentShop.allowInstant !== false);
      setEditPreorderSlots(getEffectivePreorderSlots(currentShop.preorderSlots));
      setEditOpenDays(getEffectiveOpenDays(currentShop.openDays));
      setEditOpenTime(getEffectiveOpenTime(currentShop.openTime));
      setEditCloseTime(getEffectiveCloseTime(currentShop.closeTime));
      setEditManualStatus(getEffectiveManualStatus(currentShop.manualStatus));
      setManualError(null);
      setEditShopMsg(null);
      setEditShopIsError(false);
    }
  }, [currentShop]);

  // Menu form state
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemType, setItemType] = useState<MenuType>('daily');
  const [itemAvailableDays, setItemAvailableDays] = useState<number[]>([]);
  const [itemDesc, setItemDesc] = useState('');
  const [itemPhotoUrl, setItemPhotoUrl] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Delivery proof modal state (when marking order completed)
  const [completingOrder, setCompletingOrder] = useState<Order | null>(null);
  const [proofDataUrl, setProofDataUrl] = useState<string | null>(null);
  const [proofFileName, setProofFileName] = useState('');
  const [proofError, setProofError] = useState<string | null>(null);
  const [completingBusy, setCompletingBusy] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);

  // Rider management state
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [riderBusy, setRiderBusy] = useState(false);
  const [riderError, setRiderError] = useState<string | null>(null);
  const [riderMsg, setRiderMsg] = useState<string | null>(null);
  const [lastInvite, setLastInvite] = useState<{
    rider: Rider;
    invitePushSent: boolean;
    inviteMessage: string;
    oaMessageUrl?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [resendingRiderId, setResendingRiderId] = useState<string | null>(null);

  // Assign rider modal state (when dispatching order)
  const [assigningOrder, setAssigningOrder] = useState<Order | null>(null);
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Rider payout summary state
  const [payoutScope, setPayoutScope] = useState<'today' | 'all'>('all');
  const [expandedPayoutRiderId, setExpandedPayoutRiderId] = useState<string | null>(null);

  // Subscription payment modal state
  const [showSubPayModal, setShowSubPayModal] = useState(false);
  const [subSlipDataUrl, setSubSlipDataUrl] = useState<string | null>(null);
  const [subSlipName, setSubSlipName] = useState('');
  const [subNote, setSubNote] = useState('');
  const [subBusy, setSubBusy] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const subSlipInputRef = useRef<HTMLInputElement>(null);

  function handleSubSlipChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setSubError('รองรับเฉพาะไฟล์รูปสลิป PNG, JPG หรือ WEBP เท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSubError('ขนาดไฟล์รูปสลิปต้องไม่เกิน 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSubSlipDataUrl(String(reader.result || ''));
      setSubSlipName(file.name);
    };
    reader.onerror = () => setSubError('ไม่สามารถอ่านไฟล์รูปสลิปได้');
    reader.readAsDataURL(file);
  }

  async function handleSubmitSubscriptionSlip(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShop) return;
    setSubError(null);
    if (!subSlipDataUrl) {
      setSubError('กรุณาแนบรูปสลิปการโอนเงินค่าบริการรายเดือนด้วยครับ');
      return;
    }
    setSubBusy(true);
    try {
      const res = await api.submitSubscriptionPayment(currentShop.shopId, subSlipDataUrl, subNote);
      onNotify?.(res.message);
      setShowSubPayModal(false);
      setSubSlipDataUrl(null);
      setSubSlipName('');
      setSubNote('');
      await onRefresh();
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'ส่งสลิปไม่สำเร็จ');
    } finally {
      setSubBusy(false);
    }
  }

  const shopMenu = useMemo(
    () => (currentShop ? menuItems.filter((m) => m.shopId === currentShop.shopId) : []),
    [menuItems, currentShop]
  );

  const shopRiders = useMemo(
    () => (currentShop ? riders.filter((r) => r.shopId === currentShop.shopId) : []),
    [riders, currentShop]
  );

  const acceptedRiders = useMemo(
    () => shopRiders.filter((r) => r.status === 'accepted'),
    [shopRiders]
  );

  const shopOrders = useMemo(
    () => (currentShop ? orders.filter((o) => o.shopId === currentShop.shopId) : []),
    [orders, currentShop]
  );

  const todayOrders = useMemo(
    () => shopOrders.filter((o) => isToday(o.createdAt)),
    [shopOrders]
  );

  const visibleOrders = orderScope === 'today' ? todayOrders : shopOrders;
  const todayRevenue = todayOrders.reduce((sum, o) => sum + o.total, 0);

  const riderPayoutSummary = useMemo(() => {
    const eligibleOrders = shopOrders.filter((o) => {
      if (o.status !== 'completed') return false;
      if (!o.rider || o.rider.status !== 'accepted' || !o.rider.riderId) return false;
      if (payoutScope === 'today') {
        return isToday(o.deliveredAt || o.createdAt);
      }
      return true;
    });

    const grouped = new Map<
      string,
      {
        riderId: string;
        name: string;
        phone: string;
        isActive: boolean;
        jobs: Order[];
        totalFee: number;
      }
    >();

    for (const r of shopRiders) {
      grouped.set(r.riderId, {
        riderId: r.riderId,
        name: r.name,
        phone: r.phone,
        isActive: true,
        jobs: [],
        totalFee: 0,
      });
    }

    for (const o of eligibleOrders) {
      const riderInfo = o.rider!;
      const fee =
        typeof o.shippingFee === 'number' && Number.isFinite(o.shippingFee) && o.shippingFee > 0
          ? o.shippingFee
          : 0;
      const existing = grouped.get(riderInfo.riderId);
      if (existing) {
        existing.jobs.push(o);
        existing.totalFee += fee;
      } else {
        grouped.set(riderInfo.riderId, {
          riderId: riderInfo.riderId,
          name: riderInfo.riderName || 'ไรเดอร์',
          phone: riderInfo.riderPhone || '',
          isActive: false,
          jobs: [o],
          totalFee: fee,
        });
      }
    }

    const rows = Array.from(grouped.values())
      .map((row) => ({
        ...row,
        jobs: [...row.jobs].sort(
          (a, b) => (b.deliveredAt || b.createdAt) - (a.deliveredAt || a.createdAt)
        ),
      }))
      .sort((a, b) => {
        if (b.totalFee !== a.totalFee) return b.totalFee - a.totalFee;
        if (b.jobs.length !== a.jobs.length) return b.jobs.length - a.jobs.length;
        return a.name.localeCompare(b.name, 'th');
      });

    const totalJobs = eligibleOrders.length;
    const totalPayout = rows.reduce((sum, r) => sum + r.totalFee, 0);

    return { rows, totalJobs, totalPayout };
  }, [shopOrders, shopRiders, payoutScope]);

  function buildOaLink(inviteMessage: string): string | undefined {
    if (!lineBasicId || !/^@[a-zA-Z0-9._-]+$/.test(lineBasicId)) return undefined;
    return `https://line.me/R/oaMessage/${encodeURIComponent(lineBasicId)}/?${encodeURIComponent(inviteMessage)}`;
  }

  async function handleCopyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.('คัดลอกข้อความเรียบร้อยแล้ว');
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      onNotify?.('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกข้อความด้วยตนเอง');
    }
  }

  async function handleAddRider(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShop) return;
    setRiderError(null);
    setRiderMsg(null);
    const cleanName = riderName.trim();
    const digits = riderPhone.replace(/[^\d]/g, '');
    if (!cleanName) {
      setRiderError('กรุณากรอกชื่อไรเดอร์');
      return;
    }
    if (digits.length < 9) {
      setRiderError('กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง (อย่างน้อย 9 หลัก)');
      return;
    }
    setRiderBusy(true);
    try {
      const res = await api.createRider(currentShop.shopId, { name: cleanName, phone: digits });
      setLastInvite({
        rider: res.rider,
        invitePushSent: res.invitePushSent,
        inviteMessage: res.inviteMessage,
        oaMessageUrl: res.oaMessageUrl || buildOaLink(res.inviteMessage),
      });
      setRiderMsg(res.message);
      setRiderName('');
      setRiderPhone('');
      await onRefresh();
    } catch (err) {
      setRiderError(err instanceof Error ? err.message : 'เพิ่มไรเดอร์ไม่สำเร็จ');
    } finally {
      setRiderBusy(false);
    }
  }

  async function handleResendInvite(rider: Rider) {
    if (!currentShop) return;
    setRiderError(null);
    setRiderMsg(null);
    setResendingRiderId(rider.riderId);
    try {
      const res = await api.resendRiderInvite(currentShop.shopId, rider.riderId);
      setLastInvite({
        rider: res.rider,
        invitePushSent: res.invitePushSent,
        inviteMessage: res.inviteMessage,
        oaMessageUrl: res.oaMessageUrl || buildOaLink(res.inviteMessage),
      });
      setRiderMsg(res.message);
      onNotify?.(res.message);
      await onRefresh();
    } catch (err) {
      setRiderError(err instanceof Error ? err.message : 'ส่งคำเชิญซ้ำไม่สำเร็จ');
    } finally {
      setResendingRiderId(null);
    }
  }

  async function handleDeleteRider(rider: Rider) {
    if (!currentShop) return;
    setRiderError(null);
    try {
      await api.deleteRider(currentShop.shopId, rider.riderId);
      if (lastInvite?.rider.riderId === rider.riderId) {
        setLastInvite(null);
      }
      onNotify?.(`ลบไรเดอร์ ${rider.name} เรียบร้อยแล้ว`);
      await onRefresh();
    } catch (err) {
      setRiderError(err instanceof Error ? err.message : 'ลบไรเดอร์ไม่สำเร็จ');
    }
  }

  function openAssignModal(order: Order) {
    setAssigningOrder(order);
    setAssignError(null);
  }

  async function handleAssignRider(order: Order, rider: Rider) {
    setAssignError(null);
    setAssignBusyId(rider.riderId);
    try {
      const res = await api.assignOrderRider(order.orderId, rider.riderId);
      onNotify?.(res.message);
      setAssigningOrder(null);
      await onRefresh();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'ไม่สามารถส่งงานให้ไรเดอร์ได้');
    } finally {
      setAssignBusyId(null);
    }
  }

  async function handleSelfDeliver(order: Order) {
    setAssignError(null);
    setAssignBusyId('self');
    try {
      await onUpdateOrderStatus(order.orderId, 'delivering');
      setAssigningOrder(null);
      await onRefresh();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    } finally {
      setAssignBusyId(null);
    }
  }

  function openEditShopTab() {
    if (currentShop) {
      setEditShopName(currentShop.name);
      setEditShopPromptPay(currentShop.promptpayId);
      setEditShopDesc(currentShop.description || '');
      setEditShopAddress(currentShop.addressText || '');
      setEditShopLat(currentShop.lat ?? DEFAULT_SHOP_LAT);
      setEditShopLng(currentShop.lng ?? DEFAULT_SHOP_LNG);
      setEditShopMsg(null);
    }
    setTab('shop');
  }

  function openAddMenu(presetType: MenuType) {
    setEditingItem(null);
    setItemName('');
    setItemPrice('');
    setItemType(presetType);
    setItemAvailableDays([]);
    setItemDesc('');
    setItemPhotoUrl(null);
    setItemError(null);
    setShowMenuModal(true);
  }

  function openEditMenu(item: MenuItem) {
    setEditingItem(item);
    setItemName(item.name);
    setItemPrice(String(item.price));
    setItemType(item.type);
    setItemAvailableDays(Array.isArray(item.availableDays) ? sortWeekdays(item.availableDays) : []);
    setItemDesc(item.description || '');
    setItemPhotoUrl(item.photoUrl);
    setItemError(null);
    setShowMenuModal(true);
  }

  function toggleAvailableDay(dayValue: number) {
    setItemAvailableDays((prev) =>
      prev.includes(dayValue) ? prev.filter((d) => d !== dayValue) : sortWeekdays([...prev, dayValue])
    );
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    setItemError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('อ่านไฟล์รูปไม่สำเร็จ'));
        reader.readAsDataURL(file);
      });
      const { url } = await api.uploadImage(dataUrl);
      setItemPhotoUrl(url);
    } catch (err) {
      setItemError(err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  function openCompleteModal(order: Order) {
    setCompletingOrder(order);
    setProofDataUrl(null);
    setProofFileName('');
    setProofError(null);
  }

  function closeCompleteModal() {
    if (completingBusy) return;
    setCompletingOrder(null);
    setProofDataUrl(null);
    setProofFileName('');
    setProofError(null);
  }

  function handleProofFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProofError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProofError('รองรับเฉพาะไฟล์รูปภาพ PNG, JPG หรือ WEBP เท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProofError('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProofDataUrl(String(reader.result || ''));
      setProofFileName(file.name);
    };
    reader.onerror = () => setProofError('ไม่สามารถอ่านไฟล์รูปภาพได้');
    reader.readAsDataURL(file);
  }

  async function handleConfirmComplete(e: React.FormEvent) {
    e.preventDefault();
    if (!completingOrder) return;
    setProofError(null);
    setCompletingBusy(true);
    try {
      await onUpdateOrderStatus(completingOrder.orderId, 'completed', proofDataUrl);
      setCompletingOrder(null);
      setProofDataUrl(null);
      setProofFileName('');
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'บันทึกการจัดส่งไม่สำเร็จ');
    } finally {
      setCompletingBusy(false);
    }
  }

  async function handleSaveMenu(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShop) return;
    setItemError(null);
    const price = parseFloat(itemPrice);
    if (!itemName.trim()) {
      setItemError('กรุณากรอกชื่อเมนู');
      return;
    }
    if (isNaN(price) || price <= 0) {
      setItemError('กรุณากรอกราคาเป็นตัวเลขมากกว่า 0');
      return;
    }
    setSaving(true);
    try {
      const availableDaysPayload = itemType === 'special' ? sortWeekdays(itemAvailableDays) : [];
      if (editingItem) {
        await api.updateMenuItem(editingItem.itemId, {
          name: itemName.trim(),
          price,
          type: itemType,
          availableDate: null,
          availableDays: availableDaysPayload,
          description: itemDesc.trim(),
          photoUrl: itemPhotoUrl,
        });
      } else {
        await api.createMenuItem({
          shopId: currentShop.shopId,
          name: itemName.trim(),
          price,
          type: itemType,
          availableDate: null,
          availableDays: availableDaysPayload,
          description: itemDesc.trim(),
          photoUrl: itemPhotoUrl,
        });
      }
      await onRefresh();
      setShowMenuModal(false);
    } catch (err) {
      setItemError(err instanceof Error ? err.message : 'บันทึกเมนูไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  function togglePreorderSlot(
    current: PreorderSlot[],
    slot: PreorderSlot,
    isPreorderEnabled: boolean,
    onChange: (next: PreorderSlot[]) => void,
    onError: (msg: string) => void,
    onClearError: () => void
  ) {
    if (current.includes(slot)) {
      if (isPreorderEnabled && current.length <= 1) {
        onError('ต้องเลือกช่วงเวลาพรีออเดอร์อย่างน้อย 1 ช่วงเวลา');
        return;
      }
      onClearError();
      onChange(current.filter((s) => s !== slot));
      return;
    }
    onClearError();
    onChange(PREORDER_SLOTS.filter((s) => s === slot || current.includes(s)));
  }

  function toggleOpenDay(
    current: number[],
    dayValue: number,
    onChange: (next: number[]) => void,
    onError: (msg: string) => void,
    onClearError: () => void
  ) {
    if (current.includes(dayValue)) {
      if (current.length <= 1) {
        onError('ต้องเลือกวันเปิดร้านอย่างน้อย 1 วัน');
        return;
      }
      onClearError();
      onChange(sortWeekdays(current.filter((d) => d !== dayValue)));
      return;
    }
    onClearError();
    onChange(sortWeekdays([...current, dayValue]));
  }

  async function handleQuickManualStatus(nextStatus: ShopManualStatus) {
    if (!currentShop) return;
    setManualError(null);
    setManualBusy(true);
    try {
      await api.updateShop(currentShop.shopId, { manualStatus: nextStatus });
      setEditManualStatus(nextStatus);
      await onRefresh();
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะร้านค้าได้');
    } finally {
      setManualBusy(false);
    }
  }

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    setShopFormError(null);
    if (!newAllowPreorder && !newAllowInstant) {
      setShopFormError('กรุณาเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)');
      return;
    }
    if (newAllowPreorder && newPreorderSlots.length === 0) {
      setShopFormError('กรุณาเลือกช่วงเวลาพรีออเดอร์อย่างน้อย 1 ช่วงเวลา');
      return;
    }
    if (newOpenDays.length === 0) {
      setShopFormError('กรุณาเลือกวันเปิดร้านอย่างน้อย 1 วัน');
      return;
    }
    if (!isValidTimeHHMM(newOpenTime) || !isValidTimeHHMM(newCloseTime)) {
      setShopFormError('กรุณาระบุเวลาเปิด-ปิดร้านให้ถูกต้อง');
      return;
    }
    setSaving(true);
    try {
      const created = await api.createShop({
        name: newShopName,
        promptpayId: newShopPromptPay,
        description: newShopDesc,
        addressText: newShopAddress,
        lat: newShopLat,
        lng: newShopLng,
        allowPreorder: newAllowPreorder,
        allowInstant: newAllowInstant,
        preorderSlots: newPreorderSlots.length > 0 ? newPreorderSlots : [...PREORDER_SLOTS],
        openDays: newOpenDays,
        openTime: newOpenTime,
        closeTime: newCloseTime,
        manualStatus: 'auto',
      });
      await onRefresh();
      setActiveShopId(created.shopId);
      setNewShopName('');
      setNewShopPromptPay('');
      setNewShopDesc('');
      setNewShopAddress('');
      setNewShopLat(DEFAULT_SHOP_LAT);
      setNewShopLng(DEFAULT_SHOP_LNG);
      setNewAllowPreorder(true);
      setNewAllowInstant(true);
      setNewPreorderSlots([...PREORDER_SLOTS]);
      setNewOpenDays([...ALL_WEEKDAYS]);
      setNewOpenTime(DEFAULT_OPEN_TIME);
      setNewCloseTime(DEFAULT_CLOSE_TIME);
      setShowNewShop(false);
      setTab('menu');
    } catch (err) {
      setShopFormError(err instanceof Error ? err.message : 'ลงทะเบียนร้านค้าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateShop(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShop) return;
    setEditShopMsg(null);
    setEditShopIsError(false);
    if (!editAllowPreorder && !editAllowInstant) {
      setEditShopIsError(true);
      setEditShopMsg('กรุณาเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)');
      return;
    }
    if (editAllowPreorder && editPreorderSlots.length === 0) {
      setEditShopIsError(true);
      setEditShopMsg('กรุณาเลือกช่วงเวลาพรีออเดอร์อย่างน้อย 1 ช่วงเวลา');
      return;
    }
    if (editOpenDays.length === 0) {
      setEditShopIsError(true);
      setEditShopMsg('กรุณาเลือกวันเปิดร้านอย่างน้อย 1 วัน');
      return;
    }
    if (!isValidTimeHHMM(editOpenTime) || !isValidTimeHHMM(editCloseTime)) {
      setEditShopIsError(true);
      setEditShopMsg('กรุณาระบุเวลาเปิด-ปิดร้านให้ถูกต้อง');
      return;
    }
    setSaving(true);
    try {
      await api.updateShop(currentShop.shopId, {
        name: editShopName,
        promptpayId: editShopPromptPay,
        description: editShopDesc,
        addressText: editShopAddress,
        lat: editShopLat,
        lng: editShopLng,
        allowPreorder: editAllowPreorder,
        allowInstant: editAllowInstant,
        preorderSlots: editPreorderSlots.length > 0 ? editPreorderSlots : [...PREORDER_SLOTS],
        openDays: editOpenDays,
        openTime: editOpenTime,
        closeTime: editCloseTime,
        manualStatus: editManualStatus,
      });
      await onRefresh();
      setEditShopIsError(false);
      setEditShopMsg('บันทึกข้อมูลร้าน วัน-เวลาเปิดปิด รูปแบบการจัดส่ง พิกัด และ PromptPay เรียบร้อยแล้ว');
    } catch (err) {
      setEditShopIsError(true);
      setEditShopMsg(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header & Shop Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#e4e6e1] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-[#171918]">จัดการร้านค้า &amp; ออเดอร์</h1>
          <p className="text-sm text-[#5c635f] mt-1">
            จัดการร้านของคุณ ผูก PromptPay เพิ่มเมนูประจำวัน/พิเศษ และอัปเดตสถานะออเดอร์ได้โดยตรง
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {myShops.length > 0 && (
            <select
              value={currentShop?.shopId || ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setActiveShopId(nextId);
                const nextShop = myShops.find((s) => s.shopId === nextId);
                if (nextShop) {
                  setEditShopName(nextShop.name);
                  setEditShopPromptPay(nextShop.promptpayId);
                  setEditShopDesc(nextShop.description || '');
                  setEditShopAddress(nextShop.addressText || '');
                  setEditShopLat(nextShop.lat ?? DEFAULT_SHOP_LAT);
                  setEditShopLng(nextShop.lng ?? DEFAULT_SHOP_LNG);
                  setEditAllowPreorder(nextShop.allowPreorder !== false);
                  setEditAllowInstant(nextShop.allowInstant !== false);
                  setEditPreorderSlots(getEffectivePreorderSlots(nextShop.preorderSlots));
                  setEditOpenDays(getEffectiveOpenDays(nextShop.openDays));
                  setEditOpenTime(getEffectiveOpenTime(nextShop.openTime));
                  setEditCloseTime(getEffectiveCloseTime(nextShop.closeTime));
                  setEditManualStatus(getEffectiveManualStatus(nextShop.manualStatus));
                }
              }}
              aria-label="เลือกร้านค้า"
              className="bg-white border border-[#e4e6e1] rounded-md px-3 py-2 text-sm text-[#171918] focus:outline-none focus:border-[#068448]"
            >
              {myShops.map((s) => (
                <option key={s.shopId} value={s.shopId}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {myShops.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setShopFormError(null);
                setShowNewShop(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ลงทะเบียนร้านใหม่</span>
            </button>
          )}
        </div>
      </div>

      {!currentShop ? (
        <div className="py-16 text-center bg-white border border-[#e4e6e1] rounded-lg space-y-3">
          <Store className="w-10 h-10 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#171918]">บัญชีของคุณยังไม่มีร้านค้า</p>
          <p className="text-sm text-[#5c635f]">
            ร้านค้าที่ลงทะเบียนจะผูกกับบัญชีของคุณโดยอัตโนมัติ
          </p>
          <button
            type="button"
            onClick={() => {
              setShopFormError(null);
              setShowNewShop(true);
            }}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
          >
            ลงทะเบียนร้านค้าแรกของคุณ
          </button>
        </div>
      ) : (
        <>
          {/* Subscription & 7-Day Trial Status Banner */}
          {(() => {
            const subState = getShopSubscriptionState(
              currentShop,
              Date.now(),
              subscriptionConfig?.trialDays ?? DEFAULT_TRIAL_DAYS
            );
            const fee = subscriptionConfig?.monthlyFee ?? DEFAULT_MONTHLY_FEE;
            return (
              <div
                className={`p-4 sm:px-6 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${subState.bannerClass}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {subState.isLocked ? (
                      <Lock className="w-4 h-4 shrink-0 text-red-700" />
                    ) : (
                      <CreditCard className="w-4 h-4 shrink-0 text-[#068448]" />
                    )}
                    <span className="text-sm font-semibold">แพ็กเกจร้านค้า: {subState.label}</span>
                    <span className="text-[11px] font-mono opacity-80">
                      ({formatBaht(fee)}/เดือน)
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed opacity-90">{subState.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSubError(null);
                    setShowSubPayModal(true);
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    subState.isLocked
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-[#068448] text-white hover:bg-[#056b3a]'
                  }`}
                >
                  {subState.hasPendingPayment
                    ? 'ส่งสลิปใหม่ / ดูช่องทางชำระ'
                    : subState.isLocked
                    ? 'ชำระค่าบริการเพื่อปลดล็อค'
                    : 'ชำระค่าบริการ / ต่ออายุ'}
                </button>
              </div>
            );
          })()}

          {/* Quick Manual Open/Close Status Bar */}
          {(() => {
            const state = getShopOpenState(currentShop);
            return (
              <div className="p-4 sm:px-6 bg-white border border-[#e4e6e1] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${
                        state.isOpen ? 'bg-[#068448]' : 'bg-red-500'
                      }`}
                    />
                    <span className="text-sm font-semibold text-[#171918]">
                      สถานะร้าน: {state.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#5c635f] truncate">
                    ตารางเปิดร้าน: {state.scheduleText}
                  </p>
                  {manualError && (
                    <p className="text-xs text-red-700 pt-1">{manualError}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 p-1 bg-[#f1f2ee] rounded-md self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    disabled={manualBusy}
                    aria-pressed={state.manualStatus === 'open'}
                    onClick={() => void handleQuickManualStatus('open')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
                      state.manualStatus === 'open'
                        ? 'bg-[#068448] text-white shadow-sm'
                        : 'text-[#5c635f] hover:text-[#171918]'
                    }`}
                  >
                    เปิดร้าน
                  </button>
                  <button
                    type="button"
                    disabled={manualBusy}
                    aria-pressed={state.manualStatus === 'auto'}
                    onClick={() => void handleQuickManualStatus('auto')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
                      state.manualStatus === 'auto'
                        ? 'bg-white text-[#171918] shadow-sm'
                        : 'text-[#5c635f] hover:text-[#171918]'
                    }`}
                  >
                    ตามตาราง
                  </button>
                  <button
                    type="button"
                    disabled={manualBusy}
                    aria-pressed={state.manualStatus === 'closed'}
                    onClick={() => void handleQuickManualStatus('closed')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 ${
                      state.manualStatus === 'closed'
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-[#5c635f] hover:text-[#171918]'
                    }`}
                  >
                    ปิดร้าน
                  </button>
                </div>
              </div>
            );
          })()}

          {/* 4-Column Unboxed Hairline KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 p-4 sm:py-5 sm:px-6 bg-white border border-[#e4e6e1] rounded-lg">
            <div>
              <p className="text-xs text-[#5c635f]">ออเดอร์วันนี้</p>
              <p className="font-mono text-xl sm:text-2xl font-semibold text-[#171918] tabular-nums mt-1">
                {todayOrders.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5c635f]">ยอดขายวันนี้</p>
              <p className="font-mono text-xl sm:text-2xl font-semibold text-[#068448] tabular-nums mt-1">
                {formatBaht(todayRevenue)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5c635f]">เมนูที่เปิดขาย</p>
              <p className="font-mono text-xl sm:text-2xl font-semibold text-[#171918] tabular-nums mt-1">
                {shopMenu.filter((m) => m.available).length}
                <span className="text-sm font-normal text-[#5c635f] ml-1">/ {shopMenu.length}</span>
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5c635f]">PromptPay รับเงิน</p>
              <p className="font-mono text-sm sm:text-base font-semibold text-[#171918] mt-1.5 sm:mt-2 truncate">
                {formatPromptPay(currentShop.promptpayId)}
              </p>
            </div>
          </div>

          {/* Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  tab === 'orders'
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                ออเดอร์วันนี้
              </button>
              <button
                type="button"
                onClick={() => setTab('menu')}
                className={`px-4 py-1.5 text-sm font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'menu'
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                จัดการเมนู ({shopMenu.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('riders')}
                className={`px-4 py-1.5 text-sm font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'riders'
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                ไรเดอร์ ({acceptedRiders.length}/{shopRiders.length})
              </button>
              <button
                type="button"
                onClick={openEditShopTab}
                className={`px-4 py-1.5 text-sm font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                  tab === 'shop'
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                ข้อมูลร้าน &amp; PromptPay
              </button>
            </div>

            {tab === 'orders' && (
              <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => setOrderScope('today')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer ${
                    orderScope === 'today' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f]'
                  }`}
                >
                  วันนี้ ({todayOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderScope('all')}
                  className={`px-3 py-1 rounded font-medium cursor-pointer ${
                    orderScope === 'all' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f]'
                  }`}
                >
                  ทั้งหมด ({shopOrders.length})
                </button>
              </div>
            )}

            {tab === 'menu' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddMenu('daily')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มเมนูประจำวัน</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddMenu('special')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มเมนูพิเศษ</span>
                </button>
              </div>
            )}
          </div>

          {/* Tab 1: Orders Table */}
          {tab === 'orders' && (
            <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
              {visibleOrders.length === 0 ? (
                <div className="py-14 text-center">
                  <p className="text-base font-medium text-[#171918]">
                    {orderScope === 'today' ? 'วันนี้ยังไม่มีออเดอร์เข้ามา' : 'ยังไม่มีประวัติออเดอร์'}
                  </p>
                  <p className="text-sm text-[#5c635f] mt-1">
                    เมื่อลูกค้าสั่งอาหารและสร้าง PromptPay QR รายการจะแสดงที่นี่ทันที
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Orders Card List */}
                  <div className="md:hidden divide-y divide-[#e4e6e1]">
                    {visibleOrders.map((order) => {
                      const meta = orderStatusMeta(order.status);
                      return (
                        <article key={`m-${order.orderId}`} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <a
                                href={`#order-${order.orderId}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpenQr(order);
                                }}
                                className="font-mono text-sm font-semibold text-[#068448] hover:underline inline-flex items-center gap-1"
                              >
                                <span>#{order.orderId}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <p className="text-[11px] text-[#5c635f] mt-0.5">
                                {formatThaiDateTime(order.createdAt)}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-mono text-sm font-semibold text-[#171918] tabular-nums">
                                {formatBaht(order.total)}
                              </p>
                              <p className={`text-[11px] font-medium ${meta.textClass}`}>{meta.label}</p>
                            </div>
                          </div>

                          <ul className="space-y-0.5 text-sm text-[#171918] border-t border-[#e4e6e1] pt-2.5">
                            {order.items.map((item) => (
                              <li key={`m-${order.orderId}-${item.itemId}`} className="flex items-center justify-between gap-2">
                                <a
                                  href={`#order-${order.orderId}`}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    onOpenQr(order);
                                  }}
                                  className="hover:text-[#068448] hover:underline truncate"
                                >
                                  {item.name}
                                </a>
                                <span className="text-[#5c635f] text-xs shrink-0">x{item.qty}</span>
                              </li>
                            ))}
                          </ul>

                          {order.deliveryType && (
                            <p className="text-xs font-medium text-[#068448]">
                              {deliveryTypeLabel(order.deliveryType)}
                              {order.deliveryType === 'preorder' && order.deliverySlot
                                ? ` · ${order.deliverySlot}`
                                : order.deliveryType === 'instant' && typeof order.distanceKm === 'number'
                                ? ` · ${order.distanceKm.toFixed(1)} กม.`
                                : ''}
                              {typeof order.shippingFee === 'number'
                                ? ` (ค่าส่ง ${formatBaht(order.shippingFee)})`
                                : ''}
                            </p>
                          )}

                          {order.delivery ? (
                            <div className="text-xs text-[#5c635f] bg-[#f8f8f6] rounded px-3 py-2 space-y-0.5 border border-[#e4e6e1]">
                              <p className="font-medium text-[#171918]">
                                {order.delivery.customerName} ·{' '}
                                <span className="font-mono">{formatPhone(order.delivery.phone)}</span>
                              </p>
                              <p className="leading-snug">
                                {order.delivery.addressLabel ? `[${order.delivery.addressLabel}] ` : ''}
                                {order.delivery.addressText}
                              </p>
                              <a
                                href={googleMapsUrl(order.delivery.lat, order.delivery.lng)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#068448] hover:underline pt-0.5"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>เปิดใน Google Maps</span>
                              </a>
                            </div>
                          ) : null}

                          {order.rider && (
                            <div
                              className={`text-xs rounded px-3 py-2 border space-y-0.5 ${
                                order.rider.status === 'accepted'
                                  ? 'bg-[#f3faf6] border-[#c6e4d3] text-[#068448]'
                                  : order.rider.status === 'rejected'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                              }`}
                            >
                              <p className="font-semibold flex items-center gap-1.5">
                                <Bike className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {order.rider.status === 'accepted'
                                    ? `ไรเดอร์ ${order.rider.riderName} รับงานแล้ว`
                                    : order.rider.status === 'rejected'
                                    ? `ไรเดอร์ ${order.rider.riderName} ไม่รับงาน`
                                    : `รอไรเดอร์ ${order.rider.riderName} กดรับงานทาง LINE`}
                                </span>
                              </p>
                              <p className="text-[11px] font-mono opacity-85">
                                โทร {formatPhone(order.rider.riderPhone)}
                              </p>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onOpenQr(order)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171918] border border-[#e4e6e1] rounded-md bg-white hover:bg-[#f1f2ee] cursor-pointer whitespace-nowrap"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>
                                {order.deliveryProofUrl
                                  ? 'ดูหลักฐานส่งของ'
                                  : order.paymentSlipUrl
                                  ? 'ดู QR / สลิป'
                                  : 'ดูรายละเอียด'}
                              </span>
                            </button>
                            {order.status === 'delivering' && order.rider?.status !== 'accepted' && (
                              <button
                                type="button"
                                onClick={() => openAssignModal(order)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-700 rounded-md hover:bg-sky-800 cursor-pointer whitespace-nowrap"
                              >
                                <Bike className="w-3.5 h-3.5" />
                                <span>
                                  {order.rider?.status === 'rejected'
                                    ? 'เลือกไรเดอร์ใหม่'
                                    : order.rider
                                    ? 'เปลี่ยนไรเดอร์'
                                    : 'เลือกไรเดอร์'}
                                </span>
                              </button>
                            )}
                            {meta.next && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (meta.next === 'completed') {
                                    openCompleteModal(order);
                                  } else if (meta.next === 'delivering') {
                                    openAssignModal(order);
                                  } else {
                                    void onUpdateOrderStatus(order.orderId, meta.next!);
                                  }
                                }}
                                className="flex-1 px-3 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer whitespace-nowrap"
                              >
                                {meta.nextLabel}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Desktop Orders Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-[#f8f8f6] border-b border-[#e4e6e1] text-xs text-[#5c635f]">
                      <tr>
                        <th className="py-3 px-4 font-medium">รหัสออเดอร์</th>
                        <th className="py-3 px-4 font-medium">รายการอาหาร</th>
                        <th className="py-3 px-4 font-medium">ผู้รับ / ที่อยู่จัดส่ง</th>
                        <th className="py-3 px-4 font-medium text-right">ยอดรวม</th>
                        <th className="py-3 px-4 font-medium">สถานะ</th>
                        <th className="py-3 px-4 font-medium text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4e6e1]">
                      {visibleOrders.map((order) => {
                        const meta = orderStatusMeta(order.status);
                        return (
                          <tr key={order.orderId} className="hover:bg-[#f8f8f6]/70">
                            <td className="py-3.5 px-4 align-top whitespace-nowrap">
                              <a
                                href={`#order-${order.orderId}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpenQr(order);
                                }}
                                className="font-mono font-semibold text-[#068448] hover:underline inline-flex items-center gap-1"
                                title={`ดูรายละเอียดคำสั่งซื้อ #${order.orderId}`}
                              >
                                <span>#{order.orderId}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <p className="text-xs text-[#5c635f] mt-0.5">{formatThaiDateTime(order.createdAt)}</p>
                            </td>
                            <td className="py-3.5 px-4 align-top">
                              <ul className="space-y-0.5">
                                {order.items.map((item) => (
                                  <li key={`${order.orderId}-${item.itemId}`} className="text-[#171918]">
                                    <a
                                      href={`#order-${order.orderId}`}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        onOpenQr(order);
                                      }}
                                      className="hover:text-[#068448] hover:underline"
                                    >
                                      {item.name}
                                    </a>{' '}
                                    <span className="text-[#5c635f]">x{item.qty}</span>
                                  </li>
                                ))}
                              </ul>
                              {order.deliveryType && (
                                <p className="text-xs font-medium text-[#068448] mt-1">
                                  {deliveryTypeLabel(order.deliveryType)}
                                  {order.deliveryType === 'preorder' && order.deliverySlot
                                    ? ` · ${order.deliverySlot}`
                                    : order.deliveryType === 'instant' && typeof order.distanceKm === 'number'
                                    ? ` · ${order.distanceKm.toFixed(1)} กม.`
                                    : ''}
                                  {typeof order.shippingFee === 'number'
                                    ? ` (ค่าส่ง ${formatBaht(order.shippingFee)})`
                                    : ''}
                                </p>
                              )}
                              {order.note && (
                                <p className="text-xs text-[#5c635f] mt-1">หมายเหตุ: {order.note}</p>
                              )}
                              <a
                                href={`#order-${order.orderId}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onOpenQr(order);
                                }}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#068448] hover:underline mt-1.5"
                              >
                                <span>ดูรายละเอียดคำสั่งซื้อ #{order.orderId}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            </td>
                            <td className="py-3.5 px-4 align-top max-w-[260px]">
                              {order.delivery ? (
                                <div className="space-y-0.5 text-xs">
                                  <p className="font-medium text-[#171918]">
                                    {order.delivery.customerName}
                                  </p>
                                  <p className="font-mono text-[#171918] tabular-nums">
                                    โทร {formatPhone(order.delivery.phone)}
                                  </p>
                                  <p className="text-[#5c635f] leading-snug">
                                    {order.delivery.addressLabel ? `[${order.delivery.addressLabel}] ` : ''}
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
                              ) : (
                                <span className="text-xs text-[#8b928d]">รับเองที่ร้าน / ไม่ระบุที่อยู่</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 align-top text-right font-mono font-semibold text-[#171918] tabular-nums whitespace-nowrap">
                              {formatBaht(order.total)}
                            </td>
                            <td className="py-3.5 px-4 align-top whitespace-nowrap">
                              <span className={`text-xs font-medium ${meta.textClass}`}>{meta.label}</span>
                              {order.rider && (
                                <p
                                  className={`text-[11px] font-medium mt-1 ${
                                    order.rider.status === 'accepted'
                                      ? 'text-[#068448]'
                                      : order.rider.status === 'rejected'
                                      ? 'text-red-600'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {order.rider.status === 'accepted'
                                    ? `ไรเดอร์: ${order.rider.riderName} (รับงานแล้ว)`
                                    : order.rider.status === 'rejected'
                                    ? `${order.rider.riderName} ไม่รับงาน`
                                    : `รอ ${order.rider.riderName} รับงาน`}
                                </p>
                              )}
                              {order.paymentSlipUrl && (
                                <p className="text-[11px] text-[#068448] mt-1">
                                  <button
                                    type="button"
                                    onClick={() => onOpenQr(order)}
                                    className="hover:underline cursor-pointer"
                                  >
                                    แนบสลิปแล้ว · ดูสลิป
                                  </button>
                                </p>
                              )}
                              {order.deliveryProofUrl && (
                                <p className="text-[11px] text-[#068448] mt-1">
                                  <button
                                    type="button"
                                    onClick={() => onOpenQr(order)}
                                    className="hover:underline cursor-pointer"
                                  >
                                    มีรูปหลักฐานส่งของ · ดูรูป
                                  </button>
                                </p>
                              )}
                            </td>
                            <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenQr(order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#171918] border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] cursor-pointer"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>
                                    {order.deliveryProofUrl
                                      ? 'ดูรายละเอียด / หลักฐาน'
                                      : order.paymentSlipUrl
                                      ? 'ดู QR / สลิป'
                                      : 'QR'}
                                  </span>
                                </button>
                                {order.status === 'delivering' && order.rider?.status !== 'accepted' && (
                                  <button
                                    type="button"
                                    onClick={() => openAssignModal(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-sky-700 rounded hover:bg-sky-800 cursor-pointer"
                                  >
                                    <Bike className="w-3.5 h-3.5" />
                                    <span>
                                      {order.rider?.status === 'rejected'
                                        ? 'เลือกไรเดอร์ใหม่'
                                        : order.rider
                                        ? 'เปลี่ยนไรเดอร์'
                                        : 'เลือกไรเดอร์'}
                                    </span>
                                  </button>
                                )}
                                {meta.next && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (meta.next === 'completed') {
                                        openCompleteModal(order);
                                      } else if (meta.next === 'delivering') {
                                        openAssignModal(order);
                                      } else {
                                        void onUpdateOrderStatus(order.orderId, meta.next!);
                                      }
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#068448] rounded hover:bg-[#056b3a] cursor-pointer"
                                  >
                                    {meta.nextLabel}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          )}

          {/* Tab 2: Menu Management */}
          {tab === 'menu' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {shopMenu.length === 0 ? (
                <div className="col-span-full py-14 text-center bg-white border border-[#e4e6e1] rounded-lg">
                  <p className="text-base font-medium text-[#171918]">ร้านนี้ยังไม่มีเมนู</p>
                  <button
                    type="button"
                    onClick={() => openAddMenu('daily')}
                    className="mt-4 px-4 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
                  >
                    เพิ่มเมนูแรกของร้าน
                  </button>
                </div>
              ) : (
                shopMenu.map((item) => (
                  <div
                    key={item.itemId}
                    className={`bg-white border border-[#e4e6e1] rounded-lg overflow-hidden flex flex-col ${
                      !item.available ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-[#f1f2ee] overflow-hidden">
                      <FoodImage src={item.photoUrl} alt={item.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#5c635f] mb-1">
                        <span>{menuTypeLabel(item.type)}</span>
                        <span>{item.available ? 'เปิดขาย' : 'หมดชั่วคราว'}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#171918]">{item.name}</h3>
                      <p className="font-mono text-sm font-semibold text-[#171918] tabular-nums mt-1">
                        {formatBaht(item.price)}
                      </p>
                      {item.type === 'special' && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[#068448] mt-1.5">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>
                            {item.availableDays && item.availableDays.length > 0 && item.availableDays.length < 7
                              ? `แสดงวัน${formatWeekdaysThai(item.availableDays)}`
                              : 'แสดงทุกวัน'}
                          </span>
                        </p>
                      )}
                      <div className="mt-auto pt-4 flex items-center justify-between gap-2 border-t border-[#e4e6e1]">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateMenuItem(item.itemId, { available: !item.available });
                            await onRefresh();
                          }}
                          className="text-xs font-medium text-[#068448] hover:underline cursor-pointer"
                        >
                          {item.available ? 'ตั้งเป็นหมด' : 'เปิดขาย'}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditMenu(item)}
                            className="p-1.5 text-[#5c635f] hover:text-[#171918] hover:bg-[#f1f2ee] rounded cursor-pointer"
                            aria-label={`แก้ไข ${item.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteMenuItem(item.itemId);
                              await onRefresh();
                            }}
                            className="p-1.5 text-[#5c635f] hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            aria-label={`ลบ ${item.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 3: Rider List, Payout Summary & LINE Invite */}
          {tab === 'riders' && (
            <div className="space-y-6">
              {/* Rider Payout Summary */}
              <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-[#e4e6e1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#f8f8f6]">
                  <div className="space-y-0.5">
                    <h2 className="text-base font-semibold text-[#171918] flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-[#068448]" />
                      <span>สรุปยอดที่ต้องจ่ายให้ไรเดอร์</span>
                    </h2>
                    <p className="text-xs text-[#5c635f]">
                      คำนวณจากงานที่ไรเดอร์กดรับและส่งมอบเรียบร้อยแล้ว โดยใช้ค่าส่งตามแต่ละรายการสั่งซื้อ
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-[#eceee9] rounded-md text-xs self-start sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setPayoutScope('today')}
                      className={`px-3 py-1 rounded font-medium cursor-pointer transition-colors ${
                        payoutScope === 'today'
                          ? 'bg-white text-[#171918] shadow-sm'
                          : 'text-[#5c635f] hover:text-[#171918]'
                      }`}
                    >
                      วันนี้
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayoutScope('all')}
                      className={`px-3 py-1 rounded font-medium cursor-pointer transition-colors ${
                        payoutScope === 'all'
                          ? 'bg-white text-[#171918] shadow-sm'
                          : 'text-[#5c635f] hover:text-[#171918]'
                      }`}
                    >
                      ทั้งหมด
                    </button>
                  </div>
                </div>

                {/* Totals strip */}
                <div className="grid grid-cols-2 divide-x divide-[#e4e6e1] border-b border-[#e4e6e1]">
                  <div className="px-4 sm:px-6 py-3.5">
                    <p className="text-xs text-[#5c635f]">
                      งานที่ส่งมอบแล้ว{payoutScope === 'today' ? ' (วันนี้)' : ' (ทั้งหมด)'}
                    </p>
                    <p className="font-mono text-xl font-semibold text-[#171918] tabular-nums mt-0.5">
                      {riderPayoutSummary.totalJobs}
                      <span className="text-xs font-sans font-normal text-[#5c635f] ml-1">งาน</span>
                    </p>
                  </div>
                  <div className="px-4 sm:px-6 py-3.5">
                    <p className="text-xs text-[#5c635f]">ยอดรวมค่าส่งที่ต้องจ่าย</p>
                    <p className="font-mono text-xl font-semibold text-[#068448] tabular-nums mt-0.5">
                      {formatBaht(riderPayoutSummary.totalPayout)}
                    </p>
                  </div>
                </div>

                {riderPayoutSummary.rows.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-1">
                    <p className="text-sm font-medium text-[#171918]">ยังไม่มีข้อมูลยอดค่าส่งไรเดอร์</p>
                    <p className="text-xs text-[#5c635f]">
                      เมื่อมีงานที่ไรเดอร์รับและส่งมอบเรียบร้อยแล้ว ยอดที่ต้องจ่ายจะแสดงที่นี่อัตโนมัติ
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#e4e6e1]">
                    {riderPayoutSummary.rows.map((row) => {
                      const isExpanded = expandedPayoutRiderId === row.riderId;
                      return (
                        <li key={`payout-${row.riderId}`} className="bg-white">
                          <div className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[#171918]">{row.name}</span>
                                {!row.isActive && (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#f1f2ee] text-[#5c635f]">
                                    ลบออกจากรายชื่อแล้ว
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#5c635f] font-mono">
                                {row.phone ? `โทร ${formatPhone(row.phone)} · ` : ''}
                                ส่งมอบแล้ว {row.jobs.length} งาน
                              </p>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div className="text-left sm:text-right">
                                <p className="text-[11px] text-[#5c635f]">ยอดต้องจ่าย</p>
                                <p
                                  className={`font-mono text-base font-semibold tabular-nums ${
                                    row.totalFee > 0 ? 'text-[#068448]' : 'text-[#5c635f]'
                                  }`}
                                >
                                  {formatBaht(row.totalFee)}
                                </p>
                              </div>
                              {row.jobs.length > 0 && (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedPayoutRiderId((prev) =>
                                      prev === row.riderId ? null : row.riderId
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#171918] bg-[#f8f8f6] border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] cursor-pointer whitespace-nowrap"
                                >
                                  <span>{isExpanded ? 'ซ่อนรายการ' : 'ดูรายการ'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && row.jobs.length > 0 && (
                            <div className="px-4 sm:px-6 pb-4 pt-1 bg-[#f8f8f6] border-t border-[#e4e6e1]">
                              <div className="divide-y divide-[#e4e6e1]">
                                {row.jobs.map((job) => {
                                  const jobFee =
                                    typeof job.shippingFee === 'number' &&
                                    Number.isFinite(job.shippingFee) &&
                                    job.shippingFee > 0
                                      ? job.shippingFee
                                      : 0;
                                  return (
                                    <div
                                      key={`payout-job-${job.orderId}`}
                                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                    >
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <a
                                            href={`#order-${job.orderId}`}
                                            onClick={(e) => {
                                              e.preventDefault();
                                              onOpenQr(job);
                                            }}
                                            className="font-mono font-semibold text-[#068448] hover:underline inline-flex items-center gap-1"
                                          >
                                            <span>#{job.orderId}</span>
                                            <ExternalLink className="w-3 h-3" />
                                          </a>
                                          {job.deliveryType && (
                                            <span className="text-[#5c635f]">
                                              {deliveryTypeLabel(job.deliveryType)}
                                              {job.deliveryType === 'instant' &&
                                              typeof job.distanceKm === 'number'
                                                ? ` (${job.distanceKm.toFixed(1)} กม.)`
                                                : ''}
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-[#5c635f]">
                                          ส่งมอบเมื่อ {formatThaiDateTime(job.deliveredAt || job.createdAt)}
                                        </p>
                                      </div>
                                      <span className="font-mono font-semibold text-[#171918] tabular-nums shrink-0">
                                        {formatBaht(jobFee)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <form
                onSubmit={handleAddRider}
                className="max-w-xl bg-white border border-[#e4e6e1] rounded-lg p-5 sm:p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-[#171918] flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#068448]" />
                    <span>เพิ่มไรเดอร์ของร้าน</span>
                  </h2>
                  <p className="text-xs text-[#5c635f] leading-relaxed">
                    ระบบจะค้นหาบัญชี LINE ที่ผูกกับเบอร์โทรศัพท์นี้และส่งข้อความเชิญให้อัตโนมัติหากไรเดอร์เคยใช้งานผ่าน LINE OA แล้ว หากยังไม่เคยเชื่อมต่อ ระบบจะสร้างรหัสเชิญและลิงก์ให้ไรเดอร์กดทักไลน์ OA เพื่อยืนยันรับสิทธิ์
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#171918]">
                      ชื่อไรเดอร์ <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      placeholder="เช่น พี่บอย"
                      required
                      className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#171918]">
                      เบอร์โทรศัพท์ <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="tel"
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      placeholder="0812345678"
                      required
                      className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                    />
                  </div>
                </div>

                {riderError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                    {riderError}
                  </p>
                )}
                {riderMsg && (
                  <p className="text-xs text-[#068448] bg-[#eaf5ef] border border-[#c6e4d3] rounded px-3 py-2">
                    {riderMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={riderBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{riderBusy ? 'กำลังบันทึก...' : 'เพิ่มไรเดอร์และส่งคำเชิญ'}</span>
                </button>
              </form>

              {lastInvite && !lastInvite.invitePushSent && (
                <div className="max-w-xl rounded-lg border border-amber-200 bg-amber-50 p-4 sm:p-5 space-y-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-amber-900">
                      ขั้นตอนเชื่อม LINE สำหรับคุณ {lastInvite.rider.name}
                    </p>
                    <p className="text-xs text-amber-800 leading-relaxed">
                      ยังไม่พบ LINE ของเบอร์ <span className="font-mono">{formatPhone(lastInvite.rider.phone)}</span> ในระบบ (นโยบาย LINE ไม่อนุญาตให้แอดเพื่อนจากเบอร์โทรโดยตรง) กรุณาส่งข้อความหรือลิงก์ด้านล่างให้ไรเดอร์กดทัก LINE OA จากนั้นระบบจะส่งปุ่มกดคอนเฟิร์มให้อัตโนมัติครับ
                    </p>
                  </div>
                  <div className="bg-white border border-amber-200 rounded-md px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-[#171918]">
                      {lastInvite.inviteMessage}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          `cmd-${lastInvite.rider.riderId}`,
                          `ร้าน ${currentShop.name} เพิ่มคุณเป็นไรเดอร์ กรุณาทัก LINE OA${lineBasicId ? ` (${lineBasicId})` : ''} แล้วพิมพ์ส่งข้อความ: ${lastInvite.inviteMessage}${lastInvite.oaMessageUrl ? `\nหรือกดลิงก์: ${lastInvite.oaMessageUrl}` : ''}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#171918] bg-[#f8f8f6] border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === `cmd-${lastInvite.rider.riderId}` ? (
                        <Check className="w-3.5 h-3.5 text-[#068448]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>คัดลอกคำเชิญ</span>
                    </button>
                  </div>
                  {lastInvite.oaMessageUrl && (
                    <a
                      href={lastInvite.oaMessageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#068448] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>เปิดลิงก์เชื่อม LINE OA (ส่งต่อให้ไรเดอร์กดได้ทันที)</span>
                    </a>
                  )}
                </div>
              )}

              <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
                <div className="px-4 sm:px-6 py-3.5 border-b border-[#e4e6e1] flex items-center justify-between gap-2 bg-[#f8f8f6]">
                  <h3 className="text-sm font-semibold text-[#171918]">
                    รายชื่อไรเดอร์ของร้าน ({shopRiders.length})
                  </h3>
                  <span className="text-xs text-[#5c635f]">
                    พร้อมรับงาน {acceptedRiders.length} คน
                  </span>
                </div>

                {shopRiders.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-1.5">
                    <Bike className="w-8 h-8 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
                    <p className="text-sm font-medium text-[#171918]">ยังไม่มีไรเดอร์ในร้านนี้</p>
                    <p className="text-xs text-[#5c635f]">
                      เพิ่มชื่อและเบอร์โทรศัพท์ไรเดอร์ด้านบนเพื่อส่งคำเชิญผ่าน LINE OA
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#e4e6e1]">
                    {shopRiders.map((r) => {
                      const statusMeta = riderStatusMeta(r.status);
                      const linked = Boolean(r.lineUserId);
                      const inviteMsg = `RIDER ${r.inviteCode}`;
                      const oaUrl = buildOaLink(inviteMsg);
                      return (
                        <li
                          key={r.riderId}
                          className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#171918]">{r.name}</span>
                              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${statusMeta.className}`}>
                                {statusMeta.label}
                              </span>
                              <span
                                className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                                  linked
                                    ? 'bg-[#f3faf6] text-[#068448] border border-[#c6e4d3]'
                                    : 'bg-[#f1f2ee] text-[#5c635f]'
                                }`}
                              >
                                {linked ? 'เชื่อม LINE แล้ว' : 'ยังไม่เชื่อม LINE'}
                              </span>
                            </div>
                            <p className="text-xs text-[#5c635f] font-mono">
                              โทร {formatPhone(r.phone)} · รหัสเชิญ {r.inviteCode}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {!linked && oaUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyText(
                                    `row-${r.riderId}`,
                                    `ร้าน ${currentShop.name} เพิ่มคุณเป็นไรเดอร์ กรุณาทัก LINE OA${lineBasicId ? ` (${lineBasicId})` : ''} แล้วพิมพ์ส่งข้อความ: ${inviteMsg}\nหรือกดลิงก์: ${oaUrl}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] cursor-pointer"
                              >
                                {copiedKey === `row-${r.riderId}` ? (
                                  <Check className="w-3.5 h-3.5 text-[#068448]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>คัดลอกลิงก์เชิญ</span>
                              </button>
                            )}
                            {r.status !== 'accepted' && (
                              <button
                                type="button"
                                disabled={resendingRiderId === r.riderId}
                                onClick={() => void handleResendInvite(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#068448] bg-[#f3faf6] border border-[#c6e4d3] rounded hover:bg-[#e3f3ea] disabled:opacity-60 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${resendingRiderId === r.riderId ? 'animate-spin' : ''}`}
                                />
                                <span>ส่งคำเชิญ</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteRider(r)}
                              className="p-1.5 text-[#5c635f] hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              aria-label={`ลบไรเดอร์ ${r.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Tab 4: Edit Shop & PromptPay */}
          {tab === 'shop' && (
            <form
              onSubmit={handleUpdateShop}
              className="max-w-xl bg-white border border-[#e4e6e1] rounded-lg p-6 space-y-5"
            >
              <div>
                <h2 className="text-base font-semibold text-[#171918]">ตั้งค่าร้านค้าและ PromptPay</h2>
                <p className="text-xs text-[#5c635f] mt-0.5">
                  ข้อมูลนี้ใช้สร้าง PromptPay QR Code อัตโนมัติทุกครั้งที่ลูกค้าสั่งซื้อ
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#171918]">ชื่อร้านค้า</label>
                <input
                  type="text"
                  value={editShopName}
                  onChange={(e) => setEditShopName(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#171918]">
                  เบอร์โทรศัพท์ (10 หลัก) หรือเลขบัตรประชาชน 13 หลักที่ผูก PromptPay
                </label>
                <input
                  type="text"
                  value={editShopPromptPay}
                  onChange={(e) => setEditShopPromptPay(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                />
              </div>
              {currentShop.promptpayQrUrl && (
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-lg bg-[#f8f8f6] border border-[#e4e6e1]">
                  <div className="w-36 rounded-lg overflow-hidden border border-[#113d76]/25 bg-white shadow-sm shrink-0">
                    <ThaiQrPaymentHeader compact />
                    <div className="p-2 flex justify-center">
                      <img
                        src={`${currentShop.promptpayQrUrl}?pp=${encodeURIComponent(currentShop.promptpayId)}`}
                        alt={`PromptPay QR ${currentShop.name}`}
                        className="w-28 h-28 object-contain"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <div>
                      <p className="text-xs font-semibold text-[#171918]">
                        QR Code รับเงินประจำร้าน (บันทึกแล้ว)
                      </p>
                      <p className="text-[11px] text-[#5c635f] mt-0.5 leading-relaxed">
                        ระบบสร้างอัตโนมัติทันทีที่บันทึก PromptPay ใช้แสดงให้ลูกค้าดูและสแกนจ่ายได้ทันที
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={downloadingShopQr}
                      onClick={() => {
                        if (!currentShop.promptpayQrUrl) return;
                        setDownloadingShopQr(true);
                        void downloadQrPng({
                          url: currentShop.promptpayQrUrl,
                          filename: `promptpay-shop-${currentShop.shopId}.png`,
                        }).finally(() => setDownloadingShopQr(false));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] disabled:opacity-60 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#068448]" />
                      <span>{downloadingShopQr ? 'กำลังดาวน์โหลด...' : 'ดาวน์โหลด QR ร้าน (PNG)'}</span>
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#171918]">คำอธิบายร้าน (ไม่บังคับ)</label>
                <textarea
                  rows={2}
                  value={editShopDesc}
                  onChange={(e) => setEditShopDesc(e.target.value)}
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448] resize-none"
                />
              </div>
              <div className="space-y-2 pt-2 border-t border-[#e4e6e1]">
                <div>
                  <label className="block text-xs font-medium text-[#171918]">
                    รูปแบบการจัดส่งที่เปิดรับ <span className="text-red-600">*</span>
                  </label>
                  <p className="text-[11px] text-[#5c635f] mt-0.5">
                    เลือกเปิดหรือปิดได้ตามต้องการ (ต้องเปิดอย่างน้อย 1 รูปแบบ)
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-pressed={editAllowPreorder}
                    onClick={() => {
                      if (editAllowPreorder && !editAllowInstant) {
                        setEditShopIsError(true);
                        setEditShopMsg('ต้องเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)');
                        return;
                      }
                      setEditShopMsg(null);
                      setEditShopIsError(false);
                      setEditAllowPreorder((prev) => {
                        const next = !prev;
                        if (next && editPreorderSlots.length === 0) {
                          setEditPreorderSlots([...PREORDER_SLOTS]);
                        }
                        return next;
                      });
                    }}
                    className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                      editAllowPreorder
                        ? 'border-[#068448] bg-[#f3faf6]'
                        : 'border-[#e4e6e1] bg-[#f8f8f6] opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#171918]">พรีออเดอร์</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          editAllowPreorder
                            ? 'bg-[#068448] text-white'
                            : 'bg-[#e4e6e1] text-[#5c635f]'
                        }`}
                      >
                        {editAllowPreorder ? 'เปิดรับ' : 'ปิด'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5c635f] mt-1">
                      ส่งตามรอบเวลา ค่าส่งคงที่
                    </p>
                  </button>

                  <button
                    type="button"
                    aria-pressed={editAllowInstant}
                    onClick={() => {
                      if (editAllowInstant && !editAllowPreorder) {
                        setEditShopIsError(true);
                        setEditShopMsg('ต้องเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ (พรีออเดอร์ หรือ ส่งทันที)');
                        return;
                      }
                      setEditShopMsg(null);
                      setEditShopIsError(false);
                      setEditAllowInstant((prev) => !prev);
                    }}
                    className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                      editAllowInstant
                        ? 'border-[#068448] bg-[#f3faf6]'
                        : 'border-[#e4e6e1] bg-[#f8f8f6] opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#171918]">ส่งทันที</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          editAllowInstant
                            ? 'bg-[#068448] text-white'
                            : 'bg-[#e4e6e1] text-[#5c635f]'
                        }`}
                      >
                        {editAllowInstant ? 'เปิดรับ' : 'ปิด'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5c635f] mt-1">
                      คิดค่าส่งตามระยะทางจากร้าน
                    </p>
                  </button>
                </div>

                {editAllowPreorder && (
                  <div className="rounded-md border border-[#e4e6e1] bg-[#f8f8f6] p-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[#171918]">
                          ช่วงเวลาพรีออเดอร์ที่เปิดรับ <span className="text-red-600">*</span>
                        </p>
                        <p className="text-[11px] text-[#5c635f] mt-0.5">
                          เลือกเปิดหรือปิดได้ตามต้องการ (อย่างน้อย 1 ช่วงเวลา) · เปิดอยู่ {editPreorderSlots.length}/{PREORDER_SLOTS.length}
                        </p>
                      </div>
                      {editPreorderSlots.length < PREORDER_SLOTS.length && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditShopMsg(null);
                            setEditShopIsError(false);
                            setEditPreorderSlots([...PREORDER_SLOTS]);
                          }}
                          className="text-[11px] font-medium text-[#068448] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          เปิดทั้งหมด
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PREORDER_SLOTS.map((slot) => {
                        const selected = editPreorderSlots.includes(slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              togglePreorderSlot(
                                editPreorderSlots,
                                slot,
                                editAllowPreorder,
                                setEditPreorderSlots,
                                (msg) => {
                                  setEditShopIsError(true);
                                  setEditShopMsg(msg);
                                },
                                () => {
                                  if (editShopIsError) {
                                    setEditShopMsg(null);
                                    setEditShopIsError(false);
                                  }
                                }
                              )
                            }
                            className={`px-2.5 py-2 rounded border text-xs font-medium font-mono tabular-nums flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#068448] bg-[#eaf5ef] text-[#068448]'
                                : 'border-[#e4e6e1] bg-white text-[#5c635f] opacity-75'
                            }`}
                          >
                            <span className="truncate">{slot.replace(' น.', '')}</span>
                            <span
                              className={`text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                selected ? 'bg-[#068448] text-white' : 'bg-[#e4e6e1] text-[#5c635f]'
                              }`}
                            >
                              {selected ? 'เปิด' : 'ปิด'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-3 pt-2 border-t border-[#e4e6e1]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <label className="block text-xs font-medium text-[#171918]">
                      วันและเวลาเปิด-ปิดร้าน <span className="text-red-600">*</span>
                    </label>
                    <p className="text-[11px] text-[#5c635f] mt-0.5">
                      เลือกวันที่ร้านเปิดทำการ (อย่างน้อย 1 วัน) และกำหนดช่วงเวลาเปิด–ปิด
                    </p>
                  </div>
                  {editOpenDays.length < 7 && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditShopMsg(null);
                        setEditShopIsError(false);
                        setEditOpenDays([...ALL_WEEKDAYS]);
                      }}
                      className="text-[11px] font-medium text-[#068448] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      เปิดทุกวัน
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_OPTIONS.map((day) => {
                    const selected = editOpenDays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          toggleOpenDay(
                            editOpenDays,
                            day.value,
                            setEditOpenDays,
                            (msg) => {
                              setEditShopIsError(true);
                              setEditShopMsg(msg);
                            },
                            () => {
                              if (editShopIsError) {
                                setEditShopMsg(null);
                                setEditShopIsError(false);
                              }
                            }
                          )
                        }
                        className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#068448] bg-[#eaf5ef] text-[#068448]'
                            : 'border-[#e4e6e1] bg-white text-[#5c635f] hover:border-[#b9c0bc]'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#171918]">เวลาเปิดร้าน</label>
                    <input
                      type="time"
                      value={editOpenTime}
                      onChange={(e) => setEditOpenTime(e.target.value)}
                      required
                      className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#171918]">เวลาปิดร้าน</label>
                    <input
                      type="time"
                      value={editCloseTime}
                      onChange={(e) => setEditCloseTime(e.target.value)}
                      required
                      className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#171918]">
                    โหมดเปิด–ปิดร้าน (แมนนวล / ตามตาราง)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'auto', label: 'ตามตาราง' },
                        { id: 'open', label: 'เปิดร้านเอง' },
                        { id: 'closed', label: 'ปิดร้านเอง' },
                      ] as const
                    ).map((opt) => {
                      const active = editManualStatus === opt.id;
                      const activeStyle =
                        opt.id === 'closed'
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : 'border-[#068448] bg-[#eaf5ef] text-[#068448]';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setEditManualStatus(opt.id)}
                          className={`py-2 px-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                            active ? activeStyle : 'border-[#e4e6e1] bg-white text-[#5c635f]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="space-y-2 pt-2 border-t border-[#e4e6e1]">
                <div>
                  <label className="block text-xs font-medium text-[#171918]">
                    พิกัดร้านค้า (ใช้คำนวณระยะทางและค่าขนส่งแบบ "ส่งทันที")
                  </label>
                  <p className="text-[11px] text-[#5c635f] mt-0.5">
                    3 กม.แรก 20 บาท · กม.ถัดไป 5 บาท/กม.
                  </p>
                </div>
                <MapLocationPicker
                  lat={editShopLat}
                  lng={editShopLng}
                  heightClass="h-48"
                  onChange={({ lat: nextLat, lng: nextLng, suggestedAddress }) => {
                    setEditShopLat(nextLat);
                    setEditShopLng(nextLng);
                    if (suggestedAddress && !editShopAddress.trim()) {
                      setEditShopAddress(suggestedAddress);
                    }
                  }}
                />
                <input
                  type="text"
                  value={editShopAddress}
                  onChange={(e) => setEditShopAddress(e.target.value)}
                  placeholder="ที่อยู่หน้าร้าน (เช่น ซอยอารีย์ 2 เขตพญาไท)"
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
                />
              </div>
              {editShopMsg && (
                <p
                  className={`text-xs rounded px-3 py-2 ${
                    editShopIsError
                      ? 'text-red-700 bg-red-50 border border-red-200'
                      : 'text-[#068448] bg-[#eaf5ef]'
                  }`}
                >
                  {editShopMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
              </button>
            </form>
          )}
        </>
      )}

      {/* Modal: Register New Shop */}
      {myShops.length === 0 && showNewShop && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/40" onClick={() => setShowNewShop(false)} aria-hidden="true" />
          <form
            onSubmit={handleCreateShop}
            className="relative z-10 w-full max-w-md bg-white border border-[#e4e6e1] rounded-t-2xl sm:rounded-lg shadow-xl p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#171918]">ลงทะเบียนร้านค้าใหม่</h3>
              <button
                type="button"
                onClick={() => setShowNewShop(false)}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">ชื่อร้านค้า</label>
              <input
                type="text"
                value={newShopName}
                onChange={(e) => setNewShopName(e.target.value)}
                placeholder="เช่น ครัวป้าณีอาหารตามสั่ง"
                required
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">PromptPay ID (เบอร์ 10 หลัก หรือเลขบัตร 13 หลัก)</label>
              <input
                type="text"
                value={newShopPromptPay}
                onChange={(e) => setNewShopPromptPay(e.target.value)}
                placeholder="0812345678"
                required
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">คำอธิบายร้าน (ไม่บังคับ)</label>
              <textarea
                rows={2}
                value={newShopDesc}
                onChange={(e) => setNewShopDesc(e.target.value)}
                placeholder="อาหารปรุงสดใหม่ ส่งไวในหมู่บ้าน"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448] resize-none"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#171918]">
                รูปแบบการจัดส่งที่เปิดรับ (ต้องเปิดอย่างน้อย 1 รูปแบบ)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={newAllowPreorder}
                  onClick={() => {
                    if (newAllowPreorder && !newAllowInstant) {
                      setShopFormError('ต้องเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ');
                      return;
                    }
                    setShopFormError(null);
                    setNewAllowPreorder((prev) => {
                      const next = !prev;
                      if (next && newPreorderSlots.length === 0) {
                        setNewPreorderSlots([...PREORDER_SLOTS]);
                      }
                      return next;
                    });
                  }}
                  className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    newAllowPreorder
                      ? 'border-[#068448] bg-[#f3faf6]'
                      : 'border-[#e4e6e1] bg-[#f8f8f6] opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[#171918]">พรีออเดอร์</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        newAllowPreorder
                          ? 'bg-[#068448] text-white'
                          : 'bg-[#e4e6e1] text-[#5c635f]'
                      }`}
                    >
                      {newAllowPreorder ? 'เปิด' : 'ปิด'}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={newAllowInstant}
                  onClick={() => {
                    if (newAllowInstant && !newAllowPreorder) {
                      setShopFormError('ต้องเปิดรูปแบบการจัดส่งอย่างน้อย 1 รูปแบบ');
                      return;
                    }
                    setShopFormError(null);
                    setNewAllowInstant((prev) => !prev);
                  }}
                  className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                    newAllowInstant
                      ? 'border-[#068448] bg-[#f3faf6]'
                      : 'border-[#e4e6e1] bg-[#f8f8f6] opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[#171918]">ส่งทันที</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        newAllowInstant
                          ? 'bg-[#068448] text-white'
                          : 'bg-[#e4e6e1] text-[#5c635f]'
                      }`}
                    >
                      {newAllowInstant ? 'เปิด' : 'ปิด'}
                    </span>
                  </div>
                </button>
              </div>
              {newAllowPreorder && (
                <div className="rounded-md border border-[#e4e6e1] bg-[#f8f8f6] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-[#171918]">
                      ช่วงเวลาพรีออเดอร์ (อย่างน้อย 1 ช่วง)
                    </p>
                    {newPreorderSlots.length < PREORDER_SLOTS.length && (
                      <button
                        type="button"
                        onClick={() => {
                          setShopFormError(null);
                          setNewPreorderSlots([...PREORDER_SLOTS]);
                        }}
                        className="text-[11px] font-medium text-[#068448] hover:underline cursor-pointer"
                      >
                        เปิดทั้งหมด
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PREORDER_SLOTS.map((slot) => {
                      const selected = newPreorderSlots.includes(slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            togglePreorderSlot(
                              newPreorderSlots,
                              slot,
                              newAllowPreorder,
                              setNewPreorderSlots,
                              (msg) => setShopFormError(msg),
                              () => setShopFormError(null)
                            )
                          }
                          className={`px-2 py-1.5 rounded border text-[11px] font-medium font-mono tabular-nums flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#068448] bg-[#eaf5ef] text-[#068448]'
                              : 'border-[#e4e6e1] bg-white text-[#5c635f] opacity-75'
                          }`}
                        >
                          <span className="truncate">{slot.replace(' น.', '')}</span>
                          <span
                            className={`text-[10px] font-sans font-semibold px-1 py-0.5 rounded shrink-0 ${
                              selected ? 'bg-[#068448] text-white' : 'bg-[#e4e6e1] text-[#5c635f]'
                            }`}
                          >
                            {selected ? 'เปิด' : 'ปิด'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#171918]">
                  วันและเวลาเปิด-ปิดร้าน (อย่างน้อย 1 วัน)
                </label>
                {newOpenDays.length < 7 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShopFormError(null);
                      setNewOpenDays([...ALL_WEEKDAYS]);
                    }}
                    className="text-[11px] font-medium text-[#068448] hover:underline cursor-pointer"
                  >
                    เปิดทุกวัน
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS.map((day) => {
                  const selected = newOpenDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        toggleOpenDay(
                          newOpenDays,
                          day.value,
                          setNewOpenDays,
                          (msg) => setShopFormError(msg),
                          () => setShopFormError(null)
                        )
                      }
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#068448] bg-[#eaf5ef] text-[#068448]'
                          : 'border-[#e4e6e1] bg-white text-[#5c635f]'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] text-[#5c635f]">เวลาเปิดร้าน</label>
                  <input
                    type="time"
                    value={newOpenTime}
                    onChange={(e) => setNewOpenTime(e.target.value)}
                    required
                    className="w-full rounded-md border border-[#e4e6e1] px-2.5 py-1.5 text-sm font-mono focus:outline-none focus:border-[#068448]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] text-[#5c635f]">เวลาปิดร้าน</label>
                  <input
                    type="time"
                    value={newCloseTime}
                    onChange={(e) => setNewCloseTime(e.target.value)}
                    required
                    className="w-full rounded-md border border-[#e4e6e1] px-2.5 py-1.5 text-sm font-mono focus:outline-none focus:border-[#068448]"
                  />
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">
                พิกัดร้านค้า (ใช้คำนวณค่าขนส่งแบบ "ส่งทันที")
              </label>
              <MapLocationPicker
                lat={newShopLat}
                lng={newShopLng}
                heightClass="h-44"
                onChange={({ lat: nextLat, lng: nextLng, suggestedAddress }) => {
                  setNewShopLat(nextLat);
                  setNewShopLng(nextLng);
                  if (suggestedAddress && !newShopAddress.trim()) {
                    setNewShopAddress(suggestedAddress);
                  }
                }}
              />
              <input
                type="text"
                value={newShopAddress}
                onChange={(e) => setNewShopAddress(e.target.value)}
                placeholder="ที่อยู่หน้าร้าน (ไม่บังคับ)"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>
            {shopFormError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{shopFormError}</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewShop(false)}
                className="px-4 py-2 text-sm font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'ลงทะเบียนร้านค้า'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add / Edit Menu Item */}
      {showMenuModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/40" onClick={() => setShowMenuModal(false)} aria-hidden="true" />
          <form
            onSubmit={handleSaveMenu}
            className="relative z-10 w-full max-w-md bg-white border border-[#e4e6e1] rounded-t-2xl sm:rounded-lg shadow-xl p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#171918]">
                {editingItem ? 'แก้ไขเมนู' : `เพิ่ม${menuTypeLabel(itemType)}`}
              </h3>
              <button
                type="button"
                onClick={() => setShowMenuModal(false)}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['daily', 'special'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setItemType(t)}
                  className={`py-2 text-xs font-medium rounded-md border cursor-pointer ${
                    itemType === t
                      ? 'bg-[#eaf5ef] border-[#068448] text-[#068448]'
                      : 'bg-white border-[#e4e6e1] text-[#5c635f]'
                  }`}
                >
                  {menuTypeLabel(t)}
                </button>
              ))}
            </div>

            {itemType === 'special' && (
              <div className="space-y-2.5 p-3 rounded-md bg-[#f8f8f6] border border-[#e4e6e1]">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#171918]">
                    วันแสดงเมนูพิเศษ (ไม่เลือก = แสดงทุกวัน)
                  </label>
                  {itemAvailableDays.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setItemAvailableDays([])}
                      className="text-[11px] font-medium text-[#068448] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      แสดงทุกวัน
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_OPTIONS.map((day) => {
                    const selected = itemAvailableDays.includes(day.value);
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleAvailableDay(day.value)}
                        aria-pressed={selected}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-[#068448] border-[#068448] text-white'
                            : 'bg-white border-[#e4e6e1] text-[#5c635f] hover:text-[#171918] hover:border-[#9aa29d]'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#5c635f]">
                  {itemAvailableDays.length === 0 || itemAvailableDays.length === 7
                    ? 'สถานะ: แสดงทุกวัน'
                    : `สถานะ: แสดงเฉพาะวัน${formatWeekdaysThai(itemAvailableDays)}`}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">ชื่อเมนู</label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="เช่น ข้าวกะเพราหมูกรอบ"
                required
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">ราคา (บาท)</label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
                placeholder="55"
                required
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#171918]">รายละเอียด (ไม่บังคับ)</label>
              <textarea
                rows={2}
                value={itemDesc}
                onChange={(e) => setItemDesc(e.target.value)}
                placeholder="วัตถุดิบหรือจุดเด่นของเมนูนี้"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448] resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#171918]">รูปภาพเมนู (ไม่บังคับ)</label>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {itemPhotoUrl ? (
                <div className="relative rounded-md overflow-hidden border border-[#e4e6e1]">
                  <FoodImage src={itemPhotoUrl} alt={itemName || 'ตัวอย่างรูปเมนู'} className="w-full h-40 object-cover" />
                  <button
                    type="button"
                    onClick={() => setItemPhotoUrl(null)}
                    className="absolute top-2 right-2 px-2 py-1 text-xs bg-black/70 text-white rounded cursor-pointer"
                  >
                    ลบรูป
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full py-6 border border-dashed border-[#c7ccc8] rounded-md flex flex-col items-center justify-center gap-1.5 text-xs text-[#5c635f] hover:border-[#068448] hover:text-[#068448] transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-5 h-5" />
                  <span>{uploading ? 'กำลังอัปโหลด...' : 'คลิกเพื่ออัปโหลดรูป (PNG / JPG / WEBP)'}</span>
                </button>
              )}
            </div>

            {itemError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{itemError}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMenuModal(false)}
                className="px-4 py-2 text-sm font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="px-5 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกเมนู'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Mark Order Completed with Optional Delivery Proof Photo */}
      {completingOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/40" onClick={closeCompleteModal} aria-hidden="true" />
          <form
            onSubmit={handleConfirmComplete}
            className="relative z-10 w-full max-w-md bg-white border border-[#e4e6e1] rounded-t-2xl sm:rounded-lg shadow-xl p-4 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#171918]">
                  ยืนยันการจัดส่งสำเร็จ #{completingOrder.orderId}
                </h3>
                <p className="text-xs text-[#5c635f] mt-0.5">
                  สามารถถ่ายหรือเลือกรูปภาพหลักฐานการส่งอาหารแนบให้ลูกค้าได้
                </p>
              </div>
              <button
                type="button"
                onClick={closeCompleteModal}
                disabled={completingBusy}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#171918]">
                รูปภาพหลักฐานการจัดส่ง (ไม่บังคับ)
              </label>
              <input
                ref={proofInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                onChange={handleProofFileChange}
                className="hidden"
              />
              {proofDataUrl ? (
                <div className="space-y-2 rounded-md border border-[#c6e4d3] bg-[#f6fbf8] p-3">
                  <img
                    src={proofDataUrl}
                    alt="ตัวอย่างรูปหลักฐานการจัดส่ง"
                    className="w-full max-h-60 object-contain rounded bg-white border border-[#e4e6e1]"
                  />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[#5c635f]">{proofFileName || 'รูปหลักฐานการจัดส่ง'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setProofDataUrl(null);
                        setProofFileName('');
                      }}
                      className="inline-flex items-center gap-1 text-[#5c635f] hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบรูป</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => proofInputRef.current?.click()}
                  className="w-full py-6 px-4 border border-dashed border-[#068448]/60 bg-[#f6fbf8] rounded-md flex flex-col items-center justify-center gap-1.5 text-center hover:bg-[#eaf5ef] transition-colors cursor-pointer"
                >
                  <Camera className="w-6 h-6 text-[#068448]" />
                  <span className="text-xs font-medium text-[#068448]">
                    ถ่ายรูป / เลือกรูปหลักฐานการจัดส่ง
                  </span>
                  <span className="text-[11px] text-[#5c635f]">
                    รองรับ PNG, JPG, WEBP (ไม่เกิน 5 MB)
                  </span>
                </button>
              )}
              {proofError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {proofError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeCompleteModal}
                disabled={completingBusy}
                className="px-4 py-2 text-sm font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={completingBusy}
                className="px-5 py-2 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {completingBusy ? 'กำลังบันทึก...' : 'ยืนยันส่งแล้ว'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Assign / Reassign Rider for Delivery */}
      {assigningOrder && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => {
              if (!assignBusyId) setAssigningOrder(null);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-[#e4e6e1] rounded-t-2xl sm:rounded-lg shadow-xl p-4 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-[#171918]">
                  เลือกไรเดอร์จัดส่ง #{assigningOrder.orderId}
                </h3>
                <p className="text-xs text-[#5c635f] mt-0.5">
                  ระบบจะส่งรายละเอียดงานไปที่ LINE ของไรเดอร์เพื่อให้กดยืนยันรับงาน
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(assignBusyId)}
                onClick={() => setAssigningOrder(null)}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {assigningOrder.rider?.status === 'rejected' && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                ไรเดอร์ {assigningOrder.rider.riderName} ไม่รับงานออเดอร์นี้ กรุณาเลือกไรเดอร์คนอื่น
              </div>
            )}

            {acceptedRiders.length === 0 ? (
              <div className="py-6 text-center rounded-md border border-dashed border-[#e4e6e1] bg-[#f8f8f6] space-y-2">
                <p className="text-sm font-medium text-[#171918]">
                  ยังไม่มีไรเดอร์ที่กดยืนยันเข้าร่วมร้าน
                </p>
                <p className="text-xs text-[#5c635f]">
                  เพิ่มไรเดอร์และให้ไรเดอร์กดยืนยันทาง LINE OA ก่อนมอบหมายงาน
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAssigningOrder(null);
                    setTab('riders');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>ไปที่แท็ปไรเดอร์</span>
                </button>
              </div>
            ) : (
              <ul className="space-y-2">
                {acceptedRiders.map((r) => {
                  const rejectedBefore = Boolean(assigningOrder.rejectedRiderIds?.includes(r.riderId));
                  const isCurrentWaiting =
                    assigningOrder.rider?.riderId === r.riderId && assigningOrder.rider.status === 'waiting';
                  const hasLine = Boolean(r.lineUserId);
                  return (
                    <li
                      key={r.riderId}
                      className="rounded-md border border-[#e4e6e1] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#171918]">{r.name}</span>
                          {rejectedBefore && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                              ปฏิเสธงานนี้แล้ว
                            </span>
                          )}
                          {isCurrentWaiting && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              กำลังรอตอบรับ
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-[#5c635f] mt-0.5">
                          โทร {formatPhone(r.phone)}
                          {!hasLine ? ' · ยังไม่เชื่อม LINE' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!hasLine || Boolean(assignBusyId)}
                        onClick={() => void handleAssignRider(assigningOrder, r)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#068448] rounded hover:bg-[#056b3a] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {assignBusyId === r.riderId
                            ? 'กำลังส่ง...'
                            : isCurrentWaiting
                            ? 'ส่งซ้ำ'
                            : 'ส่งงานให้คนนี้'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {assignError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                {assignError}
              </p>
            )}

            <div className="pt-2 border-t border-[#e4e6e1] flex flex-wrap items-center justify-between gap-2">
              {assigningOrder.status !== 'delivering' && (
                <button
                  type="button"
                  disabled={Boolean(assignBusyId)}
                  onClick={() => void handleSelfDeliver(assigningOrder)}
                  className="text-xs font-medium text-[#5c635f] hover:text-[#171918] hover:underline cursor-pointer"
                >
                  {assignBusyId === 'self'
                    ? 'กำลังเปลี่ยนสถานะ...'
                    : 'ร้านจัดส่งเอง (เปลี่ยนเป็นกำลังจัดส่ง)'}
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(assignBusyId)}
                onClick={() => setAssigningOrder(null)}
                className="ml-auto px-4 py-2 text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Monthly Subscription Payment & Slip Upload */}
      {showSubPayModal && currentShop && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => !subBusy && setShowSubPayModal(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSubmitSubscriptionSlip}
            className="relative z-10 w-full max-w-md bg-white border border-[#e4e6e1] rounded-t-2xl sm:rounded-xl shadow-xl p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-[#171918]">ชำระค่าบริการรายเดือน</h3>
                <p className="text-xs text-[#5c635f] mt-0.5">
                  ร้าน {currentShop.name} · ทดลองใช้ฟรี {subscriptionConfig?.trialDays ?? DEFAULT_TRIAL_DAYS} วัน
                </p>
              </div>
              <button
                type="button"
                disabled={subBusy}
                onClick={() => setShowSubPayModal(false)}
                className="p-1 text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#f6fbf8] border border-[#c6e4d3] p-4 space-y-3 text-center">
              <div>
                <p className="text-xs text-[#5c635f]">ยอดชำระรายเดือน (ใช้งานได้ 30 วัน)</p>
                <p className="font-mono text-2xl font-bold text-[#068448] tabular-nums mt-0.5">
                  {formatBaht(subscriptionConfig?.monthlyFee ?? DEFAULT_MONTHLY_FEE)}
                </p>
              </div>

              {subscriptionConfig?.promptpayQrUrl ? (
                <div className="w-44 mx-auto rounded-lg overflow-hidden border border-[#113d76]/25 bg-white shadow-sm">
                  <ThaiQrPaymentHeader compact />
                  <div className="p-2.5 flex justify-center">
                    <img
                      src={`${subscriptionConfig.promptpayQrUrl}?pp=${encodeURIComponent(subscriptionConfig.promptpayId)}`}
                      alt="PromptPay QR ค่าบริการรายเดือน"
                      className="w-36 h-36 object-contain"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded bg-white border border-[#e4e6e1] p-3 text-xs text-[#5c635f]">
                  แอดมินระบบยังไม่ได้ตั้งค่า PromptPay QR กรุณาติดต่อแอดมินหรือชำระตามรายละเอียดด้านล่าง
                </div>
              )}

              {subscriptionConfig?.promptpayId && (
                <p className="font-mono text-xs font-semibold text-[#171918]">
                  PromptPay: {formatPromptPay(subscriptionConfig.promptpayId)}
                </p>
              )}
              {subscriptionConfig?.bankNote && (
                <p className="text-xs text-[#5c635f] leading-relaxed">{subscriptionConfig.bankNote}</p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#171918]">
                แนบสลิปการโอนเงิน <span className="text-red-600">*</span>
              </label>
              <input
                ref={subSlipInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSubSlipChange}
                className="hidden"
              />
              {subSlipDataUrl ? (
                <div className="relative rounded-lg border border-[#e4e6e1] bg-[#f8f8f6] p-2 space-y-2">
                  <img
                    src={subSlipDataUrl}
                    alt="ตัวอย่างสลิป"
                    className="max-h-52 mx-auto rounded object-contain"
                  />
                  <div className="flex items-center justify-between text-xs px-1">
                    <span className="text-[#5c635f] truncate">{subSlipName || 'แนบสลิปแล้ว'}</span>
                    <button
                      type="button"
                      onClick={() => subSlipInputRef.current?.click()}
                      className="font-medium text-[#068448] hover:underline shrink-0 cursor-pointer"
                    >
                      เปลี่ยนรูป
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => subSlipInputRef.current?.click()}
                  className="w-full py-6 border-2 border-dashed border-[#c6e4d3] rounded-lg bg-[#f6fbf8] hover:bg-[#eaf5ef] text-center space-y-1 cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-6 h-6 text-[#068448] mx-auto" />
                  <p className="text-xs font-semibold text-[#068448]">เลือกรูปสลิปการโอนเงิน</p>
                  <p className="text-[11px] text-[#5c635f]">PNG, JPG หรือ WEBP ไม่เกิน 5 MB</p>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">
                หมายเหตุถึงแอดมิน (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={subNote}
                onChange={(e) => setSubNote(e.target.value)}
                placeholder="เช่น โอนจากบัญชีชื่อ... เวลา 12:30"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>

            {subError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                {subError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={subBusy}
                onClick={() => setShowSubPayModal(false)}
                className="px-4 py-2 text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="submit"
                disabled={subBusy}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                {subBusy ? 'กำลังส่งสลิป...' : 'แจ้งชำระเงินและส่งแอดมินตรวจสอบ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

