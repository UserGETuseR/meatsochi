require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Telegraf } = require('telegraf');
const { dbReady, all, get, run } = require('../db');
const { setChatId } = require('./notify');

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);

bot.start((ctx) => {
  setChatId(ctx.chat.id);
  ctx.reply('🥩 Бот «Альпийский Луг» активирован!\n\nТеперь вы будете получать уведомления о новых заказах.\n\nКоманды:\n/orders — последние заказы\n/stats — статистика');
});

bot.command('orders', (ctx) => {
  const orders = all('SELECT * FROM orders ORDER BY created_at DESC LIMIT 10');
  if (!orders.length) return ctx.reply('Заказов пока нет');

  let text = '📋 <b>Последние заказы:</b>\n\n';
  orders.forEach(o => {
    const emoji = { new:'🆕', confirmed:'✅', preparing:'🔧', delivering:'🚚', done:'✅', cancelled:'❌' };
    text += `${emoji[o.status]||'❓'} <b>${o.order_number}</b> — ${o.customer_name}\n`;
    text += `   💰 ${o.total_approx} ₽ | 📞 ${o.phone}\n`;
    text += `   📅 ${o.created_at}\n\n`;
  });
  ctx.replyWithHTML(text);
});

bot.command('stats', (ctx) => {
  const totalOrders = get('SELECT COUNT(*) as c FROM orders')?.c || 0;
  const todayOrders = get("SELECT COUNT(*) as c FROM orders WHERE date(created_at) = date('now')")?.c || 0;
  const totalRevenue = get('SELECT COALESCE(SUM(total_approx),0) as s FROM orders')?.s || 0;
  const newOrders = get("SELECT COUNT(*) as c FROM orders WHERE status = 'new'")?.c || 0;

  ctx.replyWithHTML(
    `📊 <b>Статистика</b>\n\n` +
    `📦 Всего заказов: ${totalOrders}\n` +
    `🆕 Новых: ${newOrders}\n` +
    `📅 Сегодня: ${todayOrders}\n` +
    `💰 Общая сумма: ${totalRevenue} ₽`
  );
});

bot.on('callback_query', (ctx) => {
  const data = ctx.callbackQuery.data;
  if (data.startsWith('accept_')) {
    const id = data.replace('accept_', '');
    run("UPDATE orders SET status = 'confirmed' WHERE id = ?", [id]);
    ctx.answerCbQuery('✅ Заказ принят');
    ctx.editMessageReplyMarkup({ inline_keyboard: [[{ text: '✅ Принят', callback_data: 'noop' }]] });
  } else if (data.startsWith('reject_')) {
    const id = data.replace('reject_', '');
    run("UPDATE orders SET status = 'cancelled' WHERE id = ?", [id]);
    ctx.answerCbQuery('❌ Заказ отклонён');
    ctx.editMessageReplyMarkup({ inline_keyboard: [[{ text: '❌ Отклонён', callback_data: 'noop' }]] });
  }
});

dbReady.then(() => {
  bot.launch().then(() => console.log('🤖 Telegram-бот запущен'));
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
