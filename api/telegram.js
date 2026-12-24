// Webhook for the hostdesk bot. Exempt from the IP whitelist (Telegram posts from its own servers);
// guarded by the secret header Telegram sends (setWebhook secret_token). Always answers 200 quickly
// so Telegram does not resend; never returns data.
import { handleTelegramUpdate, webhookAuthorised } from '../lib/telegram.js';

export async function POST(request) {
  if (!webhookAuthorised(request)) return new Response('forbidden', { status: 403 });
  const update = await request.json().catch(() => null);
  try { await handleTelegramUpdate(update); } catch (e) { console.error(JSON.stringify({ integration: 'telegram', step: 'webhook', error: String(e.message).slice(0, 100) })); }
  return new Response('ok');
}
