const { client } = require("./lineClient");
const db = require("./db");

async function reply(replyToken, messages) {
  await client.replyMessage({ replyToken, messages: Array.isArray(messages) ? messages : [messages] });
}

async function handleMerchantText(event, userId, text) {
  const state = db.getState(userId);

  if (text === "ลงทะเบียนร้านค้า") {
    db.setState(userId, { role: "merchant", step: "WAIT_SHOP_NAME" });
    return reply(event.replyToken, { type: "text", text: "พิมพ์ชื่อร้านค้าของคุณ" });
  }

  if (state.step === "WAIT_SHOP_NAME") {
    db.setState(userId, { step: "WAIT_SHOP_PROMPTPAY", data: { shopName: text } });
    return reply(event.replyToken, {
      type: "text",
      text: "พิมพ์เบอร์โทรศัพท์ หรือเลขบัตรประชาชน 13 หลักที่ผูกกับ PromptPay ของร้าน (ใช้รับเงินจากลูกค้า)",
    });
  }

  if (state.step === "WAIT_SHOP_PROMPTPAY") {
    const promptpayId = text.replace(/[-\s]/g, "");
    const shop = db.createShop(userId, state.data.shopName, promptpayId);
    db.clearState(userId);
    db.setState(userId, { role: "merchant" });
    return reply(event.replyToken, {
      type: "text",
      text: "ลงทะเบียนร้าน \"" + shop.name + "\" สำเร็จ\nผูก PromptPay: " + promptpayId + "\n\nกดปุ่ม เพิ่มเมนูประจำวัน หรือ เพิ่มเมนูพิเศษ จากเมนูด้านล่างได้เลย",
    });
  }

  if (text === "เพิ่มเมนูประจำวัน" || text === "เพิ่มเมนูพิเศษ") {
    const shops = db.getShopsByOwner(userId);
    if (shops.length === 0) {
      return reply(event.replyToken, { type: "text", text: "กรุณาลงทะเบียนร้านค้าก่อน" });
    }
    const type = text === "เพิ่มเมนูประจำวัน" ? "daily" : "special";
    db.setState(userId, { step: "WAIT_ITEM_NAME", data: { shopId: shops[0].shopId, type } });
    return reply(event.replyToken, { type: "text", text: "พิมพ์ชื่อเมนู เช่น ข้าวกะเพราหมู" });
  }

  if (state.step === "WAIT_ITEM_NAME") {
    db.setState(userId, { step: "WAIT_ITEM_PRICE", data: { ...state.data, name: text } });
    return reply(event.replyToken, { type: "text", text: "พิมพ์ราคา (ตัวเลข) เช่น 50" });
  }

  if (state.step === "WAIT_ITEM_PRICE") {
    const price = parseFloat(text);
    if (isNaN(price)) return reply(event.replyToken, { type: "text", text: "กรุณาพิมพ์ราคาเป็นตัวเลข" });
    db.setState(userId, { step: "WAIT_ITEM_PHOTO", data: { ...state.data, price } });
    return reply(event.replyToken, { type: "text", text: "ส่งรูปเมนู หรือพิมพ์ ข้าม หากไม่มีรูป" });
  }

  if (state.step === "WAIT_ITEM_PHOTO" && text === "ข้าม") {
    const item = db.addMenuItem({ ...state.data, photoUrl: null });
    db.clearState(userId);
    return reply(event.replyToken, { type: "text", text: "เพิ่มเมนู \"" + item.name + "\" ราคา " + item.price + " บาท เรียบร้อย" });
  }

  if (text === "ดูออเดอร์วันนี้") {
    const shops = db.getShopsByOwner(userId);
    if (shops.length === 0) return reply(event.replyToken, { type: "text", text: "คุณยังไม่มีร้านค้า" });
    const orders = db.getTodayOrdersByShop(shops[0].shopId);
    if (orders.length === 0) return reply(event.replyToken, { type: "text", text: "วันนี้ยังไม่มีออเดอร์เข้ามา" });
    const summary = orders.map(o =>
      "#" + o.orderId + " รวม " + o.total + " บาท\n" + o.items.map(i => "  - " + i.name + " x" + i.qty).join("\n")
    ).join("\n\n");
    const grandTotal = orders.reduce((s, o) => s + o.total, 0);
    return reply(event.replyToken, {
      type: "text",
      text: "ออเดอร์วันนี้ (" + orders.length + " รายการ)\n\n" + summary + "\n\nยอดรวมทั้งหมด: " + grandTotal + " บาท",
    });
  }
}

async function handleMerchantImage(event, userId, imageUrl) {
  const state = db.getState(userId);
  if (state.step === "WAIT_ITEM_PHOTO") {
    const item = db.addMenuItem({ ...state.data, photoUrl: imageUrl });
    db.clearState(userId);
    return reply(event.replyToken, { type: "text", text: "เพิ่มเมนู \"" + item.name + "\" ราคา " + item.price + " บาท พร้อมรูปเรียบร้อย" });
  }
}

module.exports = { handleMerchantText, handleMerchantImage };