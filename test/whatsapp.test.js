import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash } from 'node:crypto';
import { validSignature, equalSecret, extractMessages, handleWhatsAppMessage, whatsappReady } from '../server/whatsapp.js';
import { createStore } from '../server/store.js';
import { todayInKashmir } from '../server/chat.js';

const config = {waBusinessId:'lovelyresorts',waToken:'test-token',waPhoneId:'12345678',waVerify:'verify',waSecret:'test-secret',waVersion:'v23.0'};

test('signatures require an exact HMAC over the original raw request', () => {
  const raw = Buffer.from('{"object":"whatsapp_business_account"}');
  const signature = `sha256=${createHmac('sha256',config.waSecret).update(raw).digest('hex')}`;
  assert.equal(validSignature(raw,signature,config.waSecret),true);
  assert.equal(validSignature(Buffer.from('changed'),signature,config.waSecret),false);
  assert.equal(validSignature(raw,signature,'other-secret'),false);
  assert.equal(validSignature(raw,signature,''),false);
  assert.equal(validSignature(raw,'sha256=bad',config.waSecret),false);
  assert.equal(equalSecret('', ''),false);
});

test('incoming messages are scoped to configured phone ID and valid sender IDs', () => {
  const change = id => ({value:{metadata:{phone_number_id:id},messages:[{id:'one',from:'919876543210',type:'text',text:{body:'hello'}},{id:'bad',from:'not-a-phone',type:'text',text:{body:'ignored'}}]}});
  const payload = {object:'whatsapp_business_account',entry:[{changes:[change('other-phone'),change(config.waPhoneId)]}]};
  assert.deepEqual(extractMessages(payload,config.waPhoneId),[{id:'one',from:'919876543210',text:'hello',supported:true}]);
  assert.deepEqual(extractMessages({object:'other'},config.waPhoneId),[]);
  assert.equal(whatsappReady(config),true);
  assert.equal(whatsappReady({...config,waSecret:''}),false);
  assert.equal(whatsappReady({...config,waBusinessId:'unknown'}),false);
});

test('WhatsApp enquiry deduplicates retries and retries failed sends without duplicating bookings', async t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const from = '919876543210';
  let seq = 0;
  const sent = [];
  const send = async (phone,body) => sent.push({phone,body});
  async function message(text, sender = send) {
    const incoming = {id:`message-${++seq}`,from,text,supported:true};
    await handleWhatsAppMessage(store,incoming,config,sender);
    return incoming;
  }
  const first = await message('Request a booking');
  const key = createHash('sha256').update(`${config.waBusinessId}:${from}`).digest('hex');
  assert.equal(store.getSession(store.getChannel(key)).stage,'location');
  await handleWhatsAppMessage(store,first,config,send);
  assert.equal(sent.length,1);
  await message('Pahalgam'); await message('Resort stay');
  const date = todayInKashmir();
  const next = new Date(`${date}T12:00:00Z`); next.setUTCDate(next.getUTCDate()+2);
  await message(date); await message(next.toISOString().slice(0,10)); await message('2'); await message('Sara Amin'); await message('+91 98765 43210');
  const confirm = {id:`message-${++seq}`,from,text:'Yes, save enquiry',supported:true};
  let failedAttempts = 0;
  await assert.rejects(handleWhatsAppMessage(store,confirm,config,async () => { failedAttempts++; throw new Error('provider temporary failure'); }),/temporary failure/);
  assert.equal(failedAttempts,1);
  assert.equal(store.listBookings().length,1);
  assert.equal(store.listBookings()[0].source,'whatsapp');
  assert.equal(store.getEvent(confirm.id).sent,false);
  await handleWhatsAppMessage(store,confirm,config,send);
  assert.equal(store.getEvent(confirm.id).sent,true);
  assert.equal(store.listBookings().length,1);
  const count = sent.length;
  await handleWhatsAppMessage(store,confirm,config,send);
  assert.equal(sent.length,count);
});
