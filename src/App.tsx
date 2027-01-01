import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShoppingBag, X } from 'lucide-react';
import type {
  Cart,
  CustomerProfile,
  DeliveryType,
  LineStatus,
  MenuItem,
  MerchantNotification,
  Order,
  OrderDeliverySnapshot,
  OrderStatus,
  Shop,
  UserState,
} from './types';
import { api, getActiveUserId } from './lib/api';
import { StorefrontView } from './components/StorefrontView';
import { LineSimulatorView } from './components/LineSimulatorView';
import { MerchantView, type MerchantTab } from './components/MerchantView';
import { OrdersView } from './components/OrdersView';
import { CartDrawer } from './components/CartDrawer';
import { OrderQrModal } from './components/OrderQrModal';

type AppTab = 'storefront' | 'line' | 'merchant' | 'orders';

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'storefront', label: 'สั่งอาหาร' },
  { id: 'line', label: 'แชท LINE' },
  { id: 'merchant', label: 'ร้านค้าของฉัน' },
  { id: 'orders', label: 'ประวัติออเดอร์' },
];

function getInitialTab(): AppTab {
  if (typeof window === 'undefined') return 'storefront';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'storefront' || param === 'line' || param === 'merchant' || param === 'orders') {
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
  if (param === 'orders' || param === 'menu' || param === 'shop') {
    return param;
  }
  return 'orders';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
  const [merchantTab, setMerchantTab] = useState<MerchantTab>(getInitialMerchantTab);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeUserId, setActiveUserId] = useState<string>(getActiveUserId);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<MerchantNotification[]>([]);
  const [userState, setUserState] = useState<UserState>({ role: 'customer', step: null, data: {} });
  const [lineStatus, setLineStatus] = useState<LineStatus>({
    configured: false,
    hasAccessToken: false,
    hasChannelSecret: false,
    webhookPath: '/webhook',
    baseUrl: '',
  });

  const [cartOpen, setCartOpen] = useState(getInitialCartOpen);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [activeQrOrder, setActiveQrOrder] = useState<Order | null>(null);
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
      setActiveUserId(data.userId);
      setCustomer(data.customer);
      setShops(data.shops);
      setMenuItems(data.menuItems);
      setCart(data.cart);
      setOrders(data.orders);
      setNotifications(data.notifications);
      setUserState(data.userState);
      setLineStatus(data.lineStatus);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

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
      setActiveQrOrder(order);
      await loadBootstrap();
      showToast(`สร้างออเดอร์ #${order.orderId} และ PromptPay QR แล้ว`);
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleUpdateOrderStatus(orderId: string, status: OrderStatus) {
    try {
      const updated = await api.updateOrderStatus(orderId, status);
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
      if (activeQrOrder?.orderId === orderId) {
        setActiveQrOrder(updated);
      }
      showToast(`อัปเดตสถานะออเดอร์ #${orderId} เรียบร้อย`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    }
  }

  async function handleMarkNotificationsRead() {
    try {
      await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Ignore silently
    }
  }

  async function handleSubmitPaymentSlip(orderId: string, dataUrl: string) {
    const updated = await api.submitPaymentSlip(orderId, dataUrl);
    setOrders((prev) => prev.map((o) => (o.orderId === orderId ? updated : o)));
    if (activeQrOrder?.orderId === orderId) {
      setActiveQrOrder(updated);
    }
    await loadBootstrap();
    showToast(`แนบสลิปและแจ้งชำระเงินออเดอร์ #${orderId} เรียบร้อยแล้ว`);
  }

  function openQrByOrderId(orderId: string) {
    const found = orders.find((o) => o.orderId === orderId);
    if (found) setActiveQrOrder(found);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f8f6] text-[#171918]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#e4e6e1]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('storefront')}
            className="font-display text-lg font-bold tracking-tight text-[#171918] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Bunberry Delivery
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="เมนูหลัก">
            {NAV_ITEMS.map((item) => (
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

          {/* Zone 3: Single Primary Action */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="tabular-nums">{cartCount > 0 ? `ตะกร้า (${cartCount})` : 'ตะกร้า'}</span>
          </button>
        </div>

        {/* Compact Mobile Nav Bar */}
        <nav
          className="md:hidden border-t border-[#e4e6e1] px-4 flex items-center gap-5 overflow-x-auto no-scrollbar h-10 text-xs font-medium bg-white"
          aria-label="เมนูหลักมือถือ"
        >
          {NAV_ITEMS.map((item) => (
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
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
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
                onOpenLineChat={() => setActiveTab('line')}
                onOpenMerchant={() => setActiveTab('merchant')}
              />
            )}

            {activeTab === 'line' && (
              <LineSimulatorView
                userState={userState}
                notifications={notifications}
                lineStatus={lineStatus}
                onSyncBackend={loadBootstrap}
                onSelectOrderQr={openQrByOrderId}
                onMarkNotificationsRead={handleMarkNotificationsRead}
                onOpenStorefront={() => setActiveTab('storefront')}
                onOpenCart={() => {
                  setActiveTab('storefront');
                  setCartOpen(true);
                }}
                onOpenOrders={() => setActiveTab('orders')}
                onOpenMerchant={(subTab) => {
                  if (subTab) setMerchantTab(subTab);
                  setActiveTab('merchant');
                }}
              />
            )}

            {activeTab === 'merchant' && (
              <MerchantView
                shops={shops}
                menuItems={menuItems}
                orders={orders}
                activeUserId={activeUserId}
                initialTab={merchantTab}
                onRefresh={loadBootstrap}
                onOpenQr={(order) => setActiveQrOrder(order)}
                onUpdateOrderStatus={handleUpdateOrderStatus}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={orders}
                activeUserId={activeUserId}
                customer={customer}
                onCustomerUpdated={(updated) => {
                  setCustomer(updated);
                  showToast('บันทึกข้อมูลลูกค้าและที่อยู่จัดส่งแล้ว');
                }}
                onOpenQr={(order) => setActiveQrOrder(order)}
                onStartOrdering={() => setActiveTab('storefront')}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#e4e6e1] bg-white mt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5c635f]">
          <p>Bunberry Delivery · ระบบสั่งอาหารชุมชน &amp; LINE Bot PromptPay</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('line')}
              className="hover:text-[#171918] cursor-pointer"
            >
              แชท LINE จำลอง
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('merchant')}
              className="hover:text-[#171918] cursor-pointer"
            >
              สำหรับร้านค้า
            </button>
          </div>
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
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#171918] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg whitespace-nowrap"
          role="status"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
