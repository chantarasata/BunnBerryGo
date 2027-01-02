import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Store,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import type { AdminOverview, Shop, SubscriptionPayment } from '../types';
import { api } from '../lib/api';
import { formatBaht, formatPhone, formatPromptPay, formatThaiDateTime } from '../lib/format';
import { DEFAULT_MONTHLY_FEE, DEFAULT_TRIAL_DAYS, formatShortThaiDate, getShopSubscriptionState } from '../lib/subscription';
import { ThaiQrPaymentHeader } from './ThaiQrPaymentHeader';

type AdminTab = 'payments' | 'shops' | 'settings';

interface AdminViewProps {
  onExit?: () => void;
  onNotify?: (msg: string) => void;
}

export function AdminView({ onExit, onNotify }: AdminViewProps) {
  const [token, setToken] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(false);

  // Auth forms
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Console state
  const [tab, setTab] = useState<AdminTab>('payments');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [consoleError, setConsoleError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Payment preview & reject state
  const [previewSlipUrl, setPreviewSlipUrl] = useState<string | null>(null);
  const [rejectingPayment, setRejectingPayment] = useState<SubscriptionPayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Lock shop modal state
  const [lockingShop, setLockingShop] = useState<Shop | null>(null);
  const [lockReason, setLockReason] = useState('');

  // Settings form state
  const [cfgFee, setCfgFee] = useState(String(DEFAULT_MONTHLY_FEE));
  const [cfgTrialDays, setCfgTrialDays] = useState(String(DEFAULT_TRIAL_DAYS));
  const [cfgPromptPay, setCfgPromptPay] = useState('');
  const [cfgBankNote, setCfgBankNote] = useState('');
  const [cfgSaving, setCfgSaving] = useState(false);
  const [cfgMsg, setCfgMsg] = useState<string | null>(null);
  const [cfgIsError, setCfgIsError] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.adminStatus(null);
        if (!active) return;
        setConfigured(res.configured);
      } catch (err) {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบสถานะแอดมินได้');
      } finally {
        if (active) setStatusLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(async (activeToken: string) => {
    setLoadingOverview(true);
    setConsoleError(null);
    try {
      const data = await api.adminOverview(activeToken);
      setOverview(data);
      setCfgFee(String(data.config.monthlyFee));
      setCfgTrialDays(String(data.config.trialDays));
      setCfgPromptPay(data.config.promptpayId || '');
      setCfgBankNote(data.config.bankNote || '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลแอดมินได้';
      if (msg.includes('หมดอายุ') || msg.includes('เข้าสู่ระบบ')) {
        setToken(null);
        setAuthError(msg);
      } else {
        setConsoleError(msg);
      }
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void loadOverview(token);
    }
  }, [token, loadOverview]);

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (passcode.length < 6) {
      setAuthError('กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('รหัสผ่านยืนยันไม่ตรงกัน');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.adminSetup(passcode);
      setConfigured(true);
      setToken(res.token);
      setPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ตั้งรหัสผ่านไม่สำเร็จ');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (!passcode) {
      setAuthError('กรุณากรอกรหัสผ่านแอดมิน');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.adminLogin(passcode);
      setToken(res.token);
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'รหัสผ่านไม่ถูกต้อง');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (token) {
      await api.adminLogout(token).catch(() => undefined);
    }
    setToken(null);
    setOverview(null);
  }

  async function handleApprovePayment(payment: SubscriptionPayment) {
    if (!token) return;
    setBusyId(payment.paymentId);
    setConsoleError(null);
    try {
      await api.adminApprovePayment(token, payment.paymentId, 30);
      onNotify?.(`อนุมัติการชำระเงินร้าน ${payment.shopName} เรียบร้อย (+30 วัน)`);
      await loadOverview(token);
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !rejectingPayment) return;
    setBusyId(rejectingPayment.paymentId);
    setConsoleError(null);
    try {
      await api.adminRejectPayment(token, rejectingPayment.paymentId, rejectReason);
      onNotify?.(`ปฏิเสธสลิปร้าน ${rejectingPayment.shopName} เรียบร้อย`);
      setRejectingPayment(null);
      setRejectReason('');
      await loadOverview(token);
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'ปฏิเสธไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleLock(shop: Shop, locked: boolean, reason?: string) {
    if (!token) return;
    setBusyId(shop.shopId);
    setConsoleError(null);
    try {
      await api.adminSetShopLock(token, shop.shopId, locked, reason);
      onNotify?.(locked ? `ล็อคร้าน ${shop.name} เรียบร้อย` : `ปลดล็อคร้าน ${shop.name} เรียบร้อย`);
      setLockingShop(null);
      setLockReason('');
      await loadOverview(token);
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'อัปเดตสถานะล็อคไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExtendShop(shop: Shop, days = 30) {
    if (!token) return;
    setBusyId(`ext-${shop.shopId}`);
    setConsoleError(null);
    try {
      await api.adminExtendShop(token, shop.shopId, days);
      onNotify?.(`ต่ออายุร้าน ${shop.name} เพิ่ม +${days} วันเรียบร้อย`);
      await loadOverview(token);
    } catch (err) {
      setConsoleError(err instanceof Error ? err.message : 'ต่ออายุไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setCfgMsg(null);
    setCfgIsError(false);
    const fee = Number(cfgFee);
    const trialDays = Math.floor(Number(cfgTrialDays));
    if (!Number.isFinite(fee) || fee <= 0) {
      setCfgIsError(true);
      setCfgMsg('กรุณาระบุค่าบริการรายเดือนมากกว่า 0 บาท');
      return;
    }
    if (!Number.isFinite(trialDays) || trialDays < 1 || trialDays > 90) {
      setCfgIsError(true);
      setCfgMsg('กรุณาระบุจำนวนวันทดลองใช้ระหว่าง 1 - 90 วัน');
      return;
    }
    setCfgSaving(true);
    try {
      await api.adminUpdateConfig(token, {
        monthlyFee: fee,
        trialDays,
        promptpayId: cfgPromptPay.trim(),
        bankNote: cfgBankNote.trim(),
      });
      setCfgIsError(false);
      setCfgMsg('บันทึกค่าบริการรายเดือนและช่องทางรับเงินเรียบร้อยแล้ว');
      await loadOverview(token);
    } catch (err) {
      setCfgIsError(true);
      setCfgMsg(err instanceof Error ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setCfgSaving(false);
    }
  }

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#f8f8f6] flex items-center justify-center p-6">
        <p className="text-sm text-[#5c635f]">กำลังตรวจสอบสิทธิ์แอดมินระบบ...</p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-[#f8f8f6] flex items-center justify-center p-4">
        <form
          onSubmit={configured ? handleLogin : handleSetup}
          className="w-full max-w-md bg-white border border-[#e4e6e1] rounded-xl shadow-sm p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#eaf5ef] text-[#068448] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#171918]">
              {configured ? 'เข้าสู่ระบบแอดมินระบบ' : 'ตั้งรหัสผ่านแอดมินครั้งแรก'}
            </h1>
            <p className="text-xs text-[#5c635f] leading-relaxed">
              {configured
                ? 'ใช้สำหรับตรวจสอบสลิปค่าบริการรายเดือน อนุมัติเปิดใช้งาน และล็อค/ปลดล็อคร้านค้า'
                : 'ยังไม่มีการตั้งรหัสผ่านแอดมินระบบ กรุณาตั้งรหัสผ่านของคุณเพื่อเริ่มใช้งาน (หรือตั้งค่า ADMIN_PASSCODE ใน Secrets)'}
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">
                {configured ? 'รหัสผ่านแอดมิน' : 'รหัสผ่านแอดมินใหม่ (อย่างน้อย 6 ตัวอักษร)'}
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                required
                autoComplete={configured ? 'current-password' : 'new-password'}
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2.5 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>

            {!configured && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#171918]">ยืนยันรหัสผ่านอีกครั้ง</label>
                <input
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2.5 text-sm focus:outline-none focus:border-[#068448]"
                />
              </div>
            )}
          </div>

          {authError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
          >
            {authBusy ? 'กำลังตรวจสอบ...' : configured ? 'เข้าสู่ระบบแอดมิน' : 'ตั้งรหัสผ่านและเข้าสู่ระบบ'}
          </button>

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="w-full py-2 text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
            >
              กลับหน้าหลัก
            </button>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f8f6] text-[#171918]">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e4e6e1]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#068448] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-semibold text-[#171918] truncate">
                แอดมินระบบ · Bunberry Delivery
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview(token)}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#171918] bg-[#f8f8f6] border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {consoleError && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 flex items-center justify-between gap-2">
            <span>{consoleError}</span>
            <button type="button" onClick={() => setConsoleError(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 p-4 sm:p-5 bg-white border border-[#e4e6e1] rounded-lg">
          <div>
            <p className="text-xs text-[#5c635f]">ร้านค้าทั้งหมด</p>
            <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
              {overview?.stats.totalShops ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5c635f]">รอตรวจสอบสลิป</p>
            <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-1">
              {overview?.stats.pendingPayments ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5c635f]">ใช้งานได้ (รายเดือน/ทดลอง)</p>
            <p className="font-mono text-2xl font-semibold text-[#068448] tabular-nums mt-1">
              {(overview?.stats.activeShops ?? 0) + (overview?.stats.trialShops ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5c635f]">ถูกล็อค / หมดอายุ</p>
            <p className="font-mono text-2xl font-semibold text-red-600 tabular-nums mt-1">
              {overview?.stats.lockedShops ?? 0}
            </p>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md overflow-x-auto no-scrollbar max-w-full w-fit">
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-4 py-1.5 text-xs sm:text-sm font-medium rounded whitespace-nowrap cursor-pointer ${
              tab === 'payments' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f] hover:text-[#171918]'
            }`}
          >
            รายการแจ้งชำระ ({overview?.stats.pendingPayments ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('shops')}
            className={`px-4 py-1.5 text-xs sm:text-sm font-medium rounded whitespace-nowrap cursor-pointer ${
              tab === 'shops' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f] hover:text-[#171918]'
            }`}
          >
            ร้านค้า &amp; ล็อค ({overview?.stats.totalShops ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`px-4 py-1.5 text-xs sm:text-sm font-medium rounded whitespace-nowrap cursor-pointer ${
              tab === 'settings' ? 'bg-white text-[#171918] shadow-sm' : 'text-[#5c635f] hover:text-[#171918]'
            }`}
          >
            ตั้งค่าค่าบริการ &amp; PromptPay
          </button>
        </div>

        {/* Tab 1: Payments */}
        {tab === 'payments' && (
          <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
            {!overview || overview.payments.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-1.5">
                <CreditCard className="w-8 h-8 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
                <p className="text-sm font-medium text-[#171918]">ยังไม่มีรายการแจ้งชำระค่าบริการ</p>
                <p className="text-xs text-[#5c635f]">
                  เมื่อแม่ค้าชำระค่าบริการรายเดือนและแนบสลิป รายการจะแสดงที่นี่เพื่อให้แอดมินตรวจสอบและอนุมัติ
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#e4e6e1]">
                {overview.payments.map((p) => (
                  <li key={p.paymentId} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setPreviewSlipUrl(p.slipUrl)}
                        className="w-16 h-20 rounded border border-[#e4e6e1] overflow-hidden bg-[#f8f8f6] shrink-0 relative group cursor-pointer"
                        aria-label="ดูสลิปขนาดเต็ม"
                      >
                        <img src={p.slipUrl} alt={`สลิป ${p.shopName}`} className="w-full h-full object-cover" />
                        <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                          <Eye className="w-4 h-4" />
                        </span>
                      </button>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#171918]">{p.shopName}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                              p.status === 'approved'
                                ? 'bg-[#e3f3ea] text-[#068448]'
                                : p.status === 'rejected'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {p.status === 'approved'
                              ? 'อนุมัติแล้ว'
                              : p.status === 'rejected'
                              ? 'ปฏิเสธแล้ว'
                              : 'รอตรวจสอบ'}
                          </span>
                        </div>
                        <p className="font-mono text-sm font-semibold text-[#068448] tabular-nums">
                          {formatBaht(p.amount)}
                        </p>
                        <p className="text-xs text-[#5c635f]">
                          แจ้งเมื่อ {formatThaiDateTime(p.createdAt)}
                        </p>
                        {p.note && <p className="text-xs text-[#374151]">หมายเหตุ: {p.note}</p>}
                        {p.rejectReason && (
                          <p className="text-xs text-red-700">เหตุผลที่ปฏิเสธ: {p.rejectReason}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewSlipUrl(p.slipUrl)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#171918] bg-[#f8f8f6] border border-[#e4e6e1] rounded hover:bg-[#f1f2ee] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>ดูสลิป</span>
                      </button>
                      {p.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === p.paymentId}
                            onClick={() => void handleApprovePayment(p)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#068448] rounded hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>อนุมัติ (+30 วัน)</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === p.paymentId}
                            onClick={() => {
                              setRejectingPayment(p);
                              setRejectReason('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>ปฏิเสธ</span>
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Tab 2: Shops & Lock Control */}
        {tab === 'shops' && (
          <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
            {!overview || overview.shops.length === 0 ? (
              <div className="py-14 px-4 text-center space-y-1.5">
                <Store className="w-8 h-8 text-[#9aa29d] mx-auto" strokeWidth={1.5} />
                <p className="text-sm font-medium text-[#171918]">ยังไม่มีร้านค้าในระบบ</p>
              </div>
            ) : (
              <ul className="divide-y divide-[#e4e6e1]">
                {overview.shops.map((shop) => {
                  const st = getShopSubscriptionState(shop, Date.now(), overview.config.trialDays);
                  return (
                    <li
                      key={shop.shopId}
                      className="p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#171918]">{shop.name}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${st.badgeClass}`}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#5c635f] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          {shop.ownerName && <span>เจ้าของ: {shop.ownerName}</span>}
                          {shop.ownerPhone && <span className="font-mono">โทร {formatPhone(shop.ownerPhone)}</span>}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              ทดลองใช้ถึง {formatShortThaiDate(st.trialEndsAt)}
                              {st.paidUntil ? ` · ชำระแล้วถึง ${formatShortThaiDate(st.paidUntil)}` : ''}
                            </span>
                          </span>
                        </p>
                        {shop.adminLockReason && (
                          <p className="text-xs text-red-700">เหตุผลล็อค: {shop.adminLockReason}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === `ext-${shop.shopId}`}
                          onClick={() => void handleExtendShop(shop, 30)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#068448] bg-[#f3faf6] border border-[#c6e4d3] rounded hover:bg-[#e3f3ea] disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>อนุมัติ / +30 วัน</span>
                        </button>
                        {shop.adminLocked ? (
                          <button
                            type="button"
                            disabled={busyId === shop.shopId}
                            onClick={() => void handleToggleLock(shop, false)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#068448] rounded hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>ปลดล็อค</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === shop.shopId}
                            onClick={() => {
                              setLockingShop(shop);
                              setLockReason('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>ล็อคร้าน</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Tab 3: Subscription Fee & PromptPay Settings */}
        {tab === 'settings' && (
          <form
            onSubmit={handleSaveConfig}
            className="max-w-xl bg-white border border-[#e4e6e1] rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold text-[#171918]">
                ตั้งค่าค่าบริการรายเดือนและช่องทางรับชำระ
              </h2>
              <p className="text-xs text-[#5c635f] mt-0.5">
                ใช้แสดงให้แม่ค้าสแกนจ่ายเมื่อครบกำหนดทดลองใช้ฟรีหรือต้องการต่ออายุ
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#171918]">ค่าบริการรายเดือน (บาท)</label>
                <input
                  type="number"
                  min={1}
                  step="1"
                  value={cfgFee}
                  onChange={(e) => setCfgFee(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#171918]">จำนวนวันทดลองใช้ฟรี</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  step="1"
                  value={cfgTrialDays}
                  onChange={(e) => setCfgTrialDays(e.target.value)}
                  required
                  className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">
                PromptPay แอดมินสำหรับรับค่าบริการ (เบอร์ 10 หลัก หรือบัตร 13 หลัก)
              </label>
              <input
                type="text"
                value={cfgPromptPay}
                onChange={(e) => setCfgPromptPay(e.target.value)}
                placeholder="เช่น 0812345678"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#068448]"
              />
            </div>

            {overview?.config.promptpayQrUrl && (
              <div className="flex items-center gap-4 p-3.5 bg-[#f8f8f6] border border-[#e4e6e1] rounded-lg">
                <div className="w-32 rounded-lg overflow-hidden border border-[#113d76]/25 bg-white shrink-0">
                  <ThaiQrPaymentHeader compact />
                  <div className="p-2 flex justify-center">
                    <img
                      src={`${overview.config.promptpayQrUrl}?pp=${encodeURIComponent(overview.config.promptpayId)}`}
                      alt="PromptPay QR แอดมิน"
                      className="w-24 h-24 object-contain"
                    />
                  </div>
                </div>
                <div className="text-xs text-[#5c635f] space-y-1">
                  <p className="font-semibold text-[#171918]">QR รับชำระค่าบริการ (พร้อมใช้งาน)</p>
                  <p className="font-mono">{formatPromptPay(overview.config.promptpayId)}</p>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">
                หมายเหตุ / ช่องทางโอนเพิ่มเติม (ไม่บังคับ)
              </label>
              <textarea
                rows={2}
                value={cfgBankNote}
                onChange={(e) => setCfgBankNote(e.target.value)}
                placeholder="เช่น ชื่อบัญชี หรือช่องทางติดต่อแอดมิน"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448] resize-none"
              />
            </div>

            {cfgMsg && (
              <p
                className={`text-xs rounded px-3 py-2 ${
                  cfgIsError
                    ? 'text-red-700 bg-red-50 border border-red-200'
                    : 'text-[#068448] bg-[#eaf5ef] border border-[#c6e4d3]'
                }`}
              >
                {cfgMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={cfgSaving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
            >
              {cfgSaving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
            </button>
          </form>
        )}
      </main>

      {/* Slip Image Preview Modal */}
      {previewSlipUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/60" onClick={() => setPreviewSlipUrl(null)} aria-hidden="true" />
          <div className="relative z-10 max-w-md w-full bg-white rounded-xl overflow-hidden shadow-2xl p-3 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-[#171918]">หลักฐานการโอนเงิน</span>
              <button type="button" onClick={() => setPreviewSlipUrl(null)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <img src={previewSlipUrl} alt="สลิปการโอนเงิน" className="w-full max-h-[75dvh] object-contain rounded" />
          </div>
        </div>
      )}

      {/* Reject Payment Modal */}
      {rejectingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/40" onClick={() => setRejectingPayment(null)} aria-hidden="true" />
          <form
            onSubmit={handleConfirmReject}
            className="relative z-10 w-full max-w-sm bg-white border border-[#e4e6e1] rounded-lg shadow-xl p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#171918]">
              ปฏิเสธสลิปร้าน {rejectingPayment.shopName}
            </h3>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">เหตุผล (ไม่บังคับ)</label>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="เช่น ยอดโอนไม่ตรง หรือสลิปไม่ชัดเจน"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingPayment(null)}
                className="px-3 py-1.5 text-xs font-medium text-[#5c635f] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={busyId === rejectingPayment.paymentId}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer disabled:opacity-60"
              >
                ยืนยันปฏิเสธ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lock Shop Modal */}
      {lockingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/40" onClick={() => setLockingShop(null)} aria-hidden="true" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleToggleLock(lockingShop, true, lockReason);
            }}
            className="relative z-10 w-full max-w-sm bg-white border border-[#e4e6e1] rounded-lg shadow-xl p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#171918]">
              ล็อคร้าน {lockingShop.name}
            </h3>
            <p className="text-xs text-[#5c635f]">
              เมื่อล็อคแล้ว ร้านค้าจะถูกซ่อนจากหน้าสั่งซื้อลูกค้า และแม่ค้าจะไม่สามารถแก้ไขเมนูหรือจัดการออเดอร์ได้จนกว่าแอดมินจะปลดล็อค
            </p>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#171918]">เหตุผลที่ล็อค (ไม่บังคับ)</label>
              <input
                type="text"
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                placeholder="เช่น ค้างชำระค่าบริการรายเดือน"
                className="w-full rounded-md border border-[#e4e6e1] px-3 py-2 text-sm focus:outline-none focus:border-[#068448]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLockingShop(null)}
                className="px-3 py-1.5 text-xs font-medium text-[#5c635f] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={busyId === lockingShop.shopId}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer disabled:opacity-60"
              >
                ยืนยันล็อคร้าน
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
