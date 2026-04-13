// Telegram notification module (lightweight, no bot polling needed)
const https = require('https');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
let CHAT_ID = null; // Will be set when admin sends /start to bot

// Store chat_id in memory and file
const fs = require('fs');
const path = require('path');
const chatIdFile = path.join(__dirname, '..', '.telegram_chat_id');

try {
  if (fs.existsSync(chatIdFile)) {
    CHAT_ID = fs.readFileSync(chatIdFile, 'utf8').trim();
  }
} catch (e) { /* ignore */ }

function setChatId(id) {
  CHAT_ID = id;
  try { fs.writeFileSync(chatIdFile, String(id)); } catch (e) { /* ignore */ }
}

function sendTelegram(text, replyMarkup) {
  if (!TOKEN || !CHAT_ID) return;
  const payload = JSON.stringify({
    chat_id: CHAT_ID,
    text,
    parse_mode: 'HTML',
    reply_markup: replyMarkup || undefined
  });

  const options = {
    hostname: 'api.telegram.org',
    path: `/bot${TOKEN}/sendMessage`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
  };

  const req = https.request(options, (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
      if (res.statusCode !== 200) console.error('Telegram error:', data);
    });
  });
  req.on('error', (e) => console.error('Telegram request error:', e.message));
  req.write(payload);
  req.end();
}

function notifyNewOrder(order, items) {
  let itemsText = items.map(i => {
    let line = `  • ${i.product_name}`;
    if (i.desired_weight) line += ` ~${i.desired_weight}`;
    else line += ` x${i.quantity}`;
    line += ` — ${i.subtotal} ₽`;
    return line;
  }).join('\n');

  const text = `🆕 <b>Новый заказ ${order.order_number}</b>\n\n` +
    `👤 ${order.customer_name}\n` +
    `📞 ${order.phone}\n` +
    `\n📦 <b>Товары:</b>\n${itemsText}\n\n` +
    `💰 Примерная сумма: <b>${order.total_approx} ₽</b>\n` +
    `🚚 ${order.delivery_type === 'pickup' ? 'Самовывоз' : 'Доставка: ' + (order.address || 'не указан')}\n` +
    (order.desired_date ? `📅 ${order.desired_date} ${order.desired_time || ''}\n` : '') +
    (order.comment ? `💬 ${order.comment}\n` : '');

  const phone = order.phone.replace(/[^0-9+]/g, '');
  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '✅ Принять', callback_data: `accept_${order.id}` },
        { text: '❌ Отклонить', callback_data: `reject_${order.id}` }
      ],
      [
        { text: '📞 Позвонить', url: `tel:${phone}` }
      ]
    ]
  };

  sendTelegram(text, replyMarkup);
}

function notifyQuickOrder(name, phone, productName) {
  const cleanPhone = phone.replace(/[^0-9+]/g, '');
  const text = `⚡ <b>Быстрый заказ</b>\n\n` +
    `👤 ${name}\n📞 ${phone}\n` +
    (productName ? `📦 ${productName}\n` : '') +
    `\nКлиент ждёт звонка!`;

  const replyMarkup = {
    inline_keyboard: [[
      { text: '📞 Позвонить', url: `tel:${cleanPhone}` }
    ]]
  };

  sendTelegram(text, replyMarkup);
}

module.exports = { sendTelegram, notifyNewOrder, notifyQuickOrder, setChatId, getChatId: () => CHAT_ID };
