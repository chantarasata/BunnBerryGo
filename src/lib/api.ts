import type {
  BootstrapPayload,
  Cart,
  LineSimMessage,
  MenuItem,
  MenuType,
  Order,
  OrderStatus,
  Shop,
  UserState,
} from '../types';

export const USER_ID = 'demo-user';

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
  bootstrap: () => request<BootstrapPayload>(`/api/bootstrap?userId=${encodeURIComponent(USER_ID)}`),

  createShop: (payload: { name: string; promptpayId: string; description?: string; coverUrl?: string | null }) =>
    request<Shop>('/api/shops', {
      method: 'POST',
      body: JSON.stringify({ ...payload, ownerUserId: USER_ID }),
    }),

  updateShop: (
    shopId: string,
    payload: Partial<Pick<Shop, 'name' | 'promptpayId' | 'description' | 'coverUrl'>>
  ) =>
    request<Shop>(`/api/shops/${shopId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteShop: (shopId: string) =>
    request<{ ok: boolean }>(`/api/shops/${shopId}`, { method: 'DELETE' }),

  createMenuItem: (payload: {
    shopId: string;
    name: string;
    price: number;
    type: MenuType;
    description?: string;
    photoUrl: string | null;
  }) =>
    request<MenuItem>('/api/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMenuItem: (
    itemId: string,
    payload: Partial<Pick<MenuItem, 'name' | 'description' | 'price' | 'photoUrl' | 'type' | 'available'>>
  ) =>
    request<MenuItem>(`/api/menu/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteMenuItem: (itemId: string) =>
    request<{ ok: boolean }>(`/api/menu/${itemId}`, { method: 'DELETE' }),

  uploadImage: (dataUrl: string) =>
    request<{ url: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  addToCart: (itemId: string, qty = 1) =>
    request<Cart>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ userId: USER_ID, itemId, qty }),
    }),

  updateCartQty: (itemId: string, qty: number) =>
    request<Cart | null>(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ userId: USER_ID, qty }),
    }),

  clearCart: () =>
    request<{ ok: boolean }>(`/api/cart?userId=${encodeURIComponent(USER_ID)}`, { method: 'DELETE' }),

  checkout: (note?: string) =>
    request<Order>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ userId: USER_ID, note }),
    }),

  updateOrderStatus: (orderId: string, status: OrderStatus) =>
    request<Order>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  markNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ userId: USER_ID }),
    }),

  simulateLine: (payload: {
    eventType: 'text' | 'postback' | 'image';
    text?: string;
    postbackData?: string;
    imageUrl?: string;
  }) =>
    request<{ messages: LineSimMessage[]; userState: UserState; didMutate: boolean }>('/api/line/simulate', {
      method: 'POST',
      body: JSON.stringify({ userId: USER_ID, ...payload }),
    }),

  getRichMenuSpecs: () =>
    request<{ specs: Record<string, unknown>; status: { configured: boolean; webhookPath: string; baseUrl: string } }>(
      '/api/line/rich-menus'
    ),
};
