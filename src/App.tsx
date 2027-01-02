import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle, ShoppingBag, X } from 'lucide-react';
import type {
  Cart,
  CustomerProfile,
  DeliveryType,
  MenuItem,
  Order,
  OrderDeliverySnapshot,
  OrderStatus,
  Rider,
  Shop,
  SubscriptionConfig,
} from './types';
import { api, getActiveUserId, getLineUid } from './lib/api';
import { StorefrontView } from './components/StorefrontView';
import { MerchantView, type MerchantTab } from './components/MerchantView';
import { OrdersView } from './components/OrdersView';
import { CustomerProfileView } from './components/CustomerProfileView';
import { CartDrawer } from './components/CartDrawer';
import { OrderQrModal } from './components/OrderQrModal';
import { AdminView } from './components/AdminView';

type AppTab = 'storefront' | 'orders' | 'profile' | 'merchant' | 'admin';

const CUSTOMER_NAV: { id: AppTab; label: string }[] = [
  { id: 'storefront', label: 'สั่งอาหาร' },
  { id: 'orders', label: 'ประวัติออเดอร์' },
  { id: 'profile', label: 'ข้อมูลลูกค้า & ที่อยู่' },
];

const MERCHANT_NAV: { id: AppTab; label: string }[] = [
  { id: 'merchant', label: 'ร้านค้าของฉัน' },
];

function getInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'storefront';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (
    param === 'storefront' ||
    param === 'merchant' ||
    param === 'orders' ||
    param === 'profile' ||
    param === 'admin'
  ) {
    return param;
  }
  return 'storefront';
}

function getInitialCartOpen(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('cart') === '1';
}

function getInitialMerchantTab(): MerchantTab {
  if (typeof window === 'undefined') return 'orders';
  const param = new URLSearchParams(window.location.search).get('mtab');
  if (param === 'orders' || param === 'menu' || param === 'riders' || param === 'shop') {
    return param;
  }
  return 'orders';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
  const [merchantTab, setMerchantTab] = useState<MerchantTab>(getInitialMerchantTab);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authorized, setAuthorized] = useState<boolean>(() => Boolean(getLineUid()));
  const [lineChatUrl, setLineChatUrl] = useState<string>('https://line.me/R/ti/p/@HomeBox');
  const [lineBasicId, setLineBasicId] = useState<string | undefined>(undefined);

  const [activeUserId, setActiveUserId] = useState<string>(getActiveUserId);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [subscriptionConfig, setSubscriptionConfig] = useState<SubscriptionConfig | undefined>(undefined);

  const [cartOpen, setCartOpen] = useState(getInitialCartOpen);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [activeQrOrder, setActiveQrOrder] = useState<Order | null>(null);
  const [returnedOrder, setReturnedOrder] = useState<{
    order: Order;
    mode: 'checkout' | 'slip_uploaded';
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingCrossShopItem, setPendingCrossShopItem] = useState<{ item: MenuItem; qty: number } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      if (data.lineStatus?.lineChatUrl) {
        setLineChatUrl(data.lineStatus.lineChatUrl);
      }
      if (data.lineStatus?.lineBasicId) {
        setLineBasicId(data.lineStatus.lineBasicId);
      }
      if (data.subscriptionConfig) {
        setSubscriptionConfig(data.subscriptionConfig);
      }
      if (data.authorized === false || !data.userId) {
        setAuthorized(false);
        setActiveUserId('');
        setCustomer(null);
        setShops([]);
        setMenuItems([]);
        setRiders([]);
        setCart(null);
        setOrders([]);
        setLoadError(null);
        return;
      }
      setAuthorized(true);
      setActiveUserId(data.userId);
      setCustomer(data.customer);
      setShops(data.shops);
      setMenuItems(data.menuItems);
      setRiders(Array.isArray(data.riders) ? data.riders : []);
      setCart(data.cart);
      setOrders(data.orders);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'admin') {
      setLoading(false);
      return;
    }
    void loadBootstrap();
  }, [activeTab, loadBootstrap]);

  const cartShop = useMemo(
    () => (cart ? shops.find((s) => s.shopId === cart.shopId) : undefined),
    [cart, shops]
  );

  const cartCount = useMemo(
    () => cart?.items.reduce((sum, i) => sum + i.qty, 0) || 0,
    [cart]
  );

  async function commitAddToCart(item: MenuItem, qty: number) {
    try {
      const nextCart = await api.addToCart(item.itemId, qty);
      setCart(nextCart);
      showToast(`เพิ่ม "${item.name}" ลงตะกร้าแล้ว`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'เพิ่มสินค้าไม่สำเร็จ');
    }
  }

  function handleAddToCart(item: MenuItem, qty = 1) {
    if (cart && cart.items.length > 0 && cart.shopId !== item.shopId) {
      setPendingCrossShopItem({ item, qty });
      return;
    }
    void commitAddToCart(item, qty);
  }

  async function handleUpdateCartQty(itemId: string, qty: number) {
    try {
      const nextCart = await api.updateCartQty(itemId, qty);
      setCart(nextCart);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'อัปเดตตะกร้าไม่สำเร็จ');
    }
  }

  async function handleClearCart() {
    try {
      await api.clearCart();
      setCart(null);
      showToast('ล้างตะกร้าสินค้าแล้ว');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ล้างตะกร้าไม่สำเร็จ');
    }
  }

  async function handleCheckout(payload: {
    note: string;
    delivery: Omit<OrderDeliverySnapshot, 'userId'>;
    deliveryType: DeliveryType;
    deliverySlot: string | null;
    saveAsAddress: boolean;
    setAsDefault: boolean;
  }) {
    setCheckoutBusy(true);
    try {
      const order = await api.checkout(payload);
      setCart(null);
      setCartOpen(false);
      setReturnedOrder({ order, mode: 'checkout' });
      void loadBootstrap();
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleUpdateOrderStatus(
    orderId: string,
    status: OrderStatus,
    deliveryProofDataUrl?: string | null
  ) {
    try {
      const updated = await api.updateOrderStatus(orderId, status, deliveryProofDataUrl);
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
      if (activeQrOrder?.orderId === orderId) {
        setActiveQrOrder(updated);
      }
      showToast(
        status === 'completed'
          ? `บันทึกการจัดส่งสำเร็จออเดอร์ #${orderId} เรียบร้อย`
          : `อัปเดตสถานะออเดอร์ #${orderId} เรียบร้อย`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
      throw err;
    }
  }

  async function handleSubmitPaymentSlip(orderId: string, dataUrl: string) {
    const updated = await api.submitPaymentSlip(orderId, dataUrl);
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
    setActiveQrOrder(null);
    setReturnedOrder({ order: updated, mode: 'slip_uploaded' });
    void loadBootstrap();
  }

  const isMerchantMode = activeTab === 'merchant';
  const navItems = isMerchantMode ? MERCHANT_NAV : CUSTOMER_NAV;

  if (activeTab === 'admin') {
    return (
      <>
        <AdminView
          onExit={() => setActiveTab('storefront')}
          onNotify={showToast}
        />
        {toast && (
          <div
            className="fixed left-1/2 -translate-x-1/2 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-50 bg-[#171918] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg max-w-[calc(100vw-2rem)] text-center"
            role="status"
          >
            {toast}
          </div>
        )}
      </>
    );
  }

  if (!loading && !authorized) {
    return (
      <div className="min-h-screen bg-[#f8f8f6] text-[#171918] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#e4e6e1] rounded-xl shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#eaf5ef] text-[#068448] flex items-center justify-center">
            <MessageCircle className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#068448]">
              Bunberry Delivery
            </p>
            <h1 className="text-xl font-semibold text-[#171918]">
              กรุณาเข้าใช้งานผ่าน LINE
            </h1>
            <p className="text-sm text-[#5c635f] leading-relaxed">
              ระบบนี้เปิดให้ใช้งานเฉพาะลูกค้าที่เข้าผ่าน LINE Official Account เท่านั้น ไม่สามารถเปิดสั่งอาหารจากเว็บเบราว์เซอร์โดยตรงได้
            </p>
          </div>
          <div className="rounded-lg bg-[#f6fbf8] border border-[#c6e4d3] px-4 py-3 space-y-1">
            <p className="text-xs text-[#5c635f]">เพิ่มเพื่อน LINE Official Account เพื่อสั่งอาหาร</p>
            <p className="text-lg font-bold tracking-wide text-[#068448]">@HomeBox</p>
          </div>
          <a
            href={lineChatUrl}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>เพิ่มเพื่อน LINE OA @HomeBox</span>
          </a>
          <p className="text-[11px] text-[#8b928d] leading-relaxed">
            หลังเพิ่มเพื่อนแล้ว กรุณากดเมนูจากในแชท LINE เพื่อเข้าสู่หน้าสั่งอาหาร
          </p>
          <div className="pt-2 border-t border-[#e4e6e1]">
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className="text-xs text-[#5c635f] hover:text-[#068448] transition-colors cursor-pointer"
            >
              สำหรับแอดมินระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f8f6] text-[#171918]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#e4e6e1]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab(isMerchantMode ? 'merchant' : 'storefront')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-[#171918] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bunberry Delivery
          </button>

          {/* Zone 2: Role-specific Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="เมนูหลัก">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'text-[#068448] border-[#068448]'
                    : 'text-[#5c635f] border-transparent hover:text-[#171918]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Cart Action (Customer Mode Only) */}
          {!isMerchantMode ? (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">{cartCount > 0 ? `ตะกร้า (${cartCount})` : 'ตะกร้า'}</span>
            </button>
          ) : (
            <span className="w-1" aria-hidden="true" />
          )}
        </div>

        {/* Compact Mobile Nav Bar */}
        <nav
          className="md:hidden border-t border-[#e4e6e1] px-4 flex items-center gap-5 overflow-x-auto no-scrollbar h-10 text-xs font-medium bg-white"
          aria-label="เมนูหลักมือถือ"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 h-full border-b-2 transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'text-[#068448] border-[#068448]'
                  : 'text-[#5c635f] border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-10">
        {loading ? (
          <div className="space-y-6 py-6" aria-busy="true">
            <div className="h-64 bg-[#eceee9] rounded-lg animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="h-72 bg-[#eceee9] rounded-lg animate-pulse" />
              <div className="h-72 bg-[#eceee9] rounded-lg animate-pulse" />
              <div className="h-72 bg-[#eceee9] rounded-lg animate-pulse" />
            </div>
          </div>
        ) : loadError ? (
          <div className="py-16 text-center bg-white border border-[#e4e6e1] rounded-lg space-y-4">
            <p className="text-base font-medium text-[#171918]">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadBootstrap();
              }}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
            >
              ลองใหม่อีกครั้ง
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'storefront' && (
              <StorefrontView
                shops={shops}
                menuItems={menuItems}
                cart={cart}
                onAddToCart={handleAddToCart}
                onOpenCart={() => setCartOpen(true)}
                hideBottomBar={
                  cartOpen ||
                  Boolean(activeQrOrder) ||
                  Boolean(returnedOrder) ||
                  Boolean(pendingCrossShopItem)
                }
              />
            )}

            {activeTab === 'merchant' && (
              <MerchantView
                shops={shops}
                menuItems={menuItems}
                riders={riders}
                orders={orders}
                activeUserId={activeUserId}
                lineBasicId={lineBasicId}
                subscriptionConfig={subscriptionConfig}
                initialTab={merchantTab}
                onRefresh={loadBootstrap}
                onOpenQr={(order) => setActiveQrOrder(order)}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                onNotify={showToast}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={orders}
                activeUserId={activeUserId}
                onOpenQr={(order) => setActiveQrOrder(order)}
                onStartOrdering={() => setActiveTab('storefront')}
              />
            )}

            {activeTab === 'profile' && (
              <CustomerProfileView
                customer={customer}
                onCustomerUpdated={(updated) => {
                  setCustomer(updated);
                  showToast('บันทึกข้อมูลลูกค้าและที่อยู่จัดส่งแล้ว');
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer
        className={`border-t border-[#e4e6e1] bg-white mt-12 ${
          activeTab === 'storefront' ? 'pb-[calc(4.75rem+env(safe-area-inset-bottom))]' : ''
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5c635f]">
          <p>Bunberry Delivery · ระบบสั่งอาหารชุมชน &amp; PromptPay</p>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className="text-[#5c635f] hover:text-[#068448] transition-colors cursor-pointer"
          >
            สำหรับแอดมินระบบ
          </button>
        </div>
      </footer>

      {/* Slide-Over Cart Drawer */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        shop={cartShop}
        busy={checkoutBusy}
        customer={customer}
        onUpdateQty={handleUpdateCartQty}
        onClearCart={handleClearCart}
        onCheckout={handleCheckout}
      />

      {/* Order PromptPay QR Modal */}
      <OrderQrModal
        order={activeQrOrder}
        onClose={() => setActiveQrOrder(null)}
        onSubmitPaymentSlip={handleSubmitPaymentSlip}
      />

      {/* Checkout / Slip Upload Completed -> Prompt user to tap X to return to LINE */}
      {returnedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            returnedOrder.mode === 'slip_uploaded'
              ? `อัปโหลดสลิปสำเร็จ ${returnedOrder.order.orderId}`
              : `สั่งซื้อสำเร็จ ${returnedOrder.order.orderId}`
          }
        >
          <div className="fixed inset-0 bg-black/50" aria-hidden="true" />
          <div className="relative z-10 w-full max-w-sm bg-white border border-[#e4e6e1] rounded-xl shadow-xl p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#eaf5ef] text-[#068448] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-semibold text-[#171918]">
                {returnedOrder.mode === 'slip_uploaded' ? 'อัปโหลดสลิปสำเร็จ' : 'สั่งซื้อสำเร็จ'}{' '}
                <span className="font-mono">#{returnedOrder.order.orderId}</span>
              </h3>
              <p className="text-sm text-[#5c635f] leading-relaxed">
                {returnedOrder.mode === 'slip_uploaded'
                  ? 'ส่งสลิปและแจ้งชำระเงินเรียบร้อยแล้ว ระบบอัปเดตสถานะให้ทางแชท LINE แล้ว'
                  : 'ส่งสรุปคำสั่งซื้อและ PromptPay QR ให้ทางแชท LINE เรียบร้อยแล้ว'}
              </p>
            </div>
            <div className="rounded-lg bg-[#f6fbf8] border border-[#c6e4d3] px-4 py-3 text-sm font-medium text-[#068448] leading-relaxed">
              กรุณากดปุ่ม <span className="font-semibold text-[#171918]">✕</span> ด้านบน เพื่อปิดหน้านี้และกลับไปที่แชท LINE
            </div>
          </div>
        </div>
      )}

      {/* Cross-shop Cart Switch Confirmation Modal */}
      {pendingCrossShopItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setPendingCrossShopItem(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm bg-white border border-[#e4e6e1] rounded-lg shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-[#171918]">เปลี่ยนร้านค้าในตะกร้า?</h3>
              <button
                type="button"
                onClick={() => setPendingCrossShopItem(null)}
                className="p-0.5 text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#5c635f] leading-relaxed">
              ในตะกร้ามีเมนูจากร้าน <span className="font-medium text-[#171918]">{cartShop?.name}</span> อยู่แล้ว ต้องการล้างตะกร้าเดิมเพื่อสั่ง{' '}
              <span className="font-medium text-[#171918]">{pendingCrossShopItem.item.name}</span> จากร้านใหม่หรือไม่?
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingCrossShopItem(null)}
                className="px-4 py-2 text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = pendingCrossShopItem;
                  setPendingCrossShopItem(null);
                  await commitAddToCart(target.item, target.qty);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
              >
                ล้างและเพิ่มเมนูใหม่
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Transient Toast */}
      {toast && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-50 bg-[#171918] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg max-w-[calc(100vw-2rem)] text-center ${
            activeTab === 'storefront' &&
            !cartOpen &&
            !activeQrOrder &&
            !returnedOrder &&
            !pendingCrossShopItem
              ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'
              : 'bottom-[max(1.25rem,env(safe-area-inset-bottom))]'
          }`}
          role="status"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
