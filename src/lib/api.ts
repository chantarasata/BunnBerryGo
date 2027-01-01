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
  SavedAddress,
  Shop,
  UserState,
} from '../types';

export const DEFAULT_USER_ID = 'demo-user';
const UID_STORAGE_KEY = 'bunberry_line_uid';

function sanitizeUid(raw: string): string {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

/**
 * Resolves the active LINE UID (userId) silently from URL query (?uid=...)
 * or localStorage without exposing it in the UI. When captured from a LINE
 * link, the query parameter is stripped from the browser address bar.
 */
export function getActiveUserId(): string {
  if (typeof window === 'undefined') return DEFAULT_USER_ID;

  try {
    const url = new URL(window.location.href);
    const fromQuery = url.searchParams.get('uid') || url.searchParams.get('userId');
    if (fromQuery) {
      const clean = sanitizeUid(fromQuery);
      if (clean.length >= 3) {
        window.localStorage.setItem(UID_STORAGE_KEY, clean);
        url.searchParams.delete('uid');
        url.searchParams.delete('userId');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return clean;
      }
    }
    const stored = window.localStorage.getItem(UID_STORAGE_KEY);
    if (stored) {
      const clean = sanitizeUid(stored);
      if (clean.length >= 3) return clean;
    }
  } catch {
    // Fallback to default user ID if storage/history is restricted
  }

  return DEFAULT_USER_ID;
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
  }) =>
    request<Shop>('/api/shops', {
      method: 'POST',
      body: JSON.stringify({ ...payload, ownerUserId: getActiveUserId() }),
    }),

  updateShop: (
    shopId: string,
    payload: Partial<
      Pick<Shop, 'name' | 'promptpayId' | 'description' | 'addressText' | 'lat' | 'lng' | 'coverUrl'>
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
};
