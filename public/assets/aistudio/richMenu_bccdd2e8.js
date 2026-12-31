require("dotenv").config();
const axios = require("axios");
const fs = require("fs");
const path = require("path");

const TOKEN = process.env.CHANNEL_ACCESS_TOKEN;
const headers = { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" };

const roleSelectMenu = {
  size: { width: 2500, height: 843 },
  selected: true,
  name: "role-select",
  chatBarText: "เลือกบทบาท",
  areas: [
    { bounds: { x: 0, y: 0, width: 1250, height: 843 },
      action: { type: "postback", data: "action=switchRole&role=merchant", displayText: "ฉันเป็นแม่ค้า" } },
    { bounds: { x: 1250, y: 0, width: 1250, height: 843 },
      action: { type: "postback", data: "action=switchRole&role=customer", displayText: "ฉันเป็นลูกค้า" } },
  ],
};

const merchantMenu = {
  size: { width: 2500, height: 1686 },
  selected: false,
  name: "merchant-menu",
  chatBarText: "เมนูแม่ค้า",
  areas: [
    { bounds: { x: 0, y: 0, width: 833, height: 843 },
      action: { type: "message", text: "ลงทะเบียนร้านค้า" } },
    { bounds: { x: 833, y: 0, width: 833, height: 843 },
      action: { type: "message", text: "เพิ่มเมนูประจำวัน" } },
    { bounds: { x: 1666, y: 0, width: 834, height: 843 },
      action: { type: "message", text: "เพิ่มเมนูพิเศษ" } },
    { bounds: { x: 0, y: 843, width: 833, height: 843 },
      action: { type: "message", text: "ดูออเดอร์วันนี้" } },
    { bounds: { x: 833, y: 843, width: 833, height: 843 },
      action: { type: "message", text: "สั่งอาหาร" } },
    { bounds: { x: 1666, y: 843, width: 834, height: 843 },
      action: { type: "postback", data: "action=switchRole&role=customer", displayText: "สลับเป็นลูกค้า" } },
  ],
};

const customerMenu = {
  size: { width: 2500, height: 1686 },
  selected: false,
  name: "customer-menu",
  chatBarText: "เมนูลูกค้า",
  areas: [
    { bounds: { x: 0, y: 0, width: 1250, height: 843 },
      action: { type: "message", text: "สั่งอาหาร" } },
    { bounds: { x: 1250, y: 0, width: 1250, height: 843 },
      action: { type: "message", text: "ตะกร้าของฉัน" } },
    { bounds: { x: 0, y: 843, width: 1250, height: 843 },
      action: { type: "message", text: "ประวัติคำสั่งซื้อ" } },
    { bounds: { x: 1250, y: 843, width: 1250, height: 843 },
      action: { type: "postback", data: "action=switchRole&role=merchant", displayText: "สลับเป็นแม่ค้า" } },
  ],
};

async function createRichMenu(menuDef, imagePath) {
  const res = await axios.post("https://api.line.me/v2/bot/richmenu", menuDef, { headers });
  const richMenuId = res.data.richMenuId;

  const imgBuffer = fs.readFileSync(imagePath);
  await axios.post(
    "https://api-data.line.me/v2/bot/richmenu/" + richMenuId + "/content",
    imgBuffer,
    { headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "image/png" } }
  );
  return richMenuId;
}

async function main() {
  const assetsDir = path.join(__dirname, "assets");

  console.log("กำลังสร้าง Rich Menu เลือกบทบาท...");
  const roleId = await createRichMenu(roleSelectMenu, path.join(assetsDir, "role-select.png"));
  await axios.post("https://api.line.me/v2/bot/user/all/richmenu/" + roleId, {}, { headers });
  console.log("ตั้งเป็นค่าเริ่มต้นสำเร็จ:", roleId);

  console.log("กำลังสร้าง Rich Menu แม่ค้า...");
  const merchantId = await createRichMenu(merchantMenu, path.join(assetsDir, "merchant-menu.png"));
  console.log("merchantMenuId:", merchantId);

  console.log("กำลังสร้าง Rich Menu ลูกค้า...");
  const customerId = await createRichMenu(customerMenu, path.join(assetsDir, "customer-menu.png"));
  console.log("customerMenuId:", customerId);

  console.log("คัดลอก 2 ID นี้ไปใส่ใน app.js");
  console.log("MERCHANT_RICH_MENU_ID =", merchantId);
  console.log("CUSTOMER_RICH_MENU_ID =", customerId);
}

main().catch(err => console.error(err.response && err.response.data ? err.response.data : err));