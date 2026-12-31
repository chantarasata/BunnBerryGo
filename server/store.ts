import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import type {
  Cart,
  CartItem,
  MenuItem,
  MenuType,
  MerchantNotification,
  Order,
  OrderStatus,
  Shop,
  UserRole,
  UserState,
} from '../src/types.ts';

interface DatabaseSchema {
  shops: Record<string, Shop>;
  menuItems: Record<string, MenuItem>;
  userState: Record<string, UserState>;
  carts: Record<string, Cart>;
  orders: Record<string, Order>;
  notifications: MerchantNotification[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

export const DEFAULT_USER_ID = 'demo-user';

function buildSeedData(): DatabaseSchema {
  const now = Date.now();
  const shop1Id = 'shop01';
  const shop2Id = 'shop02';

  const shops: Record<string, Shop> = {
    [shop1Id]: {
      shopId: shop1Id,
      name: 'ครัวคุณยายบ้านสวน',
      description: 'อาหารตามสั่งและแกงไทยสูตรบ้านสวน ปรุงสดใหม่ทุกกล่อง',
      ownerUserId: DEFAULT_USER_ID,
      promptpayId: '0812345678',
      coverUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
      createdAt: now - 86400000 * 3,
    },
    [shop2Id]: {
      shopId: shop2Id,
      name: 'บ้านผัดไทย & ชาเย็น',
      description: 'ผัดไทยเส้นเหนียวนุ่มกุ้งสดย่าง พร้อมชาไทยสูตรเข้มข้น',
      ownerUserId: 'merchant-02',
      promptpayId: '0898765432',
      coverUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      createdAt: now - 86400000 * 2,
    },
  };

  const menuItems: Record<string, MenuItem> = {
    m001: {
      itemId: 'm001',
      shopId: shop1Id,
      name: 'ข้าวกะเพราหมูสับไข่ดาว',
      description: 'หมูสับผัดพริกขี้หนูใบกะเพราหอม เสิร์ฟพร้อมข้าวหอมมะลิและไข่ดาวกรอบ',
      price: 65,
      photoUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 3,
    },
    m002: {
      itemId: 'm002',
      shopId: shop1Id,
      name: 'แกงเขียวหวานไก่ + ข้าวสวย',
      description: 'พริกแกงตำเองกะทิคั้นสด มะเขือเปราะและใบโหระพาหอมกรุ่น',
      price: 75,
      photoUrl: '/src/assets/images/menu_green_curry_1798698766780.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 3 + 1000,
    },
    m003: {
      itemId: 'm003',
      shopId: shop1Id,
      name: 'ข้าวซอยไก่เชียงใหม่',
      description: 'เมนูพิเศษประจำวัน น่องไก่ตุ๋นนุ่มในน้ำแกงกะทิเข้มข้น โรยหมี่กรอบ',
      price: 89,
      photoUrl: '/src/assets/images/menu_khao_soi_1798698765102.jpg',
      type: 'special',
      available: true,
      createdAt: now - 86400000 * 2 + 5000,
    },
    m004: {
      itemId: 'm004',
      shopId: shop2Id,
      name: 'ผัดไทยกุ้งสดย่าง',
      description: 'เส้นจันท์ผัดซอสมะขามเปียก กุ้งแม่น้ำย่างหอม เต้าหู้ทอดและถั่วคั่วใหม่',
      price: 85,
      photoUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 2,
    },
    m005: {
      itemId: 'm005',
      shopId: shop2Id,
      name: 'ชาไทยเย็นสูตรเข้มข้น',
      description: 'ชาใต้เบลนด์พิเศษชงสดแก้วต่อแก้ว หอมมันกำลังดี หวานน้อยได้',
      price: 45,
      photoUrl: '/src/assets/images/menu_thai_tea_1798698766313.jpg',
      type: 'daily',
      available: true,
      createdAt: now - 86400000 * 2 + 2000,
    },
    m006: {
      itemId: 'm006',
      shopId: shop2Id,
      name: 'ผัดไทยห่อไข่กุ้งคู่พิเศษ',
      description: 'เมนูพิเศษวันเสาร์-อาทิตย์ เพิ่มกุ้งย่างสองตัวห่อไข่บางหอม',
      price: 115,
      photoUrl: '/src/assets/images/menu_pad_thai_1798698765773.jpg',
      type: 'special',
      available: true,
      createdAt: now - 86400000,
    },
  };

  const sampleOrderId = 'BN8421K9';
  const orders: Record<string, Order> = {
    [sampleOrderId]: {
      orderId: sampleOrderId,
      shopId: shop1Id,
      shopName: shops[shop1Id].name,
      customerUserId: DEFAULT_USER_ID,
      items: [
        {
          itemId: 'm001',
          shopId: shop1Id,
          name: 'ข้าวกะเพราหมูสับไข่ดาว',
          price: 65,
          photoUrl: '/src/assets/images/menu_kaprao_moo_1798698765728.jpg',
          type: 'daily',
          qty: 2,
        },
        {
          itemId: 'm003',
          shopId: shop1Id,
          name: 'ข้าวซอยไก่เชียงใหม่',
          price: 89,
          photoUrl: '/src/assets/images/menu_khao_soi_1798698765102.jpg',
          type: 'special',
          qty: 1,
        },
      ],
      total: 219,
      promptpayId: shops[shop1Id].promptpayId,
      qrUrl: `/api/qr/${sampleOrderId}.png`,
      note: 'เผ็ดน้อย 1 กล่อง ไม่ใส่ผักชี',
      status: 'preparing',
      createdAt: now - 1000 * 60 * 35,
    },
  };

  const notifications: MerchantNotification[] = [
    {
      id: 'notif-seed-1',
      shopId: shop1Id,
      ownerUserId: DEFAULT_USER_ID,
      orderId: sampleOrderId,
      message: `มีออเดอร์ใหม่ #${sampleOrderId} ร้าน ${shops[shop1Id].name} รวม 219 บาท`,
      total: 219,
      read: false,
      createdAt: now - 1000 * 60 * 35,
    },
  ];

  return {
    shops,
    menuItems,
    userState: {},
    carts: {},
    orders,
    notifications,
  };
}

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      return {
        shops: parsed.shops || {},
        menuItems: parsed.menuItems || {},
        userState: parsed.userState || {},
        carts: parsed.carts || {},
        orders: parsed.orders || {},
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      };
    }
  } catch (err) {
    console.error('Failed to read db.json, seeding fresh database:', err);
  }
  const seeded = buildSeedData();
  persistDatabase(seeded);
  return seeded;
}

function persistDatabase(data: DatabaseSchema) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export const db: DatabaseSchema = loadDatabase();

function save() {
  persistDatabase(db);
}

// Shops
export function createShop(
  ownerUserId: string,
  name: string,
  promptpayId: string,
  description?: string,
  coverUrl?: string | null
): Shop {
  const shopId = nanoid(6);
  const shop: Shop = {
    shopId,
    name: name.trim(),
    description: description?.trim() || '',
    ownerUserId,
    promptpayId,
    coverUrl: coverUrl || null,
    createdAt: Date.now(),
  };
  db.shops[shopId] = shop;
  save();
  return shop;
}

export function updateShop(
  shopId: string,
  patch: Partial<Pick<Shop, 'name' | 'description' | 'promptpayId' | 'coverUrl'>>
): Shop | null {
  const existing = db.shops[shopId];
  if (!existing) return null;
  db.shops[shopId] = {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.promptpayId !== undefined ? { promptpayId: patch.promptpayId } : {}),
    ...(patch.coverUrl !== undefined ? { coverUrl: patch.coverUrl } : {}),
  };
  save();
  return db.shops[shopId];
}

export function deleteShop(shopId: string): boolean {
  if (!db.shops[shopId]) return false;
  delete db.shops[shopId];
  for (const [itemId, item] of Object.entries(db.menuItems)) {
    if (item.shopId === shopId) {
      delete db.menuItems[itemId];
    }
  }
  save();
  return true;
}

export function getShopById(shopId: string): Shop | undefined {
  return db.shops[shopId];
}

export function getShopsByOwner(userId: string): Shop[] {
  return Object.values(db.shops)
    .filter((s) => s.ownerUserId === userId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getAllShops(): Shop[] {
  return Object.values(db.shops).sort((a, b) => a.createdAt - b.createdAt);
}

// Menu Items
export function addMenuItem(input: {
  shopId: string;
  name: string;
  price: number;
  photoUrl: string | null;
  type: MenuType;
  description?: string;
}): MenuItem {
  const itemId = nanoid(6);
  const item: MenuItem = {
    itemId,
    shopId: input.shopId,
    name: input.name.trim(),
    description: input.description?.trim() || '',
    price: Number(input.price),
    photoUrl: input.photoUrl || null,
    type: input.type,
    available: true,
    createdAt: Date.now(),
  };
  db.menuItems[itemId] = item;
  // Auto-set shop cover if shop has none yet
  const shop = db.shops[input.shopId];
  if (shop && !shop.coverUrl && item.photoUrl) {
    shop.coverUrl = item.photoUrl;
  }
  save();
  return item;
}

export function updateMenuItem(
  itemId: string,
  patch: Partial<Pick<MenuItem, 'name' | 'description' | 'price' | 'photoUrl' | 'type' | 'available'>>
): MenuItem | null {
  const existing = db.menuItems[itemId];
  if (!existing) return null;
  db.menuItems[itemId] = {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
    ...(patch.price !== undefined ? { price: Number(patch.price) } : {}),
    ...(patch.photoUrl !== undefined ? { photoUrl: patch.photoUrl } : {}),
    ...(patch.type !== undefined ? { type: patch.type } : {}),
    ...(patch.available !== undefined ? { available: patch.available } : {}),
  };
  save();
  return db.menuItems[itemId];
}

export function deleteMenuItem(itemId: string): boolean {
  if (!db.menuItems[itemId]) return false;
  delete db.menuItems[itemId];
  save();
  return true;
}

export function getMenuByShop(shopId: string, type?: MenuType): MenuItem[] {
  return Object.values(db.menuItems)
    .filter((m) => m.shopId === shopId && (type ? m.type === type : true))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getAllMenuItems(): MenuItem[] {
  return Object.values(db.menuItems).sort((a, b) => a.createdAt - b.createdAt);
}

// Conversation State (mirrors db.js userState)
export function setState(userId: string, state: Partial<UserState>) {
  const current = getState(userId);
  db.userState[userId] = {
    role: (state.role ?? current.role) as UserRole,
    step: state.step !== undefined ? state.step : current.step,
    data: state.data !== undefined ? state.data : current.data,
  };
  save();
}

export function getState(userId: string): UserState {
  return db.userState[userId] || { role: 'customer', step: null, data: {} };
}

export function clearState(userId: string) {
  const role = getState(userId).role || 'customer';
  db.userState[userId] = { role, step: null, data: {} };
  save();
}

// Cart
export function addToCart(userId: string, shopId: string, item: MenuItem, qty: number): Cart {
  const safeQty = Math.max(1, Math.min(99, Math.floor(qty)));
  if (!db.carts[userId] || db.carts[userId].shopId !== shopId) {
    db.carts[userId] = { shopId, items: [] };
  }
  const existing = db.carts[userId].items.find((i) => i.itemId === item.itemId);
  if (existing) {
    existing.qty = Math.min(99, existing.qty + safeQty);
  } else {
    const cartItem: CartItem = {
      itemId: item.itemId,
      shopId: item.shopId,
      name: item.name,
      price: item.price,
      photoUrl: item.photoUrl,
      type: item.type,
      qty: safeQty,
    };
    db.carts[userId].items.push(cartItem);
  }
  save();
  return db.carts[userId];
}

export function updateCartQty(userId: string, itemId: string, qty: number): Cart | null {
  const cart = db.carts[userId];
  if (!cart) return null;
  if (qty <= 0) {
    cart.items = cart.items.filter((i) => i.itemId !== itemId);
  } else {
    const target = cart.items.find((i) => i.itemId === itemId);
    if (target) {
      target.qty = Math.min(99, Math.floor(qty));
    }
  }
  if (cart.items.length === 0) {
    delete db.carts[userId];
    save();
    return null;
  }
  save();
  return cart;
}

export function getCart(userId: string): Cart | null {
  return db.carts[userId] || null;
}

export function clearCart(userId: string) {
  delete db.carts[userId];
  save();
}

// Orders
export function saveOrder(order: Order): Order {
  db.orders[order.orderId] = order;
  save();
  return order;
}

export function updateOrderStatus(orderId: string, status: OrderStatus): Order | null {
  const existing = db.orders[orderId];
  if (!existing) return null;
  existing.status = status;
  save();
  return existing;
}

export function getAllOrders(): Order[] {
  return Object.values(db.orders).sort((a, b) => b.createdAt - a.createdAt);
}

export function getTodayOrdersByShop(shopId: string): Order[] {
  const today = new Date().toDateString();
  return Object.values(db.orders)
    .filter((o) => o.shopId === shopId && new Date(o.createdAt).toDateString() === today)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getOrderHistoryByCustomer(userId: string): Order[] {
  return Object.values(db.orders)
    .filter((o) => o.customerUserId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 20);
}

// Notifications
export function pushNotification(notification: Omit<MerchantNotification, 'id' | 'read' | 'createdAt'>): MerchantNotification {
  const entry: MerchantNotification = {
    id: `notif-${nanoid(8)}`,
    ...notification,
    read: false,
    createdAt: Date.now(),
  };
  db.notifications.unshift(entry);
  db.notifications = db.notifications.slice(0, 50);
  save();
  return entry;
}

export function getNotifications(ownerUserId?: string): MerchantNotification[] {
  if (!ownerUserId) return db.notifications;
  return db.notifications.filter((n) => n.ownerUserId === ownerUserId || n.ownerUserId === DEFAULT_USER_ID);
}

export function markAllNotificationsRead(ownerUserId?: string) {
  for (const n of db.notifications) {
    if (!ownerUserId || n.ownerUserId === ownerUserId || n.ownerUserId === DEFAULT_USER_ID) {
      n.read = true;
    }
  }
  save();
}
