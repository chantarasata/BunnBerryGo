const generatePayload = require("promptpay-qr");
const QRCode = require("qrcode");
const path = require("path");
const fs = require("fs");

async function generatePromptPayQR(orderId, promptpayId, amount) {
  const payload = generatePayload(promptpayId, { amount });

  const dir = path.join(__dirname, "public", "qr");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, orderId + ".png");
  await QRCode.toFile(filePath, payload, { width: 500, margin: 2 });

  return process.env.BASE_URL + "/qr/" + orderId + ".png";
}

module.exports = { generatePromptPayQR };
function shopListFlex(shops) {
  return {
    type: "flex",
    altText: "เลือกร้านค้า",
    contents: {
      type: "carousel",
      contents: shops.map(shop => ({
        type: "bubble",
        body: {
          type: "box", layout: "vertical",
          contents: [{ type: "text", text: shop.name, weight: "bold", size: "lg" }],
        },
        footer: {
          type: "box", layout: "vertical",
          contents: [{
            type: "button", style: "primary",
            action: { type: "postback", label: "เลือกร้านนี้", data: "action=selectShop&shopId=" + shop.shopId },
          }],
        },
      })),
    },
  };
}

function menuListFlex(items) {
  return {
    type: "flex",
    altText: "รายการเมนู",
    contents: {
      type: "carousel",
      contents: items.map(item => ({
        type: "bubble",
        hero: item.photoUrl ? {
          type: "image", url: item.photoUrl, size: "full", aspectRatio: "20:13", aspectMode: "cover",
        } : undefined,
        body: {
          type: "box", layout: "vertical",
          contents: [
            { type: "text", text: item.name, weight: "bold", size: "md" },
            { type: "text", text: item.price + " บาท", color: "#888888" },
          ],
        },
        footer: {
          type: "box", layout: "vertical",
          contents: [{
            type: "button", style: "primary",
            action: { type: "postback", label: "สั่งเมนูนี้", data: "action=selectItem&itemId=" + item.itemId },
          }],
        },
      })),
    },
  };
}

function cartFlex(cart, shopName) {
  const total = cart.items.reduce((s, i) => s + i.price * i.qty, 0);
  return {
    type: "flex",
    altText: "ตะกร้าของฉัน",
    contents: {
      type: "bubble",
      body: {
        type: "box", layout: "vertical",
        contents: [
          { type: "text", text: "ตะกร้า - " + shopName, weight: "bold", size: "lg" },
          { type: "separator", margin: "md" },
          ...cart.items.map(i => ({
            type: "text", text: i.name + " x" + i.qty + " = " + (i.price * i.qty) + " บาท", size: "sm",
          })),
          { type: "separator", margin: "md" },
          { type: "text", text: "รวม: " + total + " บาท", weight: "bold" },
        ],
      },
      footer: {
        type: "box", layout: "vertical", spacing: "sm",
        contents: [
          { type: "button", style: "primary", action: { type: "message", label: "ยืนยันชำระเงิน", text: "ชำระเงิน" } },
          { type: "button", style: "secondary", action: { type: "message", label: "เลือกเมนูเพิ่ม", text: "สั่งอาหาร" } },
        ],
      },
    },
  };
}

function orderSummaryFlex({ orderId, shopName, items, total, qrUrl }) {
  const itemLines = items.map(i => ({
    type: "text", text: i.name + " x" + i.qty + " = " + (i.price * i.qty) + " บาท", size: "sm",
  }));
  return {
    type: "flex",
    altText: "สรุปคำสั่งซื้อและ QR ชำระเงิน",
    contents: {
      type: "bubble",
      hero: { type: "image", url: qrUrl, size: "full", aspectRatio: "1:1", aspectMode: "cover" },
      body: {
        type: "box", layout: "vertical",
        contents: [
          { type: "text", text: "สรุปออเดอร์ #" + orderId, weight: "bold", size: "lg" },
          { type: "text", text: "ร้าน: " + shopName, size: "sm", color: "#888888" },
          { type: "separator", margin: "md" },
          ...itemLines,
          { type: "separator", margin: "md" },
          { type: "text", text: "รวมทั้งหมด: " + total + " บาท", weight: "bold" },
          { type: "text", text: "สแกน QR ด้านบนเพื่อชำระผ่านแอปธนาคาร", size: "xs", color: "#888888", wrap: true },
        ],
      },
    },
  };
}

function orderHistoryFlex(orders) {
  if (orders.length === 0) {
    return { type: "text", text: "ยังไม่มีประวัติการสั่งซื้อ" };
  }
  return {
    type: "flex",
    altText: "ประวัติคำสั่งซื้อ",
    contents: {
      type: "carousel",
      contents: orders.map(o => ({
        type: "bubble",
        body: {
          type: "box", layout: "vertical",
          contents: [
            { type: "text", text: "ออเดอร์ #" + o.orderId, weight: "bold" },
            { type: "text", text: new Date(o.createdAt).toLocaleString("th-TH"), size: "xs", color: "#888888" },
            { type: "separator", margin: "sm" },
            ...o.items.map(i => ({ type: "text", text: i.name + " x" + i.qty, size: "sm" })),
            { type: "text", text: "รวม: " + o.total + " บาท", weight: "bold", margin: "sm" },
          ],
        },
      })),
    },
  };
}

module.exports = { shopListFlex, menuListFlex, cartFlex, orderSummaryFlex, orderHistoryFlex };