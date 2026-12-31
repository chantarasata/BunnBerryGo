const { client } = require("./lineClient");
const db = require("./db");
const { generatePromptPayQR } = require("./qrGenerator");
const { shopListFlex, menuListFlex, cartFlex, orderSummaryFlex, orderHistoryFlex } = require("./flexMessages");
const { nanoid } = require("nanoid");

async function reply(replyToken, messages) {
  await client.replyMessage({ replyToken, messages: Array.isArray(messages) ? messages : [messages] });
}

async function handleCustomerText(event, userId, text) {
  if (text === "สั่งอาหาร" || text === "เลือกร้านค้า") {
    db.setState(userId, { role: "customer", step: "SELECT_SHOP" });
    const shops = db.getAllShops();
    if (shops.length === 0) return reply(event.replyToken, { type: "text", text: "ยังไม่มีร้านค้าในระบบ" });
    return reply(event.replyToken, shopListFlex(shops));
  }

  if (text === "ตะกร้าของฉัน") {
    const cart = db.getCart(userId);
    if (!cart || cart.items.length === 0) {
      return reply(event.replyToken, { type: "text", text: "ตะกร้าของคุณยังว่างอยู่" });
    }
    const shop = db.db.shops[cart.shopId];
    return reply(event.replyToken, cartFlex(cart, shop.name));
  }

  if (text === "ประวัติคำสั่งซื้อ") {
    const orders = db.getOrderHistoryByCustomer(userId);
    return reply(event.replyToken, orderHistoryFlex(orders));
  }

  if (text === "ชำระเงิน") {
    return checkout(event, userId);
  }
}

async function handlePostback(event, userId, data) {
  const params = new URLSearchParams(data);
  const action = params.get("action");

  if (action === "selectShop") {
    const shopId = params.get("shopId");
    db.setState(userId, { step: "SELECT_ITEM", data: { shopId } });
    const items = db.getMenuByShop(shopId);
    if (items.length === 0) return reply(event.replyToken, { type: "text", text: "ร้านนี้ยังไม่มีเมนู" });
    return reply(event.replyToken, menuListFlex(items));
  }

  if (action === "selectItem") {
    const itemId = params.get("itemId");
    const item = db.db.menuItems[itemId];
    db.setState(userId, { step: "SELECT_QTY", data: { ...db.getState(userId).data, itemId } });
    return reply(event.replyToken, {
      type: "text",
      text: "เลือก \"" + item.name + "\" ต้องการกี่ที่?",
      quickReply: {
        items: [1, 2, 3, 4, 5].map(q => ({
          type: "action",
          action: { type: "postback", label: String(q), data: "action=setQty&itemId=" + itemId + "&qty=" + q },
        })),
      },
    });
  }

  if (action === "setQty") {
    const itemId = params.get("itemId");
    const qty = parseInt(params.get("qty"));
    const item = db.db.menuItems[itemId];
    const state = db.getState(userId);
    db.addToCart(userId, state.data.shopId, item, qty);

    return reply(event.replyToken, {
      type: "text",
      text: "เพิ่ม \"" + item.name + "\" x" + qty + " ลงตะกร้าแล้ว",
      quickReply: {
        items: [
          { type: "action", action: { type: "message", label: "สั่งเมนูเพิ่ม", text: "สั่งอาหาร" } },
          { type: "action", action: { type: "message", label: "ดูตะกร้า", text: "ตะกร้าของฉัน" } },
          { type: "action", action: { type: "message", label: "ชำระเงิน", text: "ชำระเงิน" } },
        ],
      },
    });
  }
}

async function checkout(event, userId) {
  const cart = db.getCart(userId);
  if (!cart || cart.items.length === 0) {
    return reply(event.replyToken, { type: "text", text: "ตะกร้าของคุณยังว่างอยู่" });
  }

  const shop = db.db.shops[cart.shopId];
  if (!shop.promptpayId) {
    return reply(event.replyToken, { type: "text", text: "ร้านนี้ยังไม่ได้ตั้งค่าการรับเงิน กรุณาติดต่อร้านค้า" });
  }

  const total = cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const orderId = nanoid(8);
  const qrUrl = await generatePromptPayQR(orderId, shop.promptpayId, total);

  const order = {
    orderId, shopId: shop.shopId, customerUserId: userId,
    items: cart.items, total, createdAt: Date.now(),
  };
  db.saveOrder(order);

  await reply(event.replyToken, orderSummaryFlex({
    orderId, shopName: shop.name, items: cart.items, total, qrUrl,
  }));

  const itemText = cart.items.map(i => "- " + i.name + " x" + i.qty + " = " + (i.price * i.qty) + " บาท").join("\n");
  await client.pushMessage({
    to: shop.ownerUserId,
    messages: [{
      type: "text",
      text: "มีออเดอร์ใหม่ #" + orderId + "\nร้าน: " + shop.name + "\n" + itemText + "\nรวม: " + total + " บาท",
    }],
  });

  db.clearCart(userId);
}

module.exports = { handleCustomerText, handlePostback };