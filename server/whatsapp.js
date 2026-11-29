import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { processChat, completeChat } from './chat.js';
import { getBusiness } from './catalog.js';
import { contactsFromConfig } from './sunriseai.js';

export function equalSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ah = createHash('sha256').update(a).digest();
  const bh = createHash('sha256').update(b).digest();
  return timingSafeEqual(ah, bh);
}
export function validSignature(raw, signature, secret) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/.test(signature || '')) return false;
  return equalSecret(signature, `sha256=${createHmac('sha256',secret).update(raw).digest('hex')}`);
}
export function whatsappReady(c) { return Boolean(c.waToken && c.waPhoneId && c.waVerify && c.waSecret && getBusiness(c.waBusinessId)); }
export function extractMessages(payload, phoneId) {
  if (payload?.object !== 'whatsapp_business_account') return [];
  return (payload.entry || []).flatMap(e => e.changes || []).flatMap(change => {
    const v = change.value;
    if (v?.metadata?.phone_number_id !== phoneId) return [];
    return (v.messages || []).filter(m => typeof m.id === 'string' && /^\d{8,15}$/.test(m.from || '')).map(m => ({
      id: m.id, from: m.from, text: m.text?.body ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '', supported: ['text','interactive'].includes(m.type),
    }));
  });
}
function unsupportedText(config) {
  return config.profile === 'sunriseai'
    ? 'Please send a text message. I can help you choose a service, or you can say "Talk to Masroof".'
    : 'Please send a text message. I can help you explore stays and save a booking enquiry.';
}
export async function handleWhatsAppMessage(store, incoming, config, send = sendWhatsApp, hooks = {}) {
  let event = store.getEvent(incoming.id);
  if (event?.sent) return;
  if (!event) {
    const response = store.transaction(() => {
      const sender = createHash('sha256').update(`${config.waBusinessId}:${incoming.from}`).digest('hex');
      const result = incoming.supported ? processChat(store, { businessId: config.waBusinessId, sessionId: store.getChannel(sender), message: incoming.text, source: 'whatsapp', senderPhone: incoming.from }, { profile: config.profile || 'lovelyresorts', contacts: contactsFromConfig(config) }) : { messages: [{ text: unsupportedText(config) }], quickReplies: [] };
      if (result.sessionId) store.setChannel(sender, result.sessionId);
      store.saveEvent(incoming.id, result);
      return result;
    });
    event = { response, sent: false, notified: false };
  }
  const pendingNotice = !event.notified && event.response.ownerNotice;
  const pendingAi = !event.notified && event.response.unanswered && config.aiKey;
  if (pendingNotice || pendingAi) {
    await completeChat(event.response, config, { sendWhatsApp: send, sendMail: hooks.sendMail, question: incoming.text, businessId: config.waBusinessId, contacts: contactsFromConfig(config) });
    store.updateEvent(incoming.id, event.response);
    if (pendingNotice) store.markNotified(incoming.id);
  } else {
    delete event.response.unanswered;
    delete event.response.followUp;
  }
  const body = event.response.messages.map(m => m.text).join('\n\n') + (event.response.quickReplies?.length ? `\n\nReply with: ${event.response.quickReplies.join(' · ')}` : '');
  await send(incoming.from, body, config);
  store.markSent(incoming.id);
}
export async function sendWhatsApp(to, body, c) {
  if (!/^v\d+\.\d+$/.test(c.waVersion) || !/^\d+$/.test(c.waPhoneId)) throw new Error('Invalid WhatsApp API configuration');
  const response = await fetch(`https://graph.facebook.com/${c.waVersion}/${c.waPhoneId}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${c.waToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0,4096) } }),
  });
  if (!response.ok) throw new Error(`WhatsApp send failed (${response.status})`);
}
