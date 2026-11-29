import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, configFromEnv } from './app.js';
import { createStore } from './store.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = configFromEnv();
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
if (!config.adminToken && !['127.0.0.1','localhost','::1'].includes(host)) throw new Error('Set APP_ADMIN_TOKEN before exposing the owner dashboard beyond localhost.');
const store = createStore(process.env.DATABASE_PATH || resolve('.data/vaadi.sqlite'));
const vite = !config.production ? await (await import('vite')).createServer({ server: { middlewareMode: true }, appType: 'spa' }) : undefined;
const server = createApp({ store,config,vite });
server.listen(port,host,() => console.log(`${config.profile === 'sunriseai' ? 'SunriseAI enquiry desk' : 'Vaadi'} running on ${host}:${port} (${config.production ? 'production' : 'development'}, profile ${config.profile}). WhatsApp and AI require credentials; guided enquiries work locally.`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,() => { server.close(async () => { await vite?.close(); store.close(); process.exit(0); }); });
