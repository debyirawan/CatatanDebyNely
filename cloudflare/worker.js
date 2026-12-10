// Cloudflare Worker (Free Plan) — Relay Webhook Bot Telegram Tanpa Jeda ke Google Apps Script
// Menerima POST dari Telegram dan langsung membalas HTTP 200 OK {"ok":true},
// lalu meneruskan update ke Google Apps Script di background (ctx.waitUntil).

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/GANTI_DENGAN_ID_DEPLOY_ANDA/exec';

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'POST') {
      return new Response('BukuKas Telegram Relay Active', { status: 200 });
    }

    const incomingUrl = new URL(request.url);
    const tgSecret = incomingUrl.searchParams.get('tg_secret');
    if (!tgSecret) {
      return new Response('Missing tg_secret', { status: 403 });
    }

    const bodyText = await request.text();
    const targetBase = (env && env.APPS_SCRIPT_URL) || APPS_SCRIPT_URL;
    const targetUrl = new URL(targetBase);
    targetUrl.searchParams.set('tg_secret', tgSecret);

    ctx.waitUntil(
      fetch(targetUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
        redirect: 'follow',
      }).catch(() => {}),
    );

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
