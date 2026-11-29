import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, configFromEnv } from '../server/app.js';
import { createStore } from '../server/store.js';
import { createHmac } from 'node:crypto';

async function app(t, overrides = {}) {
  const store = createStore(':memory:');
  const config = { ...configFromEnv({}), ...overrides };
  const sent = [];
  const server = createApp({ store, config, sendWhatsApp: async (...args) => sent.push(args) });
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.close(); });
  return { store,config,sent,url:`http://127.0.0.1:${server.address().port}` };
}

test('health and business catalogue are truthful without external credentials', async t => {
  const { url } = await app(t);
  const health = await fetch(`${url}/api/health`);
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{ok:true,profile:'lovelyresorts',whatsappConfigured:false,aiConfigured:false,notifications:{email:false,whatsapp:false},demo:true});
  const { businesses } = await (await fetch(`${url}/api/businesses`)).json();
  assert.equal(businesses[0].name,'Lovelyresorts');
  assert.equal(businesses[0].contactPhone,'+919596327355');
  assert.equal(businesses[0].offerings[0].price,null);
  assert.equal(businesses[0].faqs,undefined);
});

test('owner enquiries reject missing and invalid tokens, accept exact configured token', async t => {
  const { url } = await app(t,{adminToken:'an-example-admin-token-with-entropy'});
  for (const auth of [undefined,'Bearer wrong']) {
    const response = await fetch(`${url}/api/bookings`,{headers:auth ? {Authorization:auth} : {}});
    assert.equal(response.status,401);
  }
  const response = await fetch(`${url}/api/bookings`,{headers:{Authorization:'Bearer an-example-admin-token-with-entropy'}});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{bookings:[]});
});

test('chat HTTP validates body shape, content type and message constraints', async t => {
  const { url } = await app(t);
  async function post(body, type='application/json') { return fetch(`${url}/api/chat`,{method:'POST',headers:{'Content-Type':type},body}); }
  assert.equal((await post('{')).status,400);
  assert.equal((await post('null')).status,400);
  assert.equal((await post('[]')).status,400);
  assert.equal((await post('{}','text/plain')).status,415);
  assert.equal((await post(JSON.stringify({businessId:'lovelyresorts',message:null}))).status,400);
  assert.equal((await post(JSON.stringify({businessId:'lovelyresorts',message:'x'.repeat(2001)}))).status,400);
  const valid = await post(JSON.stringify({businessId:'lovelyresorts',message:'Request a booking'}));
  assert.equal(valid.status,200);
  assert.equal((await valid.json()).stage,'location');
});

test('production startup requires a sufficiently long admin token', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  assert.throws(() => createApp({store,config:{...configFromEnv({}),production:true}}), /APP_ADMIN_TOKEN/);
  assert.throws(() => createApp({store,config:{...configFromEnv({}),production:true,adminToken:'short'}}), /APP_ADMIN_TOKEN/);
});

test('WhatsApp verifies subscriptions and rejects unsigned webhook requests', async t => {
  const { url,config,sent } = await app(t,{waToken:'test-access',waPhoneId:'123456789',waVerify:'verification-test',waSecret:'app-secret'});
  const query = new URLSearchParams({'hub.mode':'subscribe','hub.verify_token':'verification-test','hub.challenge':'challenge-value'});
  const response = await fetch(`${url}/api/whatsapp/webhook?${query}`);
  assert.equal(response.status,200); assert.equal(await response.text(),'challenge-value');
  assert.equal((await fetch(`${url}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong`)).status,403);
  const payload = JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{value:{metadata:{phone_number_id:config.waPhoneId},messages:[{id:'test-webhook-message',from:'919876543210',type:'text',text:{body:'Request a booking'}}]}}]}]});
  const endpoint = `${url}/api/whatsapp/webhook`;
  assert.equal((await fetch(endpoint,{method:'POST',body:payload})).status,401);
  const signature = `sha256=${createHmac('sha256',config.waSecret).update(payload).digest('hex')}`;
  const signed = await fetch(endpoint,{method:'POST',headers:{'X-Hub-Signature-256':signature,'Content-Type':'application/json'},body:payload});
  assert.equal(signed.status,200); assert.equal(sent.length,1); assert.match(sent[0][1],/Pahalgam or Daksum/);
  assert.equal((await fetch(endpoint,{method:'POST',headers:{'X-Hub-Signature-256':signature},body:payload})).status,200);
  assert.equal(sent.length,1);
});
