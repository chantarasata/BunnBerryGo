export type UserRole = 'customer' | 'merchant';

export type MenuType = 'daily' | 'special';

export type OrderStatus = 'pending_payment' | 'paid' | 'preparing' | 'delivering' | 'completed';

export type DeliveryType = 'preorder' | 'instant';

export type ShopManualStatus = 'auto' | 'open' | 'closed';

export type ShopSubscriptionStatus =
  | 'trial'
  | 'active'
  | 'pending_approval'
  | 'expired'
  | 'locked';

export interface Shop {
  shopId: string;
  name: string;
  description?: string;
  ownerUserId: string;
  promptpayId: string;
  addressText?: string;
  lat?: number;
  lng?: number;
  promptpayQrUrl?: string | null;
  coverUrl?: string | null;
  allowPreorder?: boolean;
  allowInstant?: boolean;
  preorderSlots?: string[];
  openDays?: number[];
  openTime?: string;
  closeTime?: string;
  manualStatus?: ShopManualStatus;
  subscriptionStatus?: ShopSubscriptionStatus;
  trialEndsAt?: number;
  subscriptionPaidUntil?: number | null;
  adminLocked?: boolean;
  adminLockReason?: string | null;
  lastPaymentId?: string | null;
  createdAt: number;
}

export interface SubscriptionConfig {
  monthlyFee: number;
  trialDays: number;
  promptpayId: string;
  promptpayQrUrl?: string | null;
  bankNote?: string;
}

export type SubscriptionPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionPayment {
  paymentId: string;
  shopId: string;
  shopName: string;
  ownerUserId: string;
  amount: number;
  slipUrl: string;
  note?: string;
  status: SubscriptionPaymentStatus;
  createdAt: number;
  reviewedAt?: number | null;
  rejectReason?: string | null;
}

export interface AdminOverview {
  config: SubscriptionConfig;
  shops: Array<Shop & { ownerName?: string; ownerPhone?: string }>;
  payments: SubscriptionPayment[];
  stats: {
    totalShops: number;
    pendingPayments: number;
    lockedShops: number;
    activeShops: number;
    trialShops: number;
  };
}

export type RiderStatus = 'pending' | 'accepted' | 'rejected';

export interface Rider {
  riderId: string;
  shopId: string;
  name: string;
  phone: string;
  lineUserId?: string | null;
  inviteCode: string;
  status: RiderStatus;
  inviteSentAt?: number | null;
  respondedAt?: number | null;
  createdAt: number;
}

export type DeliveryAssignStatus = 'waiting' | 'accepted' | 'rejected';

export interface OrderRiderAssignment {
  riderId: string;
  riderName: string;
  riderPhone: string;
  status: DeliveryAssignStatus;
  assignedAt: number;
  respondedAt?: number | null;
  attempt?: number;
}

export interface MenuItem {
  itemId: string;
  shopId: string;
  name: string;
  description?: string;
  price: number;
  photoUrl: string | null;
  type: MenuType;
  availableDate?: string | null;
  availableDays?: number[];
  available: boolean;
  createdAt: number;
}

export interface CartItem {
  itemId: string;
  shopId: string;
  name: string;
  price: number;
  photoUrl: string | null;
  type: MenuType;
  qty: number;
}

export interface Cart {
  shopId: string;
  items: CartItem[];
}

export interface SavedAddress {
  addressId: string;
  label: string;
  addressText: string;
  landmark?: string;
  lat: number;
  lng: number;
  phone: string;
  createdAt: number;
}

export interface CustomerProfile {
  userId: string;
  name: string;
  phone: string;
  defaultAddressId: string | null;
  addresses: SavedAddress[];
  createdAt: number;
  updatedAt: number;
}

export interface OrderDeliverySnapshot {
  userId: string;
  customerName: string;
  phone: string;
  addressLabel?: string;
  addressText: string;
  landmark?: string;
  lat: number;
  lng: number;
}

export interface Order {
  orderId: string;
  shopId: string;
  shopName: string;
  customerUserId: string;
  delivery?: OrderDeliverySnapshot;
  items: CartItem[];
  subtotal?: number;
  deliveryType?: DeliveryType;
  deliverySlot?: string | null;
  distanceKm?: number | null;
  shippingFee?: number;
  total: number;
  promptpayId: string;
  qrUrl: string;
  qrDataUrl?: string;
  paymentSlipUrl?: string | null;
  paidAt?: number;
  deliveryProofUrl?: string | null;
  deliveredAt?: number | null;
  rider?: OrderRiderAssignment | null;
  rejectedRiderIds?: string[];
  note?: string;
  status: OrderStatus;
  createdAt: number;
}

export interface MerchantNotification {
  id: string;
  shopId: string;
  ownerUserId: string;
  orderId: string;
  message: string;
  total: number;
  read: boolean;
  createdAt: number;
}

export interface UserState {
  role: UserRole;
  step: string | null;
  data: Record<string, unknown>;
}

export interface LineQuickReplyItem {
  label: string;
  actionType: 'postback' | 'message';
  data?: string;
  text?: string;
}

export interface FlexShopCard {
  shopId: string;
  name: string;
  description?: string;
  promptpayId: string;
  coverUrl?: string | null;
  menuCount: number;
}

export interface FlexMenuCard {
  itemId: string;
  shopId: string;
  name: string;
  price: number;
  type: MenuType;
  photoUrl: string | null;
}

export interface LineSimMessage {
  id: string;
  sender: 'bot' | 'user' | 'system';
  roleContext?: UserRole;
  timestamp: number;
  kind:
    | 'text'
    | 'open_web'
    | 'shop_carousel'
    | 'menu_carousel'
    | 'cart_card'
    | 'order_summary'
    | 'order_history'
    | 'image';
  text?: string;
  imageUrl?: string;
  webLink?: {
    target: 'storefront' | 'cart' | 'orders' | 'merchant';
    title: string;
    description: string;
    buttonText: string;
  };
  shops?: FlexShopCard[];
  menuItems?: FlexMenuCard[];
  cart?: {
    shopName: string;
    items: CartItem[];
    total: number;
  };
  orderSummary?: {
    orderId: string;
    shopName: string;
    promptpayId: string;
    items: CartItem[];
    total: number;
    qrUrl: string;
    qrDataUrl?: string;
  };
  orderHistory?: Order[];
  quickReply?: LineQuickReplyItem[];
}

export interface LineStatus {
  configured: boolean;
  hasAccessToken: boolean;
  hasChannelSecret: boolean;
  webhookPath: string;
  baseUrl: string;
  lineChatUrl?: string;
  lineBasicId?: string;
}

export interface BootstrapPayload {
  authorized?: boolean;
  userId: string;
  customer: CustomerProfile | null;
  shops: Shop[];
  menuItems: MenuItem[];
  riders?: Rider[];
  cart: Cart | null;
  orders: Order[];
  notifications: MerchantNotification[];
  userState: UserState;
  lineStatus: LineStatus;
  subscriptionConfig?: SubscriptionConfig;
}
