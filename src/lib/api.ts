import type {
  BootstrapPayload,
  Cart,
  CustomerProfile,
  DeliveryType,
  LineSimMessage,
  MenuItem,
  MenuType,
  Order,
  OrderDeliverySnapshot,
  OrderStatus,
  Rider,
  SavedAddress,
  Shop,
  SubscriptionConfig,
  SubscriptionPayment,
  UserState,
  AdminOverview,
} from '../types';

export const DEFAULT_USER_ID = 'demo-user';
const UID_STORAGE_KEY = 'bunberry_line_uid';

function sanitizeUid(raw: string): string {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function isValidLineUid(raw?: string | null): boolean {
  return Boolean(raw && /^U[0-9a-f]{16,}$/i.test(String(raw).trim()));
}

let cachedLineUid: string | null = null;

/**
 * Resolves a genuine LINE UID (U...) silently from URL query (?uid=...)
 * or localStorage without exposing it in the UI. Returns null when opened
 * directly from a browser without coming from LINE.
 */
export function getLineUid(): string | null {
  if (typeof window === 'undefined') return null;

  try {
    const url = new URL(window.location.href);
    const fromQuery = url.searchParams.get('uid') || url.searchParams.get('userId');
    if (fromQuery) {
      const clean = sanitizeUid(fromQuery);
      url.searchParams.delete('uid');
      url.searchParams.delete('userId');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
      if (isValidLineUid(clean)) {
        cachedLineUid = clean;
        try {
          window.localStorage.setItem(UID_STORAGE_KEY, clean);
        } catch {
          // Ignore storage restrictions; cachedLineUid keeps session working
        }
        return clean;
      }
      cachedLineUid = null;
      return null;
    }
    if (cachedLineUid && isValidLineUid(cachedLineUid)) {
      return cachedLineUid;
    }
    const stored = window.localStorage.getItem(UID_STORAGE_KEY);
    if (stored) {
      const clean = sanitizeUid(stored);
      if (isValidLineUid(clean)) {
        cachedLineUid = clean;
        return clean;
      }
      window.localStorage.removeItem(UID_STORAGE_KEY);
    }
  } catch {
    // Storage/history may be restricted
  }

  return cachedLineUid;
}

export function getActiveUserId(): string {
  return getLineUid() || '';
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `เกิดข้อผิดพลาด (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap: () => {
    const userId = getActiveUserId();
    return request<BootstrapPayload>(
      `/api/bootstrap?userId=${encodeURIComponent(userId)}`
    );
  },

  getCustomer: () => {
    const userId = getActiveUserId();
    return request<{ customer: CustomerProfile | null; orders: Order[] }>(
      `/api/customers/${encodeURIComponent(userId)}`
    );
  },

  upsertCustomer: (payload: {
    name: string;
    phone: string;
    initialAddress?: Omit<SavedAddress, 'addressId' | 'createdAt'>;
  }) => {
    const userId = getActiveUserId();
    return request<CustomerProfile>('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ userId, ...payload }),
    });
  },

  addCustomerAddress: (
    payload: Omit<SavedAddress, 'addressId' | 'createdAt'> & { setDefault?: boolean }
  ) => {
    const userId = getActiveUserId();
    return request<CustomerProfile>(`/api/customers/${encodeURIComponent(userId)}/addresses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCustomerAddress: (
    addressId: string,
    payload: Partial<Omit<SavedAddress, 'addressId' | 'createdAt'>> & { setDefault?: boolean }
  ) => {
    const userId = getActiveUserId();
    return request<CustomerProfile>(
      `/api/customers/${encodeURIComponent(userId)}/addresses/${encodeURIComponent(addressId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteCustomerAddress: (addressId: string) => {
    const userId = getActiveUserId();
    return request<CustomerProfile>(
      `/api/customers/${encodeURIComponent(userId)}/addresses/${encodeURIComponent(addressId)}`,
      { method: 'DELETE' }
    );
  },

  createShop: (payload: {
    name: string;
    promptpayId: string;
    description?: string;
    addressText?: string;
    lat?: number;
    lng?: number;
    coverUrl?: string | null;
    allowPreorder?: boolean;
    allowInstant?: boolean;
    preorderSlots?: string[];
    openDays?: number[];
    openTime?: string;
    closeTime?: string;
    manualStatus?: Shop['manualStatus'];
  }) =>
    request<Shop>('/api/shops', {
      method: 'POST',
      body: JSON.stringify({ ...payload, ownerUserId: getActiveUserId() }),
    }),

  updateShop: (
    shopId: string,
    payload: Partial<
      Pick<
        Shop,
        | 'name'
        | 'promptpayId'
        | 'description'
        | 'addressText'
        | 'lat'
        | 'lng'
        | 'coverUrl'
        | 'allowPreorder'
        | 'allowInstant'
        | 'preorderSlots'
        | 'openDays'
        | 'openTime'
        | 'closeTime'
        | 'manualStatus'
      >
    >
  ) =>
    request<Shop>(`/api/shops/${shopId}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, userId: getActiveUserId() }),
    }),

  deleteShop: (shopId: string) =>
    request<{ ok: boolean }>(
      `/api/shops/${shopId}?userId=${encodeURIComponent(getActiveUserId())}`,
      { method: 'DELETE' }
    ),

  createMenuItem: (payload: {
    shopId: string;
    name: string;
    price: number;
    type: MenuType;
    availableDate?: string | null;
    availableDays?: number[];
    description?: string;
    photoUrl: string | null;
  }) =>
    request<MenuItem>('/api/menu', {
      method: 'POST',
      body: JSON.stringify({ ...payload, userId: getActiveUserId() }),
    }),

  updateMenuItem: (
    itemId: string,
    payload: Partial<
      Pick<
        MenuItem,
        'name' | 'description' | 'price' | 'photoUrl' | 'type' | 'availableDate' | 'availableDays' | 'available'
      >
    >
  ) =>
    request<MenuItem>(`/api/menu/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, userId: getActiveUserId() }),
    }),

  deleteMenuItem: (itemId: string) =>
    request<{ ok: boolean }>(
      `/api/menu/${itemId}?userId=${encodeURIComponent(getActiveUserId())}`,
      { method: 'DELETE' }
    ),

  uploadImage: (dataUrl: string) =>
    request<{ url: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  addToCart: (itemId: string, qty = 1) =>
    request<Cart>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ userId: getActiveUserId(), itemId, qty }),
    }),

  updateCartQty: (itemId: string, qty: number) =>
    request<Cart | null>(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ userId: getActiveUserId(), qty }),
    }),

  clearCart: () =>
    request<{ ok: boolean }>(`/api/cart?userId=${encodeURIComponent(getActiveUserId())}`, {
      method: 'DELETE',
    }),

  checkout: (payload: {
    note?: string;
    delivery?: Omit<OrderDeliverySnapshot, 'userId'>;
    deliveryType: DeliveryType;
    deliverySlot?: string | null;
    saveAsAddress?: boolean;
    setAsDefault?: boolean;
  }) => {
    const userId = getActiveUserId();
    return request<Order>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        userId,
        note: payload.note,
        delivery: payload.delivery ? { ...payload.delivery, userId } : undefined,
        deliveryType: payload.deliveryType,
        deliverySlot: payload.deliverySlot ?? null,
        saveAsAddress: payload.saveAsAddress,
        setAsDefault: payload.setAsDefault,
      }),
    });
  },

  updateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    deliveryProofDataUrl?: string | null
  ) =>
    request<Order>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        userId: getActiveUserId(),
        ...(deliveryProofDataUrl ? { deliveryProofDataUrl } : {}),
      }),
    }),

  submitPaymentSlip: (orderId: string, dataUrl: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/payment-slip`, {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  createRider: (shopId: string, payload: { name: string; phone: string }) =>
    request<{
      rider: Rider;
      invitePushSent: boolean;
      inviteMessage: string;
      oaMessageUrl?: string;
      message: string;
    }>(`/api/shops/${encodeURIComponent(shopId)}/riders`, {
      method: 'POST',
      body: JSON.stringify({ userId: getActiveUserId(), ...payload }),
    }),

  resendRiderInvite: (shopId: string, riderId: string) =>
    request<{
      rider: Rider;
      invitePushSent: boolean;
      inviteMessage: string;
      oaMessageUrl?: string;
      message: string;
    }>(
      `/api/shops/${encodeURIComponent(shopId)}/riders/${encodeURIComponent(riderId)}/resend-invite`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: getActiveUserId() }),
      }
    ),

  deleteRider: (shopId: string, riderId: string) =>
    request<{ ok: boolean }>(
      `/api/shops/${encodeURIComponent(shopId)}/riders/${encodeURIComponent(riderId)}?userId=${encodeURIComponent(getActiveUserId())}`,
      { method: 'DELETE' }
    ),

  assignOrderRider: (orderId: string, riderId: string) =>
    request<{ order: Order; pushedToRider: boolean; message: string }>(
      `/api/orders/${encodeURIComponent(orderId)}/assign-rider`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: getActiveUserId(), riderId }),
      }
    ),

  markNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ userId: getActiveUserId() }),
    }),

  simulateLine: (payload: {
    eventType: 'text' | 'postback' | 'image';
    text?: string;
    postbackData?: string;
    imageUrl?: string;
  }) =>
    request<{ messages: LineSimMessage[]; userState: UserState; didMutate: boolean }>('/api/line/simulate', {
      method: 'POST',
      body: JSON.stringify({ userId: getActiveUserId(), ...payload }),
    }),

  getRichMenuSpecs: () =>
    request<{ specs: Record<string, unknown>; status: { configured: boolean; webhookPath: string; baseUrl: string } }>(
      '/api/line/rich-menus'
    ),

  getSubscriptionConfig: () => request<SubscriptionConfig>('/api/subscription/config'),

  submitSubscriptionPayment: (shopId: string, slipDataUrl: string, note?: string) =>
    request<{ payment: SubscriptionPayment; shop: Shop | null; message: string }>(
      `/api/shops/${encodeURIComponent(shopId)}/subscription/pay`,
      {
        method: 'POST',
        body: JSON.stringify({
          userId: getActiveUserId(),
          slipDataUrl,
          note: note || '',
        }),
      }
    ),

  adminStatus: (token?: string | null) =>
    request<{ configured: boolean; authenticated: boolean }>('/api/admin/status', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),

  adminSetup: (passcode: string) =>
    request<{ token: string }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  adminLogin: (passcode: string) =>
    request<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  adminLogout: (token: string) =>
    request<{ ok: boolean }>('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),

  adminOverview: (token: string) =>
    request<AdminOverview>('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  adminUpdateConfig: (
    token: string,
    payload: Partial<Pick<SubscriptionConfig, 'monthlyFee' | 'trialDays' | 'promptpayId' | 'bankNote'>>
  ) =>
    request<SubscriptionConfig>('/api/admin/config', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),

  adminApprovePayment: (token: string, paymentId: string, days = 30) =>
    request<{ payment: SubscriptionPayment; shop: Shop | null }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/approve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ days }),
      }
    ),

  adminRejectPayment: (token: string, paymentId: string, reason?: string) =>
    request<{ payment: SubscriptionPayment; shop: Shop | null }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/reject`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: reason || '' }),
      }
    ),

  adminSetShopLock: (token: string, shopId: string, locked: boolean, reason?: string) =>
    request<Shop>(`/api/admin/shops/${encodeURIComponent(shopId)}/lock`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ locked, reason: reason || '' }),
    }),

  adminExtendShop: (token: string, shopId: string, days = 30) =>
    request<Shop>(`/api/admin/shops/${encodeURIComponent(shopId)}/extend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ days }),
    }),
};

