const { nanoid } = require("nanoid");

const db = {
  shops: {},
  menuItems: {},
  userState: {},
  carts: {},
  orders: {},
};

function createShop(ownerUserId, name, promptpayId) {
  const shopId = nanoid(6);
  db.shops[shopId] = { shopId, name, ownerUserId, promptpayId };
  return db.shops[shopId];
}

function getShopsByOwner(userId) {
  return Object.values(db.shops).filter(s => s.ownerUserId === userId);
}

function getAllShops() {
  return Object.values(db.shops);
}

function addMenuItem({ shopId, name, price, photoUrl, type }) {
  const itemId = nanoid(6);
  db.menuItems[itemId] = { itemId, shopId, name, price, photoUrl, type };
  return db.menuItems[itemId];
}

function getMenuByShop(shopId, type) {
  return Object.values(db.menuItems).filter(
    m => m.shopId === shopId && (type ? m.type === type : true)
  );
}

function setState(userId, state) {
  db.userState[userId] = { ...(db.userState[userId] || {}), ...state };
}
function getState(userId) {
  return db.userState[userId] || { role: null, step: null, data: {} };
}
function clearState(userId) {
  const role = (db.userState[userId] || {}).role;
  db.userState[userId] = { role, step: null, data: {} };
}

function addToCart(userId, shopId, item, qty) {
  if (!db.carts[userId] || db.carts[userId].shopId !== shopId) {
    db.carts[userId] = { shopId, items: [] };
  }
  db.carts[userId].items.push({ ...item, qty });
}
function getCart(userId) {
  return db.carts[userId];
}
function clearCart(userId) {
  delete db.carts[userId];
}

function saveOrder(order) {
  db.orders[order.orderId] = order;
  return order;
}
function getTodayOrdersByShop(shopId) {
  const today = new Date().toDateString();
  return Object.values(db.orders).filter(
    o => o.shopId === shopId && new Date(o.createdAt).toDateString() === today
  );
}
function getOrderHistoryByCustomer(userId) {
  return Object.values(db.orders)
    .filter(o => o.customerUserId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10);
}

module.exports = {
  db, createShop, getShopsByOwner, getAllShops,
  addMenuItem, getMenuByShop,
  setState, getState, clearState,
  addToCart, getCart, clearCart,
  saveOrder, getTodayOrdersByShop, getOrderHistoryByCustomer,
};