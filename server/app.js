import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { readFile } from 'node:fs/promises';
import { businessesForProfile, publicBusiness } from './catalog.js';
import { processChat, completeChat } from './chat.js';
import { equalSecret, validSignature, whatsappReady, extractMessages, handleWhatsAppMessage, sendWhatsApp as deliverWhatsApp } from './whatsapp.js';
import { resolveProfile } from './profile.js';
import { contactsFromConfig } from './sunriseai.js';
import { smtpConfigured } from './notify.js';

export function configFromEnv(env = process.env) {
  const profile = resolveProfile(env);
  return {
    production: env.NODE_ENV === 'production', profile, adminToken: env.APP_ADMIN_TOKEN || '', aiKey: env.OPENAI_API_KEY || '', aiModel: env.OPENAI_MODEL || 'gpt-4.1-mini',
    waToken: env.WHATSAPP_ACCESS_TOKEN || '', waPhoneId: env.WHATSAPP_PHONE_NUMBER_ID || env.PHONE_NUMBER_ID || '', waVerify: env.WHATSAPP_VERIFY_TOKEN || env.VERIFY_TOKEN || '', waSecret: env.WHATSAPP_APP_SECRET || env.APP_SECRET || '', waBusinessId: profile === 'sunriseai' ? 'sunriseai' : (env.WHATSAPP_BUSINESS_ID || 'lovelyresorts'), waVersion: env.WHATSAPP_GRAPH_VERSION || 'v23.0',
    ownerPhone: env.OWNER_PHONE || '', ownerEmail: env.OWNER_EMAIL || 'sunrisesolution93@gmail.com', ownerWhatsApp: env.OWNER_WHATSAPP || '', calendlyUrl: env.CALENDLY_URL || 'https://calendly.com/sunrisesolution93/30min',
    smtpHost: env.SMTP_HOST || '', smtpPort: env.SMTP_PORT || '587', smtpUser: env.SMTP_USER || '', smtpPass: env.SMTP_PASS || '', smtpFrom: env.SMTP_FROM || '', notifyEmail: env.NOTIFY_EMAIL || '',
  };
}
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 65536) throw Object.assign(new Error('Request is too large.'), { status: 413 }); chunks.push(chunk); }
  const raw = Buffer.concat(chunks);
  return { raw, parse() { try { return JSON.parse(raw.toString()); } catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); } } };
}
function json(res, code, value) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); }
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

export function createApp({ store, config = configFromEnv(), vite, staticDir = resolve('dist'), sendWhatsApp = deliverWhatsApp, sendMail } = {}) {
  if (!store) throw new Error('A store is required');
  if (config.production && config.adminToken.length < 24) throw new Error('Set APP_ADMIN_TOKEN to a random value of at least 24 characters before production startup.');
  const buckets = new Map();
  const inFlight = new Map();
  function limited(req) {
    const key = req.socket.remoteAddress;
    const now = Date.now(); let b = buckets.get(key);
    if (!b || now - b.since > 60000) { b = { since: now, count: 0 }; buckets.set(key,b); }
    if (buckets.size > 10000) for (const [ip,item] of buckets) if (now - item.since > 60000) buckets.delete(ip);
    return ++b.count > 60;
  }
  return createServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','same-origin'); res.setHeader('X-Frame-Options','DENY');
    try {
      const url = new URL(req.url,'http://localhost');
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res,200,{ ok: true, profile: config.profile || 'lovelyresorts', whatsappConfigured: whatsappReady(config), aiConfigured: Boolean(config.aiKey), notifications: { email: smtpConfigured(config), whatsapp: /^\d{8,15}$/.test(String(config.ownerWhatsApp || '').replace(/\D/g, '')) }, demo: (config.profile || 'lovelyresorts') !== 'sunriseai' });
      if (req.method === 'GET' && url.pathname === '/api/businesses') return json(res,200,{ businesses: businessesForProfile(config.profile || 'lovelyresorts').map(publicBusiness) });
      if (req.method === 'GET' && url.pathname === '/api/bookings') {
        const auth = req.headers.authorization || '';
        if (config.adminToken ? !equalSecret(auth,`Bearer ${config.adminToken}`) : !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return json(res,401,{ error: 'Owner access required. Enter your admin token in settings.' });
        return json(res,200,{ bookings: store.listBookings() });
      }
      if (req.method === 'POST' && url.pathname === '/api/chat') {
        if (limited(req)) return json(res,429,{ error: 'Too many messages. Please wait a minute and try again.' });
        if (!req.headers['content-type']?.includes('application/json')) return json(res,415,{ error: 'Send a JSON body.' });
        const input = (await readBody(req)).parse();
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res,400,{ error: 'Send a chat message object.' });
        const result = store.transaction(() => processChat(store,{ businessId: input.businessId,sessionId: input.sessionId,message: input.message }, { profile: config.profile || 'lovelyresorts', contacts: contactsFromConfig(config) }));
        await completeChat(result, config, { sendWhatsApp, sendMail, question: input.message, businessId: input.businessId, contacts: contactsFromConfig(config) });
        return json(res,200,result);
      }
      if (url.pathname === '/api/whatsapp/webhook') {
        if (req.method === 'GET') {
          if (!config.waVerify || url.searchParams.get('hub.mode') !== 'subscribe' || !equalSecret(url.searchParams.get('hub.verify_token'),config.waVerify)) return json(res,403,{ error: 'Webhook verification failed.' });
          res.writeHead(200,{ 'Content-Type': 'text/plain' }); return res.end(url.searchParams.get('hub.challenge') || '');
        }
        if (req.method === 'POST') {
          if (!whatsappReady(config)) return json(res,503,{ error: 'WhatsApp is not configured.' });
          const body = await readBody(req);
          if (!validSignature(body.raw,req.headers['x-hub-signature-256'],config.waSecret)) return json(res,401,{ error: 'Invalid webhook signature.' });
          const messages = extractMessages(body.parse(),config.waPhoneId);
          // Serialize each sender so retried deliveries cannot advance the flow twice.
          for (const msg of messages) {
            const previous = inFlight.get(msg.from) || Promise.resolve();
            const work = previous.catch(() => {}).then(() => handleWhatsAppMessage(store,msg,config,sendWhatsApp,{ sendMail }));
            inFlight.set(msg.from,work);
            try { await work; } finally { if (inFlight.get(msg.from) === work) inFlight.delete(msg.from); }
          }
          return json(res,200,{ ok: true });
        }
      }
      if (url.pathname.startsWith('/api/')) return json(res,404,{ error: 'Endpoint not found.' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res,405,{ error: 'Method not allowed.' });
      if (vite) return vite.middlewares(req,res,() => { res.writeHead(404); res.end('Not found'); });
      let path;
      try { path = decodeURIComponent(url.pathname); } catch { return json(res,400,{ error: 'Invalid URL.' }); }
      let file = resolve(staticDir,`.${path}`);
      if (!file.startsWith(staticDir + sep) && file !== staticDir) return json(res,403,{ error: 'Forbidden.' });
      if (path === '/' || !extname(path)) file = resolve(staticDir,'index.html');
      try {
        const content = await readFile(file);
        res.writeHead(200,{ 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' });
        res.end(req.method === 'HEAD' ? undefined : content);
      } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'EISDIR') throw e; json(res,404,{ error: 'File not found. Run npm run build first.' }); }
    } catch (error) {
      const status = error.status || 500;
      if (status === 500) console.error('Request failed:', error.message);
      if (!res.headersSent) json(res,status,{ error: status === 500 ? 'Something went wrong. Please try again.' : error.message });
      else res.end();
    }
  });
}
