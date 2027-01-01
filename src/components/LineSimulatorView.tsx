import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Check,
  ExternalLink,
  ImagePlus,
  Minus,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  UserRound,
  Utensils,
  RefreshCw,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import type {
  LineQuickReplyItem,
  LineSimMessage,
  LineStatus,
  MerchantNotification,
  Order,
  UserState,
} from '../types';
import { api } from '../lib/api';
import { formatBaht, formatPromptPay, formatThaiDateTime, formatThaiTime, menuTypeLabel } from '../lib/format';
import { FoodImage } from './FoodImage';

interface LineSimulatorViewProps {
  userState: UserState;
  notifications: MerchantNotification[];
  lineStatus: LineStatus;
  onSyncBackend: () => Promise<void>;
  onSelectOrderQr: (orderId: string) => void;
  onMarkNotificationsRead: () => Promise<void>;
  onOpenStorefront: () => void;
  onOpenCart: () => void;
  onOpenOrders: () => void;
  onOpenMerchant: (subTab?: 'orders' | 'menu' | 'shop') => void;
}

type ActiveRichMenu = 'role-select' | 'customer-menu' | 'merchant-menu';

const INITIAL_MESSAGES: LineSimMessage[] = [
  {
    id: 'welcome-1',
    sender: 'bot',
    timestamp: Date.now(),
    kind: 'text',
    text: 'ยินดีต้อนรับสู่ Bunberry Delivery\nเลือกบทบาทจาก Rich Menu ด้านล่างได้เลยครับ\n\n• ฉันเป็นลูกค้า: กดเมนูด้านล่างเพื่อเปิดหน้าเว็บสั่งอาหาร ดูตะกร้า หรือประวัติออเดอร์ได้ทันที\n• ฉันเป็นแม่ค้า: กดแล้วจะเปิดหน้า "ร้านค้าของฉัน" บนเว็บทันที โดยผูกสิทธิ์ร้านค้ากับบัญชี LINE ให้อัตโนมัติ ไม่ต้องจัดการผ่านแชท',
  },
];

export function LineSimulatorView({
  userState,
  notifications,
  lineStatus,
  onSyncBackend,
  onSelectOrderQr,
  onMarkNotificationsRead,
  onOpenStorefront,
  onOpenCart,
  onOpenOrders,
  onOpenMerchant,
}: LineSimulatorViewProps) {
  const [messages, setMessages] = useState<LineSimMessage[]>(INITIAL_MESSAGES);
  const [richMenu, setRichMenu] = useState<ActiveRichMenu>('role-select');
  const [menuOpen, setMenuOpen] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showWebhookDocs, setShowWebhookDocs] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedRichMenu, setCopiedRichMenu] = useState(false);
  const [richMenuSpecsJson, setRichMenuSpecsJson] = useState<string>('');
  const [localState, setLocalState] = useState<UserState>(userState);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalState(userState);
  }, [userState]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (showWebhookDocs && !richMenuSpecsJson) {
      api
        .getRichMenuSpecs()
        .then((res) => setRichMenuSpecsJson(JSON.stringify(res.specs, null, 2)))
        .catch(() => {});
    }
  }, [showWebhookDocs, richMenuSpecsJson]);

  async function dispatchEvent(params: {
    eventType: 'text' | 'postback' | 'image';
    text?: string;
    postbackData?: string;
    imageUrl?: string;
    userBubbleText?: string;
    userBubbleImage?: string;
  }) {
    if (sending) return;
    setSending(true);

    if (params.userBubbleText || params.userBubbleImage) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${nanoid(6)}`,
          sender: 'user',
          timestamp: Date.now(),
          kind: params.userBubbleImage ? 'image' : 'text',
          text: params.userBubbleText,
          imageUrl: params.userBubbleImage,
        },
      ]);
    }

    try {
      const res = await api.simulateLine({
        eventType: params.eventType,
        text: params.text,
        postbackData: params.postbackData,
        imageUrl: params.imageUrl,
      });
      setLocalState(res.userState);
      if (res.messages.length > 0) {
        setMessages((prev) => [...prev, ...res.messages]);
      }
      if (params.postbackData?.includes('action=switchRole')) {
        setRichMenu(params.postbackData.includes('role=merchant') ? 'merchant-menu' : 'customer-menu');
      }
      if (res.didMutate) {
        await onSyncBackend();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${nanoid(6)}`,
          sender: 'bot',
          timestamp: Date.now(),
          kind: 'text',
          text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อบอท',
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    setInput('');
    if (
      trimmed === 'สั่งอาหาร' ||
      trimmed === 'เลือกร้านค้า' ||
      trimmed === 'เลือกเมนู' ||
      trimmed === 'สั่งเมนูเพิ่ม' ||
      trimmed === 'เลือกเมนูเพิ่ม'
    ) {
      onOpenStorefront();
      return;
    }
    if (trimmed === 'ตะกร้าของฉัน') {
      onOpenCart();
      return;
    }
    if (trimmed === 'ประวัติคำสั่งซื้อ') {
      onOpenOrders();
      return;
    }
    if (
      trimmed === 'ฉันเป็นแม่ค้า' ||
      trimmed === 'สลับเป็นแม่ค้า' ||
      trimmed === 'ร้านค้าของฉัน'
    ) {
      setRichMenu('merchant-menu');
      onOpenMerchant('orders');
      return;
    }
    if (trimmed === 'ลงทะเบียนร้านค้า' || trimmed === 'ลงทะเบียนร้าน') {
      setRichMenu('merchant-menu');
      onOpenMerchant('shop');
      return;
    }
    if (trimmed === 'เพิ่มเมนูประจำวัน' || trimmed === 'เพิ่มเมนูพิเศษ') {
      setRichMenu('merchant-menu');
      onOpenMerchant('menu');
      return;
    }
    if (trimmed === 'ดูออเดอร์วันนี้') {
      setRichMenu('merchant-menu');
      onOpenMerchant('orders');
      return;
    }
    void dispatchEvent({ eventType: 'text', text: trimmed, userBubbleText: trimmed });
  }

  function handleQuickReply(item: LineQuickReplyItem) {
    if (
      item.text === 'สั่งอาหาร' ||
      item.text === 'เลือกร้านค้า' ||
      item.text === 'สั่งเมนูเพิ่ม' ||
      item.text === 'เลือกเมนูเพิ่ม'
    ) {
      onOpenStorefront();
      return;
    }
    if (item.text === 'ลงทะเบียนร้านค้า' || item.text === 'ลงทะเบียนร้าน') {
      onOpenMerchant('shop');
      return;
    }
    if (item.text === 'เพิ่มเมนูประจำวัน' || item.text === 'เพิ่มเมนูพิเศษ') {
      onOpenMerchant('menu');
      return;
    }
    if (item.text === 'ดูออเดอร์วันนี้') {
      onOpenMerchant('orders');
      return;
    }
    if (item.actionType === 'postback' && item.data) {
      if (item.data.includes('action=switchRole') && item.data.includes('role=merchant')) {
        onOpenMerchant('orders');
        return;
      }
      void dispatchEvent({
        eventType: 'postback',
        postbackData: item.data,
        userBubbleText: item.label,
      });
    } else if (item.text) {
      void dispatchEvent({
        eventType: 'text',
        text: item.text,
        userBubbleText: item.label,
      });
    }
  }

  function handleRichMenuMessage(text: string) {
    void dispatchEvent({ eventType: 'text', text, userBubbleText: text });
  }

  function handleRichMenuSwitch(role: 'merchant' | 'customer', label: string) {
    if (role === 'merchant') {
      setRichMenu('merchant-menu');
      onOpenMerchant('orders');
      return;
    }
    void dispatchEvent({
      eventType: 'postback',
      postbackData: `action=switchRole&role=${role}`,
      userBubbleText: label,
    });
  }

  function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const { url } = await api.uploadImage(dataUrl);
        await dispatchEvent({
          eventType: 'image',
          imageUrl: url,
          userBubbleImage: url,
        });
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${nanoid(6)}`,
            sender: 'bot',
            timestamp: Date.now(),
            kind: 'text',
            text: err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ',
          },
        ]);
      }
    };
    reader.readAsDataURL(file);
  }

  function resetChat() {
    setMessages(INITIAL_MESSAGES);
    setRichMenu('role-select');
  }

  const webhookFullUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${lineStatus.webhookPath}` : '/webhook';

  const copyText = async (value: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Interactive LINE Chat Frame */}
      <div className="lg:col-span-6 flex justify-center">
        <div className="w-full max-w-[420px] bg-white border border-[#e4e6e1] rounded-2xl overflow-hidden shadow-sm flex flex-col h-[700px]">
          {/* LINE Chat Top Header */}
          <div className="bg-[#232b35] text-white px-4 py-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#068448] flex items-center justify-center text-xs font-bold shrink-0">
                BB
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">Bunberry Delivery OA</p>
                <p className="text-[11px] text-white/70 truncate">
                  {localState.role === 'merchant' ? 'โหมดแม่ค้า' : 'โหมดลูกค้า'}
                  {localState.step ? ` · ขั้นตอน ${localState.step}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetChat}
              className="p-2 text-white/75 hover:text-white transition-colors cursor-pointer shrink-0"
              title="เริ่มแชทใหม่"
              aria-label="เริ่มแชทใหม่"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Chat Message Stream */}
          <div className="flex-1 overflow-y-auto line-chat-bg px-3 py-4 space-y-3">
            {messages.map((msg) => (
              <div key={msg.id} className="space-y-2">
                {msg.sender === 'user' ? (
                  <div className="flex justify-end items-end gap-1.5">
                    <span className="text-[10px] text-white/85 tabular-nums pb-0.5">
                      {formatThaiTime(msg.timestamp)}
                    </span>
                    {msg.kind === 'image' && msg.imageUrl ? (
                      <div className="rounded-xl overflow-hidden max-w-[200px] border border-white/40 bg-white">
                        <FoodImage src={msg.imageUrl} alt="รูปเมนูที่ส่ง" className="w-48 h-36 object-cover" />
                      </div>
                    ) : (
                      <div className="bg-[#95e26b] text-[#171918] rounded-2xl rounded-tr-sm px-3.5 py-2 text-sm max-w-[78%] whitespace-pre-wrap leading-relaxed shadow-xs">
                        {msg.text}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start gap-2">
                    <div className="w-7 h-7 rounded-full bg-[#068448] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      BB
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Text Bubble */}
                      {msg.kind === 'text' && msg.text && (
                        <div className="flex items-end gap-1.5">
                          <div className="bg-white text-[#171918] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm max-w-[88%] whitespace-pre-wrap leading-relaxed shadow-xs">
                            {msg.text}
                          </div>
                          <span className="text-[10px] text-white/85 tabular-nums pb-0.5 shrink-0">
                            {formatThaiTime(msg.timestamp)}
                          </span>
                        </div>
                      )}

                      {/* Flex: Open Web Ordering Page Card */}
                      {msg.kind === 'open_web' && msg.webLink && (
                        <div className="bg-white rounded-xl overflow-hidden shadow-xs max-w-[260px] p-3.5 space-y-2.5">
                          <div>
                            <p className="text-sm font-semibold text-[#171918]">{msg.webLink.title}</p>
                            <p className="text-xs text-[#5c635f] mt-1 leading-relaxed">
                              {msg.webLink.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (msg.webLink!.target === 'cart') onOpenCart();
                              else if (msg.webLink!.target === 'orders') onOpenOrders();
                              else if (msg.webLink!.target === 'merchant') onOpenMerchant('orders');
                              else onOpenStorefront();
                            }}
                            className="w-full py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors cursor-pointer"
                          >
                            <span>{msg.webLink.buttonText}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Flex: Shop List Carousel */}
                      {msg.kind === 'shop_carousel' && msg.shops && (
                        <div className="space-y-1.5">
                          {msg.text && (
                            <div className="inline-block bg-white text-[#171918] rounded-2xl rounded-tl-sm px-3 py-1.5 text-xs shadow-xs">
                              {msg.text}
                            </div>
                          )}
                          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                            {msg.shops.map((shop) => (
                              <div
                                key={shop.shopId}
                                className="w-[210px] shrink-0 bg-white rounded-xl overflow-hidden shadow-xs flex flex-col"
                              >
                                <FoodImage
                                  src={shop.coverUrl}
                                  alt={shop.name}
                                  className="w-full h-24 object-cover bg-[#f1f2ee]"
                                />
                                <div className="p-3 flex-1 flex flex-col">
                                  <p className="text-sm font-semibold text-[#171918] truncate">{shop.name}</p>
                                  <p className="text-[11px] text-[#5c635f] mt-0.5 line-clamp-2">
                                    {shop.description || `${shop.menuCount} เมนูพร้อมสั่ง`}
                                  </p>
                                  <p className="text-[10px] font-mono text-[#5c635f] mt-1.5">
                                    PromptPay {formatPromptPay(shop.promptpayId)}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void dispatchEvent({
                                        eventType: 'postback',
                                        postbackData: `action=selectShop&shopId=${shop.shopId}`,
                                        userBubbleText: `เลือกร้าน ${shop.name}`,
                                      })
                                    }
                                    className="mt-3 w-full py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors cursor-pointer"
                                  >
                                    เลือกร้านนี้
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Flex: Menu List Carousel */}
                      {msg.kind === 'menu_carousel' && msg.menuItems && (
                        <div className="space-y-1.5">
                          {msg.text && (
                            <div className="inline-block bg-white text-[#171918] rounded-2xl rounded-tl-sm px-3 py-1.5 text-xs shadow-xs">
                              {msg.text}
                            </div>
                          )}
                          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                            {msg.menuItems.map((item) => (
                              <div
                                key={item.itemId}
                                className="w-[196px] shrink-0 bg-white rounded-xl overflow-hidden shadow-xs flex flex-col"
                              >
                                <FoodImage
                                  src={item.photoUrl}
                                  alt={item.name}
                                  className="w-full h-28 object-cover bg-[#f1f2ee]"
                                />
                                <div className="p-3 flex-1 flex flex-col">
                                  <p className="text-[10px] text-[#068448] font-medium">
                                    {menuTypeLabel(item.type)}
                                  </p>
                                  <p className="text-sm font-semibold text-[#171918] mt-0.5 line-clamp-1">
                                    {item.name}
                                  </p>
                                  <p className="text-xs font-mono text-[#5c635f] mt-0.5 tabular-nums">
                                    {item.price} บาท
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void dispatchEvent({
                                        eventType: 'postback',
                                        postbackData: `action=selectItem&itemId=${item.itemId}`,
                                        userBubbleText: `ใส่ตะกร้า ${item.name}`,
                                      })
                                    }
                                    className="mt-2.5 w-full py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] transition-colors cursor-pointer"
                                  >
                                    ใส่ตะกร้า
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Flex: Cart Card */}
                      {msg.kind === 'cart_card' && msg.cart && (
                        <div className="bg-white rounded-xl overflow-hidden shadow-xs max-w-[270px]">
                          <div className="p-3.5 space-y-2.5">
                            <p className="text-sm font-semibold text-[#171918]">
                              ตะกร้า - {msg.cart.shopName}
                            </p>
                            <div className="border-t border-b border-[#e4e6e1] py-2 divide-y divide-[#f1f2ee]">
                              {msg.cart.items.map((i) => (
                                <div key={i.itemId} className="py-2 first:pt-0 last:pb-0 space-y-1.5">
                                  <div className="text-xs text-[#171918] flex justify-between gap-2">
                                    <span className="font-medium truncate">{i.name}</span>
                                    <span className="font-mono tabular-nums shrink-0">
                                      {i.price * i.qty} บ.
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void dispatchEvent({
                                          eventType: 'postback',
                                          postbackData: `action=decCartItem&itemId=${i.itemId}`,
                                          userBubbleText: `ลด ${i.name}`,
                                        })
                                      }
                                      className="w-7 h-6 flex items-center justify-center rounded border border-[#e4e6e1] bg-[#f8f8f6] text-[#171918] hover:bg-[#e4e6e1] cursor-pointer"
                                      aria-label={`ลด ${i.name}`}
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="w-9 text-center text-xs font-mono font-semibold tabular-nums">
                                      {i.qty} ที่
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void dispatchEvent({
                                          eventType: 'postback',
                                          postbackData: `action=incCartItem&itemId=${i.itemId}`,
                                          userBubbleText: `เพิ่ม ${i.name}`,
                                        })
                                      }
                                      className="w-7 h-6 flex items-center justify-center rounded border border-[#068448]/30 bg-[#eaf5ef] text-[#068448] hover:bg-[#d6ede0] cursor-pointer"
                                      aria-label={`เพิ่ม ${i.name}`}
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void dispatchEvent({
                                          eventType: 'postback',
                                          postbackData: `action=removeCartItem&itemId=${i.itemId}`,
                                          userBubbleText: `ลบ ${i.name}`,
                                        })
                                      }
                                      className="ml-auto px-2 h-6 flex items-center gap-1 rounded text-[11px] text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>ลบ</span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <p className="text-sm font-semibold text-[#171918] flex justify-between">
                              <span>รวมทั้งหมด</span>
                              <span className="font-mono tabular-nums text-[#068448]">
                                {msg.cart.total} บาท
                              </span>
                            </p>
                          </div>
                          <div className="px-3.5 pb-3.5 space-y-1.5">
                            <button
                              type="button"
                              onClick={() => handleRichMenuMessage('ชำระเงิน')}
                              className="w-full py-2 text-xs font-medium text-white bg-[#068448] rounded-md hover:bg-[#056b3a] cursor-pointer"
                            >
                              ยืนยันชำระเงิน
                            </button>
                            <button
                              type="button"
                              onClick={onOpenStorefront}
                              className="w-full py-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#171918] bg-[#f1f2ee] rounded-md hover:bg-[#e4e6e1] cursor-pointer"
                            >
                              <span>เลือกเมนูเพิ่มบนเว็บ</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void dispatchEvent({
                                  eventType: 'postback',
                                  postbackData: 'action=clearCart',
                                  userBubbleText: 'ล้างตะกร้า',
                                })
                              }
                              className="w-full py-1 text-[11px] text-[#5c635f] hover:text-red-600 cursor-pointer"
                            >
                              ล้างตะกร้า
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Flex: Order Summary with Real PromptPay QR */}
                      {msg.kind === 'order_summary' && msg.orderSummary && (
                        <div className="bg-white rounded-xl overflow-hidden shadow-xs max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => onSelectOrderQr(msg.orderSummary!.orderId)}
                            className="w-full bg-[#f8f8f6] p-3 flex flex-col items-center cursor-pointer hover:bg-[#f1f2ee] transition-colors"
                          >
                            <img
                              src={msg.orderSummary.qrDataUrl || msg.orderSummary.qrUrl}
                              alt={`PromptPay QR ${msg.orderSummary.orderId}`}
                              className="w-40 h-40 object-contain bg-white p-1.5 rounded border border-[#e4e6e1]"
                            />
                            <span className="text-[10px] text-[#068448] mt-1.5">กดเพื่อขยาย QR Code</span>
                          </button>
                          <div className="p-3.5 space-y-2">
                            <div>
                              <p className="text-sm font-semibold text-[#171918]">
                                สรุปออเดอร์ #{msg.orderSummary.orderId}
                              </p>
                              <p className="text-[11px] text-[#5c635f]">
                                ร้าน: {msg.orderSummary.shopName}
                              </p>
                            </div>
                            <div className="border-t border-b border-[#e4e6e1] py-2 space-y-1">
                              {msg.orderSummary.items.map((i) => (
                                <p key={i.itemId} className="text-xs text-[#171918] flex justify-between gap-2">
                                  <span className="truncate">
                                    {i.name} x{i.qty}
                                  </span>
                                  <span className="font-mono tabular-nums shrink-0">{i.price * i.qty} บ.</span>
                                </p>
                              ))}
                            </div>
                            <p className="text-sm font-semibold text-[#171918] flex justify-between">
                              <span>รวมทั้งหมด</span>
                              <span className="font-mono tabular-nums">{msg.orderSummary.total} บาท</span>
                            </p>
                            <p className="text-[11px] text-[#5c635f] leading-snug">
                              สแกน QR ด้านบนเพื่อชำระผ่านแอปธนาคาร (PromptPay{' '}
                              {formatPromptPay(msg.orderSummary.promptpayId)})
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Flex: Order History Carousel */}
                      {msg.kind === 'order_history' && msg.orderHistory && (
                        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                          {msg.orderHistory.map((o: Order) => (
                            <div
                              key={o.orderId}
                              className="w-[210px] shrink-0 bg-white rounded-xl p-3 shadow-xs space-y-1.5"
                            >
                              <p className="text-xs font-semibold text-[#171918]">
                                ออเดอร์ #{o.orderId}
                              </p>
                              <p className="text-[10px] text-[#5c635f]">
                                {formatThaiDateTime(o.createdAt)}
                              </p>
                              <div className="border-t border-[#e4e6e1] pt-1.5 space-y-0.5">
                                {o.items.map((i) => (
                                  <p key={`${o.orderId}-${i.itemId}`} className="text-[11px] text-[#171918] truncate">
                                    {i.name} x{i.qty}
                                  </p>
                                ))}
                              </div>
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-xs font-mono font-semibold text-[#171918] tabular-nums">
                                  {o.total} บาท
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onSelectOrderQr(o.orderId)}
                                  className="text-[11px] text-[#068448] hover:underline cursor-pointer"
                                >
                                  ดู QR
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick Reply Strip */}
                      {msg.quickReply && msg.quickReply.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {msg.quickReply.map((qr) => (
                            <button
                              key={qr.label}
                              type="button"
                              onClick={() => handleQuickReply(qr)}
                              className="px-3 py-1 text-xs font-medium bg-white/95 text-[#068448] border border-[#068448]/30 rounded-full hover:bg-[#eaf5ef] transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                            >
                              {qr.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-white/90 pl-9">
                <span>กำลังตอบกลับ...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Text Input Bar */}
          <form onSubmit={handleSendText} className="bg-white border-t border-[#e4e6e1] px-2.5 py-2 flex items-center gap-1.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleUploadPhoto}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#5c635f] hover:text-[#171918] hover:bg-[#f1f2ee] transition-colors cursor-pointer shrink-0"
              title="แนบรูปเมนู"
              aria-label="แนบรูปเมนู"
            >
              <ImagePlus className="w-4.5 h-4.5" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="พิมพ์ข้อความ..."
              className="flex-1 bg-[#f1f2ee] rounded-md px-3 py-1.5 text-sm text-[#171918] placeholder:text-[#7c837f] focus:outline-none focus:ring-1 focus:ring-[#068448]"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="w-8 h-8 flex items-center justify-center rounded-md bg-[#068448] text-white hover:bg-[#056b3a] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              aria-label="ส่งข้อความ"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {/* Exact Rich Menu Drawer (from richMenu.js) */}
          <div className="bg-[#f8f8f6] border-t border-[#e4e6e1] shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium text-[#5c635f] hover:text-[#171918] cursor-pointer"
            >
              <span>
                Rich Menu:{' '}
                {richMenu === 'role-select'
                  ? 'เลือกบทบาท'
                  : richMenu === 'merchant-menu'
                  ? 'เมนูแม่ค้า'
                  : 'เมนูลูกค้า'}
              </span>
              {menuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>

            {menuOpen && (
              <div className="border-t border-[#e4e6e1]">
                {richMenu === 'role-select' && (
                  <div className="grid grid-cols-2 divide-x divide-[#e4e6e1] h-[112px]">
                    <button
                      type="button"
                      onClick={() => handleRichMenuSwitch('merchant', 'ฉันเป็นแม่ค้า')}
                      className="relative flex flex-col items-center justify-center gap-1.5 bg-white hover:bg-[#eaf5ef] transition-colors cursor-pointer p-2"
                      title="เปิดหน้าร้านค้าของฉัน"
                    >
                      <ExternalLink className="w-3 h-3 text-[#5c635f] absolute top-2.5 right-3" />
                      <Store className="w-6 h-6 text-[#068448]" strokeWidth={1.75} />
                      <span className="text-xs font-semibold text-[#171918]">ฉันเป็นแม่ค้า</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRichMenuSwitch('customer', 'ฉันเป็นลูกค้า')}
                      className="flex flex-col items-center justify-center gap-1.5 bg-white hover:bg-[#eaf5ef] transition-colors cursor-pointer p-2"
                    >
                      <UserRound className="w-6 h-6 text-[#068448]" strokeWidth={1.75} />
                      <span className="text-xs font-semibold text-[#171918]">ฉันเป็นลูกค้า</span>
                    </button>
                  </div>
                )}

                {richMenu === 'customer-menu' && (
                  <div className="grid grid-cols-2 divide-x divide-y divide-[#e4e6e1] bg-white">
                    <button
                      type="button"
                      onClick={onOpenStorefront}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer"
                      title="เปิดหน้าเว็บสั่งอาหาร"
                    >
                      <ExternalLink className="w-3 h-3 text-[#5c635f] absolute top-2 right-2.5" />
                      <Utensils className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-xs font-medium text-[#171918]">สั่งอาหาร</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCart}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer"
                      title="เปิดตะกร้าสินค้าบนหน้าเว็บ"
                    >
                      <ExternalLink className="w-3 h-3 text-[#5c635f] absolute top-2 right-2.5" />
                      <ShoppingCart className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-xs font-medium text-[#171918]">ตะกร้าของฉัน</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenOrders}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer"
                      title="เปิดหน้าประวัติคำสั่งซื้อ"
                    >
                      <ExternalLink className="w-3 h-3 text-[#5c635f] absolute top-2 right-2.5" />
                      <ClipboardList className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-xs font-medium text-[#171918]">ประวัติคำสั่งซื้อ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRichMenuSwitch('merchant', 'สลับเป็นแม่ค้า')}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer"
                      title="เปิดหน้าร้านค้าของฉัน"
                    >
                      <ExternalLink className="w-3 h-3 text-[#5c635f] absolute top-2 right-2.5" />
                      <RefreshCw className="w-4.5 h-4.5 text-[#5c635f]" />
                      <span className="text-xs font-medium text-[#171918]">สลับเป็นแม่ค้า</span>
                    </button>
                  </div>
                )}

                {richMenu === 'merchant-menu' && (
                  <div className="grid grid-cols-3 divide-x divide-y divide-[#e4e6e1] bg-white">
                    <button
                      type="button"
                      onClick={() => onOpenMerchant('shop')}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer px-1"
                      title="เปิดหน้าข้อมูลร้านค้า"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-[#5c635f] absolute top-1.5 right-2" />
                      <Store className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">ลงทะเบียนร้าน</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMerchant('menu')}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer px-1"
                      title="เปิดหน้าจัดการเมนู"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-[#5c635f] absolute top-1.5 right-2" />
                      <Utensils className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">เพิ่มเมนูประจำวัน</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMerchant('menu')}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer px-1"
                      title="เปิดหน้าจัดการเมนูพิเศษ"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-[#5c635f] absolute top-1.5 right-2" />
                      <Sparkles className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">เพิ่มเมนูพิเศษ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMerchant('orders')}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer px-1"
                      title="เปิดหน้าออเดอร์วันนี้"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-[#5c635f] absolute top-1.5 right-2" />
                      <ClipboardList className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">ดูออเดอร์วันนี้</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenStorefront}
                      className="relative h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#eaf5ef] transition-colors cursor-pointer px-1"
                      title="เปิดหน้าเว็บสั่งอาหาร"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-[#5c635f] absolute top-1.5 right-2" />
                      <ShoppingBag className="w-4.5 h-4.5 text-[#068448]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">สั่งอาหาร</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRichMenuSwitch('customer', 'สลับเป็นลูกค้า')}
                      className="h-[68px] flex flex-col items-center justify-center gap-1 hover:bg-[#f1f2ee] transition-colors cursor-pointer px-1"
                    >
                      <RefreshCw className="w-4.5 h-4.5 text-[#5c635f]" />
                      <span className="text-[11px] font-medium text-[#171918] text-center">สลับเป็นลูกค้า</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Explanation, Merchant Push Inbox & Live LINE Webhook Setup */}
      <div className="lg:col-span-6 space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold text-[#171918]">
            ห้องแชทจำลอง LINE Bot &amp; Rich Menu
          </h2>
          <p className="text-sm text-[#5c635f] leading-relaxed">
            ทั้งปุ่มฝั่งลูกค้าและฝั่งแม่ค้าบน Rich Menu ตั้งค่าเป็นแบบ <span className="font-mono text-[#171918]">uri</span> เพื่อเปิดหน้าเว็บที่เกี่ยวข้องทันทีโดยไม่ส่ง Flex Message จัดการร้านผ่านแชท และเชื่อมโยงข้อมูลร้านค้า เมนู และออเดอร์ด้วยบัญชี LINE ของแต่ละคนโดยอัตโนมัติ
          </p>
        </div>

        {/* Rich Menu Quick Switcher */}
        <div className="bg-white border border-[#e4e6e1] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#171918]">สลับดู Rich Menu ทั้ง 3 แบบ</h3>
            <span className="text-xs font-mono text-[#5c635f]">
              {localState.step ? `Step: ${localState.step}` : `Role: ${localState.role}`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'role-select', label: 'เลือกบทบาท (2 ปุ่ม)' },
                { id: 'customer-menu', label: 'เมนูลูกค้า (4 ปุ่ม)' },
                { id: 'merchant-menu', label: 'เมนูแม่ค้า (6 ปุ่ม)' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRichMenu(item.id);
                  setMenuOpen(true);
                }}
                className={`py-2 px-2.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap truncate ${
                  richMenu === item.id
                    ? 'bg-[#eaf5ef] border-[#068448] text-[#068448]'
                    : 'bg-white border-[#e4e6e1] text-[#5c635f] hover:text-[#171918]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Merchant Push Notification Inbox */}
        <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#e4e6e1] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#068448]" />
              <h3 className="text-sm font-semibold text-[#171918]">
                กล่องแจ้งเตือนเจ้าของร้าน (pushMessage)
              </h3>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkNotificationsRead()}
                className="text-xs text-[#068448] hover:underline cursor-pointer"
              >
                อ่านแล้วทั้งหมด ({unreadCount})
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-[#e4e6e1]">
            {notifications.length === 0 ? (
              <p className="px-5 py-6 text-sm text-[#5c635f] text-center">
                ยังไม่มีแจ้งเตือนออเดอร์ใหม่
              </p>
            ) : (
              notifications.slice(0, 6).map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-3.5 text-sm space-y-1 ${!n.read ? 'bg-[#eaf5ef]/55' : 'bg-white'}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5c635f]">
                    <span className="font-mono font-medium text-[#171918]">#{n.orderId}</span>
                    <span>{formatThaiDateTime(n.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#171918] whitespace-pre-wrap leading-relaxed">
                    {n.message}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-mono font-semibold text-[#068448] tabular-nums">
                      {formatBaht(n.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectOrderQr(n.orderId)}
                      className="text-xs text-[#068448] hover:underline cursor-pointer"
                    >
                      เปิด PromptPay QR
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Collapsible Real LINE OA Setup Guide */}
        <div className="bg-white border border-[#e4e6e1] rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowWebhookDocs((v) => !v)}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#f8f8f6] transition-colors cursor-pointer"
          >
            <div>
              <h3 className="text-sm font-semibold text-[#171918]">
                การเชื่อมต่อ LINE Official Account จริง
              </h3>
              <p className="text-xs text-[#5c635f] mt-0.5">
                {lineStatus.configured
                  ? 'ตั้งค่า CHANNEL_ACCESS_TOKEN และ CHANNEL_SECRET แล้ว'
                  : 'Webhook พร้อมใช้งานเมื่อกรอกค่า .env ในเซิร์ฟเวอร์'}
              </p>
            </div>
            {showWebhookDocs ? (
              <ChevronUp className="w-4 h-4 text-[#5c635f] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#5c635f] shrink-0" />
            )}
          </button>

          {showWebhookDocs && (
            <div className="px-5 pb-5 pt-2 border-t border-[#e4e6e1] space-y-4 text-xs text-[#5c635f]">
              <div className="space-y-1.5">
                <p className="font-medium text-[#171918]">Webhook URL (POST)</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-[#f1f2ee] px-3 py-2 rounded font-mono text-[#171918] truncate">
                    {webhookFullUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(webhookFullUrl, setCopiedWebhook)}
                    className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-[#e4e6e1] rounded text-[#171918] hover:bg-[#f1f2ee] cursor-pointer shrink-0"
                  >
                    {copiedWebhook ? <Check className="w-3.5 h-3.5 text-[#068448]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedWebhook ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <p className="font-medium text-[#171918]">ตัวแปร Environment ที่ต้องตั้งค่า (.env)</p>
                <pre className="bg-[#f1f2ee] text-[#171918] p-3 rounded font-mono overflow-x-auto leading-relaxed">
{`CHANNEL_ACCESS_TOKEN=your_token
CHANNEL_SECRET=your_secret
BASE_URL=https://your-domain.com`}
                </pre>
              </div>

              <div className="bg-[#eaf5ef] text-[#171918] rounded-md p-3 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-[#068448]">
                  เปิดหน้าเว็บตรงจาก LINE Rich Menu (ทั้งลูกค้าและแม่ค้า)
                </p>
                <p>
                  ตั้งค่าปุ่ม <strong>สั่งอาหาร</strong> เป็น <code className="font-mono bg-white/80 px-1 rounded">uri</code> ชี้ไปที่{' '}
                  <code className="font-mono bg-white/80 px-1 rounded break-all">
                    {`${typeof window !== 'undefined' ? window.location.origin : ''}/?tab=storefront`}
                  </code>{' '}
                  และตั้งค่าปุ่ม <strong>ฉันเป็นแม่ค้า / จัดการร้านค้า</strong> เป็น{' '}
                  <code className="font-mono bg-white/80 px-1 rounded break-all">
                    {`${typeof window !== 'undefined' ? window.location.origin : ''}/?tab=merchant`}
                  </code>{' '}
                  เพื่อเปิดหน้า "ร้านค้าของฉัน" โดยตรงทันที
                </p>
              </div>

              {richMenuSpecsJson && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-[#171918]">โครงสร้าง Rich Menu JSON (ตั้งค่าแบบ uri แล้ว)</p>
                    <button
                      type="button"
                      onClick={() => void copyText(richMenuSpecsJson, setCopiedRichMenu)}
                      className="inline-flex items-center gap-1 text-[#068448] hover:underline cursor-pointer"
                    >
                      {copiedRichMenu ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRichMenu ? 'คัดลอกแล้ว' : 'คัดลอก JSON'}</span>
                    </button>
                  </div>
                  <pre className="bg-[#f1f2ee] text-[#171918] p-3 rounded font-mono max-h-40 overflow-auto text-[11px] leading-relaxed">
                    {richMenuSpecsJson}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
