import { useMemo, useState } from 'react';
import { ArrowRight, Download, Plus, QrCode, Search, ShoppingBag, X } from 'lucide-react';
import type { Cart, MenuItem, MenuType, Shop } from '../types';
import { formatBaht, formatPromptPay, getTodayWeekdayBangkok, menuTypeLabel } from '../lib/format';
import { FoodImage } from './FoodImage';
import { downloadQrPng } from '../lib/download';
import { ThaiQrPaymentHeader } from './ThaiQrPaymentHeader';
import { getShopOpenState } from '../lib/shopHours';
import { getShopSubscriptionState } from '../lib/subscription';

const HERO_IMAGE = '/src/assets/images/hero_thai_kitchen_1798698764409.jpg';

interface StorefrontViewProps {
  shops: Shop[];
  menuItems: MenuItem[];
  cart: Cart | null;
  onAddToCart: (item: MenuItem, qty: number) => void;
  onOpenCart: () => void;
  hideBottomBar?: boolean;
}

export function StorefrontView({
  shops,
  menuItems,
  cart,
  onAddToCart,
  onOpenCart,
  hideBottomBar = false,
}: StorefrontViewProps) {
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MenuType>('all');
  const [query, setQuery] = useState('');
  const [qrShop, setQrShop] = useState<Shop | null>(null);
  const [downloadingQr, setDownloadingQr] = useState(false);

  const todayWeekday = getTodayWeekdayBangkok();

  const activeShops = useMemo(
    () => shops.filter((s) => !getShopSubscriptionState(s).isLocked),
    [shops]
  );

  const shopMap = useMemo(() => {
    const map = new Map<string, Shop>();
    for (const s of activeShops) map.set(s.shopId, s);
    return map;
  }, [activeShops]);

  const availableTodayItems = useMemo(
    () =>
      menuItems.filter((item) => {
        if (!item.available) return false;
        if (!shopMap.has(item.shopId)) return false;
        if (
          item.type === 'special' &&
          Array.isArray(item.availableDays) &&
          item.availableDays.length > 0 &&
          !item.availableDays.includes(todayWeekday)
        ) {
          return false;
        }
        return true;
      }),
    [menuItems, shopMap, todayWeekday]
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return availableTodayItems.filter((item) => {
      if (selectedShopId !== 'all' && item.shopId !== selectedShopId) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (q) {
        const shopName = shopMap.get(item.shopId)?.name.toLowerCase() || '';
        return (
          item.name.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q) ||
          shopName.includes(q)
        );
      }
      return true;
    });
  }, [availableTodayItems, selectedShopId, typeFilter, query, shopMap]);

  const selectedShop = selectedShopId !== 'all' ? shopMap.get(selectedShopId) : undefined;

  const qtyInCart = (itemId: string) =>
    cart?.items.find((i) => i.itemId === itemId)?.qty || 0;

  const cartCount = useMemo(
    () => cart?.items.reduce((sum, i) => sum + i.qty, 0) || 0,
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart?.items.reduce((sum, i) => sum + i.price * i.qty, 0) || 0,
    [cart]
  );

  const cartShop = cart ? shopMap.get(cart.shopId) : undefined;

  return (
    <div className="space-y-10 sm:space-y-16">
      {/* Split Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-stretch pt-1 sm:pt-2">
        <div className="lg:col-span-5 flex flex-col justify-center space-y-4 sm:space-y-6 py-2 sm:py-4">
          <p className="text-xs font-medium text-[#068448] tracking-wide">
            สั่งอาหารชุมชน · รับเงินตรงผ่าน PromptPay
          </p>
          <h1
            className="font-display font-semibold text-[#171918] leading-[1.15] tracking-tight"
            style={{ fontSize: 'clamp(1.75rem, 3.6vw, 3rem)', textWrap: 'balance' }}
          >
            สั่งอาหารจากครัวใกล้บ้าน พร้อมสร้าง QR ชำระเงินอัตโนมัติ
          </h1>
          <p className="text-sm sm:text-base text-[#5c635f] leading-relaxed max-w-[46ch]">
            เลือกเมนูประจำวันและเมนูพิเศษประจำวันจากร้านค้าใกล้บ้าน พร้อมสร้าง PromptPay QR ชำระเงินและติดตามสถานะออเดอร์ได้ทันที
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="#menu-catalog"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap"
            >
              <span>เลือกดูเมนูทั้งหมด</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>
          <div className="flex items-center gap-6 pt-3 border-t border-[#e4e6e1] text-xs text-[#5c635f]">
            <div>
              <span className="font-mono font-semibold text-[#171918] text-base tabular-nums mr-1.5">
                {activeShops.length}
              </span>
              ร้านค้าในระบบ
            </div>
            <div>
              <span className="font-mono font-semibold text-[#171918] text-base tabular-nums mr-1.5">
                {availableTodayItems.length}
              </span>
              เมนูพร้อมสั่งวันนี้
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 min-h-[210px] sm:min-h-[280px] lg:min-h-[420px] rounded-lg overflow-hidden bg-[#f1f2ee]">
          <FoodImage
            src={HERO_IMAGE}
            alt="ชุดอาหารไทยโฮมเมดจากร้านค้าใน Bunberry Delivery"
            className="w-full h-full lg:h-full object-cover"
          />
        </div>
      </section>

      {/* Catalog Section */}
      <section id="menu-catalog" className="space-y-8 scroll-mt-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#e4e6e1] pb-5">
          <div>
            <h2 className="text-2xl font-semibold text-[#171918]">เมนูอาหารวันนี้</h2>
            <p className="text-sm text-[#5c635f] mt-1">
              เลือกร้านค้าหรือกรองระหว่างเมนูประจำวันและเมนูพิเศษ
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#5c635f] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อเมนูหรือร้านค้า..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#e4e6e1] rounded-md text-[#171918] placeholder:text-[#8b928d] focus:outline-none focus:border-[#068448]"
            />
          </div>
        </div>

        {/* Interactive Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedShopId('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedShopId === 'all'
                  ? 'bg-[#171918] text-white'
                  : 'bg-white border border-[#e4e6e1] text-[#5c635f] hover:text-[#171918]'
              }`}
            >
              ทุกร้านค้า ({activeShops.length})
            </button>
            {activeShops.map((shop) => {
              const state = getShopOpenState(shop);
              return (
                <button
                  key={shop.shopId}
                  type="button"
                  onClick={() => setSelectedShopId(shop.shopId)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    selectedShopId === shop.shopId
                      ? 'bg-[#171918] text-white'
                      : 'bg-white border border-[#e4e6e1] text-[#5c635f] hover:text-[#171918]'
                  }`}
                >
                  <span>{shop.name}</span>
                  {!state.isOpen && (
                    <span
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                        selectedShopId === shop.shopId
                          ? 'bg-white/20 text-white'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      ปิด
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#f1f2ee] rounded-md self-start sm:self-auto shrink-0">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'daily', label: 'เมนูประจำวัน' },
                { id: 'special', label: 'เมนูพิเศษ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  typeFilter === tab.id
                    ? 'bg-white text-[#171918] shadow-sm'
                    : 'text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Selected Shop Info Strip */}
        {selectedShop && (() => {
          const shopState = getShopOpenState(selectedShop);
          return (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 px-4 bg-[#f1f2ee] rounded-md text-sm">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#171918]">{selectedShop.name}</span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      shopState.isOpen
                        ? 'bg-[#e3f3ea] text-[#068448]'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {shopState.label}
                  </span>
                </div>
                <p className="text-xs text-[#5c635f]">
                  {shopState.scheduleText}
                  {selectedShop.description ? ` · ${selectedShop.description}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-mono text-[#5c635f] whitespace-nowrap">
                  PromptPay: {formatPromptPay(selectedShop.promptpayId)}
                </span>
                {selectedShop.promptpayQrUrl && (
                  <button
                    type="button"
                    onClick={() => setQrShop(selectedShop)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded hover:bg-[#f8f8f6] cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#068448]" />
                    <span>ดู QR ร้าน</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* 3-Column Uniform Menu Grid */}
        {filteredItems.length === 0 ? (
          <div className="py-16 text-center bg-white border border-[#e4e6e1] rounded-lg">
            <p className="text-base font-medium text-[#171918]">ไม่พบเมนูที่ตรงกับเงื่อนไข</p>
            <p className="text-sm text-[#5c635f] mt-1">ลองเปลี่ยนร้านค้า ล้างคำค้นหา หรือเพิ่มเมนูใหม่ในหน้าร้านค้า</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredItems.map((item) => {
              const shop = shopMap.get(item.shopId);
              const shopState = getShopOpenState(shop);
              const inCartQty = qtyInCart(item.itemId);

              return (
                <article
                  key={item.itemId}
                  className="group bg-white border border-[#e4e6e1] rounded-lg overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#f1f2ee]">
                    <FoodImage
                      src={item.photoUrl}
                      alt={item.name}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-center gap-1.5 text-xs text-[#5c635f] mb-1.5">
                      <span className="truncate">{shop?.name || 'ร้านค้า'}</span>
                      <span aria-hidden="true">·</span>
                      <span className={item.type === 'special' ? 'text-[#068448] font-medium shrink-0' : 'shrink-0'}>
                        {menuTypeLabel(item.type)}
                      </span>
                      {!shopState.isOpen && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-600 font-medium shrink-0">ปิดร้าน</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-[#171918] leading-snug">
                      {item.name}
                    </h3>
                    {item.description && (
                      <p className="text-sm text-[#5c635f] mt-1.5 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                      <span className="font-mono text-base font-semibold text-[#171918] tabular-nums">
                        {formatBaht(item.price)}
                      </span>
                      <button
                        type="button"
                        disabled={!shopState.isOpen}
                        onClick={() => {
                          if (!shopState.isOpen) return;
                          onAddToCart(item, 1);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          shopState.isOpen
                            ? 'text-white bg-[#068448] hover:bg-[#056b3a] cursor-pointer'
                            : 'text-[#5c635f] bg-[#f1f2ee] border border-[#e4e6e1] cursor-not-allowed'
                        }`}
                      >
                        {shopState.isOpen && <Plus className="w-3.5 h-3.5" />}
                        <span>
                          {!shopState.isOpen
                            ? 'ร้านปิด'
                            : inCartQty > 0
                            ? `เพิ่มอีก (${inCartQty})`
                            : 'ใส่ตะกร้า'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* How It Works — 3 Quiet Editorial Steps */}
      <section className="border-t border-[#e4e6e1] pt-12 pb-4 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <p className="text-xs font-mono text-[#068448] mb-2">01</p>
          <h3 className="text-base font-semibold text-[#171918]">เลือกร้านค้าและเมนูอาหาร</h3>
          <p className="text-sm text-[#5c635f] mt-1.5 leading-relaxed">
            ลูกค้าเลือกดูเมนูประจำวันและเมนูพิเศษของแต่ละร้าน แล้วกดเพิ่มลงตะกร้าพร้อมเลือกรูปแบบจัดส่ง
          </p>
        </div>
        <div>
          <p className="text-xs font-mono text-[#068448] mb-2">02</p>
          <h3 className="text-base font-semibold text-[#171918]">สร้าง PromptPay QR ทันที</h3>
          <p className="text-sm text-[#5c635f] mt-1.5 leading-relaxed">
            เมื่อยืนยันคำสั่งซื้อ ระบบจะสร้าง EMVCo QR Code ตามยอดเงินจริงผูกกับเบอร์หรือเลขบัตร PromptPay ของร้านนั้น
          </p>
        </div>
        <div>
          <p className="text-xs font-mono text-[#068448] mb-2">03</p>
          <h3 className="text-base font-semibold text-[#171918]">แจ้งเตือนแม่ค้าอัตโนมัติ</h3>
          <p className="text-sm text-[#5c635f] mt-1.5 leading-relaxed">
            ส่งแจ้งเตือนออเดอร์ไปยังเจ้าของร้านทันที พร้อมให้ลูกค้าแนบสลิปและติดตามสถานะได้ในประวัติออเดอร์
          </p>
        </div>
      </section>

      {/* Shop Static PromptPay QR Modal */}
      {qrShop && qrShop.promptpayQrUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setQrShop(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-white border border-[#e4e6e1] rounded-lg shadow-xl p-6 space-y-4 text-center">
            <div className="flex items-start justify-between gap-2 text-left">
              <div>
                <h3 className="text-base font-semibold text-[#171918]">QR PromptPay ร้านค้า</h3>
                <p className="text-xs text-[#5c635f] mt-0.5">{qrShop.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrShop(null)}
                className="p-0.5 text-[#5c635f] hover:text-[#171918] cursor-pointer"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#f8f8f6] border border-[#e4e6e1] rounded-lg p-4 flex flex-col items-center">
              <div className="w-full max-w-[260px] rounded-lg overflow-hidden border border-[#113d76]/25 bg-white shadow-sm">
                <ThaiQrPaymentHeader />
                <div className="p-3 flex flex-col items-center gap-2">
                  <img
                    src={`${qrShop.promptpayQrUrl}?pp=${encodeURIComponent(qrShop.promptpayId)}`}
                    alt={`PromptPay QR ${qrShop.name}`}
                    className="w-52 h-52 object-contain bg-white"
                  />
                  <p className="font-mono text-xs text-[#5c635f]">
                    PromptPay: {formatPromptPay(qrShop.promptpayId)}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={downloadingQr}
                onClick={() => {
                  if (!qrShop.promptpayQrUrl) return;
                  setDownloadingQr(true);
                  void downloadQrPng({
                    url: qrShop.promptpayQrUrl,
                    filename: `promptpay-shop-${qrShop.shopId}.png`,
                  }).finally(() => setDownloadingQr(false));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloadingQr ? 'กำลังดาวน์โหลด...' : 'ดาวน์โหลด QR PNG'}</span>
              </button>
              <button
                type="button"
                onClick={() => setQrShop(null)}
                className="px-4 py-2 text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Checkout Bar */}
      {!hideBottomBar && !qrShop && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#e4e6e1] shadow-[0_-4px_16px_rgba(23,25,24,0.06)]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
            <div className="min-w-0">
              {cartCount > 0 ? (
                <>
                  <p className="text-xs text-[#5c635f] truncate">
                    {cartShop?.name ? `${cartShop.name} · ` : ''}
                    <span className="font-mono tabular-nums font-semibold text-[#171918]">
                      {cartCount} รายการ
                    </span>
                  </p>
                  <p className="font-mono text-base font-semibold text-[#068448] tabular-nums leading-tight">
                    {formatBaht(cartSubtotal)}
                  </p>
                </>
              ) : (
                <p className="text-xs sm:text-sm text-[#5c635f]">
                  ยังไม่มีรายการในตะกร้า
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenCart}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cartCount > 0
                  ? 'bg-[#068448] text-white hover:bg-[#056b3a]'
                  : 'bg-[#f1f2ee] text-[#171918] border border-[#e4e6e1] hover:bg-[#e6e8e3]'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>goto checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
