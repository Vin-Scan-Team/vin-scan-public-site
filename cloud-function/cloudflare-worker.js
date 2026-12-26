// Cloudflare Worker: принимает заявку с сайта vin-scan.ru и шлёт её в Telegram.
// Секреты: BOT_TOKEN, CHAT_ID.
// Переменная: ALLOWED_ORIGIN = https://vin-scan.ru

const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const cut = (s, n) => String(s || '').slice(0, n);

// Контакт: либо телефон (не менее 11 цифр), либо Telegram-ник
const PHONE_LIKE = /^[+\d\s()-]+$/;
const isValidContact = (contact) => {
  if (PHONE_LIKE.test(contact)) return contact.replace(/\D/g, '').length >= 11;
  return contact.length >= 3;
};

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Content-Type': 'application/json'
    };
    const reply = (code, body) => new Response(JSON.stringify(body), { status: code, headers });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { ok: false });

    const origin = request.headers.get('Origin');
    if (origin && origin !== env.ALLOWED_ORIGIN) return reply(403, { ok: false });

    let data;
    try {
      data = JSON.parse(await request.text());
    } catch (e) {
      return reply(400, { ok: false });
    }
    if (!data || typeof data !== 'object') return reply(400, { ok: false });

    if (data.company_hp) return reply(200, { ok: true });

    const name = cut(data.name, 100).trim();
    const shop = cut(data.shop, 150).trim();
    const contact = cut(data.contact, 100).trim();
    if (name.length < 2 || shop.length < 2 || !isValidContact(contact)) return reply(400, { ok: false });

    const channel = Array.isArray(data.channel) ? data.channel.join(', ') : data.channel;
    const text = [
      '<b>Новая заявка с сайта</b>',
      '',
      '<b>Имя:</b> ' + esc(name),
      '<b>Магазин или сервис:</b> ' + esc(shop),
      '<b>Город:</b> ' + esc(cut(data.city, 100).trim() || '—'),
      '<b>' + (PHONE_LIKE.test(contact) ? 'Телефон' : 'Telegram') + ':</b> ' + esc(contact),
      '<b>Запросов на подбор в день:</b> ' + esc(cut(data.volume, 50) || '—'),
      '<b>Тариф:</b> ' + esc(cut(data.pack, 150) || '—'),
      '<b>Где общаются с клиентами:</b> ' + esc(cut(channel, 300) || '—'),
      '',
      '<b>Источник:</b> ' + esc(cut(data.utm_source, 100) || '—'),
      '<b>Кампания:</b> ' + esc(cut(data.utm_campaign, 150) || '—'),
      '<b>Ключевая фраза:</b> ' + esc(cut(data.utm_term, 200) || '—'),
      '<b>Объявление:</b> ' + esc(cut(data.utm_content, 150) || '—'),
      '<b>YCLID:</b> ' + esc(cut(data.yclid, 150) || '—'),
      '',
      esc(cut(data.page, 200))
    ].join('\n');

    try {
      const telegramResponse = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: env.CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      if (!telegramResponse.ok) return reply(502, { ok: false });
    } catch (e) {
      return reply(502, { ok: false });
    }
    return reply(200, { ok: true });
  }
};
